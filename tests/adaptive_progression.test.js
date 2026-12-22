// =============================================================================
// Training Intelligence 2.0 — adaptive strength coaching regression matrix.
//
// Covers the ten review requirements: TI1 prescribed effort integration,
// per-set validation, comparable historical stalls, equipment-aware steps,
// distinct strategies/precedence, strict effort handling, deload/warm-up/
// incomplete guards, loading-model-specific advice, cross-surface consistency
// and persistence without rewriting legacy records.
// =============================================================================
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  assessEquipmentLoadStep, EQUIPMENT_STEP_POLICY, equipmentStepHoldReason, equipmentExerciseClass,
  evaluateAdaptiveProgression, evaluateEffortTarget, formatEffortTarget,
  nextEquipmentStep, normalizeAdaptiveStrategy, normalizeEffortTarget,
  normalizeTrainingGoal, parseRepTargetRange, previousEquipmentStep, readSetEffort,
} from '../js/workout/adaptive-progression.js';
import { toCanonicalWeight } from '../js/metrics/weight-unit.js';
import { resolveProgressionStrategy } from '../js/programs/progression-style.js';
import {
  computeDiagnosticForLift, evaluateAdaptiveLift, evaluateProgressionDecision,
  initEngine, liftTarget, resolveNextAdaptiveSlot, resolveNextProgressionSlot,
} from '../js/engine.js';
import { getWeekModifier } from '../js/schema.js';
import { setLiftTarget, targetFor, effortTargetText } from '../js/programs/editor/prescriptions.js';
import { buildPlanFile, parsePlanFile } from '../js/programs/program-json.js';
import { buildRoutineFromPlanDay, routineSourceWeek } from '../js/routines/model.js';
import { buildSessionRecap, renderSessionRecapHTML } from '../js/session-recap.js';
import { buildStallList } from '../js/analytics/stall-list.js';
import { selectCoachingAction } from '../js/home/strength-insight.js';
import { renderSettingsPage } from '../js/settings/render.js';
import { settingsForPage } from '../js/settings/registry.js';
import { sanitizeImportedStateDetailed } from '../js/state/import-validate.js';

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const SET = (w, r, extra = {}) => ({ c: true, w: String(w), r: String(r), ...extra });
const WEIGHTED = (sets = 2) => Array.from({ length: sets }, () => SET(20, 8));
const MISS = (w = 20, r = 7, sets = 2) => Array.from({ length: sets }, () => SET(w, r));
const contiguousDates = { currentDate: '2026-01-15', recent: '2026-01-08', older: '2026-01-01' };

function weightLadder(weights = [10, 15, 17.5, 20, 22.5, 25]) {
  return weights;
}

function adaptiveState({
  program, priorSets = [SET(15, 8, { rir: 2 }), SET(15, 8, { rir: 2 }), SET(15, 8, { rir: 2 })],
  priorDate = '2026-01-05', currentDate = '2026-01-12', status = 'finished', currentStatus = null,
  settings = {}, lift = 'Dumbbell Bench Press', extraWeeks = {},
} = {}) {
  return {
    currentWeek: '2',
    activeProgramId: program.id,
    activeActivationId: 'act_ti2',
    customPrograms: [program],
    settings: {
      weightUnit: 'kg', progressionIncrement: 2.5, progressionGoal: 'strength',
      equipmentProfiles: [{
        id: 'eqp_default', name: 'Gym',
        equipment: { dumbbells: true, barbell: true, bands: true },
        dumbbells: { kg: weightLadder(), lb: [] },
        bandWeights: { L: 10, M: 20, H: 30 },
        plateSetup: { kg: { bar: 20, plates: [25, 20, 15, 10, 5, 2.5, 1.25], counts: {} } },
      }],
      activeEquipmentProfileId: 'eqp_default',
      ...settings,
    },
    weeks: {
      '1': {
        activationId: 'act_ti2', programId: program.id,
        dates: { mon: priorDate }, sessionStatus: { mon: status },
        lifts: { mon: { [lift]: priorSets } }, liftMeta: { mon: {} },
      },
      '2': {
        activationId: 'act_ti2', programId: program.id,
        dates: { mon: currentDate }, sessionStatus: currentStatus ? { mon: currentStatus } : {},
        lifts: { mon: { [lift]: [] } }, liftMeta: { mon: {} },
      },
      ...extraWeeks,
    },
  };
}

function adaptiveProgram({
  id = 'ti2_plan', style, prescriptions = { mon: { 'Dumbbell Bench Press': { sets: 3, reps: '8', targetRirMin: 1, targetRirMax: 2 } } },
  days = { mon: { title: 'Upper', desc: '', runs: 'Rest', lifts: ['Dumbbell Bench Press', 'Reverse Crunch'] } },
  modifiers = { '1': { sets: 3, reps: '8' }, '2': { sets: 3, reps: '8' }, '3': { sets: 3, reps: '8' }, '4': { sets: 3, reps: '8' } },
  totalWeeks = 4,
} = {}) {
  return {
    id, name: 'Adaptive Plan', totalWeeks,
    ...(style !== undefined ? { progressionStyle: style } : {}),
    days, prescriptions, weeklyVolModifiers: modifiers,
  };
}

function ti1Program({ style, effort = { targetRirMin: 1, targetRirMax: 2 }, totalWeeks = 8, modifiers } = {}) {
  const weeks = modifiers || Object.fromEntries(Array.from({ length: totalWeeks }, (_, index) => [
    String(index + 1), { sets: 3, reps: '5–8', intensityLabel: 'Build' },
  ]));
  return {
    id: 'ti2_barbell', name: 'TI2 Barbell', totalWeeks,
    ...(style !== undefined ? { progressionStyle: style } : {}),
    days: { mon: { title: 'Strength', desc: 'Targets: Bench Press (3x5–8).', runs: 'Rest', lifts: ['Bench Press'] } },
    prescriptions: { mon: { 'Bench Press': { sets: 3, reps: '5–8', ...effort } } },
    weeklyVolModifiers: weeks,
  };
}

function ti1State({ program, priorSets, priorDate = '2026-01-05', currentDate = '2026-01-12', priorStatus = 'finished', settings = {}, currentStatus = null } = {}) {
  return {
    currentWeek: '2', activeProgramId: program.id, activeActivationId: 'act_ti1',
    customPrograms: [program],
    settings: { weightUnit: 'kg', progressionIncrement: 2.5, ...settings },
    weeks: {
      '1': {
        activationId: 'act_ti1', programId: program.id,
        dates: { mon: priorDate }, sessionStatus: { mon: priorStatus },
        lifts: { mon: { 'Bench Press': priorSets } }, liftMeta: { mon: {} },
      },
      '2': {
        activationId: 'act_ti1', programId: program.id,
        dates: { mon: currentDate }, sessionStatus: currentStatus ? { mon: currentStatus } : {},
        lifts: { mon: { 'Bench Press': [] } }, liftMeta: { mon: {} },
      },
    },
  };
}

function diagnoseTi1(state, { program, target, date = '2026-01-12', style } = {}) {
  initEngine(() => state, () => DAYS);
  const p = program || state.customPrograms[0];
  const t = target || liftTarget(p.days.mon.desc, 'Bench Press', getWeekModifier(p, '2'), { program: p, week: '2', dayKey: 'mon' });
  return computeDiagnosticForLift('2', 'mon', 'Bench Press', 8, {
    program: p, target: t, date, ...(style ? { progressionStyle: style } : {}),
  });
}

// ── 6. Effort targets and strict recorded effort ─────────────────────────────

test('effort targets normalize RIR/RPE ranges, accept RPE-only input and reject invalid or contradictory targets', () => {
  assert.deepEqual(normalizeEffortTarget({ targetRirMin: 1, targetRirMax: 2 }), {
    rirMin: 1, rirMax: 2, rpeMin: 8, rpeMax: 9,
  });
  assert.deepEqual(normalizeEffortTarget({ targetRpeMin: 8, targetRpeMax: 9 }), {
    rirMin: 1, rirMax: 2, rpeMin: 8, rpeMax: 9,
  });
  assert.deepEqual(normalizeEffortTarget({ targetRpeMin: 8 }), {
    rirMin: 2, rirMax: 2, rpeMin: 8, rpeMax: 8,
  });
  assert.deepEqual(normalizeEffortTarget({
    targetRirMin: 1, targetRirMax: 2, targetRpeMin: 8, targetRpeMax: 9,
  }), { rirMin: 1, rirMax: 2, rpeMin: 8, rpeMax: 9 });
  assert.equal(normalizeEffortTarget({
    targetRirMin: 1, targetRirMax: 2, targetRpeMin: 7, targetRpeMax: 8,
  }), null, 'contradictory RIR and RPE targets are rejected');
  assert.equal(formatEffortTarget({ targetRirMin: 2, targetRirMax: 2 }), '2 RIR · 8 RPE');
  assert.equal(formatEffortTarget({ targetRpeMin: 8, targetRpeMax: 9 }), '1–2 RIR · 8–9 RPE');
  for (const invalid of [
    null, {}, { targetRirMin: 5 }, { targetRirMax: -1 }, { targetRirMin: 3, targetRirMax: 1 },
    { targetRpeMin: 5 }, { targetRpeMax: 11 }, { targetRpeMin: 9, targetRpeMax: 8 },
    { targetRirMin: 'x' }, { targetRirMin: NaN }, { targetRirMin: true },
  ]) {
    assert.equal(normalizeEffortTarget(invalid), null, JSON.stringify(invalid));
  }
  assert.deepEqual(parseRepTargetRange('6–8'), { low: 6, high: 8 });
  assert.equal(parseRepTargetRange('8 each'), null);
  assert.equal(normalizeTrainingGoal('build_muscle'), 'hypertrophy');
  assert.equal(normalizeAdaptiveStrategy('autoregulated'), 'autoregulated');
});

test('recorded effort rejects invalid values and contradictory pairs without ever making an unrated set zero RIR', () => {
  const invalidCases = [
    [{ rir: -1 }, { rated: false, failure: false, invalid: true }],
    [{ rir: 8 }, { rated: false, failure: false, invalid: true }],
    [{ rpe: 5 }, { rated: false, failure: false, invalid: true }],
    [{ rpe: 11 }, { rated: false, failure: false, invalid: true }],
    [{ rir: 'bad' }, { rated: false, failure: false, invalid: true }],
    [{ rir: 3, rpe: 10 }, { rated: false, failure: false, conflict: true }],
    [{ rir: 3, failure: true }, { rated: false, failure: false, conflict: true }],
  ];
  for (const [set, expected] of invalidCases) {
    const reading = readSetEffort(set);
    assert.equal(reading.rated, expected.rated, JSON.stringify(set));
    assert.equal(reading.failure, expected.failure, JSON.stringify(set));
    if ('invalid' in expected) assert.equal(reading.invalid, expected.invalid, JSON.stringify(set));
    if ('conflict' in expected) assert.equal(reading.conflict, expected.conflict, JSON.stringify(set));
    assert.equal(reading.rir, null, JSON.stringify(set));
  }
  assert.deepEqual(readSetEffort({ rir: 1, failure: true }), {
    rated: true, rir: 1, rpe: 9, failure: true, invalid: false, conflict: false,
  });
  const unratedFailure = readSetEffort({ failure: true });
  assert.equal(unratedFailure.rated, false);
  assert.equal(unratedFailure.rir, null, 'an unrated failure is not a rated 0 RIR');
  assert.equal(unratedFailure.failure, true);

  const target = { targetRirMin: 1, targetRirMax: 2 };
  const unrated = evaluateEffortTarget([SET(20, 10), SET(20, 9)], target);
  assert.equal(unrated.status, 'unrated');
  assert.equal(unrated.ratedCount, 0);
  const inRange = evaluateEffortTarget([SET(20, 10, { rir: 1 }), SET(20, 10, { rpe: 8 })], target);
  assert.equal(inRange.status, 'in-range');
  const harder = evaluateEffortTarget([SET(20, 10, { rir: 0 }), SET(20, 10, { rir: 0.5 })], target);
  assert.equal(harder.status, 'harder');
  const easier = evaluateEffortTarget([SET(20, 10, { rir: 3 })], target);
  assert.equal(easier.status, 'easier');
  const rpeOnly = evaluateEffortTarget([SET(20, 10, { rpe: 8 })], { targetRpeMin: 8, targetRpeMax: 9 });
  assert.equal(rpeOnly.status, 'in-range');
  const failure = evaluateEffortTarget([SET(20, 10, { failure: true })], target);
  assert.equal(failure.status, 'harder');
  assert.equal(failure.failures, 1);
  assert.equal(failure.ratedCount, 0);
  assert.equal(failure.avgRir, null);
  const conflicted = evaluateEffortTarget([SET(20, 10, { rir: 3, failure: true })], target);
  assert.equal(conflicted.failures, 0);
  assert.equal(conflicted.ratedCount, 0);
  assert.equal(conflicted.status, 'unrated', 'a contradictory set is neutral, not evidence of easier work');
  const invalid = evaluateEffortTarget([SET(20, 10, { rir: -2 }), SET(20, 10, { rpe: 99 })], target);
  assert.equal(invalid.status, 'unrated');
  assert.equal(invalid.invalidCount, 2);
  const deficient = evaluateEffortTarget([
    SET(20, 10, { rir: 3 }), SET(20, 10), SET(20, 10),
  ], target);
  assert.equal(deficient.status, 'neutral', 'one rating among three working sets cannot decide a target');
});

