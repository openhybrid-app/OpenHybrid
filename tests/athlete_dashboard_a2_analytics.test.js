// @ts-check
// =============================================================================
// Athlete Dashboard 0.42 Phase A.2 — Analytics, range and calculation tests
// -----------------------------------------------------------------------------
// Preview-only tests against synthetic fixtures and canonical 0.41.2 owners.
// Expected values are derived independently (hand arithmetic or direct owner
// fixture results). No production runtime code or schema is changed here.
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildA2State, PREVIEW_TODAY, PREVIEW_TIMEZONE, PREVIEW_LAST_WEEK_START,
} from '../prototype/athlete-dashboard-0.42-a2/fixtures.js';
import {
  buildAnalyticsModel, resolveAnalyticsRange, ANALYTICS_AREAS, ANALYTICS_RANGE_OPTIONS, COMPLETED_WEEK_RANGES,
} from '../prototype/athlete-dashboard-0.42-a2/analytics-model.js';
import { buildWeeklyStrengthVolumeDetail } from '../js/analytics/strength-volume-detail.js';
import { buildActivityAccounting } from '../js/activities/accounting.js';
import { applyStandaloneRecording } from '../js/activities/recordings.js';
import { validateCustomRange, previousRange } from '../js/analytics/ranges.js';
import { addDaysISO } from '../js/dates.js';
import { stampCompletedSet, catalogueLoadModel } from '../js/exercises/load-model.js';
import { accountStrengthSet, accountStrengthSets } from '../js/workout/volume-accounting.js';
import { setCompletedReps } from '../js/set-utils.js';
import { estimatedE1rm } from '../js/strength/e1rm.js';

const TZ = PREVIEW_TIMEZONE;
const baseOpts = { todayISO: PREVIEW_TODAY, tz: TZ };
const clone = (value) => JSON.parse(JSON.stringify(value));
const model = (state, range, area = 'overview', extra = {}) => buildAnalyticsModel(state, { ...baseOpts, range, area, ...extra });
const LAST_WEEK = { id: 'custom', startISO: '2026-12-21', endISO: '2026-12-27' };
const EXPERIENCED = buildA2State('experienced');

function emptyLogState() {
  return {
    schemaVersion: 24,
    settings: { sex: 'male', weightUnit: 'kg', distanceUnit: 'km', exercisePrefs: {}, modules: {} },
    weeks: {}, activityTitles: {}, activityRecordings: {}, activityTypeOverrides: {},
    manualActivities: [], bodyWeightLog: [], bodyMeasurements: [], wellnessLog: [],
    healthConnect: {}, garmin: {}, customPrograms: [], activeProgramId: null,
    loadMetrics: { atl: 0, ctl: 0 }, bodyWeightGoal: null, bodyWeightGoalDate: null,
  };
}
function strengthWeek(state, dateISO, dayKey, sets, { rpe = '8', minutes = 60, weekStart = undefined, lift = 'Barbell Bench Press' } = {}) {
  const key = `arch:a2test:${dateISO}:${dayKey}`;
  state.weeks[key] = {
    sessionId: key, activationId: 'test', programId: 'test', weekStart: weekStart || dateISO,
    sessionTitle: 'Test strength', dates: { [dayKey]: dateISO },
    lifts: { [dayKey]: { [lift]: sets } },
    liftOrder: { [dayKey]: [lift] },
    gymRpe: { [dayKey]: rpe }, gymStats: { [dayKey]: { time: `${minutes}:00` } },
    sessionStatus: { [dayKey]: 'finished' }, runs: {}, runSessions: {}, liftMeta: {}, notes: {},
  };
  return key;
}

// ── Mixed week + RPE edit ────────────────────────────────────────────────────
test('A2 mixed week golden: 1,455 sRPE / 315 min / 6 sessions, unrated walk and enduro stay unknown', () => {
  const state = buildA2State('experienced');
  const before = JSON.stringify(state);
  const analytics = model(state, LAST_WEEK, 'overview');
  assert.equal(JSON.stringify(state), before, 'analytics reads never mutate state');
  const totals = analytics.totals;
  assert.equal(totals.sessionCount, 6);
  assert.equal(totals.totalMinutes, 315);
  assert.equal(totals.ratedSessions, 4);
  assert.equal(totals.unratedSessions, 2);
  assert.equal(totals.loadDisplay.knownLoad, 1455);
  assert.equal(totals.loadDisplay.valueText, '1,455');
  assert.equal(totals.loadDisplay.state, 'partial');
  assert.equal(totals.loadDisplay.coverageText, '4 of 6 sessions rated · 2 unrated (effort unknown)');
  const area = analytics.selectedArea;
  assert.equal(area.headline, '5h 15m');
  assert.ok(Array.isArray(area.metrics) && area.metrics.length > 0, 'overview metric rows are present');
  assert.ok(area.metrics.some((row) => row.label === 'Training time' && row.value === '5h 15m'));
  assert.ok(area.metrics.some((row) => row.label === 'Known load' && row.value === '1,455 pts known'));
  const summary = area.chart.points.reduce((sum, point) => sum + (Number(point.value) || 0), 0);
  assert.ok(Math.abs(summary - 315) < 0.5, 'overview chart buckets sum to the range total');
  const walk = totals.sessions.find((session) => session.activityType === 'walking');
  const enduro = totals.sessions.find((session) => session.category === 'motorised');
  assert.equal(walk.rpe, null);
  assert.equal(walk.load, 0);
  assert.equal(enduro.rpe, null);
  assert.equal(enduro.load, 0);
  assert.equal(enduro.recordedDistanceM, 38000);
});

