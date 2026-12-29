// @ts-check
// =============================================================================
// Athlete Dashboard 0.42 Phase B.1.1 — R10 strengthGoals boundary matrix
// -----------------------------------------------------------------------------
// Locks the complete additive goal persistence contract: missing vs null vs
// malformed vs explicit empty, mixed/duplicate/oversized rows, legacy prGoals,
// general JSON validation, merge, archive/snapshot, Android mirror recovery,
// split storage, portable transfer, rollback and attributing/atomic failures.
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CONTRACT_ID, MAX_STRENGTH_GOALS, normalizeStrengthGoals, normalizeStrengthGoalsField,
  applyAdditiveContract, exportAdditivePayload, importAdditivePayload, androidMirrorRoundTrip,
  restoreAndroidMirror, validateAdditiveStateFields, createRollbackSnapshot, restoreRollbackSnapshot,
} from '../js/dashboard/persistence-contract.js';
import {
  exportDashboardTransfer, importDashboardTransfer, applyDashboardTransfer,
  rollbackDashboardTransfer, commitDashboardTransfer,
} from '../js/dashboard/layout-transfer.js';
import { sanitizeImportedStateDetailed, validateImport } from '../js/state/import-validate.js';
import { mergeStates, withImportDrops } from '../js/state/import-merge.js';
import {
  parseMirrorState, chooseMirrorRestore, restoreStateMirror,
} from '../js/state/mirror.js';
import {
  splitStateSlices, buildCompactSnapshot, materializeStateFromSlices,
} from '../js/state/split-storage.js';
import { stripDeviceLocalForExport } from '../js/portability/export-sanitize.js';
import { buildBackupArchiveBytes, openBackupArchive } from '../js/portability/backup-archive.js';
import { buildCompleteBackup } from '../js/portability/auto-backup.js';
import { CURRENT_SCHEMA_VERSION, migrateState } from '../js/state/migrations.js';

const clone = (value) => JSON.parse(JSON.stringify(value));
const goal = (id, weightKg, reps = 5, exercise = 'Barbell Bench Press') => ({ id, exercise, type: 'actual', weightKg, reps });

function richState(extra = {}) {
  return {
    schemaVersion: 24,
    currentWeek: '1',
    activeProgramId: 'hybrid_engine',
    activeActivationId: 'act_r10',
    weekStartedAt: '2026-12-21',
    activations: [{ id: 'act_r10', programId: 'hybrid_engine', status: 'active' }],
    weeks: {
      '1': {
        sessionId: 'week-keep', activationId: 'act_r10', dates: { mon: '2026-12-21' },
        lifts: { mon: { 'Barbell Bench Press': [{ c: true, w: '120', r: '5' }] } },
        sessionStatus: { mon: 'in_progress' },
        sessionSnapshots: {}, sessionOverrides: {}, sessionContexts: {},
        notes: { mon: 'keep draft' }, gymRpe: { mon: '8' }, gymStats: { mon: { time: '40:00' } },
      },
    },
    customPrograms: [{ id: 'prog_keep', name: 'Keep Program', totalWeeks: 4, days: { mon: { lifts: ['Barbell Bench Press'] } } }],
    routines: [], libraryFolders: [], customExercises: [],
    bodyWeightLog: [{ date: '2026-12-20', weight: 80 }], bodyMeasurements: [], wellnessLog: [],
    progressPhotos: [], activityTitles: { 'keep-title': { title: 'Keep Recording' } },
    activityTypeOverrides: {}, manualActivities: [],
    activityRecordings: { fit_aaaaaaaaaaaaaaaa: { id: 'fit_aaaaaaaaaaaaaaaa', title: 'Keep Recording', startTs: 1766200000000, localDate: '2026-12-20', durationSec: 1200 } },
    plannedActivityLinks: {}, trainingMaxes: [], programLibrary: {}, fastingSession: { active: false, startTime: null, goal: 16, history: [] },
    settings: {
      sex: 'male', onboardingComplete: true, weightUnit: 'kg', distanceUnit: 'km', theme: 'dark', name: 'R10 Athlete',
      map: { mode: 'interactive', tileConsent: true, overlay: 'standard', tileTemplate: '' },
      unrelated: { keep: 'yes' },
      ui: {
        home: { hidden: ['recentPRs'], order: [] },
        dashboard: {
          experience: 'next', introduction: 'accepted',
          presentation: { nav: 'five', todayStyle: 'performance', artwork: true },
          performance: { indicators: [{ id: 'ind-load', kind: 'load', hidden: false }] },
        },
      },
    },
    prGoals: { 'Barbell Bench Press': 140, 'Odd Legacy': 'preserve-me' },
    strengthGoals: [
      { id: 'goal-bench-120x5', exercise: 'Barbell Bench Press', label: 'Bench 120×5', type: 'actual', weightKg: 120, unit: 'kg', reps: 5 },
    ],
    ...extra,
  };
}

