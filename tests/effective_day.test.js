// =============================================================================
// PHASE 4B — EFFECTIVE DAY RESOLVER ACCEPTANCE
//
// Calendar-day resolution as one pure, deterministic, read-only model. A date
// can contain zero, one or several sessions/activities; session identity stays
// separate from programme context and coaching decisions.
// =============================================================================
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DAYS, completedSet, dateForOffset, fullWeekProgram, makeState, planDay, restDay,
  todayISO, weekdayKey, weekStartFor, buildSurfaces,
} from './helpers/phase4b-fixtures.js';
import { addDaysISO } from '../js/dates.js';
import { resolveEffectiveDay, selectFocusSession } from '../js/coaching/effective-day.js';
import { resolveDayDisposition } from '../js/brain/day-verdict.js';
import { classifyPlannedSession } from '../js/workout/planned-session.js';

const TODAY = todayISO();
const TODAY_DAY = weekdayKey(TODAY);
const YESTERDAY = dateForOffset(-1, TODAY);
const YESTERDAY_DAY = weekdayKey(YESTERDAY);
const TOMORROW = dateForOffset(1, TODAY);
const TOMORROW_DAY = weekdayKey(TOMORROW);

function baseProgram(extra = {}) {
  return fullWeekProgram({
    days: {
      [TODAY_DAY]: planDay('Upper Strength', ['Bench Press']),
      ...(extra.days || {}),
    },
    mods: extra.mods || { '1': { sets: 3, reps: '8', intensityLabel: 'Build' } },
    ...(extra.extra || {}),
  });
}

test('resolves the base programme day with effective blueprint, kind and phase context', () => {
  const program = baseProgram();
  const made = makeState(program, { today: TODAY });
  const snapshot = JSON.stringify({ state: made.state, program });
  const effective = resolveEffectiveDay({ state: made.state, program, dateISO: TODAY, todayISO: TODAY, days: DAYS });
  assert.equal(effective.dateISO, TODAY);
  assert.equal(effective.weekday, TODAY_DAY);
  assert.equal(effective.historical, false);
  assert.equal(effective.future, false);
  assert.equal(effective.programmeContext.weekNumber, 1);
  assert.equal(effective.programmeContext.isDeload, false);
  assert.equal(effective.programmeContext.phase.kind, 'build');
  assert.equal(effective.items.length, 1);
  const [item] = effective.items;
  assert.equal(item.source, 'programme');
  assert.equal(item.state, 'planned');
  assert.equal(item.title, 'Upper Strength');
  assert.deepEqual(item.lifts, ['Bench Press']);
  assert.equal(item.kind.label, 'Gym Session');
  assert.deepEqual(item.fields, {
    adapted: false, adaptationKind: null, returnAdjusted: false, weekOverrideApplied: false,
  });
  assert.equal(effective.restInfo.isRest, false);
  assert.equal(effective.restInfo.hasActionableSession, true);
  assert.deepEqual(effective.restInfo.movedAway, []);
  assert.deepEqual(effective.restInfo.skipped, []);
  assert.equal(selectFocusSession(effective).id, item.id);
  assert.equal(JSON.stringify({ state: made.state, program }), snapshot, 'resolver is read-only');
  assert.deepEqual(
    resolveEffectiveDay({ state: made.state, program, dateISO: TODAY, todayISO: TODAY, days: DAYS }),
    effective,
    'same input yields same output',
  );
});

