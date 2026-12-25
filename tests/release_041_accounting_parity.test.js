// @ts-check
// 0.41.0 Part D — cross-implementation accounting golden parity between the
// production calculation/volume foundation and the isolated Advanced
// Programming M1 set-accounting contract. Synthetic inputs only.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  catalogueLoadModel, stampCompletedSet,
} from '../js/exercises/load-model.js';
import { calculateSet } from '../js/workout/set-calculator.js';
import { recordKindForSet } from '../js/strength/records.js';
import { accountStrengthSet, accountStrengthSets } from '../js/workout/volume-accounting.js';
import {
  accountPerformedSet, accountLegacyPerformedSet, accountPerformedSets,
} from '../docs/design/advanced-programming-0.41/m1/src/progression/set-accounting.js';

const productionState = (extra = {}) => ({
  settings: {
    sex: 'male', weightUnit: 'kg', distanceUnit: 'km',
    equipmentProfiles: [], activeEquipmentProfileId: null,
    exercisePrefs: {},
    ...(extra.settings || {}),
  },
  ...extra,
});

function conventionFromProduction(row) {
  if (!row?.calc) return null;
  const c = row.calc;
  return {
    loadClass: c.loadClass,
    loadMode: c.loadMode,
    implementsMovedPerRep: c.implementsMovedPerRep,
    weightEntry: c.weightEntry,
    weightEntryDefault: c.weightEntry,
    repEntry: c.repEntry,
    repEntryDefault: c.repEntry,
    laterality: c.laterality,
    sideStructure: c.sideStructure,
    sideLogging: c.sideLogging,
    optionalAddedResistance: c.optionalAddedResistance,
    e1rmPolicy: c.e1rmPolicy,
  };
}

function m1InputFromProduction(row, name) {
  const calc = calculateSet(row);
  const conv = conventionFromProduction(row);
  const model = row.calc;
  const loadMode = model?.loadMode || calc.model?.loadMode || (row.basis ? 'weighted' : 'weighted');
  const shape = calc.shape;
  const performed = {
    class: row.type === 'D' ? 'drop' : row.type === 'W' ? 'warmup' : 'working',
    shape,
    completed: calc.completed,
    loadMode,
    loadModel: conv,
    basis: row.basis || 'standard',
  };
  if (shape === 'reps') {
    if (loadMode === 'weighted' || loadMode === 'addedLoad') performed.loadKg = Number(row.w) || 0;
    // Production totalReps already applies the paired per-side rep multiplier;
    // pass that total to M1 so both count identical physical repetitions.
    performed.reps = calc.totalReps || 0;
  } else if (shape === 'time') {
    performed.durationSec = calc.seconds || 0;
  } else {
    performed.distanceM = calc.distanceM || 0;
  }
  if (model?.sideLogging === 'independent' && row.sides) {
    const mapSide = (side) => ({
      completed: side?.c === true,
      reps: Number(side?.r) || 0,
      loadKg: Number(side?.w) || 0,
      durationSec: Number(side?.sec) || 0,
      distanceM: Number(side?.dist) || 0,
    });
    performed.sides = { left: mapSide(row.sides.left), right: mapSide(row.sides.right) };
    delete performed.reps;
    delete performed.loadKg;
  }
  return { performed, calc };
}

function compareEquivalent({ name, fields, expectedVolume, expectedWorkingSets = 1, state = productionState(), checkEligibility = true }) {
  const row = stampCompletedSet({ c: true, ...fields }, name, state);
  const calc = calculateSet(row);
  const prod = accountStrengthSet(row);
  const { performed } = m1InputFromProduction(row, name);
  const m1 = accountPerformedSet(performed);
  const prodSets = accountStrengthSets([row]);
  const m1Sets = accountPerformedSets([performed]);
  assert.equal(prod.workingSet, expectedWorkingSets, `${name}: production workingSet`);
  assert.equal(m1.workingSets, expectedWorkingSets, `${name}: M1 workingSets`);
  assert.equal(prod.workingVolumeKg, expectedVolume, `${name}: production working volume (calc ${calc.volumeKg})`);
  assert.equal(m1.volumeKg, expectedVolume, `${name}: M1 working volume`);
  assert.equal(prodSets.workingVolumeKg, m1Sets.totals.volumeKg, `${name}: aggregate working volume parity`);
  assert.equal(prodSets.workingSets, m1Sets.totals.workingSets, `${name}: aggregate working sets parity`);
  assert.equal(prod.partial, m1.partial, `${name}: partial flag parity`);
  assert.equal(prod.partialVolumeKg, m1.partialVolumeKg, `${name}: partial volume parity`);
  assert.equal(prod.workSeconds, m1.workSeconds, `${name}: timed work parity`);
  assert.equal(prod.distanceM, m1.distanceM, `${name}: distance work parity`);
  if (checkEligibility) {
    const prodKind = recordKindForSet(row, name);
    const prodPr = prodKind != null;
    const prodE1rm = calc.e1rm?.eligible === true;
    assert.equal(m1.prEligible, prodPr, `${name}: PR eligibility parity (${m1.recordKind} vs ${prodKind})`);
    assert.equal(m1.e1rmEligible, prodE1rm, `${name}: e1RM eligibility parity`);
    assert.equal(m1.recordKind, prodKind, `${name}: record kind parity`);
  }
  return { row, calc, prod, m1, performed };
}