function payloadWithGoals(goals, extra = {}) {
  return JSON.stringify({ contract: CONTRACT_ID, schemaVersion: 24, strengthGoals: goals, legacyPrGoals: {}, ...extra });
}

function payloadWithoutGoals(extra = {}) {
  return JSON.stringify({ contract: CONTRACT_ID, schemaVersion: 24, legacyPrGoals: {}, ...extra });
}

class FakeStorage {
  constructor(initial = {}) { this.map = new Map(Object.entries(initial)); this.failWrites = false; }
  getItem(key) { return this.map.has(key) ? this.map.get(key) : null; }
  setItem(key, value) { if (this.failWrites) throw new Error('QuotaExceededError'); this.map.set(key, String(value)); }
}

function installBridge(mirror) {
  const w = {
    HybridStateMirrorBridge: {
      read(callbackId) { queueMicrotask(() => w.__openhybridStateMirrorCB[callbackId](JSON.stringify(mirror))); },
      write(json, callbackId) { queueMicrotask(() => w.__openhybridStateMirrorCB[callbackId](JSON.stringify({ status: 'saved', bytes: json.length }))); },
      clear(callbackId) { queueMicrotask(() => w.__openhybridStateMirrorCB[callbackId](JSON.stringify({ status: 'cleared' }))); },
      status(callbackId) { queueMicrotask(() => w.__openhybridStateMirrorCB[callbackId](JSON.stringify({ status: 'ok' }))); },
    },
  };
  globalThis.window = w;
  return w;
}

test('R10 normalizeStrengthGoals: missing field vs null vs malformed vs empty array are distinct and pure', () => {
  const missing = normalizeStrengthGoalsField({});
  assert.deepEqual(missing, { present: false, goals: [], quarantined: [] });
  const nullField = normalizeStrengthGoalsField({ strengthGoals: null });
  assert.equal(nullField.present, true);
  assert.deepEqual(nullField.goals, []);
  assert.equal(nullField.quarantined[0].reason, 'goals-null');
  assert.equal(normalizeStrengthGoals(null).quarantined[0].reason, 'goals-null');
  assert.equal(normalizeStrengthGoals(undefined).quarantined[0].reason, 'goals-missing');
  for (const malformed of ['not-array', {}, 42, true]) {
    assert.equal(normalizeStrengthGoals(malformed).quarantined[0].reason, 'goals-not-array');
  }
  const empty = normalizeStrengthGoals([]);
  assert.deepEqual(empty, { goals: [], quarantined: [] });
  const input = [
    goal('ok', 100),
    { id: 'bad', exercise: 'Barbell Bench Press', type: 'actual', weightKg: -1, reps: 5 },
    goal('ok', 130),
  ];
  const before = JSON.stringify(input);
  const result = normalizeStrengthGoals(input);
  assert.equal(JSON.stringify(input), before, 'input never mutated');
  assert.deepEqual(result.goals.map((entry) => entry.id), ['ok']);
  assert.deepEqual(result.quarantined.map((entry) => entry.reason), ['invalid-weight', 'duplicate-id']);
  assert.equal(applyAdditiveContract(richState({ strengthGoals: null })).quarantined.goals[0].reason, 'goals-null');
  const missingApplied = applyAdditiveContract(richState({ strengthGoals: undefined }));
  delete missingApplied.state.strengthGoals;
  assert.equal(Object.prototype.hasOwnProperty.call(applyAdditiveContract((() => { const s = richState(); delete s.strengthGoals; return s; })()).state, 'strengthGoals'), false, 'missing additive field remains absent');
  assert.deepEqual(validateAdditiveStateFields(richState({ strengthGoals: null })).quarantined.goals.map((entry) => entry.reason), ['goals-null']);
  assert.equal(validateAdditiveStateFields((() => { const s = richState(); delete s.strengthGoals; return s; })()).ok, true, 'legacy missing field is valid');
});