test('A2 RPE 8→7 edit: F45 becomes 315 load and week total 1,410, restore returns 1,455', () => {
  const edited = buildA2State('experienced');
  const f45 = edited.manualActivities.find((entry) => entry.id === 'manual_preview_f45_2026-12-22');
  assert.ok(f45);
  assert.equal(f45.rpe, 8);
  f45.rpe = 7;
  const after = model(edited, LAST_WEEK, 'overview');
  assert.equal(after.totals.loadDisplay.knownLoad, 1410);
  const f45Session = after.totals.sessions.find((session) => session.id === `manual:${f45.id}` || session.id === f45.id || /f45/i.test(session.title));
  assert.ok(f45Session, 'edited F45 remains a canonical conditioning session');
  assert.equal(f45Session.load, 315, '7 × 45 minutes = 315');
  assert.equal(after.totals.sessionCount, 6);
  assert.equal(after.totals.totalMinutes, 315);
  f45.rpe = null; // missing effort is unknown, not zero
  const missing = model(edited, LAST_WEEK, 'overview');
  assert.equal(missing.totals.loadDisplay.knownLoad, 1095);
  assert.equal(missing.totals.ratedSessions, 3);
  assert.equal(missing.totals.unratedSessions, 3);
  f45.rpe = 8; // restored data equals baseline
  assert.equal(model(edited, LAST_WEEK, 'overview').totals.loadDisplay.knownLoad, 1455);
});

// ── Duplicates, supplementary, edited/reclassified/restored ──────────────────
function recordingFixture(id, fields = {}) {
  return {
    id, version: 1, source: 'fit', title: fields.title || 'Garmin HIIT', originalTitle: fields.title || 'Garmin HIIT',
    activityType: fields.activityType || 'hiit', detectedActivityType: fields.activityType || 'hiit', activityTypeSource: 'fit', activityClass: 'activity',
    startTs: Date.parse(`${fields.date || '2026-12-15'}T07:00:00`), localDate: fields.date || '2026-12-15',
    durationSec: fields.durationSec ?? 2700, elapsedSec: fields.durationSec ?? 2700,
    avgHR: 150, maxHR: 180, calories: 430, aerobicTrainingEffect: 4.1, anaerobicTrainingEffect: 3.2,
    hrZones: null, streamSummary: { sampleCount: 10, fields: ['hr'] }, provenance: {}, warnings: [], notes: '',
    ...(fields.sessionRpe != null ? { sessionRpe: fields.sessionRpe } : {}),
  };
}
test('A2 ambiguous manual + imported pair is flagged, counted separately until explicit link, then reconciles once', () => {
  const state = buildA2State('empty');
  state.manualActivities.push({
    id: 'manual:a2_ambig_hiit', activityType: 'functional', activitySubtype: 'hybrid',
    localDate: '2026-12-15', startTime: '07:01', durationSec: 2700, rpe: 8, label: 'F45',
    notes: '', source: 'manual', createdAt: '2026-12-15T07:05:00.000Z', updatedAt: '2026-12-15T07:05:00.000Z',
  });
  const recording = recordingFixture('fit_ambig01', { date: '2026-12-15', title: 'Garmin HIIT' });
  applyStandaloneRecording(state, recording, {});
  const range = { id: 'custom', startISO: '2026-12-14', endISO: '2026-12-20' };
  const accounting = buildActivityAccounting(state, { throughDate: PREVIEW_TODAY });
  assert.equal(accounting.sessions.filter((session) => session.localDate === '2026-12-15').length, 2, 'ambiguous pair is not auto-merged');
  assert.equal(accounting.duplicates.filter((entry) => entry.ambiguous).length, 1);
  const before = model(state, range, 'overview');
  assert.equal(before.totals.sessionCount, 2);
  assert.equal(before.totals.loadDisplay.knownLoad, 360, 'manual F45 rated 8 × 45; imported recording unrated');
  assert.equal(before.totals.ratedSessions, 1);
  assert.equal(before.totals.unratedSessions, 1);
  const manual = state.manualActivities.find((entry) => entry.id === 'manual:a2_ambig_hiit');
  manual.linkedRecordingId = recording.id;
  const reconciledAccounting = buildActivityAccounting(state, { throughDate: PREVIEW_TODAY });
  assert.equal(reconciledAccounting.sessions.filter((session) => session.localDate === '2026-12-15').length, 1, 'link counts one physical session');
  assert.equal(reconciledAccounting.duplicates.filter((entry) => entry.ambiguous).length, 0);
  const after = model(state, range, 'overview');
  assert.equal(after.totals.sessionCount, 1);
  assert.equal(after.totals.loadDisplay.knownLoad, 360, 'manual RPE fallback applied once');
});

test('A2 supplementary sensor recording enriches one strength session and never adds a second session/load', () => {
  const state = buildA2State('empty');
  const key = strengthWeek(state, '2026-12-14', 'mon', [{ c: true, w: '100', r: '5', rir: '2' }], { weekStart: '2026-12-14' });
  const supplementary = recordingFixture('fit_attach1', { date: '2026-12-14', activityType: 'strength', title: 'Garmin Strength' });
  state.activityRecordings[supplementary.id] = {
    ...supplementary, linkedActivityId: null, standaloneActivityId: null,
    attachedWeekKey: key, attachedDay: 'mon', attachmentKind: 'supplementary', supplementary: true,
  };
  state.weeks[key].attachedRecordingId = supplementary.id;
  const range = { id: 'custom', startISO: '2026-12-14', endISO: '2026-12-20' };
  const accounting = buildActivityAccounting(state, { throughDate: PREVIEW_TODAY });
  assert.equal(accounting.sessions.length, 1);
  assert.equal(accounting.sessions[0].recordingId, supplementary.id);
  const analytics = model(state, range, 'overview');
  assert.equal(analytics.totals.sessionCount, 1);
  assert.equal(analytics.totals.loadDisplay.knownLoad, 480, '60 min × RPE 8, never double-counted');
  assert.equal(analytics.totals.totalMinutes, 60);
});

