// =============================================================================
// AUTOMATIC GARMIN SYNC COORDINATOR — pure policy, pending expectations,
// backup-sanitized state, staged handoff and status copy.
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  shouldAutoSync, backoffDelayForFailure, relativeUpdatedLabel, buildGarminSyncStatusModel,
  pendingRetryDelay, pendingExpectationFromFinish, addPendingExpectation,
  reconcilePendingExpectations, recordPendingFromFinish, autoSyncGarmin,
} from '../js/health/garmin-sync.js';
import { defaultGarminState, sanitizeGarminState, applyGarminSyncResult } from '../js/health/garmin-model.js';
import { extractGarminActivities } from '../js/activities/garmin-ingest.js';

const NOW = Date.parse('2026-12-21T09:00:00+11:00');

test('automatic sync coalesces fresh triggers but runs connect, post-workout, stale and online triggers', () => {
  const g = { ...defaultGarminState(), configured: true, connected: true, lastSync: NOW - 60_000, lastAutoAttemptAt: NOW - 60_000 };
  assert.equal(shouldAutoSync(g, { reason: 'foreground', now: NOW, online: true }).due, false);
  assert.equal(shouldAutoSync(g, { reason: 'surface', now: NOW, online: true }).why, 'coalesced');
  assert.equal(shouldAutoSync(g, { reason: 'post-workout', now: NOW, online: true }).due, true);
  assert.equal(shouldAutoSync(g, { reason: 'connect', now: NOW, online: true }).due, true);
  assert.equal(shouldAutoSync({ ...g, lastAutoAttemptAt: NOW - 20 * 60_000, lastSync: NOW - 20 * 60_000 }, { reason: 'foreground', now: NOW, online: true }).due, true);
  assert.equal(shouldAutoSync(g, { reason: 'foreground', now: NOW, online: false }).why, 'offline');
  assert.equal(shouldAutoSync({ ...g, lastError: 'key-rejected' }, { reason: 'foreground', now: NOW, online: true }).why, 'connection-needs-attention');
  assert.equal(shouldAutoSync({ ...g, lastAutoAttemptAt: NOW - 10 * 60_000, nextAutoSyncAt: NOW + 1000 }, { reason: 'foreground', now: NOW, online: true }).why, 'backoff');
  assert.equal(shouldAutoSync({ ...g, syncHealth: false, syncActivities: false }, { reason: 'post-workout', now: NOW, online: true }).why, 'scope-off');
});

test('failure backoff is bounded and respects rate limits/auth/storage classes', () => {
  assert.equal(backoffDelayForFailure('rate-limited', 1), 15 * 60_000);
  assert.equal(backoffDelayForFailure('rate-limited', 5), 60 * 60_000);
  assert.equal(backoffDelayForFailure('network-error', 1), 30_000);
  assert.ok(backoffDelayForFailure('network-error', 10) <= 15 * 60_000);
  assert.equal(backoffDelayForFailure('key-rejected', 1), 6 * 60 * 60_000);
  assert.equal(backoffDelayForFailure('storage-encryption-failed', 1), 60 * 60_000);
  assert.equal(pendingRetryDelay(0), 20_000);
  assert.ok(pendingRetryDelay(3) > pendingRetryDelay(1));
  assert.equal(pendingRetryDelay(99), null);
});

test('status model uses honest relative freshness, waiting, review, offline and attention states', () => {
  assert.equal(relativeUpdatedLabel(NOW - 10_000, NOW), 'Updated just now');
  assert.equal(relativeUpdatedLabel(NOW - 12 * 60_000, NOW), 'Updated 12 minutes ago');
  assert.equal(relativeUpdatedLabel(null, NOW), 'Not synced yet');
  const base = { garmin: { ...defaultGarminState(), configured: true, connected: true, lastSync: NOW - 12 * 60_000 } };
  assert.equal(buildGarminSyncStatusModel(base, { now: NOW }).label, 'Updated 12 minutes ago');
  const waiting = { garmin: { ...base.garmin, pendingRecordings: [{ id: 'p', createdAt: NOW - 1000, nextCheckAt: NOW + 5000 }] } };
  assert.equal(buildGarminSyncStatusModel(waiting, { now: NOW }).label, 'Waiting for Garmin');
  const review = { garmin: { ...base.garmin, activities: { '1': { id: '1', state: 'needs-review' } } } };
  assert.equal(buildGarminSyncStatusModel(review, { now: NOW }).label, 'Some activities need review');
  assert.equal(buildGarminSyncStatusModel(base, { now: NOW, online: false }).label, 'Offline');
  assert.equal(buildGarminSyncStatusModel(base, { now: NOW, syncing: true }).label, 'Syncing activity');
  assert.equal(buildGarminSyncStatusModel({ garmin: { ...base.garmin, lastError: 'key-rejected' } }, { now: NOW }).label, 'Connection requires attention');
});

