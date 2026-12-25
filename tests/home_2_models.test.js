// @ts-check
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildHomeTodayDetails, buildHomeWeekOverview, buildHomeRecentActivities,
  buildHomeMuscleMap, formatHomeDayLabel, buildHomePerformanceMetrics,
  buildHomeProgramMilestone, buildHomeFallbackInsight, formatHomeTrainingTime,
} from '../js/home/home-model.js';
import {
  homeTodayCardHTML, homeWeekOverviewHTML, homeRecentActivityHTML,
  homeRecoveryModuleHTML, homeModuleHTML, homePerformanceMetricsHTML,
} from '../js/home/view-home.js';
import { moveCard, orderedCards, resetSurface, normalizeUi, HOME_CARDS, homeSectionGroups, moveHomeSection, setHomeSectionVisible } from '../js/ui/customize.js';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const TODAY = '2026-08-03'; // Monday

function makeProgram(overrides = {}) {
  return {
    id: 'home2_prog', name: 'Base Strength', totalWeeks: 4,
    days: {
      mon: { title: 'Upper strength', lifts: ['Barbell Bench Press', 'Barbell Row'], runs: 'Rest', desc: '' },
      tue: { title: 'Lower strength', lifts: ['Back Squat'], runs: 'Rest', desc: '' },
      wed: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
      thu: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
      fri: { title: 'Full body', lifts: ['Back Squat'], runs: 'Rest', desc: '' },
      sat: { title: 'Easy run', lifts: [], runs: 'Easy 5 km', desc: '' },
      sun: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
    },
    weeklyVolModifiers: { '1': { sets: 3, reps: 8, intensityLabel: 'Build' } },
    prescriptions: {
      mon: { 'Barbell Bench Press': { sets: 4, reps: 8, restSec: 120 }, 'Barbell Row': { sets: 3, reps: 8, restSec: 90 } },
      tue: { 'Back Squat': { sets: 4, reps: 8 } },
    },
    ...overrides,
  };
}

function makeState(overrides = {}) {
  return {
    schemaVersion: 18,
    currentWeek: '1',
    activeProgramId: 'home2_prog',
    activeActivationId: 'act_home2',
    weekStartedAt: TODAY,
    settings: { name: 'Sam', sex: 'male', weekStartDay: 'mon', weightUnit: 'kg', distanceUnit: 'km' },
    weeks: {
      '1': {
        activationId: 'act_home2', programId: 'home2_prog',
        dates: {}, sessionStatus: {}, sessionSummary: {}, lifts: {}, liftOrder: {}, liftMeta: {},
        runs: {}, runSessions: {}, notes: {}, gymRpe: {}, bodyWeight: {}, gymStats: {},
      },
    },
    weekSchedule: {},
    ...overrides,
  };
}

test('compact Home Today details derive facts and an honest estimate from the shared preview', () => {
  const detail = buildHomeTodayDetails({
    state: makeState(), program: makeProgram(), card: { state: 'ready', day: 'mon', preview: [{ sets: 4 }, { sets: 3 }] },
  });
  assert.equal(detail.programName, 'Base Strength');
  assert.match(detail.phaseLine, /Week 1 of 4/);
  assert.deepEqual(detail.facts.map((f) => [f.key, f.value, f.label]), [
    ['exercises', '2', 'exercises'],
    ['sets', '7', 'working sets'],
    ['duration', detail.facts.find((f) => f.key === 'duration')?.value, 'min est.'],
  ]);
  assert.match(String(detail.facts.find((f) => f.key === 'duration')?.value), /^~\d+$/);
  assert.match(detail.durationLabel, /min est\.$/);
  assert.equal(detail.detailAction.target, 'workout');

  const completed = buildHomeTodayDetails({
    state: makeState(), program: makeProgram(),
    card: { state: 'completed', summary: { sets: 7, exercises: 2, durationLabel: '42 min' } },
  });
  assert.deepEqual(completed.facts.map((f) => [f.key, f.value, f.label]), [
    ['sets', '7', 'working sets'], ['exercises', '2', 'exercises'], ['duration', '42 min', 'session time'],
  ]);

  const progress = buildHomeTodayDetails({
    state: makeState(), program: makeProgram(),
    card: { state: 'in_progress', meta: 'Base Strength · Week 1 of 4 · 2 of 7 planned sets' },
  });
  assert.deepEqual(progress.facts, [], 'in-progress meta owns progress; no duplicate fact row');

  const rest = buildHomeTodayDetails({ state: makeState(), program: makeProgram(), card: { state: 'rest' } });
  assert.deepEqual(rest.facts, []);
});

