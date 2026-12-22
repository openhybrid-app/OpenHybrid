// =============================================================================
// CUSTOM EXERCISE DECISION (roadmap §25 / EX1)
//
// One pure answer for "can this typed name become a custom exercise?" — used by
// the library, the picker and the program editor. The important rules: the
// stored name cannot carry markup, a catalogue name is not a custom duplicate,
// and typing the same name twice does not add it twice.
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { planCustomExercise } from '../js/exercises/custom.js';

test('a normal name is sanitised and accepted', () => {
  assert.deepEqual(planCustomExercise('  Home   Sled Drag '), {
    ok: true, reason: 'added', name: 'Home Sled Drag',
  });
});

test('HTML metacharacters cannot survive the decision', () => {
  const plan = planCustomExercise('<img src=x onerror=alert(1)>');
  assert.equal(plan.ok, true);
  assert.doesNotMatch(plan.name, /[<>&"']/);
});

test('a catalogue name or alias is refused, not duplicated', () => {
  assert.equal(planCustomExercise('Bench Press').reason, 'catalogue');
  assert.equal(planCustomExercise('Barbell Bench Press').reason, 'catalogue');
  // The returned name is the catalogue display name so a toast can name it.
  assert.equal(planCustomExercise('barbell bench press').name, 'Barbell Bench Press');
});

test('an existing custom name is refused case-insensitively', () => {
  const plan = planCustomExercise('home sled drag', ['Home Sled Drag']);
  assert.equal(plan.ok, false);
  assert.equal(plan.reason, 'duplicate');
  assert.equal(plan.name, 'Home Sled Drag');
});

test('empty and punctuation-only input is refused', () => {
  assert.equal(planCustomExercise('   ').reason, 'empty');
  assert.equal(planCustomExercise('<>').reason, 'empty');
  assert.equal(planCustomExercise(null).reason, 'empty');
});

test('the length cap is the catalogue custom-name cap', () => {
  const plan = planCustomExercise('x'.repeat(400));
  assert.equal(plan.ok, true);
  assert.equal(plan.name.length, 80);
});
