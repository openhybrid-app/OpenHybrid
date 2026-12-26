// @ts-check
// 0.41.0 — catalogue-wide semantic classification corrections and golden
// numerical convention-family tests. Synthetic catalogue metadata only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { EXERCISES, resolveExercise } from '../js/exercises/catalog.js';
import { catalogueLoadModel, stampCompletedSet } from '../js/exercises/load-model.js';
import { classifyLoadEntry } from '../js/exercises/load-classification.js';
import { calculateSet } from '../js/workout/set-calculator.js';
import { buildLoadAudit } from '../scripts/exercise-load-audit.mjs';

const state = () => ({ settings: { sex: 'male', weightUnit: 'kg', distanceUnit: 'km', exercisePrefs: {} } });
const complete = (name, fields = {}) => stampCompletedSet({ c: true, ...fields }, name, state());
const calcOf = (name, fields = {}) => calculateSet(complete(name, fields));
const volumeOf = (name, fields = {}) => calcOf(name, fields).volumeKg;

test('reported one-arm lunge defects resolve to one dumbbell and calculate 400 kg, not 800 kg', () => {
  for (const [id, name] of [
    ['og_3339', 'Dumbbell One Arm Lunge'],
    ['og_5095', 'Dumbbell Single Arm Overhead Lunge'],
  ]) {
    const entry = resolveExercise(id);
    assert.equal(entry?.id, id);
    assert.equal(entry?.name, name);
    const model = catalogueLoadModel(id);
    assert.equal(model.modelSource, 'reviewed-override', `${id} reviewed override`);
    assert.equal(model.loadClass, 'external-load');
    assert.equal(model.implementsMovedPerRep, 1, `${id} moves one dumbbell`);
    assert.equal(model.weightEntryDefault, 'combined');
    assert.equal(model.repEntryDefault, 'per-side');
    assert.equal(model.laterality, 'unilateral');
    assert.equal(model.sideStructure, 'paired');
    assert.equal(model.requiresConfirmation, false);
    const set = complete(name, { w: '20', r: '10' });
    const calc = calculateSet(set);
    assert.equal(calc.externalLoadKgPerRep, 20);
    assert.equal(calc.totalReps, 20, '10 reps per side × 2 sides');
    assert.equal(calc.volumeKg, 400, '20 × 10 per side × 2 sides = 400 kg');
    assert.equal(calc.e1rm.eligible, false, 'rule-derived e1RM remains conservative');
  }

  // Every one/single-arm or one/single-hand dumbbell entry is one implement,
  // unilateral/alternating and never mistakenly pair-doubled by a lunge/squat cue.
  const oneArmDumbbells = EXERCISES.filter((entry) => (entry.equipment || []).includes('dumbbells')
    && /\b(?:one|single)[\s-]?(?:arm|hand)\b/i.test(entry.name));
  assert.ok(oneArmDumbbells.length > 50);
  for (const entry of oneArmDumbbells) {
    const model = catalogueLoadModel(entry.id);
    assert.equal(model.implementsMovedPerRep, 1, `${entry.id} ${entry.name}`);
    assert.equal(model.weightEntryDefault, 'combined', `${entry.id} ${entry.name}`);
    assert.notEqual(model.laterality, 'bilateral', `${entry.id} ${entry.name} records side handling`);
  }
});

