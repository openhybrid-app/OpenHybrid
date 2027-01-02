// @ts-check
// =============================================================================
// Athlete Dashboard 0.42 Phase B.1 — strength metric integrity regressions
// -----------------------------------------------------------------------------
// Exercises the REAL production dashboard model (js/dashboard/), never the
// prototype preview, over synthetic state constructed from canonical owners.
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAthleteDashboard, clearDashboardCache } from '../js/dashboard/athlete-model.js';
import {
  exportAdditivePayload, importAdditivePayload,
} from '../js/dashboard/persistence-contract.js';
import {
  buildA2State, PREVIEW_TODAY, PREVIEW_TIMEZONE as TZ,
} from '../prototype/athlete-dashboard-0.42-a2/fixtures.js';
import { stampCompletedSet } from '../js/exercises/load-model.js';
import { accountStrengthSet } from '../js/workout/volume-accounting.js';
import { setCompletedReps } from '../js/set-utils.js';
import { removeExerciseSetup } from '../js/workout/exercise-setups.js';

const TODAY = PREVIEW_TODAY;
const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
let weekCounter = 0;

function dayKey(dateISO) {
  return WEEKDAYS[new Date(`${dateISO}T12:00:00Z`).getUTCDay()];
}
function emptyState(weightUnit = 'kg') {
  const state = buildA2State('noplan');
  state.settings.weightUnit = weightUnit;
  state.settings.exercisePrefs = {};
  state.settings.modules = {};
  state.weeks = {};
  state.manualActivities = [];
  state.bodyWeightLog = [];
  state.bodyMeasurements = [];
  state.wellnessLog = [];
  state.strengthGoals = [];
  state.prGoals = {};
  return state;
}
function addDay(state, dateISO, lifts, { title = 'Strength test', rpe = '8' } = {}) {
  const day = dayKey(dateISO);
  const key = `b1-${dateISO}-${++weekCounter}`;
  state.weeks[key] = {
    sessionId: key,
    activationId: 'act_b1_test',
    programId: 'prog_b1_test',
    sessionTitle: title,
    dates: { [day]: dateISO },
    lifts: { [day]: lifts },
    liftOrder: { [day]: Object.keys(lifts) },
    gymRpe: { [day]: rpe },
    gymStats: { [day]: { time: '45:00' } },
    sessionStatus: { [day]: 'finished' },
    runs: {}, runSessions: {}, liftMeta: {}, notes: {},
  };
  return key;
}
const complete = (state, name, fields = {}) => stampCompletedSet({ c: true, ...fields }, name, state);
const bench = (state, weight, reps, extra = {}) => complete(state, 'Barbell Bench Press', { w: String(weight), r: String(reps), ...extra });
const RANGE = { id: 'custom', startISO: '2026-12-21', endISO: '2026-12-27' };
const PREV_RANGE = '2026-12-14';
const CURR = '2026-12-21';

function modelFor(state, range = RANGE, options = {}) {
  return buildAthleteDashboard(state, {
    todayISO: TODAY, tz: TZ, analyticsRange: range, area: 'strength',
    exercise: 'Barbell Bench Press', ...options,
  }).analytics;
}
function strength(state, range = RANGE, options = {}) {
  return modelFor(state, range, options).areas.strength;
}
function metricRow(area, label) {
  return area.metrics.find((row) => row.label === label);
}

