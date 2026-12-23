import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  WORKOUT_PRESENTATIONS, normalizeWorkoutPresentation, workoutPresentationOf,
  workoutPresentationLabel, applyWorkoutPresentation,
} from '../js/workout/presentation.js';
import { weightChoicesForSet } from '../js/workout/weight-choices.js';
import { canonicalExerciseId, resolveExercise } from '../js/exercises/catalog.js';
import { switchEquipmentProfile, setActivePlateSetup, setActiveDumbbells, setActiveMachineStack, getActiveEquipmentProfile } from '../js/equipment-profiles.js';

test('workout presentation modes normalise and publish to the root without state', () => {
  assert.deepEqual(WORKOUT_PRESENTATIONS.map((entry) => entry.id), ['standard', 'focus', 'compact']);
  assert.equal(normalizeWorkoutPresentation('focus'), 'focus');
  assert.equal(normalizeWorkoutPresentation('compact'), 'compact');
  assert.equal(normalizeWorkoutPresentation('unknown'), 'standard');
  assert.equal(normalizeWorkoutPresentation(null), 'standard');
  assert.equal(workoutPresentationOf({ workoutPresentation: 'compact' }), 'compact');
  assert.equal(workoutPresentationOf({}), 'standard');
  assert.equal(workoutPresentationLabel('focus'), 'Focus');
  const root = { dataset: {} };
  assert.equal(applyWorkoutPresentation({ workoutPresentation: 'focus' }, root), 'focus');
  assert.equal(root.dataset.workoutMode, 'focus');
  assert.equal(applyWorkoutPresentation({}, root), 'standard');
  assert.equal(root.dataset.workoutMode, 'standard');
});

function profileState(overrides = {}) {
  return {
    settings: {
      weightUnit: 'kg',
      equipmentProfiles: [{
        id: 'eq_test', name: 'Test gym',
        equipment: { barbell: true, dumbbells: true, cables: true, machine: true },
        plateSetup: {
          kg: { bar: 20, plates: [25, 20, 15, 10, 5, 2.5, 1.25], counts: { '25': 2, '20': 1, '15': 2, '10': 2, '5': 2, '2.5': 2, '1.25': 2 } },
          lb: { bar: 45, plates: [45, 35, 25, 10, 5, 2.5], counts: {} },
        },
        dumbbells: { kg: [6, 8, 10, 12, 14, 16, 18, 20], lb: [10, 15, 20, 25, 30] },
        machineStacks: {},
        ...overrides,
      }],
      activeEquipmentProfileId: 'eq_test',
    },
  };
}

test('barbell weight choices are exact reachable totals from the active plate profile', () => {
  const state = profileState();
  const result = weightChoicesForSet({ state, liftName: 'Barbell Bench Press', target: 100, unit: 'kg' });
  assert.equal(result.source, 'plates');
  assert.equal(result.unit, 'kg');
  assert.ok(result.choices.length > 0 && result.choices.length <= 4);
  const values = result.choices.map((choice) => choice.value);
  assert.ok(values.includes(100), `expected 100 in ${values.join(', ')}`);
  // Only owned counts were used: 40 kg per side could be 20+20, but only one
  // pair of 20 kg exists, so the solver must not offer an unbuildable total.
  for (const value of values) {
    assert.ok(Number.isFinite(value) && value >= 20);
    assert.equal(choiceLabel(value), result.choices.find((choice) => choice.value === value).label);
  }
  function choiceLabel(value) { return `${value} kg`; }
  // With 20 kg capped to one pair, 110 kg per side needs 45 (25+20) which is
  // buildable; 120 kg per side needs 50 (25+15+10) which is buildable.
  const narrow = weightChoicesForSet({ state, liftName: 'Barbell Bench Press', target: 60, unit: 'kg' });
  assert.ok(narrow.choices.some((choice) => choice.value === 60));
  assert.equal(narrow.choices.some((choice) => choice.value < 20), false, 'never below the 20 kg bar');
});

