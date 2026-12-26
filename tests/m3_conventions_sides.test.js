// =============================================================================
// M3.1 / M3.2 / M3.8 — loading conventions, setup overrides, independent sides
// and the deterministic expected-value matrix.
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import { exerciseLoadModelForState, stampCompletedSet } from '../js/exercises/load-model.js';
import { calculateSet, hasSetCalculation, hasPerformedIndependentSide } from '../js/workout/set-calculator.js';
import {
  exerciseConventionExplanation, getExerciseConvention, resetExerciseConvention, setExerciseConvention,
} from '../js/workout/exercise-config.js';
import {
  coherentConventionDraft, conventionCardSummary, conventionExplanation, conventionLabelsForModel,
  conventionModelView, normalizeConventionPrefs,
} from '../js/workout/convention-summary.js';
import {
  addExerciseSetup, normalizeExerciseSetup, normalizeSetupLoadModel, setActiveExerciseSetup,
  stampSetExerciseSetup,
} from '../js/workout/exercise-setups.js';
import { loadModelForExercise } from '../js/workout/load-mode.js';
import { exerciseConfigKey } from '../js/workout/exercise-prefs.js';
import { sanitizeImportedStateDetailed } from '../js/state/import-validate.js';
import {
  anySideCompleted, bothSidesCompleted, canUseIndependentSides, cloneSide, completedSideCount,
  describeSides, hasSideEvidence, isIndependentSet, seedSidesForIndependent,
} from '../js/workout/independent-sides.js';
import { isValidWorkingSet, setSummary, setVolume } from '../js/set-utils.js';
import { buildSessionRecap } from '../js/session-recap.js';
import { buildShareStudioModel, formatShareSet, shareSetSnapshot } from '../js/share/studio-model.js';
import { defaultShareStudioPrefs } from '../js/share/studio-prefs.js';
import { setWorkoutContext } from '../js/workout/context.js';
import { setSetEffort, setSetSideLogging, toggleSetFailure } from '../js/workout/set-mutations.js';

function baseState() {
  return {
    currentWeek: '1',
    activeProgramId: 'hybrid_engine',
    settings: {
      sex: 'male',
      weightUnit: 'kg',
      distanceUnit: 'km',
      equipment: { barbell: true, dumbbells: true, rack: true },
      effortTrackingMode: 'off',
      restTiers: { warmup: 45, compound: 180, accessory: 120, isolation: 90 },
      restOverrides: {},
      bandWeights: { L: 10, M: 20, H: 30 },
    },
    weeks: {
      '1': {
        dates: { mon: '2026-11-16' },
        lifts: { mon: {} },
        liftOrder: { mon: [] },
        liftMeta: { mon: {} },
        notes: { mon: '' },
        runs: {},
        runSessions: {},
      },
    },
    bodyWeightLog: [{ date: '2026-11-16', weight: 80 }],
  };
}

