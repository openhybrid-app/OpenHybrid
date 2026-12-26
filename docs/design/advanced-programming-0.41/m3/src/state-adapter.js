// @ts-check
// =============================================================================
// M3 — READ-ONLY PRODUCTION STATE → CANONICAL EVIDENCE ADAPTER
// (docs/design/advanced-programming-0.41/m3/src/state-adapter.js)
//
// Maps v23-style stored weeks/lifts/sets into canonical performed occurrence
// evidence for the M1/M3 evaluator. It never writes state, mutates rows,
// activates schema v24 or reads the clock. Legacy rows stay read-only; their
// original fields are untouched and only projected for evaluation.
// =============================================================================
import { stableHash } from '../../m1/src/prescription/identity.js';
import { buildRecommendationInputs } from './plan-adapter.js';
import { canonicalExerciseId } from '../../../../../js/exercises/catalog.js';

const isRecord = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const numberOrNull = (value) => {
  if (value == null || value === '' || typeof value === 'boolean') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};
const intOrNull = (value) => {
  const n = numberOrNull(value);
  return n != null && Number.isInteger(n) ? n : null;
};
const truthy = (value) => value === true || value === 'true' || value === 1 || value === '1' || value === 'o' || value === 'c';

function exerciseIdForLift(liftName, options = {}) {
  if (isRecord(options.exerciseIds) && typeof options.exerciseIds[liftName] === 'string') return options.exerciseIds[liftName];
  return canonicalExerciseId(liftName) || `custom:${String(liftName).trim().toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
}

function shapeOfSet(row) {
  const mode = String(row?.mode || row?.calc?.shape || '');
  if (mode === 'time' || numberOrNull(row?.sec) != null || row?.calc?.shape === 'time') return 'time';
  if (mode === 'distance' || numberOrNull(row?.dist) != null || row?.calc?.shape === 'distance') return 'distance';
  return 'reps';
}

function classOfSet(row) {
  const type = String(row?.type || '').toUpperCase();
  if (type === 'W') return 'warmup';
  if (type === 'D') return 'drop';
  if (type === 'F') return 'amrap';
  return row?.class || 'working';
}

function loadModeOfSet(row) {
  if (typeof row?.loadMode === 'string' && row.loadMode) return row.loadMode;
  if (row?.calc?.loadMode) return row.calc.loadMode;
  if (row?.bw === true) return 'bodyweight';
  if (row?.assistKg != null || row?.band) return row.assistKg != null ? 'assisted' : 'banded';
  return 'weighted';
}

function performedSetFromStored(row, destination = {}) {
  if (!isRecord(row)) return null;
  const shape = shapeOfSet(row);
  const loadMode = loadModeOfSet(row);
  const completed = truthy(row.c ?? row.completed);
  const calcShape = row.calc?.shape;
  const mapped = {
    setId: typeof row.setId === 'string' ? row.setId : undefined,
    blockId: typeof row.blockId === 'string' ? row.blockId : undefined,
    performedSetId: typeof row.performedSetId === 'string' ? row.performedSetId : undefined,
    class: classOfSet(row),
    shape,
    loadMode,
    reps: shape === 'reps' ? intOrNull(row.r ?? row.reps ?? row.tr) : null,
    loadKg: (loadMode === 'weighted') ? numberOrNull(row.w ?? row.loadKg) : null,
    assistKg: numberOrNull(row.assistKg),
    band: row.band ?? null,
    durationSec: shape === 'time' ? numberOrNull(row.sec ?? row.durationSec) : null,
    distanceM: shape === 'distance' ? numberOrNull(row.dist ?? row.distanceM) : null,
    completed,
    effort: {
      ...(row.rir != null && row.rir !== '' ? { rir: numberOrNull(row.rir) } : {}),
      ...(row.rpe != null && row.rpe !== '' ? { rpe: numberOrNull(row.rpe) } : {}),
      ...(row.failure === true || row.failure === 'true' ? { failure: true } : {}),
    },
    basis: row.basis || null,
    setupId: row.setupId ?? destination.setupId ?? null,
    equipmentProfileId: row.equipmentProfileId ?? destination.equipmentProfileId ?? null,
    targetSignature: destination.targetSignature ?? null,
    conventionKey: destination.conventionKey ?? null,
    loadClass: row.calc?.loadClass ?? destination.loadClass ?? null,
    calcCohort: row.calc ? [
      row.calc.version, row.calc.loadClass, row.calc.loadMode, row.calc.laterality,
      row.calc.sideStructure, row.calc.implementsMovedPerRep, row.calc.e1rmPolicy, row.calc.side || '',
    ].join('|') : null,
  };
  // Undefined identity fields are omitted so genuine legacy rows qualify for
  // M1's explicit legacy positional fallback only when the whole row is legacy.
  for (const key of ['setId', 'blockId', 'performedSetId']) {
    if (mapped[key] === undefined) delete mapped[key];
  }
  if (shape === 'reps' && mapped.reps == null && calcShape === 'reps' && !completed) mapped.reps = null;
  return mapped;
}

/**
 * Project stored week/day/lift rows into canonical occurrence evidence.
 * Returns cloned projections; `state` is never modified.
 * @param {any} state
 * @param {{ exerciseNames?: string[], exerciseIds?: Record<string,string>,
 *   includeInProgress?: boolean, sessionDate?: string, targetSignature?: string,
 *   conventionKey?: string, setupId?: string|null, equipmentProfileId?: string|null }} [options]
 */
export function occurrencesFromProductionState(state, options = {}) {
  const occurrences = [];
  const weeks = isRecord(state?.weeks) ? state.weeks : {};
  const wanted = Array.isArray(options.exerciseNames) ? new Set(options.exerciseNames) : null;
  for (const [weekKey, week] of Object.entries(weeks)) {
    if (!isRecord(week) || !isRecord(week.lifts)) continue;
    const activationId = typeof week.activationId === 'string' ? week.activationId : (state?.activeActivationId || 'legacy');
    const programId = week.programId || state?.activeProgramId || null;
    for (const [day, lifts] of Object.entries(week.lifts)) {
      if (!isRecord(lifts)) continue;
      const status = week.sessionStatus?.[day];
      if (!options.includeInProgress && status === 'in_progress') continue;
      for (const [liftName, rows] of Object.entries(lifts)) {
        if (wanted && !wanted.has(liftName)) continue;
        if (!Array.isArray(rows)) continue;
        const performedSets = rows.map((row) => performedSetFromStored(row, options)).filter(Boolean);
        if (!performedSets.length) continue;
        const sessionDate = week.dates?.[day] || options.sessionDate || null;
        if (!sessionDate) continue;
        const exerciseId = exerciseIdForLift(liftName, options);
        const sessionOccurrenceId = `ses_hist_${stableHash({ activationId, programId, weekKey, day, liftName }).slice(0, 16)}`;
        occurrences.push({
          sessionOccurrenceId,
          sessionDate,
          activationId,
          programId,
          exerciseId,
          exerciseName: liftName,
          setupId: options.setupId ?? null,
          equipmentProfileId: options.equipmentProfileId ?? null,
          targetSignature: options.targetSignature ?? null,
          conventionKey: options.conventionKey ?? null,
          daySlot: day,
          status: status || 'finished',
          complete: status === 'finished' || status == null || status === 'complete',
          sets: performedSets,
          source: 'production-state-read-only-projection',
        });
      }
    }
  }
  return occurrences;
}

/**
 * Build M3 evaluator inputs from a synthetic/production-like state and
 * program. The program may be canonical v2 (prescriptionPlan) or legacy.
 */
export function buildStateRecommendationInputs(state, request = /** @type {any} */ ({})) {
  const liftName = String(request.liftName || request.exerciseName || '').trim();
  if (!liftName) return { ok: false, errors: [{ code: 'missing-exercise', message: 'liftName is required' }], inputs: [] };
  const baseRequest = {
    program: request.program,
    weekKey: request.weekKey ?? state?.currentWeek ?? '1',
    dayKey: request.dayKey ?? 'mon',
    sessionDate: request.sessionDate,
    sessionOccurrenceId: request.sessionOccurrenceId,
    daySlot: request.daySlot ?? request.dayKey ?? 'mon',
    activationId: request.activationId ?? state?.activeActivationId ?? null,
    programId: request.programId ?? state?.activeProgramId ?? null,
    trainingMaxes: request.trainingMaxes ?? state?.trainingMaxes ?? [],
    equipment: request.equipment,
    context: isRecord(request.context) ? request.context : {},
    unit: request.unit,
    idFactory: request.idFactory,
  };
  // Resolve destination blocks first so canonical plan exercise ids win over
  // catalogue-name heuristics when projecting stored lift rows.
  const probe = buildRecommendationInputs(baseRequest, []);
  if (!probe.ok) return probe;
  const wantedCanonical = exerciseIdForLift(liftName, request);
  const matchingProbe = probe.inputs.filter((entry) => {
    const dest = entry.destination;
    if (request.exerciseId && dest.exerciseId === request.exerciseId) return true;
    if (String(dest.exerciseName || '').trim().toLowerCase() === liftName.toLowerCase()) return true;
    if (dest.exerciseId && dest.exerciseId === wantedCanonical) return true;
    return false;
  });
  const destinationExerciseId = request.exerciseId
    ?? matchingProbe[0]?.destination.exerciseId
    ?? wantedCanonical;
  const context = {
    ...baseRequest.context,
    programId: baseRequest.programId,
    activationId: baseRequest.activationId,
    equipmentProfileId: request.equipmentProfileId ?? request.context?.equipmentProfileId ?? null,
    setupId: request.setupId ?? request.context?.setupId ?? null,
    targetSignature: request.targetSignature ?? request.context?.targetSignature ?? `state:${destinationExerciseId}`,
    conventionKey: request.conventionKey ?? request.context?.conventionKey ?? null,
  };
  const history = Array.isArray(request.history)
    ? request.history
    : occurrencesFromProductionState(state, {
      exerciseNames: [liftName],
      exerciseIds: { [liftName]: destinationExerciseId },
      includeInProgress: request.includeInProgress === true,
      targetSignature: context.targetSignature,
      conventionKey: context.conventionKey,
      setupId: context.setupId,
      equipmentProfileId: context.equipmentProfileId,
    });
  const built = buildRecommendationInputs({ ...baseRequest, context }, history);
  if (!built.ok) return built;
  // Keep only repeated blocks for the requested exercise in state helper.
  const matching = built.inputs.filter((entry) => entry.destination.exerciseId === destinationExerciseId);
  return { ...built, inputs: matching.length ? matching : built.inputs, history };
}