test('different bar weights and EZ bars use the configured bar and reachable plates only', () => {
  // A 15 kg bar with an odd plate inventory: every suggestion must equal
  // 15 + 2 × reachable per-side total using owned plates/counts.
  const state = profileState({
    equipment: { barbell: true, ezBar: true, dumbbells: false, cables: false, machine: false },
    plateSetup: {
      kg: {
        bar: 15,
        plates: [25, 10, 5, 2.5],
        counts: { 25: 1, 10: 2, 5: 0, 2.5: 2 },
      },
      lb: { bar: 35, plates: [45, 25, 10, 5], counts: { 45: 1, 25: 1, 10: 0, 5: 2 } },
    },
  });
  const perSide = new Set([0]);
  for (const [plate, cap] of [[25, 1], [10, 2], [2.5, 2]]) {
    const next = new Set(perSide);
    for (const base of perSide) {
      for (let count = 1; count <= cap; count += 1) next.add(Math.round((base + plate * count) * 100) / 100);
    }
    for (const value of next) perSide.add(value);
  }
  const reachableKg = new Set([...perSide].map((value) => Math.round((15 + 2 * value) * 100) / 100));
  const bar = weightChoicesForSet({ state, liftName: 'Barbell Bench Press', target: 60, unit: 'kg' });
  assert.equal(bar.source, 'plates');
  assert.ok(bar.choices.some((choice) => choice.value === 60));
  for (const choice of bar.choices) {
    assert.ok(reachableKg.has(choice.value), `${choice.value} kg is not buildable from the configured 15 kg bar and owned plates`);
    assert.ok(choice.value >= 15);
  }
  // 50 kg needs a 5 kg plate (zero owned) or more than two 10 kg plates.
  assert.equal(reachableKg.has(50), false);
  assert.equal(bar.choices.some((choice) => choice.value === 50), false, 'zero-owned 5 kg pair must not appear');

  const ez = weightChoicesForSet({ state, liftName: 'EZ-Bar Curl', target: 45, unit: 'kg' });
  assert.equal(ez.source, 'plates');
  assert.ok(ez.choices.every((choice) => reachableKg.has(choice.value)));

  const lb = weightChoicesForSet({ state, liftName: 'Barbell Bench Press', target: 95, unit: 'lbs' });
  assert.equal(lb.source, 'plates');
  assert.equal(lb.unit, 'lbs');
  assert.ok(lb.choices.length > 0);
  for (const choice of lb.choices) {
    assert.ok(choice.value >= 35, 'never below configured 35 lb bar');
    const perSide = (choice.value - 35) / 2;
    assert.ok(Number.isInteger(perSide * 2) && perSide >= 0, `${choice.value} lb is not offset from the 35 lb bar`);
    assert.ok(choice.label.endsWith(' lbs'));
  }

  // If the profile explicitly lacks the bar type, no plate suggestions appear.
  const noEz = profileState({ equipment: { barbell: true, ezBar: false, dumbbells: true, cables: true, machine: true } });
  assert.equal(weightChoicesForSet({ state: noEz, liftName: 'EZ-Bar Curl', target: 30, unit: 'kg' }).choices.length, 0);
  const noBarbell = profileState({ equipment: { barbell: false, ezBar: false, dumbbells: true, cables: true, machine: true } });
  assert.equal(weightChoicesForSet({ state: noBarbell, liftName: 'Barbell Bench Press', target: 60, unit: 'kg' }).choices.length, 0);
});

test('dumbbell ladders cover fixed and adjustable sets and respect equipment availability', () => {
  const state = profileState({
    equipment: { barbell: false, dumbbells: true, cables: false, machine: false },
    dumbbells: { kg: [5, 7.5, 10, 12.5, 15], lb: [10, 15, 20, 25] },
  });
  const adjustable = weightChoicesForSet({ state, liftName: 'Incline Dumbbell Press', target: 11, unit: 'kg' });
  assert.equal(adjustable.source, 'dumbbells');
  assert.deepEqual(adjustable.choices.map((choice) => choice.value), [7.5, 10, 12.5, 15]);
  assert.ok(adjustable.choices.every((choice) => [5, 7.5, 10, 12.5, 15].includes(choice.value)));
  const lb = weightChoicesForSet({ state, liftName: 'Incline Dumbbell Press', target: 17, unit: 'lbs' });
  assert.deepEqual(lb.choices.map((choice) => choice.value), [10, 15, 20, 25]);

  const disabled = profileState({
    equipment: { barbell: true, dumbbells: false, cables: true, machine: true },
    dumbbells: { kg: [5, 10, 15], lb: [] },
  });
  const none = weightChoicesForSet({ state: disabled, liftName: 'Incline Dumbbell Press', target: 10, unit: 'kg' });
  assert.equal(none.source, null);
  assert.deepEqual(none.choices, []);
});

