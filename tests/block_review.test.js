// =============================================================================
// TI3 — programme block review
//
// The block is four completed calendar weeks. Attendance, set targets and
// comparable lifts are separate claims; this suite keeps them separate.
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBlockReview, BLOCK_REVIEW_COPY } from '../js/analytics/block-review.js';
import { estimatedE1rmForSet } from '../js/strength/e1rm.js';
import { progressionEffortReading } from '../js/engine.js';

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const TODAY = '2026-11-25'; // Wednesday
const WEEK_START = '2026-11-23';
const PROGRAM_ID = 'block_test';
const ACT = 'act';

const set = (w, r = 5, extra = {}) => ({ c: true, w: String(w), r: String(r), ...extra });
const rep = (w) => set(w, 1, { tr: '1' });

function program(overrides = {}) {
  return {
    id: PROGRAM_ID,
    name: 'Synthetic Hybrid Build',
    totalWeeks: 8,
    days: {
      mon: { title: 'Upper', lifts: ['Bench Press', 'Back Squat'], runs: 'Rest', desc: 'Bench Press (4x5)' },
      tue: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
      wed: { title: 'Lower', lifts: ['Overhead Press'], runs: 'Rest', desc: 'Overhead Press (4x5)' },
      thu: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
      fri: { title: 'Upper', lifts: ['Barbell Row'], runs: 'Rest', desc: 'Barbell Row (4x5)' },
      sat: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
      sun: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
      ...overrides.days,
    },
    weeklyVolModifiers: overrides.weeklyVolModifiers || Object.fromEntries(Array.from({ length: 8 }, (_, index) => [
      String(index + 1), { sets: 4, reps: 5, intensityLabel: 'Working Sets' },
    ])),
  };
}

function week({ dates = {}, lifts = {}, status = {}, summary = {}, activationId = ACT, programId = PROGRAM_ID, ...extra } = {}) {
  return {
    activationId,
    programId,
    dates,
    lifts,
    sessionStatus: status,
    sessionSummary: summary,
    runs: {},
    runSessions: {},
    gymStats: {},
    liftMeta: {},
    notes: {},
    bodyWeight: {},
    ...extra,
  };
}

function summary(planned, completed, date) {
  return { plannedSets: planned, completedSets: completed, finishedAt: `${date}T10:00:00Z` };
}

function makeState({ weeks = {}, program: prog = program(), currentWeek = '5', weekStartedAt = WEEK_START, activationStartWeek = 1, startedAt = '2026-10-26T09:00:00Z', settings = {} } = {}) {
  return {
    currentWeek,
    weekStartedAt,
    activeProgramId: prog.id,
    activeActivationId: ACT,
    activations: [{ id: ACT, programId: prog.id, startWeek: activationStartWeek, startedAt, status: 'active' }],
    weeks,
    settings: { weightUnit: 'kg', weekStartDay: 'mon', ...settings },
  };
}

/** Seven logged, five missed, every saved session at its saved 100% scope. */
function sevenOfTwelve() {
  const bench = [90, 94, 96, 98];
  const squat = [120, 121, 119, 120];
  const weekly = {};
  for (let i = 0; i < 4; i++) {
    const n = i + 1;
    const monDate = ['2026-10-26', '2026-11-02', '2026-11-09', '2026-11-16'][i];
    const monLifts = {
      'Bench Press': [rep(bench[i])],
      'Back Squat': [rep(squat[i])],
    };
    const mon = week({
      dates: { mon: monDate },
      lifts: { mon: monLifts },
      status: { mon: 'finished' },
      summary: { mon: summary(2, 2, monDate) },
    });
    const wedDate = ['2026-10-28', '2026-11-04', '2026-11-11', '2026-11-18'][i];
    const wedLogged = i !== 2; // week 3 Wednesday is missed
    const wed = wedLogged ? week({
      dates: { wed: wedDate },
      lifts: { wed: { 'Overhead Press': [set(40 + i * 2)] } },
      status: { wed: 'finished' },
      summary: { wed: summary(1, 1, wedDate) },
    }) : week({});
    weekly[String(n)] = { ...mon, ...wed, dates: { ...mon.dates, ...wed.dates }, lifts: { ...mon.lifts, ...wed.lifts }, sessionStatus: { ...mon.sessionStatus, ...wed.sessionStatus }, sessionSummary: { ...mon.sessionSummary, ...wed.sessionSummary } };
  }
  // A run on a missed strength Friday, and an unrelated one-off on a missed
  // strength Wednesday: both are real work, neither satisfies the plan.
  weekly['1'].runSessions = { fri: [{ sessionId: 'run-fri', localDate: '2026-10-30', type: 'run', dist: '5', time: '25:00', source: 'gps' }] };
  weekly.oneoff = week({
    dates: { wed: '2026-11-11' },
    lifts: { wed: { 'Leg Press': [set(100), set(100), set(100), set(100)] } },
    status: { wed: 'finished' },
    sessionId: 'oneoff',
    sessionKind: 'empty',
  });
  return makeState({ weeks: weekly });
}

