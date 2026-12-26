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
import { stableHash } from '../prescription/identity.js';
import { buildRecommendationInputs } from './plan-adapter.js';
import { canonicalExerciseId } from '../exercises/catalog.js';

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


function performedSetFromCanonical(set, options = {}) {
  if (!isRecord(set)) return null;
  const shape = ['reps', 'time', 'distance'].includes(String(set.shape)) ? String(set.shape) : 'reps';
  const loadMode = ['weighted', 'bodyweight', 'assisted', 'banded', 'addedLoad'].includes(String(set.loadMode))
    ? String(set.loadMode) : 'weighted';
  const result = {
    performedSetId: typeof set.performedSetId === 'string' ? set.performedSetId : undefined,
    setId: typeof set.setId === 'string' ? set.setId : undefined,
    class: set.class || 'working',
    shape,
    loadMode,
    reps: shape === 'reps' ? intOrNull(set.reps) : null,
    loadKg: (loadMode === 'weighted' || loadMode === 'addedLoad') ? numberOrNull(set.loadKg) : null,
    assistKg: numberOrNull(set.assistKg),
    band: set.band ?? null,
    durationSec: shape === 'time' ? numberOrNull(set.durationSec) : null,
    distanceM: shape === 'distance' ? numberOrNull(set.distanceM) : null,
    completed: truthy(set.completed ?? set.c),
    effort: {
      ...(set.rir != null && set.rir !== '' ? { rir: numberOrNull(set.rir) } : {}),
      ...(set.rpe != null && set.rpe !== '' ? { rpe: numberOrNull(set.rpe) } : {}),
      ...(set.failure === true ? { failure: true } : {}),
    },
    setupId: set.setupId ?? options.setupId ?? null,
    equipmentProfileId: set.equipmentProfileId ?? options.equipmentProfileId ?? null,
    targetSignature: options.targetSignature ?? null,
    conventionKey: options.conventionKey ?? null,
    basis: options.basis ?? null,
    loadClass: options.loadClass ?? null,
    calcCohort: options.calcCohort ?? null,
    sides: set.sides ? JSON.parse(JSON.stringify(set.sides)) : undefined,
    segments: Array.isArray(set.segments) ? set.segments.map((segment) => ({
      performedSegmentId: segment.performedSegmentId ?? null,
      segmentId: segment.segmentId ?? null,
      order: segment.order ?? 0,
      kind: segment.kind || 'drop',
      completed: truthy(segment.completed ?? segment.c),
      reps: numberOrNull(segment.reps),
      loadKg: numberOrNull(segment.loadKg),
      durationSec: numberOrNull(segment.durationSec),
      distanceM: numberOrNull(segment.distanceM),
      restSec: numberOrNull(segment.restSec),
      rir: numberOrNull(segment.rir),
      rpe: numberOrNull(segment.rpe),
      failure: segment.failure === true ? true : undefined,
    })) : undefined,
  };
  for (const key of ['performedSetId', 'setId', 'sides', 'segments']) {
    if (result[key] === undefined) delete result[key];
  }
  return result;
}

