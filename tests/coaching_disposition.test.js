// =============================================================================
// PHASE 4B — COACHING DISPOSITION ACCEPTANCE
//
// One coherent daily decision across recommendation, briefing, Today card,
// coach Q&A, readiness copy, notifications and Home insight. Converts the 4A
// executable defects (A1/B1/B2/C1/D-17) into permanent regressions.
// =============================================================================
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DAYS, completedSet, dateForOffset, establishedLoadWeeks,
  fullWeekProgram, highReadinessState, makeState, planDay, restDay, todayISO,
  weekdayKey, weekStartFor, buildSurfaces,
} from './helpers/phase4b-fixtures.js';
import { addDaysISO, startOfProgramWeek } from '../js/dates.js';
import { buildLoadBaselineEvidence } from '../js/metrics/training-load.js';
import { generateRecommendation } from '../js/brain/recommendations.js';
import { resolveDayDisposition, dayVerdict, applyPresentationSuppression } from '../js/brain/day-verdict.js';
import { resolveEffectiveDay } from '../js/coaching/effective-day.js';
import { readinessRecommendation, computeReadiness } from '../js/analytics/scoring/readiness-scoring.js';
import { buildMorningBriefing, briefingToText } from '../js/brain/morning-briefing.js';
import { buildTodayCardModel } from '../js/home/today-card.js';
import { computeDashboardModel } from '../js/home/dashboard-model.js';
import { answerCoachQuestion } from '../js/brain/coach-qa.js';
import { reminderDecision } from '../js/notifications/reminder-plan.js';

const TODAY = todayISO();
const TODAY_DAY = weekdayKey(TODAY);
const FORBIDDEN = /detraining|ramp (?:it|back) up|ramp it up|starting to slip|load is spiking|strained|overreaching/i;
const PUSH = /\bpush\b|primed|PR attempt|high-intensity/i;
const PROHIBITED_MODES = new Set(['done', 'rest', 'deload', 'ease-back', 'recover', 'in-progress', 'one-off', 'historical']);

function allSurfaceText(surfaces) {
  return [
    surfaces.model?.rec?.headline, surfaces.model?.rec?.advice,
    surfaces.card?.title, surfaces.card?.guidance, surfaces.card?.description,
    surfaces.briefing?.mission?.text, surfaces.briefing?.coach?.headline,
    surfaces.briefing?.coach?.advice, surfaces.briefingText, surfaces.qa?.answer,
  ].filter(Boolean).join(' | ');
}

function programToday(title = 'Upper Strength', opts = {}) {
  return fullWeekProgram({
    days: {
      [TODAY_DAY]: planDay(title, ['Bench Press']),
      ...(opts.days || {}),
    },
    mods: opts.mods || { '1': { sets: 3, reps: '8', intensityLabel: 'Build' } },
    ...(opts.extra || {}),
  });
}

function establishedState(program, overrides = {}) {
  const made = makeState(program, { today: TODAY, ...overrides });
  return {
    ...made.state,
    weeks: { ...establishedLoadWeeks(addDaysISO(TODAY, -2)), ...(made.state.weeks || {}) },
    loadMetrics: { atl: 60, ctl: 70 },
    ...overrides.extraState,
  };
}

// ---------------------------------------------------------------------------
// A1 / D-01 — baseline evidence gate cannot be bypassed by recent RPEs
// ---------------------------------------------------------------------------

const FIXED_MON = '2026-12-21'; // Monday, deterministic historical/future fixture day

function loadedBaselineWeek(date) {
  return {
    activationId: 'old', programId: 'old',
    dates: { mon: date },
    lifts: { mon: { 'Back Squat': [completedSet(100, 5)] } },
    gymRpe: { mon: '7' },
    gymStats: { mon: { time: '45:00' } },
    runs: {}, runSessions: {},
  };
}

