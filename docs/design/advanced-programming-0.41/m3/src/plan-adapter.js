// @ts-check
// =============================================================================
// M3 — CANONICAL PLAN → RECOMMENDATION INPUT ADAPTER
// (docs/design/advanced-programming-0.41/m3/src/plan-adapter.js)
//
// Bridges accepted M1 resolution + M2 canonical set plans into the destination
// shape consumed by the M1 evaluator/M3 recommendation envelope. It resolves
// prescription inheritance, training maxes, percentage/relative loads, deload
// volume/load and per-set/block/program policy without duplicating any
// calculation rules.
// =============================================================================
import { resolveEffectivePrescription } from '../../m1/src/prescription/resolve.js';
import { createPrescriptionSnapshot } from '../../m1/src/prescription/snapshot.js';

const clone = (value) => value == null ? value : JSON.parse(JSON.stringify(value));
const isRecord = (value) => !!value && typeof value === 'object' && !Array.isArray(value);

function resolvedSetToDestination(set, block) {
  const resolved = isRecord(set.resolved) ? set.resolved : {};
  const requested = isRecord(set.requested) ? set.requested : {};
  const loadMode = resolved.loadMode || 'weighted';
  return {
    blockId: block.blockId,
    setId: set.setId,
    exerciseId: block.exerciseId,
    class: set.class,
    shape: set.shape,
    loadMode,
    loadKg: loadMode === 'weighted' || loadMode === 'addedLoad'
      ? (resolved.loadKg ?? resolved.externalLoadKg ?? null) : null,
    assistKg: resolved.assistKg ?? null,
    band: resolved.band ?? null,
    repsTarget: requested.reps ?? resolved.repsTarget ?? null,
    durationSec: set.shape === 'time' ? (resolved.durationSec ?? set.durationSec ?? null) : null,
    distanceM: set.shape === 'distance' ? (resolved.distanceM ?? set.distanceM ?? null) : null,
    effort: set.effort ?? resolved.effort ?? null,
    effortTarget: set.effortTarget ?? null,
    restSec: resolved.restSec ?? set.restSec ?? null,
    tempo: resolved.tempo ?? set.tempo ?? null,
    progressionEligible: set.progressionEligible,
    progressionRole: set.progressionRole ?? null,
    referenceSetId: set.referenceSetId ?? null,
    trainingMaxId: set.trainingMaxId ?? null,
    segments: Array.isArray(requested.segments) ? clone(requested.segments) : [],
    resolved,
    requested,
    resolvedStatus: resolved.status || null,
  };
}

/**
 * Resolve one canonical/legacy day and produce one evaluator destination per
 * block. Repeated exercise blocks retain their distinct blockId/setId
 * identities and are never merged by exercise name.
 * @param {{
 *   program:any, weekKey?:string|number, dayKey?:string, sessionDate:string,
 *   sessionOccurrenceId:string, daySlot?:string|null,
 *   activationId?:string|null, programId?:string|null,
 *   trainingMaxes?:any[], equipment?:any, context?:any,
 *   unit?:'kg'|'lbs', idFactory?:Function, options?:any
 * }} input
 */
