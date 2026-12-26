import assert from 'node:assert/strict';
import { test } from 'node:test';
import { performance } from 'node:perf_hooks';
import {
  createTrainingMaxRecord, normalizeTrainingMaxRecord, resolveActiveTrainingMax,
  resolveTrainingMaxPercent, appendTrainingMaxRecord, isValidLocalDate,
  MAX_TRAINING_MAX_RECORDS,
} from '../docs/design/advanced-programming-0.41/m1/src/progression/training-max.js';
import {
  rehearseV24Migration, rehearseBackupRestore, REHEARSAL_TARGET_SCHEMA,
} from '../docs/design/advanced-programming-0.41/m1/src/prescription/migration-rehearsal.js';
import { evaluateProgression } from '../docs/design/advanced-programming-0.41/m1/src/progression/evaluate.js';
import { buildComparableEvidence } from '../docs/design/advanced-programming-0.41/m1/src/progression/evidence.js';
import { normalizeProgramPrescriptionPlan } from '../docs/design/advanced-programming-0.41/m1/src/prescription/model.js';
import { makeOccurrence, makeSet, EQUIPMENT } from './m1_fixtures.mjs';

const TM = (overrides = {}) => createTrainingMaxRecord({
  trainingMaxId: 'tm_0_bench', exerciseId: 'barbell_bench_press', setupId: null,
  equipmentProfileId: 'gym_a', programId: null, valueKg: 120, effectiveDate: '2026-12-01',
  source: 'manual', createdAt: '2026-12-01T08:00:00.000Z', ...overrides,
});
const query = (overrides = {}) => ({
  exerciseId: 'barbell_bench_press', setupId: null, equipmentProfileId: 'gym_a',
  programId: null, sessionDate: '2026-12-20', ...overrides,
});

test('training-max records validate bounds, dates, sources and sanitized notes', () => {
  assert.equal(isValidLocalDate('2026-02-28'), true);
  assert.equal(isValidLocalDate('2026-02-29'), false);
  assert.equal(isValidLocalDate('2026-13-01'), false);
  const record = TM({ note: '<b>Paused</b>\n bench' });
  assert.equal(record.note, 'Paused bench');
  for (const bad of [
    { trainingMaxId: 'bad' }, { valueKg: 0 }, { valueKg: 1501 }, { valueKg: NaN },
    { effectiveDate: '2026-02-30' }, { source: 'guess' }, { createdAt: 'not-iso' },
    { setupId: '../bad' }, { equipmentProfileId: 'a b' }, { programId: '' },
    { supersedes: 'not-tm' }, { exerciseId: '' },
  ]) {
    assert.equal(normalizeTrainingMaxRecord({ ...record, ...bad }), null, JSON.stringify(bad));
  }
  assert.equal(normalizeTrainingMaxRecord(null), null);
});

test('training-max active selection is exact, dated, program-scoped and deterministic', () => {
  const global = TM({ trainingMaxId: 'tm_0_global', valueKg: 120, effectiveDate: '2026-12-01' });
  const program = TM({ trainingMaxId: 'tm_0_program', valueKg: 130, programId: 'prog_1', effectiveDate: '2026-12-01', createdAt: '2026-12-01T09:00:00.000Z' });
  const future = TM({ trainingMaxId: 'tm_0_future', valueKg: 150, effectiveDate: '2026-12-21' });
  const newer = TM({ trainingMaxId: 'tm_0_newer', valueKg: 125, effectiveDate: '2026-12-10' });
  const records = [global, program, future, newer];
  assert.equal(resolveActiveTrainingMax(records, query()).trainingMaxId, 'tm_0_newer', 'latest effective global record');
  assert.equal(resolveActiveTrainingMax(records, query({ programId: 'prog_1' })).trainingMaxId, 'tm_0_program', 'program-scoped beats global');
  assert.equal(resolveActiveTrainingMax(records, query({ sessionDate: '2026-11-30' })), null, 'future records do not apply');
  assert.equal(resolveActiveTrainingMax(records, query({ setupId: 'setup_a' })), null, 'no fallback across setup');
  assert.equal(resolveActiveTrainingMax(records, query({ equipmentProfileId: 'gym_b' })), null, 'no fallback across environment');
  assert.equal(resolveActiveTrainingMax(records, query({ exerciseId: 'barbell_squat' })), null, 'no fallback across exercise');
  assert.equal(resolveActiveTrainingMax(records, query({ programId: 'prog_2' })).trainingMaxId, 'tm_0_newer', 'global fallback when program has no matching record');
  const tieA = TM({ trainingMaxId: 'tm_0_a', valueKg: 120, createdAt: '2026-12-01T08:00:00.000Z' });
  const tieB = TM({ trainingMaxId: 'tm_0_b', valueKg: 122, createdAt: '2026-12-01T08:00:00.000Z' });
  assert.equal(resolveActiveTrainingMax([tieA, tieB], query()).trainingMaxId, 'tm_0_b', 'id tie-break descending deterministic');
  const percent = resolveTrainingMaxPercent(records, query(), 87.5);
  assert.equal(percent.record.trainingMaxId, 'tm_0_newer');
  assert.equal(percent.requestedKg, 109.38);
  assert.equal(resolveTrainingMaxPercent(records, query(), 151), null);
});

