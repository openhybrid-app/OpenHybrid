// @ts-check
// =============================================================================
// DETERMINISTIC PROGRESSION EVALUATOR (docs/design/advanced-programming-0.41/m1/src/progression/evaluate.js)
//
// Implements the approved seven-stage contract (A inheritance, B evidence,
// C base, D deload/return/stall/recovery/hard guards, E equipment rounding,
// F explicit session override, G final target/explanation). Pure and dormant;
// never mutates state or logs sets. Production wrappers are a later milestone.
// =============================================================================
import { evaluateEffort, normalizeEffortTarget } from './effort.js';
import {
  resolvePolicy, resolveEffortTarget, policySummary,
} from './policy.js';
import {
  buildComparableEvidence, detectRepeatedStall, resolveReturnStage,
} from './evidence.js';
import {
  normalizeEquipmentContext, resolveLoadIncrease, resolveLoadDecrease, resolveLoadNearest,
  verifyLoadFeasible, reduceBandAssistance, round2, round1,
} from './rounding.js';
import {
  parseLegacyRepTarget, normalizeRepTarget, sanitizeText, STRUCTURE_CLASSES,
} from '../prescription/model.js';
import {
  recommendationIdFor, newOverrideId, overrideState, canonicalStringify, isValidId,
} from '../prescription/identity.js';
import { matchPerformedAnchors } from './anchor-matching.js';

const INCREASE_ACTIONS = new Set([
  'increase-weight', 'increase-reps', 'increase-duration', 'increase-distance', 'add-set', 'reduce-assistance',
]);
const ANCHOR_CLASSES = new Set(['working', 'top', 'amrap', 'failure']);
const SUPPORT_CLASSES = new Set(['backoff', ...STRUCTURE_CLASSES]);
const ACTION_STATUS = {
  'manual-selection': 'actionable',
  'increase-weight': 'actionable', 'increase-reps': 'actionable',
  'increase-duration': 'actionable', 'increase-distance': 'actionable',
  'add-set': 'actionable', 'reduce-weight': 'actionable', 'reduce-volume': 'actionable',
  'reduce-assistance': 'actionable', 'maintain': 'held', 'deload': 'held',
  'resume': 'held', 'insufficient-evidence': 'needs-input',
};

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
function clone(v) {
  return v == null ? v : JSON.parse(JSON.stringify(v));
}
function goalOf(value) {
  const text = String(value ?? '').trim().toLowerCase();
  if (text === 'hypertrophy' || text === 'build_muscle' || text === 'bulk') return 'hypertrophy';
  if (text === 'endurance' || text === 'running') return 'endurance';
  return 'strength';
}
function goalBonusFor(goal) {
  return goal === 'endurance' ? 2 : goal === 'hypertrophy' ? 1 : 0;
}

function repTargetFrom(raw) {
  if (raw == null) return null;
  if (typeof raw === 'number') return normalizeRepTarget({ kind: 'fixed', reps: raw });
  if (typeof raw === 'string') return parseLegacyRepTarget(raw);
  return normalizeRepTarget(raw);
}

function repBounds(target) {
  if (!target || target.kind === 'legacy') return null;
  if (target.kind === 'fixed') return { low: target.reps, high: target.reps, range: false, fixed: true, amrap: false, cap: null };
  if (target.kind === 'range') return { low: target.min, high: target.max, range: true, fixed: false, amrap: false, cap: null };
  if (target.kind === 'amrap') return { low: target.min, high: target.min, range: false, fixed: false, amrap: true, cap: target.cap ?? null };
  return null;
}

function normalizeDestination(destination) {
  const sets = (Array.isArray(destination?.sets) ? destination.sets : []).map((raw, index) => {
    const resolved = isRecord(raw?.resolved) ? raw.resolved : {};
    const requested = isRecord(raw?.requested) ? raw.requested : {};
    const rawClass = String(raw?.class || 'working');
    const shapeRaw = raw?.shape || (finite(raw?.durationSec ?? requested.durationSec ?? resolved.durationSec) > 0 ? 'time'
      : finite(raw?.distanceM ?? requested.distanceM ?? resolved.distanceM) > 0 ? 'distance' : 'reps');
    const shape = ['reps', 'time', 'distance'].includes(shapeRaw) ? shapeRaw : 'reps';
    const rawReps = raw?.repsTarget ?? raw?.reps ?? requested.reps ?? resolved.repsTarget;
    const repsTarget = shape === 'reps' ? repTargetFrom(rawReps) : null;
    const loadTarget = raw?.load ?? raw?.loadTarget ?? requested.load ?? null;
    let loadMode = String(raw?.loadMode || resolved.loadMode || 'weighted');
    if (!raw?.loadMode && !resolved.loadMode && loadTarget?.kind) {
      if (loadTarget.kind === 'bodyweight') loadMode = 'bodyweight';
      else if (loadTarget.kind === 'assisted') loadMode = 'assisted';
      else if (loadTarget.kind === 'banded') loadMode = 'banded';
      else if (loadTarget.kind === 'addedLoad') loadMode = 'addedLoad';
    }
    const loadKg = finite(raw?.loadKg ?? raw?.currentLoadKg ?? raw?.appliedLoadKg ?? raw?.weightKg
      ?? resolved.externalLoadKg ?? resolved.addedLoadKg ?? resolved.loadKg);
    const assistKg = finite(raw?.assistKg ?? resolved.assistKg);
    const band = raw?.band ?? resolved.band ?? null;
    const durationSec = finite(raw?.durationSec ?? raw?.sec ?? requested.durationSec ?? resolved.durationSec);
    const distanceM = finite(raw?.distanceM ?? raw?.dist ?? requested.distanceM ?? resolved.distanceM);
    const effort = raw?.effort ?? raw?.effortTarget ?? resolved.effort ?? null;
    const progressionRole = raw?.progressionRole ?? null;
    const structure = STRUCTURE_CLASSES.includes(rawClass);
    let progressionEligible = raw?.progressionEligible;
    if (progressionEligible == null) {
      if (progressionRole === 'support' || progressionRole === 'volumeOnly' || progressionRole === 'notEligible'
        || rawClass === 'warmup' || rawClass === 'backoff' || structure) {
        progressionEligible = false;
      } else progressionEligible = ANCHOR_CLASSES.has(rawClass);
    }
    const refInfo = loadTarget && (loadTarget.kind === 'percentOfSet' || loadTarget.kind === 'relativeToSet')
      ? loadTarget : null;
    return {
      blockId: raw?.blockId || 'pxb_block',
      setId: raw?.setId || `pxs_${index + 1}`,
      exerciseId: raw?.exerciseId || destination?.exerciseId || null,
      class: rawClass,
      shape,
      repsTarget,
      loadTarget,
      loadMode,
      loadKg: loadKg != null ? round2(loadKg) : null,
      assistKg: assistKg != null ? round2(assistKg) : null,
      band,
      durationSec: durationSec != null ? durationSec : null,
      distanceM: distanceM != null ? round2(distanceM) : null,
      effort,
      effortTarget: raw?.effortTarget ?? null,
      restSec: raw?.restSec ?? resolved.restSec ?? requested.restSec ?? null,
      tempo: raw?.tempo ?? resolved.tempo ?? requested.tempo ?? null,
      progressionEligible: progressionEligible === true,
      progressionRole,
      structure,
      warmup: rawClass === 'warmup',
      referenceSetId: raw?.referenceSetId ?? refInfo?.refSetId ?? null,
      referencePercent: refInfo?.kind === 'percentOfSet' ? refInfo.percent : null,
      referenceOffsetKg: refInfo?.kind === 'relativeToSet' ? refInfo.offsetKg ?? null : null,
      referenceOffsetPercent: refInfo?.kind === 'relativeToSet' ? refInfo.offsetPercent ?? null : null,
      rawErrors: shape === 'reps' && !repsTarget
        ? ['missing-reps-target']
        : shape === 'time' && !(durationSec > 0) ? ['missing-duration-target']
          : shape === 'distance' && !(distanceM > 0) ? ['missing-distance-target'] : [],
      resolvedStatus: resolved.status || null,
      hasTargetLoad: loadKg != null || loadMode === 'bodyweight' || loadMode === 'assisted' || loadMode === 'banded',
      segments: Array.isArray(raw?.segments) ? raw.segments : [],
    };
  });
  return { ...destination, sets };
}

function selectAnchors(sets, policy) {
  const nonWarm = sets.filter((set) => !set.warmup);
  const eligible = nonWarm.filter((set) => !set.structure && set.progressionEligible !== false);
  if (policy.preset === 'top-set-backoff') {
    if (policy.anchorScope === 'all-working') {
      return eligible.filter((set) => set.class !== 'warmup');
    }
    const tops = eligible.filter((set) => set.class === 'top');
    if (tops.length) return tops;
    const fallback = eligible.filter((set) => set.class === 'working' || set.class === 'top');
    return fallback.slice(0, 1);
  }
  if (policy.anchorScope === 'all-working') return eligible;
  return eligible.filter((set) => set.class !== 'backoff' && ANCHOR_CLASSES.has(set.class));
}

function countWorkingSets(sets) {
  return sets.filter((set) => !set.warmup && !set.structure).length;
}

function bothSidesComplete(set) {
  if (!isRecord(set?.sides)) return null;
  const left = set.sides.left;
  const right = set.sides.right;
  if (!isRecord(left) || !isRecord(right)) return null;
  if (!truthyCompleted(left.completed ?? left.c) || !truthyCompleted(right.completed ?? right.c)) return null;
  return { left, right };
}

function latestPerformedForAnchors(latest, anchors, shape, destinationSets, compatibilityContext = {}) {
  return matchPerformedAnchors(latest, anchors, destinationSets, shape, compatibilityContext);
}

function sideValue(set, shape, metric) {
  const sides = bothSidesComplete(set);
  if (!sides) return null;
  const readers = {
    reps: (side) => integer(side.reps ?? side.r),
    durationSec: (side) => finite(side.durationSec ?? side.sec),
    distanceM: (side) => finite(side.distanceM ?? side.dist),
  };
  const reader = readers[metric];
  const left = reader(sides.left);
  const right = reader(sides.right);
  if (left == null || right == null) return null;
  return Math.min(left, right);
}

function performedValue(set, shape) {
  if (shape === 'time') {
    const sec = finite(set.durationSec ?? set.sec);
    const sideSec = sideValue(set, shape, 'durationSec');
    return sideSec != null ? (sec != null ? Math.min(sec, sideSec) : sideSec) : sec;
  }
  if (shape === 'distance') {
    const distance = finite(set.distanceM ?? set.dist);
    const sideDistance = sideValue(set, shape, 'distanceM');
    return sideDistance != null ? (distance != null ? Math.min(distance, sideDistance) : sideDistance) : distance;
  }
  const reps = integer(set.reps ?? set.r);
  const sideReps = sideValue(set, shape, 'reps');
  return sideReps != null ? (reps != null ? Math.min(reps, sideReps) : sideReps) : reps;
}
function performedLoad(set) {
  const load = finite(set.loadKg ?? set.w ?? set.weightKg);
  const sides = bothSidesComplete(set);
  if (sides) {
    const left = finite(sides.left.loadKg ?? sides.left.w ?? sides.left.weightKg);
    const right = finite(sides.right.loadKg ?? sides.right.w ?? sides.right.weightKg);
    if (left != null && right != null && round2(left) === round2(right)) {
      return load != null ? round2(load) : round2(left);
    }
  }
  return load != null ? round2(load) : null;
}
function performedAssist(set) {
  const assist = finite(set.assistKg);
  return assist != null ? round2(assist) : null;
}

