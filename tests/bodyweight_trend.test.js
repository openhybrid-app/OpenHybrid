// =============================================================================
// BODYWEIGHT TREND TESTS
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeWeighIns,
  weekStartOf,
  weeklyWeights,
  weightRate,
  rateCorridor,
  rateStatus,
  buildBodyweightModel,
} from '../js/metrics/bodyweight.js';

const entry = (date, weight) => ({ date, weight });

test('normalizeWeighIns keeps valid readings, dedupes dates and sorts', () => {
  const log = [
    entry('2026-11-19', 83.5),
    entry('2026-11-18', '84.1'),
    entry('2026-11-18', 84.0),
    entry('2026-11-17', 0),
    entry('bad', 80),
    entry('2026-11-16', 'x'),
  ];
  assert.deepEqual(normalizeWeighIns(log), [
    { date: '2026-11-18', weight: 84 },
    { date: '2026-11-19', weight: 83.5 },
  ]);
});

test('weekStartOf respects Monday and Sunday starts', () => {
  assert.equal(weekStartOf('2026-11-19', 'mon'), '2026-11-16');
  assert.equal(weekStartOf('2026-11-19', 'sun'), '2026-11-15');
});

test('weeklyWeights averages each calendar week and compares means', () => {
  const log = [
    entry('2026-11-09', 85), entry('2026-11-11', 84),
    entry('2026-11-16', 84), entry('2026-11-19', 83),
  ];
  const weeks = weeklyWeights(log, 'mon');
  assert.equal(weeks.length, 2);
  assert.equal(weeks[0].key, '2026-11-16');
  assert.equal(weeks[0].avg, 83.5);
  assert.equal(weeks[0].delta, -1);
  assert.equal(weeks[1].avg, 84.5);
  assert.equal(weeks[1].delta, null);
  assert.deepEqual(weeks[0].entries.map((e) => e.date), ['2026-11-19', '2026-11-16']);
});

test('weightRate needs six readings across at least ten days', () => {
  const sparse = [
    entry('2026-11-01', 85), entry('2026-11-04', 84.8), entry('2026-11-07', 84.6),
    entry('2026-11-10', 84.4), entry('2026-11-13', 84.2),
  ];
  const notEnough = weightRate(sparse, { now: Date.parse('2026-11-19T12:00:00') });
  assert.equal(notEnough.enough, false);
  assert.equal(notEnough.n, 5);

  const enough = weightRate([...sparse, entry('2026-11-16', 84)], { now: Date.parse('2026-11-19T12:00:00') });
  assert.equal(enough.enough, true);
  assert.ok(enough.perWeek < 0);
  assert.ok(enough.pct < 0);
});

test('rateCorridor normalises directions and signed bounds', () => {
  assert.deepEqual(rateCorridor({ dir: 'lose', by: '%', lo: 0.5, hi: 1 }), {
    dir: 'lose', by: '%', min: -1, max: -0.5,
  });
  assert.deepEqual(rateCorridor({ dir: 'gain', by: 'w', lo: 1, hi: 0.25 }), {
    dir: 'gain', by: 'w', min: 0.25, max: 1,
  });
  assert.deepEqual(rateCorridor({ dir: 'hold', by: '%', hi: 0.25 }), {
    dir: 'hold', by: '%', min: -0.25, max: 0.25,
  });
  assert.equal(rateCorridor({ dir: 'lose', lo: 0, hi: 0 }), null);
});

test('rateStatus says on pace, slow, fast or off', () => {
  const rate = (perWeek, pct) => ({ enough: true, perWeek, pct });
  assert.equal(rateStatus(rate(-0.7, -0.8), { dir: 'lose', by: '%', lo: 0.5, hi: 1 }), 'in');
  assert.equal(rateStatus(rate(-0.2, -0.2), { dir: 'lose', by: '%', lo: 0.5, hi: 1 }), 'slow');
  assert.equal(rateStatus(rate(-1.2, -1.4), { dir: 'lose', by: '%', lo: 0.5, hi: 1 }), 'fast');
  assert.equal(rateStatus(rate(0.1, 0.1), { dir: 'hold', by: '%', hi: 0.25 }), 'in');
  assert.equal(rateStatus(rate(0.5, 0.6), { dir: 'hold', by: '%', hi: 0.25 }), 'off');
});

test('buildBodyweightModel filters the range, carries the goal and unit', () => {
  // ST6: the model carries CANONICAL KILOGRAMS and the display unit; views
  // convert through formatWeight/fromCanonicalWeight exactly once.
  const state = {
    settings: {
      weightUnit: 'lbs', weekStartDay: 'mon', targetWeight: 81.6,
      rateGoal: { dir: 'lose', by: 'w', lo: 0.2, hi: 0.5 },
      bodyWeightLog: [],
    },
    bodyWeightLog: [
      entry('2026-08-01', 90.7), entry('2026-11-01', 86.2), entry('2026-11-19', 83.9),
    ],
  };
  const model = buildBodyweightModel(state, { now: Date.parse('2026-11-19T12:00:00'), rangeDays: 30 });
  assert.equal(model.unit, 'lb');
  assert.equal(model.targetWeight, 81.6, 'the goal stays canonical kilograms');
  assert.deepEqual(model.points.map((p) => p.date), ['2026-11-01', '2026-11-19']);
  assert.equal(model.latest.weight, 83.9);
  assert.equal(model.weekly.length, 2);
  // `lose` keeps a signed min/max corridor in the stored unit.
  assert.ok(Math.abs(model.corridor.min - -0.5) < 0.001, `corridor min ${model.corridor.min}`);
});

