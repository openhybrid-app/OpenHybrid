// =============================================================================
// A4 — rep-range and effort mix
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildIntensityMix, buildSetEffort } from '../js/analytics/intensity-mix.js';
import { resolveRange } from '../js/analytics/ranges.js';

const range = resolveRange('30d', '2026-11-24');
const state = (setsByDate) => ({
  settings: { weightUnit: 'kg' },
  weeks: Object.fromEntries(Object.entries(setsByDate).map(([date, sets], index) => [String(index + 1), {
    dates: { mon: date },
    lifts: { mon: { 'Bench Press': sets } },
    runs: {}, runSessions: {}, gymStats: {},
  }])),
});
const rep = (r, extra = {}) => ({ c: true, w: '80', r: String(r), ...extra });

test('rep ranges and effort bands are counted from completed working sets', () => {
  const model = buildIntensityMix(state({
    '2026-11-20': [rep(2), rep(5), rep(5), rep(10), rep(15), rep(10, { rir: '2' }), rep(5, { rir: '0' }), rep(10, { rir: '4' })],
  }), { range, goal: 'hybrid' });
  assert.equal(model.totalRepSets, 8);
  const byKey = Object.fromEntries(model.repBands.map((band) => [band.key, band.count]));
  assert.deepEqual(byKey, { max: 1, strength: 3, hypertrophy: 3, endurance: 1 });
  assert.equal(Math.round(model.repBands.reduce((sum, band) => sum + band.sharePct, 0) * 10) / 10, 100);
  assert.equal(model.ratedSets, 3);
  assert.equal(model.unratedSets, 5);
  const effort = Object.fromEntries(model.effortBands.map((band) => [band.key, band.count]));
  assert.deepEqual(effort, { max: 1, hard: 1, moderate: 1 });
  assert.equal(Math.round(model.effortBands.reduce((sum, band) => sum + band.sharePct, 0) * 10) / 10, 100);
});

test('warm-ups are ignored and a hold has no reps but keeps its effort', () => {
  const warm = { c: true, w: '40', r: '10', type: 'W' };
  const hold = { c: true, mode: 'time', sec: '60', w: '20', rir: '1' };
  const model = buildIntensityMix(state({ '2026-11-20': [warm, hold, rep(5), rep(5), rep(5), rep(5), rep(5)] }), { range });
  assert.equal(model.totalRepSets, 5, 'five rep sets; the hold is not a rep range');
  assert.equal(model.ratedSets, 1, 'the hold carries RIR into the effort mix');
});

test('the goal line states the observed mix without prescribing', () => {
  const strength = buildIntensityMix(state({
    '2026-11-20': [rep(2), rep(3), rep(5), rep(5), rep(5)],
  }), { range, goal: 'strength' });
  assert.match(strength.goalFit.text, /1–6 strength range/);
  assert.doesNotMatch(strength.goalFit.text, /add|should|must/i);

  const highRep = buildIntensityMix(state({
    '2026-11-20': [rep(10), rep(10), rep(12), rep(15), rep(15)],
  }), { range, goal: 'strength' });
  assert.match(highRep.goalFit.text, /most sets are above 6 reps/i);
});

test('a small sample reports counts instead of a mix', () => {
  const model = buildIntensityMix(state({ '2026-11-20': [rep(5), rep(10)] }), { range });
  assert.equal(model.hasRepMix, false);
  assert.equal(model.goalFit, null);
});

