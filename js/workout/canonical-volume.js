// @ts-check
// Shared structured-set contribution for the legacy set utilities. A parent
// structure counts as one working set-equivalent when at least one segment is
// complete; segment work is summed exactly once using the explicit loading
// convention, never by summing separated reps into a rep/e1RM record.

export const STRUCTURED_CLASSES = Object.freeze(['drop', 'restPause', 'myoRep', 'cluster']);
const STRUCTURED = new Set(STRUCTURED_CLASSES);

const isRecord = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const finite = (value) => {
  if (value == null || value === '' || Array.isArray(value) || typeof value === 'boolean') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};
const truthy = (value) => value === true || value === 'true' || value === 1 || value === '1' || value === 'on' || value === 'c';
const clean = (value) => Math.round((Number(value) || 0) * 1e6) / 1e6;

export function conventionForStructured(set) {
  if (isRecord(set?.loadModel)) return set.loadModel;
  if (isRecord(set?.loadConvention)) return set.loadConvention;
  if (isRecord(set?.calc) && set.calc.loadClass) return set.calc;
  return null;
}

/**
 * Split a loading convention into its independent tonnage factors:
 *   - `implementMultiplier`: how many implements a per-implement entry covers
 *   - `repMultiplier`: paired unilateral per-side repetitions count both sides
 *   - `countsExternal`: whether weighted/added-load volume is countable
 * Both factors multiply; neither is inferred from the other.
 * @param {any} convention
 * @param {string} [basis]
 */
export function structuredConventionMultipliers(convention, basis = 'standard') {
  const conventionBasis = String(convention?.basis || basis || 'standard');
  let implementMultiplier = conventionBasis === 'each' ? 2 : 1;
  let repMultiplier = 1;
  let countsExternal = true;
  let loadClass = 'external-load';
  if (isRecord(convention)) {
    loadClass = convention.loadClass == null ? 'external-load' : String(convention.loadClass);
    if (loadClass === 'external-load') {
      countsExternal = true;
      const entry = convention.weightEntry || convention.weightEntryDefault;
      const moved = finite(convention.implementsMovedPerRep);
      if (moved != null) {
        if (!(moved > 0)) implementMultiplier = 0;
        else implementMultiplier = String(entry || 'combined') === 'per-implement' ? moved : 1;
      } else if (entry != null) {
        implementMultiplier = String(entry) === 'per-implement' ? 2 : 1;
      } else {
        implementMultiplier = conventionBasis === 'each' ? 2 : 1;
      }
    } else {
      // Bodyweight/added/assisted/banded work never counts body mass or
      // assistance as external tonnage; optional added resistance is the one
      // countable external load.
      countsExternal = convention.optionalAddedResistance === true;
      implementMultiplier = 1;
    }
    const laterality = convention.laterality == null ? 'bilateral' : String(convention.laterality);
    const sideStructure = convention.sideStructure == null ? 'paired' : String(convention.sideStructure);
    const paired = laterality !== 'bilateral' && sideStructure === 'paired';
    const repEntry = convention.repEntry || convention.repEntryDefault || 'standard';
    repMultiplier = paired && String(repEntry) === 'per-side' ? 2 : 1;
  }
  return { loadClass, implementMultiplier, repMultiplier, countsExternal };
}

/**
 * Tonnage multiplier for one entry. `basis === 'each'` keeps the published
 * legacy row semantics; explicit conventions always win over the legacy basis.
 */
export function tonnageMultiplierForConvention(convention, basis) {
  const { implementMultiplier, repMultiplier, countsExternal } = structuredConventionMultipliers(convention, basis);
  return countsExternal ? implementMultiplier * repMultiplier : 0;
}

/** Per-side repetition multiplier for conventions with no explicit snapshot. */
export function structuredRepMultiplier(convention, basis = 'standard') {
  return structuredConventionMultipliers(convention, basis).repMultiplier;
}

export function structuredSetShape(set) {
  const shape = String(set?.shape || set?.mode || 'reps');
  return shape === 'time' || shape === 'distance' ? shape : 'reps';
}

/** True when the row is a structured parent row. */
export function isStructuredSetRow(set) {
  return !!set && typeof set === 'object' && STRUCTURED.has(String(set.class || '')) && Array.isArray(set.segments);
}

/**
 * Account the segments of one structured parent row. Never throws.
 * Each completed segment contributes its work exactly once; a parent remains
 * one working set-equivalent no matter how many segments were logged.
 * @param {any} set
 */
export function structuredSetMetrics(set) {
  const segments = Array.isArray(set?.segments) ? set.segments : [];
  const shape = structuredSetShape(set);
  const loadMode = String(set?.loadMode || set?.calc?.loadMode || 'weighted');
  const convention = conventionForStructured(set);
  let completedSegments = 0;
  let volumeKg = 0;
  let totalReps = 0;
  let workSeconds = 0;
  let distanceM = 0;
  const parentLoad = finite(set?.loadKg ?? set?.w);
  for (const segment of segments) {
    if (!isRecord(segment)) continue;
    if (!truthy(segment.completed ?? segment.c)) continue;
    completedSegments += 1;
    if (shape === 'reps') {
      const reps = finite(segment.reps ?? segment.r);
      if (reps == null || !Number.isInteger(reps) || reps < 1) continue;
      const load = finite(segment.loadKg ?? segment.w) ?? parentLoad;
      const basis = String(segment.basis || set?.basis || 'standard');
      const segConvention = conventionForStructured(segment) || convention;
      const { implementMultiplier, repMultiplier, countsExternal } = structuredConventionMultipliers(segConvention, basis);
      const sideExpandedReps = reps * repMultiplier;
      totalReps += sideExpandedReps;
      if ((loadMode === 'weighted' || loadMode === 'addedLoad') && load != null && load > 0 && countsExternal) {
        volumeKg += load * sideExpandedReps * implementMultiplier;
      }
    } else if (shape === 'time') {
      workSeconds += finite(segment.durationSec ?? segment.sec) ?? 0;
    } else {
      distanceM += finite(segment.distanceM ?? segment.dist) ?? 0;
    }
  }
  return {
    shape,
    completedSegments,
    segmentCount: segments.length,
    working: completedSegments > 0,
    workingSetsEquivalent: completedSegments > 0 ? 1 : 0,
    volumeKg: clean(volumeKg),
    totalReps,
    workSeconds,
    distanceM,
    anyCompleted: completedSegments > 0,
  };
}
