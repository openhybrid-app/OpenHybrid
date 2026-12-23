// @ts-check
// =============================================================================
// TIME-AWARE WORKOUT ADAPTATION (js/workout/time-adaptation.js)
//
// "Fit to time" / "I have N minutes": estimate the remaining work honestly and
// propose a proportionate, previewable reduction. Pure estimation + mutation
// with an undo/restore snapshot. Never touches completed sets, warm-up rows,
// rest prescriptions or exercise identity/loads.
//
// PRIORITIES (documented product heuristics, not medical rules)
//   1. User-pinned exercises (never removed).
//   2. Programme/priority compounds and the session's primary movements.
//   3. Working sets already completed (never removed).
//   4. Accessories trimmed last and removed first.
//   5. Safe minimum: at least one working set per retained exercise and the
//      prescribed rest period is kept; if the window cannot hold that minimum
//      the preview says so instead of promising an impossible session.
//
// STORAGE (additive; no schema migration)
//   week.sessionAdaptations[day] = {
//     adaptedAt, availableMinutes, changes, before, after,
//     baselineCompletedSets, original: { lifts, liftOrder, liftMeta }
//   }
// Existing `week.liftMeta[day][lift].plannedSets` (set-plan owner) keeps the
// session set count coherent for completion/adherence. Completed sets are
// never rewritten or removed.
// =============================================================================
import { liftTarget } from '../engine.js';
import { getWeekModifier } from '../schema.js';
import { activeSessionLiftNames, orderedLiftNames } from '../workout-order.js';
import { activeOneOffSession, activeWorkoutDayForWeek, oneOffBlueprint } from './one-off-session.js';
import { resolveExercise } from '../exercises/catalog.js';
import {
  isCompletedSet, isWarmupSet, isValidWorkingSet, setModeOf, SET_MODE,
} from '../set-utils.js';
import { resolveRestDuration, DEFAULT_REST_TIERS } from './rest-duration.js';
import { getExerciseRestOverride } from './exercise-config.js';
import { recordSessionSetPlan, clearSessionSetPlan, sessionSetPlan, workingSetCount } from './set-plan.js';
import { nextGroupId, normaliseGroupId, pruneSingleMemberGroups } from './superset.js';
import { parseStrengthDurationMinutes } from '../strength/duration.js';
import { dayBlueprintForWeek } from '../programs/week-overrides.js';
import { getActiveEquipmentProfile } from '../equipment-profiles.js';

export const TIME_PRESET_MINUTES = Object.freeze([15, 20, 30, 45, 60]);
export const MIN_AVAILABLE_MINUTES = 5;
export const MAX_AVAILABLE_MINUTES = 240;
export const SETUP_MINUTES = 3;
export const TRANSITION_SECONDS = 45;

const WORK_SECONDS = Object.freeze({ compound: 45, standard: 40, unilateralExtra: 25, warmup: 30 });
const DEFAULT_REST_SECONDS = 90;

function isObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/** Validate a user-supplied available-time window. */
export function normalizeAvailableMinutes(value) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n) || n < MIN_AVAILABLE_MINUTES || n > MAX_AVAILABLE_MINUTES) return null;
  return n;
}

function roundToMinute(seconds) {
  return Math.round(seconds / 60);
}

function rangeFor(seconds) {
  const minutes = Math.max(1, roundToMinute(seconds));
  return {
    minutes,
    range: { min: Math.max(1, minutes - 2), max: minutes + 3 },
  };
}

function restForLift(state, liftName, target) {
  const tiers = state?.settings?.restPeriods || DEFAULT_REST_TIERS;
  const override = getExerciseRestOverride(state, liftName);
  return resolveRestDuration({
    liftName,
    planRestSec: target?.restSec ?? null,
    setRestSec: null,
    restTiers: tiers,
    restOverrides: override == null ? {} : { [liftName]: override },
  }) || 0;
}

function setWorkSeconds(liftName, item, set) {
  const mode = set ? setModeOf(set) : SET_MODE.REPS;
  if (mode === SET_MODE.TIME) {
    const sec = Number(set?.sec);
    if (Number.isFinite(sec) && sec > 0) return Math.min(300, sec);
  }
  let seconds = item?.compound ? WORK_SECONDS.compound : WORK_SECONDS.standard;
  if (item?.unilateral) seconds += WORK_SECONDS.unilateralExtra;
  if (mode === SET_MODE.DISTANCE) seconds += 10;
  return seconds;
}

function historicalMinutesFor(state, weekKey, day) {
  // Meaningful recent timing only: same program/day or completed weeks with a
  // recorded duration. Never invents a number when nothing is recorded.
  const numericWeeks = Object.keys(state?.weeks || {})
    .filter((key) => /^\d+$/.test(key))
    .sort((a, b) => Number(b) - Number(a));
  const samples = [];
  for (const key of numericWeeks) {
    const week = state.weeks[key];
    const stats = week?.gymStats?.[day];
    const mins = parseStrengthDurationMinutes(stats?.time);
    if (mins >= 5 && mins <= 300) samples.push(mins);
    if (samples.length >= 4) break;
  }
  if (!samples.length) return null;
  return Math.round(samples.reduce((sum, n) => sum + n, 0) / samples.length);
}

