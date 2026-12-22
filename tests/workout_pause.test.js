// @ts-check
// A5 — pause/resume canonical timer, persistence, rest freeze and native sync.
import assert from 'node:assert/strict';
import { test, beforeEach, afterEach } from 'node:test';

function makeNode(id) {
  const classes = new Set();
  return {
    id,
    textContent: '',
    style: {},
    classList: {
      add: (...items) => items.forEach((item) => classes.add(item)),
      remove: (...items) => items.forEach((item) => classes.delete(item)),
      contains: (item) => classes.has(item),
      toggle: (item, force) => {
        const on = force === undefined ? !classes.has(item) : !!force;
        if (on) classes.add(item); else classes.delete(item);
        return on;
      },
    },
    setAttribute: () => {},
    getAttribute: () => null,
    appendChild: () => {},
    getBoundingClientRect: () => ({ width: 100, height: 60, top: 0, bottom: 60 }),
  };
}

function makeStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(String(key), String(value)); },
    removeItem: (key) => { map.delete(String(key)); },
    clear: () => map.clear(),
  };
}

let nodes;
let storage;
const liveSyncs = [];
let restSyncs = [];
let queuedEvents = [];
const listeners = new Map();

globalThis.document = /** @type {any} */ ({
  getElementById: (id) => nodes[id] || null,
  querySelector: () => null,
  querySelectorAll: () => [],
  addEventListener: () => {},
  dispatchEvent: () => {},
  hidden: false,
});
globalThis.window = /** @type {any} */ ({
  addEventListener: (name, fn) => {
    if (!listeners.has(name)) listeners.set(name, []);
    listeners.get(name).push(fn);
  },
  visualViewport: null,
  HybridNotifyBridge: {
    syncWorkoutNotification: (payload) => liveSyncs.push(JSON.parse(payload)),
    cancelWorkoutNotification: () => {},
    consumeWorkoutNotificationEvents: (sinceSeq) => JSON.stringify(queuedEvents.filter((e) => e.seq > sinceSeq)),
    syncRestAlert: (payload) => restSyncs.push(JSON.parse(payload)),
    cancelRestAlert: () => {},
    restAlertPermissionState: () => JSON.stringify({ notifications: 'granted', channel: 'allowed', exact: 'granted', asked: true }),
    requestRestAlertPermissions: () => {},
  },
});

const {
  startWorkoutTimer, stopAndResetWorkoutTimer, pauseWorkoutTimer, resumeWorkoutTimer,
  isWorkoutPaused, getWorkoutElapsedSeconds, getWorkoutDurationBreakdown,
  checkActiveTimerOnLoad, triggerRestTimerEngine, toggleRestPause, dismissRestTimer,
  setRestTimerEnabled, setRestTiers, setRestOverrides, restoreRestTimer, initWorkoutLiveNotifications,
  REST_TIMER_STORAGE_KEY,
} = await import('../js/timers.js');

const realNow = Date.now;
let clock = 1_800_000_000_000;
Date.now = () => clock;

beforeEach(() => {
  clock = 1_800_000_000_000;
  nodes = {
    cockpitTimerBar: makeNode('cockpitTimerBar'),
    cockpitTimerClock: makeNode('cockpitTimerClock'),
    restProgressFill: makeNode('restProgressFill'),
    restPauseBtn: makeNode('restPauseBtn'),
    restTimerStatus: makeNode('restTimerStatus'),
    workoutDurationClock: makeNode('workoutDurationClock'),
    workoutPausedActive: makeNode('workoutPausedActive'),
    workoutPausedDuration: makeNode('workoutPausedDuration'),
  };
  storage = makeStorage();
  globalThis.localStorage = /** @type {any} */ (storage);
  queuedEvents = [];
  stopAndResetWorkoutTimer();
  setRestTimerEnabled(true);
  setRestTiers({ warmup: 45, compound: 180, accessory: 120, isolation: 90 });
  setRestOverrides({});
  dismissRestTimer();
  liveSyncs.length = 0;
  restSyncs = [];
});

afterEach(() => {
  dismissRestTimer();
  stopAndResetWorkoutTimer();
});

