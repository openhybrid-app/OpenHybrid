// @ts-check
// =============================================================================
// SET CONTRIBUTION ACCOUNTING (docs/design/advanced-programming-0.41/m1/src/progression/set-accounting.js)
//
// The single contribution matrix owner for new structured sets and preserved
// legacy accounting. Parent technique structures count one working-set
// equivalent; each completed segment contributes actual volume once; PR/e1RM
// use only the primary/best contiguous segment and never summed separated reps.
// =============================================================================
import {
  isValidWorkingSet, setVolume, isCompletedSet, isWarmupSet, setModeOf, SET_MODE,
} from '../../../../../../js/set-utils.js';
import { calculateSet, hasSetCalculation } from '../../../../../../js/workout/set-calculator.js';
import { recordKindForSet } from '../../../../../../js/strength/records.js';
import { MAX_E1RM_REPS } from '../../../../../../js/strength/e1rm-formula.js';

export const STRUCTURE_ACCOUNTING = Object.freeze(['drop', 'restPause', 'myoRep', 'cluster']);
const STRUCTURE_SET = new Set(STRUCTURE_ACCOUNTING);
const ANCHOR_CLASSES = new Set(['working', 'top', 'amrap', 'failure']);

function isRecord(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}
function finite(v) {
  if (v == null || v === '' || Array.isArray(v) || typeof v === 'boolean') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
function integer(v) {
  const n = finite(v);
  return n != null && Number.isInteger(n) ? n : null;
}
function truthyCompleted(v) {
  return v === true || v === 'true' || v === 1 || v === '1' || v === 'on' || v === 'c';
}

function emptyResult(accountingMode, set) {
  return {
    accountingMode,
    completed: false,
    partial: false,
    warmup: false,
    class: String(set?.class || 'working'),
    shape: String(set?.shape || 'reps'),
    workingSets: 0,
    workingSetEquivalents: 0,
    setEquivalents: 0,
    volumeKg: 0,
    externalVolumeKg: 0,
    partialVolumeKg: 0,
    workSeconds: 0,
    distanceM: 0,
    muscleCredits: 0,
    prEligible: false,
    e1rmEligible: false,
    recordKind: null,
    effortEligible: false,
    effortReadings: 0,
    progressionAnchorEligible: false,
    segmentCount: 0,
    completedSegmentCount: 0,
    legacyTechnique: false,
  };
}

function tonnageMultiplier(basis, convention = null) {
  // Production 0.40.1 loading conventions are explicit: a paired dumbbell
  // convention multiplies by its declared implements only when the entry is
  // per-implement; combined entries are never doubled; weighted bodyweight
  // counts added load only; bodyweight/assisted/banded never contribute
  // external tonnage. Legacy `basis:'each'` remains readable for old rows.
  if (isRecord(convention)) {
    const loadClass = convention.loadClass == null ? 'external-load' : String(convention.loadClass);
    if (loadClass !== 'external-load') {
      return convention.optionalAddedResistance === true ? 1 : 0;
    }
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

function conventionFor(set, fallback = null) {
  if (isRecord(set?.loadModel)) return set.loadModel;
  if (isRecord(set?.loadConvention)) return set.loadConvention;
  return isRecord(fallback) ? fallback : null;
}

function volumeForParts({ shape, reps, loadKg, loadMode, basis, convention = null }) {
  if (shape !== 'reps') return 0;
  const r = integer(reps);
  if (r == null || r < 1) return 0;
  if (loadMode !== 'weighted' && loadMode !== 'addedLoad') return 0;
  const load = finite(loadKg);
  if (load == null || !(load > 0)) return 0;
  return Math.round(load * r * tonnageMultiplier(basis, convention) * 100) / 100;
}

function recordEligibility({
  shape = 'reps', reps = 0, loadKg = 0, loadMode = 'weighted', durationSec = 0, distanceM = 0, convention = null,
} = {}) {
  if (shape === 'time') {
    return { prEligible: (finite(durationSec) || 0) > 0, e1rmEligible: false, recordKind: (finite(durationSec) || 0) > 0 ? 'hold' : null };
  }
  if (shape === 'distance') {
    return { prEligible: (finite(distanceM) || 0) > 0, e1rmEligible: false, recordKind: (finite(distanceM) || 0) > 0 ? 'carry' : null };
  }
  if (loadMode !== 'weighted' && loadMode !== 'addedLoad') {
    return { prEligible: false, e1rmEligible: false, recordKind: null };
  }
  const load = finite(loadKg);
  const r = integer(reps);
  if (!(load > 0) || r == null || r < 1) return { prEligible: false, e1rmEligible: false, recordKind: null };
  if (isRecord(convention)) {
    const loadClass = convention.loadClass == null ? 'external-load' : String(convention.loadClass);
    if (loadClass !== 'external-load') {
      // Production parity: weighted-bodyweight with optional added resistance
      // can record reps, but never e1RM and never external tonnage.
      const repsRecord = convention.optionalAddedResistance === true
        && loadMode === 'weighted'
        && (convention.laterality == null || convention.laterality === 'bilateral'
          || (String(convention.repEntryDefault || convention.repEntry || 'standard') !== 'per-side'));
      return repsRecord
        ? { prEligible: true, e1rmEligible: false, recordKind: 'reps' }
        : { prEligible: false, e1rmEligible: false, recordKind: null };
    }
    if (String(convention.e1rmPolicy || 'external') === 'suppress') {
      return { prEligible: true, e1rmEligible: false, recordKind: 'reps' };
    }
    if (r <= MAX_E1RM_REPS) return { prEligible: true, e1rmEligible: true, recordKind: 'e1rm' };
    return { prEligible: true, e1rmEligible: false, recordKind: 'reps' };
  }
  if (r <= MAX_E1RM_REPS) return { prEligible: true, e1rmEligible: true, recordKind: 'e1rm' };
  return { prEligible: true, e1rmEligible: false, recordKind: 'reps' };
}

function normalizedLoadMode(set) {
  const mode = String(set?.loadMode || set?.calc?.loadMode || 'weighted');
  if (mode === 'bodyweight' || mode === 'assisted' || mode === 'banded' || mode === 'addedLoad' || mode === 'weighted') return mode;
  // Legacy flags remain readable for structured callers that pass them.
  if (set?.bw === true) return 'bodyweight';
  if (set?.band) return 'banded';
  if (set?.assistKg != null) return 'assisted';
  return 'weighted';
}
function normalizedBasis(set) {
  return String(set?.basis || set?.calc?.weightEntry || 'standard');
}

function accountIndependentSides(set, base) {
  const left = set.sides.left;
  const right = set.sides.right;
  const sideDone = (side) => isRecord(side) && truthyCompleted(side.completed ?? side.c) && (
    (finite(side.reps ?? side.r) || 0) > 0 || (finite(side.seconds ?? side.sec) || 0) > 0 || (finite(side.distanceM ?? side.dist) || 0) > 0
  );
  const lDone = sideDone(left);
  const rDone = sideDone(right);
  if (!lDone && !rDone) return base;
  const shape = base.shape;
  const loadMode = base.loadMode;
  const sideMetrics = (side) => ({
    reps: shape === 'reps' ? (integer(side.reps ?? side.r) || 0) : 0,
    loadKg: finite(side.loadKg ?? side.w) ?? 0,
    durationSec: shape === 'time' ? (finite(side.durationSec ?? side.sec) || 0) : 0,
    distanceM: shape === 'distance' ? (finite(side.distanceM ?? side.dist) || 0) : 0,
  });
  const lm = sideMetrics(lDone ? left : {});
  const rm = sideMetrics(rDone ? right : {});
  const convention = conventionFor(set);
  const partialVolume = volumeForParts({ shape, reps: lm.reps, loadKg: lm.loadKg, loadMode, basis: 'standard', convention })
    + volumeForParts({ shape, reps: rm.reps, loadKg: rm.loadKg, loadMode, basis: 'standard', convention });
  if (!(lDone && rDone)) {
    return { ...base, completed: false, partial: true, partialVolumeKg: Math.round(partialVolume * 100) / 100 };
  }
  const resulting = { ...base, completed: true, partial: false };
  if (shape === 'reps') {
    const repsValid = lm.reps > 0 && rm.reps > 0;
    const equal = lm.loadKg === rm.loadKg && lm.reps === rm.reps && repsValid;
    resulting.workingSets = repsValid ? 1 : 0;
    resulting.workingSetEquivalents = resulting.workingSets;
    resulting.setEquivalents = resulting.workingSets;
    resulting.volumeKg = Math.round(partialVolume * 100) / 100;
    resulting.externalVolumeKg = resulting.volumeKg;
    resulting.muscleCredits = resulting.workingSets;
    resulting.effortEligible = resulting.workingSets > 0;
    resulting.effortReadings = resulting.effortEligible ? 1 : 0;
    resulting.progressionAnchorEligible = resulting.workingSets > 0 && !base.warmup && ANCHOR_CLASSES.has(base.class);
    if (equal) {
      const elig = recordEligibility({ shape, reps: lm.reps, loadKg: lm.loadKg, loadMode, convention });
      resulting.prEligible = elig.prEligible;
      resulting.e1rmEligible = elig.e1rmEligible;
      resulting.recordKind = elig.recordKind;
    }
    return resulting;
  }
  if (shape === 'time') {
    const equal = lm.durationSec > 0 && lm.durationSec === rm.durationSec;
    resulting.workSeconds = equal ? lm.durationSec : 0;
    resulting.workingSets = lm.durationSec > 0 && rm.durationSec > 0 ? 1 : 0;
    resulting.workingSetEquivalents = resulting.workingSets;
    resulting.setEquivalents = resulting.workingSets;
    resulting.muscleCredits = resulting.workingSets;
    resulting.effortEligible = resulting.workingSets > 0;
    resulting.effortReadings = resulting.effortEligible ? 1 : 0;
    resulting.progressionAnchorEligible = resulting.workingSets > 0 && !base.warmup && ANCHOR_CLASSES.has(base.class);
    if (equal) {
      resulting.prEligible = true;
      resulting.recordKind = 'hold';
    }
    return resulting;
  }
  const equal = lm.distanceM > 0 && lm.distanceM === rm.distanceM;
  resulting.distanceM = equal ? lm.distanceM : 0;
  resulting.workingSets = lm.distanceM > 0 && rm.distanceM > 0 ? 1 : 0;
  resulting.workingSetEquivalents = resulting.workingSets;
  resulting.setEquivalents = resulting.workingSets;
  resulting.muscleCredits = resulting.workingSets;
  resulting.effortEligible = resulting.workingSets > 0;
  resulting.effortReadings = resulting.effortEligible ? 1 : 0;
  resulting.progressionAnchorEligible = resulting.workingSets > 0 && !base.warmup && ANCHOR_CLASSES.has(base.class);
  if (equal) {
    resulting.prEligible = true;
    resulting.recordKind = 'carry';
  }
  return resulting;
}

function segmentMetrics(segment, parent, shape, loadMode) {
  const reps = shape === 'reps' ? integer(segment.reps ?? segment.r) : null;
  const loadKg = finite(segment.loadKg ?? segment.w) ?? finite(parent.loadKg) ?? 0;
  const durationSec = shape === 'time' ? (finite(segment.durationSec ?? segment.sec) || 0) : 0;
  const distanceM = shape === 'distance' ? (finite(segment.distanceM ?? segment.dist) || 0) : 0;
  const basis = String(segment.basis || parent.basis || 'standard');
  const convention = conventionFor(segment, conventionFor(parent));
  return { reps: reps ?? 0, loadKg, durationSec, distanceM, basis, loadMode, convention };
}

function accountStructure(set, base) {
  const segments = Array.isArray(set.segments) ? set.segments : [];
  const shape = base.shape;
  const loadMode = base.loadMode;
  const completedSegments = segments.filter((segment) => isRecord(segment) && truthyCompleted(segment.completed ?? segment.c));
  if (!completedSegments.length) return { ...base, segmentCount: segments.length, completedSegmentCount: 0 };
  let volume = 0;
  let workSeconds = 0;
  let distanceM = 0;
  const segmentSummaries = [];
  for (const segment of completedSegments) {
    const m = segmentMetrics(segment, set, shape, loadMode);
    const segVolume = volumeForParts({ shape, reps: m.reps, loadKg: m.loadKg, loadMode, basis: m.basis, convention: m.convention });
    volume += segVolume;
    workSeconds += m.durationSec;
    distanceM += m.distanceM;
    segmentSummaries.push({ segment, ...m, volumeKg: segVolume });
  }
  let primary = null;
  if (base.class === 'cluster') {
    // Best single contiguous piece: most reps, earlier order breaks ties.
    for (const entry of segmentSummaries) {
      if (!primary || entry.reps > primary.reps
        || (entry.reps === primary.reps && (Number(entry.segment.order) || 0) < (Number(primary.segment.order) || 0))) {
        primary = entry;
      }
    }
  } else {
    primary = segmentSummaries.find((entry) => Number(entry.segment.order ?? 0) === 0) || segmentSummaries[0];
  }
  const eligibility = primary
    ? recordEligibility({
      shape, reps: primary.reps, loadKg: primary.loadKg, loadMode,
      durationSec: primary.durationSec, distanceM: primary.distanceM,
      convention: primary.convention || conventionFor(set),
    })
    : { prEligible: false, e1rmEligible: false, recordKind: null };
  const result = {
    ...base,
    completed: true,
    partial: completedSegments.length < segments.length,
    workingSets: 1,
    workingSetEquivalents: 1,
    setEquivalents: 1,
    volumeKg: Math.round(volume * 100) / 100,
    externalVolumeKg: Math.round(volume * 100) / 100,
    workSeconds,
    distanceM,
    muscleCredits: base.warmup ? 0 : 1,
    prEligible: !base.warmup && eligibility.prEligible,
    e1rmEligible: !base.warmup && eligibility.e1rmEligible,
    recordKind: base.warmup ? null : eligibility.recordKind,
    effortEligible: !base.warmup,
    effortReadings: base.warmup ? 0 : 1,
    progressionAnchorEligible: !base.warmup && set.progressionEligible === true,
    segmentCount: segments.length,
    completedSegmentCount: completedSegments.length,
  };
  return result;
}

/**
 * Account one structured performed set using the approved contribution matrix.
 * Legacy rows must explicitly use `accountLegacyPerformedSet` (or options.legacy)
 * so historical calculations remain byte-for-byte compatible.
 * @param {any} set
 * @param {{ legacy?: boolean, exerciseName?: string }} [options]
 */
export function accountPerformedSet(set, options = {}) {
  if (options.legacy === true || set?.legacy === true || set?.accountingMode === 'legacy') {
    return accountLegacyPerformedSet(set, options);
  }
  if (!isRecord(set)) return emptyResult('structured', {});
  const cls = String(set.class || 'working');
  const shape = String(set.shape || 'reps');
  const base = emptyResult('structured', set);
  base.class = cls;
  base.shape = shape;
  base.warmup = cls === 'warmup';
  base.loadMode = normalizedLoadMode(set);
  base.basis = normalizedBasis(set);
  if (base.warmup) {
    // Warm-ups never contribute working sets, volume, credits or anchors.
    return { ...base, completed: truthyCompleted(set.completed ?? set.c) };
  }
  const hasSides = isRecord(set.sides) && (isRecord(set.sides.left) || isRecord(set.sides.right));
  if (hasSides) return accountIndependentSides(set, base);

  if (STRUCTURE_SET.has(cls)) {
    base.class = cls;
    return accountStructure(set, base);
  }
  const completed = truthyCompleted(set.completed ?? set.c);
  if (!completed) return base;
  const result = { ...base, completed: true };
  if (shape === 'reps') {
    const reps = integer(set.reps ?? set.r);
    const load = finite(set.loadKg ?? set.w) ?? 0;
    if (reps == null || reps < 1) return result;
    result.workingSets = 1;
    result.workingSetEquivalents = 1;
    result.setEquivalents = 1;
    result.volumeKg = volumeForParts({ shape, reps, loadKg: load, loadMode: base.loadMode, basis: base.basis, convention: conventionFor(set) });
    result.externalVolumeKg = result.volumeKg;
    result.muscleCredits = 1;
    const convention = conventionFor(set);
    const pairedPerSide = isRecord(convention)
      && convention.laterality != null && convention.laterality !== 'bilateral'
      && (convention.sideStructure || 'paired') === 'paired'
      && String(convention.repEntryDefault || convention.repEntry || 'standard') === 'per-side';
    // Production parity: paired per-side repetitions multiply total volume,
    // while e1RM/rep-record eligibility is judged per side (null when odd).
    const eligibilityReps = pairedPerSide ? (reps % 2 === 0 ? reps / 2 : 0) : reps;
    const elig = recordEligibility({ shape, reps: eligibilityReps, loadKg: load, loadMode: base.loadMode, convention });
    result.prEligible = elig.prEligible;
    result.e1rmEligible = elig.e1rmEligible;
    result.recordKind = elig.recordKind;
    result.effortEligible = true;
    result.effortReadings = 1;
    result.progressionAnchorEligible = set.progressionEligible === true
      ? true
      : (set.progressionEligible === false ? false : ANCHOR_CLASSES.has(cls));
    return result;
  }
  if (shape === 'time') {
    const seconds = finite(set.durationSec ?? set.sec) ?? 0;
    if (!(seconds > 0)) return result;
    result.workingSets = 1;
    result.workingSetEquivalents = 1;
    result.setEquivalents = 1;
    result.workSeconds = seconds;
    result.muscleCredits = 1;
    const elig = recordEligibility({ shape, durationSec: seconds });
    result.prEligible = elig.prEligible;
    result.recordKind = elig.recordKind;
    result.effortEligible = true;
    result.effortReadings = 1;
    result.progressionAnchorEligible = set.progressionEligible === true
      ? true
      : (set.progressionEligible === false ? false : ANCHOR_CLASSES.has(cls));
    return result;
  }
  if (shape === 'distance') {
    const metres = finite(set.distanceM ?? set.dist) ?? 0;
    if (!(metres > 0)) return result;
    result.workingSets = 1;
    result.workingSetEquivalents = 1;
    result.setEquivalents = 1;
    result.distanceM = metres;
    result.muscleCredits = 1;
    const elig = recordEligibility({ shape, distanceM: metres });
    result.prEligible = elig.prEligible;
    result.recordKind = elig.recordKind;
    result.effortEligible = true;
    result.effortReadings = 1;
    result.progressionAnchorEligible = set.progressionEligible === true
      ? true
      : (set.progressionEligible === false ? false : ANCHOR_CLASSES.has(cls));
    return result;
  }
  return result;
}

/**
 * Preserve the exact existing 0.40 calculation for legacy rows, including the
 * legacy type-D drop-row treatment (`isValidWorkingSet`/`setVolume`/records).
 */
export function accountLegacyPerformedSet(set, options = {}) {
  const out = emptyResult('legacy', set);
  out.legacy = true;
  if (!isRecord(set)) return out;
  out.warmup = isWarmupSet(set);
  out.completed = isCompletedSet(set);
  const working = isValidWorkingSet(set) ? 1 : 0;
  const shape = setModeOf(set);
  out.shape = shape;
  out.class = String(set.class || (set.type === 'D' ? 'drop' : set.type === 'W' ? 'warmup' : 'working'));
  out.legacyTechnique = set.type === 'D';
  out.workingSets = working;
  out.workingSetEquivalents = working;
  out.setEquivalents = working;
  if (working) {
    const vol = setVolume(set);
    out.volumeKg = Number.isFinite(vol) ? Math.round(vol * 100) / 100 : 0;
    out.externalVolumeKg = out.volumeKg;
    out.muscleCredits = 1;
    out.effortEligible = true;
    out.effortReadings = 1;
    out.progressionAnchorEligible = !out.warmup && set.type !== 'D' && !set.role;
  }
  const exerciseName = options.exerciseName || set.exerciseName || '';
  let kind = null;
  try {
    kind = recordKindForSet(set, exerciseName);
  } catch {
    kind = null;
  }
  out.recordKind = kind;
  out.prEligible = kind != null;
  out.e1rmEligible = kind === 'e1rm';
  if (shape === SET_MODE.TIME) out.workSeconds = Number(set.sec) || 0;
  if (shape === SET_MODE.DISTANCE) out.distanceM = Number(set.dist) || 0;
  if (hasSetCalculation(set)) {
    // Ensure the legacy row agrees with the existing calculator's working set
    // count; the calculator already handles independent sides/partials.
    try {
      const calc = calculateSet(set);
      out.calculatorWorkingSets = calc.workingSets;
    } catch { /* preserve matrix result */ }
  }
  return out;
}

/** Sum account results over a list of performed sets (no double count). */
export function accountPerformedSets(sets = [], options = {}) {
  const results = (Array.isArray(sets) ? sets : []).map((set) => accountPerformedSet(set, options));
  const totals = {
    workingSets: 0, volumeKg: 0, partialVolumeKg: 0, workSeconds: 0, distanceM: 0,
    muscleCredits: 0, effortReadings: 0, prEligibleSets: 0, e1rmEligibleSets: 0,
    progressionAnchorSets: 0,
  };
  for (const result of results) {
    totals.workingSets += result.workingSets;
    totals.volumeKg += result.volumeKg;
    totals.partialVolumeKg += result.partialVolumeKg || 0;
    totals.workSeconds += result.workSeconds;
    totals.distanceM += result.distanceM;
    totals.muscleCredits += result.muscleCredits;
    totals.effortReadings += result.effortReadings;
    if (result.prEligible) totals.prEligibleSets += 1;
    if (result.e1rmEligible) totals.e1rmEligibleSets += 1;
    if (result.progressionAnchorEligible) totals.progressionAnchorSets += 1;
  }
  totals.volumeKg = Math.round(totals.volumeKg * 100) / 100;
  totals.partialVolumeKg = Math.round(totals.partialVolumeKg * 100) / 100;
  return { results, totals };
}