test('compact Today HTML never renders the prescription and keeps one primary action', () => {
  const detail = buildHomeTodayDetails({
    state: makeState(), program: makeProgram(), card: { state: 'ready', day: 'mon', preview: [{ sets: 4, reps: '8' }] },
  });
  const html = homeTodayCardHTML({
    state: 'ready', tone: 'ready', eyebrow: 'Today’s planned workout', title: 'Upper strength',
    programName: 'Base Strength', primary: { action: 'start-today-workout', day: 'mon', label: 'Start workout' },
  }, detail);
  assert.match(html, /today-card--compact/);
  assert.match(html, /class="home-today-facts"/);
  assert.match(html, /<ul class="home-today-facts"/);
  assert.match(html, /class="home-today-title-btn"[^>]*data-action="switch-tab" data-target="workout"[^>]*aria-label="Upper strength — View workout details on Train"/);
  assert.match(html, /data-action="workout-options"[^>]*aria-haspopup="menu"[^>]*aria-expanded="false"[^>]*aria-label="More workout actions"/);
  assert.doesNotMatch(html, /home-today-details|homeWorkoutOptions|today-card__preview-row|homeTodayWorkoutList|toggle-today-card/);
  assert.equal((html.match(/id="homePrimaryCta"/g) || []).length, 1);
  assert.doesNotMatch(html, /Barbell Bench Press/);

  const done = homeTodayCardHTML({
    state: 'completed', tone: 'complete', eyebrow: 'Finished today', title: 'Upper strength',
    guidance: 'Today’s work is safely logged.', description: 'Easy run logged separately.',
    separateActivity: { description: 'Easy run logged separately.', action: { action: 'open-activity-detail', activityId: 'a1', label: 'View the separate run' } },
    primary: { action: 'open-today-summary', day: 'mon', label: 'Review workout' },
  }, detail);
  assert.match(done, /class="today-card__status-copy">Easy run logged separately\./);
  assert.match(done, /View the separate run/);
});

test('weekly overview selects today by default, counts finished/logged honestly and describes modes', () => {
  const state = makeState();
  const program = makeProgram();
  const base = buildHomeWeekOverview({ state, program, today: TODAY });
  assert.equal(base.cells.length, 7);
  assert.equal(base.cells[0].day, 'mon');
  assert.equal(base.cells[0].selected, true);
  assert.equal(base.selectedCell?.date, TODAY);
  assert.equal(base.cells[0].kind, 'today');
  assert.equal(base.cells[0].statusLabel, 'Planned');
  assert.equal(base.cells[1].mark, 'planned');
  assert.equal(base.cells[2].kind, 'rest');
  assert.equal(base.cells[5].mark, 'planned');
  assert.match(base.cells[5].title, /Easy run/);
  assert.equal(base.counts.planned, 4);
  assert.deepEqual(base.labels, { logged: '0 of 4 planned days logged', finished: '0 of 4 planned days finished' });

  // The default overview shows next up; a rest-day card can suppress the repeat.
  const html = homeWeekOverviewHTML(base, {});
  assert.match(html, /class="home-week__heading-line"[\s\S]*id="homeWeekFinished">0 of 4 planned days finished</);
  assert.doesNotMatch(html, /homeWeekCount/, 'equal logged/finished counts are not repeated');
  assert.doesNotMatch(html, /home-week-progress|home-week__progress|>0%</, 'completion is not repeated as a bar or percentage');
  assert.match(html, /id="homeWeekDetail"[^>]*><\/div>/, 'selected today does not repeat the Today prescription below the week');
  assert.match(html, /Next up · /);
  assert.doesNotMatch(homeWeekOverviewHTML(base, { suppressNext: true }), /id="homeWeekNext"[^>]*>Next up/);

  // Selecting Saturday shows the run modality and never offers Start.
  const sat = buildHomeWeekOverview({ state, program, today: TODAY, selectedDate: '2026-08-08' });
  assert.equal(sat.selectedCell?.date, '2026-08-08');
  const satHtml = homeWeekOverviewHTML(sat, {});
  assert.match(satHtml, /Sat 8 Aug · Planned/);
  assert.match(satHtml, /Easy run · Easy 5 km · Scheduled/);
  assert.doesNotMatch(satHtml, /data-action="start-today-workout"|data-action="select-program-workout"/);
});