// ── 1. Prescribed effort in TI1 barbell progression ──────────────────────────

test('TI1 barbell progression integrates prescribed RIR/RPE targets while preserving its evidence safeguards', () => {
  const program = ti1Program();
  const target = { sets: 3, reps: '5–8', targetRirMin: 1, targetRirMax: 2 };
  const inRangeSets = [
    SET(60, 8, { tr: 8, rir: 1 }), SET(60, 8, { tr: 8, rir: 2 }), SET(60, 8, { tr: 8, rir: 1.5 }),
  ];
  const inRange = diagnoseTi1(ti1State({ program, priorSets: inRangeSets }), { program, target });
  assert.equal(inRange.progression.action, 'load-up');
  assert.equal(inRange.progression.weight, 62.5);
  assert.equal(inRange.progression.reps, 5);

  const harder = diagnoseTi1(ti1State({
    program, priorSets: [SET(60, 8, { tr: 8, rir: 0 }), SET(60, 8, { tr: 8, rir: 0.5 }), SET(60, 8, { tr: 8, rir: 1 })],
  }), { program, target });
  assert.equal(harder.progression.action, 'hold');
  assert.equal(harder.progression.weight, 60);
  assert.match(harder.progression.rationale, /effort harder than the prescribed 1–2 RIR · 8–9 RPE/);

  const failure = diagnoseTi1(ti1State({
    program, priorSets: [SET(60, 8, { tr: 8, failure: true }), SET(60, 8, { tr: 8 }), SET(60, 8, { tr: 8 })],
  }), { program, target });
  assert.equal(failure.progression.action, 'hold');
  assert.match(failure.progression.rationale, /a set marked as failure/);

  const unrated = diagnoseTi1(ti1State({
    program, priorSets: [SET(60, 8, { tr: 8 }), SET(60, 8, { tr: 8 }), SET(60, 8, { tr: 8 })],
  }), { program, target });
  assert.equal(unrated.progression.action, 'load-up', 'missing ratings stay neutral');

  const contradictory = diagnoseTi1(ti1State({
    program,
    priorSets: [SET(60, 8, { tr: 8, rir: 3, failure: true }), SET(60, 8, { tr: 8, rir: 3, rpe: 10 }), SET(60, 8, { tr: 8 })],
  }), { program, target });
  assert.equal(contradictory.progression.action, 'load-up', 'contradictory ratings neither hold nor count as easier');

  const invalid = diagnoseTi1(ti1State({
    program, priorSets: [SET(60, 8, { tr: 8, rir: -2 }), SET(60, 8, { tr: 8, rpe: 99 }), SET(60, 8, { tr: 8, rir: 2 })],
  }), { program, target });
  assert.equal(invalid.progression.action, 'load-up', 'invalid values are ignored rather than treated as hard');

  // RPE-only destination target normalizes to the same RIR range.
  const state = ti1State({ program, priorSets: inRangeSets });
  initEngine(() => state, () => DAYS);
  const rpeOnly = evaluateProgressionDecision(state, {
    weekKey: '2', day: 'mon', exerciseName: 'Bench Press', sets: 3, low: 5, high: 8,
    date: '2026-01-12', style: 'double', unit: 'kg', increment: 2.5,
    effortTarget: { targetRpeMin: 8, targetRpeMax: 9 },
    programId: program.id, activationId: 'act_ti1',
  }, {
    occurrences: [{
      weekKey: '1', day: 'mon', date: '2026-01-05', activityId: 'strength:1:mon', programId: program.id,
      activationId: 'act_ti1', storedExerciseNames: ['Bench Press'], workingSets: inRangeSets,
    }],
  });
  assert.equal(rpeOnly.action, 'load-up');
  assert.equal(rpeOnly.reps, 5);

  // Authored J&T/Shed progression models do not enter the generic adaptive policy.
  const jt = { id: 'jt', name: 'J&T', totalWeeks: 4, progressionModel: 'jt-shed', days: { mon: { title: 'Upper', desc: '', runs: 'Rest', lifts: ['Bench Press'] } }, weeklyVolModifiers: {} };
  assert.equal(evaluateAdaptiveLift(ti1State({ program }), { program: jt, weekKey: '2', day: 'mon', liftName: 'Bench Press', date: '2026-01-12' }), null);
  const shed = { ...jt, progressionModel: 'shed-pplul' };
  assert.equal(evaluateAdaptiveLift(ti1State({ program }), { program: shed, weekKey: '2', day: 'mon', liftName: 'Dumbbell Bench Press', date: '2026-01-12' }), null);
});

test('TI1 strategy precedence respects overrides, explicit programme style and the global default', () => {
  const missed = [SET(60, 7, { tr: 8 }), SET(60, 7, { tr: 8 }), SET(60, 7, { tr: 8 })];
  const program = ti1Program();
  const globalLinear = ti1State({ program, priorSets: missed, settings: { progressionStrategy: 'linear' } });
  const linear = diagnoseTi1(globalLinear, { program, style: undefined });
  assert.equal(linear.progression.action, 'hold');
  assert.equal(linear.progression.reps, 8);

  const programDouble = ti1Program({ style: 'double' });
  const doubleState = ti1State({ program: programDouble, priorSets: missed, settings: { progressionStrategy: 'linear' } });
  const double = diagnoseTi1(doubleState, { program: programDouble, style: undefined });
  assert.equal(double.progression.action, 'rep-up');
  assert.equal(double.progression.reps, 8);

  const override = diagnoseTi1(doubleState, { program: programDouble, style: 'linear' });
  assert.equal(override.progression.action, 'hold');
  assert.equal(resolveProgressionStrategy({ globalStyle: 'linear' }), 'linear');
  assert.equal(resolveProgressionStrategy({ programStyle: 'rep-first', globalStyle: 'linear' }), 'rep-first');
  assert.equal(resolveProgressionStrategy({ override: 'double', programStyle: 'rep-first', globalStyle: 'linear' }), 'double');
  assert.equal(resolveProgressionStrategy({ programStyle: 'mystery', globalStyle: 'invalid' }), 'double');
});

// ── 4. Equipment-aware progression ───────────────────────────────────────────

test('weighted non-barbell progression uses owned ladders and configured steps', () => {
  const target = { sets: 3, reps: '8', targetRirMin: 1, targetRirMax: 2 };
  const sets = [SET(40, 8, { rir: 2 }), SET(40, 8, { rir: 2 }), SET(40, 8, { rir: 2 })];
  const decision = evaluateAdaptiveProgression({
    exerciseName: 'Dumbbell Bench Press', target, sets, loadMode: 'weighted',
    strategy: 'double', goal: 'strength', unit: 'kg', incrementKg: 2.5, ladder: [20, 30, 40, 44],
  });
  assert.equal(decision.action, 'load-up');
  assert.equal(decision.displayedWeight, 44);
  assert.equal(decision.reps, 8);
  assert.equal(decision.summary, '44 kg × 8');
  assert.equal(decision.confidence, 'moderate');
  assert.match(decision.rationale, /All 3 sets reached 8 reps/);
  assert.match(decision.rationale, /1–2 RIR/);
  assert.deepEqual(target, { sets: 3, reps: '8', targetRirMin: 1, targetRirMax: 2 }, 'input target untouched');
  assert.equal(decision.evidence.equipmentStep.relativePct, 10, 'a proportional ladder rung records its relative step');
  assert.equal(decision.evidence.equipmentStep.allowed, true);

  const noLadder = evaluateAdaptiveProgression({
    target: { sets: 3, reps: '8' }, sets: [SET(20, 8), SET(20, 8), SET(20, 8)],
    loadMode: 'weighted', unit: 'kg', incrementKg: 2.5,
  });
  assert.equal(noLadder.action, 'load-up');
  assert.equal(noLadder.displayedWeight, 22.5, 'the athlete-configured step is not replaced by ladder policy');

  const lbsDecision = evaluateAdaptiveProgression({
    exerciseName: 'Dumbbell Bench Press',
    target: { sets: 2, reps: '8' }, sets: [SET(10, 8, { rir: 3 }), SET(10, 8, { rir: 3 })],
    loadMode: 'weighted', unit: 'lbs', incrementKg: 2.5, ladder: [10, 15, 20, 25, 30],
  });
  assert.equal(lbsDecision.action, 'load-up');
  assert.equal(lbsDecision.displayedWeight, 25);
  assert.equal(lbsDecision.summary, '25 lbs × 8', 'equipment steps stay in the athlete display unit');
  assert.equal(lbsDecision.evidence.equipmentStep.aboveReference, true);
  assert.equal(lbsDecision.evidence.equipmentStep.strongEvidence, true);

  assert.equal(nextEquipmentStep(20, 2.5, [10, 22.5, 30]), 22.5);
  assert.equal(nextEquipmentStep(20, 2.5, [10, 25, 30]), 25);
  assert.equal(nextEquipmentStep(20, 2.5, [10, 20]), null);
  assert.equal(nextEquipmentStep(20, 2.5, []), 22.5);
  assert.equal(nextEquipmentStep(20, 0, []), null);
  assert.equal(previousEquipmentStep(20, 2.5, [10, 15, 20]), 15);
  assert.equal(previousEquipmentStep(20, 2.5, [20, 22.5]), null);
  assert.equal(previousEquipmentStep(20, 2.5, []), 17.5);
});

