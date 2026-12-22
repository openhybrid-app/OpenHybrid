// =============================================================================
// EXERCISE LIBRARY DETAIL MODEL (roadmap §25 / EX2)
//
// The pushed detail must state the athlete's best and last performed from the
// models that already own those facts — never from a second PR rule, never by
// inventing reps for a hold or a date for a rescued pre-catalogue maximum.
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { buildLibraryDetailModel } from '../js/exercises/library-detail-model.js';

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const NOW = new Date('2026-12-02T12:00:00Z');

function stateWith(sessions, extra = {}) {
  const weeks = {};
  sessions.forEach((session, index) => {
    const day = DAYS[index % 7];
    weeks[`w${index}`] = {
      dates: { [day]: session.date },
      lifts: { [day]: { [session.exercise]: session.sets } },
      runs: {}, gymStats: {}, notes: {}, gymRpe: {},
    };
  });
  return { settings: { weightUnit: 'kg' }, weeks, exerciseStats: {}, ...extra };
}

const set = (w, r) => ({ w: String(w), r: String(r), c: true });

test('no completed sets: no invented best, last performed or Progress route', () => {
  const model = buildLibraryDetailModel(stateWith([]), 'Back Squat', { now: NOW });
  assert.ok(model);
  assert.equal(model.hasHistory, false);
  assert.equal(model.hasSetHistory, false);
  assert.equal(model.best, null);
  assert.equal(model.last, null);
  assert.equal(model.canOpenProgress, false);
  assert.equal(model.sessions, 0);
  assert.equal(model.reviewed, true);
});

test('a rep lift reports its best working set and its last performed date', () => {
  const state = stateWith([
    { date: '2026-11-21', exercise: 'Back Squat', sets: [set(80, 5)] },
    { date: '2026-11-28', exercise: 'Back Squat', sets: [set(85, 5), set(80, 5)] },
  ]);
  const model = buildLibraryDetailModel(state, 'Back Squat', { now: NOW });

  assert.equal(model.hasHistory, true);
  assert.equal(model.hasSetHistory, true);
  assert.equal(model.canOpenProgress, true);
  assert.equal(model.best.kind, 'reps');
  assert.equal(model.best.legacy, false);
  assert.equal(model.best.text, '85kg × 5');
  assert.match(model.best.dateLabel, /28/);
  assert.match(model.best.dateLabel, /Nov/);
  assert.ok(model.best.e1rm > 0);
  assert.equal(model.last.text, '85kg × 5');
  assert.equal(model.last.sets, 2);
  assert.match(model.last.dateLabel, /28/);
  assert.equal(model.sessions, 2);
});

test('catalogue aliases share one detail', () => {
  const state = stateWith([
    { date: '2026-11-21', exercise: 'Bench Press', sets: [set(80, 5)] },
  ]);
  const model = buildLibraryDetailModel(state, 'Barbell Bench Press', { now: NOW });
  assert.equal(model.name, 'Barbell Bench Press');
  assert.equal(model.hasSetHistory, true);
  assert.equal(model.last.text, '80kg × 5');
});

test('a hold keeps its longest time and never becomes a rep best', () => {
  const state = stateWith([
    { date: '2026-11-21', exercise: 'Plank', sets: [{ mode: 'time', sec: 45, w: '20', c: true }] },
    { date: '2026-11-28', exercise: 'Plank', sets: [{ mode: 'time', sec: 60, w: '20', c: true }] },
  ]);
  const model = buildLibraryDetailModel(state, 'Plank', { now: NOW });
  assert.equal(model.best.kind, 'time');
  assert.equal(model.best.text, '20kg · 1:00');
  assert.equal(model.last.text, '20kg × 1:00');
});

