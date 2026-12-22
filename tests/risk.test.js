import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assessOvertrainingRisk, riskSignature } from '../js/brain/risk.js';

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const iso = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); };

const model = (over = {}) => ({
  load: { hasData: true, acwr: 0.9, tsb: 0 },
  ready: { hasData: true, score: 70, confidence: 'high' },
  baseline: { sufficient: true, status: 'established' },
  ...over,
});

test('calm athlete → no risk', () => {
  const a = assessOvertrainingRisk(model(), { currentWeek: '2', weeks: {} }, DAYS);
  assert.equal(a.level, 'none');
  assert.deepEqual(a.signals, []);
  assert.equal(riskSignature(a), '');
});

test('ACWR spike alone is watch, not a high-fatigue escalation; a corroborating signal escalates high', () => {
  const alone = assessOvertrainingRisk(model({ load: { hasData: true, acwr: 1.6, tsb: -5 } }), { currentWeek: '2', weeks: {} }, DAYS);
  assert.equal(alone.level, 'watch');
  assert.ok(alone.signals.some(s => s.key === 'acwrSpike'));
  assert.doesNotMatch(alone.headline, /Overtraining risk/);

  const stacked = assessOvertrainingRisk(model({ load: { hasData: true, acwr: 1.6, tsb: -30 } }), { currentWeek: '2', weeks: {} }, DAYS);
  assert.equal(stacked.level, 'high');
  assert.match(stacked.headline, /Overtraining risk/);
  assert.match(stacked.advice, /deload/i);
  assert.ok(stacked.signals.some(s => s.key === 'acwrSpike'));
  assert.ok(stacked.signals.some(s => s.key === 'deepFatigue'));
});

test('an early dated baseline suppresses load signals even when ATL/CTL look extreme', () => {
  const firstWeek = {
    currentWeek: '1', weeks: { '1': {
      dates: { mon: '2026-11-23' }, gymRpe: { mon: '7' }, gymStats: { mon: { time: '38:00' } },
      lifts: { mon: { Squat: [{ c: true, w: '60', r: '5' }] } }, runs: {},
    } },
  };
  const a = assessOvertrainingRisk({
    load: { hasData: true, acwr: 2.4, tsb: -40 },
    ready: { hasData: false, score: null, confidence: 'none' },
  }, firstWeek, DAYS, { todayISO: '2026-11-25' });
  assert.equal(a.level, 'none');
  assert.deepEqual(a.signals, []);
  assert.equal(a.baseline.status, 'first-session');
  assert.equal(a.baselineBuilding, true);
});

test('two moderate signals stack to high; one alone is only watch', () => {
  // Elevated ACWR (1) + readiness dip (1) = 2 → watch
  const watch = assessOvertrainingRisk(model({ load: { hasData: true, acwr: 1.35, tsb: -5 }, ready: { hasData: true, score: 50, confidence: 'high' } }), { currentWeek: '2', weeks: {} }, DAYS);
  assert.equal(watch.level, 'watch');
  // Deep fatigue (2) + low readiness (2) = 4 → high
  const high = assessOvertrainingRisk(model({ load: { hasData: true, acwr: 1.0, tsb: -30 }, ready: { hasData: true, score: 35, confidence: 'high' } }), { currentWeek: '2', weeks: {} }, DAYS);
  assert.equal(high.level, 'high');
});

test('low-confidence readiness cannot raise risk', () => {
  const a = assessOvertrainingRisk(model({
    load: { hasData: true, acwr: 1.0, tsb: 0 },
    ready: { hasData: true, score: 10, confidence: 'low' },
  }), { currentWeek: '2', weeks: {} }, DAYS);
  assert.equal(a.level, 'none');
  assert.ok(!a.signals.some((signal) => /readiness/i.test(signal.key)));
});

test('one bad sleep night is not sleep debt', () => {
  const state = { currentWeek: '2', weeks: {}, healthConnect: { sleep: [
    { date: iso(0), totalHours: 4.5 },
  ] } };
  const a = assessOvertrainingRisk(model(), state, DAYS);
  assert.ok(!a.signals.some((signal) => signal.key === 'sleepDebt'));
});

test('stale sleep nights are not treated as current sleep debt', () => {
  const state = { currentWeek: '2', weeks: {}, healthConnect: { sleep: [
    { date: iso(20), totalHours: 4.5 },
    { date: iso(21), totalHours: 5 },
    { date: iso(22), totalHours: 5.5 },
  ] } };
  const a = assessOvertrainingRisk(model(), state, DAYS);
  assert.ok(!a.signals.some((signal) => signal.key === 'sleepDebt'));

  // Three short nights ending 3+ days ago are stale even though they sit inside
  // the 6-day window: readiness excludes readings older than two local days.
  const recentlyStale = { currentWeek: '2', weeks: {}, healthConnect: { sleep: [
    { date: iso(3), totalHours: 5.2 },
    { date: iso(4), totalHours: 5.4 },
    { date: iso(5), totalHours: 5.6 },
  ] } };
  const b = assessOvertrainingRisk(model(), recentlyStale, DAYS);
  assert.ok(!b.signals.some((signal) => signal.key === 'sleepDebt'));

  // The optional date option pins the freshness window for deterministic use.
  const fixed = { currentWeek: '2', weeks: {}, healthConnect: { sleep: [
    { date: '2026-01-15', totalHours: 5.2 },
    { date: '2026-01-14', totalHours: 5.4 },
    { date: '2026-01-13', totalHours: 5.6 },
  ] } };
  assert.ok(assessOvertrainingRisk(model(), fixed, DAYS, { todayISO: '2026-01-15' })
    .signals.some((signal) => signal.key === 'sleepDebt'));
  assert.ok(!assessOvertrainingRisk(model(), fixed, DAYS, { todayISO: '2026-01-18' })
    .signals.some((signal) => signal.key === 'sleepDebt'));
});

