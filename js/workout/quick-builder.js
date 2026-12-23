// @ts-check
// =============================================================================
// QUICK WORKOUT BUILDER (js/workout/quick-builder.js)
//
// Optional, fully local, deterministic builder for unplanned sessions. It uses
// the canonical exercise catalogue, the athlete's active equipment profile,
// recent logged work, favourites, the active programme and existing
// prescriptions. No network, account, AI service or hidden state mutation:
// a draft is pure data until the athlete explicitly starts or saves it.
//
// Avoids duplicate workout records: regenerating changes only the in-memory
// draft; Start creates exactly one independent one-off session; Save adds one
// routine. A draft can be previewed, edited, regenerated, replaced per exercise,
// locked, and started immediately.
// =============================================================================
import {
  EXERCISES, resolveExercise, equipmentLabel, exerciseAvailableWith,
} from '../exercises/catalog.js';
import { bundledProgramCount } from '../exercises/program-frequency.js';
import { readAvailableEquipment } from '../equipment-profiles.js';
import { dateKey, addDaysISO, daysBetween } from '../dates.js';
import { isCompletedSet, isValidWorkingSet } from '../set-utils.js';
import { routineSourceWeek } from '../routines/model.js';
import { ensureRoutines, hasRoutineCapacity, newRoutineId } from '../routines/store.js';
import { createOneOffStrengthSession } from './one-off-session.js';
import { buildSubstitutionRecommendations } from './substitution-engine.js';

export const QUICK_FOCUSES = Object.freeze([
  { id: 'full-body', label: 'Full body', patterns: ['squat', 'hinge', 'horizontal_push', 'horizontal_pull', 'core', 'vertical_push'] },
  { id: 'upper', label: 'Upper body', patterns: ['horizontal_push', 'horizontal_pull', 'vertical_push', 'vertical_pull', 'shoulder_isolation', 'elbow_flexion', 'elbow_extension', 'core'] },
  { id: 'lower', label: 'Lower body', patterns: ['squat', 'hinge', 'lunge', 'knee_flexion', 'knee_extension', 'calf_raise', 'core'] },
  { id: 'push', label: 'Push', patterns: ['horizontal_push', 'vertical_push', 'shoulder_isolation', 'elbow_extension'] },
  { id: 'pull', label: 'Pull', patterns: ['horizontal_pull', 'vertical_pull', 'elbow_flexion', 'core', 'carry'] },
  { id: 'legs', label: 'Legs', patterns: ['squat', 'hinge', 'lunge', 'knee_flexion', 'knee_extension', 'calf_raise'] },
  { id: 'core', label: 'Core & carries', patterns: ['core', 'carry', 'isometric'] },
  { id: 'conditioning', label: 'Conditioning', patterns: ['conditioning', 'core'] },
  { id: 'accessory', label: 'Short accessories', patterns: ['shoulder_isolation', 'elbow_flexion', 'elbow_extension', 'knee_flexion', 'knee_extension', 'calf_raise', 'core'] },
]);

export const QUICK_INTENSITIES = Object.freeze(['light', 'moderate', 'hard']);
export const QUICK_MIN_MINUTES = 10;
export const QUICK_MAX_MINUTES = 180;
export const QUICK_PREFERRED_TYPES = Object.freeze([
  { id: 'any', label: 'Any equipment' },
  { id: 'dumbbells', label: 'Dumbbells' },
  { id: 'barbell', label: 'Barbell' },
  { id: 'cables', label: 'Cables / machines' },
  { id: 'bodyweight', label: 'Bodyweight' },
  { id: 'bands', label: 'Bands' },
  { id: 'kettlebells', label: 'Kettlebells' },
  { id: 'compound', label: 'Compound' },
  { id: 'isolation', label: 'Isolation' },
]);

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const DAY_OFFSET = { mon: 0, tue: 1, wed: 2, thu: 3, fri: 4, sat: 5, sun: 6 };
const NOISE = /—|\bPov\b|V\.\s*\d|Stability Ball|Bosu|Suspender|Resistance Band Walk/i;

