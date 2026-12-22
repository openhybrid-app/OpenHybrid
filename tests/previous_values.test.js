// ==========================================
// PREVIOUS-VALUE FILL (tests/previous_values.test.js)
// C1 — "Use previous values" is shape- and evidence-aware. It may fill a blank
// compatible field, but it never rewrites completed/special work, never carries
// a load into a row whose meaning changed, and never treats a different set
// shape as a copy source. Run with `node --test`.
// ==========================================
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { previousValueFill } from '../js/workout/previous-values.js';

test('fills a compatible blank rep set with load and reps', () => {
  const fill = previousValueFill(
    { w: '', r: '', c: false },
    { w: '100', r: '8', c: true },
    { mode: 'reps', loadMode: 'weighted', basis: 'total', exerciseName: 'Back Squat' },
  );
  assert.equal(fill.changed, true);
  assert.deepEqual(fill.changes, { w: '100', r: '8' });
});

test('a filled field is never overwritten', () => {
  const fill = previousValueFill(
    { w: '90', r: '', c: false },
    { w: '100', r: '8', c: true },
    { mode: 'reps', loadMode: 'weighted', basis: 'total', exerciseName: 'Back Squat' },
  );
  assert.equal(fill.changed, true);
  assert.deepEqual(fill.changes, { r: '8' }, 'only the blank rep field is filled');
});

test('completed rows are immutable to previous-value fill', () => {
  const current = { w: '', r: '10', c: true };
  const fill = previousValueFill(current, { w: '20', r: '10', c: true }, {
    mode: 'reps', loadMode: 'weighted', basis: 'total', exerciseName: 'Dips',
  });
  assert.equal(fill.changed, false);
  assert.equal(fill.reason, 'completed');
  assert.deepEqual(current, { w: '', r: '10', c: true });
});

test('warm-up, drop and failure rows keep their own targets', () => {
  for (const current of [
    { w: '', r: '', c: false, type: 'W' },
    { w: '', r: '', c: false, type: 'D' },
    { w: '', r: '', c: false, type: 'F' },
    { w: '', r: '', c: false, failure: true },
  ]) {
    const fill = previousValueFill(current, { w: '100', r: '8', c: true }, {
      mode: 'reps', loadMode: 'weighted', basis: 'total', exerciseName: 'Back Squat',
    });
    assert.equal(fill.changed, false, JSON.stringify(current));
    assert.equal(fill.reason, 'special-row', JSON.stringify(current));
  }
});

test('a role-specific row is not filled from an unrelated target', () => {
  const current = { w: '', r: '', c: false, role: 'backoff' };
  const fill = previousValueFill(current, { w: '100', r: '8', c: true }, {
    mode: 'reps', loadMode: 'weighted', basis: 'total', exerciseName: 'Back Squat',
  });
  assert.equal(fill.changed, false);
  assert.equal(fill.reason, 'special-role');
});

test('a mismatched set shape never receives a load or a value', () => {
  // The C1 baseline: a reps history wrote 20 kg onto a time-shaped row before
  // the shape check. The weight now waits for a compatible row.
  const timeRow = previousValueFill(
    { w: '', sec: '', c: false },
    { w: '20', r: '10', c: true },
    { mode: 'time', loadMode: 'weighted', exerciseName: 'Dips' },
  );
  assert.equal(timeRow.changed, false);
  assert.equal(timeRow.reason, 'mode');

  const repRow = previousValueFill(
    { w: '', r: '', c: false },
    { w: '20', sec: 60, c: true, mode: 'time' },
    { mode: 'reps', loadMode: 'weighted', exerciseName: 'Dips' },
  );
  assert.equal(repRow.changed, false);
  assert.equal(repRow.reason, 'mode');

  const carryRow = previousValueFill(
    { w: '', dist: '', c: false },
    { w: '40', r: '10', c: true },
    { mode: 'distance', loadMode: 'weighted', exerciseName: 'Farmer Carry' },
  );
  assert.equal(carryRow.changed, false);
  assert.equal(carryRow.reason, 'mode');
});

test('a compatible time set fills seconds and a compatible carry fills metres', () => {
  const time = previousValueFill(
    { w: '', sec: '', c: false },
    { w: '10', sec: 90, c: true, mode: 'time' },
    { mode: 'time', loadMode: 'weighted', basis: 'total', exerciseName: 'Plank' },
  );
  assert.equal(time.changed, true);
  assert.deepEqual(time.changes, { w: '10', sec: 90 });

  const carry = previousValueFill(
    { w: '', dist: '', c: false },
    { w: '40', dist: '40', c: true, mode: 'distance', basis: 'total' },
    { mode: 'distance', loadMode: 'weighted', basis: 'total', exerciseName: 'Farmer Carry' },
  );
  assert.equal(carry.changed, true);
  assert.deepEqual(carry.changes, { w: '40', dist: '40' });
});

test('numeric, MM:SS and H:MM:SS holds fill canonical finite seconds', () => {
  for (const [raw, expected] of [[90, 90], ['1:30', 90], ['1:02:05', 3725]]) {
    const fill = previousValueFill(
      { w: '', sec: '', c: false },
      { w: '10', sec: raw, c: true, mode: 'time' },
      { mode: 'time', loadMode: 'weighted', basis: 'total', exerciseName: 'Plank' },
    );
    assert.equal(fill.changed, true, String(raw));
    assert.equal(fill.changes.sec, expected, String(raw));
    assert.equal(Number.isFinite(fill.changes.sec), true, String(raw));
  }
});

