// @ts-check
// =============================================================================
// EXERCISE ANATOMY MODEL (js/exercises/anatomy-model.js)
//
// Pure anatomical browsing for the exercise library and detail surfaces. Uses
// the canonical 19 muscle keys, the existing licence-cleared body geometry
// (`js/analytics/anatomy.js`) and qualitative catalogue credits — never invented
// activation percentages.
// =============================================================================
import { MUSCLES, MUSCLE_GROUPS, resolveExercise } from './catalog.js';
import { MUSCLE_LABELS } from '../analytics/calculations/volume-landmarks.js';

/** Human labels for canonical muscle keys; keep existing anatomy vocabulary. */
export const ANATOMY_LABELS = Object.freeze({
  ...MUSCLE_LABELS,
  front_delts: 'Front delts',
  side_delts: 'Side delts',
  rear_delts: 'Rear delts',
  erectors: 'Lower back / erectors',
  core: 'Core · abs & obliques',
});

/** Muscle → its browsing group (from the canonical catalogue vocabulary). */
export const MUSCLE_GROUP_BY_KEY = Object.freeze(Object.fromEntries(
  Object.entries(MUSCLE_GROUPS).flatMap(([id, group]) => group.muscles.map((muscle) => [muscle, id])),
));

/**
 * Anatomical regions shown in the library body browser. `view` is the figure
 * that best exposes the muscle; the canonical keys stay unchanged.
 */
export const ANATOMY_BROWSER_REGIONS = Object.freeze([
  { key: 'chest', view: 'front' },
  { key: 'upper_chest', view: 'front' },
  { key: 'front_delts', view: 'front' },
  { key: 'side_delts', view: 'front' },
  { key: 'biceps', view: 'front' },
  { key: 'forearms', view: 'front' },
  { key: 'core', view: 'front' },
  { key: 'quads', view: 'front' },
  { key: 'adductors', view: 'front' },
  { key: 'lats', view: 'back' },
  { key: 'upper_back', view: 'back' },
  { key: 'traps', view: 'back' },
  { key: 'rear_delts', view: 'back' },
  { key: 'triceps', view: 'back' },
  { key: 'brachialis', view: 'front' },
  { key: 'erectors', view: 'back' },
  { key: 'glutes', view: 'back' },
  { key: 'hamstrings', view: 'back' },
  { key: 'calves', view: 'back' },
]);

/** @param {string} key */
export function anatomyLabel(key) {
  return ANATOMY_LABELS[key] || String(key || '').replaceAll('_', ' ');
}

/** @param {ReadonlyArray<string>} keys */
function labelList(keys) {
  return keys.map(anatomyLabel);
}

/**
 * Qualitative breakdown of one exercise's catalogue muscle credits.
 * 1.0 = primary, 0.5 = secondary, 0.25 = supporting/assisting. The catalogue
 * deliberately omits stabilisers, so none are invented here.
 * @param {any} exerciseOrName
 */
export function exerciseMuscleBreakdown(exerciseOrName) {
  const item = typeof exerciseOrName === 'string' ? resolveExercise(exerciseOrName) : exerciseOrName;
  const entries = Object.entries(item?.muscles || {}).filter(([key]) => MUSCLES.includes(key));
  const primary = entries.filter(([, credit]) => Number(credit) >= 1).map(([key]) => key);
  const secondary = entries.filter(([, credit]) => Number(credit) === 0.5).map(([key]) => key);
  const supporting = entries.filter(([, credit]) => Number(credit) === 0.25).map(([key]) => key);
  const intensities = {};
  for (const key of primary) intensities[key] = 1;
  for (const key of secondary) intensities[key] = 0.58;
  for (const key of supporting) intensities[key] = 0.34;
  return {
    item: item || null,
    primary,
    secondary,
    supporting,
    primaryLabels: labelList(primary),
    secondaryLabels: labelList(secondary),
    supportingLabels: labelList(supporting),
    intensities,
    hasData: entries.length > 0,
    note: 'Catalogue credits are qualitative estimates of involvement, not measured activation percentages.',
  };
}

/**
 * Count exercises per canonical muscle for the current base filters.
 * @param {ReadonlyArray<any>} exercises already filtered by non-muscle facets
 */
export function countExercisesByMuscle(exercises) {
  /** @type {Record<string, { primary:number, secondary:number, total:number, supporting:number, groups:Set<string> }>} */
  const counts = {};
  for (const key of MUSCLES) {
    counts[key] = { primary: 0, secondary: 0, total: 0, supporting: 0, groups: new Set() };
  }
  for (const item of exercises || []) {
    for (const [key, credit] of Object.entries(item?.muscles || {})) {
      const bucket = counts[key];
      if (!bucket) continue;
      const value = Number(credit) || 0;
      if (value <= 0) continue;
      bucket.total += 1;
      if (value >= 1) bucket.primary += 1;
      else if (value >= 0.5) bucket.secondary += 1;
      else bucket.supporting += 1;
      const group = MUSCLE_GROUP_BY_KEY[key];
      if (group) bucket.groups.add(group);
    }
  }
  return Object.fromEntries(Object.entries(counts).map(([key, value]) => [
    key,
    {
      key,
      label: anatomyLabel(key),
      primary: value.primary,
      secondary: value.secondary,
      supporting: value.supporting,
      total: value.total,
      groups: [...value.groups],
    },
  ]));
}

/** Group totals for the six training-language groups. */
export function countExercisesByGroup(exercises) {
  const muscleCounts = countExercisesByMuscle(exercises);
  return Object.fromEntries(Object.entries(MUSCLE_GROUPS).map(([groupId, group]) => {
    const primary = new Set();
    const total = new Set();
    for (const item of exercises || []) {
      let hasPrimary = false;
      let hasAny = false;
      for (const muscle of group.muscles) {
        const credit = Number(item?.muscles?.[muscle]) || 0;
        if (credit >= 1) hasPrimary = true;
        if (credit > 0) hasAny = true;
      }
      if (hasPrimary) primary.add(item.id);
      if (hasAny) total.add(item.id);
    }
    void muscleCounts;
    return [groupId, { id: groupId, label: group.label, primary: primary.size, total: total.size }];
  }));
}

/** Accessible text describing the regions an exercise trains. */
export function exerciseAnatomySummary(exerciseOrName) {
  const breakdown = exerciseMuscleBreakdown(exerciseOrName);
  if (!breakdown.hasData) return 'No muscle mapping is available for this exercise.';
  const parts = [];
  if (breakdown.primary.length) parts.push(`Primary: ${breakdown.primaryLabels.join(', ')}`);
  if (breakdown.secondary.length) parts.push(`Secondary: ${breakdown.secondaryLabels.join(', ')}`);
  if (breakdown.supporting.length) parts.push(`Supporting: ${breakdown.supportingLabels.join(', ')}`);
  return parts.join('. ');
}