function baselineFixture(status, rpeCount) {
  const offsets = {
    'no-history': [],
    'first-session': [-2],
    'early-weeks': [-12, -10, -8, -6, -4],
    'sparse-history': [-30, -20, -10, -1],
    'returning': [-25, -23, -21],
  }[status];
  const days = {};
  for (let i = 0; i < 6; i += 1) days[DAYS[i]] = planDay(`Day ${i + 1}`, ['Bench Press']);
  const program = fullWeekProgram({
    days,
    mods: { '1': { sets: 3, reps: '8', intensityLabel: 'Build' } },
  });
  const weeks = {};
  offsets.forEach((offset, index) => {
    weeks[`pre_${index}`] = loadedBaselineWeek(addDaysISO(FIXED_MON, offset));
  });
  // Recent RPE entries live on planned days of the live numeric week, with no
  // duration/work attached — valid RPE context, never load evidence.
  const rpeWeek = {
    activationId: 'act', programId: program.id, dates: {}, lifts: {}, liftMeta: {},
    sessionStatus: {}, gymStats: {}, runs: {}, runSessions: {}, gymRpe: {},
  };
  for (let i = 0; i < rpeCount; i += 1) rpeWeek.gymRpe[DAYS[i]] = '8';
  weeks['1'] = rpeWeek;
  const state = {
    currentWeek: '1', weekStartedAt: FIXED_MON,
    activeProgramId: program.id, activeActivationId: 'act',
    settings: { weightUnit: 'kg', progressionIncrement: 2.5, progressionStrategy: 'double', progressionGoal: 'strength' },
    loadMetrics: { atl: 0, ctl: 0 },
    weeks, wellnessLog: [], healthConnect: {},
  };
  return { state, program };
}

test('A1: every insufficient baseline status stays neutral/no ramp-up for 0/1/2/6 recent RPE entries', () => {
  for (const status of ['no-history', 'first-session', 'early-weeks', 'sparse-history', 'returning']) {
    for (const rpeCount of [0, 1, 2, 6]) {
      const { state, program } = baselineFixture(status, rpeCount);
      const baseline = buildLoadBaselineEvidence(state, { throughDate: FIXED_MON });
      assert.equal(baseline.status, status, `${status}/${rpeCount} fixture baseline`);
      assert.equal(baseline.sufficient, false);

      // Legacy direct recommendation contract (generateRecommendation shape).
      const rec = generateRecommendation(state, DAYS, program, 'mon', { todayISO: FIXED_MON });
      assert.equal(rec.severity, 'neutral', `${status}/${rpeCount} severity`);
      assert.match(rec.advice, /Keep logging your workouts/);
      assert.doesNotMatch(`${rec.headline} ${rec.advice} ${rec.badge}`, FORBIDDEN);
      assert.notEqual(rec.badge, 'Detraining');

      // Real effective-day/surface path.
      const surfaces = buildSurfaces({ state, program, dateISO: FIXED_MON });
      assert.equal(surfaces.model.rec.mode, 'train');
      assert.equal(surfaces.model.rec.adviceClass, 'baseline-building');
      assert.equal(surfaces.disposition.mode, 'train');
      assert.equal(surfaces.disposition.adviceClass, 'baseline-building');
      assert.match(surfaces.rec.headline, /Building your baseline/);
      assert.doesNotMatch(allSurfaceText(surfaces), FORBIDDEN);
      assert.equal(surfaces.card.state, 'ready');
      assert.equal(surfaces.briefing.disposition.mode, 'train');
      assert.equal(surfaces.qa.answer, surfaces.qa.answer, 'answer present');
      assert.match(surfaces.qa.answer, /baseline|train to plan/i);
      // Baseline building cannot claim high confidence from RPE context.
      assert.notEqual(surfaces.disposition.confidence, 'high');
    }
  }
});

test('D-01: an established baseline may interpret load, but no RPE bypass turns unknown load into advice', () => {
  const program = programToday();
  const made = makeState(program, { today: TODAY });
  // Sufficient dated load evidence is required; ATL/CTL alone without it is unknown.
  const withMetricsOnly = {
    ...made.state,
    loadMetrics: { atl: 2, ctl: 80 },
    weeks: { ...made.state.weeks, '1': { ...made.state.weeks['1'], gymRpe: { [TODAY_DAY]: '8' }, gymStats: { [TODAY_DAY]: { time: '45:00' } } } },
  };
  const rec = generateRecommendation(withMetricsOnly, DAYS, program, TODAY_DAY, { todayISO: TODAY });
  assert.equal(rec.severity, 'neutral');
  assert.match(rec.advice, /Keep logging your workouts/);

  const established = establishedState(program);
  const surfaces = buildSurfaces({ state: established, program, dateISO: TODAY });
  assert.equal(surfaces.model.baseline.sufficient, true);
  assert.notEqual(surfaces.disposition.adviceClass, 'baseline-building');
  assert.equal(surfaces.disposition.mode, 'train');
  assert.doesNotMatch(allSurfaceText(surfaces), PUSH);
});

