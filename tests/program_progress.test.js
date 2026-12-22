// Programme progress model: duration elapsed vs programme adherence vs weekly
// session completion, including skipped weeks, paused runs, early/mid-week
// activation, first/final weeks and completed programmes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { addDaysISO } from '../js/dates.js';
import { buildProgramProgress } from '../js/programs/program-progress.js';
import { buildActivePlanBanner } from '../js/programs/active-plan-banner.js';

const TZ = 'Australia/Sydney';
const MONDAY = '2026-08-03';
const OFFSETS = { mon: 0, tue: 1, wed: 2, thu: 3, fri: 4, sat: 5, sun: 6 };

const program = {
  id: 'p1',
  name: 'Progress Plan',
  totalWeeks: 8,
  days: {
    mon: { title: 'Push', lifts: ['Bench Press'], runs: 'Rest' },
    tue: { title: 'Rest', lifts: [], runs: 'Rest' },
    wed: { title: 'Pull', lifts: ['Barbell Row'], runs: 'Rest' },
    thu: { title: 'Rest', lifts: [], runs: 'Rest' },
    fri: { title: 'Legs', lifts: ['Back Squat'], runs: 'Rest' },
    sat: { title: 'Rest', lifts: [], runs: 'Rest' },
    sun: { title: 'Rest', lifts: [], runs: 'Rest' },
  },
};
const set = () => ({ c: true, w: '60', r: '5' });

function loggedWeek(startISO, days = ['mon', 'wed', 'fri']) {
  const dates = {};
  const lifts = {};
  const liftOrder = {};
  const sessionStatus = {};
  for (const day of days) {
    dates[day] = addDaysISO(startISO, OFFSETS[day]);
    const lift = day === 'mon' ? 'Bench Press' : day === 'wed' ? 'Barbell Row' : 'Back Squat';
    lifts[day] = { [lift]: [set(), set()] };
    liftOrder[day] = [lift];
    sessionStatus[day] = 'finished';
  }
  return {
    activationId: 'a1', programId: 'p1', weekStart: startISO,
    dates, lifts, liftOrder, liftMeta: {}, runs: {}, runSessions: {},
    notes: {}, gymRpe: {}, gymStats: {}, bodyWeight: {}, sessionStatus, sessionSummary: {},
  };
}

function makeState({ currentWeek, weekStartedAt, activation, weeks = {}, completions = [] }) {
  return {
    currentWeek: String(currentWeek),
    activeProgramId: 'p1',
    activeActivationId: activation?.id || 'a1',
    activations: activation ? [activation] : [],
    weekStartedAt,
    settings: { weekStartDay: 'mon' },
    weeks,
    programLibrary: { completions },
  };
}

const nowAt = (dateISO, hour = 9) => new Date(`${dateISO}T${String(hour).padStart(2, '0')}:00:00+10:00`);

test('first week: duration is 0% of the block, not 13%, while due-session adherence is separate', () => {
  const activation = {
    id: 'a1', programId: 'p1', startWeek: 1, status: 'active',
    startedAt: `${MONDAY}T08:00:00+10:00`,
  };
  const state = makeState({ currentWeek: 1, weekStartedAt: MONDAY, activation, weeks: {} });
  // Tuesday: Monday's planned session is overdue and unlogged; Wednesday/Friday are future.
  const progress = buildProgramProgress({ state, program, now: nowAt('2026-08-04'), tz: TZ });
  assert.equal(progress.status, 'active');
  assert.deepEqual(
    {
      current: progress.duration.current,
      total: progress.duration.total,
      weeksFinished: progress.duration.weeksFinished,
      pct: progress.duration.pct,
      label: progress.duration.label,
      caption: progress.duration.caption,
      pctLabel: progress.duration.pctLabel,
      completed: progress.duration.completed,
    },
    {
      current: 1, total: 8, weeksFinished: 0, pct: 0,
      label: 'Week 1 of 8', caption: '0 of 8 weeks finished',
      pctLabel: '0% elapsed · 0 of 8 weeks finished', completed: false,
    },
  );
  assert.equal(progress.adherence.planned, 1, 'only Monday is due; Wed/Fri are still ahead');
  assert.equal(progress.adherence.logged, 0);
  assert.equal(progress.adherence.pct, 0);
  assert.equal(progress.adherence.label, '0% · 0 of 1 session logged');

  // After logging Monday's session the first-week adherence moves, while the
  // block duration remains honestly 0 of 8 weeks finished.
  const logged = makeState({
    currentWeek: 1, weekStartedAt: MONDAY, activation,
    weeks: { '1': loggedWeek(MONDAY, ['mon']) },
  });
  const after = buildProgramProgress({ state: logged, program, now: nowAt('2026-08-04'), tz: TZ });
  assert.equal(after.duration.pct, 0);
  assert.equal(after.adherence.pct, 100);
  assert.equal(after.adherence.label, '100% · 1 of 1 session logged');
});