test('B1 R1: 105×5 vs 92.5×5 observed comparison keeps headline/comparison/chart/readout/goal/e1RM on one selected metric', () => {
  const state = emptyState();
  state.strengthGoals = [{ id: 'goal-bench-120x5', exercise: 'Barbell Bench Press', type: 'actual', weightKg: 120, reps: 5 }];
  addDay(state, PREV_RANGE, { 'Barbell Bench Press': [bench(state, 92.5, 5)] });
  addDay(state, CURR, { 'Barbell Bench Press': [bench(state, 105, 5)] });
  const area = strength(state);
  assert.equal(area.selectedMetric, 'actual_reps', 'actual rep goal leads observed performance');
  assert.equal(area.observed.targetReps, 5);
  assert.equal(area.headline, '105 kg × 5');
  assert.match(area.headlineLabel, /Goal 120 kg × 5 · 15 kg remaining/);
  const comparison = area.comparisons[0];
  assert.equal(comparison.isComparable, true);
  assert.equal(comparison.percentageChange, 13.5);
  assert.equal(comparison.absoluteChange, 12.5);
  assert.match(comparison.text, /\+12\.5 kg vs 92\.5 kg × 5 \(previous period\) · \+13\.5% observed improvement/);
  assert.equal(area.chart.series.length, 1);
  assert.equal(area.chart.series[0].id, 'actual_reps');
  assert.match(area.chart.title, /5-rep observed/);
  assert.equal(area.chart.comparison.text, comparison.text);
  const currPoint = area.chart.points.find((point) => point.startISO === CURR);
  const prevPoint = area.chart.previous.points.find((point) => point.startISO === PREV_RANGE);
  assert.equal(currPoint.display, '105 kg × 5');
  assert.equal(prevPoint.display, '92.5 kg × 5');
  assert.equal(currPoint.value, 105);
  assert.equal(prevPoint.value, 92.5);
  assert.match(currPoint.qualifier, /exact 5 reps/);
  assert.equal(area.chart.previous.points.find((point) => point.startISO === PREV_RANGE)?.display, '92.5 kg × 5');
  // Separate e1RM estimate, lifetime PB, latest observed and current/previous all distinct.
  assert.equal(metricRow(area, 'Estimated 1RM (separate estimate)').value, '122.5 kg');
  assert.match(metricRow(area, 'Lifetime personal best through 2026-12-27').value, /^105 kg × 5/);
  assert.match(metricRow(area, 'Latest observed performance').value, /^105 kg × 5/);
  assert.equal(area.goalProgress.remainingKg, 15);
  assert.equal(area.goalProgress.achieved, false);
  assert.equal(area.observed.currentBest.display, '105 kg × 5');
  assert.equal(area.observed.previousBest.display, '92.5 kg × 5');
  assert.equal(area.observed.lifetimeBest.display, '105 kg × 5');
  assert.equal(area.observed.latest.display, '105 kg × 5');
  assert.equal(area.observed.rows.length, 1);
  assert.equal(area.observed.rows[0].exact, true);
  assert.match(area.chart.description, /never substituted/i);
  assert.match(area.chart.points.find((p) => p.startISO === CURR).detail.lines[0], /Observed 5-rep best: 105 kg × 5 · exact 5 reps/);

  // A distinct earlier lifetime best is labelled separately and feeds goal progress.
  const withOlderBest = emptyState();
  withOlderBest.strengthGoals = [{ id: 'goal-bench-120x5', exercise: 'Barbell Bench Press', type: 'actual', weightKg: 120, reps: 5 }];
  addDay(withOlderBest, '2026-11-02', { 'Barbell Bench Press': [bench(withOlderBest, 110, 5)] });
  addDay(withOlderBest, PREV_RANGE, { 'Barbell Bench Press': [bench(withOlderBest, 92.5, 5)] });
  addDay(withOlderBest, CURR, { 'Barbell Bench Press': [bench(withOlderBest, 105, 5)] });
  const older = strength(withOlderBest);
  assert.equal(older.headline, '105 kg × 5');
  assert.equal(older.observed.currentBest.display, '105 kg × 5');
  assert.equal(older.observed.previousBest.display, '92.5 kg × 5');
  assert.equal(older.observed.lifetimeBest.display, '110 kg × 5');
  assert.equal(older.observed.latest.display, '105 kg × 5');
  assert.equal(older.goalProgress.remainingKg, 10);
});

