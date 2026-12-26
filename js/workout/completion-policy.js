// @ts-check
// Canonical session completion semantics shared by workout UI and coaching.
import { plural } from '../util.js';
import { liftTarget } from '../engine.js';
import { getWeekModifier } from '../schema.js';
import { isCompletedSet, isWarmupSet, isValidWorkingSet } from '../set-utils.js';
import { runSessionsForDay } from '../state/run-sessions.js';
import { explicitSessionStatus, SESSION_STATUS } from './session-status.js';
import { activeSessionLiftNames, sameExerciseIdentity } from '../workout-order.js';
import { aggregateSetProgress, setProgressCounts } from './session-progress.js';
import { plannedSetsForLift } from './set-plan.js';
import { classifyPlannedSession } from './planned-session.js';
import { dayBlueprintForWeek } from '../programs/week-overrides.js';
import { manualActivities, plannedActivityLinks, plannedSessionKey } from '../activities/manual-activities.js';

// The classifier lives in its own leaf so the week scheduler reads the same one.
export { classifyPlannedSession };

function liftEntryName(entry) {
  if (typeof entry === 'string') return entry.trim();
  if (entry && typeof entry === 'object' && typeof entry.name === 'string') return entry.name.trim();
  return '';
}

/** Normalise legacy `{name}` lift entries into the canonical string-name shape. */
function normalizedBlueprint(blueprint) {
  if (!blueprint || typeof blueprint !== 'object' || !Array.isArray(blueprint.lifts)) return blueprint;
  if (blueprint.lifts.every((entry) => typeof entry === 'string')) return blueprint;
  return { ...blueprint, lifts: blueprint.lifts.map(liftEntryName).filter(Boolean) };
}

function blueprintNamesFor(blueprint) {
  if (!Array.isArray(blueprint?.lifts)) return [];
  const out = [];
  const seen = new Set();
  for (const raw of blueprint.lifts) {
    const name = liftEntryName(raw);
    if (!name || seen.has(name)) continue;
    seen.add(name);
    out.push(name);
  }
  return out;
}

function resolvedRootName(name, meta) {
  let current = name;
  const seen = new Set();
  while (current && !seen.has(current)) {
    seen.add(current);
    const entry = meta?.[current];
    if (!entry || typeof entry !== 'object') break;
    if (typeof entry.replaces === 'string' && entry.replaces && entry.replaces !== current) {
      current = entry.replaces;
      continue;
    }
    if (typeof entry.alternativeFor === 'string' && entry.alternativeFor && entry.alternativeFor !== current) {
      current = entry.alternativeFor;
      continue;
    }
    break;
  }
  return current;
}

/**
 * Build the planned working-set slots for one programmed day and attribute
 * stored exercise keys to them by explicit stable identity:
 *   - the exact prescribed lift key;
 *   - an explicit substitution (`liftMeta[day][name].replaces`) or linked
 *     alternative (`alternativeFor`) — chained swaps resolve to the root slot;
 *   - a non-added stored key with the same canonical exercise identity (legacy
 *     alias naming).
 * Positional guessing (a different exercise sitting in the same row) is NOT
 * evidence and is never counted as prescribed work. Unlinked extra exercises
 * contribute to actual workout totals only.
 */