test('golden convention families: barbell/EZ combined, paired/single/combined dumbbells, alternating and unilateral', () => {
  assert.equal(volumeOf('Barbell Bench Press', { w: '100', r: '5' }), 500);
  assert.equal(volumeOf('EZ Barbell Curl', { w: '40', r: '10' }), 400);

  // Paired dumbbells: per-hand entry counts both implements once.
  assert.equal(volumeOf('Dumbbell Bench Press', { w: '20', r: '10' }), 400);
  assert.equal(volumeOf('Dumbbell Incline Rear Fly', { w: '5', r: '15' }), 150);
  assert.equal(volumeOf('Dumbbell Lying Triceps Extension', { w: '15', r: '10' }), 300);
  // Two dumbbells pressed together remain two implements (not a single-implement squeeze).
  assert.equal(volumeOf('Dumbbell Squeeze Bench Press', { w: '20', r: '10' }), 400);

  // Single dumbbell combined: goblet/pullover/concentration are not doubled.
  assert.equal(volumeOf('Dumbbell Goblet Squat', { w: '20', r: '10' }), 200);
  assert.equal(volumeOf('Dumbbell Pullover', { w: '20', r: '10' }), 200);
  assert.equal(volumeOf('Dumbbell Concentration Curl', { w: '20', r: '10' }), 400,
    'one dumbbell combined × 10 per side × 2 sides');
  // Double concentration explicitly names a pair of dumbbells.
  assert.equal(volumeOf('Dumbbell Seated Double Concentration Curl', { w: '20', r: '10' }), 400);

  // Unilateral paired dumbbell leg work: 20 per hand × 2 implements × 10 per side × 2 sides.
  assert.equal(volumeOf('Dumbbell Split Squat', { w: '20', r: '10' }), 800);
  assert.equal(volumeOf('Bulgarian Split Squat', { w: '20', r: '10' }), 800);
  assert.equal(volumeOf('Dumbbell Lunge', { w: '20', r: '10' }), 800);
  assert.equal(volumeOf('Dumbbell Curtsey Lunge', { w: '20', r: '10' }), 800);
  // Goblet split squat is one dumbbell, still per-side.
  assert.equal(volumeOf('Dumbbell Goblet Split Squat', { w: '20', r: '10' }), 400);
  // Single-leg hinge/calf variants commonly hold one dumbbell.
  assert.equal(volumeOf('Dumbbell Single Leg Romanian Deadlift on Bench', { w: '20', r: '10' }), 400);
  assert.equal(volumeOf('Dumbbell Standing Single Leg Calf Raise', { w: '20', r: '10' }), 400);

  // Alternating one implement moves per rep and per-side reps count both sides.
  const alt = calcOf('Dumbbell Alternate Biceps Curl', { w: '20', r: '10' });
  assert.equal(alt.model.laterality, 'alternating');
  assert.equal(alt.model.implementsMovedPerRep, 1);
  assert.equal(alt.volumeKg, 400);
  // Alternating/walking lunges hold a pair while sides alternate.
  const walking = calcOf('Dumbbell Walking Lunge', { w: '20', r: '10' });
  assert.equal(walking.model.implementsMovedPerRep, 2);
  assert.equal(walking.model.weightEntry, 'per-implement');
  assert.equal(walking.model.laterality, 'alternating');
  assert.equal(walking.volumeKg, 800);
});

test('kettlebells, carries, cables/machines and plate-loaded conventions are explicit', () => {
  assert.equal(volumeOf('Kettlebell Swing', { w: '20', r: '10' }), 200);
  assert.equal(volumeOf('Kettlebell Single Arm Swing', { w: '20', r: '10' }), 400);
  assert.equal(volumeOf('Kettlebell Double Jerk', { w: '20', r: '10' }), 400);
  assert.equal(volumeOf('Kettlebell Goblet Squat', { w: '20', r: '10' }), 200);
  // Farmers walks are paired distance work: no repetition tonnage, but pair model is retained.
  const kbFarmers = calcOf('Kettlebell Farmers Walk', { w: '20', dist: '40' });
  assert.equal(kbFarmers.model.implementsMovedPerRep, 2);
  assert.equal(kbFarmers.model.weightEntry, 'per-implement');
  assert.equal(kbFarmers.shape, 'distance');
  assert.equal(kbFarmers.volumeKg, 0);
  // Suitcase carry is single-side one implement.
  const suitcase = catalogueLoadModel('Suitcase Carry');
  assert.equal(suitcase.laterality, 'unilateral');
  assert.equal(suitcase.implementsMovedPerRep, 1);
  assert.equal(suitcase.sideStructure, 'single-side');
  // Unilateral farmers walk explicitly single implement.
  const kbUnilateral = catalogueLoadModel('Kettlebell Unilateral Farmers Walk');
  assert.equal(kbUnilateral.implementsMovedPerRep, 1);
  assert.equal(kbUnilateral.laterality, 'unilateral');

  // Single-arm cable work is one combined stack with per-side reps.
  const cable = calcOf('Cable One Arm Lat Pulldown', { w: '20', r: '10' });
  assert.equal(cable.model.implementsMovedPerRep, 1);
  assert.equal(cable.model.weightEntry, 'combined');
  assert.equal(cable.model.laterality, 'unilateral');
  assert.equal(cable.volumeKg, 400);

  // Machine/plate-loaded combined load is one implement, never doubled.
  const plate = catalogueLoadModel('Lever Lying Chest Press — Plate Loaded');
  assert.equal(plate.loadClass, 'external-load');
  assert.equal(plate.implementsMovedPerRep, 1);
  assert.equal(plate.weightEntryDefault, 'combined');
  assert.equal(volumeOf('Lever Lying Chest Press — Plate Loaded', { w: '20', r: '10' }), 200);
});