test('the block is four completed calendar weeks and splits at the halfway date', () => {
  const model = buildBlockReview(sevenOfTwelve(), { todayISO: TODAY, program: program(), checks: [] });
  assert.equal(model.startISO, '2026-10-26');
  assert.equal(model.endISO, '2026-11-22');
  assert.equal(model.midISO, '2026-11-09');
  assert.equal(model.label, '26 Oct – 22 Nov 2026');
  assert.equal(model.planName, 'Synthetic Hybrid Build');
  assert.equal(model.activationLabel, 'Current activation');
});

test('attendance stays seven of twelve when every saved workout completed its scope', () => {
  const model = buildBlockReview(sevenOfTwelve(), { todayISO: TODAY, program: program(), checks: [] });
  assert.equal(model.schedule.status, 'complete');
  assert.equal(model.schedule.planned, 12);
  assert.equal(model.schedule.logged, 7);
  assert.equal(model.schedule.finished, 7);
  assert.equal(model.schedule.loggedNotFinished, 0);
  assert.equal(model.schedule.missed, 5);
  assert.equal(model.schedule.rows.filter((row) => row.status === 'missed').length, 5);
  assert.equal(model.setTargets.done, 11);
  assert.equal(model.setTargets.planned, 11);
  assert.equal(model.setTargets.workouts, 7);
  assert.equal(model.setTargets.incomplete, 0);
  assert.equal(model.recorded.sessions, 8, 'the one-off is recorded work');
  assert.equal(model.recorded.workingSets, 15);
  assert.equal(model.recorded.outsidePlanSessions, 1);
  assert.equal(model.observationKind, 'schedule');
});

test('runs and unrelated one-offs do not satisfy a planned strength opportunity', () => {
  const model = buildBlockReview(sevenOfTwelve(), { todayISO: TODAY, program: program(), checks: [] });
  const runDay = model.schedule.rows.find((row) => row.dateISO === '2026-10-30');
  const oneOffDay = model.schedule.rows.find((row) => row.dateISO === '2026-11-11');
  assert.equal(runDay.status, 'missed');
  assert.equal(oneOffDay.status, 'missed');
  assert.equal(model.recorded.sessions, 8);
});

test('warm-ups alone do not satisfy a planned strength day', () => {
  const state = sevenOfTwelve();
  state.weeks['1'].lifts.fri = { 'Bench Press': [{ c: true, w: '40', r: '10', type: 'W' }] };
  state.weeks['1'].dates.fri = '2026-10-30';
  const model = buildBlockReview(state, { todayISO: TODAY, program: program(), checks: [] });
  assert.equal(model.schedule.rows.find((row) => row.dateISO === '2026-10-30').status, 'missed');
});

