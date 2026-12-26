// @ts-check
// =============================================================================
// EFFECTIVE PRESCRIPTION RESOLUTION (docs/design/advanced-programming-0.41/m1/src/prescription/resolve.js)
//
// Pure read: resolves a canonical v2 plan (or legacy read adapter) for one
// week/day into concrete sets, loads, effort/rest/tempo inheritance, policies,
// training-max references and rounding records. Never mutates a program/state.
// =============================================================================
import {
  normalizeLegacyProgram,
} from './legacy.js';
import {
  normalizeProgramPrescriptionPlan, validateProgramPrescriptionPlan,
  defaultProgressionRole, DAY_KEYS,
} from './model.js';
import {
  normalizeProgressionPolicy, resolvePolicy, resolveEffortTarget,
  normalizeDeloadRule, effectiveDeloadRule, policySummary,
} from '../progression/policy.js';
import { resolveActiveTrainingMax, resolveExplicitTrainingMax, isValidLocalDate } from '../progression/training-max.js';
import {
  normalizeEquipmentContext, resolveLoadNearest, resolveLoadChange, verifyLoadFeasible,
} from '../progression/rounding.js';
import { fromCanonicalWeight } from '../metrics/weight-unit.js';

function round2(v) {
  return Math.round(Number(v) * 100) / 100;
}
function isRecord(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}
function clone(value) {
  return value == null ? value : JSON.parse(JSON.stringify(value));
}
function positive(v) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function deloadVolumeReducedSets(sets, rule) {
  if (!rule || rule.volumeReduce === 'none') return sets;
  const nonWarm = sets.filter((set) => set.class !== 'warmup');
  if (nonWarm.length <= 1) return sets;
  let count;
  if (rule.volumeReduce === 'halve') {
    count = Math.max(Math.min(2, nonWarm.length), Math.round(nonWarm.length / 2));
  } else {
    count = Math.max(1, Math.round(nonWarm.length * (1 - rule.volumePercent / 100)));
  }
  count = Math.min(nonWarm.length, count);
  if (count >= nonWarm.length) return sets;
  const out = [];
  let keptNonWarm = 0;
  for (const set of sets) {
    if (set.class === 'warmup') out.push(set);
    else if (keptNonWarm < count) {
      out.push(set);
      keptNonWarm += 1;
    }
  }
  return out.map((set, index) => ({ ...set, order: index }));
}

function roundingRecord(result, unit) {
  if (!result) return null;
  return {
    requestedKg: result.requestedKg ?? null,
    appliedKg: result.appliedKg ?? null,
    requestedDisplay: result.requestedDisplay ?? null,
    appliedDisplay: result.appliedDisplay ?? null,
    rule: result.rule || 'none',
    ...(result.tiedLower ? { tiedLower: true } : {}),
    ...(result.guard ? { guard: result.guard } : {}),
  };
}
function displayNumber(kg, unit) {
  const n = fromCanonicalWeight(kg, unit);
  return n == null ? null : round2(n);
}

/** @returns {any} */
function resolveNumericExternal(requestedRaw, factor, equipment, unit) {
  const requestedKg = round2(requestedRaw * factor);
  if (equipment) {
    const res = resolveLoadNearest(requestedKg, equipment);
    if (!res.ok) return { ok: false, status: 'needs-input', requestedKg, appliedKg: null, warning: `blocked:${res.blockedReason}`, rounding: roundingRecord(res, unit) };
    const verify = verifyLoadFeasible(res.appliedKg, equipment);
    return {
      ok: true, status: 'resolved', requestedKg, appliedKg: res.appliedKg,
      rounding: roundingRecord(res, unit), equipmentVerified: verify.feasible,
      ...(verify.feasible ? {} : { warning: `load-not-equipment-verified:${verify.reason}` }),
    };
  }
  return {
    ok: true, status: 'resolved', requestedKg, appliedKg: requestedKg,
    rounding: {
      requestedKg, appliedKg: requestedKg,
      requestedDisplay: displayNumber(requestedKg, unit), appliedDisplay: displayNumber(requestedKg, unit),
      rule: 'exact',
    },
    equipmentVerified: true,
  };
}