test('convention preferences store coherent fields, explain plain-language examples and freeze completed sets', () => {
  const state = baseState();
  assert.equal(canUseIndependentSides(loadModelForExercise('Dumbbell Bench Press', state)), false);
  assert.equal(canUseIndependentSides(loadModelForExercise('Bulgarian Split Squat', state)), true);
  assert.equal(canUseIndependentSides(loadModelForExercise('Suitcase Carry', state)), false);

  // Combined pair weight: 20 means both dumbbells total, so volume is 20 × 10 = 200.
  const saved = setExerciseConvention(state, 'Dumbbell Bench Press', {
    implementsMovedPerRep: 2,
    weightEntry: 'combined',
    laterality: 'bilateral',
    repEntry: 'standard',
  });
  assert.equal(saved.repEntry, 'standard', 'bilateral reps stay standard, keeping the snapshot valid');
  const model = loadModelForExercise('Dumbbell Bench Press', state);
  assert.equal(model.implementsMovedPerRep, 2);
  assert.equal(model.weightEntryDefault, 'combined');
  assert.equal(model.repEntryDefault, 'standard');
  assert.deepEqual(conventionLabelsForModel(model, 'kg'), {
    weight: 'kg total', reps: 'Reps', weightSuffix: ' total', repsSuffix: '', sides: null,
  });
  assert.match(conventionCardSummary('Dumbbell Bench Press', model, 'kg'), /kg total/);
  const explanation = conventionExplanation('Dumbbell Bench Press', model, 'kg');
  assert.match(explanation, /combined weight/i);
  assert.match(explanation, /not doubled again/i);

  const combinedSet = stampCompletedSet({ w: '20', r: '10', c: true }, 'Dumbbell Bench Press', state);
  assert.equal(hasSetCalculation(combinedSet), true);
  assert.equal(calculateSet(combinedSet).volumeKg, 200);
  assert.equal(calculateSet(combinedSet).model.weightEntry, 'combined');

  // Changing the preference later never rewrites the frozen snapshot.
  const perHand = setExerciseConvention(state, 'Dumbbell Bench Press', {
    implementsMovedPerRep: 2, weightEntry: 'per-implement',
  });
  assert.equal(perHand.weightEntry, 'per-implement');
  assert.equal(calculateSet(combinedSet).volumeKg, 200, 'historical row keeps its frozen total meaning');
  assert.equal(calculateSet(stampCompletedSet(combinedSet, 'Dumbbell Bench Press', state)).volumeKg, 200,
    'already stamped rows are never restamped');
  const freshSet = stampCompletedSet({ w: '20', r: '10', c: true }, 'Dumbbell Bench Press', state);
  assert.equal(calculateSet(freshSet).volumeKg, 400, 'new sets use 20 per hand × 2 implements × 10 reps');
  assert.match(exerciseConventionExplanation(state, 'Dumbbell Bench Press', 'kg'), /per dumbbell|one implement/i);
  assert.equal(getExerciseConvention(state, 'Dumbbell Bench Press').weightEntry, 'per-implement');

  // Reset returns to catalogue defaults without touching completed history.
  resetExerciseConvention(state, 'Dumbbell Bench Press');
  assert.equal(state.settings.exercisePrefs[exerciseConfigKey('Dumbbell Bench Press')]?.loadModel, undefined);
  assert.equal(calculateSet(combinedSet).volumeKg, 200);
  assert.equal(calculateSet(freshSet).volumeKg, 400);
});

test('per-side reps, independent sides and partial work follow the canonical calculator', () => {
  const state = baseState();
  setExerciseConvention(state, 'Bulgarian Split Squat', {
    laterality: 'unilateral', sideStructure: 'paired', repEntry: 'per-side',
    sideLogging: 'independent', implementsMovedPerRep: 2, weightEntry: 'per-implement', sideUnit: 'leg',
  });
  const model = loadModelForExercise('Bulgarian Split Squat', state);
  assert.equal(model.sideLogging, 'independent');
  assert.match(conventionExplanation('Bulgarian Split Squat', model, 'kg'), /left and right|each side/i);

  const partialSet = stampCompletedSet({
    w: '', r: '', c: false, loadModel: { sideLogging: 'independent' },
    sides: {
      left: { w: '20', r: '10', c: true, rir: 2 },
      right: { w: '20', r: '10', c: false },
    },
  }, 'Bulgarian Split Squat', state);
  assert.equal(hasPerformedIndependentSide(partialSet), true);
  assert.equal(hasSetCalculation(partialSet), true);
  assert.equal(isValidWorkingSet(partialSet), false, 'a one-sided set is not a full working set');
  const partialCalc = calculateSet(partialSet);
  assert.equal(partialCalc.partial, true);
  assert.equal(partialCalc.completedSides, 1);
  assert.equal(partialCalc.workingSets, 0);
  assert.equal(partialCalc.volumeKg, 400, 'left 20 per hand × 2 implements × 10 reps only');
  assert.equal(setVolume(partialSet), 400);
  assert.match(setSummary(partialSet), /^L .*× 10.* · R — · partial$/);

  const completeSet = {
    ...partialSet,
    c: true,
    sides: { left: { ...partialSet.sides.left }, right: { w: '25', r: '8', c: true } },
  };
  const bothCalc = calculateSet(completeSet);
  assert.equal(bothCalc.partial, false);
  assert.equal(bothCalc.workingSets, 1);
  assert.equal(bothCalc.volumeKg, 400 + 400, 'right 25 × 2 × 8 = 400');
  assert.equal(bothCalc.e1rm.eligible, false, 'unequal sides do not invent an Epley estimate');
  assert.match(setSummary(completeSet), /^L .* · R /);

  // Side helpers are pure and never invent values.
  assert.equal(isIndependentSet(partialSet), true);
  assert.equal(isIndependentSet({ c: true, w: '20', r: '8' }), false);
  assert.equal(hasSideEvidence(partialSet), true);
  assert.equal(hasSideEvidence({ sides: { left: {} } }), false);
  assert.equal(completedSideCount(partialSet), 1);
  assert.equal(completedSideCount(completeSet), 2);
  assert.equal(bothSidesCompleted(partialSet), false);
  assert.equal(bothSidesCompleted(completeSet), true);
  assert.equal(anySideCompleted(partialSet), true);
  const seeded = seedSidesForIndependent({ w: '15', r: '8', c: true, sides: { left: { w: '15', r: '8', c: true } } });
  assert.deepEqual(seeded.left, { w: '15', r: '8', c: true });
  assert.deepEqual(seeded.right, { w: '15', r: '8', c: true });
  assert.deepEqual(cloneSide({ w: '15', r: '8', c: true, rir: 2, jank: true }), { w: '15', r: '8', c: true, rir: 2 });
  assert.equal(describeSides(completeSet).length, 2);
});