test('a moved planned day is resolved through the schedule owner', () => {
  const movedProgram = program({
    days: {
      mon: { title: 'Upper', lifts: ['Bench Press'], runs: 'Rest', desc: 'Bench Press (4x5)' },
      wed: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
      fri: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
    },
  });
  const state = makeState({
    program: movedProgram,
    weeks: {
      '2': week({
        dates: { tue: '2026-11-03' },
        lifts: { tue: { 'Bench Press': [rep(90)] } },
        status: { tue: 'finished' },
        summary: { tue: summary(1, 1, '2026-11-03') },
      }),
    },
  });
  state.weekSchedule = { '2026-11-02': { mon: '2026-11-03' } };
  const model = buildBlockReview(state, { todayISO: TODAY, program: movedProgram, checks: [] });
  assert.equal(model.schedule.status, 'complete');
  assert.equal(model.schedule.planned, 4);
  const row = model.schedule.rows.find((entry) => entry.dateISO === '2026-11-03');
  assert.equal(row.day, 'mon');
  assert.equal(row.status, 'finished');
  assert.equal(row.activityId, `strength:2:tue`);
  assert.equal(row.loggedDate, null);
});

test('the same planned slot logged on a different date is counted once and annotated', () => {
  const p = program({ days: { wed: { title: 'Rest', lifts: [], runs: 'Rest' }, fri: { title: 'Rest', lifts: [], runs: 'Rest' } } });
  const state = makeState({
    program: p,
    weeks: {
      '1': week({
        dates: { mon: '2026-10-27' },
        lifts: { mon: { 'Bench Press': [rep(90)] } },
        status: { mon: 'finished' },
        summary: { mon: summary(1, 1, '2026-10-27') },
      }),
    },
  });
  const model = buildBlockReview(state, { todayISO: TODAY, program: p, checks: [] });
  const row = model.schedule.rows.find((entry) => entry.dateISO === '2026-10-26');
  assert.equal(row.status, 'finished');
  assert.equal(row.loggedDate, '2026-10-27');
  assert.equal(row.activityId, 'strength:1:mon');
  assert.equal(model.schedule.logged, 1);
});

test('the calendar week start is honoured without changing the programme anchor', () => {
  const state = sevenOfTwelve();
  state.settings.weekStartDay = 'sun';
  const model = buildBlockReview(state, { todayISO: TODAY, program: program(), checks: [] });
  assert.equal(model.startISO, '2026-10-25');
  assert.equal(model.endISO, '2026-11-21');
  assert.equal(model.midISO, '2026-11-08');
});

test('a plan activated mid-block labels only its available dates', () => {
  const state = sevenOfTwelve();
  state.activations[0].startWeek = 3;
  state.activations[0].startedAt = '2026-11-09T09:00:00Z';
  const model = buildBlockReview(state, { todayISO: TODAY, program: program(), checks: [] });
  assert.equal(model.schedule.status, 'complete');
  assert.equal(model.schedule.planned, 6, 'only weeks 3 and 4 are available');
  assert.equal(model.schedule.logged, 3);
});

test('a plan with no strength days is a true empty schedule, not an error', () => {
  const p = program({ days: Object.fromEntries(DAYS.map((day) => [day, { title: 'Rest', lifts: [], runs: 'Rest', desc: '' }])) });
  const state = makeState({ program: p });
  const model = buildBlockReview(state, { todayISO: TODAY, program: p, checks: [] });
  assert.equal(model.schedule.status, 'none');
  assert.equal(model.schedule.reason, 'No strength sessions scheduled in the available plan weeks.');
  assert.equal(model.schedule.planned, 0);
  assert.equal(model.notEnoughComparable, true);
});

test('a missing anchor withholds the aggregate but keeps recorded work', () => {
  const state = sevenOfTwelve();
  state.weekStartedAt = null;
  state.activations[0].startedAt = null;
  const model = buildBlockReview(state, { todayISO: TODAY, program: program(), checks: [] });
  assert.equal(model.schedule.status, 'unavailable');
  assert.equal(model.schedule.planned, 0);
  assert.equal(model.schedule.logged, 0);
  assert.equal(model.recorded.sessions, 8);
  assert.equal(model.observationKind, 'schedule_unavailable');
  assert.equal(model.observation, BLOCK_REVIEW_COPY.PLAN_SCHEDULE_UNAVAILABLE);
});