test('cross-implementation parity: barbell, EZ bar, paired/combined/single/alternating dumbbells and unilateral work', () => {
  compareEquivalent({ name: 'Barbell Bench Press', fields: { w: '105', r: '5' }, expectedVolume: 525 });
  compareEquivalent({ name: 'EZ Barbell Curl', fields: { w: '40', r: '8' }, expectedVolume: 320 });
  compareEquivalent({ name: 'Dumbbell Incline Rear Fly', fields: { w: '5', r: '15' }, expectedVolume: 150 });
  compareEquivalent({ name: 'Dumbbell Bench Press', fields: { w: '20', r: '10' }, expectedVolume: 400 });
  compareEquivalent({ name: 'Dumbbell Goblet Squat', fields: { w: '20', r: '10' }, expectedVolume: 200 });
  compareEquivalent({ name: 'Dumbbell One Arm Lunge', fields: { w: '20', r: '10' }, expectedVolume: 400 });
  compareEquivalent({ name: 'Dumbbell Single Arm Overhead Lunge', fields: { w: '20', r: '10' }, expectedVolume: 400 });
  compareEquivalent({ name: 'Dumbbell Alternate Biceps Curl', fields: { w: '20', r: '10' }, expectedVolume: 400 });
  compareEquivalent({ name: 'Dumbbell Walking Lunge', fields: { w: '20', r: '10' }, expectedVolume: 800 });
  compareEquivalent({ name: 'Bulgarian Split Squat', fields: { w: '20', r: '10' }, expectedVolume: 800 });
  compareEquivalent({ name: 'Kettlebell Double Jerk', fields: { w: '20', r: '10' }, expectedVolume: 400 });
  compareEquivalent({ name: 'Kettlebell Swing', fields: { w: '20', r: '10' }, expectedVolume: 200 });
  compareEquivalent({ name: 'Cable One Arm Lat Pulldown', fields: { w: '20', r: '10' }, expectedVolume: 400 });
  compareEquivalent({ name: 'Lever Lying Chest Press — Plate Loaded', fields: { w: '20', r: '10' }, expectedVolume: 200 });
});

test('cross-implementation parity: warm-ups, bodyweight, added load, assistance, bands, timed and distance', () => {
  const warmupRow = stampCompletedSet({ c: true, w: '60', r: '8', type: 'W' }, 'Barbell Bench Press', productionState());
  const warmupProd = accountStrengthSet(warmupRow);
  const warmupInput = m1InputFromProduction(warmupRow, 'Barbell Bench Press');
  const warmupM1 = accountPerformedSet(warmupInput.performed);
  assert.equal(warmupProd.workingSet, 0);
  assert.equal(warmupM1.workingSets, 0);
  assert.equal(warmupProd.workingVolumeKg, 0);
  assert.equal(warmupM1.volumeKg, 0);
  assert.equal(warmupProd.warmupVolumeKg, 480, 'raw warm-up work available separately in production');
  assert.equal(warmupM1.volumeKg, 0, 'M1 working volume excludes warm-ups (intentional raw-vs-working difference documented)');

  compareEquivalent({ name: 'Reverse Crunch', fields: { w: '', r: '12' }, expectedVolume: 0 });
  compareEquivalent({ name: 'Weighted Pull-Up', fields: { w: '20', r: '10', loadMode: 'weighted' }, expectedVolume: 200 });
  compareEquivalent({ name: 'Pull-Up', fields: { w: '', r: '8', loadMode: 'bodyweight' }, expectedVolume: 0 });
  compareEquivalent({ name: 'Assisted Pull-Up', fields: { w: '', r: '8', loadMode: 'assisted', assistKg: '20' }, expectedVolume: 0 });
  compareEquivalent({ name: 'Band Triceps Pushdown', fields: { w: '20', r: '10' }, expectedVolume: 0 });
  compareEquivalent({ name: 'Front Plank', fields: { w: '', sec: '45', mode: 'time', loadMode: 'bodyweight' }, expectedVolume: 0 });
  compareEquivalent({ name: 'Farmer Carry', fields: { w: '20', dist: '40', mode: 'distance' }, expectedVolume: 0 });
});

