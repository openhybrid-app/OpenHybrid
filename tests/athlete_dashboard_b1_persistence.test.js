// @ts-check
// =============================================================================
// Athlete Dashboard 0.42 Phase B.1 — persistence/recovery/transfer integrity
// -----------------------------------------------------------------------------
// Exercises the production persistence contract, explicit portable transfer,
// commit/rollback wrapper, import validation/merge, Android mirror and split
// storage. Schema remains v24; training history and legacy prGoals never move.
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CONTRACT_ID, MAX_STRENGTH_GOALS, exportAdditivePayload, importAdditivePayload,
  androidMirrorRoundTrip, restoreAndroidMirror, normalizeStrengthGoals,
} from '../js/dashboard/persistence-contract.js';
import {
  exportDashboardTransfer, importDashboardTransfer, applyDashboardTransfer,
  rollbackDashboardTransfer, commitDashboardTransfer,
} from '../js/dashboard/layout-transfer.js';
import { sanitizeImportedStateDetailed, validateImport } from '../js/state/import-validate.js';
import { mergeStates } from '../js/state/import-merge.js';
import { splitStateSlices, buildCompactSnapshot, materializeStateFromSlices } from '../js/state/split-storage.js';

const clone = (value) => JSON.parse(JSON.stringify(value));
function baseState(extra = {}) {
  return {
    schemaVersion: 24,
    currentWeek: '1',
    weeks: { 1: { sessionId: 'keep-history', dates: { mon: '2026-12-21' }, lifts: { mon: { 'Barbell Bench Press': [{ c: true, w: '120', r: '5' }] } } } },
    manualActivities: [{ id: 'walk', localDate: '2026-12-22', durationSec: 1800, rpe: 2 }],
    settings: {
      sex: 'male', weightUnit: 'kg', distanceUnit: 'km', onboardingComplete: true,
      unrelated: { keep: 'yes' },
      ui: {
        home: { hidden: ['recentPRs'], order: [] },
        progress: { hidden: [], order: [] },
        dashboard: {
          experience: 'next',
          presentation: { nav: 'five', todayStyle: 'performance', artwork: true },
          performance: { indicators: [{ id: 'local-ind', kind: 'load', hidden: false }] },
        },
      },
    },
    prGoals: { 'Barbell Bench Press': 140, 'Barbell Back Squat': 180 },
    strengthGoals: [
      { id: 'goal-bench-120x5', exercise: 'Barbell Bench Press', label: 'Bench 120×5', type: 'actual', weightKg: 120, unit: 'kg', reps: 5 },
    ],
    ...extra,
  };
}
function payloadObj(state, includeLayout = false) {
  return JSON.parse(exportAdditivePayload(state, { includeLayout }));
}
function payloadWithGoals(goals, extra = {}) {
  return JSON.stringify({ contract: CONTRACT_ID, schemaVersion: 24, strengthGoals: goals, legacyPrGoals: {}, ...extra });
}
const goal = (id, weightKg, reps = 5, exercise = 'Barbell Bench Press') => ({ id, exercise, type: 'actual', weightKg, reps });

test('B1 R2: review reproduction — malformed replacement goal weight rejects restore and preserves the valid local goal', () => {
  const local = baseState();
  const exported = payloadObj(local, true);
  const malformed = clone(exported);
  malformed.strengthGoals[0].weightKg = -1;
  const before = JSON.stringify(local);
  const result = importDashboardTransfer(JSON.stringify(malformed), local, { mode: 'restore', restoreLayout: true });
  assert.equal(result.ok, false);
  assert.equal(result.error, 'invalid-goal-data');
  assert.deepEqual(result.state, local, 'rejected restore returns untouched local state');
  assert.deepEqual(local.strengthGoals.map((g) => g.id), ['goal-bench-120x5']);
  assert.equal(local.strengthGoals[0].weightKg, 120);
  assert.equal(result.goals.preserved, 1);
  assert.equal(result.goals.replaced, 0);
  assert.equal(result.goals.rejected, 1);
  assert.equal(result.layout.applied, false);
  assert.equal(result.layout.preserved, true);
  assert.equal(result.quarantined.goals.some((entry) => entry.reason === 'invalid-weight'), true);
  assert.equal(JSON.stringify(local), before);
});