test('R10 portable transfer matrix: missing/null/malformed/empty/valid/mixed/duplicates/capacity/truncation with exact preservation', () => {
  const local = richState();
  const localJson = JSON.stringify(local);

  // Missing additive field: older v24 semantics preserve local goals and nonzero legacy prGoals.
  const missing = importDashboardTransfer(payloadWithoutGoals({ legacyPrGoals: { 'Overhead Press': 80, 'Barbell Bench Press': 100 } }), local, { mode: 'restore' });
  assert.equal(missing.ok, true);
  assert.deepEqual(missing.state.strengthGoals, local.strengthGoals);
  assert.equal(missing.state.prGoals['Barbell Bench Press'], 140, 'local legacy target unchanged');
  assert.equal(missing.state.prGoals['Odd Legacy'], 'preserve-me', 'malformed legacy stays verbatim');
  assert.equal(missing.state.prGoals['Overhead Press'], 80, 'missing valid estimated-1RM target fills read-only');

  // Null and wrong top-level types reject with accurate reason before mutation.
  for (const [value, reason] of [[null, 'goals-null'], ['bad', 'goals-not-array'], [{}, 'goals-not-array'], [42, 'goals-not-array']]) {
    const raw = JSON.stringify({ contract: CONTRACT_ID, schemaVersion: 24, strengthGoals: value, legacyPrGoals: {} });
    for (const mode of ['restore', 'merge']) {
      const result = importDashboardTransfer(raw, local, { mode, confirmClearGoals: true });
      assert.equal(result.ok, false, `${JSON.stringify(value)} ${mode} rejects`);
      assert.equal(result.error, 'invalid-goal-data');
      assert.equal(result.reason, reason);
      assert.equal(result.conflicts[0].reason, reason);
      assert.equal(result.quarantined.goals.some((entry) => entry.reason === reason), true);
      assert.deepEqual(result.state, local);
      assert.equal(JSON.stringify(local), localJson);
    }
  }

  // Invalid-only and mixed arrays fail closed on restore, while merge reports deterministically.
  const mixed = payloadWithGoals([
    goal('goal-valid-new', 130, 5),
    { id: 'goal-bad-weight', exercise: 'Barbell Bench Press', type: 'actual', weightKg: -1, reps: 5 },
  ]);
  const mixedRestore = importDashboardTransfer(mixed, local, { mode: 'restore', confirmClearGoals: true });
  assert.equal(mixedRestore.ok, false);
  assert.equal(mixedRestore.error, 'invalid-goal-data');
  assert.deepEqual(mixedRestore.state, local);
  assert.equal(JSON.stringify(local), localJson);
  const mixedMerge = importDashboardTransfer(mixed, local, { mode: 'merge' });
  assert.equal(mixedMerge.ok, true);
  assert.deepEqual(mixedMerge.state.strengthGoals.map((entry) => entry.id), ['goal-bench-120x5', 'goal-valid-new']);
  assert.equal(mixedMerge.goals.added, 1);
  assert.equal(mixedMerge.goals.rejected, 1);
  assert.deepEqual(mixedMerge.quarantined.goals.map((entry) => entry.reason), ['invalid-weight']);
  assert.equal(JSON.stringify(local), localJson);

  const invalidOnly = payloadWithGoals([{ id: 'bad', exercise: '', type: 'actual', weightKg: 100, reps: 5 }]);
  const invalidResult = importDashboardTransfer(invalidOnly, local, { mode: 'restore' });
  assert.equal(invalidResult.ok, false);
  assert.equal(invalidResult.goals.rejected, 1);

  // Explicit empty list needs confirmation; cancellation/preservation leaves every rich field untouched.
  const empty = payloadWithGoals([]);
  const blocked = importDashboardTransfer(empty, local, { mode: 'restore' });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.error, 'clear-goals-confirmation-required');
  assert.deepEqual(blocked.requiresConfirmation, { type: 'clear-goals', count: 1 });
  assert.deepEqual(blocked.state, local);
  assert.equal(JSON.stringify(local), localJson);
  const confirmed = importDashboardTransfer(empty, local, { mode: 'restore', confirmClearGoals: true });
  assert.equal(confirmed.ok, true);
  assert.deepEqual(confirmed.state.strengthGoals, []);
  assert.equal(confirmed.goals.cleared, 1);
  assert.equal(confirmed.state.settings.unrelated.keep, 'yes');
  assert.equal(confirmed.state.activityRecordings.fit_aaaaaaaaaaaaaaaa.title, 'Keep Recording');
  assert.equal(confirmed.state.customPrograms[0].id, 'prog_keep');
  assert.equal(confirmed.state.settings.ui.dashboard.experience, 'next');
  const fresh = importDashboardTransfer(empty, richState({ strengthGoals: [] }), { mode: 'restore' });
  assert.equal(fresh.ok, true, 'empty over empty needs no confirmation');
  const mergeEmpty = importDashboardTransfer(empty, local, { mode: 'merge' });
  assert.equal(mergeEmpty.ok, true);
  assert.deepEqual(mergeEmpty.state.strengthGoals, local.strengthGoals);

  // Duplicate IDs, semantic collisions, unknown fields, truncation and capacity are deterministic.
  const duplicates = payloadWithGoals([
    goal('goal-bench-120x5', 150, 5),
    goal('goal-other-same-shape', 120, 5),
    goal('goal-squat', 160, 5, 'Barbell Back Squat'),
    goal('goal-squat-dup', 160, 5, 'Barbell Back Squat'),
    { id: 'goal-squat', exercise: 'Barbell Bench Press', type: 'actual', weightKg: 90, reps: 5 },
    { ...goal('goal-long', 88, 5), label: 'L'.repeat(400), extra: 'ignored-field' },
  ]);
  const dupMerge = importDashboardTransfer(duplicates, local, { mode: 'merge' });
  assert.equal(dupMerge.ok, true);
  assert.deepEqual(dupMerge.state.strengthGoals.map((entry) => entry.id), ['goal-bench-120x5', 'goal-squat', 'goal-long']);
  assert.equal(dupMerge.state.strengthGoals.find((entry) => entry.id === 'goal-long').label.length, 80);
  assert.equal('extra' in dupMerge.state.strengthGoals.find((entry) => entry.id === 'goal-long'), false);
  assert.ok(dupMerge.conflicts.some((entry) => entry.reason === 'goal-id-conflict-local-preserved' && entry.id === 'goal-bench-120x5'));
  assert.ok(dupMerge.conflicts.some((entry) => entry.reason === 'goal-identity-conflict-local-preserved' && entry.id === 'goal-other-same-shape'));
  assert.ok(dupMerge.quarantined.goals.some((entry) => entry.reason === 'duplicate-id' && entry.id === 'goal-squat'));
  assert.equal(dupMerge.state.prGoals['Odd Legacy'], 'preserve-me');

  const atCap = richState({ strengthGoals: Array.from({ length: MAX_STRENGTH_GOALS }, (_, index) => goal(`cap-${index}`, 50 + index, 5)) });
  const overflow = importDashboardTransfer(payloadWithGoals([goal('over-cap', 300, 1)]), atCap, { mode: 'merge' });
  assert.equal(overflow.state.strengthGoals.length, MAX_STRENGTH_GOALS);
  assert.equal(overflow.state.strengthGoals.some((entry) => entry.id === 'over-cap'), false);
  assert.ok(overflow.conflicts.some((entry) => entry.reason === 'goal-limit-local-preserved'));

  const oversized = payloadWithGoals(Array.from({ length: MAX_STRENGTH_GOALS + 4 }, (_, index) => goal(`bulk-${index}`, 60 + index * 0.1, 3)));
  const oversizedRestore = importDashboardTransfer(oversized, local, { mode: 'restore', confirmClearGoals: true });
  assert.equal(oversizedRestore.ok, false);
  assert.equal(oversizedRestore.quarantined.goals.filter((entry) => entry.reason === 'limit-exceeded').length, 4);
  const oversizedMerge = importDashboardTransfer(oversized, local, { mode: 'merge' });
  assert.equal(oversizedMerge.ok, true);
  assert.equal(oversizedMerge.state.strengthGoals.length, MAX_STRENGTH_GOALS);
  assert.equal(oversizedMerge.goals.rejected, 5);
  assert.equal(JSON.stringify(local), localJson, 'every rejecting/merging validation never mutates local');

  // Corrupt payload fails closed.
  for (const raw of ['{"contract":"' + CONTRACT_ID + '","schemaVersion":24,"strengthGoals":[', '{not-json', 'null']) {
    const result = importDashboardTransfer(raw, local, { mode: 'restore' });
    assert.equal(result.ok, false);
    assert.deepEqual(result.state, local);
    assert.equal(JSON.stringify(local), localJson);
  }
});

