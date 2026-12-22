// =============================================================================
// ONE WEEKLY PROGRESS RULE ACROSS HOME, PLANS, PULSE AND HISTORY
//
// docs/UI_REVIEW.md Slice 5. The same moment used to read three ways: Home
// counted any slot on a planned date, Plans counted Finish, Pulse counted any
// session. The owner decision is modality-aware:
//
//   lifting day -> strength work; run day -> a non-walk run; hybrid -> either.
//   logged = required work exists; finished = explicit Finish (or a saved run).
//
// This fixture deliberately contains every edge:
//   Mon  lifting, sets ticked + explicit in_progress  -> logged, not finished
//   Tue  run day, walk only                           -> not logged
//   Wed  lifting day, run only                        -> not logged
//   Thu  rest
//   Fri  lifting, explicitly finished                 -> logged + finished
//   Sat  rest
//   Sun  run day, future                              -> planned, not elapsed
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildHomeWeekStrip, weekProgressLabels } from '../js/home/week-strip.js';
import { buildActivePlanBanner } from '../js/programs/active-plan-banner.js';
import { buildPulseModel, plannedDaysLabel } from '../js/analytics/pulse.js';
import { buildActivityHistory } from '../js/activities/model.js';
import { buildBlockReview } from '../js/analytics/block-review.js';
import { plannedDayProgress } from '../js/analytics/plan-progress.js';
import { indexSlotsByDate } from '../js/analytics/weekly-aggregate.js';

const set = (w, r = 5) => ({ c: true, w: String(w), r: String(r) });
const program = {
  id: 'cross_week', name: 'Cross Week', totalWeeks: 4,
  days: {
    mon: { title: 'Push', lifts: ['Bench Press'], runs: 'Rest' },
    tue: { title: 'Easy Run', lifts: [], runs: 'Easy 5 km' },
    wed: { title: 'Pull', lifts: ['Row'], runs: 'Rest' },
    thu: { title: 'Rest', lifts: [], runs: 'Rest' },
    fri: { title: 'Press', lifts: ['Press'], runs: 'Rest' },
    sat: { title: 'Rest', lifts: [], runs: 'Rest' },
    sun: { title: 'Long Run', lifts: [], runs: 'Long run' },
  },
  weeklyVolModifiers: { '1': { sets: 1, reps: 5, intensityLabel: 'Working Sets' } },
};

const state = {
  currentWeek: '1',
  activeProgramId: program.id,
  activeActivationId: 'act',
  settings: { weekStartDay: 'mon', weightUnit: 'kg' },
  weeks: {
    '1': {
      activationId: 'act', programId: program.id,
      dates: { mon: '2026-11-23', tue: '2026-11-24', wed: '2026-11-25', fri: '2026-11-27' },
      lifts: {
        mon: { 'Bench Press': [set(100)] },       // ticked, not Finish-ed
        wed: { Row: [{ w: '60', r: '8', c: false }] },
        fri: { Press: [set(50)] },
      },
      // Tuesday is a planned RUN day: the walk must not satisfy it.
      runSessions: {
        tue: [{ sessionId: 'walk', localDate: '2026-11-24', type: 'walk', dist: '3', time: '30:00' }],
        // Wednesday is a planned LIFT day: the run is activity, not the session.
        wed: [{ sessionId: 'run', localDate: '2026-11-25', type: 'run', dist: '5', time: '25:00' }],
      },
      sessionStatus: { mon: 'in_progress', fri: 'finished' },
      sessionSummary: {},
    },
  },
};

const TODAY = '2026-11-27'; // Friday

