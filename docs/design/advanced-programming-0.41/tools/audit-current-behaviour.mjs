// Read-only deterministic probes of the 0.40.0 public baseline.
// Synthetic data only. No DOM, no storage and no state mutation.
// Run: node docs/design/advanced-programming-0.41/tools/audit-current-behaviour.mjs
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  evaluateAdaptiveProgression, readSetEffort, progressionReturnStage,
} from '../../../../js/workout/adaptive-progression.js';
import {
  evaluateProgressionDecision, evaluateAdaptiveLift, liftTarget, prescribeSetsForLift,
  progressionEffortReading, suggestProgression,
} from '../../../../js/engine.js';
import { setLiftTarget } from '../../../../js/programs/editor/prescriptions.js';
import { getCatalogEntry } from '../../../../js/programs/catalog.js';
import { jtLiftTarget } from '../../../../js/programs/jt-shed-model.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const outputPath = resolve(__dirname, '../evidence/current-behaviour.json');

const completed = (w, r, extra = {}) => ({ c: true, w: String(w), r: String(r), ...extra });
const weightedSet = (w, r, extra = {}) => ({ c: true, w: String(w), r: String(r), loadMode: 'weighted', ...extra });

const findings = [];
const probes = {};
const asserted = [];
function expectBaseline(label, condition, details = '') {
  assert.ok(condition, `Baseline assertion failed (${label})${details ? `: ${details}` : ''}`);
  asserted.push(label);
}

// 1. Worked bench/squat cases through the current strict barbell engine.
function ti1State({ sets, program }) {
  return {
    currentWeek: '2',
    activeProgramId: program.id,
    activeActivationId: 'audit_act',
    customPrograms: [program],
    settings: {
      weightUnit: 'kg',
      progressionIncrement: 2.5,
      progressionGoal: 'strength',
      equipmentProfiles: [{
        id: 'eqp_default',
        name: 'Commercial gym',
        equipment: { barbell: true, dumbbells: true, rack: true, bench: true },
        plateSetup: { kg: { bar: 20, plates: [25, 20, 15, 10, 5, 2.5, 1.25], counts: {} } },
        dumbbells: { kg: [10, 15, 20, 22.5, 25, 27.5, 30], lb: [] },
      }],
      activeEquipmentProfileId: 'eqp_default',
      exercisePrefs: {},
    },
    weeks: {
      '1': {
        activationId: 'audit_act', programId: program.id,
        dates: { mon: '2026-12-18' }, sessionStatus: { mon: 'finished' },
        lifts: { mon: { 'Barbell Bench Press': sets } }, liftMeta: { mon: {} },
      },
      '2': {
        activationId: 'audit_act', programId: program.id,
        dates: { mon: '2026-12-20' }, sessionStatus: { mon: 'in_progress' },
        lifts: { mon: { 'Barbell Bench Press': [] } }, liftMeta: { mon: {} },
      },
    },
  };
}
function ti1Program() {
  return {
    id: 'audit_ti1', name: 'Audit TI1', totalWeeks: 4,
    days: { mon: { title: 'Push', desc: '', runs: 'Rest', lifts: ['Barbell Bench Press'] } },
    prescriptions: { mon: { 'Barbell Bench Press': { sets: 4, reps: '5' } } },
    weeklyVolModifiers: Object.fromEntries([1, 2, 3, 4].map((week) => [String(week), { sets: 4, reps: '5' }])),
  };
}
const benchSets = [
  completed(105, 5, { tr: 5, loadMode: 'weighted' }),
  completed(105, 5, { tr: 5, loadMode: 'weighted' }),
  completed(105, 4, { tr: 5, loadMode: 'weighted' }),
  completed(105, 4, { tr: 5, loadMode: 'weighted' }),
];
const benchProgram = ti1Program();
const benchState = ti1State({ sets: benchSets, program: benchProgram });
const benchDestination = {
  weekKey: '2', day: 'mon', exerciseName: 'Barbell Bench Press',
  sets: 4, low: 5, high: 5, date: '2026-12-20', unit: 'kg', increment: 2.5,
};
const benchDecision = evaluateProgressionDecision(benchState, benchDestination, {
  occurrences: [{
    weekKey: '1', day: 'mon', date: '2026-12-18', activityId: 'strength:audit:1',
    storedExerciseNames: ['Barbell Bench Press'],
    workingSets: benchSets,
  }],
});
probes.bench_105x5_5_4_4_target_4x5 = {
  input: 'Barbell Bench Press 105 kg × 5,5,4,4 · target 4×5 · 2.5 kg step',
  action: benchDecision.action,
  weightKg: benchDecision.weight,
  reps: benchDecision.reps,
  reasonCode: benchDecision.reasonCode,
  rationale: benchDecision.reason,
};

