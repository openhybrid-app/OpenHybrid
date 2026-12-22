// =============================================================================
// ASC-07a — per-exercise progression style and preferred effort precedence.
// =============================================================================
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  resolveProgressionStrategy, resolveProgressionStrategySource,
} from '../js/programs/progression-style.js';
import {
  effectiveEffortTargetForEvaluation, exerciseProgressionPreference,
  resolveExerciseEffortTarget, resolveExerciseProgressionStrategy,
} from '../js/workout/exercise-progression.js';
import {
  computeDiagnosticForLift, evaluateAdaptiveLift, evaluateProgressionDecision,
  initEngine, liftTarget, resolveNextAdaptiveSlot, resolveNextProgressionSlot,
} from '../js/engine.js';
import { getWeekModifier } from '../js/schema.js';
import { buildSessionRecap } from '../js/session-recap.js';
import { buildStallList } from '../js/analytics/stall-list.js';
import { selectCoachingAction } from '../js/home/strength-insight.js';
import { setExercisePref } from '../js/workout/exercise-config.js';
import { sanitizeImportedStateDetailed } from '../js/state/import-validate.js';
import { mergeStates } from '../js/state/import-merge.js';
import { buildPlanFile } from '../js/programs/program-json.js';

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const SET = (w, r, extra = {}) => ({ c: true, w: String(w), r: String(r), ...extra });

function adaptiveProgram({ id = 'pref_plan', style, planEffort = null, prescriptions } = {}) {
  return {
    id, name: 'Preference Plan', totalWeeks: 4,
    ...(style !== undefined ? { progressionStyle: style } : {}),
    days: { mon: { title: 'Upper', desc: '', runs: 'Rest', lifts: ['Dumbbell Bench Press'] } },
    prescriptions: prescriptions || {
      mon: {
        'Dumbbell Bench Press': {
          sets: 2, reps: '8',
          ...(planEffort || {}),
        },
      },
    },
    weeklyVolModifiers: Object.fromEntries([1, 2, 3, 4].map((week) => [String(week), { sets: 2, reps: '8' }])),
  };
}

function adaptiveState({ program, pref, globalStrategy = 'double', priorSets, priorDate = '2026-01-05', currentDate = '2026-01-12', settings = {} } = {}) {
  return {
    currentWeek: '2', activeProgramId: program.id, activeActivationId: 'act_pref',
    customPrograms: [program],
    settings: {
      weightUnit: 'kg', progressionIncrement: 2.5, progressionGoal: 'strength',
      progressionStrategy: globalStrategy,
      equipmentProfiles: [{
        id: 'eqp_default', name: 'Gym', equipment: { dumbbells: true },
        dumbbells: { kg: [10, 15, 17.5, 20, 22.5, 25, 27.5, 30], lb: [] },
        bandWeights: { L: 10, M: 20, H: 30 }, plateSetup: {},
      }],
      activeEquipmentProfileId: 'eqp_default',
      exercisePrefs: pref ? { 'id:dumbbell_bench_press': pref } : {},
      ...settings,
    },
    weeks: {
      '1': {
        activationId: 'act_pref', programId: program.id, dates: { mon: priorDate },
        sessionStatus: { mon: 'finished' },
        lifts: { mon: { 'Dumbbell Bench Press': priorSets || [SET(20, 8), SET(20, 8)] } }, liftMeta: { mon: {} },
      },
      '2': {
        activationId: 'act_pref', programId: program.id, dates: { mon: currentDate },
        sessionStatus: {}, lifts: { mon: { 'Dumbbell Bench Press': [] } }, liftMeta: { mon: {} },
      },
    },
  };
}

function diagnose(state, program, { date = '2026-01-12', extra = {} } = {}) {
  initEngine(() => state, () => DAYS);
  const target = liftTarget(program.days.mon.desc, 'Dumbbell Bench Press', getWeekModifier(program, '2'), {
    program, week: '2', dayKey: 'mon',
  });
  return computeDiagnosticForLift('2', 'mon', 'Dumbbell Bench Press', 8, {
    program, target, date, ...extra,
  });
}

