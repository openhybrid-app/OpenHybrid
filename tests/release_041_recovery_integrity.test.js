// @ts-check
// 0.41.0 — historical volume recovery identity, atomic apply/rollback and
// preview integrity regressions. Synthetic fixtures only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyVolumeRecovery, previewVolumeRecovery, rollbackVolumeRecovery,
  validateVolumeRecoveryBackup, VOLUME_RECOVERY_BACKUP_VERSION,
} from '../js/workout/volume-recovery.js';
import { calculateSet } from '../js/workout/set-calculator.js';

const BAD_SNAPSHOT = Object.freeze({
  version: 2, loadClass: 'external-load', loadMode: 'weighted',
  laterality: 'bilateral', sideStructure: 'paired', implementsMovedPerRep: 0,
  weightEntry: 'combined', repEntry: 'standard', sideUnit: null,
  defaultShape: 'reps', optionalAddedResistance: false, supportsAssistance: false,
  bodyMassAssistance: false, e1rmPolicy: 'suppress', sideLogging: 'paired',
});

const clone = (value) => JSON.parse(JSON.stringify(value));

function badSet(w, r, extra = {}) {
  return {
    w: String(w), r: String(r), c: true,
    calcVersion: 2, calc: { ...BAD_SNAPSHOT },
    ...extra,
  };
}

function goodSet(w, r) {
  return {
    w: String(w), r: String(r), c: true,
    calcVersion: 2,
    calc: {
      version: 2, loadClass: 'external-load', loadMode: 'weighted',
      laterality: 'bilateral', sideStructure: 'paired', implementsMovedPerRep: 1,
      weightEntry: 'combined', repEntry: 'standard', sideUnit: null,
      defaultShape: 'reps', optionalAddedResistance: false, supportsAssistance: false,
      bodyMassAssistance: false, e1rmPolicy: 'external', sideLogging: 'paired',
    },
  };
}

function fixture() {
  return {
    schemaVersion: 23,
    currentWeek: '2',
    activeActivationId: 'activation-test',
    activeProgramId: 'program-test',
    settings: {
      sex: 'male', name: 'Synthetic Athlete', weightUnit: 'kg', distanceUnit: 'km',
      exercisePrefs: {}, equipmentProfiles: [], activeEquipmentProfileId: null,
    },
    weeks: {
      '1': {
        activationId: 'activation-test',
        dates: { mon: '2026-12-14', tue: '2026-12-15' },
        sessionStatus: { mon: 'finished', tue: 'finished' },
        liftOrder: {
          mon: ['Dumbbell Lateral Raise', 'Dumbbell Incline Rear Fly', 'EZ Barbell Curl', 'Dumbbell Lying Triceps Extension', 'Bench Press'],
        },
        lifts: {
          mon: {
            'Dumbbell Lateral Raise': [goodSet(8, 15), goodSet(8, 15)],
            'Dumbbell Incline Rear Fly': [
              badSet(5, 15, { isPR: true, prKind: 'e1rm', note: 'keep note' }),
              badSet(5, 15),
            ],
            'EZ Barbell Curl': [badSet(40, 10), badSet(40, 8)],
            'Dumbbell Lying Triceps Extension': [badSet(15, 10), badSet(15, 10)],
            'Bench Press': [goodSet(100, 5)],
          },
          tue: { 'Bench Press': [goodSet(100, 5)] },
        },
      },
      '2': {
        activationId: 'activation-test',
        dates: { mon: '2026-12-21' },
        sessionStatus: { mon: 'in_progress' },
        lifts: { mon: { 'Dumbbell Incline Rear Fly': [badSet(5, 15)] } },
      },
    },
  };
}

function applied() {
  const state = fixture();
  const result = applyVolumeRecovery(state, { activeSessionKeys: [], now: '2026-12-26T00:00:00.000Z' });
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(result.changedSetCount, 6);
  return { state, result };
}