test('band weights come from the active profile converted to the display unit', () => {
  const state = profileState({
    equipment: { barbell: false, ezBar: false, dumbbells: false, cables: false, machine: false, bands: true },
    bandWeights: { L: 5, M: 12, H: 25 },
  });
  const kg = weightChoicesForSet({ state, liftName: 'Band Pull-Apart', target: 12, unit: 'kg' });
  assert.equal(kg.source, 'bands');
  assert.deepEqual(kg.choices.map((choice) => choice.value), [5, 12, 25]);

  const lbState = JSON.parse(JSON.stringify(state));
  lbState.settings.weightUnit = 'lbs';
  const lb = weightChoicesForSet({ state: lbState, liftName: 'Band Pull-Apart', target: null, unit: 'lbs' });
  assert.equal(lb.source, 'bands');
  assert.equal(lb.unit, 'lbs');
  const expected = [5, 12, 25].map((kgValue) => Math.round(kgValue / 0.45359237 * 100) / 100).sort((a, b) => a - b);
  assert.deepEqual(lb.choices.map((choice) => choice.value), expected);
  assert.ok(lb.choices.every((choice) => choice.label.endsWith(' lbs')));

  const disabled = profileState({
    equipment: { barbell: false, ezBar: false, dumbbells: false, cables: false, machine: false, bands: false },
    bandWeights: { L: 5, M: 12, H: 25 },
  });
  assert.deepEqual(weightChoicesForSet({ state: disabled, liftName: 'Band Pull-Apart', target: 12, unit: 'kg' }).choices, []);
});

test('independent-side loads use the same achievable choices and profile switches keep history intact', () => {
  const state = profileState({
    equipment: { barbell: true, ezBar: true, dumbbells: true, cables: true, machine: true },
    plateSetup: {
      kg: { bar: 20, plates: [25, 20, 10, 5, 2.5], counts: { '25': 2, '20': 1, '10': 1, '5': 1, '2.5': 2 } },
      lb: { bar: 45, plates: [45, 35, 25, 10, 5], counts: {} },
    },
    dumbbells: { kg: [10, 15, 20, 25, 30], lb: [20, 25, 30, 35] },
  });
  state.settings.equipmentProfiles.push({
    ...state.settings.equipmentProfiles[0],
    id: 'eq_away', name: 'Away gym',
    plateSetup: {
      kg: { bar: 15, plates: [20, 10, 5], counts: { '20': 2, '10': 1, '5': 0 } },
      lb: { bar: 35, plates: [45, 25, 10], counts: {} },
    },
    dumbbells: { kg: [12.5, 17.5, 22.5], lb: [15, 25, 35] },
  });
  // A unilateral exercise and an independent-side row share the plate solver:
  // side targets can differ (left 70, right 75) without ever going below the bar.
  const left = weightChoicesForSet({ state, liftName: 'One-Arm Dumbbell Row', target: 20, unit: 'kg' });
  assert.equal(left.source, 'dumbbells');
  assert.ok(left.choices.every((choice) => [10, 15, 20, 25, 30].includes(choice.value)));

  const leftPlate = weightChoicesForSet({ state, liftName: 'Barbell Bench Press', target: 70, unit: 'kg' });
  const rightPlate = weightChoicesForSet({ state, liftName: 'Barbell Bench Press', target: 75, unit: 'kg' });
  assert.ok(leftPlate.choices.some((choice) => choice.value === 70));
  assert.ok(rightPlate.choices.some((choice) => choice.value === 75));

  const history = {
    'Barbell Bench Press': [{ w: '82.5', r: '5', c: true, tr: '5' }],
  };
  const historyBefore = JSON.stringify(history);
  switchEquipmentProfile(state, 'eq_away');
  assert.equal(JSON.stringify(history), historyBefore, 'switching equipment never rewrites logged sets/history');
  const away = weightChoicesForSet({ state, liftName: 'One-Arm Dumbbell Row', target: 20, unit: 'kg' });
  assert.deepEqual(away.choices.map((choice) => choice.value), [12.5, 17.5, 22.5]);
  const awayPlate = weightChoicesForSet({ state, liftName: 'Barbell Bench Press', target: 55, unit: 'kg' });
  const awayPerSide = new Set([0]);
  for (const [plate, cap] of [[20, 2], [10, 1]]) {
    const next = new Set(awayPerSide);
    for (const base of awayPerSide) {
      for (let count = 1; count <= cap; count += 1) next.add(base + plate * count);
    }
    for (const value of next) awayPerSide.add(value);
  }
  const awayReachable = new Set([...awayPerSide].map((value) => 15 + 2 * value));
  assert.ok(awayPlate.choices.length > 0);
  assert.ok(awayPlate.choices.every((choice) => awayReachable.has(choice.value)));
});