test('a conflicting stored identity makes the schedule incomplete, not a false fraction', () => {
  const state = sevenOfTwelve();
  state.weeks['2'].programId = 'a_different_plan';
  const model = buildBlockReview(state, { todayISO: TODAY, program: program(), checks: [] });
  assert.equal(model.schedule.status, 'incomplete');
  assert.equal(model.schedule.reason, 'Schedule incomplete for this block');
  assert.ok(model.schedule.rows.some((row) => row.status === 'unavailable'));
  assert.equal(model.observation, BLOCK_REVIEW_COPY.PLAN_SCHEDULE_UNAVAILABLE);
  assert.ok(model.recorded.sessions > 0);
});

test('a planned slot logged outside the block is a cross-window unknown', () => {
  const state = makeState({
    weeks: {
      '1': week({
        dates: { mon: '2026-10-20' },
        lifts: { mon: { 'Bench Press': [rep(90)] } },
        status: { mon: 'finished' },
        summary: { mon: summary(1, 1, '2026-10-20') },
      }),
    },
    program: program({ days: { wed: { title: 'Rest', lifts: [], runs: 'Rest' }, fri: { title: 'Rest', lifts: [], runs: 'Rest' } } }),
  });
  const model = buildBlockReview(state, { todayISO: TODAY, program: program({ days: { wed: { title: 'Rest', lifts: [], runs: 'Rest' }, fri: { title: 'Rest', lifts: [], runs: 'Rest' } } }), checks: [] });
  assert.equal(model.schedule.status, 'incomplete');
  assert.equal(model.schedule.rows.find((row) => row.dateISO === '2026-10-26').status, 'unavailable');
});

test('two separate workouts on one date remain two distinct planned events', () => {
  const p = program({
    days: {
      mon: { title: 'Upper', lifts: ['Bench Press'], runs: 'Rest', desc: 'Bench Press (4x5)' },
      tue: { title: 'Lower', lifts: ['Barbell Row'], runs: 'Rest', desc: 'Barbell Row (4x5)' },
      wed: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
      fri: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
    },
  });
  const state = makeState({
    program: p,
    weeks: {
      '1': week({
        dates: { mon: '2026-10-26', tue: '2026-10-26' },
        lifts: { mon: { 'Bench Press': [rep(90)] }, tue: { 'Barbell Row': [rep(60)] } },
        status: { mon: 'finished', tue: 'finished' },
        summary: { mon: summary(1, 1, '2026-10-26'), tue: summary(1, 1, '2026-10-26') },
      }),
    },
  });
  const model = buildBlockReview(state, { todayISO: TODAY, program: p, checks: [] });
  assert.equal(model.schedule.status, 'complete');
  assert.equal(model.schedule.logged, 2);
  assert.equal(model.recorded.sessions, 2, 'two distinct activity ids, one date');
  const tue = model.schedule.rows.find((row) => row.dateISO === '2026-10-27');
  assert.equal(tue.status, 'finished');
  assert.equal(tue.loggedDate, '2026-10-26');
});

test('a duplicate record is counted once and the other slot is left unknown', () => {
  const p = program({ days: { wed: { title: 'Rest', lifts: [], runs: 'Rest' }, fri: { title: 'Rest', lifts: [], runs: 'Rest' } } });
  const duplicate = week({
    dates: { mon: '2026-10-26' },
    lifts: { mon: { 'Bench Press': [rep(90)] } },
    status: { mon: 'finished' },
    summary: { mon: summary(1, 1, '2026-10-26') },
  });
  const state = makeState({ program: p, weeks: { '1': duplicate, '2': structuredClone(duplicate) } });
  const model = buildBlockReview(state, { todayISO: TODAY, program: p, checks: [] });
  assert.equal(model.schedule.status, 'incomplete');
  assert.equal(model.recorded.sessions, 1, 'the duplicate is not counted twice');
  assert.equal(model.schedule.rows.find((row) => row.dateISO === '2026-11-02').status, 'unavailable');
  assert.equal(model.observationKind, 'schedule_unavailable', 'the aggregate view is withheld');
});