test('B1 R1: improved e1RM never changes five-rep observed comparison; improved five-rep performance never inherits declining e1RM', () => {
  // Improved e1RM via a higher-rep set, unchanged 5-rep best 105 kg.
  const e1rmUp = emptyState();
  e1rmUp.strengthGoals = [{ id: 'g5', exercise: 'Barbell Bench Press', type: 'actual', weightKg: 120, reps: 5 }];
  addDay(e1rmUp, PREV_RANGE, { 'Barbell Bench Press': [bench(e1rmUp, 105, 5)] });
  addDay(e1rmUp, CURR, { 'Barbell Bench Press': [bench(e1rmUp, 105, 5), bench(e1rmUp, 95, 10)] });
  const areaUp = strength(e1rmUp);
  assert.equal(areaUp.selectedMetric, 'actual_reps');
  assert.equal(areaUp.headline, '105 kg × 5');
  assert.equal(areaUp.comparisons[0].percentageChange, 0);
  assert.match(areaUp.comparisons[0].text, /Unchanged observed performance vs 105 kg × 5/);
  const e1rmMetric = strength(e1rmUp, RANGE, { metric: 'e1rm' });
  assert.equal(e1rmMetric.selectedMetric, 'e1rm');
  assert.equal(e1rmMetric.comparisons[0].isComparable, true);
  assert.match(e1rmMetric.comparisons[0].text, /^\+/);
  assert.notEqual(e1rmMetric.headline, areaUp.headline);
  assert.equal(e1rmMetric.chart.series[0].id, 'e1rm');

  // Improved 5-rep load while estimated 1RM declines (previous 105×10 vs current 106×5).
  const e1rmDown = emptyState();
  e1rmDown.strengthGoals = [{ id: 'g5', exercise: 'Barbell Bench Press', type: 'actual', weightKg: 130, reps: 5 }];
  addDay(e1rmDown, PREV_RANGE, { 'Barbell Bench Press': [bench(e1rmDown, 105, 10)] });
  addDay(e1rmDown, CURR, { 'Barbell Bench Press': [bench(e1rmDown, 106, 5)] });
  const actualDown = strength(e1rmDown);
  assert.equal(actualDown.headline, '106 kg × 5');
  assert.equal(actualDown.comparisons[0].isComparable, true);
  assert.equal(actualDown.comparisons[0].absoluteChange, 1);
  assert.match(actualDown.comparisons[0].text, /^\+1 kg vs 105 kg × 10/);
  assert.match(actualDown.comparisons[0].text, /observed improvement/);
  const estimateDown = strength(e1rmDown, RANGE, { metric: 'e1rm' });
  assert.equal(estimateDown.comparisons[0].isComparable, true);
  assert.match(estimateDown.comparisons[0].text, /^−/);
  assert.equal(estimateDown.chart.series[0].id, 'e1rm');
});

test('B1 R1: no qualifying observed set stays unavailable (no e1RM substitution, no fabricated zero/improvement)', () => {
  const state = emptyState();
  state.strengthGoals = [{ id: 'g30', exercise: 'Barbell Bench Press', type: 'actual', weightKg: 80, reps: 30 }];
  addDay(state, PREV_RANGE, { 'Barbell Bench Press': [bench(state, 100, 5)] });
  addDay(state, CURR, { 'Barbell Bench Press': [bench(state, 105, 5)] });
  const area = strength(state);
  assert.equal(area.selectedMetric, 'actual_reps');
  assert.equal(area.observed.targetReps, 30);
  assert.equal(area.headline, 'No 30-rep observed set');
  assert.equal(area.comparisons[0].isComparable, false);
  assert.equal(area.comparisons[0].percentageChange, undefined);
  assert.match(area.comparisons[0].text, /No qualifying 30-rep observed performance/);
  assert.equal(area.goalProgress.currentKg, null);
  assert.equal(area.goalProgress.remainingKg, null);
  assert.equal(area.goalRows[0].currentActual, null);
  assert.equal(area.goalRows[0].achieved, false);
  assert.equal(area.goalRows[0].pct, null);
  assert.equal(area.observed.rows.length, 0);
  assert.equal(area.chart.points.every((point) => point.value === null), true, 'chart uses gaps, not zero');
  assert.equal(area.chart.hasData, false);
  assert.equal(area.chart.comparison.isComparable, false);
  // Estimated 1RM is still available, explicitly separate.
  assert.equal(metricRow(area, 'Estimated 1RM (separate estimate)').value, '122.5 kg');
  assert.doesNotMatch(area.summary, /observed improvement/);
});

