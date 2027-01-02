// @ts-check
// Workout Experience 3.0 — ongoing native notification mirror and action queue.
// JS remains the timer authority; native events apply once by sequence and
// only to the rest identity they name.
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
let cancelCount = 0;
let consumeCalls = 0;
const windowListeners = new Map();

globalThis.document = /** @type {any} */ ({
  getElementById: (id) => nodes[id] || null,
  querySelector: () => null,
  querySelectorAll: () => [],
  addEventListener: () => {},
  dispatchEvent: () => {},
  hidden: false,
});
globalThis.window = /** @type {any} */ ({
  addEventListener: (name, listener) => {
    const list = windowListeners.get(name) || [];
    list.push(listener);
    windowListeners.set(name, list);
  },
  visualViewport: null,
  HybridNotifyBridge: {
    syncWorkoutNotification: (payload) => liveSyncs.push(JSON.parse(payload)),
    cancelWorkoutNotification: () => { cancelCount += 1; },
    consumeWorkoutNotificationEvents: (sinceSeq) => {
      consumeCalls += 1;
      return JSON.stringify(queuedEvents.filter((e) => e.seq > sinceSeq));
    },
    syncRestAlert: (payload) => restSyncs.push(JSON.parse(payload)),
    cancelRestAlert: () => {},
    restAlertPermissionState: () => JSON.stringify({ notifications: 'granted', channel: 'allowed', exact: 'granted', asked: true }),
    requestRestAlertPermissions: () => {},
  },
});

const {
  triggerRestTimerEngine, toggleRestPause, adjustRestDuration, dismissRestTimer,
  setRestTimerEnabled, setRestTiers, setRestOverrides, restoreRestTimer,
  startWorkoutTimer, stopAndResetWorkoutTimer,
  setLiveWorkoutContext, setWorkoutLiveConfig, initWorkoutLiveNotifications,
} = await import('../js/timers.js');

beforeEach(() => {
  nodes = {
    cockpitTimerBar: makeNode('cockpitTimerBar'),
    cockpitTimerClock: makeNode('cockpitTimerClock'),
    restProgressFill: makeNode('restProgressFill'),
    restPauseBtn: makeNode('restPauseBtn'),
    restTimerStatus: makeNode('restTimerStatus'),
  };
  storage = makeStorage();
  queuedEvents = [];
  globalThis.localStorage = /** @type {any} */ (storage);
  stopAndResetWorkoutTimer();
  setRestTimerEnabled(true);
  setRestTiers({ warmup: 45, compound: 180, accessory: 120, isolation: 90 });
  setRestOverrides({});
  dismissRestTimer();
  liveSyncs.length = 0;
  restSyncs = [];
  cancelCount = 0;
  setWorkoutLiveConfig({ enabled: true, sound: true, visibility: 'private' });
  setLiveWorkoutContext({ title: 'Upper A', setsDone: 2, setsTotal: 20, nextText: '' });
  liveSyncs.length = 0;
});

afterEach(() => {
  dismissRestTimer();
  stopAndResetWorkoutTimer();
});

test('cold-start foreground events wait for timer/rest restoration before consuming native actions', () => {
  const syncsBefore = liveSyncs.length;
  for (const listener of windowListeners.get('app:foreground') || []) listener({});
  assert.equal(consumeCalls, 0, 'foreground before init must not consume native events');
  assert.equal(liveSyncs.length, syncsBefore, 'foreground before init must not cancel/rewrite the restored notification');
  initWorkoutLiveNotifications();
  assert.ok(consumeCalls >= 1, 'init consumes queued native events after restoration');
});

test('active training mirrors an absolute startedAt/context and cancels when finished', () => {
  startWorkoutTimer('program:act:1:mon');
  setLiveWorkoutContext({ title: 'Upper A', setsDone: 14, setsTotal: 22, nextText: 'Bench Press · Set 3 of 4' });
  const last = liveSyncs.at(-1);
  assert.equal(last.enabled, true);
  assert.equal(last.workoutTitle, 'Upper A');
  assert.equal(last.setsDone, 14);
  assert.equal(last.setsTotal, 22);
  assert.equal(last.nextText, 'Bench Press · Set 3 of 4');
  assert.ok(last.startedAt > Date.now() - 5000, 'elapsed timer uses an absolute start timestamp');
  assert.equal(last.rest, null);

  stopAndResetWorkoutTimer();
  assert.equal(liveSyncs.at(-1).enabled, false);
});

test('rest snapshot carries lift/set identity and exact absolute countdown; pause freezes it', () => {
  startWorkoutTimer('program:act:1:mon');
  triggerRestTimerEngine('Bench Press', null, '', 90, null, null, 'program:act:1:mon', {
    weekKey: '1', day: 'mon', liftName: 'Bench Press', setIndex: 2, setCount: 4, signature: 'sig',
  });
  const rest = liveSyncs.at(-1).rest;
  assert.ok(rest && /^rest-/.test(rest.id));
  assert.equal(rest.lift, 'Bench Press');
  assert.equal(rest.setNumber, 3);
  assert.equal(rest.setTotal, 4);
  assert.equal(rest.paused, false);
  assert.ok(rest.endsAt > Date.now() + 80_000 && rest.endsAt <= Date.now() + 90_000, 'end timestamp is absolute and bounded');
  assert.ok(rest.totalSec >= 30 && rest.totalSec <= 600);

  toggleRestPause();
  const paused = liveSyncs.at(-1).rest;
  assert.equal(paused.paused, true);
  const heldEnd = paused.endsAt;

  adjustRestDuration(30);
  const adjusted = liveSyncs.at(-1).rest;
  assert.equal(adjusted.totalSec, paused.totalSec + 30);
  assert.equal(adjusted.paused, true);
  assert.ok(adjusted.endsAt >= heldEnd, 'paused +30 extends held time');
  toggleRestPause();
  assert.equal(liveSyncs.at(-1).rest.paused, false);
  assert.ok(liveSyncs.at(-1).rest.endsAt > Date.now() + 90_000);
});

test('changing run time reschedules the native alarm from the same absolute end', () => {
  startWorkoutTimer('program:act:1:mon');
  triggerRestTimerEngine('Bench Press', null, '', 90);
  const before = restSyncs.at(-1);
  adjustRestDuration(30);
  const after = restSyncs.at(-1);
  assert.equal(after.id, before.id);
  assert.ok(after.endsAt - before.endsAt >= 29_000);
  assert.equal(after.totalSec, before.totalSec + 30);
});

test('a native +30 event applies once to the named rest and reschedules rest + notification', () => {
  startWorkoutTimer('program:act:1:mon');
  triggerRestTimerEngine('Bench Press', null, '', 90);
  const rest = liveSyncs.at(-1).rest;
  const before = rest.endsAt;
  queuedEvents = [{ seq: 1, action: 'rest-add', restId: rest.id, delta: 30, at: Date.now() }];
  const syncBefore = liveSyncs.length;
  initWorkoutLiveNotifications();
  assert.ok(liveSyncs.length > syncBefore);
  const updated = liveSyncs.at(-1).rest;
  assert.ok(updated.endsAt - before >= 29_000, '+30 extended the canonical end');
  assert.ok(restSyncs.at(-1).endsAt > before + 25_000);

  // Re-consuming with the persisted lastSeq never double-applies.
  const afterFirst = updated.endsAt;
  initWorkoutLiveNotifications();
  assert.equal(liveSyncs.at(-1).rest.endsAt, afterFirst);
});