test('owned ladder steps are proportional to exercise class, target range, performance and effort', () => {
  assert.deepEqual(EQUIPMENT_STEP_POLICY, {
    referencePct: { compound: 10, isolation: 5 },
    maxPct: { compound: 20, isolation: 10 },
  });
  assert.equal(equipmentExerciseClass('Dumbbell Bench Press'), 'compound');
  assert.equal(equipmentExerciseClass('Dumbbell Lateral Raise'), 'isolation');
  assert.equal(equipmentExerciseClass('Custom Unknown Lift'), 'isolation');

  // Direct guidance: relative jump, absolute delta, class and evidence gate.
  const compound25 = assessEquipmentLoadStep({
    currentDisplay: 20, nextDisplay: 25, exerciseName: 'Dumbbell Bench Press', strongEvidence: true,
  });
  assert.equal(compound25.relativePct, 25);
  assert.equal(compound25.deltaDisplay, 5);
  assert.equal(compound25.aboveReference, true);
  assert.equal(compound25.aboveMax, true);
  assert.equal(compound25.allowed, false, 'even strong evidence cannot auto-recommend the 20→25 kg jump');
  const compound125 = assessEquipmentLoadStep({
    currentDisplay: 20, nextDisplay: 22.5, exerciseName: 'Dumbbell Bench Press', strongEvidence: false,
  });
  assert.equal(compound125.relativePct, 12.5);
  assert.equal(compound125.aboveReference, true);
  assert.equal(compound125.aboveMax, false);
  assert.equal(compound125.allowed, false, 'above the 10% reference needs surplus evidence');
  assert.equal(assessEquipmentLoadStep({
    currentDisplay: 20, nextDisplay: 22.5, exerciseName: 'Dumbbell Bench Press', strongEvidence: true,
  }).allowed, true, 'between 10% and 20% is allowed with surplus evidence');
  assert.equal(assessEquipmentLoadStep({
    currentDisplay: 20, nextDisplay: 21, exerciseName: 'Dumbbell Bench Press',
  }).allowed, true);
  const isolationStep = assessEquipmentLoadStep({
    currentDisplay: 20, nextDisplay: 22.5, exerciseName: 'Dumbbell Lateral Raise', strongEvidence: true,
  });
  assert.equal(isolationStep.exerciseClass, 'isolation');
  assert.equal(isolationStep.aboveMax, true);
  assert.equal(isolationStep.allowed, false, '20→22.5 is above the bounded 10% isolation ceiling');
  assert.equal(assessEquipmentLoadStep({
    currentDisplay: 20, nextDisplay: 21, exerciseName: 'Dumbbell Lateral Raise',
  }).allowed, true, 'a 5% micro-step stays inside the isolation reference band');

  const target = { sets: 2, reps: '8', targetRirMin: 1, targetRirMax: 2 };
  const at = (weight, reps, extra = {}) => [SET(weight, reps, extra), SET(weight, reps, extra)];

  // Heavy compound within the 10% reference: normal load-up, no surplus needed.
  const heavy = evaluateAdaptiveProgression({
    exerciseName: 'Back Squat', target: { sets: 3, reps: '5' },
    sets: [SET(100, 5), SET(100, 5), SET(100, 5)],
    loadMode: 'weighted', unit: 'kg', incrementKg: 2.5, ladder: [80, 90, 100, 105],
  });
  assert.equal(heavy.action, 'load-up');
  assert.equal(heavy.displayedWeight, 105);
  assert.equal(heavy.evidence.equipmentStep.relativePct, 5);
  assert.equal(heavy.evidence.equipmentStep.exerciseClass, 'compound');

  // Reported example: Home dumbbells 20→25 is +5 kg (25%) — always held even
  // with extra reps/easier effort, and the rationale explains the limitation.
  const jumbo = evaluateAdaptiveProgression({
    exerciseName: 'Dumbbell Bench Press', target: { sets: 2, reps: '8' },
    sets: at(20, 10, { rir: 3 }), loadMode: 'weighted', strategy: 'double',
    unit: 'kg', incrementKg: 5, ladder: [10, 15, 20, 25],
  });
  assert.equal(jumbo.action, 'hold');
  assert.equal(jumbo.outcome, 'equipment-step');
  assert.equal(jumbo.displayedWeight, 20);
  assert.equal(jumbo.reps, 8);
  assert.equal(jumbo.summary, '20 kg × 8');
  assert.match(jumbo.rationale, /\+5 kg \(25%\) above 20 kg/);
  assert.match(jumbo.rationale, /too large a single-session jump for this compound lift/);
  assert.match(jumbo.rationale, /Keep 20 kg and repeat 8 reps/);
  assert.equal(jumbo.evidence.equipmentStep.aboveMax, true);
  assert.equal(jumbo.evidence.equipmentStep.strongEvidence, true);
  assert.equal(equipmentStepHoldReason(compound25, {
    unit: 'kg', shape: 'reps', targetLow: 8, targetHigh: 12,
  }).includes('8–12 reps'), true);

  // Dumbbell compound 20→22.5 (+12.5%) needs demonstrated surplus: in-range
  // effort alone holds; extra reps beyond the target or easier effort unlocks it.
  const mediumHold = evaluateAdaptiveProgression({
    exerciseName: 'Dumbbell Bench Press', target, sets: at(20, 8, { rir: 2 }),
    loadMode: 'weighted', strategy: 'double', unit: 'kg', incrementKg: 2.5, ladder: [15, 20, 22.5],
  });
  assert.equal(mediumHold.action, 'hold');
  assert.equal(mediumHold.outcome, 'equipment-step');
  assert.match(mediumHold.rationale, /\+2\.5 kg \(12\.5%\) above 20 kg/);
  assert.match(mediumHold.rationale, /above the usual 10% guide for this compound lift/);
  assert.equal(mediumHold.evidence.equipmentStep.strongEvidence, false);

  const extraRep = evaluateAdaptiveProgression({
    exerciseName: 'Dumbbell Bench Press', target, sets: at(20, 9),
    loadMode: 'weighted', strategy: 'double', unit: 'kg', incrementKg: 2.5, ladder: [15, 20, 22.5],
  });
  assert.equal(extraRep.action, 'load-up');
  assert.equal(extraRep.displayedWeight, 22.5);
  assert.equal(extraRep.evidence.equipmentStep.strongEvidence, true);

  const easierEffort = evaluateAdaptiveProgression({
    exerciseName: 'Dumbbell Bench Press', target: { sets: 2, reps: '8–12', targetRirMin: 1, targetRirMax: 2 },
    sets: at(20, 10, { rir: 3 }), loadMode: 'weighted', strategy: 'autoregulated',
    unit: 'kg', incrementKg: 2.5, ladder: [15, 20, 22.5],
  });
  assert.equal(easierEffort.action, 'load-up');
  assert.equal(easierEffort.displayedWeight, 22.5);
  assert.equal(easierEffort.evidence.equipmentStep.aboveReference, true);

  // Isolation/small-muscle move: even a 2.5 kg jump at 20 kg is +12.5%, above
  // the bounded isolation ceiling; easy effort cannot auto-unlock it.
  const isolationHold = evaluateAdaptiveProgression({
    exerciseName: 'Dumbbell Lateral Raise', target: { sets: 2, reps: '12' },
    sets: at(20, 12, { rir: 3 }), loadMode: 'weighted',
    unit: 'kg', incrementKg: 2.5, ladder: [10, 15, 20, 22.5],
  });
  assert.equal(isolationHold.action, 'hold');
  assert.equal(isolationHold.outcome, 'equipment-step');
  assert.match(isolationHold.rationale, /isolation exercise/);
  assert.equal(isolationHold.evidence.equipmentStep.exerciseClass, 'isolation');
  assert.equal(isolationHold.evidence.equipmentStep.aboveMax, true);

  // Assisted work progresses by reducing assistance, never through weighted ladders.
  const assisted = evaluateAdaptiveProgression({
    exerciseName: 'Assisted Pull-Up', target: { sets: 2, reps: '8' },
    sets: [
      { c: true, w: '', r: '8', loadMode: 'assisted', assistKg: '20' },
      { c: true, w: '', r: '8', loadMode: 'assisted', assistKg: '20' },
    ],
    loadMode: 'assisted', unit: 'kg', incrementKg: 2.5, ladder: [10, 30, 50],
  });
  assert.equal(assisted.action, 'reduce-assistance');
  assert.equal(assisted.assistKg, 17.5);
  assert.equal(assisted.evidence.equipmentStep, undefined, 'assisted work uses assistance steps, not ladder ratios');
});

test('equipment-aware reductions select an owned lower rung and defer when none exists', () => {
  const missed = (load) => [SET(load, 7), SET(load, 7)];
  const previous = [
    { date: contiguousDates.recent, sets: missed(20) },
    { date: contiguousDates.older, sets: missed(20) },
  ];
  const reduce = evaluateAdaptiveProgression({
    target: { sets: 2, reps: '8' },
    sets: [SET(20, 7, { rir: 0 }), SET(20, 7, { rir: 0 })],
    previous, ...contiguousDates, loadMode: 'weighted', unit: 'kg', incrementKg: 2.5, ladder: [10, 15, 20],
  });
  assert.equal(reduce.action, 'reduce-load');
  assert.equal(reduce.displayedWeight, 15);
  assert.equal(reduce.summary, '15 kg × 8');
  assert.match(reduce.rationale, /one equipment-feasible step to 15 kg/);

  const noLower = evaluateAdaptiveProgression({
    target: { sets: 2, reps: '8' },
    sets: [SET(20, 7, { rir: 0 }), SET(20, 7, { rir: 0 })],
    previous, ...contiguousDates, loadMode: 'weighted', unit: 'kg', incrementKg: 2.5, ladder: [20, 25],
  });
  assert.equal(noLower.action, 'review-volume');
  assert.equal(noLower.outcome, 'review-volume');
  assert.match(noLower.rationale, /no lighter equipment step is available/i);

  const noLadder = evaluateAdaptiveProgression({
    target: { sets: 2, reps: '8' },
    sets: [SET(20, 7, { rir: 0 }), SET(20, 7, { rir: 0 })],
    previous, ...contiguousDates, loadMode: 'weighted', unit: 'kg', incrementKg: 2.5,
  });
  assert.equal(noLadder.action, 'reduce-load');
  assert.equal(noLadder.displayedWeight, 17.5);
});

// ── 2, 3, 7. Validation, comparability and guards ────────────────────────────

test('unrated work progresses conservatively and never implies failure or zero RIR', () => {
  const target = { sets: 2, reps: '10' };
  const decision = evaluateAdaptiveProgression({
    target, sets: [SET(20, 10), SET(20, 10)], loadMode: 'weighted', unit: 'kg', incrementKg: 2.5,
  });
  assert.equal(decision.action, 'load-up');
  assert.equal(decision.confidence, 'low');
  assert.equal(decision.displayedWeight, 22.5);
  assert.doesNotMatch(decision.rationale, /failure|0 RIR/i);

  const ranged = evaluateAdaptiveProgression({
    target: { sets: 2, reps: '10', targetRirMin: 1, targetRirMax: 2 },
    sets: [SET(20, 10), SET(20, 10)], loadMode: 'weighted', unit: 'kg', incrementKg: 2.5,
  });
  assert.equal(ranged.action, 'load-up');
  assert.match(ranged.rationale, /Effort was not rated/);
  assert.doesNotMatch(ranged.rationale, /0 RIR/);
});

test('hard effort, failures and contradictory ratings hold or stay neutral without fabrication', () => {
  const target = { sets: 2, reps: '8', targetRirMin: 1, targetRirMax: 2 };
  const harder = evaluateAdaptiveProgression({
    target, sets: [SET(20, 8, { rir: 0 }), SET(20, 8, { rir: 0.5 })],
    loadMode: 'weighted', unit: 'kg', incrementKg: 2.5,
  });
  assert.equal(harder.action, 'hold');
  assert.match(harder.rationale, /Prescribed 1–2 RIR/);

  const failure = evaluateAdaptiveProgression({
    target: { sets: 2, reps: '8' }, sets: [SET(20, 8), SET(20, 8, { failure: true })],
    loadMode: 'weighted', unit: 'kg', incrementKg: 2.5,
  });
  assert.equal(failure.action, 'hold');
  assert.match(failure.rationale, /failure/i);

  const contradictory = evaluateAdaptiveProgression({
    target: { sets: 2, reps: '8' },
    sets: [SET(20, 8, { rir: 3, failure: true }), SET(20, 8, { rir: 8 })],
    loadMode: 'weighted', unit: 'kg', incrementKg: 2.5,
  });
  assert.equal(contradictory.action, 'load-up', 'contradictory/invalid sets are ignored rather than treated as failure or easy');

  const failureMiss = evaluateAdaptiveProgression({
    target: { sets: 2, reps: '8' }, sets: [SET(20, 7, { failure: true }), SET(20, 7, { failure: true })],
    loadMode: 'weighted', unit: 'kg', incrementKg: 2.5,
  });
  assert.equal(failureMiss.action, 'hold');
  assert.equal(failureMiss.reps, 7);
});