function resolveLoadTarget(target, ctx) {
  const { unit, equipment, context, block, set, seenLoads, deloadFactor } = ctx;
  const base = {
    status: 'resolved', loadMode: 'weighted', externalLoadKg: null, loadKg: null,
    assistKg: null, band: null, bandResistanceKg: null,
    requestedKg: null, appliedKg: null, rounding: null,
    equipmentVerified: true, warnings: [], trainingMaxId: null, referenceSetId: null,
    addedLoadKg: null,
  };
  if (!target || target.kind === 'unspecified') {
    return { ...base, loadMode: 'weighted' };
  }
  if (target.kind === 'absolute') {
    const res = resolveNumericExternal(target.kg, deloadFactor, null, unit);
    const applied = res.ok ? res.appliedKg : null;
    let verify = { feasible: true, reason: null };
    if (equipment && applied != null) verify = verifyLoadFeasible(applied, equipment);
    const warnings = [];
    if (!verify.feasible) warnings.push(`load-not-equipment-verified:${verify.reason}`);
    return {
      ...base,
      status: res.ok ? 'resolved' : res.status,
      loadMode: 'weighted',
      externalLoadKg: res.ok ? res.appliedKg : null,
      loadKg: res.ok ? res.appliedKg : null,
      requestedKg: res.ok ? res.requestedKg : round2(target.kg * deloadFactor),
      appliedKg: res.ok ? res.appliedKg : null,
      rounding: {
        requestedKg: res.ok ? res.requestedKg : round2(target.kg * deloadFactor),
        appliedKg: applied,
        requestedDisplay: displayNumber(res.ok ? res.requestedKg : target.kg * deloadFactor, unit),
        appliedDisplay: applied == null ? null : displayNumber(applied, unit),
        rule: 'exact',
      },
      equipmentVerified: verify.feasible,
      warnings,
    };
  }
  if (target.kind === 'trainingMaxPercent') {
    const query = {
      exerciseId: block.exerciseId,
      setupId: ctx.setupId,
      equipmentProfileId: context.equipmentProfileId ?? null,
      programId: ctx.programId,
      sessionDate: ctx.sessionDate,
    };
    const explicitTrainingMaxId = target.trainingMaxId ?? block.trainingMaxId ?? null;
    const tm = explicitTrainingMaxId
      ? resolveExplicitTrainingMax(ctx.trainingMaxes || context.trainingMaxes || [], query, explicitTrainingMaxId)
      : resolveActiveTrainingMax(ctx.trainingMaxes || context.trainingMaxes || [], query);
    if (!tm) {
      return {
        ...base, status: 'needs-training-max', requestedKg: null, appliedKg: null,
        warnings: [explicitTrainingMaxId
          ? `needs-training-max: explicit ${explicitTrainingMaxId} is missing, mismatched or not yet effective`
          : 'needs-training-max: no active matching training max record'],
      };
    }
    const requestedRaw = tm.valueKg * target.percent / 100;
    const res = resolveNumericExternal(requestedRaw, deloadFactor, equipment, unit);
    return {
      ...base,
      status: res.ok ? 'resolved' : res.status,
      loadMode: 'weighted',
      externalLoadKg: res.ok ? res.appliedKg : null,
      loadKg: res.ok ? res.appliedKg : null,
      requestedKg: res.requestedKg,
      appliedKg: res.ok ? res.appliedKg : null,
      rounding: res.rounding || null,
      equipmentVerified: res.equipmentVerified !== false && res.ok,
      trainingMaxId: tm.trainingMaxId,
      warnings: res.warning ? [res.warning] : [],
    };
  }
  if (target.kind === 'oneRmPercent') {
    const oneRm = positive(context.oneRmKg);
    if (oneRm == null) {
      return { ...base, status: 'needs-input', warnings: ['needs-one-rm-reference'] };
    }
    const res = resolveNumericExternal(oneRm * target.percent / 100, deloadFactor, equipment, unit);
    return {
      ...base, status: res.ok ? 'resolved' : res.status,
      loadMode: 'weighted', externalLoadKg: res.ok ? res.appliedKg : null, loadKg: res.ok ? res.appliedKg : null,
      requestedKg: res.requestedKg, appliedKg: res.ok ? res.appliedKg : null,
      rounding: res.rounding || null, equipmentVerified: res.equipmentVerified !== false && res.ok,
      warnings: res.warning ? [res.warning] : [],
    };
  }
  if (target.kind === 'percentOfSet' || target.kind === 'relativeToSet') {
    const ref = seenLoads.get(target.refSetId);
    if (!ref || ref.status !== 'resolved' || ref.externalLoadKg == null || !(ref.externalLoadKg > 0)) {
      return {
        ...base, status: 'reference-unresolved', referenceSetId: target.refSetId,
        warnings: ['reference-set-unresolved'],
      };
    }
    let requestedRaw;
    if (target.kind === 'percentOfSet') requestedRaw = ref.externalLoadKg * target.percent / 100;
    else if (target.offsetKg != null) requestedRaw = ref.externalLoadKg + target.offsetKg;
    else requestedRaw = ref.externalLoadKg * (1 + target.offsetPercent / 100);
    if (!(requestedRaw > 0)) {
      return { ...base, status: 'needs-input', referenceSetId: target.refSetId, warnings: ['relative-load-non-positive'] };
    }
    // Referenced sets already reflect any deload load factor; applying it again
    // would double-reduce a percentage/relative back-off target.
    const res = resolveNumericExternal(requestedRaw, 1, equipment, unit);
    return {
      ...base, status: res.ok ? 'resolved' : res.status,
      loadMode: 'weighted', externalLoadKg: res.ok ? res.appliedKg : null, loadKg: res.ok ? res.appliedKg : null,
      requestedKg: res.requestedKg, appliedKg: res.ok ? res.appliedKg : null,
      rounding: res.rounding || null, equipmentVerified: res.equipmentVerified !== false && res.ok,
      referenceSetId: target.refSetId, warnings: res.warning ? [res.warning] : [],
    };
  }
  if (target.kind === 'bodyweight') {
    return { ...base, loadMode: 'bodyweight', externalLoadKg: 0, loadKg: null, equipmentVerified: true };
  }
  if (target.kind === 'addedLoad') {
    const res = resolveNumericExternal(target.kg, deloadFactor, equipment, unit);
    return {
      ...base, status: res.ok ? 'resolved' : res.status,
      loadMode: 'addedLoad', externalLoadKg: res.ok ? res.appliedKg : null,
      loadKg: res.ok ? res.appliedKg : null, addedLoadKg: res.ok ? res.appliedKg : null,
      requestedKg: res.requestedKg, appliedKg: res.ok ? res.appliedKg : null,
      rounding: res.rounding || null, equipmentVerified: res.equipmentVerified !== false && res.ok,
      warnings: res.warning ? [res.warning] : [],
    };
  }
  if (target.kind === 'assisted') {
    const bandWeights = equipment?.bandWeights || context.bandWeights || { L: 10, M: 20, H: 30 };
    const band = target.band || null;
    const assist = target.assistKg != null
      ? round2(target.assistKg)
      : round2(Number(bandWeights[band] ?? 0));
    return {
      ...base, loadMode: 'assisted', assistKg: assist, band, equipmentVerified: true,
    };
  }
  if (target.kind === 'banded') {
    const bandWeights = equipment?.bandWeights || context.bandWeights || { L: 10, M: 20, H: 30 };
    const resistance = target.resistanceKg != null
      ? round2(target.resistanceKg)
      : round2(Number(bandWeights[target.band] ?? 0));
    return {
      ...base, loadMode: 'banded', band: target.band || null,
      bandResistanceKg: resistance, equipmentVerified: true,
    };
  }
  if (target.kind === 'previous') {
    const prev = positive(context.previousLoadKg);
    if (prev == null) return { ...base, status: 'needs-input', warnings: ['needs-previous-load'] };
    const res = resolveNumericExternal(prev, deloadFactor, equipment, unit);
    return {
      ...base, status: res.ok ? 'resolved' : res.status,
      loadMode: 'weighted', externalLoadKg: res.ok ? res.appliedKg : null, loadKg: res.ok ? res.appliedKg : null,
      requestedKg: res.requestedKg, appliedKg: res.ok ? res.appliedKg : null,
      rounding: res.rounding || null, equipmentVerified: res.equipmentVerified !== false && res.ok,
      warnings: res.warning ? [res.warning] : [],
    };
  }
  return { ...base, status: 'needs-input', warnings: ['unsupported-load-target'] };
}

