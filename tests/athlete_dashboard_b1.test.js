import test from 'node:test';
import assert from 'node:assert/strict';
import { dashboardSource } from '../prototype/dashboard-core/period.js';
import { buildA2State, PREVIEW_TIMEZONE as tz } from '../prototype/athlete-dashboard-0.42-a2/fixtures.js';

const week = { startISO: '2026-12-21', endISO: '2026-12-27' };

test('B1 mixed modalities preserve known effort and unrated coverage without writes', () => {
  const state = buildA2State('experienced');
  const before = JSON.stringify(state);
  const source = dashboardSource(state, { todayISO: week.endISO, tz });
  const { totals } = source.period(week);
  assert.deepEqual([totals.sessionCount, totals.totalMinutes, totals.loadKnownSessions,
    totals.loadUnknownSessions, totals.loadDisplay.state, totals.loadDisplay.knownLoad],
  [6, 315, 4, 2, 'partial', 1455]);
  assert.equal(JSON.stringify(state), before);
});

test('B1 archived structured volume is included exactly once, only on and after its date', () => {
  const state = buildA2State('golden');
  const read = todayISO => dashboardSource(state, { todayISO, tz }).period(week);
  const prior = read('2026-12-23');
  assert.equal(prior.strengthTotals.volumeKg, 0);
  assert.equal(prior.totals.sessionCount, 0);
  const current = read('2026-12-24');
  assert.equal(current.throughISO, '2026-12-24');
  assert.equal(current.strengthTotals.volumeKg, 2502.5);
  assert.equal(current.strengthTotals.workingSets, 5);
  assert.equal(current.strengthTotals.reps, 60);
  assert.deepEqual(read(week.endISO).strengthTotals, current.strengthTotals);
});

test('B1 rejects reversed and impossible periods', () => {
  const source = dashboardSource(buildA2State('empty'), { todayISO: week.endISO, tz });
  for (const startISO of ['2026-12-28', '2026-02-29', 'invalid']) {
    assert.throws(() => source.period({ ...week, startISO }), RangeError);
  }
});
