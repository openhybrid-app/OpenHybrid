// @ts-check
// =============================================================================
// Athlete Dashboard 0.42 Phase A.3 — R7 additive persistence contract tests
// -----------------------------------------------------------------------------
// Pure contract tests only. Production persistence is not imported, changed or
// written: schema stays v24 and legacy prGoals/training history are preserved.
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CONTRACT_ID, CONTRACT_SCHEMA_VERSION, defaultDashboardPreferences,
  normalizeStrengthGoals, inspectLegacyPrGoals, normalizeDashboardPreferences,
  applyAdditiveContract, exportAdditivePayload, importAdditivePayload,
  createRollbackSnapshot, restoreRollbackSnapshot, androidMirrorRoundTrip,
  restoreAndroidMirror, resetDeviceLocalDashboardPreferences,
} from '../prototype/athlete-dashboard-0.42-a2/persistence-contract.js';

function stateV24(extra = {}) {
  return {
    schemaVersion: 24,
    settings: {
      sex: 'male', weightUnit: 'kg', distanceUnit: 'km',
      ui: { home: { hidden: ['weekStrip'], order: ['today'] }, progress: { hidden: [], order: [] } },
      ...extra.settings,
    },
    weeks: {
      '1': {
        sessionId: 'week_one', dates: { mon: '2026-12-21' },
        lifts: { mon: { 'Barbell Bench Press': [{ c: true, w: '100', r: '5' }] } },
        gymRpe: { mon: '8' }, gymStats: { mon: { time: '60:00' } }, sessionStatus: { mon: 'finished' },
      },
    },
    manualActivities: [{ id: 'manual:walk', localDate: '2026-12-22', durationSec: 1800, rpe: 2 }],
    wellnessLog: [{ date: '2026-12-27', sleepHours: 7.8 }],
    bodyWeightLog: [{ date: '2026-12-27', weight: 82.4 }],
    prGoals: { 'Barbell Bench Press': 140, 'Barbell Back Squat': 180, legacyCustom: 99 },
    strengthGoals: [
      { id: 'goal-actual-bench', exercise: 'Barbell Bench Press', label: 'Bench 120×5', type: 'actual', weight: 120, reps: 5, unit: 'kg' },
      { id: 'goal-est-bench', exercise: 'Barbell Bench Press', type: 'estimated_1rm', weight: 140, unit: 'kg' },
    ],
    ...extra,
  };
}

test('R7 legacy numeric prGoals and history remain untouched; legacy rows stay read-only estimated targets', () => {
  const state = stateV24();
  const before = JSON.stringify(state);
  const legacy = inspectLegacyPrGoals(state.prGoals);
  assert.deepEqual(legacy.preserved, state.prGoals);
  assert.deepEqual(legacy.numericTargets.map((row) => [row.rawLift, row.exercise, row.targetKg, row.legacyType]), [
    ['Barbell Bench Press', 'Barbell Bench Press', 140, 'estimated_1rm'],
    ['Barbell Back Squat', 'Barbell Back Squat', 180, 'estimated_1rm'],
    ['legacyCustom', 'legacyCustom', 99, 'estimated_1rm'],
  ]);
  assert.equal(JSON.stringify(state), before, 'inspection never mutates');
  const odd = inspectLegacyPrGoals({ Bench: 'not numeric', Squat: 180 });
  assert.deepEqual(odd.preserved, { Bench: 'not numeric', Squat: 180 }, 'malformed legacy values are preserved verbatim');
  assert.equal(odd.issues.length, 1);
  assert.equal(odd.numericTargets.length, 1);
});