test('A2 reclassified/edited activity updates classification, keeps load, and restoring returns baseline', () => {
  const state = clone(EXPERIENCED);
  const original = clone(state.manualActivities);
  const f45 = state.manualActivities.find((entry) => entry.id === 'manual_preview_f45_2026-12-22');
  assert.ok(f45);
  const before = model(state, LAST_WEEK, 'conditioning').selectedArea;
  assert.equal(before.metrics.find((row) => row.label === 'F45 / functional classes')?.value, '1');
  const beforeLoad = before.metrics.find((row) => row.label === 'Known load')?.value;
  f45.activityType = 'hiit';
  f45.label = 'Garmin HIIT';
  const edited = model(state, LAST_WEEK, 'conditioning').selectedArea;
  assert.equal(edited.metrics.find((row) => row.label === 'F45 / functional classes')?.value, '0');
  assert.equal(edited.metrics.find((row) => row.label === 'Other conditioning')?.value, '1');
  assert.equal(edited.metrics.find((row) => row.label === 'Known load')?.value, beforeLoad, 'reclassification keeps known load once');
  state.manualActivities = clone(original);
  const restored = model(state, LAST_WEEK, 'conditioning').selectedArea;
  assert.equal(restored.metrics.find((row) => row.label === 'F45 / functional classes')?.value, '1');
  assert.equal(restored.metrics.find((row) => row.label === 'Known load')?.value, beforeLoad);
});

// ── Ranges, comparison, coherence, gaps ─────────────────────────────────────
test('A2 range vocabulary: 5 standard + 5 completed-week ranges + custom; equal-length previous; partial labels', () => {
  assert.deepEqual(ANALYTICS_AREAS.map((area) => area.id), ['overview', 'strength', 'load', 'conditioning', 'running', 'recovery', 'body', 'motorsport', 'consistency']);
  assert.deepEqual(COMPLETED_WEEK_RANGES.map((entry) => entry.weeks), [4, 8, 12, 26, 52]);
  assert.deepEqual(ANALYTICS_RANGE_OPTIONS.map((entry) => entry.id), ['7d', '30d', '3m', '1y', 'all', '4w', '8w', '12w', '26w', '52w', 'custom']);
  const expectedDays = { '7d': 7, '30d': 30, '3m': 90, '1y': 365 };
  for (const [id, days] of Object.entries(expectedDays)) {
    const r = resolveAnalyticsRange(id, PREVIEW_TODAY, { earliestISO: '2024-01-01' });
    assert.equal(r.range.endISO, PREVIEW_TODAY);
    assert.equal(r.range.days, days);
    assert.equal(r.range.startISO, addDaysISO(PREVIEW_TODAY, -(days - 1)));
    assert.equal(r.previous.days, days);
    assert.equal(r.previous.endISO, addDaysISO(r.range.startISO, -1), 'previous ends the day before current start');
    assert.equal(r.previous.startISO, addDaysISO(r.previous.endISO, -(days - 1)), 'previous is equal length');
    assert.equal(r.partial, true, 'rolling range ending Monday has a partial final calendar week');
  }
  for (const weeks of [4, 8, 12, 26, 52]) {
    const r = resolveAnalyticsRange(`${weeks}w`, PREVIEW_TODAY, { earliestISO: '2020-01-01' });
    assert.equal(r.range.kind, 'completed-weeks');
    assert.equal(r.range.days, weeks * 7);
    assert.equal(r.range.endISO, '2026-12-27', 'last completed week ends Sunday 27 Dec');
    assert.equal(r.range.startISO, addDaysISO('2026-12-27', -(weeks * 7 - 1)));
    assert.equal(r.range.isPartial, false);
    const anchored = resolveAnalyticsRange(`${weeks}w`, PREVIEW_TODAY, { anchorOffset: -1, earliestISO: '2020-01-01' });
    assert.equal(anchored.range.endISO, addDaysISO(r.range.endISO, -weeks * 7));
    assert.equal(anchored.range.startISO, addDaysISO(r.range.startISO, -weeks * 7));
    assert.equal(anchored.canGoNext, true);
    assert.equal(anchored.previous.days, weeks * 7);
  }
  const all = resolveAnalyticsRange('all', PREVIEW_TODAY, { earliestISO: '2024-11-11' });
  assert.equal(all.previous, null, 'All time has no equal-length previous period');
  assert.equal(all.range.startISO, '2024-11-11');
  assert.equal(all.range.days, null);
  const custom = resolveAnalyticsRange({ id: 'custom', startISO: '2026-11-01', endISO: '2026-11-30' }, PREVIEW_TODAY, {});
  assert.equal(custom.range.days, 30);
  assert.equal(custom.previous.startISO, '2026-10-02');
  assert.equal(custom.previous.endISO, '2026-10-31');
  assert.equal(custom.range.isPartial, true, '30 Nov 2026 is a Monday inside an incomplete calendar week');
  assert.equal(validateCustomRange('2026-11-30', '2026-11-01').ok, false);
  assert.equal(validateCustomRange('2026-11-01', '2026-11-30').ok, true);
  const previous = previousRange({ id: 'custom', startISO: '2026-11-01', endISO: '2026-11-30', days: 30 });
  assert.equal(previous.startISO, '2026-10-02');
  assert.equal(previous.endISO, '2026-10-31');
  assert.equal(previousRange({ id: 'all', startISO: null, endISO: PREVIEW_TODAY, days: null }), null);
});

test('A2 range coherence: chart buckets sum to totals, 4/8/12/26/52 weeks have exact week buckets, prev/next works', () => {
  for (const range of ['4w', '8w', '12w', '26w', '52w']) {
    const resolved = buildAnalyticsModel(EXPERIENCED, { ...baseOpts, range, area: 'overview' });
    const weeks = Number(range.replace('w', ''));
    assert.equal(resolved.selectedArea.chart.points.length, weeks, `${range} has one bucket per completed week`);
    assert.equal(resolved.selectedArea.chart.points[0].startISO, resolved.range.startISO);
    assert.equal(resolved.selectedArea.chart.points.at(-1).endISO, resolved.range.endISO);
    const sum = resolved.selectedArea.chart.points.reduce((total, point) => total + (Number(point.value) || 0), 0);
    assert.ok(Math.abs(sum - resolved.totals.totalMinutes) <= 0.6, `${range} chart sums to total minutes`);
  }
  const anchored = buildAnalyticsModel(EXPERIENCED, { ...baseOpts, range: '4w', anchorOffset: -1, area: 'overview' });
  assert.equal(anchored.range.endISO, '2026-11-29');
  assert.equal(anchored.canGoNext, true);
  const latest = buildAnalyticsModel(EXPERIENCED, { ...baseOpts, range: '4w', anchorOffset: 0, area: 'overview' });
  assert.equal(latest.canGoNext, false);
  const all = buildAnalyticsModel(EXPERIENCED, { ...baseOpts, range: 'all', area: 'overview' });
  assert.ok(all.selectedArea.chart.points.length > 12, 'All time uses monthly buckets from earliest recorded date');
  assert.equal(all.previous, null);
  assert.match(all.periodNote, /no equal-length previous period/i);
});