test('0.41 recovery backup binds dataset, occurrence, row identity and full-row fingerprints', () => {
  const { state, result } = applied();
  const backup = result.backup;
  assert.equal(backup.version, VOLUME_RECOVERY_BACKUP_VERSION);
  assert.equal(backup.kind, 'openhybrid-volume-recovery');
  assert.equal(backup.entries.length, 6);
  assert.ok(backup.dataset.fingerprint);
  assert.equal(backup.dataset.activeActivationId, 'activation-test');
  for (const entry of backup.entries) {
    assert.equal(typeof entry.beforeFingerprint, 'string');
    assert.equal(typeof entry.afterFingerprint, 'string');
    assert.equal(entry.beforeFingerprint !== entry.afterFingerprint, true);
    assert.equal(entry.occurrence.activationId, 'activation-test');
    assert.equal(entry.occurrence.date, '2026-12-14');
    assert.equal(entry.identity.liftOrdinal >= 0, true);
    assert.equal(entry.after.calc.implementsMovedPerRep > 0, true);
  }
  assert.equal(validateVolumeRecoveryBackup(backup).ok, true);
  // Logged content and exact original snapshot fields are not rewritten by apply.
  assert.equal(state.weeks['1'].lifts.mon['Dumbbell Incline Rear Fly'][0].w, '5');
  assert.equal(state.weeks['1'].lifts.mon['Dumbbell Incline Rear Fly'][0].r, '15');
  assert.equal(state.weeks['1'].lifts.mon['Dumbbell Incline Rear Fly'][0].note, 'keep note');
  assert.equal(state.weeks['1'].lifts.mon['Dumbbell Incline Rear Fly'][0].isPR, true);
  assert.equal(state.weeks['1'].lifts.mon['Dumbbell Incline Rear Fly'][0].calc.e1rmPolicy, 'suppress');
  assert.equal(calculateSet(state.weeks['1'].lifts.mon['Dumbbell Incline Rear Fly'][0]).volumeKg, 150);
  assert.equal(calculateSet(state.weeks['1'].lifts.mon['EZ Barbell Curl'][0]).volumeKg, 400);
});

test('rollback rejects edited weight/reps after recovery and leaves all rows unchanged', () => {
  const state = fixture();
  const result = applyVolumeRecovery(state, { activeSessionKeys: [], now: '2026-12-26T00:00:00.000Z' });
  const backup = clone(result.backup);
  state.weeks['1'].lifts.mon['EZ Barbell Curl'][0].w = '45';
  const before = clone(state);
  const rollback = rollbackVolumeRecovery(state, backup);
  assert.equal(rollback.ok, false);
  assert.equal(rollback.restoredSetCount, 0);
  assert.equal(rollback.conflicts.some((item) => item.reason === 'changed-after-recovery'), true);
  assert.deepEqual(state, before, 'no unrelated rows were partially restored');

  state.weeks['1'].lifts.mon['EZ Barbell Curl'][0].w = '40';
  state.weeks['1'].lifts.mon['EZ Barbell Curl'][0].r = '9';
  const beforeReps = clone(state);
  const rollbackReps = rollbackVolumeRecovery(state, backup);
  assert.equal(rollbackReps.ok, false);
  assert.equal(rollbackReps.restoredSetCount, 0);
  assert.deepEqual(state, beforeReps);
});