test('R7 actual-goal validation canonicalises exercises/units and quarantines malformed entries', () => {
  const input = [
    { id: 'goal-actual-1', exercise: 'bench press', rawLift: 'Bench Press', label: '  Bench  120×5\n', type: 'actual', weight: 120, reps: 5, unit: 'kg' },
    { id: 'goal-est-1', exercise: 'dumbbell bench press', type: 'estimated_1rm', weight: 264.56, unit: 'lbs' },
    { id: 'bad id', exercise: 'Barbell Bench Press', type: 'actual', weight: 100, reps: 5 },
    { id: 'goal-actual-1', exercise: 'Barbell Back Squat', type: 'actual', weight: 100, reps: 5 },
    { id: 'goal-bad-type', exercise: 'Barbell Bench Press', type: 'future_kind', weight: 100, reps: 5 },
    { id: 'goal-no-exercise', exercise: '', type: 'actual', weight: 100, reps: 5 },
    { id: 'goal-bad-unit', exercise: 'Barbell Bench Press', type: 'actual', weight: 100, reps: 5, unit: 'stone' },
    { id: 'goal-bad-weight', exercise: 'Barbell Bench Press', type: 'actual', weight: 0, reps: 5 },
    { id: 'goal-bad-reps', exercise: 'Barbell Bench Press', type: 'actual', weight: 100, reps: 2.5 },
    { id: 'goal-est-reps', exercise: 'Barbell Bench Press', type: 'estimated_1rm', weight: 100, reps: 5 },
    'not-an-object',
  ];
  const before = JSON.stringify(input);
  const { goals, quarantined } = normalizeStrengthGoals(input);
  assert.equal(JSON.stringify(input), before, 'input array is never mutated');
  assert.equal(goals.length, 2);
  assert.deepEqual(goals[0], {
    id: 'goal-actual-1', exercise: 'Barbell Bench Press', label: 'Bench 120×5', type: 'actual',
    weightKg: 120, unit: 'kg', reps: 5,
  });
  assert.equal(goals[1].exercise, 'Dumbbell Bench Press');
  assert.equal(goals[1].type, 'estimated_1rm');
  assert.equal(goals[1].unit, 'kg');
  assert.ok(Math.abs(goals[1].weightKg - 120) < 0.01, '264.56 lbs normalised to canonical kg (~120 kg)');
  assert.equal('reps' in goals[1], false, 'estimated goal never carries reps');
  for (const reason of [
    'invalid-id', 'duplicate-id', 'invalid-type', 'missing-exercise', 'invalid-unit',
    'invalid-weight', 'invalid-reps', 'reps-not-allowed-for-estimated', 'not-object',
  ]) {
    assert.ok(quarantined.some((entry) => entry.reason === reason), `quarantined ${reason}`);
  }
  assert.equal(normalizeStrengthGoals('not-array').quarantined[0].reason, 'goals-not-array');
  const bounded = normalizeStrengthGoals(Array.from({ length: 5 }, (_, index) => ({
    id: `goal-${index}`, exercise: 'Barbell Bench Press', type: 'actual', weight: 100, reps: 5,
  })), { limit: 2 });
  assert.equal(bounded.goals.length, 2);
  assert.equal(bounded.quarantined.filter((entry) => entry.reason === 'limit-exceeded').length, 3);
});

