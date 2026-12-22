import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTodayCardModel, isTodayCardCollapsible, readinessRowHTML, todayCardHTML, todayProgramDay,
} from '../js/home/today-card.js';

const MONDAY = new Date('2026-08-03T09:00:00+10:00');
const DISPLAY_TZ = 'Australia/Sydney';
const PROGRAM = {
  name: 'Test Plan',
  totalWeeks: 4,
  weeklyVolModifiers: { '1': { sets: 2, reps: 5 } },
  days: {
    mon: { title: 'Push Strength', lifts: ['Bench Press'], runs: 'Rest', desc: '' },
    tue: { title: 'Easy Run', lifts: [], runs: '5 km easy', desc: '' },
    wed: { title: 'Pull Strength', lifts: ['Barbell Row'], runs: 'Rest', desc: '' },
    sun: { title: 'Rest Day', lifts: [], runs: 'Rest', desc: '' },
  },
};

function state() {
  return {
    currentWeek: '1',
    activeProgramId: 'test',
    weeks: {
      '1': {
        dates: {}, sessionStatus: {},
        lifts: {
          mon: { 'Bench Press': [{ w: '', r: '5', c: false }, { w: '', r: '5', c: false }] },
          wed: { 'Barbell Row': [{ w: '', r: '5', c: false }, { w: '', r: '5', c: false }] },
        },
        runs: {}, runSessions: {}, gymStats: {},
      },
    },
  };
}

const model = {
  ready: { hasData: true, score: 78 },
  rec: { badge: 'Productive', headline: 'On track — stick to the plan', advice: 'Follow the plan.' },
};

test('ready state uses the real calendar day and exposes one primary action', () => {
  const card = buildTodayCardModel({
    state: state(), program: PROGRAM, model, now: MONDAY, tz: DISPLAY_TZ,
  });
  assert.equal(card.state, 'ready');
  assert.equal(card.day, 'mon');
  assert.equal(card.title, 'Push Strength');
  assert.deepEqual(card.primary, { action: 'start-today-workout', day: 'mon', label: 'Start workout' });
  const html = todayCardHTML(card);
  assert.equal((html.match(/id="homePrimaryCta"/g) || []).length, 1);
  assert.match(html, /data-day="mon"/);
  // What today costs, from the same liftTarget the cockpit honours.
  assert.match(card.meta, /1 exercise · 2 sets$/);
});

test('today is independent of a previously selected cockpit day', () => {
  const card = buildTodayCardModel({
    state: state(), program: PROGRAM, model, now: MONDAY, tz: DISPLAY_TZ,
    // A selected-day input intentionally does not exist in this model.
  });
  assert.equal(card.day, 'mon');
  assert.equal(card.primary.day, 'mon');
});

test('calendar-day resolution follows the display timezone rather than the process timezone', () => {
  assert.equal(todayProgramDay(MONDAY, DISPLAY_TZ), 'mon');
  assert.equal(todayProgramDay(MONDAY, 'UTC'), 'sun');
});