test('strategy precedence resolves authored/specialised, prescription override, plan, exercise, global and default in order', () => {
  assert.deepEqual(resolveProgressionStrategySource({}), { value: 'double', source: 'default' });
  assert.deepEqual(resolveProgressionStrategySource({ globalStyle: 'linear' }), { value: 'linear', source: 'global' });
  assert.deepEqual(resolveProgressionStrategySource({ globalStyle: 'linear', exerciseStyle: 'rep-first' }), { value: 'rep-first', source: 'exercise' });
  assert.deepEqual(resolveProgressionStrategySource({ exerciseStyle: 'rep-first', programStyle: 'autoregulated', globalStyle: 'linear' }), { value: 'autoregulated', source: 'program' });
  assert.deepEqual(resolveProgressionStrategySource({ override: 'double', programStyle: 'autoregulated', exerciseStyle: 'rep-first', globalStyle: 'linear' }), { value: 'double', source: 'override' });
  assert.equal(resolveProgressionStrategy({ exerciseStyle: 'bogus', globalStyle: 'linear' }), 'linear');
  assert.equal(resolveProgressionStrategy({} ), 'double');
});

test('per-exercise preference applies only beneath explicit plan style and overrides global default', () => {
  const missSets = [SET(20, 7), SET(20, 7)];
  const hitSets = [SET(20, 8), SET(20, 8)];
  const programNoStyle = adaptiveProgram({ style: undefined });
  const stateExercise = adaptiveState({
    program: programNoStyle, pref: { progressionStyle: 'linear' }, globalStrategy: 'double', priorSets: missSets,
  });
  const resolution = resolveExerciseProgressionStrategy(stateExercise, 'Dumbbell Bench Press', {
    programStyle: programNoStyle.progressionStyle,
  });
  assert.equal(resolution.style, 'linear');
  assert.equal(resolution.source, 'exercise');
  const linear = diagnose(stateExercise, programNoStyle);
  assert.equal(linear.progression.action, 'hold', 'exercise linear holds a miss even though global is double');
  assert.equal(linear.progression.strategy, 'linear');
  assert.equal(linear.progression.strategySource, 'exercise');

  const programRepFirst = adaptiveProgram({ style: 'rep-first' });
  const planWinsState = adaptiveState({
    program: programRepFirst, pref: { progressionStyle: 'linear' }, globalStrategy: 'double', priorSets: hitSets,
  });
  const planWins = diagnose(planWinsState, programRepFirst);
  assert.equal(planWins.progression.action, 'rep-up');
  assert.equal(planWins.progression.reps, 9, 'explicit plan rep-first beats exercise linear');
  assert.equal(planWins.progression.strategySource, 'program');

  // Clearing the per-exercise preference restores inheritance.
  setExercisePref(stateExercise, 'Dumbbell Bench Press', { progressionStyle: null });
  const reset = diagnose(stateExercise, programNoStyle);
  assert.equal(reset.progression.strategy, 'double');
  assert.equal(reset.progression.strategySource, 'global');
});

test('preferred effort range resolves independently and plan prescriptions win without mutating stored prescriptions', () => {
  const pref = { targetRirMin: 2, targetRirMax: 3 };
  const programPlanEffort = adaptiveProgram({ style: 'autoregulated', planEffort: { targetRirMin: 1, targetRirMax: 2 } });
  const statePlan = adaptiveState({
    program: programPlanEffort,
    pref: { progressionStyle: 'linear', ...pref },
    priorSets: [SET(20, 8, { rir: 3 }), SET(20, 8, { rir: 3 })],
  });
  const planResolution = resolveExerciseEffortTarget(statePlan, 'Dumbbell Bench Press', {
    targetRirMin: 1, targetRirMax: 2,
  });
  assert.equal(planResolution.source, 'plan');
  assert.deepEqual(planResolution.target, { rirMin: 1, rirMax: 2, rpeMin: 8, rpeMax: 9 });
  const before = JSON.stringify(statePlan.customPrograms[0].prescriptions);
  const planDecision = diagnose(statePlan, programPlanEffort);
  assert.equal(planDecision.progression.action, 'load-up');
  assert.equal(planDecision.progression.evidence.effortSource, 'plan');
  assert.equal(planDecision.progression.evidence.targetEffort.rirMin, 1);
  assert.equal(JSON.stringify(statePlan.customPrograms[0].prescriptions), before, 'stored prescriptions are untouched');

  // Preferred range is used in a plan without one, even when the style comes
  // from the plan/global source rather than the exercise preference.
  const programAuto = adaptiveProgram({ style: 'autoregulated' });
  const statePref = adaptiveState({
    program: programAuto,
    pref,
    priorSets: [SET(20, 8, { rir: 4 }), SET(20, 8, { rir: 4 })],
  });
  const prefResolution = resolveExerciseEffortTarget(statePref, 'Dumbbell Bench Press', null);
  assert.equal(prefResolution.source, 'exercise');
  const decision = diagnose(statePref, programAuto);
  assert.equal(decision.progression.action, 'load-up');
  assert.equal(decision.progression.rationale.includes('easier than the prescribed 2–3 RIR'), true);
  assert.equal(decision.progression.evidence.effortSource, 'exercise');
  assert.equal(decision.progression.evidence.targetEffort.rirMin, 2);

  // Resolving an ephemeral evaluation target never writes preference fields into
  // the stored plan target object.
  const storedTarget = { sets: 2, reps: '8' };
  const evaluationTarget = effectiveEffortTargetForEvaluation(statePref, 'Dumbbell Bench Press', storedTarget);
  assert.equal(evaluationTarget.targetRirMin, 2);
  assert.equal('targetRirMin' in storedTarget, false);
  assert.deepEqual(exerciseProgressionPreference(statePref, 'Dumbbell Bench Press').effortTarget, {
    rirMin: 2, rirMax: 3, rpeMin: 7, rpeMax: 8,
  });
});