test('R7 dashboard preferences allowlist kinds, fail closed on unknown kinds and keep defaults for invalid presentation', () => {
  assert.deepEqual(defaultDashboardPreferences(), {
    performance: { indicators: [] },
    presentation: { nav: 'five', todayStyle: 'performance', artwork: true },
  });
  const input = {
    performance: {
      indicators: [
        { id: 'ind-load', kind: 'load', hidden: false },
        { id: 'ind-lift', kind: 'lift', lift: 'bench press', hidden: true },
        { id: 'ind-goal', kind: 'goal', goalId: 'goal-actual-bench' },
        { id: 'ind-unknown', kind: 'future-metric' },
        { id: 'ind-lift-missing', kind: 'lift' },
        { id: 'ind-goal-missing', kind: 'goal' },
        { id: 'ind-load', kind: 'running' },
        { id: 'bad id', kind: 'load' },
        { id: 'ind-run', kind: 'running', hidden: 'yes' },
      ],
    },
    presentation: { nav: 'six', todayStyle: 'cinematic', artwork: false },
  };
  const before = JSON.stringify(input);
  const { preferences, quarantined } = normalizeDashboardPreferences(input);
  assert.equal(JSON.stringify(input), before);
  assert.deepEqual(preferences.performance.indicators, [
    { id: 'ind-load', kind: 'load', hidden: false },
    { id: 'ind-lift', kind: 'lift', hidden: true, lift: 'Barbell Bench Press' },
    { id: 'ind-goal', kind: 'goal', hidden: false, goalId: 'goal-actual-bench' },
    { id: 'ind-run', kind: 'running', hidden: false },
  ]);
  assert.deepEqual(preferences.presentation, { nav: 'five', todayStyle: 'performance', artwork: false });
  assert.ok(quarantined.some((entry) => entry.reason === 'unknown-kind'));
  assert.ok(quarantined.some((entry) => entry.reason === 'missing-lift'));
  assert.ok(quarantined.some((entry) => entry.reason === 'missing-goal-id'));
  assert.ok(quarantined.some((entry) => entry.reason === 'duplicate-id'));
  assert.ok(quarantined.some((entry) => entry.reason === 'invalid-id'));
  assert.ok(quarantined.some((entry) => entry.reason === 'invalid-nav'));
  assert.ok(quarantined.some((entry) => entry.reason === 'invalid-today-style'));
  assert.equal('invalid-artwork' in Object.fromEntries(quarantined.map((entry) => [entry.reason, true])), false);
  assert.equal(preferences.presentation.artwork, false, 'valid boolean artwork survives invalid siblings');
  // Valid empty indicator list is preserved (user may hide all indicators).
  assert.deepEqual(normalizeDashboardPreferences({ performance: { indicators: [] } }).preferences.performance.indicators, []);
  const bounded = normalizeDashboardPreferences({
    performance: { indicators: Array.from({ length: 20 }, (_, index) => ({ id: `ind-${index}`, kind: 'load' })) },
  });
  assert.equal(bounded.preferences.performance.indicators.length, 16);
  assert.equal(bounded.quarantined.filter((entry) => entry.reason === 'limit-exceeded').length, 4);
});

test('R7 applyAdditiveContract keeps schema v24, preserves legacy goals/history and is idempotent', () => {
  const state = stateV24({ strengthGoals: [
    { id: 'goal-actual-bench', exercise: 'Barbell Bench Press', label: 'Bench 120×5', type: 'actual', weight: 120, reps: 5, unit: 'kg' },
    { id: 'bad goal', exercise: 'Barbell Bench Press', type: 'actual', weight: 120, reps: 5 },
  ] });
  const before = JSON.stringify(state);
  const first = applyAdditiveContract(state);
  assert.equal(JSON.stringify(state), before, 'input state untouched');
  assert.equal(first.ok, true);
  assert.equal(first.schemaVersion, 24);
  assert.equal(first.state.schemaVersion, 24, 'no schema version bump');
  assert.deepEqual(first.state.prGoals, state.prGoals, 'legacy prGoals preserved verbatim');
  assert.deepEqual(first.state.weeks, state.weeks);
  assert.deepEqual(first.state.manualActivities, state.manualActivities);
  assert.deepEqual(first.state.wellnessLog, state.wellnessLog);
  assert.deepEqual(first.state.bodyWeightLog, state.bodyWeightLog);
  assert.deepEqual(first.state.settings.ui.home, state.settings.ui.home, 'existing UI prefs preserved');
  assert.equal(first.state.strengthGoals.length, 1);
  assert.equal(first.quarantined.goals.length, 1);
  assert.deepEqual(first.state.settings.ui.dashboard, defaultDashboardPreferences());
  assert.deepEqual(first.legacyPrGoals, state.prGoals);
  const second = applyAdditiveContract(first.state);
  assert.deepEqual(second.state, first.state, 'idempotent normalisation');
  assert.equal(second.quarantined.goals.length, 0);
  assert.equal(applyAdditiveContract({ schemaVersion: 23 }).ok, false);
  assert.equal(applyAdditiveContract({ schemaVersion: 23 }).error, 'unsupported-schema');
  assert.equal(applyAdditiveContract(null).ok, false);
});