test('weekly overview labels finished and partial work, missed days, moves and week start', () => {
  const program = makeProgram();
  const state = makeState();
  const week = state.weeks['1'];
  week.dates = { mon: TODAY, tue: '2026-08-04' };
  week.lifts = {
    mon: { 'Barbell Bench Press': [{ w: '60', r: '8', c: true }] },
    tue: { 'Back Squat': [{ w: '80', r: '8', c: true }] },
  };
  week.sessionStatus = { mon: 'finished', tue: 'in_progress' };
  week.sessionSummary = { mon: { finishedAt: '2026-08-03T10:00:00Z' } };

  // Check Thursday (today) where Monday is finished, Tuesday partial and Friday still planned.
  const thursday = buildHomeWeekOverview({ state, program, today: '2026-08-06' });
  const byDay = Object.fromEntries(thursday.cells.map((cell) => [cell.day, cell]));
  assert.equal(byDay.mon.kind, 'done');
  assert.equal(byDay.mon.mark, 'finished');
  assert.match(byDay.mon.ariaLabel, /Finished/);
  assert.equal(byDay.tue.mark, 'logged');
  assert.match(byDay.tue.ariaLabel, /Logged · not finished/);
  assert.equal(byDay.wed.kind, 'rest');
  assert.equal(byDay.fri.mark, 'planned');
  const html = homeWeekOverviewHTML(thursday, {});
  assert.match(html, /id="homeWeekFinished">1 of 4 planned days finished</);
  assert.match(html, /id="homeWeekCount"[^>]*> · 2 of 4 planned days logged</);

  // A planned day in the past with no log reads as missed.
  const saturday = buildHomeWeekOverview({ state, program, today: '2026-08-08' });
  const missed = saturday.cells.find((cell) => cell.day === 'fri');
  assert.equal(missed?.kind, 'missed');
  assert.equal(missed?.mark, 'missed');
  assert.match(missed?.ariaLabel || '', /Missed · no workout logged/);
  assert.equal(saturday.cells.find((cell) => cell.day === 'sat')?.kind, 'today');

  // A move marks the source rescheduled and targets the new day's plan.
  const movedState = makeState({ weekSchedule: { [TODAY]: { mon: '2026-08-04' } } });
  const moved = buildHomeWeekOverview({ state: movedState, program, today: TODAY });
  const mon = moved.cells.find((cell) => cell.day === 'mon');
  const tue = moved.cells.find((cell) => cell.day === 'tue');
  assert.equal(mon?.kind, 'rescheduled');
  assert.equal(mon?.mark, 'moved');
  assert.match(mon?.title || '', /Moved to Tue 4 Aug/);
  assert.equal(tue?.mark, 'planned');
  assert.match(tue?.title || '', /Rescheduled · Upper strength/);

  // Sunday-start changes display order but keeps real local dates.
  const sunday = buildHomeWeekOverview({ state: makeState({ settings: { ...makeState().settings, weekStartDay: 'sun' } }), program, today: TODAY });
  assert.equal(sunday.cells[0].day, 'sun');
  assert.equal(sunday.cells[0].date, '2026-08-02');
  assert.equal(sunday.cells[6].day, 'sat');
  assert.equal(sunday.cells.find((cell) => cell.isToday)?.date, TODAY);
  assert.equal(formatHomeDayLabel('2026-08-04'), 'Tue 4 Aug');
});