test('cross-implementation parity: independent sides full, partial and unequal + user/setup/frozen overrides', () => {
  const state = productionState();
  const both = stampCompletedSet({
    c: false,
    loadModel: { sideLogging: 'independent' },
    sides: {
      left: { w: '20', r: '8', c: true },
      right: { w: '20', r: '8', c: true },
    },
  }, 'Bulgarian Split Squat', state);
  const calcBoth = calculateSet(both);
  const prodBoth = accountStrengthSet(both);
  const m1Both = accountPerformedSet(m1InputFromProduction(both, 'Bulgarian Split Squat').performed);
  assert.equal(calcBoth.workingSets, 1);
  assert.equal(prodBoth.workingSet, 1);
  assert.equal(prodBoth.workingVolumeKg, 640);
  assert.equal(m1Both.workingSets, 1);
  assert.equal(m1Both.volumeKg, 640);
  assert.equal(m1Both.partialVolumeKg, 0);

  const partial = stampCompletedSet({
    c: false,
    loadModel: { sideLogging: 'independent' },
    sides: {
      left: { w: '20', r: '8', c: true },
      right: { w: '20', r: '4', c: false },
    },
  }, 'Bulgarian Split Squat', state);
  const prodPartial = accountStrengthSet(partial);
  const m1Partial = accountPerformedSet(m1InputFromProduction(partial, 'Bulgarian Split Squat').performed);
  assert.equal(prodPartial.workingSet, 0);
  assert.equal(prodPartial.partial, true);
  assert.equal(prodPartial.workingVolumeKg, 0);
  assert.equal(prodPartial.partialVolumeKg, 320);
  assert.equal(m1Partial.workingSets, 0);
  assert.equal(m1Partial.partial, true);
  assert.equal(m1Partial.volumeKg, 0);
  assert.equal(m1Partial.partialVolumeKg, 320);

  const unequal = stampCompletedSet({
    c: false,
    loadModel: { sideLogging: 'independent' },
    sides: {
      left: { w: '20', r: '8', c: true },
      right: { w: '20', r: '10', c: true },
    },
  }, 'Bulgarian Split Squat', state);
  const prodUnequal = accountStrengthSet(unequal);
  const m1Unequal = accountPerformedSet(m1InputFromProduction(unequal, 'Bulgarian Split Squat').performed);
  assert.equal(prodUnequal.workingVolumeKg, 720);
  assert.equal(m1Unequal.volumeKg, 720);
  assert.equal(prodUnequal.workingSet, 1);
  assert.equal(m1Unequal.workingSets, 1);

  // User convention override changes both implementations identically.
  const overrideState = productionState({ settings: { exercisePrefs: { 'id:og_2500': { loadModel: { implementsMovedPerRep: 1, weightEntry: 'combined' } } } } });
  compareEquivalent({ name: 'Dumbbell Incline Rear Fly', fields: { w: '20', r: '10' }, expectedVolume: 200, state: overrideState });
  compareEquivalent({ name: 'Dumbbell Incline Rear Fly', fields: { w: '5', r: '15' }, expectedVolume: 75, state: overrideState });

  // Setup override is resolved by production and mirrored in the M1 convention.
  const setupState = productionState({
    settings: {
      exercisePrefs: {
        'id:og_2960': {
          activeSetupId: 'setup_pair_combined',
          setups: [{ id: 'setup_pair_combined', name: 'Pair combined entry', loadModel: { implementsMovedPerRep: 2, weightEntry: 'combined' } }],
        },
      },
    },
  });
  const setupRow = stampCompletedSet({ c: true, w: '20', r: '10' }, 'Dumbbell Split Squat', setupState);
  const setupProd = accountStrengthSet(setupRow);
  const setupM1 = accountPerformedSet(m1InputFromProduction(setupRow, 'Dumbbell Split Squat').performed);
  assert.equal(calculateSet(setupRow).model.weightEntry, 'combined');
  assert.equal(setupProd.workingVolumeKg, 400, '20 kg total × 10 per side × 2 sides');
  assert.equal(setupM1.volumeKg, 400);

  // Frozen calculation snapshot is stable after preference changes; both paths
  // see the same frozen convention.
  const frozenRow = stampCompletedSet({ c: true, w: '20', r: '10' }, 'Dumbbell Incline Rear Fly', overrideState);
  const frozenProd = accountStrengthSet(frozenRow);
  assert.equal(frozenProd.workingVolumeKg, 200);
  overrideState.settings.exercisePrefs['id:og_2500'] = { loadModel: { implementsMovedPerRep: 2, weightEntry: 'per-implement' } };
  assert.equal(accountStrengthSet(frozenRow).workingVolumeKg, 200, 'frozen snapshot not reinterpreted');
  const newRow = stampCompletedSet({ c: true, w: '20', r: '10' }, 'Dumbbell Incline Rear Fly', overrideState);
  assert.equal(accountStrengthSet(newRow).workingVolumeKg, 400);
  const frozenM1 = accountPerformedSet(m1InputFromProduction(frozenRow, 'Dumbbell Incline Rear Fly').performed);
  const newM1 = accountPerformedSet(m1InputFromProduction(newRow, 'Dumbbell Incline Rear Fly').performed);
  assert.equal(frozenM1.volumeKg, 200);
  assert.equal(newM1.volumeKg, 400);
});

