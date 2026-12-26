// @ts-check
// 0.40.1 production hotfix — safe, reversible recovery of historical
// zero-implement calculation snapshots. Synthetic fixtures only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyVolumeRecovery, previewVolumeRecovery, rollbackVolumeRecovery,
  VOLUME_RECOVERY_CONVENTIONS,
} from '../js/workout/volume-recovery.js';
import { calculateSet } from '../js/workout/set-calculator.js';
import { dayVolume } from '../js/set-utils.js';

const BAD_SNAPSHOT = Object.freeze({
  version: 2, loadClass: 'external-load', loadMode: 'weighted',
  laterality: 'bilateral', sideStructure: 'paired', implementsMovedPerRep: 0,
  weightEntry: 'combined', repEntry: 'standard', sideUnit: null,
  defaultShape: 'reps', optionalAddedResistance: false, supportsAssistance: false,
  bodyMassAssistance: false, e1rmPolicy: 'suppress', sideLogging: 'paired',
});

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

function syntheticState() {
  return {
    schemaVersion: 23,
    currentWeek: '2',
    activeActivationId: 'activation-test',
    settings: {
      sex: 'male', weightUnit: 'kg', distanceUnit: 'km',
      exercisePrefs: {}, setups: {},
    },
    weeks: {
      // Finished historical workout carrying the old zero-implement snapshots.
      '1': {
        activationId: 'activation-test',
        dates: { mon: '2026-12-14', tue: '2026-12-15' },
        sessionStatus: { mon: 'finished', tue: 'finished' },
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
          tue: {
            'Bench Press': [goodSet(100, 5)],
          },
        },
      },
      // Active draft: never touch even if a zero snapshot is present.
      '2': {
        activationId: 'activation-test',
        dates: { mon: '2026-12-21' },
        sessionStatus: { mon: 'in_progress' },
        lifts: { mon: { 'Dumbbell Incline Rear Fly': [badSet(5, 15)] } },
      },
    },
  };
}

test('recovery preview detects affected historical snapshots and shows old/new totals without mutating', () => {
  const state = syntheticState();
  const before = structuredClone(state);
  const preview = previewVolumeRecovery(state, { activeSessionKeys: [] });
  assert.deepEqual(state, before, 'preview never mutates state');

  assert.equal(preview.affectedSetCount, 6);
  assert.equal(preview.workoutCount, 1);
  assert.equal(preview.knownSafeSetCount, 6);
  assert.equal(preview.ambiguousSetCount, 0);
  assert.equal(preview.unresolvedAmbiguousCount, 0);

  // Before: lateral raise 480 + bench 500 = 980; zero-implement exercises = 0.
  assert.equal(preview.totalBeforeKg, 740);
  // After: 480 + 500 + rear fly 300 + EZ curl 720 + triceps 600 = 2600.
  assert.equal(preview.totalAfterKg, 2360);
  assert.equal(preview.deltaKg, 1620);

  const workout = preview.workouts[0];
  assert.equal(workout.weekKey, '1');
  assert.equal(workout.day, 'mon');
  assert.equal(workout.date, '2026-12-14');
  assert.equal(workout.beforeKg, 740);
  assert.equal(workout.afterKg, 2360);
  assert.equal(workout.sets.length, 6);
  assert.ok(workout.sets.every((entry) => entry.confidence === 'known-safe'));
  assert.ok(workout.sets.every((entry) => entry.oldVolumeKg === 0 && entry.newVolumeKg > 0));

  // The active in-progress draft and already-correct sets are excluded.
  assert.equal(preview.workouts.some((entry) => entry.weekKey === '2'), false);
});

test('known-safe recovery preserves original logged data and PR fields, is idempotent and rolls back exactly', () => {
  const state = syntheticState();
  const original = structuredClone(state);
  const result = applyVolumeRecovery(state, { activeSessionKeys: [] });
  assert.equal(result.ok, true);
  assert.equal(result.changedSetCount, 6);
  assert.equal(result.beforeKg, 740);
  assert.equal(result.afterKg, 2360);
  assert.equal(result.deltaKg, 1620);
  assert.ok(result.backup && Array.isArray(result.backup.entries));
  assert.equal(result.backup.entries.length, 6);

  const lifts = state.weeks['1'].lifts.mon;
  // Logged values, date, exercise names, note and PR markers are preserved.
  assert.deepEqual(state.weeks['1'].dates, original.weeks['1'].dates);
  assert.deepEqual(Object.keys(lifts), Object.keys(original.weeks['1'].lifts.mon));
  assert.equal(lifts['Dumbbell Incline Rear Fly'][0].w, '5');
  assert.equal(lifts['Dumbbell Incline Rear Fly'][0].r, '15');
  assert.equal(lifts['Dumbbell Incline Rear Fly'][0].note, 'keep note');
  assert.equal(lifts['Dumbbell Incline Rear Fly'][0].isPR, true);
  assert.equal(lifts['Dumbbell Incline Rear Fly'][0].prKind, 'e1rm');
  assert.equal(lifts['Dumbbell Incline Rear Fly'][0].calc.e1rmPolicy, 'suppress', 'recovery never changes PR/e1RM eligibility');
  assert.equal(calculateSet(lifts['Dumbbell Incline Rear Fly'][0]).volumeKg, 150);
  assert.equal(calculateSet(lifts['EZ Barbell Curl'][0]).volumeKg, 400);
  assert.equal(calculateSet(lifts['Dumbbell Lying Triceps Extension'][0]).volumeKg, 300);
  assert.equal(dayVolume(lifts), 2360);

  // Active draft row was not touched.
  assert.deepEqual(state.weeks['2'].lifts.mon['Dumbbell Incline Rear Fly'][0], original.weeks['2'].lifts.mon['Dumbbell Incline Rear Fly'][0]);

  // Idempotence: a second preview finds nothing and a second apply changes nothing.
  const secondPreview = previewVolumeRecovery(state, { activeSessionKeys: [] });
  assert.equal(secondPreview.affectedSetCount, 0);
  const snapshotAfterFirst = structuredClone(state);
  const secondApply = applyVolumeRecovery(state, { activeSessionKeys: [] });
  assert.equal(secondApply.ok, true);
  assert.equal(secondApply.changedSetCount, 0);
  assert.deepEqual(state, snapshotAfterFirst);

  // Backup JSON round-trip and exact rollback.
  const backup = JSON.parse(JSON.stringify(result.backup));
  const rollback = rollbackVolumeRecovery(state, backup);
  assert.equal(rollback.ok, true);
  assert.equal(rollback.restoredSetCount, 6);
  assert.deepEqual(state, original, 'rollback restores the exact original snapshots and all other fields');
  // Second rollback is safe and reports no further changes.
  const rollbackAgain = rollbackVolumeRecovery(state, backup);
  assert.equal(rollbackAgain.ok, true);
  assert.equal(rollbackAgain.restoredSetCount, 0);
  assert.deepEqual(state, original);
});