test('A2 chart gaps: missing recovery/body buckets stay null gaps, never zero-filled; empty range renders honest empty', () => {
  const oldRecovery = buildAnalyticsModel(EXPERIENCED, {
    ...baseOpts, range: { id: 'custom', startISO: '2026-10-01', endISO: '2026-10-07' }, area: 'recovery',
  });
  const recovery = oldRecovery.selectedArea;
  assert.equal(recovery.empty, true);
  assert.equal(recovery.chart.points.length, 7);
  assert.equal(recovery.chart.points.every((point) => point.value === null), true);
  assert.equal(recovery.chart.gaps, 7);
  assert.equal(recovery.headline, '—');
  assert.ok(recovery.insights.some((line) => /gap|never zero/i.test(line)));
  const body = model(EXPERIENCED, '1y', 'body').selectedArea;
  assert.equal(body.chart.points.length, 13);
  assert.equal(body.chart.gaps, body.chart.points.filter((point) => point.value === null).length);
  assert.ok(body.chart.gaps > 0);
  assert.equal(body.chart.points.some((point) => point.value === 0), false, 'no zero-filled bodyweight');
  const empty = model(buildA2State('empty'), '7d', 'overview').selectedArea;
  assert.equal(empty.empty, true);
  assert.equal(empty.headline, '0 min');
  const emptyArea = model(buildA2State('empty'), '7d', 'running').selectedArea;
  assert.equal(emptyArea.empty, true);
  assert.equal(emptyArea.charts[0].points.every((point) => point.value === null), true);
});

// ── Load (ATL/CTL/TSB) ───────────────────────────────────────────────────────
test('A2 load: ATL/CTL chart matches canonical owner across every range; TSB = CTL − ATL; unrated load unknown', () => {
  for (const range of ['4w', '8w', '12w', '26w', '52w', '30d', '1y']) {
    const area = model(EXPERIENCED, range, 'load').selectedArea;
    assert.ok(area.chartVerification, 'chart verification payload present');
    assert.ok(Math.abs(area.chartVerification.seriesEnd.atl - area.chartVerification.canonicalEnd.atl) <= 0.02, `${range} ATL matches owner`);
    assert.ok(Math.abs(area.chartVerification.seriesEnd.ctl - area.chartVerification.canonicalEnd.ctl) <= 0.02, `${range} CTL matches owner`);
    const overlay = area.charts.find((chart) => chart.id === 'load-overlay');
    const last = overlay.points.at(-1);
    assert.ok(last && last.value != null && last.value2 != null);
    assert.ok(Math.abs(last.value - area.chartVerification.canonicalEnd.atl) <= 0.1);
    assert.ok(Math.abs(last.value2 - area.chartVerification.canonicalEnd.ctl) <= 0.1);
    const balance = area.charts.find((chart) => chart.id === 'load-form');
    const lastBalance = balance.points.at(-1);
    assert.ok(Math.abs(last.value3 - (last.value2 - last.value)) < 0.000001, 'TSB = CTL − ATL on the aligned point');
    assert.ok(Math.abs(lastBalance.value - last.value3) < 0.000001, 'balance chart shares the same TSB');
  }
  const tw = model(EXPERIENCED, '12w', 'load').selectedArea;
  assert.equal(tw.headline, '+69 TSB');
  assert.equal(tw.metrics.find((row) => row.label.startsWith('ATL'))?.value, '132.5');
  assert.equal(tw.metrics.find((row) => row.label.startsWith('CTL'))?.value, '201.6');
  assert.equal(tw.charts[0].series[0].label, 'ATL · 7-day load');
  assert.equal(tw.charts[0].series[1].label, 'CTL · 28-day load');
  const emptyLoad = model(buildA2State('empty'), '30d', 'load').selectedArea;
  assert.equal(emptyLoad.headline, '—');
  assert.equal(emptyLoad.charts[0].hasData, false);
  assert.equal(emptyLoad.metrics.find((row) => row.label.startsWith('ATL'))?.value, 'Not enough history');
});

// ── Strength analytics, muscle map, goals, golden workflows ───────────────────
test('A2 strength analytics: bench e1RM/volume/actual sets, muscle map direct/indirect matches canonical owner', () => {
  const area = model(EXPERIENCED, '12w', 'strength', { exercise: 'Barbell Bench Press' }).selectedArea;
  assert.equal(area.headline, '122.5 kg est. 1RM');
  assert.equal(area.summary.startsWith('Barbell Bench Press: 105kg × 5 latest top set'), true);
  assert.match(area.summary, /24,540 kg volume across 48 working sets/);
  const metrics = Object.fromEntries(area.metrics.map((row) => [row.label, row.value]));
  assert.equal(metrics['Estimated 1RM'], '122.5 kg');
  assert.equal(metrics['Latest top set'], '105kg × 5');
  assert.equal(metrics['Volume'], '24,540 kg');
  assert.equal(area.charts[0].id, 'strength-e1rm');
  assert.equal(area.charts[1].id, 'strength-volume');
  const volumeBucketSum = area.charts[1].points.reduce((sum, point) => sum + (Number(point.value) || 0), 0);
  assert.ok(Math.abs(volumeBucketSum - 24540) <= 12, 'strength volume buckets sum to the range total');
  assert.ok(area.tables.some((table) => table.title === 'Actual best working sets by rep count'));
  assert.ok(area.tables.some((table) => table.title === 'Estimated 1RM record timeline'));
  assert.ok(area.tables.some((table) => table.title.startsWith('Muscle exposure')));

  // Full week muscle map must reproduce canonical weekly owner values exactly.
  const lastWeekArea = model(EXPERIENCED, LAST_WEEK, 'strength', { exercise: 'Barbell Bench Press' }).selectedArea;
  const owner = buildWeeklyStrengthVolumeDetail(EXPERIENCED, { weekStart: PREVIEW_LAST_WEEK_START, today: PREVIEW_TODAY });
  const mapById = new Map(lastWeekArea.muscleMap.rows.map((row) => [row.id, row]));
  for (const muscle of owner.muscles) {
    const mapped = mapById.get(muscle.id);
    assert.ok(mapped, `muscle ${muscle.id} present`);
    assert.equal(mapped.direct, muscle.directSets, `${muscle.id} direct credits`);
    assert.equal(mapped.indirect, muscle.indirectSets, `${muscle.id} indirect credits`);
    assert.equal(mapped.total, muscle.totalSetCredits, `${muscle.id} total credits`);
    assert.ok(mapped.exercises.some((exercise) => exercise.directSets > 0 || exercise.indirectSets > 0), 'contributing exercises retain credits');
  }
  const triceps = mapById.get('triceps');
  assert.equal(triceps.total, 8);
  assert.equal(triceps.direct, 3);
  assert.equal(triceps.indirect, 5);
  assert.ok(triceps.exercises.find((exercise) => /Cable Triceps Pushdown/.test(exercise.name))?.directSets === 3);
  assert.ok(triceps.exercises.find((exercise) => /Barbell Bench Press/.test(exercise.name))?.indirectSets === 2);
  // Partial custom range must clip Monday out instead of aggregating its full week.
  const partial = model(EXPERIENCED, { id: 'custom', startISO: '2026-12-24', endISO: '2026-12-26' }, 'strength').selectedArea;
  assert.equal(partial.muscleMap.rows.some((row) => row.id === 'chest'), false, 'chest from Monday 21 Dec must not leak into 24–26 Dec');
  assert.ok(partial.muscleMap.rows.find((row) => row.id === 'quads')?.total > 0);
});