test('B1 R2: invalid-only and mixed incoming goal lists fail closed on restore; merge keeps valid local and reports rejects', () => {
  const local = baseState();
  const before = JSON.stringify(local);
  const invalidOnly = payloadWithGoals([
    { id: 'bad-1', exercise: '', type: 'actual', weightKg: 100, reps: 5 },
    { id: 'bad-2', exercise: 'Barbell Bench Press', type: 'actual', weightKg: -1, reps: 5 },
  ]);
  const rejected = importDashboardTransfer(invalidOnly, local, { mode: 'restore' });
  assert.equal(rejected.ok, false);
  assert.equal(rejected.error, 'invalid-goal-data');
  assert.deepEqual(rejected.state.strengthGoals, local.strengthGoals);
  assert.equal(rejected.goals.rejected, 2);
  assert.equal(JSON.stringify(local), before);

  const mixed = payloadWithGoals([
    goal('goal-valid-new', 130, 5),
    { id: 'bad-weight', exercise: 'Barbell Bench Press', type: 'actual', weightKg: 0, reps: 5 },
  ]);
  const mixedRestore = importDashboardTransfer(mixed, local, { mode: 'restore' });
  assert.equal(mixedRestore.ok, false, 'mixed restore rejects whole replacement');
  assert.deepEqual(mixedRestore.state.strengthGoals, local.strengthGoals);
  assert.equal(mixedRestore.goals.rejected, 1);

  const merged = importDashboardTransfer(mixed, local, { mode: 'merge' });
  assert.equal(merged.ok, true);
  assert.deepEqual(merged.state.strengthGoals.map((g) => g.id), ['goal-bench-120x5', 'goal-valid-new']);
  assert.equal(merged.goals.added, 1);
  assert.equal(merged.goals.preserved, 1);
  assert.equal(merged.goals.rejected, 1);
  assert.equal(merged.quarantined.goals.some((entry) => entry.id === 'bad-weight' && entry.reason === 'invalid-weight'), true);
  assert.equal(merged.state.weeks[1].sessionId, 'keep-history');
  assert.equal(JSON.stringify(local), before);
});

test('B1 R2: empty valid goal list needs explicit confirmation, preserves existing goals otherwise, and intentionally clears only with confirmation', () => {
  const local = baseState();
  const empty = payloadWithGoals([]);
  const before = JSON.stringify(local);
  const blocked = importDashboardTransfer(empty, local, { mode: 'restore' });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.error, 'clear-goals-confirmation-required');
  assert.deepEqual(blocked.requiresConfirmation, { type: 'clear-goals', count: 1 });
  assert.deepEqual(blocked.state.strengthGoals, local.strengthGoals);
  assert.equal(blocked.goals.preserved, 1);
  assert.equal(blocked.goals.cleared, 0);
  assert.equal(JSON.stringify(local), before);

  const confirmed = importDashboardTransfer(empty, local, { mode: 'restore', confirmClearGoals: true });
  assert.equal(confirmed.ok, true);
  assert.deepEqual(confirmed.state.strengthGoals, []);
  assert.equal(confirmed.goals.cleared, 1);
  assert.equal(confirmed.goals.preserved, 0);
  assert.equal(confirmed.goals.added, 0);
  assert.equal(confirmed.goals.replaced, 0);
  // Related data stays intact.
  assert.equal(confirmed.state.weeks[1].sessionId, 'keep-history');
  assert.deepEqual(confirmed.state.settings.ui.home, local.settings.ui.home);
  assert.deepEqual(confirmed.state.settings.ui.dashboard, local.settings.ui.dashboard);
  assert.deepEqual(confirmed.state.prGoals, local.prGoals);

  // Empty on a fresh device (no existing goals) needs no confirmation.
  const fresh = baseState({ strengthGoals: [] });
  const freshResult = importDashboardTransfer(empty, fresh, { mode: 'restore' });
  assert.equal(freshResult.ok, true);
  assert.deepEqual(freshResult.state.strengthGoals, []);
});