function cleanText(value, max = 80) {
  return String(value == null ? '' : value).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

function hashNumber(text) {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash);
}

/** Validate/normalize builder inputs. */
export function normalizeQuickBuilderInput(raw = /** @type {any} */ ({})) {
  const source = raw && typeof raw === 'object' ? /** @type {any} */ (raw) : {};
  const minutesNum = Math.round(Number(source.availableMinutes));
  const availableMinutes = Number.isFinite(minutesNum)
    ? Math.max(QUICK_MIN_MINUTES, Math.min(QUICK_MAX_MINUTES, minutesNum))
    : 30;
  const focus = QUICK_FOCUSES.some((entry) => entry.id === source.focus) ? source.focus : 'full-body';
  const intensity = QUICK_INTENSITIES.includes(source.intensity) ? source.intensity : 'moderate';
  const preferredType = QUICK_PREFERRED_TYPES.some((entry) => entry.id === source.preferredType)
    ? source.preferredType : 'any';
  const exclusions = Array.isArray(source.exclusions)
    ? source.exclusions.map((entry) => cleanText(entry, 40).toLowerCase()).filter(Boolean).slice(0, 20)
    : cleanText(source.exclusions, 160).split(/[,;]+/).map((part) => part.trim().toLowerCase()).filter(Boolean).slice(0, 20);
  return {
    availableMinutes,
    focus,
    intensity,
    preferredType,
    exclusions,
    variant: Math.max(0, Math.floor(Number(source.variant) || 0)),
    lockedLifts: Array.isArray(source.lockedLifts)
      ? source.lockedLifts.map((name) => cleanText(name, 80)).filter(Boolean).slice(0, 12)
      : [],
  };
}

function objectiveForState(state) {
  const goal = String(state?.settings?.fitnessGoal || '').trim().toLowerCase();
  if (goal === 'strength') return 'strength';
  if (goal === 'endurance') return 'endurance';
  return 'hypertrophy';
}

function schemeFor(objective, intensity, compound) {
  let sets;
  let reps;
  let restSec;
  if (objective === 'strength') {
    sets = compound ? 4 : 3;
    reps = compound ? '4–6' : '8–10';
    restSec = compound ? 150 : 75;
  } else if (objective === 'endurance') {
    sets = compound ? 2 : 3;
    reps = compound ? '10–12' : '12–15';
    restSec = compound ? 90 : 60;
  } else {
    sets = compound ? 3 : 3;
    reps = compound ? '8–12' : '12–15';
    restSec = compound ? 105 : 60;
  }
  if (intensity === 'light') { sets = Math.max(2, sets - 1); restSec = Math.max(45, restSec - 15); }
  if (intensity === 'hard') { sets = Math.min(5, sets + 1); restSec = Math.min(240, restSec + 15); }
  return { sets, reps, restSec };
}

function stateDateISO(state) {
  const keys = Object.keys(state?.weeks || {}).filter((key) => /^\d+$/.test(key));
  const dates = [];
  for (const key of keys) {
    for (const date of Object.values(state.weeks[key]?.dates || {})) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(String(date))) dates.push(String(date));
    }
  }
  return dates.sort().pop() || null;
}

function recentMuscleLoad(state, todayISO) {
  /** @type {Record<string, number>} */
  const load = {};
  for (const week of Object.values(state?.weeks || {})) {
    if (!week || typeof week !== 'object') continue;
    for (const day of DAYS) {
      const date = week?.dates?.[day];
      if (!date) continue;
      const age = daysBetween(date, todayISO);
      if (age == null || age < 0 || age > 3) continue;
      const lifts = week?.lifts?.[day] || {};
      for (const [name, sets] of Object.entries(lifts)) {
        if (!Array.isArray(sets)) continue;
        const working = sets.filter(isValidWorkingSet).length;
        if (!working) continue;
        const item = resolveExercise(name);
        if (!item) continue;
        const weight = working * (age <= 1 ? 1.5 : 1);
        for (const [muscle, credit] of Object.entries(item.muscles || {})) {
          if (Number(credit) >= 0.5) load[muscle] = (load[muscle] || 0) + Number(credit) * weight;
        }
      }
    }
  }
  return load;
}

