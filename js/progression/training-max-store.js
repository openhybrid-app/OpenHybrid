// @ts-check
// =============================================================================
// TRAINING-MAX STORE (js/progression/training-max-store.js)
//
// Production-facing facade over the pure M1 training-max record contract.
// Records are immutable and append-only under `state.trainingMaxes`; edits
// append a superseding record rather than rewriting history. Everything here
// validates before mutating and reports repairs/drops instead of guessing.
// =============================================================================
import {
  MAX_TRAINING_MAX_RECORDS, MAX_TRAINING_MAX_PER_EXERCISE,
  normalizeTrainingMaxRecord, createTrainingMaxRecord, appendTrainingMaxRecord,
  resolveActiveTrainingMax, resolveExplicitTrainingMax, isValidLocalDate,
} from './training-max.js';
import { isValidId, repairId } from '../prescription/identity.js';

const isRecord = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const clone = (value) => value == null ? value : JSON.parse(JSON.stringify(value));

/**
 * Normalize, repair duplicate ids and bound an untrusted training-max array.
 * Malformed records are dropped with a report; valid duplicates get a fresh id
 * only when their content differs (same id + identical content dedupes).
 * @param {unknown} raw
 * @param {{ idFactory?: Function, timestamp?: number }} [options]
 */
export function normalizeTrainingMaxes(raw, options = {}) {
  /** @type {any[]} */
  const records = [];
  /** @type {Array<{kind:string,id:string,reason:string}>} */
  const dropped = [];
  /** @type {Array<any>} */
  const repaired = [];
  if (raw == null) return { records, dropped, repaired };
  if (!Array.isArray(raw)) {
    dropped.push({ kind: 'training-max', id: '', reason: 'training maxes must be an array' });
    return { records, dropped, repaired };
  }
  const usedIds = new Set();
  const byId = new Map();
  /** @type {Map<string, number>} */
  const perExercise = new Map();
  for (const entry of raw) {
    const normalized = normalizeTrainingMaxRecord(entry);
    if (!normalized) {
      dropped.push({
        kind: 'training-max',
        id: String((entry && typeof entry === 'object' && /** @type {any} */ (entry).trainingMaxId) || ''),
        reason: 'invalid training max record',
      });
      continue;
    }
    const exerciseCount = perExercise.get(normalized.exerciseId) || 0;
    if (records.length >= MAX_TRAINING_MAX_RECORDS || exerciseCount >= MAX_TRAINING_MAX_PER_EXERCISE) {
      dropped.push({ kind: 'training-max', id: normalized.trainingMaxId, reason: 'training max limit reached' });
      continue;
    }
    if (byId.has(normalized.trainingMaxId)) {
      const existing = byId.get(normalized.trainingMaxId);
      if (JSON.stringify(existing) === JSON.stringify(normalized)) continue; // identical duplicate dedupes
      const fixed = repairId(normalized.trainingMaxId, 'tm', usedIds, {
        idFactory: options.idFactory,
        timestamp: options.timestamp ?? 0,
        repair: true,
      });
      if (!fixed.id) {
        dropped.push({ kind: 'training-max', id: normalized.trainingMaxId, reason: 'duplicate id could not be repaired' });
        continue;
      }
      repaired.push({ kind: 'training-max', id: String(fixed.id), reason: 'duplicate id repaired', previous: fixed.previous ?? null });
      normalized.trainingMaxId = String(fixed.id);
    }
    if (usedIds.has(normalized.trainingMaxId)) {
      const fixed = repairId(normalized.trainingMaxId, 'tm', usedIds, {
        idFactory: options.idFactory,
        timestamp: options.timestamp ?? 0,
        repair: true,
      });
      if (!fixed.id) {
        dropped.push({ kind: 'training-max', id: normalized.trainingMaxId, reason: 'duplicate id could not be repaired' });
        continue;
      }
      normalized.trainingMaxId = String(fixed.id);
    }
    usedIds.add(normalized.trainingMaxId);
    byId.set(normalized.trainingMaxId, normalized);
    records.push(normalized);
    perExercise.set(normalized.exerciseId, exerciseCount + 1);
  }
  return { records, dropped, repaired };
}

/** Ensure `state.trainingMaxes` exists and is normalized. Mutates state. */
export function ensureTrainingMaxStore(state) {
  if (!state || typeof state !== 'object') return [];
  const result = normalizeTrainingMaxes(state.trainingMaxes);
  state.trainingMaxes = result.records;
  return result.records;
}

/** Read-only list, normalized. */
export function listTrainingMaxes(state) {
  return normalizeTrainingMaxes(state?.trainingMaxes).records;
}