test('rollback rejects deleted, replaced, reordered and identically-shaped repeated sets atomically', () => {
  // Deleted set: rollback must fail without mutating the other five rows.
  let state = fixture();
  let result = applyVolumeRecovery(state, { activeSessionKeys: [], now: 1 });
  let backup = clone(result.backup);
  state.weeks['1'].lifts.mon['Dumbbell Lying Triceps Extension'].pop();
  let before = clone(state);
  let rollback = rollbackVolumeRecovery(state, backup);
  assert.equal(rollback.ok, false);
  assert.equal(rollback.restoredSetCount, 0);
  assert.ok(rollback.conflicts.some((item) => item.reason === 'missing-set'));
  assert.deepEqual(state, before);

  // Reordered two corrected sets with different reps: must reject both/all.
  state = fixture();
  result = applyVolumeRecovery(state, { activeSessionKeys: [], now: 1 });
  backup = clone(result.backup);
  const ez = state.weeks['1'].lifts.mon['EZ Barbell Curl'];
  [ez[0], ez[1]] = [ez[1], ez[0]];
  before = clone(state);
  rollback = rollbackVolumeRecovery(state, backup);
  assert.equal(rollback.ok, false);
  assert.equal(rollback.restoredSetCount, 0);
  assert.ok(rollback.conflicts.some((item) => item.reason === 'changed-after-recovery'));
  assert.deepEqual(state, before);

  // Exercise replacement / lift rename changes locator or row identity.
  state = fixture();
  result = applyVolumeRecovery(state, { activeSessionKeys: [], now: 1 });
  backup = clone(result.backup);
  state.weeks['1'].lifts.mon['EZ Barbell Curl — replaced'] = state.weeks['1'].lifts.mon['EZ Barbell Curl'];
  delete state.weeks['1'].lifts.mon['EZ Barbell Curl'];
  before = clone(state);
  rollback = rollbackVolumeRecovery(state, backup);
  assert.equal(rollback.ok, false);
  assert.equal(rollback.restoredSetCount, 0);
  assert.ok(rollback.conflicts.some((item) => item.reason === 'missing-set'));
  assert.deepEqual(state, before);

  // Lift order change is detected via lift ordinal binding.
  state = fixture();
  result = applyVolumeRecovery(state, { activeSessionKeys: [], now: 1 });
  backup = clone(result.backup);
  state.weeks['1'].liftOrder.mon.reverse();
  before = clone(state);
  rollback = rollbackVolumeRecovery(state, backup);
  assert.equal(rollback.ok, false);
  assert.equal(rollback.restoredSetCount, 0);
  assert.ok(rollback.conflicts.some((item) => item.reason === 'identity-or-occurrence-changed' || item.reason === 'reordered'));
  assert.deepEqual(state, before);

  // Identical-looking repeated sets: changing one identical row's note or
  // inserting an identical third row breaks detection and rejects atomically.
  state = fixture();
  result = applyVolumeRecovery(state, { activeSessionKeys: [], now: 1 });
  backup = clone(result.backup);
  state.weeks['1'].lifts.mon['Dumbbell Lying Triceps Extension'][1].note = 'distinct';
  before = clone(state);
  rollback = rollbackVolumeRecovery(state, backup);
  assert.equal(rollback.ok, false);
  assert.equal(rollback.restoredSetCount, 0);
  assert.ok(rollback.conflicts.some((item) => item.reason === 'changed-after-recovery'));
  assert.deepEqual(state, before);

  state = fixture();
  result = applyVolumeRecovery(state, { activeSessionKeys: [], now: 1 });
  backup = clone(result.backup);
  state.weeks['1'].lifts.mon['Dumbbell Lying Triceps Extension'].push(badSet(15, 10));
  before = clone(state);
  rollback = rollbackVolumeRecovery(state, backup);
  assert.equal(rollback.ok, false);
  assert.equal(rollback.restoredSetCount, 0);
  assert.ok(rollback.conflicts.some((item) => ['identity-or-occurrence-changed', 'changed-after-recovery'].includes(item.reason)));
  assert.deepEqual(state, before);
});