/** @returns {any} */
function summarizeLatest(latest, anchors, shape, destinationSets, compatibilityContext = {}) {
  const mapped = latestPerformedForAnchors(latest, anchors, shape, destinationSets, compatibilityContext);
  if (!mapped.ok) return mapped;
  const performed = mapped.sets;
  if (shape === 'reps') {
    const reps = performed.map((set) => performedValue(set, shape));
    if (reps.some((n) => n == null || n < 1)) return { ok: false, reason: 'invalid-reps' };
    const expectedMode = String(anchors[0]?.loadMode || 'weighted');
    if (anchors.some((anchor) => String(anchor.loadMode || 'weighted') !== expectedMode)) {
      return { ok: false, reason: 'mixed-load-modes' };
    }
    if (performed.some((set) => set.loadMode != null && String(set.loadMode) !== expectedMode)) {
      return { ok: false, reason: 'mixed-load-modes' };
    }
    let currentLoadKg = null;
    let currentAssistKg = null;
    let currentBand = null;
    if (expectedMode === 'weighted' || expectedMode === 'addedLoad') {
      const rawLoads = performed.map(performedLoad);
      if (rawLoads.some((n) => n == null || n < 0 || (expectedMode === 'weighted' && !(n > 0)))) {
        return { ok: false, reason: 'missing-load' };
      }
      const uniqueLoads = [...new Set(rawLoads.map((n) => round2(/** @type {number} */ (n))))];
      if (uniqueLoads.length > 1) return { ok: false, reason: 'mixed-loads' };
      currentLoadKg = uniqueLoads[0];
    } else if (expectedMode === 'assisted') {
      const rawAssists = performed.map(performedAssist);
      const rawBands = performed.map((set) => set.band ?? null);
      const allAssist = rawAssists.every((n) => n != null);
      const allBand = rawBands.every((band) => band != null);
      if (allAssist) {
        const uniqueAssists = [...new Set(rawAssists.map((n) => round2(/** @type {number} */ (n))))];
        if (uniqueAssists.length > 1) return { ok: false, reason: 'mixed-assist' };
        currentAssistKg = uniqueAssists[0];
        const uniqueBands = [...new Set(rawBands.filter((band) => band != null))];
        if (uniqueBands.length > 1) return { ok: false, reason: 'mixed-band' };
        currentBand = uniqueBands.length === 1 ? uniqueBands[0] : null;
      } else if (allBand) {
        const uniqueBands = [...new Set(rawBands)];
        if (uniqueBands.length > 1) return { ok: false, reason: 'mixed-band' };
        currentBand = /** @type {string} */ (uniqueBands[0]);
      } else {
        return { ok: false, reason: 'missing-assist' };
      }
    } else if (expectedMode === 'banded') {
      const rawBands = performed.map((set) => set.band ?? null);
      if (rawBands.some((band) => band == null)) return { ok: false, reason: 'missing-band' };
      const uniqueBands = [...new Set(rawBands)];
      if (uniqueBands.length > 1) return { ok: false, reason: 'mixed-band' };
      currentBand = /** @type {string} */ (uniqueBands[0]);
    }
    return {
      ok: true, performed, minValue: Math.min(...reps), maxValue: Math.max(...reps),
      minReps: Math.min(...reps), maxReps: Math.max(...reps),
      currentLoadKg,
      currentAssistKg,
      currentBand,
    };
  }
  const values = performed.map((set) => performedValue(set, shape));
  if (values.some((n) => n == null || !(n > 0))) return { ok: false, reason: `invalid-${shape}` };
  return {
    ok: true, performed, minValue: Math.min(...values), maxValue: Math.max(...values),
    currentLoadKg: null, currentAssistKg: null, currentBand: null,
  };
}

function flattenSnapshotSet(set) {
  const r = set.resolved || {};
  return {
    loadMode: r.loadMode, loadKg: r.externalLoadKg ?? r.loadKg ?? null,
    assistKg: r.assistKg, band: r.band, durationSec: r.durationSec, distanceM: r.distanceM,
    reps: r.reps,
  };
}

function targetFromPlanSet(set) {
  const flat = flattenSnapshotSet(set);
  const shape = set.shape || 'reps';
  const bounds = shape === 'reps' ? (set.repsTarget || set.requested?.reps || set.resolved?.repsTarget) : null;
  const parsedBounds = bounds ? repBounds(repTargetFrom(bounds) || bounds) : null;
  return {
    shape,
    loadMode: flat.loadMode || set.loadMode || 'weighted',
    loadKg: set.loadKg ?? set.appliedLoadKg ?? flat.loadKg ?? null,
    assistKg: set.assistKg ?? flat.assistKg ?? null,
    band: flat.band ?? null,
    reps: parsedBounds ? parsedBounds.high : flat.reps ?? null,
    durationSec: set.durationSec ?? flat.durationSec ?? null,
    distanceM: set.distanceM ?? flat.distanceM ?? null,
  };
}

function makeBaseTarget(shape, current, policy, goal) {
  return {
    shape,
    targetReps: null,
    targetDurationSec: null,
    targetDistanceM: null,
    targetLoadKg: current.currentLoadKg ?? null,
    targetAssistKg: current.currentAssistKg ?? null,
    targetBand: current.currentBand ?? null,
    targetSetCount: current.currentCount,
    requestedLoadKg: null,
    resetLoad: null,
  };
}

function effectiveThreshold({ method, bounds, shape, policy, effortStatus, goalBonus, targetDuration, targetDistance }) {
  if (shape === 'time') return targetDuration;
  if (shape === 'distance') return targetDistance;
  if (!bounds) return null;
  const extra = (n) => Math.min(100, n);
  if (method === 'double') {
    return bounds.range ? bounds.high : extra(bounds.high + (policy.useGoalBuffer !== false ? goalBonus : 0));
  }
  if (method === 'rep') {
    return bounds.range ? bounds.high : extra(bounds.high + (policy.repRule?.extraReps ?? 2));
  }
  if (method === 'autoregulated') {
    const valid = ['in-range', 'easier', 'harder', 'mixed'].includes(effortStatus);
    const base = bounds.high;
    return (!bounds.range && !valid && policy.useGoalBuffer !== false) ? extra(base + goalBonus) : base;
  }
  if (method === 'bodyweight') return bounds.high;
  return bounds.high;
}

function missCount(comparable, anchors, threshold, shape, destinationSets, compatibilityContext = {}, maxCount = 2) {
  let count = 0;
  for (let i = 0; i < Math.min(maxCount, comparable.length); i += 1) {
    const summary = summarizeLatest(comparable[i], anchors, shape, destinationSets, compatibilityContext);
    if (!summary.ok) break;
    if (shape === 'reps') {
      if (summary.minReps >= threshold) break;
    } else if (summary.minValue >= threshold) break;
    count += 1;
  }
  return count;
}

/**
 * Primary evaluation entry. See `07` for the normative contract.
 * @param {any} input
 */