test('recent activity and muscle map reuse canonical owners and escape hostile titles', () => {
  const state = makeState({
    weeks: {
      '1': makeState().weeks['1'],
      'arch:old': {
        activationId: 'old', programId: 'p', sessionId: 'old1',
        sessionTitle: '<img src=x onerror=alert(1)>', dates: { mon: '2026-07-27' },
        lifts: { mon: { 'Barbell Bench Press': [{ w: '60', r: '8', c: true }] } },
        sessionStatus: { mon: 'finished' }, gymStats: { mon: { time: '40:00' } },
        runSessions: {}, runs: {},
      },
    },
  });
  const recent = buildHomeRecentActivities(state, 3);
  assert.ok(recent.rows.length >= 1);
  const html = homeRecentActivityHTML(recent, state);
  assert.ok(html.includes('Recent activity'));
  assert.doesNotMatch(html, /<img src=x onerror/);
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.doesNotMatch(homeRecentActivityHTML({ rows: [] }, state), /home-activity-row/);

  assert.equal(buildHomeMuscleMap(makeState()), null);
  const withWork = makeState();
  withWork.weeks['1'].dates = { mon: TODAY };
  withWork.weeks['1'].lifts = { mon: { 'Barbell Bench Press': [{ w: '60', r: '8', c: true }] } };
  const map = buildHomeMuscleMap(withWork, { today: TODAY });
  assert.ok(map?.muscles?.hasData);
  const mapHtml = homeModuleHTML('muscleMap', '<div class="home-muscle-map"></div>');
  assert.match(mapHtml, /data-home-card="muscleMap"/);
});

test('recovery module shell is optional details while readiness stays protected outside it', () => {
  const html = homeRecoveryModuleHTML();
  assert.match(html, /id="homeRecovery"/);
  assert.match(html, /id="qaCheckin"[^>]*data-action="open-wellness-checkin"/);
  assert.match(html, /data-module="recovery"/);
  // Daily readiness is mounted separately above Today; it must not be hidden
  // by hiding the optional Recovery details module.
  assert.doesNotMatch(html, /id="homeReadiness"/);
  const index = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const readinessPos = index.indexOf('id="homeReadiness"');
  const todayPos = index.indexOf('id="homeTodayCard"');
  const weekPos = index.indexOf('id="homeWeekStrip"');
  assert.ok(readinessPos > 0 && readinessPos < todayPos && todayPos < weekPos,
    'readiness, Today and pinned week order are correct in Home markup');
});

test('Home module customisation moves, orders and resets without touching stored legacy density', () => {
  const settings = { ui: { home: { hidden: [], previewDensity: 'compact' }, progress: { hidden: [] } } };
  const before = orderedCards('home', settings).map((card) => card.id);
  assert.deepEqual(before, HOME_CARDS.map((card) => card.id));
  assert.equal(before[0], 'weekStrip', 'weekly calendar is pinned first by default');
  // Neither week itself nor its neighbour can displace the pinned calendar.
  moveCard(settings, 'weekStrip', 1, 'home');
  moveCard(settings, 'insight', -1, 'home');
  assert.deepEqual(orderedCards('home', settings).map((card) => card.id), before);
  // Legacy/imported orders are normalised with weekStrip pinned first.
  settings.ui = { ...settings.ui, home: { ...settings.ui.home, order: ['recovery', 'weekStrip', 'strengthWeek'], hidden: [] } };
  assert.deepEqual(orderedCards('home', settings).map((card) => card.id).slice(0, 3), ['weekStrip', 'recovery', 'strengthWeek']);
  moveCard(settings, 'recovery', 1, 'home');
  const after = orderedCards('home', settings).map((card) => card.id);
  assert.equal(after.indexOf('weekStrip'), 0, 'moving another module never moves weekStrip');
  assert.equal(after.indexOf('recovery'), 2, 'moving recovery changes its actual order');
  assert.equal(settings.ui.home.previewDensity, 'compact', 'moving keeps the legacy preference untouched');
  resetSurface(settings, 'home');
  assert.deepEqual(orderedCards('home', settings).map((card) => card.id), HOME_CARDS.map((card) => card.id));
  assert.equal('previewDensity' in settings.ui.home, false);
  assert.equal('order' in normalizeUi({ home: { hidden: [] } }).home, true);
});

