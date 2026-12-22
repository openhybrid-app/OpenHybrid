// =============================================================================
// READINESS BAND — the Progress home for a designated headline metric.
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildReadinessBandModel } from '../js/analytics/readiness-band.js';
import { renderReadiness } from '../js/analytics/views/view-readiness.js';

const TODAY = '2026-11-29';

function withLoadHistory(base) {
  const weeks = { ...(base.weeks || {}) };
  const start = new Date(`${TODAY}T12:00:00Z`);
  for (let i = 0; i < 8; i += 1) {
    const date = new Date(start);
    date.setUTCDate(date.getUTCDate() - 28 + Math.round((28 * i) / 7));
    weeks[`baseline_fixture_${i}`] = {
      dates: { mon: date.toISOString().slice(0, 10) }, lifts: { mon: { Squat: [{ c: true, w: '100', r: '5' }] } },
      gymRpe: { mon: '8' }, gymStats: { mon: { time: '45:00' } }, runs: {},
    };
  }
  return { ...base, weeks };
}

test('the band is today-scoped and names the real date', () => {
  const model = buildReadinessBandModel({ settings: {}, loadMetrics: {} }, { todayISO: TODAY });
  assert.equal(model.todayISO, TODAY);
  assert.equal(model.dateLabel, '29 Nov');
  assert.equal(model.hasData, false);
});

test('an early baseline band offers calm building copy and the check-in instead of a false score', () => {
  const model = buildReadinessBandModel({ settings: {}, loadMetrics: {} }, { todayISO: TODAY });
  const html = renderReadiness(model);
  assert.match(html, /data-band="readiness"/);
  assert.match(html, /Building your baseline/);
  assert.match(html, /Keep logging your workouts so we can learn your usual training load/);
  assert.match(html, /data-action="open-wellness-checkin"/);
  assert.match(html, /data-context="recovery"/, 'the header still opens the Recovery & load detail');
  assert.doesNotMatch(html, /15\/100/, 'no alarming numeric score');
});

test('a filled band states the score, confidence, limiting signal and signals used', () => {
  const model = buildReadinessBandModel(withLoadHistory({
    settings: {},
    wellnessLog: [{ date: TODAY, sleep: 7.5, mood: 2, soreness: 4 }],
    healthConnect: { sleep: [{ date: TODAY, totalHours: 7 }] },
    loadMetrics: { atl: 60, ctl: 70 },
  }), { todayISO: TODAY });

  assert.equal(model.hasData, true);
  assert.ok(model.score >= 0 && model.score <= 100);
  assert.equal(model.inputCount, 3);
  assert.equal(model.checkInDone, true);
  assert.equal(model.limiting, 'Wellness check-in');

  const html = renderReadiness(model);
  assert.match(html, /pg-band__value/);
  assert.match(html, new RegExp(String(model.score)));
  assert.match(html, /\/100/);
  assert.match(html, /3 signals/);
  assert.match(html, /is limiting/);
  assert.match(html, /Check-in logged today/);
  assert.doesNotMatch(html, /data-action="open-wellness-checkin"/, 'no duplicate check-in when it is done');
});

test('a missing check-in is the band\'s one action', () => {
  const model = buildReadinessBandModel(withLoadHistory({
    settings: {},
    wellnessLog: [],
    healthConnect: { sleep: [{ date: TODAY, totalHours: 7 }] },
    loadMetrics: { atl: 60, ctl: 70 },
  }), { todayISO: TODAY });
  assert.equal(model.checkInDone, false);
  const html = renderReadiness(model);
  assert.match(html, /data-action="open-wellness-checkin"/);
  assert.match(html, /Log wellness check-in/);
});

test('signals listed are the ones that actually scored', () => {
  const model = buildReadinessBandModel(withLoadHistory({
    settings: {},
    wellnessLog: [{ date: TODAY, sleep: 7.5, mood: 4, soreness: 2 }],
    healthConnect: { sleep: [{ date: '2026-11-20', totalHours: 3 }] },
    loadMetrics: { atl: 60, ctl: 70 },
  }), { todayISO: TODAY });
  const labels = model.signals.map((item) => item.label);
  assert.ok(labels.includes('Load'));
  assert.equal(labels.includes('Sleep'), false, 'the stale sleep reading is not advertised');
});

test('the error state names the failure and keeps a retry', () => {
  const html = renderReadiness(null, { error: 'boom' });
  assert.match(html, /pg-state--error/);
  assert.match(html, /Try again/);
  assert.match(html, /boom/);
});


test('sleep reading in the band is rounded to one decimal (no binary float tail)', () => {
  const model = buildReadinessBandModel(withLoadHistory({
    settings: {},
    wellnessLog: [{ date: TODAY, sleep: 7.5, mood: 2, soreness: 4 }],
    healthConnect: { sleep: [{ date: TODAY, totalHours: 6.6000000000000005 }] },
    loadMetrics: { atl: 60, ctl: 70 },
  }), { todayISO: TODAY });
  const sleep = model.signals.find((item) => item.label === 'Sleep');
  assert.equal(sleep?.value, '6.6 h');
});