test('training-max append is immutable, superseding and bounded', () => {
  const first = TM();
  const appended = appendTrainingMaxRecord([first], {
    exerciseId: 'barbell_bench_press', setupId: null, equipmentProfileId: 'gym_a', programId: null,
    valueKg: 122.5, effectiveDate: '2026-12-15', source: 'tested', supersedes: 'tm_0_bench',
  }, { idFactory: () => 'tm_0_second', nowISO: '2026-12-15T09:00:00.000Z' });
  assert.equal(appended.ok, true);
  assert.equal(appended.records.length, 2);
  assert.equal(appended.records[0], first, 'original record ref preserved');
  assert.equal(appended.records[1].supersedes, 'tm_0_bench');
  assert.equal(resolveActiveTrainingMax(appended.records, query()).trainingMaxId, 'tm_0_second');
  assert.equal(appendTrainingMaxRecord([first], { ...appended.record, supersedes: 'tm_missing' }, { idFactory: () => 'tm_0_x', nowISO: '2026-12-15T09:00:00.000Z' }).reason, 'missing-superseded-record');
  assert.equal(appendTrainingMaxRecord([first], { valueKg: 0 }, { idFactory: () => 'tm_0_x', nowISO: '2026-12-15T09:00:00.000Z' }).reason, 'invalid-training-max');
  const perExercise = [];
  for (let i = 0; i < 200; i += 1) {
    perExercise.push(TM({ trainingMaxId: `tm_0_e${i}`, createdAt: `2026-12-01T08:00:${String(i % 60).padStart(2, '0')}.000Z` }));
  }
  assert.equal(appendTrainingMaxRecord(perExercise, { exerciseId: 'barbell_bench_press', valueKg: 100, effectiveDate: '2026-12-20' }, { idFactory: () => 'tm_0_over', nowISO: '2026-12-20T00:00:00.000Z' }).reason, 'exercise-training-max-limit');
  const globalMax = Array.from({ length: MAX_TRAINING_MAX_RECORDS }, (_, i) => TM({ trainingMaxId: `tm_0_g${i}`, exerciseId: `ex${i}` }));
  assert.equal(appendTrainingMaxRecord(globalMax, { exerciseId: 'new', valueKg: 100, effectiveDate: '2026-12-20' }, { idFactory: () => 'tm_0_over', nowISO: '2026-12-20T00:00:00.000Z' }).reason, 'training-max-limit');
});

const V23_STATE = () => ({
  schemaVersion: 23,
  activeProgramId: 'prog_1', activeActivationId: 'act_1',
  settings: { weightUnit: 'kg', progressionGoal: 'strength' },
  activations: [{ id: 'act_1', programId: 'prog_1', status: 'active' }],
  weeks: {
    '1': {
      activationId: 'act_1', programId: 'prog_1', dates: { mon: '2026-12-14' },
      sessionStatus: { mon: 'in_progress' },
      lifts: { mon: { 'Barbell Bench Press': [{ w: '100', r: '5', c: true }] } },
    },
    'arch:act_0:1': {
      activationId: 'act_0', programId: 'prog_0', dates: { mon: '2026-11-30' },
      sessionStatus: { mon: 'finished' }, lifts: { mon: { 'Back Squat': [{ w: '120', r: '5', c: true }] } },
    },
  },
  customPrograms: [{ id: 'prog_1', name: 'Plan', days: { mon: { lifts: ['Barbell Bench Press'] } }, prescriptions: { mon: { 'Barbell Bench Press': { sets: 4, reps: '5' } } } }],
});

