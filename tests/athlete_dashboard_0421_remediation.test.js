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
import { buildProductionAnalytics } from '../js/dashboard/state.js';
import { buildA2State, PREVIEW_TODAY, PREVIEW_TIMEZONE } from '../prototype/athlete-dashboard-0.42-a2/fixtures.js';
import { stampCompletedSet } from '../js/exercises/load-model.js';

const TODAY = '2026-12-30';
const TZ = PREVIEW_TIMEZONE;
const RANGE = { id: 'custom', startISO: '2026-12-14', endISO: '2026-12-20' };
const AREAS = ['overview', 'strength', 'load', 'conditioning', 'running', 'recovery', 'body', 'motorsport', 'consistency'];

function cleanState() {
  const state = buildA2State('empty');
  state.settings.modules = { running: true, fasting: true, health: true, recovery: true };
  state.manualActivities = [];
  state.bodyWeightLog = [];
  state.bodyMeasurements = [];
  state.wellnessLog = [];
  return state;
}

function modelFor(state, area, options = {}) {
  return buildProductionAnalytics(state, {
    todayISO: PREVIEW_TODAY, tz: TZ, area, range: RANGE, ...options,
  });
}

function addManual(state, id, activityType, localDate, { durationSec = 0, rpe = null, distanceM = null } = {}) {
  const now = `${localDate}T18:00:00.000Z`;
  state.manualActivities.push({
    id, activityType, localDate, startTime: null, durationSec, distanceM,
    rpe, intensity: null, notes: '', label: '', plannedRef: null,
    createdAt: now, updatedAt: now, source: 'manual',
  });
}

function addStrengthWeek(state, dateISO, lifts, { rpe = '8', minutes = '20' } = {}) {
  const day = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][new Date(`${dateISO}T12:00:00Z`).getUTCDay()];
  const key = `r2-${dateISO}-${Object.keys(state.weeks).length}`;
  state.weeks[key] = {
    sessionId: key, activationId: 'act-r2', programId: 'prog-r2', sessionTitle: 'Strength',
    dates: { [day]: dateISO }, lifts: { [day]: lifts }, liftOrder: { [day]: Object.keys(lifts) },
    gymRpe: { [day]: rpe }, gymStats: { [day]: { time: `${minutes}:00` } },
    sessionStatus: { [day]: 'finished' }, runs: {}, runSessions: {}, liftMeta: {}, notes: {},
  };
}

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

test('R2 all nine empty Analytics categories distinguish no recorded data from zero values across headline, chart, point and detail', () => {
  const state = cleanState();
  for (const areaId of AREAS) {
    const area = modelFor(state, areaId).analytics.selectedArea;
    assert.equal(area.empty, true, `${areaId}: empty flag`);
    assert.match(area.headline, /^No /, `${areaId}: headline states absence instead of zero/`);
    assert.doesNotMatch(area.headline, /\b0\b|%/, `${areaId}: headline never invents a zero result`);
    assert.ok(area.emptyHeadline, `${areaId}: explicit empty headline exists`);
    assert.match(area.emptyHeadline, /^No /, `${areaId}: empty headline states absence (${area.emptyHeadline})`);
    assert.match(area.emptyNote || '', /Try another range/, `${areaId}: empty note exists`);
    assert.ok(area.comparisons?.[0]?.text, `${areaId}: first comparison exists`);
    assert.match(area.comparisons[0].text, /No /, `${areaId}: comparison states absence (${area.comparisons[0].text})`);
    assert.doesNotMatch(area.comparisons[0].text, /\b0\b|%/, `${areaId}: comparison does not claim zero`);
    const chart = area.chart || area.charts?.[0] || null;
    if (areaId === 'strength') {
      assert.equal(chart, null, 'strength has no chart when no eligible lift exists');
      continue;
    }
    assert.ok(chart, `${areaId}: chart exists`);
    assert.equal(chart.hasData, false, `${areaId}: no chart data`);
    assert.match(chart.emptyHeadline || '', /^(No |Not enough )/, `${areaId}: chart empty headline states absence (${chart.emptyHeadline})`);
    for (const point of chart.points) {
      assert.equal(point.value, null, `${areaId}: missing point stays null, never zero`);
      assert.ok(point.missingText, `${areaId}: missing point has explicit reason`);
      assert.doesNotMatch(point.missingText, /\b0\s*(min|kg|km|%|pts)\b/, `${areaId}: point reason never claims zero`);
      assert.ok(point.detail.lines.length > 0, `${areaId}: detail dialog has explicit lines`);
      assert.doesNotMatch(point.detail.lines.join(' '), /\b0\s*(min|kg|km|%|pts)\b/, `${areaId}: detail never claims zero`);
    }
  }
});

