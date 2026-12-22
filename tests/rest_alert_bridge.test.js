// @ts-check
// G5: the foreground timer mirrors every transition to the native rest alarm,
// keeps one stable rest identity across restore, and cancels on dismissal.
import assert from 'node:assert/strict';
import { test, beforeEach } from 'node:test';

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

let nodes;
let storage;
const syncs = [];
const cancels = [];

function makeStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(String(key), String(value)); },
    removeItem: (key) => { map.delete(String(key)); },
    clear: () => map.clear(),
  };
}

globalThis.document = /** @type {any} */ ({
  getElementById: (id) => nodes[id] || null,
  querySelector: () => null,
  querySelectorAll: () => [],
  addEventListener: () => {},
  dispatchEvent: () => {},
  hidden: false,
});
globalThis.window = /** @type {any} */ ({
  addEventListener: () => {},
  visualViewport: null,
  HybridNotifyBridge: {
    syncRestAlert: (payload) => syncs.push(JSON.parse(payload)),
    cancelRestAlert: () => cancels.push(Date.now()),
    restAlertPermissionState: () => JSON.stringify({ notifications: 'granted', channel: 'allowed', exact: 'granted', asked: true }),
    requestRestAlertPermissions: () => {},
  },
});

const {
  triggerRestTimerEngine, toggleRestPause, adjustRestDuration, dismissRestTimer,
  restoreRestTimer, setRestTimerEnabled, setRestTiers, setRestOverrides,
  REST_TIMER_STORAGE_KEY,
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
  globalThis.localStorage = /** @type {any} */ (storage);
  syncs.length = 0;
  cancels.length = 0;
  setRestTimerEnabled(true);
  setRestTiers({ warmup: 45, compound: 180, accessory: 120, isolation: 90 });
  setRestOverrides({});
  dismissRestTimer();
  syncs.length = 0;
  cancels.length = 0;
});

test('start, pause, resume and adjust each mirror exactly one native snapshot', () => {
  triggerRestTimerEngine('Back Squat', null, '');
  assert.equal(syncs.length, 1);
  assert.match(syncs[0].id, /^rest-[a-z0-9-]+$/);
  assert.equal(syncs[0].paused, false);
  assert.equal(syncs[0].totalSec, 180);

  toggleRestPause();
  assert.equal(syncs.at(-1).paused, true);

  adjustRestDuration(15);
  assert.equal(syncs.at(-1).paused, true);
  assert.equal(syncs.at(-1).totalSec, 195);

  toggleRestPause();
  assert.equal(syncs.at(-1).paused, false);

  dismissRestTimer();
  assert.ok(cancels.length >= 1);
});

test('a completed rest cancels the native mirror and +15 schedules a fresh future end', () => {
  triggerRestTimerEngine('Back Squat', null, '');
  const starts = syncs.length;
  adjustRestDuration(-180);
  assert.equal(storage.getItem(REST_TIMER_STORAGE_KEY), null);
  assert.ok(cancels.length >= 1);
  assert.equal(syncs.length, starts);

  adjustRestDuration(15);
  assert.equal(syncs.length, starts + 1);
  assert.equal(syncs.at(-1).paused, false);
  assert.equal(syncs.at(-1).remainingSec, 15);
  assert.equal(syncs.at(-1).totalSec, 45);
  assert.ok(syncs.at(-1).endsAt > Date.now());
  assert.ok(storage.getItem(REST_TIMER_STORAGE_KEY));
  dismissRestTimer();
});

test('restore keeps the persisted rest identity below thirty seconds', () => {
  const now = Date.now();
  storage.setItem(REST_TIMER_STORAGE_KEY, JSON.stringify({
    v: 1, id: 'rest-existing_1', lift: 'Back Squat', working: true,
    duration: 60, total: 60, paused: false, remaining: 20,
    endsAt: now + 20_000, savedAt: now,
  }));
  assert.equal(restoreRestTimer(), true);
  assert.equal(syncs.at(-1).id, 'rest-existing_1');
  assert.equal(syncs.at(-1).remainingSec <= 20, true);
  assert.equal(syncs.at(-1).totalSec, 60);
  dismissRestTimer();
});

test('an expired restore cancels the native mirror instead of resurrecting it', () => {
  const now = Date.now();
  storage.setItem(REST_TIMER_STORAGE_KEY, JSON.stringify({
    v: 1, id: 'rest-expired', lift: 'Back Squat', working: true,
    duration: 60, total: 60, paused: false, remaining: 20,
    endsAt: now - 1_000, savedAt: now - 21_000,
  }));
  assert.equal(restoreRestTimer(), false);
  assert.ok(cancels.length >= 1);
});