test('every completed working set is validated individually: mixed modes, shapes, loads, conventions and identities stop increases', () => {
  const target = { sets: 2, reps: '8' };
  const mixedModes = evaluateAdaptiveProgression({
    target, sets: [SET(20, 8, { loadMode: 'weighted' }), SET('', 8, { loadMode: 'bodyweight', bw: true })], loadMode: null,
  });
  assert.equal(mixedModes.action, 'uncomparable');

  const conflictingSuppliedMode = evaluateAdaptiveProgression({
    target, sets: [SET(20, 8, { loadMode: 'bodyweight', bw: true }), SET(20, 8, { loadMode: 'bodyweight', bw: true })],
    loadModes: ['weighted', 'weighted'], loadMode: 'weighted',
  });
  assert.equal(conflictingSuppliedMode.action, 'uncomparable', 'caller-resolved mode cannot override an explicit stored mode');

  const mixedShapes = evaluateAdaptiveProgression({
    target, sets: [SET(20, 8), { c: true, mode: 'time', sec: 30, w: '20', r: '' }], loadMode: 'weighted',
  });
  assert.equal(mixedShapes.action, 'uncomparable');

  for (const badLoad of [SET(-5, 8), SET('', 8), SET('20kg', 8), SET(0, 8)]) {
    const decision = evaluateAdaptiveProgression({ target, sets: [badLoad, SET(20, 8)], loadMode: 'weighted' });
    assert.equal(decision.action, 'uncomparable', `invalid weighted load ${JSON.stringify(badLoad.w)}`);
  }
  const invalidBandTier = evaluateAdaptiveProgression({
    target: { sets: 2, reps: '8' },
    sets: [
      { c: true, w: '', r: '8', loadMode: 'assisted', band: 'XL' },
      { c: true, w: '', r: '8', loadMode: 'assisted', band: 'XL' },
    ],
    loadMode: 'assisted',
  });
  assert.equal(invalidBandTier.action, 'uncomparable');
  assert.match(invalidBandTier.rationale, /invalid band tier/);

  const invalidAssist = evaluateAdaptiveProgression({
    target, sets: [
      { c: true, w: '', r: '8', loadMode: 'assisted', assistKg: '-5' },
      { c: true, w: '', r: '8', loadMode: 'assisted', assistKg: '20' },
    ], loadMode: 'assisted',
  });
  assert.equal(invalidAssist.action, 'uncomparable');
  const invalidBand = evaluateAdaptiveProgression({
    target, sets: [
      { c: true, w: '-1', r: '8', loadMode: 'banded', band: 'M' },
      { c: true, w: '20', r: '8', loadMode: 'banded', band: 'M' },
    ], loadMode: 'banded',
  });
  assert.equal(invalidBand.action, 'uncomparable');

  const fractional = evaluateAdaptiveProgression({
    target, sets: [SET(20, 7.5), SET(20, 8)], loadMode: 'weighted',
  });
  assert.equal(fractional.action, 'insufficient-evidence');

  const incompleteRow = evaluateAdaptiveProgression({
    target, sets: [SET(20, 8), { w: '20', r: '8', c: false }], loadMode: 'weighted',
  });
  assert.equal(incompleteRow.action, 'insufficient-evidence');
  const short = evaluateAdaptiveProgression({ target: { sets: 3, reps: '8' }, sets: [SET(20, 8), SET(20, 8)], loadMode: 'weighted' });
  assert.equal(short.action, 'insufficient-evidence');
  const extra = evaluateAdaptiveProgression({ target, sets: [SET(20, 8), SET(20, 8), SET(20, 8)], loadMode: 'weighted' });
  assert.equal(extra.action, 'uncomparable');

  const mixedBasis = evaluateAdaptiveProgression({
    target, sets: [SET(20, 8, { basis: 'each' }), SET(20, 8, { basis: 'total' })], loadMode: 'weighted',
  });
  assert.equal(mixedBasis.action, 'uncomparable');

  const storedIdentities = evaluateAdaptiveProgression({
    target, sets: [SET(20, 8), SET(20, 8)], loadMode: 'weighted', exerciseName: 'Dumbbell Bench Press',
    currentMeta: { storedExerciseNames: ['Dumbbell Bench Press', 'Incline Dumbbell Press'] },
  });
  assert.equal(storedIdentities.action, 'uncomparable');
  const wrongIdentity = evaluateAdaptiveProgression({
    target, sets: [SET(20, 8), SET(20, 8)], loadMode: 'weighted', exerciseName: 'Dumbbell Bench Press',
    currentMeta: { exerciseName: 'Cable Row' },
  });
  assert.equal(wrongIdentity.action, 'uncomparable');
  const mismatchSets = evaluateAdaptiveProgression({
    target, sets: [SET(20, 8), SET(20, 8)], loadMode: 'weighted',
    currentMeta: { plannedSets: 3 },
  });
  assert.equal(mismatchSets.action, 'insufficient-evidence');
  const substituted = evaluateAdaptiveProgression({
    target, sets: [SET(20, 8), SET(20, 8)], loadMode: 'weighted', currentMeta: { origin: 'swap' },
  });
  assert.equal(substituted.action, 'uncomparable');
  const trMismatch = evaluateAdaptiveProgression({
    target, sets: [SET(20, 8, { tr: 10 }), SET(20, 8, { tr: 10 })], loadMode: 'weighted',
  });
  assert.equal(trMismatch.action, 'uncomparable');
  const mixedTr = evaluateAdaptiveProgression({
    target, sets: [SET(20, 8, { tr: 8 }), SET(20, 8)], loadMode: 'weighted',
  });
  assert.equal(mixedTr.action, 'uncomparable');
});

test('warm-up sets are excluded, incomplete workouts are refused and planned deloads never progress', () => {
  const warmup = { c: true, type: 'W', w: '40', r: '10', rir: 0 };
  const current = evaluateAdaptiveProgression({
    target: { sets: 2, reps: '8' },
    sets: [warmup, SET(20, 8), SET(20, 8)], loadMode: 'weighted', unit: 'kg', incrementKg: 2.5,
  });
  assert.equal(current.action, 'load-up');
  assert.equal(current.displayedWeight, 22.5);
  const onlyWarmup = evaluateAdaptiveProgression({
    target: { sets: 2, reps: '8' }, sets: [warmup], loadMode: 'weighted',
  });
  assert.equal(onlyWarmup.action, 'baseline');

  const deloadDirect = evaluateAdaptiveProgression({
    target: { sets: 2, reps: '8' }, sets: [SET(20, 8), SET(20, 8)], loadMode: 'weighted', plannedDeload: true,
  });
  assert.equal(deloadDirect.action, 'hold');
  assert.equal(deloadDirect.outcome, 'planned-deload');
  assert.match(deloadDirect.rationale, /deload/i);

  for (const [status, expected] of [['in_progress', 'insufficient-evidence'], ['finished', 'load-up']]) {
    const decision = evaluateAdaptiveProgression({
      target: { sets: 2, reps: '8' }, sets: [SET(20, 8), SET(20, 8)], loadMode: 'weighted',
      currentMeta: { status },
    });
    assert.equal(decision.action, expected, `current session status ${status}`);
  }
});

test('incomplete unfinished history cannot generate a progress check or fall back to older evidence', () => {
  const program = adaptiveProgram();
  const state = adaptiveState({
    program,
    extraWeeks: {
      '3': {
        activationId: 'act_ti2', programId: program.id, dates: { mon: '2026-01-08' },
        sessionStatus: { mon: 'in_progress' },
        lifts: { mon: { 'Dumbbell Bench Press': [SET(15, 8), SET(15, 8), SET(15, 8)] } }, liftMeta: { mon: {} },
      },
    },
  });
  // Make week 2 the latest unfinished occurrence before the destination date.
  state.weeks['2'] = state.weeks['3'];
  state.weeks['2'].dates.mon = '2026-01-08';
  state.weeks['3'] = { ...state.weeks['3'], dates: { mon: '2026-01-15' }, sessionStatus: {}, lifts: { mon: { 'Dumbbell Bench Press': [] } } };
  initEngine(() => state, () => DAYS);
  const target = { sets: 3, reps: '8', targetRirMin: 1, targetRirMax: 2 };
  const diagnostic = computeDiagnosticForLift('3', 'mon', 'Dumbbell Bench Press', 8, { program, target, date: '2026-01-22' });
  assert.equal(diagnostic.progression, null);
  assert.match(diagnostic.focusNote, /not marked finished|Only \d+ of \d+/);
});

test('planned deload weeks suppress both adaptive and TI1 progression in the logger', () => {
  const modifiers = {
    '1': { sets: 3, reps: '8', intensityLabel: 'Build' },
    '2': { sets: 2, reps: '8', intensityLabel: 'Deload week' },
    '3': { sets: 3, reps: '8', intensityLabel: 'Build' },
    '4': { sets: 3, reps: '8', intensityLabel: 'Build' },
  };
  const program = adaptiveProgram({ modifiers, style: 'autoregulated' });
  const state = adaptiveState({
    program,
    priorSets: [SET(15, 8, { rir: 2 }), SET(15, 8, { rir: 2 })],
    targetless: true,
  });
  const target = { sets: 2, reps: '8', targetRirMin: 1, targetRirMax: 2 };
  initEngine(() => state, () => DAYS);
  const adaptive = computeDiagnosticForLift('2', 'mon', 'Dumbbell Bench Press', 8, { program, target, date: '2026-01-12' });
  assert.equal(adaptive.progression, null);
  assert.match(adaptive.focusNote, /Planned deload/);
  assert.equal(adaptive.isStalled, false);

  const barbell = ti1Program({
    style: 'double',
    modifiers: { ...modifiers, '1': { sets: 3, reps: '5–8' }, '2': { sets: 2, reps: '5–8', intensityLabel: 'Deload week' } },
  });
  const barbellState = ti1State({
    program: barbell,
    priorSets: [SET(60, 8, { tr: 8 }), SET(60, 8, { tr: 8 }), SET(60, 8, { tr: 8 })],
  });
  const barbellDiagnostic = diagnoseTi1(barbellState, { program: barbell });
  assert.equal(barbellDiagnostic.progression, null);
  assert.match(barbellDiagnostic.focusNote, /Planned deload/);
});

// ── 3. Comparable history and stall detection ────────────────────────────────

test('progressing from 8 to 9 to 10 reps inside an 8–12 range is progress, not a plateau', () => {
  const target = { sets: 2, reps: '8–12' };
  const at = (r) => [SET(20, r), SET(20, r)];
  const progress = evaluateAdaptiveProgression({
    target, sets: at(10),
    previous: [
      { date: contiguousDates.recent, sets: at(9) },
      { date: contiguousDates.older, sets: at(8) },
    ],
    ...contiguousDates, loadMode: 'weighted', unit: 'kg', incrementKg: 2.5,
  });
  assert.equal(progress.action, 'rep-up');
  assert.equal(progress.reps, 11);
  assert.notEqual(progress.outcome, 'review-volume');
  assert.match(progress.rationale, /lowest set was 10 reps/);

  const plateau = evaluateAdaptiveProgression({
    target, sets: at(8),
    previous: [
      { date: contiguousDates.recent, sets: at(8) },
      { date: contiguousDates.older, sets: at(8) },
    ],
    ...contiguousDates, loadMode: 'weighted', unit: 'kg', incrementKg: 2.5,
  });
  assert.equal(plateau.action, 'review-volume');
  assert.match(plateau.rationale, /3 comparable sessions at the same load with no rep progress/);

  // Warm-ups do not count as extra/missing sets in comparable history.
  const warm = { c: true, type: 'W', w: '40', r: '10' };
  const withWarmups = evaluateAdaptiveProgression({
    target, sets: at(8),
    previous: [
      { date: contiguousDates.recent, sets: [warm, ...at(8)] },
      { date: contiguousDates.older, sets: [warm, ...at(8)] },
    ],
    ...contiguousDates, loadMode: 'weighted', unit: 'kg', incrementKg: 2.5,
  });
  assert.equal(withWarmups.action, 'review-volume');
});

test('historical stall detection rejects inconsistent loads, prescriptions, loading conventions, identities and time spans', () => {
  const target = { sets: 2, reps: '8–12' };
  const at = (load, reps) => [SET(load, reps), SET(load, reps)];
  const baseline = {
    target, sets: at(20, 8), ...contiguousDates, loadMode: 'weighted', unit: 'kg', incrementKg: 2.5,
  };
  const differentLoad = evaluateAdaptiveProgression({
    ...baseline,
    previous: [
      { date: contiguousDates.recent, sets: at(25, 8) },
      { date: contiguousDates.older, sets: at(20, 8) },
    ],
  });
  assert.equal(differentLoad.action, 'rep-up', 'a changed load breaks the miss series');
  assert.notEqual(differentLoad.outcome, 'review-volume');

  const differentPrescription = evaluateAdaptiveProgression({
    ...baseline,
    previous: [
      { date: contiguousDates.recent, sets: at(20, 8), target: { sets: 2, reps: '6–10' } },
      { date: contiguousDates.older, sets: at(20, 8) },
    ],
  });
  assert.equal(differentPrescription.action, 'rep-up');
  assert.notEqual(differentPrescription.outcome, 'review-volume');

  const stampedPrescription = evaluateAdaptiveProgression({
    ...baseline,
    sets: at(20, 8).map((set) => ({ ...set, tr: 12 })),
    previous: [
      { date: contiguousDates.recent, sets: at(20, 8).map((set) => ({ ...set, tr: 10 })) },
      { date: contiguousDates.older, sets: at(20, 8).map((set) => ({ ...set, tr: 12 })) },
    ],
  });
  assert.equal(stampedPrescription.action, 'rep-up');

  const differentConvention = evaluateAdaptiveProgression({
    ...baseline,
    previous: [
      { date: contiguousDates.recent, sets: at(20, 8).map((set) => ({ ...set, basis: 'each' })) },
      { date: contiguousDates.older, sets: at(20, 8) },
    ],
  });
  assert.equal(differentConvention.action, 'rep-up');

  const differentIdentity = evaluateAdaptiveProgression({
    ...baseline, exerciseName: 'Dumbbell Bench Press',
    previous: [
      { date: contiguousDates.recent, sets: at(20, 8), exerciseName: 'Cable Fly' },
      { date: contiguousDates.older, sets: at(20, 8) },
    ],
  });
  assert.equal(differentIdentity.action, 'rep-up');

  const unfinished = evaluateAdaptiveProgression({
    ...baseline,
    previous: [
      { date: contiguousDates.recent, sets: at(20, 8), status: 'in_progress' },
      { date: contiguousDates.older, sets: at(20, 8) },
    ],
  });
  assert.equal(unfinished.action, 'rep-up');

  const tooSoon = evaluateAdaptiveProgression({
    ...baseline,
    currentDate: '2026-01-08',
    previous: [
      { date: '2026-01-05', sets: at(20, 8) },
      { date: '2026-01-02', sets: at(20, 8) },
    ],
  });
  assert.equal(tooSoon.action, 'rep-up', 'three sessions inside two weeks are too soon for a stall warning');

  const latestNotBetterThanPriorBest = evaluateAdaptiveProgression({
    ...baseline, sets: at(20, 10),
    previous: [
      { date: contiguousDates.recent, sets: at(20, 10) },
      { date: contiguousDates.older, sets: at(20, 8) },
    ],
  });
  assert.equal(latestNotBetterThanPriorBest.action, 'review-volume', 'improving once then matching the best still leaves the latest plateau');
});