test('R7 export/import merge keeps device-local prefs, preserves legacy goals and never touches history', () => {
  const local = stateV24({
    settings: {
      ui: { home: { hidden: [], order: [] }, dashboard: {
        performance: { indicators: [{ id: 'local-ind', kind: 'load', hidden: false }] },
        presentation: { nav: 'five', todayStyle: 'athletic', artwork: false },
      } },
    },
    prGoals: { 'Barbell Bench Press': 140, legacyOnlyLocal: 80 },
  });
  const remote = stateV24({
    settings: {
      ui: { dashboard: {
        performance: { indicators: [{ id: 'remote-ind', kind: 'running', hidden: false }] },
        presentation: { nav: 'four', todayStyle: 'overview', artwork: true },
      } },
    },
    prGoals: { 'Barbell Bench Press': 150, 'Barbell Back Squat': 180, legacyOnlyRemote: 60 },
    strengthGoals: [
      { id: 'goal-est-bench', exercise: 'Barbell Bench Press', type: 'estimated_1rm', weight: 140, unit: 'kg' },
      { id: 'goal-actual-squat', exercise: 'Barbell Back Squat', type: 'actual', weight: 150, reps: 3, unit: 'kg' },
      { id: 'dup-id-different', exercise: 'Barbell Back Squat', type: 'actual', weight: 120, reps: 5, unit: 'kg' },
      { id: 'bad id', exercise: 'Barbell Bench Press', type: 'actual', weight: 100, reps: 5 },
    ],
  });
  // Make a true id conflict on an existing local goal ID.
  remote.strengthGoals[2].id = 'goal-actual-bench';
  const localBefore = JSON.stringify(local);
  const exported = JSON.parse(exportAdditivePayload(remote, { includeLayout: true }));
  assert.equal(exported.schemaVersion, 24);
  assert.equal(exported.contract, CONTRACT_ID);
  assert.deepEqual(exported.legacyPrGoals, remote.prGoals);
  assert.equal(exported.strengthGoals.some((goal) => goal.id === 'bad id'), false, 'export omits malformed entries');
  exported.strengthGoals.push({ id: 'bad id', exercise: 'Barbell Bench Press', type: 'actual', weight: 100, reps: 5 });
  const payload = JSON.stringify(exported);
  assert.equal(JSON.stringify(local), localBefore, 'export/import never mutate local state');

  const merged = importAdditivePayload(payload, local, { mode: 'merge' });
  assert.equal(merged.ok, true);
  assert.equal(merged.state.schemaVersion, 24);
  // Device-local prefs preserved on merge.
  assert.deepEqual(merged.state.settings.ui.dashboard.performance.indicators, [{ id: 'local-ind', kind: 'load', hidden: false }]);
  assert.equal(merged.state.settings.ui.dashboard.presentation.nav, 'five');
  assert.equal(merged.state.settings.ui.dashboard.presentation.todayStyle, 'athletic');
  assert.ok(merged.conflicts.some((entry) => entry.reason === 'device-local-local-preserved'));
  // Goals: local same-id preserved (conflict reported), unique remote goal appended.
  assert.deepEqual(merged.state.strengthGoals.map((goal) => goal.id), ['goal-actual-bench', 'goal-est-bench', 'goal-actual-squat']);
  assert.equal(merged.state.strengthGoals[0].weightKg, 120, 'local goal preserved on ID conflict');
  assert.ok(merged.conflicts.some((entry) => entry.id === 'goal-actual-bench' && entry.reason === 'goal-id-conflict-local-preserved'));
  assert.ok(merged.quarantined.goals.some((entry) => entry.reason === 'invalid-id'));
  // Legacy numeric prGoals: local values win; missing legacy keys filled from payload; never re-typed.
  assert.deepEqual(merged.state.prGoals, {
    'Barbell Bench Press': 140, legacyOnlyLocal: 80,
    'Barbell Back Squat': 180, legacyOnlyRemote: 60,
  });
  assert.ok(merged.conflicts.some((entry) => entry.reason === 'legacy-local-preserved'));
  // Training data untouched.
  assert.deepEqual(merged.state.weeks, local.weeks);
  assert.deepEqual(merged.state.manualActivities, local.manualActivities);
  assert.deepEqual(merged.state.wellnessLog, local.wellnessLog);
  assert.deepEqual(local.settings.ui.home, { hidden: [], order: [] });
});