test('post-workout expectation is durable, bounded, backup-safe and resolves when the Garmin recording attaches', () => {
  const state = {
    settings: { weightUnit: 'kg', distanceUnit: 'km' },
    weeks: {
      '1': {
        dates: { mon: '2026-12-21' }, sessionId: 'sess_1',
        lifts: { mon: { 'Back Squat': [{ w: '100', r: '5', c: true, completedAt: NOW - 30 * 60_000 }] } },
        gymStats: { mon: { time: '40:00', startTs: NOW - 40 * 60_000, finishedAt: NOW } },
        sessionStatus: { mon: 'finished' }, sessionSummary: { mon: { finishedAt: new Date(NOW).toISOString() } },
      },
    },
    garmin: { ...defaultGarminState(), configured: true, connected: true },
    activityRecordings: {}, activityTitles: {}, activityTypeOverrides: {},
  };
  const exp = pendingExpectationFromFinish(state, { week: '1', day: 'mon', outcome: 'finished' }, { now: NOW });
  assert.equal(exp.kind, 'strength');
  assert.equal(exp.startTs, NOW - 40 * 60_000);
  assert.equal(exp.nextCheckAt, NOW + 20_000);
  assert.equal(addPendingExpectation(state.garmin, exp), true);
  assert.equal(addPendingExpectation(state.garmin, exp), false, 'duplicate expectation is ignored');
  assert.equal(reconcilePendingExpectations(state, { now: NOW + 25_000, synced: true }).pending[0].attempts, 1);
  assert.equal(reconcilePendingExpectations(state, { now: NOW + 25_000, synced: true }).pending[0].nextCheckAt, NOW + 25_000 + 60_000);
  const sanitized = sanitizeGarminState(state.garmin, { preserveConnection: true });
  assert.equal(sanitized.pendingRecordings.length, 1);
  assert.equal(JSON.stringify(sanitized).includes('Back Squat'), false, 'expectation never stores exercise notes or credentials');
  const withoutConnection = sanitizeGarminState(state.garmin);
  assert.equal(withoutConnection.pendingRecordings.length, 0, 'imported backups cannot inherit a live pending expectation');
  const finished = recordPendingFromFinish(state, { week: '1', day: 'mon', outcome: 'finished' }, { now: NOW });
  assert.equal(finished.ok, false, 'same expectation is already recorded');
  // Planner-style resolution via attached Garmin provider recording.
  state.weeks['1'].attachedRecordingId = 'fit_abcdef12';
  state.activityRecordings.fit_abcdef12 = { id: 'fit_abcdef12', provider: { provider: 'garmin', activityId: '9001' }, attachedWeekKey: '1', attachedDay: 'mon' };
  // A different day in the same week must remain pending.
  state.weeks['1'].dates.tue = '2026-12-22';
  addPendingExpectation(state.garmin, { ...exp, id: 'pending:1:tue:strength:day', day: 'tue', dateISO: '2026-12-22' });
  assert.deepEqual(reconcilePendingExpectations(state, { now: NOW + 30_000, synced: true }).pending.map(entry => entry.day), ['tue']);
});