test('weigh-ins validate real calendar dates and bounded decimal values before deduping', () => {
  const log = [
    { date: '2026-02-28', weight: 80 },
    { date: '2026-02-28', weight: '80.55' },
    { date: '2026-02-28', weight: '80kg' },
    { date: '2026-02-28', weight: true },
    { date: '2026-02-28', weight: 501 },
    { date: '2026-02-28', weight: NaN },
    { date: '2026-02-30', weight: 81 },
    { date: '2026-02-29', weight: 82 },
  ];
  assert.deepEqual(normalizeWeighIns(log), [{ date: '2026-02-28', weight: 80.55 }]);
});

test('malformed imported weigh-ins cannot crash Weight trend or replace valid readings', () => {
  const hostile = {
    date: '2026-02-28',
    get weight() { throw new Error('bad import'); },
  };
  const log = [null, 'nope', { date: '2026-02-28', weight: 80 }, hostile, { date: '2026-02-28', weight: {} }];
  assert.doesNotThrow(() => normalizeWeighIns(log));
  assert.deepEqual(normalizeWeighIns(log), [{ date: '2026-02-28', weight: 80 }]);
  assert.doesNotThrow(() => weightRate(log, { now: Date.parse('2026-03-01T12:00:00') }));
});

test('the 21-day window uses local calendar days across both Sydney DST transitions', () => {
  // DST ends in Sydney on 5 April 2026. The window ends on 6 April and starts
  // on 17 March (inclusive); DST must not move either boundary or the slope.
  const endLog = [[0, 80], [3, 79.7], [6, 79.4], [9, 79.1], [12, 78.8], [15, 78.5], [18, 78.2], [20, 78.0]]
    .map(([offset, weight]) => ({ date: new Date(Date.UTC(2026, 2, 17 + offset)).toISOString().slice(0, 10), weight }));
  const endRate = weightRate(endLog, { now: Date.parse('2026-04-06T09:00:00+10:00'), tz: 'Australia/Sydney' });
  assert.equal(endRate.from, '2026-03-17');
  assert.equal(endRate.to, '2026-04-06');
  assert.equal(endRate.n, 8);
  assert.ok(Math.abs(endRate.perWeek - -0.7) < 1e-9, `Sydney DST end rate ${endRate.perWeek}`);

  // DST starts in Sydney on 4 October 2026. Same calendar sequence, same slope.
  const startLog = [[0, 80], [3, 79.7], [6, 79.4], [9, 79.1], [12, 78.8], [15, 78.5], [18, 78.2], [20, 78.0]]
    .map(([offset, weight]) => ({ date: new Date(Date.UTC(2026, 8, 15 + offset)).toISOString().slice(0, 10), weight }));
  const startRate = weightRate(startLog, { now: Date.parse('2026-10-05T09:00:00+11:00'), tz: 'Australia/Sydney' });
  assert.equal(startRate.from, '2026-09-15');
  assert.equal(startRate.to, '2026-10-05');
  assert.equal(startRate.n, 8);
  assert.ok(Math.abs(startRate.perWeek - -0.7) < 1e-9, `Sydney DST start rate ${startRate.perWeek}`);
});

test('the window edges are inclusive and one day outside is excluded', () => {
  const log = [
    { date: '2026-03-16', weight: 80.3 },
    { date: '2026-03-17', weight: 80.2 },
    { date: '2026-03-20', weight: 79.9 },
    { date: '2026-03-24', weight: 79.5 },
    { date: '2026-03-28', weight: 79.1 },
    { date: '2026-04-01', weight: 78.7 },
    { date: '2026-04-06', weight: 78.1 },
    { date: '2026-04-07', weight: 78.0 },
  ];
  const rate = weightRate(log, { now: Date.parse('2026-04-06T12:00:00+10:00'), tz: 'Australia/Sydney' });
  assert.equal(rate.from, '2026-03-17');
  assert.equal(rate.to, '2026-04-06');
  assert.equal(rate.n, 6);
  assert.equal(rate.spanDays, 20);
});

test('the seven-day average uses the corrected, valid readings ending today', () => {
  const bodyWeightLog = [
    entry('2026-11-12', 300),
    entry('2026-11-13', 86),
    entry('2026-11-16', 89),
    entry('2026-11-16', '85'),
    entry('2026-11-16', true),
    entry('2026-11-17', 700),
    entry('2026-11-19', 84),
    entry('2026-11-20', 400),
  ];
  const now = Date.parse('2026-11-19T00:15:00+11:00');
  for (const rangeDays of [1, 30, 0]) {
    const model = buildBodyweightModel({ bodyWeightLog }, { now, rangeDays, tz: 'Australia/Sydney' });
    assert.equal(model.average7, 85);
    assert.equal(model.latest.weight, 84);
  }
  const old = buildBodyweightModel({ bodyWeightLog: bodyWeightLog.slice(0, 1) }, { now, tz: 'Australia/Sydney' });
  assert.equal(old.average7, null, 'an old latest value is not a seven-day average');
});