test('legacy analytics stall detection uses comparable loads/prescriptions/conventions and ignores rising reps', () => {
  const stateFor = (sessions) => {
    const weeks = {};
    sessions.forEach(([date, sets], index) => {
      weeks[String(index + 1)] = {
        activationId: 'legacy_act', programId: 'legacy_prog', dates: { mon: date },
        lifts: { mon: { 'Dumbbell Bench Press': sets } }, sessionStatus: { mon: 'finished' }, liftMeta: { mon: {} },
      };
    });
    weeks['4'] = {
      activationId: 'legacy_act', programId: 'legacy_prog', dates: {}, lifts: {}, sessionStatus: {}, liftMeta: {},
    };
    return {
      currentWeek: '4', activeActivationId: 'legacy_act', activeProgramId: 'legacy_prog',
      settings: { weightUnit: 'kg', progressionIncrement: 2.5 }, weeks,
    };
  };
  const reps = (r, load = 20) => [{ c: true, w: String(load), r: String(r), tr: 12 }];
  const rising = stateFor([
    ['2026-01-01', reps(8)], ['2026-01-08', reps(9)], ['2026-01-15', reps(10)],
  ]);
  initEngine(() => rising, () => DAYS);
  const risingDiagnostic = computeDiagnosticForLift('4', 'mon', 'Dumbbell Bench Press', 12);
  assert.equal(risingDiagnostic.isStalled, false, '8 → 9 → 10 reps is improvement inside the range');

  const flat = stateFor([
    ['2026-01-01', reps(8)], ['2026-01-08', reps(8)], ['2026-01-15', reps(8)],
  ]);
  initEngine(() => flat, () => DAYS);
  const flatDiagnostic = computeDiagnosticForLift('4', 'mon', 'Dumbbell Bench Press', 12);
  assert.equal(flatDiagnostic.isStalled, true);
  assert.match(flatDiagnostic.message, /3 comparable sessions/);

  const shiftingLoads = stateFor([
    ['2026-01-01', reps(8, 20)], ['2026-01-08', reps(8, 25)], ['2026-01-15', reps(8, 20)],
  ]);
  initEngine(() => shiftingLoads, () => DAYS);
  assert.equal(computeDiagnosticForLift('4', 'mon', 'Dumbbell Bench Press', 12).isStalled, false);

  const differingPrescription = stateFor([
    ['2026-01-01', reps(8)], ['2026-01-08', [{ c: true, w: '20', r: '8', tr: 10 }]], ['2026-01-15', reps(8)],
  ]);
  initEngine(() => differingPrescription, () => DAYS);
  assert.equal(computeDiagnosticForLift('4', 'mon', 'Dumbbell Bench Press', 12).isStalled, false);

  const differingConvention = stateFor([
    ['2026-01-01', [{ c: true, w: '20', r: '8', tr: 12, basis: 'each' }]],
    ['2026-01-08', reps(8)],
    ['2026-01-15', reps(8)],
  ]);
  initEngine(() => differingConvention, () => DAYS);
  assert.equal(computeDiagnosticForLift('4', 'mon', 'Dumbbell Bench Press', 12).isStalled, false);
});

test('legacy auto progression is suppressed for incomplete sessions, mixed loads and unacceptable sets', () => {
  const week = (extra = {}) => ({
    activationId: 'legacy_act', programId: 'legacy_prog', dates: { mon: '2026-01-05' },
    sessionStatus: { mon: 'finished' }, liftMeta: { mon: {} },
    lifts: { mon: { Squat: [{ c: true, w: '100', r: '5', tr: 5 }, { c: true, w: '100', r: '5', tr: 5 }] } },
    ...extra,
  });
  const stateFor = (w) => ({
    currentWeek: '2', activeActivationId: 'legacy_act', activeProgramId: 'legacy_prog',
    settings: { weightUnit: 'kg', progressionIncrement: 2.5 },
    weeks: { '1': w, '2': { activationId: 'legacy_act', programId: 'legacy_prog', dates: {}, sessionStatus: {}, lifts: {}, liftMeta: {} } },
  });
  const incomplete = stateFor(week({ sessionStatus: { mon: 'in_progress' } }));
  initEngine(() => incomplete, () => DAYS);
  assert.equal(computeDiagnosticForLift('2', 'mon', 'Squat', 5).progression, null);

  const missingStatusWithOtherDay = stateFor(week({ sessionStatus: { tue: 'finished' } }));
  initEngine(() => missingStatusWithOtherDay, () => DAYS);
  assert.equal(computeDiagnosticForLift('2', 'mon', 'Squat', 5).progression, null);

  const mixedLoads = stateFor(week({
    lifts: { mon: { Squat: [{ c: true, w: '100', r: '5', tr: 5 }, { c: true, w: '90', r: '5', tr: 5 }] } },
  }));
  initEngine(() => mixedLoads, () => DAYS);
  assert.equal(computeDiagnosticForLift('2', 'mon', 'Squat', 5).progression, null);

  const mixedModes = stateFor(week({
    lifts: { mon: { Squat: [
      { c: true, w: '100', r: '5', tr: 5, loadMode: 'weighted' },
      { c: true, w: '100', r: '5', tr: 5, loadMode: 'bodyweight', bw: true },
    ] } },
  }));
  initEngine(() => mixedModes, () => DAYS);
  assert.equal(computeDiagnosticForLift('2', 'mon', 'Squat', 5).progression, null);

  const truncatedPlan = stateFor(week({
    liftMeta: { mon: { Squat: { plannedSets: 3 } } },
  }));
  initEngine(() => truncatedPlan, () => DAYS);
  assert.equal(computeDiagnosticForLift('2', 'mon', 'Squat', 5).progression, null);

  const roleRows = stateFor(week({
    lifts: { mon: { Squat: [{ c: true, w: '100', r: '5', tr: 5, role: 'top' }, { c: true, w: '100', r: '5', tr: 5 }] } },
  }));
  initEngine(() => roleRows, () => DAYS);
  assert.equal(computeDiagnosticForLift('2', 'mon', 'Squat', 5).progression, null);
});

test('Progress stall list uses adaptive decisions and does not flag rising reps inside the range', () => {
  const program = {
    id: 'asc_stall', name: 'Adaptive Stall', totalWeeks: 5, progressionStyle: 'double',
    days: { mon: { title: 'Upper', desc: '', runs: 'Rest', lifts: ['Dumbbell Bench Press'] } },
    prescriptions: { mon: { 'Dumbbell Bench Press': { sets: 2, reps: '8–12' } } },
    weeklyVolModifiers: Object.fromEntries([1, 2, 3, 4, 5].map((week) => [String(week), { sets: 2, reps: '8–12', intensityLabel: 'Working Sets' }])),
  };
  const stateFor = (sessions) => {
    const weeks = {};
    sessions.forEach(([date, reps], index) => {
      weeks[String(index + 1)] = {
        activationId: 'asc_act', programId: program.id, dates: { mon: date },
        sessionStatus: { mon: 'finished' },
        lifts: { mon: { 'Dumbbell Bench Press': [SET(20, reps), SET(20, reps)] } },
        liftMeta: { mon: {} }, runs: {}, runSessions: {}, gymStats: {},
      };
    });
    weeks['4'] = {
      activationId: 'asc_act', programId: program.id, dates: { mon: '2026-01-22' },
      sessionStatus: {}, lifts: { mon: { 'Dumbbell Bench Press': [] } }, liftMeta: { mon: {} },
    };
    return {
      currentWeek: '4', activeProgramId: program.id, activeActivationId: 'asc_act',
      settings: {
        weightUnit: 'kg', progressionIncrement: 2.5,
        equipmentProfiles: [{ id: 'eqp_default', name: 'Gym', equipment: { dumbbells: true }, dumbbells: { kg: [10, 15, 20, 22.5, 25], lb: [] } }],
        activeEquipmentProfileId: 'eqp_default',
      },
      customPrograms: [program], weeks,
    };
  };
  const plateau = stateFor([['2026-01-01', 8], ['2026-01-08', 8], ['2026-01-15', 8]]);
  initEngine(() => plateau, () => DAYS);
  const stalls = buildStallList(plateau, program);
  assert.equal(stalls.length, 1);
  assert.equal(stalls[0].lift, 'Dumbbell Bench Press');
  assert.match(stalls[0].message, /3 comparable sessions/);

  const rising = stateFor([['2026-01-01', 8], ['2026-01-08', 9], ['2026-01-15', 10]]);
  initEngine(() => rising, () => DAYS);
  assert.deepEqual(buildStallList(rising, program), []);
});

// ── 5. Distinct strategies and precedence ────────────────────────────────────

test('Double, Linear, Rep-first and Autoregulated have distinct, documented behaviour', () => {
  const missRange = [SET(20, 10, { rir: 2 }), SET(20, 10, { rir: 2 })];
  const easyRange = [SET(20, 10, { rir: 3 }), SET(20, 10, { rir: 3 })];
  const target = { sets: 2, reps: '8–12', targetRirMin: 1, targetRirMax: 2 };
  const evaluate = (strategy, sets = missRange) => evaluateAdaptiveProgression({
    target, sets, strategy, loadMode: 'weighted', unit: 'kg', incrementKg: 2.5,
  });

  const double = evaluate('double');
  assert.equal(double.action, 'rep-up');
  assert.equal(double.reps, 11);
  const linear = evaluate('linear');
  assert.equal(linear.action, 'hold');
  assert.equal(linear.reps, 12);
  const repFirst = evaluate('rep-first');
  assert.equal(repFirst.action, 'rep-up');
  assert.equal(repFirst.reps, 11);
  const auto = evaluate('autoregulated', easyRange);
  assert.equal(auto.action, 'load-up', 'easier-than-prescribed effort loads once the range floor is met');
  assert.equal(auto.displayedWeight, 22.5);
  assert.equal(auto.reps, 8, 'load-up resets to the range floor');
  assert.match(auto.rationale, /easier than the prescribed/);

  const doubleEasy = evaluate('double', easyRange);
  assert.equal(doubleEasy.action, 'rep-up', 'Double still chases the top of the range first');
  assert.equal(doubleEasy.reps, 11);

  // Rep-first builds two reps past the target before loading.
  const repFirstTarget = { sets: 2, reps: '8' };
  const repAtTarget = evaluateAdaptiveProgression({
    target: repFirstTarget, sets: [SET(20, 8), SET(20, 8)], strategy: 'rep-first', loadMode: 'weighted', unit: 'kg', incrementKg: 2.5,
  });
  assert.equal(repAtTarget.action, 'rep-up');
  assert.equal(repAtTarget.reps, 9);
  const repOnePast = evaluateAdaptiveProgression({
    target: repFirstTarget, sets: [SET(20, 9), SET(20, 9)], strategy: 'rep-first', loadMode: 'weighted', unit: 'kg', incrementKg: 2.5,
  });
  assert.equal(repOnePast.reps, 10);
  const repTwoPast = evaluateAdaptiveProgression({
    target: repFirstTarget, sets: [SET(20, 10), SET(20, 10)], strategy: 'rep-first', loadMode: 'weighted', unit: 'kg', incrementKg: 2.5,
  });
  assert.equal(repTwoPast.action, 'load-up');
  assert.equal(repTwoPast.displayedWeight, 22.5);
  assert.equal(repTwoPast.reps, 8);

  // Autoregulated respects a harder-than-prescribed rating.
  const autoHard = evaluateAdaptiveProgression({
    target, sets: [SET(20, 10, { rir: 0 }), SET(20, 10, { rir: 0.5 })],
    strategy: 'autoregulated', loadMode: 'weighted', unit: 'kg', incrementKg: 2.5,
  });
  assert.equal(autoHard.action, 'hold');

  // Training focus controls how many extra reps Double builds before loading.
  for (const [goal, reps, action] of [
    ['strength', 8, 'load-up'],
    ['hypertrophy', 8, 'rep-up'],
    ['hypertrophy', 9, 'load-up'],
    ['endurance', 9, 'rep-up'],
    ['endurance', 10, 'load-up'],
  ]) {
    const decision = evaluateAdaptiveProgression({
      target: { sets: 2, reps: '8' }, sets: [SET(20, reps), SET(20, reps)],
      strategy: 'double', goal, loadMode: 'weighted', unit: 'kg', incrementKg: 2.5,
    });
    assert.equal(decision.action, action, `${goal} at ${reps} reps`);
    if (action === 'rep-up') assert.equal(decision.reps, reps + 1);
    if (action === 'load-up') assert.equal(decision.reps, 8);
  }
});

