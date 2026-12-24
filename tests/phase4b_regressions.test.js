// =============================================================================
// PHASE 4B — corrective regressions converted from the Phase 4A audit
// =============================================================================
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  DAYS, dateForOffset, fullWeekProgram, makeState, planDay, restDay, todayISO,
  weekdayKey, weekStartFor, completedSet, highReadinessState,
  buildSurfaces,
} from './helpers/phase4b-fixtures.js';
import { generateRecommendation } from '../js/brain/recommendations.js';
import { buildMorningBriefing } from '../js/brain/morning-briefing.js';
import { answerCoachQuestion } from '../js/brain/coach-qa.js';
import { dayVerdict, resolveDayDisposition } from '../js/brain/day-verdict.js';
import { readinessRecommendation } from '../js/analytics/scoring/readiness-scoring.js';
import { computeDiagnosticForLift, initEngine, resolveNextProgressionSlot } from '../js/engine.js';
import { evaluateAdaptiveProgression } from '../js/workout/adaptive-progression.js';
import { buildWeeklyReview } from '../js/brain/weekly-review.js';
import { buildLoadBaselineEvidence } from '../js/metrics/training-load.js';
import { buildTodayCardModel } from '../js/home/today-card.js';
import { computeDashboardModel } from '../js/home/dashboard-model.js';
import { resolveEffectiveDay } from '../js/coaching/effective-day.js';

const TODAY = todayISO();
const TODAY_DAY = weekdayKey(TODAY);
const TOMORROW = dateForOffset(1, TODAY);
const TOMORROW_DAY = weekdayKey(TOMORROW);

function programForToday(title = 'Upper Strength') {
  return fullWeekProgram({
    days: {
      [TODAY_DAY]: planDay(title, ['Bench Press']),
    },
    mods: { '1': { sets: 3, reps: '8', intensityLabel: 'Build' } },
  });
}

test('A1 regression: insufficient baseline stays unknown with recent RPEs and never becomes Detraining/ramp-up', () => {
  const today = TODAY;
  const day = TODAY_DAY;
  const mon = dateForOffset(-3, today);
  const tue = dateForOffset(-2, today);
  // Ensure the two prior dates map to distinct day slots when possible.
  const dayMon = weekdayKey(mon);
  const dayTue = weekdayKey(tue);
  const program = fullWeekProgram({
    days: { [day]: planDay('Push B', ['Bench Press']), [dayMon]: planDay('Upper', ['Bench Press']), [dayTue]: restDay() },
    mods: { '1': { sets: 3, reps: '8', intensityLabel: 'Build' } },
  });
  const state = {
    currentWeek: '1', activeProgramId: program.id, activeActivationId: 'a',
    settings: { weightUnit: 'kg' }, loadMetrics: { atl: 0, ctl: 0 },
    weeks: {
      '1': {
        activationId: 'a', programId: program.id,
        dates: { [dayMon]: mon, [day]: today },
        lifts: { [dayMon]: { 'Bench Press': [completedSet(60, 8)] }, [day]: {} },
        gymRpe: { [dayMon]: '8' }, gymStats: { [dayMon]: { time: '40:00' } },
        runs: {}, runSessions: {},
      },
    },
  };
  const baseline = buildLoadBaselineEvidence(state, { throughDate: today });
  assert.equal(baseline.sufficient, false);
  // Legacy recommendation path (direct callers).
  const legacy = generateRecommendation(state, DAYS, program, day, { todayISO: today });
  assert.equal(legacy.severity, 'neutral');
  assert.match(legacy.advice, /Keep logging your workouts/);
  assert.doesNotMatch(`${legacy.headline} ${legacy.advice} ${legacy.badge}`, /Detraining|ramp it up|slipping|spiking|strained|overreaching/i);
  // Effective-day surface path with two RPE readings.
  const state2 = {
    ...state,
    weeks: {
      '1': {
        ...state.weeks['1'],
        dates: { [dayMon]: mon, [dayTue]: tue, [day]: today },
        lifts: {
          [dayMon]: { 'Bench Press': [completedSet(60, 8)] },
          [dayTue]: { 'Bench Press': [completedSet(60, 8)] },
          [day]: {},
        },
        gymRpe: { [dayMon]: '8', [dayTue]: '8' },
        gymStats: { [dayMon]: { time: '40:00' }, [dayTue]: { time: '40:00' } },
      },
    },
  };
  const surfaces = buildSurfaces({ state: state2, program, dateISO: today });
  assert.match(surfaces.disposition.advice, /Building your baseline/);
  assert.doesNotMatch(`${surfaces.rec.headline} ${surfaces.rec.advice} ${surfaces.card.guidance} ${surfaces.briefingText}`, /Detraining|ramp it up|fitness is starting to slip|load is spiking/i);
  assert.equal(surfaces.card.state, 'ready');
  // The legacy baseline test contract remains intact for no effective day.
  const firstWeek = makeState(program, { currentWeek: '1', today }).state;
  const direct = generateRecommendation(firstWeek, DAYS, program, day, { todayISO: today });
  assert.equal(direct.severity, 'neutral');
  assert.match(direct.advice, /Keep logging your workouts/);
});