test('B1 R2: missing additive fields preserve goals; legacy prGoals remain verbatim and valid estimated-1RM targets survive', () => {
  const local = baseState();
  const older = JSON.stringify({ contract: CONTRACT_ID, schemaVersion: 24, legacyPrGoals: { 'Overhead Press': 70, badLegacy: 'keep-me-remote' } });
  const restored = importDashboardTransfer(older, local, { mode: 'restore' });
  assert.equal(restored.ok, true);
  assert.deepEqual(restored.state.strengthGoals, local.strengthGoals);
  assert.equal(restored.goals.preserved, 1);
  assert.equal(restored.state.prGoals['Barbell Bench Press'], 140, 'existing legacy target wins');
  assert.equal(restored.state.prGoals['Overhead Press'], 70, 'valid missing legacy target filled');
  assert.equal(restored.state.prGoals.badLegacy, undefined, 'malformed incoming legacy target ignored and reported');
  assert.ok(restored.conflicts.some((entry) => entry.reason === 'legacy-invalid-ignored'));

  // Local malformed legacy values stay verbatim (read-only preservation).
  const withOdd = baseState({ prGoals: { 'Barbell Bench Press': 140, odd: 'unchanged' } });
  const legacy = importDashboardTransfer(older, withOdd, { mode: 'merge' });
  assert.equal(legacy.state.prGoals.odd, 'unchanged');
  assert.equal(legacy.state.prGoals['Barbell Bench Press'], 140);
});

test('B1 R2: duplicate IDs, semantic identity collisions, capacity limits and malformed fields are deterministic', () => {
  const local = baseState();
  const duplicate = payloadWithGoals([
    goal('goal-bench-120x5', 150, 5), // same ID, different body -> local preserved + conflict
    goal('goal-other-same-identity', 120, 5), // same exercise/type/reps/weight as local -> identity collision
    goal('goal-squat', 160, 5, 'Barbell Back Squat'),
    goal('goal-squat-duplicate', 160, 5, 'Barbell Back Squat'), // duplicate semantic identity within payload
    { id: 'goal-bench-120x5', exercise: 'Barbell Bench Press', type: 'actual', weightKg: 100, reps: 5 }, // duplicate id
  ]);
  const merged = importDashboardTransfer(duplicate, local, { mode: 'merge' });
  assert.equal(merged.ok, true);
  // Normalize rejects duplicate ID before merge; same-id conflict and identity collisions are deterministic.
  assert.deepEqual(merged.state.strengthGoals.map((g) => g.id), ['goal-bench-120x5', 'goal-squat']);
  assert.equal(merged.state.strengthGoals[0].weightKg, 120, 'local id retained');
  assert.ok(merged.conflicts.some((entry) => entry.reason === 'goal-id-conflict-local-preserved' && entry.id === 'goal-bench-120x5'));
  assert.ok(merged.conflicts.some((entry) => entry.reason === 'goal-identity-conflict-local-preserved' && entry.id === 'goal-other-same-identity'));
  assert.equal(merged.quarantined.goals.some((entry) => entry.reason === 'duplicate-id'), true);
  assert.equal(merged.goals.rejected >= 3, true);

  // Capacity limit: local at cap and incoming extra -> deterministic rejection, local kept.
  const almostFull = baseState({
    strengthGoals: Array.from({ length: MAX_STRENGTH_GOALS }, (_, index) => goal(`local-${index}`, 50 + (index % 40), 5 + Math.floor(index / 40))),
  });
  const overflow = importDashboardTransfer(payloadWithGoals([goal('incoming-over-cap', 200, 3)]), almostFull, { mode: 'merge' });
  assert.equal(overflow.ok, true);
  assert.equal(overflow.state.strengthGoals.length, MAX_STRENGTH_GOALS);
  assert.equal(overflow.state.strengthGoals.some((g) => g.id === 'incoming-over-cap'), false);
  assert.equal(overflow.goals.added, 0);
  assert.equal(overflow.goals.rejected, 1);
  assert.ok(overflow.conflicts.some((entry) => entry.reason === 'goal-limit-local-preserved'));

  // Oversized incoming list rejects rows beyond the contract limit deterministically.
  const oversized = payloadWithGoals(Array.from({ length: MAX_STRENGTH_GOALS + 5 }, (_, index) => goal(`bulk-${index}`, 60 + index * 0.1, 3)));
  const oversizedRestore = importDashboardTransfer(oversized, local, { mode: 'restore', confirmClearGoals: true });
  assert.equal(oversizedRestore.ok, false);
  assert.equal(oversizedRestore.error, 'invalid-goal-data');
  assert.equal(oversizedRestore.quarantined.goals.filter((entry) => entry.reason === 'limit-exceeded').length, 5);
  const oversizedMerge = importDashboardTransfer(oversized, local, { mode: 'merge' });
  assert.equal(oversizedMerge.ok, true);
  assert.equal(oversizedMerge.state.strengthGoals.length, MAX_STRENGTH_GOALS);
  assert.equal(oversizedMerge.goals.added, MAX_STRENGTH_GOALS - 1);
  assert.equal(oversizedMerge.goals.rejected, 6);
  assert.ok(oversizedMerge.conflicts.some((entry) => entry.reason === 'goal-limit-local-preserved'));

  // Partially truncated / malformed top-level payloads fail closed with untouched state.
  for (const raw of ['{"contract":"' + CONTRACT_ID + '","schemaVersion":24,"strengthGoals":[', payloadWithGoals('not-array'), JSON.stringify({ contract: CONTRACT_ID, schemaVersion: 24, strengthGoals: [null, 5, 'bad'] })]) {
    const result = importDashboardTransfer(raw, local, { mode: 'restore', confirmClearGoals: true });
    assert.equal(result.ok, false);
    assert.deepEqual(result.state, local);
    assert.equal(result.layout.applied, false);
  }
  const nonArray = importDashboardTransfer(payloadWithGoals('not-array'), local, { mode: 'merge' });
  assert.equal(nonArray.ok, false);
  assert.equal(nonArray.error, 'invalid-goal-data');
  assert.equal(nonArray.quarantined.goals.some((entry) => entry.reason === 'goals-not-array'), true);
});

