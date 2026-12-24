// =============================================================================
// TI4 — evidence-based lighter-week eligibility
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateLighterWeek, isTargetWeekTouched } from '../js/analytics/lighter-week.js';

const TODAY = '2026-11-25';
const DATES = ['2026-10-28', '2026-11-04', '2026-11-11', '2026-11-18'];
const ratings = { eligible: 4, rated: 3, hard: 2 };
const occurrence = (date, estimate, extra = {}) => ({
  date,
  estimate,
  activityId: `a-${date}`,
  plannedSets: 4,
  workingSets: 4,
  explicit: true,
  planned: true,
  prescriptionMatches: true,
  ratings,
  partial: false,
  ...extra,
});

function program(overrides = {}) {
  return {
    id: 'custom_1',
    name: 'Synthetic Build',
    totalWeeks: 8,
    days: { mon: { lifts: ['Bench Press'], desc: 'Bench Press (4x5)' } },
    weeklyVolModifiers: Object.fromEntries(Array.from({ length: 8 }, (_, index) => [
      String(index + 1), { sets: 4, reps: 5, intensityLabel: 'Working Sets' },
    ])),
    ...overrides,
  };
}

function state(overrides = {}) {
  return {
    activeProgramId: 'custom_1',
    activeActivationId: 'act',
    activations: [{ id: 'act', programId: 'custom_1', startWeek: 1, startedAt: '2026-10-26T09:00:00Z', status: 'active' }],
    customPrograms: [{ id: 'custom_1' }],
    currentWeek: '5',
    weekStartedAt: '2026-11-23',
    weeks: {},
    ...overrides,
  };
}

function scheduleRow(weekNumber, index) {
  return {
    weekNumber,
    status: 'finished',
    day: 'mon',
    dateISO: DATES[index % DATES.length],
    activityId: `activity-${weekNumber}-${index}`,
    explicitFinished: true,
  };
}

function model(overrides = {}) {
  const rows = [1, 1, 2, 2, 3, 3].map((week, index) => scheduleRow(week, index));
  return {
    nextWeek: 6,
    sessions: 6,
    weeksWithData: 3,
    schedule: { status: 'complete', planned: 6, logged: 6, rows },
    comparisons: [
      {
        exerciseId: 'bench', exercise: 'Bench Press', direction: 'lower', cohortKey: 'bench|mon', day: 'mon',
        partialDates: [],
        earlier: { dates: [occurrence(DATES[0], 100), occurrence(DATES[1], 100)] },
        later: { dates: [occurrence(DATES[2], 94), occurrence(DATES[3], 95)] },
      },
      {
        exerciseId: 'squat', exercise: 'Back Squat', direction: 'lower', cohortKey: 'squat|tue', day: 'tue',
        partialDates: [],
        earlier: { dates: [occurrence('2026-10-31', 140), occurrence('2026-11-07', 140)] },
        later: { dates: [occurrence('2026-11-14', 130), occurrence('2026-11-21', 131)] },
      },
    ],
    ...overrides,
  };
}

test('two declining lifts with repeated hard sets are eligible on an untouched future week', () => {
  const result = evaluateLighterWeek(model(), { program: program(), state: state(), todayISO: TODAY });
  assert.equal(result.eligible, true);
  assert.equal(result.nextWeek, 6);
  assert.equal(result.lifts.length, 2);
  assert.match(result.summary, /2 lifts had lower estimates/);
  assert.equal(result.lifts[0].hard, 4);
  assert.equal(result.lifts[0].rated, 6);
  assert.equal(result.lifts[0].plannedSets, 4);
});

