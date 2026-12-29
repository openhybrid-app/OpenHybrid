// @ts-check
// =============================================================================
// Athlete Dashboard 0.42 Phase B.1 — dependency-aware cache invalidation
// -----------------------------------------------------------------------------
// Production cache tokenisation + lazy Analytics area evaluation. No full-state
// JSON.stringify fingerprint is used on the live/managed state path; detached
// states hash only dashboard dependencies and ignore large GPS/photo payloads.
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAthleteDashboard, clearDashboardCache, dashboardCacheStats,
} from '../js/dashboard/athlete-model.js';
import {
  markDashboardStateChanged, dashboardDependencySignature, dashboardStateToken, isManagedDashboardState,
} from '../js/dashboard/cache-keys.js';
import { setAppState } from '../js/state.js';
import {
  buildLongHistoryState, buildA2State, PREVIEW_TODAY, PREVIEW_TIMEZONE as TZ,
} from '../prototype/athlete-dashboard-0.42-a2/fixtures.js';

const clone = (value) => JSON.parse(JSON.stringify(value));
const model = (state, extra = {}) => buildAthleteDashboard(state, {
  todayISO: PREVIEW_TODAY, tz: TZ, analyticsRange: '30d', area: 'overview', ...extra,
});

test('B1 R5: managed live state uses revision tokens (no history serialisation) and invalidates on mark/state adopt', () => {
  const state = buildLongHistoryState(365);
  // Attach large synthetic GPS/stream payloads that must never be serialized for cache keys.
  state.activityRecordings = state.activityRecordings || {};
  for (let i = 0; i < 10; i += 1) {
    state.activityRecordings[`gps_${i}`] = {
      id: `gps_${i}`, title: `Run ${i}`, activityType: 'running', localDate: '2026-10-01', durationSec: 2400, distanceM: 8000,
      stream: { gps: Array.from({ length: 25000 }, (_, j) => j) },
      routePoints: Array.from({ length: 25000 }, (_, j) => ({ lat: -33 + j * 1e-6, lng: 151 + j * 1e-6 })),
    };
  }
  clearDashboardCache();
  markDashboardStateChanged(state);
  assert.equal(isManagedDashboardState(state), true);
  assert.match(dashboardStateToken(state), /^m:/);
  const first = model(state);
  const second = model(state);
  assert.equal(second.analytics, first.analytics, 'unchanged managed state hits cache');
  assert.equal(second.today.decision, first.today.decision, 'unchanged managed state hits cached base Today decision');
  assert.equal(second.today.effectiveDay, first.today.effectiveDay, 'cached base EffectiveDay reused for Today');
  // Mutating an ignored heavy GPS payload alone does not serialise or invalidate.
  state.activityRecordings.gps_0.routePoints[0].lat = -34;
  const third = model(state);
  assert.equal(third.analytics, first.analytics);
  // Marked change invalidates immediately.
  markDashboardStateChanged(state);
  const after = model(state);
  assert.notEqual(after.analytics, first.analytics);
  assert.notEqual(dashboardStateToken(state), 'm:0');

  // Live app adoption hook also marks the state as managed/changed.
  const adopted = clone(buildA2State('experienced'));
  setAppState(adopted);
  assert.equal(isManagedDashboardState(adopted), true);
  const a = model(adopted);
  const b = model(adopted);
  assert.equal(b.analytics, a.analytics);
  setAppState(adopted);
  const c = model(adopted);
  assert.notEqual(c.analytics, a.analytics);
});