test('mid-week early activation does not penalise planned days before activation began', () => {
  const activation = {
    id: 'a1', programId: 'p1', startWeek: 1, status: 'active',
    startedAt: `2026-08-05T08:00:00+10:00`, // Wednesday of week 1
  };
  const week = loggedWeek(MONDAY, ['wed', 'fri']);
  week.dates.fri = '2026-08-07';
  const state = makeState({
    currentWeek: 1, weekStartedAt: MONDAY, activation, weeks: { '1': week },
  });
  const progress = buildProgramProgress({ state, program, now: nowAt('2026-08-07'), tz: TZ });
  assert.equal(progress.adherence.planned, 2, 'Monday before activation is excluded; Wed/Fri count');
  assert.equal(progress.adherence.logged, 2);
  assert.equal(progress.adherence.pct, 100);
  assert.equal(progress.duration.pct, 0, 'still Week 1 of 8');

  // Without the Wednesday log, only Wednesday is overdue — Monday never counts.
  const unlogged = makeState({
    currentWeek: 1, weekStartedAt: MONDAY, activation,
    weeks: { '1': { activationId: 'a1', programId: 'p1', weekStart: MONDAY, dates: {}, lifts: {}, runSessions: {}, sessionStatus: {} } },
  });
  const missed = buildProgramProgress({ state: unlogged, program, now: nowAt('2026-08-07'), tz: TZ });
  assert.equal(missed.adherence.planned, 1);
  assert.equal(missed.adherence.pct, 0);
  assert.equal(missed.adherence.label, '0% · 0 of 1 session logged');
});

test('starting at a later week ("Keep Week 5") measures block duration but only this run\'s adherence', () => {
  const start = '2026-08-03';
  const activation = {
    id: 'a1', programId: 'p1', startWeek: 5, status: 'active',
    startedAt: `${start}T08:00:00+10:00`,
  };
  const state = makeState({
    currentWeek: 5, weekStartedAt: start, activation,
    weeks: { '5': loggedWeek(start, ['mon']) },
  });
  const progress = buildProgramProgress({ state, program, now: nowAt('2026-08-04'), tz: TZ });
  assert.equal(progress.duration.label, 'Week 5 of 8');
  assert.equal(progress.duration.weeksFinished, 4);
  assert.equal(progress.duration.pct, 50, 'four weeks of the eight-week block have elapsed');
  assert.equal(progress.duration.pctLabel, '50% elapsed · 4 of 8 weeks finished');
  assert.equal(progress.adherence.planned, 1, 'weeks 1–4 before the activation start are not counted');
  assert.equal(progress.adherence.logged, 1);
  assert.equal(progress.adherence.pct, 100);
});

test('skipped weeks advance duration while lowering programme adherence', () => {
  const activation = {
    id: 'a1', programId: 'p1', startWeek: 1, status: 'active',
    startedAt: '2026-07-13T08:00:00+10:00',
  };
  const skipped = loggedWeek('2026-07-20', []);
  skipped.dates = {};
  const skippedAgain = loggedWeek('2026-07-27', []);
  skippedAgain.dates = {};
  const state = makeState({
    currentWeek: 4, weekStartedAt: MONDAY, activation,
    weeks: {
      '1': loggedWeek('2026-07-13', ['mon', 'wed', 'fri']),
      '2': skipped,
      '3': skippedAgain,
    },
  });
  const progress = buildProgramProgress({ state, program, now: nowAt(MONDAY), tz: TZ });
  assert.equal(progress.duration.label, 'Week 4 of 8');
  assert.equal(progress.duration.weeksFinished, 3);
  assert.equal(progress.duration.pct, 38);
  assert.equal(progress.duration.caption, '3 of 8 weeks finished');
  assert.equal(progress.adherence.planned, 9, 'three planned sessions in each of weeks 1–3; Monday of week 4 is still pending');
  assert.equal(progress.adherence.logged, 3);
  assert.equal(progress.adherence.pct, 33);
  assert.equal(progress.adherence.label, '33% · 3 of 9 sessions logged');
});

