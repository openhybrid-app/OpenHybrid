// @ts-check
import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { buildTrainLanding } from '../js/train/train-landing.js';
import { renderTrainLanding } from '../js/train/view-train-landing.js';
import { initEngine } from '../js/engine.js';
import { buildSyntheticAthleteState } from '../scripts/lib/synthetic-athlete.mjs';

const TODAY = '2026-08-03'; // Monday

function makeProgram() {
  return {
    id: 'train2', name: 'Base Strength', totalWeeks: 4,
    sessionDurationMinutes: { min: 50, max: 60 },
    days: {
      mon: { title: 'Upper strength', lifts: ['Barbell Bench Press'], runs: 'Rest', desc: '' },
      tue: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
      wed: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
      thu: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
      fri: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
      sat: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
      sun: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
    },
    weeklyVolModifiers: { '1': { sets: 3, reps: 8, intensityLabel: 'Build' } },
    prescriptions: {
      mon: { 'Barbell Bench Press': { sets: 4, reps: 8, weight: 60, restSec: 120, targetRirMin: 1, targetRirMax: 2 } },
    },
  };
}

function makeState(overrides = {}) {
  return {
    schemaVersion: 18, currentWeek: '1', activeProgramId: 'train2', activeActivationId: 'act',
    weekStartedAt: TODAY,
    settings: {
      name: 'Sam', sex: 'male', theme: 'dark', weightUnit: 'kg', distanceUnit: 'km', weekStartDay: 'mon',
      onboardingComplete: true, modules: { recovery: true, running: true, fasting: true, health: true },
      equipmentProfiles: [{
        id: 'eq_main', name: 'Main gym', equipment: { barbell: true },
        bandWeights: { L: 10, M: 20, H: 30 }, plateSetup: null, dumbbells: { kg: [], lb: [] }, machineStacks: {},
      }],
      activeEquipmentProfileId: 'eq_main',
    },
    weeks: {
      '1': {
        activationId: 'act', programId: 'train2', dates: {}, lifts: {}, sessionStatus: {}, sessionSummary: {},
        liftOrder: {}, liftMeta: {}, runs: {}, runSessions: {}, notes: {}, gymRpe: {}, bodyWeight: {}, gymStats: {},
      },
      'arch:prev': {
        activationId: 'act', programId: 'train2', sessionId: 'prev', sessionTitle: 'Upper strength',
        dates: { mon: '2026-07-27' },
        lifts: { mon: { 'Barbell Bench Press': [{ w: '55', r: '8', c: true }] } },
        sessionStatus: { mon: 'finished' }, sessionSummary: {}, gymStats: {}, runs: {}, runSessions: {},
      },
    },
    routines: [{
      id: 'rtn_express', name: 'Express', createdAt: '2026-08-01T00:00:00Z', updatedAt: '2026-08-02T00:00:00Z',
      days: { mon: { title: 'Express', lifts: ['Push-Up', 'Goblet Squat'] } },
      prescriptions: { mon: { 'Push-Up': { sets: 3, reps: 10 }, 'Goblet Squat': { sets: 3, reps: 12 } } },
    }],
    ...overrides,
  };
}

const options = { now: new Date('2026-08-03T09:00:00+10:00'), tz: 'Australia/Sydney' };

test('Train landing model carries preparation facts, previous performance, routines and last-workout identity', () => {
  const state = makeState();
  const program = makeProgram();
  const model = buildTrainLanding({ state, program, ...options });
  assert.equal(model.today.state, 'ready');
  assert.equal(model.today.primary.label, 'Start workout');
  assert.equal(model.prep.durationMinutes, 55);
  assert.equal(model.prep.durationLabel, '50–60 min est.');
  assert.equal(model.prep.equipmentName, 'Main gym');
  assert.equal(model.prep.exerciseCount, 1);
  assert.equal(model.prep.workingSets, 4);
  assert.ok(model.prep.targetMuscles.length > 0);
  assert.equal(model.prep.previous.length, 1);
  assert.equal(model.prep.previous[0].name, 'Barbell Bench Press');
  assert.equal(model.prep.previous[0].last.weight, 55);
  assert.equal(model.hasLastWorkout, true);
  assert.ok(model.lastWorkoutId);
  assert.equal(model.routines.length, 1);
  assert.equal(model.routines[0].id, 'rtn_express');
  assert.equal(model.routines[0].name, 'Express');
  assert.equal(model.routines[0].summary.exercises, 2);
  assert.equal(model.routines[0].summary.workingSets, 6);
});