export function buildDestinationBlocks(input = /** @type {any} */ ({})) {
  if (!isRecord(input)) return { ok: false, errors: [{ code: 'invalid-input', message: 'adapter input must be an object' }], destinations: [] };
  const sessionOccurrenceId = input.sessionOccurrenceId;
  if (typeof sessionOccurrenceId !== 'string' || !sessionOccurrenceId.startsWith('ses_')) {
    return { ok: false, errors: [{ code: 'invalid-session-id', message: 'scope requires an explicit ses_ sessionOccurrenceId' }], destinations: [] };
  }
  const weekKey = String(input.weekKey ?? '1');
  const dayKey = String(input.dayKey ?? 'mon');
  const trainingMaxes = Array.isArray(input.trainingMaxes) ? input.trainingMaxes : (input.context?.trainingMaxes || []);
  const baseContext = isRecord(input.context) ? clone(input.context) : {};
  const requestedDeload = baseContext.deload === true || baseContext.deload?.active === true || baseContext.isDeload === true;
  const resolveContext = {
    ...baseContext,
    isDeload: requestedDeload,
    ...(requestedDeload ? {
      deload: { ...(isRecord(baseContext.deload) ? baseContext.deload : {}), active: true },
    } : {}),
  };
  const resolution = resolveEffectivePrescription({
    program: input.program,
    weekKey,
    dayKey,
    sessionDate: input.sessionDate,
    unit: input.unit === 'lbs' ? 'lbs' : 'kg',
    trainingMaxes,
    equipment: input.equipment ?? baseContext.equipment ?? null,
    context: resolveContext,
    idFactory: input.idFactory,
  });
  if (!resolution.ok) {
    return { ok: false, errors: clone(resolution.errors || [{ code: 'resolution-failed', message: 'prescription resolution failed' }]), warnings: resolution.warnings || [], destinations: [], resolution };
  }
  const deloadActive = resolution.deloadApplied === true || baseContext.deload === true
    || baseContext.deload?.active === true || baseContext.isDeload === true;
  const context = {
    ...baseContext,
    deload: deloadActive,
    deloadRule: resolution.deloadRule ?? baseContext.deloadRule ?? null,
    programId: baseContext.programId ?? input.programId ?? input.program?.id ?? null,
    activationId: baseContext.activationId ?? input.activationId ?? null,
    lastCleanTrainingDate: baseContext.lastCleanTrainingDate,
    recoverySignal: baseContext.recoverySignal ?? null,
    repeatedStall: baseContext.repeatedStall,
    override: baseContext.override,
  };
  const destinations = resolution.blocks.map((block) => {
    const sets = block.sets.map((set) => resolvedSetToDestination(set, block));
    return {
      sessionOccurrenceId,
      blockId: block.blockId,
      scheduledOccurrenceId: input.context?.scheduledOccurrenceId ?? null,
      destinationDate: input.sessionDate,
      activationId: context.activationId ?? null,
      programId: context.programId ?? null,
      exerciseId: block.exerciseId,
      exerciseName: block.exerciseName,
      setupId: block.setupId ?? baseContext.setupId ?? null,
      equipmentProfileId: baseContext.equipmentProfileId ?? input.equipment?.profileId ?? null,
      daySlot: input.daySlot ?? baseContext.daySlot ?? dayKey,
      targetSignature: baseContext.targetSignature ?? `plan:${block.exerciseId}`,
      conventionKey: baseContext.conventionKey ?? null,
      loadClass: baseContext.loadClass ?? null,
      loadMode: baseContext.loadMode ?? null,
      basis: baseContext.basis ?? null,
      calcCohort: baseContext.calcCohort ?? null,
      policyResolution: block.policy,
      deloadRule: resolution.deloadRule ?? null,
      deloadApplied: deloadActive,
      options: { ...(isRecord(input.options) ? input.options : {}) },
      sources: {
        resolutionSource: resolution.source,
        warnings: clone(block.warnings || []),
        blockPolicySource: block.policy?.source ?? null,
      },
      sets,
    };
  });
  return { ok: true, errors: [], warnings: resolution.warnings || [], resolution, context, weekKey, dayKey, destinations };
}

/** Build one evaluator input per block with shared history/equipment/context. */
export function buildRecommendationInputs(input = /** @type {any} */ ({}), history = []) {
  const built = buildDestinationBlocks(input);
  if (!built.ok) return { ok: false, errors: built.errors, inputs: [] };
  const equipment = input.equipment ?? built.context.equipment ?? undefined;
  const inputs = built.destinations.map((destination) => ({
    sessionOccurrenceId: input.sessionOccurrenceId,
    destinationDate: input.sessionDate,
    destination,
    history: Array.isArray(history) ? history : [],
    context: built.context,
    equipment,
  }));
  return { ok: true, inputs, built };
}

/** Freeze the resolved plan snapshot for historical immutability checks. */
export function createM3SessionSnapshot(input = /** @type {any} */ ({})) {
  return createPrescriptionSnapshot(input);
}

/** Evidence/history rows from an expanded M2 preview are shaped here as a convenience. */
export function performedOccurrenceFromPreviewSet(previewSet, options = {}) {
  if (!isRecord(previewSet)) return null;
  const shape = previewSet.shape || 'reps';
  const conventionKey = options.conventionKey ?? (previewSet.loadConvention
    ? `${previewSet.loadConvention.loadClass || 'external-load'}|${previewSet.loadConvention.weightEntry || previewSet.loadConvention.weightEntryDefault || 'combined'}|${previewSet.loadConvention.loadMode || 'weighted'}`
    : null);
  return {
    sessionOccurrenceId: options.sessionOccurrenceId,
    sessionDate: options.sessionDate,
    activationId: options.activationId ?? null,
    programId: options.programId ?? null,
    exerciseId: previewSet.exerciseId ?? options.exerciseId ?? null,
    setupId: options.setupId ?? null,
    equipmentProfileId: options.equipmentProfileId ?? null,
    targetSignature: options.targetSignature ?? null,
    conventionKey,
    daySlot: options.daySlot ?? null,
    status: 'finished',
    complete: true,
    sets: [{
      setId: previewSet.setId,
      blockId: previewSet.blockId ?? null,
      performedSetId: previewSet.setId ? `pfs_${previewSet.setId}` : null,
      class: previewSet.class || 'working',
      shape,
      reps: shape === 'reps' ? (previewSet.reps ?? previewSet.plannedReps ?? 0) : null,
      durationSec: shape === 'time' ? previewSet.durationSec ?? null : null,
      distanceM: shape === 'distance' ? previewSet.distanceM ?? null : null,
      loadKg: previewSet.appliedLoadKg ?? null,
      assistKg: previewSet.assistKg ?? null,
      band: previewSet.band ?? null,
      loadMode: previewSet.loadMode ?? null,
      completed: true,
      effort: previewSet.effort ?? null,
    }],
  };
}
