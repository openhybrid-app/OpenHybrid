// @ts-check
// =============================================================================
// STRICT ANCHOR/PERFORMED EVIDENCE MATCHING
// (docs/design/advanced-programming-0.41/m1/src/progression/anchor-matching.js)
//
// One-to-one evidence matching for progression anchors. Structured evidence
// matches exact canonical set/block identities and must also match the
// prescribed role/class, shape, measurement fields, load mode/fields,
// convention/equipment identity, independent sides and structured segments.
// Positional fallback is reserved for genuine legacy rows with no canonical
// identities and a validated compatible straight-set structure. Invalid or
// contradictory evidence fails closed with deterministic details.
// =============================================================================
import { isValidId } from '../prescription/identity.js';

const STRUCTURE_CLASSES = new Set(['drop', 'restPause', 'myoRep', 'cluster']);
const VALID_SHAPES = new Set(['reps', 'time', 'distance']);
const VALID_LOAD_MODES = new Set(['weighted', 'bodyweight', 'assisted', 'banded', 'addedLoad']);
const VALID_BANDS = new Set(['L', 'M', 'H']);

function isRecord(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function truthyCompleted(value) {
  return value === true || value === 'true' || value === 1 || value === '1' || value === 'on' || value === 'c';
}

function isWarmupSet(set) {
  return set?.class === 'warmup' || set?.isWarmup === true || String(set?.type || '').toUpperCase() === 'W';
}

function explicitIncompleteSet(set) {
  if (Object.prototype.hasOwnProperty.call(set, 'completed')) {
    return set.completed !== undefined && set.completed !== null && !truthyCompleted(set.completed);
  }
  if (Object.prototype.hasOwnProperty.call(set, 'c')) {
    return set.c !== undefined && set.c !== null && !truthyCompleted(set.c);
  }
  return false;
}

function presentIdentity(value) {
  return value !== undefined && value !== null && value !== '';
}

function finiteNumber(value) {
  if (value === undefined || value === null || value === '' || Array.isArray(value) || typeof value === 'boolean') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function integerNumber(value) {
  const n = finiteNumber(value);
  return n != null && Number.isInteger(n) ? n : null;
}

function hasValue(value) {
  return value !== undefined && value !== null && value !== '';
}

function readNumericField(record, keys) {
  let present = false;
  let value = null;
  for (const key of keys) {
    const raw = record?.[key];
    if (!hasValue(raw)) continue;
    present = true;
    const parsed = finiteNumber(raw);
    if (parsed == null) return { present, valid: false, value: null };
    if (value == null) value = parsed;
    else if (Math.abs(value - parsed) > 1e-9) return { present, valid: false, value: null };
  }
  return { present, valid: true, value };
}

function hasAnyField(record, keys) {
  return keys.some((key) => hasValue(record?.[key]));
}

function inferredPerformedClass(set) {
  if (set?.class != null && set.class !== '') return String(set.class);
  const type = String(set?.type || '').toUpperCase();
  if (type === 'W') return 'warmup';
  if (type === 'D') return 'drop';
  return 'working';
}

function expectedBasis(context) {
  if (context?.basis != null && context.basis !== '') return String(context.basis);
  if (typeof context?.conventionKey === 'string') {
    const parts = context.conventionKey.split('|');
    if (parts.length >= 3 && parts[1]) return parts[1];
  }
  return 'standard';
}

function validateShapeAndMeasurements(rawSet, setId, expectedShape, expectedClass, allowIncomplete = false) {
  const rawShape = rawSet.shape;
  if (hasValue(rawShape) && String(rawShape) !== expectedShape) {
    return { reason: 'shape-mismatch', detail: { setId, shape: String(rawShape), expectedShape } };
  }
  if (!VALID_SHAPES.has(expectedShape)) {
    return { reason: 'invalid-measurement', detail: { setId, reason: 'unsupported-destination-shape', expectedShape } };
  }
  const structured = STRUCTURE_CLASSES.has(expectedClass);
  const hasSides = rawSet.sides !== undefined && rawSet.sides !== null && rawSet.sides !== '';
  const requireParentMeasurement = !structured && !hasSides && !allowIncomplete;
  if (expectedShape === 'reps') {
    if (hasAnyField(rawSet, ['durationSec', 'sec', 'distanceM', 'dist'])) {
      return { reason: 'measurement-mismatch', detail: { setId, reason: 'non-reps-measurement-on-reps-anchor' } };
    }
    const reps = integerNumber(rawSet.reps ?? rawSet.r);
    if (reps == null) {
      if (hasAnyField(rawSet, ['reps', 'r']) || requireParentMeasurement) {
        return { reason: 'invalid-measurement', detail: { setId, measurement: 'reps' } };
      }
    } else if (reps < 1 || reps > 10000) {
      return { reason: 'invalid-measurement', detail: { setId, measurement: 'reps' } };
    }
    return null;
  }
  if (expectedShape === 'time') {
    if (hasAnyField(rawSet, ['reps', 'r', 'distanceM', 'dist'])) {
      return { reason: 'measurement-mismatch', detail: { setId, reason: 'conflicting-measurement-on-time-anchor' } };
    }
    const duration = integerNumber(rawSet.durationSec ?? rawSet.sec);
    if (duration == null) {
      if (hasAnyField(rawSet, ['durationSec', 'sec']) || requireParentMeasurement) {
        return { reason: 'invalid-measurement', detail: { setId, measurement: 'durationSec' } };
      }
    } else if (duration < 1 || duration > 86400) {
      return { reason: 'invalid-measurement', detail: { setId, measurement: 'durationSec' } };
    }
    return null;
  }
  if (hasAnyField(rawSet, ['reps', 'r', 'durationSec', 'sec'])) {
    return { reason: 'measurement-mismatch', detail: { setId, reason: 'conflicting-measurement-on-distance-anchor' } };
  }
  const distance = finiteNumber(rawSet.distanceM ?? rawSet.dist);
  if (distance == null) {
    if (hasAnyField(rawSet, ['distanceM', 'dist']) || requireParentMeasurement) {
      return { reason: 'invalid-measurement', detail: { setId, measurement: 'distanceM' } };
    }
  } else if (!(distance > 0) || distance > 100000) {
    return { reason: 'invalid-measurement', detail: { setId, measurement: 'distanceM' } };
  }
  return null;
}

function validateLoadEvidence(rawSet, setId, expectedMode, allowIncomplete = false) {
  if (!VALID_LOAD_MODES.has(expectedMode)) {
    return { reason: 'load-mode-mismatch', detail: { setId, expectedLoadMode: expectedMode } };
  }
  const modeProvided = hasValue(rawSet.loadMode);
  const rawMode = modeProvided ? String(rawSet.loadMode) : (allowIncomplete ? expectedMode : 'weighted');
  if (rawMode !== expectedMode) {
    return { reason: 'load-mode-mismatch', detail: { setId, loadMode: rawMode, expectedLoadMode: expectedMode } };
  }
  const load = readNumericField(rawSet, ['loadKg', 'w', 'weightKg']);
  const assist = readNumericField(rawSet, ['assistKg']);
  const assistPresent = hasAnyField(rawSet, ['assistKg']);
  const bandPresent = hasValue(rawSet.band);
  const bandValue = bandPresent ? String(rawSet.band) : null;
  const hasSides = rawSet.sides !== undefined && rawSet.sides !== null && rawSet.sides !== '';

  if (expectedMode === 'weighted') {
    if (load.present) {
      if (!load.valid || !(Number(load.value) > 0) || Number(load.value) > 1500) {
        return { reason: 'invalid-load-evidence', detail: { setId, field: 'loadKg' } };
      }
    } else if (!hasSides && !allowIncomplete) {
      return { reason: 'missing-load', detail: { setId, field: 'loadKg' } };
    }
    if (assistPresent || bandPresent) {
      return { reason: 'invalid-load-evidence', detail: { setId, field: assistPresent ? 'assistKg' : 'band' } };
    }
    return null;
  }
  if (expectedMode === 'addedLoad') {
    if (load.present) {
      if (!load.valid || Number(load.value) < 0 || Number(load.value) > 500) {
        return { reason: 'invalid-load-evidence', detail: { setId, field: 'addedLoadKg' } };
      }
    } else if (!hasSides && !allowIncomplete) {
      return { reason: 'missing-load', detail: { setId, field: 'addedLoadKg' } };
    }
    if (assistPresent || bandPresent) {
      return { reason: 'invalid-load-evidence', detail: { setId, field: assistPresent ? 'assistKg' : 'band' } };
    }
    return null;
  }
  if (expectedMode === 'bodyweight') {
    if (load.present && (!load.valid || Number(load.value) !== 0)) {
      return { reason: 'invalid-load-evidence', detail: { setId, field: 'loadKg' } };
    }
    if (assistPresent && (!assist.valid || Number(assist.value) !== 0)) {
      return { reason: 'invalid-load-evidence', detail: { setId, field: 'assistKg' } };
    }
    if (bandPresent) {
      return { reason: 'invalid-load-evidence', detail: { setId, field: 'band' } };
    }
    return null;
  }
  if (expectedMode === 'assisted') {
    if (load.present && (!load.valid || Number(load.value) !== 0)) {
      return { reason: 'invalid-load-evidence', detail: { setId, field: 'loadKg' } };
    }
    if (assistPresent && (!assist.valid || Number(assist.value) < 0 || Number(assist.value) > 500)) {
      return { reason: 'invalid-load-evidence', detail: { setId, field: 'assistKg' } };
    }
    if (bandPresent && !VALID_BANDS.has(bandValue)) {
      return { reason: 'invalid-load-evidence', detail: { setId, field: 'band' } };
    }
    if (!assistPresent && !bandPresent) {
      if (allowIncomplete) return null;
      return { reason: 'missing-assist', detail: { setId } };
    }
    return null;
  }
  // banded
  if (assistPresent && (!assist.valid || Number(assist.value) !== 0)) {
    return { reason: 'invalid-load-evidence', detail: { setId, field: 'assistKg' } };
  }
  if (bandPresent && !VALID_BANDS.has(bandValue)) {
    return { reason: 'invalid-load-evidence', detail: { setId, field: 'band' } };
  }
  if (load.present && (!load.valid || Number(load.value) < 0 || Number(load.value) > 500)) {
    return { reason: 'invalid-load-evidence', detail: { setId, field: 'loadKg' } };
  }
  if (!bandPresent && !load.present) {
    if (allowIncomplete) return null;
    return { reason: 'invalid-load-evidence', detail: { setId, field: 'band' } };
  }
  return null;
}

function validateMetadata(rawSet, context, setId) {
  const check = (field, expected, reason) => {
    if (!hasValue(rawSet[field])) return null;
    if (String(rawSet[field]) !== String(expected == null ? '' : expected)) {
      return { reason, detail: { setId, field, value: rawSet[field], expected: expected ?? null } };
    }
    return null;
  };
  const setup = check('setupId', context?.setupId ?? null, 'setup-mismatch');
  if (setup) return setup;
  const environment = check('equipmentProfileId', context?.equipmentProfileId ?? null, 'environment-mismatch');
  if (environment) return environment;
  const conventionKey = hasValue(rawSet.conventionKey)
    ? String(rawSet.conventionKey) === String(context?.conventionKey == null || context.conventionKey === '' ? 'legacy' : context.conventionKey)
    : true;
  if (!conventionKey) return { reason: 'convention-mismatch', detail: { setId, field: 'conventionKey' } };
  const targetSignature = check('targetSignature', context?.targetSignature ?? null, 'target-mismatch');
  if (targetSignature) return targetSignature;
  const basis = check('basis', expectedBasis(context), 'convention-mismatch');
  if (basis) return basis;
  if (context?.loadClass != null) {
    const loadClass = check('loadClass', context.loadClass, 'convention-mismatch');
    if (loadClass) return loadClass;
  }
  if (context?.calcCohort != null) {
    const calcCohort = check('calcCohort', context.calcCohort, 'convention-mismatch');
    if (calcCohort) return calcCohort;
  }
  return null;
}

function validateSideMeasurement(side, sideName, setId, expectedShape, expectedMode, requireMeasurement) {
  if (expectedShape === 'reps') {
    if (hasAnyField(side, ['durationSec', 'sec', 'distanceM', 'dist'])) {
      return { reason: 'measurement-mismatch', detail: { setId, side: sideName, reason: 'conflicting-side-measurement' } };
    }
    const reps = integerNumber(side.reps ?? side.r);
    if (reps == null) {
      if (hasAnyField(side, ['reps', 'r']) || requireMeasurement) {
        return { reason: 'invalid-measurement', detail: { setId, side: sideName, measurement: 'reps' } };
      }
    } else if (reps < 1 || reps > 10000) {
      return { reason: 'invalid-measurement', detail: { setId, side: sideName, measurement: 'reps' } };
    }
  } else if (expectedShape === 'time') {
    if (hasAnyField(side, ['reps', 'r', 'distanceM', 'dist'])) {
      return { reason: 'measurement-mismatch', detail: { setId, side: sideName, reason: 'conflicting-side-measurement' } };
    }
    const duration = integerNumber(side.durationSec ?? side.sec);
    if (duration == null) {
      if (hasAnyField(side, ['durationSec', 'sec']) || requireMeasurement) {
        return { reason: 'invalid-measurement', detail: { setId, side: sideName, measurement: 'durationSec' } };
      }
    } else if (duration < 1 || duration > 86400) {
      return { reason: 'invalid-measurement', detail: { setId, side: sideName, measurement: 'durationSec' } };
    }
  } else {
    if (hasAnyField(side, ['reps', 'r', 'durationSec', 'sec'])) {
      return { reason: 'measurement-mismatch', detail: { setId, side: sideName, reason: 'conflicting-side-measurement' } };
    }
    const distance = finiteNumber(side.distanceM ?? side.dist);
    if (distance == null) {
      if (hasAnyField(side, ['distanceM', 'dist']) || requireMeasurement) {
        return { reason: 'invalid-measurement', detail: { setId, side: sideName, measurement: 'distanceM' } };
      }
    } else if (!(distance > 0) || distance > 100000) {
      return { reason: 'invalid-measurement', detail: { setId, side: sideName, measurement: 'distanceM' } };
    }
  }
  const load = readNumericField(side, ['loadKg', 'w', 'weightKg']);
  if (load.present && !load.valid) {
    return { reason: 'invalid-load-evidence', detail: { setId, side: sideName, field: 'loadKg' } };
  }
  if (load.present) {
    if (expectedMode === 'weighted' && (!(Number(load.value) > 0) || Number(load.value) > 1500)) {
      return { reason: 'invalid-load-evidence', detail: { setId, side: sideName, field: 'loadKg' } };
    }
    if (expectedMode === 'addedLoad' && (Number(load.value) < 0 || Number(load.value) > 500)) {
      return { reason: 'invalid-load-evidence', detail: { setId, side: sideName, field: 'loadKg' } };
    }
    if (['bodyweight', 'assisted', 'banded'].includes(expectedMode) && Number(load.value) !== 0) {
      return { reason: 'invalid-load-evidence', detail: { setId, side: sideName, field: 'loadKg' } };
    }
  }
  return null;
}

function validateIndependentSides(rawSet, setId, expectedShape, expectedMode, requireCompletion) {
  if (rawSet.sides === undefined || rawSet.sides === null || rawSet.sides === '') return null;
  if (!isRecord(rawSet.sides)) {
    return { reason: 'invalid-independent-sides', detail: { setId } };
  }
  const left = rawSet.sides.left;
  const right = rawSet.sides.right;
  if (!isRecord(left) || !isRecord(right)) {
    return {
      reason: requireCompletion ? 'incomplete-independent-side' : 'invalid-independent-sides',
      detail: { setId, side: !isRecord(left) ? 'left' : 'right' },
    };
  }
  const leftComplete = truthyCompleted(left.completed ?? left.c);
  const rightComplete = truthyCompleted(right.completed ?? right.c);
  for (const [sideName, side, complete] of /** @type {Array<[string, any, boolean]>} */ ([
    ['left', left, leftComplete], ['right', right, rightComplete],
  ])) {
    const sideError = validateSideMeasurement(side, sideName, setId, expectedShape, expectedMode, complete);
    if (sideError) return sideError;
    if (!complete && requireCompletion) {
      return { reason: 'incomplete-independent-side', detail: { setId, side: sideName } };
    }
  }
  if (requireCompletion && (!leftComplete || !rightComplete)) {
    return { reason: 'incomplete-independent-side', detail: { setId } };
  }
  if (leftComplete && rightComplete) {
    const leftLoad = readNumericField(left, ['loadKg', 'w', 'weightKg']);
    const rightLoad = readNumericField(right, ['loadKg', 'w', 'weightKg']);
    if (leftLoad.present && rightLoad.present && leftLoad.valid && rightLoad.valid) {
      if (Math.abs(Number(leftLoad.value) - Number(rightLoad.value)) > 1e-9) {
        return { reason: 'mixed-independent-sides', detail: { setId, sideField: 'loadKg' } };
      }
      const parentLoad = readNumericField(rawSet, ['loadKg', 'w', 'weightKg']);
      if (parentLoad.present && parentLoad.valid
        && Math.abs(Number(parentLoad.value) - Number(leftLoad.value)) > 1e-9) {
        return { reason: 'mixed-independent-sides', detail: { setId, sideField: 'parent-load' } };
      }
    }
  }
  return null;
}

function validateSegmentMeasurements(segment, setId, segmentIndex, expectedShape, expectedMode, complete) {
  const detailBase = { setId, segmentIndex };
  if (expectedShape === 'reps') {
    if (hasAnyField(segment, ['durationSec', 'sec', 'distanceM', 'dist'])) {
      return { reason: 'measurement-mismatch', detail: { ...detailBase, reason: 'conflicting-segment-measurement' } };
    }
    const reps = integerNumber(segment.reps ?? segment.r);
    if (reps == null) {
      if (complete || hasAnyField(segment, ['reps', 'r'])) {
        return { reason: 'invalid-measurement', detail: { ...detailBase, measurement: 'reps' } };
      }
    } else if (reps < 1 || reps > 10000) {
      return { reason: 'invalid-measurement', detail: { ...detailBase, measurement: 'reps' } };
    }
  } else if (expectedShape === 'time') {
    if (hasAnyField(segment, ['reps', 'r', 'distanceM', 'dist'])) {
      return { reason: 'measurement-mismatch', detail: { ...detailBase, reason: 'conflicting-segment-measurement' } };
    }
    const duration = integerNumber(segment.durationSec ?? segment.sec);
    if (duration == null) {
      if (complete || hasAnyField(segment, ['durationSec', 'sec'])) {
        return { reason: 'invalid-measurement', detail: { ...detailBase, measurement: 'durationSec' } };
      }
    } else if (duration < 1 || duration > 86400) {
      return { reason: 'invalid-measurement', detail: { ...detailBase, measurement: 'durationSec' } };
    }
  } else {
    if (hasAnyField(segment, ['reps', 'r', 'durationSec', 'sec'])) {
      return { reason: 'measurement-mismatch', detail: { ...detailBase, reason: 'conflicting-segment-measurement' } };
    }
    const distance = finiteNumber(segment.distanceM ?? segment.dist);
    if (distance == null) {
      if (complete || hasAnyField(segment, ['distanceM', 'dist'])) {
        return { reason: 'invalid-measurement', detail: { ...detailBase, measurement: 'distanceM' } };
      }
    } else if (!(distance > 0) || distance > 100000) {
      return { reason: 'invalid-measurement', detail: { ...detailBase, measurement: 'distanceM' } };
    }
  }
  const load = readNumericField(segment, ['loadKg', 'w', 'weightKg']);
  if (load.present) {
    if (!load.valid) {
      return { reason: 'invalid-load-evidence', detail: { ...detailBase, field: 'loadKg' } };
    }
    if (expectedMode === 'weighted' && (!(Number(load.value) > 0) || Number(load.value) > 1500)) {
      return { reason: 'invalid-load-evidence', detail: { ...detailBase, field: 'loadKg' } };
    }
    if (expectedMode === 'addedLoad' && (Number(load.value) < 0 || Number(load.value) > 500)) {
      return { reason: 'invalid-load-evidence', detail: { ...detailBase, field: 'loadKg' } };
    }
    if (['bodyweight', 'assisted', 'banded'].includes(expectedMode) && Number(load.value) !== 0) {
      return { reason: 'invalid-load-evidence', detail: { ...detailBase, field: 'loadKg' } };
    }
  }
  return null;
}

function validateSegments(rawSet, setId, expectedClass, expectedShape, expectedMode, allowIncomplete = false) {
  const structure = STRUCTURE_CLASSES.has(expectedClass);
  const rawSegments = rawSet.segments;
  if (!structure) {
    if (rawSegments != null) {
      if (!Array.isArray(rawSegments) || rawSegments.length > 0) {
        return { reason: 'invalid-segment-evidence', detail: { setId, reason: 'unexpected-segments' } };
      }
    }
    return null;
  }
  if ((rawSegments === undefined || rawSegments === null) && allowIncomplete) return null;
  if (!Array.isArray(rawSegments) || rawSegments.length < 1 || rawSegments.length > 12) {
    return { reason: 'invalid-segment-evidence', detail: { setId, reason: 'segment-count' } };
  }
  const expectedKind = expectedClass === 'drop' ? 'drop' : expectedClass === 'cluster' ? 'clusterPiece' : 'miniSet';
  const seenPerformed = new Set();
  const seenPrescribed = new Set();
  for (let index = 0; index < rawSegments.length; index += 1) {
    const segment = rawSegments[index];
    if (!isRecord(segment)) {
      return { reason: 'invalid-segment-evidence', detail: { setId, segmentIndex: index, reason: 'not-record' } };
    }
    const kind = String(segment.kind || '');
    if (kind !== expectedKind) {
      return { reason: 'segment-kind-mismatch', detail: { setId, segmentIndex: index, kind, expectedKind } };
    }
    if (presentIdentity(segment.performedSegmentId)) {
      if (typeof segment.performedSegmentId !== 'string' || !isValidId(segment.performedSegmentId, 'performedSegment')) {
        return { reason: 'invalid-segment-evidence', detail: { setId, segmentIndex: index, field: 'performedSegmentId' } };
      }
      if (seenPerformed.has(segment.performedSegmentId)) {
        return { reason: 'duplicate-segment-identity', detail: { setId, segmentIndex: index, performedSegmentId: segment.performedSegmentId } };
      }
      seenPerformed.add(segment.performedSegmentId);
    }
    if (presentIdentity(segment.segmentId)) {
      if (typeof segment.segmentId !== 'string' || !isValidId(segment.segmentId, 'segment')) {
        return { reason: 'invalid-segment-evidence', detail: { setId, segmentIndex: index, field: 'segmentId' } };
      }
      if (seenPrescribed.has(segment.segmentId)) {
        return { reason: 'duplicate-segment-identity', detail: { setId, segmentIndex: index, segmentId: segment.segmentId } };
      }
      seenPrescribed.add(segment.segmentId);
    }
    const completedRaw = segment.completed ?? segment.c;
    if (completedRaw === undefined || completedRaw === null) {
      return { reason: 'invalid-segment-evidence', detail: { setId, segmentIndex: index, reason: 'missing-completed' } };
    }
    const complete = truthyCompleted(completedRaw);
    const segmentError = validateSegmentMeasurements(segment, setId, index, expectedShape, expectedMode, complete);
    if (segmentError) return segmentError;
  }
  return null;
}

function validatePerformedSetCompatibility(rawSet, destinationSet, shape, context, isAnchor) {
  const setId = String(destinationSet.setId);
  const expectedClass = String(destinationSet.class || 'working');
  const performedClass = inferredPerformedClass(rawSet);
  if (performedClass !== expectedClass) {
    return { reason: 'class-mismatch', detail: { setId, class: performedClass, expectedClass } };
  }
  const incompleteNonAnchor = !isAnchor && explicitIncompleteSet(rawSet);
  const expectedShape = String(destinationSet.shape || shape || 'reps');
  const shapeError = validateShapeAndMeasurements(rawSet, setId, expectedShape, expectedClass, incompleteNonAnchor);
  if (shapeError) return shapeError;
  const expectedMode = String(destinationSet.loadMode || 'weighted');
  const loadError = validateLoadEvidence(rawSet, setId, expectedMode, incompleteNonAnchor);
  if (loadError) return loadError;
  const metadataError = validateMetadata(rawSet, context, setId);
  if (metadataError) return metadataError;
  const sidesError = validateIndependentSides(rawSet, setId, expectedShape, expectedMode, isAnchor);
  if (sidesError) return sidesError;
  const segmentError = validateSegments(rawSet, setId, expectedClass, expectedShape, expectedMode, incompleteNonAnchor);
  if (segmentError) return segmentError;
  return null;
}

/** @param {string} reason @param {Record<string, any>} [detail] @returns {{ ok: false, reason: string, [key: string]: any }} */
function fail(reason, detail = {}) {
  return /** @type {any} */ ({ ok: false, ...detail, reason });
}

/**
 * Match performed sets in one occurrence to prescribed anchor sets one-to-one.
 * @param {any} row
 * @param {any[]} anchors
 * @param {any[]} destinationSets
 * @param {'reps'|'time'|'distance'} [shape]
 * @param {Record<string, any>} [compatibilityContext]
 * @returns {{ ok: true, sets: any[] } | { ok: false, reason: string, [key: string]: any }}
 */
export function matchPerformedAnchors(row, anchors, destinationSets, shape = 'reps', compatibilityContext = {}) {
  if (!Array.isArray(anchors) || anchors.length === 0) {
    return fail('missing-anchor-definition');
  }
  if (!Array.isArray(destinationSets) || destinationSets.length === 0) {
    return fail('missing-anchor-definition');
  }
  const anchorById = new Map();
  const anchorBlockIds = new Set();
  for (const anchor of anchors) {
    if (!isRecord(anchor) || !isValidId(anchor.setId, 'pxs')) {
      return fail('invalid-anchor-identity');
    }
    if (!isValidId(anchor.blockId, 'pxb')) {
      return fail('invalid-anchor-identity', { setId: anchor.setId });
    }
    if (anchorById.has(anchor.setId)) {
      return fail('ambiguous-anchor-identity', { setId: anchor.setId });
    }
    anchorById.set(anchor.setId, anchor);
    anchorBlockIds.add(anchor.blockId);
  }

  const destinationById = new Map();
  const destinationBlockIds = new Set();
  for (const destinationSet of destinationSets) {
    if (!isRecord(destinationSet)) return fail('invalid-destination-identity');
    if (!isValidId(destinationSet.setId, 'pxs')) {
      return fail('invalid-anchor-identity', { setId: destinationSet.setId ?? null });
    }
    if (destinationById.has(destinationSet.setId)) {
      return fail('ambiguous-anchor-identity', { setId: destinationSet.setId });
    }
    if (!isValidId(destinationSet.blockId, 'pxb')) {
      return fail('invalid-anchor-identity', { setId: destinationSet.setId, blockId: destinationSet.blockId ?? null });
    }
    destinationById.set(destinationSet.setId, destinationSet);
    destinationBlockIds.add(destinationSet.blockId);
  }

  if (!Array.isArray(row?.sets) || row.sets.length === 0) {
    return fail('missing-evidence-sets');
  }

  const entries = [];
  const seenIds = new Set();
  const seenPerformedIds = new Set();
  let hasAnyCanonicalIdentity = false;
  for (const rawSet of row.sets) {
    if (!isRecord(rawSet)) return fail('invalid-evidence-set');
    const hasSetId = presentIdentity(rawSet.setId);
    const hasBlockId = presentIdentity(rawSet.blockId);
    const hasPerformedSetId = presentIdentity(rawSet.performedSetId);
    let setId = null;
    let blockId = null;
    if (hasSetId) {
      if (typeof rawSet.setId !== 'string' || !isValidId(rawSet.setId, 'pxs')) {
        return fail('invalid-evidence-identity', { setId: rawSet.setId ?? null });
      }
      setId = rawSet.setId;
    }
    if (hasBlockId) {
      if (typeof rawSet.blockId !== 'string' || !isValidId(rawSet.blockId, 'pxb')) {
        return fail('invalid-evidence-identity', { blockId: rawSet.blockId ?? null });
      }
      blockId = rawSet.blockId;
    }
    if (hasPerformedSetId) {
      if (typeof rawSet.performedSetId !== 'string' || !isValidId(rawSet.performedSetId, 'performedSet')) {
        return fail('invalid-evidence-identity', { performedSetId: rawSet.performedSetId ?? null });
      }
      if (seenPerformedIds.has(rawSet.performedSetId)) {
        return fail('duplicate-evidence-set', { performedSetId: rawSet.performedSetId });
      }
      seenPerformedIds.add(rawSet.performedSetId);
    }
    if (hasSetId || hasBlockId || hasPerformedSetId) hasAnyCanonicalIdentity = true;
    if (setId != null) {
      if (seenIds.has(setId)) return fail('duplicate-evidence-set', { setId });
      seenIds.add(setId);
      if (anchorById.has(setId) && isWarmupSet(rawSet)) {
        return fail('warmup-anchor-conflict', { setId });
      }
      if (destinationById.has(setId) && blockId != null
        && blockId !== destinationById.get(setId).blockId) {
        return fail('block-mismatch', { setId, blockId, expectedBlockId: destinationById.get(setId).blockId });
      }
    }
    entries.push({ set: rawSet, setId, blockId, warmup: isWarmupSet(rawSet) });
  }

  if (hasAnyCanonicalIdentity) {
    const mapped = new Map();
    const extras = [];
    for (const entry of entries) {
      const destinationSet = entry.setId == null ? null : destinationById.get(entry.setId);
      if (entry.warmup) {
        if (entry.setId == null) continue;
        if (!destinationSet) {
          if (entry.blockId != null && !destinationBlockIds.has(entry.blockId)) continue;
          extras.push(entry.setId);
          continue;
        }
        if (entry.blockId != null && entry.blockId !== destinationSet.blockId) {
          return fail('block-mismatch', { setId: entry.setId, blockId: entry.blockId, expectedBlockId: destinationSet.blockId });
        }
        if (entry.set.exerciseId != null && destinationSet.exerciseId != null
          && String(entry.set.exerciseId) !== String(destinationSet.exerciseId)) {
          return fail('exercise-mismatch', { setId: entry.setId, exerciseId: entry.set.exerciseId });
        }
        const compatibilityError = validatePerformedSetCompatibility(entry.set, destinationSet, shape, compatibilityContext, false);
        if (compatibilityError) return fail(compatibilityError.reason, compatibilityError.detail);
        continue;
      }
      if (entry.setId == null) {
        if (entry.blockId != null && !destinationBlockIds.has(entry.blockId)) continue;
        return fail('missing-evidence-identity');
      }
      if (!destinationSet) {
        if (entry.blockId != null && !destinationBlockIds.has(entry.blockId)) {
          // Canonical block identity explicitly belongs to another block in the
          // same session; it is out of scope for this destination and cannot
          // contaminate this block's anchors.
          continue;
        }
        if (compatibilityContext?.deload === true && entry.blockId != null
          && destinationBlockIds.has(entry.blockId)) {
          // Planned deload volume reduction legitimately has fewer destination
          // sets than the prior full-volume session in the same block. Ignore
          // only those same-block extra ids while the deload guard is active.
          continue;
        }
        extras.push(entry.setId);
        continue;
      }
      if (entry.blockId != null && entry.blockId !== destinationSet.blockId) {
        return fail('block-mismatch', { setId: entry.setId, blockId: entry.blockId, expectedBlockId: destinationSet.blockId });
      }
      if (entry.set.exerciseId != null && destinationSet.exerciseId != null
        && String(entry.set.exerciseId) !== String(destinationSet.exerciseId)) {
        return fail('exercise-mismatch', { setId: entry.setId, exerciseId: entry.set.exerciseId });
      }
      const isAnchor = anchorById.has(entry.setId);
      const compatibilityError = validatePerformedSetCompatibility(entry.set, destinationSet, shape, compatibilityContext, isAnchor);
      if (compatibilityError) return fail(compatibilityError.reason, compatibilityError.detail);
      if (!isAnchor) continue;
      if (!truthyCompleted(entry.set.completed ?? entry.set.c)) {
        return fail('incomplete-anchor-set', { setId: entry.setId });
      }
      mapped.set(entry.setId, entry.set);
    }
    if (extras.length) {
      return fail('unmatched-evidence-set', { extraSetIds: [...new Set(extras)].sort() });
    }
    const matched = [];
    const missing = [];
    for (const anchor of anchors) {
      const set = mapped.get(anchor.setId);
      if (!set) missing.push(anchor.setId);
      else matched.push(set);
    }
    if (missing.length) {
      return fail('missing-anchor-set', { missingSetIds: missing });
    }
    return { ok: true, sets: matched };
  }

  // Genuine legacy positional fallback: no canonical identities anywhere in the
  // performed row, a single destination block, matching counts and compatible
  // straight-set structure.
  if (anchorBlockIds.size !== 1) {
    return fail('ambiguous-legacy-blocks', { blockIds: [...anchorBlockIds].sort() });
  }
  const performed = entries.filter((entry) => !entry.warmup);
  if (performed.length !== anchors.length) {
    return fail('legacy-anchor-count-mismatch', { expectedCount: anchors.length, actualCount: performed.length });
  }
  const matched = [];
  for (let index = 0; index < anchors.length; index += 1) {
    const anchor = anchors[index];
    const destinationSet = destinationById.get(anchor.setId) || anchor;
    const entry = performed[index];
    const set = entry.set;
    if (String(anchor.class || 'working') !== 'working') {
      return fail('legacy-structure-mismatch', { setId: anchor.setId, reason: 'anchor-class-mismatch' });
    }
    if (STRUCTURE_CLASSES.has(String(anchor.class))) {
      return fail('legacy-structure-mismatch', { setId: anchor.setId, reason: 'structured-anchor' });
    }
    const compatibilityError = validatePerformedSetCompatibility(set, destinationSet, shape, compatibilityContext, true);
    if (compatibilityError) return fail(compatibilityError.reason, compatibilityError.detail);
    if (!truthyCompleted(set.completed ?? set.c)) {
      return fail('incomplete-anchor-set', { setId: anchor.setId });
    }
    matched.push(set);
  }
  return { ok: true, sets: matched };
}