test('R2 unknown session duration stays an explicit gap across overview, conditioning, motorsport, load, recovery and consistency', () => {
  const state = cleanState();
  addManual(state, 'rate-no-duration', 'functional', '2026-12-17', { durationSec: 0, rpe: 8 });
  addManual(state, 'moto-no-duration', 'motocross', '2026-12-18', { durationSec: 0, rpe: null });
  addManual(state, 'run-no-duration', 'running', '2026-12-19', { durationSec: 0, rpe: null, distanceM: 5000 });

  const overview = modelFor(state, 'overview').analytics.selectedArea;
  assert.equal(overview.headline, 'Duration unknown');
  assert.equal(overview.metrics.find((row) => row.label === 'Training time')?.value, 'Duration unknown');
  assert.equal(overview.metrics.find((row) => row.label === 'External volume')?.value, 'No working sets');
  assert.match(overview.metrics.find((row) => row.label === 'Known load')?.note || '', /missing duration/);
  assert.match(overview.comparisons[0].text, /Recorded duration unknown in this period/);
  assert.match(overview.chart.emptyHeadline, /no duration|unknown/i);
  assert.doesNotMatch(JSON.stringify(overview.chart.points), /\b0\s*(min|h)\b/);
  const overviewPoint = overview.chart.points.find((point) => point.startISO === '2026-12-17');
  assert.equal(overviewPoint.value, null);
  assert.equal(overviewPoint.missingText, 'Duration unknown for 1 recorded session');
  assert.match(overviewPoint.detail.lines.join(' '), /Duration unknown/);
  assert.match(overviewPoint.detail.lines.join(' '), /no training time claimed/);

  const conditioning = modelFor(state, 'conditioning').analytics.selectedArea;
  assert.equal(conditioning.headline, 'Duration unknown');
  assert.equal(conditioning.metrics.find((row) => row.label === 'Total conditioning time')?.value, 'Duration unknown');
  assert.match(conditioning.comparisons[0].text, /Recorded duration unknown in this period/);
  assert.match(conditioning.chart.emptyHeadline, /no duration/i);
  const condPoint = conditioning.chart.points.find((point) => point.startISO === '2026-12-17');
  assert.equal(condPoint.value, null);
  assert.equal(condPoint.display, 'Duration unknown');
  assert.match(condPoint.missingText, /^Duration unknown for 1 recorded class/);
  assert.match(condPoint.detail.lines.join(' '), /no training time claimed/);
  assert.match(condPoint.detail.lines.join(' '), /rated without duration/);

  const motorsport = modelFor(state, 'motorsport').analytics.selectedArea;
  assert.equal(motorsport.headline, 'Duration unknown');
  assert.equal(motorsport.metrics.find((row) => row.label === 'Motorised time')?.value, 'Duration unknown');
  assert.match(motorsport.chart.emptyHeadline, /no duration/i);
  const motoPoint = motorsport.chart.points.find((point) => point.startISO === '2026-12-18');
  assert.equal(motoPoint.value, null);
  assert.match(motoPoint.missingText, /^Duration unknown for 1 recorded motorised session/);
  assert.match(motoPoint.detail.lines.join(' '), /no motorised time claimed/);

  const load = modelFor(state, 'load').analytics.selectedArea;
  assert.equal(load.headline, 'No rated load history');
  assert.equal(load.metrics.find((row) => row.label === 'Known load · selected range')?.value, 'Unknown');
  assert.match(load.metrics.find((row) => row.label === 'Known load · selected range')?.note || '', /missing duration/);
  assert.match(load.comparisons[0].text, /No rated load history/);
  assert.match(load.chart.emptyHeadline, /recorded duration/i);
  const overlay = load.charts.find((chart) => chart.id === 'load-overlay');
  const loadPoint = overlay.points.find((point) => point.startISO === '2026-12-17');
  assert.equal(loadPoint.value, null);
  assert.match(loadPoint.missingText, /duration unknown/i);
  assert.match(loadPoint.detail.lines.join(' '), /rated without duration/);
  assert.doesNotMatch(JSON.stringify(loadPoint.detail.lines), /\b0\s*(min|pts)\b/);

  const recovery = modelFor(state, 'recovery').analytics.selectedArea;
  assert.match(recovery.comparisons[0].text, /No sleep readings recorded/);
  const recoveryPoint = recovery.chart.points.find((point) => point.startISO === '2026-12-17');
  assert.equal(recoveryPoint.value, null);
  assert.match(recoveryPoint.missingText, /No sleep reading recorded.*missing observation, not zero/);
  assert.match(recoveryPoint.detail.lines.join(' '), /duration not recorded/);

  const consistency = modelFor(state, 'consistency').analytics.selectedArea;
  assert.equal(consistency.headline, '3 days');
  const consistencyPoint = consistency.chart.points.find((point) => point.startISO === '2026-12-17');
  assert.equal(consistencyPoint.value, 1);
  assert.equal(consistencyPoint.missingText, '');
  assert.match(consistencyPoint.detail.lines.join(' '), /Duration unknown for 1 recorded session/);
  assert.match(consistencyPoint.detail.lines.join(' '), /no training time claimed/);
});