test('an unfinished session from another day takes resume priority', () => {
  const s = state();
  s.weeks['1'].lifts.wed['Barbell Row'][0] = { w: '80', r: '5', c: true };
  s.weeks['1'].dates.wed = '2026-08-01';
  s.weeks['1'].sessionStatus.wed = 'in_progress';
  const card = buildTodayCardModel({
    state: s, program: PROGRAM, model, now: MONDAY, tz: DISPLAY_TZ,
  });
  assert.equal(card.state, 'unresolved');
  assert.equal(card.day, 'wed');
  assert.equal(card.eyebrow, 'Unfinished Wednesday');
  assert.match(card.meta, /Started 1 Aug · 1 of 2 planned sets/);
  assert.match(card.guidance, /Wednesday's workout/);
  assert.equal(card.primary.label, 'Resume workout');
  assert.equal(card.secondary, null);
});

test('today in progress resumes instead of offering a fresh start', () => {
  const s = state();
  s.weeks['1'].lifts.mon['Bench Press'][0] = { w: '60', r: '5', c: true };
  s.weeks['1'].dates.mon = '2026-08-03';
  s.weeks['1'].sessionStatus.mon = 'in_progress';
  const card = buildTodayCardModel({
    state: s, program: PROGRAM, model, now: MONDAY, tz: DISPLAY_TZ,
  });
  assert.equal(card.state, 'in_progress');
  assert.equal(card.primary.label, 'Resume workout');
});

test('a deliberately finished session becomes a review action', () => {
  const s = state();
  s.weeks['1'].lifts.mon['Bench Press'] = [
    { w: '60', r: '5', c: true },
    { w: '60', r: '5', c: true },
  ];
  s.weeks['1'].dates.mon = '2026-08-03';
  s.weeks['1'].sessionStatus.mon = 'finished';
  const card = buildTodayCardModel({
    state: s, program: PROGRAM, model, now: MONDAY, tz: DISPLAY_TZ,
  });
  assert.equal(card.state, 'completed');
  assert.deepEqual(card.primary, { action: 'open-today-summary', day: 'mon', label: 'Review workout' });
  const html = todayCardHTML(card);
  assert.match(html, /session-summary/);
  assert.match(html, /session-map/);
  assert.match(html, /600 kg/);
  assert.match(html, /role="group" aria-label="Muscles worked:/);
  assert.equal((html.match(/id="homePrimaryCta"/g) || []).length, 1);
});

test('rest day recommends recovery instead of a workout', () => {
  const sunday = new Date('2026-08-09T09:00:00+10:00');
  const card = buildTodayCardModel({
    state: state(), program: PROGRAM, model, now: sunday, tz: DISPLAY_TZ,
  });
  assert.equal(card.state, 'rest');
  assert.equal(card.primary.action, 'open-wellness-checkin');
  assert.equal(card.primary.label, 'Log wellness check-in');
});

test('a rest day does not offer the disabled Recovery module', () => {
  const s = state();
  s.settings = { modules: { recovery: false } };
  const sunday = new Date('2026-08-09T09:00:00+10:00');
  const card = buildTodayCardModel({ state: s, program: PROGRAM, model, now: sunday, tz: DISPLAY_TZ });
  assert.equal(card.state, 'rest');
  assert.deepEqual(card.primary, { action: 'open-program-workout-picker', label: 'Choose a workout' });
  assert.equal(card.secondary, null);
});

test('missing plan has a safe, useful recovery state', () => {
  const card = buildTodayCardModel({
    state: state(), program: null, model, now: MONDAY, tz: DISPLAY_TZ,
  });
  assert.equal(card.state, 'no_plan');
  assert.deepEqual(card.primary, { action: 'switch-tab', target: 'program', label: 'Choose a plan' });
  assert.equal(card.secondary, null);
});

test('one-off workouts remain resumable across days', () => {
  const s = state();
  s.weeks['session:abc'] = {
    sessionId: 'abc', sessionKind: 'empty', sessionTitle: 'Upper body',
    sessionDay: 'sun', dates: { sun: '2026-08-02' },
    lifts: { sun: {} }, sessionStatus: {},
  };
  s.activeStrengthSessionKey = 'session:abc';
  const card = buildTodayCardModel({
    state: s, program: PROGRAM, model, now: MONDAY, tz: DISPLAY_TZ,
  });
  assert.equal(card.state, 'unresolved');
  assert.equal(card.title, 'Upper body');
  assert.equal(card.eyebrow, 'Unfinished Sunday');
  assert.match(card.meta, /Started 2 Aug/);
  assert.equal(card.primary.action, 'start-today-workout');
});

test('the card HTML is compact: no score row, state pill or evidence drawer', () => {
  const card = buildTodayCardModel({
    state: state(), program: PROGRAM, model, now: MONDAY, tz: DISPLAY_TZ,
    briefing: { coach: { evidence: { bullets: ['One reason', 'Another reason'] } } },
  });
  const html = todayCardHTML(card);
  assert.doesNotMatch(html, /today-card__score/);
  assert.doesNotMatch(html, /today-card__state/);
  assert.doesNotMatch(html, /today-card__why/);
  assert.match(html, /today-card__primary/);
});

test('offline state reassures without changing the workout action', () => {
  const card = buildTodayCardModel({
    state: state(), program: PROGRAM, model, now: MONDAY, offline: true, tz: DISPLAY_TZ,
  });
  assert.equal(card.offline, true);
  assert.equal(card.primary.label, 'Start workout');
  assert.match(todayCardHTML(card), /logging still saves on this device/);
});

test('the Hybrid Score is not carried on the card model at all', () => {
  // The score is computed and recorded once per day for the briefing and
  // notifications, but Home stopped rendering it (HM7: the Today card owns
  // readiness, not a second score surface).
  const card = buildTodayCardModel({
    state: state(), program: PROGRAM, model, now: MONDAY,
    tz: DISPLAY_TZ,
  });
  assert.equal('score' in card, false);
});

test('only a fresh ready day collapses; states with a warning or a result stay open', () => {
  assert.equal(isTodayCardCollapsible({ state: 'ready' }), true);
  for (const state of ['in_progress', 'completed', 'rest', 'no_plan', 'unresolved']) {
    assert.equal(isTodayCardCollapsible({ state }), false, `${state} must stay fully open`);
  }
});

test('the ready card keeps a compact workout list and its primary action', () => {
  const card = buildTodayCardModel({
    state: state(), program: PROGRAM, model, now: MONDAY, tz: DISPLAY_TZ,
  });
  const html = todayCardHTML(card, { expanded: false });
  assert.match(html, /is-collapsible/);
  assert.match(html, /is-collapsed/);
  // V7 removes the redundant clickable title/chevron: one disclosure button
  // exists only when the list actually has undisplayed rows.
  assert.doesNotMatch(html, /today-card__toggle/);
  assert.equal((html.match(/id="homePrimaryCta"/g) || []).length, 1);
  assert.match(html, /id="homeTodayWorkoutList"/);
});

test('expanding the ready card removes the collapsed class and flips the disclosure', () => {
  const names = ['Bench Press', 'Incline Dumbbell Press', 'Cable Fly', 'Overhead Press'];
  const program = { ...PROGRAM, days: { ...PROGRAM.days, mon: { ...PROGRAM.days.mon, lifts: names } } };
  const card = buildTodayCardModel({
    state: state(), program, model, now: MONDAY, tz: DISPLAY_TZ,
  });
  const html = todayCardHTML(card, { expanded: true });
  assert.doesNotMatch(html, /is-collapsed/);
  assert.match(html, /class="today-card__show-all[^"]*"[^>]+aria-expanded="true"/);
  assert.equal((html.match(/id="homePrimaryCta"/g) || []).length, 1);
});

test('a completed card never becomes a collapsed row', () => {
  const s = state();
  s.weeks['1'].lifts.mon['Bench Press'] = [
    { w: '60', r: '5', c: true },
    { w: '60', r: '5', c: true },
  ];
  s.weeks['1'].dates.mon = '2026-08-03';
  s.weeks['1'].sessionStatus.mon = 'finished';
  const card = buildTodayCardModel({
    state: s, program: PROGRAM, model, now: MONDAY, tz: DISPLAY_TZ,
  });
  const html = todayCardHTML(card, { expanded: false });
  assert.equal(card.state, 'completed');
  assert.doesNotMatch(html, /is-collapsible|is-collapsed|toggle-today-card/);
});

test('an off-plan lift in the active slot does not fake an imported completion', () => {
  // A completed lift outside the program's lift list lives in the ACTIVE week
  // slot. completionFor() does not count it, so Home must keep Start/Resume
  // rather than routing to Review and stranding the cockpit.
  const s = state();
  s.weeks['1'].dates.mon = '2026-08-03';
  s.weeks['1'].lifts.mon['Off Plan Curl'] = [{ w: '20', r: '10', c: true }];
  const card = buildTodayCardModel({
    state: s, program: PROGRAM, model, now: MONDAY, tz: DISPLAY_TZ,
  });
  assert.equal(card.state, 'ready');
  assert.deepEqual(card.primary, { action: 'start-today-workout', day: 'mon', label: 'Start workout' });
});

test('an imported archived session today is the completed Today card', () => {
  const s = state();
  s.weeks['arch:import:x'] = {
    activationId: 'imported', programId: 'imported', sessionId: 'og_x',
    sessionTitle: 'Imported Push',
    dates: { mon: '2026-08-03' },
    lifts: { mon: { 'Bench Press': [{ w: '80', r: '5', c: true }, { w: '80', r: '5', c: true }] } },
    gymStats: { mon: { time: '45:00' } },
    sessionStatus: { mon: 'finished' },
    runSessions: {},
  };
  const card = buildTodayCardModel({
    state: s, program: PROGRAM, model, now: MONDAY, tz: DISPLAY_TZ,
  });
  assert.equal(card.state, 'completed');
  assert.equal(card.title, 'Imported Push');
  assert.deepEqual(card.primary, { action: 'home-open-day-activity', date: '2026-08-03', label: 'Review activity' });
  const html = todayCardHTML(card);
  assert.match(html, /800 kg/);
  assert.match(html, /data-action="home-open-day-activity" data-date="2026-08-03"/);
  assert.equal((html.match(/id="homePrimaryCta"/g) || []).length, 1);
});

test('a run today does not hide a planned gym session', () => {
  const s = state();
  s.weeks['arch:import:run'] = {
    activationId: 'imported', programId: 'imported', sessionId: 'og_run',
    sessionTitle: 'Treadmill',
    dates: { mon: '2026-08-03' },
    lifts: { mon: {} },
    runSessions: { mon: [{ sessionId: 'r1', dist: '5', time: '25:00', localDate: '2026-08-03', source: 'fit' }] },
    sessionStatus: { mon: 'finished' },
  };
  const card = buildTodayCardModel({
    state: s, program: PROGRAM, model, now: MONDAY, tz: DISPLAY_TZ,
  });
  assert.equal(card.state, 'ready');
  assert.equal(card.primary.label, 'Start workout');
  assert.match(card.meta, /run already logged today/);
});

test('a finished session from a frozen program week is not “completed today”', () => {
  const s = state();
  s.weeks['1'].lifts.mon['Bench Press'] = [{ w: '60', r: '5', c: true }];
  s.weeks['1'].dates.mon = '2026-07-27'; // last week's Monday
  s.weeks['1'].sessionStatus.mon = 'finished';
  s.weeks['1'].gymStats.mon = { time: '45:00' };
  const card = buildTodayCardModel({
    state: s, program: PROGRAM, model, now: MONDAY, tz: DISPLAY_TZ,
  });
  assert.equal(card.state, 'ready');
  assert.deepEqual(card.primary, { action: 'select-program-workout', day: 'mon', label: 'Open workout' });
});

test('a ready card previews the planned lifts with target and last time', () => {
  const s = state();
  s.weeks['2'] = {
    dates: { mon: '2026-07-27' },
    sessionStatus: {}, runs: {}, runSessions: {}, gymStats: {},
    lifts: { mon: { 'Bench Press': [{ w: '100', r: '5', c: true }] } },
  };
  const card = buildTodayCardModel({
    state: s, program: PROGRAM, model, now: MONDAY, tz: DISPLAY_TZ,
  });
  assert.equal(card.preview.length, 1);
  assert.deepEqual(card.preview[0], {
    name: 'Bench Press', sets: 2, reps: '5', weight: null, effort: '', restSec: null, note: '',
    last: { weight: 100, reps: 5, date: '2026-07-27' },
    suggestion: null,
    focusNote: '',
  });
  const html = todayCardHTML(card);
  assert.match(html, /today-card__preview/);
  assert.match(html, /Bench Press/);
  assert.match(html, /2 × 5/);
  // Dated prior evidence renders as a supporting detail marked for the
  // collapsed card to hide (CSS), never as a stand-in for today's target.
  assert.match(html, /today-card__preview-detail--last/);
  assert.match(html, /Last logged 100 kg × 5 · 27 July/);
  assert.match(html, /id="homeTodayWorkoutList"/);
  assert.doesNotMatch(html, /today-card__show-all"/);
});

test('a longer workout renders one complete ordered list and a discoverable disclosure', () => {
  const names = ['Bench Press', 'Incline Dumbbell Press', 'Cable Fly', 'Overhead Press', 'Lateral Raise', 'Triceps Pushdown'];
  const program = { ...PROGRAM, days: { ...PROGRAM.days, mon: { ...PROGRAM.days.mon, lifts: names } },
    prescriptions: { mon: { 'Triceps Pushdown': { sets: 3, reps: 12 } } } };
  const card = buildTodayCardModel({ state: state(), program, model, now: MONDAY, tz: DISPLAY_TZ });
  assert.deepEqual(card.preview.map((item) => item.name), names);
  for (const expanded of [false, true]) {
    const html = todayCardHTML(card, { expanded });
    const list = html.match(/<ol[^>]*id="homeTodayWorkoutList"[^>]*>(.*?)<\/ol>/s)?.[1] || '';
    assert.deepEqual([...list.matchAll(/class="today-card__preview-name">([^<]+)/g)].map((m) => m[1]), names);
    assert.equal((list.match(/today-card__preview-row--more/g) || []).length, 3);
    assert.match(list, /Triceps Pushdown<\/span> <span class="today-card__preview-target">3 × 12/);
    assert.match(html, new RegExp(`class="today-card__show-all[^"]*"[^>]+aria-expanded="${expanded}"`));
    assert.match(html, /Show all 6 exercises/);
    assert.match(html, /Show fewer exercises/);
    assert.equal((html.match(/id="homePrimaryCta"/g) || []).length, 1);
    assert.equal((html.match(/id="homeTodayWorkoutList"/g) || []).length, 1);
  }
});

test('Home Workout options is an inline expandable group inside the ready card', () => {
  const names = ['Bench Press', 'Incline Dumbbell Press', 'Cable Fly', 'Overhead Press', 'Lateral Raise'];
  const program = { ...PROGRAM, days: { ...PROGRAM.days, mon: { ...PROGRAM.days.mon, lifts: names } } };
  const card = buildTodayCardModel({
    state: state(), program, model, now: MONDAY, tz: DISPLAY_TZ,
  });
  const collapsed = todayCardHTML(card, {
    expanded: false, canMove: true, moveDay: 'mon', workoutOptionsExpanded: false,
  });
  assert.doesNotMatch(collapsed, /aria-haspopup="menu"/);
  assert.match(collapsed, /data-action="workout-options"[^>]*aria-expanded="false"[^>]*aria-controls="homeWorkoutOptions"/);
  // Both planned-workout disclosure rows share the same full-row pattern.
  assert.match(collapsed, /class="today-card__show-all v7-disclosure today-card__disclosure"[^>]*aria-expanded="false"/);
  assert.match(collapsed, /class="today-card__options today-card__disclosure"[^>]*aria-expanded="false"/);
  assert.equal((collapsed.match(/today-card__disclosure-label/g) || []).length, 2);
  assert.equal((collapsed.match(/today-card__disclosure-chevron/g) || []).length, 2);
  assert.doesNotMatch(collapsed, /v7-quiet today-card__options/);
  assert.match(collapsed, /id="homeWorkoutOptions"[^>]*role="group"[^>]*aria-label="Workout options"[^>]*hidden/);
  assert.match(collapsed, /data-action="open-program-workout-picker"[^>]*><span>Choose another workout<\/span>/);
  assert.match(collapsed, /data-action="move-day" data-day="mon"[^>]*><span>Move this workout…<\/span>/);

  const expanded = todayCardHTML(card, {
    expanded: true, canMove: true, moveDay: 'mon', workoutOptionsExpanded: true,
  });
  assert.match(expanded, /data-action="workout-options"[^>]*aria-expanded="true"[^>]*aria-controls="homeWorkoutOptions"/);
  const panel = expanded.match(/<div[^>]*id="homeWorkoutOptions"[^>]*>/)?.[0] || '';
  assert.ok(panel);
  assert.doesNotMatch(panel, /\bhidden\b/);
  assert.match(expanded, /today-card__options-chevron/);
  assert.equal((expanded.match(/today-card__disclosure-chevron/g) || []).length, 2);
  assert.match(expanded, /class="today-card__show-all v7-disclosure today-card__disclosure"[^>]*aria-expanded="true"/);

  const noMove = todayCardHTML(card, {
    expanded: false, canMove: false, moveDay: 'mon', workoutOptionsExpanded: false,
  });
  assert.match(noMove, /data-action="open-program-workout-picker"/);
  assert.doesNotMatch(noMove, /data-action="move-day"/);
});

test('a day whose plan moved away is rest, not the old weekday plan', () => {
  const card = buildTodayCardModel({
    state: state(), program: PROGRAM, model, now: MONDAY, tz: DISPLAY_TZ,
    todayDay: 'mon', noSession: true,
  });
  assert.equal(card.state, 'rest');
  assert.equal(card.tone, 'rest');
  assert.deepEqual(card.primary, { action: 'open-wellness-checkin', label: 'Log wellness check-in' });
});

test('a brand-new athlete gets an explicit first-session state', () => {
  const fresh = state();
  fresh.weeks['1'].lifts = {};
  const card = buildTodayCardModel({
    state: fresh, program: PROGRAM, model, now: MONDAY, tz: DISPLAY_TZ,
  });
  assert.equal(card.state, 'ready');
  assert.equal(card.eyebrow, 'First planned workout');
  assert.match(card.guidance, /sets your baseline/);
  assert.deepEqual(card.primary, { action: 'start-today-workout', day: 'mon', label: 'Start workout' });
});

test('one completed set removes the first-session label', () => {
  const started = state();
  started.weeks['1'].lifts.mon = {
    'Bench Press': [{ w: '80', r: '5', c: true, tr: 5 }],
  };
  const card = buildTodayCardModel({
    state: started, program: PROGRAM, model, now: MONDAY, tz: DISPLAY_TZ,
  });
  assert.notEqual(card.eyebrow, 'First planned workout');
});

test('a one-signal readiness read says it is limited instead of settled', () => {
  const started = state();
  started.weeks['0'] = { lifts: { mon: { 'Bench Press': [{ w: '80', r: '5', c: true, tr: 5 }] } }, runs: {}, runSessions: {}, gymStats: {} };
  const card = buildTodayCardModel({
    state: started, program: PROGRAM, now: MONDAY, tz: DISPLAY_TZ,
    model: { ready: { hasData: true, score: 55, confidence: 'low' }, rec: { badge: 'Productive', headline: 'On track' } },
  });
  const html = readinessRowHTML(card);
  assert.equal(card.readiness.confidence, 'low');
  // Confidence leads the Recovery & wellness row; a single-signal read never
  // displays a precise x/100 score beside "Limited signal".
  assert.match(html, /Limited signal/);
  assert.doesNotMatch(html, /is limiting/);
  assert.doesNotMatch(html, />55</);
  assert.doesNotMatch(html, /\/ 100/);
  assert.match(html, /One signal available/);
  assert.match(html, /aria-label="Readiness limited signal, one signal available — open readiness details"/);
  assert.doesNotMatch(card.guidance, /readiness 55/i);
});

test('the readiness row names the limiting signal only when there is more than one', () => {
  const card = buildTodayCardModel({
    state: state(), program: PROGRAM, now: MONDAY, tz: DISPLAY_TZ,
    model: {
      ready: {
        hasData: true, score: 62, status: 'Moderate', confidence: 'high',
        // Owned by analytics/readiness.js; the view consumes it rather than
        // re-deriving a second "limiting" rule from the evidence list.
        limiting: 'Latest sleep', tone: 'moderate',
        evidence: [
          { key: 'hrv', label: 'HRV vs baseline', score: 88 },
          { key: 'sleep', label: 'Latest sleep', score: 30 },
          { key: 'load', label: 'Training load balance', score: 75 },
        ],
      },
      rec: { badge: 'Productive', headline: 'On track' },
    },
  });
  assert.equal(card.readiness.limiting, 'Latest sleep');
  assert.equal(card.readiness.tone, 'moderate');
  const html = readinessRowHTML(card);
  assert.match(html, /Latest sleep is limiting/);
  assert.match(html, /home-recovery-brief__sentence/);
});

test('no readiness data renders no row at all', () => {
  const card = buildTodayCardModel({
    state: state(), program: PROGRAM, now: MONDAY, tz: DISPLAY_TZ,
    model: { ready: { hasData: false }, rec: { badge: 'Getting Started', headline: 'Easy does it' } },
  });
  assert.equal(card.readiness, null);
  assert.equal(readinessRowHTML(card), '');
  assert.doesNotMatch(todayCardHTML(card, { expanded: false }), /today-card__readiness/);
});

test('the readiness row is a link only while the Recovery module is on', () => {
  const ready = { hasData: true, score: 80, status: 'Ready', confidence: 'high' };
  const on = buildTodayCardModel({
    state: state(), program: PROGRAM, now: MONDAY, tz: DISPLAY_TZ,
    model: { ready, rec: { badge: 'Productive', headline: 'On track' } },
  });
  assert.equal(on.readiness.linked, true);
  assert.match(readinessRowHTML(on), /data-context="recovery-score"/);

  const offState = state();
  offState.settings = { modules: { recovery: false } };
  const off = buildTodayCardModel({
    state: offState, program: PROGRAM, now: MONDAY, tz: DISPLAY_TZ,
    model: { ready, rec: { badge: 'Productive', headline: 'On track' } },
  });
  assert.equal(off.readiness.linked, false);
  const html = readinessRowHTML(off);
  assert.match(html, /today-card__readiness/);
  assert.doesNotMatch(html, /recovery-score/);
});


test('the offline note is visible in the card head, not only the detail', () => {
  const card = buildTodayCardModel({
    state: state(), program: PROGRAM, model, now: MONDAY, offline: true, tz: DISPLAY_TZ,
  });
  const html = todayCardHTML(card);
  const head = html.slice(html.indexOf('today-card__head'), html.indexOf('</article>'));
  assert.match(head, /logging still saves on this device/);
});

function archivedRun(s, day, date, type = 'run') {
  s.weeks[`arch:import:${day}-${type}`] = {
    activationId: 'imported', programId: 'imported', sessionId: `og_${day}_${type}`,
    sessionTitle: type === 'walk' ? 'Walk' : 'Run',
    dates: { [day]: date },
    lifts: { [day]: {} },
    runSessions: {
      [day]: [{ sessionId: `${day}-${type}`, type, dist: '5', time: '30:00', localDate: date, source: 'fit' }],
    },
    sessionStatus: {},
  };
}

test('a walk on a planned run day does not complete the day', () => {
  const s = state();
  archivedRun(s, 'tue', '2026-08-04', 'walk');
  const card = buildTodayCardModel({
    state: s, program: PROGRAM, model,
    now: new Date('2026-08-04T09:00:00+10:00'), tz: DISPLAY_TZ,
  });
  assert.equal(card.state, 'ready');
  assert.deepEqual(card.primary, { action: 'select-program-workout', day: 'tue', label: 'Open run session' });
  assert.match(card.meta, /walk already logged today/);
});

test('a lift on a planned run day does not complete the day', () => {
  const s = state();
  s.weeks['arch:import:strength'] = {
    activationId: 'imported', programId: 'imported', sessionId: 'og_strength',
    sessionTitle: 'Imported Push',
    dates: { tue: '2026-08-04' },
    lifts: { tue: { 'Bench Press': [{ w: '80', r: '5', c: true }] } },
    gymStats: { tue: { time: '45:00' } },
    sessionStatus: { tue: 'finished' },
    runSessions: {},
  };
  const card = buildTodayCardModel({
    state: s, program: PROGRAM, model,
    now: new Date('2026-08-04T09:00:00+10:00'), tz: DISPLAY_TZ,
  });
  assert.equal(card.state, 'ready');
  assert.match(card.meta, /strength work already logged today/);
  assert.deepEqual(card.primary, { action: 'select-program-workout', day: 'tue', label: 'Open run session' });
});

test('a run on a hybrid day completes it, because either component logs the day', () => {
  const hybrid = {
    ...PROGRAM,
    days: { ...PROGRAM.days, tue: { title: 'Lift + Run', lifts: ['Bench Press'], runs: '5 km easy', desc: '' } },
  };
  const s = state();
  s.weeks['1'].lifts.tue = { 'Bench Press': [{ w: '', r: '5', c: false }, { w: '', r: '5', c: false }] };
  archivedRun(s, 'tue', '2026-08-04');
  const card = buildTodayCardModel({
    state: s, program: hybrid, model,
    now: new Date('2026-08-04T09:00:00+10:00'), tz: DISPLAY_TZ,
  });
  assert.equal(card.state, 'completed');
});

test('a walk on a rest day is still the day’s activity', () => {
  const s = state();
  archivedRun(s, 'sun', '2026-08-09', 'walk');
  const card = buildTodayCardModel({
    state: s, program: PROGRAM, model,
    now: new Date('2026-08-09T09:00:00+10:00'), tz: DISPLAY_TZ,
  });
  assert.equal(card.state, 'completed');
});

test('a strength-only completed hybrid day does not claim its run', () => {
  const hybrid = {
    ...PROGRAM,
    days: {
      ...PROGRAM.days,
      mon: { title: 'Push A + Easy Run', lifts: ['Bench Press'], runs: 'Easy 5 km', desc: '' },
    },
  };
  const s = state();
  s.weeks['1'].dates.mon = '2026-08-03';
  s.weeks['1'].lifts.mon['Bench Press'] = [{ w: '100', r: '5', c: true }];
  s.weeks['1'].sessionStatus.mon = 'finished';
  let card = buildTodayCardModel({ state: s, program: hybrid, model, now: MONDAY, tz: DISPLAY_TZ });
  assert.equal(card.state, 'completed');
  assert.equal(card.title, 'Push A', 'the unlogged run is not claimed');

  s.weeks['1'].runSessions.mon = [
    { sessionId: 'r1', type: 'run', dist: '5', time: '25:00', localDate: '2026-08-03' },
  ];
  card = buildTodayCardModel({ state: s, program: hybrid, model, now: MONDAY, tz: DISPLAY_TZ });
  assert.equal(card.title, 'Push A + Easy Run', 'a logged run keeps the hybrid title');

  s.weeks['1'].lifts.mon = {};
  s.weeks['1'].runSessions.mon[0].name = 'Morning Run';
  card = buildTodayCardModel({ state: s, program: hybrid, model, now: MONDAY, tz: DISPLAY_TZ });
  assert.equal(card.title, 'Morning Run', 'a run-only half does not claim the lift');

  s.weeks['1'].runSessions.mon[0] = {
    sessionId: 'w1', type: 'walk', dist: '3', time: '30:00', localDate: '2026-08-03',
  };
  card = buildTodayCardModel({ state: s, program: hybrid, model, now: MONDAY, tz: DISPLAY_TZ });
  assert.equal(card.title, 'Walk', 'a walk-only day is a walk');
});