test('B1 R3: structured transfer feedback reports actual goals/layout actions and never claims unapplied layout', () => {
  const local = baseState();
  const remote = baseState({
    settings: { ...baseState().settings, ui: { ...baseState().settings.ui, dashboard: {
      experience: 'classic', presentation: { nav: 'four', todayStyle: 'overview', artwork: false },
      performance: { indicators: [{ id: 'remote-ind', kind: 'running', hidden: false }] },
    } } },
    strengthGoals: [goal('goal-incoming', 130, 5)],
  });
  const goalsOnly = exportDashboardTransfer(remote, { includeLayout: false });
  assert.equal('dashboardPreferences' in JSON.parse(goalsOnly), false);

  const optInButMissing = importDashboardTransfer(goalsOnly, local, { mode: 'restore', restoreLayout: true });
  assert.equal(optInButMissing.ok, true);
  assert.equal(optInButMissing.goals.replaced, 1);
  assert.equal(optInButMissing.goals.added, 0);
  assert.equal(optInButMissing.goals.preserved, 0);
  assert.equal(optInButMissing.layout.applied, false);
  assert.equal(optInButMissing.layout.preserved, true);
  assert.equal(optInButMissing.layout.rejected, false);
  assert.equal(optInButMissing.layout.reason, 'layout-not-in-payload');
  assert.equal(optInButMissing.layoutApplied, false);
  assert.equal(optInButMissing.layoutPreserved, true);
  assert.deepEqual(optInButMissing.state.settings.ui.dashboard, local.settings.ui.dashboard);

  const layoutPayload = exportDashboardTransfer(remote, { includeLayout: true });
  const notOpted = importDashboardTransfer(layoutPayload, local, { mode: 'restore', restoreLayout: false });
  assert.equal(notOpted.ok, true);
  assert.equal(notOpted.goals.replaced, 1);
  assert.equal(notOpted.layout.applied, false);
  assert.equal(notOpted.layout.preserved, true);
  assert.equal(notOpted.layout.reason, 'restore-layout-not-requested');
  assert.deepEqual(notOpted.state.settings.ui.dashboard, local.settings.ui.dashboard);

  const opted = importDashboardTransfer(layoutPayload, local, { mode: 'restore', restoreLayout: true });
  assert.equal(opted.ok, true);
  assert.equal(opted.goals.replaced, 1);
  assert.equal(opted.layout.applied, true);
  assert.equal(opted.layout.preserved, false);
  assert.equal(opted.layout.rejected, false);
  assert.equal(opted.layoutApplied, true);
  assert.equal(opted.layoutPreserved, false);
  assert.equal(opted.state.settings.ui.dashboard.experience, 'classic');
  assert.equal(opted.state.settings.ui.dashboard.presentation.nav, 'four');

  // Invalid incoming layout with layout opt-in fails closed and never applies partial layout.
  const invalidLayout = JSON.parse(layoutPayload);
  invalidLayout.dashboardPreferences.presentation.nav = 'six';
  const before = JSON.stringify(local);
  const rejected = importDashboardTransfer(JSON.stringify(invalidLayout), local, { mode: 'restore', restoreLayout: true });
  assert.equal(rejected.ok, false);
  assert.equal(rejected.error, 'invalid-layout-data');
  assert.equal(rejected.layout.applied, false);
  assert.equal(rejected.layout.rejected, true);
  assert.equal(rejected.layoutApplied, false);
  assert.deepEqual(rejected.state, local);
  assert.equal(JSON.stringify(local), before);

  // Merge keeps local layout and reports conflict; malformed incoming layout is rejected not applied.
  const merge = importDashboardTransfer(layoutPayload, local, { mode: 'merge' });
  assert.equal(merge.ok, true);
  assert.equal(merge.layout.applied, false);
  assert.equal(merge.layout.preserved, true);
  assert.ok(merge.conflicts.some((entry) => entry.reason === 'device-local-local-preserved'));
  assert.deepEqual(merge.state.settings.ui.dashboard, local.settings.ui.dashboard);
  const invalidMerge = importDashboardTransfer(JSON.stringify(invalidLayout), local, { mode: 'merge' });
  assert.equal(invalidMerge.ok, true);
  assert.equal(invalidMerge.layout.applied, false);
  assert.equal(invalidMerge.layout.rejected, true);
  assert.equal(invalidMerge.layout.preserved, true);
  assert.deepEqual(invalidMerge.state.settings.ui.dashboard, local.settings.ui.dashboard);
  assert.ok(invalidMerge.conflicts.some((entry) => entry.reason === 'invalid-incoming-layout-preserved-local'));

  // Failure results also carry full structured fields.
  const failed = importDashboardTransfer('{broken', local);
  for (const key of ['goals', 'conflicts', 'layout', 'quarantined', 'layoutApplied', 'layoutPreserved', 'layoutRejected', 'rollbackPerformed', 'saveFailed']) {
    assert.equal(key in failed, true, `failure result exposes ${key}`);
  }
  assert.equal(failed.ok, false);
  assert.equal(failed.rollbackPerformed, false);
  assert.equal(failed.saveFailed, false);
});