test('B1 R1: first qualifying performance has no previous comparison; metrics/readouts remain aligned', () => {
  const state = emptyState();
  state.strengthGoals = [{ id: 'g5', exercise: 'Barbell Bench Press', type: 'actual', weightKg: 120, reps: 5 }];
  addDay(state, CURR, { 'Barbell Bench Press': [bench(state, 105, 5)] });
  const area = strength(state);
  assert.equal(area.headline, '105 kg × 5');
  assert.equal(area.comparisons[0].hasPrevious, true);
  assert.equal(area.comparisons[0].isComparable, false);
  assert.equal(area.comparisons[0].previousRaw, null);
  assert.match(area.comparisons[0].text, /^First qualifying 5-rep performance in range/);
  assert.equal(area.comparisons[0].percentageChange, undefined);
  assert.equal(area.chart.points.find((point) => point.startISO === CURR)?.display, '105 kg × 5');
  assert.equal(area.chart.points.filter((point) => point.value != null).length, 1);
  // All-time range has no equal-length previous window at all.
  const all = strength(state, 'all');
  assert.equal(all.comparisons[0].hasPrevious, false);
  assert.match(all.comparisons[0].text, /No previous period to compare/);
  assert.equal(all.chart.previous, null);
});

test('B1 R1: multiple rep goals remain independently selectable and actual/estimated goals complete only from their own evidence', () => {
  const state = emptyState();
  state.strengthGoals = [
    { id: 'goal-3', exercise: 'Barbell Bench Press', type: 'actual', weightKg: 120, reps: 3 },
    { id: 'goal-5', exercise: 'Barbell Bench Press', type: 'actual', weightKg: 130, reps: 5 },
    { id: 'goal-est-124', exercise: 'Barbell Bench Press', type: 'estimated_1rm', weightKg: 124 },
  ];
  addDay(state, PREV_RANGE, { 'Barbell Bench Press': [bench(state, 120, 3), bench(state, 100, 5)] });
  addDay(state, CURR, { 'Barbell Bench Press': [bench(state, 122, 3), bench(state, 105, 5)] });
  const auto = strength(state);
  assert.equal(auto.selectedGoalId, 'goal-3');
  assert.equal(auto.observed.targetReps, 3);
  assert.equal(auto.headline, '122 kg × 3');
  assert.equal(auto.goalProgress.achieved, true, '120 kg × 3 actual goal is achieved by 122 kg × 3');
  assert.equal(auto.goalRows.find((g) => g.id === 'goal-3').achieved, true);
  assert.equal(auto.goalRows.find((g) => g.id === 'goal-5').achieved, false);
  assert.equal(auto.goalRows.find((g) => g.id === 'goal-est-124').achieved, true, 'e1RM 122×3@ ~132 > 124 estimated target');

  const five = strength(state, RANGE, { goalId: 'goal-5' });
  assert.equal(five.selectedGoalId, 'goal-5');
  assert.equal(five.observed.targetReps, 5);
  assert.equal(five.headline, '105 kg × 5');
  assert.equal(five.goalProgress.remainingKg, 25);
  assert.equal(five.goalProgress.achieved, false);
  assert.equal(five.metricOptions.some((entry) => entry.id === 'actual_reps'), true);

  const estimated = strength(state, RANGE, { goalId: 'goal-est-124' });
  assert.equal(estimated.selectedMetric, 'e1rm');
  assert.equal(estimated.goalProgress.achieved, true);
  assert.equal(estimated.goalProgress.goalType, 'estimated_1rm');
  assert.equal(estimated.metricRow, undefined);
  assert.equal(metricRow(estimated, 'Estimated 1RM (separate estimate)').value ? true : false, true);

  // An estimated 1RM above target never completes an actual goal.
  const actualOnly = emptyState();
  actualOnly.strengthGoals = [{ id: 'g-actual', exercise: 'Barbell Bench Press', type: 'actual', weightKg: 120, reps: 5 }];
  addDay(actualOnly, CURR, { 'Barbell Bench Press': [bench(actualOnly, 105, 5)] }); // e1RM 122.5 > 120
  const actual = strength(actualOnly);
  assert.equal(actual.goalProgress.achieved, false);
  assert.equal(actual.goalRows[0].currentActual.weight, 105);
  assert.equal(metricRow(actual, 'Estimated 1RM (separate estimate)').value, '122.5 kg');
});