function resolveTarget(state, program, weekKey, day, blueprint, liftName) {
  try {
    if (blueprint?.oneOff) {
      return { sets: null, reps: '', restSec: null };
    }
    const modifier = getWeekModifier(program, weekKey);
    return liftTarget(blueprint?.desc || '', liftName, modifier, {
      program, week: weekKey, dayKey: day,
    }) || { sets: null, reps: '', restSec: null };
  } catch {
    return { sets: null, reps: '', restSec: null };
  }
}

/**
 * Priority score for one exercise (higher = keep). Documented heuristic:
 * pins, compound/primary movement, earlier position, programme muscle priority.
 */
export function scoreExercisePriority({ liftName, index, total, blueprint, weekData, day, state, pinned }) {
  const item = resolveExercise(liftName) || {};
  let score = 30;
  const reasons = [];
  if (pinned) { score += 200; reasons.push('Pinned by you'); }
  if (item.compound) { score += 20; reasons.push('Compound movement'); }
  if (index === 0) { score += 12; reasons.push('First movement of the session'); }
  score += Math.max(0, 10 - index * 2);
  const primaryMuscles = Object.entries(item.muscles || {})
    .filter(([, credit]) => Number(credit) >= 1)
    .map(([muscle]) => muscle);
  const priorities = state?.settings?.musclePriorities || {};
  if (primaryMuscles.some((muscle) => Number(priorities[muscle]) > 0)) {
    score += 10;
    reasons.push('Targets a muscle you prioritised');
  }
  const groupId = normaliseGroupId(weekData?.liftMeta?.[day]?.[liftName]?.groupId);
  if (groupId) { score += 4; reasons.push('Part of an existing superset'); }
  if (!item.compound) reasons.push('Accessory / isolation work');
  // Exercises already partly completed are more valuable to finish.
  const sets = weekData?.lifts?.[day]?.[liftName];
  if (Array.isArray(sets) && sets.some(isCompletedSet)) {
    score += 25;
    reasons.push('Already started');
  }
  return { score, reasons, compound: !!item.compound, primaryMuscles, item };
}

function effectiveSetsForLift(weekData, day, liftName) {
  const sets = weekData?.lifts?.[day]?.[liftName];
  return Array.isArray(sets) ? sets : [];
}

/**
 * Build the full estimate and per-exercise breakdown for the remaining work.
 * Completed work is excluded from remaining time but preserved in the report.
 */