function plannedWorkingSlots(program, week, blueprint, dayKey, weekData, activeNames, prescribedByLift) {
  const meta = weekData?.liftMeta?.[dayKey] || {};
  /** @type {Array<{ plannedName:string, prescribed:number, planned:number, completed:number, completedRaw?:number, keys:string[] }>} */
  const slots = blueprintNamesFor(blueprint).map((name) => ({
    plannedName: name,
    prescribed: prescribedByLift.get(name) || 0,
    planned: prescribedByLift.get(name) || 0,
    completed: 0,
    keys: [],
  }));
  const extraKeys = [];
  const findSlot = (root) => {
    const exact = slots.find((slot) => slot.plannedName === root);
    if (exact) return exact;
    return slots.find((slot) => sameExerciseIdentity(slot.plannedName, root)) || null;
  };
  const blueprintSet = new Set(slots.map((slot) => slot.plannedName));
  for (const name of activeNames) {
    const sets = weekData?.lifts?.[dayKey]?.[name];
    if (!Array.isArray(sets)) continue;
    const entry = meta[name] && typeof meta[name] === 'object' ? meta[name] : {};
    const explicitRoot = resolvedRootName(name, meta);
    let slot = null;
    if (explicitRoot !== name) {
      slot = findSlot(explicitRoot);
    } else if (blueprintSet.has(name)) {
      slot = findSlot(name);
    } else if (entry.origin !== 'added') {
      slot = slots.find((candidate) => sameExerciseIdentity(candidate.plannedName, name)) || null;
    }
    if (slot) slot.keys.push(name);
    else extraKeys.push(name);
  }
  // Apply the athlete's session set plan (removed-set intent). A swapped
  // replacement carries its own session count when the prescribed key is gone.
  for (const slot of slots) {
    const direct = slot.keys.find((key) => key === slot.plannedName);
    const replacement = !direct
      ? slot.keys.find((key) => {
        const entry = meta[key];
        if (!entry || typeof entry !== 'object' || !entry.replaces) return false;
        return entry.replaces === slot.plannedName || sameExerciseIdentity(entry.replaces, slot.plannedName);
      })
      : null;
    const planSource = replacement || slot.plannedName;
    slot.planned = plannedSetsForLift(weekData, dayKey, planSource, slot.prescribed);
    let completedRaw = 0;
    for (const key of slot.keys) {
      completedRaw += setProgressCounts(weekData.lifts?.[dayKey]?.[key]).workingDone;
    }
    slot.completedRaw = completedRaw;
    slot.completed = Math.min(slot.planned, completedRaw);
  }
  return { slots, extraKeys };
}

function currentWorkingSets(dayLifts) {
  let total = 0;
  let complete = 0;
  for (const sets of Object.values(dayLifts || {})) {
    if (!Array.isArray(sets)) continue;
    const counts = setProgressCounts(sets);
    total += counts.workingTotal;
    complete += counts.workingDone;
  }
  return { total, complete };
}

/**
 * One saved run is real work when it has a distance or a time. A WALK is not a
 * run: it must never satisfy a planned run day (docs/UI_REVIEW.md Slice 5).
 * @param {any} run
 */
export function isRunWork(run) {
  if (!run || run.type === 'walk') return false;
  const distance = parseFloat(run?.dist) || 0;
  const time = String(run?.time || '').trim();
  return distance > 0 || /\d/.test(time);
}

function runWasLogged(weekData, day) {
  return runSessionsForDay(weekData, day).some(isRunWork);
}

/** Explicitly linked manual/imported activity satisfying a planned session. */
function linkedPlannedActivityEvidence(state, weekData, weekKey, day) {
  const key = plannedSessionKey({
    activationId: state?.activeActivationId || weekData?.activationId || '',
    week: weekKey,
    day,
  });
  const manual = manualActivities(state).find((entry) => entry?.plannedRef === key);
  if (manual) return { linked: true, kind: 'manual', id: manual.id };
  const link = plannedActivityLinks(state)[key];
  if (!link) return { linked: false, kind: null, id: null };
  if (link.kind === 'manual') {
    return { linked: manualActivities(state).some((entry) => entry?.id === link.id), kind: 'manual', id: link.id };
  }
  if (link.kind === 'recording') {
    const exists = !!(state?.activityRecordings?.[link.id]
      || Object.values(state?.weeks || {}).some((week) => week?.recordingId === link.id || week?.attachedRecordingId === link.id)
      || Object.values(state?.weeks || {}).some((week) => Object.values(week?.runSessions || {}).some((list) =>
        Array.isArray(list) && list.some((session) => session?.sessionId === link.id)))
      || Object.values(state?.weeks || {}).some((week) => Object.values(week?.lifts || {}).some((byLift) =>
        Object.values(byLift || {}).some((sets) => Array.isArray(sets) && sets.length > 0)) && week?.sessionId === link.id));
    return { linked: exists, kind: 'recording', id: link.id };
  }
  return { linked: false, kind: null, id: null };
}

