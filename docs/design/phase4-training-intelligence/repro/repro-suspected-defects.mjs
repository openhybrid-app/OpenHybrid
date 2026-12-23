// @ts-check
// =============================================================================
// Phase 4A audit — deterministic read-only reproductions of suspected defects.
//
// Everything below runs against the real production modules imported from the
// repository at the 0.38.0 baseline. Nothing here writes production data,
// mutates storage or changes behaviour: every fixture is an in-memory synthetic
// athlete. Run with:
//   node docs/design/phase4-training-intelligence/repro/repro-suspected-defects.mjs
// =============================================================================
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

import { generateRecommendation } from '../../../../js/brain/recommendations.js';
import { buildMorningBriefing, briefingToText } from '../../../../js/brain/morning-briefing.js';
import { buildWeeklyReview } from '../../../../js/brain/weekly-review.js';
import { answerCoachQuestion } from '../../../../js/brain/coach-qa.js';
import { dayBlueprintForWeek } from '../../../../js/programs/week-overrides.js';
import { computeDashboardModel } from '../../../../js/home/dashboard-model.js';
import { buildTodayCardModel } from '../../../../js/home/today-card.js';
import { buildLoadBaselineEvidence } from '../../../../js/metrics/training-load.js';
import { buildReadinessSnapshot, hrvStatusFromRows } from '../../../../js/analytics/readiness.js';
import { assessOvertrainingRisk, riskSignature } from '../../../../js/brain/risk.js';
import { recoverySignalForState, RECOVERY_PROGRESSION_IGNORED_SIGNALS } from '../../../../js/workout/recovery-context.js';
import { latestHealthReading } from '../../../../js/health/health-sources.js';
import { scheduledDayForDate, isMovedAway, isDaySkipped } from '../../../../js/schedule/week.js';
import { todayProgramDay } from '../../../../js/dates.js';
import { computeDiagnosticForLift, initEngine, resolveNextProgressionSlot, evaluateProgressionDecision } from '../../../../js/engine.js';
import { classifyPlannedSession } from '../../../../js/workout/planned-session.js';
import { evaluateAdaptiveProgression } from '../../../../js/workout/adaptive-progression.js';
import { exercisePerformanceHistory } from '../../../../js/workout/exercise-history.js';
import { resolveProgramPhase } from '../../../../js/programs/phase.js';
import { isDeloadModifier } from '../../../../js/schema.js';

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const TODAY = '2026-12-24'; // Thursday
const WEEK_START = '2026-12-21';

const results = [];
function report(id, title, observed, expected, verdict) {
  results.push({ id, title, observed, expected, status: verdict });
  console.log(`\n[${id}] ${title}`);
  console.log(`  observed: ${JSON.stringify(observed)}`);
  console.log(`  expected: ${JSON.stringify(expected)}`);
  console.log(`  verdict: ${verdict}`);
}
const DEFECT = 'DEFECT_CONFIRMED';
const PRESERVED = 'PRESERVED_BEHAVIOUR';
const GAP = 'CONFIRMED_GAP';