test('B1 R1: kg/lb display and transfer preserve canonical comparisons and all labels use the chosen unit', () => {
  const kgState = emptyState('kg');
  kgState.strengthGoals = [{ id: 'g1', exercise: 'Barbell Bench Press', type: 'actual', weightKg: 120, reps: 5 }];
  addDay(kgState, PREV_RANGE, { 'Barbell Bench Press': [bench(kgState, 92.5, 5)] });
  addDay(kgState, CURR, { 'Barbell Bench Press': [bench(kgState, 105, 5)] });
  const kg = strength(kgState);
  const payload = exportAdditivePayload(kgState, { includeLayout: false });
  const imported = importAdditivePayload(payload, kgState, { mode: 'restore' });
  assert.equal(imported.ok, true);

  const lbsState = emptyState('lbs');
  lbsState.strengthGoals = [{ id: 'g1', exercise: 'Barbell Bench Press', type: 'actual', weightKg: 120, reps: 5 }];
  addDay(lbsState, PREV_RANGE, { 'Barbell Bench Press': [bench(lbsState, 92.5, 5)] });
  addDay(lbsState, CURR, { 'Barbell Bench Press': [bench(lbsState, 105, 5)] });
  const lbs = strength(lbsState);
  assert.equal(lbs.headline, '231.5 lbs × 5');
  assert.match(lbs.headlineLabel, /Goal 264\.6 lbs × 5 · 33\.1 lbs remaining/);
  assert.equal(lbs.comparisons[0].percentageChange, kg.comparisons[0].percentageChange);
  assert.match(lbs.comparisons[0].text, /\+27\.6 lbs vs 203\.9 lbs × 5 \(previous period\) · \+13\.5% observed improvement/);
  assert.match(metricRow(lbs, 'Estimated 1RM (separate estimate)').value, /^270\.1 lbs$/);
  assert.equal(lbs.chart.points.find((point) => point.startISO === CURR).display, '231.5 lbs × 5');
  assert.equal(lbs.observed.rows[0].display, '231.5 lbs × 5');
  assert.doesNotMatch(JSON.stringify({ h: lbs.headline, l: lbs.headlineLabel, c: lbs.comparisons, m: lbs.metrics, o: lbs.observed.rows, ch: lbs.chart.points.map((p) => p.display) }), /\bkg\b/i);
  assert.equal(lbs.provenance.canonicalUnit, 'kg');
  assert.equal(lbs.provenance.displayUnit, 'lbs');
  assert.equal(imported.state.strengthGoals[0].weightKg, 120, 'transfer keeps canonical kg');
  // Restoring in lbs shows the same canonical comparison values.
  const restoredState = { ...imported.state, settings: { ...imported.state.settings, weightUnit: 'lbs' } };
  restoredState.weeks = lbsState.weeks;
  const restored = strength(restoredState);
  assert.equal(restored.headline, lbs.headline);
  assert.match(restored.comparisons[0].text, /\+27\.6 lbs/);
  assert.equal(restored.comparisons[0].percentageChange, 13.5);
});

test('B1 R1: historical cutoff excludes future evidence from observed/e1RM/lifetime/chart/goal', () => {
  const state = emptyState();
  state.strengthGoals = [{ id: 'g1', exercise: 'Barbell Bench Press', type: 'actual', weightKg: 120, reps: 5 }];
  addDay(state, PREV_RANGE, { 'Barbell Bench Press': [bench(state, 92.5, 5)] });
  addDay(state, CURR, { 'Barbell Bench Press': [bench(state, 105, 5)] });
  addDay(state, '2026-12-29', { 'Barbell Bench Press': [bench(state, 200, 5)] }); // future
  const before = JSON.stringify(state);
  const area = strength(state);
  assert.equal(JSON.stringify(state), before);
  assert.equal(area.headline, '105 kg × 5');
  assert.equal(area.observed.lifetimeBest.display, '105 kg × 5', 'future 200 kg is not lifetime evidence');
  assert.equal(area.chart.points.some((point) => point.display === '200 kg × 5'), false);
  assert.equal(area.goalRows[0].achieved, false, 'future set does not achieve goal');
  // A custom range ending after today is still capped at today.
  const futureRange = { id: 'custom', startISO: '2026-12-21', endISO: '2027-01-10' };
  const capped = strength(state, futureRange);
  assert.equal(capped.headline, '105 kg × 5');
  assert.equal(capped.provenance.lifetimeBest.includes('200 kg'), false);
  // Historical previous period is not polluted by later evidence.
  const earlier = strength(state, { id: 'custom', startISO: '2026-12-14', endISO: '2026-12-20' });
  assert.equal(earlier.headline, '92.5 kg × 5');
  assert.equal(earlier.observed.lifetimeBest.display, '92.5 kg × 5', '20 Dec analysis cannot see 21 Dec or 29 Dec sets');
});

