// =============================================================================
// 0.41.1 — logger multi-select picker, card enhancement and previous-tap markup
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { buildSetRow, buildExerciseCard, buildEmptyWorkoutCard } from '../js/templates.js';
import { setWorkoutContext, setWorkoutRenderer, setExerciseFocuser } from '../js/workout/context.js';

function state() {
  return {
    currentWeek: '1', activeProgramId: null, activeActivationId: null,
    settings: { sex: 'male', weightUnit: 'kg', distanceUnit: 'km', effortTrackingMode: 'off', favoriteExercises: {} },
    weeks: { '1': { lifts: { tue: {} }, liftOrder: { tue: [] }, liftMeta: { tue: {} }, runs: {}, notes: {}, gymRpe: {}, bodyWeight: {}, gymStats: {} } },
    customExercises: [], exercisePrefs: {}, exerciseStats: {},
    notifications: {}, timers: {},
  };
}

function installPickerDom() {
  const dom = new JSDOM(`<!doctype html><html><body>
    <div id="addExerciseModal" class="modal-overlay">
      <div class="modal-sheet">
        <span class="el-title">Add Exercise</span>
        <input id="elSearchInput" value="">
        <select id="elCategoryFilter"><option value=""></option></select>
        <select id="elEquipmentFilter"><option value=""></option></select>
        <select id="elMuscleFilter"><option value=""></option></select>
        <button id="elMultiToggle" data-action="toggle-multi-select" aria-pressed="false">Select multiple</button>
        <p id="elResultSummary"></p>
        <div id="elSelectionTray" hidden>
          <span data-el-selection-count>0</span>
          <button data-action="el-clear-selection">Clear</button>
          <ol data-el-selection-list></ol>
          <button id="elAddSelectedBtn" disabled>Add exercises</button>
        </div>
        <div id="elList"></div>
        <input id="customExerciseTextInput"><button id="elCustomAddBtn">Add</button>
      </div>
    </div>
    <div id="toast"></div>
  </body></html>`, { url: 'https://openhybrid.test/' });
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.Element = dom.window.Element;
  globalThis.HTMLElement = dom.window.HTMLElement;
  globalThis.HTMLInputElement = dom.window.HTMLInputElement;
  globalThis.HTMLSelectElement = dom.window.HTMLSelectElement;
  globalThis.HTMLTextAreaElement = dom.window.HTMLTextAreaElement;
  globalThis.CustomEvent = dom.window.CustomEvent;
  globalThis.Event = dom.window.Event;
  globalThis.requestAnimationFrame = (fn) => { fn(); return 1; };
  dom.window.scrollTo = () => {};
  return dom;
}

function cleanDom() {
  delete globalThis.window; delete globalThis.document; delete globalThis.Element;
  delete globalThis.HTMLElement; delete globalThis.HTMLInputElement; delete globalThis.HTMLSelectElement;
  delete globalThis.HTMLTextAreaElement; delete globalThis.CustomEvent; delete globalThis.Event;
  delete globalThis.requestAnimationFrame;
}

