// @ts-check
// =============================================================================
// Athlete Dashboard 0.42.1 — remediation range semantics and option contract
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ANALYTICS_RANGE_OPTIONS,
  COMPLETED_WEEK_RANGES,
  PRIMARY_ANALYTICS_RANGE_IDS,
  resolveAnalyticsRange,
} from '../js/dashboard/analytics-model.js';

const TODAY = '2026-12-30';

test('primary range controls are 1W/1M/3M/6M/1Y/All/Custom with stable IDs and labels', () => {
  assert.deepEqual(PRIMARY_ANALYTICS_RANGE_IDS, ['7d', '30d', '3m', '6m', '1y', 'all', 'custom']);
  const primaryOptions = ANALYTICS_RANGE_OPTIONS.filter((option) => PRIMARY_ANALYTICS_RANGE_IDS.includes(option.id));
  assert.deepEqual(primaryOptions.map((option) => option.label), ['1W', '1M', '3M', '6M', '1Y', 'All', 'Custom']);
  assert.deepEqual(COMPLETED_WEEK_RANGES.map((entry) => entry.id), ['4w', '8w', '12w', '26w', '52w']);
  for (const option of primaryOptions) assert.equal(typeof option.longLabel, 'string');
});

test('6M is a new rolling 180-day window with equal-length previous period and historical anchoring', () => {
  const current = resolveAnalyticsRange('6m', TODAY);
  assert.equal(current.range.id, '6m');
  assert.equal(current.range.kind, 'rolling');
  assert.equal(current.range.days, 180);
  assert.equal(current.range.startISO, '2026-07-04');
  assert.equal(current.range.endISO, '2026-12-30');
  assert.equal(current.range.label, 'Last 6 months');
  assert.equal(current.previous.days, 180);
  assert.equal(current.previous.endISO, '2026-07-03');
  assert.equal(current.previous.startISO, '2026-01-05');
  const previousAnchor = resolveAnalyticsRange('6m', TODAY, { anchorOffset: -1 });
  assert.equal(previousAnchor.range.endISO, '2026-07-03');
  assert.equal(previousAnchor.range.startISO, '2026-01-05');
  assert.equal(previousAnchor.canGoNext, true);
});

test('existing rolling and completed-week calculations retain their exact definitions', () => {
  const rolling = resolveAnalyticsRange('30d', TODAY);
  assert.equal(rolling.range.days, 30);
  assert.equal(rolling.range.startISO, '2026-12-01');
  assert.equal(rolling.range.endISO, '2026-12-30');
  assert.equal(rolling.previous.startISO, '2026-11-01');
  assert.equal(rolling.previous.endISO, '2026-11-30');
  const completed = resolveAnalyticsRange('8w', TODAY);
  assert.equal(completed.range.kind, 'completed-weeks');
  assert.equal(completed.range.weeks, 8);
  assert.equal(completed.range.endISO, '2026-12-27');
  assert.equal(completed.range.startISO, '2026-11-02');
  assert.equal(completed.range.isPartial, false);
});

test('all New Analytics chart point detail rows use the label/value contract (no undefined rows)', async () => {
  const { buildProductionAnalytics } = await import('../js/dashboard/state.js');
  const { buildA2State, PREVIEW_TODAY } = await import('../prototype/athlete-dashboard-0.42-a2/fixtures.js');
  const state = buildA2State('experienced');
  const areas = ['overview', 'strength', 'load', 'conditioning', 'running', 'recovery', 'body', 'motorsport', 'consistency'];
  let checked = 0;
  for (const area of areas) {
    const model = buildProductionAnalytics(state, { todayISO: PREVIEW_TODAY, tz: 'Australia/Sydney', area, range: '30d' });
    const selected = model.analytics.selectedArea;
    const charts = [...(selected.charts || []), ...(selected.chart ? [selected.chart] : [])];
    for (const chart of charts) {
      for (const point of chart.points || []) {
        for (const row of point?.detail?.rows || []) {
          checked += 1;
          assert.equal(typeof row.label, 'string', `${area}/${chart.id}: row label is text`);
          assert.ok(row.label.trim().length > 0, `${area}/${chart.id}: row label is not empty`);
          assert.ok(!/undefined/i.test(row.label), `${area}/${chart.id}: row label has no undefined (${row.label})`);
          assert.equal(typeof row.value, 'string', `${area}/${chart.id}: row value is text`);
          assert.ok(row.value.trim().length > 0, `${area}/${chart.id}: row value is not empty`);
          assert.ok(!/undefined/i.test(row.value), `${area}/${chart.id}: row value has no undefined (${row.value})`);
        }
      }
    }
  }
  assert.ok(checked > 0, 'at least one contributing-record row was inspected');
});