test('autoregulated copy states effort evidence once, names band steps, and formats weights in the display unit', () => {
  const target = { sets: 2, reps: '8–12' };
  const easy = [SET(20, 8, { rir: 3 }), SET(20, 8, { rir: 3 })];
  const noTarget = evaluateAdaptiveProgression({
    target, sets: easy, strategy: 'autoregulated', loadMode: 'weighted', unit: 'kg', incrementKg: 2.5,
  });
  assert.equal(noTarget.action, 'load-up');
  assert.equal((noTarget.rationale.match(/Recorded effort/gi) || []).length, 1, noTarget.rationale);
  assert.match(noTarget.rationale, /Add load to 22\.5 kg/);
  const withTarget = evaluateAdaptiveProgression({
    target: { ...target, targetRirMin: 1, targetRirMax: 2 },
    sets: easy, strategy: 'autoregulated', loadMode: 'weighted', unit: 'kg', incrementKg: 2.5,
  });
  assert.equal((withTarget.rationale.match(/Recorded effort/gi) || []).length, 1, withTarget.rationale);
  assert.match(withTarget.rationale, /easier than the prescribed 1–2 RIR · 8–9 RPE/);
  assert.doesNotMatch(withTarget.rationale, /RIR average/);

  const bandAssisted = evaluateAdaptiveProgression({
    target: { sets: 2, reps: '8' },
    sets: [
      { c: true, w: '', r: '8', loadMode: 'assisted', band: 'M', assistKg: '20' },
      { c: true, w: '', r: '8', loadMode: 'assisted', band: 'M', assistKg: '20' },
    ],
    loadMode: 'assisted', unit: 'kg', incrementKg: 2.5, bandWeights: { L: 10, M: 20, H: 30 },
  });
  assert.equal(bandAssisted.assistKg, 10);
  assert.match(bandAssisted.rationale, /light band \(10 kg assistance\)/);

  // A lb athlete sees the same app display precision (one decimal), not
  // internal 5.51 lb noise, and the displayed number round-trips.
  const lbStart = toCanonicalWeight(20, 'lbs');
  const lb = evaluateAdaptiveProgression({
    target: { sets: 2, reps: '8' },
    sets: [{ c: true, w: String(lbStart), r: '8' }, { c: true, w: String(lbStart), r: '8' }],
    strategy: 'double', loadMode: 'weighted', unit: 'lbs', incrementKg: 2.5,
  });
  assert.equal(lb.action, 'load-up');
  assert.equal(lb.summary, '25.5 lbs × 8');
  assert.equal(lb.displayedWeight, 25.5);
  assert.match(lb.rationale, /Add load to 25\.5 lbs/);
});

test('strategy precedence is global setting < programme style < explicit override, and adaptive engine honours it', () => {
  assert.equal(resolveProgressionStrategy({}), 'double');
  assert.equal(resolveProgressionStrategy({ globalStyle: 'linear' }), 'linear');
  assert.equal(resolveProgressionStrategy({ programStyle: 'rep-first', globalStyle: 'linear' }), 'rep-first');
  assert.equal(resolveProgressionStrategy({ override: 'double', programStyle: 'rep-first', globalStyle: 'linear' }), 'double');
  assert.equal(resolveProgressionStrategy({ programStyle: 'loud', globalStyle: 'linear' }), 'linear');

  const missed = [SET(20, 7), SET(20, 7)];
  const program = adaptiveProgram({ style: undefined, prescriptions: { mon: { 'Dumbbell Bench Press': { sets: 2, reps: '8' } } } });
  const globalLinear = adaptiveState({ program, priorSets: missed, settings: { progressionStrategy: 'linear' } });
  initEngine(() => globalLinear, () => DAYS);
  const linear = computeDiagnosticForLift('2', 'mon', 'Dumbbell Bench Press', 8, {
    program, target: { sets: 2, reps: '8' }, date: '2026-01-12',
  });
  assert.equal(linear.progression.action, 'hold');
  assert.equal(linear.progression.reps, 8);
  assert.equal(linear.progression.strategy, 'linear');

  const explicitFirst = adaptiveProgram({ style: 'rep-first', prescriptions: { mon: { 'Dumbbell Bench Press': { sets: 2, reps: '8' } } } });
  const explicitState = adaptiveState({ program: explicitFirst, priorSets: [SET(20, 8), SET(20, 8)], settings: { progressionStrategy: 'linear' } });
  initEngine(() => explicitState, () => DAYS);
  const repFirst = computeDiagnosticForLift('2', 'mon', 'Dumbbell Bench Press', 8, {
    program: explicitFirst, target: { sets: 2, reps: '8' }, date: '2026-01-12',
  });
  assert.equal(repFirst.progression.action, 'rep-up');
  assert.equal(repFirst.progression.reps, 9);
  assert.equal(repFirst.progression.strategy, 'rep-first');

  // Above the 10% reference band, the 20→22.5 kg rung unlocks only when the
  // session shows surplus capacity: an extra rep above the fixed target.
  const overrideState = adaptiveState({
    program: explicitFirst, priorSets: [SET(20, 9), SET(20, 9)], settings: { progressionStrategy: 'linear' },
  });
  initEngine(() => overrideState, () => DAYS);
  const override = computeDiagnosticForLift('2', 'mon', 'Dumbbell Bench Press', 8, {
    program: explicitFirst, target: { sets: 2, reps: '8' }, date: '2026-01-12', progressionStyle: 'linear',
  });
  assert.equal(override.progression.action, 'load-up');
  assert.equal(override.progression.weight, 22.5);
  assert.equal(override.progression.strategy, 'linear');
  assert.equal(override.progression.evidence.equipmentStep.strongEvidence, true);
});

// ── 8. Loading-model-specific recommendations ────────────────────────────────

test('bodyweight, banded, timed, distance, assisted, unilateral and added-resistance work receive fitting advice', () => {
  const bodyweight = evaluateAdaptiveProgression({
    target: { sets: 2, reps: '12' },
    sets: [
      { c: true, w: '', r: '12', loadMode: 'bodyweight', bw: true },
      { c: true, w: '', r: '12', loadMode: 'bodyweight', bw: true },
    ],
    loadMode: 'bodyweight', unit: 'kg', incrementKg: 2.5,
  });
  assert.equal(bodyweight.action, 'rep-up');
  assert.equal(bodyweight.reps, 13);
  assert.equal(bodyweight.weight, null);
  assert.equal(bodyweight.summary, '13 reps');

  const banded = evaluateAdaptiveProgression({
    target: { sets: 2, reps: '10' },
    sets: [SET(20, 10, { loadMode: 'banded', band: 'M' }), SET(20, 10, { loadMode: 'banded', band: 'M' })],
    loadMode: 'banded', unit: 'kg', incrementKg: 2.5,
  });
  assert.equal(banded.action, 'rep-up');
  assert.equal(banded.reps, 11);
  assert.equal(banded.weight, null, 'band work must not expose a fake editable kg load');
  assert.equal(banded.summary, '11 reps');
  assert.match(banded.rationale, /band/);

  const timed = evaluateAdaptiveProgression({
    target: { sets: 2, mode: 'time', reps: '45' },
    sets: [
      { c: true, mode: 'time', sec: 45, loadMode: 'bodyweight', bw: true, r: '' },
      { c: true, mode: 'time', sec: 45, loadMode: 'bodyweight', bw: true, r: '' },
    ],
    shape: 'time', loadMode: 'bodyweight', unit: 'kg',
  });
  assert.equal(timed.action, 'rep-up');
  assert.equal(timed.durationSec, 50);
  assert.equal(timed.summary, '50 sec');
  const timedMiss = evaluateAdaptiveProgression({
    target: { sets: 2, mode: 'time', reps: '45' },
    sets: [
      { c: true, mode: 'time', sec: 30, loadMode: 'bodyweight', bw: true, r: '' },
      { c: true, mode: 'time', sec: 35, loadMode: 'bodyweight', bw: true, r: '' },
    ],
    shape: 'time', loadMode: 'bodyweight', unit: 'kg',
  });
  assert.equal(timedMiss.action, 'hold');
  assert.equal(timedMiss.durationSec, 45);

  const distance = evaluateAdaptiveProgression({
    target: { sets: 2, mode: 'distance', dist: '40' },
    sets: [
      { c: true, mode: 'distance', dist: 40, w: '20', r: '' },
      { c: true, mode: 'distance', dist: 40, w: '20', r: '' },
    ],
    shape: 'distance', loadMode: 'weighted', unit: 'kg',
  });
  assert.equal(distance.action, 'rep-up');
  assert.equal(distance.distanceM, 42);
  assert.equal(distance.summary, '20 kg × 42 m');

  const assisted = evaluateAdaptiveProgression({
    target: { sets: 2, reps: '8', targetRirMin: 1, targetRirMax: 2 },
    sets: [
      { c: true, w: '', r: '8', loadMode: 'assisted', assistKg: '20', rir: 2 },
      { c: true, w: '', r: '8', loadMode: 'assisted', assistKg: '20', rir: 2 },
    ],
    loadMode: 'assisted', unit: 'kg', incrementKg: 2.5,
  });
  assert.equal(assisted.action, 'reduce-assistance');
  assert.equal(assisted.assistKg, 17.5);
  assert.equal(assisted.summary, 'Assist 17.5 kg × 8');

  const assistedBand = evaluateAdaptiveProgression({
    target: { sets: 2, reps: '8' },
    sets: [
      { c: true, w: '', r: '8', loadMode: 'assisted', band: 'M' },
      { c: true, w: '', r: '8', loadMode: 'assisted', band: 'M' },
    ],
    loadMode: 'assisted', unit: 'kg', incrementKg: 2.5,
  });
  assert.equal(assistedBand.action, 'reduce-assistance');
  assert.equal(assistedBand.band, 'L');
  assert.equal(assistedBand.summary, 'Assist light band × 8');
  assert.match(assistedBand.rationale, /medium band assistance.*light band/);

  const assistedLight = evaluateAdaptiveProgression({
    target: { sets: 2, reps: '8' },
    sets: [
      { c: true, w: '', r: '8', loadMode: 'assisted', band: 'L' },
      { c: true, w: '', r: '8', loadMode: 'assisted', band: 'L' },
    ],
    loadMode: 'assisted', unit: 'kg',
  });
  assert.equal(assistedLight.action, 'reduce-assistance');
  assert.equal(assistedLight.band, null);
  assert.equal(assistedLight.summary, 'Unassisted × 8');

  const assistedBandWeights = evaluateAdaptiveProgression({
    target: { sets: 2, reps: '8' },
    sets: [
      { c: true, w: '', r: '8', loadMode: 'assisted', band: 'M', assistKg: '20' },
      { c: true, w: '', r: '8', loadMode: 'assisted', band: 'M', assistKg: '20' },
    ],
    loadMode: 'assisted', unit: 'kg', incrementKg: 2.5, bandWeights: { L: 10, M: 20, H: 30 },
  });
  assert.equal(assistedBandWeights.action, 'reduce-assistance');
  assert.equal(assistedBandWeights.assistKg, 10);
  assert.equal(assistedBandWeights.summary, 'Assist 10 kg × 8');

  const assistedMiss = evaluateAdaptiveProgression({
    target: { sets: 2, reps: '8' },
    sets: [
      { c: true, w: '', r: '7', loadMode: 'assisted', assistKg: '20' },
      { c: true, w: '', r: '7', loadMode: 'assisted', assistKg: '20' },
    ],
    loadMode: 'assisted', unit: 'kg', incrementKg: 2.5,
  });
  assert.equal(assistedMiss.action, 'rep-up');
  assert.equal(assistedMiss.reps, 8);

  const unilateralCalc = {
    version: 2, loadClass: 'external-load', loadMode: 'weighted', laterality: 'unilateral',
    sideStructure: 'paired', implementsMovedPerRep: 2, weightEntry: 'per-implement',
    repEntry: 'per-side', sideUnit: 'leg', e1rmPolicy: 'per-side-external', sideLogging: 'paired',
  };
  const unilateralSets = [
    { ...SET(20, 8, { rir: 3 }), basis: 'per-side', calcVersion: 2, calc: unilateralCalc },
    { ...SET(20, 8, { rir: 3 }), basis: 'per-side', calcVersion: 2, calc: unilateralCalc },
  ];
  const unilateral = evaluateAdaptiveProgression({
    exerciseName: 'Dumbbell Bulgarian Split Squat', target: { sets: 2, reps: '8' },
    sets: unilateralSets, loadMode: 'weighted', unit: 'kg', incrementKg: 2.5, ladder: [17.5, 20, 22.5],
  });
  assert.equal(unilateral.action, 'load-up');
  assert.equal(unilateral.displayedWeight, 22.5);
  assert.match(unilateral.rationale, /8 reps per leg/);

  const independentUnequal = evaluateAdaptiveProgression({
    target: { sets: 2, reps: '8' },
    sets: [
      {
        c: true, w: '20', r: '8', calcVersion: 2, basis: 'per-side',
        calc: { ...unilateralCalc, sideLogging: 'independent' },
        sides: { left: { c: true, w: '20', r: '8' }, right: { c: true, w: '20', r: '6' } },
      },
      {
        c: true, w: '20', r: '8', calcVersion: 2, basis: 'per-side',
        calc: { ...unilateralCalc, sideLogging: 'independent' },
        sides: { left: { c: true, w: '20', r: '8' }, right: { c: true, w: '20', r: '8' } },
      },
    ],
    loadMode: 'weighted',
  });
  assert.equal(independentUnequal.action, 'uncomparable');

  const addedResistance = evaluateAdaptiveProgression({
    target: { sets: 2, reps: '12' },
    sets: [
      { c: true, w: '5', r: '12', loadMode: 'weighted' },
      { c: true, w: '5', r: '12', loadMode: 'weighted' },
    ],
    loadMode: 'weighted', unit: 'kg', incrementKg: 2.5,
  });
  assert.equal(addedResistance.action, 'load-up');
  assert.equal(addedResistance.displayedWeight, 7.5);
  assert.equal(addedResistance.summary, '7.5 kg × 12');
});