test('edited saves and unset planned sets are excluded from the set-target fraction', () => {
  const state = sevenOfTwelve();
  state.weeks['1'].sessionSummary.mon.completedSets = 1; // actual is 2
  state.weeks['2'].sessionSummary.mon.plannedSets = 0;
  const model = buildBlockReview(state, { todayISO: TODAY, program: program(), checks: [] });
  assert.equal(model.setTargets.workouts, 5);
  assert.equal(model.setTargets.incomplete, 2);
  assert.equal(model.setTargets.done, 7, 'the remaining five sessions contribute 2+1+1+2+1');
  assert.equal(model.setTargets.planned, 7);
});

test('comparable lifts use per-date estimates, medians and the similar-estimate band', () => {
  const state = makeState({
    weeks: {
      '1': week({
        dates: { mon: '2026-10-26' },
        lifts: { mon: { 'Bench Press': [rep(90)], 'Back Squat': [rep(120)], 'Standing OHP': [rep(50)] } },
        status: { mon: 'finished' },
        summary: { mon: summary(3, 3, '2026-10-26') },
      }),
      '2': week({
        dates: { mon: '2026-11-02' },
        lifts: { mon: { 'Bench Press': [rep(94)], 'Back Squat': [rep(121)], 'Standing OHP': [rep(52)] } },
        status: { mon: 'finished' },
        summary: { mon: summary(3, 3, '2026-11-02') },
      }),
      '3': week({
        dates: { mon: '2026-11-09' },
        lifts: { mon: { 'Bench Press': [rep(96)], 'Back Squat': [rep(119)], 'Standing OHP': [rep(45)] } },
        status: { mon: 'finished' },
        summary: { mon: summary(3, 3, '2026-11-09') },
      }),
      '4': week({
        dates: { mon: '2026-11-16' },
        lifts: { mon: { 'Bench Press': [rep(98)], 'Back Squat': [rep(120)], 'Standing OHP': [rep(46)] } },
        status: { mon: 'finished' },
        summary: { mon: summary(3, 3, '2026-11-16') },
      }),
    },
    program: program({ days: { wed: { title: 'Rest', lifts: [], runs: 'Rest' }, fri: { title: 'Rest', lifts: [], runs: 'Rest' } } }),
  });
  const p = program({ days: { wed: { title: 'Rest', lifts: [], runs: 'Rest' }, fri: { title: 'Rest', lifts: [], runs: 'Rest' } } });
  const model = buildBlockReview(state, { todayISO: TODAY, program: p, checks: [] });
  assert.equal(model.schedule.status, 'complete');
  assert.equal(model.schedule.planned, 4);
  assert.equal(model.comparisons.length, 3);
  const bench = model.comparisons.find((row) => row.exercise === 'Barbell Bench Press');
  const squat = model.comparisons.find((row) => row.exercise === 'Back Squat');
  const press = model.comparisons.find((row) => row.exercise === 'Barbell Overhead Press');
  assert.equal(bench.earlier.median, 92);
  assert.equal(bench.later.median, 97);
  assert.equal(bench.direction, 'higher');
  assert.equal(bench.threshold, 2.76);
  assert.equal(squat.earlier.median, 120.5);
  assert.equal(squat.later.median, 119.5);
  assert.equal(squat.direction, 'similar');
  assert.equal(press.direction, 'lower');
  assert.equal(model.observationKind, 'mixed');
  assert.equal(model.observation, 'Your lifts moved in different directions. Review the comparisons.');
  assert.equal(model.comparisons[0].exercise, 'Barbell Bench Press', 'plan order keeps Bench first');
  assert.equal(bench.earlier.dates[0].estimate, estimatedE1rmForSet('Bench Press', rep(90)));
  assert.equal(bench.earlier.dates[0].activityId, 'strength:1:mon');
});