// ---------------------------------------------------------------------------
// Precedence matrix — one primary mode, coherent copy across every surface
// ---------------------------------------------------------------------------

function expectCoherent(surfaces, expectedMode, label) {
  assert.equal(surfaces.disposition.mode, expectedMode, `${label} disposition mode`);
  assert.equal(surfaces.model.rec.mode, expectedMode, `${label} rec mode`);
  assert.equal(surfaces.model.disposition.mode, expectedMode, `${label} model disposition`);
  assert.equal(surfaces.card.disposition.mode, expectedMode, `${label} card disposition`);
  assert.equal(surfaces.briefing.disposition.mode, expectedMode, `${label} briefing disposition`);
  const text = allSurfaceText(surfaces);
  if (PROHIBITED_MODES.has(expectedMode) || surfaces.disposition.adviceClass === 'baseline-building') {
    assert.doesNotMatch(text, PUSH, `${label} copy guard`);
  }
}

test('precedence: done, in-progress, rest, moved-away, skipped, deload, ease-back, recover and train agree', () => {
  // done
  {
    const program = programToday();
    const made = makeState(program, {
      today: TODAY,
      lifts: { [TODAY_DAY]: { 'Bench Press': [completedSet(60, 8)] } },
      sessionStatus: { [TODAY_DAY]: 'finished' },
    });
    const surfaces = buildSurfaces({ state: made.state, program, dateISO: TODAY });
    expectCoherent(surfaces, 'done', 'done');
    assert.equal(surfaces.card.state, 'completed');
    assert.match(surfaces.qa.answer, /logged|already/i);
    assert.doesNotMatch(surfaces.briefing.mission.text, /Complete today|keep it light/i);
  }

  // in-progress
  {
    const program = programToday();
    const made = makeState(program, {
      today: TODAY,
      lifts: { [TODAY_DAY]: { 'Bench Press': [completedSet(60, 8)] } },
    });
    const surfaces = buildSurfaces({ state: made.state, program, dateISO: TODAY });
    expectCoherent(surfaces, 'in-progress', 'in-progress');
    assert.match(surfaces.card.state, /in_progress|unresolved/);
    assert.match(surfaces.disposition.advice, /Pick up where you left off/);
    assert.equal(surfaces.disposition.nextAction, 'resume');
  }

  // rest (ordinary)
  {
    const program = fullWeekProgram({ days: { [TODAY_DAY]: restDay() } });
    const made = makeState(program, { today: TODAY });
    const surfaces = buildSurfaces({ state: made.state, program, dateISO: TODAY });
    expectCoherent(surfaces, 'rest', 'rest');
    assert.equal(surfaces.card.state, 'rest');
    assert.match(surfaces.mission?.text || surfaces.briefing.mission.text, /Rest day/i);
  }

  // moved-away (mode rest + flag)
  {
    const program = programToday();
    const tomorrow = dateForOffset(1, TODAY);
    const weekStart = weekStartFor(TODAY);
    const made = makeState(program, {
      today: TODAY,
      weekSchedule: { [weekStart]: { [TODAY_DAY]: tomorrow } },
      weekScheduleMeta: { [weekStart]: { [TODAY_DAY]: { programId: program.id, activationId: 'act_p4b', status: 'moved' } } },
    });
    const surfaces = buildSurfaces({ state: made.state, program, dateISO: TODAY });
    expectCoherent(surfaces, 'rest', 'moved-away');
    assert.equal(surfaces.disposition.flags.isMovedAway, true);
    assert.equal(surfaces.card.state, 'rest');
    assert.match(surfaces.qa.answer, /moved|rest/i);
    assert.doesNotMatch(textOf(surfaces), /Complete today/i);
    assert.match(surfaces.disposition.advice, /moved to/i);
  }

  // skipped (mode rest + flag)
  {
    const program = programToday();
    const weekStart = weekStartFor(TODAY);
    const made = makeState(program, {
      today: TODAY,
      weekScheduleMeta: { [weekStart]: { [TODAY_DAY]: { programId: program.id, activationId: 'act_p4b', status: 'skipped' } } },
    });
    const surfaces = buildSurfaces({ state: made.state, program, dateISO: TODAY });
    expectCoherent(surfaces, 'rest', 'skipped');
    assert.equal(surfaces.disposition.flags.isSkipped, true);
    assert.match(surfaces.qa.answer, /skipped.*not a missed session/i);
    assert.doesNotMatch(textOf(surfaces), /Complete today/i);
  }

  // deload (planned, regardless of readiness)
  {
    const program = programToday('Upper Strength', { mods: { '1': { sets: 2, reps: '8', intensityLabel: 'Deload' } } });
    const made = makeState(program, { today: TODAY });
    const state = establishedState(program);
    const strong = highReadinessState(state, TODAY);
    const surfaces = buildSurfaces({ state: strong, program, dateISO: TODAY });
    expectCoherent(surfaces, 'deload', 'deload');
    assert.equal(surfaces.disposition.flags.isDeload, true);
    assert.equal(surfaces.card.state, 'ready');
    assert.doesNotMatch(textOf(surfaces), /push|primed|PR attempt|high-intensity/i);
    assert.match(surfaces.briefing.mission.text, /keep it light/i);
    assert.match(surfaces.qa.answer, /keep it light|deload/i);
    assert.ok(made);
  }

  // ease-back (return adjustment applied to today's session)
  {
    const program = programToday();
    const made = makeState(program, { today: TODAY });
    const weekKey = String(made.state.currentWeek);
    made.state.weeks[weekKey].returnAdjustments = {
      [TODAY_DAY]: { mode: 'reduce-weight', weightReductionPct: 10, setsReduction: 0, createdAt: new Date().toISOString() },
    };
    const surfaces = buildSurfaces({ state: made.state, program, dateISO: TODAY });
    expectCoherent(surfaces, 'ease-back', 'ease-back');
    assert.equal(surfaces.disposition.flags.isReturnAdjusted, true);
    assert.equal(surfaces.disposition.progressionPolicy, 'hold-return');
    assert.match(surfaces.card.guidance, /Return adjustment|Ease back/i);
    assert.match(surfaces.briefing.mission.text, /ease back/i);
    assert.match(surfaces.qa.answer, /ease back|return adjustment/i);
  }

  // recover (high fatigue risk with nothing higher-priority active)
  {
    const program = programToday();
    const made = makeState(program, { today: TODAY });
    const risk = { level: 'high', headline: 'Fatigue signals stacked', signals: [{ key: 'deepFatigue' }] };
    const surfaces = buildSurfaces({ state: made.state, program, dateISO: TODAY, risk });
    expectCoherent(surfaces, 'recover', 'recover');
    assert.equal(surfaces.disposition.flags.highRisk, true);
    assert.match(surfaces.card.guidance, /easy|lighter|shorter/i);
    assert.match(surfaces.briefing.mission.text, /Keep today’s .* easy/i);
    assert.match(surfaces.qa.answer, /Keep today easy/i);
    assert.equal(surfaces.disposition.progressionPolicy, 'hold-recovery');
  }

  // train (normal day, including strong recovery signals, no push)
  {
    const program = programToday();
    const strong = highReadinessState(establishedState(program), TODAY);
    const surfaces = buildSurfaces({ state: strong, program, dateISO: TODAY });
    expectCoherent(surfaces, 'train', 'train');
    assert.equal(surfaces.disposition.adviceClass, 'follow-plan');
    assert.equal(surfaces.card.state, 'ready');
    assert.doesNotMatch(textOf(surfaces), PUSH);
  }
});

