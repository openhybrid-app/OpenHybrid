// =============================================================================
// EXERCISE LIBRARY DETAIL VIEW (roadmap §25 / EX2)
//
// String-level contract: honest empty/legacy states, the two actions the screen
// offers, and hostile custom names rendered as text.
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { libraryDetailHTML } from '../js/exercises/view-library-detail.js';

function stateWith(sessions = [], extra = {}) {
  const days = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
  const weeks = {};
  sessions.forEach((session, index) => {
    const day = days[index % 7];
    weeks[`w${index}`] = {
      dates: { [day]: session.date },
      lifts: { [day]: { [session.exercise]: session.sets } },
      runs: {}, gymStats: {}, notes: {}, gymRpe: {},
    };
  });
  return { settings: { weightUnit: 'kg' }, weeks, exerciseStats: {}, customExercises: [], ...extra };
}

const set = (w, r) => ({ w: String(w), r: String(r), c: true });

const REP_HISTORY = [
  { date: '2026-11-21', exercise: 'Back Squat', sets: [set(80, 5)] },
  { date: '2026-11-28', exercise: 'Back Squat', sets: [set(85, 5), set(80, 5)] },
];
const LBS_HISTORY = [
  { date: '2026-11-21', exercise: 'Back Squat', sets: [set(95, 5)] },
  { date: '2026-11-28', exercise: 'Back Squat', sets: [set(100, 5)] },
];

test('an empty history is stated honestly, with no invented zero or PR', () => {
  const html = libraryDetailHTML(stateWith(), 'Back Squat');
  assert.match(html, /No completed sets yet/);
  assert.match(html, /data-exercise-empty/);
  assert.doesNotMatch(html, /data-exercise-best/);
  assert.doesNotMatch(html, /Open in Progress/);
  assert.doesNotMatch(html, /0\s?kg/);
  assert.match(html, /data-action="back-to-exercise-library"/);
});

test('a populated detail shows best, last performed and the Progress route', () => {
  const html = libraryDetailHTML(stateWith(REP_HISTORY), 'Back Squat');
  assert.match(html, /Best working set/);
  assert.match(html, /85kg × 5/);
  assert.match(html, /Last performed/);
  assert.match(html, /2 sets/);
  assert.match(html, /Open in Progress/);
  assert.match(html, /data-context="exercise"/);
  assert.match(html, /data-entity="back_squat"/);
  assert.match(html, /data-entity-name="Back Squat"/);
  assert.match(html, /data-action="el-info"/);
  assert.match(html, /Barbell, Rack/);
  assert.doesNotMatch(html, /Legs · Barbell/, 'the category and muscle group must not repeat');
});

test('a lift whose movement and category share a word states it once', () => {
  const html = libraryDetailHTML(stateWith(), 'Sled Push');
  assert.doesNotMatch(html, /Conditioning · Conditioning/);
  assert.match(html, /Conditioning/);
});

test('an unreviewed catalogue entry keeps the honesty and offers no guide', () => {
  const html = libraryDetailHTML(stateWith(), 'Band Alternate Biceps Curl');
  assert.match(html, /Form guide not reviewed yet/);
  assert.doesNotMatch(html, /data-action="el-info"/);
  assert.match(html, /Arms/);
  assert.match(html, /Bands/);
});

test('a rescued best is labelled as 1RM and does not invent a last session', () => {
  const state = stateWith([], {
    exerciseStats: { back_squat: { allTimeMax: 120, legacyMax: 120 } },
  });
  const html = libraryDetailHTML(state, 'Back Squat');
  assert.match(html, /Best estimated 1RM/);
  assert.match(html, /120kg/);
  assert.match(html, /individual sets not stored/);
  assert.match(html, /Not in your logged history/);
  assert.doesNotMatch(html, /Open in Progress/);
});

test('a hostile custom name and its history value are escaped', () => {
  const name = '<img src=x onerror=alert(1)>';
  const state = stateWith([
    { date: '2026-11-28', exercise: name, sets: [set(40, 10)] },
  ], { customExercises: [name] });
  const html = libraryDetailHTML(state, name);
  assert.doesNotMatch(html, /<img src=x/i);
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.match(html, /CUSTOM EXERCISE/);
  assert.match(html, /no catalogue form guide/);
});

test('the detail prints the athlete’s unit, not a hardcoded kilogram', () => {
  const state = stateWith(LBS_HISTORY, { settings: { weightUnit: 'lbs' } });
  const html = libraryDetailHTML(state, 'Back Squat');
  assert.match(html, /220\.5lbs × 5/);
  assert.doesNotMatch(html, /100kg/);
});

test('an unknown exercise is a stated dead end, not a blank screen', () => {
  const html = libraryDetailHTML(stateWith(), '   ');
  assert.match(html, /Exercise not found/);
  assert.match(html, /data-action="back-to-exercise-library"/);
});