function upcomingProgramMuscles(state, program, todayISO) {
  /** @type {Record<string, number>} */
  const load = {};
  if (!program?.days) return load;
  const todayIdx = DAY_OFFSET[DAYS[(new Date(`${todayISO}T12:00:00Z`).getUTCDay() + 6) % 7]] ?? 0;
  for (let offset = 0; offset <= 2; offset += 1) {
    const day = DAYS[(todayIdx + offset) % 7];
    const blueprint = program.days?.[day];
    if (!blueprint) continue;
    for (const raw of Array.isArray(blueprint.lifts) ? blueprint.lifts : []) {
      const name = typeof raw === 'string' ? raw : raw?.name;
      const item = resolveExercise(name);
      if (!item) continue;
      for (const [muscle, credit] of Object.entries(item.muscles || {})) {
        if (Number(credit) >= 1) load[muscle] = (load[muscle] || 0) + (offset === 0 ? 1 : 0.5);
      }
    }
  }
  return load;
}

function familiarLiftSet(state) {
  const counts = new Map();
  for (const week of Object.values(state?.weeks || {})) {
    for (const byLift of Object.values(week?.lifts || {})) {
      if (!byLift || typeof byLift !== 'object') continue;
      for (const [name, sets] of Object.entries(byLift)) {
        if (!Array.isArray(sets) || !sets.some(isValidWorkingSet)) continue;
        counts.set(name, (counts.get(name) || 0) + 1);
      }
    }
  }
  return counts;
}

function candidateMatchesExclusions(item, exclusions) {
  if (!exclusions.length) return false;
  const name = String(item.name || '').toLowerCase();
  const category = String(item.category || '').toLowerCase();
  const movement = String(item.movement || '').toLowerCase().replace(/_/g, ' ');
  const muscles = Object.keys(item.muscles || {}).join(' ').toLowerCase();
  const equipment = (item.equipment || []).join(' ').toLowerCase();
  return exclusions.some((term) => name.includes(term)
    || category === term
    || movement.includes(term)
    || muscles.includes(term)
    || equipment.includes(term));
}

function matchesPreferredType(item, preferredType) {
  if (!preferredType || preferredType === 'any') return true;
  if (preferredType === 'compound') return item.compound === true;
  if (preferredType === 'isolation') return item.compound !== true;
  if (preferredType === 'cables') return (item.equipment || []).some((key) => key === 'cables' || key === 'machine');
  return (item.equipment || []).includes(preferredType);
}

function candidatePool(payload) {
  const { focusPatterns, available, exclusions, preferredType, focus } = payload;
  const pool = [];
  for (const item of EXERCISES) {
    if (!item || !item.name || NOISE.test(item.name)) continue;
    if (!Array.isArray(item.instructions) || !item.instructions.length) continue;
    if (item.category === 'mobility') continue;
    if (!focusPatterns.includes(item.movement)) continue;
    if (!focus.match(/conditioning/) && item.category === 'conditioning') continue;
    if (!exerciseAvailableWith(item, available)) continue;
    if (candidateMatchesExclusions(item, exclusions)) continue;
    const programmeCount = bundledProgramCount(item.id);
    // Prefer reviewed/core catalogue entries over imported long-tail noise.
    if (!programmeCount && !item.aliases?.length) continue;
    pool.push(item);
  }
  return preferredType && preferredType !== 'any'
    ? pool.filter((item) => matchesPreferredType(item, preferredType))
    : pool;
}