test('staged native handoff applies bounded health data, acknowledges exact stage and updates canonical freshness', async () => {
  const prevWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const calls = { configure: 0, ack: null, sync: 0 };
  const stagedAt = NOW - 1000;
  globalThis.window = {
    __gmCB: {},
    HybridGarminBridge: {
      getAvailabilityStatus: () => 'AVAILABLE',
      configureSync: (json, id) => { calls.configure += 1; globalThis.window.__gmCB[id](JSON.stringify({ ok: true })); },
      readStagedSync: (id) => globalThis.window.__gmCB[id](JSON.stringify({
        ok: true, id: 'sync_stage_1', stagedAt, empty: false,
        request: { startDate: '2026-12-08', endDate: '2026-12-21', health: true, activities: false },
        results: [{
          endpoint: 'dailySummaries', start: '2026-12-21', end: '2026-12-21', status: 200,
          body: JSON.stringify({ userSummaries: [{ calendarDate: '2026-12-21', totalSteps: 8421, restingHeartRate: 49, bodyBatteryMostRecentValue: 74, avgStressLevel: 26, sleepTimeInSeconds: 27720 }] }),
        }],
      })),
      ackStagedSync: (stageId, id) => { calls.ack = stageId; globalThis.window.__gmCB[id](JSON.stringify({ ok: true, cleared: true })); },
      cancelScheduledSync: (id) => globalThis.window.__gmCB[id](JSON.stringify({ ok: true })),
      sync: (_req, id) => { calls.sync += 1; globalThis.window.__gmCB[id](JSON.stringify({ ok: true, results: [] })); },
    },
  };
  try {
    const state = { settings: { weightUnit: 'kg', distanceUnit: 'km' }, weeks: {}, activityRecordings: {}, activityTitles: {}, activityTypeOverrides: {}, garmin: { ...defaultGarminState(), configured: true, connected: true, lastSync: NOW - 60 * 60_000 } };
    let saves = 0;
    const result = await autoSyncGarmin(() => state, async () => { saves += 1; }, { reason: 'foreground', now: NOW, online: true });
    assert.equal(result.ok, true);
    assert.equal(result.applied, true);
    assert.equal(calls.ack, 'sync_stage_1');
    assert.equal(calls.sync, 0, 'fresh staged data avoids a duplicate foreground request');
    assert.equal(state.garmin.daily['2026-12-21'].steps, 8421);
    assert.equal(state.garmin.lastSync, stagedAt);
    assert.equal(state.garmin.consecutiveFailures, 0);
    assert.ok(state.garmin.lastAutoSuccessAt >= stagedAt && Math.abs(state.garmin.lastAutoSuccessAt - Date.now()) <= 100, 'auto success timestamp is actual apply time');
    assert.ok(saves >= 1);
    const second = await autoSyncGarmin(() => state, async () => true, { reason: 'foreground', now: NOW + 1000, online: true });
    assert.equal(second.skipped, true, 'repeated navigation is coalesced');
  } finally {
    if (prevWindow) Object.defineProperty(globalThis, 'window', prevWindow); else delete globalThis.window;
  }
});


test('every required automatic trigger class is dispositioned without running a polling service', () => {
  const base = { ...defaultGarminState(), configured: true, connected: true, lastSync: NOW - 60_000, lastAutoAttemptAt: NOW - 60_000 };
  // Explicit user/event triggers always run even immediately after a recent attempt.
  for (const reason of ['connect', 'post-workout', 'manual']) {
    assert.equal(shouldAutoSync(base, { reason, now: NOW, online: true }).due, true, `${reason} is explicit`);
  }
  // Manual sync/historical import can force even a fresh configured profile.
  assert.equal(shouldAutoSync(base, { reason: 'import', forced: true, now: NOW, online: true }).due, true);
  assert.equal(shouldAutoSync(base, { reason: 'manual', forced: true, now: NOW, online: true }).due, true);
  // Navigation/surface triggers coalesce while fresh and run once stale (15m health, 5m surface).
  const stale = { ...base, lastSync: NOW - 20 * 60_000, lastAutoAttemptAt: NOW - 20 * 60_000 };
  const oldAttempt = { ...base, lastAutoAttemptAt: NOW - 10 * 60_000 };
  assert.equal(shouldAutoSync(base, { reason: 'surface', now: NOW, online: true }).due, false);
  assert.equal(shouldAutoSync(oldAttempt, { reason: 'surface', now: NOW, online: true }).why, 'fresh');
  assert.equal(shouldAutoSync(stale, { reason: 'surface', now: NOW, online: true }).due, true);
  for (const reason of ['foreground', 'cold-start', 'online']) {
    assert.equal(shouldAutoSync(stale, { reason, now: NOW, online: true }).due, true, `${reason} refreshes stale data`);
    assert.equal(shouldAutoSync(oldAttempt, { reason, now: NOW, online: true }).why, 'fresh');
  }
  // Offline foreground waits; network restoration ('online') runs when due.
  assert.equal(shouldAutoSync(stale, { reason: 'foreground', now: NOW, online: false }).why, 'offline');
  assert.equal(shouldAutoSync(stale, { reason: 'online', now: NOW, online: true }).due, true);
  // Clock skew never schedules a storm of retries.
  assert.equal(shouldAutoSync(base, { reason: 'foreground', now: NOW - 10 * 60_000, online: true }).why, 'clock-skew');
  // Deferred native background/periodic triggers are represented by native
  // GarminSyncPlan shouldSkip; the JS coordinator only handles foreground work.
  assert.equal(shouldAutoSync({ ...base, configured: false }, { reason: 'foreground', now: NOW }).why, 'not-configured');
});