export function evaluateProgression(input = {}) {
  const sessionOccurrenceId = input.sessionOccurrenceId || input.destination?.sessionOccurrenceId || null;
  const destinationDate = input.destinationDate || input.destination?.destinationDate || null;
  const destinationRaw = isRecord(input.destination) ? input.destination : {};
  const destination = normalizeDestination({ ...destinationRaw, sessionOccurrenceId, destinationDate });
  const context = isRecord(input.context) ? input.context : {};
  const nowISO = input.nowISO ?? context.nowISO ?? null;
  const sets = destination.sets;

  const basePolicyResolution = destination.policyResolution && destination.policyResolution.policy
    ? destination.policyResolution
    : resolvePolicy({
      explicit: destination.policy ?? destination.explicitPolicy,
      set: destination.setPolicy,
      block: destination.blockPolicy,
      program: destination.programPolicy ?? destination.program?.progression,
      exercise: destination.exercisePreference ?? destination.exercisePolicy,
      global: destination.globalPolicy,
    });
  const policy = basePolicyResolution.policy;
  const evidenceAnchorSets = selectAnchors(sets, policy);
  const contextDeload = context.deload === true || context.deload?.active === true || context.isDeload === true;
  const compatibilityContext = {
    setupId: destination.setupId ?? null,
    equipmentProfileId: destination.equipmentProfileId ?? null,
    conventionKey: destination.conventionKey ?? null,
    targetSignature: destination.targetSignature ?? null,
    basis: destination.basis ?? null,
    loadClass: destination.loadClass ?? null,
    calcCohort: destination.calcCohort ?? null,
    deload: contextDeload,
  };
  const goal = goalOf(context.trainingGoal ?? destination.goal);
  const goalBonus = goalBonusFor(goal);
  const equipmentRaw = input.equipment ?? destination.equipment ?? context.equipment ?? {};
  let equipment = normalizeEquipmentContext({
    unit: destination.unit ?? context.unit ?? equipmentRaw.unit ?? 'kg',
    stepKg: equipmentRaw.stepKg ?? policy.loadRule.stepKg ?? 2.5,
    exerciseClass: equipmentRaw.exerciseClass ?? destination.exerciseClass ?? 'compound',
    ...equipmentRaw,
    stepGuard: equipmentRaw.stepGuard ?? policy.guards.stepGuard,
  });
  const allAdjustments = /** @type {any[]} */ ([]);
  const policyOut = {
    preset: policy.preset,
    source: basePolicyResolution.source,
    sourceLabel: basePolicyResolution.sourceLabel,
    chain: basePolicyResolution.chain,
    summary: policySummary(policy, basePolicyResolution.sourceLabel),
  };

  const evidenceQuery = {
    sessionOccurrenceId,
    destinationDate: destinationDate || '',
    activationId: destination.activationId ?? context.activationId ?? null,
    programId: destination.programId ?? context.programId ?? null,
    exerciseId: destination.exerciseId ?? sets[0]?.exerciseId ?? null,
    setupId: destination.setupId ?? null,
    equipmentProfileId: destination.equipmentProfileId ?? null,
    targetSignature: destination.targetSignature ?? null,
    conventionKey: destination.conventionKey ?? null,
    daySlot: destination.daySlot ?? context.daySlot ?? null,
    loadMode: destination.loadMode ?? null,
    loadClass: destination.loadClass ?? null,
    basis: destination.basis ?? null,
    calcCohort: destination.calcCohort ?? null,
    anchorSetIds: evidenceAnchorSets.map((set) => set.setId),
    anchorClasses: [...new Set(evidenceAnchorSets.map((set) => set.class))],
    destinationSetIds: sets.map((set) => set.setId),
    destinationBlockIds: [...new Set(sets.map((set) => set.blockId))],
  };
  const evidence = buildComparableEvidence(input.history || [], evidenceQuery, {
    allowLegacySetup: policy.guards.allowLegacySetup,
    allowLegacyEnvironment: policy.guards.allowLegacyEnvironment,
    allowLegacyTarget: policy.guards.allowLegacyTarget,
    lastCleanTrainingDate: context.lastCleanTrainingDate,
  });
  const comparableIds = evidence.comparable.slice(0, 3).map((row) => `${row.sessionOccurrenceId || ''}:${row.sessionDate || ''}`);
  const recommendationId = recommendationIdFor({
    sessionOccurrenceId: sessionOccurrenceId || 'ses_unknown',
    destinationDate: destinationDate || 'invalid-date',
    blocks: [...new Set(sets.map((set) => set.blockId))].sort(),
    policy: { preset: policy.preset, source: basePolicyResolution.source },
    evidenceIds: comparableIds,
  });

  const finalizeCommon = () => ({
    recommendationId,
    sessionOccurrenceId,
    destinationDate,
    policy: policyOut,
    evidence: {
      latest: evidence.latest ? {
        sessionOccurrenceId: evidence.latest.sessionOccurrenceId ?? null,
        sessionDate: evidence.latest.sessionDate ?? null,
        sets: clone(evidence.latest.sets || []),
      } : null,
      excluded: evidence.excluded,
      blocked: evidence.blocked,
      stall: null,
      returnStage: 'normal',
    },
    adjustments: allAdjustments,
    warnings: [],
    confidence: evidence.confidence,
    fallback: null,
    explanation: [],
  });
  const buildPlanTargets = (overrideLoad = null) => sets.map((set) => {
    const plan = targetFromPlanSet(set);
    const anchor = selectAnchors([set], policy).length > 0;
    const loadKg = set.warmup ? plan.loadKg
      : set.structure || set.class === 'backoff' ? plan.loadKg
        : set.loadKg ?? plan.loadKg;
    return {
      blockId: set.blockId, setId: set.setId, exerciseId: set.exerciseId,
      class: set.class, shape: set.shape, role: set.class,
      progressionEligible: set.progressionEligible,
      isAnchor: anchor,
      loadMode: plan.loadMode,
      loadKg: overrideLoad != null && set.progressionEligible ? overrideLoad : loadKg,
      assistKg: plan.assistKg, band: plan.band,
      reps: plan.reps, durationSec: plan.durationSec, distanceM: plan.distanceM,
      requestedLoadKg: null, rounding: null, equipmentVerified: true,
      source: set.warmup ? 'warmup' : set.progressionEligible ? 'anchor' : 'support',
    };
  });
  const earlyResult = (action, status, { warnings = [], fallback = null, confidence = 'none', targets = null, setCount = null, rule = null, adjustments = [] } = {}) => {
    const out = {
      ...finalizeCommon(),
      action, status,
      targets: targets || buildPlanTargets(),
      setCount: setCount ?? countWorkingSets(sets),
      currentSetCount: countWorkingSets(sets),
      rule: rule || action,
      warnings: [...new Set([...warnings, ...defaultWarnings()])],
      fallback,
      confidence: confidence || evidence.confidence,
      explanation: buildExplanation(action, null, warnings, fallback),
      equipmentVerified: true,
      };
    out.adjustments = [...allAdjustments, ...adjustments];
    const blockedRules = new Set(['invalid-input', 'needs-training-max', 'unsupported-reps', 'needs-input',
      'reference-unresolved', 'no-progression-anchors', 'mixed-shapes', 'invalid-duration-target', 'invalid-distance-target']);
    if (context.override != null && !blockedRules.has(rule || action)) {
      applyOverrideStage(out, context.override, {
        sessionOccurrenceId, destinationDate, nowISO, sessionEnded: context.sessionEnded === true,
        equipment,
        primaryBlockId: sets.find((set) => selectAnchors([set], policy).length > 0)?.blockId || sets[0]?.blockId || null,
      });
    }
    return out;
  };
  const defaultWarnings = () => {
    const list = [];
    for (const w of evidence.warnings) list.push(w);
    for (const item of evidence.excluded) {
      for (const reason of item.reasons || []) {
        if (reason === 'environment-mismatch') list.push('different-environment-baseline');
        if (reason === 'setup-mismatch') list.push('different-setup-baseline');
      }
    }
    return [...new Set(list)];
  };

  if (!sessionOccurrenceId || !destinationDate || !sets.length) {
    const warnings = ['invalid-input'];
    return earlyResult('insufficient-evidence', 'unavailable', { warnings, fallback: 'duration/date/sets invalid', rule: 'invalid-input' });
  }
  for (const set of sets) {
    if (set.resolvedStatus === 'needs-training-max') {
      return earlyResult('insufficient-evidence', 'needs-input', {
        warnings: ['needs-training-max'], fallback: 'Set a matching training max before percentage loads resolve.',
        rule: 'needs-training-max', targets: buildPlanTargets(),
      });
    }
    if (set.resolvedStatus === 'needs-input' || set.resolvedStatus === 'unsupported-reps'
      || set.resolvedStatus === 'reference-unresolved') {
      return earlyResult('insufficient-evidence', 'needs-input', {
        warnings: [set.resolvedStatus], fallback: `Resolve prescription state: ${set.resolvedStatus}.`,
        rule: set.resolvedStatus,
      });
    }
    if (set.rawErrors.length) {
      return earlyResult('insufficient-evidence', 'unavailable', {
        warnings: [...set.rawErrors], fallback: set.rawErrors.join(', '), rule: 'invalid-input',
      });
    }
  }

  const anchorSets = selectAnchors(sets, policy);
  if (!anchorSets.length) {
    return earlyResult('insufficient-evidence', 'unavailable', {
      warnings: ['no-progression-anchors'], fallback: 'No eligible progression anchor sets in destination.',
      rule: 'invalid-input',
    });
  }
  const firstAnchor = anchorSets[0];
  const effortTargetSource = resolveEffortTarget({
    set: { effort: firstAnchor.effort ?? destination.setEffortTarget ?? null },
    block: { effortTarget: destination.blockEffortTarget ?? destination.blockEffort ?? null },
    plan: { effortTarget: destination.effortTarget ?? destination.planEffortTarget ?? null },
    exercise: destination.exerciseEffortTarget ?? null,
    policy,
  });
  const effortTarget = effortTargetSource.target;
  const shape = firstAnchor.shape;
  if (anchorSets.some((set) => set.shape !== shape)) {
    return earlyResult('insufficient-evidence', 'unavailable', {
      warnings: ['mixed-shapes'], fallback: 'Anchor sets use different shapes.', rule: 'invalid-input',
    });
  }
  const bounds = shape === 'reps' ? repBounds(firstAnchor.repsTarget) : null;
  if (shape === 'reps' && !bounds) {
    return earlyResult('insufficient-evidence', 'needs-input', {
      warnings: ['unsupported-reps'], fallback: 'Rep target prose is unsupported; edit the set plan.', rule: 'needs-input',
    });
  }
  const targetDuration = shape === 'time' ? finite(firstAnchor.durationSec) : null;
  const targetDistance = shape === 'distance' ? finite(firstAnchor.distanceM) : null;
  if (shape === 'time' && !(targetDuration > 0)) {
    return earlyResult('insufficient-evidence', 'unavailable', { warnings: ['invalid-duration-target'], rule: 'invalid-input' });
  }
  if (shape === 'distance' && !(targetDistance > 0)) {
    return earlyResult('insufficient-evidence', 'unavailable', { warnings: ['invalid-distance-target'], rule: 'invalid-input' });
  }
  const currentCount = Number.isInteger(context.workingSetCount) && context.workingSetCount > 0
    ? context.workingSetCount : countWorkingSets(sets);

  // Stage B gates: incomplete latest -> baseline/no evidence.
  if (evidence.blocked) {
    return earlyResult('maintain', 'held', {
      warnings: [`incomplete-latest:${evidence.blocked.reasons.join(',')}`],
      fallback: 'The latest matching session is unfinished or incomplete; no suggestion from older rows.',
      rule: 'evidence/incomplete-latest',
      confidence: 'low',
      targets: buildPlanTargets(),
    });
  }
  if (!evidence.latest) {
    const warnings = [];
    if (evidence.excluded.some((item) => item.reasons?.includes('environment-mismatch'))) warnings.push('different-environment-baseline');
    if (evidence.excluded.some((item) => item.reasons?.includes('setup-mismatch'))) warnings.push('different-setup-baseline');
    return earlyResult('insufficient-evidence', 'needs-input', {
      warnings, fallback: 'No comparable prior session yet; today sets the baseline.',
      rule: 'baseline', confidence: 'none', targets: buildPlanTargets(),
    });
  }

  const latestSummaryRaw = summarizeLatest(evidence.latest, anchorSets, shape, sets, compatibilityContext);
  const baseSummary = {
    currentLoadKg: null, currentAssistKg: null, currentBand: null,
    ...(latestSummaryRaw.ok ? latestSummaryRaw : {}),
  };
  if (!latestSummaryRaw.ok) {
    const mixed = ['mixed-loads', 'mixed-assist', 'mixed-band', 'mixed-load-modes'].includes(String(latestSummaryRaw.reason));
    if (!mixed) {
      const anchorReasons = [`anchor-${latestSummaryRaw.reason}`];
      const detail = { sessionOccurrenceId: evidence.latest?.sessionOccurrenceId ?? null, sessionDate: evidence.latest?.sessionDate ?? null, reasons: anchorReasons };
      for (const [key, value] of Object.entries(latestSummaryRaw)) {
        if (key === 'ok' || key === 'reason' || key === 'sets' || value === undefined) continue;
        detail[key] = clone(value);
      }
      evidence.excluded = [detail, ...evidence.excluded];
    }
    const warnings = mixed ? ['uncomparable-loads'] : [`anchor-evidence:${latestSummaryRaw.reason}`];
    return earlyResult('maintain', 'held', {
      warnings,
      fallback: mixed
        ? 'Working sets used mixed loads/conventions, so no single next load is recommended.'
        : anchorEvidenceFallback(latestSummaryRaw),
      rule: mixed ? 'evidence/uncomparable-loads' : 'evidence/anchor-mismatch',
      confidence: 'low',
      targets: buildPlanTargets(),
    });
  }

  const effort = evaluateEffort(latestSummaryRaw.performed, effortTarget);
  let strongEvidence = effort.status === 'easier' || (shape === 'reps' && latestSummaryRaw.maxReps > (bounds?.high ?? 0));
  equipment = normalizeEquipmentContext({
    ...equipment,
    strongEvidence: equipment.strongEvidence === true || strongEvidence,
  });

  const method = policy.preset;
  const threshold = effectiveThreshold({
    method, bounds, shape, policy, effortStatus: effort.status, goalBonus,
    targetDuration, targetDistance,
  });
  const allHit = shape === 'reps'
    ? latestSummaryRaw.minReps >= threshold
    : latestSummaryRaw.minValue >= threshold;
  const hard = effort.hard;

  // Stage C — base candidate.
  const base = makeBaseTarget(shape, {
    ...latestSummaryRaw,
    currentCount,
  }, policy, goal);
  const currentLoad = latestSummaryRaw.currentLoadKg;
  const currentAssist = latestSummaryRaw.currentAssistKg ?? firstAnchor.assistKg ?? 0;
  const currentBand = latestSummaryRaw.currentBand ?? firstAnchor.band ?? null;
  const stepKg = policy.loadRule?.stepKg ?? equipment.stepKg ?? 2.5;
  let baseAction = 'maintain';
  let baseStatus = 'held';
  let baseRule = `${method}/maintain`;
  let baseRequestedLoad = null;
  let baseLoadAction = 'none';
  let baseFallback = null;
  let baseSetCount = currentCount;
  base.targetReps = bounds ? bounds.high : null;
  base.targetDurationSec = targetDuration;
  base.targetDistanceM = targetDistance;
  base.targetLoadKg = currentLoad;
  base.targetAssistKg = currentAssist;
  base.targetBand = currentBand;
  base.targetSetCount = baseSetCount;

  const setRepsBase = (reps, load = currentLoad) => {
    base.targetReps = reps;
    base.targetLoadKg = load;
    base.targetAssistKg = currentAssist;
    base.targetBand = currentBand;
  };

  if (shape === 'reps') {
    if (method === 'manual') {
      baseAction = 'maintain'; baseRule = 'manual/maintain'; setRepsBase(bounds.high);
    } else if (method === 'time' || method === 'distance') {
      // Shape mismatch: base unchanged; stage A should normally prevent this.
      baseAction = 'maintain'; baseRule = `${method}/maintain`; setRepsBase(bounds.high);
    } else if (method === 'linear') {
      if (allHit && true) {
        baseAction = 'increase-weight'; baseStatus = 'actionable'; baseLoadAction = 'increase';
        baseRule = 'linear/load-increase'; setRepsBase(bounds.high);
      } else {
        const resetAfter = policy.loadRule?.resetAfterMisses;
        const resetPct = policy.loadRule?.resetPercent;
        const misses = resetAfter ? (Number.isInteger(context.consecutiveMisses)
          ? context.consecutiveMisses : missCount(evidence.comparable, anchorSets, threshold, shape, sets, compatibilityContext, resetAfter)) : 0;
        if (resetAfter && resetPct && misses >= resetAfter && currentLoad > 0) {
          baseAction = 'reduce-weight'; baseStatus = 'actionable'; baseLoadAction = 'nearest';
          baseRequestedLoad = round2(currentLoad * (1 - resetPct / 100));
          baseRule = 'linear/miss-reset';
          setRepsBase(bounds.high, currentLoad);
        } else {
          baseAction = 'maintain'; baseRule = 'linear/hold';
          setRepsBase(bounds.high);
        }
      }
    } else if (method === 'rep') {
      if (allHit && true) {
        baseAction = 'increase-weight'; baseStatus = 'actionable'; baseLoadAction = 'increase';
        baseRule = 'rep/load-increase'; setRepsBase(bounds.range ? bounds.low : bounds.high);
      } else if (true) {
        baseAction = 'increase-reps'; baseStatus = 'actionable';
        baseRule = 'rep/rep-increase';
        setRepsBase(Math.min(threshold, latestSummaryRaw.minReps + 1));
      } else {
        baseAction = 'maintain'; baseRule = 'rep/hold'; setRepsBase(bounds.high);
      }
    } else if (method === 'double') {
      if (allHit && true) {
        baseAction = 'increase-weight'; baseStatus = 'actionable'; baseLoadAction = 'increase';
        baseRule = 'double/load-increase'; setRepsBase(bounds.range ? bounds.low : bounds.high);
      } else if (true) {
        baseAction = 'increase-reps'; baseStatus = 'actionable'; baseRule = 'double/rep-increase';
        setRepsBase(Math.min(threshold, latestSummaryRaw.minReps + 1));
      } else {
        baseAction = 'maintain'; baseRule = 'double/false-hold'; setRepsBase(bounds.high);
      }
    } else if (method === 'triple') {
      const vr = policy.volumeRule;
      const everyN = vr?.everyNSuccesses ?? 1;
      const maxSets = vr?.maxSets ?? 5;
      const baseSets = vr?.baseSets ?? 3;
      const streak = (Number.isInteger(context.successStreak) ? context.successStreak : 0) + 1;
      if (allHit && true) {
        if (vr?.mode === 'addSet' && currentCount < maxSets && streak >= everyN) {
          baseAction = 'add-set'; baseStatus = 'actionable'; baseRule = 'triple/add-set';
          baseSetCount = currentCount + 1;
          setRepsBase(bounds.high);
        } else if (vr?.mode !== 'addSet' || currentCount >= maxSets) {
          baseAction = 'increase-weight'; baseStatus = 'actionable'; baseLoadAction = 'increase'; baseRule = 'triple/load-increase';
          baseSetCount = baseSets;
          setRepsBase(bounds.range ? bounds.low : bounds.high);
        } else {
          baseAction = 'maintain'; baseRule = 'triple/wait-streak';
          setRepsBase(bounds.high);
        }
      } else if (true) {
        baseAction = 'increase-reps'; baseStatus = 'actionable'; baseRule = 'triple/rep-increase';
        setRepsBase(Math.min(threshold, latestSummaryRaw.minReps + 1));
      } else {
        baseAction = 'maintain'; baseRule = 'triple/false-hold'; setRepsBase(bounds.high);
      }
    } else if (method === 'autoregulated') {
      const easier = effort.status === 'easier';
      const canEasyAdvance = easier && latestSummaryRaw.minReps >= bounds.low && latestSummaryRaw.minReps > 0 && policy.effortRule.advanceOnEasy !== false;
      if (canEasyAdvance || (allHit && true)) {
        baseAction = 'increase-weight'; baseStatus = 'actionable'; baseLoadAction = 'increase'; baseRule = 'autoregulated/load-increase';
        setRepsBase(bounds.range ? bounds.low : bounds.high);
      } else if (true) {
        baseAction = 'increase-reps'; baseStatus = 'actionable'; baseRule = 'autoregulated/rep-increase';
        setRepsBase(Math.min(threshold, latestSummaryRaw.minReps + 1));
      } else {
        baseAction = 'maintain'; baseRule = 'autoregulated/false-hold'; setRepsBase(bounds.high);
      }
    } else if (method === 'percentage' || method === 'training-max') {
      if (allHit && true) {
        baseAction = 'increase-weight'; baseStatus = 'actionable'; baseLoadAction = 'increase'; baseRule = `${method}/load-increase`;
        setRepsBase(bounds.high);
      } else {
        baseAction = 'maintain'; baseRule = `${method}/hold`; setRepsBase(bounds.high);
      }
    } else if (method === 'top-set-backoff') {
      if (allHit && true) {
        baseAction = 'increase-weight'; baseStatus = 'actionable'; baseLoadAction = 'increase'; baseRule = 'top-set-backoff/load-increase';
        setRepsBase(bounds.high);
      } else if (true) {
        baseAction = 'increase-reps'; baseStatus = 'actionable'; baseRule = 'top-set-backoff/rep-increase';
        setRepsBase(Math.min(threshold, latestSummaryRaw.minReps + 1));
      } else {
        baseAction = 'maintain'; baseRule = 'top-set-backoff/false-hold'; setRepsBase(bounds.high);
      }
    } else if (method === 'volume-accumulation') {
      const vr = policy.volumeRule;
      const everyN = vr?.everyNSuccesses ?? 3;
      const maxSets = vr?.maxSets ?? 8;
      const streak = (Number.isInteger(context.successStreak) ? context.successStreak : 0) + 1;
      if (allHit && true && streak >= everyN && currentCount < maxSets) {
        baseAction = 'add-set'; baseStatus = 'actionable'; baseRule = 'volume-accumulation/add-set';
        baseSetCount = currentCount + 1;
        setRepsBase(bounds.high);
      } else {
        baseAction = 'maintain'; baseRule = 'volume-accumulation/hold';
        setRepsBase(bounds.high);
      }
    } else if (method === 'bodyweight') {
      const maxReps = policy.maxReps ?? 20;
      if (allHit && true) {
        const next = Math.max(bounds.high + 1, latestSummaryRaw.minReps + 1);
        if (next <= maxReps) {
          baseAction = 'increase-reps'; baseStatus = 'actionable'; baseRule = 'bodyweight/rep-increase';
          setRepsBase(next, null);
        } else {
          baseAction = 'maintain'; baseRule = 'bodyweight/rep-ceiling';
          setRepsBase(bounds.high, null);
        }
      } else if (true) {
        baseAction = 'increase-reps'; baseStatus = 'actionable'; baseRule = 'bodyweight/rep-increase';
        setRepsBase(Math.min(bounds.high, latestSummaryRaw.minReps + 1), null);
      } else {
        baseAction = 'maintain'; baseRule = 'bodyweight/false-hold'; setRepsBase(bounds.high, null);
      }
    } else if (method === 'weighted-calisthenics') {
      if (allHit && true) {
        baseAction = 'increase-weight'; baseStatus = 'actionable'; baseLoadAction = 'increase'; baseRule = 'weighted-calisthenics/load-increase';
        setRepsBase(bounds.range ? bounds.low : bounds.high);
      } else if (true) {
        baseAction = 'increase-reps'; baseStatus = 'actionable'; baseRule = 'weighted-calisthenics/rep-increase';
        setRepsBase(Math.min(threshold, latestSummaryRaw.minReps + 1));
      } else {
        baseAction = 'maintain'; baseRule = 'weighted-calisthenics/false-hold'; setRepsBase(bounds.high);
      }
    } else if (method === 'assisted') {
      if (allHit && true) {
        if (currentAssist > 0) {
          baseAction = 'reduce-assistance'; baseStatus = 'actionable'; baseRule = 'assisted/reduce-assistance';
          base.targetAssistKg = Math.max(0, round2(currentAssist - stepKg));
          base.targetBand = currentBand;
          setRepsBase(bounds.high, null);
          base.targetAssistKg = Math.max(0, round2(currentAssist - stepKg));
          base.targetBand = currentBand;
        } else if (currentBand) {
          const nextBand = reduceBandAssistance(currentBand);
          const bandWeights = equipment.bandWeights || { L: 10, M: 20, H: 30 };
          baseAction = 'reduce-assistance'; baseStatus = 'actionable'; baseRule = 'assisted/reduce-assistance';
          base.targetBand = nextBand;
          base.targetAssistKg = nextBand ? round2(Number(bandWeights[nextBand])) : 0;
          setRepsBase(bounds.high, null);
          base.targetBand = nextBand;
          base.targetAssistKg = nextBand ? round2(Number(bandWeights[nextBand])) : 0;
        } else {
          const maxReps = policy.maxReps ?? 20;
          const next = Math.max(bounds.high + 1, latestSummaryRaw.minReps + 1);
          if (next <= maxReps) {
            baseAction = 'increase-reps'; baseStatus = 'actionable'; baseRule = 'assisted/rep-increase';
            setRepsBase(next, null);
          } else {
            baseAction = 'maintain'; baseRule = 'assisted/rep-ceiling';
            setRepsBase(bounds.high, null);
          }
        }
      } else if (true) {
        baseAction = 'increase-reps'; baseStatus = 'actionable'; baseRule = 'assisted/rep-increase';
        setRepsBase(Math.min(bounds.high, latestSummaryRaw.minReps + 1), null);
      } else {
        baseAction = 'maintain'; baseRule = 'assisted/false-hold'; setRepsBase(bounds.high, null);
      }
    } else {
      baseAction = 'maintain'; baseRule = `${method}/hold`;
    }
  } else if (shape === 'time') {
    if (method === 'time' || method === 'double' || method === 'linear' || method === 'rep') {
      if (allHit && true) {
        const increment = Math.max(5, Math.round((targetDuration * 0.05) / 5) * 5);
        baseAction = 'increase-duration'; baseStatus = 'actionable'; baseRule = 'time/duration-increase';
        base.targetDurationSec = targetDuration + increment;
      } else {
        baseAction = 'maintain'; baseRule = 'time/hold';
        base.targetDurationSec = targetDuration;
      }
    } else {
      baseAction = 'maintain'; baseRule = `${method}/hold`;
      base.targetDurationSec = targetDuration;
    }
    base.targetLoadKg = currentLoad;
    base.targetReps = null;
  } else if (shape === 'distance') {
    if (method === 'distance' || method === 'double' || method === 'linear' || method === 'rep') {
      if (allHit && true) {
        baseAction = 'increase-distance'; baseStatus = 'actionable'; baseRule = 'distance/distance-increase';
        base.targetDistanceM = round1(Math.max(targetDistance + 0.1, targetDistance * 1.05));
      } else {
        baseAction = 'maintain'; baseRule = 'distance/hold';
        base.targetDistanceM = targetDistance;
      }
    } else {
      baseAction = 'maintain'; baseRule = `${method}/hold`;
      base.targetDistanceM = targetDistance;
    }
    base.targetLoadKg = currentLoad;
    base.targetReps = null;
  }

  base.targetSetCount = baseSetCount;
  const trainingMaxPreview = (method === 'percentage' || method === 'training-max' || method === 'top-set-backoff')
    ? (policy.loadRule?.mode === 'trainingMaxCycle' && (finite(context.trainingMaxValueKg) ?? finite(destination.trainingMaxValueKg)) != null
      ? {
        trainingMaxId: context.trainingMaxId ?? destination.trainingMaxId ?? null,
        currentValueKg: round2(finite(context.trainingMaxValueKg) ?? finite(destination.trainingMaxValueKg)),
        incrementKg: stepKg,
        nextValueKg: round2((finite(context.trainingMaxValueKg) ?? finite(destination.trainingMaxValueKg)) + stepKg),
        requiresApply: true,
      } : null)
    : null;

  // Stage D — guard precedence.
  const deload = contextDeload;
  const lastCleanForReturn = context.lastCleanTrainingDate && String(context.lastCleanTrainingDate).match(/^\d{4}-\d{2}-\d{2}$/)
    ? context.lastCleanTrainingDate
    : evidence.latest.sessionDate;
  const returnResult = resolveReturnStage({ destinationDate, lastCleanTrainingDate: lastCleanForReturn });
  const returnStage = context.returnStage && ['normal', 'ease-back', 'restart'].includes(context.returnStage)
    ? context.returnStage : returnResult.stage;
  const returnDays = returnResult.days;
  const recoverySignal = context.recoverySignal === 'watch' || context.recoverySignal === 'high' || context.recoverySignal === true
    ? (context.recoverySignal === true ? 'watch' : context.recoverySignal) : null;
  const anchorClasses = new Set(anchorSets.map((set) => set.class));
  const anchorIds = new Set(anchorSets.map((set) => set.setId));
  const matchStallRow = (row) => {
    const matched = matchPerformedAnchors(row, anchorSets, sets, shape, compatibilityContext);
    return matched.ok ? matched.sets : null;
  };
  const stallDetected = context.repeatedStall === true
    || (context.repeatedStall === undefined && detectRepeatedStall(evidence.comparable, {
      shape, threshold, matchSets: matchStallRow,
    }).stalled);
  const stallInfo = stallDetected
    ? (context.repeatedStall === true
      ? { stalled: true, sessions: context.stallSessions ?? 3, spanDays: context.stallSpanDays ?? null, reason: 'repeated-stall' }
      : detectRepeatedStall(evidence.comparable, { shape, threshold, matchSets: matchStallRow }))
    : { stalled: false };
  const recoveryApplies = !!recoverySignal && policy.guards.respectRecoveryCaution !== false;

  const guardOrder = ['deload', 'return', 'stall', 'recovery', 'hard', 'base'];
  let winner = 'base';
  if (deload) winner = 'deload';
  else if (returnStage !== 'normal') winner = 'return';
  else if (stallDetected) winner = 'stall';
  else if (recoveryApplies && INCREASE_ACTIONS.has(baseAction)) winner = 'recovery';
  else if (hard) winner = 'hard';

  allAdjustments.push({ type: 'deload', observed: deload, applied: winner === 'deload' });
  allAdjustments.push({ type: 'return', observed: returnStage !== 'normal', applied: winner === 'return', stage: returnStage });
  allAdjustments.push({ type: 'repeated-stall', observed: stallDetected, applied: winner === 'stall', detail: stallInfo });
  allAdjustments.push({ type: 'recovery-hold', observed: recoveryApplies, applied: winner === 'recovery', signal: recoverySignal });
  allAdjustments.push({ type: 'hard-effort', observed: hard, applied: winner === 'hard', detail: { status: effort.status, failures: effort.failures } });
  for (const item of allAdjustments) {
    if (item.observed && !item.applied && winner !== 'base') item.deferredBy = winner;
  }

  let action = baseAction;
  let status = baseStatus;
  let rule = baseRule;
  let targetReps = base.targetReps;
  let targetDurationSec = base.targetDurationSec;
  let targetDistanceM = base.targetDistanceM;
  let targetLoadKg = base.targetLoadKg;
  let targetAssistKg = base.targetAssistKg;
  let targetBand = base.targetBand;
  let targetSetCount = base.targetSetCount;
  let requestedLoadKg = baseRequestedLoad;
  let loadAction = baseLoadAction;
  let equipmentRecord = null;
  let equipmentVerified = true;
  const warnings = [];
  let fallback = null;
  let equipmentBlocked = false;

  if (winner === 'deload') {
    action = 'deload'; status = 'held'; rule = 'guard/deload';
    targetReps = bounds ? bounds.high : null;
    targetDurationSec = targetDuration;
    targetDistanceM = targetDistance;
    targetSetCount = currentCount;
    requestedLoadKg = null; loadAction = 'none';
    targetLoadKg = firstAnchor.loadKg != null ? firstAnchor.loadKg : currentLoad;
    targetAssistKg = currentAssist; targetBand = currentBand;
    fallback = 'Planned/applied deload: follow the lighter prescription; no progression increase.';
  } else if (winner === 'return') {
    if (returnStage === 'restart') {
      action = 'resume'; status = 'needs-input'; rule = 'guard/return-restart';
      targetLoadKg = null; targetAssistKg = null; targetBand = null; targetReps = bounds ? bounds.high : null;
      fallback = '42+ days since last clean strength training: choose a starting load.';
      warnings.push(`return-restart:${returnDays ?? 'unknown'}-days`);
      equipmentVerified = false;
    } else {
      action = 'resume'; status = 'held'; rule = 'guard/return-easeback';
      targetLoadKg = currentLoad; targetReps = bounds ? (bounds.range ? bounds.low : bounds.high) : null;
      targetDurationSec = targetDuration; targetDistanceM = targetDistance;
      targetAssistKg = currentAssist; targetBand = currentBand; targetSetCount = currentCount;
      fallback = '15–41 days since last clean strength training: hold load and rebuild reps.';
      warnings.push(`return-easeback:${returnDays ?? 'unknown'}-days`);
    }
    requestedLoadKg = null; loadAction = 'none';
  } else if (winner === 'stall') {
    targetSetCount = Math.max(1, currentCount - 1);
    const canReduceWeight = (shape === 'reps') && ['weighted', 'addedLoad'].includes(firstAnchor.loadMode) && (currentLoad > 0);
    const preferWeight = (hard || recoveryApplies) && canReduceWeight;
    if (preferWeight) {
      action = 'reduce-weight'; status = 'actionable'; loadAction = 'decrease'; rule = 'guard/repeated-stall-reduce-weight';
      targetLoadKg = currentLoad; targetReps = bounds ? bounds.high : null; targetAssistKg = currentAssist; targetBand = currentBand;
      targetSetCount = currentCount;
      fallback = null;
    } else {
      action = 'reduce-volume'; status = 'actionable'; loadAction = 'none'; rule = 'guard/repeated-stall-reduce-volume';
      targetLoadKg = currentLoad; targetReps = bounds ? bounds.high : null;
      targetDurationSec = targetDuration; targetDistanceM = targetDistance;
      targetAssistKg = currentAssist; targetBand = currentBand;
      fallback = 'Plateau review: keep load steady and consider one fewer working set.';
    }
    const stallDetail = stallDetected ? `Repeated stall across ${stallInfo.sessions || 3} comparable sessions${stallInfo.spanDays ? ` (${stallInfo.spanDays} days)` : ''}.` : 'Repeated stall.';
    fallback = preferWeight ? null : fallback;
    if (preferWeight) warnings.push('repeated-stall:reduce-weight');
    else warnings.push('repeated-stall:reduce-volume');
  } else if (winner === 'recovery') {
    action = 'maintain'; status = 'held'; rule = 'guard/recovery-hold';
    targetLoadKg = currentLoad; targetReps = bounds ? bounds.high : null;
    targetDurationSec = targetDuration; targetDistanceM = targetDistance;
    targetAssistKg = currentAssist; targetBand = currentBand; targetSetCount = currentCount;
    requestedLoadKg = null; loadAction = 'none';
    fallback = `${recoverySignal === 'high' ? 'High' : 'Watch'} recovery signal: hold the current target; policy and program unchanged.`;
    warnings.push(`recovery-hold:${recoverySignal}`);
  } else if (winner === 'hard') {
    action = 'maintain'; status = 'held'; rule = 'guard/hard-effort';
    targetLoadKg = currentLoad; targetReps = bounds ? bounds.high : null;
    targetDurationSec = targetDuration; targetDistanceM = targetDistance;
    targetAssistKg = currentAssist; targetBand = currentBand; targetSetCount = currentCount;
    requestedLoadKg = null; loadAction = 'none';
    fallback = effort.failures > 0 ? 'Failure flag recorded: hold load and repeat the target.'
      : `Hard effort (${effort.status}): hold load and repeat the target.`;
    warnings.push('hard-effort-hold');
  }
  // Configured post-deload resume policy: resume-same-load keeps the last
  // clean target steady for one normal session instead of applying base increase.
  if (winner === 'base' && context.afterDeload === true
    && policy.guards.afterDeload === 'resume-same-load' && INCREASE_ACTIONS.has(action)) {
    action = 'maintain'; status = 'held'; rule = 'after-deload/resume-same-load';
    targetLoadKg = currentLoad; targetReps = bounds ? bounds.high : null;
    targetDurationSec = targetDuration; targetDistanceM = targetDistance;
    targetAssistKg = currentAssist; targetBand = currentBand; targetSetCount = currentCount;
    requestedLoadKg = null; loadAction = 'none';
    fallback = 'Resume-same-load after deload: hold last clean target for this normal session.';
    warnings.push('after-deload:resume-same-load');
  }

  // Stage E — equipment feasibility/rounding for automatic targets.
  const externalMode = ['weighted', 'addedLoad'].includes(firstAnchor.loadMode);
  const useAssist = method === 'assisted' || firstAnchor.loadMode === 'assisted';
  if ('increase-weight' === action && !deload) {
    if (!externalMode) {
      warningOrHold();
    } else if (!(currentLoad > 0)) {
      action = 'maintain'; status = 'held'; rule = 'equipment/missing-current-load';
      targetLoadKg = null; targetReps = bounds ? bounds.high : null; requestedLoadKg = null; loadAction = 'none';
      warnings.push('equipment:missing-current-load');
      fallback = 'No positive current load is available to increase from.';
      equipmentBlocked = true;
    } else {
      const res = resolveLoadIncrease(currentLoad, equipment);
      equipmentRecord = {
        requestedKg: res.requestedKg, appliedKg: res.appliedKg,
        requestedDisplay: res.requestedDisplay, appliedDisplay: res.appliedDisplay,
        rule: res.rule, tiedLower: !!res.tiedLower, equipmentVerified: res.equipmentVerified !== false,
        blockedReason: res.blockedReason ?? null,
      };
      if (res.ok) {
        targetLoadKg = res.appliedKg;
        equipmentVerified = true;
        requestedLoadKg = res.requestedKg;
      } else {
        action = 'maintain'; status = 'held'; rule = `equipment/${res.blockedReason || 'unavailable'}`;
        targetLoadKg = res.appliedKg != null ? res.appliedKg : currentLoad;
        targetReps = bounds ? bounds.high : null;
        requestedLoadKg = res.requestedKg;
        loadAction = 'none';
        equipmentVerified = res.equipmentVerified !== false;
        equipmentBlocked = true;
        warnings.push(`equipment-${res.blockedReason || 'blocked'}`);
        fallback = res.blockedReason === 'equipment-cap'
          ? 'Equipment cap: no owned rung above the current load.'
          : res.blockedReason === 'equipment-step-guard'
            ? 'Owned step exceeds the configured relative guard.'
            : `No feasible equipment step (${res.blockedReason || 'blocked'}).`;
      }
    }
  } else if ('reduce-weight' === action) {
    if (rule === 'linear/miss-reset' && requestedLoadKg != null && requestedLoadKg > 0) {
      const res = resolveLoadNearest(requestedLoadKg, equipment);
      equipmentRecord = {
        requestedKg: requestedLoadKg, appliedKg: res.ok ? res.appliedKg : null,
        requestedDisplay: res.requestedDisplay ?? null, appliedDisplay: res.appliedDisplay ?? null,
        rule: res.rule, tiedLower: !!res.tiedLower, equipmentVerified: res.equipmentVerified !== false,
        blockedReason: res.blockedReason ?? null,
      };
      if (res.ok) {
        targetLoadKg = res.appliedKg;
        targetReps = bounds ? bounds.high : null;
        targetSetCount = currentCount;
      } else {
        action = 'maintain'; status = 'held'; rule = 'equipment/reset-unavailable';
        targetLoadKg = currentLoad; targetReps = bounds ? bounds.high : null;
        warnings.push(`equipment-${res.blockedReason || 'unavailable'}`);
        fallback = 'Reset preview could not be rounded to owned equipment; hold current target.';
        loadAction = 'none';
      }
    } else if (!externalMode || !(currentLoad > 0)) {
      action = 'reduce-volume'; status = 'actionable'; rule = 'equipment/reduce-volume-fallback';
      targetSetCount = Math.max(1, currentCount - 1);
      targetLoadKg = currentLoad; targetReps = bounds ? bounds.high : null;
      warnings.push('equipment:no-lower-load');
      fallback = 'No lighter external load available; reduce volume instead.';
      loadAction = 'none'; requestedLoadKg = null;
    } else {
      const res = resolveLoadDecrease(currentLoad, equipment);
      equipmentRecord = {
        requestedKg: res.requestedKg, appliedKg: res.appliedKg,
        requestedDisplay: res.requestedDisplay, appliedDisplay: res.appliedDisplay,
        rule: res.rule, tiedLower: !!res.tiedLower, equipmentVerified: res.equipmentVerified !== false,
        blockedReason: res.blockedReason ?? null,
      };
      if (res.ok) {
        targetLoadKg = res.appliedKg;
      } else {
        action = 'reduce-volume'; status = 'actionable'; rule = 'equipment/reduce-volume-fallback';
        targetSetCount = Math.max(1, currentCount - 1);
        targetLoadKg = currentLoad;
        warnings.push(`equipment-${res.blockedReason || 'no-lower-load'}`);
        fallback = 'No lighter feasible load; reduce volume instead.';
        loadAction = 'none'; requestedLoadKg = null;
      }
    }
  } else if ('reduce-assistance' === action) {
    if (firstAnchor.band && currentBand && targetBand === currentBand) {
      const nextBand = reduceBandAssistance(currentBand);
      targetBand = nextBand;
      const bw = equipment.bandWeights || { L: 10, M: 20, H: 30 };
      targetAssistKg = nextBand ? round2(Number(bw[nextBand])) : 0;
      warnings.push(`assisted-band:${currentBand}->${nextBand || 'none'}`);
    } else if (currentAssist > 0) {
      targetAssistKg = Math.max(0, round2(currentAssist - stepKg));
    }
    equipmentVerified = true;
  } else if ('manual-selection' === action) {
    // stage F handles final verification
  } else if ('resume' === action || 'deload' === action) {
    equipmentVerified = action === 'resume' && status === 'needs-input' ? false : true;
  } else if ('insufficient-evidence' === action) {
    equipmentVerified = false;
  }

  function warningOrHold() {
    action = 'maintain'; status = 'held'; rule = 'equipment/not-external-load';
    targetLoadKg = currentLoad; targetReps = bounds ? bounds.high : null;
    requestedLoadKg = null; loadAction = 'none'; equipmentBlocked = true;
    warnings.push('equipment:not-external-load');
    fallback = 'This load mode cannot be increased as an external load; use its method-specific progression.';
  }

  // Build targets for all destination sets.
  const primaryBlockId = sets.find((set) => anchorIds.has(set.setId))?.blockId || sets[0]?.blockId || null;
  const anchorTargetMap = new Map();
  const targetSets = sets.map((set) => {
    const plan = targetFromPlanSet(set);
    const isWarmup = set.warmup;
    const isStructure = set.structure;
    const isAnchor = anchorIds.has(set.setId);
    const isBackoff = set.class === 'backoff';
    const baseTarget = {
      blockId: set.blockId, setId: set.setId, exerciseId: set.exerciseId,
      class: set.class, shape: set.shape, role: set.class,
      progressionEligible: set.progressionEligible,
      isAnchor,
      loadMode: set.loadMode,
      loadKg: plan.loadKg,
      assistKg: plan.assistKg,
      band: plan.band,
      reps: plan.reps,
      durationSec: set.shape === 'time' ? plan.durationSec : null,
      distanceM: set.shape === 'distance' ? plan.distanceM : null,
      requestedLoadKg: null,
      rounding: null,
      equipmentVerified: true,
      source: isWarmup ? 'warmup' : isAnchor ? 'anchor' : 'support',
    };
    if (isWarmup || isStructure) return baseTarget;
    if (isAnchor) {
      baseTarget.loadKg = set.shape === 'reps' && !useAssist ? targetLoadKg : (useAssist ? null : targetLoadKg);
      baseTarget.assistKg = useAssist ? targetAssistKg : baseTarget.assistKg;
      baseTarget.band = useAssist ? targetBand : baseTarget.band;
      baseTarget.reps = set.shape === 'reps' ? targetReps : null;
      baseTarget.durationSec = set.shape === 'time' ? targetDurationSec : null;
      baseTarget.distanceM = set.shape === 'distance' ? targetDistanceM : null;
      baseTarget.requestedLoadKg = 'increase-weight' === action || 'reduce-weight' === action || 'resume' === action ? requestedLoadKg : null;
      if (equipmentRecord) {
        baseTarget.requestedLoadKg = equipmentRecord.requestedKg;
        baseTarget.rounding = equipmentRecord;
        baseTarget.equipmentVerified = equipmentRecord.equipmentVerified;
      } else if ('resume' === action && status === 'needs-input') {
        baseTarget.equipmentVerified = false;
      }
      anchorTargetMap.set(set.setId, baseTarget);
      return baseTarget;
    }
    if (isBackoff && (policy.preset === 'top-set-backoff' || set.referenceSetId
      || set.referencePercent != null || set.referenceOffsetKg != null || set.referenceOffsetPercent != null)) {
      // Recalculate support percentage/relative targets from the new/held top
      // load; ties and feasibility follow stage E rounding.
      const refSet = set.referenceSetId ? anchorTargetMap.get(set.referenceSetId)
        : (sets.find((candidate) => candidate.blockId === set.blockId && candidate.class === 'top')
          ? anchorTargetMap.get(sets.find((candidate) => candidate.blockId === set.blockId && candidate.class === 'top').setId)
          : [...anchorTargetMap.values()][0]);
      if (refSet && refSet.loadKg > 0 && set.referencePercent != null) {
        const requested = round2(refSet.loadKg * set.referencePercent / 100);
        const res = resolveLoadNearest(requested, { ...equipment, loadMode: 'weighted' });
        baseTarget.requestedLoadKg = requested;
        if (res.ok) {
          baseTarget.loadKg = res.appliedKg;
          baseTarget.rounding = {
            requestedKg: requested, appliedKg: res.appliedKg,
            requestedDisplay: res.requestedDisplay, appliedDisplay: res.appliedDisplay,
            rule: res.rule, tiedLower: !!res.tiedLower, equipmentVerified: true,
          };
          baseTarget.equipmentVerified = true;
        } else {
          baseTarget.loadKg = plan.loadKg;
          baseTarget.equipmentVerified = false;
          warnings.push('equipment:backoff-rounding-unavailable');
        }
      } else if (refSet && refSet.loadKg > 0 && (set.referenceOffsetKg != null || set.referenceOffsetPercent != null)) {
        const requested = set.referenceOffsetKg != null
          ? round2(refSet.loadKg + set.referenceOffsetKg)
          : round2(refSet.loadKg * (1 + set.referenceOffsetPercent / 100));
        const res = resolveLoadNearest(requested, { ...equipment, loadMode: 'weighted' });
        baseTarget.requestedLoadKg = requested;
        if (res.ok) {
          baseTarget.loadKg = res.appliedKg;
          baseTarget.rounding = {
            requestedKg: requested, appliedKg: res.appliedKg,
            requestedDisplay: res.requestedDisplay, appliedDisplay: res.appliedDisplay,
            rule: res.rule, tiedLower: !!res.tiedLower, equipmentVerified: true,
          };
        } else {
          baseTarget.loadKg = plan.loadKg;
          baseTarget.equipmentVerified = false;
        }
      }
      baseTarget.reps = set.shape === 'reps' ? targetReps : null;
      baseTarget.durationSec = set.shape === 'time' ? targetDurationSec : null;
      baseTarget.distanceM = set.shape === 'distance' ? targetDistanceM : null;
      return baseTarget;
    }
    // Non-anchor support/other sets stay unchanged/support.
    baseTarget.loadKg = 'resume' === action && status === 'needs-input' ? null : plan.loadKg;
    return baseTarget;
  });

  // Determine confidence label (reasoned, not a probability).
  let confidence = evidence.confidence;
  if (confidence === 'high') {
    if (effortTarget && !effort.rated) confidence = 'moderate';
    if (designNeedsModerateWarning(evidence.warnings, warnings)) confidence = 'moderate';
  }
  if ('manual-selection' === action) confidence = 'moderate';
  if (context.lastCleanTrainingDate && evidence.latest?.sessionDate
    && context.lastCleanTrainingDate > evidence.latest.sessionDate
    && daysBetweenDates(evidence.latest.sessionDate, context.lastCleanTrainingDate) > 14
    && confidence === 'high') {
    confidence = 'moderate';
  }
  if ('insufficient-evidence' === action || 'maintain' === action && winner !== 'base') {
    // holds keep the evidence confidence unless blocked/low evidence
    if (!evidence.latest) confidence = 'none';
    else if (confidence === 'high' && winner === 'stall') confidence = 'moderate';
  }

  const evidenceOut = {
    ...finalizeCommon().evidence,
    stall: stallInfo.stalled ? stallInfo : null,
    returnStage,
    returnDays,
    effort: {
      status: effort.status, ratedCount: effort.ratedCount, workingCount: effort.workingCount,
      failures: effort.failures, invalidCount: effort.invalidCount, conflictCount: effort.conflictCount,
      hard: effort.hard, target: effortTargetSource.target, targetSource: effortTargetSource.source,
    },
  };

  // Build outcome before override.
  let decision = /** @type {any} */ ({
    ...finalizeCommon(),
    action,
    status,
    targets: targetSets,
    setCount: targetSetCount,
    currentSetCount: currentCount,
    rule,
    policy: policyOut,
    evidence: evidenceOut,
    adjustments: [...allAdjustments],
    warnings: [...new Set([...defaultWarnings(), ...warnings, ...(equipmentBlocked ? [] : [])])],
    confidence,
    fallback: fallback || ('maintain' === action ? fallbackTextForHold(winner, action, rule) : null),
    explanation: buildExplanation(action, { policy, threshold, effort, method, allHit, latestSummary: latestSummaryRaw, shape, bounds, targetReps, targetLoadKg, targetDurationSec, targetDistanceM }, warnings, fallback),
    trainingMaxPreview,
    equipmentVerified,
  });
  if (equipmentRecord) decision.equipment = equipmentRecord;
  if (equipmentBlocked && 'maintain' === action && fallback) decision.fallback = fallback;
  if ('maintain' === action && winner === 'base' && method === 'manual') {
    decision.fallback = 'Manual progression: no automatic change.';
  }
  if (decision.fallback == null) delete decision.fallback;

  // Stage F — explicit athlete override.
  applyOverrideStage(decision, context.override, {
    sessionOccurrenceId, destinationDate, nowISO, sessionEnded: context.sessionEnded === true,
    equipment, primaryBlockId,
  });

  // Final normalization of public shape.
  return decision;
}