function scoreCandidate(item, context) {
  let score = 20;
  const reasons = [];
  if (item.compound) score += context.compoundWanted ? 12 : 2;
  const primary = Object.entries(item.muscles || {}).filter(([, credit]) => Number(credit) >= 1).map(([muscle]) => muscle);
  const recentPenalty = primary.reduce((sum, muscle) => sum + Math.min(4, context.recentLoad[muscle] || 0), 0);
  if (recentPenalty > 0) {
    score -= recentPenalty * 2;
    reasons.push(`Avoids recently trained ${primary.slice(0, 2).join(' and ')}`);
  }
  const upcomingPenalty = primary.reduce((sum, muscle) => sum + (context.upcoming[muscle] || 0), 0);
  if (upcomingPenalty > 0) score -= upcomingPenalty * 1.5;
  const usage = context.familiar.get(item.name) || 0;
  if (usage > 0) {
    score += Math.min(8, Math.log2(usage + 1) * 3);
    reasons.push('Familiar movement from your history');
  }
  if (context.favourites.has(item.name) || context.favourites.has(item.id)) {
    score += 8;
    reasons.push('Saved favourite');
  }
  const programme = bundledProgramCount(item.id);
  if (programme > 0) score += Math.min(6, Math.log2(programme + 1) * 1.5);
  const variantJitter = (hashNumber(`${item.id}:${context.variant}`) % 100) / 25; // 0..4 deterministic
  score += variantJitter;
  if (!reasons.length) reasons.push(item.compound ? 'Compound movement for the focus' : 'Targeted accessory for the focus');
  return { score, reasons, primary };
}

function estimateDraftMinutes(exercises) {
  let seconds = 3 * 60;
  for (const exercise of exercises) {
    const work = exercise.compound ? 45 : 35;
    seconds += exercise.sets * (work + exercise.restSec);
  }
  if (exercises.length) {
    seconds += Math.max(0, exercises.length - 1) * 45;
    seconds -= Math.min(exercises[exercises.length - 1].restSec, 600);
  }
  return Math.max(5, Math.round(seconds / 60));
}

function titleFor(input, focusLabel) {
  const minutes = input.availableMinutes;
  const label = String(focusLabel || 'Workout').toLowerCase();
  return `${minutes}-min ${label}`.replace(/\b\w/g, (char) => char.toUpperCase()).replace('Min', 'min');
}

/**
 * Build a deterministic, editable quick-workout draft. Pure: no state mutation.
 * @param {{ state:any, program?:any, today?:string, availableMinutes?:number,
 *   focus?:string, equipment?:Record<string,boolean>, preferredType?:string,
 *   exclusions?:string[]|string, intensity?:string, variant?:number,
 *   lockedLifts?:string[], previousDraft?:any }} input
 */