test('pause freezes active time; resume accumulates paused time over multiple cycles', () => {
  startWorkoutTimer('session:a');
  clock += 30_000;
  assert.equal(getWorkoutElapsedSeconds('session:a'), 30);
  assert.equal(pauseWorkoutTimer('session:a'), true);
  assert.equal(pauseWorkoutTimer('session:a'), false, 'pause is idempotent');
  assert.equal(isWorkoutPaused('session:a'), true);
  clock += 20_000;
  assert.equal(getWorkoutElapsedSeconds('session:a'), 30, 'active time is frozen while paused');
  const paused = getWorkoutDurationBreakdown('session:a');
  assert.equal(paused.pausedSec, 20);
  assert.equal(paused.elapsedMs, 50_000);
  assert.equal(paused.activeMs, 30_000);
  assert.equal(resumeWorkoutTimer('session:a'), true);
  assert.equal(resumeWorkoutTimer('session:a'), false, 'resume is idempotent');
  clock += 10_000;
  assert.equal(getWorkoutElapsedSeconds('session:a'), 40);
  // Second cycle.
  assert.equal(pauseWorkoutTimer('session:a'), true);
  clock += 5_000;
  assert.equal(getWorkoutElapsedSeconds('session:a'), 40);
  assert.equal(resumeWorkoutTimer('session:a'), true);
  clock += 5_000;
  const final = getWorkoutDurationBreakdown('session:a');
  assert.equal(final.activeSec, 45);
  assert.equal(final.pausedSec, 25);
  assert.equal(final.elapsedMs, 70_000);
  assert.equal(final.startedAt, 1_800_000_000_000);
});

test('paused state persists across reload and never auto-resumes', () => {
  // Simulate a stored paused session (wall start 60s ago, paused 20s ago after
  // 10s already paused): active = 60 - 10 - 20 = 30s.
  const now = clock;
  storage.setItem('hybrid_workoutStartTime', String(now - 60_000));
  storage.setItem('hybrid_workoutSessionKey', 'session:restored');
  storage.setItem('hybrid_workoutPause_v1', JSON.stringify({
    v: 1, sessionKey: 'session:restored', paused: true, pausedAt: now - 20_000, pausedMs: 10_000,
  }));
  checkActiveTimerOnLoad('session:restored');
  assert.equal(isWorkoutPaused('session:restored'), true);
  const restored = getWorkoutDurationBreakdown('session:restored');
  assert.equal(restored.activeSec, 30);
  assert.equal(restored.pausedSec, 30);
  clock += 10_000;
  assert.equal(getWorkoutElapsedSeconds('session:restored'), 30, 'still not auto-resumed');
  assert.equal(resumeWorkoutTimer('session:restored'), true);
  clock += 1_000;
  assert.equal(getWorkoutElapsedSeconds('session:restored'), 31);
});

test('pause freezes a running rest and prevents rest alerts; resume restores it', () => {
  startWorkoutTimer('session:rest');
  triggerRestTimerEngine('Bench Press', null, '', 90, null, null, 'session:rest', {
    weekKey: '1', day: 'mon', liftName: 'Bench Press', setIndex: 2, setCount: 4, signature: 'sig',
  });
  clock += 10_000;
  assert.equal(pauseWorkoutTimer('session:rest'), true);
  const saved = JSON.parse(storage.getItem(REST_TIMER_STORAGE_KEY));
  assert.equal(saved.paused, true);
  assert.equal(saved.pausedByWorkout, true);
  assert.ok(saved.remaining <= 80 && saved.remaining >= 78);
  assert.equal(restSyncs.at(-1).paused, true, 'native rest alarm is cancelled/suspended while paused');
  assert.equal(liveSyncs.at(-1).paused, true);
  assert.equal(liveSyncs.at(-1).rest.paused, true);
  assert.equal(liveSyncs.at(-1).rest.pausedByWorkout, true);
  // Time passes while paused; remaining must not move.
  clock += 30_000;
  assert.equal(toggleRestPause(), true, 'manual rest pause/resume is blocked while workout paused');
  assert.equal(resumeWorkoutTimer('session:rest'), true);
  const resumedRest = restSyncs.at(-1);
  assert.equal(resumedRest.paused, false);
  assert.ok(resumedRest.endsAt > clock + 70_000 && resumedRest.endsAt <= clock + 82_000);
  const afterSaved = JSON.parse(storage.getItem(REST_TIMER_STORAGE_KEY));
  assert.equal(afterSaved.paused, false);
  assert.equal(afterSaved.pausedByWorkout, false);
  assert.ok(afterSaved.endsAt > clock + 70_000);
});

test('a manually paused rest stays paused after workout resume', () => {
  startWorkoutTimer('session:manual');
  triggerRestTimerEngine('Bench Press', null, '', 90);
  assert.equal(toggleRestPause(), true);
  clock += 5_000;
  assert.equal(pauseWorkoutTimer('session:manual'), true);
  clock += 5_000;
  assert.equal(resumeWorkoutTimer('session:manual'), true);
  const saved = JSON.parse(storage.getItem(REST_TIMER_STORAGE_KEY));
  assert.equal(saved.paused, true);
  assert.equal(saved.pausedByWorkout, false);
  assert.equal(liveSyncs.at(-1).rest.paused, true);
});