// 2. Existing generic fallback progression for the squat example (same strict path would
//    need a squat fixture; suggestProgression is the shared public rule underneath).
const squatSuggestion = suggestProgression([
  { c: true, w: '120', r: '5' }, { c: true, w: '120', r: '3' }, { c: true, w: '120', r: '3' },
], 5, { style: 'double', increment: 2.5, unit: 'kg', show: (v) => String(v) });
probes.squat_120x5_3_3_target_3x5 = {
  input: 'Squat 120 kg × 5,3,3 · target 3×5 · 2.5 kg step',
  action: squatSuggestion.action,
  weightKg: squatSuggestion.weight,
  reps: squatSuggestion.reps,
  rationale: squatSuggestion.rationale,
  note: 'The existing pure rule holds 120 kg and raises the next minimum target by one rep to 4; it does not prescribe 5 immediately and it has no stored long-term 140 kg goal.',
};

// 3. Dumbbell cap at 30 kg (per-hand ladder, no next step).
const capResult = evaluateAdaptiveProgression({
  exerciseName: 'Dumbbell Bench Press',
  target: { sets: 3, reps: '8' },
  sets: [weightedSet(30, 8), weightedSet(30, 8), weightedSet(30, 8)],
  strategy: 'double', loadMode: 'weighted', unit: 'kg', incrementKg: 2.5,
  ladder: [10, 15, 20, 22.5, 25, 27.5, 30],
  currentDate: '2026-12-18', destinationDate: '2026-12-20',
});
probes.dumbbell_cap_30kg = {
  action: capResult.action, outcome: capResult.outcome, displayedWeight: capResult.displayedWeight,
  reason: capResult.reason,
};

const stepResult = evaluateAdaptiveProgression({
  exerciseName: 'Dumbbell Bench Press',
  target: { sets: 3, reps: '8' },
  sets: [weightedSet(25, 8), weightedSet(25, 8), weightedSet(25, 8)],
  strategy: 'double', loadMode: 'weighted', unit: 'kg', incrementKg: 2.5,
  ladder: [15, 20, 22.5, 25, 27.5, 30],
  currentDate: '2026-12-18', destinationDate: '2026-12-20',
});
const stepBlocked = evaluateAdaptiveProgression({
  exerciseName: 'Dumbbell Bench Press',
  target: { sets: 3, reps: '8' },
  sets: [weightedSet(20, 8), weightedSet(20, 8), weightedSet(20, 8)],
  strategy: 'double', loadMode: 'weighted', unit: 'kg', incrementKg: 2.5,
  ladder: [10, 15, 20, 22.5, 25],
  currentDate: '2026-12-18', destinationDate: '2026-12-20',
});
probes.dumbbell_2_5kg_increment = {
  allowed_25_to_27_5: { action: stepResult.action, displayedWeight: stepResult.displayedWeight, reps: stepResult.reps, reason: stepResult.reason },
  blocked_20_to_22_5: { action: stepBlocked.action, displayedWeight: stepBlocked.displayedWeight, reps: stepBlocked.reps, reason: stepBlocked.reason },
};