test('Home, Plans and Pulse agree on logged 2 and finished 1', () => {
  const strip = buildHomeWeekStrip({ state, program, today: TODAY });
  assert.equal(strip.plannedCount, 5);
  assert.equal(strip.loggedCount, 2, 'Mon strength + Fri finished; the run-only Wed and walk-only Tue do not count');
  assert.equal(strip.finishedCount, 1, 'only Friday has Finish');
  assert.equal(strip.doneCount, 2, 'doneCount remains the logged count for older callers');
  assert.deepEqual(weekProgressLabels(strip), {
    logged: '2 of 5 planned days logged',
    finished: '1 of 5 planned days finished',
  });

  const banner = buildActivePlanBanner({
    state,
    program,
    catalog: { durationWeeks: 4 },
    now: new Date('2026-11-27T09:00:00+11:00'),
    tz: 'Australia/Sydney',
  });
  assert.equal(banner.thisWeek.logged, 2, 'Plans reads the same modality-aware logged rule');
  assert.equal(banner.thisWeek.done, 1, 'Plans reports finished, not logged');
  assert.equal(banner.thisWeek.label, '1 of 5 sessions finished this week');

  const pulse = buildPulseModel(state, { todayISO: TODAY, program });
  assert.equal(pulse.completedPlannedDays, 2, 'Pulse counts the same two planned days as logged');
  assert.equal(pulse.plannedDaysElapsed, 4, 'Mon–Fri planned days elapsed; Sunday is future');
  assert.equal(plannedDaysLabel(pulse), '2 of 4 planned days logged');
});

test('a walk never satisfies a run day and a run never satisfies a lifting-only day', () => {
  const strip = buildHomeWeekStrip({ state, program, today: TODAY });
  const byDay = Object.fromEntries(strip.days.map((day) => [day.day, day]));
  assert.equal(byDay.tue.logged, false, 'Tuesday walk is not the planned run');
  assert.equal(byDay.tue.status, 'missed', 'a walk-only planned run day is not done');
  assert.equal(byDay.wed.logged, false, 'Wednesday run is not the planned lift');
  assert.equal(byDay.wed.status, 'missed');
  assert.equal(byDay.mon.logged, true, 'ticked lifting work is logged');
  assert.equal(byDay.mon.finished, false, 'ticked without Finish is not finished');
  assert.equal(byDay.fri.finished, true);
  assert.equal(byDay.thu.status, 'rest');
  assert.equal(byDay.sun.status, 'planned');
});

test('History keeps the non-planned activity as its own real record', () => {
  const rows = buildActivityHistory(state, { programLookup: () => program });
  const walk = rows.find((row) => row.kind === 'run' && row.title === 'Run');
  const run = rows.filter((row) => row.kind === 'run');
  assert.equal(run.length, 2, 'the walk and the run are both history');
  assert.ok(walk, 'the walk row survives');
  const strength = rows.filter((row) => row.kind === 'strength');
  assert.equal(strength.length, 2, 'the two lifting days are history');
});

test('a saved run satisfies a planned run day and finishes it', () => {
  const withRun = structuredClone(state);
  withRun.weeks['1'].runSessions.tue = [
    { sessionId: 'run-tue', localDate: '2026-11-24', type: 'run', dist: '5', time: '25:00' },
  ];
  const strip = buildHomeWeekStrip({ state: withRun, program, today: TODAY });
  const tue = strip.days.find((day) => day.day === 'tue');
  assert.equal(tue.logged, true, 'a real run is the planned run');
  assert.equal(tue.finished, true, 'a run-only day is finished by its saved run');
  assert.equal(strip.loggedCount, 3);

  const pulse = buildPulseModel(withRun, { todayISO: TODAY, program });
  assert.equal(pulse.completedPlannedDays, 3);
  assert.equal(plannedDaysLabel(pulse), '3 of 4 planned days logged');
});