test('B1 R5: detached state signatures ignore huge GPS/photo payloads but detect every dependency category', () => {
  const state = buildA2State('experienced');
  const baseSignature = dashboardDependencySignature(state);
  assert.ok(baseSignature);
  // Large unrelated data must not enter the dependency signature or invalidate cache.
  const heavyState = clone(state);
  heavyState.activityRecordings = heavyState.activityRecordings || {};
  heavyState.activityRecordings.huge = {
    id: 'huge', title: 'Big run', activityType: 'running',
    stream: { gps: Array.from({ length: 50000 }, (_, i) => i) },
    routePoints: Array.from({ length: 50000 }, (_, i) => ({ lat: i, lng: i })),
    rawData: { samples: Array.from({ length: 50000 }, (_, i) => i) },
  };
  // Rebase signature with recording metadata (stream payloads excluded).
  const withRecording = dashboardDependencySignature(heavyState);
  assert.ok(withRecording);
  const before = buildAthleteDashboard(heavyState, { todayISO: PREVIEW_TODAY, tz: TZ, analyticsRange: '30d', area: 'overview' });
  heavyState.activityRecordings.huge.routePoints[0].lat = 999;
  heavyState.activityRecordings.huge.stream.gps[0] = 999;
  const afterHeavy = buildAthleteDashboard(heavyState, { todayISO: PREVIEW_TODAY, tz: TZ, analyticsRange: '30d', area: 'overview' });
  assert.equal(afterHeavy.analytics, before.analytics, 'ignored GPS arrays do not change cache token');

  const changes = [
    ['set edit', (s) => {
      const week = Object.values(s.weeks).find((w) => w?.lifts?.mon && Object.keys(w.lifts.mon).length);
      const name = Object.keys(week.lifts.mon)[0];
      week.lifts.mon[name][0].w = String(Number(week.lifts.mon[name][0].w) + 2.5);
    }],
    ['workout deletion', (s) => { const key = Object.keys(s.weeks).find((k) => s.weeks[k]?.lifts?.mon); delete s.weeks[key]; }],
    ['RPE change', (s) => { const activity = s.manualActivities.find((a) => a.rpe != null); if (activity) activity.rpe = 6; else s.manualActivities.push({ id: 'manual_new', localDate: '2026-12-20', durationSec: 1200, rpe: 5, activityType: 'walking' }); }],
    ['exercise rename', (s) => { const week = Object.values(s.weeks).find((w) => w?.lifts?.mon); const old = Object.keys(week.lifts.mon)[0]; week.lifts.mon['Renamed Exercise'] = week.lifts.mon[old]; delete week.lifts.mon[old]; }],
    ['setup change', (s) => { s.settings.exercisePrefs = { ...(s.settings.exercisePrefs || {}), 'id:barbell_bench_press': { setups: [{ id: 'setup_a', name: 'Home' }], activeSetupId: 'setup_a' } }; }],
    ['recording metadata change', (s) => { s.activityRecordings = { ...(s.activityRecordings || {}), rec_meta: { id: 'rec_meta', title: 'Changed recording', activityType: 'running', localDate: '2026-11-01', durationSec: 1800 } }; }],
    ['Garmin sync', (s) => { s.garmin = { ...(s.garmin || {}), lastSync: 1767000000000, connected: true }; }],
    ['Health Connect sync', (s) => { s.healthConnect = { ...(s.healthConnect || {}), lastSync: 1767000000000, connected: true }; }],
    ['unit change', (s) => { s.settings = { ...s.settings, weightUnit: s.settings.weightUnit === 'lbs' ? 'kg' : 'lbs' }; }],
    ['goal change', (s) => { s.strengthGoals = [{ id: 'goal-cache-change', exercise: 'Barbell Bench Press', type: 'actual', weightKg: 130, reps: 5 }]; }],
    ['programme change', (s) => { if (s.customPrograms?.[0]) s.customPrograms[0].name = 'Programme changed'; s.activeProgramId = s.customPrograms?.[0]?.id || s.activeProgramId; }],
    ['date rollover', null],
    ['timezone change', null],
  ];
  let previous = baseSignature;
  for (const [label, mutate] of changes) {
    if (label === 'date rollover') {
      const nextDay = buildAthleteDashboard(state, { todayISO: '2026-12-29', tz: TZ, analyticsRange: '30d', area: 'overview' });
      const same = buildAthleteDashboard(state, { todayISO: PREVIEW_TODAY, tz: TZ, analyticsRange: '30d', area: 'overview' });
      assert.notEqual(nextDay.analytics, same.analytics, 'date rollover changes cache key');
      assert.equal(nextDay.meta?.todayISO || nextDay.analytics.meta.todayISO, '2026-12-29');
      continue;
    }
    if (label === 'timezone change') {
      const sydney = buildAthleteDashboard(state, { todayISO: PREVIEW_TODAY, tz: TZ, analyticsRange: '30d', area: 'overview' });
      const utc = buildAthleteDashboard(state, { todayISO: PREVIEW_TODAY, tz: 'UTC', analyticsRange: '30d', area: 'overview' });
      assert.notEqual(utc.analytics, sydney.analytics, 'timezone changes cache key');
      assert.equal(utc.analytics.meta.tz, 'UTC');
      continue;
    }
    const beforeModel = model(state);
    mutate(state);
    const signature = dashboardDependencySignature(state);
    assert.notEqual(signature, previous, `${label} changes dependency signature`);
    const afterModel = model(state);
    assert.notEqual(afterModel.analytics, beforeModel.analytics, `${label} invalidates cached model`);
    previous = signature;
  }

  // Import/merge/restore produces a new state object; its token reflects new content.
  const imported = clone(state);
  imported.settings.weightUnit = 'kg';
  imported.manualActivities.push({ id: 'restored_activity', localDate: '2026-12-18', durationSec: 900, rpe: 4, activityType: 'walking' });
  assert.notEqual(dashboardDependencySignature(imported), dashboardDependencySignature(state));
  const mergedModel = model(imported);
  assert.notEqual(mergedModel.analytics, model(state).analytics);
});