test('attendance, coverage, span and effort gates fail closed', () => {
  const lowCoverage = model();
  lowCoverage.schedule.rows.push(
    { ...lowCoverage.schedule.rows[0], status: 'missed', activityId: 'missed-a' },
    { ...lowCoverage.schedule.rows[1], status: 'missed', activityId: 'missed-b' },
    { ...lowCoverage.schedule.rows[2], status: 'missed', activityId: 'missed-c' },
  );
  lowCoverage.schedule.logged = 6;
  lowCoverage.schedule.planned = 9;
  assert.equal(evaluateLighterWeek(lowCoverage, { program: program(), state: state(), todayISO: TODAY }).reason, 'coverage');

  const lowAttendance = model();
  lowAttendance.schedule.rows[5].status = 'missed';
  lowAttendance.schedule.logged = 5;
  assert.equal(evaluateLighterWeek(lowAttendance, { program: program(), state: state(), todayISO: TODAY }).reason, 'attendance');

  const oneWeek = model();
  oneWeek.schedule.rows = [1, 1, 1, 1, 1, 1].map((week, index) => scheduleRow(week, index));
  assert.equal(evaluateLighterWeek(oneWeek, { program: program(), state: state(), todayISO: TODAY }).reason, 'attendance');

  const shortSpan = model();
  shortSpan.comparisons = shortSpan.comparisons.map((row) => ({
    ...row,
    earlier: { dates: [occurrence('2026-10-01', row.earlier.dates[0].estimate), occurrence('2026-10-04', row.earlier.dates[1].estimate)] },
    later: { dates: [occurrence('2026-10-07', row.later.dates[0].estimate), occurrence('2026-10-10', row.later.dates[1].estimate)] },
  }));
  assert.equal(evaluateLighterWeek(shortSpan, { program: program(), state: state(), todayISO: TODAY }).reason, 'evidence');

  const poorEffort = model();
  poorEffort.comparisons[0].later.dates[0].ratings = { eligible: 4, rated: 1, hard: 1 };
  assert.equal(evaluateLighterWeek(poorEffort, { program: program(), state: state(), todayISO: TODAY }).reason, 'evidence');

  const partial = model();
  partial.comparisons[0].later.dates[0].partial = true;
  assert.equal(evaluateLighterWeek(partial, { program: program(), state: state(), todayISO: TODAY }).reason, 'evidence');

  const conflicting = model();
  conflicting.comparisons[0].partialDates = ['2026-11-11'];
  assert.equal(evaluateLighterWeek(conflicting, { program: program(), state: state(), todayISO: TODAY }).reason, 'evidence');

  const oneLift = model();
  oneLift.comparisons = oneLift.comparisons.slice(0, 1);
  assert.equal(evaluateLighterWeek(oneLift, { program: program(), state: state(), todayISO: TODAY }).reason, 'evidence');

  const setMismatch = model();
  setMismatch.comparisons[0].later.dates[0].plannedSets = 3;
  assert.equal(evaluateLighterWeek(setMismatch, { program: program(), state: state(), todayISO: TODAY }).reason, 'evidence');
});

test('a planned deload, a touched week, a catalogue plan or a missing modifier is ineligible', () => {
  const deloadProgram = program();
  deloadProgram.weeklyVolModifiers['6'].intensityLabel = 'Deload week';
  const deload = evaluateLighterWeek(model(), { program: deloadProgram, state: state(), todayISO: TODAY });
  assert.equal(deload.eligible, false);
  assert.equal(deload.reason, 'already-deload');
  assert.equal(deload.lifts.length, 2, 'the otherwise eligible comparison is retained for the copy');

  // A conditional rule ("Deload if…") describes a future condition, never this
  // week's intent — it must not make the target week ineligible as a deload.
  const conditional = program();
  conditional.weeklyVolModifiers['6'].intensityLabel = 'Deload if bench stalls';
  const conditionalResult = evaluateLighterWeek(model(), { program: conditional, state: state(), todayISO: TODAY });
  assert.notEqual(conditionalResult.reason, 'already-deload');
  assert.equal(conditionalResult.eligible, true);

  const touched = state({ weeks: { '6': { lifts: { mon: { 'Bench Press': [{ w: '80', r: '5', c: true }] } } } } });
  assert.equal(evaluateLighterWeek(model(), { program: program(), state: touched, todayISO: TODAY }).reason, 'touched-week');

  const touchedCount = state({ weeks: { '6': { liftMeta: { mon: { 'Bench Press': { plannedSets: 3 } } } } } });
  assert.equal(evaluateLighterWeek(model(), { program: program(), state: touchedCount, todayISO: TODAY }).reason, 'touched-week');

  const catalogue = state({ customPrograms: [] });
  const catalogueResult = evaluateLighterWeek(model(), { program: program(), state: catalogue, todayISO: TODAY });
  assert.equal(catalogueResult.reason, 'catalogue-plan');
  assert.equal(catalogueResult.lifts.length, 2);

  const noModifier = program();
  delete noModifier.weeklyVolModifiers['6'];
  assert.equal(evaluateLighterWeek(model(), { program: noModifier, state: state(), todayISO: TODAY }).reason, 'target-modifier');

  const specialized = program({ progressionModel: 'shed-pplul' });
  assert.equal(evaluateLighterWeek(model(), { program: specialized, state: state(), todayISO: TODAY }).reason, 'specialized-plan');

  const inherited = program({ sourceProgramId: 'jt_shed_edition' });
  assert.equal(evaluateLighterWeek(model(), { program: inherited, state: state(), todayISO: TODAY }).reason, 'specialized-plan');
});

