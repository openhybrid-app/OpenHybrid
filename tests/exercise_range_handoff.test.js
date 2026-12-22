// =============================================================================
// A9 — the Progress range carries into the exercise drilldown
//
// "Is this working this year?" must not be answered with a 12-week chart just
// because the leaf was last used that way. Progress 2.0 uses the same
// 7D / 30D / 3M / 1Y / All vocabulary in the leaf, and a custom window keeps
// its exact inclusive local dates. The mapping is the whole decision; the
// browser checks prove the wiring.
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EXERCISE_RANGES,
  applyExerciseProgressRange,
  exerciseRangeForProgress,
  setExerciseRange,
} from '../js/analytics/views/view-strength-entity.js';

test('every hub range maps onto the drilldown vocabulary', () => {
  assert.equal(exerciseRangeForProgress('7d'), '7d');
  assert.equal(exerciseRangeForProgress('30d'), '30d');
  assert.equal(exerciseRangeForProgress('3m'), '3m');
  assert.equal(exerciseRangeForProgress('1y'), '1y');
  assert.equal(exerciseRangeForProgress('all'), 'all');
  assert.equal(exerciseRangeForProgress('custom'), null, 'a bare custom id has no window dates');
  assert.equal(
    exerciseRangeForProgress({ id: 'custom', startISO: '2026-11-01', endISO: '2026-11-14' }),
    'custom',
  );
});

test('legacy hub ids still map for deep links and saved callers', () => {
  assert.equal(exerciseRangeForProgress('4w'), '30d');
  assert.equal(exerciseRangeForProgress('12w'), '3m');
  assert.equal(exerciseRangeForProgress('6m'), '3m');
});

test('an unknown range leaves the drilldown\'s own choice alone', () => {
  assert.equal(exerciseRangeForProgress(''), null);
  assert.equal(exerciseRangeForProgress('90d'), null);
  assert.equal(exerciseRangeForProgress(undefined), null);
});

test('the mapped ids are all real drilldown options', () => {
  for (const id of ['7d', '30d', '3m', '1y', 'all']) {
    assert.ok(EXERCISE_RANGES.includes(exerciseRangeForProgress(id)), id);
  }
  assert.deepEqual(EXERCISE_RANGES, ['7d', '30d', '3m', '1y', 'all']);
});

test('setting an invalid range does not corrupt the control', () => {
  assert.doesNotThrow(() => setExerciseRange('1y'));
  assert.doesNotThrow(() => setExerciseRange('nonsense'));
  assert.doesNotThrow(() => setExerciseRange(/** @type {any} */ (null)));
  assert.doesNotThrow(() => applyExerciseProgressRange({ id: 'custom', startISO: '2026-11-01', endISO: '2026-11-07' }));
  assert.doesNotThrow(() => applyExerciseProgressRange(null));
});