export function buildQuickWorkoutDraft(input = /** @type {any} */ ({})) {
  const { state, program = null } = input || /** @type {any} */ ({});
  const todayISO = cleanText(input?.today, 10) || stateDateISO(state) || dateKey();
  const normalized = normalizeQuickBuilderInput(input);
  const focus = QUICK_FOCUSES.find((entry) => entry.id === normalized.focus) || QUICK_FOCUSES[0];
  const objective = objectiveForState(state);
  const availableMap = input?.equipment && typeof input.equipment === 'object'
    ? input.equipment
    : readAvailableEquipment(state);
  const favourites = new Set(Object.keys(state?.settings?.favouriteExercises || {}));
  const recentLoad = recentMuscleLoad(state, todayISO);
  const upcoming = upcomingProgramMuscles(state, program, todayISO);
  const familiar = familiarLiftSet(state);
  const pool = candidatePool({
    focusPatterns: focus.patterns,
    available: availableMap,
    exclusions: normalized.exclusions,
    preferredType: normalized.preferredType,
    focus: normalized.focus,
  });

  const rankedByPattern = new Map();
  for (const item of pool) {
    const scored = scoreCandidate(item, {
      recentLoad, upcoming, familiar, favourites, variant: normalized.variant,
      compoundWanted: objective === 'strength' || focus.id === 'full-body' || focus.id === 'lower' || focus.id === 'upper',
    });
    const list = rankedByPattern.get(item.movement) || [];
    list.push({ item, ...scored });
    rankedByPattern.set(item.movement, list);
  }
  for (const list of rankedByPattern.values()) {
    list.sort((a, b) => b.score - a.score || a.item.name.localeCompare(b.item.name));
  }

  // Locked lifts are placed first in the order they were locked, if still
  // available/not excluded; otherwise a warning explains why they were skipped.
  const warnings = [];
  const chosen = [];
  const chosenNames = new Set();
  const addChosen = (item, scored, locked = false) => {
    if (!item || chosenNames.has(item.name)) return false;
    const compound = item.compound === true;
    const plan = schemeFor(objective, normalized.intensity, compound);
    chosen.push({
      name: item.name,
      movement: item.movement,
      equipment: [...(item.equipment || [])],
      equipmentLabels: (item.equipment || []).map(equipmentLabel),
      compound,
      unilateral: item.unilateral === true,
      primaryMuscles: scored?.primary || Object.entries(item.muscles || {}).filter(([, c]) => Number(c) >= 1).map(([m]) => m),
      sets: plan.sets,
      reps: plan.reps,
      restSec: plan.restSec,
      locked,
      reason: (scored?.reasons || ['Locked by you']).slice(0, 2).join(' · '),
    });
    chosenNames.add(item.name);
    return true;
  };

  for (const lockedName of normalized.lockedLifts) {
    const item = resolveExercise(lockedName);
    const found = item && pool.find((entry) => entry.name === item.name);
    if (found) {
      const scored = scoreCandidate(found, {
        recentLoad, upcoming, familiar, favourites, variant: normalized.variant, compoundWanted: true,
      });
      addChosen(found, scored, true);
    } else if (item) {
      warnings.push(`${item.name} was skipped — unavailable with this equipment or excluded.`);
    } else {
      warnings.push(`"${cleanText(lockedName, 40)}" is not in the exercise library.`);
    }
  }
  // Choose one best exercise per pattern first (coherent session structure).
  for (const pattern of focus.patterns) {
    const list = rankedByPattern.get(pattern) || [];
    const candidate = list.find((entry) => !chosenNames.has(entry.item.name));
    if (!candidate) continue;
    // For conditioning focus allow up to 2 conditioning movements, else one per pattern.
    if (pattern === 'conditioning' && chosen.filter((entry) => entry.movement === 'conditioning').length >= 2) continue;
    addChosen(candidate.item, candidate, false);
  }
  // Fill with compatible accessories until the time window is filled (max 6).
  const accessoryPatterns = ['core', 'shoulder_isolation', 'elbow_flexion', 'elbow_extension', 'calf_raise', 'carry'];
  for (const pattern of accessoryPatterns) {
    if (chosen.length >= 6) break;
    if (estimateDraftMinutes(chosen) >= normalized.availableMinutes - 4) break;
    const list = rankedByPattern.get(pattern) || [];
    const candidate = list.find((entry) => !chosenNames.has(entry.item.name));
    if (candidate) addChosen(candidate.item, candidate, false);
  }
  // Trim to fit time budget: reduce sets from lowest priority/last items, then
  // drop trailing accessories. Never exceed the chosen window wildly.
  while (chosen.length > 2 && estimateDraftMinutes(chosen) > normalized.availableMinutes) {
    const last = chosen[chosen.length - 1];
    if (last.locked) break;
    chosen.pop();
    chosenNames.delete(last.name);
  }
  for (let i = chosen.length - 1; i >= 0 && estimateDraftMinutes(chosen) > normalized.availableMinutes; i -= 1) {
    const entry = chosen[i];
    while (entry.sets > (entry.locked ? 2 : 1) && estimateDraftMinutes(chosen) > normalized.availableMinutes) {
      entry.sets -= 1;
    }
  }
  // Final sanity: drop last unlocked if still impossible.
  while (chosen.length > 1 && estimateDraftMinutes(chosen) > normalized.availableMinutes) {
    const index = chosen.length - 1;
    if (chosen[index].locked) break;
    chosenNames.delete(chosen[index].name);
    chosen.splice(index, 1);
  }
  const estimatedMinutes = estimateDraftMinutes(chosen);
  if (!chosen.length) warnings.push('No exercise matched those filters. Relax an exclusion, equipment or type filter.');
  if (estimatedMinutes > normalized.availableMinutes) {
    warnings.push(`${normalized.availableMinutes} minutes is tight for this focus with the selected equipment — the draft is trimmed to the essentials.`);
  }
  const considerations = [];
  if (Object.keys(recentLoad).length) considerations.push('Checked recent training so heavily worked muscles are deprioritised.');
  if (Object.keys(upcoming).length) considerations.push('Looked at your upcoming programme sessions to avoid piling onto the same muscles.');
  if (normalized.exclusions.length) considerations.push(`Respecting exclusions: ${normalized.exclusions.slice(0, 4).join(', ')}.`);
  const settings = state?.settings || {};
  const profiles = Array.isArray(settings.equipmentProfiles) ? settings.equipmentProfiles : [];
  const activeProfile = profiles.find((profile) => profile?.id === settings.activeEquipmentProfileId) || profiles[0] || null;
  considerations.push(`Using ${activeProfile?.name || 'your active equipment profile'} as the active equipment profile (${Object.values(availableMap).filter(Boolean).length} kit types available).`);
  if (normalized.lockedLifts.length) considerations.push(`${chosen.filter((entry) => entry.locked).length} locked exercise${chosen.filter((entry) => entry.locked).length === 1 ? '' : 's'} kept.`);

  const focusLabel = focus.label;
  return {
    id: `quick_${Date.now().toString(36)}`,
    title: titleFor(normalized, focusLabel),
    focus: normalized.focus,
    focusLabel,
    objective,
    availableMinutes: normalized.availableMinutes,
    intensity: normalized.intensity,
    preferredType: normalized.preferredType,
    exclusions: normalized.exclusions,
    variant: normalized.variant,
    exercises: chosen,
    estimatedMinutes,
    remainingMinutes: Math.max(0, normalized.availableMinutes - estimatedMinutes),
    considerations,
    warnings,
    empty: chosen.length === 0,
    isDraftOnly: true,
  };
}

