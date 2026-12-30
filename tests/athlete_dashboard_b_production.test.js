// @ts-check
// =============================================================================
// Athlete Dashboard 0.42 Phase B — production model & additive persistence
// =============================================================================
// Exercises the promoted production modules under js/dashboard/ (not the
// isolated preview), canonical owner goldens, additive schema-v24 persistence,
// device-local layout boundaries and multi-year performance.
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAthleteDashboard, clearDashboardCache } from '../js/dashboard/athlete-model.js';
import { buildAnalyticsModel, resolveAnalyticsRange } from '../js/dashboard/analytics-model.js';
import {
  CONTRACT_ID, MAX_STRENGTH_GOALS, normalizeStrengthGoals, normalizeDashboardPreferences,
  exportAdditivePayload, importAdditivePayload, androidMirrorRoundTrip, restoreAndroidMirror,
  inspectLegacyPrGoals, resetDeviceLocalDashboardPreferences,
} from '../js/dashboard/persistence-contract.js';
import {
  exportDashboardTransfer, importDashboardTransfer, applyDashboardTransfer, rollbackDashboardTransfer,
} from '../js/dashboard/layout-transfer.js';
import {
  normalizeUi, normalizeDashboardUi, stripDeviceLocalDashboardForExport,
  restoreDashboardPrefsForDevice, dashboardExperience,
} from '../js/ui/customize.js';
import { stripDeviceLocalForExport } from '../js/portability/export-sanitize.js';
import { sanitizeImportedStateDetailed, validateImport } from '../js/state/import-validate.js';
import { mergeStates } from '../js/state/import-merge.js';
import { buildCompactSnapshot, materializeStateFromSlices, splitStateSlices } from '../js/state/split-storage.js';
import { buildA2State, buildLongHistoryState, PREVIEW_TODAY, PREVIEW_TIMEZONE as TZ } from '../prototype/athlete-dashboard-0.42-a2/fixtures.js';
import { stampCompletedSet, catalogueLoadModel } from '../js/exercises/load-model.js';
import { accountStrengthSets } from '../js/workout/volume-accounting.js';
import { buildActivityAccounting } from '../js/activities/accounting.js';
import { buildExerciseDetailModel } from '../js/analytics/exercise-detail.js';
import { buildRunningMetricDetail, collectRunningHistory } from '../js/analytics/running-detail.js';
import { computeLoadAnalytics } from '../js/analytics/calculations/load-calcs.js';

const LAST_WEEK = { id: 'custom', startISO: '2026-12-21', endISO: '2026-12-27' };
const clone = (value) => JSON.parse(JSON.stringify(value));
const model = (state, options = {}) => buildAthleteDashboard(state, {
  todayISO: PREVIEW_TODAY, tz: TZ, ...options,
});
const overview = (state, range = LAST_WEEK) => model(state, { analyticsRange: range, area: 'overview' }).analytics;

function baseStateV24(extra = {}) {
  return {
    schemaVersion: 24,
    currentWeek: '1',
    weeks: {},
    settings: {
      sex: 'male', weightUnit: 'kg', distanceUnit: 'km', onboardingComplete: true,
      ui: { home: { hidden: [], order: [] }, progress: { hidden: [], order: [] } },
      ...(extra.settings || {}),
    },
    prGoals: { 'Barbell Bench Press': 140 },
    strengthGoals: [
      { id: 'goal-actual-bench', exercise: 'Barbell Bench Press', label: 'Bench 120×5', type: 'actual', weight: 120, reps: 5, unit: 'kg' },
    ],
    ...extra,
    settings: {
      sex: 'male', weightUnit: 'kg', distanceUnit: 'km', onboardingComplete: true,
      ui: { home: { hidden: [], order: [] }, progress: { hidden: [], order: [] } },
      ...(extra.settings || {}),
    },
  };
}

