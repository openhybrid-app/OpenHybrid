// @ts-check
// =============================================================================
// COMPARABILITY — shared equipment-setup buckets for analytics and records
//
// v0.19 introduced optional per-exercise setup profiles. Completed sets are
// stamped with the exact setup they were logged on (legacy sets stay
// unstamped in the null bucket; mixed or malformed sessions fail closed).
// Analytics must never compare performance across different setup buckets,
// different loading conventions, or mixed sessions.
//
// This module is the analytics-side adapter over the existing setup owners:
//   • setup identity/uniformity — js/workout/setup-id.js
//   • setup definitions/labels — js/workout/exercise-setups.js
//   • canonical exercise identity — js/exercises/catalog.js
// =============================================================================
import { isValidWorkingSet } from '../set-utils.js';
import { resolveExercise } from '../exercises/catalog.js';
import { uniformSetupIdForSets } from '../workout/setup-id.js';
import { readExerciseSetupState, resolveExerciseSetupContext } from '../workout/exercise-setups.js';

/** Stable key for one equipment comparability bucket (null = legacy/no setup). */
export function setupBucketKey(setupId) {
  return setupId == null ? 'legacy' : `setup:${setupId}`;
}

/**
 * Resolve a stored setup definition (including archived/removed definitions)
 * to its historical label. Unknown ids remain visibly distinct rather than
 * falling back to "no setup".
 */
export function setupLabelFor(state, exerciseName, setupId) {
  if (setupId == null) return '';
  const read = readExerciseSetupState(state, exerciseName);
  const found = read.setups.find((entry) => entry.id === setupId);
  return found?.name || 'Unrecognised setup';
}

/**
 * The exercise's current active setup context, matching the logger/engine
 * history scope. With no setup definitions the context is the legacy null
 * bucket; with definitions but no active selection it is the explicit
 * no-setup bucket (never silently the legacy bucket).
 */
export function activeSetupContext(state, exerciseName) {
  const context = resolveExerciseSetupContext(state, exerciseName);
  const read = readExerciseSetupState(state, exerciseName);
  const configured = read.setups.length > 0;
  const label = context.setup?.name || '';
  return {
    setupId: context.id ?? null,
    setup: context.setup || null,
    label,
    configured,
    displayLabel: label || (configured ? 'No setup' : ''),
  };
}

/**
 * Resolve one exact setup bucket for historical analytics navigation without
 * reading or mutating the athlete's active selection. `setupId === undefined`
 * keeps ordinary active-context behaviour; `null` is the legacy/no-setup
 * bucket; a string resolves archived/removed definitions by their stored id
 * and keeps unknown ids visibly distinct.
 */
export function setupContextFor(state, exerciseName, setupId = undefined) {
  if (setupId === undefined) return activeSetupContext(state, exerciseName);
  const read = readExerciseSetupState(state, exerciseName);
  const context = resolveExerciseSetupContext(state, exerciseName, setupId);
  const setup = context.setup || null;
  const label = setup?.name || (setupId != null && !context.known ? 'Unrecognised setup' : '');
  const configured = read.setups.length > 0 || setupId != null;
  return {
    setupId: context.id ?? null,
    setup,
    label,
    configured,
    displayLabel: label || 'No setup',
    historical: true,
    archived: setup?.archived === true,
    known: context.known !== false,
  };
}

/** Parse a serialized setup bucket key (used by record navigation links). */
export function setupIdFromBucketKey(value) {
  if (value == null) return undefined;
  const text = String(value);
  if (text === 'legacy') return null;
  if (text.startsWith('setup:')) return text.slice('setup:'.length) || null;
  return undefined;
}

/** Human label for one calculation convention bucket. */
export function conventionLabelFor(cohort, cohorts = null) {
  if (cohort === 'legacy') return 'legacy convention';
  const list = cohorts == null
    ? [String(cohort)]
    : [...new Set([...cohorts].filter((entry) => entry !== 'legacy'))].sort();
  if (list.length <= 1) return 'current convention';
  return cohort === list[0] ? 'current convention' : 'saved convention';
}

/**
 * Group one stored session slot's lift entries by canonical exercise identity
 * and combine the working sets before checking setup uniformity.
 *
 * Combining aliases from the same session mirrors v0.19
 * `exercisePerformanceHistory`: if one session logs the same canonical lift on
 * two different setups (or carries a malformed stamp), the grouped occurrence
 * fails closed (`setup.ok === false`) and must not enter a comparable bucket.
 */
export function slotComparableExerciseGroups(slot) {
  /** @type {Map<string, { identity: string, name: string, storedNames: string[], workingSets: any[] }>} */
  const groups = new Map();
  for (const [storedName, sets] of Object.entries(slot?.lifts || {})) {
    if (!Array.isArray(sets)) continue;
    const working = sets.filter(isValidWorkingSet);
    if (!working.length) continue;
    const canonical = resolveExercise(storedName);
    const identity = canonical?.id || `custom:${storedName}`;
    const name = canonical?.name || storedName;
    let group = groups.get(identity);
    if (!group) {
      group = { identity, name, storedNames: [], workingSets: [] };
      groups.set(identity, group);
    }
    group.storedNames.push(storedName);
    group.workingSets.push(...working);
  }
  return [...groups.values()].map((group) => ({
    ...group,
    setup: uniformSetupIdForSets(group.workingSets),
  }));
}

/**
 * Navigation payload for one historical record row/event. The setup bucket is
 * serialized with the same key used by analytics so null (legacy/no setup) is
 * distinguishable from an absent attribute.
 */
export function recordNavigationData(record, fallbackDate = '') {
  const setupId = record?.setupId ?? null;
  return {
    setupKey: setupBucketKey(setupId),
    cohort: record?.cohort ?? 'legacy',
    conventionLabel: record?.conventionLabel || '',
    date: record?.date || record?.bestDate || fallbackDate || '',
  };
}

/** Key for one comparable strength bucket (exercise + setup + convention). */
export function comparableStrengthKey(exerciseId, setupId, cohort) {
  return JSON.stringify([String(exerciseId), setupId == null ? null : String(setupId), String(cohort)]);
}