test('bodyweight, added load, assisted resistance, bands, timed and distance conventions do not fabricate tonnage', () => {
  const bw = calcOf('Reverse Crunch', { w: '', r: '12' });
  assert.equal(bw.volumeKg, 0);
  assert.equal(bw.workingSets, 1);

  const weighted = calcOf('Weighted Pull-Up', { w: '20', r: '10', loadMode: 'weighted' });
  assert.equal(weighted.model.loadClass, 'weighted-bodyweight');
  assert.equal(weighted.volumeKg, 200, 'only added load counts; body mass is excluded');
  const bwPull = calcOf('Pull-Up', { w: '', r: '8', loadMode: 'bodyweight' });
  assert.equal(bwPull.volumeKg, 0);

  const assisted = calcOf('Assisted Pull-Up', { w: '', r: '8', loadMode: 'assisted', assistKg: '20' });
  assert.equal(assisted.model.loadClass, 'assisted-bodyweight');
  assert.equal(assisted.volumeKg, 0);
  // A name containing "assisted" does not turn an external dumbbell/kettlebell/barbell lift into bodyweight assistance.
  assert.equal(catalogueLoadModel('og_4443').loadClass, 'external-load', 'Dumbbell Assisted Bulgarian Split Squat');
  assert.equal(catalogueLoadModel('og_4444').loadClass, 'external-load', 'Kettlebell Assisted Bulgarian Split Squat');
  assert.equal(catalogueLoadModel('og_4841').loadClass, 'external-load', 'Barbell Band Assisted Deadlift');

  const band = calcOf('Band Triceps Pushdown', { w: '20', r: '10' });
  assert.equal(band.model.loadMode, 'banded');
  assert.equal(band.volumeKg, 0);
  assert.equal(band.bandVolumeKg, 200, 'band resistance is tracked separately');
  const bandAssist = catalogueLoadModel('Resistance Band Assisted Single Arm Pull Up');
  assert.equal(bandAssist.loadClass, 'assisted-bodyweight');
  assert.equal(bandAssist.laterality, 'unilateral');

  // Timed holds (including static planks, wall sits, isometric holds) are time work with zero rep tonnage.
  for (const name of ['Front Plank', 'Side Plank', 'Dead Hang', 'Wall Sit', 'Hollow Body Hold', 'Lever Isometric Squat Hip Abduction']) {
    assert.equal(catalogueLoadModel(name).defaultShape, 'time', name);
    assert.equal(calcOf(name, { w: '', sec: '45', mode: 'time' }).volumeKg, 0, name);
  }
  assert.equal(catalogueLoadModel('Isometric Hold Push Up').defaultShape, 'time');
  // Dynamic variants remain repetition work rather than inheriting a timed shape from "plank".
  for (const name of ['Plank Jack', 'Dumbbell Bear Plank Alternating Row', 'Cable Side Plank Row V. 3', 'Dumbbell Plank Pass Through']) {
    assert.equal(catalogueLoadModel(name).defaultShape, 'reps', name);
  }
  assert.equal(calcOf('Dumbbell Bear Plank Alternating Row', { w: '20', r: '10' }).volumeKg, 400);
  assert.equal(catalogueLoadModel('Barbell Static Lunge').defaultShape, 'reps');
  assert.equal(catalogueLoadModel('Dumbbell Single Arm Curl with Isometric Hold').defaultShape, 'reps');
  assert.equal(volumeOf('Dumbbell Front Plank Arm Raise', { w: '10', sec: '30', mode: 'time' }), 0);

  // Carries are distance work: zero repetition tonnage.
  for (const name of ['Farmer Carry', 'Dumbbell Farmers Carry', 'Suitcase Carry', 'Strongman Yoke Walk', 'Dumbbell Overhead Carry']) {
    assert.equal(catalogueLoadModel(name).defaultShape, 'distance', name);
    assert.equal(calcOf(name, { w: '20', dist: '40', mode: 'distance' }).volumeKg, 0, name);
  }
});