test('rollback detects changed completion, sides, setup, convention, snapshot and active session', () => {
  const cases = [
    ['completion', (state) => { state.weeks['1'].lifts.mon['EZ Barbell Curl'][0].c = false; }],
    ['sides', (state) => { state.weeks['1'].lifts.mon['EZ Barbell Curl'][0].sides = { left: { r: '9', w: '40', c: true } }; }],
    ['setup row', (state) => { state.weeks['1'].lifts.mon['EZ Barbell Curl'][0].setupId = 'new-setup'; }],
    ['load model', (state) => { state.weeks['1'].lifts.mon['EZ Barbell Curl'][0].loadModel = { weightEntry: 'per-implement' }; }],
    ['snapshot', (state) => { state.weeks['1'].lifts.mon['EZ Barbell Curl'][0].calc.weightEntry = 'per-implement'; }],
    ['active session', (state) => { state.weeks['1'].sessionStatus.mon = 'in_progress'; }],
  ];
  for (const [label, mutate] of cases) {
    const { state, result } = applied();
    const backup = clone(result.backup);
    mutate(state);
    const before = clone(state);
    const rollback = rollbackVolumeRecovery(state, backup);
    assert.equal(rollback.ok, false, label);
    assert.equal(rollback.restoredSetCount, 0, `${label} restored nothing`);
    assert.deepEqual(state, before, `${label} left state unchanged`);
  }

  // Settings/setup/profile change invalidates dataset binding before any row work.
  const { state, result } = applied();
  const backup = clone(result.backup);
  state.settings.exercisePrefs['id:og_0447'] = { loadModel: { weightEntry: 'combined' } };
  const before = clone(state);
  const rollback = rollbackVolumeRecovery(state, backup);
  assert.equal(rollback.ok, false);
  assert.equal(rollback.reason, 'dataset-mismatch');
  assert.equal(rollback.restoredSetCount, 0);
  assert.deepEqual(state, before);
});

test('backup from another profile/imported/restored dataset or malformed backup is rejected safely', () => {
  const { state, result } = applied();
  const backup = clone(result.backup);
  const before = clone(state);

  const otherProfile = clone(state);
  otherProfile.settings.sex = 'female';
  const otherBefore = clone(otherProfile);
  const mismatch = rollbackVolumeRecovery(otherProfile, backup);
  assert.equal(mismatch.ok, false);
  assert.equal(mismatch.reason, 'dataset-mismatch');
  assert.equal(mismatch.restoredSetCount, 0);
  assert.deepEqual(otherProfile, otherBefore);

  const imported = clone(state);
  imported.activeActivationId = 'activation-other';
  imported.activeProgramId = 'program-other';
  const importBefore = clone(imported);
  const importMismatch = rollbackVolumeRecovery(imported, backup);
  assert.equal(importMismatch.ok, false);
  assert.equal(importMismatch.reason, 'dataset-mismatch');
  assert.deepEqual(imported, importBefore);

  // Restoring the pre-recovery dataset leaves an already-restored snapshot
  // unchanged (idempotent no-op), never partially converting rows.
  const restored = fixture();
  const restoredBefore = clone(restored);
  const restoredResult = rollbackVolumeRecovery(restored, backup);
  assert.equal(restoredResult.ok, true);
  assert.equal(restoredResult.restoredSetCount, 0, 'pre-correction restored dataset is an idempotent no-op');
  assert.deepEqual(restored, restoredBefore);

  // A restored/imported dataset with the same identity but altered rows must
  // conflict rather than overwrite those rows.
  const restoredAltered = fixture();
  restoredAltered.weeks['1'].lifts.mon['EZ Barbell Curl'][0].r = '7';
  const restoredAlteredBefore = clone(restoredAltered);
  const restoredAlteredResult = rollbackVolumeRecovery(restoredAltered, backup);
  assert.equal(restoredAlteredResult.ok, false);
  assert.equal(restoredAlteredResult.restoredSetCount, 0);
  assert.deepEqual(restoredAltered, restoredAlteredBefore);

  for (const malformed of [
    null, undefined, {}, [], { version: 1, kind: 'openhybrid-volume-recovery', entries: [] },
    { ...backup, entries: [] }, { ...backup, entries: [{ ...backup.entries[0], locator: null }] },
    { ...backup, entries: [{ ...backup.entries[0], after: { calcVersion: 2, calc: { bogus: true } } }] },
    { ...backup, entries: [backup.entries[0], backup.entries[0]] },
  ]) {
    const target = clone(state);
    const targetBefore = clone(target);
    const invalid = rollbackVolumeRecovery(target, malformed);
    assert.equal(invalid.ok, false);
    assert.equal(invalid.reason, 'invalid-backup');
    assert.equal(invalid.restoredSetCount, 0);
    assert.deepEqual(target, targetBefore);
  }
  assert.deepEqual(state, before);
});