test('native Pause/Resume actions reconcile once through the canonical timer', () => {
  startWorkoutTimer('session:native');
  clock += 12_000;
  queuedEvents = [
    { seq: 1, action: 'workout-pause', restId: '', delta: 0, at: clock },
    { seq: 2, action: 'workout-resume', restId: '', delta: 0, at: clock + 5_000 },
  ];
  clock += 5_000;
  initWorkoutLiveNotifications();
  assert.equal(isWorkoutPaused('session:native'), false);
  const breakdown = getWorkoutDurationBreakdown('session:native');
  assert.equal(breakdown.activeSec, 12, 'paused 5s did not count as active');
  assert.equal(breakdown.pausedSec, 5);
  // Re-consuming applies nothing twice.
  initWorkoutLiveNotifications();
  assert.equal(getWorkoutDurationBreakdown('session:native').activeSec, 12);
  assert.equal(getWorkoutDurationBreakdown('session:native').pausedSec, 5);
});


test('10 min train, 120 s rest paused 30 s in for 15 min, resume 90 s, train 10 min: active vs wall and timestamps stay distinct', () => {
  const started = clock;
  startWorkoutTimer('session:audit');
  clock += 10 * 60_000;
  triggerRestTimerEngine('Bench Press', null, '', 120, null, null, 'session:audit', {
    weekKey: '1', day: 'mon', liftName: 'Bench Press', setIndex: 2, setCount: 4, signature: 'sig-audit',
  });
  clock += 30_000;
  assert.equal(pauseWorkoutTimer('session:audit'), true);
  const atPause = getWorkoutDurationBreakdown('session:audit');
  assert.equal(atPause.activeSec, 630, '10 min training + 30 s of rest counts as active');
  assert.equal(atPause.elapsedMs, 630_000);
  const pausedRest = JSON.parse(storage.getItem(REST_TIMER_STORAGE_KEY));
  assert.equal(pausedRest.pausedByWorkout, true);
  assert.ok(pausedRest.remaining >= 89 && pausedRest.remaining <= 90, `around 90 s rest remained (${pausedRest.remaining})`);
  // Remain paused for 15 minutes: nothing advances, no alert is rescheduled.
  const restAlertsAtPause = restSyncs.length;
  clock += 15 * 60_000;
  assert.equal(getWorkoutElapsedSeconds('session:audit'), 630);
  const during = getWorkoutDurationBreakdown('session:audit');
  assert.equal(during.pausedSec, 900);
  assert.equal(during.elapsedMs, 1_530_000);
  assert.equal(restSyncs.length, restAlertsAtPause, 'no rest alert rescheduled while paused');
  assert.equal(JSON.parse(storage.getItem(REST_TIMER_STORAGE_KEY)).remaining, pausedRest.remaining);
  assert.equal(resumeWorkoutTimer('session:audit'), true);
  const resumedRest = JSON.parse(storage.getItem(REST_TIMER_STORAGE_KEY));
  assert.equal(resumedRest.paused, false);
  assert.ok(resumedRest.endsAt <= clock + 91_000 && resumedRest.endsAt >= clock + 89_000, 'resume restores ~90 s remaining');
  // Complete the 90 s rest and train a further 10 minutes.
  clock += 90_000;
  dismissRestTimer();
  clock += 10 * 60_000;
  const final = getWorkoutDurationBreakdown('session:audit');
  assert.equal(final.elapsedMs, 2_220_000, '37 min wall clock');
  assert.equal(final.pausedMs, 900_000, '15 min paused');
  assert.equal(final.activeMs, 1_320_000, '22 min active (10 + 2 rest + 10)');
  assert.equal(final.activeSec, 1320);
  assert.equal(final.startedAt, started, 'original recording start timestamp preserved');
  const live = liveSyncs.at(-1);
  assert.equal(live.paused, false);
  assert.ok(live.startedAt > 0 && live.startedAt <= clock - 1_319_000, 'native chronometer uses active-adjusted start');
});

test('stopping the timer clears pause state and active/paused views', () => {
  startWorkoutTimer('session:stop');
  pauseWorkoutTimer('session:stop');
  clock += 2_000;
  stopAndResetWorkoutTimer('session:stop');
  assert.equal(isWorkoutPaused(), false);
  assert.equal(liveSyncs.at(-1).enabled, false);
  assert.equal(storage.getItem('hybrid_workoutPause_v1'), null);
  assert.equal(getWorkoutElapsedSeconds(), 0);
});

test.after(() => { Date.now = realNow; });