test('week-specific override is authoritative for rest/title/lifts and never leaks to another week', () => {
  const program = baseProgram();
  program.weekOverrides = {
    '1': {
      days: {
        [TODAY_DAY]: { title: 'Mobility & Rest', badge: 'Rest', color: 'var(--text-muted)', desc: '', runs: 'Rest', lifts: [] },
      },
    },
  };
  const made = makeState(program, { today: TODAY });
  const rest = resolveEffectiveDay({ state: made.state, program, dateISO: TODAY, todayISO: TODAY, days: DAYS });
  assert.equal(rest.items.length, 0);
  assert.equal(rest.restInfo.isRest, true);

  // A later programme week still inherits the repeating template.
  const nextWeekDate = addDaysISO(TODAY, 7);
  const nextWeek = resolveEffectiveDay({ state: made.state, program, dateISO: nextWeekDate, todayISO: TODAY, days: DAYS });
  assert.equal(nextWeek.programmeContext.weekNumber, 2);
  assert.equal(nextWeek.items.length, 1);
  assert.equal(nextWeek.items[0].title, 'Upper Strength');
  assert.equal(nextWeek.items[0].source, 'programme');

  // A changed title/lifts override is reflected in the resolved item, not base.
  const changed = baseProgram();
  changed.weekOverrides = {
    '1': {
      days: {
        [TODAY_DAY]: {
          title: 'Custom Upper', badge: 'Training', color: '', desc: 'Dumbbell Bench Press (3x8)',
          runs: 'Rest', lifts: ['Dumbbell Bench Press'],
        },
      },
    },
  };
  const made2 = makeState(changed, { today: TODAY });
  const effective = resolveEffectiveDay({ state: made2.state, program: changed, dateISO: TODAY, todayISO: TODAY, days: DAYS });
  assert.equal(effective.items[0].source, 'week-override');
  assert.equal(effective.items[0].title, 'Custom Upper');
  assert.deepEqual(effective.items[0].lifts, ['Dumbbell Bench Press']);
  assert.equal(effective.items[0].fields.weekOverrideApplied, true);
});

test('persisted move resolves moved-away at source and moved-in at destination; stale stamps are ignored', () => {
  const program = baseProgram();
  const weekStart = weekStartFor(TODAY);
  const made = makeState(program, {
    today: TODAY,
    weekSchedule: { [weekStart]: { [TODAY_DAY]: TOMORROW } },
    weekScheduleMeta: { [weekStart]: { [TODAY_DAY]: { programId: program.id, activationId: 'act_p4b', status: 'moved' } } },
  });
  const source = resolveEffectiveDay({ state: made.state, program, dateISO: TODAY, todayISO: TODAY, days: DAYS });
  assert.equal(source.restInfo.isRest, true);
  assert.equal(source.items.length, 1);
  assert.equal(source.items[0].state, 'moved_away');
  assert.equal(source.items[0].source, 'moved-away');
  assert.equal(source.items[0].schedule.movedTo, TOMORROW);
  assert.equal(source.restInfo.movedAway.length, 1);
  assert.equal(source.restInfo.movedAway[0].toDate, TOMORROW);
  assert.equal(selectFocusSession(source), null);

  const target = resolveEffectiveDay({ state: made.state, program, dateISO: TOMORROW, todayISO: TODAY, days: DAYS });
  assert.equal(target.items.length, 1);
  assert.equal(target.items[0].source, 'moved-in');
  assert.equal(target.items[0].state, 'planned');
  assert.equal(target.items[0].title, 'Upper Strength');
  assert.equal(target.items[0].schedule.movedFrom, TODAY);
  assert.equal(target.restInfo.isRest, false);

  // A stamp from another activation is stale and does not move today's plan.
  const stale = makeState(program, {
    today: TODAY,
    weekSchedule: { [weekStart]: { [TODAY_DAY]: TOMORROW } },
    weekScheduleMeta: { [weekStart]: { [TODAY_DAY]: { programId: program.id, activationId: 'old-activation', status: 'moved' } } },
  });
  const today = resolveEffectiveDay({ state: stale.state, program, dateISO: TODAY, todayISO: TODAY, days: DAYS });
  assert.equal(today.items.length, 1);
  assert.equal(today.items[0].state, 'planned');
  assert.equal(today.items[0].source, 'programme');
  assert.equal(today.restInfo.movedAway.length, 0);
});

test('skipped occurrence resolves as skipped/not-planned and restoring it returns the planned session', () => {
  const program = baseProgram();
  const weekStart = weekStartFor(TODAY);
  const made = makeState(program, {
    today: TODAY,
    weekScheduleMeta: { [weekStart]: { [TODAY_DAY]: { programId: program.id, activationId: 'act_p4b', status: 'skipped' } } },
  });
  const skipped = resolveEffectiveDay({ state: made.state, program, dateISO: TODAY, todayISO: TODAY, days: DAYS });
  assert.equal(skipped.restInfo.isRest, true);
  assert.equal(skipped.items.length, 1);
  assert.equal(skipped.items[0].state, 'skipped');
  assert.equal(skipped.items[0].source, 'skipped');
  assert.deepEqual(skipped.restInfo.skipped, [{ slot: TODAY_DAY, title: 'Upper Strength', dateISO: TODAY }]);
  assert.equal(selectFocusSession(skipped), null);

  const restored = {
    ...made.state,
    weekScheduleMeta: { [weekStart]: {} },
  };
  const back = resolveEffectiveDay({ state: restored, program, dateISO: TODAY, todayISO: TODAY, days: DAYS });
  assert.equal(back.items.length, 1);
  assert.equal(back.items[0].state, 'planned');
  assert.equal(back.restInfo.isRest, false);
  assert.equal(back.restInfo.skipped.length, 0);
});