test('A2 actual rep goal vs e1RM: estimated target can be achieved by e1RM while actual 120×5 stays unachieved', () => {
  const state = clone(EXPERIENCED);
  state.strengthGoals.push({ id: 'goal-bench-est-122', exercise: 'Barbell Bench Press', label: 'Bench press', type: 'estimated_1rm', weight: 122 });
  const area = model(state, '12w', 'strength', { exercise: 'Barbell Bench Press' }).selectedArea;
  const actual = area.goalRows.find((goal) => goal.id === 'goal-bench-actual-120x5');
  const estimated = area.goalRows.find((goal) => goal.id === 'goal-bench-est-122');
  assert.ok(actual && estimated);
  assert.equal(actual.goalType, 'actual');
  assert.equal(actual.achieved, false, 'best observed ~105 kg × 5 does not satisfy 120 kg × 5');
  assert.ok(Number(actual.currentE1rm) >= 120, 'estimated 1RM exceeds target load but never satisfies the actual goal');
  assert.equal(actual.achievedEvidence, null);
  assert.equal(estimated.goalType, 'estimated_1rm');
  assert.equal(estimated.achieved, true, '122.5 kg best estimated 1RM satisfies a 122 kg estimated target');
  assert.match(actual.actualNote, /Best observed at 5\+ reps|No observed/);
  // Legacy numeric prGoals remain estimated-1RM goals (legacy flag preserved).
  const legacyRow = area.goalRows.find((goal) => goal.legacy === true);
  assert.ok(legacyRow, 'legacy numeric prGoals are represented as estimated-1RM goals');
  assert.equal(legacyRow.goalType, 'estimated_1rm');
  // An estimated 140 kg squat max (120×5 Epley) can never satisfy a 140 kg × 5 actual goal.
  const squatState = emptyLogState();
  squatState.strengthGoals = [{ id: 'goal-squat-actual-140x5', exercise: 'Barbell Back Squat', label: 'Squat', type: 'actual', weight: 140, reps: 5 }];
  strengthWeek(squatState, '2026-12-17', 'thu', [{ c: true, w: '120', r: '5', rir: '2' }], { weekStart: '2026-12-14', lift: 'Barbell Back Squat' });
  const squatArea = buildAnalyticsModel(squatState, {
    todayISO: '2026-12-20', tz: TZ, range: { id: 'custom', startISO: '2026-12-14', endISO: '2026-12-20' },
    area: 'strength', exercise: 'Barbell Back Squat',
  }).selectedArea;
  assert.equal(squatArea.headline, '140 kg est. 1RM');
  const squatGoal = squatArea.goalRows.find((goal) => goal.id === 'goal-squat-actual-140x5');
  assert.ok(squatGoal);
  assert.equal(squatGoal.goalType, 'actual');
  assert.ok(Number(squatGoal.currentE1rm) >= 140, 'estimated 1RM reaches the 140 kg target numerically');
  assert.equal(squatGoal.achieved, false, 'an estimated 140 kg squat max cannot satisfy a 140 kg × 5 actual goal');
  assert.equal(squatGoal.achievedEvidence, null);
});