function canonicalSessionOccurrences(state, weekKey, week, options = {}) {
  const out = [];
  const sessions = isRecord(week?.sessions) ? week.sessions : {};
  const contexts = isRecord(week?.sessionContexts) ? week.sessionContexts : {};
  const wantedNames = Array.isArray(options.exerciseNames) ? new Set(options.exerciseNames) : null;
  const wantedIds = new Set();
  if (wantedNames && isRecord(options.exerciseIds)) {
    for (const name of wantedNames) if (typeof options.exerciseIds[name] === 'string') wantedIds.add(options.exerciseIds[name]);
  }
  if (wantedNames) for (const name of wantedNames) {
    const id = canonicalExerciseId(name);
    if (id) wantedIds.add(id);
  }
  for (const [sessionId, session] of Object.entries(sessions)) {
    if (!isRecord(session) || session.sessionOccurrenceId !== sessionId) continue;
    if (session.status === 'discarded') continue;
    if (session.status !== 'finished' && !options.includeInProgress) continue;
    if (!Array.isArray(session.blocks)) continue;
    const ctx = isRecord(contexts[sessionId]) ? contexts[sessionId] : {};
    const sessionDate = typeof session.sessionDate === 'string' ? session.sessionDate : week?.dates?.[session.dayKey];
    if (!sessionDate) continue;
    const activationId = session.activationId || week?.activationId || state?.activeActivationId || null;
    const programId = session.programId || week?.programId || state?.activeProgramId || null;
    for (const block of session.blocks) {
      if (!isRecord(block)) continue;
      const exerciseId = block.exerciseId || exerciseIdForLift(block.exerciseName || '', options);
      const exerciseName = block.exerciseName || '';
      if (wantedIds.size && !wantedIds.has(exerciseId) && !(wantedNames && wantedNames.has(exerciseName))) continue;
      if (wantedNames && !wantedNames.has(exerciseName) && !wantedIds.has(exerciseId)) continue;
      const sets = (Array.isArray(block.sets) ? block.sets : [])
        .map((set) => performedSetFromCanonical(set, { ...options, setupId: options.setupId ?? session.setupId ?? null, equipmentProfileId: options.equipmentProfileId ?? session.equipmentProfileId ?? null }))
        .filter(Boolean);
      if (!sets.length) continue;
      out.push({
        sessionOccurrenceId: sessionId,
        sessionDate,
        sessionStartedAt: session.startedAt || null,
        activationId,
        programId,
        exerciseId,
        exerciseName,
        setupId: options.setupId ?? session.setupId ?? null,
        equipmentProfileId: options.equipmentProfileId ?? session.equipmentProfileId ?? null,
        targetSignature: options.targetSignature ?? null,
        conventionKey: options.conventionKey ?? null,
        daySlot: session.dayKey || null,
        status: session.status === 'finished' ? 'finished' : 'in_progress',
        complete: session.status === 'finished',
        ...(ctx.reducedTraining === true ? { reducedTraining: true } : {}),
        ...(ctx.adapted === true ? { adapted: true } : {}),
        ...(ctx.deload === true ? { deload: true } : {}),
        sets,
        source: 'production-session-canonical-read-only',
      });
    }
  }
  return out;
}


function baseLiftNameForMatch(name) {
  return String(name || '').replace(/\s+·\s+Block\s+\d+$/i, '').trim();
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
  const wantedExerciseIds = new Set();
  if (wanted) {
    for (const name of wanted) {
      const id = exerciseIdForLift(name, options);
      if (id) wantedExerciseIds.add(id);
      const canonical = canonicalExerciseId(baseLiftNameForMatch(name));
      if (canonical) wantedExerciseIds.add(canonical);
    }
  }
  for (const [weekKey, week] of Object.entries(weeks)) {
    if (!isRecord(week)) continue;
    if (isRecord(week.sessions)) occurrences.push(...canonicalSessionOccurrences(state, weekKey, week, options));
    if (!isRecord(week.lifts)) continue;
    const activationId = typeof week.activationId === 'string' ? week.activationId : (state?.activeActivationId || 'legacy');
    const programId = week.programId || state?.activeProgramId || null;
    for (const [day, lifts] of Object.entries(week.lifts)) {
      if (!isRecord(lifts)) continue;
      const status = week.sessionStatus?.[day];
      if (!options.includeInProgress && status === 'in_progress') continue;
      const canonicalDay = isRecord(week.sessions) && Object.values(week.sessions).some((session) => isRecord(session) && session.dayKey === day);
      for (const [liftName, rawRows] of Object.entries(lifts)) {
        if (wanted && !wanted.has(liftName)
          && !wantedExerciseIds.has(exerciseIdForLift(liftName))
          && !wantedExerciseIds.has(canonicalExerciseId(baseLiftNameForMatch(liftName)))) continue;
        if (!Array.isArray(rawRows)) continue;
        const rows = canonicalDay
          ? rawRows.filter((row) => !row?.performedSetId && !row?.setId)
          : rawRows;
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