test('R7 restore supports older v24 payloads, round-trips prefs/goals, rejects malformed imports and rolls back', () => {
  const local = stateV24({
    settings: { ui: { dashboard: {
      performance: { indicators: [{ id: 'local-ind', kind: 'load' }] },
      presentation: { nav: 'five', todayStyle: 'performance', artwork: true },
    } } },
  });
  const remote = stateV24({
    settings: { ui: { dashboard: {
      performance: { indicators: [{ id: 'remote-ind', kind: 'running' }] },
      presentation: { nav: 'four', todayStyle: 'overview', artwork: false },
    } } },
    strengthGoals: [{ id: 'goal-remote', exercise: 'Barbell Back Squat', type: 'actual', weight: 150, reps: 3 }],
    prGoals: { 'Barbell Bench Press': 150, remoteLegacy: 120 },
  });
  const rollback = createRollbackSnapshot(local);
  assert.equal("dashboardPreferences" in JSON.parse(exportAdditivePayload(remote)), false);
  const portable = exportAdditivePayload(remote, { includeLayout: true });
  const kept = importAdditivePayload(portable, local, { mode: "restore" });
  assert.equal(kept.ok, true);
  assert.deepEqual(kept.state.settings.ui.dashboard.performance.indicators, [{ id: 'local-ind', kind: 'load', hidden: false }]);
  const restored = importAdditivePayload(exportAdditivePayload(remote, { includeLayout: true }), local, { mode: 'restore', restoreLayout: true });
  assert.equal(restored.ok, true);
  assert.deepEqual(restored.state.strengthGoals.map((goal) => goal.id), ['goal-remote']);
  assert.deepEqual(restored.state.settings.ui.dashboard.performance.indicators, [{ id: 'remote-ind', kind: 'running', hidden: false }]);
  assert.equal(restored.state.settings.ui.dashboard.presentation.nav, 'four');
  assert.equal(restored.state.settings.ui.dashboard.presentation.artwork, false);
  assert.equal(restored.state.prGoals['Barbell Bench Press'], 140, 'local legacy target preserved on conflict');
  assert.equal(restored.state.prGoals.remoteLegacy, 120, 'missing legacy target restored');
  assert.deepEqual(restored.state.weeks, local.weeks, 'restore never touches training history');

  // Older v24 additive payload without goals/prefs keeps local additive data.
  const olderPayload = JSON.stringify({
    contract: CONTRACT_ID, schemaVersion: 24, legacyPrGoals: { oldLegacy: 70 },
  });
  const older = importAdditivePayload(olderPayload, local, { mode: 'restore' });
  assert.equal(older.ok, true);
  assert.deepEqual(older.state.strengthGoals.map((goal) => [goal.id, goal.weightKg, goal.reps ?? null]), [['goal-actual-bench', 120, 5], ['goal-est-bench', 140, null]], 'older v24 backup keeps normalised additive goals');
  assert.deepEqual(older.state.settings.ui.dashboard.performance.indicators, [{ id: 'local-ind', kind: 'load', hidden: false }], 'older v24 backup keeps device-local prefs');
  assert.equal(older.state.settings.ui.dashboard.presentation.nav, 'five');
  assert.equal(older.state.settings.ui.dashboard.presentation.todayStyle, 'performance');
  assert.equal(older.state.prGoals.oldLegacy, 70);
  assert.equal(older.state.prGoals['Barbell Bench Press'], 140);

  // Malformed/unsupported payloads fail closed without touching state.
  const badJson = importAdditivePayload('{not-json', local, { mode: 'merge' });
  assert.equal(badJson.ok, false);
  assert.equal(badJson.error, 'invalid-json');
  assert.deepEqual(badJson.state, local);
  const wrongContract = importAdditivePayload(JSON.stringify({ contract: 'other', schemaVersion: 24 }), local);
  assert.equal(wrongContract.ok, false);
  assert.equal(wrongContract.error, 'invalid-contract');
  const futureSchema = importAdditivePayload(JSON.stringify({ contract: CONTRACT_ID, schemaVersion: 25 }), local);
  assert.equal(futureSchema.ok, false);
  assert.equal(futureSchema.error, 'unsupported-payload-schema');
  // Valid entries in a payload with malformed siblings still import safely.
  const mixedPayload = JSON.stringify({
    contract: CONTRACT_ID, schemaVersion: 24,
    strengthGoals: [
      { id: 'goal-good', exercise: 'Barbell Bench Press', type: 'actual', weight: 110, reps: 5 },
      { id: 'goal-bad', exercise: 'Barbell Bench Press', type: 'actual', weight: -1, reps: 5 },
    ],
    legacyPrGoals: {},
  });
  const mixed = importAdditivePayload(mixedPayload, local, { mode: 'merge' });
  assert.equal(mixed.ok, true);
  assert.ok(mixed.state.strengthGoals.some((goal) => goal.id === 'goal-good'));
  assert.equal(mixed.quarantined.goals.some((entry) => entry.reason === 'invalid-weight'), true);

  // Rollback returns the exact pre-import state.
  const rolled = restoreRollbackSnapshot(rollback);
  assert.equal(rolled.ok, true);
  assert.deepEqual(rolled.state, local);
  assert.equal(restoreRollbackSnapshot('{bad').ok, false);
  assert.equal(restoreRollbackSnapshot(JSON.stringify({ schemaVersion: 23 })).ok, false);
});