/** Regenerate with a new deterministic variant (keeps locks and filters). */
export function regenerateQuickDraft(draft, context = /** @type {any} */ ({})) {
  const nextVariant = Math.max(0, Number(draft?.variant) || 0) + 1;
  return buildQuickWorkoutDraft({
    ...context,
    availableMinutes: draft?.availableMinutes ?? context.availableMinutes,
    focus: draft?.focus ?? context.focus,
    intensity: draft?.intensity ?? context.intensity,
    preferredType: draft?.preferredType ?? context.preferredType,
    exclusions: draft?.exclusions ?? context.exclusions,
    lockedLifts: draft?.exercises?.filter((exercise) => exercise.locked).map((exercise) => exercise.name) || [],
    variant: nextVariant,
  });
}

/** Pure draft edit: adjust one exercise's sets/reps/rest. */
export function updateQuickDraftExercise(draft, index, patch = {}) {
  if (!draft || !Array.isArray(draft.exercises) || !draft.exercises[index]) return draft;
  const next = JSON.parse(JSON.stringify(draft));
  const exercise = next.exercises[index];
  if (patch.sets != null) {
    const sets = Math.round(Number(patch.sets));
    if (Number.isFinite(sets)) exercise.sets = Math.max(1, Math.min(8, sets));
  }
  if (patch.reps != null) exercise.reps = cleanText(patch.reps, 20) || exercise.reps;
  if (patch.restSec != null) {
    const rest = Math.round(Number(patch.restSec));
    if (Number.isFinite(rest)) exercise.restSec = Math.max(0, Math.min(600, rest));
  }
  if (typeof patch.locked === 'boolean') exercise.locked = patch.locked;
  next.estimatedMinutes = estimateDraftMinutes(next.exercises);
  next.remainingMinutes = Math.max(0, next.availableMinutes - next.estimatedMinutes);
  return next;
}

