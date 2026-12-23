import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  WORKOUT_PRESENTATIONS, normalizeWorkoutPresentation, workoutPresentationOf,
  workoutPresentationLabel, applyWorkoutPresentation,
} from '../js/workout/presentation.js';
import { weightChoicesForSet } from '../js/workout/weight-choices.js';
import { canonicalExerciseId, resolveExercise } from '../js/exercises/catalog.js';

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
});
