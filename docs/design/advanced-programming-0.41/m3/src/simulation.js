// @ts-check
// =============================================================================
// M3 — MULTI-WEEK PROGRESSION SIMULATOR
// (docs/design/advanced-programming-0.41/m3/src/simulation.js)
//
// Deterministic, pure simulation helpers for additional realistic multi-week
// progression scenarios. A step evaluates a canonical NextSessionRecommendation,
// turns the prescribed target into one performed occurrence (with explicit
// scripted miss/hard/deload/reduced/context variations), appends the performed
// occurrence to history and continues. No timers, RNG, storage or production
// mutation.
// =============================================================================
import { buildNextSessionRecommendation } from './recommendation.js';
import { cloneRecommendation } from './simulation-utils.js';

const clone = (value) => value == null ? value : JSON.parse(JSON.stringify(value));
const isRecord = (value) => !!value && typeof value === 'object' && !Array.isArray(value);

function performedSetFromTarget(target, recommendation, options = {}) {
  if (!isRecord(target)) return null;
  if (Array.isArray(options.skipSetIds) && options.skipSetIds.includes(target.setId)) return null;
  if (Array.isArray(options.incompleteSetIds) && options.incompleteSetIds.includes(target.setId)) {
    return {
      setId: target.setId, blockId: target.blockId, exerciseId: target.exerciseId ?? null,
      class: target.class, shape: target.shape, loadMode: target.loadMode,
      reps: target.reps ?? null, loadKg: target.loadKg ?? null, assistKg: target.assistKg ?? null,
      band: target.band ?? null, durationSec: target.durationSec ?? null, distanceM: target.distanceM ?? null,
      completed: false,
    };
  }
  const perSet = isRecord(options.setOverrides) && isRecord(options.setOverrides[target.setId])
    ? options.setOverrides[target.setId] : {};
  const repsOverride = perSet.reps ?? options.repsBySetId?.[target.setId];
  const repsDelta = perSet.repsDelta ?? options.repsDelta ?? 0;
  const baseReps = target.reps != null ? target.reps + repsDelta : null;
  const reps = repsOverride != null ? repsOverride : baseReps;
  const loadDelta = perSet.loadDelta ?? options.loadDelta ?? 0;
  const load = perSet.loadKg ?? options.loadBySetId?.[target.setId]
    ?? (target.loadKg != null ? Math.max(0, Math.round((target.loadKg + loadDelta) * 100) / 100) : null);
  const assist = perSet.assistKg ?? options.assistBySetId?.[target.setId] ?? target.assistKg ?? null;
  const band = perSet.band ?? options.bandBySetId?.[target.setId] ?? target.band ?? null;
  const effort = perSet.effort ?? options.effort ?? {
    ...(options.rir != null ? { rir: options.rir } : {}),
    ...(options.rpe != null ? { rpe: options.rpe } : {}),
    ...(options.failure === true ? { failure: true } : {}),
  };
  return {
    setId: target.setId,
    blockId: target.blockId,
    exerciseId: target.exerciseId ?? recommendation?.targets?.[0]?.exerciseId ?? null,
    class: target.class,
    shape: target.shape,
    loadMode: target.loadMode,
    reps: target.shape === 'reps' ? reps : null,
    loadKg: target.shape === 'reps' ? load : null,
    assistKg: target.loadMode === 'assisted' ? assist : null,
    band: target.band || band || null,
    durationSec: target.shape === 'time' ? (perSet.durationSec ?? options.durationSec ?? target.durationSec ?? null) : null,
    distanceM: target.shape === 'distance' ? (perSet.distanceM ?? options.distanceM ?? target.distanceM ?? null) : null,
    completed: perSet.completed === false ? false : true,
    effort,
  };
}

/**
 * Convert one recommendation's targets into a performed occurrence for history.
 * `perform` may be false to inspect a recommendation without logging a session.
 * @param {any} recommendation
 * @param {any} [options]
 */
export function performedOccurrenceFromRecommendation(recommendation, options = {}) {
  const targets = Array.isArray(recommendation?.targets) ? recommendation.targets : [];
  const sets = targets.map((target) => performedSetFromTarget(target, recommendation, options)).filter(Boolean);
  if (!sets.length) return null;
  const first = targets[0];
  return {
    sessionOccurrenceId: options.sessionOccurrenceId,
    sessionDate: options.sessionDate,
    activationId: options.activationId ?? null,
    programId: options.programId ?? null,
    exerciseId: options.exerciseId ?? first?.exerciseId ?? null,
    setupId: options.setupId ?? null,
    equipmentProfileId: options.equipmentProfileId ?? null,
    targetSignature: options.targetSignature ?? null,
    conventionKey: options.conventionKey ?? null,
    daySlot: options.daySlot ?? null,
    status: options.status ?? 'finished',
    complete: options.complete !== false,
    reducedTraining: options.reducedTraining === true,
    adapted: options.adapted === true,
    deload: options.deload === true,
    sets,
  };
}

