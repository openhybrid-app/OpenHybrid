// @ts-check
// =============================================================================
// C4 — exact in-rest set rating
//
// Pins the identity and mutation boundary: choosing a rating while resting
// must touch only the exact completed working set captured when the rest
// started, survive only while that performed row still matches, and refuse
// edited, removed, re-typed, moved or cross-session sources without writing.
// =============================================================================
import assert from 'node:assert/strict';
import { test, beforeEach } from 'node:test';

// Minimal DOM surface for set-mutations / context (no rendering here).
const noop = () => {};
function makeEl(id = '') {
  const classes = new Set();
  return {
    id,
    textContent: '',
    hidden: true,
    style: {},
    dataset: {},
    classList: {
      add: (...items) => items.forEach((item) => classes.add(item)),
      remove: (...items) => items.forEach((item) => classes.delete(item)),
      toggle: (item, force) => {
        const on = force === undefined ? !classes.has(item) : !!force;
        if (on) classes.add(item); else classes.delete(item);
        return on;
      },
      contains: (item) => classes.has(item),
    },
    setAttribute: noop,
    getAttribute: () => null,
    removeAttribute: noop,
    addEventListener: noop,
    querySelector: () => null,
    querySelectorAll: () => [],
    getBoundingClientRect: () => ({ top: 0, left: 0, width: 100, height: 40 }),
    getClientRects: () => [{ width: 100, height: 40 }],
    focus: noop,
    appendChild: (child) => child,
    isConnected: true,
    closest: () => null,
  };
}
globalThis.localStorage = /** @type {any} */ ({
  _data: new Map(),
  getItem(key) { return this._data.has(key) ? this._data.get(key) : null; },
  setItem(key, value) { this._data.set(String(key), String(value)); },
  removeItem(key) { this._data.delete(String(key)); },
});
const nodes = new Map();
globalThis.document = /** @type {any} */ ({
  getElementById: (id) => {
    if (!nodes.has(id)) nodes.set(id, makeEl(id));
    return nodes.get(id);
  },
  querySelector: () => null,
  querySelectorAll: () => [],
  createElement: () => makeEl(),
  addEventListener: noop,
  dispatchEvent: noop,
});
globalThis.window = /** @type {any} */ ({
  addEventListener: noop,
  matchMedia: () => ({ matches: false, addEventListener: noop }),
  CSS: { escape: (value) => String(value) },
});

const {
  setWorkoutContext,
} = await import('../js/workout/context.js');
const {
  syncRestRatingControl,
  openRestRating,
  pickRestRating,
  closeRestRating,
  isRestRatingOpen,
} = await import('../js/workout/rest-rating-ui.js');
const {
  buildRestRatingSource,
  resolveRestRatingSource,
  restRatingSourceSignature,
  restRatingSelectedValue,
} = await import('../js/workout/rest-rating.js');
const { rateRestSet, setPerSetRir } = await import('../js/workout/set-mutations.js');
const { formatEffort } = await import('../js/workout/effort.js');
const {
  triggerRestTimerEngine,
  dismissRestTimer,
  restoreRestTimer,
  getRestSource,
  invalidateRestSource,
  REST_TIMER_STORAGE_KEY,
} = await import('../js/timers.js');

let state;
let saveCount = 0;
let selectedDay = 'mon';

function makeState() {
  return {
    currentWeek: '1',
    activeProgramId: 'hybrid_engine',
    activeActivationId: 'act_rating',
    settings: { sex: 'male', weightUnit: 'kg' },
    weeks: {
      '1': {
        activationId: 'act_rating',
        programId: 'hybrid_engine',
        lifts: {
          mon: {
            'Bench Press': [
              { w: '80', r: '5', c: true },
              { w: '85', r: '5', c: true },
              { w: '90', r: '5', c: false },
            ],
          },
        },
        liftOrder: { mon: ['Bench Press'] },
        liftMeta: { mon: {} },
        dates: { mon: '2026-11-30' },
        runs: {}, notes: {}, gymRpe: {}, bodyStats: {}, gymStats: {},
      },
    },
    bodyWeightLog: [],
  };
}

beforeEach(() => {
  state = makeState();
  selectedDay = 'mon';
  saveCount = 0;
  setWorkoutContext(() => state, () => selectedDay, () => ['mon'], () => { saveCount += 1; }, noop, noop);
  localStorage.removeItem(REST_TIMER_STORAGE_KEY);
  dismissRestTimer();
});

const identity = { weekKey: '1', day: 'mon', liftName: 'Bench Press', setIndex: 1 };

test('a rating source captures exact completed working set identity and signature', () => {
  const source = buildRestRatingSource(state, identity);
  assert.ok(source);
  assert.equal(source.weekKey, '1');
  assert.equal(source.day, 'mon');
  assert.equal(source.liftName, 'Bench Press');
  assert.equal(source.setIndex, 1);
  assert.equal(source.sessionKey, 'program:act_rating:1:mon');
  assert.equal(source.signature, restRatingSourceSignature(state.weeks['1'].lifts.mon['Bench Press'][1]));
  const resolved = resolveRestRatingSource(state, source);
  assert.equal(resolved.ok, true);
  assert.equal(resolved.ok && resolved.setNumber, 2);
  assert.equal(resolved.ok && resolved.value, '');
});