/**
 * Resolve the effective prescription for one week/day.
 * @param {{
 *   program:any, weekKey?:string|number, dayKey?:string, sessionDate:string,
 *   unit?:'kg'|'lbs', trainingMaxes?:any[], equipment?:any, context?:any,
 *   idFactory?:Function
 * }} input
 */
export function resolveEffectivePrescription(input = /** @type {any} */ ({})) {
  const weekKey = String(input.weekKey ?? '1');
  const dayKey = String(input.dayKey ?? 'mon');
  const context = isRecord(input.context) ? input.context : {};
  const unit = input.unit === 'lbs' ? 'lbs' : 'kg';
  const sessionDate = String(input.sessionDate || context.sessionDate || '');
  const errors = [];
  const warnings = [];
  if (!DAY_KEYS.includes(dayKey)) errors.push({ code: 'invalid-day', message: 'invalid day key' });
  if (!isValidLocalDate(sessionDate)) errors.push({ code: 'invalid-date', message: 'sessionDate must be a valid YYYY-MM-DD date' });
  if (!isRecord(input.program)) errors.push({ code: 'invalid-program', message: 'program must be an object' });
  if (errors.length) return { ok: false, errors, warnings, blocks: [], unresolved: [], source: 'invalid' };

  let plan;
  let source;
  let legacyDeload = false;
  let legacyMetadata = null;
  if (isRecord(input.program.prescriptionPlan) && input.program.prescriptionPlan.version === 2) {
    const check = validateProgramPrescriptionPlan(input.program.prescriptionPlan);
    if (!check.ok) {
      return { ok: false, errors: check.errors, warnings, blocks: [], unresolved: [], source: 'canonical' };
    }
    plan = clone(input.program.prescriptionPlan);
    source = 'canonical';
  } else {
    const adapted = normalizeLegacyProgram(input.program, { weekKey, dayKey, idFactory: input.idFactory });
    if (!adapted.ok) {
      return { ok: false, errors: adapted.errors, warnings: adapted.adjustments.map(() => 'legacy-adapter-adjustment'), blocks: [], unresolved: [], source: 'legacy-adapter' };
    }
    plan = adapted.plan;
    source = 'legacy-adapter';
    legacyDeload = adapted.deloadApplied;
    legacyMetadata = { adjustments: adapted.adjustments, weekKey, deloadApplied: adapted.deloadApplied };
  }

  const deloadActive = legacyDeload || context.isDeload === true || context.deload?.active === true;
  const deloadRule = deloadActive
    ? effectiveDeloadRule(context.deloadRule, plan.deloadRule)
    : null;
  const deloadFactor = deloadRule && deloadRule.loadReduce === 'percent'
    ? 1 - deloadRule.loadPercent / 100
    : 1;
  const equipment = input.equipment ? normalizeEquipmentContext(input.equipment) : (context.equipment ? normalizeEquipmentContext(context.equipment) : null);
  const equipmentByBlock = isRecord(context.equipmentByBlock) ? context.equipmentByBlock : null;
  const trainingMaxes = input.trainingMaxes || context.trainingMaxes || [];
  const unresolved = [];
  const resolvedBlocks = [];

  for (const rawBlock of plan.days[dayKey] || []) {
    const block = clone(rawBlock);
    if (deloadActive && !legacyDeload && deloadRule) {
      block.sets = deloadVolumeReducedSets(block.sets, deloadRule);
    }
    const setupId = context.setupIds && Object.prototype.hasOwnProperty.call(context.setupIds, block.blockId)
      ? context.setupIds[block.blockId] : (context.setupId ?? null);
    const blockEquipmentInput = equipmentByBlock && isRecord(equipmentByBlock[block.blockId])
      ? equipmentByBlock[block.blockId] : null;
    const blockEquipment = blockEquipmentInput ? normalizeEquipmentContext(blockEquipmentInput) : equipment;
    const blockPolicyResolution = resolvePolicy({
      explicit: context.explicitPolicy,
      block: block.progression,
      program: plan.progression,
      exercise: context.exercisePreference,
      global: context.globalProgression,
    });
    const blockOut = {
      blockId: block.blockId,
      exerciseId: block.exerciseId,
      exerciseName: block.exerciseName,
      groupId: block.groupId ?? null,
      groupKind: block.groupKind ?? null,
      notes: block.notes ?? null,
      alternatives: block.alternatives ?? null,
      setupId,
      progression: block.progression ?? null,
      deloadRule: block.deloadRule ?? null,
      effortTarget: block.effortTarget ?? null,
      restSec: block.restSec ?? null,
      tempo: block.tempo ?? null,
      policy: blockPolicyResolution,
      sets: [],
      warnings: [],
    };
    const seenLoads = new Map();
    for (const set of block.sets) {
      const setPolicyResolution = resolvePolicy({
        explicit: context.explicitPolicy,
        set: set.progression,
        block: block.progression,
        program: plan.progression,
        exercise: context.exercisePreference,
        global: context.globalProgression,
      });
      const loadRes = resolveLoadTarget(set.load, {
        unit, equipment: blockEquipment, context, block, set, seenLoads, deloadFactor,
        setupId, programId: context.programId ?? null, sessionDate, trainingMaxes,
      });
      const effortRes = resolveEffortTarget({
        set, block, plan, exercise: context.exerciseEffortTarget, policy: setPolicyResolution.policy,
      });
      const restSec = set.restSec != null ? set.restSec
        : block.restSec != null ? block.restSec
          : plan.defaultRestSec != null ? plan.defaultRestSec
            : (context.exerciseRestSec ?? null);
      const tempo = set.tempo != null ? set.tempo
        : block.tempo != null ? block.tempo
          : plan.tempo != null ? plan.tempo
            : (context.exerciseTempo ?? null);
      let status = loadRes.status;
      const setWarnings = [...loadRes.warnings];
      if (set.shape === 'reps' && set.reps?.kind === 'legacy') {
        if (status === 'resolved') status = 'unsupported-reps';
        setWarnings.push('unsupported-reps-prose');
      }
      if (status !== 'resolved') {
        if (status === 'needs-training-max' || status === 'unsupported-reps' || status === 'needs-input' || status === 'reference-unresolved') {
          unresolved.push({ blockId: block.blockId, setId: set.setId, status, warnings: [...setWarnings] });
        }
      }
      const resolvedReps = set.shape !== 'reps' ? null
        : set.reps?.kind === 'fixed' ? set.reps.reps
          : set.reps?.kind === 'range' ? set.reps.min
            : set.reps?.kind === 'amrap' ? set.reps.min : null;
      const requested = {
        load: clone(set.load),
        reps: clone(set.reps),
        durationSec: set.durationSec ?? null,
        distanceM: set.distanceM ?? null,
        effort: clone(set.effort),
        restSec: set.restSec ?? null,
        tempo: set.tempo ?? null,
        segments: Array.isArray(set.segments) ? clone(set.segments) : [],
      };
      const resolved = {
        status,
        loadMode: loadRes.loadMode,
        loadKg: loadRes.loadKg,
        externalLoadKg: loadRes.externalLoadKg,
        addedLoadKg: loadRes.addedLoadKg ?? null,
        assistKg: loadRes.assistKg,
        band: loadRes.band,
        bandResistanceKg: loadRes.bandResistanceKg,
        reps: resolvedReps,
        repsTarget: clone(set.reps),
        durationSec: set.shape === 'time' ? set.durationSec : null,
        distanceM: set.shape === 'distance' ? set.distanceM : null,
        effort: effortRes.target ? { rirMin: effortRes.target.rirMin, rirMax: effortRes.target.rirMax } : null,
        effortSource: effortRes.source,
        restSec,
        tempo,
      };
      const outSet = {
        setId: set.setId,
        order: set.order,
        class: set.class,
        shape: set.shape,
        progressionRole: set.progressionRole || defaultProgressionRole(set.class),
        progressionEligible: set.progressionEligible,
        requested,
        resolved,
        requestedLoadKg: loadRes.requestedKg,
        appliedLoadKg: loadRes.appliedKg,
        rounding: loadRes.rounding,
        trainingMaxId: loadRes.trainingMaxId,
        referenceSetId: loadRes.referenceSetId,
        equipmentVerified: loadRes.equipmentVerified !== false,
        warnings: [...new Set(setWarnings)],
        policy: setPolicyResolution,
        progression: set.progression ?? null,
        note: set.note ?? null,
        structureOptions: set.structureOptions ?? null,
        segments: Array.isArray(set.segments) ? clone(set.segments) : [],
      };
      if (set.trainingMaxId) outSet.trainingMaxId = set.trainingMaxId;
      seenLoads.set(set.setId, {
        status: loadRes.status,
        loadMode: loadRes.loadMode,
        externalLoadKg: loadRes.externalLoadKg,
        appliedKg: loadRes.appliedKg,
        assistKg: loadRes.assistKg,
      });
      blockOut.sets.push(outSet);
      if (outSet.warnings.length) {
        blockOut.warnings.push(...outSet.warnings.map((w) => `${set.setId}:${w}`));
        warnings.push(...outSet.warnings.map((w) => `${block.blockId}/${set.setId}:${w}`));
      }
    }
    resolvedBlocks.push(blockOut);
  }

  return {
    ok: true,
    source,
    weekKey,
    dayKey,
    sessionDate,
    unit,
    setupId: context.setupId ?? null,
    equipmentProfileId: context.equipmentProfileId ?? null,
    equipment: equipment ? {
      unit: equipment.unit, stepKg: equipment.stepKg, ladder: equipment.ladder,
      plateSetup: equipment.plateSetup, exerciseClass: equipment.exerciseClass,
      stepGuard: equipment.stepGuard, bodyweightKg: equipment.bodyweightKg,
      bandWeights: equipment.bandWeights,
    } : null,
    planProgression: plan.progression ?? null,
    deloadApplied: deloadActive,
    deloadRule,
    legacyMetadata,
    blocks: resolvedBlocks,
    unresolved,
    warnings,
    errors: [],
  };
}