test('Studio 3 grouped Home sections share one canonical order/hidden source and pin week', () => {
  const settings = { ui: {} };
  const groups = homeSectionGroups(settings);
  assert.equal(groups[0].id, 'week');
  assert.equal(groups[0].visible, true);
  assert.equal(groups[1].id, 'coaching');
  // Moving a neighbour cannot displace week; moving a group changes canonical order.
  moveHomeSection(settings, 'coaching', -1);
  assert.equal(homeSectionGroups(settings)[0].id, 'week');
  moveHomeSection(settings, 'recovery', -1);
  const ordered = orderedCards('home', settings).map((card) => card.id);
  assert.ok(ordered.indexOf('recovery') < ordered.indexOf('insight'));
  assert.equal(ordered[0], 'weekStrip');
  // Hiding a group hides its canonical member cards and survives normalization.
  setHomeSectionVisible(settings, 'recent', false);
  const hidden = normalizeUi(settings.ui).home.hidden;
  assert.ok(hidden.includes('recentActivity') && hidden.includes('recentPRs'));
  assert.equal(homeSectionGroups(settings).find((g) => g.id === 'recent').visible, false);
  // Week may be hidden and restored without losing its pinned position.
  setHomeSectionVisible(settings, 'week', false);
  assert.ok(normalizeUi(settings.ui).home.hidden.includes('weekStrip'));
  setHomeSectionVisible(settings, 'week', true);
  assert.equal(normalizeUi(settings.ui).home.order[0], 'weekStrip');
  assert.equal(normalizeUi(settings.ui).home.hidden.includes('weekStrip'), false);
});