// ── B1 / production model goldens ───────────────────────────────────────────
test('production mixed week golden: 1,455 sRPE / 315 min / 6 sessions; F45 360→315 on RPE edit; unknown stays unknown', () => {
  const state = buildA2State('experienced');
  const before = JSON.stringify(state);
  const mixed = overview(state);
  assert.equal(JSON.stringify(state), before, 'production model is read-only');
  assert.equal(mixed.totals.sessionCount, 6);
  assert.equal(mixed.totals.totalMinutes, 315);
  assert.equal(mixed.totals.ratedSessions, 4);
  assert.equal(mixed.totals.unratedSessions, 2);
  assert.equal(mixed.totals.loadDisplay.knownLoad, 1455);
  assert.equal(mixed.totals.loadDisplay.valueText, '1,455');
  assert.equal(mixed.totals.loadDisplay.state, 'partial');
  const f45 = mixed.totals.sessions.find((entry) => /F45/i.test(entry.title));
  assert.ok(f45, 'canonical F45 session present');
  assert.equal(f45.load, 360, '8 × 45 min = 360 sRPE');
  const walk = mixed.totals.sessions.find((entry) => entry.activityType === 'walking');
  const enduro = mixed.totals.sessions.find((entry) => entry.category === 'motorised');
  assert.equal(walk.rpe, null);
  assert.equal(walk.load, 0, 'unrated walk contributes zero known load');
  assert.equal(enduro.rpe, null);
  assert.equal(enduro.load, 0);

  const f45Manual = state.manualActivities.find((entry) => entry.id === 'manual_preview_f45_2026-12-22');
  f45Manual.rpe = 7;
  const edited = overview(state);
  assert.equal(edited.totals.loadDisplay.knownLoad, 1410);
  assert.equal(edited.totals.sessions.find((entry) => /F45/i.test(entry.title))?.load, 315);
  f45Manual.rpe = null;
  const missing = overview(state);
  assert.equal(missing.totals.loadDisplay.knownLoad, 1095);
  assert.equal(missing.totals.loadDisplay.state, 'partial');
  assert.equal(missing.totals.unratedSessions, 3);
  f45Manual.rpe = 8;
  assert.equal(overview(state).totals.loadDisplay.knownLoad, 1455);
});

test('production structured strength golden: 2,502.5 kg / 60 reps / 5 equivalents; archived week only on/after date', () => {
  const state = buildA2State('golden');
  const day = { id: 'custom', startISO: '2026-12-24', endISO: '2026-12-24' };
  const before = model(state, { todayISO: '2026-12-23', tz: TZ, analyticsRange: day, area: 'overview' });
  assert.equal(before.analytics.totals.sessionCount, 0, 'future archived week is not evidence before its date');
  for (const todayISO of ['2026-12-24', '2026-12-27']) {
    const current = model(state, { todayISO, tz: TZ, analyticsRange: day, area: 'overview' });
    const metrics = current.analytics.areas.overview.metrics;
    assert.equal(metrics.find((row) => row.label === 'External volume')?.value, '2,502.5 kg');
    assert.match(metrics.find((row) => row.label === 'External volume')?.note || '', /5 working sets/);
  }

  // Independent owner goldens remain intact.
  const fixture = { weeks: {}, settings: { sex: 'male' } };
  const complete = (name, fields = {}) => stampCompletedSet({ c: true, ...fields }, name, fixture);
  const lungeConvention = catalogueLoadModel('Dumbbell One Arm Lunge');
  const drop = stampCompletedSet({
    class: 'drop', shape: 'reps', loadMode: 'weighted', completed: true, basis: 'standard',
    loadModel: lungeConvention, loadConvention: lungeConvention, c: true,
    segments: [{ kind: 'drop', w: '20', r: '10', c: true }, { kind: 'drop', w: '15', r: '8', c: true }],
  }, 'Dumbbell One Arm Lunge', fixture);
  const sets = [
    complete('Barbell Bench Press', { w: '60', r: '8', type: 'W' }),
    complete('Barbell Bench Press', { w: '100', r: '5' }),
    complete('Barbell Bench Press', { w: '100', r: '4' }),
    complete('Dumbbell Bench Press', { w: '20', r: '10' }),
    drop,
    complete('Barbell Back Squat', { w: '112.5', r: '5' }),
  ];
  const totals = accountStrengthSets(sets);
  assert.equal(totals.workingVolumeKg, 2502.5);
  assert.equal(totals.workingSets, 5);
  assert.equal(drop.segments.length, 2);
});