test('malformed formatted holds are rejected instead of persisting NaN', () => {
  for (const raw of ['90s', '1:xx', '1:60', '0', '-90', '1:2:3:4']) {
    const fill = previousValueFill(
      { w: '', sec: '', c: false },
      { w: '10', sec: raw, c: true, mode: 'time' },
      { mode: 'time', loadMode: 'weighted', basis: 'total', exerciseName: 'Plank' },
    );
    assert.equal(fill.changed, false, String(raw));
    assert.equal(fill.reason, 'malformed', String(raw));
    assert.equal(fill.changes.sec, undefined, String(raw));
  }
});

test('a bodyweight row does not inherit a free-weight load', () => {
  const fill = previousValueFill(
    { w: '', r: '', c: false, loadMode: 'bodyweight', bw: true },
    { w: '20', r: '10', c: true },
    { mode: 'reps', loadMode: 'bodyweight', exerciseName: 'Dips' },
  );
  assert.equal(fill.changed, true);
  assert.equal(fill.changes.w, undefined, 'no load is invented for a bodyweight set');
  assert.equal(fill.changes.r, '10', 'reps are still compatible');
});

test('a changed load basis does not reinterpret the stored number', () => {
  const fill = previousValueFill(
    { w: '', r: '', c: false, basis: 'total' },
    { w: '20', r: '10', c: true, basis: 'each' },
    { mode: 'reps', loadMode: 'weighted', basis: 'total', exerciseName: 'Goblet Squat' },
  );
  assert.equal(fill.changed, true);
  assert.equal(fill.changes.w, undefined, '20 each is not 20 total');
  assert.equal(fill.changes.r, '10');
});

test('malformed row facts fall back to the stored set instead of blocking a valid fill', () => {
  // The DOM mirror can only ever carry the closed vocabulary. An unexpected
  // value (or a test double returning the same word for every attribute) must
  // not be read as an unweighted load mode and silently drop a valid load.
  const fill = previousValueFill(
    { w: '', r: '', c: false },
    { w: '75', r: '8', c: true },
    { mode: 'reps', loadMode: 'reps', basis: 'reps', exerciseName: 'Bench Press' },
  );
  assert.equal(fill.changed, true);
  assert.deepEqual(fill.changes, { w: '75', r: '8' });
});

test('strict validation rejects malformed historical numbers and repetitions', () => {
  const cases = [
    { prior: { w: '100kg', r: '8', c: true }, label: 'weight with a unit suffix' },
    { prior: { w: '-10', r: '8', c: true }, label: 'negative weight' },
    { prior: { w: '100', r: '8.5', c: true }, label: 'fractional reps' },
    { prior: { w: '100', r: '8abc', c: true }, label: 'non-numeric reps' },
    { prior: { w: '100', r: '0', c: true }, label: 'zero reps' },
    { prior: { w: '10', sec: '90s', c: true, mode: 'time' }, label: 'malformed hold time' },
    { prior: { w: '40', dist: '40m', c: true, mode: 'distance' }, label: 'malformed carry distance' },
  ];
  for (const { prior, label } of cases) {
    const fill = previousValueFill({ w: '', r: '', c: false }, prior, {
      mode: prior.mode || 'reps', loadMode: 'weighted', exerciseName: 'Back Squat',
    });
    assert.equal(fill.changed, false, label);
    assert.equal(fill.reason, 'malformed', label);
  }
});

test('a prior row with two live shape fields is ambiguous, not a fill source', () => {
  const fill = previousValueFill(
    { w: '', r: '', c: false },
    { w: '100', r: '8', sec: 90, c: true, mode: 'reps' },
    { mode: 'reps', loadMode: 'weighted', basis: 'total', exerciseName: 'Back Squat' },
  );
  assert.equal(fill.changed, false);
  assert.equal(fill.reason, 'ambiguous-shape');
});

test('ambiguous load context never contributes a load but keeps a valid value', () => {
  for (const prior of [
    { w: '100', r: '8', c: true, loadMode: 'weighted', bw: true },
    { w: '100', r: '8', c: true, basis: 'mystery' },
    { w: '100', r: '8', c: true, loadMode: 'mystery' },
  ]) {
    const fill = previousValueFill({ w: '', r: '', c: false }, prior, {
      mode: 'reps', loadMode: 'weighted', basis: 'total', exerciseName: 'Back Squat',
    });
    assert.equal(fill.changed, true, JSON.stringify(prior));
    assert.equal(fill.changes.w, undefined, JSON.stringify(prior));
    assert.equal(fill.changes.r, '8', JSON.stringify(prior));
  }
});

test('the strict eligibility check never mutates the historical row', () => {
  const prior = { w: '100', r: '8', c: true, rir: 2, mode: 'reps' };
  const before = JSON.stringify(prior);
  previousValueFill({ w: '', r: '', c: false }, prior, {
    mode: 'reps', loadMode: 'weighted', basis: 'total', exerciseName: 'Back Squat',
  });
  assert.equal(JSON.stringify(prior), before);
});

test('missing or malformed inputs are a no-op, not a partial write', () => {
  assert.equal(previousValueFill(null, { w: '1' }).changed, false);
  assert.equal(previousValueFill({ w: '' }, null).changed, false);
  assert.equal(previousValueFill({}, {}).changed, false);
});