test('weekly performance metrics use canonical calendar owners, qualify partial weeks and never fake a trend', () => {
  assert.equal(formatHomeTrainingTime(0), '0 min');
  assert.equal(formatHomeTrainingTime(45 * 60), '45 min');
  assert.equal(formatHomeTrainingTime(3660), '1h 1m');

  const state = makeState({ currentWeek: '1' });
  state.weeks['arch:prev'] = {
    activationId: 'act_home2', programId: 'home2_prog',
    dates: { mon: '2026-07-27', tue: '2026-07-28' },
    lifts: { mon: { 'Barbell Bench Press': [{ w: '100', r: '5', c: true, tr: '5' }] } },
    liftOrder: { mon: ['Barbell Bench Press'] }, liftMeta: {}, runs: {}, runSessions: {
      tue: [{ sessionId: 'run-prev', source: 'manual', type: 'run', localDate: '2026-07-28', dist: '4', time: '24:00' }],
    },
    notes: {}, gymRpe: {}, bodyWeight: {}, gymStats: { mon: { time: '30:00' } },
    sessionStatus: { mon: 'finished' }, sessionSummary: {},
  };
  state.weeks['1'].dates = { mon: '2026-08-03', tue: '2026-08-04' };
  state.weeks['1'].lifts = { mon: { 'Barbell Bench Press': [{ w: '110', r: '5', c: true, tr: '5' }] } };
  state.weeks['1'].runSessions = {
    tue: [{ sessionId: 'run-cur', source: 'manual', type: 'run', localDate: '2026-08-04', dist: '5', time: '25:00' }],
  };
  state.weeks['1'].gymStats = { mon: { time: '32:00' } };
  state.weeks['1'].sessionStatus = { mon: 'finished' };

  const model = buildHomePerformanceMetrics({ state, today: '2026-08-04' });
  assert.equal(model.elapsedDays, 2);
  assert.equal(model.isCompleteWeek, false);
  assert.equal(model.qualifier, 'same point last week');
  const byId = Object.fromEntries(model.metrics.map((metric) => [metric.id, metric]));
  assert.equal(byId.volume.valueText, '550 kg');
  assert.match(byId.volume.comparison.text, /\+10% vs same point last week/);
  assert.equal(byId.duration.valueText, '57 min');
  assert.match(byId.duration.comparison.text, /\+6% vs same point last week/);
  assert.equal(byId.sessions.label, 'Recorded sessions');
  assert.equal(byId.sessions.valueText, '2');
  assert.equal(byId.sessions.extraText, 'on 2 days');
  assert.equal(byId.sessions.comparison.text, 'Even vs same point last week');
  assert.equal(byId.conditioning.valueText, '1');
  assert.equal(byId.conditioning.extraText, '5.00 km');
  assert.equal(byId.conditioning.comparison.text, 'Even vs same point last week');
  for (const metric of model.metrics) {
    assert.equal(metric.sparkline.length, 8);
    assert.equal(metric.sparkline[7], metric.id === 'volume' ? 550 : metric.id === 'duration' ? 57 * 60 : metric.id === 'sessions' ? 2 : 1);
  }

  // Monday zero: zeros stay zeros, comparisons name the real prior value, and a
  // state with no history at all has no invented sparkline.
  const zeroState = makeState({ currentWeek: '1' });
  zeroState.weeks['arch:prev'] = state.weeks['arch:prev'];
  const zero = buildHomePerformanceMetrics({ state: zeroState, today: TODAY });
  const zeroById = Object.fromEntries(zero.metrics.map((metric) => [metric.id, metric]));
  assert.equal(zeroById.volume.valueText, '0 kg');
  assert.equal(zeroById.sessions.valueText, '0');
  assert.equal(zeroById.sessions.extraText, '', 'zero sessions name no active days');
  assert.match(zeroById.volume.comparison.text, /^No training yet — 500 kg same point last week$/);
  assert.match(zeroById.sessions.comparison.text, /^No training yet — 1 session same point last week$/);
  assert.equal(zeroById.volume.comparison.tone, 'flat', 'a week with no work yet is neutral, not a red decline');
  const fresh = buildHomePerformanceMetrics({ state: makeState(), today: TODAY });
  assert.ok(fresh.metrics.every((metric) => metric.sparkline === null));
  assert.ok(fresh.metrics.every((metric) => /Nothing logged yet/.test(metric.comparison.text)));

  const html = homePerformanceMetricsHTML(model);
  assert.match(html, /data-home-card="strengthWeek"/);
  assert.match(html, /id="homeMetricsTitle">Weekly performance</);
  assert.match(html, /Through Tue · vs same point last week/);
  assert.match(html, /class="home-metric__spark"/);
  assert.match(html, /Weekly performance/);
  assert.match(html, /Recorded sessions/);
  assert.match(html, /on 2 days/);
  assert.doesNotMatch(homePerformanceMetricsHTML(fresh), /class="home-metric__spark"/);
});