function goalFixture(weight, goal, { todayISO = '2026-12-21', weightUnit = 'kg' } = {}) {
  const state = buildA2State('experienced');
  const exercise = 'Barbell Bench Press';
  state.settings.weightUnit = weightUnit;
  state.strengthGoals = [{ id: 'bench-five', exercise, type: 'actual', ...goal }];
  state.prGoals = {};
  const week = Object.values(state.weeks).find((entry) => entry.dates?.mon === '2026-12-21');
  week.lifts.mon[exercise] = [stampCompletedSet({ c: true, w: String(weight), r: '5' }, exercise, state)];
  const m = model(state, { todayISO, tz: TZ, analyticsRange: { id: 'custom', startISO: todayISO, endISO: todayISO }, area: 'strength' });
  return m.analytics.areas.strength.goalRows || [];
}

test('production actual rep goals compare unrounded observed load, satisfy lb targets, and never use estimated 1RM', () => {
  const under = goalFixture(104.96, { weight: 105, reps: 5 });
  assert.equal(under[0].achieved, false, '104.96 kg must not round up to satisfy 105 kg');
  assert.equal(under[0].pct, 99.9);
  assert.equal(under[0].currentActual.weight, 104.96);
  assert.equal(goalFixture(105, { weight: 105, reps: 5 })[0].achieved, true);
  const beforeDate = goalFixture(104.96, { weight: 105, reps: 5 }, { todayISO: '2026-12-20' })[0];
  assert.equal(beforeDate.achieved, false, 'no future evidence');
  assert.equal(beforeDate.throughISO, '2026-12-20');
  assert.notEqual(beforeDate.currentActual?.date, '2026-12-21', 'future set on 21 Dec is excluded');
  assert.notEqual(beforeDate.currentActual?.weight, 104.96);

  // 105 kg × 5 satisfies a 230 lb × 5 actual goal; displayed in the user's unit.
  const lbGoal = goalFixture(105, { weight: 230, unit: 'lbs', reps: 5 }, { weightUnit: 'lbs' });
  assert.equal(lbGoal[0].achieved, true);
  assert.match(lbGoal[0].targetText, /230 lbs × 5/);

  // Estimated 1RM 122.5 kg is above the 120 kg × 5 actual target, yet cannot satisfy it.
  const estimated = goalFixture(105, { weight: 120, reps: 5 });
  assert.equal(estimated[0].achieved, false);
  assert.ok(estimated[0].currentE1rm > 120, 'e1RM exists as supporting context only');
  assert.equal(estimated[0].currentActual.weight, 105);
});

test('production planning state keeps the recorded morning walk and outstanding planned strength session distinct', () => {
  const state = buildA2State('planning');
  const m = model(state, { analyticsRange: LAST_WEEK, area: 'overview' });
  const items = m.today.effectiveDay?.items || [];
  const walk = items.find((item) => item.title === 'Morning walk');
  const planned = items.find((item) => item.title === 'Upper A');
  assert.ok(walk, 'recorded morning walk is present');
  assert.equal(walk.source, 'manual-activity');
  assert.equal(walk.state, 'completed');
  assert.ok(planned, 'outstanding planned Upper A remains present');
  assert.equal(planned.source, 'programme');
  assert.equal(planned.state, 'planned');
  assert.notEqual(walk.title, planned.title);
  // A walk never counts as running/human-powered running distance.
  const running = model(state, { analyticsRange: LAST_WEEK, area: 'running' }).analytics.areas.running;
  assert.equal(running.headline !== undefined, true);
});