test('R10 general JSON validation/sanitizer reports null/malformed/mixed/duplicate/oversized goals accurately', () => {
  const validIncoming = richState({ strengthGoals: [goal('goal-valid', 130, 5)] });
  const missing = richState();
  delete missing.strengthGoals;
  const missingCheck = validateImport({ ...missing, currentWeek: '1' }, { currentSchemaVersion: CURRENT_SCHEMA_VERSION });
  assert.equal(missingCheck.ok, true);
  assert.equal(Object.prototype.hasOwnProperty.call(missingCheck.state, 'strengthGoals'), false);
  assert.equal(missingCheck.dropped.some((entry) => entry.kind === 'strength-goal'), false);

  const explicitEmpty = validateImport(richState({ strengthGoals: [] }), { currentSchemaVersion: CURRENT_SCHEMA_VERSION });
  assert.equal(explicitEmpty.ok, true);
  assert.deepEqual(explicitEmpty.state.strengthGoals, []);
  assert.equal(explicitEmpty.dropped.some((entry) => entry.kind === 'strength-goal'), false);

  for (const [value, reason] of [[null, 'goals-null'], ('bad', 'goals-not-array'), ({}, 'goals-not-array')]) {
    const sanitized = sanitizeImportedStateDetailed(richState({ strengthGoals: value }));
    assert.deepEqual(sanitized.state.strengthGoals, []);
    assert.equal(sanitized.dropped.filter((entry) => entry.kind === 'strength-goal').length, 1);
    assert.match(sanitized.dropped.find((entry) => entry.kind === 'strength-goal').reason, new RegExp(reason));
    const checked = validateImport(richState({ strengthGoals: value }), { currentSchemaVersion: CURRENT_SCHEMA_VERSION });
    assert.equal(checked.ok, true);
    assert.ok(checked.dropped.some((entry) => entry.kind === 'strength-goal' && entry.reason.includes(reason)));
  }

  const mixed = richState({
    strengthGoals: [
      goal('goal-valid', 130, 5),
      { id: 'bad-weight', exercise: 'Barbell Bench Press', type: 'actual', weightKg: -1, reps: 5 },
      { id: 'bad-type', exercise: 'Barbell Bench Press', type: 'future', weightKg: 100, reps: 5 },
    ],
  });
  const sanitizedMixed = sanitizeImportedStateDetailed(mixed);
  assert.deepEqual(sanitizedMixed.state.strengthGoals.map((entry) => entry.id), ['goal-valid']);
  assert.deepEqual(sanitizedMixed.dropped.filter((entry) => entry.kind === 'strength-goal').map((entry) => entry.reason), [
    'invalid strength goal: invalid-weight', 'invalid strength goal: invalid-type',
  ]);
  assert.equal(JSON.stringify(mixed.strengthGoals.length), '3', 'input not mutated');

  const duplicates = validateImport(richState({
    strengthGoals: [goal('dup', 100, 5), goal('dup', 110, 5), goal('ok', 120, 5)],
  }), { currentSchemaVersion: CURRENT_SCHEMA_VERSION });
  assert.deepEqual(duplicates.state.strengthGoals.map((entry) => entry.id), ['dup', 'ok']);
  assert.ok(duplicates.dropped.some((entry) => entry.kind === 'strength-goal' && entry.reason.includes('duplicate-id')));

  const oversized = validateImport(richState({
    strengthGoals: Array.from({ length: MAX_STRENGTH_GOALS + 3 }, (_, index) => goal(`bulk-${index}`, 60 + index, 3)),
  }), { currentSchemaVersion: CURRENT_SCHEMA_VERSION });
  assert.equal(oversized.state.strengthGoals.length, MAX_STRENGTH_GOALS);
  assert.equal(oversized.dropped.filter((entry) => entry.kind === 'strength-goal' && entry.reason.includes('limit-exceeded')).length, 3);
  const sanitizedValid = sanitizeImportedStateDetailed(validIncoming);
  assert.deepEqual(sanitizedValid.state.strengthGoals, normalizeStrengthGoals(validIncoming.strengthGoals).goals);
  assert.equal(sanitizedValid.dropped.some((entry) => entry.kind === 'strength-goal'), false);
  assert.deepEqual(sanitizedValid.state.prGoals, richState().prGoals, 'legacy prGoals preserved verbatim');
});