test('B1 R1: archived setup and changed conventions stay isolated for observed and e1RM metrics', () => {
  const HOME = { id: 'exs_home', name: 'Home dumbbells' };
  const GYM = { id: 'exs_gym', name: 'Commercial gym' };
  const state = emptyState();
  state.settings.exercisePrefs = {
    'id:dumbbell_bench_press': { setups: [{ ...HOME }, { ...GYM }], activeSetupId: HOME.id },
  };
  const dumbbell = (name, weight, reps, setupId) => complete(state, name, { w: String(weight), r: String(reps), setupId });
  addDay(state, '2026-12-10', { 'Dumbbell Bench Press': [dumbbell('Dumbbell Bench Press', 20, 8, HOME.id)] });
  addDay(state, '2026-12-12', { 'Dumbbell Bench Press': [dumbbell('Dumbbell Bench Press', 30, 8, GYM.id)] });
  addDay(state, '2026-12-17', { 'Dumbbell Bench Press': [dumbbell('Dumbbell Bench Press', 25, 8, HOME.id), dumbbell('Dumbbell Bench Press', 20, 8, GYM.id)] });
  const range = { id: 'custom', startISO: '2026-12-10', endISO: '2026-12-20' };
  const home = strength(state, range, { exercise: 'Dumbbell Bench Press', metric: 'actual_reps', reps: 8 });
  assert.equal(home.metrics.find((row) => row.label === 'Exercise setup').value, 'Home dumbbells');
  assert.equal(home.headline, '20 kg × 8');
  assert.equal(home.provenance.workingSets, 1, 'mixed setup session is excluded');
  assert.equal(home.provenance.volumeKg, 320, '20×8 with per-hand load accounting from active home setup only');
  assert.equal(home.chart.points.filter((point) => point.value != null).map((point) => point.startISO).join(','), '2026-12-10');
  // Change unit display does not change canonical volume/comparison.
  const lbs = strength({ ...state, settings: { ...state.settings, weightUnit: 'lbs' } }, range, { exercise: 'Dumbbell Bench Press', metric: 'actual_reps', reps: 8 });
  assert.equal(lbs.provenance.volumeKg, Math.round((320 / 0.45359237) * 100) / 100);
  assert.equal(lbs.provenance.workingSets, 1);

  removeExerciseSetup(state, 'Dumbbell Bench Press', HOME.id);
  const archived = strength(state, range, { exercise: 'Dumbbell Bench Press', metric: 'actual_reps', reps: 8 });
  assert.equal(archived.metrics.find((row) => row.label === 'Exercise setup').value, 'Commercial gym');
  assert.equal(archived.provenance.volumeKg, 480);
  assert.equal(archived.headline, '30 kg × 8');

  // Mixed conventions: latest active convention (legacy) alone; stamped 100×5 ignored.
  const conv = emptyState();
  const stamped = bench(conv, 100, 5);
  const legacy = { c: true, w: '90', r: '5' };
  addDay(conv, '2026-12-10', { 'Barbell Bench Press': [stamped] });
  addDay(conv, '2026-12-17', { 'Barbell Bench Press': [legacy] });
  const area = strength(conv, { id: 'custom', startISO: '2026-12-07', endISO: '2026-12-20' }, { metric: 'actual_reps', reps: 5 });
  assert.equal(area.headline, '90 kg × 5');
  assert.equal(area.provenance.volumeKg, 450);
  assert.equal(area.provenance.workingSets, 1);
  assert.match(area.metrics.find((row) => row.label === 'Exercise setup').note, /legacy convention/);
  assert.deepEqual(area.chart.points.filter((point) => point.value != null).map((point) => point.startISO), ['2026-12-17']);
});