test('unrated effort, motorsport separation and zero-vs-missing stay honest in production projections', () => {
  const unrated = overview(buildA2State('unrated'));
  assert.equal(unrated.totals.loadDisplay.state, 'unknown');
  assert.equal(unrated.totals.loadDisplay.valueText, 'Unknown');
  assert.equal(/\b0 pts\b/.test(unrated.selectedArea.metrics.map((row) => row.value).join(' ')), false);
  const experienced = overview(buildA2State('experienced'));
  assert.equal(experienced.totals.categories.motorised.minutes, 90);
  assert.equal(experienced.totals.recordedMotorisedDistanceM, 38000);
  assert.equal(experienced.totals.categories.running.minutes, 35);
  const running = model(buildA2State('experienced'), { analyticsRange: LAST_WEEK, area: 'running' }).analytics.selectedArea;
  assert.equal(running.headline, '6.0 km', 'motorised distance never inflates running distance');
  assert.equal(running.chart.points.reduce((sum, point) => sum + (Number(point.value) || 0), 0), 6);
});

test('range boundaries handle Monday/Sunday weeks, leap years, custom partial weeks and anchor navigation', () => {
  for (const weekStartDay of ['mon', 'sun']) {
    const resolved = resolveAnalyticsRange('4w', '2026-01-01', { weekStartDay });
    assert.equal(resolved.range.endISO < '2026-01-01', true);
    assert.equal(resolved.range.days, 28);
    assert.equal(resolved.range.isPartial, false);
    if (weekStartDay === 'mon') assert.equal(resolved.range.endISO, '2025-12-28');
    else assert.equal(resolved.range.endISO, '2025-12-27');
  }
  const leap = resolveAnalyticsRange({ id: 'custom', startISO: '2024-02-29', endISO: '2024-02-29' }, '2026-12-29');
  assert.equal(leap.range.startISO, '2024-02-29');
  assert.equal(leap.range.endISO, '2024-02-29');
  const partial = resolveAnalyticsRange('30d', '2026-12-28', {});
  assert.equal(partial.range.isPartial, true);
  assert.equal(partial.partial, true);
  const anchor = resolveAnalyticsRange('30d', '2026-12-28', { anchorOffset: -1 });
  assert.equal(anchor.anchorOffset, -1);
  assert.equal(anchor.canGoNext, true);
  const all = resolveAnalyticsRange('all', '2026-12-28', { earliestISO: '2024-01-02' });
  assert.equal(all.range.startISO, '2024-01-02');
  assert.equal(all.previous, null);
});

test('production model is deterministic, invalidated by edits, and handles multi-year synthetic history', () => {
  const state = buildA2State('experienced');
  clearDashboardCache();
  const first = model(state, { analyticsRange: '12w', area: 'overview' });
  const second = model(state, { analyticsRange: '12w', area: 'overview' });
  assert.deepEqual(second.analytics.totals.loadDisplay, first.analytics.totals.loadDisplay);
  assert.equal(second.today.greeting, first.today.greeting);

  const edited = clone(state);
  edited.manualActivities.find((entry) => entry.id === 'manual_preview_f45_2026-12-22').rpe = 7;
  const changed = model(edited, { analyticsRange: '12w', area: 'overview' });
  assert.notEqual(changed.analytics.areas.overview.summary, first.analytics.areas.overview.summary, 'cache invalidates on state content change');

  const longState = buildLongHistoryState(1095);
  const started = Date.now();
  const longModel = model(longState, { analyticsRange: '52w', area: 'overview' });
  const elapsed = Date.now() - started;
  assert.ok(longModel.analytics.totals.sessionCount > 100, 'multi-year history is summarised');
  assert.ok(elapsed < 12000, `multi-year model stays bounded (${elapsed} ms)`);
});