test('adapted, return-adjusted, planned, flagged, applied and conditional-deload context is carried separately', () => {
  const program = baseProgram({
    mods: { '1': { sets: 3, reps: '8', intensityLabel: 'Build' } },
  });
  const made = makeState(program, { today: TODAY });
  const week = made.state.weeks['1'];
  week.sessionAdaptations = { [TODAY_DAY]: { trimmedSets: 1, createdAt: new Date().toISOString() } };
  week.returnAdjustments = { [TODAY_DAY]: { mode: 'reduce-weight', weightReductionPct: 10, createdAt: new Date().toISOString() } };
  const periods = resolveEffectiveDay({ state: made.state, program, dateISO: TODAY, todayISO: TODAY, days: DAYS });
  assert.equal(periods.items[0].fields.adapted, true);
  assert.equal(periods.items[0].fields.adaptationKind, 'time');
  assert.equal(periods.items[0].fields.returnAdjusted, true);
  assert.equal(periods.programmeContext.isDeload, false);

  // Applied deload on an otherwise Build-labelled week.
  const applied = makeState(program, { today: TODAY, weeksExtra: {} });
  applied.state.deloadApplied = '1';
  const appliedDay = resolveEffectiveDay({ state: applied.state, program, dateISO: TODAY, todayISO: TODAY, days: DAYS });
  assert.equal(appliedDay.programmeContext.isDeload, true);
  assert.equal(appliedDay.programmeContext.deloadSource, 'applied');

  // Explicit deload flag with non-leading label.
  const flagged = baseProgram({
    mods: { '1': { sets: 2, reps: '8', intensityLabel: 'Recovery week', deload: true } },
  });
  const flaggedMade = makeState(flagged, { today: TODAY });
  const flaggedDay = resolveEffectiveDay({ state: flaggedMade.state, program: flagged, dateISO: TODAY, todayISO: TODAY, days: DAYS });
  assert.equal(flaggedDay.programmeContext.isDeload, true);

  // Conditional rule is never this week's intent.
  const conditional = baseProgram({
    mods: { '1': { sets: 3, reps: '8', intensityLabel: 'Deload if stalling — reset 10%' } },
  });
  const conditionalMade = makeState(conditional, { today: TODAY });
  const conditionalDay = resolveEffectiveDay({ state: conditionalMade.state, program: conditional, dateISO: TODAY, todayISO: TODAY, days: DAYS });
  assert.equal(conditionalDay.programmeContext.isDeload, false);
});

test('multi-session hybrid: completed morning run + in-progress strength keeps both truthfully', () => {
  const program = fullWeekProgram({
    days: {
      [TODAY_DAY]: {
        title: 'Hybrid Day', badge: 'Hybrid', color: '', desc: 'Bench Press (1x8), Back Squat (1x8)',
        lifts: ['Bench Press', 'Back Squat'], runs: 'Easy 5k',
      },
    },
    mods: { '1': { sets: 1, reps: '8', intensityLabel: 'Build' } },
  });
  const made = makeState(program, {
    today: TODAY,
    lifts: {
      [TODAY_DAY]: {
        'Bench Press': [{ c: true, w: '60', r: '8' }],
        'Back Squat': [{ c: false, w: '80', r: '8' }],
      },
    },
    weeksExtra: {},
  });
  made.state.weeks['1'].runSessions = {
    [TODAY_DAY]: [{ sessionId: 'run-am', localDate: TODAY, type: 'run', dist: '5', time: '25:00', rpe: '6' }],
  };
  made.state.weeks['1'].runs = { [TODAY_DAY]: { dist: '5', time: '25:00', rpe: '6' } };
  const effective = resolveEffectiveDay({ state: made.state, program, dateISO: TODAY, todayISO: TODAY, days: DAYS });
  assert.equal(effective.items.length, 2, 'run and strength are separate items');
  const run = effective.items.find((item) => item.kind.hasRun && !item.kind.hasGym);
  const gym = effective.items.find((item) => item.kind.hasGym && !item.kind.hasRun);
  assert.ok(run && gym);
  assert.equal(run.state, 'completed');
  assert.equal(gym.state, 'in_progress');
  assert.equal(selectFocusSession(effective).id, gym.id, 'active strength is focus, not hidden by completed run');
  assert.equal(effective.restInfo.isRest, false);
  assert.equal(effective.restInfo.allRelevantSessionsComplete, false);
  const disposition = resolveDayDisposition({
    state: made.state, program, effectiveDay: effective, todayISO: TODAY,
    model: { baseline: { sufficient: false }, ready: {} },
  });
  assert.equal(disposition.mode, 'in-progress');
  assert.equal(disposition.session.id, gym.id);
  assert.equal(disposition.daySummary.completedCount, 1);
  assert.equal(disposition.nextAction, 'resume');
});