// ── 9. Persistence, settings and cross-surface consistency ───────────────────

test('prescribed effort targets persist through plan export/import and routine copies, and invalid edits do not overwrite valid targets', () => {
  const program = {
    id: 'ti2_plan', name: 'TI2 Plan', totalWeeks: 1,
    days: { mon: { title: 'Upper', desc: '', runs: 'Rest', lifts: ['Dumbbell Bench Press'] } },
    weeklyVolModifiers: { '1': { sets: 3, reps: '8', intensityLabel: 'Working Sets' } },
  };
  const saved = setLiftTarget(program, 'mon', 'Dumbbell Bench Press', {
    sets: 3, reps: '8–10', targetRirMin: 1, targetRirMax: 2,
  });
  assert.equal(saved.targetRirMin, 1);
  assert.equal(saved.targetRirMax, 2);
  assert.equal(effortTargetText(targetFor(program, 'mon', 'Dumbbell Bench Press')), '1–2 RIR · 8–9 RPE');
  const invalidEdit = setLiftTarget(program, 'mon', 'Dumbbell Bench Press', {
    sets: 3, reps: '8–10', targetRirMin: 3, targetRirMax: 1,
  });
  assert.equal(invalidEdit.targetRirMin, 1, 'a reversed range is ignored rather than saved or wiping the valid target');
  assert.equal(invalidEdit.targetRirMax, 2);

  const lifted = liftTarget('', 'Dumbbell Bench Press', getWeekModifier(program, '1'), {
    program, week: '1', dayKey: 'mon',
  });
  assert.equal(lifted.targetRirMin, 1);
  assert.equal(lifted.targetRirMax, 2);
  const exported = buildPlanFile(program);
  assert.equal(exported.plan.prescriptions.mon['Dumbbell Bench Press'].targetRirMin, 1);
  assert.equal('progressionStyle' in exported.plan, false, 'absent programme style stays absent so global default can apply');
  const rpeImported = parsePlanFile(JSON.stringify({
    format: 'openhybrid-plan', version: 1,
    plan: {
      name: 'RPE Plan', totalWeeks: 1,
      days: { mon: { title: 'Upper', lifts: ['Dumbbell Bench Press'] } },
      prescriptions: { mon: { 'Dumbbell Bench Press': { sets: 3, reps: '8', targetRpeMin: 8, targetRpeMax: 9 } } },
      progressionStyle: 'linear',
    },
  }));
  assert.equal(rpeImported.prescriptions.mon['Dumbbell Bench Press'].targetRirMin, 1);
  assert.equal(rpeImported.prescriptions.mon['Dumbbell Bench Press'].targetRirMax, 2);
  assert.equal(rpeImported.progressionStyle, 'linear');
  const imported = parsePlanFile(JSON.stringify(exported));
  assert.equal(imported.prescriptions.mon['Dumbbell Bench Press'].targetRirMax, 2);
  const routine = buildRoutineFromPlanDay(program, 'mon', { name: 'Upper routine' });
  assert.equal(routine.prescriptions.mon['Dumbbell Bench Press'].targetRirMin, 1);
  const seeded = routineSourceWeek(routine);
  const seededSets = seeded.sourceWeek?.lifts?.mon?.['Dumbbell Bench Press'] || null;
  assert.equal(seededSets?.[0]?.targetRirMin, 1);
  assert.equal(seededSets?.[0]?.targetRirMax, 2);
  const cleared = setLiftTarget(program, 'mon', 'Dumbbell Bench Press', {
    sets: 3, reps: '8–10', targetRirMin: '', targetRirMax: '',
  });
  assert.equal('targetRirMin' in cleared, false);
  assert.equal('targetRirMax' in cleared, false);
});

test('logger, saved recap, Progress and Home share the adaptive decision and settings expose progression controls', () => {
  const program = adaptiveProgram({
    totalWeeks: 4,
    style: 'autoregulated',
    prescriptions: { mon: { 'Dumbbell Bench Press': { sets: 2, reps: '8', targetRirMin: 1, targetRirMax: 2 } } },
    modifiers: { '1': { sets: 2, reps: '8' }, '2': { sets: 2, reps: '8' }, '3': { sets: 2, reps: '8' }, '4': { sets: 2, reps: '8' } },
  });
  const historySets = (w, r, rir) => [SET(w, r, { rir }), SET(w, r, { rir })];
  const state = {
    currentWeek: '2', activeProgramId: program.id, activeActivationId: 'act_ti2',
    customPrograms: [program],
    settings: {
      sex: 'male', name: 'Alex', theme: 'dark', weightUnit: 'kg', distanceUnit: 'km',
      onboardingComplete: true, progressionIncrement: 2.5, progressionGoal: 'strength',
      progressionStrategy: 'double', equipmentProfiles: [], weekStartDay: 'mon',
    },
    activations: [{ id: 'act_ti2', programId: program.id, startWeek: 1, status: 'active', startedAt: '2026-01-01T09:00:00+11:00' }],
    weekStartedAt: '2026-01-12T09:00:00+11:00',
    weeks: {
      '1': {
        activationId: 'act_ti2', programId: program.id, dates: { mon: '2026-01-05' },
        sessionStatus: { mon: 'finished' },
        lifts: { mon: { 'Dumbbell Bench Press': historySets(15, 8, 2) } },
        liftMeta: { mon: {} }, runs: {}, runSessions: {}, gymStats: {}, notes: {}, gymRpe: {},
      },
      '2': {
        activationId: 'act_ti2', programId: program.id, dates: { mon: '2026-01-12' },
        sessionStatus: {}, lifts: { mon: { 'Dumbbell Bench Press': [] } },
        liftMeta: { mon: {} }, runs: {}, runSessions: {}, gymStats: {}, notes: {}, gymRpe: {},
      },
    },
    loadMetrics: { atl: 0, ctl: 0 }, hybridScore: { history: [], xp: 0 },
  };
  initEngine(() => state, () => DAYS);
  const target = liftTarget(program.days.mon.desc, 'Dumbbell Bench Press', getWeekModifier(program, '2'), {
    program, week: '2', dayKey: 'mon',
  });
  const logger = computeDiagnosticForLift('2', 'mon', 'Dumbbell Bench Press', 8, {
    program, target, date: '2026-01-12', progressionStyle: program.progressionStyle,
  });
  assert.equal(logger.progression.action, 'load-up');
  assert.equal(logger.progression.weight, 17.5);
  assert.equal(logger.progression.reps, 8);
  assert.equal(logger.progression.summary, '17.5 kg × 8');
  assert.match(logger.progression.rationale, /1–2 RIR/);

  const recap = buildSessionRecap(state, '1', 'mon');
  const next = recap.lifts[0].next;
  assert.ok(next, 'saved recap projects the next adaptive session');
  assert.equal(next.action, logger.progression.action);
  assert.equal(Math.round(next.weight * 100) / 100, logger.progression.weight);
  assert.equal(next.reps, logger.progression.reps);
  assert.equal(next.rationale, logger.progression.rationale);
  assert.match(renderSessionRecapHTML(recap), /Next time:/);

  // Next week planned deload suppresses the recap line.
  const deloadProgram = adaptiveProgram({
    totalWeeks: 4,
    prescriptions: { mon: { 'Dumbbell Bench Press': { sets: 2, reps: '8', targetRirMin: 1, targetRirMax: 2 } } },
    modifiers: {
      '1': { sets: 2, reps: '8' }, '2': { sets: 2, reps: '8', intensityLabel: 'Deload week' },
      '3': { sets: 2, reps: '8' }, '4': { sets: 2, reps: '8' },
    },
  });
  const deloadState = {
    ...state, customPrograms: [deloadProgram],
    weeks: {
      ...state.weeks,
      '1': { ...state.weeks['1'], programId: deloadProgram.id },
      '2': { ...state.weeks['2'], programId: deloadProgram.id },
    },
  };
  assert.equal(resolveNextAdaptiveSlot(deloadState, {
    weekKey: '1', day: 'mon', exerciseName: 'Dumbbell Bench Press', date: '2026-01-05',
    program: deloadProgram, programId: deloadProgram.id, activationId: 'act_ti2',
  }), null);
  assert.equal(buildSessionRecap(deloadState, '1', 'mon').lifts[0].next, null);

  const currentDeloadProgram = adaptiveProgram({
    totalWeeks: 4,
    prescriptions: { mon: { 'Dumbbell Bench Press': { sets: 2, reps: '8', targetRirMin: 1, targetRirMax: 2 } } },
    modifiers: {
      '1': { sets: 2, reps: '8', intensityLabel: 'Deload week' }, '2': { sets: 2, reps: '8' },
      '3': { sets: 2, reps: '8' }, '4': { sets: 2, reps: '8' },
    },
  });
  assert.equal(resolveNextAdaptiveSlot(deloadState, {
    weekKey: '1', day: 'mon', exerciseName: 'Dumbbell Bench Press', date: '2026-01-05',
    program: currentDeloadProgram, programId: currentDeloadProgram.id, activationId: 'act_ti2',
  }), null, 'a deload receipt cannot project a progression step');

  // Progress stall list and Home repeated-miss coaching both read adaptive evidence.
  const stallState = {
    ...state,
    currentWeek: '4',
    weekStartedAt: '2026-01-26T09:00:00+11:00',
    weeks: {
      '1': { ...state.weeks['1'], dates: { mon: '2026-01-05' }, lifts: { mon: { 'Dumbbell Bench Press': historySets(15, 7, 2) } } },
      '2': { ...state.weeks['1'], dates: { mon: '2026-01-12' }, lifts: { mon: { 'Dumbbell Bench Press': historySets(15, 7, 2) } } },
      '3': { ...state.weeks['1'], dates: { mon: '2026-01-19' }, lifts: { mon: { 'Dumbbell Bench Press': historySets(15, 7, 2) } } },
      '4': {
        activationId: 'act_ti2', programId: program.id, dates: { mon: '2026-01-26' },
        sessionStatus: {}, lifts: { mon: { 'Dumbbell Bench Press': [] } },
        liftMeta: { mon: {} }, runs: {}, runSessions: {}, gymStats: {}, notes: {}, gymRpe: {},
      },
    },
  };
  initEngine(() => stallState, () => DAYS);
  const stalls = buildStallList(stallState, program);
  assert.equal(stalls.length, 1);
  assert.match(stalls[0].message, /3 comparable sessions/);
  const coaching = selectCoachingAction(stallState, {
    program,
    destination: { date: '2026-01-26', day: 'mon', weekKey: '4', weekNumber: 4, activationId: 'act_ti2', programId: program.id },
    today: '2026-01-26',
    surface: 'home',
  });
  assert.equal(coaching?.kind, 'miss');
  assert.equal(coaching?.action, 'Review the sets that missed your target.');
  assert.match(coaching?.evidence || '', /3 comparable workouts/);

  // Settings registry + rendered Progression page (a focused Training leaf
  // since Settings 4.0) expose the progression controls, including the
  // recovery-aware progression opt-out.
  const keys = settingsForPage('training.progression').map((entry) => entry.key);
  assert.ok(keys.includes('progressionStrategy'));
  assert.ok(keys.includes('progressionGoal'));
  assert.ok(keys.includes('recoveryAwareProgression'));
  assert.ok(!settingsForPage('training.workout').some((entry) => entry.key === 'progressionStrategy'));
  const host = { innerHTML: '', querySelector: () => null };
  renderSettingsPage(host, 'progression', state, {
    get: (key) => state.settings?.[key] ?? ({
      progressionStrategy: 'double', progressionGoal: 'strength', progressionIncrement: 2.5,
      recoveryAwareProgression: true,
    }[key]),
    summary: (key) => ({
      progressionStrategy: 'Double', progressionGoal: 'Strength',
      recoveryAwareProgression: 'On',
    }[key] || ''),
  });
  assert.match(host.innerHTML, /Progression/);
  assert.match(host.innerHTML, /Default progression strategy/);
  assert.match(host.innerHTML, /Resistance training focus/);
  assert.match(host.innerHTML, /Recovery-aware progression/);
  assert.match(host.innerHTML, /data-setting-key="progressionStrategy"/);
  assert.match(host.innerHTML, /data-setting-key="progressionGoal"/);
  assert.match(host.innerHTML, /data-setting-key="recoveryAwareProgression"/);
});