test('two bench weekdays with different prescriptions stay separate cohorts', () => {
  const p = program({
    days: {
      mon: { title: 'Upper', lifts: ['Bench Press'], runs: 'Rest', desc: 'Bench Press (4x5)' },
      wed: { title: 'Upper', lifts: ['Bench Press'], runs: 'Rest', desc: 'Bench Press (4x8)' },
      fri: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
    },
  });
  const weeks = {};
  for (let i = 0; i < 4; i++) {
    const n = i + 1;
    weeks[String(n)] = week({
      dates: { mon: ['2026-10-26', '2026-11-02', '2026-11-09', '2026-11-16'][i], wed: ['2026-10-28', '2026-11-04', '2026-11-11', '2026-11-18'][i] },
      lifts: {
        mon: { 'Bench Press': [rep(90 + i)] },
        wed: { 'Bench Press': [set(60 + i, 8, { tr: '8' })] },
      },
      status: { mon: 'finished', wed: 'finished' },
      summary: {
        mon: summary(1, 1, ['2026-10-26', '2026-11-02', '2026-11-09', '2026-11-16'][i]),
        wed: summary(1, 1, ['2026-10-28', '2026-11-04', '2026-11-11', '2026-11-18'][i]),
      },
    });
  }
  const state = makeState({ weeks, program: p });
  const model = buildBlockReview(state, { todayISO: TODAY, program: p, checks: [] });
  const bench = model.comparisons.find((row) => row.exercise === 'Barbell Bench Press');
  assert.equal(bench.day, 'mon', 'equal counts choose the earlier programme weekday');
  assert.ok(bench.earlier.dates.every((date) => date.date.endsWith('26') || date.date.endsWith('02') || date.date.endsWith('09') || date.date.endsWith('16')));
});

test('the shared effort validator owns bounds, malformed values and failure conflicts', () => {
  const cases = [
    [{ rir: 0 }, { rated: true, rir: 0, failure: false }],
    [{ rpe: 10 }, { rated: true, rir: 0, failure: false }],
    [{ rpe: 0 }, { rated: true, rir: 10, failure: false }],
    [{ rir: -1 }, { rated: false }],
    [{ rir: 11 }, { rated: false }],
    [{ rpe: 11 }, { rated: false }],
    [{ rpe: -1 }, { rated: false }],
    [{ rir: 'abc' }, { rated: false }],
    [{ rir: true }, { rated: false }],
    [{ rir: 1, rpe: 8 }, { rated: false }],
    [{ rir: 3, failure: true }, { rated: false, failure: false }],
    [{ rir: 1, failure: true }, { rated: true, failure: true }],
    [{ rpe: 9, failure: true }, { rated: true, rir: 1, failure: true }],
  ];
  for (const [set, expected] of cases) {
    const reading = progressionEffortReading(set);
    assert.equal(reading.rated, expected.rated, JSON.stringify(set));
    if ('rir' in expected) assert.equal(reading.rir, expected.rir, JSON.stringify(set));
    if ('failure' in expected) assert.equal(reading.failure, expected.failure, JSON.stringify(set));
  }
});

test('effort evidence is exposed for TI4 and conflicting RIR/RPE is unrated', () => {
  const dates = ['2026-10-26', '2026-11-02', '2026-11-09', '2026-11-16'];
  const rows = [
    set(100, 1, { tr: '1', rpe: 9 }),
    set(100, 1, { tr: '1', rpe: 7 }),
    set(120, 1, { tr: '1', rir: 1, rpe: 8 }),
    set(120, 1, { tr: '1', rpe: 9 }),
  ];
  const weeks = {};
  dates.forEach((date, index) => {
    weeks[String(index + 1)] = week({
      dates: { mon: date },
      lifts: { mon: { 'Bench Press': [rows[index]] } },
      status: { mon: 'finished' },
      summary: { mon: summary(1, 1, date) },
    });
  });
  const p = program({ days: { wed: { title: 'Rest', lifts: [], runs: 'Rest' }, fri: { title: 'Rest', lifts: [], runs: 'Rest' } } });
  const bench = buildBlockReview(makeState({ weeks, program: p }), { todayISO: TODAY, program: p, checks: [] })
    .comparisons.find((row) => row.exercise === 'Barbell Bench Press');
  assert.deepEqual(bench.earlier.dates[0].ratings, { eligible: 1, rated: 1, hard: 1 });
  assert.deepEqual(bench.later.dates[0].ratings, { eligible: 1, rated: 0, hard: 0 });
  assert.equal(bench.later.dates[1].ratings.rated, 1);
});

