// @ts-check
// =============================================================================
// TRAINING MAX RECORDS (docs/design/advanced-programming-0.41/m1/src/progression/training-max.js)
//
// Immutable dated working-max references. Records are append-only; active
// selection is exact on exercise/setup/environment and program scope, respects
// effectiveDate and breaks ties deterministically. Never derived from e1RM.
// =============================================================================
import { newTrainingMaxId, isValidId } from '../prescription/identity.js';

export const TRAINING_MAX_SOURCES = Object.freeze(['manual', 'tested', 'estimated', 'programIncrement', 'import']);
export const MAX_TRAINING_MAX_RECORDS = 2000;
export const MAX_TRAINING_MAX_PER_EXERCISE = 200;

function isRecord(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}
function cleanText(value, max) {
  const source = String(value == null ? '' : value).replace(/[\u0000-\u001f\u007f]/g, ' ');
  let text = '';
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index];
    if (char === '<') {
      const end = source.indexOf('>', index + 1);
      if (end === -1) break;
      index = end;
      continue;
    }
    if (char === '>') continue;
    text += char;
  }
  return text.replace(/\s+/g, ' ').trim().slice(0, max);
}
function cleanId(value, max = 64) {
  if (value == null) return null;
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (!text) return null;
  if (text.length > max || !/^[A-Za-z0-9_.:-]+$/.test(text)) return null;
  return text;
}
function round2(value) {
  return Math.round(Number(value) * 100) / 100;
}

/** @param {unknown} value */
export function isValidLocalDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/** @param {unknown} value */
export function isValidIsoTimestamp(value) {
  if (typeof value !== 'string' || !value.trim()) return false;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed);
}

/**
 * Validate/normalize one training-max record. Returns null for malformed
 * records (ambiguous scope/value/date) rather than guessing.
 * @param {unknown} raw
 */
export function normalizeTrainingMaxRecord(raw) {
  if (!isRecord(raw)) return null;
  const source = /** @type {Record<string, any>} */ (raw);
  if (!isValidId(source.trainingMaxId, 'tm')) return null;
  const exerciseId = cleanId(source.exerciseId, 120);
  if (!exerciseId) return null;
  const setupId = source.setupId == null ? null : cleanId(source.setupId, 48);
  if (source.setupId != null && setupId == null) return null;
  const equipmentProfileId = source.equipmentProfileId == null ? null : cleanId(source.equipmentProfileId, 64);
  if (source.equipmentProfileId != null && equipmentProfileId == null) return null;
  const programId = source.programId == null ? null : cleanId(source.programId, 80);
  if (source.programId != null && programId == null) return null;
  const valueKg = Number(source.valueKg);
  if (!Number.isFinite(valueKg) || valueKg <= 0 || valueKg > 1500) return null;
  if (!isValidLocalDate(source.effectiveDate)) return null;
  if (!TRAINING_MAX_SOURCES.includes(String(source.source))) return null;
  if (!isValidIsoTimestamp(source.createdAt)) return null;
  let supersedes = null;
  if (source.supersedes != null) {
    if (!isValidId(source.supersedes, 'tm')) return null;
    supersedes = source.supersedes;
  }
  const record = {
    trainingMaxId: source.trainingMaxId,
    exerciseId,
    setupId,
    equipmentProfileId,
    programId,
    valueKg: round2(valueKg),
    effectiveDate: source.effectiveDate,
    source: String(source.source),
    createdAt: source.createdAt,
    supersedes,
  };
  const note = cleanText(source.note, 140);
  if (note) record.note = note;
  return record;
}

/**
 * Build a new immutable record with injected time/id factory for deterministic
 * tests. Never mutates existing records.
 * @param {Record<string, any>} patch
 * @param {{ nowISO?: string, idFactory?: Function }} [options]
 */
export function createTrainingMaxRecord(patch, options = {}) {
  const idFactory = options.idFactory || ((/** @type {string} */ prefix) => newTrainingMaxId());
  const candidate = {
    trainingMaxId: patch.trainingMaxId || idFactory('trainingMax'),
    exerciseId: patch.exerciseId,
    setupId: patch.setupId ?? null,
    equipmentProfileId: patch.equipmentProfileId ?? null,
    programId: patch.programId ?? null,
    valueKg: patch.valueKg,
    effectiveDate: patch.effectiveDate,
    source: patch.source || 'manual',
    createdAt: patch.createdAt || options.nowISO || new Date().toISOString(),
    supersedes: patch.supersedes ?? null,
    ...(patch.note != null ? { note: patch.note } : {}),
  };
  return normalizeTrainingMaxRecord(candidate);
}

