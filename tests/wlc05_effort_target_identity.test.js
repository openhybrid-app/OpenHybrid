// =============================================================================
// WLC-05 — effort picker target identity and active-workout day resolution.
//
// The picker runs asynchronously against persisted state. These tests pin:
//  - the picker and canonical set mutations resolve the same active workout day
//    in an active one-off session (sessionDay wins over selected programme day);
//  - a session change, row replacement or row reorder during a pending save
//    never syncs or auto-completes a different row. The saved callback is the
//    only entry into automatic set completion, so it must not fire after the
//    captured target identity goes stale.
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

const dom = new JSDOM(`<!doctype html><html><body>
  <div id="effortPickerBackdrop"></div>
  <div id="effortPicker" class="bottom-sheet" role="dialog" data-modal-root
       data-modal-companion="#effortPickerBackdrop" inert aria-hidden="true">
    <h3 id="effortPickerTitle"></h3>
    <p id="effortPickerSub"></p>
    <div id="effortPickerScale" role="group"></div>
    <p id="effortPickerError" role="alert" hidden></p>
    <button type="button" id="effortPickerFailure" aria-pressed="false"></button>
    <button type="button" id="effortPickerClear" aria-label="Clear rating and leave unrated"></button>
  </div>
</body></html>`, { url: 'http://localhost/' });

globalThis.window = /** @type {any} */ (dom.window);
globalThis.document = /** @type {any} */ (dom.window.document);
globalThis.HTMLElement = dom.window.HTMLElement;
globalThis.HTMLDetailsElement = dom.window.HTMLDetailsElement;
globalThis.localStorage = /** @type {any} */ (dom.window.localStorage);
globalThis.CSS = /** @type {any} */ ({ escape: (value) => String(value) });
dom.window.scrollTo = () => {};

const { setWorkoutContext } = await import('../js/workout/context.js');
const { toggleSetFailure } = await import('../js/workout/set-mutations.js');
const {
  openEffortPicker, pickEffortValue, closeEffortPicker, isEffortPickerOpen,
} = await import('../js/workout/effort-picker.js');

const noop = () => {};

function makeState() {
  return {
    currentWeek: '1',
    activeActivationId: 'act_target',
    settings: {
      sex: 'male', weightUnit: 'kg', effortTrackingMode: 'rir',
      completeSetOnEffort: true,
    },
    weeks: {
      '1': {
        activationId: 'act_target',
        dates: { mon: '2026-12-17' },
        lifts: {
          mon: {
            'Bench Press': [
              { w: '80', r: '5', c: false },
              { w: '85', r: '5', c: false },
            ],
          },
        },
      },
    },
  };
}

function configure(state, selectedDay, saveState) {
  setWorkoutContext(
    () => state,
    () => selectedDay,
    () => ['mon'],
    saveState,
    noop,
    noop,
  );
}

function pendingSave() {
  let release;
  let calls = 0;
  const promise = new Promise((resolve) => { release = resolve; });
  return {
    save: () => { calls += 1; return promise; },
    resolve: (value = true) => { release(value); },
    calls: () => calls,
  };
}

function resetPicker() {
  if (isEffortPickerOpen()) closeEffortPicker({ restoreFocus: false });
}

test('picker and set mutations share the active one-off session day resolution', async () => {
  const state = makeState();
  const selectedDay = 'mon';
  const programmeRow = state.weeks['1'].lifts.mon['Bench Press'][0];
  const sessionDayRow = { w: '70', r: '8', c: false };
  const wrongDayRow = { w: '65', r: '8', c: false };
  state.weeks['session:str_abc'] = {
    sessionId: 'str_abc',
    sessionKind: 'empty',
    sessionDay: 'tue',
    dates: { tue: '2026-12-17' },
    lifts: {
      tue: { 'Bench Press': [sessionDayRow] },
      mon: { 'Bench Press': [wrongDayRow] },
    },
  };
  state.activeStrengthSessionKey = 'session:str_abc';
  let saves = 0;
  configure(state, selectedDay, async () => { saves += 1; return true; });
  let detail = null;
  assert.equal(openEffortPicker('Bench Press', 0, { onSaved: (saved) => { detail = saved; } }), true);
  const result = await pickEffortValue(2);
  assert.deepEqual(result, { ok: true, rir: 2, rpe: 8, cleared: false, changed: true });
  assert.equal(saves, 1);
  assert.equal(sessionDayRow.rir, 2, 'the active one-off session row receives the effort');
  assert.equal(sessionDayRow.rpe, 8);
  assert.equal('rir' in wrongDayRow, false, 'the selected programme day in the session week is untouched');
  assert.equal('rir' in programmeRow, false, 'the programmed week is untouched');
  assert.equal(detail?.row, sessionDayRow);
  assert.equal(detail?.sessionKey, 'session:str_abc:tue');

  // The Failure toggle used by the picker follows the same session day.
  assert.equal(await toggleSetFailure('Bench Press', 0), true);
  assert.equal(sessionDayRow.failure, true);
  assert.equal('failure' in wrongDayRow, false);
  assert.equal('failure' in programmeRow, false);
  assert.equal(await toggleSetFailure('Bench Press', 0), true);
  assert.equal('failure' in sessionDayRow, false);
  assert.equal(await toggleSetFailure('Bench Press', 0), true);
  assert.equal(sessionDayRow.failure, true);
  assert.equal('failure' in wrongDayRow, false);
});