test('a versioned whole set keeps its rating target until its frozen convention changes', async () => {
  const { stampSetCalculation } = await import('../js/exercises/load-model.js');
  const rows = state.weeks['1'].lifts.mon['Bench Press'];
  rows[1] = stampSetCalculation({ ...rows[1], loadModel: {} }, 'Barbell Bench Press', state);
  assert.equal(rows[1].calcVersion, 2);
  const source = buildRestRatingSource(state, identity);
  assert.ok(source);
  assert.equal((await rateRestSet(source, 2)).ok, true);
  rows[1].calc = { ...rows[1].calc, e1rmPolicy: 'suppress' };
  assert.equal(resolveRestRatingSource(state, source).ok, false);
  assert.equal(rows[1].rir, 2);
});

test('the dock cannot give a whole-row rating to independently recorded sides', () => {
  const set = state.weeks['1'].lifts.mon['Bench Press'][1];
  set.sides = { left: { w: '85', r: '5', c: true } };
  assert.equal(buildRestRatingSource(state, identity), null);
});

test('warm-up, blank and incomplete rows never become rating sources', () => {
  const sets = state.weeks['1'].lifts.mon['Bench Press'];
  sets[0].type = 'W';
  assert.equal(buildRestRatingSource(state, { ...identity, setIndex: 0 }), null);
  assert.equal(buildRestRatingSource(state, { ...identity, setIndex: 2 }), null);
  sets[1].r = '';
  assert.equal(buildRestRatingSource(state, identity), null);
});

test('saving 2 RIR changes only that set and does not toggle on repeat', async () => {
  const source = buildRestRatingSource(state, identity);
  const otherBefore = JSON.stringify(state.weeks['1'].lifts.mon['Bench Press'][0]);
  const thirdBefore = JSON.stringify(state.weeks['1'].lifts.mon['Bench Press'][2]);
  const result = await rateRestSet(source, '2');
  assert.deepEqual(result, { ok: true, rir: 2, rpe: 8 });
  const sets = state.weeks['1'].lifts.mon['Bench Press'];
  assert.equal(sets[1].rir, 2);
  assert.equal(sets[1].rpe, 8);
  assert.equal(sets[1].c, true);
  assert.equal(JSON.stringify(sets[0]), otherBefore, 'the earlier set gained a rating');
  assert.equal(JSON.stringify(sets[2]), thirdBefore, 'an incomplete/later set was touched');
  assert.equal(saveCount, 1);
  // Re-saving the same value is idempotent — unlike the set sheet's toggle.
  assert.deepEqual(await rateRestSet(source, 2), { ok: true, rir: 2, rpe: 8 });
  assert.equal(sets[1].rir, 2);
  assert.equal(sets[1].rpe, 8);
  assert.equal(formatEffort(sets[1], { style: 'reps-left' }), '2 reps left');
  assert.equal(restRatingSelectedValue(sets[1]), 2);
});

test('the fingerprint ignores effort edits but detects changed, moved or removed rows', async () => {
  const source = buildRestRatingSource(state, identity);
  const sets = state.weeks['1'].lifts.mon['Bench Press'];
  assert.equal((await rateRestSet(source, 2)).ok, true);
  // Editing the recorded rating keeps the exact source valid.
  assert.equal(resolveRestRatingSource(state, source).ok, true);
  // Changing reps/weight invalidates it.
  sets[1].r = '6';
  assert.deepEqual(resolveRestRatingSource(state, source), { ok: false, reason: 'changed' });
  assert.equal((await rateRestSet(source, 1)).ok, false);
  assert.equal(sets[1].rir, 2, 'a stale save overwrote the stored rating');
  sets[1].r = '5';
  // Re-typing to warm-up invalidates it even with the same values.
  sets[1].type = 'W';
  assert.deepEqual(resolveRestRatingSource(state, source), { ok: false, reason: 'ineligible' });
  sets[1].type = '';
  // Removing the row (or shifting a different row into its index).
  sets.splice(1, 1);
  const afterRemoval = resolveRestRatingSource(state, source);
  assert.equal(afterRemoval.ok, false);
  assert.ok(['missing', 'ineligible', 'changed'].includes(/** @type {any} */ (afterRemoval).reason));
  assert.equal((await rateRestSet(source, 2)).ok, false);
});

