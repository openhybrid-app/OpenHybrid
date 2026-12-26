// =============================================================================
// M3.4 / WLC-12 — explicit historical corrections: bounded previews, frozen
// convention snapshots, setup attribution and untouched provenance.
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applySavedWorkoutCorrections, buildSavedWorkoutDraft, previewSavedWorkoutCorrection,
} from '../js/workout/edit-saved.js';
import { addExerciseSetup } from '../js/workout/exercise-setups.js';
import { stampCompletedSet } from '../js/exercises/load-model.js';
import { calculateSet, hasSetCalculation } from '../js/workout/set-calculator.js';

function stateWith(lifts) {
  return {
    currentWeek: '1',
    settings: { weightUnit: 'kg', exercisePrefs: {}, effortTrackingMode: 'off' },
    weeks: {
      '1': {
        sessionId: 'str_hist',
        dates: { mon: '2026-11-16' },
        lifts: { mon: lifts },
        liftOrder: { mon: Object.keys(lifts) },
        liftMeta: { mon: {} },
        notes: { mon: 'Original note' },
        runs: {},
        runSessions: {},
      },
    },
    customPrograms: [],
    exerciseStats: {},
  };
}

test('convention correction preview shows before/after volume and only reseals affected rows', () => {
  const state = stateWith({
    'Bench Press': [
      { w: '100', r: '5', c: true, basis: 'each' },
      { w: '90', r: '6', c: true },
    ],
  });
  const original = JSON.parse(JSON.stringify(state));
  const draft = buildSavedWorkoutDraft(state.weeks['1'], 'mon');
  assert.equal(previewSavedWorkoutCorrection(state, '1', 'mon', draft).material, false);
  assert.deepEqual(state, original, 'building/previewing a draft never mutates stored state');

  const before = calculateSet(state.weeks['1'].lifts.mon['Bench Press'][0]).volumeKg;
  assert.equal(before, 1000, 'legacy basis "each" counts a pair twice');
  draft.conventions['Bench Press'] = 'combined';
  const preview = previewSavedWorkoutCorrection(state, '1', 'mon', draft);
  assert.equal(preview.before.volumeKg, 1000 + 540);
  assert.equal(preview.after.volumeKg, 500 + 540, 'only the corrected row changes meaning');
  assert.equal(preview.material, true);
  assert.equal(preview.conventionChanged, true);
  assert.equal(preview.comparabilityChanged, true);
  assert.deepEqual(state, original, 'preview operates on a detached copy');

  const applied = applySavedWorkoutCorrections(state.weeks['1'], 'mon', draft, state);
  assert.equal(applied.changed, 2, 'every set of the corrected exercise is resealed consistently');
  const corrected = state.weeks['1'].lifts.mon['Bench Press'][0];
  assert.equal(hasSetCalculation(corrected), true);
  assert.equal(corrected.calcVersion, 2);
  assert.equal(corrected.calc.implementsMovedPerRep, 1);
  assert.equal(corrected.calc.weightEntry, 'combined');
  assert.equal(calculateSet(corrected).volumeKg, 500);
  assert.equal(corrected.basis, 'each', 'the original legacy field is kept for provenance');

  // A second draft with keep leaves the now-sealed row untouched.
  const keepDraft = buildSavedWorkoutDraft(state.weeks['1'], 'mon');
  const keepSnapshot = JSON.stringify(state.weeks['1'].lifts.mon['Bench Press']);
  assert.equal(applySavedWorkoutCorrections(state.weeks['1'], 'mon', keepDraft, state).changed, 0);
  assert.equal(JSON.stringify(state.weeks['1'].lifts.mon['Bench Press']), keepSnapshot);
});

test('a per-side-reps correction produces per-leg work, valid snapshot and an eligible per-side estimate', () => {
  const state = stateWith({
    'Bulgarian Split Squat': [{ w: '20', r: '10', c: true }],
  });
  const draft = buildSavedWorkoutDraft(state.weeks['1'], 'mon');
  draft.conventions['Bulgarian Split Squat'] = 'per-side-reps';
  const preview = previewSavedWorkoutCorrection(state, '1', 'mon', draft);
  assert.equal(preview.before.volumeKg, 200);
  assert.equal(preview.after.volumeKg, 800, 'pair per-hand × both sides × per-leg reps');
  applySavedWorkoutCorrections(state.weeks['1'], 'mon', draft, state);
  const set = state.weeks['1'].lifts.mon['Bulgarian Split Squat'][0];
  assert.equal(set.calc.laterality, 'unilateral');
  assert.equal(set.calc.sideStructure, 'paired');
  assert.equal(set.calc.repEntry, 'per-side');
  assert.equal(set.calc.e1rmPolicy, 'per-side-external');
  const calc = calculateSet(set);
  assert.equal(calc.volumeKg, 800);
  assert.equal(calc.e1rm.eligible, true);
});