/** Pure draft edit: replace one exercise using the shared substitution engine. */
export function replaceQuickDraftExercise(state, draft, index, replacementName) {
  if (!draft || !Array.isArray(draft.exercises) || !draft.exercises[index]) return { ok: false, reason: 'missing' };
  const source = draft.exercises[index];
  const target = resolveExercise(replacementName);
  if (!target) return { ok: false, reason: 'unknown' };
  if (draft.exercises.some((exercise, i) => i !== index && exercise.name === target.name)) {
    return { ok: false, reason: 'duplicate' };
  }
  const available = readAvailableEquipment(state);
  if (!exerciseAvailableWith(target, available)) return { ok: false, reason: 'unavailable' };
  const recs = buildSubstitutionRecommendations({ state, sourceName: source.name, available, limit: 12 });
  const rec = recs.find((entry) => entry.name === target.name);
  const next = JSON.parse(JSON.stringify(draft));
  const compound = target.compound === true;
  const scheme = schemeFor(draft.objective, draft.intensity || 'moderate', compound);
  next.exercises[index] = {
    name: target.name,
    movement: target.movement,
    equipment: [...(target.equipment || [])],
    equipmentLabels: (target.equipment || []).map(equipmentLabel),
    compound,
    unilateral: target.unilateral === true,
    primaryMuscles: Object.entries(target.muscles || {}).filter(([, c]) => Number(c) >= 1).map(([m]) => m),
    sets: source.sets,
    reps: source.reps || scheme.reps,
    restSec: source.restSec ?? scheme.restSec,
    locked: source.locked,
    reason: rec?.reasons?.[0] || 'Replaced by you',
    replacedFrom: source.name,
    needsStartingWeight: rec ? rec.loadGuidance.needsStartingWeight : true,
  };
  next.estimatedMinutes = estimateDraftMinutes(next.exercises);
  next.remainingMinutes = Math.max(0, next.availableMinutes - next.estimatedMinutes);
  return { ok: true, draft: next, recommendations: recs };
}

/** Convert a draft to the canonical routine shape used by routines/model. */
export function quickDraftToRoutine(draft, options = {}) {
  const day = 'mon';
  const lifts = draft.exercises.map((exercise) => exercise.name);
  /** @type {Record<string, any>} */
  const prescriptions = {};
  for (const exercise of draft.exercises) {
    prescriptions[exercise.name] = {
      sets: exercise.sets,
      reps: exercise.reps,
      restSec: exercise.restSec,
      ...(exercise.reps ? { targetReps: exercise.reps } : {}),
    };
  }
  const now = options.now instanceof Date ? options.now : new Date();
  const stamp = now.toISOString();
  return {
    kind: 'routine',
    id: options.id || newRoutineId(),
    name: cleanText(options.name || draft.title || 'Quick workout', 70),
    folderId: null,
    category: 'quick',
    createdAt: stamp,
    updatedAt: stamp,
    source: { activityId: null, programId: null, day, date: null, quickBuilder: true },
    days: {
      [day]: {
        title: cleanText(draft.title || 'Quick workout', 70),
        badge: 'Quick',
        color: 'var(--accent)',
        desc: '',
        runs: 'Rest',
        lifts,
      },
    },
    prescriptions: { [day]: prescriptions },
    totalWeeks: 1,
    weeklyVolModifiers: { 1: { sets: 3, reps: 10, intensityLabel: '' } },
  };
}

/**
 * Start a draft as exactly one independent one-off session. Does not create a
 * routine or duplicate records when called on a regenerated draft.
 */
export function startQuickDraftSession(state, draft, options = {}) {
  if (!state || !draft || !Array.isArray(draft.exercises) || !draft.exercises.length) {
    return { ok: false, reason: 'Add at least one exercise first.' };
  }
  const routine = quickDraftToRoutine(draft, options);
  const { sourceWeek, sourceDay } = routineSourceWeek(routine);
  const session = createOneOffStrengthSession(state, {
    kind: 'copy',
    title: draft.title,
    sourceWeek,
    sourceDay,
    sourceRoutineId: null,
    now: options.now,
  });
  return { ok: true, ...session };
}

/** Save a draft as a reusable routine on the canonical routines owner. */
export function saveQuickDraftAsRoutine(state, draft, options = {}) {
  if (!state || !draft || !Array.isArray(draft.exercises) || !draft.exercises.length) {
    return { ok: false, reason: 'Add at least one exercise first.' };
  }
  ensureRoutines(state);
  if (!hasRoutineCapacity(state)) return { ok: false, reason: 'Routine storage is full.' };
  const routine = quickDraftToRoutine(draft, options);
  state.routines.push(routine);
  return { ok: true, routine, id: routine.id };
}