// 4. Machine stack increments and cross-machine comparability via state.
function machineState() {
  return {
    currentWeek: '2', activeProgramId: 'audit_machine', activeActivationId: 'audit_act2',
    settings: {
      weightUnit: 'kg', progressionIncrement: 2.5, progressionGoal: 'strength',
      equipmentProfiles: [
        {
          id: 'gym_a', name: 'Gym A', equipment: { machine: true, cables: true },
          machineStacks: { cable_row: { unit: 'kg', weights: [40, 45, 50, 55, 60] } },
        },
        {
          id: 'gym_b', name: 'Gym B', equipment: { machine: true, cables: true },
          machineStacks: { cable_row: { unit: 'kg', weights: [20, 25, 30, 35, 40, 45, 50] } },
        },
      ],
      activeEquipmentProfileId: 'gym_a', exercisePrefs: {},
    },
    weeks: {
      '1': {
        activationId: 'audit_act2', programId: 'audit_machine', dates: { mon: '2026-12-17' },
        sessionStatus: { mon: 'finished' },
        lifts: { mon: { 'Cable Row': [weightedSet(50, 8, { equipmentProfileId: 'gym_b' }), weightedSet(50, 8, { equipmentProfileId: 'gym_b' })] } },
        liftMeta: { mon: {} },
      },
      '2': {
        activationId: 'audit_act2', programId: 'audit_machine', dates: { mon: '2026-12-20' },
        lifts: { mon: { 'Cable Row': [] } }, liftMeta: { mon: {} },
      },
    },
  };
}
const machineProgram = {
  id: 'audit_machine', name: 'Audit Machine', totalWeeks: 4,
  days: { mon: { title: 'Pull', desc: '', runs: 'Rest', lifts: ['Cable Row'] } },
  prescriptions: { mon: { 'Cable Row': { sets: 2, reps: '8' } } },
  weeklyVolModifiers: Object.fromEntries([1, 2, 3, 4].map((week) => [String(week), { sets: 2, reps: '8' }])),
};
const machineDiag = evaluateAdaptiveLift(machineState(), {
  program: machineProgram, weekKey: '2', day: 'mon', liftName: 'Cable Row',
  target: { sets: 2, reps: '8' }, date: '2026-12-20',
});
probes.machine_cross_environment = {
  activeEnvironment: 'gym_a',
  priorSetEnvironment: 'gym_b',
  action: machineDiag.progression?.action || null,
  summary: machineDiag.progression?.summary || null,
  displayedWeight: machineDiag.progression?.weight ?? null,
  reason: machineDiag.progression?.reason || machineDiag.focusNote || null,
  note: 'Exercise history and the logger previous-values panel support equipmentProfileId filtering, but the progression evaluator does not pass it, so this recommendation compares the Gym B load while Gym A is active.',
};

// 5. Bodyweight / weighted / assisted load modes.
const bodyweight = evaluateAdaptiveProgression({
  exerciseName: 'Pull-Up', target: { sets: 3, reps: '8-10' },
  sets: [{ c: true, loadMode: 'bodyweight', bw: true, r: '10' }, { c: true, loadMode: 'bodyweight', bw: true, r: '10' }, { c: true, loadMode: 'bodyweight', bw: true, r: '10' }],
  strategy: 'double', loadMode: 'bodyweight', unit: 'kg', incrementKg: 2.5,
  currentDate: '2026-12-18', destinationDate: '2026-12-20',
});
const weighted = evaluateAdaptiveProgression({
  exerciseName: 'Weighted Pull-Up', target: { sets: 3, reps: '5' },
  sets: [weightedSet(10, 5), weightedSet(10, 5), weightedSet(10, 5)],
  strategy: 'double', loadMode: 'weighted', unit: 'kg', incrementKg: 2.5,
  ladder: [0, 2.5, 5, 7.5, 10, 12.5, 15],
  currentDate: '2026-12-18', destinationDate: '2026-12-20',
});
const assisted = evaluateAdaptiveProgression({
  exerciseName: 'Assisted Pull-Up', target: { sets: 3, reps: '8' },
  sets: [weightedSet('', 8, { loadMode: 'assisted', assistKg: 20 }), weightedSet('', 8, { loadMode: 'assisted', assistKg: 20 }), weightedSet('', 8, { loadMode: 'assisted', assistKg: 20 })],
  strategy: 'double', loadMode: 'assisted', unit: 'kg', incrementKg: 2.5,
  currentDate: '2026-12-18', destinationDate: '2026-12-20',
});
probes.bodyweight_weighted_assisted = {
  bodyweight: { action: bodyweight.action, outcome: bodyweight.outcome, reps: bodyweight.reps, reason: bodyweight.reason },
  weighted: { action: weighted.action, outcome: weighted.outcome, displayedWeight: weighted.displayedWeight, reason: weighted.reason },
  assisted: { action: assisted.action, outcome: assisted.outcome, assistKg: assisted.assistKg, displayedWeight: assisted.displayedWeight, reason: assisted.reason },
};