function designNeedsModerateWarning(evidenceWarnings, warnings) {
  return (Array.isArray(evidenceWarnings) && evidenceWarnings.length > 0)
    || (Array.isArray(warnings) && warnings.some((w) => w.startsWith('legacy-')));
}
function fallbackTextForHold(winner, action, rule) {
  if (winner === 'base') return null;
  return null;
}

function anchorEvidenceFallback(summary) {
  const ids = (value) => Array.isArray(value) ? value.join(', ') : '';
  switch (summary.reason) {
    case 'missing-anchor-set':
      return `Required progression anchor evidence is missing: ${ids(summary.missingSetIds)}. No automatic increase.`;
    case 'unmatched-evidence-set':
      return `Evidence contains unmatched canonical set identity: ${ids(summary.extraSetIds)}. No automatic increase.`;
    case 'duplicate-evidence-set':
      return `Evidence duplicates performed set identity ${summary.setId}; one performed set cannot satisfy multiple anchors.`;
    case 'missing-evidence-identity':
      return 'Structured evidence is missing a required canonical set identity; positional fallback is only valid for genuine legacy evidence.';
    case 'invalid-evidence-identity':
    case 'invalid-evidence-set':
      return 'Evidence carries malformed canonical set/block identity or set shape; no automatic increase.';
    case 'ambiguous-anchor-identity':
      return `Prescription anchor identity is ambiguous${summary.setId ? ` (${summary.setId})` : ''}; evidence cannot be matched one-to-one.`;
    case 'block-mismatch':
      return `Performed set ${summary.setId || ''} conflicts with its canonical block identity; no cross-block match is allowed.`;
    case 'exercise-mismatch':
      return `Performed set ${summary.setId || ''} belongs to a different exercise identity.`;
    case 'warmup-anchor-conflict':
      return `Performed warm-up row ${summary.setId || ''} conflicts with a progression anchor identity.`;
    case 'ambiguous-legacy-blocks':
      return 'Unidentified legacy evidence cannot be mapped positionally across repeated or ambiguous destination blocks.';
    case 'legacy-anchor-count-mismatch': {
      const actual = summary.actualCount ?? 0;
      const expected = summary.expectedCount ?? 0;
      return `Legacy evidence provides ${actual} performed anchor set${actual === 1 ? '' : 's'} for ${expected} required anchor${expected === 1 ? '' : 's'}; incomparable structure.`;
    }
    case 'legacy-structure-mismatch':
      return `Legacy evidence structure is incompatible with anchor ${summary.setId || ''}${summary.reason ? ` (${summary.reason})` : ''}.`;
    case 'incomplete-anchor-set':
      return `Performed anchor set ${summary.setId || ''} is not confirmed complete; no automatic increase.`;
    case 'class-mismatch':
      return `Performed set ${summary.setId || ''} role/class ${summary.class || ''} conflicts with prescribed ${summary.expectedClass || ''}; support or technique work cannot satisfy this anchor.`;
    case 'shape-mismatch':
      return `Performed set ${summary.setId || ''} shape ${summary.shape || ''} conflicts with prescribed ${summary.expectedShape || ''}.`;
    case 'measurement-mismatch':
      return `Performed set ${summary.setId || ''} carries conflicting measurement fields${summary.reason ? ` (${summary.reason})` : ''}.`;
    case 'invalid-measurement':
      return `Performed set ${summary.setId || ''} has invalid measurement ${summary.measurement || 'value'}${summary.side ? ` on ${summary.side} side` : ''}${summary.segmentIndex != null ? ` in segment ${summary.segmentIndex + 1}` : ''}.`;
    case 'load-mode-mismatch':
      return `Performed set ${summary.setId || ''} load mode ${summary.loadMode || ''} conflicts with prescribed ${summary.expectedLoadMode || ''}.`;
    case 'invalid-load-evidence':
      return `Performed set ${summary.setId || ''} has invalid or conflicting load evidence${summary.field ? ` (${summary.field})` : ''}.`;
    case 'convention-mismatch':
    case 'target-mismatch':
      return `Performed set ${summary.setId || ''} convention/basis conflicts with the prescribed evidence bucket${summary.field ? ` (${summary.field})` : ''}.`;
    case 'environment-mismatch':
      return `Performed set ${summary.setId || ''} belongs to a different equipment environment.`;
    case 'setup-mismatch':
      return `Performed set ${summary.setId || ''} belongs to a different setup identity.`;
    case 'incomplete-independent-side':
      return `Performed set ${summary.setId || ''} has an incomplete independent side${summary.side ? ` (${summary.side})` : ''}; both sides must complete.`;
    case 'invalid-independent-sides':
      return `Performed set ${summary.setId || ''} carries malformed independent-side evidence.`;
    case 'mixed-independent-sides':
      return `Performed set ${summary.setId || ''} has conflicting independent-side loads; no uniform anchor load can be taken.`;
    case 'invalid-segment-evidence':
      return `Performed structured set ${summary.setId || ''} has invalid or missing segment evidence${summary.reason ? ` (${summary.reason})` : ''}.`;
    case 'segment-kind-mismatch':
      return `Performed structured set ${summary.setId || ''} segment ${Number(summary.segmentIndex ?? 0) + 1} kind ${summary.kind || ''} conflicts with required ${summary.expectedKind || ''}.`;
    case 'duplicate-segment-identity':
      return `Performed structured set ${summary.setId || ''} duplicates a segment identity.`;
    case 'invalid-reps':
      return `Performed anchor repetition evidence is invalid; no automatic increase.`;
    case 'invalid-time':
    case 'invalid-duration':
      return `Performed anchor duration evidence is invalid; no automatic increase.`;
    case 'invalid-distance':
      return `Performed anchor distance evidence is invalid; no automatic increase.`;
    case 'missing-load':
    case 'missing-assist':
    case 'missing-band':
      return `Performed anchor evidence is missing required ${summary.reason.replace('missing-', '')} data; no automatic increase.`;
    case 'mixed-loads':
    case 'mixed-assist':
    case 'mixed-band':
    case 'mixed-load-modes':
      return `Performed anchor evidence is not uniform (${summary.reason}); no automatic increase.`;
    default:
      return `Required anchor evidence is invalid (${summary.reason || 'unknown'}); no automatic increase.`;
  }
}