/** True when every destination target carries a concrete load/reps/time/distance value. */
export function recommendationTargetsPerformable(recommendation) {
  const targets = Array.isArray(recommendation?.targets) ? recommendation.targets : [];
  if (!targets.length) return false;
  return targets.every((target) => {
    if (!target || typeof target !== 'object') return false;
    if (target.shape === 'time') return target.durationSec != null && target.durationSec > 0;
    if (target.shape === 'distance') return target.distanceM != null && target.distanceM > 0;
    const mode = target.loadMode || 'weighted';
    if (mode === 'bodyweight' || mode === 'banded') return target.reps != null && target.reps > 0;
    if (mode === 'assisted') {
      if (target.reps != null && target.reps > 0) return true;
      return false;
    }
    if (mode === 'addedLoad') {
      return target.loadKg != null && target.loadKg >= 0 && target.reps != null && target.reps > 0;
    }
    return target.loadKg != null && target.loadKg > 0 && target.reps != null && target.reps > 0;
  });
}

/**
 * Run deterministic multi-week scenario steps.
 * Each step may set context overrides, override, perform options, or a
 * `prepareInput` function (for example to rebuild a deload/TM/resolved plan).
 * @param {{ input: any, steps: any[] }} params
 */
export function simulateProgression({ input, steps }) {
  if (!isRecord(input) || !Array.isArray(steps)) {
    return { ok: false, error: 'simulateProgression requires input and steps array', trace: [], history: [] };
  }
  let history = Array.isArray(input.history) ? clone(input.history) : [];
  let baseInput = clone(input);
  const trace = [];
  for (let index = 0; index < steps.length; index += 1) {
    const step = isRecord(steps[index]) ? steps[index] : {};
    const date = String(step.date || '');
    const sessionOccurrenceId = step.sessionOccurrenceId || `ses_sim_${String(index + 1).padStart(3, '0')}`;
    let nextInput = baseInput;
    if (typeof step.prepareInput === 'function') {
      nextInput = step.prepareInput(clone(baseInput), { history: clone(history), step, index });
      if (!isRecord(nextInput)) return { ok: false, error: `step ${index + 1} prepareInput failed`, trace, history };
    }
    nextInput = clone(nextInput);
    nextInput.history = clone(history);
    nextInput.destinationDate = date;
    nextInput.sessionOccurrenceId = sessionOccurrenceId;
    nextInput.destination = { ...(nextInput.destination || {}), sessionOccurrenceId, destinationDate: date };
    nextInput.context = { ...(nextInput.context || {}), ...(step.context || {}) };
    delete nextInput.context.override;
    if (step.override) {
      nextInput.context.override = {
        ...step.override,
        sessionOccurrenceId,
      };
    }
    if (step.returnStage != null) nextInput.context.returnStage = step.returnStage;
    if (step.trainingMax) {
      nextInput.destination = { ...(nextInput.destination || {}), trainingMaxValueKg: step.trainingMax.valueKg, trainingMaxId: step.trainingMax.trainingMaxId };
    }
    const recommendation = buildNextSessionRecommendation(nextInput);
    const entry = { step: index + 1, date, recommendation };
    trace.push(entry);
    if (step.perform !== false) {
      const destination = nextInput.destination || {};
      const occurrence = performedOccurrenceFromRecommendation(recommendation, {
        ...(isRecord(step.perform) ? step.perform : {}),
        sessionOccurrenceId,
        sessionDate: date,
        activationId: nextInput.context?.activationId ?? destination.activationId ?? null,
        programId: nextInput.context?.programId ?? destination.programId ?? null,
        exerciseId: destination.exerciseId ?? null,
        setupId: destination.setupId ?? null,
        equipmentProfileId: destination.equipmentProfileId ?? null,
        targetSignature: destination.targetSignature ?? null,
        conventionKey: destination.conventionKey ?? null,
        daySlot: destination.daySlot ?? null,
        status: step.perform?.status ?? (recommendation.status === 'needs-input' ? 'in_progress' : 'finished'),
        complete: step.perform?.complete !== false && recommendationTargetsPerformable(recommendation),
      });
      if (occurrence) {
        history.push(occurrence);
        entry.occurrence = occurrence;
      }
    }
    baseInput = nextInput;
    delete baseInput.history;
  }
  return { ok: true, trace, history, finalRecommendation: trace[trace.length - 1]?.recommendation || null };
}

export function recommendationTraceSummary(simulation) {
  return (simulation?.trace || []).map((entry) => {
    const rec = entry.recommendation;
    const target = rec?.targets?.find((item) => item.isAnchor) || rec?.targets?.[0];
    return {
      step: entry.step,
      date: entry.date,
      action: rec?.action,
      status: rec?.status,
      rule: rec?.rule,
      loadKg: target?.loadKg ?? null,
      reps: target?.reps ?? null,
      durationSec: target?.durationSec ?? null,
      distanceM: target?.distanceM ?? null,
      assistKg: target?.assistKg ?? null,
      setCount: rec?.setCount ?? null,
      confidence: rec?.confidence ?? null,
    };
  });
}

export { cloneRecommendation };