test('a hybrid day is logged by either required component, and finished by Finish', () => {
  const hybridProgram = {
    id: 'hybrid_day', name: 'Hybrid Day', totalWeeks: 1,
    days: {
      mon: { title: 'Lift + Run', lifts: ['Squat'], runs: '3 km easy' },
      tue: { title: 'Rest', lifts: [], runs: 'Rest' },
      wed: { title: 'Rest', lifts: [], runs: 'Rest' },
      thu: { title: 'Rest', lifts: [], runs: 'Rest' },
      fri: { title: 'Rest', lifts: [], runs: 'Rest' },
      sat: { title: 'Rest', lifts: [], runs: 'Rest' },
      sun: { title: 'Rest', lifts: [], runs: 'Rest' },
    },
  };
  const runOnly = {
    currentWeek: '1', activeProgramId: 'hybrid_day', activeActivationId: 'act',
    settings: { weekStartDay: 'mon' },
    weeks: { '1': {
      activationId: 'act', programId: 'hybrid_day',
      dates: { mon: '2026-11-23' },
      lifts: {},
      runSessions: { mon: [{ sessionId: 'r1', localDate: '2026-11-23', type: 'run', dist: '3', time: '18:00' }] },
    } },
  };
  const runStrip = buildHomeWeekStrip({ state: runOnly, program: hybridProgram, today: '2026-11-27' });
  const runDay = runStrip.days.find((day) => day.day === 'mon');
  assert.equal(runDay.logged, true, 'the run half logs the hybrid day');
  assert.equal(runDay.finished, false, 'the lifting half was never Finished');

  const liftOnly = structuredClone(runOnly);
  liftOnly.weeks['1'].runSessions = {};
  liftOnly.weeks['1'].lifts = { mon: { Squat: [set(100)] } };
  liftOnly.weeks['1'].sessionStatus = { mon: 'finished' };
  const liftStrip = buildHomeWeekStrip({ state: liftOnly, program: hybridProgram, today: '2026-11-27' });
  const liftDay = liftStrip.days.find((day) => day.day === 'mon');
  assert.equal(liftDay.logged, true, 'the strength half logs the hybrid day');
  assert.equal(liftDay.finished, true, 'Finish is the lifecycle for the strength half');
});

test('a moved day is evaluated on its target date, and its own weekday reads rest', () => {
  const moved = structuredClone(state);
  moved.weekSchedule = { '2026-11-23': { mon: '2026-11-26' } };
  moved.weeks['1'].dates = { mon: '2026-11-26' };
  moved.weeks['1'].lifts = { mon: { 'Bench Press': [set(100)] } };
  moved.weeks['1'].runSessions = {};
  moved.weeks['1'].sessionStatus = { mon: 'finished' };

  const strip = buildHomeWeekStrip({ state: moved, program, today: TODAY });
  const byDay = Object.fromEntries(strip.days.map((day) => [day.day, day]));
  assert.equal(byDay.mon.status, 'rest', 'the moved-away weekday carries no plan');
  assert.equal(byDay.mon.planned, false);
  assert.equal(byDay.thu.logged, true, 'the target date carries Monday’s session');
  assert.equal(byDay.thu.programDay, 'mon');
  assert.equal(byDay.thu.moved, true);
  assert.equal(strip.finishedCount, 1);

  const pulse = buildPulseModel(moved, { todayISO: TODAY, program });
  assert.equal(pulse.plannedDaysElapsed, 4, 'the moved day is still one planned day');
  assert.equal(pulse.completedPlannedDays, 1, 'Pulse finds it on the target date');
});