test('B1 R1: warm-ups, partial sides, structured drops, independent sides and exercise identity buckets are handled canonically', () => {
  const state = emptyState();
  const warm = bench(state, 60, 8, { type: 'W' });
  const work = bench(state, 100, 5);
  addDay(state, CURR, { 'Barbell Bench Press': [warm, work] });
  const area = strength(state, RANGE, { metric: 'actual_reps', reps: 5 });
  assert.equal(area.headline, '100 kg × 5');
  assert.equal(area.provenance.workingSets, 1);
  assert.equal(area.provenance.reps, 5);
  assert.equal(area.provenance.volumeKg, 500);
  assert.equal(area.observed.rows.length, 1);

  // Partial independent side contributes no observed set; completed equal sides do.
  const sides = emptyState();
  const partial = stampCompletedSet({
    c: false, loadModel: { sideLogging: 'independent' },
    sides: { left: { w: '20', r: '5', c: true }, right: { w: '20', r: '5', c: false } },
  }, 'Bulgarian Split Squat', sides);
  assert.equal(accountStrengthSet(partial).workingSet, 0);
  const full = stampCompletedSet({
    c: true, loadModel: { sideLogging: 'independent' },
    sides: { left: { w: '20', r: '5', c: true }, right: { w: '20', r: '5', c: true } },
  }, 'Bulgarian Split Squat', sides);
  addDay(sides, CURR, { 'Bulgarian Split Squat': [partial, full] });
  const sideArea = strength(sides, RANGE, { exercise: 'Bulgarian Split Squat', metric: 'actual_reps', reps: 5 });
  assert.equal(sideArea.observed.rows.length, 1, 'partial side excluded; completed both sides once');
  assert.equal(sideArea.observed.rows[0].perSide, true);
  assert.match(sideArea.observed.rows[0].display, /20 kg × 5 per side/);
  assert.equal(sideArea.provenance.workingSets, 1);
  assert.equal(sideArea.provenance.volumeKg, 400);
  assert.equal(sideArea.headline, '20 kg × 5 per side');

  // Structured drop set: canonical accounting counts one working-set equivalent and full volume,
  // while an actual rep observation uses the primary contiguous piece only.
  const drops = emptyState();
  const drop = stampCompletedSet({
    class: 'drop', shape: 'reps', loadMode: 'weighted', completed: true, basis: 'standard',
    c: true, segments: [{ kind: 'drop', w: '100', r: '5', c: true }, { kind: 'drop', w: '80', r: '8', c: true }],
  }, 'Barbell Bench Press', drops);
  addDay(drops, CURR, { 'Barbell Bench Press': [drop] });
  const dropArea = strength(drops, RANGE, { metric: 'actual_reps', reps: 5 });
  assert.equal(dropArea.provenance.workingSets, 1);
  assert.equal(dropArea.observed.rows.length, 1, 'structured parent is one observation, not two segments');
  assert.match(dropArea.observed.rows[0].display, /^100 kg × 5/);
  assert.equal(dropArea.headline, '100 kg × 5');
  assert.ok(dropArea.provenance.volumeKg > 500, 'canonical volume includes both segments without double counting sets');
  const set = drop;
  assert.equal(setCompletedReps(set), 13);

  // Different exercise identities (including equipment differences) never pool.
  const buckets = emptyState();
  addDay(buckets, CURR, {
    'Barbell Bench Press': [complete(buckets, 'Barbell Bench Press', { w: '100', r: '5' })],
    'Dumbbell Bench Press': [complete(buckets, 'Dumbbell Bench Press', { w: '30', r: '5' })],
  });
  const barbell = strength(buckets, RANGE, { exercise: 'Barbell Bench Press', metric: 'actual_reps', reps: 5 });
  const dumbbell = strength(buckets, RANGE, { exercise: 'Dumbbell Bench Press', metric: 'actual_reps', reps: 5 });
  assert.equal(barbell.headline, '100 kg × 5');
  assert.equal(dumbbell.headline, '30 kg × 5');
  assert.equal(barbell.provenance.volumeKg, 500);
  assert.equal(dumbbell.provenance.volumeKg, 300);
});

