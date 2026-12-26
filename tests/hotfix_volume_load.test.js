// @ts-check
// 0.40.1 production hotfix — catalogue loading conventions and the one
// authoritative working-volume accounting contract. Synthetic data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  catalogueLoadModel, exerciseLoadModelForState, stampCompletedSet,
} from '../js/exercises/load-model.js';
import { calculateSet, SET_CALC_VERSION } from '../js/workout/set-calculator.js';
import {
  dayVolume, isValidWorkingSet, setSummary, setVolume,
} from '../js/set-utils.js';
import {
  accountStrengthDay, accountStrengthSet, accountStrengthSets,
} from '../js/workout/volume-accounting.js';
import { buildSessionReview } from '../js/workout/session-review.js';
import { buildSessionRecap } from '../js/session-recap.js';
import { EXERCISES, resolveExercise } from '../js/exercises/catalog.js';
import {
  LOAD_CLASSIFICATION_CATEGORIES, classifyLoadEntry,
} from '../js/exercises/load-classification.js';
import { formatVolume } from '../js/analytics/utils.js';

const emptyState = (extra = {}) => ({
  currentWeek: '1',
  activeProgramId: 'probe',
  settings: {
    sex: 'male', weightUnit: 'kg', distanceUnit: 'km',
    equipment: { barbell: true, dumbbells: true, rack: true },
    exercisePrefs: {}, restOverrides: {},
  },
  weeks: { '1': { dates: { mon: '2026-12-20' }, lifts: { mon: {} }, runs: {}, runSessions: {} } },
  ...extra,
});

function complete(name, fields, state = emptyState()) {
  return stampCompletedSet({ c: true, ...fields }, name, state);
}

test('hotfix owner examples: weighted repetition work is never silently zero', () => {
  const state = emptyState();
  const lateral = complete('Dumbbell Lateral Raise', { w: '8', r: '15' }, state);
  const rearFly = complete('Dumbbell Incline Rear Fly', { w: '5', r: '15' }, state);
  const ezCurl10 = complete('EZ Barbell Curl', { w: '40', r: '10' }, state);
  const ezCurl8 = complete('EZ Barbell Curl', { w: '40', r: '8' }, state);
  const triceps = complete('Dumbbell Lying Triceps Extension', { w: '15', r: '10' }, state);

  assert.equal(resolveExercise('Dumbbell Incline Rear Fly')?.id, 'og_2500');
  assert.equal(resolveExercise('EZ Barbell Curl')?.id, 'og_0447');
  assert.equal(resolveExercise('Dumbbell Lying Triceps Extension')?.id, 'og_0351');

  assert.equal(calculateSet(lateral).volumeKg, 240, '8 kg each × 15 = 240 per set');
  assert.equal(calculateSet(rearFly).volumeKg, 150, '5 kg each × 15 = 150 per set');
  assert.equal(calculateSet(ezCurl10).volumeKg, 400);
  assert.equal(calculateSet(ezCurl8).volumeKg, 320);
  assert.equal(calculateSet(triceps).volumeKg, 300, '15 kg each × 10 = 300 per set');

  const sessionBeforeFixSynthetic = [lateral, lateral, rearFly, rearFly, ezCurl10, ezCurl8, triceps, triceps];
  assert.equal(sessionBeforeFixSynthetic.reduce((sum, set) => sum + setVolume(set), 0), 480 + 300 + 720 + 600);
});