test('a carry keeps its longest distance', () => {
  const state = stateWith([
    { date: '2026-11-21', exercise: 'Farmer Carry', sets: [{ mode: 'distance', dist: 20, w: '40', c: true }] },
    { date: '2026-11-28', exercise: 'Farmer Carry', sets: [{ mode: 'distance', dist: 25, w: '40', c: true }] },
  ]);
  const model = buildLibraryDetailModel(state, 'Farmer Carry', { now: NOW });
  assert.equal(model.best.kind, 'distance');
  assert.equal(model.best.text, '40kg · 25m');
});

test('a rescued pre-catalogue best is stated without a fake last-performed date', () => {
  const state = stateWith([], {
    exerciseStats: { back_squat: { allTimeMax: 120, legacyMax: 120 } },
  });
  const model = buildLibraryDetailModel(state, 'Back Squat', { now: NOW });
  assert.equal(model.hasHistory, true);
  assert.equal(model.hasSetHistory, false);
  assert.equal(model.canOpenProgress, false);
  assert.equal(model.best.legacy, true);
  assert.equal(model.best.kind, 'e1rm');
  assert.equal(model.best.text, '120kg');
  assert.equal(model.best.dateLabel, '');
  assert.equal(model.last, null);
});

test('a bodyweight lift never turns a rescued stat into a load best', () => {
  const state = stateWith([], {
    exerciseStats: { pull_ups: { allTimeMax: 0, legacyMax: 100, derived: true } },
  });
  const model = buildLibraryDetailModel(state, 'Pull-Ups', { now: NOW });
  assert.equal(model.best, null);
  assert.equal(model.hasHistory, false);
  assert.equal(model.canOpenProgress, false);
});

test('a rescued best that outranks the stored sets stays the best', () => {
  const state = stateWith([
    { date: '2026-11-28', exercise: 'Back Squat', sets: [set(60, 5)] },
  ], {
    exerciseStats: { back_squat: { allTimeMax: 200, legacyMax: 200 } },
  });
  const model = buildLibraryDetailModel(state, 'Back Squat', { now: NOW });
  assert.equal(model.best.legacy, true);
  assert.equal(model.best.text, '200kg');
  assert.equal(model.last.text, '60kg × 5');
  assert.equal(model.canOpenProgress, true);
});

test('a pound athlete sees converted, rounded best and last values', () => {
  const state = stateWith([
    { date: '2026-11-28', exercise: 'Back Squat', sets: [set(100, 5)] },
  ], { settings: { weightUnit: 'lbs' } });
  const model = buildLibraryDetailModel(state, 'Back Squat', { now: NOW });
  assert.equal(model.unit, 'lbs');
  assert.doesNotMatch(model.best.text, /\d{5,}/, 'a raw kilogram→pound division must not reach the screen');
  assert.match(model.best.text, /^220\.5lbs × 5$/);
  assert.match(model.last.text, /^220\.5lbs × 5$/);
});

test('a custom exercise uses exact-name history and has no catalogue facts', () => {
  const state = stateWith([
    { date: '2026-11-28', exercise: 'Sled Drag (custom)', sets: [set(40, 10)] },
  ], { customExercises: ['Sled Drag (custom)'] });
  const model = buildLibraryDetailModel(state, 'Sled Drag (custom)', { now: NOW });
  assert.equal(model.custom, true);
  assert.equal(model.item, null);
  assert.equal(model.reviewed, false);
  assert.equal(model.hasSetHistory, true);
  assert.equal(model.last.text, '40kg × 10');
  assert.deepEqual(model.equipmentLabels, []);
});

test('an unreviewed catalogue entry says so and still shows its metadata', () => {
  const model = buildLibraryDetailModel(stateWith([]), 'Band Alternate Biceps Curl', { now: NOW });
  assert.ok(model.item);
  assert.equal(model.custom, false);
  assert.equal(model.reviewed, false);
  assert.equal(model.categoryLabel, 'Pull');
  assert.ok(model.equipmentLabels.includes('Bands'));
  assert.ok(model.muscleGroupLabels.includes('Arms'));
});