export function estimateWorkoutTime({ state, program, weekKey, day, blueprint = null, pinned = [] }) {
  const weekData = state?.weeks?.[String(weekKey)] || {};
  const activeProgram = program || null;
  const oneOff = activeOneOffSession(state);
  const dayBlueprint = blueprint || (oneOff && oneOff.key === String(weekKey)
    ? oneOffBlueprint(state, null)
    : dayBlueprintForWeek(activeProgram, String(weekKey), day) || activeProgram?.days?.[day] || {});
  const names = activeSessionLiftNames(weekData, day, dayBlueprint, { oneOff: !!oneOff });
  const pinnedSet = new Set((pinned || []).map((n) => String(n).trim().toLowerCase()));
  const historical = historicalMinutesFor(state, weekKey, day);
  const restTiers = state?.settings?.restPeriods || DEFAULT_REST_TIERS;
  const exercises = [];
  let totalSeconds = 0;
  let remainingSeconds = 0;
  let completedSeconds = 0;
  let warmupSeconds = 0;
  let needsWarmup = false;
  let equipmentTransitions = 0;
  /** @type {Record<string, { groupId: string, members: string[] }>} */
  const groups = {};
  let previousEquipment = '';

  names.forEach((liftName, index) => {
    const sets = effectiveSetsForLift(weekData, day, liftName);
    const target = resolveTarget(state, weekKey, day, dayBlueprint, liftName);
    const rest = restForLift(state, liftName, target);
    const item = resolveExercise(liftName) || {};
    const priority = scoreExercisePriority({
      liftName, index, total: names.length, blueprint: dayBlueprint, weekData, day, state,
      pinned: pinnedSet.has(liftName.toLowerCase()),
    });
    const completedWorking = sets.filter(isValidWorkingSet);
    const completedCount = completedWorking.length;
    const remainingSets = sets.filter((set) => set && !isWarmupSet(set) && !isCompletedSet(set));
    // If every working row is completed, no remaining work (even blank scaffold
    // rows should not invent work beyond the session set plan).
    const sessionPlanned = sessionSetPlan(weekData, day, liftName);
    const hasScaffold = sets.length > 0;
    const remainingWorkingCount = hasScaffold
      ? Math.max(0, (sessionPlanned == null ? sets.filter((set) => !isWarmupSet(set)).length : sessionPlanned) - completedCount)
      : 0;
    const pendingWarmups = sets.filter((set) => isWarmupSet(set) && !isCompletedSet(set));
    if (pendingWarmups.length) {
      needsWarmup = true;
      warmupSeconds += pendingWarmups.length * (WORK_SECONDS.warmup + (Number(restTiers.warmup) || 45));
    } else if (remainingWorkingCount > 0 && item.compound && completedCount === 0 && !pinnedSet.has('__no_warmup__')) {
      // Conservative warm-up allowance for a fresh compound movement.
      needsWarmup = true;
      warmupSeconds += 60;
    }
    let exerciseRemaining = 0;
    for (let i = 0; i < remainingWorkingCount; i += 1) {
      const sampleSet = remainingSets[i] || null;
      exerciseRemaining += setWorkSeconds(liftName, item, sampleSet) + rest;
    }
    // The last set of the session does not need full rest afterwards.
    let exerciseCompleted = 0;
    for (const set of completedWorking) {
      exerciseCompleted += setWorkSeconds(liftName, item, set) + rest;
    }
    const groupId = normaliseGroupId(weekData?.liftMeta?.[day]?.[liftName]?.groupId);
    if (groupId) {
      if (!groups[groupId]) groups[groupId] = { groupId, members: [] };
      groups[groupId].members.push(liftName);
    }
    const equipment = (item.equipment || []).filter((key) => key !== 'bodyweight').sort().join('+');
    if (previousEquipment && equipment && equipment !== previousEquipment) equipmentTransitions += 1;
    if (equipment) previousEquipment = equipment;

    totalSeconds += exerciseCompleted + exerciseRemaining;
    completedSeconds += exerciseCompleted;
    remainingSeconds += exerciseRemaining;
    exercises.push({
      name: liftName,
      index,
      completedSets: completedCount,
      remainingSets: remainingWorkingCount,
      prescribedSets: sets.filter((set) => !isWarmupSet(set)).length,
      restSeconds: rest,
      estimatedRemainingMinutes: roundToMinute(exerciseRemaining),
      estimatedCompletedMinutes: roundToMinute(exerciseCompleted),
      priority: priority.score,
      priorityReasons: priority.reasons,
      pinned: pinnedSet.has(liftName.toLowerCase()),
      compound: priority.compound,
      primaryMuscles: priority.primaryMuscles,
      equipment: item.equipment || [],
      groupId: groupId || null,
      hasCompleted: completedCount > 0,
    });
  });

  // Existing supersets share rest: estimate a modest saving for completed work
  // outside groups is not subtracted from safety bounds; we only report it.
  const existingSupersetMembers = Object.values(groups).filter((group) => group.members.length > 1).flatMap((g) => g.members);
  const hasRemaining = exercises.some((exercise) => exercise.remainingSets > 0);
  const setupSeconds = hasRemaining ? SETUP_MINUTES * 60 : 0;
  const transitionSeconds = hasRemaining ? Math.max(0, names.length - 1) * TRANSITION_SECONDS : 0;
  // Remove the trailing rest allowance for the final remaining set.
  const tailRest = hasRemaining
    ? Math.min(restForLift(state, names[names.length - 1] || '', resolveTarget(state, weekKey, day, dayBlueprint, names[names.length - 1] || '')), 600)
    : 0;
  const accountedRemaining = Math.max(0, remainingSeconds + setupSeconds + transitionSeconds + warmupSeconds - (hasRemaining ? tailRest : 0));
  const accountedTotal = completedSeconds + accountedRemaining;
  const remainingRange = rangeFor(accountedRemaining);
  const totalRange = rangeFor(accountedTotal);
  return {
    weekKey: String(weekKey),
    day,
    title: dayBlueprint?.title || 'Workout',
    exercises,
    completedSets: exercises.reduce((sum, exercise) => sum + exercise.completedSets, 0),
    remainingSets: exercises.reduce((sum, exercise) => sum + exercise.remainingSets, 0),
    hasRemaining,
    remainingMinutes: remainingRange.minutes,
    remainingRange: remainingRange.range,
    totalMinutes: totalRange.minutes,
    totalRange: totalRange.range,
    completedMinutes: roundToMinute(completedSeconds),
    setupMinutes: roundToMinute(setupSeconds),
    warmupMinutes: roundToMinute(warmupSeconds),
    transitionMinutes: roundToMinute(transitionSeconds),
    existingSupersetMembers,
    historicalMinutes: historical,
    source: 'prescription-heuristic',
    estimateNote: 'Estimate from prescribed sets, rest periods, warm-up needs, equipment transitions and completed work. Actual pace varies.',
    factors: {
      workSeconds: Math.round(accountedRemaining - restEstimateSeconds(exercises, state, weekKey, day, dayBlueprint)),
      restSeconds: roundToMinute(restEstimateSeconds(exercises, state, weekKey, day, dayBlueprint)),
      setupSeconds: roundToMinute(setupSeconds),
      warmupSeconds: roundToMinute(warmupSeconds),
      transitionSeconds: roundToMinute(transitionSeconds),
      completedSeconds: Math.round(completedSeconds),
    },
  };
}

function restEstimateSeconds(exercises, state, weekKey, day, blueprint) {
  let total = 0;
  for (const exercise of exercises) {
    const rest = restForLift(state, exercise.name, resolveTarget(state, weekKey, day, blueprint, exercise.name));
    total += Math.max(0, exercise.remainingSets) * rest;
  }
  return total;
}

function exerciseReportFrom(plan, name) {
  return plan.exercises.find((entry) => entry.name === name) || null;
}

function countCompoundSources(plan) {
  return plan.exercises.filter((exercise) => exercise.compound || exercise.pinned).map((exercise) => exercise.name);
}