test('multi-session hybrid: completed strength + planned evening run keeps the run as focus and day not done', () => {
  const program = fullWeekProgram({
    days: {
      [TODAY_DAY]: {
        title: 'Strength + Evening Run', badge: 'Hybrid', color: '', desc: 'Bench Press (1x8)',
        lifts: ['Bench Press'], runs: 'Easy 5k',
      },
    },
    mods: { '1': { sets: 1, reps: '8', intensityLabel: 'Build' } },
  });
  const made = makeState(program, {
    today: TODAY,
    lifts: { [TODAY_DAY]: { 'Bench Press': [{ c: true, w: '60', r: '8' }] } },
    sessionStatus: { [TODAY_DAY]: 'finished' },
  });
  const effective = resolveEffectiveDay({ state: made.state, program, dateISO: TODAY, todayISO: TODAY, days: DAYS });
  assert.equal(effective.items.length, 2);
  const gym = effective.items.find((item) => item.kind.hasGym && !item.kind.hasRun);
  const run = effective.items.find((item) => item.kind.hasRun && !item.kind.hasGym);
  assert.equal(gym.state, 'completed');
  assert.equal(run.state, 'planned');
  const focus = selectFocusSession(effective);
  assert.equal(focus.id, run.id);
  const disposition = resolveDayDisposition({
    state: made.state, program, effectiveDay: effective, todayISO: TODAY,
    model: { baseline: { sufficient: false }, ready: {} },
  });
  assert.notEqual(disposition.mode, 'done');
  assert.equal(disposition.session.id, run.id);
  assert.equal(disposition.nextAction, 'continue');
  assert.equal(disposition.daySummary.completedCount, 1);
});

test('completed one-off alongside an unfinished programmed session retains both; programme is not marked done', () => {
  const program = baseProgram();
  const made = makeState(program, { today: TODAY });
  const key = 'session:done-one-off';
  made.state.weeks[key] = {
    sessionId: 'done-one-off', sessionKind: 'empty', sessionTitle: 'One-off Core',
    sessionDay: TODAY_DAY, dates: { [TODAY_DAY]: TODAY },
    lifts: { [TODAY_DAY]: { 'Hanging Leg Raise': [completedSet(0, 12)] } },
    liftMeta: { [TODAY_DAY]: {} },
    sessionStatus: { [TODAY_DAY]: 'finished' },
    runs: {}, runSessions: {},
  };
  // Programme day has started but is not finished.
  made.state.weeks['1'].lifts = { [TODAY_DAY]: { 'Bench Press': [{ c: true, w: '60', r: '8' }] } };
  made.state.weeks['1'].liftMeta = { [TODAY_DAY]: {} };
  const effective = resolveEffectiveDay({ state: made.state, program, dateISO: TODAY, todayISO: TODAY, days: DAYS });
  const oneOff = effective.items.find((item) => item.source === 'one-off');
  const programme = effective.items.find((item) => item.source === 'programme');
  assert.ok(oneOff && programme);
  assert.equal(oneOff.state, 'completed');
  // Programme prescribed 3 sets and only 1 logged -> still in progress.
  assert.equal(programme.state, 'in_progress');
  const disposition = resolveDayDisposition({
    state: made.state, program, effectiveDay: effective, todayISO: TODAY,
    model: { baseline: { sufficient: false }, ready: {} },
  });
  assert.equal(disposition.mode, 'in-progress');
  assert.equal(disposition.focusSessionId, programme.id);
});