test('B1 R3/R2: apply/commit is atomic, rolls back on quota/save failure, preserves reload and unrelated data', async () => {
  const local = baseState();
  const remote = baseState({
    strengthGoals: [goal('goal-restored', 135, 5)],
    prGoals: { 'Barbell Bench Press': 150, remoteOnly: 90 },
  });
  const result = importDashboardTransfer(exportDashboardTransfer(remote, { includeLayout: true }), local, { mode: 'restore', restoreLayout: true });
  assert.equal(result.ok, true);

  // Successful save: live state commits, unrelated state preserved, persisted snapshot reloads.
  const live = clone(local);
  live.customPrograms = [{ id: 'keep-program' }];
  live.settings.unrelated = { keep: 'yes' };
  let storage = JSON.stringify(local);
  const saved = await commitDashboardTransfer(live, result, { save: () => { storage = JSON.stringify(live); return true; } });
  assert.equal(saved.ok, true);
  assert.equal(saved.saveFailed, false);
  assert.equal(saved.rollbackPerformed, false);
  assert.deepEqual(live.strengthGoals.map((g) => g.id), ['goal-restored']);
  assert.equal(live.prGoals.remoteOnly, 90);
  assert.deepEqual(live.weeks, local.weeks);
  assert.deepEqual(live.settings.unrelated, { keep: 'yes' });
  assert.deepEqual(live.customPrograms, [{ id: 'keep-program' }]);
  const reloaded = JSON.parse(storage);
  assert.deepEqual(reloaded.strengthGoals.map((g) => g.id), ['goal-restored']);
  assert.equal(reloaded.settings.ui.dashboard.experience, 'local' in reloaded ? reloaded.settings.ui.dashboard.experience : 'next');

  // Failed save (false): live state and persistent snapshot roll back exactly.
  const liveFail = clone(local);
  liveFail.customPrograms = [{ id: 'keep-program' }];
  const before = JSON.stringify(liveFail);
  storage = before;
  const failed = await commitDashboardTransfer(liveFail, result, { save: () => false });
  assert.equal(failed.ok, false);
  assert.equal(failed.error, 'save-failed');
  assert.equal(failed.saveFailed, true);
  assert.equal(failed.rollbackPerformed, true);
  assert.equal(failed.layoutApplied, false);
  assert.equal(failed.layout.rejected, true);
  assert.equal(JSON.stringify(liveFail), before, 'rollback restores previous goals, layout and history');
  assert.deepEqual(liveFail.strengthGoals.map((g) => g.id), ['goal-bench-120x5']);
  assert.equal(liveFail.prGoals.remoteOnly, undefined);

  // Thrown quota error: identical atomic rollback and structured feedback.
  const liveThrow = clone(local);
  const beforeThrow = JSON.stringify(liveThrow);
  const thrown = await commitDashboardTransfer(liveThrow, result, { save: () => { throw new Error('QuotaExceededError'); } });
  assert.equal(thrown.ok, false);
  assert.equal(thrown.saveFailed, true);
  assert.equal(thrown.rollbackPerformed, true);
  assert.equal(thrown.layoutApplied, false);
  assert.equal(JSON.stringify(liveThrow), beforeThrow);

  // Rejected validation result through commit wrapper never mutates live state.
  const rejectedResult = importDashboardTransfer('{broken', local);
  const liveRejected = clone(local);
  const rejectedCommit = await commitDashboardTransfer(liveRejected, rejectedResult, { save: () => true });
  assert.equal(rejectedCommit.ok, false);
  assert.equal(rejectedCommit.layoutApplied, false);
  assert.equal(JSON.stringify(liveRejected), JSON.stringify(local));

  // Direct apply/rollback compatibility remains additive-only.
  const direct = clone(local);
  const rollback = applyDashboardTransfer(direct, result);
  assert.deepEqual(direct.strengthGoals.map((g) => g.id), ['goal-restored']);
  rollbackDashboardTransfer(direct, rollback);
  assert.deepEqual(direct.strengthGoals, local.strengthGoals);
  assert.deepEqual(direct.settings.ui.dashboard, local.settings.ui.dashboard);
});