test('reported catalogue defaults are reviewed, deterministic and preserve the exact expected volumes', () => {
  const state = emptyState();
  const rear = catalogueLoadModel('og_2500');
  assert.equal(rear.loadClass, 'external-load');
  assert.equal(rear.implementsMovedPerRep, 2);
  assert.equal(rear.weightEntryDefault, 'per-implement');
  assert.equal(rear.requiresConfirmation, false);

  const ez = catalogueLoadModel('og_0447');
  assert.equal(ez.implementsMovedPerRep, 1);
  assert.equal(ez.weightEntryDefault, 'combined');
  assert.equal(ez.requiresConfirmation, false);

  const tris = catalogueLoadModel('og_0351');
  assert.equal(tris.implementsMovedPerRep, 2);
  assert.equal(tris.weightEntryDefault, 'per-implement');
  assert.equal(tris.requiresConfirmation, false);

  const sets = [
    complete('Dumbbell Incline Rear Fly', { w: '5', r: '15' }, state),
    complete('Dumbbell Incline Rear Fly', { w: '5', r: '15' }, state),
    complete('EZ Barbell Curl', { w: '40', r: '10' }, state),
    complete('EZ Barbell Curl', { w: '40', r: '8' }, state),
    complete('Dumbbell Lying Triceps Extension', { w: '15', r: '10' }, state),
    complete('Dumbbell Lying Triceps Extension', { w: '15', r: '10' }, state),
  ];
  const dayLifts = {
    'Dumbbell Incline Rear Fly': sets.slice(0, 2),
    'EZ Barbell Curl': sets.slice(2, 4),
    'Dumbbell Lying Triceps Extension': sets.slice(4, 6),
  };
  assert.equal(dayVolume(dayLifts), 1620);
  // Owner's reported full workout was 4,680 kg; the three affected exercises
  // add 1,620 kg once their legitimate load conventions are applied.
  assert.equal(4680 + dayVolume(dayLifts), 6300);
});

test('catalogue-wide classification covers all 5,718 entries and fixes every legitimate weighted repetition default', () => {
  assert.equal(EXERCISES.length, 5718);
  const state = emptyState();
  const counts = new Map();
  for (const entry of EXERCISES) {
    const model = catalogueLoadModel(entry.id);
    const classification = classifyLoadEntry(entry, model);
    assert.ok(LOAD_CLASSIFICATION_CATEGORIES.includes(classification.category),
      `${entry.id} ${entry.name}: unknown category ${classification.category}`);
    assert.ok(Array.isArray(classification.tags) && classification.tags.length > 0, entry.id);
    counts.set(classification.category, (counts.get(classification.category) || 0) + 1);

    if (model.loadClass === 'external-load' && model.defaultShape === 'reps') {
      const set = complete(entry.name, { w: '20', r: '10' }, state);
      const calc = calculateSet(set);
      if (model.defaultLoadMode === 'banded') {
        assert.equal(calc.model.loadMode, 'banded', `${entry.id} band defaults to banded, not fabricated weight`);
        assert.equal(calc.volumeKg, 0);
      } else {
        assert.equal(calc.model.loadMode, 'weighted', `${entry.id} weighted default`);
        assert.ok(calc.volumeKg > 0, `${entry.id} ${entry.name} must calculate weighted repetition work`);
      }
    }
  }
  for (const category of [
    'paired-dumbbells-per-implement', 'single-dumbbell', 'unilateral-dumbbell',
    'alternating-repetitions', 'barbell-ezbar-combined', 'cable-machine-stack',
    'plate-loaded-machine', 'kettlebell', 'bodyweight', 'added-weight-bodyweight',
    'assisted-exercise', 'resistance-bands', 'timed-hold', 'loaded-carry',
    'other-supported-equipment',
  ]) {
    assert.ok((counts.get(category) || 0) > 0, `classification category ${category} has entries`);
  }
  const tagCounts = new Map();
  for (const entry of EXERCISES) {
    const classification = classifyLoadEntry(entry, catalogueLoadModel(entry.id));
    for (const tag of classification.tags) tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1);
  }
  assert.ok((tagCounts.get('independent-left-right') || 0) > 100, 'independent L/R capability is classified separately');
});