test('R10 direct mergeStates handles missing/null/empty/mixed/duplicates/capacity with deterministic reporting and preserves rich state', () => {
  const local = richState();
  const localJson = JSON.stringify(local);

  const missing = mergeStates(local, (() => { const s = richState(); delete s.strengthGoals; return s; })());
  assert.deepEqual(missing.state.strengthGoals, local.strengthGoals);
  assert.equal(missing.report.dropped.some((entry) => entry.kind === 'strength-goal'), false);

  const nullIncoming = mergeStates(local, richState({ strengthGoals: null }));
  assert.deepEqual(nullIncoming.state.strengthGoals, local.strengthGoals);
  assert.ok(nullIncoming.report.dropped.some((entry) => entry.kind === 'strength-goal' && entry.reason.includes('goals-null')));
  assert.equal(JSON.stringify(local), localJson);

  const emptyIncoming = mergeStates(local, richState({ strengthGoals: [] }));
  assert.deepEqual(emptyIncoming.state.strengthGoals, local.strengthGoals);
  assert.equal(emptyIncoming.report.dropped.some((entry) => entry.kind === 'strength-goal'), false);

  const mixed = mergeStates(local, richState({
    strengthGoals: [
      goal('goal-added', 135, 5),
      { id: 'bad-weight', exercise: 'Barbell Bench Press', type: 'actual', weightKg: -2, reps: 5 },
    ],
  }));
  assert.deepEqual(mixed.state.strengthGoals.map((entry) => entry.id), ['goal-bench-120x5', 'goal-added']);
  assert.equal(mixed.report.dropped.some((entry) => entry.kind === 'strength-goal' && entry.reason.includes('invalid-weight')), true);
  const withDrops = withImportDrops(mixed.report, mixed.report.dropped.filter((entry) => entry.kind === 'strength-goal'));
  assert.ok(withDrops.totals.failed >= 1, 'rejected rows remembered in totals');

  const duplicates = mergeStates(local, richState({
    strengthGoals: [
      goal('goal-bench-120x5', 180, 5),
      goal('goal-same-shape', 120, 5),
      goal('goal-squat', 160, 5, 'Barbell Back Squat'),
      goal('goal-squat', 170, 5, 'Barbell Back Squat'),
    ],
  }));
  assert.deepEqual(duplicates.state.strengthGoals.map((entry) => entry.id), ['goal-bench-120x5', 'goal-squat']);
  assert.ok(duplicates.report.dropped.some((entry) => entry.reason.includes('id conflict') && entry.id === 'goal-bench-120x5'));
  assert.ok(duplicates.report.dropped.some((entry) => entry.reason.includes('identity collision') && entry.id === 'goal-same-shape'));
  assert.ok(duplicates.report.dropped.some((entry) => entry.reason.includes('duplicate-id') && entry.id === 'goal-squat'));
  assert.equal(duplicates.state.prGoals['Barbell Bench Press'], 140);
  assert.equal(duplicates.state.settings.unrelated.keep, 'yes');
  assert.equal(duplicates.state.customPrograms[0].id, 'prog_keep');
  assert.equal(duplicates.state.activityRecordings.fit_aaaaaaaaaaaaaaaa.title, 'Keep Recording');

  const atCap = richState({ strengthGoals: Array.from({ length: MAX_STRENGTH_GOALS }, (_, index) => goal(`cap-${index}`, 50 + index, 5)) });
  const overflow = mergeStates(atCap, richState({ strengthGoals: [goal('over-cap', 300, 2)] }));
  assert.equal(overflow.state.strengthGoals.length, MAX_STRENGTH_GOALS);
  assert.equal(overflow.state.strengthGoals.some((entry) => entry.id === 'over-cap'), false);
  assert.ok(overflow.report.dropped.some((entry) => entry.reason.includes('capacity')));
  assert.equal(JSON.stringify(local), localJson);
});

