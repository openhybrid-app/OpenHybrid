// @ts-check
// =============================================================================
// CANONICAL SESSION RUNTIME (js/workout/session-runtime.js)
//
// Owns the occurrence-keyed session lifecycle and storage contract:
//
//   week.sessions[sessionOccurrenceId]         canonical ordered blocks + performed rows
//   week.sessionSnapshots[sessionOccurrenceId] immutable resolved snapshot
//   week.sessionOverrides[sessionOccurrenceId] session-only athlete overrides
//   week.sessionContexts[sessionOccurrenceId]  optional reduced/adapted/deload markers
//
// It also keeps the existing editable `week.lifts[day]` row projection in sync
// for the current logging surfaces (one commit path, never independent writes).
// Week/day is never used as a snapshot/override key.
// =============================================================================
import {
  newSessionOccurrenceId, newPerformedSetId, newPerformedSegmentId, newOverrideId,
  stableHash, isValidId,
} from '../prescription/identity.js';
import { createPrescriptionSnapshot, deepFreeze, isDeepFrozen } from '../prescription/snapshot.js';
import { getExerciseRestOverride } from './exercise-config.js';
import { resolveExerciseSetupContext } from './exercise-setups.js';
import { buildEquipmentContext } from '../progression/equipment-context.js';
import { hasCanonicalPlan } from '../progression/canonical-plan.js';
import { normalizeLegacyProgram } from '../prescription/legacy.js';
import { policySummary } from '../progression/policy.js';
import { canonicalExerciseId } from '../exercises/catalog.js';
import { todayKey } from '../dates.js';
import { getWeekModifier, isDeloadModifier } from '../schema.js';
import { resolveProgramForState } from '../programs/resolve.js';
import { isOneOffWeek } from './one-off-session.js';

const isRecord = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const truthy = (value) => value === true || value === 'true' || value === 1 || value === '1' || value === 'on' || value === 'c';
const clone = (value) => value == null ? value : JSON.parse(JSON.stringify(value));

/** Ensure occurrence-keyed maps exist on a week. Mutates only those maps. */
export function ensureSessionMaps(week) {
  if (!isRecord(week)) return null;
  if (!isRecord(week.sessions)) week.sessions = {};
  if (!isRecord(week.sessionSnapshots)) week.sessionSnapshots = {};
  if (!isRecord(week.sessionOverrides)) week.sessionOverrides = {};
  if (!isRecord(week.sessionContexts)) week.sessionContexts = {};
  return week;
}

function sessionDayForWeek(week, fallbackDay) {
  return isOneOffWeek(week) ? (week.sessionDay || fallbackDay) : fallbackDay;
}

function baseLiftName(key) {
  return String(key || '').replace(/\s+·\s+Block\s+\d+$/i, '').trim();
}