test('targeted convention rules: pair, single, unilateral, alternating, kettlebell, machines, bands and equipment overrides', () => {
  const state = emptyState();
  const volume = (name, fields = { w: '20', r: '10' }, s = state) => calculateSet(complete(name, fields, s)).volumeKg;

  assert.equal(volume('Dumbbell Incline Rear Fly'), 400, 'pair: 20 per hand × 2 × 10');
  assert.equal(volume('Dumbbell Concentration Curl'), 400, 'unilateral single implement counts both sides');
  assert.equal(volume('Dumbbell Goblet Squat'), 200, 'single implement is never blindly doubled');
  assert.equal(volume('Goblet Squat'), 200);
  assert.equal(volume('Kettlebell Swing'), 200, 'single kettlebell combined load');
  assert.equal(volume('Kettlebell Double Jerk'), 400, 'declared double kettlebell is pair');
  assert.equal(volume('Smith Machine Bench Press'), 200);
  assert.equal(volume('Cable Row'), 200, 'cable stack combined load');
  assert.equal(volume('Lever Chest Press — Plate Loaded'), 200, 'plate-loaded machine combined');
  assert.equal(volume('EZ Barbell Curl'), 200, 'combined EZ bar load');

  // Alternating dumbbell work: one implement moves per rep, per-side reps count both sides once.
  const alt = complete('Dumbbell Alternate Biceps Curl', { w: '20', r: '10' }, state);
  const altCalc = calculateSet(alt);
  assert.equal(altCalc.model.laterality, 'alternating');
  assert.equal(altCalc.model.implementsMovedPerRep, 1);
  assert.equal(altCalc.volumeKg, 400);

  // Explicit user convention and setup override always win for new stamps.
  const custom = emptyState();
  custom.settings.exercisePrefs['id:og_2500'] = { loadModel: { implementsMovedPerRep: 1, weightEntry: 'combined' } };
  assert.equal(volume('Dumbbell Incline Rear Fly', { w: '20', r: '10' }, custom), 200);
  custom.settings.exercisePrefs['id:og_2500'] = { loadModel: null };
  assert.equal(volume('Dumbbell Incline Rear Fly', { w: '20', r: '10' }, custom), 400);
});

test('bodyweight, added weight, assistance, bands, time and distance never fabricate tonnage', () => {
  const state = emptyState();
  const bw = complete('Reverse Crunch', { w: '', r: '12' }, state);
  assert.equal(calculateSet(bw).volumeKg, 0);
  assert.equal(isValidWorkingSet(bw), true);

  const added = complete('Pull-Up', { w: '10', r: '5', loadMode: 'weighted' }, state);
  assert.equal(calculateSet(added).volumeKg, 50, 'only added load counts, never body mass');
  const bodyweightPull = complete('Pull-Up', { w: '', r: '8', loadMode: 'bodyweight' }, state);
  assert.equal(calculateSet(bodyweightPull).volumeKg, 0);

  const assisted = complete('Assisted Dip', { w: '', r: '8', loadMode: 'assisted', assistKg: '20' }, state);
  assert.equal(calculateSet(assisted).volumeKg, 0, 'assistance is never tonnage');

  const band = complete('Band Triceps Pushdown', { w: '20', r: '12' }, state);
  const bandCalc = calculateSet(band);
  assert.equal(bandCalc.model.loadMode, 'banded');
  assert.equal(bandCalc.volumeKg, 0);
  assert.ok(bandCalc.bandVolumeKg > 0, 'band resistance is tracked separately, not as external tonnage');

  const hold = complete('Dumbbell Goblet Wall Sit', { w: '20', sec: '45', mode: 'time' }, state);
  assert.equal(calculateSet(hold).shape, 'time');
  assert.equal(calculateSet(hold).volumeKg, 0, 'timed holds never invent repetition tonnage');
  const carry = complete('Farmer Carry', { w: '30', dist: '40', mode: 'distance' }, state);
  assert.equal(calculateSet(carry).shape, 'distance');
  assert.equal(calculateSet(carry).volumeKg, 0, 'carries are distance work, not rep tonnage');
  assert.equal(setSummary(carry).includes('40m'), true);
});