test('cross-implementation parity: structured drop/rest-pause segments and legacy rows', () => {
  const drop = {
    class: 'drop', shape: 'reps', loadMode: 'weighted', loadKg: 100, completed: true,
    loadModel: { loadClass: 'external-load', implementsMovedPerRep: 1, weightEntry: 'combined', e1rmPolicy: 'external' },
    segments: [
      { order: 0, completed: true, loadKg: 100, reps: 5 },
      { order: 1, completed: true, loadKg: 80, reps: 5 },
      { order: 2, completed: false, loadKg: 60, reps: 5 },
    ],
  };
  const prodDrop = accountStrengthSet(drop);
  const m1Drop = accountPerformedSet(drop);
  assert.equal(prodDrop.workingSet, 1);
  assert.equal(prodDrop.workingVolumeKg, 900);
  assert.equal(m1Drop.workingSets, 1);
  assert.equal(m1Drop.volumeKg, 900);
  assert.equal(m1Drop.completedSegmentCount, 2);
  assert.equal(prodDrop.completedSegmentCount, 2);

  const restPause = {
    class: 'restPause', shape: 'reps', loadMode: 'weighted', loadKg: 80, completed: true,
    loadModel: { loadClass: 'external-load', implementsMovedPerRep: 2, weightEntry: 'per-implement', e1rmPolicy: 'external' },
    segments: [
      { order: 0, completed: true, reps: 8 },
      { order: 1, completed: true, reps: 4 },
      { order: 2, completed: true, reps: 4 },
    ],
  };
  const prodRest = accountStrengthSet(restPause);
  const m1Rest = accountPerformedSet(restPause);
  assert.equal(prodRest.workingSet, 1);
  assert.equal(prodRest.workingVolumeKg, 2560, '80 kg × 2 implements × 16 total segment reps');
  assert.equal(m1Rest.workingSets, 1);
  assert.equal(m1Rest.volumeKg, 2560);

  const structuredTime = {
    class: 'restPause', shape: 'time', loadMode: 'weighted', completed: true,
    segments: [
      { order: 0, completed: true, durationSec: 20 },
      { order: 1, completed: true, durationSec: 15 },
    ],
  };
  assert.equal(accountStrengthSet(structuredTime).workSeconds, 35);
  assert.equal(accountPerformedSet(structuredTime).workSeconds, 35);
  assert.equal(accountStrengthSet(structuredTime).workingVolumeKg, 0);
  assert.equal(accountPerformedSet(structuredTime).volumeKg, 0);

  // Legacy straight and type-D drop rows keep exact existing 0.40 calculation.
  const legacyBench = { c: true, w: '100', r: '5' };
  const legacyDrop = { c: true, w: '80', r: '10', type: 'D' };
  for (const [row, expected] of [[legacyBench, 500], [legacyDrop, 800]]) {
    const prod = accountStrengthSet(row);
    const m1 = accountLegacyPerformedSet(row, { exerciseName: 'Barbell Bench Press' });
    assert.equal(prod.workingSet, 1);
    assert.equal(m1.workingSets, 1);
    assert.equal(prod.workingVolumeKg, expected);
    assert.equal(m1.volumeKg, expected);
  }
});
