// =============================================================================
// M3.3 / M3.8 — set options actions (duplicate/insert/tempo/rest scope), compact
// row templates and previous-side display.
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import { setWorkoutContext } from '../js/workout/context.js';
import {
  duplicateSetRow, insertSetRow, setSetRest, setSetTempo,
} from '../js/workout/set-mutations.js';
import { resolveRestDuration, DEFAULT_REST_TIERS } from '../js/workout/rest-duration.js';
import { buildSetRow } from '../js/templates.js';
import { previousSetCompact, previousSetLabel } from '../js/workout/set-entry.js';
import { setExerciseConvention } from '../js/workout/exercise-config.js';
import { stampCompletedSet } from '../js/exercises/load-model.js';
import { buildExerciseCard } from '../js/templates.js';
import { conventionCardSummary } from '../js/workout/convention-summary.js';

function makeState() {
  return {
    currentWeek: '1',
    activeProgramId: 'hybrid_engine',
    settings: {
      weightUnit: 'kg',
      exercisePrefs: {},
      effortTrackingMode: 'off',
      restTiers: { ...DEFAULT_REST_TIERS },
      restOverrides: {},
    },
    weeks: {
      '1': {
        dates: { mon: '2026-11-16' },
        lifts: { mon: {} },
        liftOrder: { mon: [] },
        liftMeta: { mon: {} },
        notes: { mon: '' },
        runs: {},
        runSessions: {},
      },
    },
    bodyWeightLog: [{ date: '2026-11-16', weight: 80 }],
  };
}

function withContext(state, saveState) {
  const previousDocument = globalThis.document;
  const previousCSS = globalThis.CSS;
  globalThis.document = {
    querySelector: () => null,
    getElementById: () => null,
    addEventListener: () => {},
  };
  globalThis.CSS = { escape: (value) => String(value) };
  setWorkoutContext(() => state, () => 'mon', () => ['mon'], saveState, () => {}, () => {});
  return () => {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
    if (previousCSS === undefined) delete globalThis.CSS;
    else globalThis.CSS = previousCSS;
  };
}

test('duplicateSetRow copies entered work but clears achieved metadata and saves transactionally', async () => {
  const state = makeState();
  let saveOk = true;
  const restore = withContext(state, async () => saveOk);
  try {
    state.weeks['1'].lifts.mon['Bench Press'] = [{
      w: '100', r: '5', c: true, type: 'D', rir: 1, rpe: 9, failure: true,
      isPR: true, prKind: 'e1rm', setupId: 'exs_prev', note: 'paused', tempo: '3-1-2',
      calcVersion: 2, calc: { version: 2 },
    }];
    assert.equal(await duplicateSetRow('Bench Press', 0, 'below'), true);
    let rows = state.weeks['1'].lifts.mon['Bench Press'];
    assert.equal(rows.length, 2);
    assert.deepEqual(rows[1], {
      w: '100', r: '5', type: 'D', note: 'paused', tempo: '3-1-2',
    });
    assert.equal(rows[0].c, true, 'the source row is untouched');

    // Insert above uses the exercise shape (Plank defaults to time).
    assert.equal(await insertSetRow('Bench Press', 0, 'above'), true);
    rows = state.weeks['1'].lifts.mon['Bench Press'];
    assert.equal(rows.length, 3);
    assert.deepEqual(rows[0], { w: '', r: '', c: false });

    // A failed write rolls the row list back to its exact pre-action shape.
    const beforeFailed = JSON.stringify(state.weeks['1'].lifts.mon['Bench Press']);
    saveOk = false;
    assert.equal(await duplicateSetRow('Bench Press', 0, 'below'), false);
    assert.equal(await insertSetRow('Bench Press', 0, 'below'), false);
    assert.equal(JSON.stringify(state.weeks['1'].lifts.mon['Bench Press']), beforeFailed,
      'failed persistence leaves no duplicated or inserted row in memory');
  } finally {
    restore();
  }
});