test('same-date work from a different slot, one-off or activation does not earn planned-session credit', () => {
  const fixture = structuredClone(state);
  fixture.weeks['1'].dates = { fri: '2026-11-25' };
  fixture.weeks['1'].lifts = { fri: { Press: [set(50)] } };
  fixture.weeks['1'].runSessions = {};
  fixture.weeks['session:independent'] = {
    sessionId: 'independent', dates: { wed: '2026-11-25' }, lifts: { wed: { Row: [set(70)] } },
    sessionStatus: { wed: 'finished' },
  };
  fixture.weeks['arch:prior'] = {
    programId: program.id, activationId: 'prior', dates: { wed: '2026-11-25' },
    lifts: { wed: { Row: [set(90)] } }, sessionStatus: { wed: 'finished' },
  };
  const strip = buildHomeWeekStrip({ state: fixture, program, today: TODAY });
  const wednesday = strip.days.find(day => day.day === 'wed');
  assert.equal(wednesday.hasActivity, true);
  assert.equal(wednesday.logged, false);
  assert.equal(strip.finishedCount, 0);
  assert.equal(buildPulseModel(fixture, { todayISO: TODAY, program }).completedPlannedDays, 0);

  fixture.weeks['1'].dates.wed = '2026-11-25';
  fixture.weeks['1'].lifts.wed = { Row: [set(40)] };
  fixture.weeks['1'].sessionStatus.wed = 'finished';
  const slots = indexSlotsByDate(fixture).allByDate.get('2026-11-25');
  assert.equal(slots.length, 4);
  assert.equal(buildHomeWeekStrip({ state: fixture, program, today: TODAY }).finishedCount, 1);
});

test('the labels are singular for one day and honest for none', () => {
  assert.equal(plannedDaysLabel({ completedPlannedDays: 1, plannedDaysElapsed: 1, adherencePct: 100 }),
    '1 of 1 planned day logged');
  assert.equal(plannedDaysLabel({ completedPlannedDays: 0, plannedDaysElapsed: 0, adherencePct: null }), '');
  assert.deepEqual(weekProgressLabels({ loggedCount: 1, finishedCount: 0, plannedCount: 1 }), {
    logged: '1 of 1 planned day logged',
    finished: '0 of 1 planned day finished',
  });
  assert.deepEqual(weekProgressLabels({ loggedCount: 0, finishedCount: 0, plannedCount: 0 }), {
    logged: 'Recovery week',
    finished: '',
  });
});


test('Block Review uses the same modality-aware strength attendance as Home and Pulse', () => {
  const blockProgram = {
    id: 'cross_block', name: 'Cross Block', totalWeeks: 8,
    days: {
      mon: { title: 'Push', lifts: ['Bench Press'], runs: 'Rest' },
      tue: { title: 'Rest', lifts: [], runs: 'Rest' },
      wed: { title: 'Rest', lifts: [], runs: 'Rest' },
      thu: { title: 'Rest', lifts: [], runs: 'Rest' },
      fri: { title: 'Rest', lifts: [], runs: 'Rest' },
      sat: { title: 'Rest', lifts: [], runs: 'Rest' },
      sun: { title: 'Rest', lifts: [], runs: 'Rest' },
    },
    weeklyVolModifiers: { '1': { sets: 3, reps: 5, intensityLabel: 'Working Sets' } },
  };
  const blockState = {
    currentWeek: '5', weekStartedAt: '2026-11-23',
    activeProgramId: 'cross_block', activeActivationId: 'act_block',
    activations: [{ id: 'act_block', programId: 'cross_block', startWeek: 1, startedAt: '2026-10-26T09:00:00Z', status: 'active' }],
    settings: { weekStartDay: 'mon', weightUnit: 'kg' },
    weeks: {
      '1': {
        activationId: 'act_block', programId: 'cross_block',
        dates: { mon: '2026-10-26' }, lifts: {},
        runSessions: { mon: [{ sessionId: 'run-on-lift-day', localDate: '2026-10-26', type: 'run', dist: '5', time: '25:00' }] },
        sessionStatus: { mon: 'finished' }, runs: {}, gymStats: {},
      },
    },
  };
  const index = indexSlotsByDate(blockState);
  const slots = index.allByDate.get('2026-10-26') || [];
  const progress = plannedDayProgress({
    state: blockState,
    program: blockProgram,
    blueprint: blockProgram.days.mon,
    slots,
  });
  assert.equal(progress.logged, false, 'a run on a lifting day is not the planned strength work');

  const review = buildBlockReview(blockState, { todayISO: '2026-11-25', program: blockProgram, checks: [] });
  assert.equal(review.schedule.rows.find((row) => row.dateISO === '2026-10-26').status, 'missed');
  assert.equal(review.schedule.logged, 0);
});