test('B1/B2 regression: high readiness never overrides a programmed deload in any surface', () => {
  const program = fullWeekProgram({
    days: { [TODAY_DAY]: planDay('Upper Strength', ['Bench Press']) },
    mods: { '1': { sets: 2, reps: '8', intensityLabel: 'Deload' } },
  });
  const made = makeState(program, { currentWeek: '1', today: TODAY });
  const state = highReadinessState(made.state, TODAY);
  const surfaces = buildSurfaces({ state, program, dateISO: TODAY });
  assert.equal(surfaces.disposition.mode, 'deload');
  assert.equal(surfaces.disposition.flags.isDeload, true);
  assert.equal(surfaces.rec.badge, 'Deload');
  assert.match(surfaces.rec.headline, /light/i);
  assert.doesNotMatch(`${surfaces.rec.headline} ${surfaces.rec.advice}`, /push|PR attempt|high-intensity|primed/i);
  assert.doesNotMatch(surfaces.briefing.mission.text, /push|primed|PR attempt|high-intensity/i);
  assert.match(surfaces.briefing.mission.text, /keep it light/i);
  assert.doesNotMatch(surfaces.briefingText, /push|primed/i);
  assert.doesNotMatch(surfaces.qa.answer, /push|primed|high-intensity/i);
  assert.match(surfaces.qa.answer, /deload|keep it light/i);
  assert.equal(surfaces.card.state, 'ready');
  assert.match(surfaces.card.guidance, /lighter prescription|Deload|keep it light/i);
  // Legacy dayVerdict wrapper consumes the effective day when provided.
  const verdict = dayVerdict(surfaces.model, state, program, TODAY_DAY, { effectiveDay: surfaces.effectiveDay });
  assert.equal(verdict.mode, 'deload');
});

test('readiness copy is physiology-only: no PR, high-intensity or push-harder commands', () => {
  for (const score of [90, 72, 58, 45, 20]) {
    const text = readinessRecommendation(score, { sleep: 60, load: 60 });
    assert.doesNotMatch(text, /PR attempt|time trial|high-intensity|push|primed/i);
  }
  assert.match(readinessRecommendation(90, {}), /recovery read|not a training prescription/i);
});