test('duplicateSetRow preserves side values without copying side or parent completion', async () => {
  const state = makeState();
  const restore = withContext(state, async () => true);
  try {
    const completed = stampCompletedSet({
      w: '', r: '', c: true, loadModel: { sideLogging: 'independent' },
      sides: { left: { w: '20', r: '10', c: true, rir: 2 }, right: { w: '20', r: '10', c: true } },
    }, 'Bulgarian Split Squat', state);
    state.weeks['1'].lifts.mon['Bulgarian Split Squat'] = [completed];
    assert.equal(await duplicateSetRow('Bulgarian Split Squat', 0, 'above'), true);
    const clone = state.weeks['1'].lifts.mon['Bulgarian Split Squat'][0];
    assert.equal(clone.c, undefined);
    assert.equal(clone.calcVersion, undefined);
    assert.equal(clone.sides.left.r, '10');
    assert.equal(clone.sides.left.c, undefined);
    assert.equal(clone.sides.left.rir, undefined);
    assert.equal(clone.sides.right.c, undefined);
  } finally {
    restore();
  }
});

test('tempo accepts eccentric-pause-concentric digits only and clears when blank', async () => {
  const state = makeState();
  const restore = withContext(state, async () => true);
  try {
    state.weeks['1'].lifts.mon.Squat = [{ w: '100', r: '5', c: false }];
    assert.equal(setSetTempo('Squat', 0, '3-1-2'), true);
    assert.equal(state.weeks['1'].lifts.mon.Squat[0].tempo, '3-1-2');
    assert.equal(setSetTempo('Squat', 0, 'fast'), false);
    assert.equal(setSetTempo('Squat', 0, '3-1'), false);
    assert.equal(state.weeks['1'].lifts.mon.Squat[0].tempo, '3-1-2', 'invalid input never overwrites');
    assert.equal(setSetTempo('Squat', 0, '  '), true);
    assert.equal('tempo' in state.weeks['1'].lifts.mon.Squat[0], false);
    assert.equal(setSetTempo('Squat', 9, '3-1-2'), false);
  } finally {
    restore();
  }
});

test('rest precedence is one owner and the sheet control remembers a per-exercise override', () => {
  const state = makeState();
  const restore = withContext(state, async () => true);
  try {
    state.weeks['1'].lifts.mon.Squat = [
      { w: '100', r: '5', c: true, restSec: 240 },
      { w: '100', r: '5', c: true },
    ];
    // per-set > warm-up > AMRAP > plan > remembered override > movement tier
    assert.equal(resolveRestDuration({ liftName: 'Squat', setRestSec: 240, setType: 'W', planRestSec: 120, restOverrides: { Squat: 60 } }), 240);
    assert.equal(resolveRestDuration({ liftName: 'Squat', setType: 'W', planRestSec: 120, restOverrides: { Squat: 60 } }), 45);
    assert.equal(resolveRestDuration({ liftName: 'Squat', setType: 'F', planRestSec: 120, restOverrides: { Squat: 60 } }), 120);
    assert.equal(resolveRestDuration({ liftName: 'Squat', planRestSec: 120, restOverrides: { Squat: 60 } }), 120);
    assert.equal(resolveRestDuration({ liftName: 'Squat', restOverrides: { Squat: 60 } }), 60);
    assert.equal(resolveRestDuration({ liftName: 'Squat', restOverrides: { Squat: 0 } }), 0);
    assert.equal(resolveRestDuration({ liftName: 'Squat' }), DEFAULT_REST_TIERS.compound);

    // Setting rest in set options stores the exercise override and clears this
    // row's legacy per-set rest; another row's stored rest still wins.
    setSetRest('Squat', 0, 150);
    assert.equal(state.settings.restOverrides.Squat, 150);
    assert.equal('restSec' in state.weeks['1'].lifts.mon.Squat[0], false);
    assert.equal(state.weeks['1'].lifts.mon.Squat[1].restSec, undefined);
    assert.equal(resolveRestDuration({ liftName: 'Squat', restOverrides: state.settings.restOverrides }), 150);

    setSetRest('Squat', 1, null);
    assert.equal('Squat' in state.settings.restOverrides, false);
  } finally {
    restore();
  }
});