function supersetSavingsMinutes(pairs, estimate) {
  // Each paired superset shares one rest period per round instead of two.
  let saving = 0;
  for (const pair of pairs) {
    const a = estimate.exercises.find((entry) => entry.name === pair.members[0]);
    const b = estimate.exercises.find((entry) => entry.name === pair.members[1]);
    if (!a || !b) continue;
    const rounds = Math.min(a.remainingSets, b.remainingSets);
    const rest = Math.min(a.restSeconds || DEFAULT_REST_SECONDS, b.restSeconds || DEFAULT_REST_SECONDS);
    saving += rounds * rest;
  }
  return roundToMinute(saving);
}

function buildSupersetProposals(plan, remainingExercises) {
  const eligible = remainingExercises.filter((exercise) =>
    !exercise.pinned && !exercise.hasCompleted && !exercise.groupId
    && exercise.remainingSets > 0 && exercise.priority < 70);
  const pairs = [];
  const used = new Set();
  const tryPair = (a, b) => {
    if (!a || !b || used.has(a.name) || used.has(b.name)) return;
    const overlap = a.primaryMuscles.filter((muscle) => b.primaryMuscles.includes(muscle));
    if (overlap.length) return;
    used.add(a.name);
    used.add(b.name);
    const sameKit = [...a.equipment].sort().join('+') === [...b.equipment].sort().join('+');
    const kitLabel = a.equipment.includes('dumbbells') ? 'dumbbell'
      : a.equipment.includes('cables') ? 'cable'
        : a.equipment.includes('bands') ? 'band' : 'accessory';
    pairs.push({
      members: [a.name, b.name],
      reason: `${sameKit ? `Compatible ${kitLabel}` : 'Opposing-muscle'} accessories — alternate sets and share rest`,
      savingMinutes: 0,
    });
  };
  // Prefer same-equipment pairs first (fewer transitions), then pair remaining
  // compatible accessories with different primary muscles.
  const byEquipment = new Map();
  for (const exercise of eligible) {
    const key = [...(exercise.equipment || [])].sort().join('+') || 'bodyweight';
    if (!byEquipment.has(key)) byEquipment.set(key, []);
    byEquipment.get(key).push(exercise);
  }
  for (const list of byEquipment.values()) {
    for (let i = 0; i + 1 < list.length; i += 2) tryPair(list[i], list[i + 1]);
  }
  const leftovers = eligible.filter((exercise) => !used.has(exercise.name));
  for (let i = 0; i + 1 < leftovers.length; i += 2) tryPair(leftovers[i], leftovers[i + 1]);
  for (const pair of pairs) {
    pair.savingMinutes = supersetSavingsMinutes([pair], plan);
  }
  return pairs.filter((pair) => pair.savingMinutes > 0);
}

/**
 * Build a time-aware adaptation preview. Pure: never mutates state.
 *
 * @param {{
 *   state:any, program?:any, weekKey:string|number, day:string,
 *   availableMinutes:number, blueprint?:any, pinned?: string[],
 *   includeSupersets?: boolean,
 * }} options
 */