test('a pending effort save does not auto-complete after the active session changes', async () => {
  resetPicker();
  const state = makeState();
  const pending = pendingSave();
  configure(state, 'mon', pending.save);
  const target = state.weeks['1'].lifts.mon['Bench Press'][0];
  let saved = 0;
  assert.equal(openEffortPicker('Bench Press', 0, { onSaved: () => { saved += 1; } }), true);
  const pick = pickEffortValue(2);

  // Switch to another session that also has a lift/set at index 0 while the
  // local write is still pending.
  const otherRow = { w: '60', r: '8', c: false };
  state.weeks['session:str_other'] = {
    sessionId: 'str_other', sessionKind: 'empty', sessionDay: 'mon',
    dates: { mon: '2026-12-17' },
    lifts: { mon: { 'Bench Press': [otherRow] } },
  };
  state.activeStrengthSessionKey = 'session:str_other';
  pending.resolve(true);
  const result = await pick;
  assert.equal(saved, 0, 'the saved callback (automatic completion entry) never fired');
  assert.equal(isEffortPickerOpen(), false, 'the stale picker closes instead of binding to the new session');
  assert.equal(result.stale, 'session');
  assert.equal(target.rir, 2, 'the captured row kept only its own saved rating');
  assert.equal(target.rpe, 8);
  assert.equal(target.c, false, 'nothing completed the captured set');
  assert.deepEqual(otherRow, { w: '60', r: '8', c: false }, 'the new session row is untouched/uncompleted');
  assert.equal(state.weeks['session:str_other'].lifts.mon['Bench Press'][0].c, false);
});

test('a pending effort save does not auto-complete after the row is replaced', async () => {
  resetPicker();
  const state = makeState();
  const pending = pendingSave();
  configure(state, 'mon', pending.save);
  const sets = state.weeks['1'].lifts.mon['Bench Press'];
  const target = sets[0];
  const neighbourBefore = JSON.stringify(sets[1]);
  let saved = 0;
  assert.equal(openEffortPicker('Bench Press', 0, { onSaved: () => { saved += 1; } }), true);
  const pick = pickEffortValue(1.5);

  const replacement = { w: '80', r: '5', c: false };
  sets[0] = replacement;
  pending.resolve(true);
  const result = await pick;
  assert.equal(saved, 0, 'replacing the captured row suppresses the saved callback');
  assert.equal(isEffortPickerOpen(), false);
  assert.equal(result.stale, 'changed');
  assert.equal(target.rir, 1.5, 'only the captured object received the rating');
  assert.equal(target.rpe, 8.5);
  assert.equal(target.c, false);
  assert.equal('rir' in replacement, false, 'the replacement row is untouched');
  assert.equal('rpe' in replacement, false);
  assert.equal(replacement.c, false, 'the replacement row is not auto-completed');
  assert.equal(JSON.stringify(sets[1]), neighbourBefore);
});

test('a pending effort save does not auto-complete after rows are reordered', async () => {
  resetPicker();
  const state = makeState();
  const pending = pendingSave();
  configure(state, 'mon', pending.save);
  const sets = state.weeks['1'].lifts.mon['Bench Press'];
  const target = sets[0];
  const other = sets[1];
  let saved = 0;
  assert.equal(openEffortPicker('Bench Press', 0, { onSaved: () => { saved += 1; } }), true);
  const pick = pickEffortValue(0.5);

  sets.reverse();
  pending.resolve(true);
  const result = await pick;
  assert.equal(saved, 0, 'reordering the captured row suppresses the saved callback');
  assert.equal(isEffortPickerOpen(), false);
  assert.equal(result.stale, 'changed');
  assert.equal(sets[0], other, 'the neighbour moved ahead of the captured row');
  assert.equal(sets[1], target, 'the captured row moved to index 1');
  assert.equal(target.rir, 0.5);
  assert.equal(target.rpe, 9.5);
  assert.equal(target.c, false, 'the captured row is not auto-completed');
  assert.equal('rir' in other, false, 'the row now at index 0 did not receive the rating');
  assert.equal(other.c, false, 'the row now at index 0 is not auto-completed');
});