test('ambiguous conventions are explicitly flagged with a conservative non-zero default, never hidden zero', () => {
  for (const name of ['Kettlebell Front Squat', 'Dumbbell One Leg Squat', 'Dumbbell Bench One Leg Squat']) {
    const model = catalogueLoadModel(name);
    assert.equal(model.requiresConfirmation, true, name);
    assert.ok(String(model.requiresConfirmationReason || '').length > 0, `${name} includes a reason`);
    const calc = calcOf(name, { w: '20', r: '10' });
    assert.ok(calc.volumeKg > 0, `${name} still calculates conservatively before confirmation`);
  }
  // Support equipment (stability balls / suspension) is bodyweight, not fabricated external load.
  assert.equal(catalogueLoadModel('Crunch — Legs on Stability Ball').loadClass, 'bodyweight-only');
  assert.equal(catalogueLoadModel('Suspension Single Leg Squat').loadClass, 'bodyweight-only');
  assert.equal(catalogueLoadModel('Suspension Single Leg Squat').laterality, 'unilateral');

  // Unknown/uncatalogued custom names keep explicit review and conservative one-implement work.
  const unknown = catalogueLoadModel('My Completely Custom Lift');
  assert.equal(unknown.requiresConfirmation, true);
  assert.equal(unknown.modelSource, 'generated-default');
  assert.equal(unknown.implementsMovedPerRep, 1);
  assert.equal(volumeOf('My Completely Custom Lift', { w: '20', r: '10' }), 200);
});

test('all 5,718 entries keep separated classification dimensions and zero weighted-repetition defaults', () => {
  const audit = buildLoadAudit(EXERCISES);
  assert.equal(EXERCISES.length, 5718);
  assert.equal(audit.rows.length, 5718);
  assert.equal(audit.summary.load.legitimateWeightedRepZeroVolume, 0);
  assert.equal(audit.summary.load.confirmedExternalZeroVolume, 0);
  assert.equal(audit.summary.load.unresolvedExternalZeroVolume, 0);
  const categories = new Set();
  for (const entry of EXERCISES) {
    const model = catalogueLoadModel(entry.id);
    const classification = classifyLoadEntry(entry, model);
    categories.add(classification.category);
    assert.ok(model.modelSource, entry.id);
    assert.equal(typeof model.implementsMovedPerRep, 'number', entry.id);
    assert.equal(model.implementsMovedPerRep >= 0, true, entry.id);
    assert.ok(['combined', 'per-implement'].includes(model.weightEntryDefault), entry.id);
    assert.ok(['standard', 'per-side', 'total'].includes(model.repEntryDefault), entry.id);
    assert.ok(['bilateral', 'unilateral', 'alternating'].includes(classification.laterality), entry.id);
    assert.ok(['both', 'one-side-per-set', 'alternating-sides'].includes(classification.sidesPerformed), entry.id);
    assert.equal(typeof classification.externalLoadEligible, 'boolean', entry.id);
    assert.equal(typeof classification.e1rmEligibleByDefault, 'boolean', entry.id);
    if (classification.requiresConfirmation) assert.ok(classification.ambiguityReason.length > 0, entry.id);
    if (model.loadClass === 'external-load' && model.defaultShape === 'reps' && model.defaultLoadMode !== 'banded') {
      const calc = calcOf(entry.name, { w: '20', r: '10' });
      assert.ok(calc.volumeKg > 0, `${entry.id} ${entry.name} weighted repetition default must not be zero`);
    }
    if (classification.loadClass === 'bodyweight-only') {
      assert.equal(model.implementsMovedPerRep, 0, entry.id);
      assert.equal(model.optionalAddedResistance === true || model.optionalAddedResistance === false, true, entry.id);
    }
    if (classification.loadClass === 'external-load' && model.implementsMovedPerRep === 2 && model.weightEntryDefault === 'per-implement') {
      assert.equal(model.laterality === 'bilateral' || model.laterality === 'unilateral' || model.laterality === 'alternating', true, entry.id);
    }
  }
  assert.equal(categories.has('single-dumbbell'), true);
  assert.equal(categories.has('unilateral-dumbbell'), true);
  assert.equal(categories.has('alternating-repetitions'), true);
});