export function buildTimeAdaptation(options) {
  const { state, program = null, weekKey, day, blueprint = null } = options || /** @type {any} */ ({});
  const availableMinutes = normalizeAvailableMinutes(options?.availableMinutes);
  const base = { ok: false, feasible: false, availableMinutes, changes: [], explanation: [] };
  if (!state || !weekKey || !day) return { ...base, reason: 'Open a workout first.' };
  if (availableMinutes == null) {
    return { ...base, reason: `Choose between ${MIN_AVAILABLE_MINUTES} and ${MAX_AVAILABLE_MINUTES} minutes.` };
  }
  const pinned = Array.isArray(options.pinned) ? options.pinned.filter((name) => typeof name === 'string') : [];
  const before = estimateWorkoutTime({ state, program, weekKey, day, blueprint, pinned });
  if (!before.hasRemaining) {
    return {
      ...base,
      ok: true,
      feasible: true,
      unnecessary: true,
      before,
      after: before,
      message: 'Nothing remains to adjust — all prescribed sets are already completed.',
    };
  }
  if (before.remainingMinutes <= availableMinutes) {
    return {
      ...base,
      ok: true,
      feasible: true,
      unnecessary: true,
      before,
      after: before,
      message: `The remaining workout already fits in about ${before.remainingMinutes} minutes. No changes needed.`,
    };
  }

  // Working copy of remaining sets/exercises. Only unstarted work may change.
  const work = before.exercises.map((exercise) => ({
    ...exercise,
    remainingSets: exercise.remainingSets,
    remove: false,
  }));
  const changes = [];
  const explanation = [];
  const estimateWith = (entries, supersets = []) => {
    // Re-estimate using the same formula as estimateWorkoutTime by scaling each
    // exercise's remaining sets. This is deterministic and fast.
    let totalSeconds = completedFallback(before);
    const active = entries.filter((entry) => !entry.remove && entry.remainingSets > 0);
    if (!active.length) {
      const emptyRange = rangeFor(totalSeconds);
      return { minutes: Math.max(1, emptyRange.minutes), range: emptyRange.range, active };
    }
    for (const entry of active) {
      const original = before.exercises.find((item) => item.name === entry.name);
      const rest = original?.restSeconds || DEFAULT_REST_SECONDS;
      totalSeconds += entry.remainingSets * (WORK_SECONDS.standard + rest);
    }
    totalSeconds += SETUP_MINUTES * 60 + Math.max(0, active.length - 1) * TRANSITION_SECONDS;
    if (entries.some((entry) => !entry.remove && entry.remainingSets > 0 && entry.compound && entry.completedSets === 0)) {
      totalSeconds += 60;
    }
    totalSeconds -= Math.min(restForLift(state, active[active.length - 1].name, null), 600);
    const saving = supersetSavingsMinutes(supersets, { exercises: before.exercises.map((exercise) => {
      const current = entries.find((entry) => entry.name === exercise.name);
      return { ...exercise, remainingSets: current ? current.remainingSets : exercise.remainingSets };
    }) });
    totalSeconds = Math.max(0, totalSeconds - saving * 60);
    const syntheticRange = rangeFor(totalSeconds);
    return { minutes: Math.max(1, syntheticRange.minutes), range: syntheticRange.range, active };
  };

  const supersetsProposed = [];
  // Step 1: optional compatible supersets (only offered, applied when included).
  // Step 2: reduce accessory sets before removing whole movements.
  // Step 3: remove lowest-priority accessories entirely (never pins/started/compounds first).
  const orderedByPriority = [...work].sort((a, b) => a.priority - b.priority || b.index - a.index);
  const targetMin = availableMinutes;
  const minimalCheck = () => {
    // Minimal viable: every retained compound/pinned keeps >=1 set, accessories removed.
    const entries = work.map((entry) => {
      if (entry.hasCompleted) return { ...entry, remainingSets: entry.remainingSets };
      if (entry.compound || entry.pinned) return { ...entry, remainingSets: Math.min(entry.remainingSets, 1) };
      return { ...entry, remove: true, remainingSets: 0 };
    });
    return estimateWith(entries, supersetsProposed);
  };
  const floorEstimate = minimalCheck();
  if (floorEstimate.minutes > targetMin) {
    return {
      ...base,
      ok: true,
      feasible: false,
      impossible: true,
      before,
      after: before,
      minimumRequiredMinutes: floorEstimate.minutes,
      message: `Even a minimal version of this workout needs about ${floorEstimate.minutes} minutes (warm-ups, setup, one working set on each primary movement and safe rest). ${targetMin} minutes is not realistic without dropping priority work, so nothing has been changed.`,
      explanation: [
        'Warm-ups, setup and safe rest are not removed.',
        'Completed sets are always kept.',
      ],
    };
  }

  // Optional supersets are offered separately; include them only when requested.
  const proposals = buildSupersetProposals(before, work);
  if (options.includeSupersets === true) {
    for (const pair of proposals) {
      const alreadyGrouped = pair.members.some((name) => work.find((entry) => entry.name === name)?.groupId);
      if (alreadyGrouped) continue;
      supersetsProposed.push(pair);
    }
  }

  // Reduce sets from lowest-priority exercises that have >=1 remaining set.
  // Never reduce below one remaining set in this phase; accessories may be
  // removed entirely in the next phase only when still over time.
  for (const entry of orderedByPriority) {
    if (entry.hasCompleted) continue;
    while (entry.remainingSets > 1 && estimateWith(work, supersetsProposed).minutes > targetMin) {
      entry.remainingSets -= 1;
    }
  }
  // Remove whole accessories if still over the window. Never remove a pinned,
  // started, or compound movement while any accessory remains.
  for (const entry of orderedByPriority) {
    if (estimateWith(work, supersetsProposed).minutes <= targetMin) break;
    if (entry.hasCompleted || entry.pinned || entry.compound) continue;
    if (entry.remainingSets <= 0) continue;
    const activeCompounds = work.filter((item) => !item.remove && item.remainingSets > 0 && (item.compound || item.pinned)).length;
    if (entry.priority >= 40 && activeCompounds > 0) continue;
    entry.setsBeforeRemoval = entry.remainingSets;
    entry.remove = true;
    entry.remainingSets = 0;
  }
  // Build the final change list from the decisions above (no duplicates for an
  // exercise that was trimmed and then removed).
  for (const entry of before.exercises) {
    const current = work.find((item) => item.name === entry.name);
    if (!current) continue;
    if (current.remove) {
      changes.push({
        type: 'remove-exercise',
        liftName: entry.name,
        setsRemoved: current.setsBeforeRemoval ?? entry.remainingSets,
        reason: entry.priority < 40
          ? 'Lowest-priority accessory removed to fit the window'
          : 'Removed last to preserve primary work',
      });
    } else if (current.remainingSets < entry.remainingSets) {
      changes.push({
        type: 'reduce-sets',
        liftName: entry.name,
        from: entry.completedSets + entry.remainingSets,
        to: entry.completedSets + current.remainingSets,
        remainingSetsRemoved: entry.remainingSets - current.remainingSets,
        reason: `${entry.priority < 40 ? 'Accessory' : 'Supporting'} work trimmed to fit the available window`,
      });
    }
  }
  // Final check with supersets.
  let afterEstimate = estimateWith(work, supersetsProposed);
  // If supersets were requested, include them as changes and recalc using the
  // real estimate helper.
  for (const pair of supersetsProposed) {
    changes.push({
      type: 'superset',
      members: [...pair.members],
      savingMinutes: pair.savingMinutes,
      reason: pair.reason,
    });
  }
  if (afterEstimate.minutes > availableMinutes) {
    return {
      ...base,
      ok: true,
      feasible: false,
      impossible: true,
      before,
      after: before,
      minimumRequiredMinutes: floorEstimate.minutes,
      message: `This workout cannot be reduced to ${availableMinutes} minutes safely without removing a pinned or primary movement. About ${floorEstimate.minutes} minutes is the minimum with the current priorities.`,
      explanation: ['Nothing has been changed. Choose a longer window or unpin an exercise you are willing to move.'],
    };
  }

  const retained = work.filter((entry) => !entry.remove && entry.remainingSets > 0).map((entry) => entry.name);
  const removed = work.filter((entry) => entry.remove).map((entry) => entry.name);
  const setsReduced = changes.filter((change) => change.type === 'reduce-sets');
  const compoundBefore = before.exercises.filter((exercise) => exercise.compound && exercise.remainingSets > 0).length;
  const compoundAfter = work.filter((entry) => !entry.remove && entry.remainingSets > 0 && entry.compound).length;
  const removedFraction = before.exercises.filter((e) => e.remainingSets > 0).length
    ? removed.length / before.exercises.filter((e) => e.remainingSets > 0).length
    : 0;
  const intentLevel = removedFraction >= 0.5 || compoundAfter < compoundBefore
    ? 'high'
    : (removed.length > 0 || setsReduced.length > 1 ? 'moderate' : 'low');
  // Order change: keep completed exercises where they are and move pinned /
  // primary compounds before untouched accessories for a clear early focus.
  const liveOrder = before.exercises.map((exercise) => exercise.name);
  const unstartedAccessories = work.filter((entry) => !entry.remove && !entry.hasCompleted && !entry.compound && !entry.pinned).map((entry) => entry.name);
  const priorityFirst = work.filter((entry) => !entry.remove && !entry.hasCompleted && (entry.pinned || entry.compound)).map((entry) => entry.name);
  let proposedOrder = [...liveOrder];
  if (priorityFirst.length && unstartedAccessories.length) {
    // Completed exercises first (in original order), then priority, then accessories.
    const completed = before.exercises.filter((exercise) => exercise.hasCompleted).map((exercise) => exercise.name);
    const ordered = [
      ...completed,
      ...priorityFirst.filter((name) => !completed.includes(name)),
      ...unstartedAccessories.filter((name) => !completed.includes(name) && !priorityFirst.includes(name)),
      ...work.filter((entry) => !entry.remove && !completed.includes(entry.name) && !priorityFirst.includes(entry.name) && !unstartedAccessories.includes(entry.name)).map((entry) => entry.name),
    ];
    if (ordered.join('|') !== liveOrder.filter((name) => retained.includes(name)).join('|')) {
      proposedOrder = ordered;
      changes.push({
        type: 'reorder',
        order: ordered,
        reason: 'Keeps completed work in place and puts priority movements earlier',
      });
    }
  }

  // Impact statement: honest about what remains and what was cut.
  const explanationParts = [];
  if (removed.length) explanationParts.push(`${removed.length} accessory exercise${removed.length === 1 ? '' : 's'} removed (${removed.join(', ')})`);
  if (setsReduced.length) explanationParts.push(`${setsReduced.reduce((sum, change) => sum + change.remainingSetsRemoved, 0)} remaining set${setsReduced.reduce((sum, change) => sum + change.remainingSetsRemoved, 0) === 1 ? '' : 's'} trimmed`);
  if (supersetsProposed.length) explanationParts.push(`${supersetsProposed.length} superset${supersetsProposed.length === 1 ? '' : 's'} suggested to share rest`);
  explanationParts.push('completed sets, warm-ups, rest periods and exercise loads are unchanged');
  const intentSummary = { level: intentLevel, summary: 'Programme intent retained: primary compounds and completed work stay; reduced volume is recorded as an adapted session, not a missed prescription.' };
  if (intentLevel === 'moderate') intentSummary.summary = 'Programme intent mostly retained: primary movements stay, accessory volume is reduced and recorded as an adapted session.';
  if (intentLevel === 'high') intentSummary.summary = 'Programme intent reduced: at least one primary movement or a large share of the session was changed. Treat today as a focused session, not full programme volume.';

  const after = {
    ...before,
    exercises: work.filter((entry) => !entry.remove && entry.remainingSets > 0).map((entry) => ({
      ...entry,
      remainingSets: entry.remainingSets,
    })),
    remainingMinutes: afterEstimate.minutes,
    remainingRange: afterEstimate.range,
    totalMinutes: Math.max(afterEstimate.minutes, before.completedMinutes + afterEstimate.minutes),
    totalRange: { min: afterEstimate.range.min, max: afterEstimate.range.max },
    estimatedWithSupersets: supersetsProposed.length > 0,
  };

  return {
    ok: true,
    feasible: true,
    unnecessary: false,
    availableMinutes,
    before,
    after,
    changes,
    retained,
    removed,
    setsReduced,
    proposedSupersets: supersetsProposed,
    retainedCompounds: work.filter((entry) => !entry.remove && entry.remainingSets > 0 && entry.compound && !entry.hasCompleted).map((entry) => entry.name),
    proposedOrder,
    pinned,
    intentImpact: intentSummary,
    explanation: [
      `Estimated remaining time: ${before.remainingMinutes} min (about ${before.remainingRange.min}–${before.remainingRange.max} min).`,
      `After adjustment: ${after.remainingMinutes} min (about ${after.remainingRange.min}–${after.remainingRange.max} min).`,
      `Available: ${availableMinutes} min.`,
      ...explanationParts.map((part) => part.charAt(0).toUpperCase() + part.slice(1) + '.'),
    ],
    message: `Adjusted estimate: ${after.remainingMinutes} min (about ${after.remainingRange.min}–${after.remainingRange.max} min) for ${availableMinutes} available.`,
  };
}