function validateOverride(raw, context) {
  if (!isRecord(raw)) return { ok: false, reason: 'invalid-override' };
  const state = overrideState(raw, context);
  if (!state.active) return { ok: false, reason: state.reason || 'expired' };
  let blockId = null;
  if (raw.blockId != null) {
    if (typeof raw.blockId !== 'string' || !isValidId(raw.blockId, 'pxb')) return { ok: false, reason: 'invalid-block-id' };
    blockId = raw.blockId;
  }
  let setId = null;
  if (raw.setId != null) {
    if (typeof raw.setId !== 'string' || !isValidId(raw.setId, 'pxs')) return { ok: false, reason: 'invalid-set-id' };
    setId = raw.setId;
  }
  const targetRaw = isRecord(raw.target) ? raw.target : {};
  const target = {};
  let hasField = false;
  if (targetRaw.weightKg != null) {
    const n = finite(targetRaw.weightKg);
    if (n == null || n <= 0 || n > 1500) return { ok: false, reason: 'invalid-weight' };
    target.weightKg = round2(n); hasField = true;
  }
  if (targetRaw.reps != null) {
    const n = integer(targetRaw.reps);
    if (n == null || n < 1 || n > 100) return { ok: false, reason: 'invalid-reps' };
    target.reps = n; hasField = true;
  }
  if (targetRaw.durationSec != null) {
    const n = integer(targetRaw.durationSec);
    if (n == null || n < 1 || n > 86400) return { ok: false, reason: 'invalid-duration' };
    target.durationSec = n; hasField = true;
  }
  if (targetRaw.distanceM != null) {
    const n = finite(targetRaw.distanceM);
    if (n == null || n <= 0 || n > 100000) return { ok: false, reason: 'invalid-distance' };
    target.distanceM = round2(n); hasField = true;
  }
  if (targetRaw.sets != null) {
    const n = integer(targetRaw.sets);
    if (n == null || n < 1 || n > 20) return { ok: false, reason: 'invalid-sets' };
    target.sets = n; hasField = true;
  }
  if (targetRaw.assistKg != null) {
    const n = finite(targetRaw.assistKg);
    if (n == null || n < 0 || n > 500) return { ok: false, reason: 'invalid-assist' };
    target.assistKg = round2(n); hasField = true;
  }
  if (targetRaw.band !== undefined && targetRaw.band !== null) {
    if (!['L', 'M', 'H'].includes(String(targetRaw.band))) return { ok: false, reason: 'invalid-band' };
    target.band = String(targetRaw.band); hasField = true;
  }
  if (!hasField) return { ok: false, reason: 'empty-override-target' };
  return {
    ok: true,
    override: {
      overrideId: isValidOverrideId(raw.overrideId) ? raw.overrideId : newOverrideId(),
      sessionOccurrenceId: context.sessionOccurrenceId,
      target,
      weightKg: target.weightKg ?? null,
      reps: target.reps ?? null,
      durationSec: target.durationSec ?? null,
      distanceM: target.distanceM ?? null,
      sets: target.sets ?? null,
      assistKg: target.assistKg ?? null,
      band: target.band,
      blockId,
      setId,
      reason: raw.reason != null ? sanitizeText(raw.reason, 240) : null,
    },
  };
}
function isValidOverrideId(id) {
  return typeof id === 'string' && /^ovr_[A-Za-z0-9]+_[A-Za-z0-9]+$/.test(id) && id.length <= 80;
}
function overrideTargetText(override) {
  const parts = [];
  if (override.weightKg != null) parts.push(`${override.weightKg} kg`);
  if (override.reps != null) parts.push(`× ${override.reps}`);
  if (override.durationSec != null) parts.push(`${override.durationSec} s`);
  if (override.distanceM != null) parts.push(`${override.distanceM} m`);
  if (override.assistKg != null) parts.push(`assist ${override.assistKg} kg`);
  if (override.band !== undefined && override.band != null) parts.push(`band ${override.band}`);
  if (override.sets != null) parts.push(`${override.sets} sets`);
  return parts.join(' ') || 'target changed';
}
function originalTargetText(decision) {
  const t = decision.targets?.find((item) => item.isAnchor) || decision.targets?.[0];
  if (!t) return decision.action;
  const parts = [];
  if (t.loadKg != null) parts.push(`${t.loadKg} kg`);
  if (t.reps != null) parts.push(`× ${t.reps}`);
  if (t.durationSec != null) parts.push(`${t.durationSec} s`);
  if (t.distanceM != null) parts.push(`${t.distanceM} m`);
  return parts.join(' ') || decision.action;
}