test('explicit per-exercise effort preference makes Autoregulated load earlier only when ratings support it', () => {
  const program = adaptiveProgram({ style: undefined });
  const easyState = adaptiveState({
    program,
    pref: { progressionStyle: 'autoregulated', targetRirMin: 1, targetRirMax: 2 },
    priorSets: [SET(20, 8, { rir: 3 }), SET(20, 8, { rir: 3 })],
  });
  const auto = diagnose(easyState, program);
  assert.equal(auto.progression.action, 'load-up');
  assert.equal(auto.progression.weight, 22.5);
  assert.equal(auto.progression.strategy, 'autoregulated');
  assert.equal(auto.progression.strategySource, 'exercise');
  assert.match(auto.progression.rationale, /easier than the prescribed 1–2 RIR/);

  // Missing/partial ratings stay neutral and fall back to completed work.
  const partialState = adaptiveState({
    program,
    pref: { progressionStyle: 'autoregulated', targetRirMin: 1, targetRirMax: 2 },
    priorSets: [SET(20, 7, { rir: 3 }), SET(20, 7)],
  });
  const partial = diagnose(partialState, program);
  assert.equal(partial.progression.action, 'rep-up', 'one rating cannot make autoregulated jump or hold');
  assert.equal(partial.progression.reps, 8);
});