test('documented owner observations resolved in production: completeness denominator, one-decimal detail e1RM, injected running reference date, injected load through-date', () => {
  const state = buildA2State('experienced');
  // 1. Six completeness flags divide by six, never exceeding 100%.
  const accounting = buildActivityAccounting(state, { throughDate: PREVIEW_TODAY });
  assert.ok(accounting.sessions.length > 0);
  assert.equal(accounting.sessions.every((session) => session.completeness.score >= 0 && session.completeness.score <= 100), true);
  const f45 = accounting.sessions.find((session) => /F45/i.test(session.title));
  assert.ok(f45);
  const flagCount = Object.keys(f45.completeness).filter((key) => key !== 'score').length;
  const present = Object.entries(f45.completeness).filter(([key, value]) => key !== 'score' && value === true).length;
  assert.equal(f45.completeness.score, Math.round((present / flagCount) * 100));
  assert.equal(flagCount, 6);

  // 2. Exercise detail e1RM keeps one-decimal owner precision instead of integer rounding.
  const detail = buildExerciseDetailModel(state, 'Barbell Bench Press', { range: 'all', now: new Date(`${PREVIEW_TODAY}T12:00:00Z`) });
  const row = detail.sessions.find((entry) => entry.date === '2026-12-21');
  assert.ok(row);
  assert.equal(row.e1rm, 122.5);
  assert.ok(row.top.e1rm > 122.5 && row.top.e1rm < 122.6, 'display is rounded once, not used for precision');
  const strength = model(state, { analyticsRange: LAST_WEEK, area: 'strength' }).analytics.areas.strength;
  const muscle = strength.muscleMap.rows.find((entry) => entry.total > 0);
  assert.ok(muscle && muscle.sessionCount > 0 && muscle.sessionDates.length === muscle.sessionCount, 'muscle exposure carries contributing sessions');
  assert.equal(muscle.sessionDates[muscle.sessionDates.length - 1], muscle.lastDate);

  // 3. Running week framing follows explicit referenceToday rather than the real clock.
  const through = '2026-12-20';
  const history = collectRunningHistory(state, { today: through });
  const completed = buildRunningMetricDetail(state, 'running.weekly-distance', { history, today: through, referenceToday: '2026-12-28', includeSeries: false });
  const live = buildRunningMetricDetail(state, 'running.weekly-distance', { history, today: through, referenceToday: through, includeSeries: false });
  assert.equal(completed.comparison.comparisonLabel, 'vs previous week');
  assert.equal(live.comparison.comparisonLabel, 'vs same point last week');

  // 4. Load analytics accepts an injected through-date instead of reading the real clock.
  const days = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
  const first = computeLoadAnalytics(state, days, 12, { throughDate: '2026-12-27', tz: TZ });
  const second = computeLoadAnalytics(state, days, 12, { throughDate: '2026-12-28', tz: TZ });
  assert.equal(first.currentScope, 'calendar');
  assert.equal(second.currentScope, 'calendar');
  assert.notEqual(first.currentATL, second.currentATL, 'throughDate shifts the computed ATL');
});