function resolveOverrideScope(decision, override, primaryBlockId) {
  const targets = Array.isArray(decision.targets) ? decision.targets : [];
  if (!targets.length) return { ok: false, reason: 'no-override-targets' };
  const seenSetIds = new Set();
  for (const target of targets) {
    if (!isRecord(target) || !isValidId(target.setId, 'pxs')) return { ok: false, reason: 'invalid-set-id' };
    if (!isValidId(target.blockId, 'pxb')) return { ok: false, reason: 'invalid-block-id' };
    if (seenSetIds.has(target.setId)) return { ok: false, reason: 'ambiguous-set', setId: target.setId };
    seenSetIds.add(target.setId);
  }
  const blockIds = new Set();
  let currentBlockId = null;
  let currentExerciseId = null;
  for (const target of targets) {
    if (target.blockId !== currentBlockId) {
      if (blockIds.has(target.blockId)) return { ok: false, reason: 'ambiguous-block', blockId: target.blockId };
      blockIds.add(target.blockId);
      currentBlockId = target.blockId;
      currentExerciseId = target.exerciseId ?? null;
    } else if (currentExerciseId != null && target.exerciseId != null && target.exerciseId !== currentExerciseId) {
      return { ok: false, reason: 'ambiguous-block', blockId: target.blockId };
    }
  }
  let scope;
  if (override.setId != null) {
    if (override.blockId != null && !blockIds.has(override.blockId)) {
      return { ok: false, reason: 'unknown-block', blockId: override.blockId };
    }
    const target = targets.find((item) => item.setId === override.setId);
    if (!target) return { ok: false, reason: 'unknown-set', setId: override.setId };
    if (override.blockId != null && target.blockId !== override.blockId) {
      return { ok: false, reason: 'cross-block-target', setId: override.setId, blockId: override.blockId };
    }
    if (target.class === 'warmup') return { ok: false, reason: 'warmup-target', setId: override.setId };
    scope = [target];
  } else if (override.blockId != null) {
    if (!blockIds.has(override.blockId)) return { ok: false, reason: 'unknown-block', blockId: override.blockId };
    scope = targets.filter((target) => target.blockId === override.blockId && target.class !== 'warmup');
    if (!scope.length) return { ok: false, reason: 'warmup-target', blockId: override.blockId };
  } else {
    if (!primaryBlockId || !blockIds.has(primaryBlockId)) return { ok: false, reason: 'unknown-block', blockId: primaryBlockId };
    scope = targets.filter((target) => target.blockId === primaryBlockId && target.class !== 'warmup');
    if (!scope.length) return { ok: false, reason: 'warmup-target', blockId: primaryBlockId };
  }

  if (override.weightKg != null && scope.some((target) => !['weighted', 'addedLoad'].includes(target.loadMode))) {
    return { ok: false, reason: 'incompatible-weight-mode' };
  }
  if (override.reps != null && scope.some((target) => target.shape !== 'reps')) {
    return { ok: false, reason: 'incompatible-reps-shape' };
  }
  if (override.durationSec != null && scope.some((target) => target.shape !== 'time')) {
    return { ok: false, reason: 'incompatible-duration-shape' };
  }
  if (override.distanceM != null && scope.some((target) => target.shape !== 'distance')) {
    return { ok: false, reason: 'incompatible-distance-shape' };
  }
  if (override.assistKg != null && scope.some((target) => target.loadMode !== 'assisted')) {
    return { ok: false, reason: 'incompatible-assist-mode' };
  }
  if (override.band !== undefined && scope.some((target) => !['assisted', 'banded'].includes(target.loadMode))) {
    return { ok: false, reason: 'incompatible-band-mode' };
  }
  return { ok: true, targets: scope };
}
function rejectOverride(decision, reason) {
  decision.warnings = [...new Set([...decision.warnings, `invalid-override-ignored:${reason}`])];
  decision.adjustments = [...decision.adjustments, { type: 'override', observed: true, applied: false, reason }];
  return decision;
}

