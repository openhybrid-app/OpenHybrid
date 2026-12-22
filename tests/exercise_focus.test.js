// ==========================================
// EXERCISE FOCUS PRESENTER (tests/exercise_focus.test.js)
// The block may only repeat what the engine, the current plan or the previous
// performance already said — and it never turns an exercise-wide suggestion
// into a prescription for every row.
// ==========================================
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildExerciseFocus, suggestionRowPolicy } from '../js/workout/exercise-focus.js';

test('a current-activation progression becomes an exercise-wide suggested load', () => {
  const focus = buildExerciseFocus({
    progression: { weight: 85, reps: 5, rationale: 'Every rep last time. 2.5 kg more.' },
    previous: { weight: 82.5, reps: 5, sets: 4 },
    unit: 'kg',
  });
  assert.equal(focus?.kind, 'suggestion');
  assert.equal(focus?.kicker, 'Suggested next set');
  assert.equal(focus?.value, '85 kg × 5');
  assert.equal(focus?.action, 'apply-suggested-load');
  assert.equal(focus?.actionLabel, 'Use 85 kg');
  assert.equal(focus?.weight, 85);
  assert.equal(focus?.reps, 5);
  assert.match(focus?.why || '', /2.5 kg more/);
});

test('a current-activation progression outranks a conflicting plan starting load', () => {
  const focus = buildExerciseFocus({
    progression: { weight: 85, reps: 5, rationale: 'Add load.' },
    target: { weight: 60, reps: 8 },
    previous: { weight: 100, reps: 5, sets: 3 },
    unit: 'kg',
  });
  assert.equal(focus?.kind, 'suggestion');
  assert.equal(focus?.value, '85 kg × 5');
  assert.equal(focus?.actionLabel, 'Use 85 kg');
});

test('an explicit current-plan starting load outranks conflicting history', () => {
  const focus = buildExerciseFocus({
    previous: { weight: 100, reps: 5, sets: 3 },
    target: { weight: 60, reps: 8 },
    unit: 'kg',
  });
  assert.equal(focus?.kind, 'target');
  assert.equal(focus?.value, '60 kg × 8');
  assert.equal(focus?.actionLabel, 'Use 60 kg');
  assert.doesNotMatch(focus?.why || '', /progress/i);
});

test('history is the explicit last resort, with a visible copy action', () => {
  const focus = buildExerciseFocus({
    previous: { weight: 100, reps: 5, sets: 3 },
    unit: 'kg',
  });
  assert.equal(focus?.kind, 'previous');
  assert.equal(focus?.value, '100 kg × 5 · 3 sets');
  assert.equal(focus?.action, 'use-previous-values');
  assert.equal(focus?.actionLabel, 'Use last weights');
  assert.equal(focus?.weight, null, 'copying previous is not a calculated load');
});

test('a non-weighted rep increase offers a reps-only apply action without inventing a load', () => {
  for (const loadMode of ['bodyweight', 'banded', 'assisted']) {
    const focus = buildExerciseFocus({
      progression: {
        weight: '', reps: 13, valueLabel: '13 reps', summary: '13 reps',
        rationale: 'Completed 12 reps on every set. Aim for 13 reps next session.',
        action: 'rep-up', mode: 'reps', loadMode,
      },
      previous: { weight: 0, reps: 12, sets: 3 },
      unit: 'kg',
    });
    assert.equal(focus?.kind, 'suggestion');
    assert.equal(focus?.value, '13 reps');
    assert.equal(focus?.action, 'apply-suggested-load');
    assert.equal(focus?.actionLabel, 'Use 13 reps');
    assert.equal(focus?.weight, null, loadMode);
    assert.equal(focus?.reps, 13, loadMode);
  }
  const timed = buildExerciseFocus({
    progression: {
      weight: '', reps: '', summary: '50 sec', valueLabel: '50 sec',
      rationale: 'Completed 45 sec on every set. Build toward 50 sec next session.',
      action: 'rep-up', mode: 'time', loadMode: 'bodyweight', durationSec: 50,
    },
    unit: 'kg',
  });
  assert.equal(timed?.action, '', 'timed holds are display-only');
  assert.equal(timed?.weight, null);
  const assist = buildExerciseFocus({
    progression: {
      weight: '', reps: 8, summary: 'Assist 10 kg × 8', valueLabel: 'Assist 10 kg × 8',
      rationale: 'Reduce assistance one step.', assistKg: 10,
      action: 'reduce-assistance', mode: 'reps', loadMode: 'assisted',
    },
    unit: 'kg',
  });
  assert.equal(assist?.action, '', 'assistance changes stay display-only');
});

test('converts canonical previous and plan weights to the athlete unit', () => {
  const previous = buildExerciseFocus({ previous: { weight: 100, reps: 5, sets: 1 }, unit: 'lbs' });
  assert.equal(previous?.value, '220.5 lbs × 5');
  const target = buildExerciseFocus({ target: { weight: 60, reps: 8 }, unit: 'lbs' });
  assert.equal(target?.value, '132.3 lbs × 8');
});

test('nothing honest to say produces no block', () => {
  assert.equal(buildExerciseFocus({ unit: 'kg' }), null);
  assert.equal(buildExerciseFocus({ previous: { weight: 0, reps: 0 } }), null);
});

test('a straight weighted rep row accepts the load and reps', () => {
  assert.deepEqual(
    suggestionRowPolicy({ type: '', role: '', mode: 'reps', loadMode: 'weighted' }),
    { weight: true, reps: true },
  );
});

test('a non-weighted row keeps its load identity and only accepts reps', () => {
  for (const loadMode of ['bodyweight', 'assisted', 'banded']) {
    assert.deepEqual(
      suggestionRowPolicy({ mode: 'reps', loadMode }),
      { weight: false, reps: true },
      loadMode,
    );
  }
});

test('warm-ups, drop sets, AMRAP, failure, roles, holds and carries keep their own targets', () => {
  for (const row of [
    { type: 'W' },
    { type: 'D' },
    { type: 'F' },
    { failure: true },
    { role: 'backoff' },
    { role: 'repmax' },
    { mode: 'time' },
    { mode: 'distance' },
  ]) {
    assert.deepEqual(suggestionRowPolicy(row), { weight: false, reps: false }, JSON.stringify(row));
  }
});

test('a completed row is never rewritten by a suggestion', () => {
  assert.deepEqual(
    suggestionRowPolicy({ completed: true, mode: 'reps', loadMode: 'weighted' }),
    { weight: false, reps: false },
  );
});
