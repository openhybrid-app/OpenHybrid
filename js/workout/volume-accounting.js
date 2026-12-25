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

const STRUCTURED_CLASSES = new Set(['drop', 'restPause', 'myoRep', 'cluster']);
const finiteNumber = (value) => {
  if (value == null || value === '' || Array.isArray(value) || typeof value === 'boolean') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};
const truthy = (value) => value === true || value === 'true' || value === 1 || value === '1' || value === 'on' || value === 'c';
const round2 = (value) => Math.round((Number(value) || 0) * 100) / 100;

function conventionOf(set) {
  if (!set || typeof set !== 'object') return null;
  if (set.loadModel && typeof set.loadModel === 'object' && !Array.isArray(set.loadModel)) return set.loadModel;
  if (set.loadConvention && typeof set.loadConvention === 'object' && !Array.isArray(set.loadConvention)) return set.loadConvention;
  if (set.calc && typeof set.calc === 'object' && !Array.isArray(set.calc) && set.calc.loadClass) return set.calc;
  return null;
}

function conventionMultiplier(convention, basis) {
  if (convention && typeof convention === 'object') {
    const loadClass = convention.loadClass == null ? 'external-load' : String(convention.loadClass);
    if (loadClass !== 'external-load') return convention.optionalAddedResistance === true ? 1 : 0;
    const implementsMoved = finiteNumber(convention.implementsMovedPerRep);
    if (implementsMoved != null) {
      if (!(implementsMoved > 0)) return 0;
      return String(convention.weightEntry || convention.weightEntryDefault || 'combined') === 'per-implement'
        ? implementsMoved : 1;
    }
    if (convention.weightEntry != null || convention.weightEntryDefault != null) {
      return String(convention.weightEntry || convention.weightEntryDefault) === 'per-implement' ? 2 : 1;
    }
  }
  return basis === 'each' ? 2 : 1;
}

function structuredSegmentVolume(segment, parent, parentConvention, shape, loadMode) {
  if (shape !== 'reps') return 0;
  if (loadMode !== 'weighted' && loadMode !== 'addedLoad') return 0;
  const reps = finiteNumber(segment?.reps ?? segment?.r);
  if (reps == null || !Number.isInteger(reps) || reps < 1) return 0;
  const weight = finiteNumber(segment?.loadKg ?? segment?.w)
    ?? finiteNumber(parent?.loadKg ?? parent?.w) ?? 0;
  if (!(weight > 0)) return 0;
  const convention = conventionOf(segment) || parentConvention;
  const basis = String(segment?.basis || parent?.basis || 'standard');
  return round2(weight * reps * conventionMultiplier(convention, basis));
}

/** @returns {any} */
function structuredStrengthSet(set, calc, shape, warmup) {
  const segments = Array.isArray(set.segments) ? set.segments : [];
  const completed = segments.filter((segment) => segment && typeof segment === 'object' && truthy(segment.completed ?? segment.c));
  if (!completed.length) {
    return {
      kind: 'incomplete', working: false, partial: false, warmup, workingSet: 0, partialSet: 0,
      workingVolumeKg: 0, partialVolumeKg: 0, warmupVolumeKg: 0, volumeKg: 0, shape, workSeconds: 0, distanceM: 0,
      structured: true, structuredSegmentsIncomplete: segments.length > 0, segmentCount: segments.length, completedSegmentCount: 0,
    };
  }
  const parentConvention = conventionOf(set);
  const loadMode = String(set.loadMode || set.calc?.loadMode || calc?.model?.loadMode || 'weighted');
  let volumeKg = 0;
  let workSeconds = 0;
  let distanceM = 0;
  for (const segment of completed) {
    volumeKg += structuredSegmentVolume(segment, set, parentConvention, shape, loadMode);
    if (shape === 'time') workSeconds += finiteNumber(segment.durationSec ?? segment.sec) || 0;
    if (shape === 'distance') distanceM += finiteNumber(segment.distanceM ?? segment.dist) || 0;
  }
  volumeKg = round2(volumeKg);
  return {
    kind: 'working', working: true, partial: false, warmup,
    workingSet: 1, partialSet: 0,
    workingVolumeKg: volumeKg, partialVolumeKg: 0, warmupVolumeKg: 0,
    volumeKg, shape, workSeconds, distanceM,
    structured: true,
    structuredSegmentsIncomplete: completed.length < segments.length,
    segmentCount: segments.length, completedSegmentCount: completed.length,
  };
}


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
 *   workSeconds: number,
 *   distanceM: number,
 *   structured?: boolean,
 *   structuredSegmentsIncomplete?: boolean,
 *   segmentCount?: number,
 *   completedSegmentCount?: number,
 * }}
 */
export function accountStrengthSet(set) {
  const safeSet = set && typeof set === 'object' ? set : {};
  const warmup = isWarmupSet(safeSet);
  const calc = hasSetCalculation(safeSet) ? calculateSet(safeSet) : null;
  const shape = calc?.shape || safeSet.shape || setModeOf(safeSet) || SET_MODE.REPS;
  if (!warmup && STRUCTURED_CLASSES.has(String(safeSet.class || '')) && Array.isArray(safeSet.segments)) {
    return structuredStrengthSet(safeSet, calc, shape, warmup);
  }
  const partial = !!calc && calc.partial === true && !warmup;
  const working = !partial && !warmup && isValidWorkingSet(safeSet);
  const rawVolume = safeSet ? Number(setVolume(safeSet)) || 0 : 0;
  const volumeKg = Number.isFinite(rawVolume) ? rawVolume : 0;
  const kind = warmup ? 'warmup' : working ? 'working' : partial ? 'partial' : 'incomplete';
  let workSeconds = 0;
  let distanceM = 0;
  if (working && !warmup && !partial) {
    if (shape === SET_MODE.TIME) workSeconds = Number(calc?.seconds) || Number(safeSet.sec) || 0;
    if (shape === SET_MODE.DISTANCE) distanceM = Number(calc?.distanceM) || Number(safeSet.dist) || 0;
  }
  return {
    kind,
    working,
    partial,
    warmup,
    workingSet: working ? 1 : 0,
    partialSet: partial ? 1 : 0,
    workingVolumeKg: working ? volumeKg : 0,
    partialVolumeKg: partial ? volumeKg : 0,
    warmupVolumeKg: warmup && isCompletedSet(safeSet) ? volumeKg : 0,
    volumeKg,
    shape,
    workSeconds,
    distanceM,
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
    workSeconds: 0,
    distanceM: 0,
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
    totals.workSeconds += entry.workSeconds || 0;
    totals.distanceM += entry.distanceM || 0;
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
      workSeconds: aggregate.workSeconds + totals.workSeconds,
      distanceM: aggregate.distanceM + totals.distanceM,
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