test('revalidation refuses a different activation/session and impossible values', async () => {
  const source = buildRestRatingSource(state, identity);
  const sets = state.weeks['1'].lifts.mon['Bench Press'];
  state.weeks['1'].activationId = 'act_next';
  assert.deepEqual(resolveRestRatingSource(state, source), { ok: false, reason: 'session' });
  assert.equal((await rateRestSet(source, 2)).ok, false);
  assert.equal('rir' in sets[1], false);
  state.weeks['1'].activationId = 'act_rating';
  const before = JSON.stringify(sets[1]);
  assert.deepEqual(await rateRestSet(source, 9), { ok: false, reason: 'invalid' });
  assert.deepEqual(await rateRestSet(source, null), { ok: false, reason: 'invalid' });
  assert.equal(JSON.stringify(sets[1]), before);
});

test('an identical replacement or index shift cannot receive the captured rating', async () => {
  const sets = state.weeks['1'].lifts.mon['Bench Press'];
  const source = buildRestRatingSource(state, identity);
  sets[1] = { ...sets[1] };
  assert.deepEqual(await rateRestSet(source, 2), { ok: false, reason: 'changed' });
  const restored = { ...buildRestRatingSource(state, identity), row: null };
  sets[2] = { ...sets[1] };
  sets.splice(1, 1);
  assert.deepEqual(await rateRestSet(restored, 2), { ok: false, reason: 'changed' });
  assert.equal(sets[1].rir, undefined);
  assert.equal(saveCount, 0);
});

test('a failed write restores the previous effort and permits a retry', async () => {
  const source = buildRestRatingSource(state, identity);
  const set = state.weeks['1'].lifts.mon['Bench Press'][1];
  set.rir = 1;
  set.rpe = 9;
  let canSave = false;
  setWorkoutContext(() => state, () => selectedDay, () => ['mon'], async (suppress, options) => {
    assert.equal(suppress, true);
    assert.deepEqual(options, { requireLocal: true, notifyFailure: false });
    return canSave;
  }, noop, noop);
  assert.deepEqual(await rateRestSet(source, 2), { ok: false, reason: 'storage' });
  assert.deepEqual({ rir: set.rir, rpe: set.rpe }, { rir: 1, rpe: 9 });
  canSave = true;
  assert.deepEqual(await rateRestSet(source, 2), { ok: true, rir: 2, rpe: 8 });
});

test('set options still toggle a rating independently of resting', () => {
  setPerSetRir('Bench Press', 1, 1.5);
  const set = state.weeks['1'].lifts.mon['Bench Press'][1];
  assert.equal(set.rir, 1.5);
  assert.equal(set.rpe, 8.5);
  setPerSetRir('Bench Press', 1, 1.5);
  assert.equal(set.rir, null);
  assert.equal(set.rpe, null);
});

// ---------------------------------------------------------------------------
// Rest snapshot carries the exact source; legacy snapshots keep working.
// ---------------------------------------------------------------------------
test('a rest snapshot persists and restores its exact rating source', () => {
  const source = buildRestRatingSource(state, identity);
  triggerRestTimerEngine('Bench Press', null, '', null, null, null, 'program:act_rating:1:mon', source);
  const saved = JSON.parse(localStorage.getItem(REST_TIMER_STORAGE_KEY));
  const { sessionKey: _session, row: _row, ...sourceFields } = source;
  assert.deepEqual(saved.source, sourceFields);
  assert.equal(saved.sessionKey, 'program:act_rating:1:mon');
  assert.deepEqual(getRestSource(), { ...source, sessionKey: 'program:act_rating:1:mon' });
  assert.equal(restoreRestTimer(), true);
  assert.deepEqual(getRestSource(), { ...source, row: null });
  dismissRestTimer();
  assert.equal(getRestSource(), null);
  assert.equal(JSON.parse(localStorage.getItem(REST_TIMER_STORAGE_KEY) || 'null'), null);
});

test('a legacy rest snapshot restores without a source or rating action', () => {
  const now = Date.now();
  localStorage.setItem(REST_TIMER_STORAGE_KEY, JSON.stringify({
    v: 1, id: 'rest-legacy', lift: 'Bench Press', working: true,
    duration: 90, total: 90, paused: false, remaining: 90,
    endsAt: now + 90_000, savedAt: now,
  }));
  assert.equal(restoreRestTimer(), true);
  assert.equal(getRestSource(), null);
  assert.equal(syncRestRatingControl(), false);
  assert.equal(openRestRating(), false);
  assert.equal(isRestRatingOpen(), false);
  assert.equal(closeRestRating(), false);
  dismissRestTimer();
});

test('retiring a stale source survives reload and keeps the exact rest deadlines', () => {
  const source = buildRestRatingSource(state, identity);
  triggerRestTimerEngine('Bench Press', null, '', null, null, null, source.sessionKey, source);
  const before = JSON.parse(localStorage.getItem(REST_TIMER_STORAGE_KEY));
  invalidateRestSource();
  assert.equal(getRestSource(), null);
  assert.deepEqual(JSON.parse(localStorage.getItem(REST_TIMER_STORAGE_KEY)), { ...before, source: null });
  assert.equal(restoreRestTimer(), true);
  assert.equal(getRestSource(), null);
  dismissRestTimer();
});
