// @ts-check
// =============================================================================
// IMMUTABLE SESSION SNAPSHOT (docs/design/advanced-programming-0.41/m1/src/prescription/snapshot.js)
//
// Captures one resolved prescription before the first completed set, keyed by
// the immutable sessionOccurrenceId (never week/day). Created snapshots are
// deep-frozen; later program/TM/equipment edits cannot mutate them.
// =============================================================================
import { isValidId } from './identity.js';
import { resolveEffectivePrescription } from './resolve.js';
import { DAY_KEYS, validateProgramPrescriptionPlan } from './model.js';
import { policySummary } from '../progression/policy.js';
import { isValidLocalDate, isValidIsoTimestamp } from '../progression/training-max.js';

function isRecord(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

/** @param {any} value */
export function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const key of Object.keys(value)) deepFreeze(value[key]);
  return value;
}

/** True if every reachable object/array is frozen. */
export function isDeepFrozen(value, seen = new Set()) {
  if (!value || typeof value !== 'object') return true;
  if (seen.has(value)) return true;
  seen.add(value);
  if (!Object.isFrozen(value)) return false;
  return Object.keys(value).every((key) => isDeepFrozen(value[key], seen));
}

/**
 * Create and freeze a SessionPrescriptionSnapshot.
 * @param {{
 *   sessionOccurrenceId:string, scheduledOccurrenceId?:string|null,
 *   programId:string|null, activationId:string|null, programRevision?:string|null,
 *   program:any, weekKey?:string|number, dayKey?:string, sessionDate:string,
 *   capturedAt:string, unit?:'kg'|'lbs', equipmentProfileId?:string|null,
 *   setupId?:string|null, setupIds?:Record<string,string|null>,
 *   equipmentByBlock?:Record<string, any>,
 *   trainingMaxes?:any[], equipment?:any, idFactory?:Function, context?:any
 * }} input
 */
export function createPrescriptionSnapshot(input = /** @type {any} */ ({})) {
  if (!isRecord(input)) throw new Error('snapshot: input must be an object');
  if (!isValidId(input.sessionOccurrenceId, 'ses')) throw new Error('snapshot: valid sessionOccurrenceId is required');
  if (input.scheduledOccurrenceId != null && !isValidId(input.scheduledOccurrenceId, 'occ')) {
    throw new Error('snapshot: scheduledOccurrenceId is invalid');
  }
  if (!isValidLocalDate(input.sessionDate)) throw new Error('snapshot: valid sessionDate is required');
  if (!isValidIsoTimestamp(input.capturedAt)) throw new Error('snapshot: valid capturedAt timestamp is required');
  const dayKey = input.dayKey ?? 'mon';
  if (!DAY_KEYS.includes(dayKey)) throw new Error('snapshot: invalid dayKey');
  const unit = input.unit === 'lbs' ? 'lbs' : 'kg';
  const context = {
    ...(isRecord(input.context) ? input.context : {}),
    setupId: input.setupId ?? input.context?.setupId ?? null,
    setupIds: input.setupIds ?? input.context?.setupIds ?? undefined,
    equipmentByBlock: input.equipmentByBlock ?? input.context?.equipmentByBlock ?? undefined,
    equipmentProfileId: input.equipmentProfileId ?? input.context?.equipmentProfileId ?? null,
    programId: input.programId ?? input.context?.programId ?? null,
    trainingMaxes: input.trainingMaxes || input.context?.trainingMaxes || [],
  };
  if (isRecord(input.program?.prescriptionPlan) && input.program.prescriptionPlan.version === 2) {
    const check = validateProgramPrescriptionPlan(input.program.prescriptionPlan);
    if (!check.ok) throw new Error(`snapshot: invalid canonical plan (${check.errors[0]?.code || 'error'})`);
  }
  const resolution = resolveEffectivePrescription({
    program: input.program,
    weekKey: input.weekKey ?? '1',
    dayKey,
    sessionDate: input.sessionDate,
    unit,
    trainingMaxes: context.trainingMaxes,
    equipment: input.equipment ?? context.equipment ?? null,
    context,
    idFactory: input.idFactory,
  });
  if (!resolution.ok) {
    throw new Error(`snapshot: cannot resolve prescription (${resolution.errors?.[0]?.code || 'error'})`);
  }
  const setupIds = {};
  const trainingMaxIds = new Set();
  const blocks = resolution.blocks.map((block) => {
    setupIds[block.blockId] = block.setupId ?? null;
    const policyRes = block.policy;
    return {
      blockId: block.blockId,
      exerciseId: block.exerciseId,
      exerciseName: block.exerciseName,
      groupId: block.groupId,
      groupKind: block.groupKind,
      policy: {
        preset: policyRes.policy.preset,
        source: policyRes.source,
        sourceLabel: policyRes.sourceLabel,
        summary: policySummary(policyRes.policy, policyRes.sourceLabel),
      },
      sets: block.sets.map((set) => {
        if (set.trainingMaxId) trainingMaxIds.add(set.trainingMaxId);
        if (set.policy?.policy) {
          // keep full per-set policy source chain for explanation while also
          // exposing the block summary above
        }
        return {
          setId: set.setId,
          order: set.order,
          class: set.class,
          shape: set.shape,
          progressionRole: set.progressionRole,
          progressionEligible: set.progressionEligible,
          requested: set.requested,
          resolved: set.resolved,
          requestedLoadKg: set.requestedLoadKg,
          appliedLoadKg: set.appliedLoadKg,
          rounding: set.rounding,
          trainingMaxId: set.trainingMaxId,
          referenceSetId: set.referenceSetId,
          equipmentVerified: set.equipmentVerified,
          policy: set.policy ? {
            preset: set.policy.policy.preset,
            source: set.policy.source,
            sourceLabel: set.policy.sourceLabel,
            chain: set.policy.chain,
            summary: policySummary(set.policy.policy, set.policy.sourceLabel),
          } : null,
          warnings: set.warnings,
          note: set.note,
          segments: set.segments,
          structureOptions: set.structureOptions,
          progression: set.progression,
        };
      }),
      warnings: block.warnings,
    };
  });
  const warnings = [...new Set(resolution.warnings)];
  if (resolution.unresolved.length) {
    for (const item of resolution.unresolved) {
      if (item.status === 'needs-training-max') warnings.push('needs-training-max');
      if (item.status === 'needs-input') warnings.push('needs-input');
      if (item.status === 'reference-unresolved') warnings.push('reference-unresolved');
    }
  }
  const snapshot = {
    version: 1,
    sessionOccurrenceId: input.sessionOccurrenceId,
    scheduledOccurrenceId: input.scheduledOccurrenceId ?? null,
    programId: input.programId ?? null,
    activationId: input.activationId ?? null,
    programRevision: input.programRevision ?? null,
    weekKey: String(input.weekKey ?? '1'),
    dayKey,
    sessionDate: input.sessionDate,
    capturedAt: input.capturedAt,
    unit,
    equipmentProfileId: input.equipmentProfileId ?? null,
    setupId: input.setupId ?? null,
    setupIds,
    blocks,
    trainingMaxIds: [...trainingMaxIds].sort(),
    warnings: [...new Set(warnings)],
    resolutionSource: resolution.source,
    deloadApplied: resolution.deloadApplied,
    deloadRule: resolution.deloadRule,
  };
  return deepFreeze(snapshot);
}