test('A2 golden strength arithmetic: 2,502.5 kg / 60 reps / 5 structured or 6 ordinary sets; 640 drop; 400 per-side; partial/timed/banded/assisted', () => {
  const fixture = emptyLogState();
  const complete = (name, fields = {}) => stampCompletedSet({ c: true, ...fields }, name, fixture);
  const bench1 = stampCompletedSet({ c: true, w: '100', r: '5' }, 'Barbell Bench Press', fixture);
  const bench2 = stampCompletedSet({ c: true, w: '100', r: '4' }, 'Barbell Bench Press', fixture);
  const warm = stampCompletedSet({ c: true, w: '60', r: '8', type: 'W' }, 'Barbell Bench Press', fixture);
  const db = stampCompletedSet({ c: true, w: '20', r: '10' }, 'Dumbbell Bench Press', fixture);
  const squat = stampCompletedSet({ c: true, w: '112.5', r: '5' }, 'Barbell Back Squat', fixture);
  const lungeConvention = catalogueLoadModel('Dumbbell One Arm Lunge');
  const lungeDrop = stampCompletedSet({
    class: 'drop', shape: 'reps', loadMode: 'weighted', completed: true, basis: 'standard',
    loadModel: lungeConvention, loadConvention: lungeConvention, c: true,
    segments: [{ kind: 'drop', w: '20', r: '10', c: true }, { kind: 'drop', w: '15', r: '8', c: true }],
  }, 'Dumbbell One Arm Lunge', fixture);
  const structuredSets = [warm, bench1, bench2, db, lungeDrop, squat];
  const structured = accountStrengthSets(structuredSets);
  const workingReps = (sets) => sets.filter((set) => accountStrengthSet(set).working).reduce((sum, set) => sum + setCompletedReps(set), 0);
  assert.equal(structured.workingVolumeKg, 2502.5);
  assert.equal(workingReps(structuredSets), 60);
  assert.equal(structured.workingSets, 5, 'structured drop is one working-set equivalent');
  assert.equal(structured.warmupVolumeKg, 480, 'warm-up 60 × 8 excluded from working volume');
  assert.equal(accountStrengthSet(lungeDrop).workingVolumeKg, 640, '20×10×2 + 15×8×2 = 640 kg');
  assert.equal(accountStrengthSet(db).workingVolumeKg, 400, '20 kg × 10 per side × 2 sides = 400 kg');
  // Ordinary ungrouped drop rows = six working sets, same 2,502.5 kg and 60 reps.
  const lungeA = complete('Dumbbell One Arm Lunge', { w: '20', r: '10' });
  const lungeB = complete('Dumbbell One Arm Lunge', { w: '15', r: '8' });
  const ordinarySets = [warm, bench1, bench2, db, lungeA, lungeB, squat];
  const ordinary = accountStrengthSets(ordinarySets);
  assert.equal(ordinary.workingVolumeKg, 2502.5);
  assert.equal(workingReps(ordinarySets), 60);
  assert.equal(ordinary.workingSets, 6);
  // Epley bench anchors: 105×5 = 122.5; single 120 = 120; 112.5×6 = 135.0.
  assert.equal(Math.round(estimatedE1rm(105, 5) * 10) / 10, 122.5);
  assert.equal(estimatedE1rm(120, 1), 120);
  assert.equal(Math.round(estimatedE1rm(112.5, 6) * 10) / 10, 135);
  // Partial sides, timed holds, banded and assisted bodyweight work remain honest:
  // partial work is separated (not counted as a completed working set), and
  // timed/banded/assisted sets count as work without inventing kg tonnage/e1RM.
  const partialSide = stampCompletedSet({
    c: false, loadModel: { sideLogging: 'independent' },
    sides: { left: { w: '20', r: '8', c: true }, right: { w: '20', r: '4', c: false } },
  }, 'Bulgarian Split Squat', fixture);
  const partialAccount = accountStrengthSet(partialSide);
  assert.equal(partialAccount.partialSet, 1);
  assert.equal(partialAccount.partialVolumeKg, 320, '20 kg × 8 reps × 2 sides for the completed work = 320 kg partial volume');
  assert.equal(partialAccount.workingSet, 0);
  assert.equal(partialAccount.workingVolumeKg, 0, 'partial set never counts as completed working volume');
  const plank = stampCompletedSet({ c: true, w: '', r: '', sec: 45, mode: 'time', loadMode: 'bodyweight', bw: true }, 'Plank', fixture);
  const plankAccount = accountStrengthSet(plank);
  assert.equal(plankAccount.workingSet, 1);
  assert.equal(plankAccount.workSeconds, 45);
  assert.equal(plankAccount.workingVolumeKg, 0);
  const assisted = stampCompletedSet({ c: true, w: '', r: '6', mode: 'reps', loadMode: 'assisted', assistKg: '20' }, 'Pull-Up', fixture);
  const assistedAccount = accountStrengthSet(assisted);
  assert.equal(assistedAccount.workingSet, 1);
  assert.equal(assistedAccount.workingVolumeKg, 0, 'assistance is recorded, never added as positive tonnage');
  assert.equal(Number.isFinite(Number(assistedAccount.workSeconds)), true);
  const banded = stampCompletedSet({ c: true, w: '', r: '10', mode: 'reps', loadMode: 'banded', band: 'M' }, 'Pull-Up', fixture);
  const bandedAccount = accountStrengthSet(banded);
  assert.equal(bandedAccount.workingSet, 1);
  assert.equal(bandedAccount.workingVolumeKg, 0, 'banded bodyweight work has no fabricated kg volume');
});

test('A2 bench +12.5 kg: independent two-period fixture improves e1RM 122.5 → 135.0 and comparison is +12.5 kg', () => {
  const state = emptyLogState();
  strengthWeek(state, '2026-12-10', 'thu', [{ c: true, w: '105', r: '5', rir: '2' }], { weekStart: '2026-12-07' });
  strengthWeek(state, '2026-12-17', 'thu', [{ c: true, w: '112.5', r: '6', rir: '2' }], { weekStart: '2026-12-14' });
  const analytics = buildAnalyticsModel(state, {
    todayISO: '2026-12-20', tz: TZ, range: { id: 'custom', startISO: '2026-12-14', endISO: '2026-12-20' },
    area: 'strength', exercise: 'Barbell Bench Press',
  });
  const area = analytics.selectedArea;
  assert.equal(area.headline, '135 kg est. 1RM');
  assert.equal(area.charts[0].points.filter((point) => point.value != null).length, 1);
  assert.equal(area.charts[0].points.length, 7, 'one daily bucket per day in the custom week, gaps where no session');
  assert.equal(Math.round(Number(area.charts[0].points.find((point) => point.value != null).value) * 10) / 10, 135);
  assert.ok(Math.abs(area.charts[0].comparison.current - 135) < 1e-9);
  assert.equal(Math.round(Number(area.charts[0].comparison.previous) * 10) / 10, 122.5);
  assert.ok(Math.abs(area.charts[0].comparison.absoluteChange - 12.5) < 1e-9);
  assert.equal(area.charts[0].comparison.direction, 'up');
  assert.equal(area.charts[0].comparison.text, '+10% vs previous period (kg)');
  assert.equal(area.charts[0].comparison.text.includes('12.5'), false, 'comparison text states percentage; absolute values are retained');
  // Exact bench-load scenario: 105 kg × 5 versus 92.5 kg × 5 is +12.5 kg on the bar.
  const loadDeltaState = emptyLogState();
  strengthWeek(loadDeltaState, '2026-12-10', 'thu', [{ c: true, w: '92.5', r: '5', rir: '2' }], { weekStart: '2026-12-07' });
  strengthWeek(loadDeltaState, '2026-12-17', 'thu', [{ c: true, w: '105', r: '5', rir: '2' }], { weekStart: '2026-12-14' });
  const loadDeltaArea = buildAnalyticsModel(loadDeltaState, {
    todayISO: '2026-12-20', tz: TZ, range: { id: 'custom', startISO: '2026-12-14', endISO: '2026-12-20' },
    area: 'strength', exercise: 'Barbell Bench Press',
  }).selectedArea;
  assert.equal(loadDeltaArea.headline, '122.5 kg est. 1RM');
  assert.equal(loadDeltaArea.charts[0].points.find((point) => point.actual != null).actual, 105);
  assert.equal(105 - 92.5, 12.5, '105 kg × 5 versus 92.5 kg × 5 is +12.5 kg');
  assert.equal(Math.round(Number(loadDeltaArea.charts[0].comparison.current) * 10) / 10, 122.5);
  assert.equal(Math.round(Number(loadDeltaArea.charts[0].comparison.previous) * 10) / 10, 107.9, '92.5×5 Epley estimated 1RM');
  assert.equal(loadDeltaArea.charts[0].comparison.direction, 'up');
});