test('compact row templates render independent L/R inputs, checkbox, effort and convention labels', () => {
  const state = makeState();
  setExerciseConvention(state, 'Bulgarian Split Squat', {
    laterality: 'unilateral', sideStructure: 'paired', repEntry: 'per-side',
    sideLogging: 'independent', implementsMovedPerRep: 2, weightEntry: 'per-implement', sideUnit: 'leg',
  });
  const set = stampCompletedSet({
    w: '', r: '', c: false, loadModel: { sideLogging: 'independent' },
    sides: { left: { w: '20', r: '10', c: true }, right: { w: '20', r: '10', c: false } },
  }, 'Bulgarian Split Squat', state);
  const html = buildSetRow(set, 0, 'Bulgarian Split Squat', null, 'kg', 'Bulgarian Split Squat', 80, null, null, null, null, null, null, {
    state, mode: 'rir',
  });
  assert.match(html, /class="cockpit-set-row [^"]*is-independent-sides/);
  assert.match(html, /data-side-logging="independent"/);
  assert.match(html, /data-independent-sides/);
  assert.match(html, /data-side-row="left"[^>]*>[\s\S]*?L[\s\S]*?Left kg each for set 1/);
  assert.match(html, /data-side-row="right"/);
  assert.match(html, /class="side-check" data-action="toggle-side-check" data-side="left" aria-label="Left side of set 1 complete" checked/);
  assert.match(html, /class="side-check" data-action="toggle-side-check" data-side="right" aria-label="Right side of set 1 complete" >/);
  assert.match(html, /input-side-weight-node" data-side="left"[^>]*data-display-value="20"[^>]*value="20"/);
  assert.match(html, /input-side-value-node" data-side="left"[^>]*value="10"/);
  assert.match(html, /open-effort-picker" data-liftname="Bulgarian Split Squat" data-sidx="0" data-side="left"/);
  assert.doesNotMatch(html, /class="input-weight-node"/, 'paired top-level weight input is replaced by side rows');
  assert.match(html, /gym-check-container gym-check-container--swipe-only/);
  assert.match(html, /set-row-delete-action" data-action="remove-set"/);

  // Paired default stays one compact row, with convention-aware aria labels.
  const stateCombined = makeState();
  setExerciseConvention(stateCombined, 'Dumbbell Bench Press', {
    implementsMovedPerRep: 2, weightEntry: 'combined', laterality: 'bilateral',
  });
  const paired = buildSetRow({ w: '40', r: '10', c: false }, 0, 'Dumbbell Bench Press', null, 'kg', 'Dumbbell Bench Press', null, null, null, null, null, null, null, {
    state: stateCombined, mode: 'off',
  });
  assert.doesNotMatch(paired, /is-independent-sides/);
  assert.match(paired, /aria-label="Weight \(kg total\) for set 1"/);
  assert.match(paired, /aria-label="Reps for set 1"/);

  const card = buildExerciseCard({
    displaySafeName: 'Dumbbell Bench Press', safeLiftName: 'Dumbbell Bench Press',
    isCompleted: false, diagnostic: {}, blueprintLabel: '4×10', targetLabel: '',
    weightUnit: 'kg', weightColumnLabel: 'Reps', loadColumnLabel: 'Weight',
    setsMarkup: paired, focus: null,
    conventionSummary: conventionCardSummary('Dumbbell Bench Press', {
      loadClass: 'external-load', implementsMovedPerRep: 2, weightEntryDefault: 'per-implement', laterality: 'bilateral',
    }, 'kg'),
  });
  assert.match(card, /data-convention-summary/);
  assert.match(card, /kg each/);
});

test('previous performance for independent sides reads L/R compact values', () => {
  const prior = {
    c: true, w: '', r: '',
    sides: { left: { w: '20', r: '10', c: true }, right: { w: '22.5', r: '8', c: true } },
  };
  const compact = previousSetCompact(prior, 'kg');
  assert.equal(compact.text, 'L 20×10 · R 22.5×8');
  assert.equal(compact.label, 'Last time: L 20×10 · R 22.5×8');
  assert.equal(previousSetLabel(prior, 'kg').label, 'Last time: L 20kg × 10 · R 22.5kg × 8');
  // Templates pass display-converted prior weights into previousSetLabel.
  const priorLbs = {
    c: true, w: '', r: '',
    sides: { left: { w: '44.1', r: '10', c: true }, right: { w: '49.6', r: '8', c: true } },
  };
  assert.equal(previousSetLabel(priorLbs, 'lbs').label, 'Last time: L 44.1lbs × 10 · R 49.6lbs × 8');
});