test('ambiguous conventions require explicit confirmation and expose supported choices', () => {
  const state = syntheticState();
  state.weeks['1'].lifts.mon['Mystery Custom Lift'] = [
    badSet(20, 10, { exerciseName: undefined }),
  ];
  // Register no catalogue identity; the unknown fallback is ambiguous.
  const preview = previewVolumeRecovery(state, { activeSessionKeys: [] });
  assert.equal(preview.ambiguousSetCount, 1);
  assert.equal(preview.unresolvedAmbiguousCount, 1);
  const ambiguous = preview.workouts[0].sets.find((entry) => entry.lift === 'Mystery Custom Lift');
  assert.equal(ambiguous.confidence, 'ambiguous');
  assert.equal(ambiguous.resolved, false);
  assert.equal(preview.totalAfterKg, 2360, 'unconfirmed ambiguous rows are not applied or guessed');

  const refused = applyVolumeRecovery(state, { activeSessionKeys: [] });
  assert.equal(refused.ok, false);
  assert.equal(refused.reason, 'ambiguous-conventions-unconfirmed');
  assert.equal(refused.missing.length, 1);
  assert.equal(calculateSet(state.weeks['1'].lifts.mon['Mystery Custom Lift'][0]).volumeKg, 0, 'nothing applied without confirmation');

  assert.ok(VOLUME_RECOVERY_CONVENTIONS.some((entry) => entry.id === 'pair-per-hand'));
  const choices = { [ambiguous.key]: 'pair-per-hand' };
  const confirmedPreview = previewVolumeRecovery(state, { activeSessionKeys: [], choices });
  assert.equal(confirmedPreview.unresolvedAmbiguousCount, 0);
  assert.equal(confirmedPreview.totalAfterKg, 2360 + 400, '20 per implement × 2 × 10 = 400');

  const applied = applyVolumeRecovery(state, { activeSessionKeys: [], choices });
  assert.equal(applied.ok, true);
  assert.equal(applied.changedSetCount, 7);
  assert.equal(calculateSet(state.weeks['1'].lifts.mon['Mystery Custom Lift'][0]).volumeKg, 400);
  assert.equal(dayVolume(state.weeks['1'].lifts.mon), 2760);
  const rollback = rollbackVolumeRecovery(state, applied.backup);
  assert.equal(rollback.restoredSetCount, 7);
  assert.equal(calculateSet(state.weeks['1'].lifts.mon['Mystery Custom Lift'][0]).volumeKg, 0);
});

test('existing user conventions are preserved and used consistently; invalid snapshots are ignored; active sessions are skipped', () => {
  const state = syntheticState();
  state.settings.exercisePrefs['id:og_2500'] = {
    loadModel: { implementsMovedPerRep: 1, weightEntry: 'combined', laterality: 'bilateral', repEntryDefault: 'standard' },
  };
  const prefsBefore = structuredClone(state.settings.exercisePrefs);
  const preview = previewVolumeRecovery(state, { activeSessionKeys: [] });
  const rearFly = preview.workouts[0].sets.find((entry) => entry.lift === 'Dumbbell Incline Rear Fly');
  assert.equal(rearFly.source, 'user-convention');
  assert.equal(rearFly.newVolumeKg, 75, 'user combined 5 kg × 15 = 75 per set');
  assert.equal(preview.totalAfterKg, 740 + 150 + 720 + 600);

  // Invalid/corrupt snapshots are left alone (not silently guessed/repaired).
  state.weeks['1'].lifts.mon['Odd Row'] = [{
    w: '20', r: '10', c: true, calcVersion: 2, calc: { ...BAD_SNAPSHOT, loadClass: 'bogus' },
  }];
  // Current active session key excludes that day even if unflagged.
  state.weeks['1'].sessionStatus.mon = 'in_progress';
  const activePreview = previewVolumeRecovery(state, { activeSessionKeys: ['program:activation-test:1:mon'] });
  assert.equal(activePreview.affectedSetCount, 0);
  const applied = applyVolumeRecovery(state, { activeSessionKeys: ['program:activation-test:1:mon'] });
  assert.equal(applied.ok, true);
  assert.equal(applied.changedSetCount, 0);
  assert.deepEqual(state.settings.exercisePrefs, prefsBefore);
});