test('active one-off + programme and an active session crossing midnight resolve carryover without duplication', () => {
  const program = baseProgram();
  const made = makeState(program, { today: TODAY });
  const key = 'session:carry-one-off';
  made.state.weeks[key] = {
    sessionId: 'carry-one-off', sessionKind: 'empty', sessionTitle: 'Late One-off',
    sessionDay: YESTERDAY_DAY, dates: { [YESTERDAY_DAY]: YESTERDAY },
    lifts: { [YESTERDAY_DAY]: { 'Bench Press': [completedSet(60, 8), { c: false, w: '60', r: '8' }] } },
    liftMeta: { [YESTERDAY_DAY]: {} }, runs: {}, runSessions: {},
  };
  made.state.activeStrengthSessionKey = key;
  const effective = resolveEffectiveDay({ state: made.state, program, dateISO: TODAY, todayISO: TODAY, days: DAYS });
  const carry = effective.items.find((item) => item.source === 'one-off');
  const planned = effective.items.find((item) => item.source === 'programme');
  assert.ok(carry && planned, 'today plan stays separately visible');
  assert.equal(carry.state, 'unfinished_carryover');
  assert.equal(carry.carryover, true);
  assert.equal(carry.originDateISO, YESTERDAY);
  assert.equal(planned.state, 'planned');
  assert.equal(selectFocusSession(effective).id, carry.id);
  const disposition = resolveDayDisposition({
    state: made.state, program, effectiveDay: effective, todayISO: TODAY,
    model: { baseline: { sufficient: false }, ready: {} },
  });
  assert.equal(disposition.mode, 'one-off');
  assert.equal(disposition.nextAction, 'resolve-carryover');

  // Historical resolution of yesterday still shows the one-off as a factual
  // historical item (the active carryover is not duplicated into the past).
  const yesterday = resolveEffectiveDay({ state: made.state, program, dateISO: YESTERDAY, todayISO: TODAY, days: DAYS });
  assert.equal(yesterday.historical, true);
  const historicalOneOff = yesterday.items.find((item) => item.source === 'one-off');
  assert.ok(historicalOneOff);
  assert.equal(historicalOneOff.carryover, false);
});

test('multiple completed activities on one date are each retained and the day is all-complete', () => {
  const program = fullWeekProgram({ days: { [TODAY_DAY]: restDay() } });
  const made = makeState(program, { today: TODAY });
  made.state.manualActivities = [
    {
      id: 'manual_walk', activityType: 'walking', localDate: TODAY, durationSec: 1800,
      distanceM: 2500, rpe: 4, label: 'Morning walk', source: 'manual',
    },
    {
      id: 'manual_cycle', activityType: 'cycling', localDate: TODAY, durationSec: 2400,
      distanceM: 12000, rpe: 6, label: 'Evening spin', source: 'manual',
    },
  ];
  const effective = resolveEffectiveDay({ state: made.state, program, dateISO: TODAY, todayISO: TODAY, days: DAYS });
  const activities = effective.items.filter((item) => item.source === 'manual-activity');
  assert.equal(activities.length, 2);
  assert.ok(activities.every((item) => item.state === 'completed'));
  assert.equal(effective.restInfo.allRelevantSessionsComplete, true);
  assert.equal(effective.restInfo.hasCompletedWork, true);
  const disposition = resolveDayDisposition({
    state: made.state, program, effectiveDay: effective, todayISO: TODAY,
    model: { baseline: { sufficient: false }, ready: {} },
  });
  assert.equal(disposition.mode, 'done');
  assert.equal(disposition.nextAction, 'review-completed');
  assert.equal(disposition.daySummary.completedCount, 2);
});