// ── Running, recovery, body, conditioning, motorsport, consistency ───────────
test('A2 running: 12w distance/pace/HR/cadence/efficiency, splits/best efforts, other sports discoverable; walks separate', () => {
  const area = model(EXPERIENCED, '12w', 'running').selectedArea;
  const metrics = Object.fromEntries(area.metrics.map((row) => [row.label, row.value]));
  assert.equal(area.headline, '72.0 km');
  assert.equal(metrics['Run distance'], '72.0 km');
  assert.equal(metrics['Run duration'], '7h 7m');
  assert.equal(metrics['Average pace'], '5:56 /km');
  assert.equal(metrics['Longest run'], '6.0 km');
  assert.equal(metrics['Average / max HR'], '143 avg · 164 max bpm');
  assert.equal(metrics['Cadence'], '84 spm');
  assert.equal(metrics['Efficiency'], '2.49 s/km per bpm');
  assert.equal(metrics['Walks (separate)'], '0 · 0.0 km');
  const tables = new Map(area.tables.map((table) => [table.title, table]));
  assert.equal(tables.get('Runs in range').rows.length, 12);
  assert.ok(tables.get('Best efforts from recorded splits').rows.some((row) => row.label === '5 km' && row.value === '29:10'));
  const splitsTable = tables.get('Recorded splits by run');
  assert.equal(splitsTable.rows.length, 12);
  assert.match(splitsTable.rows[0].note, /Lap 1: 5:50 \(1\.00 km · 140 bpm\)/);
  const other = tables.get('Other supported sports').rows;
  assert.ok(other.some((row) => /Indoor cycling/.test(row.label) && /km/.test(row.value)));
  assert.ok(other.some((row) => /Motocross|Enduro/.test(row.label) && /motorised/.test(row.note)));
  assert.ok(other.some((row) => /Functional training/.test(row.label)));
  assert.ok(area.insights.some((line) => /route maps|GPS/i.test(line)), 'map/Running owner preservation disclosed');
  // Distance is pure runs (12 × 6 km); motorised/walking never inflate it.
  assert.equal(area.headline, '72.0 km');
  // Removing cadence from fixture evidence removes the cadence metric claim rather than zero-claiming it.
  const noCadence = clone(EXPERIENCED);
  for (const week of Object.values(noCadence.weeks || {})) {
    for (const list of Object.values(week.runSessions || {})) {
      for (const run of Array.isArray(list) ? list : []) if (run) { delete run.avgCadence; delete run.cadenceUnit; }
    }
  }
  const noCadenceArea = model(noCadence, '12w', 'running').selectedArea;
  assert.equal(noCadenceArea.metrics.find((row) => row.label === 'Cadence')?.value, 'Not recorded');
});

test('A2 recovery: sleep h+m, HRV/RHR baselines, provenance/freshness/coverage, aligned descriptive rows, metric switch', () => {
  const sleep = model(EXPERIENCED, '30d', 'recovery', { recoveryMetric: 'sleepHours' }).selectedArea;
  const metrics = Object.fromEntries(sleep.metrics.map((row) => [row.label, row.value]));
  assert.equal(sleep.headline, '7h 48m');
  assert.equal(metrics['Sleep · mean'], '7h 48m');
  assert.equal(metrics['Current / latest'], '7h 48m');
  assert.equal(metrics['Completeness'], '30 of 30 days');
  assert.equal(metrics['Source & freshness'], 'Garmin Connect / Health Connect daily readings');
  assert.match(metrics['Personal baseline'], /Within|Below|Above/);
  assert.match(sleep.metrics.find((row) => row.label === 'Personal baseline')?.note || '', /Median 7h 51m over 28 readings/);
  assert.ok(sleep.charts[0].points.every((point) => point.value > 0));
  assert.ok(sleep.charts[0].description.includes('missing days are gaps'));
  assert.ok(sleep.tables.some((table) => /Aligned recovery & training buckets/.test(table.title)));
  const hrv = model(EXPERIENCED, '30d', 'recovery', { recoveryMetric: 'hrv' }).selectedArea;
  assert.equal(hrv.headline, '66 ms');
  assert.equal(Object.fromEntries(hrv.metrics.map((row) => [row.label, row.value]))['Current / latest'], '68 ms');
  const rhr = model(EXPERIENCED, '30d', 'recovery', { recoveryMetric: 'restingHR' }).selectedArea;
  assert.equal(rhr.headline, '49 bpm');
  assert.equal(rhr.charts[0].lowerIsBetter, true);
  // Missing signal stale state does not fabricate a score or values.
  const partialRec = model(buildA2State('partial'), '30d', 'recovery').selectedArea;
  assert.equal(partialRec.empty, true);
  assert.match(partialRec.summary, /unscored|—/);
});

