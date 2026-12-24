// =============================================================================
// PHASE 4B — EFFECTIVE DAY × PHASE 3 SCHEDULE/FLEXIBILITY ACCEPTANCE
//
// Cross-feature journeys: moves, skips, retained week overrides, rotation,
// return/adaptation metadata and weekly-review adherence through the one
// effective-day resolver and shared disposition.
// =============================================================================
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DAYS, buildSurfaces, completedSet, dateForOffset, fullWeekProgram, makeState, planDay,
  restDay, todayISO, weekdayKey, weekStartFor,
} from './helpers/phase4b-fixtures.js';
import { addDaysISO, startOfProgramWeek } from '../js/dates.js';
import { resolveEffectiveDay } from '../js/coaching/effective-day.js';
import { resolveDayDisposition } from '../js/brain/day-verdict.js';
import { buildTodayCardModel } from '../js/home/today-card.js';
import { buildMorningBriefing } from '../js/brain/morning-briefing.js';
import { answerCoachQuestion } from '../js/brain/coach-qa.js';
import { buildWeeklyReview } from '../js/brain/weekly-review.js';
import { reminderDecision, upcomingTrainingDates } from '../js/notifications/reminder-plan.js';
import { buildStrengthInsight } from '../js/home/strength-insight.js';
import { sessionExercisePreview } from '../js/workout/session-preview.js';

const TODAY = todayISO();
const TODAY_DAY = weekdayKey(TODAY);
const TOMORROW = dateForOffset(1, TODAY);
const WEEK_START = weekStartFor(TODAY);

test('E1 cross-surface: moved-away day is rest everywhere; moved-in day is a real planned session', () => {
  const program = fullWeekProgram({
    days: { [TODAY_DAY]: planDay('Upper Strength', ['Bench Press']) },
    mods: { '1': { sets: 3, reps: '8', intensityLabel: 'Build' } },
  });
  const made = makeState(program, {
    today: TODAY,
    weekSchedule: { [WEEK_START]: { [TODAY_DAY]: TOMORROW } },
    weekScheduleMeta: {
      [WEEK_START]: { [TODAY_DAY]: { programId: program.id, activationId: 'act_p4b', status: 'moved' } },
    },
  });
  const snapshot = JSON.stringify(made.state);
  const away = buildSurfaces({ state: made.state, program, dateISO: TODAY });
  assert.equal(away.disposition.mode, 'rest');
  assert.equal(away.disposition.flags.isMovedAway, true);
  assert.match(away.disposition.advice, /moved to/i);
  assert.equal(away.card.state, 'rest');
  assert.match(away.card.guidance, /moved to|Today is rest/i);
  assert.equal(away.briefing.session.isRest, true);
  assert.doesNotMatch(away.briefing.mission.text, /Complete today/i);
  assert.doesNotMatch(`${away.rec.headline} ${away.rec.advice} ${away.qa.answer}`, /Complete today|productive zone/i);
  assert.match(away.qa.answer, /moved|rest/i);

  const decision = reminderDecision(made.state, program, new Date(`${TODAY}T07:30:00`));
  assert.equal(decision.shouldPrompt, false);
  assert.equal(decision.kind, 'rest');
  assert.equal(decision.cardState, 'rest');

  const inbound = buildSurfaces({ state: made.state, program, dateISO: TOMORROW });
  assert.equal(inbound.disposition.mode === 'train' || inbound.disposition.mode === 'deload', true);
  assert.equal(inbound.disposition.flags.isMovedAway, false);
  assert.equal(inbound.effectiveDay.items[0].source, 'moved-in');
  assert.equal(inbound.card.state, 'ready');
  assert.equal(inbound.card.title, 'Upper Strength');
  assert.ok(inbound.card.preview.some((item) => item.name === 'Bench Press'));
  assert.equal(inbound.briefing.session.isRest, false);
  assert.equal(inbound.briefing.session.title, 'Upper Strength');

  // Reminder plan on the next day (or a real future target) points at the moved session.
  const upcoming = upcomingTrainingDates(made.state, program, new Date(`${TODAY}T06:00:00`), { days: 3 });
  assert.ok(upcoming.includes(TOMORROW), 'moved-in date is a real upcoming reminder date');
  assert.equal(upcoming.includes(TODAY), false, 'moved-away day is never prompted');
  assert.equal(JSON.stringify(made.state), snapshot, 'evaluation/reminders never mutate the move');
});

