// @ts-check
// =============================================================================
// Athlete Dashboard 0.42 — Phase A.1 independent review correction tests
// -----------------------------------------------------------------------------
// Regression coverage for R1–R7 corrections against the synthetic fixtures and
// the real canonical 0.41.2 owners. Preview-only; nothing here is imported by
// the shipped app or precache.
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  buildPreviewState, PREVIEW_TODAY, PREVIEW_TIMEZONE,
} from '../prototype/athlete-dashboard-0.42/fixtures.js';
import {
  buildAthleteDashboard, formatSleepHoursMinutes,
} from '../prototype/athlete-dashboard-0.42/dashboard-model.js';
import { addDaysISO, localDayKey } from '../js/dates.js';

const TZ = PREVIEW_TIMEZONE;
const opts = { todayISO: PREVIEW_TODAY, tz: TZ, range: '30d' };
const clone = (value) => JSON.parse(JSON.stringify(value));
const weekKeyOf = (dateISO) => ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][new Date(`${dateISO}T12:00:00Z`).getUTCDay()];
const shortOf = (key) => ({ sun: 'Sun', mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat' }[key]);
const longOf = (key) => ({ sun: 'Sunday', mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday' }[key]);

function addManual(state, fields) {
  state.manualActivities.push({
    id: fields.id,
    activityType: fields.activityType,
    localDate: fields.localDate,
    startTime: fields.startTime || '18:00',
    durationSec: fields.durationSec,
    distanceM: fields.distanceM ?? null,
    rpe: fields.rpe ?? null,
    label: fields.label || '',
    notes: fields.notes || '',
    source: 'manual',
    createdAt: `${fields.localDate}T18:00:00.000Z`,
    updatedAt: `${fields.localDate}T18:00:00.000Z`,
  });
}

// ── R1 Calendar correctness ──────────────────────────────────────────────────
test('R1: rolling seven-day window uses date-derived weekdays for every weekday and excludes today', () => {
  for (let offset = 0; offset < 7; offset += 1) {
    const todayISO = addDaysISO('2026-12-28', offset);
    const model = buildAthleteDashboard(buildPreviewState('empty'), { todayISO, tz: TZ });
    assert.equal(model.today.weekday, longOf(weekKeyOf(todayISO)));
    const last7 = model.today.last7;
    assert.equal(last7.range.includesToday, false);
    assert.equal(last7.range.semantics, 'rolling-completed-days');
    assert.equal(last7.range.label, 'Last 7 completed days');
    assert.equal(last7.days.length, 7);
    assert.equal(last7.startISO, addDaysISO(todayISO, -7));
    assert.equal(last7.endISO, addDaysISO(todayISO, -1));
    assert.equal(last7.days[0].dateISO, last7.startISO);
    assert.equal(last7.days[6].dateISO, last7.endISO);
    const dates = new Set(last7.days.map((day) => day.dateISO));
    assert.equal(dates.size, 7);
    for (const day of last7.days) {
      const key = weekKeyOf(day.dateISO);
      assert.equal(day.day, key, `date ${day.dateISO} weekday key`);
      assert.equal(day.weekday, shortOf(key), `date ${day.dateISO} short weekday`);
      assert.equal(day.weekdayLong, longOf(key), `date ${day.dateISO} long weekday`);
      assert.notEqual(day.dateISO, todayISO);
      assert.equal(day.dayNumber, Number(day.dateISO.slice(8, 10)));
    }
    assert.equal(model.calendar.rolling7Completed.startISO, last7.startISO);
    assert.equal(model.calendar.rolling7Completed.endISO, last7.endISO);
    assert.equal(model.calendar.rolling7Completed.includesToday, false);
    assert.ok(model.calendar.currentWeek.startISO <= todayISO);
    assert.ok(model.calendar.currentWeek.endISO >= todayISO);
    assert.equal(model.calendar.previousWeek.endISO, addDaysISO(model.calendar.currentWeek.startISO, -1));
    assert.equal(model.week.kind, 'previous-calendar-week');
    assert.equal(model.week.startISO, model.calendar.previousWeek.startISO);
    assert.equal(model.week.endISO, model.calendar.previousWeek.endISO);
    assert.equal(model.week.isPreviousWeek, true);
    assert.equal(model.week.isCurrentWeek, false);
    for (const day of model.week.days) {
      const key = weekKeyOf(day.dateISO);
      assert.equal(day.weekday, shortOf(key));
      assert.equal(day.weekdayLong, longOf(key));
    }
  }
});

test('R1: month, year and historical boundaries keep real dates and weekday labels', () => {
  const cases = [
    ['2026-01-03', '2025-12-27', '2026-01-02'],
    ['2027-01-01', '2026-12-25', '2026-12-31'],
    ['2028-03-01', '2028-02-23', '2028-02-29'],
    ['2026-12-31', '2026-12-24', '2026-12-30'],
  ];
  for (const [todayISO, expectedStart, expectedEnd] of cases) {
    const model = buildAthleteDashboard(buildPreviewState('empty'), { todayISO, tz: TZ });
    assert.equal(model.today.last7.startISO, expectedStart);
    assert.equal(model.today.last7.endISO, expectedEnd);
    assert.equal(model.today.last7.days[0].dateISO, expectedStart);
    assert.equal(model.today.last7.days[6].dateISO, expectedEnd);
    for (const day of model.today.last7.days) {
      const key = weekKeyOf(day.dateISO);
      assert.equal(day.weekday, shortOf(key));
      assert.equal(day.dayNumber, Number(day.dateISO.slice(8, 10)));
    }
  }
  const historical = buildAthleteDashboard(buildPreviewState('experienced'), {
    todayISO: PREVIEW_TODAY, tz: TZ, selectedWeekStart: '2025-12-29',
  });
  assert.equal(historical.week.kind, 'historical-calendar-week');
  assert.equal(historical.week.isCurrentWeek, false);
  assert.equal(historical.week.isPreviousWeek, false);
  assert.deepEqual(historical.week.days.map((day) => day.dateISO), [
    '2025-12-29', '2025-12-30', '2025-12-31', '2026-01-01', '2026-01-02', '2026-01-03', '2026-01-04',
  ]);
  for (const day of historical.week.days) {
    assert.equal(day.weekday, shortOf(weekKeyOf(day.dateISO)));
    assert.equal(day.dayNumber, Number(day.dateISO.slice(8, 10)));
  }
});

test('R1: Australia/Sydney DST transitions keep seven unambiguous days and real weekday labels', () => {
  // Sydney DST ends 5 Apr 2026 and starts 4 Oct 2026.
  const dstCases = [
    { todayISO: '2026-04-06', startISO: '2026-03-30', endISO: '2026-04-05' },
    { todayISO: '2026-10-05', startISO: '2026-09-28', endISO: '2026-10-04' },
  ];
  for (const { todayISO, startISO, endISO } of dstCases) {
    const model = buildAthleteDashboard(buildPreviewState('empty'), {
      todayISO, tz: TZ, selectedWeekStart: startISO,
    });
    assert.equal(model.today.last7.startISO, addDaysISO(todayISO, -7));
    assert.equal(model.today.last7.endISO, addDaysISO(todayISO, -1));
    assert.equal(new Set(model.today.last7.days.map((day) => day.dateISO)).size, 7);
    assert.equal(model.week.startISO, startISO);
    assert.equal(model.week.endISO, endISO);
    assert.equal(model.week.days.length, 7);
    assert.equal(new Set(model.week.days.map((day) => day.dateISO)).size, 7);
    for (const day of [...model.today.last7.days, ...model.week.days]) {
      const key = weekKeyOf(day.dateISO);
      assert.equal(day.day, key);
      assert.equal(day.weekday, shortOf(key));
      assert.equal(day.weekdayLong, longOf(key));
    }
  }
});

test('R1: week labels are derived from actual dates even for a non-Monday week start or Sunday preference', () => {
  const midweekStart = buildAthleteDashboard(buildPreviewState('empty'), {
    todayISO: PREVIEW_TODAY, tz: TZ, selectedWeekStart: '2026-12-30',
  });
  assert.deepEqual(midweekStart.week.days.map((day) => day.weekday), ['Wed', 'Thu', 'Fri', 'Sat', 'Sun', 'Mon', 'Tue']);
  assert.deepEqual(midweekStart.week.days.map((day) => day.dayNumber), [30, 31, 1, 2, 3, 4, 5]);

  const sundayState = buildPreviewState('empty');
  sundayState.settings.weekStartDay = 'sun';
  const sunday = buildAthleteDashboard(sundayState, { todayISO: PREVIEW_TODAY, tz: TZ });
  assert.equal(sunday.calendar.weekStartDay, 'sun');
  assert.equal(sunday.calendar.currentWeek.startISO, '2026-12-27');
  assert.equal(sunday.calendar.previousWeek.startISO, '2026-12-20');
  assert.equal(sunday.week.startISO, '2026-12-20');
  assert.deepEqual(sunday.week.days.map((day) => day.weekday), ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']);
  for (const day of sunday.week.days) assert.equal(day.weekday, shortOf(weekKeyOf(day.dateISO)));
});

// ── R2 Unknown load ──────────────────────────────────────────────────────────
test('R2: wholly unrated week never reports measured zero load', () => {
  const state = buildPreviewState('unrated');
  const model = buildAthleteDashboard(state, opts);
  const last7 = model.today.last7;
  assert.equal(last7.totals.sessionCount, 6);
  assert.equal(last7.totals.ratedSessions, 0);
  assert.equal(last7.totals.unratedSessions, 6);
  assert.equal(last7.totals.totalLoad, 0, 'canonical accounting still sums known load — zero is not presented as measured');
  assert.equal(last7.totals.loadDisplay.state, 'unknown');
  assert.equal(last7.totals.loadDisplay.hasKnownLoad, false);
  assert.equal(last7.totals.loadDisplay.valueText, 'Unknown');
  assert.equal(last7.totals.loadDisplay.unit, '');
  assert.equal(last7.totals.loadDisplay.headline, 'Load unknown');
  assert.match(last7.totals.loadDisplay.coverageText, /0 of 6 sessions rated/);
  assert.match(last7.totals.loadDisplay.coverageText, /6 unrated/);
  const loadCard = model.today.metrics.find((metric) => metric.kind === 'load');
  assert.equal(loadCard.valueText, 'Unknown');
  assert.equal(loadCard.unit, '');
  assert.equal(loadCard.value, null);
  assert.match(loadCard.sub, /0 of 6 sessions rated/);
  const loadReason = model.today.briefing.reasons.find((reason) => reason.id === 'load');
  assert.equal(loadReason.value, 'Load unknown');
  assert.match(loadReason.note, /0 of .* sessions in the last 7 days are rated/);
  assert.match(loadReason.note, /never zero/);
  const loadModule = model.progress.modules.find((module) => module.id === 'loadBalance');
  const toleranceComparisons = loadModule.comparisons.filter((row) => row.label.startsWith('Tolerance ·'));
  const resistanceTolerance = toleranceComparisons.find((row) => row.label.includes('Resistance load'));
  assert.equal(resistanceTolerance.current, 'Unknown');
  assert.match(resistanceTolerance.text, /effort unknown/);
  assert.equal(loadModule.comparisons.some((row) => /0\.00×/.test(row.text) || row.current === '0.00× usual'), false);
  const consistencyRow = model.today.recovery.rows.find((row) => row.id === 'sleepConsistency');
  if (consistencyRow) assert.match(consistencyRow.valueText, /^\d+h \d{2}m ± \d+m$/);
  const week = buildAthleteDashboard(state, { ...opts, selectedWeekStart: '2026-12-21' }).week;
  assert.equal(week.metrics.loadDisplay.state, 'unknown');
  assert.equal(week.metrics.loadDisplay.valueText, 'Unknown');
  for (const day of week.days) {
    if (day.sessions.length) {
      assert.equal(day.loadSummary.state, 'unknown');
      assert.equal(day.loadSummary.valueText, 'Unknown');
      assert.equal(day.load, null);
      assert.equal(day.sessions.every((session) => session.loadKnown === false), true);
    } else {
      assert.equal(day.loadSummary.state, 'empty');
    }
  }
  // Session-level canonical values still preserve duration and unrated flags.
  const f45 = week.sessions.find((session) => session.activityType === 'functional');
  const walk = week.sessions.find((session) => session.activityType === 'walking');
  const enduro = week.sessions.find((session) => session.category === 'motorised');
  for (const session of [f45, walk, enduro]) {
    assert.ok(session);
    assert.equal(session.rated, false);
    assert.equal(session.loadKnown, false);
    assert.equal(session.load, 0);
    assert.ok(session.minutes > 0);
  }
});

test('R2: mixed rated/unrated totals show coverage and partially known wording', () => {
  const partial = buildAthleteDashboard(buildPreviewState('partial'), opts);
  const last7 = partial.today.last7;
  assert.equal(last7.totals.sessionCount, 6);
  assert.equal(last7.totals.ratedSessions, 3);
  assert.equal(last7.totals.unratedSessions, 3);
  assert.equal(last7.totals.totalLoad, 1095);
  assert.equal(last7.totals.loadDisplay.state, 'partial');
  assert.equal(last7.totals.loadDisplay.valueText, '1,095');
  assert.equal(last7.totals.loadDisplay.unit, 'pts known');
  assert.match(last7.totals.loadDisplay.coverageText, /3 of 6 sessions rated/);
  assert.match(last7.totals.loadDisplay.coverageText, /3 unrated/);
  assert.match(last7.totals.loadDisplay.detail, /Partially known total/);
  assert.equal(partial.today.metrics.find((metric) => metric.kind === 'load').valueText, '1,095');
  assert.equal(partial.progress.comparisons.load.isComparable, false);

  const state = buildPreviewState('experienced');
  addManual(state, {
    id: 'manual_preview_extra_walk_friday', activityType: 'walking', localDate: '2026-12-25',
    startTime: '17:00', durationSec: 1800, rpe: null, label: 'Evening walk',
  });
  const mixed = buildAthleteDashboard(state, { ...opts, selectedWeekStart: '2026-12-21' });
  const friday = mixed.week.days.find((day) => day.dateISO === '2026-12-25');
  assert.ok(friday);
  assert.equal(friday.sessions.length, 2);
  assert.equal(friday.loadSummary.state, 'partial');
  assert.equal(friday.loadSummary.valueText, '175');
  assert.equal(friday.loadSummary.unit, 'pts known');
  assert.match(friday.loadSummary.coverageText, /1 of 2 sessions rated/);
  assert.match(friday.loadSummary.coverageText, /1 unrated/);
  assert.match(friday.loadSummary.detail, /Partially known total/);
  // The canonical weekly total stays 1,455 + 0 unrated contribution; Saturday remains unknown.
  assert.equal(mixed.week.metrics.totalLoad, 1455);
  const saturday = mixed.week.days.find((day) => day.dateISO === '2026-12-26');
  assert.equal(saturday.loadSummary.state, 'unknown');
  assert.equal(saturday.loadSummary.valueText, 'Unknown');
});

test('R2: Progress load chart and comparisons stay honest for unrated periods and mixed coverage', () => {
  const unrated = buildAthleteDashboard(buildPreviewState('unrated'), {
    todayISO: PREVIEW_TODAY, tz: TZ, range: '7d',
  });
  const chart = unrated.progress.chartMetrics.load;
  assert.equal(chart.hasData, false);
  assert.equal(chart.valueText, 'Unknown');
  assert.equal(chart.emptyHeadline, 'Load unknown');
  assert.deepEqual(unrated.progress.comparisons.load.text, 'No rated load in this period');
  assert.ok(chart.points.some((point) => point.value === null && point.display === '—'));
  assert.equal(chart.points.some((point) => point.value === 0), false);

  const experienced = buildAthleteDashboard(buildPreviewState('experienced'), opts);
  assert.equal(experienced.progress.chartMetrics.load.valueText, experienced.progress.totals.loadDisplay.valueText);
  assert.equal(experienced.progress.chartMetrics.load.unit, 'pts known');
  assert.equal(experienced.progress.chartMetrics.load.valueText, '6,093');
  assert.equal(experienced.progress.comparisons.load.partial, true);
  assert.match(experienced.progress.comparisons.load.text, /^Known load/);
  assert.match(experienced.progress.comparisons.load.text, /rated/);
  assert.equal(experienced.progress.summary.loadKnownSessions, 17);
  assert.equal(experienced.progress.summary.loadUnknownSessions, 6);
  assert.equal(experienced.progress.conditioning.highIntensityMinutes, null, 'motorised HR-zone minutes never attach to conditioning');
  assert.equal(experienced.today.conditioning.highIntensityMinutes, null);
  assert.equal(experienced.today.conditioning.highIntensityAvailable, false);
});

// ── R3 Strength goals ────────────────────────────────────────────────────────
test('R3: actual-performance and estimated-strength goals stay independent and rep-specific', () => {
  const model = buildAthleteDashboard(buildPreviewState('experienced'), opts);
  const goals = model.progress.strength.goals;
  const benchActual = goals.find((goal) => goal.label === 'Bench press 120 kg × 5');
  const squatActual = goals.find((goal) => goal.label === 'Squat 140 kg × 5');
  const benchEst = goals.find((goal) => goal.label === 'Bench press 140 kg estimated 1RM');
  assert.ok(benchActual && squatActual && benchEst);
  assert.equal(benchActual.goalType, 'actual');
  assert.equal(benchActual.achieved, false, '122.5 kg e1RM must never satisfy a 120 kg × 5 actual goal');
  assert.equal(benchActual.statusLabel, 'Not achieved');
  assert.equal(benchActual.currentActual.weight, 105);
  assert.equal(benchActual.currentActual.reps, 5);
  assert.ok(benchActual.currentE1rm > 120);
  assert.equal(benchActual.pct, 87.5);
  assert.match(benchActual.actualNote, /105 kg × 5/);

  assert.equal(squatActual.goalType, 'actual');
  assert.equal(squatActual.achieved, true);
  assert.equal(squatActual.statusLabel, 'Achieved');
  assert.equal(squatActual.achievedEvidence.weight, 140);
  assert.equal(squatActual.achievedEvidence.reps, 5);
  assert.equal(squatActual.pct, 100);

  assert.equal(benchEst.goalType, 'estimated_1rm');
  assert.equal(benchEst.achieved, false);
  assert.equal(benchEst.targetE1rm, 140);
  assert.equal(benchEst.currentE1rm, 122.5);
  assert.equal(benchEst.pct, 87.5);
  assert.equal(goals.filter((goal) => goal.identity === benchActual.identity).length >= 2, true, 'same lift can carry independent actual and estimated goals');
});

test('R3: e1RM alone never marks a rep-specific goal achieved; an observed set does', () => {
  const state = clone(buildPreviewState('experienced'));
  for (const week of Object.values(state.weeks)) {
    for (const dayLifts of Object.values(week.lifts || {})) {
      if (!dayLifts?.['Barbell Bench Press']) continue;
      dayLifts['Barbell Bench Press'] = [{ c: true, w: '130', r: '1' }];
    }
  }
  const e1rmOnly = buildAthleteDashboard(state, opts);
  const goalA = e1rmOnly.progress.strength.goals.find((goal) => goal.id === 'goal-bench-actual-120x5');
  assert.ok(goalA.currentE1rm > 120, 'estimated 1RM is above target');
  assert.equal(goalA.currentActual, null, 'no 5-rep working set observed');
  assert.equal(goalA.achieved, false);
  assert.equal(goalA.pct, 0);
  assert.match(goalA.actualNote, /No observed 5-rep working set/);

  state.weeks['4'].lifts.mon['Barbell Bench Press'].push({ c: true, w: '120', r: '5' });
  const observed = buildAthleteDashboard(state, opts);
  const goalB = observed.progress.strength.goals.find((goal) => goal.id === 'goal-bench-actual-120x5');
  assert.equal(goalB.achieved, true);
  assert.equal(goalB.achievedEvidence.weight, 120);
  assert.equal(goalB.achievedEvidence.reps, 5);
  assert.equal(goalB.pct, 100);
});

test('R3: existing numeric prGoals keep their estimated-1RM semantics', () => {
  const model = buildAthleteDashboard(buildPreviewState('experienced'), opts);
  const legacy = model.progress.strength.goals.filter((goal) => goal.legacy);
  assert.equal(legacy.length, 3);
  const byRaw = new Map(legacy.map((goal) => [goal.rawLift, goal]));
  assert.equal(byRaw.get('Barbell Bench Press').targetE1rm, 130);
  assert.equal(byRaw.get('Barbell Back Squat').targetE1rm, 170);
  assert.equal(byRaw.get('Overhead Press').targetE1rm, 70);
  for (const goal of legacy) {
    assert.equal(goal.goalType, 'estimated_1rm');
    assert.equal(goal.targetReps, null);
    assert.equal(goal.targetE1rm > 0, true);
    assert.equal(goal.currentE1rm, model.progress.strength.records.rows.find((row) => row.lift === goal.canonicalLift)?.bestE1rm);
  }
  assert.equal(byRaw.get('Overhead Press').canonicalLift, 'Barbell Overhead Press');
});

// ── R4 Configurable performance dashboard ────────────────────────────────────
test('R4: performance indicators are configurable, orderable, hideable and lift/goal-aware', () => {
  const state = clone(buildPreviewState('experienced'));
  state.settings.dashboardPerformance = {
    indicators: [
      { id: 'i-running', kind: 'running' },
      { id: 'i-lift', kind: 'lift', lift: 'Barbell Back Squat' },
      { id: 'i-load', kind: 'load', hidden: true },
      { id: 'i-consistency', kind: 'consistency' },
      { id: 'i-goal', kind: 'goal', goalId: 'goal-bench-actual-120x5' },
      { id: 'i-conditioning', kind: 'conditioning' },
      { id: 'i-cycling', kind: 'cycling' },
      { id: 'i-bodyweight', kind: 'bodyweight' },
      { id: 'i-recovery', kind: 'recovery' },
      { id: 'i-motorsport', kind: 'motorsport' },
    ],
  };
  const model = buildAthleteDashboard(state, opts);
  assert.deepEqual(model.today.metrics.map((metric) => metric.id), [
    'i-running', 'i-lift', 'i-consistency', 'i-goal', 'i-conditioning', 'i-cycling', 'i-bodyweight', 'i-recovery', 'i-motorsport',
  ]);
  const byId = new Map(model.today.metrics.map((metric) => [metric.id, metric]));
  assert.equal(byId.get('i-load'), undefined, 'hidden indicator is removed from Today');
  assert.equal(byId.get('i-lift').label, 'Back Squat');
  assert.equal(byId.get('i-lift').valueText, '140');
  assert.equal(byId.get('i-lift').unit, 'kg × 5');
  assert.equal(byId.get('i-goal').label, 'Bench press 120 kg × 5');
  assert.match(byId.get('i-goal').sub, /Not achieved/);
  assert.match(byId.get('i-goal').sub, /target 120 kg × 5/);
  assert.equal(byId.get('i-running').valueText, '6.0 km');
  assert.equal(byId.get('i-conditioning').valueText, '45 min');
  assert.equal(byId.get('i-cycling').valueText, '—');
  assert.match(byId.get('i-cycling').sub, /No cycling sessions in the last 7 completed days/);
  assert.equal(byId.get('i-bodyweight').valueText, '82.4 kg');
  assert.equal(byId.get('i-recovery').valueText, '82');
  assert.equal(byId.get('i-recovery').unit, '/100');
  assert.equal(byId.get('i-consistency').valueText, '6 days');
  assert.equal(byId.get('i-motorsport').valueText, '1h 30m');
  assert.match(byId.get('i-motorsport').sub, /38.0 km recorded/);

  // Progress chart switches to configured indicators, with no fixed bench/5K slot.
  const order = model.progress.chartMetricOrder;
  assert.equal(order[0], 'load');
  assert.ok(order.includes('running'));
  assert.ok(order.includes('lift:custom:Barbell Back Squat'));
  assert.ok(order.includes('goal:goal-bench-actual-120x5'));
  assert.ok(order.includes('conditioning'));
  assert.ok(order.includes('cycling'));
  assert.ok(order.includes('bodyweight'));
  assert.ok(order.includes('consistency'));
  assert.ok(order.includes('motorsport'));
  assert.equal(order.some((id) => id.includes('barbell_bench_press')), false);
  assert.equal(model.progress.chartMetrics.fiveK, undefined);
  assert.equal(model.progress.chartMetrics.bench, undefined);
  assert.equal(model.progress.chartMetrics.cycling.hasData, true);
  assert.equal(model.progress.cycling.sessions, 1);
  assert.equal(model.progress.chartMetrics['lift:custom:Barbell Back Squat'].valueText, '140');
  assert.equal(model.progress.chartMetrics['goal:goal-bench-actual-120x5'].goal.statusLabel, 'Not achieved');
  assert.equal(model.performance.catalog.length, 10);
  assert.ok(model.performance.liftOptions.some((option) => option.name === 'Barbell Back Squat'));
  assert.ok(model.performance.goalOptions.some((goal) => goal.goalType === 'actual'));
  assert.ok(model.performance.goalOptions.some((goal) => goal.goalType === 'estimated_1rm'));

  // Cycling is supported when a cycling session exists in the indicator window.
  const cyclingState = clone(state);
  cyclingState.manualActivities.push({
    id: 'manual_preview_last7_cycle', activityType: 'indoor_cycling', localDate: '2026-12-27',
    startTime: '09:00', durationSec: 2700, distanceM: 18000, rpe: 6, label: 'Indoor cycling',
    notes: '', source: 'manual', createdAt: '2026-12-27T18:00:00.000Z', updatedAt: '2026-12-27T18:00:00.000Z',
  });
  const cyclingModel = buildAthleteDashboard(cyclingState, opts);
  const cyclingCard = cyclingModel.today.metrics.find((metric) => metric.id === 'i-cycling');
  assert.equal(cyclingCard.valueText, '45 min');
  assert.match(cyclingCard.sub, /1 ride · 18.0 km/);
});

test('R4: unavailable indicators stay documented and never fabricate values', () => {
  const state = clone(buildPreviewState('empty'));
  state.settings.dashboardPerformance = {
    indicators: [
      { id: 'e-cycling', kind: 'cycling' },
      { id: 'e-bodyweight', kind: 'bodyweight' },
      { id: 'e-recovery', kind: 'recovery' },
      { id: 'e-goal', kind: 'goal' },
      { id: 'e-lift', kind: 'lift' },
      { id: 'e-motorsport', kind: 'motorsport' },
      { id: 'e-conditioning', kind: 'conditioning' },
      { id: 'e-consistency', kind: 'consistency' },
    ],
  };
  const model = buildAthleteDashboard(state, opts);
  const byId = new Map(model.today.metrics.map((metric) => [metric.id, metric]));
  assert.equal(byId.get('e-cycling').value, null);
  assert.equal(byId.get('e-cycling').valueText, '—');
  assert.match(byId.get('e-cycling').sub, /No cycling sessions/);
  assert.equal(byId.get('e-bodyweight').value, null);
  assert.match(byId.get('e-bodyweight').sub, /No weigh-ins/);
  assert.equal(byId.get('e-recovery').value, null);
  assert.equal(byId.get('e-goal').valueText, '—');
  assert.match(byId.get('e-goal').sub, /No strength goal/);
  assert.equal(byId.get('e-lift').lift, null);
  assert.match(byId.get('e-lift').sub, /No eligible lift/);
  assert.equal(byId.get('e-motorsport').valueText, '—');
  assert.match(byId.get('e-motorsport').sub, /No motorised sessions/);
  assert.equal(byId.get('e-conditioning').valueText, '—');
  assert.equal(byId.get('e-consistency').valueText, '0 days');
  assert.equal(byId.get('e-consistency').hasSpark, false);

  // Empty indicator list is respected rather than silently re-seeded.
  state.settings.dashboardPerformance = { indicators: [] };
  assert.equal(buildAthleteDashboard(state, opts).today.metrics.length, 0);
});

// ── R5 Planned vs completed ──────────────────────────────────────────────────
test('R5: morning recorded activity never hides an outstanding planned session', () => {
  const model = buildAthleteDashboard(buildPreviewState('planning'), {
    todayISO: PREVIEW_TODAY, tz: TZ, selectedWeekStart: '2026-12-28',
  });
  const monday = model.week.days.find((day) => day.dateISO === '2026-12-28');
  assert.ok(monday);
  assert.equal(monday.sessions.length, 1);
  assert.equal(monday.sessions[0].title, 'Morning walk');
  assert.equal(monday.plannedItems.length, 1);
  assert.equal(monday.plannedItems[0].title, 'Upper A');
  assert.equal(monday.plannedItems[0].status, 'planned');
  assert.equal(monday.hasRecorded, true);
  assert.equal(monday.hasPendingPlanned, true);
  assert.equal(monday.status, 'planned', 'unrelated recorded activity must not mark the planned day completed');
  assert.equal(monday.outcome.pendingCount, 1);
  assert.equal(monday.outcome.completedCount, 0);
  assert.match(monday.title, /Morning walk/);
  assert.match(monday.title, /Upper A \(planned\)/);
  assert.equal(model.week.kind, 'current-calendar-week');
  assert.equal(model.week.isCurrentWeek, true);
});

test('R5: multiple recorded sessions, recorded-only days and completed plans with extra activity stay distinct', () => {
  const state = clone(buildPreviewState('experienced'));
  addManual(state, {
    id: 'manual_preview_extra_walk_wed', activityType: 'walking', localDate: '2026-12-23',
    startTime: '18:00', durationSec: 1200, rpe: null, label: 'Evening walk',
  });
  addManual(state, {
    id: 'manual_preview_extra_walk_mon', activityType: 'walking', localDate: '2026-12-21',
    startTime: '18:00', durationSec: 1800, rpe: null, label: 'Evening walk',
  });
  const model = buildAthleteDashboard(state, { ...opts, selectedWeekStart: '2026-12-21' });
  const wednesday = model.week.days.find((day) => day.dateISO === '2026-12-23');
  assert.equal(wednesday.sessions.length, 2);
  assert.equal(wednesday.hasRecorded, true);
  assert.equal(wednesday.hasPendingPlanned, false);
  assert.equal(wednesday.status, 'recorded');
  assert.match(wednesday.title, /Recovery walk/);
  assert.match(wednesday.title, /Evening walk/);

  const monday = model.week.days.find((day) => day.dateISO === '2026-12-21');
  assert.equal(monday.sessions.length, 2);
  assert.equal(monday.plannedItems.length, 1);
  assert.equal(monday.plannedItems[0].status, 'completed');
  assert.equal(monday.status, 'completed');
  assert.equal(monday.hasRecorded, true);
  assert.match(monday.title, /Upper A/);
  assert.match(monday.title, /Evening walk/);
  assert.equal(model.week.days.find((day) => day.dateISO === '2026-12-27').status, 'rest');
});

test('R5: missed, moved, skipped and substituted planned sessions remain explicit', () => {
  // Missed: a historical planned session without logged evidence.
  const missedState = clone(buildPreviewState('experienced'));
  delete missedState.weeks['4'].lifts.mon;
  delete missedState.weeks['4'].gymStats.mon;
  delete missedState.weeks['4'].sessionStatus.mon;
  const missed = buildAthleteDashboard(missedState, { ...opts, selectedWeekStart: '2026-12-21' });
  const missedDay = missed.week.days.find((day) => day.dateISO === '2026-12-21');
  assert.equal(missedDay.status, 'missed');
  assert.equal(missedDay.plannedItems[0].status, 'missed');
  assert.equal(missedDay.outcome.missedCount, 1);
  assert.match(missedDay.title, /Upper A \(missed\)/);

  // Moved: current week Monday plan moved to Tuesday.
  const movedState = clone(buildPreviewState('experienced'));
  movedState.weekSchedule = { '2026-12-28': { mon: '2026-12-29' } };
  movedState.weekScheduleMeta = { '2026-12-28': { mon: { status: 'moved', originalDate: '2026-12-28' } } };
  const moved = buildAthleteDashboard(movedState, { todayISO: PREVIEW_TODAY, tz: TZ, selectedWeekStart: '2026-12-28' });
  const movedAway = moved.week.days.find((day) => day.dateISO === '2026-12-28');
  const movedIn = moved.week.days.find((day) => day.dateISO === '2026-12-29');
  assert.equal(movedAway.status, 'moved');
  assert.equal(movedAway.plannedItems[0].status, 'moved');
  assert.equal(movedAway.plannedItems[0].movedTo, '2026-12-29');
  assert.match(movedAway.title, /Upper A \(moved\)/);
  assert.equal(movedIn.status, 'planned');
  assert.equal(movedIn.plannedItems[0].status, 'planned');
  assert.match(movedIn.title, /Upper A \(planned\)/);

  // Skipped: current week Monday explicitly skipped.
  const skippedState = clone(buildPreviewState('experienced'));
  skippedState.weekSchedule = {};
  skippedState.weekScheduleMeta = { '2026-12-28': { mon: { status: 'skipped' } } };
  const skipped = buildAthleteDashboard(skippedState, { todayISO: PREVIEW_TODAY, tz: TZ, selectedWeekStart: '2026-12-28' });
  const skippedDay = skipped.week.days.find((day) => day.dateISO === '2026-12-28');
  assert.equal(skippedDay.status, 'skipped');
  assert.equal(skippedDay.plannedItems[0].status, 'skipped');
  assert.match(skippedDay.title, /Upper A \(skipped\)/);

  // Substituted: explicit canonical liftMeta replacement fulfils the planned slot.
  const substitutedState = clone(buildPreviewState('experienced'));
  const week4 = substitutedState.weeks['4'];
  const originalSets = week4.lifts.thu['Barbell Back Squat'];
  delete week4.lifts.thu['Barbell Back Squat'];
  week4.lifts.thu['Goblet Squat'] = originalSets.map((set) => ({ ...set, w: '32' }));
  week4.liftOrder.thu = ['Goblet Squat', 'Romanian Deadlift', 'Walking Lunge', 'Standing Calf Raise'];
  week4.liftMeta = { thu: { 'Goblet Squat': { replaces: 'Barbell Back Squat' } } };
  const substituted = buildAthleteDashboard(substitutedState, { ...opts, selectedWeekStart: '2026-12-21' });
  const thursday = substituted.week.days.find((day) => day.dateISO === '2026-12-24');
  assert.equal(thursday.status, 'substituted');
  assert.equal(thursday.plannedItems[0].status, 'substituted');
  assert.equal(thursday.plannedItems[0].substitutions[0].replacement, 'Goblet Squat');
  assert.equal(thursday.plannedItems[0].substitutions[0].replaced, 'Barbell Back Squat');
  assert.match(thursday.title, /Substituted: Goblet Squat for Barbell Back Squat/);
});

// ── R6 Analytical depth ──────────────────────────────────────────────────────
test('R6: Progress exposes nine expandable modules with canonical disclosures and partial-period context', () => {
  const model = buildAthleteDashboard(buildPreviewState('experienced'), opts);
  const modules = model.progress.modules;
  assert.deepEqual(modules.map((module) => module.id), [
    'strengthProgression', 'muscleExposure', 'runningEfforts', 'conditioningClass',
    'recoveryPhysiology', 'loadBalance', 'bodyComposition', 'motorsportEnduro', 'consistencyAdherence',
  ]);
  for (const module of modules) {
    assert.ok(module.title && module.summary && module.headline);
    assert.ok(module.rangeLabel);
    assert.equal(module.empty, false, `${module.id} should have populated fixture data`);
    assert.ok(module.disclosure.source.includes('/'), `${module.id} names source owners`);
    assert.ok(module.disclosure.calculation.length > 20, `${module.id} discloses calculation`);
    assert.ok(module.disclosure.freshness.length > 0, `${module.id} discloses freshness`);
    assert.ok(module.disclosure.coverage.length > 0, `${module.id} discloses coverage`);
    assert.ok(Array.isArray(module.disclosure.limitations) && module.disclosure.limitations.length > 0);
    assert.ok(Array.isArray(module.disclosure.missing));
    assert.ok(Array.isArray(module.comparisons) && module.comparisons.length > 0, `${module.id} has previous-period comparison`);
    assert.ok(module.metrics.length > 0, `${module.id} has metrics`);
    assert.equal(module.partial, module.id === 'recoveryPhysiology' || module.id === 'muscleExposure' ? false : true);
  }
  const byId = new Map(modules.map((module) => [module.id, module]));
  assert.equal(byId.get('strengthProgression').metrics.find((row) => row.label === 'Working sets').value, '132');
  assert.equal(byId.get('strengthProgression').details.some((row) => row.label === 'Bench press 120 kg × 5' && /Not achieved/.test(row.note)), true);
  assert.equal(byId.get('strengthProgression').details.some((row) => row.label === 'Squat 140 kg × 5' && /Achieved/.test(row.note)), true);
  assert.match(byId.get('strengthProgression').disclosure.freshness, /2026-12-24/);
  assert.match(byId.get('strengthProgression').disclosure.limitations.join(' '), /not marked achieved from estimated 1RM/i);

  assert.match(byId.get('muscleExposure').metrics.find((row) => row.label === 'Working sets · selected range').value, /132/);
  assert.match(byId.get('muscleExposure').disclosure.calculation, /canonical muscle-load/);

  assert.equal(byId.get('runningEfforts').metrics.find((row) => row.label === 'Run distance').value, '24.0 km');
  assert.ok(byId.get('runningEfforts').details.some((row) => row.label === '5 km' && row.value !== '—'));
  assert.match(byId.get('runningEfforts').disclosure.coverage, /4 of 4 recorded runs in range have splits/);

  assert.match(byId.get('conditioningClass').metrics.find((row) => row.label === 'Conditioning time').value, /3h/);
  assert.match(byId.get('conditioningClass').metrics.find((row) => row.label === 'HR zones 4–5').value, /Not available/);
  assert.match(byId.get('conditioningClass').disclosure.limitations.join(' '), /duration and sRPE only/i);

  assert.equal(byId.get('recoveryPhysiology').metrics.find((row) => row.label === 'Sleep').value, '7h 48m');
  assert.equal(byId.get('recoveryPhysiology').metrics.find((row) => row.label === 'HRV').value, '66 ms');
  assert.equal(byId.get('recoveryPhysiology').metrics.find((row) => row.label === 'Resting heart rate').value, '49 bpm');
  assert.match(byId.get('recoveryPhysiology').disclosure.calculation, /canonical recovery-detail owner/);

  const loadLabels = byId.get('loadBalance').metrics.map((row) => row.label).join(' | ');
  assert.match(loadLabels, /ATL/);
  assert.match(loadLabels, /CTL/);
  assert.match(loadLabels, /TSB/);
  assert.match(byId.get('loadBalance').disclosure.source, /brain\/load_models\.js/);
  assert.match(byId.get('loadBalance').disclosure.calculation, /recomputeLoadMetrics/);
  assert.match(byId.get('loadBalance').metrics.find((row) => row.label.startsWith('Rated load · selected period')).note, /rated/);

  assert.equal(byId.get('bodyComposition').metrics.find((row) => row.label === 'Latest weight').value, '82.4 kg');
  assert.equal(byId.get('bodyComposition').metrics.find((row) => row.label === 'Body fat').value, 'Not recorded');
  assert.match(byId.get('bodyComposition').disclosure.limitations.join(' '), /never estimated/i);

  assert.match(byId.get('motorsportEnduro').metrics.find((row) => row.label === 'Recorded distance').value, /64\.0 km/);
  assert.match(byId.get('motorsportEnduro').disclosure.limitations.join(' '), /never treated as human-powered/);

  assert.match(byId.get('consistencyAdherence').metrics.find((row) => row.label === 'Plan adherence').value, /92%/);
  assert.match(byId.get('consistencyAdherence').disclosure.source, /programs\/plan-analytics\.js/);
  assert.match(byId.get('consistencyAdherence').partialNote, /partial/);

  // Partial periods and range changes are explicit.
  const weekRange = buildAthleteDashboard(buildPreviewState('experienced'), { todayISO: PREVIEW_TODAY, tz: TZ, range: '7d' });
  assert.equal(weekRange.progress.range.id, '7d');
  assert.equal(weekRange.progress.modules.find((module) => module.id === 'runningEfforts').rangeLabel, weekRange.progress.rangeLabel);
  assert.equal(weekRange.progress.modules.find((module) => module.id === 'runningEfforts').partial, weekRange.progress.range.isPartial);
});

test('R6: empty and partial data show missing-state modules without fabricating analytics', () => {
  const partial = buildAthleteDashboard(buildPreviewState('partial'), opts);
  assert.equal(partial.progress.modules.find((module) => module.id === 'recoveryPhysiology').empty, true);
  assert.equal(partial.progress.modules.find((module) => module.id === 'bodyComposition').empty, true);
  assert.ok(partial.progress.modules.find((module) => module.id === 'bodyComposition').disclosure.missing.some((line) => /weigh-in/i.test(line)));

  const empty = buildAthleteDashboard(buildPreviewState('empty'), opts);
  for (const module of empty.progress.modules) {
    assert.equal(module.empty, true, `${module.id} empty state`);
    assert.ok(module.emptyHeadline);
    assert.ok(module.disclosure.missing.length > 0);
  }
  assert.equal(empty.progress.modules.find((module) => module.id === 'loadBalance').headline, '—');
  assert.equal(empty.progress.modules.find((module) => module.id === 'consistencyAdherence').metrics.find((row) => row.label === 'Plan adherence').value, 'No active plan');
});

test('R6: dashboard model composes canonical owners and contains no fixed bench/5K calculation path', () => {
  const source = readFileSync(new URL('../prototype/athlete-dashboard-0.42/dashboard-model.js', import.meta.url), 'utf8');
  assert.ok(source.includes("from '../../js/activities/accounting.js'"));
  assert.ok(source.includes("from '../../js/analytics/readiness.js'"));
  assert.ok(source.includes("from '../../js/analytics/recovery-detail.js'"));
  assert.ok(source.includes("from '../../js/metrics/hybrid-load.js'"));
  assert.ok(source.includes("from '../../js/brain/load_models.js'"));
  assert.ok(source.includes("from '../../js/programs/plan-analytics.js'"));
  assert.equal(source.includes("'Barbell Bench Press'"), false, 'no hardcoded bench press dependency in the model');
  assert.equal(/\bfiveK\b/.test(source), false, 'no fixed 5K metric path in the model');
});

// ── R7 Visual data prerequisites ─────────────────────────────────────────────
test('R7: sleep uses hours and minutes everywhere the model exposes it', () => {
  assert.equal(formatSleepHoursMinutes(7.8), '7h 48m');
  assert.equal(formatSleepHoursMinutes(8), '8h 00m');
  assert.equal(formatSleepHoursMinutes(0.5), '30m');
  assert.equal(formatSleepHoursMinutes(null), '—');
  const model = buildAthleteDashboard(buildPreviewState('experienced'), opts);
  assert.equal(model.today.readiness.signals.sleep.valueText, '7h 48m');
  assert.equal(model.today.readiness.rows.find((row) => row.id === 'sleepHours').valueText, '7h 48m');
  assert.equal(model.progress.modules.find((module) => module.id === 'recoveryPhysiology').metrics.find((row) => row.label === 'Sleep').value, '7h 48m');
  const stale = buildAthleteDashboard(buildPreviewState('stale'), opts);
  assert.match(stale.today.readiness.signals.sleep.valueText, /^\d+h \d{2}m$/);
});

test('R7: production-intended model labels carry no concept prefixes and History week remains addressable', () => {
  const model = buildAthleteDashboard(buildPreviewState('experienced'), opts);
  assert.equal(JSON.stringify(model.week).includes('A · Today'), false);
  assert.equal(JSON.stringify(model.week).includes('B · Week'), false);
  assert.equal(JSON.stringify(model.week).includes('C · Progress'), false);
  assert.equal(model.today.last7.range.label, 'Last 7 completed days');
  assert.equal(model.calendar.currentWeek.label, 'Current calendar week');
  assert.equal(model.calendar.previousWeek.label, 'Previous calendar week');
  const appSource = readFileSync(new URL('../prototype/athlete-dashboard-0.42/app.js', import.meta.url), 'utf8');
  assert.equal(appSource.includes('A · Today'), false);
  assert.equal(appSource.includes('B · Week'), false);
  assert.equal(appSource.includes('C · Progress'), false);
  assert.ok(appSource.includes('class="ad-history-btn'));
  assert.ok(appSource.includes('data-action="open-week"'));
});