function completedFallback(before) {
  return Math.max(0, Number(before.completedMinutes) || 0) * 60;
}

function snapshotDayForAdaptation(weekData, day) {
  const clone = (value) => JSON.parse(JSON.stringify(value ?? null));
  return {
    lifts: clone(weekData?.lifts?.[day] || {}),
    liftOrder: clone(weekData?.liftOrder?.[day] || []),
    liftMeta: clone(weekData?.liftMeta?.[day] || {}),
  };
}

function trailingIncompleteWorkingIndexes(sets, targetWorkingCount) {
  const indexes = [];
  let working = 0;
  for (let i = 0; i < sets.length; i += 1) {
    if (isWarmupSet(sets[i])) continue;
    working += 1;
    if (working > targetWorkingCount) indexes.push(i);
  }
  return { indexes, totalWorking: working };
}

/**
 * Apply a feasible adaptation preview to the stored session scaffold.
 * Mutates only uncompleted planning; returns an undo snapshot.
 * Caller persists state and rolls back via `restoreTimeAdaptationSnapshot`.
 *
 * @param {any} state
 * @param {any} program
 * @param {string|number} weekKey
 * @param {string} day
 * @param {any} adaptation result of buildTimeAdaptation
 */
export function applyTimeAdaptation(state, program, weekKey, day, adaptation) {
  if (!state || !adaptation || !adaptation.ok || !adaptation.feasible || adaptation.unnecessary) {
    return { ok: false, reason: adaptation?.message || 'Nothing to apply.' };
  }
  const wk = String(weekKey);
  const weekData = state.weeks?.[wk];
  if (!weekData?.lifts?.[day]) return { ok: false, reason: 'This workout is no longer open.' };
  const workoutDay = activeWorkoutDayForWeek(state, wk, day);
  if (workoutDay !== day) return { ok: false, reason: 'This workout changed. Reopen it and try again.' };
  const original = snapshotDayForAdaptation(weekData, day);
  if (!weekData.liftMeta) weekData.liftMeta = {};
  if (!weekData.liftMeta[day]) weekData.liftMeta[day] = {};
  if (!weekData.liftOrder) weekData.liftOrder = {};
  if (!Array.isArray(weekData.liftOrder[day])) weekData.liftOrder[day] = orderedLiftNames(weekData, day, null);
  const baselineCompletedSets = adaptation.before.exercises.reduce((sum, exercise) => sum + (exercise.completedSets || 0), 0);
  const appliedChanges = [];
  try {
    for (const change of adaptation.changes || []) {
      if (change.type === 'reduce-sets') {
        const sets = weekData.lifts[day]?.[change.liftName];
        if (!Array.isArray(sets)) continue;
        const { indexes } = trailingIncompleteWorkingIndexes(sets, Math.max(0, Number(change.to) || 0));
        // Only remove trailing sets that are NOT completed (safety gate).
        const removable = indexes.filter((idx) => !isCompletedSet(sets[idx])).reverse();
        for (const index of removable) sets.splice(index, 1);
        const remainingWorking = workingSetCount(sets);
        recordSessionSetPlan(weekData, day, change.liftName, remainingWorking);
        appliedChanges.push({ ...change });
      } else if (change.type === 'remove-exercise') {
        const sets = weekData.lifts[day]?.[change.liftName];
        if (!Array.isArray(sets) || sets.some(isCompletedSet)) continue;
        delete weekData.lifts[day][change.liftName];
        weekData.liftOrder[day] = (weekData.liftOrder[day] || []).filter((name) => name !== change.liftName);
        if (weekData.liftMeta[day][change.liftName]) delete weekData.liftMeta[day][change.liftName].groupId;
        recordSessionSetPlan(weekData, day, change.liftName, 0);
        pruneSingleMemberGroups(weekData.liftMeta[day]);
        appliedChanges.push({ ...change });
      } else if (change.type === 'superset') {
        const members = Array.isArray(change.members) ? change.members.filter((name) => weekData.lifts[day]?.[name]) : [];
        if (members.length === 2) {
          const groupId = nextGroupId(weekData.liftMeta[day]);
          for (const member of members) {
            if (!weekData.liftMeta[day][member]) weekData.liftMeta[day][member] = {};
            weekData.liftMeta[day][member].groupId = groupId;
          }
          appliedChanges.push({ ...change, groupId });
        }
      }
    }
    if (Array.isArray(adaptation.proposedOrder) && adaptation.proposedOrder.length) {
      const filteredOrder = adaptation.proposedOrder.filter((name) => Array.isArray(weekData.lifts[day]?.[name]));
      // Preserve any remaining lift not named in the order.
      for (const name of orderedLiftNames(weekData, day, null)) {
        if (!filteredOrder.includes(name) && Array.isArray(weekData.lifts[day]?.[name])) filteredOrder.push(name);
      }
      if (filteredOrder.length) {
        weekData.liftOrder[day] = filteredOrder;
        appliedChanges.push({ type: 'reorder', order: filteredOrder, reason: 'Priority movements moved earlier' });
      }
    }
    if (!weekData.sessionAdaptations || typeof weekData.sessionAdaptations !== 'object') weekData.sessionAdaptations = {};
    weekData.sessionAdaptations[day] = {
      adaptedAt: new Date().toISOString(),
      availableMinutes: adaptation.availableMinutes,
      baselineCompletedSets,
      before: adaptation.before,
      after: adaptation.after,
      changes: appliedChanges,
      pinned: adaptation.pinned || [],
      original,
    };
    return {
      ok: true,
      snapshot: original,
      appliedChanges,
      adaptation: weekData.sessionAdaptations[day],
      message: `Workout adjusted to about ${adaptation.after.remainingMinutes} minutes.`,
    };
  } catch (error) {
    // Roll back partial mutation on any failure.
    weekData.lifts[day] = original.lifts;
    weekData.liftOrder[day] = original.liftOrder;
    weekData.liftMeta[day] = original.liftMeta;
    return { ok: false, reason: error instanceof Error ? error.message : 'Could not adjust this workout.' };
  }
}