test('Train landing renders preparation & targets and secondary ways without inventing a run duration', () => {
  const state = makeState();
  const program = makeProgram();
  const model = buildTrainLanding({ state, program, ...options });
  const dom = new JSDOM('<!doctype html><body><div id="trainLanding"></div></body>');
  const previousDocument = globalThis.document;
  globalThis.document = dom.window.document;
  try {
    const container = dom.window.document.getElementById('trainLanding');
    renderTrainLanding(/** @type {any} */ (container), /** @type {any} */ (model));
    const html = /** @type {HTMLElement} */ (container).innerHTML;
    assert.match(html, /class="tl-prep-details"/);
    assert.match(html, /Preparation &amp; targets/);
    assert.match(html, /Session setup/);
    assert.match(html, /Equipment profile<\/span><strong>Main gym/);
    assert.match(html, /Estimated time<\/span><strong>50–60 min est\./);
    assert.match(html, /Planned work<\/span><strong>1 exercise · 4 working sets/);
    assert.match(html, /Target muscles/);
    assert.match(html, /Effort &amp; rest targets/);
    assert.match(html, /Substitutions/);
    assert.match(html, /aria-label="Today's lifts"[\s\S]*Last 55 kg × 8 · 27 July/);
    assert.match(html, /Plan 60 kg/);
    assert.doesNotMatch(html, /<details class="tl-prep-details" open>/, 'preparation detail is on demand; setup is visible above');
    assert.match(html, /class="tl-today__setup"><span>Main gym<\/span>[\s\S]*50–60 min est\./);
    assert.match(html, /More ways to train/);
    assert.match(html, /Start empty workout/);
    assert.match(html, /Repeat a previous workout/);
    assert.match(html, /Saved routines/);
    assert.match(html, /Express/);
    assert.match(html, /Start routine/);
    assert.doesNotMatch(html, /data-action="show-copy-workouts"[^>]*disabled/);
    assert.ok(html.indexOf('More ways to train') < html.indexOf('id="trainWeek"'), 'alternatives and routines are surfaced before the week panel');
    assert.doesNotMatch(html, /id="trainWeekDetail"[^>]*>[\s\S]*Today · Planned/, 'Train week no longer repeats todays scheduled summary');
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
});

test('rest and no-history days stay honest: no invented duration, no repeat shortcut, previous message explained', () => {
  const program = makeProgram();
  program.days.mon = { title: 'Rest', lifts: [], runs: 'Rest', desc: '' };
  delete program.prescriptions.mon;
  const state = makeState({ weeks: { '1': makeState().weeks['1'] } });
  state.weeks = { '1': state.weeks['1'] };
  delete state.routines;
  const model = buildTrainLanding({ state, program, ...options });
  assert.equal(model.today.state, 'rest');
  assert.equal(model.prep.durationMinutes, null);
  assert.equal(model.prep.durationLabel, '');
  assert.equal(model.hasLastWorkout, false);
  assert.equal(model.lastWorkoutId, null);
  assert.deepEqual(model.routines, []);
  assert.equal(model.prep.exerciseCount, 0);
});

test('authored programme duration is used only for strength days, not run-only days', () => {
  const program = makeProgram();
  program.days.mon = { title: 'Easy run', lifts: [], runs: 'Easy 5 km', desc: '' };
  delete program.prescriptions.mon;
  const state = makeState({ weeks: { '1': makeState().weeks['1'] } });
  const model = buildTrainLanding({ state, program, ...options });
  assert.equal(model.today.state, 'ready');
  assert.equal(model.today.title, 'Easy run');
  assert.equal(model.prep.durationMinutes, null);
  assert.equal(model.prep.durationLabel, '');
});


test('Train shows canonical suggested loads/targets beside previous performance when the engine has evidence', () => {
  const state = buildSyntheticAthleteState({ theme: 'dark' });
  const program = state.customPrograms.find((entry) => entry.id === state.activeProgramId);
  initEngine(() => state, () => ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);
  const model = buildTrainLanding({
    state, program,
    now: new Date('2026-11-30T09:00:00+11:00'), tz: 'Australia/Sydney',
  });
  const bench = model.exercises.find((entry) => entry.name === 'Barbell Bench Press');
  assert.ok(bench?.last, 'previous performance is available');
  assert.ok(bench?.suggestion, 'engine suggestion is available for a completed comparable previous week');
  assert.ok(Number(bench.suggestion.weight) > 0);
  assert.ok(Number(bench.suggestion.reps) > 0);
  assert.match(model.today.title, /Upper/);
  const dom = new JSDOM('<!doctype html><body><div id="trainLanding"></div></body>');
  const previousDocument = globalThis.document;
  globalThis.document = dom.window.document;
  try {
    const container = dom.window.document.getElementById('trainLanding');
    renderTrainLanding(/** @type {any} */ (container), /** @type {any} */ (model));
    const html = /** @type {HTMLElement} */ (container).innerHTML;
    assert.match(html, /today-card__preview-detail--last">Last 80 kg × 5/);
    assert.match(html, /today-card__preview-detail--next"[^>]*>Next /);
    assert.match(html, /class="tl-today__setup"><span>Synthetic commercial gym/);
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
});