function textOf(surfaces) {
  return [surfaces.model?.rec?.headline, surfaces.model?.rec?.advice, surfaces.card?.guidance, surfaces.card?.description,
    surfaces.briefing?.mission?.text, surfaces.briefingText, surfaces.qa?.answer].filter(Boolean).join(' | ');
}

test('one-off active focus wins over the programme day without completing or changing it', () => {
  const program = programToday();
  const made = makeState(program, { today: TODAY });
  const key = 'session:one-off-test';
  made.state.weeks[key] = {
    sessionId: 'one-off-test', sessionKind: 'empty', sessionTitle: 'One-off Strength',
    sessionDay: TODAY_DAY, dates: { [TODAY_DAY]: TODAY },
    lifts: { [TODAY_DAY]: { 'Bench Press': [completedSet(60, 8), { c: false, w: '60', r: '8' }] } },
    liftMeta: { [TODAY_DAY]: {} }, runs: {}, runSessions: {},
  };
  made.state.activeStrengthSessionKey = key;
  const surfaces = buildSurfaces({ state: made.state, program, dateISO: TODAY });
  expectCoherent(surfaces, 'one-off', 'one-off');
  assert.equal(surfaces.disposition.nextAction, 'resume');
  assert.ok(surfaces.disposition.items.some((item) => item.source === 'one-off'));
  assert.ok(surfaces.disposition.items.some((item) => item.source === 'programme' && item.state === 'planned'));
  assert.equal(surfaces.disposition.progressionPolicy, 'normal');
  assert.doesNotMatch(textOf(surfaces), PUSH);
});

