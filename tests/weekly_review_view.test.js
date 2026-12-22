// =============================================================================
// WEEK IN REVIEW — RENDER GUARD (Week tab block)
//
// The builder resolve alone does not stop the view from re-introducing the
// defect: the Week tab used to print a plan-adherence bar and "Next week's
// focus" for ANY review, so a week from an old programme was scored against the
// active plan and given advice for a week that had already happened. These
// tests render the block through a minimal DOM and assert that a historical
// week contains neither claim, while the live week keeps both.
// =============================================================================
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { buildWeeklyReview } from '../js/brain/weekly-review.js';
import { addDaysISO } from '../js/analytics/weekly-aggregate.js';

const noop = () => {};
const store = new Map();
function makeEl(id) {
  const el = {
    id: id || '', setAttribute: noop, getAttribute: () => null, removeAttribute: noop,
    appendChild: c => c, insertBefore: c => c, removeChild: noop, remove: noop,
    addEventListener: noop, removeEventListener: noop, querySelector: () => null,
    querySelectorAll: () => [], closest: () => null, contains: () => false, click: noop,
    focus: noop, style: {}, dataset: {}, classList: { add: noop, remove: noop, toggle: noop, contains: () => false }, children: [],
  };
  let html = '';
  Object.defineProperty(el, 'innerHTML', { get: () => html, set: x => { html = String(x); } });
  Object.defineProperty(el, 'textContent', { get: () => '', set: noop });
  return el;
}
const getEl = (id) => { if (!store.has(id)) store.set(id, makeEl(id)); return store.get(id); };

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const TODAY = '2026-11-20'; // Friday
const W2 = '2026-11-09';
const W3 = '2026-11-16';

const PROGRAM5 = {
  totalWeeks: 12,
  days: {
    mon: { title: 'Squat', runs: 'Rest', lifts: [{ name: 'Back Squat' }] },
    tue: { title: 'Run', runs: '5k easy' },
    wed: { title: 'Press', runs: 'Rest', lifts: [{ name: 'Bench Press' }] },
    thu: { title: 'Lower', runs: 'Rest', lifts: [{ name: 'Deadlift' }] },
    fri: { title: 'Upper', runs: 'Rest', lifts: [{ name: 'Barbell Row' }] },
  },
};

function weekData(startMonday, weight, dist) {
  return {
    lifts: { mon: { 'Back Squat': [{ w: String(weight), r: 5, c: true }, { w: String(weight), r: 5, c: true }] } },
    runs: {},
    runSessions: {
      wed: [{
        sessionId: `run-${startMonday}`, dist: String(dist), time: '25:00', rpe: '6',
        localDate: addDaysISO(startMonday, 2), source: 'gps',
      }],
    },
    gymRpe: { mon: '7' },
    gymStats: { mon: { time: '45:00' } },
    dates: { mon: startMonday, wed: addDaysISO(startMonday, 2) },
    sessionStatus: { mon: 'finished' },
  };
}

function makeState() {
  return {
    currentWeek: '3',
    weekStartedAt: W3,
    settings: { fitnessLevel: 'intermediate', weightUnit: 'kg', distanceUnit: 'km' },
    weeks: { '2': weekData(W2, 105, 6), '3': weekData(W3, 110, 7) },
    loadMetrics: { atl: 9, ctl: 10 },
    hybridScore: {
      xp: 900, lastRecordedDate: TODAY,
      history: [{ date: '2026-11-18', score: 78, level: 2 }, { date: TODAY, score: 84, level: 2 }],
    },
  };
}

let view;
before(async () => {
  globalThis.document = {
    getElementById: getEl, querySelector: () => null, querySelectorAll: () => [],
    createElement: () => makeEl(), addEventListener: noop, body: makeEl('body'),
  };
  view = await import('../js/analytics/views/view-weekly-review.js');
});

test('the live week keeps its adherence bar and one coaching action', () => {
  const state = makeState();
  const review = buildWeeklyReview(state, DAYS, PROGRAM5, { today: TODAY, weekStart: W3 });
  review.coaching = {
    action: 'Review your effort before adding weight.',
    evidence: '4 of 5 rated sets for Bench Press were within 1 rep of failure across 2 workouts.',
    linkLabel: 'View latest workout',
    link: { action: 'open-activity-detail', activityId: 'strength:week-3:mon' },
  };
  view.renderWeeklyReview(review, state);
  const html = getEl('weeklyReviewContainer').innerHTML;
  assert.match(html, /Planned days logged/);
  // Wednesday's run is not Tuesday's planned run, so only Monday's finished
  // lift counts under the modality-aware rule (docs/UI_REVIEW.md Slice 5).
  assert.match(html, /1 of 5/);
  assert.match(html, /One thing to review/);
  assert.match(html, /Review your effort before adding weight\./);
  assert.match(html, /4 of 5 rated sets for Bench Press/);
  assert.match(html, /data-coaching-return="1"/);
  assert.match(html, /data-action="open-activity-detail" data-activity-id="strength:week-3:mon"/);
});

test('a historical week renders no plan adherence bar and no coaching row', () => {
  const state = makeState();
  const review = buildWeeklyReview(state, DAYS, PROGRAM5, { today: TODAY, weekStart: W2 });
  view.renderWeeklyReview(review, state);
  const html = getEl('weeklyReviewContainer').innerHTML;
  // What it DID do still shows …
  assert.match(html, /1,050 kg/);
  assert.match(html, /6 km/);
  assert.match(html, /wrev-stat__v">2<\/div><div class="wrev-stat__k">Sessions/);
  assert.match(html, /wrev-stat__v">0<\/div><div class="wrev-stat__k">e1RM PR lifts/);
  assert.match(html, /wrevShareBtn/);
  // … but the active plan and the coming week are not claims about that week.
  assert.doesNotMatch(html, /Planned days logged/);
  assert.doesNotMatch(html, /wrev-bar/);
  assert.doesNotMatch(html, /One thing to review|Next week/i);
  assert.doesNotMatch(html, /\/5 planned/);
  // The block names the week it is actually describing.
  assert.match(html, /Week of 9–15 Nov/);
});

test('an empty historical week renders the empty state, not a zero-score story', () => {
  const state = makeState();
  const review = buildWeeklyReview(state, DAYS, PROGRAM5, { today: TODAY, weekStart: '2026-06-01' });
  view.renderWeeklyReview(review, state);
  const html = getEl('weeklyReviewContainer').innerHTML;
  assert.match(html, /Nothing logged that week/);
  assert.doesNotMatch(html, /builds itself as you train/);
  assert.doesNotMatch(html, /wrev-stat/);
  assert.doesNotMatch(html, /One thing to review|Next week/i);
});

test('a week before its first planned day drops the adherence block', () => {
  const fridayOnly = {
    totalWeeks: 1,
    days: { fri: { title: 'Upper', runs: 'Rest', lifts: [{ name: 'Bench Press' }] } },
  };
  const state = makeState();
  const review = buildWeeklyReview(state, DAYS, fridayOnly, { today: '2026-11-16' });
  view.renderWeeklyReview(review, state);
  const html = getEl('weeklyReviewContainer').innerHTML;
  assert.doesNotMatch(html, /Planned days logged/);
  assert.doesNotMatch(html, /null%/);
});