test('R10 Android mirror helper and actual recovery path fail closed for null/malformed additive state and preserve valid fallback', async () => {
  const fallback = richState();
  const fallbackJson = JSON.stringify(fallback);
  const badMirror = richState({ strengthGoals: null });
  const restoredNull = restoreAndroidMirror(JSON.stringify(badMirror), fallback);
  assert.equal(restoredNull.ok, false);
  assert.equal(restoredNull.error, 'malformed-additive-mirror');
  assert.equal(restoredNull.reason, 'goals-null');
  assert.equal(restoredNull.state, fallback);
  assert.equal(JSON.stringify(fallback), fallbackJson);
  assert.equal(androidMirrorRoundTrip(badMirror).ok, false);
  assert.equal(androidMirrorRoundTrip(badMirror).error, 'malformed-additive-state');

  const validMirror = androidMirrorRoundTrip(fallback);
  assert.equal(validMirror.ok, true);
  assert.deepEqual(validMirror.state.strengthGoals, fallback.strengthGoals);
  assert.deepEqual(validMirror.state.prGoals, fallback.prGoals);
  const legacy = richState();
  delete legacy.strengthGoals;
  const legacyMirror = restoreAndroidMirror(JSON.stringify(legacy), fallback);
  assert.equal(legacyMirror.ok, true);
  assert.equal(Object.prototype.hasOwnProperty.call(legacyMirror.state, 'strengthGoals'), false);

  // Actual recovery bridge path: malformed newer mirror must not overwrite valid local storage.
  const mirrorJson = JSON.stringify(badMirror);
  installBridge({ status: 'ok', json: mirrorJson, savedAt: '2026-12-30T00:00:00Z' });
  const storage = new FakeStorage({
    state: JSON.stringify(fallback),
    state_at: '2026-12-29T00:00:00Z',
  });
  const before = storage.getItem('state');
  const rejected = await restoreStateMirror({ storage, stateKey: 'state', savedAtKey: 'state_at' });
  assert.equal(rejected.restored, false);
  assert.equal(rejected.reason, 'mirror-invalid');
  assert.equal(rejected.error, 'malformed-additive-state');
  assert.equal(rejected.detail, 'goals-null');
  assert.equal(storage.getItem('state'), before, 'valid local state remains untouched');
  assert.equal(parseMirrorState(mirrorJson), null);
  assert.equal(chooseMirrorRestore({ localRaw: before, localSavedAt: '2026-12-29T00:00:00Z', localJson: mirrorJson, mirrorJson, mirrorSavedAt: '2026-12-30T00:00:00Z' }).restore, false);

  // Missing local + malformed mirror preserves recoverable mirror bytes for the recovery gate.
  const emptyStorage = new FakeStorage();
  const needRecovery = await restoreStateMirror({ storage: emptyStorage, stateKey: 'state', savedAtKey: 'state_at' });
  assert.equal(needRecovery.restored, false);
  assert.equal(needRecovery.reason, 'mirror-invalid');
  assert.equal(needRecovery.raw, mirrorJson);
  assert.equal(emptyStorage.getItem('state'), null, 'malformed mirror is not written to localStorage');

  // Valid mirror recovery restores complete history/goals/prGoals/prefs and survives reload materialization.
  const goodMirror = richState();
  installBridge({ status: 'ok', json: JSON.stringify(goodMirror), savedAt: '2026-12-30T00:00:00Z' });
  const restored = await restoreStateMirror({ storage: new FakeStorage(), stateKey: 'state', savedAtKey: 'state_at' });
  assert.equal(restored.restored, true);
  assert.deepEqual(restored.state.strengthGoals, goodMirror.strengthGoals);
  assert.deepEqual(restored.state.prGoals, goodMirror.prGoals);
  assert.deepEqual(restored.state.weeks, goodMirror.weeks);
  assert.deepEqual(restored.state.customPrograms, goodMirror.customPrograms);
  assert.equal(restored.state.settings.map.tileConsent, true);
  assert.deepEqual(restored.state.settings.ui.dashboard, goodMirror.settings.ui.dashboard);
  assert.deepEqual(validateImport(restored.state, { currentSchemaVersion: CURRENT_SCHEMA_VERSION }).state.strengthGoals, goodMirror.strengthGoals);
  delete globalThis.window;
});