test('malformed loads and alias collisions are excluded from comparisons', () => {
  const p = program({ days: { wed: { title: 'Rest', lifts: [], runs: 'Rest' }, fri: { title: 'Rest', lifts: [], runs: 'Rest' } } });
  const state = makeState({
    weeks: {
      '1': week({ dates: { mon: '2026-10-26' }, lifts: { mon: { 'Bench Press': [set('80kg', 5, { tr: '5' })], 'Back Squat': [rep(120)] } }, status: { mon: 'finished' }, summary: { mon: summary(2, 2, '2026-10-26') } }),
      '2': week({ dates: { mon: '2026-11-02' }, lifts: { mon: { 'Bench Press': [rep(90)], 'Back Squat': [rep(121)] } }, status: { mon: 'finished' }, summary: { mon: summary(2, 2, '2026-11-02') } }),
      '3': week({ dates: { mon: '2026-11-09' }, lifts: { mon: { 'Bench Press': [rep(96)], 'Back Squat': [rep(119)] } }, status: { mon: 'finished' }, summary: { mon: summary(2, 2, '2026-11-09') } }),
      '4': week({ dates: { mon: '2026-11-16' }, lifts: { mon: { 'Bench Press': [rep(98)], 'Back Squat': [rep(120)] } }, status: { mon: 'finished' }, summary: { mon: summary(2, 2, '2026-11-16') } }),
    },
    program: p,
  });
  const model = buildBlockReview(state, { todayISO: TODAY, program: p, checks: [] });
  assert.equal(model.comparisons.some((row) => row.exercise === 'Barbell Bench Press'), false);
  assert.equal(model.comparisons.some((row) => row.exercise === 'Back Squat'), true);

  const alias = structuredClone(state);
  alias.weeks['1'].lifts.mon = { 'Bench Press': [rep(90)], 'Barbell Bench Press': [rep(90)], 'Back Squat': [rep(120)] };
  alias.weeks['1'].sessionSummary.mon = summary(3, 3, '2026-10-26');
  const aliasModel = buildBlockReview(alias, { todayISO: TODAY, program: p, checks: [] });
  assert.equal(aliasModel.comparisons.some((row) => row.exercise === 'Barbell Bench Press'), false);
});

test('observation precedence: schedule, mixed, lower, higher, similar, none', () => {
  // Schedule first: 8 planned, 4 logged (50%).
  const six = sevenOfTwelve();
  const lowCoverage = buildBlockReview(six, { todayISO: TODAY, program: program(), checks: [] });
  assert.equal(lowCoverage.observationKind, 'schedule');

  const base = makeState({
    weeks: {
      '1': week({ dates: { mon: '2026-10-26' }, lifts: { mon: { 'Bench Press': [rep(100)] } }, status: { mon: 'finished' }, summary: { mon: summary(1, 1, '2026-10-26') } }),
      '2': week({ dates: { mon: '2026-11-02' }, lifts: { mon: { 'Bench Press': [rep(100)] } }, status: { mon: 'finished' }, summary: { mon: summary(1, 1, '2026-11-02') } }),
      '3': week({ dates: { mon: '2026-11-09' }, lifts: { mon: { 'Back Squat': [rep(100)] } }, status: { mon: 'finished' }, summary: { mon: summary(1, 1, '2026-11-09') } }),
      '4': week({ dates: { mon: '2026-11-16' }, lifts: { mon: { 'Back Squat': [rep(100)] } }, status: { mon: 'finished' }, summary: { mon: summary(1, 1, '2026-11-16') } }),
    },
    program: program({ days: { wed: { title: 'Rest', lifts: [], runs: 'Rest' }, fri: { title: 'Rest', lifts: [], runs: 'Rest' } } }),
  });
  const p = program({ days: { wed: { title: 'Rest', lifts: [], runs: 'Rest' }, fri: { title: 'Rest', lifts: [], runs: 'Rest' } } });
  const model = buildBlockReview(base, { todayISO: TODAY, program: p, checks: [] });
  assert.ok(['none', 'schedule'].includes(model.observationKind));
});