test('planned deload weeks are excluded from the attendance denominator', () => {
  const p = program();
  p.weeklyVolModifiers['2'].intensityLabel = 'Deload week';
  const m = model();
  m.schedule.rows = [
    scheduleRow(1, 0), scheduleRow(1, 1),
    scheduleRow(2, 2), scheduleRow(2, 3),
    scheduleRow(3, 4), scheduleRow(3, 5),
  ];
  // Five non-deload opportunities are required; only four remain after
  // excluding the planned deload week's two rows.
  assert.equal(evaluateLighterWeek(m, { program: p, state: state(), todayISO: TODAY }).reason, 'planned');
});

test('the target must be the upcoming week on the current activation and after today', () => {
  const staleWeek = state({ weekStartedAt: '2026-11-16' });
  assert.equal(evaluateLighterWeek(model(), { program: program(), state: staleWeek, todayISO: TODAY }).reason, 'schedule');

  const past = evaluateLighterWeek(model(), { program: program(), state: state(), todayISO: '2026-11-30' });
  assert.equal(past.reason, 'target-week');

  const otherActivation = state({ activations: [{ id: 'act', programId: 'other', startWeek: 1, startedAt: '2026-10-26T09:00:00Z' }] });
  assert.equal(evaluateLighterWeek(model(), { program: program(), state: otherActivation, todayISO: TODAY }).reason, 'activation');

  assert.equal(evaluateLighterWeek(null, { program: program(), state: state(), todayISO: TODAY }).reason, 'unavailable');
});

test('isTargetWeekTouched ignores blank scaffolding but catches real input', () => {
  assert.equal(isTargetWeekTouched({}, 6), false);
  assert.equal(isTargetWeekTouched({ weeks: { '6': { lifts: { mon: [{ w: '', r: '', c: false }] } } } }, 6), false);
  assert.equal(isTargetWeekTouched({ weeks: { '6': { sessionStatus: { mon: 'in_progress' } } } }, 6), true);
  assert.equal(isTargetWeekTouched({ weeks: { '6': { sessionSummary: { mon: { finishedAt: '2026-11-30T10:00:00Z' } } } } }, 6), true);
});

// -----------------------------------------------------------------------------
// Realistic persisted state: nested week.lifts[day][exercise] and the full
// Block Review model, not a preconstructed eligibility object.
// -----------------------------------------------------------------------------
import { buildBlockReview } from '../js/analytics/block-review.js';
import { applyLighterWeekPreview, buildLighterWeekPreview } from '../js/analytics/block-deload.js';

const PERSISTED_PROGRAM = {
  id: 'custom_1',
  name: 'Persisted Build',
  totalWeeks: 8,
  days: {
    mon: { title: 'Upper', lifts: ['Bench Press'], desc: 'Bench Press (4x5)' },
    tue: { title: 'Rest', lifts: [], desc: '' },
    wed: { title: 'Lower', lifts: ['Back Squat'], desc: 'Back Squat (4x5)' },
    thu: { title: 'Rest', lifts: [], desc: '' },
    fri: { title: 'Rest', lifts: [], desc: '' },
    sat: { title: 'Rest', lifts: [], desc: '' },
    sun: { title: 'Rest', lifts: [], desc: '' },
  },
  weeklyVolModifiers: Object.fromEntries(Array.from({ length: 8 }, (_, index) => [
    String(index + 1), { sets: 4, reps: 5, intensityLabel: 'Working Sets' },
  ])),
};

function persistedSets(weight, { tr = 5, reps = 5, complete = true } = {}) {
  return [0, 1, 2, 3].map((index) => ({
    w: String(weight), r: String(reps), tr, c: complete,
    ...(index < 2 ? { rir: 1 } : index === 2 ? { rir: 3 } : {}),
  }));
}

function persistedWeek({ activationId = 'act', programId = 'custom_1', dates, lifts, status = {}, summary = {}, liftMeta = {}, ...extra }) {
  return {
    activationId, programId, dates, lifts,
    sessionStatus: status,
    sessionSummary: summary,
    liftMeta,
    runs: {}, runSessions: {}, notes: {}, gymStats: {},
    ...extra,
  };
}