test('optional ignoreSignals evaluates the remaining risk signals through the same thresholds', () => {
  const state = { currentWeek: '2', weeks: { '2': { gymRpe: { mon: '9', wed: '8', fri: '8' }, runs: {} } } };
  const full = assessOvertrainingRisk(model({ load: { hasData: true, acwr: 1.0, tsb: 0 } }), state, DAYS);
  assert.equal(full.level, 'watch');
  assert.ok(full.signals.some((signal) => signal.key === 'highRpeStreak'));
  const filtered = assessOvertrainingRisk(
    model({ load: { hasData: true, acwr: 1.0, tsb: 0 } }), state, DAYS, { ignoreSignals: ['highRpeStreak'] },
  );
  assert.equal(filtered.level, 'none');
  assert.deepEqual(filtered.signals, []);
});

test('sleep debt read from health log', () => {
  const state = { currentWeek: '2', weeks: {}, healthConnect: { sleep: [
    { date: iso(0), totalHours: 5.2 }, { date: iso(1), totalHours: 5.5 }, { date: iso(2), totalHours: 5.8 },
  ] } };
  const a = assessOvertrainingRisk(model({ load: { hasData: true, acwr: 1.35, tsb: 0 } }), state, DAYS);
  assert.ok(a.signals.some(s => s.key === 'sleepDebt'));
  assert.equal(a.level, 'watch'); // elevated(1) + sleepDebt(2) = 3 → watch (needs ≥4 for high)
});

test('Hybrid Score sliding needs 3 consecutive declines AND a low latest', () => {
  const declining = { currentWeek: '2', weeks: {}, hybridScore: { history: [
    { date: iso(3), score: 70 }, { date: iso(2), score: 62 }, { date: iso(1), score: 54 }, { date: iso(0), score: 48 },
  ] } };
  const a = assessOvertrainingRisk(model({ load: { hasData: true, acwr: 1.35 } }), declining, DAYS);
  assert.ok(a.signals.some(s => s.key === 'scoreSlide'));
  // A decline that stays high is NOT a signal.
  const highDecline = { currentWeek: '2', weeks: {}, hybridScore: { history: [
    { date: iso(3), score: 95 }, { date: iso(2), score: 92 }, { date: iso(1), score: 88 }, { date: iso(0), score: 84 },
  ] } };
  const b = assessOvertrainingRisk(model(), highDecline, DAYS);
  assert.ok(!b.signals.some(s => s.key === 'scoreSlide'));
});

test('high-RPE streak from logged sessions', () => {
  const state = { currentWeek: '2', weeks: { '2': {
    gymRpe: { mon: '9', wed: '8', fri: '8' },
    runs: {},
  } } };
  const a = assessOvertrainingRisk(model({ load: { hasData: true, acwr: 1.0, tsb: -26 } }), state, DAYS);
  assert.ok(a.signals.some(s => s.key === 'highRpeStreak'));
  assert.equal(a.level, 'high'); // deepFatigue(2) + highRpeStreak(2) = 4
});

test('signature is stable + set-based; changes when signals change', () => {
  const s1 = assessOvertrainingRisk(model({ load: { hasData: true, acwr: 1.6, tsb: -30 } }), { currentWeek: '2', weeks: {} }, DAYS);
  const sig1 = riskSignature(s1);
  assert.ok(sig1.includes('acwrSpike'));
  assert.ok(sig1.includes('deepFatigue'));
  assert.equal(sig1, riskSignature(s1)); // deterministic
  const s2 = assessOvertrainingRisk(model({ load: { hasData: true, acwr: 1.6, tsb: 0 } }), { currentWeek: '2', weeks: {} }, DAYS);
  assert.notEqual(riskSignature(s2), sig1); // deepFatigue gone → different condition
});

test('deloadPlanned softens the copy', () => {
  const a = assessOvertrainingRisk(model({ load: { hasData: true, acwr: 1.6, tsb: -30 } }), { currentWeek: '4', deloadApplied: '4', weeks: {} }, DAYS);
  assert.equal(a.level, 'high');
  assert.equal(a.deloadPlanned, true);
  assert.match(a.headline, /stay in recovery/i);
  assert.doesNotMatch(a.advice, /Take a deload week now/);
});
