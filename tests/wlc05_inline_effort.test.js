// =============================================================================
// WLC-05 — inline RIR/RPE logging, compact picker and Workout logging settings.
//
// Pure effort scale/cell models, the one canonical setSetEffort writer (plus
// the legacy toggle adapter), template effort column/warm-up visibility, and
// registry/import/store contracts for the three additive settings.
// =============================================================================
import assert from 'node:assert/strict';
import { test, beforeEach } from 'node:test';
import {
  EFFORT_OPTIONS, EFFORT_MODES, effortCellModel, effortForSet, formatEffort,
  normalizeEffortMode, normalizeEffortRir,
} from '../js/workout/effort.js';
import { buildExerciseCard, buildSetRow } from '../js/templates.js';
import { sanitizeImportedStateDetailed } from '../js/state/import-validate.js';
import { mergeStates } from '../js/state/import-merge.js';
import { createSettingsStore } from '../js/settings/store.js';
import {
  renderableSettings, settingSummary, settingsEntry, settingsForPage, validateSettingValue,
} from '../js/settings/registry.js';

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
globalThis.document = /** @type {any} */ ({
  getElementById: () => makeEl(),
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

const { setWorkoutContext } = await import('../js/workout/context.js');
const { setPerSetRir, setSetEffort } = await import('../js/workout/set-mutations.js');

let state;
let saveCount = 0;
const settings = () => ({ settings: { weightUnit: 'kg', distanceUnit: 'km' } });

beforeEach(() => {
  saveCount = 0;
  state = {
    currentWeek: '1',
    activeProgramId: 'hybrid_engine',
    activeActivationId: 'act_wlc05',
    settings: { sex: 'male', weightUnit: 'kg' },
    weeks: {
      '1': {
        activationId: 'act_wlc05',
        programId: 'hybrid_engine',
        lifts: {
          mon: {
            'Bench Press': [
              { w: '80', r: '5', c: true },
              { w: '85', r: '5', c: false },
            ],
          },
        },
        liftOrder: { mon: ['Bench Press'] },
        liftMeta: { mon: {} },
        dates: { mon: '2026-12-17' },
        runs: {}, notes: {}, gymRpe: {}, bodyStats: {}, gymStats: {},
      },
    },
    bodyWeightLog: [],
  };
  setWorkoutContext(() => state, () => 'mon', () => ['mon'], () => { saveCount += 1; }, noop, noop);
});

test('EFFORT_OPTIONS is the one ordered half-step source for RIR and RPE', () => {
  assert.deepEqual([...EFFORT_MODES], ['off', 'rir', 'rpe']);
  assert.equal(EFFORT_OPTIONS.length, 9);
  assert.deepEqual(EFFORT_OPTIONS.map((option) => option.rir), [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4]);
  assert.deepEqual(EFFORT_OPTIONS.map((option) => option.label), ['0', '½', '1', '1½', '2', '2½', '3', '3½', '4+']);
  assert.deepEqual(EFFORT_OPTIONS.map((option) => option.rpeLabel), ['10', '9½', '9', '8½', '8', '7½', '7', '6½', '6']);
  assert.deepEqual(EFFORT_OPTIONS.map((option) => option.tone), ['danger', 'warning', 'warning', 'neutral', 'neutral', 'neutral', 'neutral', 'neutral', 'neutral']);
  assert.equal(EFFORT_OPTIONS[0].ariaLabel, '0 reps in reserve');
  assert.equal(EFFORT_OPTIONS[3].ariaLabel, '1.5 reps in reserve');
  assert.equal(EFFORT_OPTIONS[8].ariaLabel, '4 or more reps in reserve');
  assert.match(EFFORT_OPTIONS[8].rpeAriaLabel, /RPE 6 or less.*4 or more reps in reserve/i);
  assert.equal(normalizeEffortMode('RPE'), 'rpe');
  assert.equal(normalizeEffortMode('off'), 'off');
  assert.equal(normalizeEffortMode('bogus'), 'rir');
  assert.equal(normalizeEffortMode(undefined), 'rir');
  assert.equal(normalizeEffortMode('off', 'rir'), 'off');
});

test('effortCellModel gives unrated and rated cells exact labels, tones and preserved precision', () => {
  const unrated = effortCellModel({}, 'rir', 1);
  assert.equal(unrated.text, '—');
  assert.equal(unrated.ariaLabel, 'Set 2 effort: not rated. Rate effort');
  assert.equal(unrated.toneClass, 'effort-tone-unrated');
  assert.equal(unrated.rated, false);
  assert.equal(effortCellModel({ failure: true }, 'rir', 0).text, '—', 'failure is not a rating');

  const half = effortCellModel({ rir: 1.5, rpe: 8.5 }, 'rir', 0);
  assert.equal(half.text, '1½');
  assert.equal(half.ariaLabel, 'Set 1 effort: 1.5 reps in reserve. Edit effort');
  assert.equal(half.toneClass, 'effort-tone-neutral');
  assert.equal(half.rirAttr, '1.5');

  assert.equal(effortCellModel({ rir: 1 }, 'rir').toneClass, 'effort-tone-warning');
  assert.equal(effortCellModel({ rir: 0.5 }, 'rir').toneClass, 'effort-tone-warning');
  assert.equal(effortCellModel({ rir: 0 }, 'rir').toneClass, 'effort-tone-danger');
  assert.equal(effortCellModel({ rir: 4 }, 'rir').text, '4+');
  assert.equal(effortCellModel({ rir: 4 }, 'rir').ariaLabel, 'Set 1 effort: 4 or more reps in reserve. Edit effort');
  assert.equal(effortCellModel({ rir: 2 }, 'rir').toneClass, 'effort-tone-neutral');

  const rpe = effortCellModel({ rpe: 8 }, 'rpe', 2);
  assert.equal(rpe.text, '8');
  assert.equal(rpe.ariaLabel, 'Set 3 effort: RPE 8 — 2 reps in reserve. Edit effort');
  assert.equal(effortCellModel({ rir: 4 }, 'rpe').text, '6');
  assert.match(effortCellModel({ rir: 4 }, 'rpe').ariaLabel, /RPE 6 or less/);

  const preciseRir = effortCellModel({ rir: 1.25 }, 'rir');
  assert.equal(preciseRir.text, '1.25');
  assert.equal(preciseRir.ariaLabel, 'Set 1 effort: RIR 1.25. Edit effort');
  const preciseRpe = effortCellModel({ rpe: 5.8 }, 'rpe');
  assert.equal(preciseRpe.text, '5.8');
  assert.equal(preciseRpe.ariaLabel, 'Set 1 effort: RPE 5.8. Edit effort');
  assert.equal(effortCellModel({ rpe: 8 }, 'rir').text, '2', 'RPE-only legacy maps into RIR mode');
});

test('set rows render the inline effort column only when effort tracking is On', () => {
  const off = buildSetRow({ w: '80', r: '5' }, 0, 'Bench Press', null, 'kg', 'Bench Press', 82, null, null, null, null, null, null, { mode: 'off' });
  assert.doesNotMatch(off, /set-effort-btn/);
  assert.doesNotMatch(off, /set-row--has-effort/);
  const offCard = buildExerciseCard({
    displaySafeName: 'Bench Press', safeLiftName: 'Bench Press', isCompleted: false,
    diagnostic: {}, blueprintLabel: 'Target: 3 × 5', historicalLineText: '', setsMarkup: off,
    focus: null, effortMode: 'off',
  });
  assert.doesNotMatch(offCard, /srh-lbl--effort/);
  assert.match(offCard, />Weight<\/span>[\s\S]*>Reps<\/span>[\s\S]*>Done<\/span>/);

  const rir = buildSetRow({ w: '', r: '' }, 1, 'Bench Press', null, 'kg', 'Bench Press', 82, null, null, null, null, null, null, { mode: 'rir', rateWarmupEffort: false });
  assert.match(rir, /set-row--has-effort/);
  assert.match(rir, /class="set-effort-btn effort-tone-unrated"/);
  assert.match(rir, /data-action="open-effort-picker"/);
  assert.match(rir, /data-sidx="1"/);
  assert.match(rir, /aria-label="Set 2 effort: not rated\. Rate effort"/);
  assert.match(rir, />—<\/button>/);

  const rirCard = buildExerciseCard({
    displaySafeName: 'Bench Press', safeLiftName: 'Bench Press', isCompleted: false,
    diagnostic: {}, blueprintLabel: 'Target: 3 × 5', historicalLineText: '', setsMarkup: rir,
    focus: null, effortMode: 'rir',
  });
  assert.match(rirCard, /set-rows-head--has-effort/);
  assert.match(rirCard, /<span class="srh-lbl srh-lbl--effort">RIR<\/span>/);

  const rpe = buildSetRow({ w: '80', r: '5', c: true, rir: 2, rpe: 8 }, 0, 'Bench Press', null, 'kg', 'Bench Press', 82, null, null, null, null, null, null, { mode: 'rpe', rateWarmupEffort: false });
  assert.match(rpe, />8<\/button>/);
  assert.match(rpe, /aria-label="Set 1 effort: RPE 8 — 2 reps in reserve\. Edit effort"/);
  assert.match(rpe, /effort-tone-neutral/);
  const rpeCard = buildExerciseCard({
    displaySafeName: 'Bench Press', safeLiftName: 'Bench Press', isCompleted: true,
    diagnostic: {}, blueprintLabel: 'Done', historicalLineText: '', setsMarkup: rpe,
    focus: null, effortMode: 'rpe',
  });
  assert.match(rpeCard, /<span class="srh-lbl srh-lbl--effort">RPE<\/span>/);
});

test('warm-up rows hide the effort cell unless Rate warm-up sets is On, keeping the grid slot', () => {
  const warm = { w: '40', r: '8', type: 'W', c: true, rir: 2, rpe: 8 };
  const hidden = buildSetRow(warm, 0, 'Bench Press', null, 'kg', 'Bench Press', 82, null, null, null, null, null, null, { mode: 'rir', rateWarmupEffort: false });
  assert.doesNotMatch(hidden, /set-effort-btn/);
  assert.match(hidden, /set-entry--effort-empty/);
  assert.match(hidden, /set-row--has-effort/);
  const shown = buildSetRow(warm, 0, 'Bench Press', null, 'kg', 'Bench Press', 82, null, null, null, null, null, null, { mode: 'rir', rateWarmupEffort: true });
  assert.match(shown, /set-effort-btn/);
  assert.match(shown, />2<\/button>/);
  assert.doesNotMatch(shown, /set-entry--effort-empty/);
  // Historical stored rating is never deleted by hiding the cell.
  assert.equal(warm.rir, 2);
  assert.equal(effortForSet(warm).rated, true);
});

test('setSetEffort is the canonical idempotent writer and clear is distinct from RIR 0', async () => {
  const sets = state.weeks['1'].lifts.mon['Bench Press'];
  const first = await setSetEffort('Bench Press', 1, '1.5');
  assert.deepEqual(first, { ok: true, rir: 1.5, rpe: 8.5, cleared: false, changed: true });
  assert.equal(sets[1].rir, 1.5);
  assert.equal(sets[1].rpe, 8.5);
  assert.equal(saveCount, 1);
  assert.equal(sets[1].c, false, 'writing effort never completes a set');
  assert.equal((await setSetEffort('Bench Press', 1, 1.5)).changed, false, 'choosing the same value is idempotent');
  assert.equal(saveCount, 1);
  assert.equal((await setSetEffort('Bench Press', 1, 0)).rir, 0, 'RIR 0 is a real hard rating');
  assert.equal(effortForSet(sets[1]).rated, true);
  const cleared = await setSetEffort('Bench Press', 1, null);
  assert.deepEqual(cleared, { ok: true, rir: null, rpe: null, cleared: true, changed: true });
  assert.equal(sets[1].rir, null);
  assert.equal(sets[1].rpe, null);
  assert.equal(effortForSet(sets[1]).rated, false);
  const before = JSON.stringify(sets[1]);
  const saves = saveCount;
  for (const bad of [8, 4.5, -0.5, 'abc', [2], NaN]) {
    assert.deepEqual(await setSetEffort('Bench Press', 1, bad), { ok: false, reason: 'invalid' });
  }
  assert.equal(JSON.stringify(sets[1]), before, 'an invalid effort never corrupts state');
  assert.equal(saveCount, saves);
  assert.deepEqual(await setSetEffort('Missing Lift', 0, 2), { ok: false, reason: 'missing' });
});

test('clearing an already-unrated set is a true no-op (no fields or saves added)', async () => {
  const sets = state.weeks['1'].lifts.mon['Bench Press'];
  const before = JSON.stringify(sets[1]);
  const saves = saveCount;
  assert.deepEqual(await setSetEffort('Bench Press', 1, null), {
    ok: true, rir: null, rpe: null, cleared: true, changed: false,
  });
  assert.equal(JSON.stringify(sets[1]), before);
  assert.equal(saveCount, saves);
});

test('a failed effort write rolls back exact fields and permits a retry without touching another set', async () => {
  const sets = state.weeks['1'].lifts.mon['Bench Press'];
  const firstBefore = JSON.stringify(sets[0]);
  // Absent effort fields are restored as absent (not null) on failure.
  assert.equal('rir' in sets[1], false);
  let failMode = 'false';
  let capturedOptions = null;
  setWorkoutContext(() => state, () => 'mon', () => ['mon'], async (suppress, options) => {
    assert.equal(suppress, true);
    capturedOptions = options;
    if (failMode === 'throw') throw new Error('quota');
    return failMode !== 'false';
  }, noop, noop);
  assert.deepEqual(await setSetEffort('Bench Press', 1, 2), { ok: false, reason: 'storage' });
  assert.deepEqual(capturedOptions, { requireLocal: true, notifyFailure: false });
  assert.equal('rir' in sets[1], false);
  assert.equal('rpe' in sets[1], false);
  assert.equal(JSON.stringify(sets[0]), firstBefore, 'another set was altered');

  // Existing rating is restored exactly on a thrown write failure.
  sets[1].rir = 1;
  sets[1].rpe = 9;
  failMode = 'throw';
  assert.deepEqual(await setSetEffort('Bench Press', 1, 2), { ok: false, reason: 'storage' });
  assert.deepEqual({ rir: sets[1].rir, rpe: sets[1].rpe }, { rir: 1, rpe: 9 });
  assert.equal(sets[1].c, false, 'a failed write never completes the set');
  assert.equal(JSON.stringify(sets[0]), firstBefore);

  // A failed clear preserves the rating too.
  failMode = 'false';
  assert.deepEqual(await setSetEffort('Bench Press', 1, null), { ok: false, reason: 'storage' });
  assert.deepEqual({ rir: sets[1].rir, rpe: sets[1].rpe }, { rir: 1, rpe: 9 });

  failMode = 'ok';
  assert.deepEqual(await setSetEffort('Bench Press', 1, 2), {
    ok: true, rir: 2, rpe: 8, cleared: false, changed: true,
  });
  assert.deepEqual({ rir: sets[1].rir, rpe: sets[1].rpe }, { rir: 2, rpe: 8 });
  assert.equal(JSON.stringify(sets[0]), firstBefore);
});

test('a failed failure-flag write rolls back and reports false', async () => {
  const sets = state.weeks['1'].lifts.mon['Bench Press'];
  const { toggleSetFailure } = await import('../js/workout/set-mutations.js');
  setWorkoutContext(() => state, () => 'mon', () => ['mon'], async () => false, noop, noop);
  assert.equal(await toggleSetFailure('Bench Press', 1), false);
  assert.equal('failure' in sets[1], false);
  setWorkoutContext(() => state, () => 'mon', () => ['mon'], async () => true, noop, noop);
  assert.equal(await toggleSetFailure('Bench Press', 1), true);
  assert.equal(sets[1].failure, true);
  assert.equal(await toggleSetFailure('Bench Press', 1), true);
  assert.equal('failure' in sets[1], false);
});

test('legacy setPerSetRir adapter toggles the active value and maps RPE-only rows', async () => {
  const sets = state.weeks['1'].lifts.mon['Bench Press'];
  await setPerSetRir('Bench Press', 1, 1.5);
  assert.equal(sets[1].rir, 1.5);
  assert.equal(sets[1].rpe, 8.5);
  await setPerSetRir('Bench Press', 1, 1.5);
  assert.equal(sets[1].rir, null);
  assert.equal(sets[1].rpe, null);
  // Legacy row stores only rpe: 8; tapping the already-effective RIR 2 clears.
  sets[1] = { w: '85', r: '5', c: true, rpe: 8 };
  await setPerSetRir('Bench Press', 1, 2);
  assert.equal(sets[1].rir, null);
  assert.equal(sets[1].rpe, null);
  // Unrepresentable tap is a no-op and preserves a real rating.
  await setSetEffort('Bench Press', 1, 2);
  await setPerSetRir('Bench Press', 1, 9);
  assert.equal(sets[1].rir, 2);
  assert.equal(normalizeEffortRir('2'), 2);
  assert.equal(formatEffort(sets[1], { scale: 'rpe' }), 'RPE 8');
});

test('Workout logging settings are registered with safe defaults, validation and summaries', () => {
  const entries = [
    ['effortTrackingMode', 'rir', ['off', 'rir', 'rpe']],
    ['rateWarmupEffort', false, null],
  ];
  const pageKeys = settingsForPage('training.workout').map((entry) => entry.key);
  for (const [key, defaultValue, choices] of entries) {
    const entry = settingsEntry(key);
    assert.ok(entry, `${key} missing from registry`);
    assert.equal(entry.default, defaultValue);
    assert.equal(entry.page, 'training.workout');
    assert.ok(renderableSettings().includes(entry));
    assert.ok(pageKeys.includes(key));
    if (choices) assert.deepEqual([...entry.choices], choices);
  }
  // Rating an incomplete working set now always completes it; the old opt-in
  // key is kept only for backup/store compatibility and never rendered.
  const legacyComplete = settingsEntry('completeSetOnEffort');
  assert.ok(legacyComplete, 'completeSetOnEffort must stay registered for backup compatibility');
  assert.equal(legacyComplete.default, true);
  assert.equal(legacyComplete.deprecated, true);
  assert.equal(renderableSettings().includes(legacyComplete), false);
  assert.equal(pageKeys.includes('completeSetOnEffort'), false);
  assert.equal(validateSettingValue(settingsEntry('effortTrackingMode'), 'rir').ok, true);
  assert.equal(validateSettingValue(settingsEntry('effortTrackingMode'), 'bogus').ok, false);
  assert.equal(validateSettingValue(settingsEntry('rateWarmupEffort'), 'yes').ok, false);
  assert.equal(validateSettingValue(settingsEntry('completeSetOnEffort'), 1).ok, false);
  assert.equal(settingSummary(settingsEntry('effortTrackingMode'), { settings: { effortTrackingMode: 'rpe', rateWarmupEffort: true, completeSetOnEffort: true } }), 'RPE');
  assert.equal(settingSummary(settingsEntry('rateWarmupEffort'), { settings: { rateWarmupEffort: true } }), 'On');
  assert.equal(settingSummary(settingsEntry('completeSetOnEffort'), { settings: { completeSetOnEffort: true } }), 'On');
  assert.equal(settingSummary(settingsEntry('completeSetOnEffort'), { settings: {} }), 'On');
});

test('settings store persists, validates, exports and resets the logging defaults', () => {
  const target = { settings: { effortTrackingMode: 'off', rateWarmupEffort: false, completeSetOnEffort: false } };
  let saves = 0;
  const store = createSettingsStore({ getState: () => target, save: () => { saves += 1; }, windowRef: null });
  assert.equal(store.get('effortTrackingMode'), 'off');
  store.set('effortTrackingMode', 'rpe');
  store.set('rateWarmupEffort', true);
  store.set('completeSetOnEffort', true);
  assert.equal(target.settings.effortTrackingMode, 'rpe');
  assert.equal(store.get('rateWarmupEffort'), true);
  assert.equal(store.get('completeSetOnEffort'), true);
  assert.equal(saves, 3);
  assert.throws(() => store.set('effortTrackingMode', 'always'), /effortTrackingMode/);
  assert.equal(target.settings.effortTrackingMode, 'rpe');
  // A legacy/missing key reads the product default without rewriting state.
  delete target.settings.effortTrackingMode;
  assert.equal(store.get('effortTrackingMode'), 'rir');
  target.settings.effortTrackingMode = 'off';
  // Cross-tab sync applies compatible values only.
  const changed = store.syncFromRaw(JSON.stringify({ settings: { effortTrackingMode: 'rir', completeSetOnEffort: 'bad' } }));
  assert.deepEqual(changed, ['effortTrackingMode']);
  assert.equal(target.settings.effortTrackingMode, 'rir');
  assert.equal(target.settings.completeSetOnEffort, true, 'an invalid legacy rating flag is ignored, leaving the prior value');
  // Reset restores defaults and Undo restores the prior values.
  store.set('effortTrackingMode', 'rpe');
  const reset = store.resetPage('training.workout');
  assert.ok(reset.changed.includes('effortTrackingMode'));
  assert.equal(target.settings.effortTrackingMode, 'rir');
  assert.equal(target.settings.rateWarmupEffort, false);
  store.restore(reset.before);
  assert.equal(target.settings.effortTrackingMode, 'rpe');
  assert.equal(target.settings.rateWarmupEffort, true);
});

test('backup sanitization keeps valid logging prefs, defaults legacy omission and repairs invalid values', () => {
  const clean = { currentWeek: '1', weeks: {}, settings: { sex: 'male', effortTrackingMode: 'rpe', rateWarmupEffort: true, completeSetOnEffort: true } };
  const valid = sanitizeImportedStateDetailed(clean);
  assert.equal(valid.state.settings.effortTrackingMode, 'rpe');
  assert.equal(valid.state.settings.rateWarmupEffort, true);
  assert.equal(valid.state.settings.completeSetOnEffort, true);
  assert.equal(valid.dropped.length, 0);

  const legacy = sanitizeImportedStateDetailed({ currentWeek: '1', weeks: {}, settings: { sex: 'male' } });
  assert.equal('effortTrackingMode' in legacy.state.settings, false);
  assert.equal('rateWarmupEffort' in legacy.state.settings, false);
  assert.equal('completeSetOnEffort' in legacy.state.settings, false);
  assert.equal(legacy.dropped.length, 0);

  const hostile = sanitizeImportedStateDetailed({
    currentWeek: '1', weeks: {},
    settings: { sex: 'male', effortTrackingMode: 'ultra', rateWarmupEffort: 'yes', completeSetOnEffort: 1 },
  });
  assert.equal(hostile.state.settings.effortTrackingMode, undefined);
  assert.equal(hostile.state.settings.rateWarmupEffort, undefined);
  assert.equal(hostile.state.settings.completeSetOnEffort, undefined);
  assert.deepEqual(hostile.dropped.map((entry) => entry.id).sort(), ['completeSetOnEffort', 'effortTrackingMode', 'rateWarmupEffort']);
});

test('backup merge preserves WLC-05 logging prefs and keeps explicit local choices', () => {
  const base = { currentWeek: '1', weeks: {}, settings: { sex: 'male' } };
  const added = mergeStates(base, {
    currentWeek: '1', weeks: {},
    settings: { effortTrackingMode: 'rpe', rateWarmupEffort: true, completeSetOnEffort: true },
  });
  assert.equal(added.state.settings.effortTrackingMode, 'rpe');
  assert.equal(added.state.settings.rateWarmupEffort, true);
  assert.equal(added.state.settings.completeSetOnEffort, true);
  const localWins = mergeStates(
    { currentWeek: '1', weeks: {}, settings: { sex: 'male', effortTrackingMode: 'off', rateWarmupEffort: false, completeSetOnEffort: false } },
    { currentWeek: '1', weeks: {}, settings: { effortTrackingMode: 'rpe', rateWarmupEffort: true, completeSetOnEffort: true } },
  );
  assert.equal(localWins.state.settings.effortTrackingMode, 'off');
  assert.equal(localWins.state.settings.rateWarmupEffort, false);
  assert.equal(localWins.state.settings.completeSetOnEffort, false);
  // A legacy merge leaves the keys absent so registry defaults apply.
  const legacy = mergeStates(base, { currentWeek: '1', weeks: {}, settings: {} });
  assert.equal('effortTrackingMode' in legacy.state.settings, false);
  assert.equal('rateWarmupEffort' in legacy.state.settings, false);
});
