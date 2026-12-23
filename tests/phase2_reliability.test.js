// =============================================================================
// PHASE 2 RELIABILITY — quota fallback + inactive-module background gates
// =============================================================================
import assert from 'node:assert/strict';
import { test } from 'node:test';

// A quota-limited localStorage that rejects any write larger than `limit`
// unless it is the compacted derived-cache-free state.
const LIMIT = 1400;
const store = new Map();
let rejectedLargeWrites = 0;
globalThis.localStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => {
    const text = String(value);
    if (text.length > LIMIT) {
      rejectedLargeWrites += 1;
      const error = new Error('QuotaExceededError');
      error.name = 'QuotaExceededError';
      throw error;
    }
    store.set(key, text);
  },
  removeItem: (key) => store.delete(key),
};

const stateModule = await import('../js/state.js');
const { setAppState, saveStateToLocalStorage, STORAGE_KEY } = stateModule;
const { autoSyncGarmin } = await import('../js/health/garmin-sync.js');
const { maybePushFastingNudge } = await import('../js/fasting/fasting-nudge.js');

test('large-history save survives a localStorage quota failure by omitting derived caches only', async () => {
  const bigDerived = { 'Back Squat': { e1rm: 140, sets: Array.from({ length: 120 }, (_, i) => ({ date: `2026-01-${String((i % 28) + 1).padStart(2, '0')}`, value: 100 + i })) } };
  const live = {
    currentWeek: '1',
    settings: { sex: 'male', name: 'Quota Athlete' },
    weeks: { '1': { lifts: { mon: { 'Back Squat': [{ w: '120', r: '5', c: true }] } } } },
    bodyWeightLog: [{ date: '2026-11-30', weight: 82 }],
    exerciseStats: bigDerived,
    loadMetrics: { atl: 55, ctl: 48, series: Array.from({ length: 60 }, (_, i) => ({ day: i, value: i })) },
  };
  setAppState(live);
  const saved = await saveStateToLocalStorage(true);
  assert.equal(saved, true, 'a valid save must not be rejected merely because derived caches are large');
  assert.ok(rejectedLargeWrites >= 1, 'the first full write hit the quota guard');
  const raw = store.get(STORAGE_KEY);
  const persisted = JSON.parse(raw);
  assert.equal(persisted.weeks['1'].lifts.mon['Back Squat'][0].w, '120', 'recorded work is preserved');
  assert.equal(persisted.bodyWeightLog[0].weight, 82, 'body records are preserved');
  assert.equal('exerciseStats' in persisted, false, 'the rebuildable PR cache is omitted');
  assert.equal('loadMetrics' in persisted, false, 'the rebuildable load cache is omitted');
  // In-memory state is untouched by the storage representation choice.
  const liveState = (await import('../js/state.js'));
  assert.ok(liveState.appState.exerciseStats['Back Squat']);
});

test('Health module off prevents Garmin automatic sync and background scheduling', async () => {
  let calls = 0;
  const state = {
    settings: { modules: { health: false } },
    garmin: { connected: true, configured: true, syncHealth: true, syncActivities: true },
  };
  const result = await autoSyncGarmin(() => {
    calls += 1;
    return state;
  }, async () => {}, { reason: 'cold-start' });
  assert.equal(result.skipped, true);
  assert.equal(result.why, 'module-off');
  assert.equal(calls, 1, 'the gate runs before any provider work or state mutation');
  assert.equal(state.garmin.lastAutoAttemptAt, undefined, 'no sync attempt was stamped');
});

test('fasting module off suppresses stage nudges', () => {
  let notified = 0;
  const state = {
    settings: { modules: { fasting: false }, notificationsEnabled: true, notifFastingStage: true },
    fastingSession: { active: true, startTime: new Date(Date.now() - 17 * 3600_000).toISOString(), goal: 16, history: [] },
  };
  const nudge = maybePushFastingNudge(state, {
    granted: true,
    notifyFn: () => { notified += 1; },
    saveFn: () => {},
  });
  assert.equal(nudge, null);
  assert.equal(notified, 0);
});