test('R10 rollback, split storage, portable commit/quota and rich preservation boundaries', async () => {
  const state = richState();
  const snapshot = createRollbackSnapshot(state);
  const rolled = restoreRollbackSnapshot(snapshot);
  assert.equal(rolled.ok, true);
  assert.deepEqual(rolled.state, state);
  const badSnapshot = restoreRollbackSnapshot(JSON.stringify({ ...state, strengthGoals: null }));
  assert.equal(badSnapshot.ok, false);
  assert.equal(badSnapshot.error, 'invalid-additive-snapshot');
  assert.equal(badSnapshot.reason, 'goals-null');
  assert.equal(badSnapshot.state, null);

  const slices = splitStateSlices(state);
  const compact = buildCompactSnapshot(state, { token: 'r10-token' });
  const materialized = materializeStateFromSlices(compact, slices);
  assert.equal(materialized.schemaVersion, 24);
  assert.deepEqual(materialized.strengthGoals, state.strengthGoals);
  assert.deepEqual(materialized.prGoals, state.prGoals);
  assert.deepEqual(materialized.weeks, state.weeks);
  assert.equal(materialized.settings.map.tileConsent, true);
  assert.deepEqual(materialized.settings.ui.dashboard, state.settings.ui.dashboard);

  const remote = richState({ strengthGoals: [goal('goal-restored', 135, 5)], prGoals: { 'Barbell Bench Press': 150, 'Remote Only': 90 } });
  const result = importDashboardTransfer(exportDashboardTransfer(remote, { includeLayout: true }), state, { mode: 'restore', restoreLayout: true });
  assert.equal(result.ok, true);
  const live = clone(state);
  const beforeFail = JSON.stringify(live);
  const quota = await commitDashboardTransfer(live, result, { save: () => { throw new Error('QuotaExceededError'); } });
  assert.equal(quota.ok, false);
  assert.equal(quota.error, 'save-failed');
  assert.equal(quota.saveFailed, true);
  assert.equal(quota.rollbackPerformed, true);
  assert.equal(JSON.stringify(live), beforeFail, 'quota rollback restores goals, prGoals, layout and all unrelated data');
  assert.deepEqual(live.strengthGoals, state.strengthGoals);
  assert.equal(live.prGoals['Remote Only'], undefined);
  assert.equal(live.settings.unrelated.keep, 'yes');
  assert.equal(live.activityRecordings.fit_aaaaaaaaaaaaaaaa.title, 'Keep Recording');

  const liveOk = clone(state);
  let stored = JSON.stringify(state);
  const committed = await commitDashboardTransfer(liveOk, result, { save: () => { stored = JSON.stringify(liveOk); return true; } });
  assert.equal(committed.ok, true);
  const reloaded = JSON.parse(stored);
  assert.deepEqual(reloaded.strengthGoals.map((entry) => entry.id), ['goal-restored']);
  assert.equal(reloaded.prGoals['Remote Only'], 90);
  assert.equal(reloaded.settings.map.tileConsent, true, 'map consent stays device-local');
  assert.deepEqual(reloaded.settings.ui.dashboard, remote.settings.ui.dashboard);
  assert.deepEqual(reloaded.weeks, state.weeks);
  assert.deepEqual(reloaded.customPrograms, state.customPrograms);
  assert.deepEqual(reloaded.activityRecordings, state.activityRecordings);
  const direct = clone(state);
  const previous = applyDashboardTransfer(direct, result);
  rollbackDashboardTransfer(direct, previous);
  assert.deepEqual(direct, state);
});