test('weekly stats separate planned training days finished from recorded sessions and active days', () => {
  const program = makeProgram({
    days: {
      mon: { title: 'Upper strength', lifts: ['Barbell Bench Press'], runs: 'Rest', desc: '' },
      tue: { title: 'Lower strength', lifts: ['Back Squat'], runs: 'Rest', desc: '' },
      wed: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
      thu: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
      fri: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
      sat: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
      sun: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
    },
  });
  const state = makeState({ currentWeek: '1' });
  state.weeks['1'] = {
    ...state.weeks['1'],
    dates: { mon: '2026-08-03', tue: '2026-08-04' },
    lifts: {
      mon: { 'Barbell Bench Press': [{ c: true, w: '80', r: '5' }] },
      tue: { 'Back Squat': [{ c: true, w: '100', r: '5' }] },
    },
    liftOrder: { mon: ['Barbell Bench Press'], tue: ['Back Squat'] },
    liftMeta: { mon: {}, tue: {} },
    gymStats: { mon: { time: '30:00' }, tue: { time: '25:00' } },
    gymRpe: { mon: '7', tue: '8' },
    notes: {},
    sessionStatus: { mon: 'finished', tue: 'finished' },
    sessionSummary: {},
    runSessions: {
      // Strength + running on the same planned day = two recorded sessions, one day.
      mon: [{ sessionId: 'run-mon', source: 'manual', type: 'run', localDate: '2026-08-03', dist: '5', time: '25:00' }],
    },
  };
  const overview = buildHomeWeekOverview({ state, program, today: '2026-08-05' });
  assert.equal(overview.counts.planned, 2);
  assert.equal(overview.counts.finished, 2);
  assert.deepEqual(overview.labels, {
    logged: '2 of 2 planned days logged',
    finished: '2 of 2 planned days finished',
  });
  const metrics = buildHomePerformanceMetrics({ state, today: '2026-08-05' });
  const byId = Object.fromEntries(metrics.metrics.map((metric) => [metric.id, metric]));
  assert.equal(byId.sessions.label, 'Recorded sessions');
  assert.equal(byId.sessions.valueText, '3', 'Mon strength + Mon run + Tue strength = three sessions');
  assert.equal(byId.sessions.unitText, 'sessions');
  assert.equal(byId.sessions.extraText, 'on 2 days', 'three activities fell on two planned days');
  assert.equal(byId.conditioning.valueText, '1');

  // An additional F45 activity on Tuesday is a fourth recorded session on the
  // same two days; it does not turn two planned days into "three days".
  const withF45 = structuredClone(state);
  withF45.weeks['arch:fit:fit_f45f45f45f45f45'] = {
    recordingId: 'fit_f45f45f45f45f45', activationId: 'imported', programId: 'imported',
    dates: { tue: '2026-08-04' }, lifts: { tue: {} }, runs: {}, runSessions: {},
  };
  withF45.activityRecordings = {
    fit_f45f45f45f45f45: {
      id: 'fit_f45f45f45f45f45', title: 'F45 Hollywood', activityType: 'hiit',
      localDate: '2026-08-04', startTs: Date.parse('2026-08-04T06:00:00+10:00'), durationSec: 2700,
      attachedWeekKey: 'arch:fit:fit_f45f45f45f45f45', attachedDay: 'tue', attachmentKind: 'standalone',
    },
  };
  const f45Metrics = buildHomePerformanceMetrics({ state: withF45, today: '2026-08-05' });
  const f45ById = Object.fromEntries(f45Metrics.metrics.map((metric) => [metric.id, metric]));
  assert.equal(f45ById.sessions.valueText, '4');
  assert.equal(f45ById.sessions.extraText, 'on 2 days');
  assert.equal(f45ById.conditioning.valueText, '2', 'run + F45 functional conditioning');
  assert.deepEqual(buildHomeWeekOverview({ state: withF45, program, today: '2026-08-05' }).labels, {
    logged: '2 of 2 planned days logged',
    finished: '2 of 2 planned days finished',
  });

  // Partial work, unscheduled work, rest days and missed planned days:
  // recorded sessions stay honest without pretending the missed days were done.
  const missedProgram = makeProgram({
    days: {
      mon: { title: 'Push', lifts: ['Barbell Bench Press'], runs: 'Rest', desc: '' },
      tue: { title: 'Pull', lifts: ['Barbell Row'], runs: 'Rest', desc: '' },
      wed: { title: 'Legs', lifts: ['Back Squat'], runs: 'Rest', desc: '' },
      thu: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
      fri: { title: 'Full Body', lifts: ['Overhead Press'], runs: 'Rest', desc: '' },
      sat: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
      sun: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
    },
  });
  const partialState = makeState({ currentWeek: '1' });
  partialState.weeks['1'] = {
    ...partialState.weeks['1'],
    dates: { mon: '2026-08-03', tue: '2026-08-04', sat: '2026-08-08' },
    lifts: {
      mon: { 'Barbell Bench Press': [{ c: true, w: '80', r: '5' }] },
      tue: { 'Barbell Row': [{ c: true, w: '60', r: '8' }] },
      sat: { 'Barbell Curl': [{ c: true, w: '30', r: '10' }] },
    },
    liftOrder: { mon: ['Barbell Bench Press'], tue: ['Barbell Row'], sat: ['Barbell Curl'] },
    liftMeta: { mon: {}, tue: {}, sat: {} },
    gymStats: { mon: { time: '25:00' }, tue: { time: '18:00' }, sat: { time: '20:00' } },
    gymRpe: { mon: '8', tue: '8', sat: '7' },
    notes: {},
    sessionStatus: { mon: 'finished', tue: 'in_progress', sat: 'finished' },
    sessionSummary: {},
    runSessions: {},
  };
  const partialOverview = buildHomeWeekOverview({ state: partialState, program: missedProgram, today: '2026-08-09' });
  assert.equal(partialOverview.counts.planned, 4);
  assert.equal(partialOverview.counts.finished, 1, 'only explicit Finish counts as finished');
  assert.equal(partialOverview.counts.logged, 2, 'finished Mon + in-progress Tue count as logged planned days');
  assert.equal(partialOverview.missedCount, 2, 'missed Wednesday and Friday remain missed');
  assert.deepEqual(partialOverview.labels, {
    logged: '2 of 4 planned days logged',
    finished: '1 of 4 planned days finished',
  });
  const partialHtml = homeWeekOverviewHTML(partialOverview, {});
  assert.match(partialHtml, /id="homeWeekFinished">1 of 4 planned days finished</);
  assert.match(partialHtml, /id="homeWeekCount"[^>]*> · 2 of 4 planned days logged</);
  const partialMetrics = buildHomePerformanceMetrics({ state: partialState, today: '2026-08-09' });
  const partialById = Object.fromEntries(partialMetrics.metrics.map((metric) => [metric.id, metric]));
  assert.equal(partialById.sessions.valueText, '3', 'finished Mon, partial Tue and unscheduled Sat are all recorded sessions');
  assert.equal(partialById.sessions.extraText, 'on 3 days');
});

