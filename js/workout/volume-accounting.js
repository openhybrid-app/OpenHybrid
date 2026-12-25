// @ts-check
// =============================================================================
// VOLUME ACCOUNTING (js/workout/volume-accounting.js)
//
// One authoritative working-volume contract for every strength surface.
// Canonical kilograms with full internal precision; callers round only when
// formatting for display.
//
// Policy (aligned with the Advanced Programming accounting contract):
//   - Completed bilateral/full sets: one working set and their full volume.
//   - Completed independent-side sets (both sides complete): one working set
//     and both sides' work counted once.
//   - Partial independent-side sets (one side completed): actual completed
//     side work is preserved in `partialVolumeKg`, but they are NOT a working
//     set and never inflate working volume or set counts.
//   - Warm-ups: never working volume/sets; raw work stays available separately.
//   - Legacy rows without a calculation snapshot keep their exact historical
//     formula (including legacy per-side/basis behaviour).
// =============================================================================
import {
  SET_MODE, isCompletedSet, isWarmupSet, isValidWorkingSet, setModeOf, setVolume,
} from '../set-utils.js';
import { calculateSet, hasSetCalculation } from './set-calculator.js';

/**
 * @param {any} set
 * @returns {{
 *   kind: 'warmup'|'working'|'partial'|'incomplete',
 *   working: boolean,
 *   partial: boolean,
 *   warmup: boolean,
 *   workingSet: number,
 *   partialSet: number,
 *   workingVolumeKg: number,
 *   partialVolumeKg: number,
 *   warmupVolumeKg: number,
 *   volumeKg: number,
 *   shape: string,
 * }}
 */
export function accountStrengthSet(set) {
  const warmup = isWarmupSet(set);
  const calc = hasSetCalculation(set) ? calculateSet(set) : null;
  const partial = !!calc && calc.partial === true && !warmup;
  const working = !partial && !warmup && isValidWorkingSet(set);
  const rawVolume = Number(setVolume(set)) || 0;
  const volumeKg = Number.isFinite(rawVolume) ? rawVolume : 0;
  const shape = calc?.shape || setModeOf(set) || SET_MODE.REPS;
  const kind = warmup ? 'warmup' : working ? 'working' : partial ? 'partial' : 'incomplete';
  return {
    kind,
    working,
    partial,
    warmup,
    workingSet: working ? 1 : 0,
    partialSet: partial ? 1 : 0,
    workingVolumeKg: working ? volumeKg : 0,
    partialVolumeKg: partial ? volumeKg : 0,
    warmupVolumeKg: warmup && isCompletedSet(set) ? volumeKg : 0,
    volumeKg,
    shape,
  };
}

/** @param {any[]} sets */
export function accountStrengthSets(sets) {
  const totals = {
    workingSets: 0,
    partialSets: 0,
    warmupSets: 0,
    workingVolumeKg: 0,
    partialVolumeKg: 0,
    warmupVolumeKg: 0,
    totalLoggedVolumeKg: 0,
  };
  for (const set of Array.isArray(sets) ? sets : []) {
    if (!set || typeof set !== 'object') continue;
    const entry = accountStrengthSet(set);
    totals.workingSets += entry.workingSet;
    totals.partialSets += entry.partialSet;
    if (entry.warmup && isCompletedSet(set)) totals.warmupSets += 1;
    totals.workingVolumeKg += entry.workingVolumeKg;
    totals.partialVolumeKg += entry.partialVolumeKg;
    totals.warmupVolumeKg += entry.warmupVolumeKg;
    totals.totalLoggedVolumeKg += entry.workingVolumeKg + entry.partialVolumeKg + entry.warmupVolumeKg;
  }
  return totals;
}

/**
 * Account a day's `lifts` map, optionally scoped to one session's lift names.
 * @param {Record<string, any[]>} dayLifts
 * @param {{ liftNames?: string[] }} [options]
 */
export function accountStrengthDay(dayLifts, options = {}) {
  const names = Array.isArray(options.liftNames) && options.liftNames.length
    ? options.liftNames
    : Object.keys(dayLifts || {});
  /** @type {Record<string, ReturnType<typeof accountStrengthSets>>} */
  const lifts = {};
  let aggregate = accountStrengthSets([]);
  for (const name of names) {
    const sets = dayLifts?.[name];
    if (!Array.isArray(sets)) continue;
    const totals = accountStrengthSets(sets);
    lifts[name] = totals;
    aggregate = {
      workingSets: aggregate.workingSets + totals.workingSets,
      partialSets: aggregate.partialSets + totals.partialSets,
      warmupSets: aggregate.warmupSets + totals.warmupSets,
      workingVolumeKg: aggregate.workingVolumeKg + totals.workingVolumeKg,
      partialVolumeKg: aggregate.partialVolumeKg + totals.partialVolumeKg,
      warmupVolumeKg: aggregate.warmupVolumeKg + totals.warmupVolumeKg,
      totalLoggedVolumeKg: aggregate.totalLoggedVolumeKg + totals.totalLoggedVolumeKg,
    };
  }
  return { ...aggregate, lifts };
}

/** Working volume only for one set (0 for partial/warm-up/incomplete). */
export function workingSetVolume(set) {
  return accountStrengthSet(set).workingVolumeKg;
}

/** Completed partial-side work separately (0 for full/warm-up/incomplete). */
export function partialSetVolume(set) {
  return accountStrengthSet(set).partialVolumeKg;
}

/** True when the set contributes a complete working set. */
export function isWorkingVolumeSet(set) {
  return accountStrengthSet(set).working;
}