test('R2 genuine recorded zero values stay zero (0 kg external volume and 0% adherence) instead of missing data', () => {
  const strengthState = cleanState();
  const pushUp = stampCompletedSet({ c: true, w: '', r: '12', mode: 'reps', loadMode: 'bodyweight', bw: true }, 'Push-Up', strengthState);
  addStrengthWeek(strengthState, '2026-12-17', { 'Push-Up': [pushUp] });
  addStrengthWeek(strengthState, '2026-12-10', { 'Push-Up': [pushUp] });

  const overview = modelFor(strengthState, 'overview').analytics.selectedArea;
  assert.equal(overview.metrics.find((row) => row.label === 'External volume')?.value, '0 kg');
  assert.match(overview.metrics.find((row) => row.label === 'External volume')?.note || '', /1 working sets/);
  assert.match(overview.summary, /0 kg lifted/);
  assert.match(overview.comparisons.find((row) => row.label === 'External volume')?.text || '', /Unchanged vs previous period \(0 kg recorded in both periods\)/);

  const strength = modelFor(strengthState, 'strength', { exercise: 'Push-Up', metric: 'volume' }).analytics.selectedArea;
  assert.equal(strength.headline, '0 kg');
  assert.equal(strength.empty, false);
  assert.match(strength.comparisons[0].text, /Unchanged vs previous period \(0 kg\)/);
  const strengthPoint = strength.chart.points.find((point) => point.startISO === '2026-12-17');
  assert.equal(strengthPoint.value, 0);
  assert.equal(strengthPoint.display, '0 kg');
  assert.equal(strengthPoint.missingText, '');
  assert.match(strengthPoint.detail.lines.join(' '), /Working volume: 0 kg/);
  assert.equal(strength.chart.gaps > 0, true, 'other empty days remain gaps');

  const planState = buildA2State('experienced');
  planState.weeks = {};
  planState.manualActivities = [];
  planState.bodyWeightLog = [];
  planState.wellnessLog = [];
  const consistency = buildProductionAnalytics(planState, {
    todayISO: PREVIEW_TODAY, tz: TZ, area: 'consistency', range: '4w',
  }).analytics.selectedArea;
  assert.equal(consistency.headline, '0%');
  assert.equal(consistency.empty, false);
  assert.equal(consistency.chart.id, 'consistency-adherence');
  assert.equal(consistency.chart.hasData, true);
  const zeroPoint = consistency.chart.points.find((point) => point.value === 0);
  assert.ok(zeroPoint, '0% adherence is plotted as a recorded value');
  assert.equal(zeroPoint.display, '0% adherence');
  assert.equal(zeroPoint.missingText, '');
  assert.match(zeroPoint.detail.lines[0], /0 of \d+ due planned sessions logged \(0%\)/);
  assert.equal(consistency.metrics.find((row) => row.label === 'Plan adherence')?.value, '0%');
});

test('R2 missing body weigh-ins stay missing observations while entered tape measurements remain separate', () => {
  const state = cleanState();
  state.bodyMeasurements = [{ date: '2026-12-17', waist: 80 }];
  const body = modelFor(state, 'body').analytics.selectedArea;
  assert.equal(body.headline, 'No weigh-ins');
  assert.equal(body.empty, false, 'entered tape measurement is not an empty body area');
  assert.match(body.summary, /No weigh-ins recorded in this range/);
  assert.match(body.summary, /tape site/i);
  assert.equal(body.chart.hasData, false);
  assert.match(body.chart.emptyHeadline, /No weigh-ins recorded in this range/);
  const point = body.chart.points.find((entry) => entry.startISO === '2026-12-17');
  assert.equal(point.value, null);
  assert.match(point.missingText, /No weigh-in recorded.*missing observation, not zero/);
  assert.match(point.detail.lines.join(' '), /No weigh-in recorded/);
  assert.equal(body.metrics.find((row) => row.label === 'Latest weight')?.value, 'No weigh-ins');
  assert.equal(body.metrics.find((row) => row.label === 'Waist')?.value, '80 cm');
});