// 6. Drop sets are mixed-load working rows and make the session uncomparable.
const dropSet = evaluateAdaptiveProgression({
  exerciseName: 'Dumbbell Bench Press', target: { sets: 3, reps: '8' },
  sets: [weightedSet(20, 8), weightedSet(20, 8), weightedSet(20, 8), weightedSet(16, 10, { type: 'D' })],
  strategy: 'double', loadMode: 'weighted', unit: 'kg', incrementKg: 2.5,
  ladder: [10, 15, 20, 22.5, 25, 30], currentDate: '2026-12-18', destinationDate: '2026-12-20',
});
const dropWithin = evaluateAdaptiveProgression({
  exerciseName: 'Dumbbell Bench Press', target: { sets: 3, reps: '8' },
  sets: [weightedSet(20, 8), weightedSet(20, 8), weightedSet(16, 10, { type: 'D' })],
  strategy: 'double', loadMode: 'weighted', unit: 'kg', incrementKg: 2.5,
  ladder: [10, 15, 20, 22.5, 25, 30], currentDate: '2026-12-18', destinationDate: '2026-12-20',
});
probes.drop_set_interaction = {
  extra_drop_row: { action: dropSet.action, outcome: dropSet.outcome, reason: dropSet.reason },
  drop_in_prescribed_count: { action: dropWithin.action, outcome: dropWithin.outcome, reason: dropWithin.reason },
  note: 'Set type D is only excluded from supersets/rest and PR badges; the progression validators filter warm-ups only, so a drop row contributes a set and/or mixed load and suppresses the next recommendation.',
};

// 7. Per-set structure is not part of the generic prescription model.
const genericProgram = {
  id: 'audit_generic', name: 'Audit Generic', totalWeeks: 4,
  days: { mon: { title: 'Push', desc: '', runs: 'Rest', lifts: ['Barbell Bench Press'] } },
  weeklyVolModifiers: { 1: { sets: 4, reps: '5' } },
};
const savedTarget = setLiftTarget(genericProgram, 'mon', 'Barbell Bench Press', {
  sets: 4, reps: '5', tempo: '3-1-2', restSec: 120,
  setPlan: [{ role: 'top', load: { type: 'absolute', value: 110 }, reps: 5 }, { role: 'backoff', load: { type: 'percentOfTop', value: 85 }, reps: 5 }],
});
const targetView = liftTarget('', 'Barbell Bench Press', genericProgram.weeklyVolModifiers['1'], {
  program: genericProgram, week: 1, dayKey: 'mon',
});
const prescribedRows = prescribeSetsForLift({}, 'mon', 'Barbell Bench Press', '', genericProgram.weeklyVolModifiers['1'], {
  program: genericProgram, week: 1, dayKey: 'mon',
});
probes.prescription_structure = {
  savedTargetKeys: Object.keys(savedTarget || {}),
  setPlanPersisted: Object.prototype.hasOwnProperty.call(savedTarget || {}, 'setPlan'),
  liftTargetKeys: Object.keys(targetView || {}),
  materializedRowKeys: [...new Set((prescribedRows || []).flatMap((row) => Object.keys(row)))],
  note: 'Generic prescriptions keep one sets/reps pair per exercise. tempo is persisted in the target sidecar but is not copied into materialised set rows; setPlan is discarded by setLiftTarget; back-off percentages exist only in the built-in J&T model.',
};