function exerciseIdForKey(key) {
  const name = baseLiftName(key);
  return canonicalExerciseId(name) || `custom:${name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;
}

function rowHasContent(row) {
  if (!isRecord(row)) return false;
  return truthy(row.c)
    || String(row.w ?? '').trim() !== ''
    || String(row.r ?? '').trim() !== ''
    || (row.sec != null && String(row.sec).trim() !== '')
    || (row.dist != null && String(row.dist).trim() !== '')
    || (row.rir != null && row.rir !== '')
    || (row.rpe != null && row.rpe !== '')
    || (row.note != null && String(row.note).trim() !== '')
    || (Array.isArray(row.segments) && row.segments.some((segment) => isRecord(segment) && (
      truthy(segment.c ?? segment.completed)
      || String(segment.r ?? segment.reps ?? '').trim() !== ''
      || String(segment.w ?? segment.loadKg ?? '').trim() !== ''
      || String(segment.sec ?? segment.durationSec ?? '').trim() !== ''
      || String(segment.dist ?? segment.distanceM ?? '').trim() !== ''
    )))
    || (row.sides && typeof row.sides === 'object' && Object.keys(row.sides).length > 0);
}

function shapeOfRow(row) {
  const mode = String(row?.mode || '');
  if (mode === 'time' || row?.sec != null && String(row.sec).trim() !== '') return 'time';
  if (mode === 'distance' || row?.dist != null && String(row.dist).trim() !== '') return 'distance';
  return 'reps';
}

function classOfRow(row) {
  if (row?.class) return String(row.class);
  const type = String(row?.type || '').toUpperCase();
  if (type === 'W') return 'warmup';
  if (type === 'D') return 'drop';
  if (type === 'F') return 'amrap';
  return 'working';
}

function loadModeOfRow(row) {
  const explicit = String(row?.targetLoadMode || row?.loadMode || '');
  if (explicit && ['weighted', 'bodyweight', 'assisted', 'banded', 'addedLoad'].includes(explicit)) {
    return explicit;
  }
  if (row?.bw === true) return 'bodyweight';
  if (row?.band && row?.assistKg != null) return 'assisted';
  if (row?.band) return 'banded';
  if (row?.assistKg != null) return 'assisted';
  return 'weighted';
}

function numberOrNull(value) {
  if (value == null || value === '' || typeof value === 'boolean') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/**
 * Build a snapshot directly from already-materialised rows when no program is
 * available (one-off / copied workouts or recovery). Never invents a load.
 */
export function snapshotFromWeekRows(week, dayKey, sessionOccurrenceId, options = {}) {
  const lifts = week?.lifts?.[dayKey] || {};
  const order = Array.isArray(week?.liftOrder?.[dayKey]) ? week.liftOrder[dayKey] : Object.keys(lifts);
  const seenKeys = new Set();
  const blocks = [];
  const repNumber = (reps, fallback) => {
    if (isRecord(reps)) {
      if (reps.kind === 'fixed') return numberOrNull(reps.reps);
      if (reps.kind === 'range') return numberOrNull(reps.min);
      if (reps.kind === 'amrap') return numberOrNull(reps.min);
      return numberOrNull(fallback);
    }
    return numberOrNull(reps ?? fallback);
  };
  for (const liftKey of order) {
    if (!Object.hasOwn(lifts, liftKey) || seenKeys.has(liftKey)) continue;
    seenKeys.add(liftKey);
    const rows = Array.isArray(lifts[liftKey]) ? lifts[liftKey] : [];
    if (!rows.length) continue;
    const first = rows[0] || {};
    const blockId = isValidId(first.blockId, 'pxb')
      ? first.blockId
      : `pxb_${stableHash({ sessionOccurrenceId, liftKey }).slice(0, 16)}`;
    const exerciseId = first.exerciseId || exerciseIdForKey(liftKey);
    const sets = rows.map((row, index) => {
      const shape = shapeOfRow(row);
      const setId = isValidId(row.setId, 'pxs')
        ? row.setId
        : `pxs_${stableHash({ sessionOccurrenceId, blockId, liftKey, index }).slice(0, 16)}`;
      const loadMode = loadModeOfRow(row);
      const requestedLoad = isRecord(row.targetLoad) ? clone(row.targetLoad)
        : isRecord(row.loadTarget) ? clone(row.loadTarget) : null;
      const appliedKg = numberOrNull(row.targetLoadKg ?? row.w);
      const requestedKg = numberOrNull(row.targetRequestedLoadKg ?? row.targetLoadKg ?? row.w);
      const requestedReps = isRecord(row.targetReps) ? clone(row.targetReps)
        : (row.tr != null && row.tr !== '' ? { kind: 'fixed', reps: Number(row.tr) }
          : (shape === 'reps' && numberOrNull(row.targetReps) != null ? { kind: 'fixed', reps: Number(row.targetReps) } : null));
      const targetRirMin = row.targetRirMin ?? row.effort?.rirMin;
      const targetRirMax = row.targetRirMax ?? row.targetRirMin ?? row.effort?.rirMax;
      const restSec = numberOrNull(
        row.targetRestSec ?? row.restSec ?? row.restBeforeSec
        ?? getExerciseRestOverride(options.state, baseLiftName(liftKey)),
      );
      const tempo = row.targetTempo || row.tempo || null;
      const segments = Array.isArray(row.targetSegments) ? clone(row.targetSegments) : [];
      const assistKg = numberOrNull(requestedLoad?.assistKg ?? row.assistKg);
      const band = requestedLoad?.band || row.band || null;
      const resolved = {
        status: row.targetStatus || 'resolved',
        loadMode,
        loadKg: loadMode === 'weighted' || loadMode === 'addedLoad' ? appliedKg : null,
        externalLoadKg: loadMode === 'weighted' || loadMode === 'addedLoad' ? appliedKg : null,
        addedLoadKg: loadMode === 'addedLoad' ? appliedKg : null,
        assistKg,
        band,
        reps: shape === 'reps' ? repNumber(requestedReps, row.tr ?? row.r) : null,
        repsTarget: requestedReps ? clone(requestedReps) : null,
        durationSec: shape === 'time' ? numberOrNull(row.targetSec ?? row.sec) : null,
        distanceM: shape === 'distance' ? numberOrNull(row.targetDist ?? row.dist) : null,
        effort: targetRirMin != null && targetRirMin !== ''
          ? { rirMin: Number(targetRirMin), rirMax: Number(targetRirMax) } : null,
        restSec,
        tempo,
      };
      return {
        setId,
        order: index,
        class: classOfRow(row),
        shape,
        progressionRole: row.progressionRole || (classOfRow(row) === 'warmup' ? 'notEligible' : classOfRow(row) === 'backoff' ? 'support' : 'anchor'),
        progressionEligible: row.progressionEligible,
        requested: {
          load: requestedLoad || (loadMode === 'bodyweight' ? { kind: 'bodyweight' }
            : requestedKg != null ? { kind: loadMode === 'addedLoad' ? 'addedLoad' : 'absolute', kg: requestedKg }
              : { kind: 'unspecified' }),
          reps: shape === 'reps' && requestedReps ? clone(requestedReps) : null,
          durationSec: shape === 'time' ? numberOrNull(row.targetSec ?? row.sec) : null,
          distanceM: shape === 'distance' ? numberOrNull(row.targetDist ?? row.dist) : null,
          effort: targetRirMin != null && targetRirMin !== ''
            ? { rirMin: Number(targetRirMin), rirMax: Number(targetRirMax) } : null,
          restSec,
          tempo,
          segments: clone(segments),
        },
        resolved,
        requestedLoadKg: requestedKg,
        appliedLoadKg: appliedKg,
        rounding: row.targetRounding ? clone(row.targetRounding) : null,
        trainingMaxId: row.trainingMaxId || null,
        referenceSetId: row.referenceSetId || null,
        equipmentVerified: true,
        warnings: [],
        policy: null,
        progression: row.progression || null,
        note: row.targetNote ?? row.note ?? null,
        segments,
      };
    });
    const firstPolicy = isRecord(first.policy) ? {
      preset: first.policy.preset || 'double',
      source: first.policy.source || 'program',
      sourceLabel: first.policy.sourceLabel || 'Program policy',
      summary: first.policy.summary || `${first.policy.preset || 'double'} progression`,
    } : null;
    blocks.push({
      blockId,
      exerciseId,
      exerciseName: first.exerciseName || baseLiftName(liftKey),
      groupId: first.groupId || null,
      groupKind: first.groupKind || null,
      policy: firstPolicy || { preset: 'double', source: 'default', sourceLabel: 'Built-in default', summary: policySummary({ preset: 'double' }, 'Built-in default') },
      sets,
      warnings: [],
    });
  }
  const capturedAt = options.capturedAt || new Date(options.now ?? Date.now()).toISOString();
  const sessionDate = options.sessionDate || week?.dates?.[dayKey] || todayKey();
  const snapshot = {
    version: 1,
    sessionOccurrenceId,
    scheduledOccurrenceId: options.scheduledOccurrenceId || null,
    programId: options.programId || null,
    activationId: options.activationId || null,
    programRevision: options.programRevision || null,
    weekKey: String(options.weekKey ?? ''),
    dayKey,
    sessionDate,
    capturedAt,
    unit: options.unit === 'lbs' ? 'lbs' : 'kg',
    equipmentProfileId: options.equipmentProfileId || null,
    setupId: options.setupId || null,
    setupIds: options.setupIds || {},
    blocks,
    trainingMaxIds: [],
    warnings: [],
    resolutionSource: options.resolutionSource || 'legacy-adapter',
    deloadApplied: options.deloadApplied === true,
    deloadRule: options.deloadRule || null,
  };
  return deepFreeze(snapshot);
}

/**
 * Find the live canonical session for a day (prefers in_progress, then the
 * latest finished occurrence; never a discarded one).
 */
export function findSessionForDay(week, dayKey, options = {}) {
  const sessions = isRecord(week?.sessions) ? week.sessions : {};
  const all = Object.values(sessions).filter((session) => isRecord(session)
    && session.dayKey === dayKey && session.status !== 'discarded');
  if (options.sessionOccurrenceId) {
    return all.find((session) => session.sessionOccurrenceId === options.sessionOccurrenceId) || null;
  }
  const active = all.filter((session) => session.status === 'in_progress')
    .sort((a, b) => String(b.startedAt || '').localeCompare(String(a.startedAt || '')))[0];
  if (active) return active;
  return all.filter((session) => session.status === 'finished')
    .sort((a, b) => String(b.finishedAt || b.startedAt || '').localeCompare(String(a.finishedAt || a.startedAt || '')))[0] || null;
}

/** All canonical sessions for a day, active first then newest. */
export function listSessionsForDay(week, dayKey) {
  const sessions = isRecord(week?.sessions) ? week.sessions : {};
  return Object.values(sessions).filter((session) => isRecord(session) && session.dayKey === dayKey && session.status !== 'discarded')
    .sort((a, b) => {
      const aActive = a.status === 'in_progress' ? 0 : 1;
      const bActive = b.status === 'in_progress' ? 0 : 1;
      return aActive - bActive || String(b.startedAt || '').localeCompare(String(a.startedAt || ''));
    });
}

function resolveProgram(state, week, programInput) {
  if (programInput && typeof programInput === 'object') return programInput;
  const programId = week?.programId || state?.activeProgramId;
  return programId ? resolveProgramForState(state, programId) : null;
}

/**
 * Begin (or return the existing) canonical session occurrence for a workout.
 * Captures and deep-freezes the prescription snapshot at start. Idempotent for
 * the same live occurrence; a discard/restart mints a fresh id.
 *
 * @param {any} state
 * @param {{ weekKey?: string|number, dayKey?: string, program?: any, programId?: string,
 *   sessionDate?: string, sessionOccurrenceId?: string, scheduledOccurrenceId?: string,
 *   now?: Date|number|string, idFactory?: Function, sessionKind?: string,
 *   copiedFromSessionId?: string, reducedTraining?: boolean, reason?: string,
 *   note?: string, context?: any, forceNew?: boolean, setupId?: string|null,
 *   deload?: boolean, programRevision?: string|null, adapted?: boolean,
 *   repeatedFromSessionId?: string }} [options]
 */
export function beginCanonicalSession(state, options = {}) {
  if (!isRecord(state?.weeks)) return null;
  const weekKey = String(options.weekKey ?? state.currentWeek ?? '1');
  const week = state.weeks[weekKey];
  if (!isRecord(week)) return null;
  const dayKey = options.dayKey || sessionDayForWeek(week, state.selectedDay || 'mon');
  if (!dayKey) return null;
  ensureSessionMaps(week);
  const existingActive = Object.values(week.sessions)
    .filter((session) => isRecord(session) && session.dayKey === dayKey && session.status === 'in_progress')
    .sort((a, b) => String(b.startedAt || '').localeCompare(String(a.startedAt || '')))[0];
  if (existingActive && !options.forceNew) return existingActive;

  const now = options.now instanceof Date ? options.now : new Date(options.now ?? Date.now());
  const capturedAt = now.toISOString();
  const sessionDate = options.sessionDate || week.dates?.[dayKey] || options.sessionDate || todayKey();
  const program = resolveProgram(state, week, options.program);
  const idFactory = options.idFactory;
  let sessionId = options.sessionOccurrenceId;
  if (sessionId && week.sessions[sessionId]) sessionId = undefined; // never overwrite/reuse
  if (!sessionId) {
    const used = new Set(Object.keys(week.sessions));
    if (typeof idFactory === 'function') {
      for (let attempt = 0; attempt < 8; attempt += 1) {
        const candidate = idFactory('session', { attempt });
        if (isValidId(candidate, 'ses') && !used.has(candidate)) { sessionId = candidate; break; }
      }
    }
    if (!sessionId) {
      sessionId = newSessionOccurrenceId();
      while (used.has(sessionId)) sessionId = newSessionOccurrenceId();
    }
  }
  const setupName = baseLiftName(Object.keys(week.lifts?.[dayKey] || {})[0] || '');
  const setupCtx = setupName ? resolveExerciseSetupContext(state, setupName, options.setupId) : { id: options.setupId ?? null, setup: null };
  const modifier = program ? getWeekModifier(program, weekKey) : {};
  const deload = options.deload === true || isDeloadModifier(modifier);
  // Freeze setup + equipment context for EVERY block, not only the first lift:
  // percentage/rounded loads must match the cockpit materialisation exactly.
  /** @type {Record<string, string|null>} */
  const setupIds = {};
  /** @type {Record<string, any>} */
  const equipmentByBlock = {};
  if (program) {
    try {
      let blocks = null;
      if (hasCanonicalPlan(program)) blocks = program.prescriptionPlan?.days?.[dayKey] || [];
      else {
        const adapted = normalizeLegacyProgram(program, { weekKey, dayKey });
        if (adapted?.ok) blocks = adapted.plan?.days?.[dayKey] || [];
      }
      const unit = state.settings?.weightUnit === 'lbs' ? 'lbs' : 'kg';
      for (const block of blocks || []) {
        if (!block?.blockId) continue;
        const setup = resolveExerciseSetupContext(state, block.exerciseName || '', undefined);
        setupIds[block.blockId] = setup.id ?? null;
        equipmentByBlock[block.blockId] = buildEquipmentContext(state, block.exerciseName || '', {
          setup: setup.setup,
          setupId: setup.id,
          unit,
        });
      }
    } catch (error) { console.warn('Snapshot context build failed:', error); }
  }
  let snapshot = null;
  if (program && !isOneOffWeek(week)) {
    try {
      snapshot = createPrescriptionSnapshot({
        sessionOccurrenceId: sessionId,
        scheduledOccurrenceId: options.scheduledOccurrenceId || null,
        programId: program.id || options.programId || week.programId || null,
        activationId: week.activationId || state.activeActivationId || null,
        programRevision: options.programRevision || null,
        program,
        weekKey,
        dayKey,
        sessionDate,
        capturedAt,
        unit: state.settings?.weightUnit === 'lbs' ? 'lbs' : 'kg',
        equipmentProfileId: state.settings?.activeEquipmentProfileId || null,
        setupId: setupCtx.id ?? null,
        trainingMaxes: Array.isArray(state.trainingMaxes) ? state.trainingMaxes : [],
        setupIds,
        equipmentByBlock,
        idFactory,
        context: {
          ...(isRecord(options.context) ? options.context : {}),
          programId: program.id || options.programId || week.programId || null,
          activationId: week.activationId || state.activeActivationId || null,
          setupId: setupCtx.id ?? null,
          equipmentProfileId: state.settings?.activeEquipmentProfileId || null,
          isDeload: deload,
          ...(deload ? { deload: { active: true } } : {}),
          trainingGoal: state.settings?.progressionGoal || 'strength',
        },
      });
    } catch (error) {
      snapshot = null;
    }
  }
  if (!snapshot) {
    snapshot = snapshotFromWeekRows(week, dayKey, sessionId, {
      capturedAt,
      sessionDate,
      weekKey,
      programId: program?.id || options.programId || week.programId || null,
      activationId: week.activationId || state.activeActivationId || null,
      unit: state.settings?.weightUnit === 'lbs' ? 'lbs' : 'kg',
      equipmentProfileId: state.settings?.activeEquipmentProfileId || null,
      setupId: setupCtx.id ?? null,
      deloadApplied: deload,
      state,
    });
  }
  // Store a JSON-safe deep copy; the in-memory copy remains frozen for tests.
  const storedSnapshot = deepFreeze(JSON.parse(JSON.stringify(snapshot)));
  week.sessionSnapshots[sessionId] = storedSnapshot;
  const blocks = (storedSnapshot.blocks || []).map((block) => ({
    blockId: block.blockId,
    exerciseId: block.exerciseId,
    exerciseName: block.exerciseName,
    source: 'planned',
    replacesExerciseId: null,
    groupId: block.groupId ?? null,
    groupKind: block.groupKind ?? null,
    sets: [],
  }));
  const session = {
    sessionOccurrenceId: sessionId,
    scheduledOccurrenceId: options.scheduledOccurrenceId || null,
    dayKey,
    sessionDate,
    status: 'in_progress',
    startedAt: capturedAt,
    finishedAt: null,
    programId: program?.id || options.programId || week.programId || null,
    activationId: week.activationId || state.activeActivationId || null,
    equipmentProfileId: state.settings?.activeEquipmentProfileId || null,
    setupId: setupCtx.id ?? null,
    blocks,
    ...(options.repeatedFromSessionId ? { repeatedFromSessionId: options.repeatedFromSessionId } : {}),
    ...(options.copiedFromSessionId ? { copiedFromSessionId: options.copiedFromSessionId } : {}),
    ...(week.sessionId ? { oneOffSessionId: week.sessionId } : {}),
  };
  week.sessions[sessionId] = session;
  const context = {
    sessionOccurrenceId: sessionId,
    ...(options.reducedTraining ? { reducedTraining: true } : {}),
    ...(options.reason ? { reason: options.reason } : {}),
    ...(options.note ? { note: String(options.note).slice(0, 140) } : {}),
    ...(deload ? { deload: true } : {}),
    ...(options.adapted ? { adapted: true } : {}),
    createdAt: capturedAt,
  };
  if (options.reducedTraining || options.adapted || options.reason || options.note) {
    week.sessionContexts[sessionId] = context;
  }
  return session;
}

function findSnapshotSet(snapshot, row, rowIndex) {
  const blocks = Array.isArray(snapshot?.blocks) ? snapshot.blocks : [];
  if (row?.setId) {
    for (const block of blocks) {
      const set = (block.sets || []).find((candidate) => candidate.setId === row.setId);
      if (set) return { block, set };
    }
  }
  if (row?.blockId) {
    const block = blocks.find((candidate) => candidate.blockId === row.blockId);
    if (block) return { block, set: block.sets?.[rowIndex] || null };
  }
  for (const block of blocks) {
    if (block.exerciseName === baseLiftName(row?.exerciseName || '') || block.exerciseName === row?.exerciseName) {
      return { block, set: block.sets?.[rowIndex] || null };
    }
  }
  return { block: null, set: null };
}

function performedSegmentFromRow(segment, index, existing, options) {
  const id = isValidId(segment?.performedSegmentId, 'pms')
    ? segment.performedSegmentId
    : isValidId(existing?.performedSegmentId, 'pms')
      ? existing.performedSegmentId
      : (typeof options.idFactory === 'function'
        ? options.idFactory('performedSegment', { attempt: index })
        : newPerformedSegmentId());
  return {
    performedSegmentId: id,
    segmentId: segment.segmentId || existing?.segmentId || null,
    order: index,
    kind: segment.kind || existing?.kind || 'drop',
    completed: truthy(segment.c ?? segment.completed),
    reps: numberOrNull(segment.r ?? segment.reps),
    loadKg: numberOrNull(segment.w ?? segment.loadKg),
    durationSec: numberOrNull(segment.sec ?? segment.durationSec),
    distanceM: numberOrNull(segment.dist ?? segment.distanceM),
    restSec: numberOrNull(segment.restSec ?? segment.restBeforeSec),
    rir: numberOrNull(segment.rir),
    rpe: numberOrNull(segment.rpe),
    failure: segment.failure === true ? true : undefined,
    ...(isRecord(segment.loadModel) ? { loadModel: clone(segment.loadModel) } : {}),
    ...(isRecord(segment.loadConvention) ? { loadConvention: clone(segment.loadConvention) } : {}),
    ...(segment.basis ? { basis: String(segment.basis) } : {}),
  };
}

/**
 * Synchronise the canonical session block/row projection from the editable
 * workout rows and stamp immutable performed identities. Does not create a
 * session unless one is active/exists (except `create: true`).
 */
export function syncCanonicalSession(state, options = {}) {
  if (!isRecord(state?.weeks)) return null;
  const weekKey = String(options.weekKey ?? state.currentWeek ?? '1');
  const week = state.weeks[weekKey];
  if (!isRecord(week)) return null;
  const dayKey = options.dayKey || sessionDayForWeek(week, state.selectedDay || 'mon');
  let session = options.sessionOccurrenceId
    ? findSessionForDay(week, dayKey, { sessionOccurrenceId: options.sessionOccurrenceId })
    : findSessionForDay(week, dayKey);
  if (!session) {
    if (!options.create) return null;
    session = beginCanonicalSession(state, { ...options, weekKey, dayKey });
    if (!session) return null;
  }
  if (session.status === 'finished' && options.allowFinished !== true) {
    return session; // finished sessions are immutable from cockpit sync
  }
  ensureSessionMaps(week);
  const snapshot = week.sessionSnapshots?.[session.sessionOccurrenceId];
  const lifts = week.lifts?.[dayKey] || {};
  const order = Array.isArray(week.liftOrder?.[dayKey]) ? week.liftOrder[dayKey] : Object.keys(lifts);
  const keys = [...order, ...Object.keys(lifts).filter((key) => !order.includes(key))];
  const blockMap = new Map();
  for (const block of Array.isArray(session.blocks) ? session.blocks : []) {
    if (block && block.blockId) blockMap.set(block.blockId, block);
  }
  const existingSetsById = new Map();
  for (const block of blockMap.values()) {
    for (const set of block.sets || []) {
      if (set?.performedSetId) existingSetsById.set(set.performedSetId, set);
    }
  }
  /** @type {Map<string, any>} */
  const processedBlocks = new Map();
  for (const liftKey of keys) {
    if (!Object.hasOwn(lifts, liftKey)) continue;
    const rows = Array.isArray(lifts[liftKey]) ? lifts[liftKey] : [];
    if (!rows.length) continue;
    const first = rows[0] || {};
    let blockId = isValidId(first.blockId, 'pxb') ? first.blockId : null;
    if (!blockId) {
      const found = findSnapshotSet(snapshot, { exerciseName: baseLiftName(liftKey) }, 0).block;
      blockId = found?.blockId || `pxb_${stableHash({ sessionOccurrenceId: session.sessionOccurrenceId, liftKey }).slice(0, 16)}`;
    }
    let block = blockMap.get(blockId);
    if (!block) {
      block = {
        blockId,
        exerciseId: first.exerciseId || exerciseIdForKey(liftKey),
        exerciseName: first.exerciseName || baseLiftName(liftKey),
        source: 'planned',
        replacesExerciseId: null,
        groupId: first.groupId || null,
        groupKind: first.groupKind || null,
        sets: [],
      };
      blockMap.set(blockId, block);
    }
    if (!processedBlocks.has(blockId)) processedBlocks.set(blockId, block);
    block = processedBlocks.get(blockId);
    const sets = [];
    for (let index = 0; index < rows.length; index += 1) {
      const row = rows[index];
      if (!isRecord(row)) continue;
      const hasContent = rowHasContent(row);
      // Identity metadata belongs only on rows (and segments) with athlete
      // content. Untouched scaffold rows stay byte-identical so legacy plans
      // keep their established stored shape and plan re-seeding never rewrites
      // history just because a session was opened.
      if (hasContent) {
        if (isValidId(row.setId, 'pxs') === false) {
          const snapMatch = findSnapshotSet(snapshot, { blockId, exerciseName: block.exerciseName }, index);
          if (snapMatch.set?.setId) row.setId = snapMatch.set.setId;
        }
        if (!row.blockId) row.blockId = blockId;
        if (!row.class) row.class = classOfRow(row);
        if (!row.exerciseId && block.exerciseId) row.exerciseId = block.exerciseId;
        if (!row.exerciseName && block.exerciseName) row.exerciseName = block.exerciseName;
        if (!isValidId(row.performedSetId, 'pfs')) {
          row.performedSetId = typeof options.idFactory === 'function'
            ? options.idFactory('performedSet', { attempt: index, rowIndex: index })
            : newPerformedSetId();
        }
      }
      const performedSetId = isValidId(row.performedSetId, 'pfs') ? row.performedSetId : null;
      const existing = performedSetId ? existingSetsById.get(performedSetId) : null;
      const lookupRow = hasContent ? row : {
        ...row,
        blockId: row.blockId || blockId,
        exerciseName: row.exerciseName || block.exerciseName,
      };
      const snap = findSnapshotSet(snapshot, lookupRow, index);
      const shape = shapeOfRow(row);
      const loadMode = loadModeOfRow(row);
      const completed = truthy(row.c);
      const reps = shape === 'reps' ? numberOrNull(row.r) : null;
      const loadKg = (loadMode === 'weighted' || loadMode === 'addedLoad') ? numberOrNull(row.w) : null;
      const durationSec = shape === 'time' ? numberOrNull(row.sec) : null;
      const distanceM = shape === 'distance' ? numberOrNull(row.dist) : null;
      const segments = Array.isArray(row.segments)
        ? row.segments.map((segment, segIndex) => {
          const existingSegment = Array.isArray(existing?.segments) ? existing.segments[segIndex] : null;
          const mapped = performedSegmentFromRow(segment, segIndex, existingSegment, options);
          const segmentContent = isRecord(segment) && (
            truthy(segment.c ?? segment.completed)
            || String(segment.r ?? segment.reps ?? '').trim() !== ''
            || String(segment.w ?? segment.loadKg ?? '').trim() !== ''
            || String(segment.sec ?? segment.durationSec ?? '').trim() !== ''
            || String(segment.dist ?? segment.distanceM ?? '').trim() !== ''
          );
          if (segmentContent && !isValidId(segment.performedSegmentId, 'pms')) segment.performedSegmentId = mapped.performedSegmentId;
          return mapped;
        })
        : (Array.isArray(existing?.segments) && existing.segments.length
          ? existing.segments.map((segment, segIndex) => performedSegmentFromRow(segment, segIndex, segment, options))
          : []);
      const snapshotSet = snap.set;
      const set = {
        performedSetId,
        setId: row.setId || snapshotSet?.setId || null,
        order: index,
        class: classOfRow(row) || snapshotSet?.class || 'working',
        shape,
        loadMode,
        completed,
        reps,
        loadKg,
        assistKg: numberOrNull(row.assistKg),
        band: row.band || null,
        durationSec,
        distanceM,
        rir: numberOrNull(row.rir),
        rpe: numberOrNull(row.rpe),
        failure: row.failure === true ? true : undefined,
        restSec: numberOrNull(row.restSec),
        tempo: row.tempo || null,
        notes: row.note != null ? String(row.note).slice(0, 140) : null,
        setupId: row.setupId ?? existing?.setupId ?? null,
        equipmentProfileId: row.equipmentProfileId ?? existing?.equipmentProfileId ?? null,
        ...(row.calc ? { calc: clone(row.calc) } : {}),
        ...(row.calcVersion != null ? { calcVersion: row.calcVersion } : {}),
        ...(row.loadModel && isRecord(row.loadModel) ? { loadModel: clone(row.loadModel) } : {}),
        ...(row.loadConvention && isRecord(row.loadConvention) ? { loadConvention: clone(row.loadConvention) } : {}),
        ...(row.basis ? { basis: row.basis } : {}),
        ...(row.sides && typeof row.sides === 'object' ? { sides: clone(row.sides) } : {}),
        prescribed: snapshotSet ? {
          load: clone(snapshotSet.requested?.load ?? null),
          appliedLoadKg: snapshotSet.appliedLoadKg ?? null,
          requestedLoadKg: snapshotSet.requestedLoadKg ?? null,
          rounding: snapshotSet.rounding ? clone(snapshotSet.rounding) : null,
          reps: clone(snapshotSet.requested?.reps ?? null),
          durationSec: snapshotSet.requested?.durationSec ?? snapshotSet.resolved?.durationSec ?? null,
          distanceM: snapshotSet.requested?.distanceM ?? snapshotSet.resolved?.distanceM ?? null,
          effort: clone(snapshotSet.resolved?.effort ?? snapshotSet.requested?.effort ?? null),
          restSec: snapshotSet.resolved?.restSec ?? snapshotSet.requested?.restSec ?? null,
          tempo: snapshotSet.resolved?.tempo ?? snapshotSet.requested?.tempo ?? null,
          class: snapshotSet.class,
          ...(Array.isArray(snapshotSet.segments) && snapshotSet.segments.length
            ? { segments: clone(snapshotSet.segments) } : {}),
        } : null,
        segments,
        progressionEligible: row.progressionEligible ?? snapshotSet?.progressionEligible,
        origin: row.origin || existing?.origin || null,
        repeatedFromPerformedSetId: existing?.repeatedFromPerformedSetId ?? null,
      };
      // Preserve optional declared segment data when the row uses target
      // segments but has not logged segment values yet.
      sets.push(set);
    }
    block.sets = sets;
    const firstBlockName = baseLiftName(liftKey);
    if (firstBlockName) block.exerciseName = firstBlockName;
  }
  // The editable rows are the source for this live occurrence: blocks whose
  // rows were removed are not kept with stale performed sets. A planned block
  // only appears when at least one row exists (or was processed above).
  session.blocks = [...processedBlocks.values()].filter((block) => Array.isArray(block.sets) && block.sets.length > 0);
  if (week.dates?.[dayKey]) session.sessionDate = week.dates[dayKey];
  return session;
}

/** Mark the current session reduced/adapted (explicit athlete context only). */
export function setSessionContext(state, weekKey, dayKey, patch = {}) {
  const week = state?.weeks?.[weekKey];
  const session = findSessionForDay(week, dayKey);
  if (!week || !session) return null;
  ensureSessionMaps(week);
  const prior = isRecord(week.sessionContexts[session.sessionOccurrenceId])
    ? week.sessionContexts[session.sessionOccurrenceId] : {};
  const next = {
    ...prior,
    sessionOccurrenceId: session.sessionOccurrenceId,
    ...(patch.reducedTraining !== undefined ? { reducedTraining: patch.reducedTraining === true } : {}),
    ...(patch.adapted !== undefined ? { adapted: patch.adapted === true } : {}),
    ...(patch.deload !== undefined ? { deload: patch.deload === true } : {}),
    ...(patch.reason ? { reason: String(patch.reason).slice(0, 40) } : {}),
    ...(patch.note != null ? { note: String(patch.note).slice(0, 140) } : {}),
    createdAt: prior.createdAt || new Date().toISOString(),
  };
  if (!next.reducedTraining && !next.adapted && !next.deload && !next.reason && !next.note) {
    delete next.reducedTraining;
    delete next.adapted;
  }
  week.sessionContexts[session.sessionOccurrenceId] = next;
  return next;
}

/** Save a session-scoped override for the active occurrence. */
export function saveSessionOverride(state, weekKey, dayKey, override, options = {}) {
  const week = state?.weeks?.[weekKey];
  if (!week) return { ok: false, error: 'missing-week' };
  let session = findSessionForDay(week, dayKey, { sessionOccurrenceId: override?.sessionOccurrenceId });
  if (!session) session = findSessionForDay(week, dayKey);
  if (!session || session.status === 'discarded') return { ok: false, error: 'missing-session' };
  if (override?.sessionOccurrenceId && override.sessionOccurrenceId !== session.sessionOccurrenceId) {
    return { ok: false, error: 'session-occurrence-mismatch' };
  }
  ensureSessionMaps(week);
  const sessionOccurrenceId = session.sessionOccurrenceId;
  const target = isRecord(override?.target) ? { ...override.target } : {};
  const allowedFields = ['weightKg', 'reps', 'durationSec', 'distanceM', 'sets', 'assistKg', 'band'];
  const cleanTarget = {};
  for (const key of allowedFields) {
    if (!Object.prototype.hasOwnProperty.call(target, key) || target[key] == null || target[key] === '') continue;
    if (key === 'band') {
      if (['L', 'M', 'H'].includes(String(target[key]))) cleanTarget.band = String(target[key]);
      continue;
    }
    const n = Number(target[key]);
    if (!Number.isFinite(n)) continue;
    if (key === 'weightKg' && !(n > 0 && n <= 1500)) continue;
    if (key === 'assistKg' && !(n >= 0 && n <= 1100)) continue;
    if (key === 'reps' && (!Number.isInteger(n) || n < 1 || n > 100)) continue;
    if (key === 'durationSec' && (!Number.isInteger(n) || n < 1 || n > 86400)) continue;
    if (key === 'distanceM' && !(n > 0 && n <= 100000)) continue;
    if (key === 'sets' && (!Number.isInteger(n) || n < 1 || n > 20)) continue;
    cleanTarget[key] = Math.round(n * 100) / 100;
  }
  if (!Object.keys(cleanTarget).length) return { ok: false, error: 'empty-override-target' };
  if (cleanTarget.weightKg == null && target.weightKg != null) return { ok: false, error: 'invalid-override-target' };
  if (cleanTarget.assistKg == null && target.assistKg != null) return { ok: false, error: 'invalid-override-target' };
  if (cleanTarget.reps == null && target.reps != null) return { ok: false, error: 'invalid-override-target' };
  if (cleanTarget.durationSec == null && target.durationSec != null) return { ok: false, error: 'invalid-override-target' };
  if (cleanTarget.distanceM == null && target.distanceM != null) return { ok: false, error: 'invalid-override-target' };
  if (cleanTarget.sets == null && target.sets != null) return { ok: false, error: 'invalid-override-target' };
  if (cleanTarget.band == null && target.band != null) return { ok: false, error: 'invalid-override-target' };
  const existing = Array.isArray(week.sessionOverrides[sessionOccurrenceId])
    ? [...week.sessionOverrides[sessionOccurrenceId]] : [];
  // A new override for the same explicit target replaces the prior one, while
  // different-target overrides remain visible.
  const filtered = existing.filter((entry) => !(entry.blockId === (override.blockId ?? null)
    && entry.setId === (override.setId ?? null)));
  const record = {
    overrideId: override.overrideId && isValidId(override.overrideId, 'ovr')
      ? override.overrideId
      : (typeof options.idFactory === 'function' ? options.idFactory('override', {}) : newOverrideId()),
    sessionOccurrenceId,
    recommendationId: override.recommendationId || null,
    scope: 'session',
    blockId: override.blockId || null,
    setId: override.setId || null,
    target: cleanTarget,
    ...(override.reason ? { reason: String(override.reason).slice(0, 240) } : {}),
    original: isRecord(override.original) ? clone(override.original) : null,
    equipmentVerified: override.equipmentVerified === true,
    createdAt: override.createdAt || options.nowISO || new Date().toISOString(),
    ...(override.expiresAt ? { expiresAt: override.expiresAt } : {}),
  };
  filtered.push(record);
  week.sessionOverrides[sessionOccurrenceId] = filtered;
  return { ok: true, override: record, sessionOccurrenceId };
}

/** Clear one or all overrides for a session occurrence. */
export function clearSessionOverride(state, weekKey, sessionOccurrenceId, overrideId = null) {
  const week = state?.weeks?.[weekKey];
  if (!week || !isRecord(week.sessionOverrides)) return false;
  const list = Array.isArray(week.sessionOverrides[sessionOccurrenceId])
    ? week.sessionOverrides[sessionOccurrenceId] : [];
  if (!overrideId) {
    delete week.sessionOverrides[sessionOccurrenceId];
    return true;
  }
  const next = list.filter((entry) => entry.overrideId !== overrideId);
  if (next.length) week.sessionOverrides[sessionOccurrenceId] = next;
  else delete week.sessionOverrides[sessionOccurrenceId];
  return next.length !== list.length;
}

/** Mark a finished occurrence and clear session-only overrides. */
export function finishCanonicalSession(state, weekKey, dayKey, options = {}) {
  const week = state?.weeks?.[weekKey];
  if (!week) return null;
  const session = findSessionForDay(week, dayKey) || beginCanonicalSession(state, { ...options, weekKey, dayKey });
  if (!session) return null;
  ensureSessionMaps(week);
  syncCanonicalSession(state, { weekKey, dayKey, sessionOccurrenceId: session.sessionOccurrenceId, allowFinished: true });
  const finishedAt = options.nowISO || new Date(options.now ?? Date.now()).toISOString();
  if (session.status !== 'finished') {
    session.status = 'finished';
    session.finishedAt = finishedAt;
  }
  delete week.sessionOverrides[session.sessionOccurrenceId];
  return session;
}

/** Retire a discarded occurrence and remove its active snapshot/overrides. */
export function discardCanonicalSession(state, weekKey, dayKey, options = {}) {
  const week = state?.weeks?.[weekKey];
  if (!week) return false;
  const session = findSessionForDay(week, dayKey, { sessionOccurrenceId: options.sessionOccurrenceId });
  if (!session) return false;
  const id = session.sessionOccurrenceId;
  session.status = 'discarded';
  if (isRecord(week.sessions)) delete week.sessions[id];
  if (isRecord(week.sessionSnapshots)) delete week.sessionSnapshots[id];
  if (isRecord(week.sessionOverrides)) delete week.sessionOverrides[id];
  if (isRecord(week.sessionContexts)) delete week.sessionContexts[id];
  return true;
}

/** Snapshot for an occurrence (read-only validated lookup). */
export function snapshotForSession(week, sessionOccurrenceId) {
  const snapshots = isRecord(week?.sessionSnapshots) ? week.sessionSnapshots : {};
  const snapshot = snapshots[sessionOccurrenceId];
  return isRecord(snapshot) ? snapshot : null;
}

/** Overwrites/merges a snapshot back from backup internals are handled by migration. */
export function isFrozenSnapshot(snapshot) {
  return isDeepFrozen(snapshot);
}

export { findSessionForDay as activeCanonicalSession };