function baseState(overrides = {}) {
  return {
    currentWeek: '1',
    activeProgramId: 'p',
    activeActivationId: 'a',
    settings: {
      name: 'Audit Athlete', weightUnit: 'kg', distanceUnit: 'km', weekStartDay: 'mon',
      progressionGoal: 'strength', progressionStrategy: 'double', progressionIncrement: 2.5,
      recoveryAwareProgression: true, modules: {},
    },
    loadMetrics: { atl: 0, ctl: 0 },
    healthConnect: {},
    wellnessLog: [],
    weeks: {},
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// A. generateRecommendation: insufficient load baseline bypassed by 2 RPEs
// ---------------------------------------------------------------------------
{
  const program = {
    id: 'p', name: 'Audit Plan', totalWeeks: 8,
    days: {
      mon: { title: 'Upper', lifts: ['Bench Press'], runs: 'Rest' },
      thu: { title: 'Push B', lifts: ['Bench Press'], runs: 'Rest' },
    },
    weeklyVolModifiers: { '1': { sets: 3, reps: 8 } },
  };
  const state = baseState({
    weeks: {
      '1': {
        activationId: 'a', programId: 'p',
        dates: { mon: '2026-12-21', tue: '2026-12-22' },
        lifts: {
          mon: { 'Bench Press': [{ c: true, w: '60', r: '8', tr: '8' }] },
          tue: { 'Bench Press': [{ c: true, w: '60', r: '8', tr: '8' }] },
        },
        gymRpe: { mon: '8', tue: '8' },
        gymStats: { mon: { time: '40:00' }, tue: { time: '40:00' } },
        runs: {}, runSessions: {},
      },
    },
  });
  const baseline = buildLoadBaselineEvidence(state, { throughDate: TODAY });
  const rec = generateRecommendation(state, DAYS, program, 'thu', { todayISO: TODAY });
  report('A1', 'Insufficient load baseline + two recent RPEs bypasses the building-baseline guard',
    { baselineStatus: baseline.status, baselineSufficient: baseline.sufficient, headline: rec.headline, badge: rec.badge, advice: rec.advice },
    'Building your baseline guard (neutral, "Keep logging your workouts…")', DEFECT);
  assert.equal(baseline.sufficient, false, 'fixture must have an insufficient baseline');
  assert.equal(rec.badge, 'Detraining', 'reproduced Detraining advice despite insufficient baseline');
}

// ---------------------------------------------------------------------------
// B. Morning briefing: high readiness says push during a programmed deload
// ---------------------------------------------------------------------------
{
  const program = {
    id: 'p', name: 'Audit Plan', totalWeeks: 8,
    days: { thu: { title: 'Upper Strength', lifts: ['Bench Press'], runs: 'Rest' } },
    weeklyVolModifiers: {
      '4': { sets: 2, reps: 8, intensityLabel: 'Deload' },
    },
  };
  const state = baseState({ currentWeek: '4' });
  const rec = generateRecommendation(state, DAYS, program, 'thu', { todayISO: TODAY });
  const model = {
    rec,
    ready: { hasData: true, score: 92, status: 'Peak', confidence: 'high', inputCount: 3, available: ['hrv', 'sleep', 'wellness'] },
  };
  const briefing = buildMorningBriefing({
    state, model, score: { score: 80, delta: 2 }, program, selectedDay: 'thu',
    now: new Date(`${TODAY}T09:00:00`), days: DAYS,
  });
  report('B1', 'High readiness overrides a programmed deload in the morning mission',
    {
      deloadNotePresent: !!briefing.deload,
      coachHeadline: briefing.coach.headline,
      mission: briefing.mission.text,
      textIncludesPush: /push/i.test(briefingToText(briefing)),
    },
    'Deload mission keeps intent light; no push instruction on a programmed deload', DEFECT);
  assert.equal(resolveProgramPhase(program, '4', state).isDeload, true);
  assert.equal(briefing.coach.headline, 'Deload week — keep it light');
  assert.match(briefing.mission.text, /push/i, 'reproduced push mission on deload');

  const qa = answerCoachQuestion('train-today', { model, risk: null, session: { isRest: false, label: 'Gym Session' } });
  report('B2', 'Ask-the-coach repeats the unguarded push recommendation on the same deload day',
    { intent: qa.intent, answer: qa.answer },
    'The ask-the-coach answer respects the same deload/week disposition as the verdict/recommendation', DEFECT);
  assert.match(qa.answer, /primed|push/i);
}

// ---------------------------------------------------------------------------
// C. Shared day verdict is not consumed by any production surface
// ---------------------------------------------------------------------------
{
  const here = dirname(fileURLToPath(import.meta.url));
  const root = resolve(here, '../../../..');
  let grep = '';
  try {
    grep = execFileSync('grep', ['-rn', 'dayVerdict', resolve(root, 'js')], { encoding: 'utf8' });
  } catch (error) {
    grep = String(error?.stdout || '');
  }
  const lines = grep.trim().split('\n').filter(Boolean);
  const definitionOnly = lines.filter((line) => line.includes('js/brain/day-verdict.js'));
  const consumers = lines.filter((line) => !line.includes('js/brain/day-verdict.js'));
  report('C1', 'dayVerdict() has no production consumer — precedence lives in each surface',
    { totalMatches: lines.length, definitionFileMatches: definitionOnly.length, consumers },
    'At least the briefing/recommendation/cockpit/analytics surfaces consume the one shared verdict', DEFECT);
  assert.equal(consumers.length, 0, 'no production file calls dayVerdict');
}

// ---------------------------------------------------------------------------
// D. Recovery context separation + Garmin sleep gap + load-only risk stacking
// ---------------------------------------------------------------------------
{
  // D1 — the two intentional exclusions are real and tested.
  const ignoredState = baseState({
    currentWeek: '2',
    weeks: { '2': { gymRpe: { mon: '9', wed: '8', fri: '8' }, runs: {} } },
  });
  const filtered = assessOvertrainingRisk({
    load: { hasData: true, acwr: 1.0, tsb: 0 },
    ready: { hasData: true, score: 70, confidence: 'high' },
    baseline: { sufficient: true, status: 'established' },
  }, ignoredState, DAYS, { ignoreSignals: RECOVERY_PROGRESSION_IGNORED_SIGNALS, todayISO: TODAY });
  report('D1', 'Recovery-aware progression intentionally ignores highRpeStreak and scoreSlide',
    { ignored: RECOVERY_PROGRESSION_IGNORED_SIGNALS, filteredLevel: filtered.level, filteredSignals: filtered.signals.map((s) => s.key) },
    'Both circular signals stay excluded; risk level becomes none when only a hard-effort streak is present', PRESERVED);
  assert.equal(filtered.level, 'none');

  // D2 — Garmin sleep is visible to readiness but invisible to risk.sleepDebt.
  const garminState = baseState({
    currentWeek: '2',
    garmin: {
      daily: {
        '2026-12-22': { sleepHours: 5.0 },
        '2026-12-23': { sleepHours: 5.1 },
        '2026-12-24': { sleepHours: 5.2 },
      },
    },
    healthConnect: {},
  });
  const sleepReading = latestHealthReading(garminState, 'sleepHours', { todayISO: TODAY, days: 30, maxAgeDays: 2 });
  const risk = assessOvertrainingRisk({
    load: { hasData: true, acwr: 1.0, tsb: 0 },
    ready: { hasData: true, score: 70, confidence: 'high' },
    baseline: { sufficient: true, status: 'established' },
  }, garminState, DAYS, { todayISO: TODAY });
  const snapshot = buildReadinessSnapshot(garminState, { todayISO: TODAY });
  report('D2', 'Garmin-primary sleep reaches readiness but never reaches the risk sleep-debt signal',
    {
      latestSleepReading: sleepReading.value, sleepSource: sleepReading.source,
      readinessSleepComponent: snapshot.ready.components?.sleep ?? null,
      riskSignals: risk.signals.map((s) => s.key),
      sleepDebtSignal: risk.signals.some((s) => s.key === 'sleepDebt'),
    },
    'A risk signal that reads sleep should use the same merged health source as readiness', DEFECT);
  assert.equal(risk.signals.some((s) => s.key === 'sleepDebt'), false, 'reproduced missing Garmin sleep debt');

  // D3 — two load-derived signals alone escalate risk to "high".
  const loadOnly = assessOvertrainingRisk({
    load: { hasData: true, acwr: 1.6, tsb: -30 },
    ready: { hasData: true, score: 70, confidence: 'high' },
    baseline: { sufficient: true, status: 'established' },
  }, baseState(), DAYS, { todayISO: TODAY });
  report('D3', 'Load-only ACWR spike + TSB debt (same sRPE series) reaches high escalation alone',
    { level: loadOnly.level, score: loadOnly.score, signals: loadOnly.signals.map((s) => s.key), headline: loadOnly.headline },
    'Escalation should require an independent non-load signal or state clearly that this is load-based', GAP);
  assert.equal(loadOnly.level, 'high');
  assert.deepEqual(loadOnly.signals.map((s) => s.key), ['acwrSpike', 'deepFatigue']);
}

function withEstablishedHistory(state) {
  const dates = ['2026-11-24', '2026-11-27', '2026-11-30', '2026-12-03', '2026-12-06', '2026-12-09', '2026-12-12', '2026-12-15'];
  const weeks = { ...state.weeks };
  dates.forEach((date, i) => {
    weeks[`audit_hist_${i}`] = {
      activationId: 'old', programId: 'old',
      dates: { mon: date },
      lifts: { mon: { 'Back Squat': [{ c: true, w: '100', r: '5', tr: '5' }] } },
      gymRpe: { mon: '7' }, gymStats: { mon: { time: '45:00' } },
      runs: {}, runSessions: {},
    };
  });
  return { ...state, weeks, loadMetrics: { atl: 58, ctl: 62 } };
}

// ---------------------------------------------------------------------------
// E1. Moved-away workout: Home still coaches the moved session as today's
// ---------------------------------------------------------------------------
{
  const program = {
    id: 'p', name: 'Audit Plan', totalWeeks: 8,
    days: {
      mon: { title: 'Lower Strength', lifts: ['Back Squat'], runs: 'Rest' },
      thu: { title: 'Upper Strength', lifts: ['Bench Press'], runs: 'Rest' },
    },
    weeklyVolModifiers: { '1': { sets: 3, reps: 8 } },
  };
  const state = withEstablishedHistory(baseState({
    weeks: {
      '1': {
        activationId: 'a', programId: 'p',
        dates: { mon: '2026-12-21', thu: TODAY },
        lifts: { mon: {}, thu: {} }, liftMeta: { mon: {}, thu: {} }, sessionStatus: {}, runs: {}, runSessions: {},
      },
    },
    weekSchedule: { [WEEK_START]: { thu: '2026-12-25' } },
    weekScheduleMeta: { [WEEK_START]: { thu: { programId: 'p', activationId: 'a', status: 'moved' } } },
  }));
  const scheduledToday = scheduledDayForDate(state, program, TODAY);
  const weekday = todayProgramDay(new Date(`${TODAY}T09:00:00`));
  const homeDay = scheduledToday?.day || weekday;
  const todayMovedAway = !scheduledToday && isMovedAway(state, weekday, WEEK_START);
  const model = computeDashboardModel(state, DAYS, program, homeDay, { today: TODAY });
  const briefing = buildMorningBriefing({
    state, model, score: null, program, selectedDay: homeDay,
    now: new Date(`${TODAY}T09:00:00`), days: DAYS,
  });
  let card = null;
  try {
    card = buildTodayCardModel({
      state, program, model, briefing, now: new Date(`${TODAY}T09:00:00`),
      todayDay: homeDay, noSession: todayMovedAway,
    });
  } catch (error) {
    card = { error: String(error?.message || error) };
  }
  report('E1', 'A workout moved away to Friday: Home renders rest but coaches Thursday’s moved workout',
    {
      scheduledDayToday: scheduledToday,
      homeDay,
      todayMovedAway,
      recHeadline: model.rec?.headline,
      recSessionLabel: model.rec?.sessionLabel,
      briefingSessionLabel: briefing.session.label,
      briefingMission: briefing.mission.text,
      cardState: card?.state || card?.error,
      cardGuidance: card?.guidance,
    },
    'Rest day guidance on a moved-away day; no training mission for a session that moved to Friday', DEFECT);
  assert.equal(scheduledToday, null);
  assert.equal(todayMovedAway, true);
  assert.equal(model.rec.sessionLabel, 'Gym Session', 'recommendation still describes the moved-away session');
  assert.match(briefing.mission.text, /Complete today/i, 'briefing still tells the athlete to train the moved session');
}

// ---------------------------------------------------------------------------
// E2. Skipped workout: Home still shows it as today's planned workout
// ---------------------------------------------------------------------------
{
  const program = {
    id: 'p', name: 'Audit Plan', totalWeeks: 8,
    days: { thu: { title: 'Upper Strength', lifts: ['Bench Press'], runs: 'Rest' } },
    weeklyVolModifiers: { '1': { sets: 3, reps: 8 } },
  };
  const state = withEstablishedHistory(baseState({
    weeks: {
      '1': {
        activationId: 'a', programId: 'p',
        dates: { thu: TODAY }, lifts: { thu: {} }, liftMeta: { thu: {} }, sessionStatus: {}, runs: {}, runSessions: {},
      },
    },
    weekSchedule: { [WEEK_START]: {} },
    weekScheduleMeta: { [WEEK_START]: { thu: { programId: 'p', activationId: 'a', status: 'skipped' } } },
  }));
  const scheduledToday = scheduledDayForDate(state, program, TODAY);
  const weekday = todayProgramDay(new Date(`${TODAY}T09:00:00`));
  const homeDay = scheduledToday?.day || weekday;
  const todayMovedAway = !scheduledToday && isMovedAway(state, weekday, WEEK_START);
  const model = computeDashboardModel(state, DAYS, program, homeDay, { today: TODAY });
  const briefing = buildMorningBriefing({
    state, model, score: null, program, selectedDay: homeDay,
    now: new Date(`${TODAY}T09:00:00`), days: DAYS,
  });
  let card = null;
  try {
    card = buildTodayCardModel({
      state, program, model, briefing, now: new Date(`${TODAY}T09:00:00`),
      todayDay: homeDay, noSession: todayMovedAway,
    });
  } catch (error) {
    card = { error: String(error?.message || error) };
  }
  report('E2', 'A skipped session is still presented as today’s planned workout on Home',
    {
      daySkipped: isDaySkipped(state, weekday, WEEK_START),
      scheduledDayToday: scheduledToday,
      homeDay,
      todayMovedAway,
      cardState: card?.state || card?.error,
      cardTitle: card?.title,
      briefingMission: briefing.mission.text,
    },
    'Skipped occurrence should not be presented as today’s required workout in Home/card/briefing', DEFECT);
  assert.equal(isDaySkipped(state, weekday, WEEK_START), true);
  assert.equal(card?.state, 'ready', 'reproduced skipped session still shown as ready to train');
}

// ---------------------------------------------------------------------------
// E3. Adapted/shortened session: progression holds honestly (preserved)
// ---------------------------------------------------------------------------
{
  const result = evaluateAdaptiveProgression({
    exerciseName: 'Dumbbell Bench Press',
    target: { sets: 4, reps: '8', targetRirMin: 1, targetRirMax: 2 },
    sets: [
      { c: true, w: '20', r: '8', tr: '8' },
      { c: true, w: '20', r: '8', tr: '8' },
    ],
    previous: [],
    strategy: 'double',
    goal: 'strength',
    unit: 'kg',
    incrementKg: 2.5,
    ladder: [10, 15, 17.5, 20, 22.5, 25],
    shape: 'reps',
    setupId: null,
    currentDate: '2026-12-21',
    destinationDate: TODAY,
    currentMeta: {
      status: 'finished',
      plannedSets: 2,
      target: { sets: 4, reps: '8', targetRirMin: 1, targetRirMax: 2 },
    },
  });
  report('E3', 'A time-adapted session with fewer sets is treated as uncomparable (honest hold, preserved)',
    { action: result.action, outcome: result.outcome, reason: result.reason },
    'No automatic load increase or failure penalty from an intentionally shortened session', PRESERVED);
  assert.equal(result.action, 'insufficient-evidence');
}

// ---------------------------------------------------------------------------
// E4. Environment comparability: logger filters by gym, progression does not
// ---------------------------------------------------------------------------
{
  // Prior performance stamped at Gym B; active profile is Gym A.
  const state = baseState({
    weeks: {
      '1': {
        activationId: 'a', programId: 'p', dates: { mon: '2026-12-14' },
        sessionStatus: { mon: 'finished' },
        lifts: { mon: { 'Bench Press': [
          { c: true, w: '100', r: '8', tr: '8', equipmentProfileId: 'gym_b' },
          { c: true, w: '100', r: '8', tr: '8', equipmentProfileId: 'gym_b' },
          { c: true, w: '100', r: '8', tr: '8', equipmentProfileId: 'gym_b' },
        ] } },
        liftMeta: { mon: {} }, runs: {}, runSessions: {}, gymStats: {},
      },
    },
  });
  const allRows = exercisePerformanceHistory(state, 'Bench Press', {});
  const gymARows = exercisePerformanceHistory(state, 'Bench Press', { equipmentProfileId: 'gym_a' });
  const destination = {
    weekKey: '2', day: 'mon', exerciseName: 'Bench Press', sets: 3, low: 5, high: 8,
    date: TODAY, style: 'double', effortTarget: null, goal: 'strength', unit: 'kg',
    increment: 2.5, setupId: null, programId: 'p', activationId: 'a',
  };
  const decision = evaluateProgressionDecision(state, destination, { occurrences: allRows });
  report('E4', 'Gym A progression uses Gym B’s 100 kg history even though the logger hides it',
    {
      allHistoryRows: allRows.length,
      gymACompatibleRows: gymARows.length,
      progressionAction: decision.action,
      progressionWeight: decision.weight,
      progressionReason: decision.reason,
    },
    'Progression compares only compatible environment history (or explicitly asks the athlete when environments differ)', DEFECT);
  assert.equal(gymARows.length, 0, 'logger lookup correctly excludes the other gym');
  assert.equal(decision.action, 'load-up', 'progression ignores the environment stamp and carries Gym B load across');
  assert.equal(decision.weight, 102.5);
}

// ---------------------------------------------------------------------------
// E5. Planned-deload rules disagree between phase resolver and progression
// ---------------------------------------------------------------------------
{
  const makeProgram = (week2Modifier) => ({
    id: 'p', name: 'Audit Deload Plan', totalWeeks: 8, progressionStyle: 'double',
    days: {
      mon: { title: 'Upper', desc: 'Bench Press (3x5–8).', lifts: ['Bench Press'], runs: 'Rest' },
    },
    weeklyVolModifiers: Object.fromEntries(Array.from({ length: 8 }, (_, i) => {
      const week = String(i + 1);
      return [week, week === '2' ? week2Modifier : { sets: 3, reps: '5–8', intensityLabel: 'Build' }];
    })),
  });
  const makeState = (program, extra = {}) => ({
    ...baseState({
      currentWeek: '2', activeProgramId: 'p', activeActivationId: 'a',
      settings: {
        ...baseState().settings,
        exercisePrefs: {},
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
          lifts: { mon: { 'Bench Press': [
            { c: true, w: '60', r: '8', tr: '8' },
            { c: true, w: '60', r: '8', tr: '8' },
            { c: true, w: '60', r: '8', tr: '8' },
          ] } },
          liftMeta: { mon: {} }, runs: {}, runSessions: {},
        },
        '2': {
          activationId: 'a', programId: 'p', dates: { mon: '2026-01-12' },
          lifts: { mon: { 'Bench Press': [] } }, liftMeta: { mon: {} }, runs: {}, runSessions: {},
        },
      },
    }),
    ...extra,
  });
  const diagnose = (state, program) => {
    initEngine(() => state, () => DAYS);
    return computeDiagnosticForLift('2', 'mon', 'Bench Press', 8, {
      program, target: { sets: 3, reps: '5–8' }, date: '2026-01-12', progressionStyle: 'double',
    });
  };

  // E5 — deload:true with a non-leading label ("Recovery week") is a deload
  // to the phase owner, but the actual TI1 progression path still prescribes
  // a load increase from the prior completed session.
  const flaggedProgram = makeProgram({ sets: 3, reps: '5–8', intensityLabel: 'Recovery week', deload: true });
  const flaggedState = makeState(flaggedProgram);
  const flaggedPhase = resolveProgramPhase(flaggedProgram, '2', flaggedState);
  const flaggedDiagnostic = diagnose(flaggedState, flaggedProgram);
  report('E5', 'deload:true with a non-leading label is a deload to the phase owner but progression prescribes a load increase',
    {
      phaseIsDeload: flaggedPhase.isDeload,
      phaseLabel: flaggedPhase.label,
      modifierDeloadFlag: flaggedProgram.weeklyVolModifiers['2'].deload,
      schemaIsDeloadModifier: isDeloadModifier(flaggedProgram.weeklyVolModifiers['2']),
      progressionAction: flaggedDiagnostic.progression?.action || null,
      progressionWeight: flaggedDiagnostic.progression?.weight || null,
      progressionReason: flaggedDiagnostic.progression?.rationale || flaggedDiagnostic.focusNote || '',
    },
    'Progression should hold during a flagged deload exactly as the phase owner says it is a deload', DEFECT);
  assert.equal(flaggedPhase.isDeload, true);
  assert.equal(flaggedDiagnostic.progression?.action, 'load-up', 'reproduced actual load increase during flagged deload');

  // E5b — applied deload (state.deloadApplied) on a "Build" week: distinguish
  // slot eligibility from the downstream prescription outcome.
  const appliedProgram = makeProgram({ sets: 3, reps: '5–8', intensityLabel: 'Build' });
  const appliedState = makeState(appliedProgram, { deloadApplied: '2' });
  const appliedPhase = resolveProgramPhase(appliedProgram, '2', appliedState);
  const nextSlot = resolveNextProgressionSlot(appliedState, {
    weekKey: '2', day: 'mon', exerciseName: 'Bench Press', date: '2026-01-12',
    program: appliedProgram, programId: 'p', activationId: 'a', unit: 'kg',
  });
  const appliedDiagnostic = diagnose(appliedState, appliedProgram);
  report('E5b', 'Applied deload (deloadApplied) is recognized by the phase owner but progression still slots and prescribes a load increase',
    {
      appliedPhaseIsDeload: appliedPhase.isDeload,
      phaseLabel: appliedPhase.label,
      nextProgressionSlotReturned: !!nextSlot,
      nextSlotWeek: nextSlot?.weekKey || null,
      progressionAction: appliedDiagnostic.progression?.action || null,
      progressionWeight: appliedDiagnostic.progression?.weight || null,
      progressionReason: appliedDiagnostic.progression?.rationale || appliedDiagnostic.focusNote || '',
    },
    'Progression should suppress automatic load increases across an applied deload, not merely alter slot eligibility', DEFECT);
  assert.equal(appliedPhase.isDeload, true);
  assert.ok(nextSlot, 'reproduced progression slot eligibility during applied deload');
  assert.equal(appliedDiagnostic.progression?.action, 'load-up', 'reproduced actual load increase during applied deload');
}

// ---------------------------------------------------------------------------
// E6. Retained week override (Phase 3 "remaining programme weeks") is ignored
//     by the Today card, recommendation and schedule planner
// ---------------------------------------------------------------------------
{
  const program = {
    id: 'p', name: 'Audit Plan', totalWeeks: 8,
    days: { thu: { title: 'Upper Strength', lifts: ['Bench Press'], runs: 'Rest', desc: '' } },
    weekOverrides: {
      '1': {
        days: {
          thu: { title: 'Rest', badge: 'Rest', color: 'var(--text-muted)', desc: '', runs: 'Rest', lifts: [] },
        },
      },
    },
    weeklyVolModifiers: { '1': { sets: 3, reps: 8 } },
  };
  const state = baseState({
    weeks: {
      '1': {
        activationId: 'a', programId: 'p',
        dates: { thu: TODAY }, lifts: { thu: {} }, liftMeta: { thu: {} }, sessionStatus: {}, runs: {}, runSessions: {},
      },
    },
  });
  const overrideBlueprint = dayBlueprintForWeek(program, '1', 'thu');
  const overrideKind = classifyPlannedSession(overrideBlueprint);
  const model = computeDashboardModel(state, DAYS, program, 'thu', { today: TODAY });
  const briefing = buildMorningBriefing({
    state, model, score: null, program, selectedDay: 'thu',
    now: new Date(`${TODAY}T09:00:00`), days: DAYS,
  });
  let card = null;
  try {
    card = buildTodayCardModel({
      state, program, model, briefing, now: new Date(`${TODAY}T09:00:00`),
      todayDay: 'thu', noSession: false,
    });
  } catch (error) {
    card = { error: String(error?.message || error) };
  }
  report('E6', 'A retained week override turning today into rest is ignored by Home recommendation, briefing and Today card',
    {
      effectiveBlueprintTitle: overrideBlueprint.title,
      effectiveBlueprintIsRest: overrideKind.isRest,
      recSessionLabel: model.rec?.sessionLabel,
      briefingSessionLabel: briefing.session.label,
      cardState: card?.state || card?.error,
      cardTitle: card?.title,
    },
    'Today card, briefing and recommendation read the same effective week blueprint (rest here, not a lift)', DEFECT);
  assert.equal(overrideKind.isRest, true);
  assert.equal(model.rec.sessionLabel, 'Gym Session');
}

// ---------------------------------------------------------------------------
// E7. Weekly-review adherence ignores a retained week override turning a
//     planned day into rest (executable evidence, not only code trace)
// ---------------------------------------------------------------------------
{
  const set = { c: true, w: '60', r: '8', tr: '8' };
  const program = {
    id: 'p', name: 'Audit Weekly Plan', totalWeeks: 4,
    days: {
      mon: { title: 'Upper A', desc: 'Targets: Bench Press (3×8).', lifts: ['Bench Press'], runs: 'Rest' },
      tue: { title: 'Upper B', desc: 'Targets: Bench Press (3×8).', lifts: ['Bench Press'], runs: 'Rest' },
      wed: { title: 'Upper C', desc: 'Targets: Bench Press (3×8).', lifts: ['Bench Press'], runs: 'Rest' },
      thu: { title: 'Upper D', desc: 'Targets: Bench Press (3×8).', lifts: ['Bench Press'], runs: 'Rest' },
      fri: { title: 'Rest', desc: '', lifts: [], runs: 'Rest' },
      sat: { title: 'Rest', desc: '', lifts: [], runs: 'Rest' },
      sun: { title: 'Rest', desc: '', lifts: [], runs: 'Rest' },
    },
    weeklyVolModifiers: Object.fromEntries([1, 2, 3, 4].map((w) => [String(w), { sets: 3, reps: '8', intensityLabel: 'Build' }])),
    weekOverrides: {
      '1': {
        days: {
          wed: { title: 'Rest', badge: 'Rest', color: 'var(--text-muted)', desc: '', runs: 'Rest', lifts: [] },
        },
      },
    },
  };
  const state = baseState({
    currentWeek: '1',
    weeks: {
      '1': {
        activationId: 'a', programId: 'p',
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
  });
  const effectiveWed = classifyPlannedSession(dayBlueprintForWeek(program, '1', 'wed'));
  const review = buildWeeklyReview(state, DAYS, program, { today: '2026-12-24', weekStart: '2026-12-21' });
  report('E7', 'Weekly-review adherence counts a day whose effective week override is Rest',
    {
      effectiveWednesdayIsRest: effectiveWed.isRest,
      consistencyDone: review.consistency.done,
      consistencyTotal: review.consistency.total,
      consistencyPct: review.consistency.pct,
    },
    { effectiveWednesdayIsRest: true, consistencyDone: 2, consistencyTotal: 3, consistencyPct: 67 }, DEFECT);
  assert.equal(effectiveWed.isRest, true);
  assert.equal(review.consistency.total, 4, 'reproduced inclusion of overridden rest day in adherence denominator');
  assert.equal(review.consistency.pct, 50);
}

console.log('\n=== SUMMARY ===');
for (const row of results) {
  console.log(`${row.id}: ${row.status} — ${row.title}`);
}
process.exitCode = 0;