test('paused runs stop at the paused week and cutoff date; resuming does not add future weeks', () => {
  const activation = {
    id: 'a1', programId: 'p1', startWeek: 4, status: 'paused', lastWeek: 4,
    startedAt: `${MONDAY}T08:00:00+10:00`,
    pausedAt: `2026-08-05T09:00:00+10:00`, // Wednesday
  };
  const state = makeState({
    currentWeek: 4, weekStartedAt: MONDAY, activation,
    weeks: { '4': loggedWeek(MONDAY, ['mon']) },
  });
  const progress = buildProgramProgress({ state, program, now: nowAt('2026-08-07'), tz: TZ });
  assert.equal(progress.status, 'paused');
  assert.equal(progress.duration.paused, true);
  assert.equal(progress.duration.label, 'Week 4 of 8');
  assert.equal(progress.duration.weeksFinished, 3);
  assert.equal(progress.duration.pct, 38);
  assert.equal(progress.adherence.planned, 2, 'Monday logged + Wednesday due on pause day; Friday after the pause is excluded');
  assert.equal(progress.adherence.logged, 1);
  assert.equal(progress.adherence.pct, 50);
  assert.equal(progress.adherence.label, '50% · 1 of 2 sessions logged');

  const resumed = makeState({
    currentWeek: 4, weekStartedAt: MONDAY,
    activation: {
      ...activation, status: 'active', resumeCount: 1, resumedAt: `2026-08-06T09:00:00+10:00`,
    },
    weeks: { '4': loggedWeek(MONDAY, ['mon']) },
  });
  const afterResume = buildProgramProgress({ state: resumed, program, now: nowAt('2026-08-07'), tz: TZ });
  assert.equal(afterResume.status, 'active');
  assert.equal(afterResume.duration.pct, 38);
  assert.equal(afterResume.adherence.planned, 2, 'Friday is today and still pending; Monday/Wednesday count');
  assert.equal(afterResume.adherence.logged, 1);
  assert.equal(afterResume.adherence.pct, 50);
});

test('final week is 7 of 8 until completed; completion is 100% duration with its own adherence', () => {
  const start = MONDAY;
  const activation = {
    id: 'a1', programId: 'p1', startWeek: 8, status: 'active',
    startedAt: `${start}T08:00:00+10:00`,
  };
  const state = makeState({
    currentWeek: 8, weekStartedAt: start, activation,
    weeks: { '8': loggedWeek(start, ['mon', 'wed']) },
  });
  // Sunday at the end of Week 8: Monday/Wednesday logged, Friday missed.
  const finalWeek = buildProgramProgress({ state, program, now: nowAt('2026-08-09', 18), tz: TZ });
  assert.equal(finalWeek.status, 'active');
  assert.equal(finalWeek.duration.label, 'Week 8 of 8');
  assert.equal(finalWeek.duration.weeksFinished, 7);
  assert.equal(finalWeek.duration.pct, 88);
  assert.equal(finalWeek.duration.caption, '7 of 8 weeks finished');
  assert.equal(finalWeek.duration.completed, false);
  assert.equal(finalWeek.adherence.pct, 67);
  assert.equal(finalWeek.adherence.label, '67% · 2 of 3 sessions logged');

  const completed = makeState({
    currentWeek: 8, weekStartedAt: start, activation,
    weeks: { '8': loggedWeek(start, ['mon', 'wed']) },
    completions: [{ programId: 'p1', weeksCompleted: 8, completedAt: '2026-08-09T18:00:00+10:00' }],
  });
  const done = buildProgramProgress({ state: completed, program, now: nowAt('2026-08-09', 18), tz: TZ });
  assert.equal(done.status, 'completed');
  assert.equal(done.duration.completed, true);
  assert.equal(done.duration.label, 'Completed');
  assert.equal(done.duration.pct, 100);
  assert.equal(done.duration.weeksFinished, 8);
  assert.equal(done.duration.caption, '8 of 8 weeks finished');
  assert.equal(done.duration.pctLabel, '100% completed · 8 of 8 weeks finished');
  assert.match(done.duration.ariaLabel, /completed/i);
  assert.equal(done.adherence.pct, 67, 'completion does not fabricate 100% adherence');
  assert.equal(done.adherence.label, '67% · 2 of 3 sessions logged');
});

test('the active-plan banner exposes distinct duration, adherence and weekly session completion fields', () => {
  const state = makeState({ currentWeek: 3, weeks: { '3': {} } });
  const model = buildActivePlanBanner({
    state, program, catalog: { durationWeeks: 8 },
    now: nowAt(MONDAY), tz: TZ,
  });
  assert.equal(model.week.pct, 25, 'week 3 of 8 = 2 finished weeks');
  assert.equal(model.week.label, 'Week 3 of 8');
  assert.equal(model.week.caption, '2 of 8 weeks finished');
  assert.equal(model.week.pctLabel, '25% elapsed · 2 of 8 weeks finished');
  assert.equal(model.progressStatus, 'active');
  assert.equal(model.adherence.label, 'No sessions due yet', 'Monday of the current week has nothing overdue yet');
  assert.equal(model.thisWeek.label, '0 of 3 sessions finished this week');
});