test('pending expectations retry with bounded backoff, prune old entries, and stop after the window', () => {
  const state = {
    weeks: { '1': { activationId: 'act', dates: { mon: '2026-12-21' }, lifts: {}, sessionStatus: {} } },
    activityRecordings: {},
    garmin: { ...defaultGarminState(), configured: true, connected: true, pendingRecordings: [] },
  };
  const entry = {
    id: 'pending:1:mon:strength:sess', kind: 'strength', weekKey: '1', day: 'mon', sessionId: 'sess',
    dateISO: '2026-12-21', startTs: NOW - 30 * 60_000, finishedAt: NOW, createdAt: NOW, attempts: 0, nextCheckAt: NOW + 20_000,
  };
  state.garmin.pendingRecordings = [
    entry,
    { ...entry, id: 'pending:old', createdAt: NOW - 15 * 24 * 60 * 60 * 1000, nextCheckAt: NOW },
    { ...entry, id: 'pending:expired', createdAt: NOW - 7 * 60 * 60 * 1000, nextCheckAt: NOW + 1 },
  ];
  const first = reconcilePendingExpectations(state, { now: NOW + 25_000, synced: true });
  assert.equal(first.pending.length, 2, 'older than 14 days is pruned');
  const retried = first.pending.find((item) => item.id === entry.id);
  assert.equal(retried.attempts, 1);
  assert.equal(retried.nextCheckAt, NOW + 25_000 + 60_000);
  const expired = first.pending.find((item) => item.id === 'pending:expired');
  assert.equal(expired.nextCheckAt, null, 'outside the six-hour post-workout window no timer is promised');
  // Unsynced local ticks never increment attempts.
  const idle = reconcilePendingExpectations(state, { now: NOW + 30_000, synced: false });
  assert.equal(idle.pending.find((item) => item.id === entry.id).attempts, 1);
  // At most 25 bounded expectations are retained.
  state.garmin.pendingRecordings = Array.from({ length: 40 }, (_, index) => ({ ...entry, id: `p${index}` }));
  assert.equal(reconcilePendingExpectations(state, { now: NOW, synced: false }).pending.length, 25);
});


test('activity summary extraction preserves titles/start/duration/distance across staged/paginated handoff', () => {
  const raw = [
    { activityId: '9002', activityName: 'Riverside Trail Run', activityType: { typeKey: 'trail_running' }, startTimeGMT: '2026-12-10T06:02:00+11:00', duration: 2640, distance: 8220 },
    { activityId: '9001', activityName: 'Strength', activityType: { typeKey: 'strength_training' }, startTimeGMT: '2026-12-14T07:04:00+11:00', duration: 3510, distance: 0 },
  ];
  const once = extractGarminActivities(raw);
  const twice = extractGarminActivities(once);
  assert.deepEqual(twice, once, 'extraction must be idempotent for normalized summaries');
  assert.equal(once[0].title, 'Riverside Trail Run');
  assert.equal(once[0].typeKey, 'trail_running');
  assert.equal(once[0].durationSec, 2640);
  assert.equal(once[0].distanceM, 8220);
  assert.equal(once[0].startTs, Date.parse('2026-12-10T06:02:00+11:00'));
  assert.equal(once[1].title, 'Strength');
  assert.equal(once[1].activityType, 'strength');
});