/**
 * @returns {{
 *  outcome:'rest'|'empty'|'partial'|'complete', complete:boolean, partial:boolean,
 *  adapted?:boolean, adaptationKind?:string|null,
 *  componentOutcome:null|'strength-complete'|'run-complete',
 *  anyLogged:boolean, requiredLogged:boolean, modified:boolean, finished:boolean, sessionStatus:'in_progress'|'finished', label:string,
 *  planned:{gym:boolean,run:boolean,sets:number,completedSets?:number,prescribedSets:number,components:number},
 *  actual:{sets:number,materializedSets:number,extraSets?:number,warmups?:number,run:boolean,components:number},
 *  progressLabel:string
 * }}
 */
export function evaluateSessionCompletion(state, program, week, day) {
  const weekKey = String(week || state?.currentWeek || '1');
  const weekData = state?.weeks?.[weekKey] || {};
  if (weekData.sessionId && (weekData.sessionKind === 'empty' || weekData.sessionKind === 'copy')) {
    const working = currentWorkingSets(weekData.lifts?.[day]);
    const progressCounts = aggregateSetProgress(weekData.lifts?.[day]);
    const anyLogged = working.complete > 0;
    const complete = anyLogged && working.total > 0 && working.complete >= working.total;
    const explicit = explicitSessionStatus(weekData, day);
    const legacyFinished = anyLogged && (complete || !!String(weekData.gymStats?.[day]?.time || '').trim());
    const finished = explicit === SESSION_STATUS.FINISHED || (!explicit && legacyFinished);
    const adaptedAdjustment = !!(weekData?.sessionAdaptations?.[day] || weekData?.returnAdjustments?.[day]);
    return {
      outcome: complete ? 'complete' : anyLogged ? 'partial' : 'empty',
      complete,
      partial: anyLogged && !complete,
      componentOutcome: null,
      anyLogged,
      // A one-off has no program blueprint: any logged work is the session.
      requiredLogged: anyLogged,
      modified: adaptedAdjustment, finished,
      adapted: adaptedAdjustment,
      adaptationKind: weekData?.sessionAdaptations?.[day] ? 'time' : weekData?.returnAdjustments?.[day] ? 'return' : null,
      sessionStatus: finished ? SESSION_STATUS.FINISHED : SESSION_STATUS.IN_PROGRESS,
      label: 'Strength Workout',
      planned: /** @type {any} */ ({ gym: true, run: false, sets: working.total, completedSets: working.complete, prescribedSets: working.total, originalSets: working.total, adaptedSets: adaptedAdjustment ? working.total : null, adapted: adaptedAdjustment, components: 1 }),
      actual: { sets: working.complete, materializedSets: working.total, extraSets: 0, warmups: progressCounts.warmupsDone, run: false, components: Number(complete) },
      progressLabel: `${working.total ? `${working.complete} of ${working.total} set${working.total === 1 ? '' : 's'} logged` : 'Add an exercise to begin'}${adaptedAdjustment ? ' · adapted session' : ''}`,
    };
  }
  const blueprint = normalizedBlueprint(dayBlueprintForWeek(program, weekKey, day) || null);
  const plan = classifyPlannedSession(blueprint);
  const allDayLifts = weekData.lifts?.[day] || {};
  const activeNames = activeSessionLiftNames(weekData, day, blueprint);
  const activeDayLifts = Object.fromEntries(activeNames.map((name) => [name, allDayLifts[name]]));
  const progressCounts = aggregateSetProgress(activeDayLifts, activeNames);
  const prescribedByLift = new Map();
  if (plan.hasGym) {
    const modifier = getWeekModifier(program, weekKey);
    for (const lift of blueprintNamesFor(blueprint)) {
      const target = liftTarget(blueprint.desc, lift, modifier, { program, week: weekKey, dayKey: day });
      const sets = Number(target?.sets);
      prescribedByLift.set(lift, Number.isFinite(sets) && sets > 0 ? Math.floor(sets) : 0);
    }
  }
  const { slots, extraKeys } = plan.hasGym
    ? plannedWorkingSlots(program, weekKey, blueprint, day, weekData, activeNames, prescribedByLift)
    : { slots: [], extraKeys: [] };
  const prescribedSets = slots.reduce((sum, slot) => sum + slot.prescribed, 0);
  const expectedSets = slots.reduce((sum, slot) => sum + slot.planned, 0);
  const plannedCompleted = slots.reduce((sum, slot) => sum + slot.completed, 0);
  const totalCompletedWorking = progressCounts.workingDone;
  const extraSets = Math.max(0, totalCompletedWorking - plannedCompleted);
  const warmupsDone = progressCounts.warmupsDone;
  const run = runWasLogged(weekData, day);
  const activityEvidence = linkedPlannedActivityEvidence(state, weekData, weekKey, day);
  const activityLogged = activityEvidence.linked;

  const gymComplete = !plan.hasGym || (expectedSets > 0 && plannedCompleted >= expectedSets);
  const runComplete = !plan.hasRun || run || activityLogged;
  // `anyLogged` says "there is work to resume": any completed working set
  // (including unplanned added work) or a non-walk run. `requiredLogged` is the
  // WEEKLY-PROGRESS rule: a planned lifting day needs genuinely completed
  // prescribed strength work; a run does not satisfy a lifting-only day and
  // unplanned added exercises do not stand in for missing prescribed work.
  const requiredLogged = plan.isRest
    ? false
    : (plan.hasGym && plannedCompleted > 0) || (plan.hasRun && (run || activityLogged));
  const anyLogged = totalCompletedWorking > 0 || run || activityLogged;
  const complete = !plan.isRest && anyLogged && gymComplete && runComplete;
  const partial = !complete && !plan.isRest && anyLogged;
  // Component adherence is retained for the summary; lifecycle is decided only
  // when the athlete explicitly finishes the workout.
  const componentOutcome = !complete && plan.hasGym && plan.hasRun
    ? gymComplete && !runComplete ? 'strength-complete'
      : runComplete && !gymComplete ? 'run-complete'
      : null
    : null;
  const plannedComponents = Number(plan.hasGym) + Number(plan.hasRun);
  const actualComponents = Number(plan.hasGym && gymComplete) + Number(plan.hasRun && runComplete);
  const adaptedAdjustment = !!(weekData?.sessionAdaptations?.[day] || weekData?.returnAdjustments?.[day]);
  const adaptationKind = weekData?.sessionAdaptations?.[day] ? 'time'
    : weekData?.returnAdjustments?.[day] ? 'return' : null;
  const blueprintNames = new Set(blueprintNamesFor(blueprint));
  const loggedNames = Object.entries(activeDayLifts)
    .filter(([, sets]) => Array.isArray(sets) && sets.some(isValidWorkingSet))
    .map(([name]) => name);
  // Modified is measured against the PLAN, not the session: removing a set or
  // adding an exercise/set is exactly the kind of deviation this flag records.
  const modified = plan.hasGym && (
    progressCounts.workingTotal !== prescribedSets || loggedNames.some((name) => !blueprintNames.has(name))
  );

  const outcome = plan.isRest ? 'rest' : complete ? 'complete' : partial ? 'partial' : 'empty';
  const explicit = explicitSessionStatus(weekData, day);
  const savedDuration = !!String(weekData.gymStats?.[day]?.time || '').trim();
  const legacyFinished = anyLogged && (complete || savedDuration);
  const activityOnlyFinished = !plan.hasGym && plan.hasRun && activityLogged;
  const finished = explicit === SESSION_STATUS.FINISHED || activityOnlyFinished || (!explicit && legacyFinished);
  const bits = [];
  if (plan.hasGym) bits.push(gymComplete && componentOutcome === 'strength-complete'
    ? 'Strength complete'
    : `${Math.min(plannedCompleted, expectedSets)} of ${expectedSets} planned ${plural(expectedSets, 'set')}`);
  if (plan.hasRun) bits.push(run ? 'run logged' : 'run not logged');
  if (adaptedAdjustment) bits.push('adapted session');
  return {
    outcome, complete, partial, componentOutcome, anyLogged, requiredLogged, modified, finished, label: plan.label,
    adapted: adaptedAdjustment,
    adaptationKind,
    sessionStatus: finished ? SESSION_STATUS.FINISHED : SESSION_STATUS.IN_PROGRESS,
    planned: /** @type {any} */ ({
      gym: plan.hasGym, run: plan.hasRun, sets: expectedSets,
      completedSets: plannedCompleted,
      prescribedSets,
      originalSets: prescribedSets,
      adaptedSets: adaptedAdjustment ? expectedSets : null,
      adapted: adaptedAdjustment,
      components: plannedComponents,
    }),
    actual: {
      sets: totalCompletedWorking, materializedSets: progressCounts.workingTotal,
      extraSets, warmups: warmupsDone, run, components: actualComponents,
    },
    progressLabel: bits.join(' · ') || 'No planned training',
  };
}