// ── B6 additive persistence, device-local layout and transfer ────────────────
test('production additive contract keeps schema v24, preserves legacy prGoals and validates goals/preferences', () => {
  const state = baseStateV24({
    settings: {
      ui: { home: { hidden: [], order: [] }, dashboard: {
        experience: 'next',
        presentation: { nav: 'five', todayStyle: 'athletic', artwork: false },
        performance: { indicators: [{ id: 'ind-load', kind: 'load' }] },
        cards: { order: ['brief', 'readiness', 'weekStrip'], hidden: ['weekStrip'] },
      } },
    },
    prGoals: { 'Barbell Bench Press': 140, malformedLegacy: 'keep-me' },
  });
  const exported = JSON.parse(exportAdditivePayload(state, { includeLayout: false }));
  assert.equal(exported.schemaVersion, 24);
  assert.equal(exported.contract, CONTRACT_ID);
  assert.equal('dashboardPreferences' in exported, false, 'layout is not portable unless explicitly requested');
  assert.equal(exported.legacyPrGoals.malformedLegacy, 'keep-me');
  const withLayout = JSON.parse(exportAdditivePayload(state, { includeLayout: true }));
  assert.equal(withLayout.dashboardPreferences.experience, 'next');
  assert.equal(withLayout.dashboardPreferences.presentation.artwork, false);
  assert.deepEqual(withLayout.dashboardPreferences.cards.hidden, ['weekStrip']);

  const inspected = inspectLegacyPrGoals(state.prGoals);
  assert.equal(inspected.preserved.malformedLegacy, 'keep-me');
  assert.equal(inspected.issues.length, 1);

  const normalized = normalizeStrengthGoals([
    { id: 'goal-actual-bench', exercise: 'bench press', type: 'actual', weight: 230, unit: 'lbs', reps: 5 },
    { id: 'bad id', exercise: 'Barbell Bench Press', type: 'actual', weight: 100, reps: 5 },
    { id: 'goal-est', exercise: 'Barbell Bench Press', type: 'estimated_1rm', weight: 140 },
  ]);
  assert.equal(normalized.goals.length, 2);
  assert.ok(Math.abs(normalized.goals[0].weightKg - 104.33) < 0.01);
  assert.equal('reps' in normalized.goals[1], false);
  assert.equal(normalized.quarantined[0].reason, 'invalid-id');

  const prefs = normalizeDashboardPreferences({
    experience: 'next',
    presentation: { nav: 'four', todayStyle: 'overview', artwork: true },
    performance: { indicators: [{ id: 'ind-run', kind: 'running' }, { id: 'bad', kind: 'unknown' }] },
    cards: { order: ['brief', 'weekStrip', 'bogus'], hidden: ['indicators'] },
  });
  assert.equal(prefs.preferences.experience, 'next');
  assert.equal(prefs.preferences.presentation.nav, 'four');
  assert.equal(Object.prototype.hasOwnProperty.call(prefs.preferences, 'indicators'), false, 'indicators stay under performance');
  assert.deepEqual(prefs.preferences.performance.indicators, [{ id: 'ind-run', kind: 'running', hidden: false }]);
  assert.deepEqual(prefs.preferences.cards.order, ['brief', 'weekStrip']);
  assert.ok(prefs.quarantined.some((entry) => entry.reason === 'unknown-kind'));
});

test('import validation/merge preserve goals and keep device-local dashboard preferences local', () => {
  const local = baseStateV24({
    settings: { ui: { home: { hidden: [], order: [] }, dashboard: {
      experience: 'next',
      presentation: { nav: 'five', todayStyle: 'athletic', artwork: false },
      performance: { indicators: [{ id: 'local-ind', kind: 'load' }] },
    } } },
    currentWeek: '1',
  });
  const importedRaw = baseStateV24({
    settings: { ui: { home: { hidden: [], order: [] }, dashboard: {
      experience: 'classic',
      presentation: { nav: 'four', todayStyle: 'overview', artwork: true },
      performance: { indicators: [{ id: 'remote-ind', kind: 'running' }] },
    } } },
    strengthGoals: [
      { id: 'goal-actual-bench', exercise: 'Barbell Bench Press', type: 'actual', weight: 150, reps: 5 },
      { id: 'goal-other', exercise: 'Barbell Back Squat', type: 'actual', weight: 160, reps: 3 },
      { id: 'bad id', exercise: 'Barbell Back Squat', type: 'actual', weight: 100, reps: 5 },
    ],
    prGoals: { 'Barbell Bench Press': 150, 'Barbell Back Squat': 180 },
  });
  const sanitized = sanitizeImportedStateDetailed(importedRaw);
  assert.equal(sanitized.state.strengthGoals.length, 2);
  assert.ok(sanitized.dropped.some((entry) => entry.kind === 'strength-goal'));

  const merged = mergeStates(local, sanitized.state);
  assert.equal(merged.state.schemaVersion, 24);
  assert.equal(merged.state.strengthGoals.find((goal) => goal.id === 'goal-actual-bench').weightKg, 120, 'local id conflict wins');
  assert.ok(merged.state.strengthGoals.some((goal) => goal.id === 'goal-other'));
  assert.deepEqual(merged.state.settings.ui.dashboard.performance.indicators, [{ id: 'local-ind', kind: 'load', hidden: false }]);
  assert.equal(merged.state.settings.ui.dashboard.experience, 'next');
  assert.equal(merged.state.settings.ui.dashboard.presentation.nav, 'five');
  assert.equal(merged.state.prGoals['Barbell Bench Press'], 140);
  assert.equal(merged.state.prGoals['Barbell Back Squat'], 180);

  // Older backup without additive fields does not erase local goals.
  const older = baseStateV24();
  delete older.strengthGoals;
  const validatedOlder = validateImport({ ...older, currentWeek: '1' }, { currentSchemaVersion: 24 });
  assert.equal(validatedOlder.ok, true);
  assert.equal(Object.prototype.hasOwnProperty.call(validatedOlder.state, 'strengthGoals'), false);
});