test('B1/B2: deload + strong readiness never says push/PR in briefing, card, recommendation or coach', () => {
  const program = programToday('Upper Strength', { mods: { '1': { sets: 2, reps: '8', intensityLabel: 'Deload' } } });
  const state = highReadinessState(establishedState(program), TODAY);
  const surfaces = buildSurfaces({ state, program, dateISO: TODAY });
  assert.equal(surfaces.disposition.mode, 'deload');
  assert.equal(surfaces.disposition.flags.isDeload, true);
  assert.equal(surfaces.model.rec.mode, 'deload');
  assert.equal(surfaces.model.rec.badge, 'Deload');
  assert.match(surfaces.model.rec.headline, /Deload week — keep it light/);
  assert.match(surfaces.briefingText, /keep it light/i);
  assert.doesNotMatch(surfaces.briefingText, /push|primed/i);
  assert.doesNotMatch(textOf(surfaces), PUSH);
  assert.match(surfaces.qa.answer, /Deload|keep it light/i);
  assert.equal(surfaces.card.state, 'ready');
  assert.match(surfaces.card.guidance, /Deload|lighter prescription/i);
  // Legacy wrapper consumes the same effective day when supplied.
  const verdict = dayVerdict(surfaces.model, state, program, TODAY_DAY, { effectiveDay: surfaces.effectiveDay });
  assert.equal(verdict.mode, 'deload');
  assert.equal(verdict.isDeloadWeek, true);
});

test('D-17: readiness-score copy is physiology/evidence only across its bands', () => {
  for (const score of [95, 90, 72, 58, 45, 20]) {
    for (const confidence of ['high', 'moderate', 'low']) {
      const text = readinessRecommendation(score, { sleep: 55, load: 50 }, { confidence, evidence: [{ key: 'sleep' }] });
      assert.doesNotMatch(text, /PR attempt|time trial|high-intensity|\bpush\b|primed/i, `${score}/${confidence}`);
    }
  }
  const single = computeReadiness({ sleepHours: 8.5 });
  assert.equal(single.confidence, 'low');
  assert.equal(single.inputCount, 1);
  assert.doesNotMatch(single.recommendation, /good day to push|push it|PR attempt|primed/i);
  assert.match(single.recommendation, /not enough to recommend pushing or backing off/i);
});

test('C1: the shared disposition is consumed across daily surfaces and legacy dayVerdict remains compatible', () => {
  const program = programToday();
  const made = makeState(program, { today: TODAY });
  const effectiveDay = resolveEffectiveDay({ state: made.state, program, dateISO: TODAY, todayISO: TODAY, days: DAYS });
  const model = computeDashboardModel(made.state, DAYS, program, TODAY_DAY, { today: TODAY, todayISO: TODAY, effectiveDay });
  assert.equal(model.rec.disposition.mode, model.disposition.mode);
  assert.equal(dayVerdict(model, made.state, program, TODAY_DAY).mode, 'train');
  assert.equal(dayVerdict(model, made.state, program, TODAY_DAY, { effectiveDay }).mode,
    resolveDayDisposition({ state: made.state, program, model, effectiveDay }).mode);
  // No surface silently re-derives from a moved-away weekday boolean.
  const rem = reminderDecision(made.state, program, new Date(`${TODAY}T07:30:00`));
  assert.equal(rem.shouldPrompt, true);
  assert.equal(rem.title, 'Upper Strength');
  const composed = buildMorningBriefing({
    state: made.state, model, score: null, program, selectedDay: TODAY_DAY,
    now: new Date(`${TODAY}T09:00:00`), effectiveDay, disposition: model.disposition,
  });
  assert.match(briefingToText(composed), /Upper Strength/);
});