/**
 * Active training max for exact exercise/setup/environment scope on a date.
 * Program-scoped records win over global records; no fallback across exercise,
 * setup or environment. Ties: latest effectiveDate, then createdAt, then id.
 * @param {any[]} records
 * @param {{ exerciseId:string, setupId?:string|null, equipmentProfileId?:string|null, programId?:string|null, sessionDate:string }} query
 */
export function resolveActiveTrainingMax(records, query) {
  if (!Array.isArray(records) || !query || !query.exerciseId || !isValidLocalDate(query.sessionDate)) return null;
  const setupId = query.setupId == null ? null : query.setupId;
  const equipmentProfileId = query.equipmentProfileId == null ? null : query.equipmentProfileId;
  const programId = query.programId == null ? null : query.programId;
  const valid = records
    .map(normalizeTrainingMaxRecord)
    .filter((record) => record
      && record.exerciseId === query.exerciseId
      && record.setupId === setupId
      && record.equipmentProfileId === equipmentProfileId
      && record.effectiveDate <= query.sessionDate);
  if (!valid.length) return null;
  const scoped = programId
    ? valid.filter((record) => record.programId === programId)
    : [];
  const pool = scoped.length ? scoped : valid.filter((record) => record.programId === null);
  if (!pool.length) return null;
  pool.sort((a, b) =>
    b.effectiveDate.localeCompare(a.effectiveDate)
    || Date.parse(b.createdAt) - Date.parse(a.createdAt)
    || b.trainingMaxId.localeCompare(a.trainingMaxId));
  return pool[0];
}

/**
 * Resolve one explicitly referenced training-max record for the exact
 * exercise/setup/environment scope and effective date. No fallback to another
 * record is allowed when an explicit reference is stale or mismatched.
 * @param {any[]} records
 * @param {{ exerciseId:string, setupId?:string|null, equipmentProfileId?:string|null, programId?:string|null, sessionDate:string }} query
 * @param {string} trainingMaxId
 */
export function resolveExplicitTrainingMax(records, query, trainingMaxId) {
  if (!Array.isArray(records) || !query || !query.exerciseId || !isValidLocalDate(query.sessionDate)) return null;
  if (!isValidId(trainingMaxId, 'tm')) return null;
  const setupId = query.setupId == null ? null : query.setupId;
  const equipmentProfileId = query.equipmentProfileId == null ? null : query.equipmentProfileId;
  const programId = query.programId == null ? null : query.programId;
  const valid = records
    .map(normalizeTrainingMaxRecord)
    .filter((record) => record
      && record.trainingMaxId === trainingMaxId
      && record.exerciseId === query.exerciseId
      && record.setupId === setupId
      && record.equipmentProfileId === equipmentProfileId
      && (record.programId === null || record.programId === programId)
      && record.effectiveDate <= query.sessionDate);
  return valid.length === 1 ? valid[0] : null;
}

/**
 * Resolve a percentage of the active training max (unrounded requested kg;
 * stage E rounding is applied by the caller).
 */
export function resolveTrainingMaxPercent(records, query, percent) {
  const p = Number(percent);
  if (!Number.isFinite(p) || p <= 0 || p > 150) return null;
  const record = resolveActiveTrainingMax(records, query);
  if (!record) return null;
  return { record, valueKg: record.valueKg, percent: p, requestedKg: round2(record.valueKg * p / 100) };
}

/**
 * Append a validated record to a new array (append-only; bounds checked).
 * @param {any[]} records
 * @param {Record<string, any>} patch
 * @param {{ nowISO?: string, idFactory?: Function }} [options]
 */
export function appendTrainingMaxRecord(records = [], patch, options = {}) {
  const base = Array.isArray(records) ? records : [];
  if (base.length >= MAX_TRAINING_MAX_RECORDS) return { ok: false, reason: 'training-max-limit' };
  const record = createTrainingMaxRecord(patch, options);
  if (!record) return { ok: false, reason: 'invalid-training-max' };
  let sameExercise = 0;
  for (const raw of base) {
    const existing = normalizeTrainingMaxRecord(raw);
    if (existing && existing.exerciseId === record.exerciseId) sameExercise += 1;
  }
  if (sameExercise >= MAX_TRAINING_MAX_PER_EXERCISE) return { ok: false, reason: 'exercise-training-max-limit' };
  if (record.supersedes) {
    const priorRaw = base.find((raw) => isRecord(raw) && raw.trainingMaxId === record.supersedes);
    if (!priorRaw) return { ok: false, reason: 'missing-superseded-record' };
    const prior = normalizeTrainingMaxRecord(priorRaw);
    if (!prior
      || prior.exerciseId !== record.exerciseId
      || prior.setupId !== record.setupId
      || prior.equipmentProfileId !== record.equipmentProfileId
      || prior.programId !== record.programId) {
      return { ok: false, reason: 'superseded-scope-mismatch' };
    }
  }
  return { ok: true, records: [...base, record], record };
}