// @ts-check
// =============================================================================
// ISOLATED V23 → V24 MIGRATION REHEARSAL (docs/design/advanced-programming-0.41/m1/src/prescription/migration-rehearsal.js)
//
// Pure, in-memory rehearsal only. It is NOT a production migration entry, does
// not touch storage/IndexedDB/mirror/state, and never enables v24 persistence.
// The existing production schema remains v23 until a later approved milestone.
// =============================================================================
import { canonicalStringify, stableHash } from './identity.js';
import { validateProgramPrescriptionPlan } from './model.js';
import {
  normalizeTrainingMaxRecord, MAX_TRAINING_MAX_RECORDS, MAX_TRAINING_MAX_PER_EXERCISE,
} from '../progression/training-max.js';

export const REHEARSAL_TARGET_SCHEMA = 24;

function isRecord(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}
function clone(value) {
  return value == null ? value : JSON.parse(JSON.stringify(value));
}

/**
 * Rehearse the additive v23 → v24 migration in memory.
 * @param {any} input
 * @param {{ fail?: 'validation'|'write'|'quota', nowISO?: string }} [options]
 */
export function rehearseV24Migration(input, options = {}) {
  const report = {
    fromVersion: null,
    toVersion: REHEARSAL_TARGET_SCHEMA,
    alreadyCurrent: false,
    repaired: [],
    activeLegacyDraftPreserved: false,
    archivedWeekKeys: [],
    weeksUnchanged: false,
    protectedFieldsUnchanged: false,
    trainingMaxCount: 0,
    preMigrationHash: null,
    postMigrationHash: null,
    persistenceEnabled: false,
  };
  if (!isRecord(input)) {
    return { ok: false, code: 'corrupt-state', errors: ['state must be an object'], state: null, report };
  }
  const original = clone(input);
  const fromVersion = Number.isInteger(Number(input.schemaVersion)) ? Number(input.schemaVersion) : 0;
  report.fromVersion = fromVersion;
  report.preMigrationHash = stableHash(canonicalStringify(input));
  if (fromVersion > REHEARSAL_TARGET_SCHEMA) {
    return { ok: false, code: 'future-schema', errors: [`schema ${fromVersion} is newer than supported ${REHEARSAL_TARGET_SCHEMA}`], state: null, report };
  }
  if (input.weeks != null && !isRecord(input.weeks)) {
    return { ok: false, code: 'corrupt-state', errors: ['weeks must be an object when present'], state: null, report };
  }
  if (input.customPrograms != null && !Array.isArray(input.customPrograms)) {
    return { ok: false, code: 'corrupt-state', errors: ['customPrograms must be an array when present'], state: null, report };
  }
  if (fromVersion === REHEARSAL_TARGET_SCHEMA) {
    report.alreadyCurrent = true;
    report.weeksUnchanged = true;
    report.protectedFieldsUnchanged = true;
    report.postMigrationHash = report.preMigrationHash;
    report.trainingMaxCount = Array.isArray(input.trainingMaxes) ? input.trainingMaxes.length : 0;
    return { ok: true, code: 'already-current', state: original, report };
  }
  if (options.fail === 'validation') {
    return { ok: false, code: 'simulated-validation-failure', errors: ['simulated validation failure; no state adopted'], state: null, report };
  }

  const next = clone(input);
  // Leave schemaVersion for the end (commit boundary). Other root collections
  // are never rewritten; trainingMaxes is the only new root collection.
  if (!Array.isArray(next.trainingMaxes)) {
    if (next.trainingMaxes != null) report.repaired.push({ kind: 'training-maxes-replaced', reason: 'not-an-array' });
    next.trainingMaxes = [];
  }
  const records = [];
  const seenIds = new Map();
  const perExercise = new Map();
  const rawRecords = Array.isArray(next.trainingMaxes) ? next.trainingMaxes : [];
  for (let index = 0; index < rawRecords.length; index += 1) {
    if (records.length >= MAX_TRAINING_MAX_RECORDS) {
      report.repaired.push({ kind: 'training-max-dropped', index, reason: 'total-limit' });
      continue;
    }
    const record = normalizeTrainingMaxRecord(rawRecords[index]);
    if (!record) {
      report.repaired.push({ kind: 'training-max-dropped', index, reason: 'invalid-record' });
      continue;
    }
    if (seenIds.has(record.trainingMaxId)) {
      if (canonicalStringify(seenIds.get(record.trainingMaxId)) === canonicalStringify(record)) {
        report.repaired.push({ kind: 'training-max-duplicate-merged', index, trainingMaxId: record.trainingMaxId });
      } else {
        report.repaired.push({ kind: 'training-max-dropped', index, trainingMaxId: record.trainingMaxId, reason: 'duplicate-id-conflict' });
      }
      continue;
    }
    const count = perExercise.get(record.exerciseId) || 0;
    if (count >= MAX_TRAINING_MAX_PER_EXERCISE) {
      report.repaired.push({ kind: 'training-max-dropped', index, reason: 'exercise-limit' });
      continue;
    }
    seenIds.set(record.trainingMaxId, record);
    perExercise.set(record.exerciseId, count + 1);
    records.push(record);
  }
  next.trainingMaxes = records;

  // Existing v24 plan fields on custom programs: validate and remove corrupt
  // plans with a report while preserving the program's legacy fields intact.
  if (Array.isArray(next.customPrograms)) {
    for (let index = 0; index < next.customPrograms.length; index += 1) {
      const program = next.customPrograms[index];
      if (!isRecord(program) || program.prescriptionPlan == null) continue;
      const validation = validateProgramPrescriptionPlan(program.prescriptionPlan);
      if (!validation.ok) {
        delete program.prescriptionPlan;
        report.repaired.push({
          kind: 'corrupt-plan-removed', programIndex: index,
          programId: typeof program.id === 'string' ? program.id : null,
          reasons: validation.errors.map((error) => error.code).slice(0, 8),
        });
      }
    }
  }

  const weeks = isRecord(next.weeks) ? next.weeks : {};
  for (const key of Object.keys(weeks)) {
    if (key.startsWith('arch:')) report.archivedWeekKeys.push(key);
    const week = weeks[key];
    if (!isRecord(week)) continue;
    const statuses = isRecord(week.sessionStatus) ? Object.values(week.sessionStatus) : [];
    if (statuses.includes('in_progress')) report.activeLegacyDraftPreserved = true;
  }
  report.archivedWeekKeys.sort();

  const nextWeeksBefore = isRecord(original.weeks) ? original.weeks : {};
  report.weeksUnchanged = canonicalStringify(next.weeks || {}) === canonicalStringify(nextWeeksBefore);
  const protectedKeys = ['weeks', 'activations', 'activeActivationId', 'activeProgramId', 'settings', 'runSessions'];
  const protectedKeysPresent = protectedKeys.filter((key) => Object.prototype.hasOwnProperty.call(original, key));
  report.protectedFieldsUnchanged = protectedKeysPresent.every((key) =>
    canonicalStringify(original[key]) === canonicalStringify(next[key]));
  if (!report.weeksUnchanged || !report.protectedFieldsUnchanged) {
    return { ok: false, code: 'validation-failed', errors: ['protected fields changed during rehearsal'], state: null, report };
  }
  if (options.fail === 'write' || options.fail === 'quota') {
    return {
      ok: false,
      code: options.fail === 'quota' ? 'storage-quota' : 'simulated-write-failure',
      errors: [options.fail === 'quota' ? 'storage quota exceeded; previous state preserved' : 'simulated write failure; previous state preserved'],
      state: null,
      report,
    };
  }

  next.schemaVersion = REHEARSAL_TARGET_SCHEMA;
  report.trainingMaxCount = records.length;
  report.postMigrationHash = stableHash(canonicalStringify(next));
  return { ok: true, code: 'migrated', state: next, report };
}

/**
 * Rehearse restoring a v23 backup into a v24 app (replace path) without
 * touching the live state. The backup is migrated in memory; the current state
 * is returned unchanged alongside the candidate for preview/commit by a later
 * approved implementation.
 * @param {any} currentState
 * @param {any} backupV23
 */
export function rehearseBackupRestore(currentState, backupV23) {
  const currentClone = clone(currentState);
  const backupClone = clone(backupV23);
  const migrated = rehearseV24Migration(backupClone);
  if (!migrated.ok) return { ok: false, code: migrated.code, errors: migrated.errors, candidate: null, current: currentClone, report: migrated.report };
  return {
    ok: true,
    code: 'restore-rehearsed',
    candidate: migrated.state,
    current: currentClone,
    report: { ...migrated.report, mode: 'replace-rehearsal' },
  };
}