test('cross-surface decisions share exercise preferences, effort and reset inheritance', () => {
  const lift = 'Dumbbell Bench Press';
  const program = {
    id: 'pref_surface', name: 'Preference Surface', totalWeeks: 5,
    days: { mon: { title: 'Upper', desc: '', runs: 'Rest', lifts: [lift] } },
    prescriptions: { mon: { [lift]: { sets: 2, reps: '8' } } },
    weeklyVolModifiers: Object.fromEntries([1, 2, 3, 4, 5].map((week) => [String(week), { sets: 2, reps: '8' }])),
  };
  const storedWeek = (date, sets) => ({
    activationId: 'act_pref_surface', programId: program.id, dates: { mon: date },
    sessionStatus: { mon: 'finished' }, lifts: { mon: { [lift]: sets } }, liftMeta: { mon: {} },
    runs: {}, runSessions: {}, gymStats: {}, notes: {}, gymRpe: {},
  });
  const state = {
    currentWeek: '4', activeProgramId: program.id, activeActivationId: 'act_pref_surface',
    weekStartedAt: '2026-01-26T09:00:00+11:00',
    activations: [{ id: 'act_pref_surface', programId: program.id, startWeek: 1, status: 'active', startedAt: '2026-01-05T09:00:00+11:00' }],
    customPrograms: [program],
    settings: {
      weightUnit: 'kg', progressionIncrement: 2.5, progressionGoal: 'strength', progressionStrategy: 'double',
      equipmentProfiles: [{
        id: 'eqp_default', name: 'Gym', equipment: { dumbbells: true },
        dumbbells: { kg: [10, 15, 17.5, 20, 22.5, 25], lb: [] }, plateSetup: {},
      }],
      activeEquipmentProfileId: 'eqp_default',
      exercisePrefs: { [`id:dumbbell_bench_press`]: { progressionStyle: 'linear', targetRirMin: 2, targetRirMax: 3 } },
    },
    weeks: {
      '1': storedWeek('2026-01-05', [SET(20, 8, { tr: 8, rir: 3 }), SET(20, 8, { tr: 8, rir: 3 })]),
      '2': storedWeek('2026-01-12', [SET(20, 8, { tr: 8, rir: 3 }), SET(20, 8, { tr: 8, rir: 3 })]),
      '3': storedWeek('2026-01-19', [SET(20, 7, { tr: 8, rir: 3 }), SET(20, 7, { tr: 8, rir: 3 })]),
      '4': { ...storedWeek('2026-01-26', []), sessionStatus: {} },
    },
  };
  const target = { sets: 2, reps: '8' };
  initEngine(() => state, () => DAYS);
  const logger = computeDiagnosticForLift('4', 'mon', lift, 8, { program, target, date: '2026-01-26' });
  assert.equal(logger.progression.action, 'hold', 'linear + miss holds with no load transfer');
  assert.equal(logger.progression.strategySource, 'exercise');

  // Progress progress-check reads the same engine route (no stall because it
  // is a hold without a repeated miss), and saved recap uses the same style.
  const stalls = buildStallList(state, program);
  assert.equal(stalls.some((entry) => entry.lift === lift), false);
  const receipt = buildSessionRecap(state, '3', 'mon');
  assert.ok(receipt.lifts[0].next);
  assert.equal(receipt.lifts[0].next.action, logger.progression.action);

  // Reset the exercise preference to inherit global linear too, verifying the
  // slot resolver and evaluator agree after the preference disappears.
  setExercisePref(state, lift, { progressionStyle: null, targetRirMin: null, targetRirMax: null });
  const direct = evaluateAdaptiveLift(state, {
    program, weekKey: '4', day: 'mon', liftName: lift, target, date: '2026-01-26',
  });
  assert.equal(direct.adaptiveDecision.strategy, 'double');
  assert.equal(direct.adaptiveDecision.strategySource, 'global');
  const slot = resolveNextAdaptiveSlot(state, {
    weekKey: '3', day: 'mon', exerciseName: lift, date: '2026-01-19', program,
    programId: program.id, activationId: 'act_pref_surface',
  });
  assert.equal(slot.style, 'double');
  assert.equal(slot.styleSource, 'global');
  assert.equal(slot.styleResolved, true);
});