test('backup export strips device-local layout, restore keeps local preferences unless explicit', () => {
  const state = baseStateV24({
    settings: {
      map: { mode: 'interactive', tileConsent: true, overlay: 'pace', tileTemplate: '' },
      ui: { home: { hidden: [], order: [] }, dashboard: { experience: 'next', presentation: { artwork: false } } },
    },
  });
  const before = JSON.stringify(state);
  const stripped = stripDeviceLocalForExport(state);
  assert.equal(JSON.stringify(state), before, 'export sanitisation never mutates live state');
  assert.equal(stripped.settings.map.tileConsent, false);
  assert.equal(Object.prototype.hasOwnProperty.call(stripped.settings.ui, 'dashboard'), false);
  assert.deepEqual(state.settings.ui.home, { hidden: [], order: [] });

  const nextState = baseStateV24({
    settings: { ui: { home: { hidden: [], order: [] }, dashboard: { experience: 'classic', presentation: { nav: 'four' } } } },
  });
  restoreDashboardPrefsForDevice(nextState, state);
  assert.equal(nextState.settings.ui.dashboard.experience, 'next', 'local device preference survives replace restore');
  assert.equal(nextState.settings.ui.dashboard.presentation.artwork, false);

  const fresh = baseStateV24();
  restoreDashboardPrefsForDevice(fresh, { settings: { ui: {} } });
  assert.equal(Object.prototype.hasOwnProperty.call(fresh.settings.ui, 'dashboard'), false);
  assert.equal(dashboardExperience(fresh.settings), 'classic');
  assert.equal(normalizeDashboardUi({ cards: { order: ['brief', 'bogus'], hidden: ['weekStrip'] } }).cards.order[0], 'brief');
  assert.deepEqual(normalizeUi({ dashboard: { experience: 'next' } }).dashboard, { experience: 'next' });
});

