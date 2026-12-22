// @ts-check
import test from 'node:test';
import assert from 'node:assert/strict';
import { estimateSessionDuration, durationEstimateLabel } from '../js/workout/session-duration.js';

const PROGRAM = {
  id: 'dur_test', totalWeeks: 4,
  days: {
    mon: { title: 'Upper', lifts: ['Barbell Bench Press', 'Barbell Row'], runs: 'Rest', desc: '' },
    tue: { title: 'Run', lifts: [], runs: 'Easy 5 km', desc: '' },
  },
  weeklyVolModifiers: { '1': { sets: 3, reps: 8 } },
  prescriptions: {
    mon: {
      'Barbell Bench Press': { sets: 4, reps: 8, restSec: 120 },
      'Barbell Row': { sets: 3, reps: 8, restSec: 90 },
    },
  },
};

test('prescription estimate sums sets, rest and setup then rounds to 5 minutes with an ~ label', () => {
  const result = estimateSessionDuration({ currentWeek: '1' }, PROGRAM, 'mon');
  assert.ok(result);
  assert.equal(result.source, 'prescription');
  assert.equal(result.range, null);
  assert.equal(result.minutes % 5, 0);
  // 6 min setup + (4*(40+120) + 3*(40+90))s = 360 + 640 + 390 = 1390s ≈ 25 min rounded.
  assert.equal(result.minutes, 25);
  assert.equal(durationEstimateLabel(result), '~25 min est.');
});

test('an authored programme session window wins and is labelled as a range', () => {
  const program = { ...PROGRAM, sessionDurationMinutes: { min: 50, max: 70 } };
  const result = estimateSessionDuration({ currentWeek: '1' }, program, 'mon');
  assert.equal(result?.source, 'program');
  assert.deepEqual(result?.range, { min: 50, max: 70 });
  assert.equal(result?.minutes, 60);
  assert.equal(durationEstimateLabel(result), '50–70 min est.');
});

test('run-only and rest days never invent a duration; invalid inputs stay null', () => {
  assert.equal(estimateSessionDuration({ currentWeek: '1' }, PROGRAM, 'tue'), null);
  assert.equal(estimateSessionDuration({ currentWeek: '1' }, PROGRAM, 'wed'), null);
  assert.equal(estimateSessionDuration(null, PROGRAM, 'mon'), null);
  assert.equal(estimateSessionDuration({}, null, 'mon'), null);
  assert.equal(estimateSessionDuration({}, PROGRAM, ''), null);
  assert.equal(durationEstimateLabel(null), '');
  assert.equal(durationEstimateLabel({ minutes: 0, range: null }), '');
});

test('a run-only day returns null even when the programme declares authored strength windows', () => {
  const program = { ...PROGRAM, sessionDurationMinutes: { min: 30, max: 30 } };
  const run = estimateSessionDuration({ currentWeek: '1' }, program, 'tue');
  assert.equal(run, null, 'run time is not invented even when strength windows exist');
  assert.equal(durationEstimateLabel({ minutes: 45, range: { min: 45, max: 45 } }), '~45 min est.');
});