function applyOverrideStage(decision, overrideRaw, stage) {
  const { sessionOccurrenceId, destinationDate, nowISO, equipment, primaryBlockId } = stage;
  if (overrideRaw == null) return decision;
  const overrideCheck = validateOverride(overrideRaw, {
    sessionOccurrenceId,
    destinationDate,
    nowISO,
    sessionEnded: stage.sessionEnded === true,
  });
  if (!overrideCheck.ok) return rejectOverride(decision, overrideCheck.reason);
  const override = overrideCheck.override;
  const scopeCheck = resolveOverrideScope(decision, override, primaryBlockId);
  if (!scopeCheck.ok) return rejectOverride(decision, scopeCheck.reason);
  const selectedTargets = scopeCheck.targets;

  const original = clone({
    ...decision,
    targets: clone(decision.targets),
    explanation: [...decision.explanation],
    warnings: [...decision.warnings],
    adjustments: clone(decision.adjustments),
    evidence: clone(decision.evidence),
    policy: clone(decision.policy),
  });
  const overrideWarnings = [];
  for (const target of selectedTargets) {
    if (override.weightKg != null) {
      target.loadKg = override.weightKg;
      target.requestedLoadKg = override.weightKg;
      target.rounding = null;
    }
    if (override.reps != null) target.reps = override.reps;
    if (override.durationSec != null) target.durationSec = override.durationSec;
    if (override.distanceM != null) target.distanceM = override.distanceM;
    if (override.assistKg != null) target.assistKg = override.assistKg;
    if (override.band !== undefined) target.band = override.band;
  }
  const externalScope = selectedTargets.filter((target) => ['weighted', 'addedLoad'].includes(target.loadMode));
  let overrideEquipmentVerified = true;
  if (override.weightKg != null) {
    const chosen = override.weightKg;
    for (const target of externalScope) {
      const verify = verifyLoadFeasible(chosen, {
        ...equipment,
        loadMode: target.loadMode === 'addedLoad' ? 'addedLoad' : 'weighted',
      });
      if (!verify.feasible) {
        overrideEquipmentVerified = false;
        overrideWarnings.push(`manual-target-not-equipment-verified:${verify.reason || 'infeasible'}`);
      }
      target.equipmentVerified = verify.feasible;
      target.requestedLoadKg = chosen;
      target.rounding = verify.feasible
        ? { requestedKg: chosen, appliedKg: chosen, requestedDisplay: null, appliedDisplay: null, rule: 'explicit-override-verified', equipmentVerified: true }
        : { requestedKg: chosen, appliedKg: chosen, requestedDisplay: null, appliedDisplay: null, rule: 'explicit-override-unverified', equipmentVerified: false, blockedReason: verify.reason || null };
    }
  } else if (externalScope.length) {
    overrideEquipmentVerified = externalScope.every((target) => target.equipmentVerified !== false);
  }
  if (override.sets != null) decision.setCount = override.sets;
  decision.action = 'manual-selection';
  decision.status = 'actionable';
  decision.rule = 'override/manual-selection';
  decision.original = original;
  decision.override = {
    overrideId: override.overrideId,
    scope: 'session',
    sessionOccurrenceId,
    target: clone(override.target),
    reason: override.reason || null,
    equipmentVerified: overrideEquipmentVerified,
    originalAction: original.action,
    ...(override.blockId != null ? { blockId: override.blockId } : {}),
    ...(override.setId != null ? { setId: override.setId } : {}),
  };
  decision.equipmentVerified = overrideEquipmentVerified;
  decision.warnings = [...new Set([...decision.warnings, ...overrideWarnings])];
  decision.adjustments = [...decision.adjustments, { type: 'override', observed: true, applied: true, overrideId: override.overrideId, originalAction: original.action, equipmentVerified: overrideEquipmentVerified }];
  decision.confidence = overrideEquipmentVerified ? 'moderate' : 'low';
  decision.fallback = null;
  decision.explanation = [
    ...decision.explanation,
    `Your override for this session: ${overrideTargetText(override)}. Suggestion was ${original.action}${original.targets?.[0] ? ` (${originalTargetText(original)})` : ''}.`,
    ...(overrideEquipmentVerified ? [] : ['This manual target is not verified by your owned equipment; it is shown as your explicit choice.']),
  ];
  return decision;
}