// 8. J&T model training max is modelled but not wired to state/UI.
const jtProgram = getCatalogEntry('jt_shed_edition');
const jtT1 = jtLiftTarget(jtProgram, 1, 'mon', 'Back Squat');
const jtT2 = jtLiftTarget(jtProgram, 1, 'mon', 'Romanian Deadlift');
probes.jt_training_max = {
  t1: { label: jtT1?.label, load: jtT1?.prescription?.load, needsTrainingMax: jtT1?.prescription?.needsTrainingMax },
  t2a: { label: jtT2?.label, load: jtT2?.prescription?.load, needsTrainingMax: jtT2?.prescription?.needsTrainingMax },
  note: 'The J&T model returns needsTrainingMax=true and load=null when no training-max option is supplied; no stored training-max field or settings/program editor surface passes one.',
};

// 9. Too-short rest / intensity? Show history quality for partial and unfinished sessions.
const partial = evaluateAdaptiveProgression({
  exerciseName: 'Dumbbell Bench Press', target: { sets: 3, reps: '8' },
  sets: [weightedSet(20, 8), weightedSet(20, 8)],
  strategy: 'double', loadMode: 'weighted', unit: 'kg', incrementKg: 2.5,
  currentDate: '2026-12-18', destinationDate: '2026-12-20',
});
probes.partial_session = {
  action: partial.action, outcome: partial.outcome, reason: partial.reason,
};

// 10. Repeated misses and return threshold / effort parsing boundaries.
const missSets = [weightedSet(20, 7), weightedSet(20, 7), weightedSet(20, 7)];
const stall = evaluateAdaptiveProgression({
  exerciseName: 'Dumbbell Bench Press', target: { sets: 3, reps: '8' },
  sets: missSets,
  previous: [
    { date: '2026-12-04', status: 'finished', sets: missSets, loadModes: ['weighted', 'weighted', 'weighted'] },
    { date: '2026-11-20', status: 'finished', sets: missSets, loadModes: ['weighted', 'weighted', 'weighted'] },
  ],
  strategy: 'double', loadMode: 'weighted', unit: 'kg', incrementKg: 2.5,
  ladder: [15, 20, 22.5, 25, 30],
  currentDate: '2026-12-18', destinationDate: '2026-12-20',
});
probes.repeated_misses = {
  action: stall.action, outcome: stall.outcome, reason: stall.reason,
};

probes.return_thresholds = [12, 14, 15, 21, 41, 42].map((days) => ({
  days, stage: progressionReturnStage(days),
}));

probes.effort_reader_inconsistency = {
  imported_rir_6: {
    adaptive_readSetEffort: readSetEffort({ rir: 6 }),
    strict_engine_progressionEffortReading: progressionEffortReading({ rir: 6 }),
  },
  boundary_rir_4: {
    adaptive_readSetEffort: readSetEffort({ rir: 4 }),
    strict_engine_progressionEffortReading: progressionEffortReading({ rir: 4 }),
  },
};

// 11. Requirement scenario checks that expose current limits.
probes.long_term_goal = {
  prGoalsStored: 'state.prGoals is an exercise target-weight map used by the profile/records presentation; progression does not read it.',
  suggestionForBench: { action: benchDecision.action, weightKg: benchDecision.weight, reps: benchDecision.reps },
  note: 'No distance-to-goal, training-max management, or goal-aware intermediate step is applied by the decision.',
};