test('anchored programme weeks, rotation and explicit moves stay inside their own week and never leak', () => {
  const week1Start = '2026-12-21';
  const week2Start = '2026-12-28';
  const monW1 = '2026-12-21';
  const tueW1 = '2026-12-22';
  const monW2 = '2026-12-28';
  const program = fullWeekProgram({
    days: {
      mon: planDay('Lower A', ['Back Squat']),
      tue: planDay('Upper A', ['Bench Press']),
    },
    mods: {
      '1': { sets: 3, reps: '8', intensityLabel: 'Deload' },
      '2': { sets: 3, reps: '8', intensityLabel: 'Build' },
    },
  });
  const state = {
    currentWeek: '1', weekStartedAt: week1Start,
    activeProgramId: program.id, activeActivationId: 'act_w',
    activations: [{ id: 'act_w', programId: program.id, startDate: week1Start, startWeek: 1 }],
    settings: {
      weightUnit: 'kg',
      schedulePreferences: {
        scheduleType: 'rotating',
        preferredDays: ['mon', 'tue'],
        unavailableDays: [], recoveryDays: [], rotatingOffset: 0, fixedCommitments: [],
      },
    },
    weeks: {
      '1': { activationId: 'act_w', programId: program.id, dates: { mon: monW1, tue: tueW1 }, lifts: {}, liftMeta: {}, sessionStatus: {}, gymStats: {} },
      '2': { activationId: 'act_w', programId: program.id, dates: { mon: monW2 }, lifts: {}, liftMeta: {}, sessionStatus: {}, gymStats: {} },
    },
  };
  // Stamped explicit move in week 1: Tuesday's session moves to Wednesday.
  const wedW1 = '2026-12-23';
  state.weekSchedule = { [week1Start]: { tue: wedW1 } };
  state.weekScheduleMeta = {
    [week1Start]: { tue: { activationId: 'act_w', programId: program.id, status: 'moved' } },
  };
  // Week 1 resolves its own deload and explicit move (Tuesday moved away).
  const tue = resolveEffectiveDay({ state, program, dateISO: tueW1, todayISO: monW1, days: DAYS });
  assert.equal(tue.programmeContext.weekNumber, 1);
  assert.equal(tue.programmeContext.isDeload, true);
  assert.ok(tue.items.every((item) => item.source === 'moved-away'));
  const wed = resolveEffectiveDay({ state, program, dateISO: wedW1, todayISO: monW1, days: DAYS });
  assert.ok(wed.items.some((item) => item.source === 'moved-in' && item.state === 'planned'));
  assert.equal(wed.programmeContext.weekNumber, 1);

  // Week 2 Monday resolves week 2 (not deload), title/lifts from its own slot,
  // and does not inherit week 1's explicit Tuesday move or deload state.
  const week2Mon = resolveEffectiveDay({ state, program, dateISO: monW2, todayISO: monW1, days: DAYS });
  assert.equal(week2Mon.programmeContext.weekNumber, 2);
  assert.equal(week2Mon.programmeContext.isDeload, false);
  assert.equal(week2Mon.future, true);
  // Week 2 rotates the two flexible lifting slots (offset changes per week):
  // Tuesday's Upper A rotates onto Monday and Monday's Lower A onto Tuesday.
  // Week 1's explicit Tuesday move to Wednesday does not leak into week 2.
  const planned = week2Mon.items.find((item) => ['programme', 'rotated-in'].includes(item.source));
  assert.ok(planned);
  assert.equal(planned.state, 'planned');
  assert.equal(planned.source, 'rotated-in');
  assert.equal(planned.title, 'Upper A');
  assert.deepEqual(planned.lifts, ['Bench Press']);
  const week2Tue = resolveEffectiveDay({ state, program, dateISO: '2026-12-29', todayISO: monW1, days: DAYS });
  const rotatedInTue = week2Tue.items.find((item) => ['programme', 'rotated-in'].includes(item.source));
  assert.ok(rotatedInTue);
  assert.equal(rotatedInTue.title, 'Lower A');
  assert.ok(week2Tue.restInfo.movedAway.every((entry) => entry.toDate === monW2 && entry.reason === 'rotated'),
    'week 2 moved-away note is its own rotation, not week 1 explicit move');
  // Rotation is resolved per programme week: week 1 slots and week 2 slots are
  // anchored to different week starts, never reusing week 1's rotated dates.
  const week1Ctx = resolveEffectiveDay({ state, program, dateISO: monW1, todayISO: monW1, days: DAYS });
  assert.equal(week1Ctx.programmeContext.weekStartISO, week1Start);
  assert.equal(week2Mon.programmeContext.weekStartISO, week2Start);
});

