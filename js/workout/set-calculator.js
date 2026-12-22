// @ts-check
// Interpret logged work using its frozen convention. Untagged rows keep the
// published legacy tonnage formula. Current preferences never enter this read.
import { SET_MODE, isCompletedSet, isWarmupSet, setModeOf } from './set-facts.js';
import { SET_CALC_VERSION, validCalculationSnapshot } from './set-conventions.js';
import { estimatedE1rm } from '../strength/e1rm-formula.js';
import { effortForSet } from './effort.js';

export { SET_CALC_VERSION } from './set-conventions.js';

export function hasSetCalculation(set) {
  return set?.calcVersion === SET_CALC_VERSION && validCalculationSnapshot(set.calc);
}

/**
 * A completed side must survive archival and merge even if import had to
 * remove its calculation snapshot. The presence of a recorded value protects
 * the row; only calculateSet can decide which work counts toward totals.
 * @param {any} set
 */
export function hasPerformedIndependentSide(set) {
  return [set?.sides?.left, set?.sides?.right].some(side =>
    isCompletedSet(side) && (
      positiveValue(side.r, true) > 0 || positiveValue(side.sec) > 0 || positiveValue(side.dist) > 0
    ));
}

function validWeight(value) {
  if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return null;
  const weight = Number(value);
  return Number.isFinite(weight) && weight >= 0 ? weight : null;
}

function positiveValue(value, integer = false) {
  const number = validWeight(value);
  return number > 0 && (!integer || Number.isSafeInteger(number)) ? number : 0;
}

function externalWeight(mode, model, weight) {
  if (mode !== 'weighted') return 0;
  if (model.loadClass === 'external-load') {
    if (model.implementsMovedPerRep === 0) return 0;
    return weight * (model.weightEntry === 'per-implement' ? model.implementsMovedPerRep : 1);
  }
  return model.optionalAddedResistance === true ? weight : 0;
}

function workForSide(set, model, shape, repMultiplier) {
  const weight = validWeight(set?.w);
  const reps = shape === SET_MODE.REPS ? positiveValue(set?.r, true) : 0;
  const seconds = shape === SET_MODE.TIME ? positiveValue(set?.sec) : 0;
  const distanceM = shape === SET_MODE.DISTANCE ? positiveValue(set?.dist) : 0;
  const completed = isCompletedSet(set) && (!!reps || !!seconds || !!distanceM)
    && (model.loadMode !== 'weighted' || weight !== null);
  const loadKg = externalWeight(model.loadMode, model, weight ?? 0);
  const volume = completed ? (reps * repMultiplier) * loadKg : 0;
  return {
    completed,
    weightEnteredKg: weight,
    externalLoadKgPerRep: loadKg,
    reps: completed ? reps : 0,
    seconds: completed ? seconds : 0,
    distanceM: completed ? distanceM : 0,
    volumeKg: Number.isFinite(volume) ? volume : 0,
    bandVolumeKg: model.loadMode === 'banded' && completed ? (weight ?? 0) * reps * repMultiplier : 0,
    effort: completed ? effortForSet(set) : null,
  };
}

/** A cohort ties together equivalent entered conventions for the same exercise. */
export function setCalculationCohort(set) {
  if (!hasSetCalculation(set)) return 'legacy';
  const model = set.calc;
  return [model.version, model.loadClass, model.loadMode, model.laterality, model.sideStructure,
    model.implementsMovedPerRep, model.e1rmPolicy, model.side || ''].join('|');
}

function estimateFor(set, model, load, repsPerSide, eligible) {
  const key = setCalculationCohort(set);
  const value = eligible && model.e1rmPolicy !== 'suppress'
    && model.loadClass === 'external-load' && model.loadMode === 'weighted'
    ? estimatedE1rm(load, repsPerSide) : 0;
  return { eligible: value > 0, value, repsBasis: repsPerSide, loadBasis: load, comparabilityKey: key };
}

function legacyCalculation(set) {
  const shape = setModeOf(set);
  const reps = shape === SET_MODE.REPS ? (parseInt(set?.r, 10) || 0) : 0;
  const weight = parseFloat(set?.w) || 0;
  const each = set?.basis === 'each' ? 2 : 1;
  const volumeKg = shape === SET_MODE.REPS ? weight * reps * each : 0;
  return {
    version: 1, legacy: true, shape, completed: isCompletedSet(set), partial: false,
    warmup: isWarmupSet(set), totalReps: reps, volumeKg, externalVolumeKg: volumeKg,
  };
}

export function calculateSet(set) {
  if (!hasSetCalculation(set)) return legacyCalculation(set);
  const model = set.calc;
  const shape = setModeOf(set);
  const paired = model.laterality !== 'bilateral' && model.sideStructure === 'paired';
  const independent = paired && model.sideLogging === 'independent';
  const warmup = isWarmupSet(set);

  if (independent) {
    const left = workForSide(set.sides?.left, model, shape, 1);
    const right = workForSide(set.sides?.right, model, shape, 1);
    const completedSides = Number(left.completed) + Number(right.completed);
    const completed = completedSides === 2;
    const equal = completed && left.externalLoadKgPerRep === right.externalLoadKgPerRep && left.reps === right.reps;
    const load = equal ? left.externalLoadKgPerRep : 0;
    const volumeKg = left.volumeKg + right.volumeKg;
    return {
      version: SET_CALC_VERSION, legacy: false, model, shape, warmup, completed,
      partial: completedSides === 1, completedSides,
      totalReps: left.reps + right.reps,
      seconds: equal && left.seconds === right.seconds ? left.seconds : 0,
      distanceM: equal && left.distanceM === right.distanceM ? left.distanceM : 0,
      perSideReps: { left: left.completed ? left.reps : null, right: right.completed ? right.reps : null },
      externalLoadKgPerRep: load,
      volumeKg, externalVolumeKg: warmup ? 0 : volumeKg, bodyweightVolumeKg: 0,
      bandVolumeKg: left.bandVolumeKg + right.bandVolumeKg,
      workingSets: completed && !warmup ? 1 : 0,
      setsPerSide: { left: Number(left.completed), right: Number(right.completed) },
      sides: { left, right },
      e1rm: estimateFor(set, model, load, equal ? left.reps : 0, equal && !warmup),
    };
  }

  const multiplier = paired && model.repEntry === 'per-side' ? 2 : 1;
  const work = workForSide(set, model, shape, multiplier);
  const totalReps = work.reps * multiplier;
  const perSideReps = paired ? (totalReps % 2 === 0 ? totalReps / 2 : null)
    : (model.laterality === 'bilateral' ? null : totalReps);
  const estimateReps = paired ? perSideReps : work.reps;
  return {
    version: SET_CALC_VERSION, legacy: false, model, shape, warmup, ...work,
    partial: false, totalReps, perSideReps,
    completedSides: work.completed ? (paired ? 2 : 1) : 0,
    workingSets: work.completed && !warmup ? 1 : 0,
    setsPerSide: paired ? Number(work.completed) : null,
    externalVolumeKg: warmup ? 0 : work.volumeKg, bodyweightVolumeKg: 0,
    e1rm: estimateFor(set, model, work.externalLoadKgPerRep, estimateReps, work.completed && !warmup),
  };
}