test('B1 R2 audit: general import validation/merge, Android mirror and split storage fail closed for malformed additive data', () => {
  const local = baseState();
  // General JSON sanitizer drops malformed entries with explicit report (replace guard uses this evidence).
  const incoming = baseState({
    strengthGoals: [goal('valid-new', 130, 5), { id: 'bad-weight', exercise: 'Barbell Bench Press', type: 'actual', weightKg: -5, reps: 5 }],
  });
  const sanitized = sanitizeImportedStateDetailed(incoming);
  assert.equal(sanitized.state.strengthGoals.length, 1);
  assert.ok(sanitized.dropped.some((entry) => entry.kind === 'strength-goal' && /invalid-weight/.test(entry.reason)));

  // Direct merge keeps all local entries, adds unique valid, rejects malformed with reason and reports counts.
  const merge = mergeStates(local, incoming);
  assert.deepEqual(merge.state.strengthGoals.map((g) => g.id), ['goal-bench-120x5', 'valid-new']);
  assert.ok(merge.report.dropped.some((entry) => entry.kind === 'strength-goal' && /invalid-weight/.test(entry.reason)));
  // Identity collision through mergeStates is deterministic even when called directly with valid rows.
  const collision = mergeStates(local, baseState({ strengthGoals: [goal('same-shape-new-id', 120, 5)] }));
  assert.deepEqual(collision.state.strengthGoals.map((g) => g.id), ['goal-bench-120x5']);
  assert.ok(collision.report.dropped.some((entry) => entry.kind === 'strength-goal' && /identity collision/.test(entry.reason)));

  // validateImport preserves malformed goals as dropped evidence, and missing additive field stays absent.
  const validated = validateImport(incoming, { currentSchemaVersion: 24 });
  assert.equal(validated.ok, true);
  assert.equal(validated.state.strengthGoals.length, 1);
  assert.ok(validated.dropped.some((entry) => entry.kind === 'strength-goal'));
  const old = baseState();
  delete old.strengthGoals;
  const olderValidated = validateImport(old, { currentSchemaVersion: 24 });
  assert.equal(olderValidated.ok, true);
  assert.equal(Object.prototype.hasOwnProperty.call(olderValidated.state, 'strengthGoals'), false);

  // Android mirror round-trip succeeds valid; malformed additive mirror fails closed to untouched fallback.
  const mirror = androidMirrorRoundTrip(local);
  assert.equal(mirror.ok, true);
  assert.equal(mirror.state.schemaVersion, 24);
  const badMirrorState = clone(local);
  badMirrorState.strengthGoals = [{ id: 'bad-weight', exercise: 'Barbell Bench Press', type: 'actual', weightKg: -1, reps: 5 }];
  const fallback = clone(local);
  const fallbackJson = JSON.stringify(fallback);
  const restoredBad = restoreAndroidMirror(JSON.stringify(badMirrorState), fallback);
  assert.equal(restoredBad.ok, false);
  assert.equal(restoredBad.error, 'malformed-additive-mirror');
  assert.equal(restoredBad.state, fallback);
  assert.equal(JSON.stringify(fallback), fallbackJson);
  const truncated = restoreAndroidMirror('{"schemaVersion":24,"strengthGoals":[', fallback);
  assert.equal(truncated.ok, false);
  assert.equal(truncated.state, fallback);
  assert.equal(JSON.stringify(fallback), fallbackJson);
  const wrongSchema = restoreAndroidMirror(JSON.stringify({ schemaVersion: 23, weeks: {} }), fallback);
  assert.equal(wrongSchema.ok, false);
  assert.equal(wrongSchema.state, fallback);

  // Split storage keeps root additive fields and legacy goals unchanged.
  const slices = splitStateSlices(local);
  const compact = buildCompactSnapshot(local, { token: 'token-b1' });
  const materialized = materializeStateFromSlices(compact, slices);
  assert.equal(materialized.schemaVersion, 24);
  assert.deepEqual(materialized.strengthGoals, local.strengthGoals);
  assert.deepEqual(materialized.prGoals, local.prGoals);
  assert.deepEqual(materialized.settings.ui.dashboard, local.settings.ui.dashboard);

  // normalizeStrengthGoals itself remains pure/non-mutating and reports every malformed row reason.
  const input = [{ id: 'ok', exercise: 'Barbell Bench Press', type: 'actual', weightKg: 100, reps: 5 }, { id: 'bad', exercise: 'Barbell Bench Press', type: 'actual', weightKg: -1, reps: 5 }];
  const before = JSON.stringify(input);
  const normalized = normalizeStrengthGoals(input);
  assert.equal(normalized.goals.length, 1);
  assert.equal(normalized.quarantined[0].reason, 'invalid-weight');
  assert.equal(JSON.stringify(input), before);
});