test('C1 regression: one disposition path is wired across production surfaces', () => {
  const files = {
    'js/home/dashboard-model.js': /resolveDayDisposition/,
    'js/home/today-card.js': /resolveDayDisposition/,
    'js/brain/morning-briefing.js': /disposition/,
    'js/brain/coach-qa.js': /disposition/,
    'js/home.js': /effectiveDay/,
    'js/notifications.js': /effectiveDay/,
    'js/notifications/reminder-plan.js': /effectiveDay/,
    'js/workout.js': /effectiveDay/,
    'js/brain/weekly-review.js': /resolveEffectiveDay/,
    'js/brain/recommendations.js': /resolveDayDisposition/,
  };
  for (const [file, pattern] of Object.entries(files)) {
    assert.match(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'), pattern, `${file} must consume the shared effective day/disposition`);
  }
});

test('E1 regression: a workout moved away is rest everywhere and never coached as today', () => {
  const program = fullWeekProgram({ days: { [TODAY_DAY]: planDay('Upper Strength', ['Bench Press']) } });
  const schedule = { [TODAY_DAY]: TOMORROW };
  const made = makeState(program, {
    today: TODAY,
    weekSchedule: { [weekStartFor(TODAY)]: schedule },
    weekScheduleMeta: { [weekStartFor(TODAY)]: { [TODAY_DAY]: { programId: program.id, activationId: 'act_p4b', status: 'moved' } } },
  });
  const surfaces = buildSurfaces({ state: made.state, program, dateISO: TODAY });
  assert.equal(surfaces.disposition.mode, 'rest');
  assert.equal(surfaces.disposition.flags.isMovedAway, true);
  assert.equal(surfaces.effectiveDay.restInfo.movedAway.length, 1);
  assert.equal(surfaces.card.state, 'rest');
  assert.match(surfaces.card.guidance, /moved to|Today is rest/i);
  assert.doesNotMatch(surfaces.card.guidance, /productive zone|follow the program|load/i);
  assert.equal(surfaces.briefing.session.isRest, true);
  assert.match(surfaces.briefing.mission.text, /Rest day/i);
  assert.doesNotMatch(surfaces.briefing.mission.text, /Complete today/i);
  assert.doesNotMatch(`${surfaces.rec.headline} ${surfaces.rec.advice}`, /Complete today|Gym Session|productive zone/i);
  assert.match(surfaces.qa.answer, /rest|moved/i);
  // The moved-in date resolves as the session.
  const friday = buildSurfaces({ state: made.state, program, dateISO: TOMORROW });
  assert.equal(friday.disposition.mode === 'train' || friday.disposition.mode === 'deload', true);
  assert.ok(friday.effectiveDay.items.some((item) => item.source === 'moved-in' || item.state === 'planned'));
});

test('E2 regression: skipped occurrence is not a ready workout, not missed, and weekly review excludes it', () => {
  const program = fullWeekProgram({
    days: { [TODAY_DAY]: planDay('Upper Strength', ['Bench Press']), [weekdayKey(dateForOffset(-1, TODAY))]: planDay('Lower', ['Back Squat']) },
  });
  const made = makeState(program, {
    today: TODAY,
    weekScheduleMeta: { [weekStartFor(TODAY)]: { [TODAY_DAY]: { programId: program.id, activationId: 'act_p4b', status: 'skipped' } } },
  });
  const surfaces = buildSurfaces({ state: made.state, program, dateISO: TODAY });
  assert.equal(surfaces.disposition.mode, 'rest');
  assert.equal(surfaces.disposition.flags.isSkipped, true);
  assert.match(surfaces.disposition.advice, /Skipped for this week/i);
  assert.match(surfaces.disposition.advice, /not a missed session/i);
  assert.equal(surfaces.card.state, 'rest');
  assert.equal(surfaces.card.title, 'Rest day');
  assert.match(surfaces.card.guidance, /not a missed session/i);
  assert.equal(surfaces.briefing.session.isRest, true);
  assert.doesNotMatch(surfaces.briefing.mission.text, /Complete today/i);
  assert.doesNotMatch(surfaces.rec.headline, /Complete today/i);
});

test('E5 regression: deload:true with non-leading label suppresses immediate progression guard (no load-up)', () => {
  const makeProgram = (week2Modifier) => ({
    id: 'p', name: 'Audit Deload Plan', totalWeeks: 8, progressionStyle: 'double',
    days: { mon: { title: 'Upper', desc: 'Bench Press (3x5–8).', lifts: ['Bench Press'], runs: 'Rest' } },
    weeklyVolModifiers: Object.fromEntries(Array.from({ length: 8 }, (_, i) => {
      const week = String(i + 1);
      return [week, week === '2' ? week2Modifier : { sets: 3, reps: '5–8', intensityLabel: 'Build' }];
    })),
  });
  const makeProgState = (program, extra = {}) => ({
    currentWeek: '2', activeProgramId: 'p', activeActivationId: 'a',
    settings: {
      weightUnit: 'kg', progressionIncrement: 2.5, progressionStrategy: 'double',
      progressionGoal: 'strength', exercisePrefs: {},
      equipmentProfiles: [{
        id: 'eqp_default', name: 'Gym', equipment: { barbell: true, rack: true, dumbbells: true, bench: true },
        plateSetup: { kg: { bar: 20, plates: [25, 20, 15, 10, 5, 2.5, 1.25], counts: {} } },
        dumbbells: { kg: [10, 15, 20, 22.5, 25], lb: [] },
      }],
      activeEquipmentProfileId: 'eqp_default',
    },
    weeks: {
      '1': {
        activationId: 'a', programId: 'p', dates: { mon: '2026-01-05' },
        sessionStatus: { mon: 'finished' },
        lifts: { mon: { 'Bench Press': [completedSet(60, 8), completedSet(60, 8), completedSet(60, 8)] } },
        liftMeta: { mon: {} }, runs: {}, runSessions: {},
      },
      '2': {
        activationId: 'a', programId: 'p', dates: { mon: '2026-01-12' },
        lifts: { mon: { 'Bench Press': [] } }, liftMeta: { mon: {} }, runs: {}, runSessions: {},
      },
    },
    ...extra,
  });
  const flaggedProgram = makeProgram({ sets: 3, reps: '5–8', intensityLabel: 'Recovery week', deload: true });
  const flaggedState = makeProgState(flaggedProgram);
  initEngine(() => flaggedState, () => DAYS);
  const flaggedDiag = computeDiagnosticForLift('2', 'mon', 'Bench Press', 8, {
    program: flaggedProgram, target: { sets: 3, reps: '5–8' }, date: '2026-01-12', progressionStyle: 'double',
  });
  assert.equal(flaggedDiag.progression, null);
  assert.match(flaggedDiag.focusNote, /deload/i);
  const flaggedSlot = resolveNextProgressionSlot(flaggedState, {
    weekKey: '2', day: 'mon', exerciseName: 'Bench Press', date: '2026-01-12',
    program: flaggedProgram, programId: 'p', activationId: 'a', unit: 'kg',
  });
  assert.equal(flaggedSlot, null);

  // Applied deload on a normal-labelled build week.
  const appliedProgram = makeProgram({ sets: 3, reps: '5–8', intensityLabel: 'Build' });
  const appliedState = makeProgState(appliedProgram, { deloadApplied: '2' });
  initEngine(() => appliedState, () => DAYS);
  const appliedDiag = computeDiagnosticForLift('2', 'mon', 'Bench Press', 8, {
    program: appliedProgram, target: { sets: 3, reps: '5–8' }, date: '2026-01-12', progressionStyle: 'double',
  });
  assert.equal(appliedDiag.progression, null);
  assert.match(appliedDiag.focusNote, /deload/i);
  // Direct adaptive evaluator deload protection remains honest too.
  const adaptiveHold = evaluateAdaptiveProgression({
    exerciseName: 'Dumbbell Bench Press',
    target: { sets: 3, reps: '8–10' },
    sets: [completedSet(20, 10), completedSet(20, 10)],
    strategy: 'double', goal: 'strength', unit: 'kg', incrementKg: 2.5,
    shape: 'reps', setupId: null, plannedDeload: true,
  });
  assert.equal(adaptiveHold.action, 'hold');
  assert.equal(adaptiveHold.outcome, 'planned-deload');
});

test('E7 regression: weekly review adherence uses effective week overrides', () => {
  const today = '2026-12-24'; // Thursday
  const weekStart = '2026-12-21';
  const set = completedSet(60, 8);
  const program = fullWeekProgram({
    days: {
      mon: planDay('Upper A', ['Bench Press']),
      tue: planDay('Upper B', ['Bench Press']),
      wed: planDay('Upper C', ['Bench Press']),
      thu: planDay('Upper D', ['Bench Press']),
    },
    mods: { '1': { sets: 3, reps: '8', intensityLabel: 'Build' } },
  });
  program.weekOverrides = {
    '1': { days: { wed: { title: 'Rest', badge: 'Rest', color: 'var(--text-muted)', desc: '', runs: 'Rest', lifts: [] } } },
  };
  const state = {
    currentWeek: '1', weekStartedAt: weekStart,
    activeProgramId: program.id, activeActivationId: 'act_p4b',
    settings: { weightUnit: 'kg' },
    weeks: {
      '1': {
        activationId: 'act_p4b', programId: program.id,
        dates: { mon: '2026-12-21', tue: '2026-12-22', wed: '2026-12-23', thu: '2026-12-24' },
        lifts: {
          mon: { 'Bench Press': [set, set, set] },
          tue: { 'Bench Press': [set, set, set] },
          wed: {}, thu: {},
        },
        liftMeta: { mon: {}, tue: {}, wed: {}, thu: {} },
        sessionStatus: { mon: 'finished', tue: 'finished' },
        runs: {}, runSessions: {}, gymRpe: {}, gymStats: {},
      },
    },
  };
  const review = buildWeeklyReview(state, DAYS, program, { today, weekStart });
  assert.equal(review.consistency.done, 2);
  assert.equal(review.consistency.total, 3, 'overridden rest day excluded from planned days');
  assert.equal(review.consistency.pct, 67);
});

test('E6 regression: retained week override controls recommendation, briefing, card and Today preview', () => {
  const overrideProgram = fullWeekProgram({
    days: { [TODAY_DAY]: planDay('Upper Strength', ['Bench Press']) },
    mods: { '1': { sets: 3, reps: '8', intensityLabel: 'Build' } },
  });
  overrideProgram.weekOverrides = {
    '1': {
      days: {
        [TODAY_DAY]: { title: 'Mobility & Rest', badge: 'Rest', color: 'var(--text-muted)', desc: '', runs: 'Rest', lifts: [] },
      },
    },
  };
  const made = makeState(overrideProgram, { today: TODAY });
  const restSurfaces = buildSurfaces({ state: made.state, program: overrideProgram, dateISO: TODAY });
  assert.equal(restSurfaces.effectiveDay.restInfo.isRest, true);
  assert.equal(restSurfaces.disposition.mode, 'rest');
  assert.equal(restSurfaces.card.state, 'rest');
  assert.equal(restSurfaces.briefing.session.isRest, true);

  // Changed title/lifts override is shown/previewed, not the base template.
  const renamedProgram = fullWeekProgram({
    days: { [TODAY_DAY]: planDay('Base Session', ['Bench Press']) },
    mods: { '1': { sets: 3, reps: '8', intensityLabel: 'Build' } },
  });
  renamedProgram.weekOverrides = {
    '1': {
      days: {
        [TODAY_DAY]: { title: 'Custom Upper', badge: 'Training', color: '', desc: 'Dumbbell Bench Press (3×8)', runs: 'Rest', lifts: ['Dumbbell Bench Press'] },
      },
    },
  };
  const made2 = makeState(renamedProgram, { today: TODAY });
  const changeSurfaces = buildSurfaces({ state: made2.state, program: renamedProgram, dateISO: TODAY });
  assert.equal(changeSurfaces.disposition.mode, 'train');
  assert.equal(changeSurfaces.card.title, 'Custom Upper');
  assert.equal(changeSurfaces.briefing.session.title, 'Custom Upper');
  assert.ok(changeSurfaces.card.preview.some((item) => item.name === 'Dumbbell Bench Press'));
  assert.ok(!changeSurfaces.card.preview.some((item) => item.name === 'Bench Press'));
});

test('disposition is pure/read-only: evaluation does not mutate state, history, progression or preferences', () => {
  const program = fullWeekProgram({ days: { [TODAY_DAY]: planDay('Upper Strength', ['Bench Press']) } });
  const made = makeState(program, {
    today: TODAY,
    lifts: { [TODAY_DAY]: { 'Bench Press': [completedSet(60, 8)] } },
    settings: { recoveryAwareProgression: false, weightUnit: 'lbs' },
  });
  const before = JSON.stringify(made.state);
  const programBefore = JSON.stringify(program);
  const surfaces = buildSurfaces({ state: made.state, program, dateISO: TODAY });
  surfaceSanity(surfaces);
  assert.equal(JSON.stringify(made.state), before);
  assert.equal(JSON.stringify(program), programBefore);
});

function surfaceSanity(surfaces) {
  assert.ok(surfaces.effectiveDay && surfaces.disposition && surfaces.card && surfaces.briefing && surfaces.qa);
  assert.equal(typeof surfaces.disposition.mode, 'string');
  assert.equal(typeof surfaces.card.state, 'string');
}