test('E1 cross-week moved session resolves moved-in on the next programme week', () => {
  // Fixed Sunday → next Monday journey (independent of the live weekday).
  const sun = '2026-12-27';
  const mon = '2026-12-28';
  const sourceWeekStart = startOfProgramWeek(sun);
  const program = fullWeekProgram({
    days: { sun: planDay('Sunday Strength', ['Bench Press']) },
    mods: {
      '1': { sets: 3, reps: '8', intensityLabel: 'Build' },
      '2': { sets: 3, reps: '8', intensityLabel: 'Build' },
    },
  });
  const state = {
    currentWeek: '1', weekStartedAt: sourceWeekStart,
    activeProgramId: program.id, activeActivationId: 'act_p4b',
    settings: { weightUnit: 'kg' },
    weeks: { '1': { activationId: 'act_p4b', programId: program.id, dates: {}, lifts: {}, liftMeta: {}, sessionStatus: {} } },
    weekSchedule: { [sourceWeekStart]: { sun: mon } },
    weekScheduleMeta: { [sourceWeekStart]: { sun: { programId: program.id, activationId: 'act_p4b', status: 'moved' } } },
  };
  const away = resolveEffectiveDay({ state, program, dateISO: sun, todayISO: sun, days: DAYS });
  assert.equal(away.restInfo.isRest, true);
  assert.equal(away.restInfo.movedAway[0].toDate, mon);
  const inbound = resolveEffectiveDay({ state, program, dateISO: mon, todayISO: sun, days: DAYS });
  assert.equal(inbound.programmeContext.weekNumber, 2);
  const moved = inbound.items.find((item) => item.source === 'moved-in');
  assert.ok(moved, 'cross-week move target is resolved');
  assert.equal(moved.weekKey, '1');
  assert.equal(moved.day, 'sun');
  assert.equal(moved.title, 'Sunday Strength');
  assert.equal(moved.state, 'planned');
});

test('E2 cross-surface: skipped occurrence is never a ready workout/missed penalty and restores cleanly', () => {
  const program = fullWeekProgram({
    days: { [TODAY_DAY]: planDay('Upper Strength', ['Bench Press']) },
    mods: { '1': { sets: 3, reps: '8', intensityLabel: 'Build' } },
  });
  const made = makeState(program, {
    today: TODAY,
    weekScheduleMeta: {
      [WEEK_START]: { [TODAY_DAY]: { programId: program.id, activationId: 'act_p4b', status: 'skipped' } },
    },
  });
  const surfaces = buildSurfaces({ state: made.state, program, dateISO: TODAY });
  assert.equal(surfaces.disposition.mode, 'rest');
  assert.equal(surfaces.disposition.flags.isSkipped, true);
  assert.match(surfaces.disposition.advice, /Skipped for this week/i);
  assert.match(surfaces.disposition.advice, /not a missed session/i);
  assert.equal(surfaces.card.state, 'rest');
  assert.notEqual(surfaces.card.title, 'Upper Strength');
  assert.match(surfaces.card.guidance, /not a missed session/i);
  assert.equal(surfaces.briefing.session.isRest, true);
  assert.doesNotMatch(surfaces.briefing.mission.text, /Complete today/i);
  assert.match(surfaces.qa.answer, /skipped.*not a missed session/i);
  assert.doesNotMatch(`${surfaces.rec.headline} ${surfaces.rec.advice}`, /Complete today|You missed|should have/i);
  const decision = reminderDecision(made.state, program, new Date(`${TODAY}T07:30:00`));
  assert.equal(decision.shouldPrompt, false);
  assert.equal(decision.kind, 'rest');

  // Restore skip: the same weekday returns as planned everywhere, no data loss.
  const restoredState = {
    ...made.state,
    weekScheduleMeta: { ...made.state.weekScheduleMeta, [WEEK_START]: {} },
  };
  const restored = buildSurfaces({ state: restoredState, program, dateISO: TODAY });
  assert.equal(restored.disposition.mode === 'train' || restored.disposition.mode === 'deload', true);
  assert.equal(restored.disposition.flags.isSkipped, false);
  assert.equal(restored.card.state, 'ready');
  assert.equal(restored.card.title, 'Upper Strength');
  assert.equal(restored.briefing.session.title, 'Upper Strength');
  assert.equal(reminderDecision(restoredState, program, new Date(`${TODAY}T07:30:00`)).shouldPrompt, true);
});