test('barbell TI1 slot and evaluator resolve per-exercise style/effort, and Home reads the same effective state', () => {
  const program = {
    id: 'pref_ti1', name: 'Pref TI1', totalWeeks: 4,
    days: { mon: { title: 'Strength', desc: 'Bench Press (3x5).', runs: 'Rest', lifts: ['Bench Press'] } },
    weeklyVolModifiers: { '1': { sets: 3, reps: '5' }, '2': { sets: 3, reps: '5' }, '3': { sets: 3, reps: '5' }, '4': { sets: 3, reps: '5' } },
  };
  const sets = [SET(60, 5, { tr: 5, rir: 3 }), SET(60, 5, { tr: 5, rir: 3 }), SET(60, 5, { tr: 5, rir: 3 })];
  const state = {
    currentWeek: '2', activeProgramId: program.id, activeActivationId: 'act_ti1_pref',
    customPrograms: [program],
    settings: {
      weightUnit: 'kg', progressionIncrement: 2.5, progressionStrategy: 'double',
      equipmentProfiles: [{ id: 'eqp_default', name: 'Gym', equipment: { barbell: true }, plateSetup: {} }],
      activeEquipmentProfileId: 'eqp_default',
      exercisePrefs: { 'id:barbell_bench_press': { progressionStyle: 'autoregulated', targetRirMin: 1, targetRirMax: 2 } },
    },
    weeks: {
      '1': { activationId: 'act_ti1_pref', programId: program.id, dates: { mon: '2026-01-05' }, sessionStatus: { mon: 'finished' }, lifts: { mon: { 'Bench Press': sets } }, liftMeta: { mon: {} } },
      '2': { activationId: 'act_ti1_pref', programId: program.id, dates: { mon: '2026-01-12' }, sessionStatus: {}, lifts: { mon: { 'Bench Press': [] } }, liftMeta: { mon: {} } },
    },
  };
  initEngine(() => state, () => DAYS);
  const diagnostic = computeDiagnosticForLift('2', 'mon', 'Bench Press', 5, { program, date: '2026-01-12' });
  assert.equal(diagnostic.progression.action, 'load-up');
  assert.equal(diagnostic.progression.strategy, 'autoregulated');
  assert.equal(diagnostic.progression.strategySource, 'exercise');
  assert.equal(diagnostic.progression.evidence.effortSource, 'exercise');
  assert.equal(diagnostic.progression.evidence.targetEffort.rirMin, 1);

  const slot = resolveNextProgressionSlot(state, {
    weekKey: '1', day: 'mon', exerciseName: 'Bench Press', date: '2026-01-05',
    program, programId: program.id, activationId: 'act_ti1_pref',
  });
  assert.equal(slot.style, 'autoregulated');
  assert.equal(slot.styleSource, 'exercise');
  assert.equal(slot.effortTarget, null, 'slot carries plan effort only; evaluator resolves preferred range');

  const direct = evaluateProgressionDecision(state, {
    weekKey: '2', day: 'mon', exerciseName: 'Bench Press', sets: 3, low: 5, high: 5,
    date: '2026-01-12', unit: 'kg', effortTarget: null,
    programId: program.id, activationId: 'act_ti1_pref',
  }, {
    occurrences: [{
      weekKey: '1', day: 'mon', date: '2026-01-05', activationId: 'act_ti1_pref', programId: program.id,
      storedExerciseNames: ['Bench Press'], workingSets: sets,
    }],
  });
  assert.equal(direct.action, 'load-up');
  assert.equal(direct.style, 'autoregulated');
  assert.equal(direct.styleSource, 'exercise');
  assert.equal(direct.evidence.effortSource, 'exercise');
});

test('exercise progression preferences validate on import, merge additively and never leak into shared files', () => {
  const invalid = sanitizeImportedStateDetailed({
    settings: {
      exercisePrefs: {
        'id:dumbbell_bench_press': { progressionStyle: 'warp', targetRirMin: 9, targetRirMax: -1, note: 'keep me' },
      },
    },
  });
  const repaired = invalid.state.settings.exercisePrefs['id:dumbbell_bench_press'];
  assert.equal(repaired.note, 'keep me');
  assert.equal('progressionStyle' in repaired, false);
  assert.equal('targetRirMin' in repaired, false);
  assert.equal('targetRirMax' in repaired, false);
  assert.ok(invalid.dropped.length >= 2);

  const valid = sanitizeImportedStateDetailed({
    settings: {
      exercisePrefs: {
        'id:dumbbell_bench_press': {
          progressionStyle: 'rep-first', targetRpeMin: 7, targetRpeMax: 8, setups: [{ id: 'exs_1', name: 'Home' }], activeSetupId: 'exs_1',
        },
      },
    },
  });
  const clean = valid.state.settings.exercisePrefs['id:dumbbell_bench_press'];
  assert.equal(clean.progressionStyle, 'rep-first');
  assert.equal(clean.targetRirMin, 2);
  assert.equal(clean.targetRirMax, 3);
  assert.equal('targetRpeMin' in clean, false);

  const local = { settings: { exercisePrefs: { 'id:dumbbell_bench_press': { progressionStyle: 'linear', note: 'local cue' } } }, weeks: {} };
  const merged = mergeStates(local, valid.state).state;
  const mergedPref = merged.settings.exercisePrefs['id:dumbbell_bench_press'];
  assert.equal(mergedPref.progressionStyle, 'linear', 'existing local choice wins');
  assert.equal(mergedPref.note, 'local cue');
  assert.equal(mergedPref.targetRirMin, 2, 'missing additive fields fill from the import');
  assert.equal(mergedPref.setups[0].id, 'exs_1');

  const plan = adaptiveProgram();
  const planFile = buildPlanFile(plan);
  assert.equal(JSON.stringify(planFile).includes('progressionStyle'), false);
  assert.equal(JSON.stringify(planFile).includes('targetRir'), false);
  assert.equal(JSON.stringify(planFile).includes('exercisePrefs'), false);
});