test('B1 R5: Analytics areas are lazy, area switching computes one area, and caches stay bounded', () => {
  const state = buildA2State('experienced');
  clearDashboardCache();
  const dashboard = model(state, { area: 'overview' });
  const analytics = dashboard.analytics;
  assert.equal(analytics.selectedArea.id, 'overview');
  for (const id of ['overview', 'strength', 'load', 'conditioning', 'running', 'recovery', 'body', 'motorsport', 'consistency']) {
    const descriptor = Object.getOwnPropertyDescriptor(analytics.areas, id);
    assert.equal(typeof descriptor.get, 'function', `${id} area is lazily evaluated`);
  }
  assert.equal(analytics.areaList.every((entry) => entry.id && entry.label && typeof entry.disabled === 'boolean'), true);
  const beforeStrength = analytics.areas.strength;
  assert.equal(beforeStrength.id, 'strength');
  assert.equal(analytics.selectedArea.id, 'overview', 'reading another area does not change the selected overlay');

  // Warm base cache; warm 6 analytics option combinations on the same managed state.
  clearDashboardCache();
  markDashboardStateChanged(state);
  const ranges = ['7d', '30d', '3m', '1y', 'all', '4w', '8w', '12w'];
  for (const range of ranges) {
    model(state, { analyticsRange: range, area: 'load' });
    model(state, { analyticsRange: range, area: 'running' });
  }
  const stats = dashboardCacheStats();
  assert.ok(stats.baseEntries <= stats.baseLimit && stats.baseEntries <= 2, `base cache bounded (${stats.baseEntries})`);
  assert.ok(stats.analyticsEntries <= stats.analyticsLimit && stats.analyticsEntries <= 4, `analytics cache bounded (${stats.analyticsEntries})`);
  // Clear works and leaves empty caches.
  clearDashboardCache();
  assert.deepEqual(dashboardCacheStats(), { baseEntries: 0, analyticsEntries: 0, baseLimit: 2, analyticsLimit: 4 });
});

test('B1 R5: Today-only and Analytics-only projections skip inactive work and share cache when state unchanged', () => {
  const state = buildA2State('experienced');
  markDashboardStateChanged(state);
  clearDashboardCache();
  const today = buildAthleteDashboard(state, { todayISO: PREVIEW_TODAY, tz: TZ, todayOnly: true });
  assert.equal(today.analytics, null);
  assert.ok(today.today?.decision);
  // Analytics-only builds without base/Today enrichment.
  const analytics = buildAthleteDashboard(state, { todayISO: PREVIEW_TODAY, tz: TZ, analyticsOnly: true, analyticsRange: '12w', area: 'strength', exercise: 'Barbell Bench Press' });
  assert.ok(analytics.analytics?.selectedArea?.id === 'strength');
  assert.equal(analytics.today, undefined);
  const repeat = buildAthleteDashboard(state, { todayISO: PREVIEW_TODAY, tz: TZ, analyticsOnly: true, analyticsRange: '12w', area: 'strength', exercise: 'Barbell Bench Press' });
  assert.equal(repeat.analytics, analytics.analytics, 'unchanged analytics request hits cache');
});