test('bodyweight, assisted, banded and setup-overridden conventions keep expected values', () => {
  const state = baseState();
  setExerciseConvention(state, 'Pull-Up', { loadClass: 'assisted-bodyweight', supportsAssistance: true });
  const assisted = stampCompletedSet({ w: '', r: '8', c: true, loadMode: 'assisted', assistKg: '20' }, 'Pull-Up', state);
  assert.equal(calculateSet(assisted).volumeKg, 0, 'assistance never adds tonnage');
  assert.equal(calculateSet(assisted).model.loadMode, 'assisted');
  assert.match(conventionExplanation('Pull-Up', loadModelForExercise('Pull-Up', state), 'kg'), /Assistance is recorded/i);

  setExerciseConvention(state, 'Push-Up', { loadClass: 'weighted-bodyweight', optionalAddedResistance: true });
  const added = stampCompletedSet({ w: '10', r: '12', c: true, loadMode: 'weighted' }, 'Push-Up', state);
  assert.equal(calculateSet(added).volumeKg, 120, 'only added load counts, never body mass');
  const bodyweightOnly = stampCompletedSet({ w: '', r: '12', c: true, loadMode: 'bodyweight' }, 'Push-Up', state);
  assert.equal(calculateSet(bodyweightOnly).volumeKg, 0);

  setExerciseConvention(state, 'Dumbbell Bench Press', {
    implementsMovedPerRep: 2, weightEntry: 'combined', laterality: 'bilateral',
  });
  setActiveExerciseSetup(state, 'Dumbbell Bench Press', null);
  const setup = addExerciseSetup(state, 'Dumbbell Bench Press', {
    name: 'Home 15s',
    loadModel: { implementsMovedPerRep: 2, weightEntry: 'per-implement' },
  });
  assert.ok(setup);
  assert.equal(stampSetExerciseSetup({ c: true }, 'Dumbbell Bench Press', state).setupId, setup.id);
  const setupModel = exerciseLoadModelForState('Dumbbell Bench Press', state);
  assert.equal(setupModel.implementsMovedPerRep, 2);
  assert.equal(setupModel.weightEntryDefault, 'per-implement');
  const setupSet = stampSetExerciseSetup(stampCompletedSet({ w: '15', r: '10', c: true }, 'Dumbbell Bench Press', state), 'Dumbbell Bench Press', state);
  assert.equal(calculateSet(setupSet).volumeKg, 300);
  assert.equal(calculateSet(setupSet).model.weightEntry, 'per-implement');

  // Switching away from the setup keeps the frozen set untouched and uses the exercise default.
  setActiveExerciseSetup(state, 'Dumbbell Bench Press', null);
  assert.equal(calculateSet(setupSet).volumeKg, 300);
  const plainSet = stampCompletedSet({ w: '30', r: '10', c: true }, 'Dumbbell Bench Press', state);
  assert.equal(calculateSet(plainSet).volumeKg, 300, 'combined 30 total × 10');
  assert.equal(calculateSet(plainSet).model.weightEntry, 'combined');

  assert.deepEqual(normalizeSetupLoadModel({ weightEntry: 'per-implement', laterality: 'bogus' }), { weightEntry: 'per-implement' });
  assert.equal(normalizeExerciseSetup({ id: 'exs_good', name: 'Home', loadModel: { weightEntry: 'per-implement' } }).loadModel.weightEntry, 'per-implement');

  // Coherent draft normalizer drops unknown/coerces impossible combinations.
  const draft = coherentConventionDraft({ loadClass: 'bodyweight-only', laterality: 'bilateral' }, { weightEntry: 'per-implement', bogus: true });
  assert.equal(draft.loadClass, 'bodyweight-only');
  assert.equal(draft.implementsMovedPerRep, 0);
  assert.equal(draft.repEntry, 'standard');
  assert.equal(draft.weightEntry, 'combined');
  assert.equal('bogus' in draft, false);
  assert.deepEqual(normalizeConventionPrefs({ weightEntry: 'nope', laterality: 'unilateral' }), { laterality: 'unilateral' });
  assert.equal(conventionModelView({}).sideLogging, 'paired');
});