function persistedState({ program = PERSISTED_PROGRAM, weeks, currentWeek = '5' } = {}) {
  return {
    activeProgramId: program.id,
    activeActivationId: 'act',
    activations: [{ id: 'act', programId: program.id, startWeek: 1, startedAt: '2026-10-26T09:00:00Z', status: 'active' }],
    customPrograms: [program],
    currentWeek,
    weekStartedAt: '2026-11-23',
    settings: { weightUnit: 'kg', weekStartDay: 'mon' },
    weeks,
  };
}

const PERSISTED_DATES = [
  { mon: '2026-10-26', wed: '2026-10-28' },
  { mon: '2026-11-02', wed: '2026-11-04' },
  { mon: '2026-11-09', wed: '2026-11-11' },
  { mon: '2026-11-16', wed: '2026-11-18' },
];

function persistedBlockWeeks({ bench = [100, 100, 94, 95], squat = [140, 140, 130, 131] } = {}) {
  const weeks = {};
  PERSISTED_DATES.forEach((entry, index) => {
    weeks[String(index + 1)] = persistedWeek({
      dates: entry,
      lifts: {
        mon: { 'Bench Press': persistedSets(bench[index]) },
        wed: { 'Back Squat': persistedSets(squat[index]) },
      },
      status: { mon: 'finished', wed: 'finished' },
      summary: {
        mon: { plannedSets: 4, completedSets: 4, finishedAt: `${entry.mon}T10:00:00Z` },
        wed: { plannedSets: 4, completedSets: 4, finishedAt: `${entry.wed}T10:00:00Z` },
      },
    });
  });
  return weeks;
}

test('real persisted nested weeks produce eligible evidence', () => {
  const state = persistedState({ weeks: persistedBlockWeeks() });
  const model = buildBlockReview(state, { program: PERSISTED_PROGRAM, todayISO: TODAY });
  const result = evaluateLighterWeek(model, { program: PERSISTED_PROGRAM, state, todayISO: TODAY });
  assert.equal(result.eligible, true);
  assert.equal(result.nextWeek, 6);
  assert.equal(result.lifts.length, 2);
  assert.equal(model.liftCohorts.length, 2);
  assert.ok(model.liftCohorts.every((cohort) => cohort.dates.every((entry) => entry.workingSets === 4)));
});

test('shortened, incomplete or incompatible occurrences cannot manufacture evidence', () => {
  const shortened = persistedBlockWeeks();
  shortened['3'].lifts.wed['Back Squat'] = shortened['3'].lifts.wed['Back Squat'].slice(0, 3);
  const shortenedState = persistedState({ weeks: shortened });
  const shortenedModel = buildBlockReview(shortenedState, { program: PERSISTED_PROGRAM, todayISO: TODAY });
  assert.equal(evaluateLighterWeek(shortenedModel, { program: PERSISTED_PROGRAM, state: shortenedState, todayISO: TODAY }).reason, 'evidence');

  const incomplete = persistedBlockWeeks();
  incomplete['3'].lifts.wed['Back Squat'][1] = { w: '130', r: '', c: false };
  const incompleteState = persistedState({ weeks: incomplete });
  const incompleteModel = buildBlockReview(incompleteState, { program: PERSISTED_PROGRAM, todayISO: TODAY });
  assert.equal(evaluateLighterWeek(incompleteModel, { program: PERSISTED_PROGRAM, state: incompleteState, todayISO: TODAY }).reason, 'evidence');

  const incompatible = persistedBlockWeeks();
  incompatible['3'].lifts.wed['Back Squat'] = persistedSets(130, { tr: 8, reps: 8 });
  const incompatibleState = persistedState({ weeks: incompatible });
  const incompatibleModel = buildBlockReview(incompatibleState, { program: PERSISTED_PROGRAM, todayISO: TODAY });
  assert.equal(evaluateLighterWeek(incompatibleModel, { program: PERSISTED_PROGRAM, state: incompatibleState, todayISO: TODAY }).reason, 'evidence');
});