/**
 * Append one immutable dated record to state. Returns the new record or an
 * error reason; never partially mutates on failure.
 * @param {any} state
 * @param {any} patch
 * @param {{ nowISO?: string, idFactory?: Function }} [options]
 */
export function addTrainingMax(state, patch = {}, options = {}) {
  if (!state || typeof state !== 'object') return { ok: false, reason: 'invalid-state' };
  const current = normalizeTrainingMaxes(state.trainingMaxes).records;
  const result = appendTrainingMaxRecord(current, patch, options);
  if (!result.ok) return result;
  state.trainingMaxes = result.records;
  return result;
}

/**
 * Append a superseding record for the same exact scope. The prior record is
 * never rewritten. `effectiveDate` defaults to today's local date supplied by
 * the caller (pure modules do not read the clock).
 * @param {any} state
 * @param {string} trainingMaxId
 * @param {{ valueKg:number, effectiveDate:string, source?:string, note?:string, createdAt?:string }} patch
 * @param {{ nowISO?: string, idFactory?: Function }} [options]
 */
export function supersedeTrainingMax(state, trainingMaxId, patch = /** @type {any} */ ({}), options = {}) {
  const current = normalizeTrainingMaxes(state?.trainingMaxes).records;
  const prior = current.find((record) => record.trainingMaxId === trainingMaxId);
  if (!prior) return { ok: false, reason: 'missing-record' };
  return addTrainingMax(state, {
    exerciseId: prior.exerciseId,
    setupId: prior.setupId,
    equipmentProfileId: prior.equipmentProfileId,
    programId: prior.programId,
    valueKg: patch.valueKg,
    effectiveDate: patch.effectiveDate,
    source: patch.source || 'manual',
    note: patch.note,
    createdAt: patch.createdAt,
    supersedes: prior.trainingMaxId,
  }, options);
}

/** Active record for a query (read-only). */
export function activeTrainingMax(state, query) {
  return resolveActiveTrainingMax(listTrainingMaxes(state), query);
}

/** Explicit record lookup for a query (read-only). */
export function explicitTrainingMax(state, query, trainingMaxId) {
  return resolveExplicitTrainingMax(listTrainingMaxes(state), query, trainingMaxId);
}

/**
 * Which percentage prescriptions depend on a training max, for the manager's
 * "Used by" warnings. Pure inspection of canonical programs plus legacy
 * percent-style prescriptions if present.
 * @param {any} state
 * @returns {Map<string, Array<{programId:string, programName:string, day:string, exerciseName:string, blockId:string, sets:number}>>}
 */
export function trainingMaxUsage(state) {
  /** @type {Map<string, Array<any>>} */
  const usage = new Map();
  const push = (exerciseId, entry) => {
    if (!exerciseId) return;
    if (!usage.has(exerciseId)) usage.set(exerciseId, []);
    usage.get(exerciseId).push(entry);
  };
  const programs = [
    ...(Array.isArray(state?.customPrograms) ? state.customPrograms : []),
  ];
  for (const program of programs) {
    const plan = program?.prescriptionPlan;
    if (!isRecord(plan) || plan.version !== 2 || !isRecord(plan.days)) continue;
    for (const [day, blocks] of Object.entries(plan.days)) {
      for (const block of Array.isArray(blocks) ? blocks : []) {
        const sets = Array.isArray(block?.sets) ? block.sets : [];
        const depends = sets.some((set) =>
          (set?.load?.kind === 'trainingMaxPercent') || set?.trainingMaxId != null || block?.trainingMaxId != null);
        if (depends) {
          push(block.exerciseId, {
            programId: program.id,
            programName: program.name || 'Plan',
            day,
            exerciseName: block.exerciseName || block.exerciseId,
            blockId: block.blockId,
            sets: sets.filter((set) => set?.load?.kind === 'trainingMaxPercent').length,
          });
        }
      }
    }
  }
  return usage;
}

/** Human readable summary of one record's source/effective date. */
export function trainingMaxSummary(record) {
  if (!record) return 'Not set';
  const value = Number(record.valueKg);
  return `${Number.isFinite(value) ? value : '?'} kg · effective ${record.effectiveDate} · ${record.source}`;
}

export { normalizeTrainingMaxRecord, createTrainingMaxRecord, isValidLocalDate };
export const TRAINING_MAX_BOUNDS = Object.freeze({
  maxRecords: MAX_TRAINING_MAX_RECORDS,
  maxPerExercise: MAX_TRAINING_MAX_PER_EXERCISE,
});