test('migration rehearsal is additive, isolated, preserves drafts/archives and is idempotent', () => {
  const input = V23_STATE();
  const originalSnapshot = JSON.stringify(input);
  const result = rehearseV24Migration(input);
  assert.equal(result.ok, true);
  assert.equal(result.report.fromVersion, 23);
  assert.equal(result.report.toVersion, REHEARSAL_TARGET_SCHEMA);
  assert.equal(result.report.persistenceEnabled, false);
  assert.equal(result.state.schemaVersion, 24);
  assert.deepEqual(result.state.trainingMaxes, []);
  assert.equal(result.report.activeLegacyDraftPreserved, true);
  assert.deepEqual(result.report.archivedWeekKeys, ['arch:act_0:1']);
  assert.equal(result.report.weeksUnchanged, true);
  assert.equal(result.report.protectedFieldsUnchanged, true);
  assert.equal(JSON.stringify(result.state.weeks), JSON.stringify(input.weeks), 'old/active/archived weeks byte-identical');
  assert.equal(JSON.stringify(result.state.customPrograms), JSON.stringify(input.customPrograms), 'legacy programs unchanged');
  assert.equal(JSON.stringify(input), originalSnapshot, 'rehearsal never mutates input');
  assert.notEqual(result.report.postMigrationHash, result.report.preMigrationHash);

  const second = rehearseV24Migration(result.state);
  assert.equal(second.ok, true);
  assert.equal(second.report.alreadyCurrent, true);
  assert.equal(second.report.postMigrationHash, second.report.preMigrationHash);
  assert.deepEqual(second.state, result.state);
  assert.equal(JSON.stringify(input), originalSnapshot, 'input still untouched after multiple rehearsals');
});

test('migration rehearsal repairs corrupt fields with report and rejects unusable/future states', () => {
  const state = V23_STATE();
  state.trainingMaxes = [
    TM({ trainingMaxId: 'tm_0_keep', valueKg: 120 }),
    { trainingMaxId: 'bad', valueKg: 'x' },
    TM({ trainingMaxId: 'tm_0_keep', valueKg: 125 }),
    'garbage',
  ];
  state.customPrograms[0].prescriptionPlan = { version: 2, days: { mon: [{ blockId: 'bad' }] } };
  const result = rehearseV24Migration(state);
  assert.equal(result.ok, true);
  assert.equal(result.state.trainingMaxes.length, 1);
  assert.equal(result.state.trainingMaxes[0].trainingMaxId, 'tm_0_keep');
  assert.ok(result.report.repaired.some((r) => r.kind === 'training-max-dropped'));
  assert.ok(result.report.repaired.some((r) => r.kind === 'training-max-dropped' && r.reason === 'duplicate-id-conflict'));
  assert.ok(result.report.repaired.some((r) => r.kind === 'corrupt-plan-removed'));
  assert.equal(result.state.customPrograms[0].prescriptionPlan, undefined, 'corrupt plan removed leaving legacy program fields intact');
  assert.deepEqual(result.state.customPrograms[0].prescriptions, state.customPrograms[0].prescriptions);
  assert.equal(result.state.customPrograms[0].days.mon.lifts[0], 'Barbell Bench Press');

  const future = rehearseV24Migration({ ...V23_STATE(), schemaVersion: 25 });
  assert.equal(future.ok, false);
  assert.equal(future.code, 'future-schema');
  assert.equal(future.state, null);
  const corruptWeeks = rehearseV24Migration({ ...V23_STATE(), weeks: [] });
  assert.equal(corruptWeeks.ok, false);
  assert.equal(corruptWeeks.code, 'corrupt-state');
  for (const fail of ['validation', 'write', 'quota']) {
    const before = JSON.stringify(V23_STATE());
    const failed = rehearseV24Migration(V23_STATE(), { fail });
    assert.equal(failed.ok, false);
    assert.equal(failed.state, null);
    assert.match(failed.code, /simulated|storage-quota/);
    assert.equal(JSON.stringify(V23_STATE()), before);
  }
});