function buildExplanation(action, detail, warnings, fallback) {
  const lines = [];
  const labels = {
    'increase-weight': 'Increase weight', 'increase-reps': 'Build reps', 'increase-duration': 'Increase duration',
    'increase-distance': 'Increase distance', 'add-set': 'Add a working set', maintain: 'Hold current target',
    'reduce-weight': 'Reduce load', 'reduce-volume': 'Reduce volume', 'reduce-assistance': 'Reduce assistance',
    deload: 'Deload', resume: 'Resume training', 'insufficient-evidence': 'Not enough comparable evidence',
    'manual-selection': 'Using your override',
  };
  lines.push(labels[action] || action);
  if (detail?.policy) lines.push(`Rule: ${policySummary(detail.policy, null)}.`);
  if (detail?.latestSummary && detail?.shape) {
    const summary = detail.latestSummary;
    const value = detail.shape === 'reps'
      ? `${summary.minReps}–${summary.maxReps} reps`
      : detail.shape === 'time' ? `${summary.minValue} s` : `${summary.minValue} m`;
    lines.push(`Last comparable session: ${value}.`);
  }
  if (detail?.effort) {
    lines.push(`Effort: ${detail.effort.status}${detail.effort.failures ? ' (failure flag)' : ''}.`);
  }
  if (detail?.bounds && detail?.method) {
    lines.push(`Target: ${detail.bounds.low === detail.bounds.high ? detail.bounds.high : `${detail.bounds.low}–${detail.bounds.high}`} reps; progression threshold ${detail.threshold}.`);
  }
  if (detail?.targetLoadKg != null) lines.push(`Target load: ${detail.targetLoadKg} kg.`);
  if (detail?.targetDurationSec != null) lines.push(`Target duration: ${detail.targetDurationSec} s.`);
  if (detail?.targetDistanceM != null) lines.push(`Target distance: ${detail.targetDistanceM} m.`);
  if (Array.isArray(warnings) && warnings.length) lines.push(`Notes: ${[...new Set(warnings)].join('; ')}.`);
  if (fallback) lines.push(fallback);
  return lines;
}

function daysBetweenDates(from, to) {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.round((b - a) / 86400000);
}