test('explicit loadModel fields survive stamping: per-set convention overrides are respected', () => {
  const state = emptyState();
  const total = complete('Dumbbell Incline Rear Fly', { w: '40', r: '10', loadModel: { weightEntry: 'combined' } }, state);
  assert.equal(calculateSet(total).volumeKg, 400, '40 total × 10, not doubled');
  const single = complete('Dumbbell Incline Rear Fly', { w: '20', r: '10', loadModel: { implementsMovedPerRep: 1, weightEntry: 'combined' } }, state);
  assert.equal(calculateSet(single).volumeKg, 200);
  assert.equal(setVolume(single), 200);
  assert.equal(single.calcVersion, SET_CALC_VERSION);
});

test('working volume and partial-side work are separate, consistent across day, review, active and recap', () => {
  const state = emptyState();
  const partial = {
    ...complete('Bulgarian Split Squat', { w: '', r: '', loadModel: { sideLogging: 'independent' } }, state),
    c: false,
    sides: {
      left: { w: '20', r: '10', c: true },
      right: { w: '20', r: '10', c: false },
    },
  };
  const working = complete('Bench Press', { w: '100', r: '5' }, state);
  const warmup = complete('Bench Press', { w: '60', r: '8', type: 'W' }, state);
  const dayLifts = { 'Bulgarian Split Squat': [partial], 'Bench Press': [warmup, working] };
  state.weeks['1'].lifts.mon = dayLifts;

  // Partial-side work is actual completed work, but it is NOT a working set and
  // is NOT mixed into working volume (Advanced Programming accounting contract).
  const partialAccount = accountStrengthSet(partial);
  assert.equal(partialAccount.kind, 'partial');
  assert.equal(partialAccount.working, false);
  assert.equal(partialAccount.workingVolumeKg, 0);
  assert.equal(partialAccount.partialVolumeKg, 400);
  const workingAccount = accountStrengthSet(working);
  assert.equal(workingAccount.working, true);
  assert.equal(workingAccount.workingVolumeKg, 500);
  const warmupAccount = accountStrengthSet(warmup);
  assert.equal(warmupAccount.kind, 'warmup');
  assert.equal(warmupAccount.workingVolumeKg, 0);

  const day = accountStrengthDay(dayLifts);
  assert.equal(day.workingVolumeKg, 500);
  assert.equal(day.partialVolumeKg, 400);
  assert.equal(day.workingSets, 1);
  assert.equal(day.partialSets, 1);
  assert.equal(day.warmupSets, 1);
  assert.equal(accountStrengthSets([partial, working, warmup]).workingVolumeKg, 500);
  assert.equal(dayVolume(dayLifts), 500, 'dayVolume is working volume only');
  assert.equal(isValidWorkingSet(partial), false);
  assert.equal(setVolume(partial), 400, 'the set row still reports its completed-side work');

  const review = buildSessionReview(state, { weekKey: '1', day: 'mon' });
  assert.equal(review.volume, 500, 'session review matches dayVolume working volume');
  assert.equal(review.workingSets, 1);
  const recap = buildSessionRecap(state, '1', 'mon');
  assert.equal(recap.tonnage, 500, 'recap working volume matches day/review');
  assert.equal(recap.partialTonnage, 400, 'recap preserves partial-side work separately');
  assert.equal(recap.workingSets, 1);
  const partialLift = recap.lifts.find((lift) => lift.name === 'Bulgarian Split Squat');
  assert.ok(partialLift, 'partial lift remains visible in the breakdown');
  assert.equal(partialLift.volume, 0);
  assert.equal(partialLift.partialVolume, 400);
});

test('legacy rows retain exact 0.40 arithmetic; canonical presentation rounds only at display', () => {
  const legacyEach = { w: '20', r: '10', c: true, basis: 'each' };
  assert.equal(setVolume(legacyEach), 400, 'legacy historical rows are not reinterpreted');
  assert.equal(dayVolume({ Row: [legacyEach] }), 400);
  const fractional = complete('Ez Barbell Curl', { w: '12.5', r: '3' }, emptyState());
  assert.equal(calculateSet(fractional).volumeKg, 37.5, 'canonical kg precision retained internally');
  assert.equal(formatVolume(37.5, 'kg'), '38 kg');
});