test('B1 R1: metric, rep-target and range changes all keep the selected metric consistent and cache-keyed', () => {
  const state = emptyState();
  state.strengthGoals = [{ id: 'g5', exercise: 'Barbell Bench Press', type: 'actual', weightKg: 120, reps: 5 }];
  addDay(state, PREV_RANGE, { 'Barbell Bench Press': [bench(state, 92.5, 5)] });
  addDay(state, CURR, { 'Barbell Bench Press': [bench(state, 105, 5), bench(state, 100, 8)] });
  clearDashboardCache();
  const actual = strength(state);
  for (const metric of ['actual_reps', 'e1rm', 'top_set', 'volume', 'sets', 'reps', 'sessions']) {
    const area = strength(state, RANGE, { metric });
    assert.equal(area.selectedMetric, metric);
    assert.equal(area.chart.series[0].id, metric);
    assert.equal(area.chart.comparison.text, area.comparisons[0].text);
    assert.equal(area.headlineLabel.includes(area.metricOptions.find((o) => o.id === metric)?.label || ''), true);
    assert.equal(area.chart.title.includes(area.selectedExercise), true);
    assert.doesNotMatch(area.summary, /Estimated 1RM is an estimate/);
    const points = area.chart.points;
    if (points.some((point) => point.value != null)) {
      const withData = points.find((point) => point.value != null);
      assert.equal(withData.detail.metricId, metric);
    }
  }
  const volume = strength(state, RANGE, { metric: 'volume' });
  assert.equal(volume.headline, '1,325 kg');
  assert.equal(volume.comparisons[0].percentageChange, 186.5);
  assert.match(volume.comparisons[0].text, /^\+862\.5 kg vs 462\.5 kg/);
  const sets = strength(state, RANGE, { metric: 'sets' });
  assert.equal(sets.headline, '2 working sets');
  assert.equal(sets.comparisons[0].absoluteChange, 1);
  const reps = strength(state, RANGE, { metric: 'reps' });
  assert.equal(reps.headline, '13 working reps');
  // Actual metric available with no goal and custom rep target.
  const noGoal = strength(state, RANGE, { goalId: 'none', metric: 'actual_reps', reps: 8 });
  assert.equal(noGoal.selectedGoalId, null);
  assert.equal(noGoal.observed.targetReps, 8);
  assert.equal(noGoal.headline, '100 kg × 8');
  assert.equal(noGoal.comparisons[0].isComparable, false);
  assert.match(noGoal.comparisons[0].text, /^First qualifying 8-rep performance/);
  // Custom range changes selection content without stale heading/first-view mismatch.
  const month = strength(state, '30d', { metric: 'actual_reps' });
  assert.match(month.headlineLabel, /Last 30 days/);
  assert.ok(month.chart.points.length > 1);
});

test('B1 R1 audit: all nine Analytics areas keep headline, first comparison, chart and detail aligned', () => {
  const scenarios = ['experienced', 'noplan'];
  for (const scenario of scenarios) {
    const state = buildA2State(scenario);
    for (const areaId of ['overview', 'strength', 'load', 'conditioning', 'running', 'recovery', 'body', 'motorsport', 'consistency']) {
      const m = buildAthleteDashboard(state, { todayISO: TODAY, tz: TZ, analyticsRange: '12w', area: areaId }).analytics;
      const area = m.selectedArea;
      if (areaId === 'strength' && scenario === 'noplan') {
        assert.equal(area.headline, 'No eligible working sets');
        continue;
      }
      const primary = area.chart;
      assert.ok(primary, `${scenario}/${areaId} primary chart exists`);
      const firstComp = area.comparisons?.[0];
      assert.ok(firstComp, `${scenario}/${areaId} first comparison exists`);
      assert.equal(primary.comparison.text, firstComp.text, `${scenario}/${areaId} chart comparison matches hero comparison`);
      if (areaId === 'load') {
        assert.match(area.headline, /TSB|No rated load history/);
        assert.match(primary.title, /TSB|Training balance/i, 'load hero TSB is matched by primary chart');
        assert.equal(primary.series[0].id, 'tsb');
        assert.match(firstComp.label, /TSB/);
      }
      if (areaId === 'consistency' && scenario === 'noplan') {
        assert.match(area.headline, /days/);
        assert.match(primary.title, /Active days/i, 'no-plan activity hero uses activity chart');
        assert.equal(primary.series[0].id, 'activeDays');
        assert.match(firstComp.label, /Active days/);
      }
      if (areaId === 'overview') {
        assert.match(primary.title, /Training time/);
        assert.match(firstComp.label, /Training time/);
      }
      if (areaId === 'recovery') {
        assert.equal(primary.series[0].id, 'recovery');
        assert.match(firstComp.label, /vs previous period/);
      }
    }
  }
});