test('a date outside the activation programme has no fabricated programme session', () => {
  const program = fullWeekProgram({
    days: { mon: planDay('Lower A', ['Back Squat']) },
    mods: { '1': { sets: 3, reps: '8', intensityLabel: 'Build' } },
  });
  const start = '2026-12-21';
  const state = {
    currentWeek: '1', weekStartedAt: start,
    activeProgramId: program.id, activeActivationId: 'act_out',
    activations: [{ id: 'act_out', programId: program.id, startDate: start, startWeek: 1 }],
    settings: { weightUnit: 'kg' }, weeks: {},
  };
  const before = resolveEffectiveDay({ state, program, dateISO: '2026-12-14', todayISO: '2026-12-24', days: DAYS });
  assert.equal(before.historical, true);
  assert.equal(before.programmeContext.inProgramme, false);
  assert.equal(before.items.length, 0);
  assert.equal(before.restInfo.isRest, true);
  const after = resolveEffectiveDay({ state, program, dateISO: '2027-04-05', todayISO: '2026-12-24', days: DAYS });
  assert.equal(after.future, true);
  assert.equal(after.programmeContext.inProgramme, false);
  assert.equal(after.items.length, 0);
});

test('historical resolution uses the week that actually owned the date and keeps original identity', () => {
  const program = fullWeekProgram({
    days: { mon: planDay('Lower A', ['Back Squat']) },
    mods: {
      '1': { sets: 3, reps: '8', intensityLabel: 'Deload' },
      '2': { sets: 3, reps: '8', intensityLabel: 'Build' },
    },
  });
  const w1 = '2026-12-21';
  const w2 = '2026-12-28';
  const state = {
    currentWeek: '2', weekStartedAt: w2,
    activeProgramId: program.id, activeActivationId: 'act_h',
    activations: [{ id: 'act_h', programId: program.id, startDate: w1, startWeek: 1 }],
    settings: { weightUnit: 'kg' },
    weeks: {
      '1': {
        activationId: 'act_h', programId: program.id, dates: { mon: w1 },
        lifts: { mon: { 'Back Squat': [completedSet(100, 8)] } },
        liftMeta: { mon: {} }, sessionStatus: { mon: 'finished' }, gymStats: {}, runs: {}, runSessions: {},
      },
      '2': { activationId: 'act_h', programId: program.id, dates: { mon: w2 }, lifts: {}, liftMeta: {}, sessionStatus: {} },
    },
  };
  const historical = resolveEffectiveDay({ state, program, dateISO: w1, todayISO: '2027-01-04', days: DAYS });
  assert.equal(historical.historical, true);
  assert.equal(historical.programmeContext.weekNumber, 1);
  assert.equal(historical.programmeContext.isDeload, true);
  assert.ok(historical.items.some((item) => item.state === 'completed' && item.weekKey === '1'));
  const disposition = resolveDayDisposition({
    state, program, effectiveDay: historical, todayISO: '2027-01-04',
    model: { baseline: { sufficient: true }, ready: { hasData: true, score: 95, confidence: 'high' } },
  });
  assert.equal(disposition.mode, 'historical');
  assert.equal(disposition.historical, true);
  assert.equal(disposition.canProjectGain, false);
});

test('evaluating every surface leaves state, history, progression and schedule byte-identical', () => {
  const program = baseProgram();
  const made = makeState(program, {
    today: TODAY,
    lifts: { [TODAY_DAY]: { 'Bench Press': [completedSet(60, 8), { c: false, w: '60', r: '8' }] } },
    liftMeta: { [TODAY_DAY]: { 'Bench Press': { plannedSets: 3 } } },
    settings: { recoveryAwareProgression: false },
  });
  const before = JSON.stringify({ state: made.state, program });
  const surfaces = buildSurfaces({ state: made.state, program, dateISO: TODAY });
  assert.ok(surfaces.disposition && surfaces.card && surfaces.briefing && surfaces.qa);
  assert.equal(JSON.stringify({ state: made.state, program }), before);
  assert.equal(classifyPlannedSession(program.days[TODAY_DAY]).hasGym, true);
});