test('an unplanned substituted exercise does not count as a lift', () => {
  const weeks = {};
  PERSISTED_DATES.forEach((entry, index) => {
    weeks[String(index + 1)] = persistedWeek({
      dates: entry,
      lifts: {
        mon: {
          'Bench Press': persistedSets([100, 100, 94, 95][index]),
          'Barbell Row': persistedSets([100, 100, 90, 91][index]),
        },
        wed: { 'Back Squat': persistedSets([140, 140, 130, 131][index]) },
      },
      status: { mon: 'finished', wed: 'finished' },
      summary: {
        mon: { plannedSets: 8, completedSets: 8, finishedAt: `${entry.mon}T10:00:00Z` },
        wed: { plannedSets: 4, completedSets: 4, finishedAt: `${entry.wed}T10:00:00Z` },
      },
    });
  });
  const state = persistedState({ weeks });
  const model = buildBlockReview(state, { program: PERSISTED_PROGRAM, todayISO: TODAY });
  const result = evaluateLighterWeek(model, { program: PERSISTED_PROGRAM, state, todayISO: TODAY });
  assert.equal(result.eligible, true);
  assert.equal(result.lifts.some((row) => row.exercise === 'Barbell Row'), false);
  assert.equal(model.liftCohorts.some((cohort) => cohort.exercise === 'Barbell Row'), true);
});

test('TI4 evaluates its own qualifying cohorts while TI3 display keeps its pick', () => {
  const program = {
    ...PERSISTED_PROGRAM,
    days: {
      ...PERSISTED_PROGRAM.days,
      mon: { title: 'Upper A', lifts: ['Bench Press'], desc: 'Bench Press (4x5)' },
      wed: { title: 'Upper B', lifts: ['Bench Press'], desc: 'Bench Press (4x5)' },
      fri: { title: 'Lower', lifts: ['Back Squat'], desc: 'Back Squat (4x5)' },
    },
  };
  const weeks = {};
  PERSISTED_DATES.forEach((entry, index) => {
    weeks[String(index + 1)] = persistedWeek({
      dates: { mon: entry.mon, wed: entry.wed, fri: entry.mon.replace('10-26', '10-30').replace('11-02', '11-06').replace('11-09', '11-13').replace('11-16', '11-20') },
      lifts: {
        mon: { 'Bench Press': persistedSets([100, 100, 94, 94][index]) },
        wed: { 'Bench Press': persistedSets([100, 100, 90, 90][index]) },
        fri: { 'Back Squat': persistedSets([140, 140, 130, 131][index]) },
      },
      status: { mon: 'finished', wed: 'finished', fri: 'finished' },
      summary: {
        mon: { plannedSets: 4, completedSets: 4, finishedAt: `${entry.mon}T10:00:00Z` },
        wed: { plannedSets: 4, completedSets: 4, finishedAt: `${entry.wed}T10:00:00Z` },
        fri: { plannedSets: 4, completedSets: 4, finishedAt: `${entry.mon}T10:00:00Z` },
      },
    });
  });
  const state = persistedState({ program, weeks });
  const model = buildBlockReview(state, { program, todayISO: TODAY });
  const displayBench = model.comparisons.find((row) => row.exercise === 'Barbell Bench Press');
  assert.equal(displayBench.day, 'mon', 'TI3 keeps its approved earlier-weekday display cohort');
  const result = evaluateLighterWeek(model, { program, state, todayISO: TODAY });
  assert.equal(result.eligible, true);
  const bench = result.lifts.find((row) => row.exercise === 'Barbell Bench Press');
  assert.equal(bench.day, 'wed', 'TI4 chooses the greater unrounded decline');
  assert.equal(result.lifts.filter((row) => row.exercise === 'Barbell Bench Press').length, 1);
});