test('multi-select picker stages, reorders, removes and adds chosen exercises once in one save', async () => {
  installPickerDom();
  try {
    const picker = await import('../js/workout/exercise-picker.js');
    const appState = state();
    let saves = 0;
    let focusCalls = 0;
    let rerenders = 0;
    setWorkoutContext(() => appState, () => 'tue', () => ['mon', 'tue'], () => { saves += 1; return true; }, () => {});
    setExerciseFocuser(() => { focusCalls += 1; });
    setWorkoutRenderer(() => { rerenders += 1; });

    picker.renderExerciseLibraryList('');
    const toggle = document.getElementById('elMultiToggle');
    toggle.focus();
    picker.togglePickerMultiSelect();
    assert.equal(toggle.getAttribute('aria-pressed'), 'true');
    assert.equal(toggle.textContent, 'Done selecting');
    assert.equal(document.getElementById('elSelectionTray').hidden, false);

    // Clicking a chip stages it and keeps keyboard focus on the matching chip.
    const chip = document.querySelector('#elList [data-action="el-pick"][data-exname="Barbell Bench Press"]');
    assert.ok(chip, 'catalogue chip rendered');
    chip.focus();
    picker.pickExerciseFromLibrary('Barbell Bench Press');
    const focusedChip = document.activeElement;
    assert.equal(focusedChip?.getAttribute('data-exname'), 'Barbell Bench Press', 'focus returns to the same chip after list repaint');
    assert.equal(focusedChip?.getAttribute('aria-pressed'), 'true');
    picker.pickExerciseFromLibrary('Dumbbell Bench Press');
    assert.equal(document.querySelector('[data-el-selection-count]').textContent, '2');
    assert.equal(document.getElementById('elAddSelectedBtn').textContent, 'Add 2 exercises');
    assert.equal(document.getElementById('elAddSelectedBtn').disabled, false);
    const selectedNames = [...document.querySelectorAll('[data-el-selection-list] .el-selection-name')].map((el) => el.textContent);
    assert.deepEqual(selectedNames, ['Barbell Bench Press', 'Dumbbell Bench Press']);

    // Reorder moves the staged item and its saved order.
    const row2 = [...document.querySelectorAll('.el-selection-row')][1];
    const uid = row2.getAttribute('data-el-selection-uid');
    picker.movePickerSelection(uid, 'up');
    assert.deepEqual([...document.querySelectorAll('[data-el-selection-list] .el-selection-name')].map((el) => el.textContent), ['Dumbbell Bench Press', 'Barbell Bench Press']);
    picker.movePickerSelection(uid, 'down');
    assert.deepEqual([...document.querySelectorAll('[data-el-selection-list] .el-selection-name')].map((el) => el.textContent), ['Barbell Bench Press', 'Dumbbell Bench Press']);

    // Removing one updates the tray count and button label.
    const removeId = [...document.querySelectorAll('.el-selection-row')][1].getAttribute('data-el-selection-uid');
    picker.removePickerSelection(removeId);
    assert.equal(document.querySelector('[data-el-selection-count]').textContent, '1');
    assert.equal(document.getElementById('elAddSelectedBtn').textContent, 'Add 1 exercise');
    picker.selectExerciseForMulti('Dumbbell Bench Press');
    assert.equal(document.getElementById('elAddSelectedBtn').textContent, 'Add 2 exercises');

    const ok = await picker.confirmAddSelectedExercises();
    assert.equal(ok, true);
    assert.equal(saves, 1, 'all chosen exercises saved atomically once');
    const lifts = appState.weeks['1'].lifts.tue;
    assert.deepEqual(Object.keys(lifts), ['Barbell Bench Press', 'Dumbbell Bench Press']);
    assert.deepEqual(appState.weeks['1'].liftOrder.tue, ['Barbell Bench Press', 'Dumbbell Bench Press']);
    assert.equal(lifts['Barbell Bench Press'][0].r, '10');
    assert.equal(lifts['Barbell Bench Press'][0].c, false);
    assert.equal(rerenders, 1);
    assert.equal(focusCalls, 1);
    assert.equal(document.getElementById('elSelectionTray').hidden, true);
    picker.clearPickerSelection();
  } finally {
    cleanDom();
  }
});

test('card markup shows working volume, previous volume, progress bar and previous-tap fill attributes', () => {
  const rowHtml = buildSetRow(
    { w: '', r: '', c: false }, 0, 'Back Squat', null,
    'kg', 'Back Squat', 80, 10, 10, { w: '85', r: '8' },
  );
  assert.match(rowHtml, /data-prev-fill-kg="85"/);
  assert.match(rowHtml, /data-prev-fill-r="8"/);
  assert.match(rowHtml, /data-prev-fill-load-mode="weighted"/);
  assert.match(rowHtml, /Tap to use this previous set/);

  const cardHtml = buildExerciseCard({
    displaySafeName: 'Back Squat', safeLiftName: 'Back Squat',
    isCompleted: false, diagnostic: { isStalled: false, suggestedWeight: '', progression: null },
    blueprintLabel: 'Target: 3 × 5', setsMarkup: '<div></div>',
    progress: { done: 1, total: 3, warmupsDone: 0, warmupTotal: 0 },
    weightUnit: 'kg', focus: null,
    volumeSummary: '1,250 kg volume',
  });
  assert.match(cardHtml, /data-ex-volume>1,250 kg volume/);
  assert.match(cardHtml, /data-ex-progress-fill style="width:33%"/);

  const empty = buildEmptyWorkoutCard();
  assert.match(empty, /No strength exercises planned/);
  assert.match(empty, /data-action="open-add-exercise"/);
  assert.match(empty, /data-action="start-empty-workout"/);
  assert.doesNotMatch(empty, /^.*card-dark text-xs-muted/);
});

test('stored structured segments render their logged w/r values so reopening does not erase them', () => {
  const html = buildSetRow(
    {
      class: 'drop', shape: 'reps', loadMode: 'weighted', c: true, basis: 'standard',
      targetSegments: [{ kind: 'drop', reps: { kind: 'fixed', reps: 10 } }, { kind: 'drop', reps: { kind: 'fixed', reps: 8 } }],
      segments: [
        { kind: 'drop', w: '20', r: '10', c: true },
        { kind: 'drop', w: '15', r: '8', c: true },
      ],
    },
    0, 'Dumbbell One Arm Lunge', null, 'kg', 'Dumbbell One Arm Lunge', 80, 10, null, null,
  );
  const segmentBlock = html.slice(html.indexOf('set-segments-block'));
  const weights = [...segmentBlock.matchAll(/class="input-seg-weight-node"[^>]*value="([^"]*)"/g)].map((m) => m[1]);
  const reps = [...segmentBlock.matchAll(/class="input-seg-value-node"[^>]*value="([^"]*)"/g)].map((m) => m[1]);
  assert.deepEqual(weights, ['20', '15']);
  assert.deepEqual(reps, ['10', '8']);
});