test('IM3 coverage counts every eligible set but only explicit ratings split', () => {
  const model = buildSetEffort(state({
    '2026-11-02': [
      rep(5, { rir: '0' }),
      rep(5, { rpe: '8' }),
      rep(5, { failure: true }),
      rep(5),
      rep(5, { rir: '4' }),
      rep(5, { rir: '11', rpe: '8' }),
      rep(5, { rir: true, rpe: '7' }),
      { c: true, mode: 'time', sec: '60', rir: '1.5' },
      { c: true, w: '40', r: '10', type: 'W' },
    ],
    '2026-11-10': [rep(5, { rir: '2' }), rep(5, { rir: '3' }), rep(5, { rir: '1' })],
    '2026-11-17': [rep(5, { rir: '1' }), rep(5, { rir: '3.5' }), rep(5, { rir: '5' })],
  }), { range });

  assert.equal(model.totalSets, 14, 'warm-up excluded, hold included');
  assert.equal(model.ratedSets, 11);
  assert.equal(model.unratedSets, 3);
  assert.equal(model.failureOnly, 1);
  assert.equal(model.recordedCount, 9);
  assert.equal(model.estimatedCount, 2);
  assert.equal(model.cappedCount, 1);
  assert.deepEqual(model.counts, { zeroToOne: 3, overOneToThree: 5, overThree: 3 });
  assert.equal(model.atMost3, 8);
  assert.equal(model.shareAtMost3, 73);
  assert.equal(model.meanRir, 2.3);
  assert.equal(model.meanIsLowerBound, true);
  assert.equal(model.hasSplit, true);
  assert.equal(model.trend.granularity, 'week');
  assert.equal(model.trend.buckets.length, 5);
  assert.equal(model.trend.hasTrend, true);
  const active = model.trend.buckets.filter((bucket) => bucket.logged > 0);
  assert.deepEqual(active.map((bucket) => [bucket.key, bucket.logged, bucket.rated, bucket.atMost3]), [
    ['2026-11-02', 8, 5, 4],
    ['2026-11-09', 3, 3, 3],
    ['2026-11-16', 3, 3, 1],
  ]);
  assert.equal(model.trend.buckets[0].partial, false, '26 Oct is itself a Monday');
  assert.equal(model.trend.buckets.at(-1).partial, true, 'the window clips the current week');
});

test('IM3 direct out-of-domain RIR is unrated and does not fall back to RPE', () => {
  const model = buildSetEffort(state({
    '2026-11-20': [rep(5, { rir: '11', rpe: '6' }), rep(5, { rir: '-1', rpe: '6' })],
  }), { range });
  assert.equal(model.totalSets, 2);
  assert.equal(model.ratedSets, 0);
  assert.equal(model.trend.hasTrend, false);
});

test('IM3 All chooses months until the record spans more than 24 months', () => {
  const all = resolveRange('all', '2026-01-10');
  const short = buildSetEffort(state({
    '2025-01-10': [rep(5, { rir: '2' }), rep(5, { rir: '3' }), rep(5, { rir: '1' })],
    '2026-01-10': [rep(5, { rir: '2' }), rep(5, { rir: '3' }), rep(5, { rir: '1' })],
  }), { range: all });
  assert.equal(short.trend.granularity, 'month');

  const long = buildSetEffort(state({
    '2023-01-10': [rep(5, { rir: '2' }), rep(5, { rir: '3' }), rep(5, { rir: '1' })],
    '2026-01-10': [rep(5, { rir: '2' }), rep(5, { rir: '3' }), rep(5, { rir: '1' })],
  }), { range: all });
  assert.equal(long.trend.granularity, 'year');
});

test('TI2 effort evidence uses the shared denominator: unrated working sets still count', () => {
  // Two rated sets out of four working sets is exactly 50% coverage. The
  // strength-coaching selector consumes this same completed-set denominator;
  // it must not shrink to only the rated rows.
  const model = buildSetEffort(state({
    '2026-11-20': [
      rep(5, { rir: '0' }),
      rep(5, { rir: '1' }),
      rep(5),
      rep(5),
    ],
  }), { range });
  assert.equal(model.totalSets, 4);
  assert.equal(model.ratedSets, 2);
  assert.equal(model.unratedSets, 2);
  assert.equal(model.counts.zeroToOne, 2);
});

test('TI2 explicit ratings: a failure flag alone is not a rating and cannot supply coverage', () => {
  const model = buildSetEffort(state({
    '2026-11-20': [
      rep(5, { failure: true }),
      rep(5),
      rep(5),
      rep(5),
    ],
  }), { range });
  assert.equal(model.totalSets, 4);
  assert.equal(model.ratedSets, 0);
  assert.equal(model.failureOnly, 1);
  assert.equal(model.hasRatings, false);
});