test('A2 body: measured-only waist/body-fat, no inference; empty state discloses measurements unavailable', () => {
  const area = model(EXPERIENCED, '1y', 'body').selectedArea;
  const metrics = Object.fromEntries(area.metrics.map((row) => [row.label, row.value]));
  assert.equal(metrics['Body fat'], '18.1%');
  assert.equal(metrics['Waist'], '84.4 cm');
  assert.equal(metrics['Tape sites'], '4 sites');
  assert.ok(area.tables.some((table) => /Body measurements \(entered only\)/.test(table.title)));
  assert.ok(area.insights.some((line) => /never estimated from weight or photos|never inferred/i.test(line)));
  const empty = model(buildA2State('empty'), '30d', 'body').selectedArea;
  const emptyMetrics = Object.fromEntries(empty.metrics.map((row) => [row.label, row.value]));
  assert.equal(emptyMetrics['Body fat'], 'Not recorded');
  assert.equal(emptyMetrics['Waist'], 'Not recorded');
  assert.equal(empty.empty, true);
  assert.ok(empty.tables.some((table) => /Body measurements/.test(table.title) && table.empty));
  // Removing entered measurements removes the claim (never inferred from weight).
  const noMeasures = clone(EXPERIENCED);
  noMeasures.bodyMeasurements = [];
  const without = model(noMeasures, '1y', 'body').selectedArea;
  const withoutMetrics = Object.fromEntries(without.metrics.map((row) => [row.label, row.value]));
  assert.equal(withoutMetrics['Body fat'], 'Not recorded');
  assert.equal(withoutMetrics['Waist'], 'Not recorded');
});

test('A2 conditioning + motorsport: separate units, unknown effort/zones honest, no fabricated running or sets', () => {
  const conditioning = model(EXPERIENCED, '12w', 'conditioning').selectedArea;
  const cm = Object.fromEntries(conditioning.metrics.map((row) => [row.label, row.value]));
  assert.equal(cm['F45 / functional classes'], '12');
  assert.equal(cm['Other conditioning'], '0');
  assert.equal(cm['Measured zone minutes (4–5)'], 'Not available');
  assert.equal(cm['Provider training load'], 'Not supplied');
  assert.match(conditioning.summary, /zone minutes not recorded/);
  const motorsport = model(EXPERIENCED, LAST_WEEK, 'motorsport').selectedArea;
  const mm = Object.fromEntries(motorsport.metrics.map((row) => [row.label, row.value]));
  assert.equal(mm['Motorised time'], '1h 30m');
  assert.equal(mm['Recorded motorised distance'], '38.0 km');
  assert.equal(mm['Known load'], 'Unknown');
  assert.equal(mm['Session RPE'], 'Not recorded');
  assert.equal(mm['Heart rate'], '151 avg · 178 max bpm');
  assert.equal(mm['Measured zone minutes (4–5)'], '20 min');
  assert.equal(mm['Provider training load'], '88');
  assert.ok(motorsport.insights.some((line) => /never human-powered|separate from running/i.test(line)));
  const run = model(EXPERIENCED, '12w', 'running').selectedArea;
  assert.equal(run.headline, '72.0 km', '12 runs × 6 km; motorised and walking never inflate run distance');
});

test('A2 consistency: plan occurrences not fixed five-session denominator; missed/skipped/moved distinct; no-plan honest', () => {
  const month = model(EXPERIENCED, '30d', 'consistency').selectedArea;
  assert.equal(month.planAvailable, true);
  assert.equal(month.planned, 15);
  assert.equal(month.upcoming, 2);
  assert.equal(month.due, 13);
  assert.equal(month.loggedPlanned, 12);
  assert.equal(month.adherencePct, 92);
  assert.equal(month.missed, 0);
  assert.equal(month.extraActivities, 11);
  assert.equal(month.adherencePct, Math.round((month.loggedPlanned / month.due) * 100));
  assert.notEqual(month.due, 5, 'no fixed five-session denominator');
  assert.ok(month.insights.some((line) => /fixed five-session denominator is never used/i.test(line)));
  const missed = model(buildA2State('missed'), '4w', 'consistency').selectedArea;
  assert.equal(missed.due, 12);
  assert.equal(missed.loggedPlanned, 11);
  assert.equal(missed.missed, 1);
  assert.equal(missed.adherencePct, 92);
  const partial = model(buildA2State('partial'), '4w', 'consistency').selectedArea;
  assert.equal(partial.due, 12);
  assert.equal(partial.loggedPlanned, 9);
  assert.equal(partial.missed, 3);
  assert.equal(partial.adherencePct, 75);
  assert.equal(partial.blocks.length > 0, true);
  const noPlan = model(buildA2State('noplan'), '4w', 'consistency').selectedArea;
  assert.equal(noPlan.planAvailable, false);
  assert.equal(noPlan.adherencePct, null);
  assert.equal(noPlan.empty, true);
  assert.match(noPlan.headlineLabel, /Active days/);
});

test('A2 module gates: disabled Running/Health/Recovery modules gate load/recovery/running areas without deleting data', () => {
  const state = buildA2State('disabled');
  const before = JSON.stringify(state);
  const analytics = model(state, '12w', 'running');
  assert.equal(JSON.stringify(state), before);
  const gated = analytics.areaList.filter((area) => area.disabled).map((area) => area.id);
  assert.deepEqual(gated, ['load', 'running', 'recovery']);
  assert.equal(analytics.selectedArea.disabled, true);
  assert.equal(analytics.selectedArea.headline, 'Module off');
  assert.equal(analytics.selectedArea.charts.length, 0);
  assert.match(analytics.selectedArea.disabledReason, /module is off/i);
  assert.equal(analytics.areaList.find((area) => area.id === 'overview').disabled, false);
  // Enabling modules immediately restores visibility; underlying fixture data still exists.
  const reenabled = clone(state);
  reenabled.settings.modules = { running: true, fasting: true, health: true, recovery: true };
  reenabled.settings.hybridTraining = true;
  assert.equal(model(reenabled, '12w', 'running').areaList.find((area) => area.id === 'running').disabled, false);
});