test('setup attribution corrections set or clear the row stamp and preview flags the change', () => {
  const state = stateWith({ 'Bench Press': [{ w: '100', r: '5', c: true }] });
  const setup = addExerciseSetup(state, 'Bench Press', { name: 'Paused bench' });
  assert.ok(setup);
  const draft = buildSavedWorkoutDraft(state.weeks['1'], 'mon');
  draft.setups['Bench Press'] = setup.id;
  const setPreview = previewSavedWorkoutCorrection(state, '1', 'mon', draft);
  assert.equal(setPreview.setupChanged, true);
  assert.equal(setPreview.material, true);
  applySavedWorkoutCorrections(state.weeks['1'], 'mon', draft, state);
  assert.equal(state.weeks['1'].lifts.mon['Bench Press'][0].setupId, setup.id);

  const clearDraft = buildSavedWorkoutDraft(state.weeks['1'], 'mon');
  clearDraft.setups['Bench Press'] = 'none';
  const clearPreview = previewSavedWorkoutCorrection(state, '1', 'mon', clearDraft);
  assert.equal(clearPreview.setupChanged, true);
  applySavedWorkoutCorrections(state.weeks['1'], 'mon', clearDraft, state);
  assert.equal('setupId' in state.weeks['1'].lifts.mon['Bench Press'][0], false);
});

test('completing a second side in the draft previews partial→full volume without inventing missing side work', () => {
  const state = stateWith({});
  state.settings.exercisePrefs = {};
  const frozen = stampCompletedSet({
    w: '', r: '', c: false, loadModel: { sideLogging: 'independent' },
    sides: { left: { w: '20', r: '10', c: true }, right: { w: '20', r: '10', c: false } },
  }, 'Bulgarian Split Squat', state);
  state.weeks['1'].lifts.mon['Bulgarian Split Squat'] = [frozen];
  state.weeks['1'].liftOrder.mon = ['Bulgarian Split Squat'];
  const unchanged = buildSavedWorkoutDraft(state.weeks['1'], 'mon');
  const baseline = previewSavedWorkoutCorrection(state, '1', 'mon', unchanged);
  assert.equal(baseline.before.volumeKg, 0, 'partial work is excluded from working volume');
  assert.equal(baseline.before.partialVolumeKg, 400, 'completed partial-side work is preserved separately');
  assert.equal(baseline.before.sets, 0, 'a partial-side row is not a full working set');
  assert.equal(baseline.after.sets, 0);
  assert.equal(baseline.material, false);
  assert.equal(baseline.sidesChanged, false, 'opening an independent-sides workout is not a side change');
  assert.equal(baseline.comparabilityChanged, false);

  const draft = buildSavedWorkoutDraft(state.weeks['1'], 'mon');
  draft.lifts['Bulgarian Split Squat'][0].sides.left.w = '22.5';
  const weightPreview = previewSavedWorkoutCorrection(state, '1', 'mon', draft);
  assert.equal(weightPreview.sidesChanged, true, 'editing a side weight is a real side change');
  assert.equal(weightPreview.before.partialVolumeKg, 400);
  assert.equal(weightPreview.after.partialVolumeKg, 450);
  assert.equal(weightPreview.before.volumeKg, 0);
  assert.equal(weightPreview.after.volumeKg, 0);
  draft.lifts['Bulgarian Split Squat'][0].sides.left.w = '20';

  draft.lifts['Bulgarian Split Squat'][0].sides.right.c = true;
  draft.lifts['Bulgarian Split Squat'][0].c = true;
  const preview = previewSavedWorkoutCorrection(state, '1', 'mon', draft);
  assert.equal(preview.before.volumeKg, 0);
  assert.equal(preview.before.partialVolumeKg, 400);
  assert.equal(preview.after.volumeKg, 800);
  assert.equal(preview.after.partialVolumeKg, 0);
  assert.equal(preview.before.sets, 0);
  assert.equal(preview.after.sets, 1);
  assert.equal(preview.material, true);
  assert.equal(preview.sidesChanged, true);
  assert.equal(preview.comparabilityChanged, true);
});

test('notes-only edits do not claim a material training change', () => {
  const state = stateWith({ 'Bench Press': [{ w: '100', r: '5', c: true }] });
  const draft = buildSavedWorkoutDraft(state.weeks['1'], 'mon');
  draft.notes = 'Updated note only';
  const preview = previewSavedWorkoutCorrection(state, '1', 'mon', draft);
  assert.equal(preview.material, false);
  assert.equal(preview.after.volumeKg, preview.before.volumeKg);
});