test('R7 Android mirror atomic round-trip validates schema and preserves additive + legacy data; corrupt mirror keeps fallback', () => {
  const state = stateV24();
  const applied = applyAdditiveContract(state);
  assert.equal(applied.ok, true);
  const mirror = androidMirrorRoundTrip(applied.state);
  assert.equal(mirror.ok, true);
  assert.deepEqual(mirror.state, applied.state, 'mirror round-trip preserves v24, goals, prefs, legacy prGoals and history');
  assert.equal(mirror.state.schemaVersion, 24);
  assert.deepEqual(mirror.state.prGoals, state.prGoals);
  assert.deepEqual(mirror.state.weeks, state.weeks);

  const fallback = applied.state;
  const fallbackJson = JSON.stringify(fallback);
  const corrupt = restoreAndroidMirror('{truncated', fallback);
  assert.equal(corrupt.ok, false);
  assert.equal(corrupt.error, 'invalid-mirror-json');
  assert.equal(corrupt.state, fallback, 'fallback state returned untouched');
  assert.equal(JSON.stringify(fallback), fallbackJson);
  const wrongSchema = restoreAndroidMirror(JSON.stringify({ schemaVersion: 23, weeks: {} }), fallback);
  assert.equal(wrongSchema.ok, false);
  assert.equal(wrongSchema.state, fallback);
  const invalidState = restoreAndroidMirror(JSON.stringify({ schemaVersion: 24, settings: { ui: { dashboard: { performance: { indicators: [{ id: 'x', kind: 'unknown' }] } } } } }), fallback);
  assert.equal(invalidState.ok, true, 'valid v24 mirror restores with unknown indicators quarantined');
  assert.deepEqual(invalidState.state.settings.ui.dashboard.performance.indicators, []);
  assert.equal(androidMirrorRoundTrip({ schemaVersion: 23 }).ok, false);
});

test('R7 device-local preference reset clears only preferences and preserves goals, legacy prGoals and training', () => {
  const state = applyAdditiveContract(stateV24({
    settings: { ui: { home: { hidden: ['x'], order: [] }, dashboard: {
      performance: { indicators: [{ id: 'ind-load', kind: 'load', hidden: false }] },
      presentation: { nav: 'four', todayStyle: 'overview', artwork: false },
    } } },
  })).state;
  const before = JSON.stringify(state);
  const reset = resetDeviceLocalDashboardPreferences(state);
  assert.equal(reset.ok, true);
  assert.equal(JSON.stringify(state), before);
  assert.deepEqual(reset.state.settings.ui.dashboard, defaultDashboardPreferences());
  assert.deepEqual(reset.state.settings.ui.home, { hidden: ['x'], order: [] }, 'other UI prefs remain');
  assert.deepEqual(reset.state.strengthGoals, state.strengthGoals);
  assert.deepEqual(reset.state.prGoals, state.prGoals);
  assert.deepEqual(reset.state.weeks, state.weeks);
  assert.equal(resetDeviceLocalDashboardPreferences({ schemaVersion: 23 }).ok, false);
});