test('target touched checks the real nested set arrays and blocks apply and undo', () => {
  const blank = { mon: { 'Bench Press': [{ w: '', r: '', c: false }, { w: '', r: '', c: false }] } };
  assert.equal(isTargetWeekTouched({ weeks: { '6': { lifts: blank } } }, 6), false);
  for (const [label, lifts] of [
    ['completed', { mon: { 'Bench Press': [{ w: '100', r: '5', tr: 5, c: true }] } }],
    ['incomplete entered', { mon: { 'Bench Press': [{ w: '100', r: '', c: false }] } }],
    ['saved draft', { mon: { 'Bench Press': [{ w: '100', r: '5', c: false }] } }],
  ]) {
    assert.equal(isTargetWeekTouched({ weeks: { '6': { lifts } } }, 6), true, label);
  }
  assert.equal(isTargetWeekTouched({ weeks: { '6': { lifts: blank, liftMeta: { mon: { 'Bench Press': { plannedSets: 3 } } } } } }, 6), true);
  assert.equal(isTargetWeekTouched({ weeks: { '6': { lifts: blank, sessionStatus: { mon: 'in_progress' } } } }, 6), true);
  assert.equal(isTargetWeekTouched({ weeks: { '6': { lifts: blank, sessionSummary: { mon: { plannedSets: 4, completedSets: 1 } } } } }, 6), true);

  const state = persistedState({ weeks: persistedBlockWeeks() });
  const model = buildBlockReview(state, { program: PERSISTED_PROGRAM, todayISO: TODAY });
  const result = evaluateLighterWeek(model, { program: PERSISTED_PROGRAM, state, todayISO: TODAY });
  const preview = buildLighterWeekPreview(PERSISTED_PROGRAM, result.nextWeek, { activationId: 'act', evidence: result.lifts });
  const touched = persistedState({ weeks: { ...persistedBlockWeeks(), '6': { lifts: { mon: { 'Bench Press': [{ w: '100', r: '5', c: true }] } } } } });
  assert.equal(applyLighterWeekPreview(PERSISTED_PROGRAM, preview, { state: touched }), null);
  const clean = persistedState({ weeks: persistedBlockWeeks() });
  const applied = applyLighterWeekPreview(PERSISTED_PROGRAM, preview, { state: clean });
  assert.ok(applied);
  clean.weeks['6'] = { lifts: { mon: { 'Bench Press': [{ w: '100', r: '5', c: true }] } } };
  assert.equal(applied.undo(), false);
});

test('inferred legacy finishes keep TI3 reporting but cannot trigger TI4', () => {
  const weeks = persistedBlockWeeks();
  for (const week of Object.values(weeks)) {
    delete week.sessionStatus;
    delete week.sessionSummary;
    week.gymStats = { mon: { time: '45:00' }, wed: { time: '45:00' } };
  }
  const state = persistedState({ weeks });
  const model = buildBlockReview(state, { program: PERSISTED_PROGRAM, todayISO: TODAY });
  const rows = model.schedule.rows.filter((row) => row.status === 'finished');
  assert.equal(rows.length, 8, 'TI3 still reports the completed legacy sessions');
  assert.equal(rows.every((row) => row.explicitFinished === false), true);
  const result = evaluateLighterWeek(model, { program: PERSISTED_PROGRAM, state, todayISO: TODAY });
  assert.equal(result.eligible, false);
  assert.equal(result.reason, 'attendance');
});

test('an explicit in-progress status cannot qualify even with a stale summary', () => {
  const weeks = persistedBlockWeeks();
  for (const week of Object.values(weeks)) {
    week.sessionStatus = { mon: 'in_progress', wed: 'in_progress' };
  }
  const state = persistedState({ weeks });
  const model = buildBlockReview(state, { program: PERSISTED_PROGRAM, todayISO: TODAY });
  const rows = model.schedule.rows.filter((row) => row.status === 'finished');
  assert.equal(rows.length, 8, 'TI3 keeps its historical reporting semantics');
  assert.equal(rows.every((row) => row.explicitFinished === false), true);
  const result = evaluateLighterWeek(model, { program: PERSISTED_PROGRAM, state, todayISO: TODAY });
  assert.equal(result.eligible, false);
  assert.equal(result.reason, 'attendance');
});

test('an inferred latest occurrence cannot complete a TI4 lift cohort', () => {
  const weeks = persistedBlockWeeks();
  delete weeks['4'].sessionStatus.mon;
  delete weeks['4'].sessionSummary.mon;
  const state = persistedState({ weeks });
  const model = buildBlockReview(state, { program: PERSISTED_PROGRAM, todayISO: TODAY });
  const row = model.schedule.rows.find((entry) => entry.weekNumber === 4 && entry.day === 'mon');
  assert.equal(row.status, 'finished', 'TI3 still reports the completed legacy session');
  assert.equal(row.explicitFinished, false);
  const result = evaluateLighterWeek(model, { program: PERSISTED_PROGRAM, state, todayISO: TODAY });
  const bench = model.liftCohorts.find((cohort) => cohort.exercise === 'Barbell Bench Press');
  assert.equal(bench.dates.at(-1).explicit, false);
  assert.equal(result.eligible, false);
  assert.equal(result.reason, 'evidence');
  assert.equal(result.lifts.length, 0);
});