test('E6 cross-surface: retained week override (Rest or changed title/lifts) controls rec, card, briefing, QA, preview and insight', () => {
  const restProgram = fullWeekProgram({
    days: { [TODAY_DAY]: planDay('Upper Strength', ['Bench Press']) },
    mods: { '1': { sets: 3, reps: '8', intensityLabel: 'Build' } },
  });
  restProgram.weekOverrides = {
    '1': {
      days: {
        [TODAY_DAY]: { title: 'Mobility & Rest', badge: 'Rest', color: 'var(--text-muted)', desc: '', runs: 'Rest', lifts: [] },
      },
    },
  };
  const restMade = makeState(restProgram, { today: TODAY });
  const restSurfaces = buildSurfaces({ state: restMade.state, program: restProgram, dateISO: TODAY });
  assert.equal(restSurfaces.effectiveDay.restInfo.isRest, true);
  assert.equal(restSurfaces.disposition.mode, 'rest');
  assert.equal(restSurfaces.card.state, 'rest');
  assert.equal(restSurfaces.briefing.session.isRest, true);
  assert.doesNotMatch(`${restSurfaces.rec.headline} ${restSurfaces.rec.advice} ${restSurfaces.briefing.mission.text}`, /Upper Strength|Complete today/i);
  assert.equal(reminderDecision(restMade.state, restProgram, new Date(`${TODAY}T07:30:00`)).shouldPrompt, false);
  // Home strength insight is suppressed on a rest day (no competing missed/return prompt).
  const insight = buildStrengthInsight(restMade.state, restSurfaces.model, {
    selectedDay: TODAY_DAY, today: TODAY, disposition: restSurfaces.disposition,
    effectiveDay: restSurfaces.effectiveDay,
  });
  assert.equal(insight, null);

  const changedProgram = fullWeekProgram({
    days: { [TODAY_DAY]: planDay('Base Session', ['Bench Press']) },
    mods: { '1': { sets: 3, reps: '8', intensityLabel: 'Build' } },
  });
  changedProgram.weekOverrides = {
    '1': {
      days: {
        [TODAY_DAY]: {
          title: 'Custom Upper', badge: 'Training', color: '', desc: 'Dumbbell Bench Press (3x8)',
          runs: 'Rest', lifts: ['Dumbbell Bench Press'],
        },
      },
    },
  };
  const changedMade = makeState(changedProgram, { today: TODAY });
  const changed = buildSurfaces({ state: changedMade.state, program: changedProgram, dateISO: TODAY });
  assert.equal(changed.disposition.mode, 'train');
  assert.equal(changed.card.state, 'ready');
  assert.equal(changed.card.title, 'Custom Upper');
  assert.equal(changed.briefing.session.title, 'Custom Upper');
  assert.ok(changed.card.preview.some((item) => item.name === 'Dumbbell Bench Press'));
  assert.equal(changed.card.preview.some((item) => item.name === 'Bench Press'), false);
  assert.equal(changed.card.weekOverrideApplied, true);
  // Direct preview helper uses the same override, not the base template.
  assert.deepEqual(
    sessionExercisePreview(changedMade.state, changedProgram, TODAY_DAY, 1).map((item) => item.name),
    ['Dumbbell Bench Press'],
  );
});

test('E7: weekly review adheres by effective dates — skipped excluded, moved-in counted, overrides reflected', () => {
  const weekStart = '2026-11-16';
  const today = '2026-11-20'; // Friday
  const program = fullWeekProgram({
    days: {
      mon: planDay('Upper A', ['Bench Press']),
      wed: planDay('Lower A', ['Back Squat']),
      thu: planDay('Upper B', ['Bench Press']),
    },
    mods: { '3': { sets: 3, reps: '8', intensityLabel: 'Build' } },
  });
  const state = {
    currentWeek: '3', weekStartedAt: weekStart,
    activeProgramId: program.id, activeActivationId: 'act_wr',
    activations: [{ id: 'act_wr', programId: program.id, startDate: '2026-11-02', startWeek: 1 }],
    settings: { weightUnit: 'kg' },
    weeks: {
      '3': {
        activationId: 'act_wr', programId: program.id,
        dates: {
          mon: '2026-11-16', tue: '2026-11-17', wed: '2026-11-18',
          thu: '2026-11-19', fri: '2026-11-20', sat: '2026-11-21', sun: '2026-11-22',
        },
        lifts: {
          mon: { 'Bench Press': [completedSet(60, 8), completedSet(60, 8), completedSet(60, 8)] },
        },
        liftMeta: { mon: {}, wed: {}, thu: {} },
        sessionStatus: { mon: 'finished' },
        gymStats: { mon: { time: '40:00' } },
        gymRpe: { mon: '7' },
        runs: {}, runSessions: {},
      },
    },
    weekSchedule: { [weekStart]: { thu: today } },
    weekScheduleMeta: {
      [weekStart]: {
        wed: { activationId: 'act_wr', programId: program.id, status: 'skipped' },
        thu: { activationId: 'act_wr', programId: program.id, status: 'moved' },
      },
    },
  };
  // Effective plan days: Mon (logged) + Thu moved-in to Fri (planned, not logged).
  // Wed skipped is excluded; the source Thu moved-away is not a plan day.
  const review = buildWeeklyReview(state, DAYS, program, { today, weekStart });
  assert.equal(review.consistency.total, 2);
  assert.equal(review.consistency.done, 1);
  assert.equal(review.consistency.pct, 50);

  // An override turning Thursday into Rest removes it from the denominator too.
  program.weekOverrides = {
    '3': { days: { thu: { title: 'Mobility & Rest', badge: 'Rest', color: '', desc: '', runs: 'Rest', lifts: [] } } },
  };
  state.weekSchedule = {};
  state.weekScheduleMeta = { [weekStart]: { wed: { activationId: 'act_wr', programId: program.id, status: 'skipped' } } };
  const restReview = buildWeeklyReview(state, DAYS, program, { today, weekStart });
  assert.equal(restReview.consistency.total, 1, 'skipped + overridden-rest days excluded');
  assert.equal(restReview.consistency.done, 1);
  assert.equal(restReview.consistency.pct, 100);
});