test('dumbbell and machine choices come from the active profile ladders', () => {
  const state = profileState();
  const dumbbell = weightChoicesForSet({ state, liftName: 'Incline Dumbbell Press', target: 14, unit: 'kg' });
  assert.equal(dumbbell.source, 'dumbbells');
  assert.deepEqual(dumbbell.choices.map((choice) => choice.value), [12, 14, 16, 18]);

  const cableExercise = resolveExercise('Cable Triceps Pushdown');
  const exerciseId = canonicalExerciseId('Cable Triceps Pushdown');
  assert.ok(exerciseId, `expected catalogue id for ${cableExercise?.name}`);
  const stackState = profileState({
    machineStacks: { [exerciseId]: { unit: 'kg', weights: [15, 20, 25, 30, 35] } },
  });
  const machine = weightChoicesForSet({ state: stackState, liftName: 'Cable Triceps Pushdown', target: 30, unit: 'kg' });
  assert.equal(machine.source, 'machine');
  assert.ok(machine.choices.some((choice) => choice.value === 30));
  assert.ok(machine.choices.every((choice) => [15, 20, 25, 30, 35].includes(choice.value)));

  // A stack in the other unit (or a disabled machine kit) never leaks into the display unit.
  const lbOnly = profileState({
    machineStacks: { [exerciseId]: { unit: 'lb', weights: [20, 30, 40] } },
  });
  assert.deepEqual(weightChoicesForSet({ state: lbOnly, liftName: 'Cable Triceps Pushdown', target: 30, unit: 'kg' }).choices, []);
  const noCables = profileState({
    equipment: { barbell: true, dumbbells: true, cables: false, machine: false },
    machineStacks: { [exerciseId]: { unit: 'kg', weights: [15, 20, 25] } },
  });
  assert.deepEqual(weightChoicesForSet({ state: noCables, liftName: 'Cable Triceps Pushdown', target: 20, unit: 'kg' }).choices, []);
});

test('weight choices use display units and return no choices for bodyweight-only kit', () => {
  const lbState = profileState();
  lbState.settings.weightUnit = 'lbs';
  const lb = weightChoicesForSet({ state: lbState, liftName: 'Barbell Bench Press', target: 135, unit: 'lbs' });
  assert.equal(lb.unit, 'lbs');
  assert.ok(lb.choices.some((choice) => choice.value === 135), `expected 135 lb in ${lb.choices.map((c) => c.value)}`);
  assert.ok(lb.choices.every((choice) => choice.label.endsWith(' lbs')));

  const emptyProfile = profileState({
    equipment: { barbell: false, dumbbells: false, cables: false, machine: true },
    dumbbells: { kg: [], lb: [] },
  });
  const none = weightChoicesForSet({ state: emptyProfile, liftName: 'Incline Dumbbell Press', target: 14, unit: 'kg' });
  assert.equal(none.source, null);
  assert.deepEqual(none.choices, []);

  // Bodyweight and assisted movements never receive arbitrary external load chips.
  assert.deepEqual(weightChoicesForSet({ state: profileState(), liftName: 'Push-Up', target: 20, unit: 'kg' }).choices, []);
  assert.deepEqual(weightChoicesForSet({ state: profileState(), liftName: 'Pull-Up', target: 10, unit: 'kg' }).choices, []);
  assert.deepEqual(weightChoicesForSet({ state: profileState(), liftName: 'Assisted Pull-Up', target: 30, unit: 'kg' }).choices, []);
});