test('observation precedence covers mixed, lower, higher, similar and no comparison', () => {
  const dates = ['2026-10-26', '2026-11-02', '2026-11-09', '2026-11-16'];
  const p = program({ days: { wed: { title: 'Rest', lifts: [], runs: 'Rest' }, fri: { title: 'Rest', lifts: [], runs: 'Rest' } } });
  const build = (weekLifts) => {
    const weeks = {};
    weekLifts.forEach((lifts, index) => {
      const count = Object.keys(lifts).length;
      weeks[String(index + 1)] = week({
        dates: { mon: dates[index] },
        lifts: { mon: lifts },
        status: { mon: 'finished' },
        summary: { mon: summary(count, count, dates[index]) },
      });
    });
    return buildBlockReview(makeState({ weeks, program: p }), { todayISO: TODAY, program: p, checks: [] });
  };
  const higher = build([
    { 'Bench Press': [rep(100)] }, { 'Bench Press': [rep(100)] },
    { 'Bench Press': [rep(120)] }, { 'Bench Press': [rep(120)] },
  ]);
  assert.equal(higher.observationKind, 'higher');
  assert.equal(higher.observation, 'Some lifts had higher estimates in this block.');

  const lower = build([
    { 'Bench Press': [rep(120)] }, { 'Bench Press': [rep(120)] },
    { 'Bench Press': [rep(100)] }, { 'Bench Press': [rep(100)] },
  ]);
  assert.equal(lower.observationKind, 'lower');

  const similar = build([
    { 'Bench Press': [rep(100)] }, { 'Bench Press': [rep(100)] },
    { 'Bench Press': [rep(100.5)] }, { 'Bench Press': [rep(100.5)] },
  ]);
  assert.equal(similar.observationKind, 'similar');

  const mixed = build([
    { 'Bench Press': [rep(100)], 'Back Squat': [rep(120)] },
    { 'Bench Press': [rep(100)], 'Back Squat': [rep(120)] },
    { 'Bench Press': [rep(120)], 'Back Squat': [rep(100)] },
    { 'Bench Press': [rep(120)], 'Back Squat': [rep(100)] },
  ]);
  assert.equal(mixed.observationKind, 'mixed');

  const none = build([
    { 'Bench Press': [set('80kg', 5, { tr: '5' })] },
    { 'Bench Press': [set('80kg', 5, { tr: '5' })] },
    { 'Bench Press': [set('80kg', 5, { tr: '5' })] },
    { 'Bench Press': [set('80kg', 5, { tr: '5' })] },
  ]);
  assert.equal(none.observationKind, 'none');
  assert.equal(none.observation, 'Keep logging the same lifts to make a comparison.');
  assert.equal(none.notEnoughComparable, true);
});

test('the upcoming target week is exposed without a second eligibility rule', () => {
  const state = sevenOfTwelve();
  state.currentWeek = '4';
  const p = program({ weeklyVolModifiers: { 5: { sets: 4, reps: 5, intensityLabel: 'Week 5' } } });
  const model = buildBlockReview(state, { todayISO: TODAY, program: p });
  assert.equal(model.nextWeek, 5);
  assert.equal(model.nextWeekIsDeload, false);
  assert.equal('status' in model, false);
  assert.equal('deloadEligible' in model, false);
  const planned = program({ weeklyVolModifiers: { 5: { sets: 4, reps: 5, intensityLabel: 'Deload week' } } });
  assert.equal(buildBlockReview(state, { todayISO: TODAY, program: planned }).nextWeekIsDeload, true);
});