test('adapted session disposition keeps E3 hold rationale and does not become a miss/failure', () => {
  const program = fullWeekProgram({
    days: { [TODAY_DAY]: planDay('Upper Strength', ['Bench Press']) },
    mods: { '1': { sets: 4, reps: '8', intensityLabel: 'Build' } },
  });
  const made = makeState(program, { today: TODAY });
  made.state.weeks['1'].sessionAdaptations = {
    [TODAY_DAY]: { setsTrimmed: 2, trimmedSets: 2, createdAt: new Date().toISOString() },
  };
  made.state.weeks['1'].liftMeta = { [TODAY_DAY]: { 'Bench Press': { plannedSets: 2 } } };
  const surfaces = buildSurfaces({ state: made.state, program, dateISO: TODAY });
  assert.equal(surfaces.disposition.flags.isAdapted, true);
  assert.equal(surfaces.disposition.progressionPolicy, 'hold-adapted');
  assert.match(surfaces.card.guidance, /Adapted session|adjusted workout|progression is held/i);
  assert.doesNotMatch(surfaces.card.guidance, /push|primed/i);
  assert.equal(surfaces.briefing.disposition.flags.isAdapted, true);
});

test('effective-day evaluation of phase3 states is pure and leaves every slice unchanged', () => {
  const program = fullWeekProgram({
    days: { [TODAY_DAY]: planDay('Upper Strength', ['Bench Press']) },
    mods: { '1': { sets: 3, reps: '8', intensityLabel: 'Build' } },
  });
  program.weekOverrides = {
    '1': { days: { __never__: restDay() } },
  };
  const made = makeState(program, {
    today: TODAY,
    lifts: { [TODAY_DAY]: { 'Bench Press': [completedSet(60, 8), { c: false, w: '60', r: '8' }] } },
    liftMeta: { [TODAY_DAY]: { 'Bench Press': { plannedSets: 3 } } },
    weekScheduleMeta: {
      [WEEK_START]: { [TODAY_DAY]: { programId: program.id, activationId: 'act_p4b', status: 'moved' } },
    },
    weekSchedule: { [WEEK_START]: { [TODAY_DAY]: TOMORROW } },
  });
  made.state.weeks['1'].sessionAdaptations = { [TODAY_DAY]: { setsTrimmed: 1 } };
  const before = JSON.stringify({ state: made.state, program });
  const effective = resolveEffectiveDay({ state: made.state, program, dateISO: TODAY, todayISO: TODAY, days: DAYS });
  resolveDayDisposition({
    state: made.state, program, effectiveDay: effective, todayISO: TODAY,
    model: { baseline: { sufficient: false }, ready: {} },
  });
  buildTodayCardModel({ state: made.state, program, model: null, effectiveDay: effective, now: new Date(`${TODAY}T09:00:00`) });
  buildMorningBriefing({
    state: made.state, model: {}, score: null, program, selectedDay: TODAY_DAY,
    now: new Date(`${TODAY}T09:00:00`), effectiveDay: effective,
  });
  answerCoachQuestion('train-today', { model: {}, session: { isRest: false }, effectiveDay: effective });
  assert.equal(JSON.stringify({ state: made.state, program }), before);
  assert.equal(addDaysISO(TODAY, 0), TODAY);
});