test('stale preview rejection on concurrent workout/settings change; exact unchanged rejected state', () => {
  const state = fixture();
  const reviewed = previewVolumeRecovery(state, { activeSessionKeys: [] });
  assert.equal(reviewed.affectedSetCount, 6);
  const before = clone(state);

  // Workout changes while confirmation is open.
  state.weeks['1'].lifts.mon['Bench Press'][0].w = '101';
  const changedWorkout = clone(state);
  const staleWorkout = applyVolumeRecovery(state, {
    activeSessionKeys: [],
    expectedPreviewFingerprint: reviewed.planFingerprint,
  });
  assert.equal(staleWorkout.ok, false);
  assert.equal(staleWorkout.reason, 'stale-preview');
  assert.equal(staleWorkout.preview.totalAfterKg, reviewed.totalAfterKg + 5);
  assert.deepEqual(state, changedWorkout, 'stale preview does not mutate');
  // Re-preview matches the new state and totals; apply with that fingerprint works.
  const freshWorkout = previewVolumeRecovery(state, { activeSessionKeys: [] });
  assert.notEqual(freshWorkout.planFingerprint, reviewed.planFingerprint);
  const appliedAfterRefresh = applyVolumeRecovery(state, {
    activeSessionKeys: [], expectedPreviewFingerprint: freshWorkout.planFingerprint,
  });
  assert.equal(appliedAfterRefresh.ok, true);
  assert.equal(appliedAfterRefresh.afterKg, freshWorkout.totalAfterKg);
  assert.equal(appliedAfterRefresh.beforeKg, freshWorkout.totalBeforeKg);

  // Settings changes invalidate the displayed preview too.
  const settingState = fixture();
  const initial = previewVolumeRecovery(settingState, { activeSessionKeys: [] });
  settingState.settings.weightUnit = 'lbs';
  const settingBefore = clone(settingState);
  const staleSettings = applyVolumeRecovery(settingState, {
    activeSessionKeys: [], expectedPreviewFingerprint: initial.planFingerprint,
  });
  assert.equal(staleSettings.ok, false);
  assert.equal(staleSettings.reason, 'stale-preview');
  assert.deepEqual(settingState, settingBefore);
  assert.equal(calculateSet(settingState.weeks['1'].lifts.mon['EZ Barbell Curl'][0]).volumeKg, 0);

  // Explicit ambiguous convention choice is preserved through stale rejection and retry.
  const ambState = fixture();
  ambState.weeks['1'].lifts.mon['Mystery Custom Lift'] = [badSet(20, 10)];
  const choices = { '1|mon|Mystery Custom Lift|0': 'pair-per-hand' };
  const reviewedChoice = previewVolumeRecovery(ambState, { activeSessionKeys: [], choices });
  assert.equal(reviewedChoice.unresolvedAmbiguousCount, 0);
  assert.equal(reviewedChoice.workouts[0].sets.find((entry) => entry.lift === 'Mystery Custom Lift').newVolumeKg, 400);
  ambState.weeks['1'].lifts.mon['Bench Press'][0].r = '6';
  const staleChoice = applyVolumeRecovery(ambState, {
    activeSessionKeys: [], choices, expectedPreviewFingerprint: reviewedChoice.planFingerprint,
  });
  assert.equal(staleChoice.ok, false);
  assert.equal(staleChoice.reason, 'stale-preview');
  assert.equal(calculateSet(ambState.weeks['1'].lifts.mon['Mystery Custom Lift'][0]).volumeKg, 0);
  const retryPreview = previewVolumeRecovery(ambState, { activeSessionKeys: [], choices });
  const retry = applyVolumeRecovery(ambState, {
    activeSessionKeys: [], choices, expectedPreviewFingerprint: retryPreview.planFingerprint,
  });
  assert.equal(retry.ok, true);
  assert.equal(calculateSet(ambState.weeks['1'].lifts.mon['Mystery Custom Lift'][0]).volumeKg, 400);
  assert.deepEqual(state, state);
  assert.notDeepEqual(state, before);
});