/** Restore the exact pre-adaptation plan for a day (used on failed save/undo). */
export function restoreTimeAdaptationSnapshot(state, weekKey, day, snapshot) {
  if (!state || !snapshot) return false;
  const weekData = state.weeks?.[String(weekKey)];
  if (!weekData) return false;
  if (!weekData.lifts) weekData.lifts = {};
  if (!weekData.liftOrder) weekData.liftOrder = {};
  if (!weekData.liftMeta) weekData.liftMeta = {};
  weekData.lifts[day] = JSON.parse(JSON.stringify(snapshot.lifts || {}));
  weekData.liftOrder[day] = JSON.parse(JSON.stringify(snapshot.liftOrder || []));
  weekData.liftMeta[day] = JSON.parse(JSON.stringify(snapshot.liftMeta || {}));
  if (weekData.sessionAdaptations) delete weekData.sessionAdaptations[day];
  return true;
}

/**
 * Restore the original remaining workout after an adaptation, preserving any
 * sets the athlete completed in the meantime (never deleting completed work).
 * @param {any} state @param {string|number} weekKey @param {string} day
 */
export function restoreOriginalRemaining(state, weekKey, day) {
  const wk = String(weekKey);
  const weekData = state?.weeks?.[wk];
  const record = weekData?.sessionAdaptations?.[day];
  if (!record?.original) return { ok: false, reason: 'There is no adjusted workout to restore.' };
  const currentLifts = JSON.parse(JSON.stringify(weekData.lifts?.[day] || {}));
  const restored = JSON.parse(JSON.stringify(record.original.lifts || {}));
  // Preserve completed sets added during the adapted session. Match by lift
  // identity and index where the original plan had a row; append otherwise so
  // no completed work can ever disappear.
  for (const [name, sets] of Object.entries(currentLifts)) {
    if (!Array.isArray(sets)) continue;
    const completed = sets.filter(isCompletedSet);
    if (!completed.length) continue;
    if (!Array.isArray(restored[name])) {
      restored[name] = JSON.parse(JSON.stringify(sets));
      continue;
    }
    for (const set of completed) {
      const index = sets.indexOf(set);
      if (index >= 0 && index < restored[name].length) restored[name][index] = JSON.parse(JSON.stringify(set));
      else restored[name].push(JSON.parse(JSON.stringify(set)));
    }
  }
  weekData.lifts[day] = restored;
  weekData.liftOrder[day] = JSON.parse(JSON.stringify(record.original.liftOrder || []));
  weekData.liftMeta[day] = JSON.parse(JSON.stringify(record.original.liftMeta || {}));
  // Preserve any liftMeta fields added after adaptation? Completed-set setupId
  // stamps live on sets, not meta, so restoring meta is safe.
  delete weekData.sessionAdaptations[day];
  return { ok: true, message: 'Original remaining workout restored. Completed sets were kept.' };
}

/** Whether this day has an active adaptation record. */
export function hasTimeAdaptation(state, weekKey, day) {
  return !!state?.weeks?.[String(weekKey)]?.sessionAdaptations?.[day];
}

/** Human summary for the cockpit notice. */
export function timeAdaptationLabel(state, weekKey, day) {
  const record = state?.weeks?.[String(weekKey)]?.sessionAdaptations?.[day];
  if (!record) return '';
  const minutes = record.after?.remainingMinutes || record.availableMinutes;
  return `Adjusted for ${record.availableMinutes} min · ~${minutes} min planned`;
}

/** Equipment profile summary used by adaptation preview (transitions context). */
export function activeEnvironmentLabel(state) {
  const profile = getActiveEquipmentProfile(state);
  return profile?.name || 'My gym';
}

export {
  sessionSetPlan, recordSessionSetPlan, clearSessionSetPlan,
};