export function completionPresentation(result) {
  if (!result?.anyLogged) {
    const warmups = Math.max(0, Number(result?.actual?.warmups) || 0);
    const warmupNote = warmups > 0
      ? ` ${warmups} warm-up${warmups === 1 ? '' : 's'} completed — warm-ups and blank rows are not saved as training volume.`
      : ' Warm-ups and blank rows are not saved as training volume.';
    return {
      title: 'No working sets recorded',
      body: `Complete at least one working set, or discard this workout.${warmupNote}`,
      action: null,
      emitsRecap: false,
    };
  }

  // Adherence changes the EXPLANATION, never the availability of Finish.
  // Finishing is a lifecycle choice; the app does not get to withhold it because
  // the athlete did less than the plan. Equally, a session that completed
  // everything must not be told work "will be treated as skipped" — that read as
  // a warning about nothing, and a warning that fires every time is one nobody
  // reads when it finally matters.
  const extra = Math.max(0, Number(result?.actual?.extraSets) || 0);
  const extraLabel = `${extra} extra working ${plural(extra, 'set')}`;
  const body = (() => {
    if (result.complete) {
      return extra > 0
        ? `Everything you planned is logged, plus ${extraLabel}. Your workout will be saved and added to your history.`
        : 'Everything you planned is logged. Your workout will be saved and added to your history.';
    }
    if (result.componentOutcome === 'strength-complete') {
      return `Your strength work is complete. The planned run is not logged — finishing now saves the workout without it.${extra > 0 ? ` ${extraLabel} will count in your workout totals, not toward planned completion.` : ''}`;
    }
    if (result.componentOutcome === 'run-complete') {
      return `Your run is logged. The planned strength work is not complete — finishing now saves the workout without it.${extra > 0 ? ` ${extraLabel} will count in your workout totals, not toward planned completion.` : ''}`;
    }
    return `Your completed sets will be saved. Anything you did not finish is recorded as not done — that is a normal training session, not a failure.${extra > 0 ? ` ${extraLabel} will count in your workout totals, not toward planned completion.` : ''}`;
  })();

  return { title: 'Finish workout?', body, action: 'Finish Workout', emitsRecap: true };
}