// Meaningful assertions: these are the known 0.40.0 baseline behaviours and
// reproduced defects the corrective design must preserve or fix deliberately.
// If baseline code changes unexpectedly, this audit must fail rather than
// silently recording a different product.
expectBaseline('bench fixture returns rep-up 105x5', benchDecision.action === 'rep-up' && benchDecision.weight === 105 && benchDecision.reps === 5 && benchDecision.reasonCode === 'rep-increase');
expectBaseline('squat fixture returns rep-up 120x4', squatSuggestion.action === 'rep-up' && squatSuggestion.weight === 120 && squatSuggestion.reps === 4);
expectBaseline('dumbbell cap holds at 30 kg', capResult.action === 'hold' && capResult.outcome === 'maintain-load' && capResult.displayedWeight === 30 && /No available equipment step above 30 kg/.test(capResult.reason));
expectBaseline('dumbbell 2.5 kg owned step allowed at 25->27.5', stepResult.action === 'load-up' && stepResult.displayedWeight === 27.5);
expectBaseline('dumbbell 20->22.5 blocked by legacy ratio heuristic', stepBlocked.action === 'hold' && stepBlocked.displayedWeight === 20 && /above the usual 10% guide/.test(stepBlocked.reason));
expectBaseline('cross-environment machine bug reproduced: Gym B load produces Gym A load-up', machineDiag.progression?.action === 'load-up' && machineDiag.progression?.weight === 55 && machineDiag.progression?.reasonCode === 'load-increase' || (machineDiag.progression?.action === 'load-up' && machineDiag.progression?.weight === 55));
expectBaseline('bodyweight rep-up 10->11 and weighted/assisted distinct modes', bodyweight.action === 'rep-up' && bodyweight.reps === 11 && weighted.action === 'hold' && weighted.outcome === 'equipment-step' && assisted.action === 'reduce-assistance' && assisted.assistKg === 17.5);
expectBaseline('drop rows make generic progression uncomparable (A2)', dropSet.action === 'uncomparable' && dropWithin.action === 'uncomparable');
expectBaseline('legacy target discards setPlan and does not materialise tempo (A4)', probes.prescription_structure.setPlanPersisted === false && probes.prescription_structure.savedTargetKeys.includes('tempo') && probes.prescription_structure.liftTargetKeys.includes('tempo') && probes.prescription_structure.materializedRowKeys.length === 3 && !probes.prescription_structure.materializedRowKeys.includes('tempo'));
expectBaseline('J&T training max is unwired (A3)', probes.jt_training_max.t1.load === null && probes.jt_training_max.t1.needsTrainingMax === true && probes.jt_training_max.t2a.load === null && probes.jt_training_max.t2a.needsTrainingMax === true);
expectBaseline('partial session is insufficient evidence', partial.action === 'insufficient-evidence' && partial.outcome === 'insufficient-evidence');
expectBaseline('repeated misses return review-volume', stall.action === 'review-volume' && stall.outcome === 'review-volume');
expectBaseline('return thresholds 14 normal / 15-41 ease-back / 42 restart', JSON.stringify(probes.return_thresholds) === JSON.stringify([
  { days: 12, stage: 'normal' }, { days: 14, stage: 'normal' }, { days: 15, stage: 'ease-back' },
  { days: 21, stage: 'ease-back' }, { days: 41, stage: 'ease-back' }, { days: 42, stage: 'restart' },
]));
expectBaseline('effort readers disagree on imported RIR 6 but agree on boundary RIR 4 (A7)',
  probes.effort_reader_inconsistency.imported_rir_6.adaptive_readSetEffort.invalid === true
  && probes.effort_reader_inconsistency.imported_rir_6.adaptive_readSetEffort.rated === false
  && probes.effort_reader_inconsistency.imported_rir_6.strict_engine_progressionEffortReading.rated === true
  && probes.effort_reader_inconsistency.imported_rir_6.strict_engine_progressionEffortReading.rir === 6
  && probes.effort_reader_inconsistency.boundary_rir_4.adaptive_readSetEffort.rated === true
  && probes.effort_reader_inconsistency.boundary_rir_4.strict_engine_progressionEffortReading.rated === true);
expectBaseline('long-term goal is not used by progression (A11)', probes.long_term_goal.suggestionForBench.action === 'rep-up' && probes.long_term_goal.suggestionForBench.reps === 5 && probes.long_term_goal.suggestionForBench.weightKg === 105);

const out = {
  generatedBy: 'docs/design/advanced-programming-0.41/tools/audit-current-behaviour.mjs',
  baseline: 'public/main 0.40.0 (schema v23, versionCode 1660)',
  syntheticOnly: true,
  probes,
  findings,
  assertions: { passed: asserted.length, labels: asserted },
};
mkdirSync(dirname(outputPath), { recursive: true });
writeFileSync(outputPath, `${JSON.stringify(out, null, 2)}\n`);
console.log(JSON.stringify(probes, null, 2));