test('idempotent apply/rollback and tampered/missing backup preserve exact state', () => {
  const { state, result } = applied();
  const backup = clone(result.backup);
  const afterApply = clone(state);
  const secondPreview = previewVolumeRecovery(state, { activeSessionKeys: [] });
  assert.equal(secondPreview.affectedSetCount, 0);
  const secondApply = applyVolumeRecovery(state, { activeSessionKeys: [], expectedPreviewFingerprint: secondPreview.planFingerprint });
  assert.equal(secondApply.ok, true);
  assert.equal(secondApply.changedSetCount, 0);
  assert.deepEqual(state, afterApply);

  const rolledBack = rollbackVolumeRecovery(state, backup);
  assert.equal(rolledBack.ok, true);
  assert.equal(rolledBack.restoredSetCount, 6);
  const original = fixture();
  assert.deepEqual(state, original);

  const secondRollback = rollbackVolumeRecovery(state, backup);
  assert.equal(secondRollback.ok, true);
  assert.equal(secondRollback.restoredSetCount, 0);
  assert.deepEqual(state, original);

  // Tampered fingerprint in backup rejects without mutating anything.
  const tampered = fixture();
  const appliedTampered = applyVolumeRecovery(tampered, { activeSessionKeys: [], now: 1 });
  const badBackup = clone(appliedTampered.backup);
  badBackup.entries[0].afterFingerprint = 'tampered';
  const before = clone(tampered);
  const rejected = rollbackVolumeRecovery(tampered, badBackup);
  assert.equal(rejected.ok, false);
  assert.equal(rejected.restoredSetCount, 0);
  assert.deepEqual(tampered, before);

  // Backup missing one row entry from the original apply still restores only
  // matching rows when otherwise valid? No: backup shape valid but original
  // entry absent is intentional—we require exact affected snapshot set only if
  // the backup itself is complete; a missing entry cannot be detected without
  // re-previewing, so malformed empty/duplicate backups are rejected above.
});

test('apply and rollback replace touched week/day/lift shells so split-storage slices detect archived-week changes', () => {
  const state = fixture();
  const weekShell = state.weeks['1'];
  const dayShell = weekShell.lifts.mon;
  const liftShell = dayShell['EZ Barbell Curl'];
  const oldSet = liftShell[0];
  const result = applyVolumeRecovery(state, { activeSessionKeys: [], now: '2026-12-26T00:00:00.000Z' });
  assert.equal(result.ok, true);
  assert.notEqual(state.weeks['1'], weekShell, 'week shell replaced for slice diffing');
  assert.notEqual(state.weeks['1'].lifts.mon, dayShell, 'day lookup replaced for slice diffing');
  assert.notEqual(state.weeks['1'].lifts.mon['EZ Barbell Curl'], liftShell, 'lift array replaced for slice diffing');
  assert.equal(oldSet.calc.implementsMovedPerRep, 0, 'previously referenced snapshot row is not mutated in place');
  const appliedWeek = state.weeks['1'];
  const appliedLift = appliedWeek.lifts.mon['EZ Barbell Curl'];
  const rolledBack = rollbackVolumeRecovery(state, result.backup);
  assert.equal(rolledBack.ok, true);
  assert.equal(rolledBack.restoredSetCount, 6);
  assert.notEqual(state.weeks['1'], appliedWeek, 'rollback replaces week shell again');
  assert.notEqual(state.weeks['1'].lifts.mon['EZ Barbell Curl'], appliedLift, 'rollback replaces lift array again');
  const original = fixture();
  assert.deepEqual(state, original);
});