test('an archived adaptive receipt keeps its projection and later workouts cannot rewrite it', () => {
  const lift = 'Dumbbell Bench Press';
  const program = adaptiveProgram({
    totalWeeks: 5,
    style: 'double',
    prescriptions: { mon: { [lift]: { sets: 2, reps: '8' } } },
    modifiers: Object.fromEntries([1, 2, 3, 4, 5].map((week) => [
      String(week), { sets: 2, reps: '8' },
    ])),
  });
  const set = (w, r) => SET(w, r, { tr: 8 });
  const storedWeek = (date, activationId, sets) => ({
    activationId, programId: program.id, dates: { mon: date }, sessionStatus: { mon: 'finished' },
    lifts: { mon: { [lift]: sets } }, liftMeta: { mon: {} },
  });
  const state = {
    currentWeek: '3', activeProgramId: program.id, activeActivationId: 'act_new',
    customPrograms: [program],
    settings: { weightUnit: 'kg', progressionIncrement: 2.5, progressionGoal: 'strength', equipmentProfiles: [] },
    weeks: {
      'arch:act_old:1': storedWeek('2026-01-05', 'act_old', [set(15, 8), set(15, 8)]),
      'arch:act_old:2': storedWeek('2026-01-12', 'act_old', [set(17.5, 8), set(17.5, 8)]),
      '3': storedWeek('2026-01-19', 'act_new', []),
    },
    activations: [
      { id: 'act_old', programId: program.id, startWeek: 1, status: 'archived' },
      { id: 'act_new', programId: program.id, startWeek: 1, status: 'active' },
    ],
  };
  initEngine(() => state, () => DAYS);
  const receipt = buildSessionRecap(state, 'arch:act_old:1', 'mon');
  assert.ok(receipt.lifts[0].next, 'the archived adaptive receipt still projects its next slot');
  assert.equal(receipt.lifts[0].next.summary, '17.5 kg × 8');
  assert.match(receipt.lifts[0].next.rationale, /All 2 sets reached 8 reps at 15 kg/);
  // A later workout in the same archived activation cannot move the receipt.
  state.weeks['arch:act_old:3'] = storedWeek('2026-01-19', 'act_old', [set(25, 8), set(25, 8)]);
  const again = buildSessionRecap(state, 'arch:act_old:1', 'mon');
  assert.equal(again.lifts[0].next.summary, '17.5 kg × 8');
});

test('Home repeated-miss evidence names the resolved timed/distance unit, not reps', () => {
  const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
  const coachingFor = ({ lift, targetReps, sets }) => {
    const program = {
      id: `asc_home_${lift.replace(/[^a-z]+/gi, '_')}`, name: 'Home check', totalWeeks: 5,
      progressionStyle: 'double',
      days: { mon: { title: 'Day', desc: '', runs: 'Rest', lifts: [lift] } },
      prescriptions: { mon: { [lift]: { sets: 2, reps: targetReps } } },
      weeklyVolModifiers: Object.fromEntries([1, 2, 3, 4, 5].map((week) => [
        String(week), { sets: 2, reps: targetReps, intensityLabel: 'Working Sets' },
      ])),
    };
    const makeWeek = (date, status) => ({
      activationId: 'act', programId: program.id, dates: { mon: date },
      sessionStatus: status ? { mon: status } : {},
      lifts: { mon: { [lift]: status ? sets : [] } }, liftMeta: { mon: {} },
      runs: {}, runSessions: {}, gymStats: {}, notes: {}, gymRpe: {},
    });
    const state = {
      currentWeek: '4', activeProgramId: program.id, activeActivationId: 'act',
      customPrograms: [program], weekStartedAt: '2026-01-26T09:00:00+11:00',
      activations: [{ id: 'act', programId: program.id, startWeek: 1, status: 'active', startedAt: '2026-01-05T09:00:00+11:00' }],
      settings: { weightUnit: 'kg', progressionIncrement: 2.5, progressionGoal: 'strength', equipmentProfiles: [] },
      weeks: {
        '1': makeWeek('2026-01-05', 'finished'),
        '2': makeWeek('2026-01-12', 'finished'),
        '3': makeWeek('2026-01-19', 'finished'),
        '4': makeWeek('2026-01-26', null),
      },
      loadMetrics: { atl: 0, ctl: 0 }, hybridScore: { history: [], xp: 0 },
    };
    initEngine(() => state, () => DAYS);
    return selectCoachingAction(state, {
      program,
      destination: { date: '2026-01-26', day: 'mon', weekKey: '4', weekNumber: 4, activationId: 'act', programId: program.id },
      today: '2026-01-26', surface: 'home',
    });
  };
  const timed = coachingFor({
    lift: 'Plank', targetReps: '45',
    sets: [
      { c: true, mode: 'time', sec: 30, loadMode: 'bodyweight', bw: true, r: '' },
      { c: true, mode: 'time', sec: 30, loadMode: 'bodyweight', bw: true, r: '' },
    ],
  });
  assert.equal(timed?.kind, 'miss');
  assert.match(timed.evidence, /missed 45 sec in 3 comparable workouts/);
  assert.doesNotMatch(timed.evidence, /45 reps/);
  const distance = coachingFor({
    lift: 'Farmer Carry', targetReps: '40 m',
    sets: [
      { c: true, mode: 'distance', dist: 30, w: '20', loadMode: 'weighted', r: '' },
      { c: true, mode: 'distance', dist: 30, w: '20', loadMode: 'weighted', r: '' },
    ],
  });
  assert.equal(distance?.kind, 'miss');
  assert.match(distance.evidence, /missed 40 m in 3 comparable workouts/);
  assert.doesNotMatch(distance.evidence, /40 reps/);
});

test('backup import drops invalid progression preferences and preserves valid ones', () => {
  const invalid = sanitizeImportedStateDetailed({
    settings: {
      progressionStrategy: 'loud', progressionGoal: 'speed',
      recoveryAwareProgression: 'sometimes', weightUnit: 'kg',
    },
  });
  assert.equal('progressionStrategy' in invalid.state.settings, false);
  assert.equal('progressionGoal' in invalid.state.settings, false);
  assert.equal('recoveryAwareProgression' in invalid.state.settings, false);
  assert.ok(invalid.dropped.some((entry) => entry.id === 'progressionStrategy'));
  assert.ok(invalid.dropped.some((entry) => entry.id === 'progressionGoal'));
  assert.ok(invalid.dropped.some((entry) => entry.id === 'recoveryAwareProgression'));
  const valid = sanitizeImportedStateDetailed({
    settings: {
      progressionStrategy: 'autoregulated', progressionGoal: 'hypertrophy',
      recoveryAwareProgression: false,
    },
  });
  assert.equal(valid.state.settings.progressionStrategy, 'autoregulated');
  assert.equal(valid.state.settings.progressionGoal, 'hypertrophy');
  assert.equal(valid.state.settings.recoveryAwareProgression, false);
  assert.equal(valid.dropped.length, 0);
});

test('adaptive engine routes programmed non-barbell work and leaves strict barbell and J&T/Shed owners intact', () => {
  const program = adaptiveProgram({
    totalWeeks: 4,
    style: 'autoregulated',
    prescriptions: {
      mon: {
        'Dumbbell Bench Press': { sets: 2, reps: '8', targetRirMin: 1, targetRirMax: 2 },
        'Reverse Crunch': { sets: 2, reps: '12' },
      },
    },
    modifiers: { '1': { sets: 2, reps: '8' }, '2': { sets: 2, reps: '8' }, '3': { sets: 2, reps: '8' }, '4': { sets: 2, reps: '8' } },
  });
  const state = adaptiveState({
    program,
    priorSets: [
      SET(15, 8, { rir: 3, tr: 8 }), SET(15, 8, { rir: 3, tr: 8 }),
    ],
    lift: 'Dumbbell Bench Press',
  });
  state.weeks['1'].lifts.mon['Reverse Crunch'] = [
    { c: true, w: '', r: '12', loadMode: 'bodyweight', bw: true },
    { c: true, w: '', r: '12', loadMode: 'bodyweight', bw: true },
  ];
  initEngine(() => state, () => DAYS);
  const db = computeDiagnosticForLift('2', 'mon', 'Dumbbell Bench Press', 8, {
    program, target: { sets: 2, reps: '8', targetRirMin: 1, targetRirMax: 2 }, date: '2026-01-12',
    progressionStyle: 'autoregulated',
  });
  assert.equal(db.progression.action, 'load-up');
  assert.equal(db.progression.weight, 17.5);
  assert.equal(db.progression.summary, '17.5 kg × 8');
  assert.match(db.progression.rationale, /1–2 RIR/);
  const bw = computeDiagnosticForLift('2', 'mon', 'Reverse Crunch', 12, {
    program, target: { sets: 2, reps: '12' }, date: '2026-01-12',
  });
  assert.equal(bw.progression.action, 'rep-up');
  assert.equal(bw.progression.reps, 13);
  assert.equal(bw.progression.valueLabel, '13 reps');
  assert.equal(bw.progression.weight, '');
});