test('independent side work reaches History recap and Share Studio without double counting', () => {
  const state = baseState();
  setExerciseConvention(state, 'Bulgarian Split Squat', {
    laterality: 'unilateral', sideStructure: 'paired', repEntry: 'per-side',
    sideLogging: 'independent', implementsMovedPerRep: 2, weightEntry: 'per-implement', sideUnit: 'leg',
  });
  const bothDone = stampCompletedSet({
    w: '', r: '', c: true, loadModel: { sideLogging: 'independent' },
    sides: {
      left: { w: '20', r: '10', c: true },
      right: { w: '20', r: '10', c: true },
    },
  }, 'Bulgarian Split Squat', state);
  const partial = stampCompletedSet({
    w: '', r: '', c: false, loadModel: { sideLogging: 'independent' },
    sides: {
      left: { w: '20', r: '10', c: true },
      right: { w: '20', r: '10', c: false },
    },
  }, 'Bulgarian Split Squat', state);
  state.weeks['1'].lifts.mon['Bulgarian Split Squat'] = [bothDone, partial];
  state.weeks['1'].liftOrder.mon = ['Bulgarian Split Squat'];

  const recap = buildSessionRecap(state, '1', 'mon');
  assert.equal(recap.tonnage, 800, 'working volume is the full pair only; partial side work is separate');
  assert.equal(recap.partialTonnage, 400, 'completed partial side work is preserved separately');
  assert.equal(recap.workingSets, 1, 'only the completed pair counts as a working set');
  assert.equal(recap.lifts.length, 1);
  assert.equal(recap.lifts[0].name, 'Bulgarian Split Squat');
  assert.equal(recap.lifts[0].volume, 800);
  assert.equal(recap.lifts[0].partialVolume, 400);
  assert.equal(recap.lifts[0].setList.length, 2, 'partial side work stays visible in Breakdown');
  assert.equal(recap.lifts[0].setList[1].partial, true);
  assert.deepEqual(recap.lifts[0].setList[0].sides.left, { w: '20', r: '10', c: true });

  const snapshot = shareSetSnapshot(bothDone);
  assert.equal(snapshot.sides.left.c, true);
  assert.equal(snapshot.calc.sideLogging, 'independent');
  assert.equal(formatShareSet(shareSetSnapshot(bothDone), 'kg', 'km', 'Bulgarian Split Squat'),
    'L 20 kg each × 10 · R 20 kg each × 10');
  assert.equal(formatShareSet(shareSetSnapshot(partial), 'kg', 'km', 'Bulgarian Split Squat'),
    'L 20 kg each × 10', 'a partial set shares only the side actually completed');
  const share = buildShareStudioModel(recap, defaultShareStudioPrefs(), { title: 'Legs' });
  assert.ok(share);
  assert.match(share.lifts[0].details[0], /L 20 kg each × 10 · R 20 kg each × 10/);
});