test('migration rehearsal restores a v23 backup into a v24 app without mutating live state', () => {
  const current = { schemaVersion: 24, weeks: { '2': { activationId: 'act_2', programId: 'prog_2' } }, trainingMaxes: [] };
  const currentBefore = JSON.stringify(current);
  const backup = V23_STATE();
  const backupBefore = JSON.stringify(backup);
  const restored = rehearseBackupRestore(current, backup);
  assert.equal(restored.ok, true);
  assert.equal(restored.code, 'restore-rehearsed');
  assert.equal(restored.candidate.schemaVersion, 24);
  assert.equal(restored.candidate.weeks['arch:act_0:1'].sessionStatus.mon, 'finished');
  assert.equal(JSON.stringify(current), currentBefore, 'live state not replaced by rehearsal');
  assert.equal(JSON.stringify(backup), backupBefore, 'backup file not mutated');
  const failed = rehearseBackupRestore(current, { ...backup, schemaVersion: 26 });
  assert.equal(failed.ok, false);
  assert.equal(failed.candidate, null);
  assert.equal(JSON.stringify(current), currentBefore);
});

test('multi-year history performance and deterministic evaluation', () => {
  // 3 years of synthetic bench sessions: 3 x weekly = ~468 sessions, 3 working sets each.
  const history = [];
  const start = Date.UTC(2024, 0, 1);
  for (let i = 0; i < 468; i += 1) {
    const date = new Date(start + i * 2.33 * 86400000).toISOString().slice(0, 10);
    const reps = i % 3 === 0 ? [5, 4, 4] : i % 3 === 1 ? [5, 5, 4] : [5, 5, 5];
    history.push(makeOccurrence({
      id: `ses_perf_${i}`, date, load: 100 + Math.floor(i / 100) * 2.5, reps,
      sets: reps.map((r, idx) => ({ setId: `pxs_${idx + 1}`, class: 'working', reps: r, loadKg: 100 + Math.floor(i / 100) * 2.5, completed: true })),
    }));
  }
  const destSets = [1, 2, 3].map((i) => makeSet({ setId: `pxs_${i}`, reps: { kind: 'fixed', reps: 5 }, loadKg: 110 }));
  const baseInput = {
    sessionOccurrenceId: 'ses_perf_next',
    destinationDate: '2027-01-01',
    destination: {
      activationId: 'act_1', programId: 'prog_1', exerciseId: 'barbell_bench_press',
      setupId: null, equipmentProfileId: 'gym_a', targetSignature: 'bench-4x5',
      conventionKey: 'weighted|standard|weighted', daySlot: 'mon',
      sets: destSets, policy: { preset: 'double', useGoalBuffer: false, guards: { stepGuard: 'absolute' } },
    },
    history,
    context: {},
    equipment: { ...EQUIPMENT, stepGuard: 'absolute' },
  };
  const t0 = performance.now();
  const first = evaluateProgression(baseInput);
  const elapsedFirst = performance.now() - t0;
  const t1 = performance.now();
  const second = evaluateProgression(baseInput);
  const elapsedSecond = performance.now() - t1;
  assert.ok(elapsedFirst < 1500, `evaluation should stay bounded (<1500ms), got ${elapsedFirst.toFixed(1)}ms`);
  assert.ok(elapsedSecond < 1500, `repeat evaluation should stay bounded, got ${elapsedSecond.toFixed(1)}ms`);
  assert.deepEqual(second.action, first.action);
  assert.deepEqual(second.rule, first.rule);
  assert.deepEqual(second.targets, first.targets);
  assert.equal(second.recommendationId, first.recommendationId);
  assert.equal(history.length, 468);

  // Direct evidence lookup over the same multi-year set is deterministic and date-strict.
  const query = {
    sessionOccurrenceId: 'ses_perf_next', destinationDate: '2027-01-01',
    activationId: 'act_1', programId: 'prog_1', exerciseId: 'barbell_bench_press',
    setupId: null, equipmentProfileId: 'gym_a', targetSignature: 'bench-4x5',
    conventionKey: 'weighted|standard|weighted', daySlot: 'mon',
  };
  const evidence = buildComparableEvidence(history, query, {});
  assert.equal(evidence.comparable.length, 468);
  assert.equal(evidence.latest.sessionOccurrenceId, 'ses_perf_467');
  assert.equal(evidence.comparable.every((row) => row.sessionDate < '2027-01-01'), true);
});