test('authored programme milestone and fallback insight prioritise action over generic encouragement', () => {
  const program = makeProgram({
    totalWeeks: 4,
    weeklyVolModifiers: {
      '1': { sets: 3, reps: 8, intensityLabel: 'Base' },
      '2': { sets: 3, reps: 8, intensityLabel: 'Base' },
      '3': { sets: 2, reps: 8, intensityLabel: 'Deload' },
      '4': { sets: 3, reps: 8, intensityLabel: 'Peak' },
    },
  });
  const milestone = buildHomeProgramMilestone(program, 1, {});
  assert.equal(milestone?.kind, 'deload');
  assert.equal(milestone?.week, 3);
  assert.match(milestone?.label || '', /Deload in 2 weeks · Week 3/);

  const state = makeState({ wellnessLog: [] });
  const overview = { missedCount: 1 };
  const missed = buildHomeFallbackInsight({ state, program, overview, hybridModel: null, readiness: null });
  assert.equal(missed?.link?.action, 'switch-tab');
  assert.match(missed?.action || '', /1 planned session missed this week/);

  const improvement = buildHomeFallbackInsight({
    state, program,
    hybridModel: { strength: { topChange: { exerciseName: 'Barbell Bench Press', deltaKg: 2.5 } } },
    overview: { missedCount: 0 },
  });
  assert.equal(improvement?.link?.action, 'open-analytics');
  assert.match(improvement?.evidence || '', /Barbell Bench Press e1RM \+2\.5 kg vs last week/);

  const milestoneInsight = buildHomeFallbackInsight({ state, program, hybridModel: null, overview: { missedCount: 0 }, readiness: null });
  assert.equal(milestoneInsight?.link?.action, 'open-program-detail');
  assert.match(milestoneInsight?.action || '', /Deload in 2 weeks/);

  const recovery = buildHomeFallbackInsight({
    state, program: null,
    readiness: { hasData: true, score: 90, confidence: 'low', evidence: [{ key: 'load', label: 'Training load balance' }] },
    overview: { missedCount: 0 }, today: TODAY,
  });
  assert.equal(recovery?.link?.action, 'open-wellness-checkin');
  assert.match(recovery?.evidence || '', /Only Training load balance is available today/);
  assert.ok(recovery?.link);
});