/** Structural validation of a stored snapshot (does not mutate). */
export function validateSnapshot(snapshot, options = {}) {
  const errors = [];
  if (!isRecord(snapshot)) return { ok: false, errors: ['snapshot must be an object'] };
  if (snapshot.version !== 1) errors.push('unsupported snapshot version');
  if (!isValidId(snapshot.sessionOccurrenceId, 'ses')) errors.push('invalid sessionOccurrenceId');
  if (options.sessionOccurrenceId && snapshot.sessionOccurrenceId !== options.sessionOccurrenceId) errors.push('snapshot occurrence mismatch');
  if (!isValidLocalDate(snapshot.sessionDate)) errors.push('invalid sessionDate');
  if (!isValidIsoTimestamp(snapshot.capturedAt)) errors.push('invalid capturedAt');
  if (!Array.isArray(snapshot.blocks)) errors.push('blocks must be an array');
  else {
    const blockIds = new Set();
    const allSetIds = new Set();
    for (const block of snapshot.blocks) {
      if (!isRecord(block) || !isValidId(block.blockId, 'pxb')) errors.push('invalid blockId in snapshot');
      else if (blockIds.has(block.blockId)) errors.push('duplicate blockId in snapshot');
      else blockIds.add(block.blockId);
      if (!Array.isArray(block?.sets)) errors.push('block sets must be an array');
      else {
        for (const set of block.sets) {
          if (!isValidId(set?.setId, 'pxs')) errors.push('invalid setId in snapshot');
          else if (allSetIds.has(set.setId)) errors.push('duplicate setId in snapshot');
          else allSetIds.add(set.setId);
        }
      }
    }
  }
  return { ok: errors.length === 0, errors };
}

/**
 * Snapshot lookup for a stored week. Legacy v23 weeks without snapshot data
 * report `legacy-unknown`; never fabricates prescription details.
 */
export function getSessionSnapshot(week, sessionOccurrenceId) {
  if (!isRecord(week)) return { status: 'missing', snapshot: null };
  const snapshots = week.sessionSnapshots;
  if (isRecord(snapshots) && Object.prototype.hasOwnProperty.call(snapshots, sessionOccurrenceId)) {
    const snapshot = snapshots[sessionOccurrenceId];
    const check = validateSnapshot(snapshot, { sessionOccurrenceId });
    if (!check.ok) return { status: 'invalid', snapshot: null, errors: check.errors };
    return { status: 'present', snapshot, onDayKeyedMap: false };
  }
  const hasNewShape = isRecord(week.sessions) || isRecord(week.sessionSnapshots);
  const hasLegacy = isRecord(week.lifts) || isRecord(week.sessionStatus) || isRecord(week.sessionSummary);
  if (!hasNewShape && hasLegacy) return { status: 'legacy-unknown', snapshot: null };
  return { status: 'missing', snapshot: null };
}