test('dismissal is presentation-only after computation and never alters decision/state/flags', () => {
  const program = programToday();
  const made = makeState(program, { today: TODAY });
  const risk = { level: 'high', headline: 'Fatigue signals stacked', signals: [{ key: 'deepFatigue' }] };
  const before = JSON.stringify(made.state);
  const base = resolveDayDisposition({
    state: made.state,
    program,
    model: { ready: { hasData: true, score: 70, confidence: 'high' }, baseline: { sufficient: true }, load: { hasData: true, acwr: 1, tsb: 0 } },
    risk,
    todayISO: TODAY,
  });
  assert.equal(base.mode, 'recover');
  assert.equal(base.flags.highRisk, true);
  const dismissed = applyPresentationSuppression(base, {
    dateISO: base.dateISO, signature: base.dismissalSignature, dismissed: true,
  });
  assert.equal(dismissed.presentationSuppression.dismissed, true);
  assert.equal(dismissed.mode, base.mode);
  assert.equal(dismissed.advice, base.advice);
  assert.equal(dismissed.progressionPolicy, base.progressionPolicy);
  assert.equal(dismissed.nextAction, base.nextAction);
  assert.deepEqual(dismissed.flags, base.flags);
  assert.equal(dismissed.flags.highRisk, true, 'safety/fatigue flags remain visible');
  assert.deepEqual(dismissed.session, base.session);
  // A changed signal or date returns un-suppressed.
  assert.equal(applyPresentationSuppression(base, {
    dateISO: base.dateISO, signature: `${base.dismissalSignature}|changed`, dismissed: true,
  }).presentationSuppression.dismissed, false);
  assert.equal(applyPresentationSuppression(base, {
    dateISO: addDaysISO(base.dateISO, -1), signature: base.dismissalSignature, dismissed: true,
  }).presentationSuppression.dismissed, false);
  assert.equal(JSON.stringify(made.state), before, 'no dismissal/state mutation');
});

test('historical and future dates never receive current readiness-based coaching', () => {
  const program = fullWeekProgram({
    days: {
      mon: planDay('Upper Strength', ['Bench Press']),
      thu: planDay('Lower Strength', ['Back Squat']),
    },
  });
  const anchor = startOfProgramWeek('2026-12-21');
  const state = {
    currentWeek: '1', weekStartedAt: anchor,
    activeProgramId: program.id, activeActivationId: 'act',
    activations: [{ id: 'act', programId: program.id, startDate: anchor, startWeek: 1 }],
    settings: { weightUnit: 'kg' },
    weeks: {},
  };
  const historical = resolveDayDisposition({
    state, program, todayISO: '2026-12-24', days: DAYS,
    effectiveDay: resolveEffectiveDay({ state, program, dateISO: '2026-12-21', todayISO: '2026-12-24', days: DAYS }),
  });
  assert.equal(historical.mode, 'historical');
  assert.equal(historical.historical, true);
  assert.equal(historical.nextAction, 'none');
  assert.equal(historical.canProjectGain, false);

  const futureDay = resolveEffectiveDay({ state, program, dateISO: '2026-12-24', todayISO: '2026-12-21', days: DAYS });
  const future = resolveDayDisposition({
    state, program, todayISO: '2026-12-21', days: DAYS,
    model: { ready: { hasData: true, score: 95, confidence: 'high' }, baseline: { sufficient: true } },
    effectiveDay: futureDay,
  });
  assert.equal(future.future, true);
  assert.equal(future.historical, false);
  assert.equal(future.nextAction, 'preview-only');
  assert.equal(future.adviceClass, 'preview');
  assert.equal(future.canProjectGain, false);
  assert.doesNotMatch(future.advice, /push|primed|ready|recovered/i);
  assert.match(future.advice, /Preview only/i);
});

test('high fatigue during an active session resumes with caution only — no automatic stop/reduce', () => {
  const program = programToday();
  const made = makeState(program, {
    today: TODAY,
    lifts: { [TODAY_DAY]: { 'Bench Press': [completedSet(60, 8)] } },
    sessionStatus: { [TODAY_DAY]: 'in_progress' },
  });
  const before = JSON.stringify(made.state);
  const risk = { level: 'high', headline: 'Fatigue signals stacked', signals: [{ key: 'deepFatigue' }] };
  const surfaces = buildSurfaces({ state: made.state, program, dateISO: TODAY, risk });
  assert.equal(surfaces.disposition.mode, 'in-progress');
  assert.equal(surfaces.disposition.nextAction, 'resume');
  assert.equal(surfaces.disposition.progressionPolicy, 'hold-recovery');
  assert.match(surfaces.disposition.advice, /Fatigue signals are high/i);
  assert.match(surfaces.disposition.advice, /comfortable|finish early/i);
  assert.match(surfaces.disposition.advice, /nothing is changed automatically/i);
  assert.equal(surfaces.card.primary?.label, 'Resume workout');
  assert.equal(JSON.stringify(made.state), before, 'no auto stop/reduce/rewrite');
});