test('R10 archive, automatic/manual/remote snapshot export and pre-import snapshot keep goals/prGoals/history and reject null on restore', async () => {
  const state = richState();
  const stripped = stripDeviceLocalForExport(state);
  assert.deepEqual(stripped.strengthGoals, state.strengthGoals);
  assert.deepEqual(stripped.prGoals, state.prGoals);
  assert.deepEqual(stripped.weeks, state.weeks);
  assert.equal(Object.prototype.hasOwnProperty.call(stripped.settings.ui, 'dashboard'), false, 'layout stays device-local');
  assert.equal(stripped.settings.map.tileConsent, false, 'map consent stays device-local');

  const complete = await buildCompleteBackup(state, { getRoutes: async () => [], getStreams: async () => [] });
  const exportedState = complete.envelope?.state || JSON.parse(complete.content).state;
  assert.deepEqual(exportedState.strengthGoals, state.strengthGoals);
  assert.deepEqual(exportedState.prGoals, state.prGoals);
  assert.deepEqual(exportedState.weeks, state.weeks);

  // Valid archive restores goals + legacy targets + history at schema v24.
  const valid = await buildBackupArchiveBytes(state, { archiveVersion: 2, backupKind: 'comprehensive', appVersion: '0.42.0', routes: [], streams: [] });
  const validArchive = await openBackupArchive(new Blob([valid.bytes]));
  const validState = await validArchive.readState();
  const checkedValid = validateImport(validState, { currentSchemaVersion: CURRENT_SCHEMA_VERSION });
  assert.equal(checkedValid.ok, true);
  assert.deepEqual(checkedValid.dropped, []);
  const migrated = migrateState(checkedValid.state);
  assert.equal(migrated.schemaVersion, 24);
  assert.deepEqual(migrated.strengthGoals, state.strengthGoals);
  assert.deepEqual(migrated.prGoals, state.prGoals);
  const merged = mergeStates(richState({ strengthGoals: [] }), migrated);
  assert.deepEqual(merged.state.strengthGoals, state.strengthGoals);
  assert.deepEqual(merged.state.prGoals, state.prGoals);

  // Archive carrying null strengthGoals fails closed with explicit drop evidence before replace.
  const badBytes = await buildBackupArchiveBytes(richState({ strengthGoals: null }), { archiveVersion: 2, backupKind: 'comprehensive', appVersion: '0.42.0', routes: [], streams: [] });
  const badArchive = await openBackupArchive(new Blob([badBytes.bytes]));
  const badRaw = await badArchive.readState();
  const checkedBad = validateImport(badRaw, { currentSchemaVersion: CURRENT_SCHEMA_VERSION });
  assert.equal(checkedBad.ok, true);
  assert.ok(checkedBad.dropped.some((entry) => entry.kind === 'strength-goal' && entry.reason.includes('goals-null')));

  // Older v24 archive missing additive field leaves the field absent so replace preserves local goals.
  const older = richState();
  delete older.strengthGoals;
  const oldBytes = await buildBackupArchiveBytes(older, { archiveVersion: 2, backupKind: 'compact', appVersion: '0.42.0', routes: [], streams: [] });
  const oldArchive = await openBackupArchive(new Blob([oldBytes.bytes]));
  const oldRaw = await oldArchive.readState();
  const checkedOld = validateImport(oldRaw, { currentSchemaVersion: CURRENT_SCHEMA_VERSION });
  assert.equal(checkedOld.ok, true);
  assert.equal(Object.prototype.hasOwnProperty.call(checkedOld.state, 'strengthGoals'), false);
  assert.equal(checkedOld.dropped.some((entry) => entry.kind === 'strength-goal'), false);
});