test('moved-in replacement and moved-away note resolve together from stamped moves', () => {
  const program = fullWeekProgram({
    days: {
      [TODAY_DAY]: planDay('Today Base', ['Bench Press']),
      [TOMORROW_DAY]: planDay('Tomorrow Session', ['Back Squat']),
    },
    mods: { '1': { sets: 3, reps: '8', intensityLabel: 'Build' } },
  });
  const weekStart = weekStartFor(TODAY);
  const later = dateForOffset(2, TODAY);
  const made = makeState(program, {
    today: TODAY,
    weekSchedule: { [weekStart]: { [TODAY_DAY]: later, [TOMORROW_DAY]: TODAY } },
    weekScheduleMeta: {
      [weekStart]: {
        [TODAY_DAY]: { programId: program.id, activationId: 'act_p4b', status: 'moved' },
        [TOMORROW_DAY]: { programId: program.id, activationId: 'act_p4b', status: 'moved' },
      },
    },
  });
  const effective = resolveEffectiveDay({ state: made.state, program, dateISO: TODAY, todayISO: TODAY, days: DAYS });
  assert.equal(effective.restInfo.isRest, false, 'moved-in session makes the day trainable');
  assert.equal(effective.restInfo.movedAway.length, 1, 'source slot moved-away note stays truthful');
  const inbound = effective.items.find((item) => item.source === 'moved-in');
  const away = effective.items.find((item) => item.source === 'moved-away');
  assert.ok(inbound && away);
  assert.equal(inbound.day, TOMORROW_DAY);
  assert.equal(inbound.title, 'Tomorrow Session');
  assert.equal(inbound.state, 'planned');
  assert.equal(selectFocusSession(effective).id, inbound.id, 'moved-in owns focus');
  const disposition = resolveDayDisposition({
    state: made.state, program, effectiveDay: effective, todayISO: TODAY,
    model: { baseline: { sufficient: false }, ready: {} },
  });
  assert.equal(disposition.mode, 'train');
  assert.equal(disposition.session.title, 'Tomorrow Session');
  assert.equal(disposition.flags.isMovedAway, false);
});

test('stored numeric week dates stay authoritative when a legacy activation anchor disagrees', () => {
  const today = '2026-08-03';
  const program = fullWeekProgram({
    days: { mon: planDay('Legacy Monday', ['Bench Press']) },
    totalWeeks: 8,
    mods: { '4': { sets: 3, reps: '8', intensityLabel: 'Build' } },
  });
  const state = {
    currentWeek: '4', activeProgramId: program.id, activeActivationId: 'act_legacy',
    activations: [{ id: 'act_legacy', programId: program.id, startWeek: 1, startedAt: `${today}T09:00:00+10:00` }],
    settings: { weightUnit: 'kg' },
    weeks: {
      '1': { activationId: 'act_legacy', programId: program.id, dates: { mon: '2026-07-13' }, lifts: {}, liftMeta: {}, sessionStatus: {} },
      '4': {
        activationId: 'act_legacy', programId: program.id, dates: { mon: today },
        lifts: { mon: { 'Bench Press': [{ c: false, w: '', r: '8' }] } },
        liftMeta: { mon: {} }, sessionStatus: {}, gymStats: {},
      },
    },
  };
  const effective = resolveEffectiveDay({ state, program, dateISO: today, todayISO: today, days: DAYS });
  assert.equal(effective.programmeContext.weekNumber, 4, 'stored current-week date stamp owns its real date');
  assert.ok(effective.items.some((item) => item.state === 'planned' && item.weekKey === '4'));
});

test('archived/imported completed work on the real date satisfies a planned lifting day and owns review focus', () => {
  const program = baseProgram();
  const made = makeState(program, {
    today: TODAY,
    weeksExtra: {
      'arch:import:strength': {
        activationId: 'imported', programId: 'imported', sessionId: 'og_strength',
        sessionTitle: 'Imported Push', dates: { [TODAY_DAY]: TODAY },
        lifts: { [TODAY_DAY]: { 'Bench Press': [completedSet(80, 5), completedSet(80, 5)] } },
        gymStats: { [TODAY_DAY]: { time: '40:00' } },
        sessionStatus: { [TODAY_DAY]: 'finished' }, runSessions: {}, runs: {},
      },
    },
  });
  const effective = resolveEffectiveDay({ state: made.state, program, dateISO: TODAY, todayISO: TODAY, days: DAYS });
  const focus = selectFocusSession(effective);
  assert.ok(focus);
  assert.equal(focus.source, 'activity-only');
  assert.equal(focus.state, 'completed');
  assert.equal(focus.title, 'Imported Push');
  const surfaces = buildSurfaces({ state: made.state, program, dateISO: TODAY });
  assert.equal(surfaces.disposition.mode, 'done');
  assert.equal(surfaces.card.state, 'completed');
  assert.equal(surfaces.card.title, 'Imported Push');
  assert.equal(surfaces.card.primary.action, 'home-open-day-activity');
});