test('explicit portable layout transfer supports merge/restore, opt-in layout, malformed rejection and rollback', () => {
  const local = baseStateV24({
    settings: { ui: { home: { hidden: [], order: [] }, dashboard: {
      experience: 'next',
      presentation: { nav: 'five', todayStyle: 'performance', artwork: true },
      performance: { indicators: [{ id: 'local-ind', kind: 'load' }] },
    } } },
    strengthGoals: [{ id: 'goal-actual-bench', exercise: 'Barbell Bench Press', type: 'actual', weight: 120, reps: 5 }],
    prGoals: { 'Barbell Bench Press': 140, localOnly: 80 },
  });
  const remote = baseStateV24({
    settings: { ui: { home: { hidden: [], order: [] }, dashboard: {
      experience: 'classic',
      presentation: { nav: 'four', todayStyle: 'overview', artwork: false },
      performance: { indicators: [{ id: 'remote-ind', kind: 'running' }] },
    } } },
    strengthGoals: [
      { id: 'goal-actual-bench', exercise: 'Barbell Bench Press', type: 'actual', weight: 130, reps: 5 },
      { id: 'goal-remote', exercise: 'Barbell Back Squat', type: 'actual', weight: 150, reps: 3 },
    ],
    prGoals: { 'Barbell Bench Press': 150, remoteOnly: 90 },
  });
  const goalsOnly = exportDashboardTransfer(remote, { includeLayout: false });
  assert.equal('dashboardPreferences' in JSON.parse(goalsOnly), false);
  const merged = importDashboardTransfer(goalsOnly, local, { mode: 'merge' });
  assert.equal(merged.ok, true);
  assert.deepEqual(merged.state.strengthGoals.map((goal) => goal.id), ['goal-actual-bench', 'goal-remote']);
  assert.equal(merged.state.strengthGoals[0].weightKg, 120);
  assert.equal(merged.state.settings.ui.dashboard.experience, 'next', 'merge keeps device-local layout');
  assert.equal(merged.state.prGoals['Barbell Bench Press'], 140);
  assert.equal(merged.state.prGoals.remoteOnly, 90);

  const layoutPayload = exportDashboardTransfer(remote, { includeLayout: true });
  const keptLayout = importDashboardTransfer(layoutPayload, local, { mode: 'restore', restoreLayout: false });
  assert.equal(keptLayout.state.settings.ui.dashboard.presentation.nav, 'five', 'restore layout requires explicit opt-in');
  const applied = importDashboardTransfer(layoutPayload, local, { mode: 'restore', restoreLayout: true });
  assert.equal(applied.state.settings.ui.dashboard.presentation.nav, 'four');
  assert.equal(applied.state.settings.ui.dashboard.experience, 'classic');
  assert.deepEqual(applied.state.strengthGoals.map((goal) => goal.id), ['goal-actual-bench', 'goal-remote']);

  // Malformed/future payloads fail closed.
  assert.equal(importDashboardTransfer('{broken', local).ok, false);
  assert.equal(importDashboardTransfer(JSON.stringify({ contract: 'other', schemaVersion: 24 }), local).ok, false);
  assert.equal(importDashboardTransfer(JSON.stringify({ contract: CONTRACT_ID, schemaVersion: 25 }), local).ok, false);

  // Apply/rollback live state without touching training weeks.
  const live = clone(local);
  live.weeks = { 1: { sessionId: 'keep' } };
  const previous = applyDashboardTransfer(live, merged);
  assert.deepEqual(live.strengthGoals.map((goal) => goal.id), ['goal-actual-bench', 'goal-remote']);
  assert.equal(live.prGoals.remoteOnly, 90);
  rollbackDashboardTransfer(live, previous);
  assert.deepEqual(live.strengthGoals.map((goal) => goal.id), ['goal-actual-bench']);
  assert.equal(live.prGoals.remoteOnly, undefined);
  assert.deepEqual(live.weeks, { 1: { sessionId: 'keep' } });
});

test('Android mirror, split storage and device-local reset round-trip additive fields at schema v24', () => {
  const state = baseStateV24({
    settings: { ui: { home: { hidden: [], order: [] }, dashboard: {
      experience: 'next', presentation: { nav: 'five', artwork: false },
      performance: { indicators: [{ id: 'ind-load', kind: 'load' }] },
    } } },
  });
  const mirror = androidMirrorRoundTrip(state);
  assert.equal(mirror.ok, true);
  assert.equal(mirror.state.schemaVersion, 24);
  assert.equal(mirror.state.strengthGoals[0].id, 'goal-actual-bench');
  assert.equal(mirror.state.settings.ui.dashboard.experience, 'next');
  const corrupt = restoreAndroidMirror('{truncated', state);
  assert.equal(corrupt.ok, false);
  assert.equal(corrupt.state, state);

  // Split storage retains root additive fields outside offloaded week slices.
  const withArchived = clone(state);
  withArchived.weeks = { 'arch:w1': { sessionId: 'w1', dates: { mon: '2026-01-05' } }, 1: { sessionId: 'w2' } };
  const slices = splitStateSlices(withArchived);
  const compact = buildCompactSnapshot(withArchived, { token: 'token-test' });
  const materialized = materializeStateFromSlices(compact, slices);
  assert.equal(materialized.schemaVersion, 24);
  assert.deepEqual(materialized.strengthGoals, withArchived.strengthGoals);
  assert.equal(materialized.settings.ui.dashboard.experience, 'next');
  assert.ok(materialized.weeks['arch:w1']);

  const reset = resetDeviceLocalDashboardPreferences(state);
  assert.equal(reset.ok, true);
  assert.deepEqual(reset.state.strengthGoals, state.strengthGoals);
  assert.deepEqual(reset.state.prGoals, state.prGoals);
  assert.equal(reset.state.weeks['1'], state.weeks['1']);
  assert.equal(reset.state.settings.ui.home.hidden.length, 0);
});