test('side effort and failure writes roll back when persistence fails', async () => {
  const state = baseState();
  let saveOk = true;
  const previousDocument = globalThis.document;
  globalThis.document = { querySelector: () => null, getElementById: () => null, addEventListener: () => {} };
  setWorkoutContext(() => state, () => 'mon', () => ['mon'], async () => saveOk, () => {}, () => {});
  try {
    setExerciseConvention(state, 'Bulgarian Split Squat', {
      laterality: 'unilateral', sideStructure: 'paired', repEntry: 'per-side',
      sideLogging: 'independent', implementsMovedPerRep: 2, weightEntry: 'per-implement', sideUnit: 'leg',
    });
    state.weeks['1'].lifts.mon['Bulgarian Split Squat'] = [{
      w: '', r: '', c: false,
      sides: { left: { w: '20', r: '10', c: true }, right: { w: '20', r: '10', c: false } },
    }];
    const current = () => state.weeks['1'].lifts.mon['Bulgarian Split Squat'][0];
    const ok = await setSetEffort('Bulgarian Split Squat', 0, 2, { side: 'left' });
    assert.equal(ok.ok, true);
    assert.equal(current().sides.left.rir, 2);
    assert.equal(current().sides.left.rpe, 8);
    assert.equal(current().rir, undefined, 'side effort never stamps the parent row');

    const second = await setSetEffort('Bulgarian Split Squat', 0, 1, { side: 'left' });
    assert.equal(second.ok, true);
    saveOk = false;
    const failedWrite = await setSetEffort('Bulgarian Split Squat', 0, 3, { side: 'left' });
    assert.equal(failedWrite.ok, false);
    assert.equal(failedWrite.reason, 'storage');
    assert.equal(current().sides.left.rir, 1, 'failed write restores the prior side effort');

    saveOk = true;
    assert.equal(await toggleSetFailure('Bulgarian Split Squat', 0, { side: 'right' }), true);
    assert.equal(current().sides.right.failure, true);
    assert.equal(current().failure, undefined);
    saveOk = false;
    assert.equal(await setSetSideLogging('Bulgarian Split Squat', 0, 'paired'), false,
      'paired collapse is refused while side evidence exists');
    saveOk = true;
    assert.equal(await setSetSideLogging('Dumbbell Bench Press', 0, 'independent'), false);
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
});

test('side logging toggles only for paired unilateral exercises and seals callable snapshots', async () => {
  const state = baseState();
  let saveOk = true;
  const previousDocument = globalThis.document;
  globalThis.document = { querySelector: () => null, getElementById: () => null, addEventListener: () => {} };
  setWorkoutContext(() => state, () => 'mon', () => ['mon'], async () => saveOk, () => {}, () => {});
  try {
    state.weeks['1'].lifts.mon['Bulgarian Split Squat'] = [{ w: '', r: '', c: false }, { w: '20', r: '8', c: false }];
    state.weeks['1'].lifts.mon['Dumbbell Bench Press'] = [{ w: '20', r: '8', c: false }];
    assert.equal(await setSetSideLogging('Bulgarian Split Squat', 0, 'independent'), true);
    assert.equal(await setSetSideLogging('Bulgarian Split Squat', 0, 'paired'), true,
      'a blank row with no side evidence can collapse back');
    assert.equal(state.weeks['1'].lifts.mon['Bulgarian Split Squat'][0].sides, undefined);
    assert.equal(await setSetSideLogging('Bulgarian Split Squat', 1, 'independent'), true);
    const set = state.weeks['1'].lifts.mon['Bulgarian Split Squat'][1];
    assert.equal(set.sides.left.r, '8');
    assert.equal(set.sides.right.r, '8');
    assert.equal(set.c, false, 'seeding does not complete uncompleted sides');
    assert.equal(set.loadModel.sideLogging, 'independent');
    assert.equal(await setSetSideLogging('Bulgarian Split Squat', 1, 'paired'), false,
      'rows with seeded/entered side values keep them until cleared');
    assert.equal(await setSetSideLogging('Dumbbell Bench Press', 0, 'independent'), false,
      'bilateral exercises never offer independent sides');
    assert.equal(state.weeks['1'].lifts.mon['Dumbbell Bench Press'][0].sides, undefined);

    state.weeks['1'].lifts.mon['Bulgarian Split Squat'] = [{ w: '20', r: '8', c: true }];
    assert.equal(await setSetSideLogging('Bulgarian Split Squat', 0, 'independent'), true);
    const completed = state.weeks['1'].lifts.mon['Bulgarian Split Squat'][0];
    assert.equal(completed.c, true);
    assert.equal(calculateSet(completed).workingSets, 1);
    assert.equal(calculateSet(completed).volumeKg, 640, '20 per hand × 2 implements × 8 reps × 2 sides');
    assert.equal(saveOk, true);
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
});


test('catalogue-rule entries calculate legitimate work immediately; unknown exercises keep a conservative editable override and preferences round-trip through backup sanitization', () => {
  const state = baseState();
  const metadataName = 'Press Under';
  const ruled = loadModelForExercise(metadataName, state);
  assert.equal(ruled.modelSource, 'catalogue-rule');
  assert.equal(ruled.requiresConfirmation, false);
  const worked = stampCompletedSet({ w: '100', r: '5', c: true }, metadataName, state);
  assert.equal(calculateSet(worked).volumeKg, 500, 'legitimate weighted repetition work is never silently zero');

  setExerciseConvention(state, metadataName, {
    implementsMovedPerRep: 1, weightEntry: 'combined', laterality: 'bilateral',
  });
  assert.equal(loadModelForExercise(metadataName, state).requiresConfirmation, false);
  const confirmed = stampCompletedSet({ w: '100', r: '5', c: true }, metadataName, state);
  assert.equal(calculateSet(confirmed).volumeKg, 500);
  assert.match(exerciseConventionExplanation(state, metadataName, 'kg'), /Enter the weight shown on the single load/i);

  const unknownName = 'My Custom Lift';
  const unknown = loadModelForExercise(unknownName, state);
  assert.equal(unknown.modelSource, 'generated-default');
  assert.equal(unknown.requiresConfirmation, true, 'uncatalogued exercises still prompt for convention review');
  assert.equal(calculateSet(stampCompletedSet({ w: '40', r: '5', c: true }, unknownName, state)).volumeKg, 200,
    'unconfirmed custom fallback is conservative one-implement combined, never zero');
  setExerciseConvention(state, unknownName, {
    implementsMovedPerRep: 2, weightEntry: 'combined', laterality: 'bilateral',
  });
  const custom = loadModelForExercise(unknownName, state);
  assert.equal(custom.requiresConfirmation, false);
  assert.equal(calculateSet(stampCompletedSet({ w: '40', r: '5', c: true }, unknownName, state)).volumeKg, 200);

  setExerciseConvention(state, 'Dumbbell Bench Press', {
    implementsMovedPerRep: 2, weightEntry: 'per-implement', laterality: 'bilateral',
  });
  const setup = addExerciseSetup(state, 'Dumbbell Bench Press', {
    name: 'Home pair',
    loadModel: { implementsMovedPerRep: 2, weightEntry: 'combined' },
  });
  assert.ok(setup);
  const key = exerciseConfigKey('Dumbbell Bench Press');
  const dirty = JSON.parse(JSON.stringify(state.settings));
  dirty.exercisePrefs[key].loadModel.bogus = 'ignored';
  dirty.exercisePrefs[key].setups[0].loadModel.bogus = 'ignored';
  const sanitized = sanitizeImportedStateDetailed({ schemaVersion: 21, settings: dirty });
  const prefs = sanitized.state.settings.exercisePrefs[key];
  assert.equal(prefs.loadModel.implementsMovedPerRep, 2);
  assert.equal(prefs.loadModel.weightEntry, 'per-implement');
  assert.equal('bogus' in prefs.loadModel, false);
  assert.equal(prefs.setups[0].loadModel.weightEntry, 'combined');
  assert.equal('bogus' in prefs.setups[0].loadModel, false);
  assert.ok(sanitized.dropped.some((entry) => /exercise loading fields/.test(entry.reason)));
});