test('required volume arithmetic matrix: 105 kg sets, 30 kg dumbbells, drop rows, warm-ups and completed sides', () => {
  const state = emptyState();
  const bench = [5, 5, 4, 4].map((reps) => complete('Bench Press', { w: '105', r: String(reps) }, state));
  assert.equal(accountStrengthSets(bench).workingVolumeKg, 1890, '105 × (5+5+4+4) = 1,890 kg');

  const dumbbell = complete('Dumbbell Incline Rear Fly', { w: '30', r: '10' }, state);
  assert.equal(calculateSet(dumbbell).volumeKg, 600, '30 kg each × 2 implements × 10 = 600 kg');

  const warmup = complete('Bench Press', { w: '60', r: '8', type: 'W' }, state);
  const drop = complete('Bench Press', { w: '80', r: '10', type: 'D' }, state);
  const normal = complete('Bench Press', { w: '105', r: '5' }, state);
  const mixed = accountStrengthDay({ 'Bench Press': [warmup, normal, drop] });
  assert.equal(mixed.workingVolumeKg, 525 + 800, 'working loads sum; drop row is a separate logged load; warm-up excluded');
  assert.equal(mixed.workingSets, 2);

  // Completed independent sides count both sides once as one working set.
  const both = {
    ...complete('Bulgarian Split Squat', { w: '', r: '', loadModel: { sideLogging: 'independent' } }, state),
    c: true,
    sides: {
      left: { w: '20', r: '10', c: true },
      right: { w: '20', r: '8', c: true },
    },
  };
  const bothAccount = accountStrengthSet(both);
  assert.equal(bothAccount.working, true);
  assert.equal(bothAccount.workingSet, 1);
  assert.equal(bothAccount.workingVolumeKg, 400 + 320, 'left 20 × 2 implements × 10 + right 20 × 2 implements × 8');
  assert.equal(bothAccount.partialVolumeKg, 0);
});

test('swapped-out exercises are excluded from finish/review scope while day totals use stored history', () => {
  const state = emptyState();
  state.weeks['1'].lifts.mon = {
    'Bench Press': [complete('Bench Press', { w: '100', r: '5' }, state)],
    'Old Swapped Lift': [complete('Dumbbell Incline Rear Fly', { w: '5', r: '15' }, state)],
  };
  const scopedReview = buildSessionReview(state, { weekKey: '1', day: 'mon', liftNames: ['Bench Press'] });
  assert.equal(scopedReview.volume, 500, 'review honours the active session exercise scope');
  assert.equal(scopedReview.exercisesWorked, 1);
  const allReview = buildSessionReview(state, { weekKey: '1', day: 'mon' });
  assert.equal(allReview.volume, 650, 'without a scope the day contains both stored lifts');
  assert.equal(dayVolume(state.weeks['1'].lifts.mon), 650);
});

test('catalogue classification stats and old-defect coverage are deterministic', () => {
  let oldGeneratedExternalReps = 0;
  let newWeightedZero = 0;
  for (const entry of EXERCISES) {
    const model = catalogueLoadModel(entry.id);
    const equipment = Array.isArray(entry.equipment) ? entry.equipment : [];
    const bodyweight = entry.bodyweight === true || equipment.includes('bodyweight');
    if (model.modelSource === 'catalogue-rule' && !bodyweight && entry.movement !== 'carry') oldGeneratedExternalReps += 1;
    if (model.loadClass === 'external-load' && model.defaultShape === 'reps' && model.defaultLoadMode !== 'banded') {
      const calc = calculateSet(complete(entry.name, { w: '20', r: '10' }, emptyState()));
      if (!(calc.volumeKg > 0)) newWeightedZero += 1;
    }
  }
  // The original hotfix audit identified 3,025 legacy imported external
  // repetition entries once requiring confirmation; 0.41.0 reclassifies three
  // support-equipment bodyweight rows as bodyweight-only rather than imported
  // external load, leaving 3,022 external repetition rule rows and 0 zero.
  assert.equal(oldGeneratedExternalReps, 3022, 'legacy zero-snapshot external repetition entries');
  assert.equal(newWeightedZero, 0);
});
