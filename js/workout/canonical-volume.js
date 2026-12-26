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

export function conventionForStructured(set) {
  if (isRecord(set?.loadModel)) return set.loadModel;
  if (isRecord(set?.loadConvention)) return set.loadConvention;
  if (isRecord(set?.calc) && set.calc.loadClass) return set.calc;
  return null;
}

export function tonnageMultiplierForConvention(convention, basis) {
  if (isRecord(convention)) {
    const loadClass = convention.loadClass == null ? 'external-load' : String(convention.loadClass);
    if (loadClass !== 'external-load') return convention.optionalAddedResistance === true ? 1 : 0;
    const implementsMoved = finite(convention.implementsMovedPerRep);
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
 * @param {any} set
 */
export function structuredSetMetrics(set) {
  const segments = Array.isArray(set?.segments) ? set.segments : [];
  const shape = structuredSetShape(set);
  const loadMode = String(set?.loadMode || set?.calc?.loadMode || 'weighted');
  const convention = conventionForStructured(set);
  let completedSegments = 0;
  let volumeKg = 0;
  let workSeconds = 0;
  let distanceM = 0;
  const parentLoad = finite(set?.loadKg ?? set?.w) ?? 0;
  for (const segment of segments) {
    if (!isRecord(segment)) continue;
    if (!truthy(segment.completed ?? segment.c)) continue;
    completedSegments += 1;
    if (shape === 'reps') {
      const reps = finite(segment.reps ?? segment.r);
      const load = finite(segment.loadKg ?? segment.w) ?? parentLoad;
      if (reps == null || !Number.isInteger(reps) || reps < 1) continue;
      if ((loadMode === 'weighted' || loadMode === 'addedLoad') && load > 0) {
        const basis = String(segment.basis || set?.basis || 'standard');
        const segConvention = conventionForStructured(segment) || convention;
        volumeKg += load * reps * tonnageMultiplierForConvention(segConvention, basis);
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
    volumeKg: Math.round(volumeKg * 100) / 100,
    workSeconds,
    distanceM,
    anyCompleted: completedSegments > 0,
  };
}
