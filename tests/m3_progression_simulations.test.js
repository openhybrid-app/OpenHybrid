// @ts-check
// M3 — deterministic multi-week progression simulations and realistic scenarios.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EQUIPMENT, destSets, evaluateInput, makeOccurrence, makeSet,
} from './m1_fixtures.mjs';
import {
  buildNextSessionRecommendation, validateNextSessionRecommendation,
} from '../docs/design/advanced-programming-0.41/m3/src/recommendation.js';
import {
  simulateProgression, performedOccurrenceFromRecommendation, recommendationTraceSummary,
} from '../docs/design/advanced-programming-0.41/m3/src/simulation.js';
import {
  buildDestinationBlocks, buildRecommendationInputs,
} from '../docs/design/advanced-programming-0.41/m3/src/plan-adapter.js';
import { buildM2Example } from '../docs/design/advanced-programming-0.41/m2/src/examples.js';
import { createTrainingMaxRecord } from '../docs/design/advanced-programming-0.41/m1/src/progression/training-max.js';

function inputForSets(sets, history = [], policy = { preset: 'double' }, extra = {}) {
  return evaluateInput({ sets, history, policy, destOverrides: extra.destOverrides || {}, context: extra.context || {}, equipment: extra.equipment || EQUIPMENT });
}

function rangeInput(history, policy = { preset: 'double', useGoalBuffer: false }) {
  const sets = destSets(Array.from({ length: 3 }, () => ({ reps: { kind: 'range', min: 8, max: 12 }, loadKg: 60 })));
  const destOverrides = { targetSignature: 'acc-3x8-12', conventionKey: 'weighted|standard|weighted' };
  return {
    sets, destOverrides,
    input: evaluateInput({ sets, history, policy, destOverrides }),
  };
}

test('multi-week successful double progression advances load then rebuilds reps, deterministically', () => {
  const initialSets = [0, 1, 2].map((i) => ({ setId: `pxs_${i + 1}`, class: 'working', reps: 12, loadKg: 60, completed: true }));
  const initial = makeOccurrence({
    id: 'ses_seed', date: '2026-12-18', reps: [12, 12, 12], load: 60,
    dest: { targetSignature: 'acc-3x8-12', conventionKey: 'weighted|standard|weighted' }, sets: initialSets,
  });
  const { input, sets, destOverrides } = rangeInput([initial]);
  const steps = [
    { date: '2026-12-20' },
    { date: '2026-12-27' },
    { date: '2027-01-03' },
    { date: '2027-01-10' },
    { date: '2027-01-17' },
    { date: '2027-01-24' },
  ];
  const sim = simulateProgression({ input, steps });
  assert.equal(sim.ok, true);
  const summary = recommendationTraceSummary(sim);
  assert.deepEqual(summary.map((s) => s.action), [
    'increase-weight', 'increase-reps', 'increase-reps', 'increase-reps', 'increase-reps', 'increase-weight',
  ]);
  assert.deepEqual(summary.map((s) => s.loadKg), [62.5, 62.5, 62.5, 62.5, 62.5, 65]);
  assert.deepEqual(summary.map((s) => s.reps), [8, 9, 10, 11, 12, 8]);
  assert.equal(new Set(sim.trace.map((entry) => entry.recommendation.recommendationId)).size, 6, 'recommendation IDs differ by date/evidence');
  const again = simulateProgression({ input, steps });
  assert.deepEqual(again, sim, 'simulation deterministic');
  assert.equal(JSON.stringify(input.destination.sets), JSON.stringify(sets), 'simulation never mutates input destination');
  assert.ok(sim.trace.every((entry) => validateNextSessionRecommendation(entry.recommendation).ok));
});

test('multi-week missed repetitions trigger repeated-stall volume or weight reduction with guard precedence', () => {
  const missSets = [5, 4, 4, 4].map((r, i) => ({ setId: `pxs_${i + 1}`, class: 'working', reps: r, loadKg: 105, completed: true }));
  const seed = makeOccurrence({ id: 'ses_miss_seed', date: '2026-11-27', reps: [5, 4, 4, 4], load: 105, sets: missSets });
  const input = evaluateInput({ history: [seed] });
  const sim = simulateProgression({
    input,
    steps: [
      { date: '2026-12-04', perform: { repsDelta: -1 } },
      { date: '2026-12-11', perform: { repsDelta: -1 } },
      { date: '2026-12-18', perform: false },
    ],
  });
  assert.equal(sim.ok, true);
  const summaries = recommendationTraceSummary(sim);
  assert.equal(summaries[0].action, 'increase-reps');
  assert.equal(summaries[1].action, 'increase-reps');
  assert.equal(summaries[2].action, 'reduce-volume', 'three comparable misses over >=14 days -> review volume');
  assert.equal(summaries[2].setCount, 3);
  assert.ok(sim.trace[2].recommendation.warnings.includes('repeated-stall:reduce-volume'));

  // Hard/failure on the repeated-stall path reduces load one feasible step.
  const hardSets = [5, 4, 4, 4].map((r, i) => ({ setId: `pxs_${i + 1}`, class: 'working', reps: r, loadKg: 105, completed: true, rir: 0 }));
  const hard = buildNextSessionRecommendation(evaluateInput({
    history: [
      makeOccurrence({ id: 'ses_h1', date: '2026-12-04', reps: [5, 4, 4, 4], load: 105 }),
      makeOccurrence({ id: 'ses_h2', date: '2026-12-11', reps: [5, 4, 4, 4], load: 105 }),
      makeOccurrence({ id: 'ses_h3', date: '2026-12-18', reps: [5, 4, 4, 4], load: 105, sets: hardSets }),
    ],
  }));
  assert.equal(hard.action, 'reduce-weight');
  assert.equal(hard.targets.find((t) => t.isAnchor).loadKg, 102.5);
  assert.equal(hard.adjustments.find((a) => a.type === 'repeated-stall').applied, true);
});

test('multi-week deload and deload-resume rules preserve targets and prevent double reduction', () => {
  const example = buildM2Example('bench-top-backoff');
  const request = (monthDate, extraContext = {}) => ({
    program: example.program, weekKey: '1', dayKey: 'mon', sessionDate: monthDate,
    trainingMaxes: example.trainingMaxes, equipment: example.equipment,
    context: { ...example.context, ...extraContext }, weekKeyValue: '1',
  });
  const normalBuilt = buildRecommendationInputs({
    ...request('2026-12-18'),
    sessionOccurrenceId: 'ses_norm_1',
  }, []);
  const normalRec = buildNextSessionRecommendation(normalBuilt.inputs[0]);
  assert.equal(normalRec.status, 'needs-input', 'baseline before any completed evidence');
  const baselineOcc = performedOccurrenceFromRecommendation(normalRec, {
    sessionOccurrenceId: 'ses_norm_1', sessionDate: '2026-12-18', activationId: example.context?.activationId ?? normalBuilt.inputs[0].destination.activationId,
    programId: example.program.id, exerciseId: normalBuilt.inputs[0].destination.exerciseId,
    setupId: normalBuilt.inputs[0].destination.setupId, equipmentProfileId: normalBuilt.inputs[0].destination.equipmentProfileId,
    targetSignature: normalBuilt.inputs[0].destination.targetSignature, conventionKey: normalBuilt.inputs[0].destination.conventionKey,
    daySlot: 'mon', status: 'finished', complete: true,
  });
  const afterNormalBuilt = buildRecommendationInputs({ ...request('2026-12-20'), sessionOccurrenceId: 'ses_norm_2' }, [baselineOcc]);
  const progressed = buildNextSessionRecommendation(afterNormalBuilt.inputs[0]);
  assert.equal(progressed.action, 'increase-weight');

  const deloadProgram = {
    ...example.program,
    prescriptionPlan: {
      ...example.program.prescriptionPlan,
      deloadRule: { ...example.program.prescriptionPlan.deloadRule, volumeReduce: 'halve', loadReduce: 'percent', loadPercent: 10 },
    },
  };
  const deloadBuilt = buildRecommendationInputs({
    program: deloadProgram, weekKey: '1', dayKey: 'mon', sessionDate: '2026-12-22',
    trainingMaxes: example.trainingMaxes, equipment: example.equipment,
    context: { ...example.context, deload: true }, sessionOccurrenceId: 'ses_deload_1',
  }, [baselineOcc]);
  assert.equal(deloadBuilt.built.resolution.deloadApplied, true);
  const deloadRec = buildNextSessionRecommendation(deloadBuilt.inputs[0]);
  assert.equal(deloadRec.action, 'deload');
  assert.equal(deloadRec.status, 'held');
  assert.equal(deloadRec.targets.length, 2, 'deload halved four sets to two');
  assert.ok(deloadRec.targets.every((target) => target.loadKg != null && target.loadKg < (target.class === 'top' ? 105 : 90)));

  // Record the completed deload session; seven days later normal progression resumes.
  const deloadOcc = performedOccurrenceFromRecommendation(deloadRec, {
    sessionOccurrenceId: 'ses_deload_1', sessionDate: '2026-12-22',
    activationId: deloadBuilt.inputs[0].destination.activationId,
    programId: deloadBuilt.inputs[0].destination.programId,
    exerciseId: deloadBuilt.inputs[0].destination.exerciseId,
    setupId: deloadBuilt.inputs[0].destination.setupId,
    equipmentProfileId: deloadBuilt.inputs[0].destination.equipmentProfileId,
    targetSignature: deloadBuilt.inputs[0].destination.targetSignature,
    conventionKey: deloadBuilt.inputs[0].destination.conventionKey,
    daySlot: 'mon', status: 'finished', complete: true, deload: true,
  });
  assert.ok(deloadOcc && deloadOcc.sets.length === 2);
  // Resume-same-load after deload holds the next normal target.
  const afterDeloadBuilt = buildRecommendationInputs({
    program: {
      ...deloadProgram,
      prescriptionPlan: {
        ...deloadProgram.prescriptionPlan,
        progression: { ...deloadProgram.prescriptionPlan.progression, guards: { stepGuard: 'absolute', afterDeload: 'resume-same-load' } },
      },
    },
    weekKey: '1', dayKey: 'mon', sessionDate: '2026-12-24', trainingMaxes: example.trainingMaxes,
    equipment: example.equipment,
    context: { ...example.context, afterDeload: true }, sessionOccurrenceId: 'ses_after_deload',
  }, [baselineOcc, deloadOcc]);
  const resumeHold = buildNextSessionRecommendation(afterDeloadBuilt.inputs[0]);
  assert.equal(resumeHold.action, 'maintain');
  assert.equal(resumeHold.rule, 'after-deload/resume-same-load');
});

test('multi-week recovery, time-away ease-back/restart, alternating gyms, substitutions and setup changes', () => {
  const initialSets = [0, 1, 2, 3].map((i) => ({ setId: `pxs_${i + 1}`, class: 'working', reps: 5, loadKg: 105, completed: true }));
  const allHit = makeOccurrence({ id: 'ses_clean', date: '2026-12-18', sets: initialSets });
  const base = evaluateInput({ history: [allHit] });

  // Recovery warning holds an automatic increase across a multi-week step.
  const recovery = simulateProgression({
    input: base,
    steps: [
      { date: '2026-12-20', context: { recoverySignal: 'high' }, perform: false },
      { date: '2026-12-27', context: { recoverySignal: 'watch' }, perform: false },
    ],
  });
  assert.equal(recovery.trace[0].recommendation.action, 'maintain');
  assert.equal(recovery.trace[0].recommendation.adjustments.find((a) => a.type === 'recovery-hold').applied, true);
  assert.equal(recovery.trace[1].recommendation.action, 'maintain');

  // Return thresholds: 15-41 ease-back; >=42 restart requires chosen starting load.
  const oldHistory = makeOccurrence({ id: 'ses_old', date: '2026-12-01', sets: initialSets });
  const oldBase = evaluateInput({ history: [oldHistory] });
  const returnSim = simulateProgression({
    input: oldBase,
    steps: [
      { date: '2026-12-20', perform: false }, // 19 days -> ease-back
      { date: '2027-01-15', context: { lastCleanTrainingDate: '2026-12-01' }, perform: false }, // 45 days -> restart
    ],
  });
  assert.equal(returnSim.trace[0].recommendation.action, 'resume');
  assert.equal(returnSim.trace[0].recommendation.status, 'held');
  assert.equal(returnSim.trace[0].recommendation.evidence.returnStage, 'ease-back');
  assert.equal(returnSim.trace[1].recommendation.action, 'resume');
  assert.equal(returnSim.trace[1].recommendation.status, 'needs-input');
  assert.equal(returnSim.trace[1].recommendation.evidence.returnStage, 'restart');
  assert.equal(returnSim.trace[1].recommendation.targets.find((t) => t.isAnchor).loadKg, null);

  // Alternating gyms: gym B evidence does not compare to gym A; after baseline at A, A progresses.
  const gymB = makeOccurrence({ id: 'ses_gymb', date: '2026-12-18', sets: initialSets, dest: { equipmentProfileId: 'gym_b', targetSignature: 'gymbench', conventionKey: 'weighted|standard|weighted' } });
  const gymBase = evaluateInput({ history: [gymB], destOverrides: { equipmentProfileId: 'gym_a', targetSignature: 'gymbench', conventionKey: 'weighted|standard|weighted' } });
  const gymSim = simulateProgression({
    input: gymBase,
    steps: [
      { date: '2026-12-20', perform: { status: 'finished', complete: true } },
      { date: '2026-12-27', perform: false },
    ],
  });
  assert.equal(gymSim.trace[0].recommendation.action, 'insufficient-evidence');
  assert.equal(gymSim.trace[0].recommendation.rule, 'baseline');
  assert.ok(gymSim.trace[0].recommendation.warnings.includes('different-environment-baseline'));
  assert.equal(gymSim.trace[1].recommendation.action, 'increase-weight');

  // Substitution: different exerciseId history is a baseline, not transferred evidence.
  const substitute = makeOccurrence({ id: 'ses_sub', date: '2026-12-18', sets: initialSets, dest: { exerciseId: 'dumbbell_bench_press', targetSignature: 'bench', conventionKey: 'weighted|standard|weighted' } });
  const subBase = evaluateInput({ history: [substitute], destOverrides: { exerciseId: 'barbell_bench_press', targetSignature: 'bench', conventionKey: 'weighted|standard|weighted' } });
  const subRec = buildNextSessionRecommendation(subBase);
  assert.equal(subRec.action, 'insufficient-evidence');
  assert.equal(subRec.rule, 'baseline');

  // Setup change: same exercise/gym but different setupId is a baseline.
  const setupA = makeOccurrence({ id: 'ses_setup_a', date: '2026-12-18', sets: initialSets, dest: { setupId: 'setup_a', targetSignature: 'bench', conventionKey: 'weighted|standard|weighted' } });
  const setupRec = buildNextSessionRecommendation(evaluateInput({
    history: [setupA],
    destOverrides: { setupId: 'setup_b', targetSignature: 'bench', conventionKey: 'weighted|standard|weighted' },
  }));
  assert.equal(setupRec.action, 'insufficient-evidence');
  assert.ok(setupRec.warnings.includes('different-setup-baseline'));
});

test('multi-week training-max updates, repeated exercise blocks, mixed loads, AMRAP/failure and bodyweight modes', () => {
  // Repeated blocks keep distinct identities and independent evidence.
  const repeated = buildM2Example('repeated-bench');
  const built = buildDestinationBlocks({
    program: repeated.program, weekKey: '1', dayKey: 'mon', sessionDate: '2026-12-20',
    sessionOccurrenceId: 'ses_repeat_m3', trainingMaxes: repeated.trainingMaxes,
    equipment: repeated.equipment, context: repeated.context,
  });
  assert.equal(built.ok, true);
  assert.equal(built.destinations.length, 2);
  assert.notEqual(built.destinations[0].blockId, built.destinations[1].blockId);
  assert.equal(built.destinations[0].sets.every((set) => set.blockId === built.destinations[0].blockId), true);
  assert.equal(built.destinations[1].sets.every((set) => set.blockId === built.destinations[1].blockId), true);
  assert.notEqual(built.destinations[0].sets[0].setId, built.destinations[1].sets[0].setId);
  const inputBlock1 = buildRecommendationInputs({
    program: repeated.program, weekKey: '1', dayKey: 'mon', sessionDate: '2026-12-20',
    sessionOccurrenceId: 'ses_rep_b1', trainingMaxes: repeated.trainingMaxes,
    equipment: repeated.equipment, context: repeated.context,
  }, []).inputs[0];
  const rec1 = buildNextSessionRecommendation(inputBlock1);
  const occ1 = performedOccurrenceFromRecommendation(rec1, {
    sessionOccurrenceId: 'ses_rep_prev', sessionDate: '2026-12-18',
    activationId: inputBlock1.destination.activationId, programId: inputBlock1.destination.programId,
    exerciseId: inputBlock1.destination.exerciseId, setupId: inputBlock1.destination.setupId,
    equipmentProfileId: inputBlock1.destination.equipmentProfileId,
    targetSignature: inputBlock1.destination.targetSignature, conventionKey: inputBlock1.destination.conventionKey,
    daySlot: 'mon', status: 'finished', complete: true,
  });
  // Block 2 with block 1 evidence only is still baseline (no positional merge).
  const block2Inputs = buildRecommendationInputs({
    program: repeated.program, weekKey: '1', dayKey: 'mon', sessionDate: '2026-12-20',
    sessionOccurrenceId: 'ses_rep_b2', trainingMaxes: repeated.trainingMaxes,
    equipment: repeated.equipment, context: repeated.context,
  }, [occ1]);
  const block2 = block2Inputs.inputs[1];
  const rec2 = buildNextSessionRecommendation(block2);
  assert.equal(rec2.action, 'insufficient-evidence');

  // Mixed loads in a completed session fail closed rather than guessing.
  const mixedSets = [
    { setId: 'pxs_1', class: 'working', reps: 5, loadKg: 105, completed: true },
    { setId: 'pxs_2', class: 'working', reps: 5, loadKg: 100, completed: true },
    { setId: 'pxs_3', class: 'working', reps: 5, loadKg: 105, completed: true },
    { setId: 'pxs_4', class: 'working', reps: 5, loadKg: 105, completed: true },
  ];
  const mixed = buildNextSessionRecommendation(evaluateInput({
    history: [makeOccurrence({ id: 'ses_mixed', date: '2026-12-18', sets: mixedSets })],
  }));
  assert.equal(mixed.status, 'held');
  assert.ok(mixed.warnings.some((w) => /uncomparable-loads|anchor-evidence|mixed/i.test(w)));

  // AMRAP below minimum holds; failure is hard and never turns into load increase.
  const amrapSets = destSets([{ class: 'amrap', reps: { kind: 'amrap', min: 5, cap: 10 }, loadKg: 100 }]);
  const amrapHist = makeOccurrence({ id: 'ses_amrap', date: '2026-12-18', dest: { targetSignature: 'amrap' }, sets: [{ setId: 'pxs_1', class: 'amrap', reps: 4, loadKg: 100, completed: true }] });
  const amrap = buildNextSessionRecommendation(evaluateInput({
    sets: amrapSets, history: [amrapHist], policy: { preset: 'training-max' },
    destOverrides: { targetSignature: 'amrap' },
  }));
  assert.equal(amrap.action, 'maintain');
  assert.equal(amrap.status, 'held');
  const failureHist = makeOccurrence({ id: 'ses_fail', date: '2026-12-18', dest: { targetSignature: 'amrap' }, sets: [{ setId: 'pxs_1', class: 'amrap', reps: 5, loadKg: 100, completed: true, rir: 0, failure: true }] });
  const failure = buildNextSessionRecommendation(evaluateInput({
    sets: amrapSets, history: [failureHist], policy: { preset: 'double' },
    destOverrides: { targetSignature: 'amrap' },
  }));
  assert.equal(failure.action, 'maintain');
  assert.equal(failure.status, 'held');

  // Bodyweight and assisted multi-week remain zero-external-tonnage / honest modes.
  const pullSets = destSets(Array.from({ length: 3 }, () => ({ exerciseId: 'pull_up', loadMode: 'bodyweight', loadKg: null, reps: { kind: 'range', min: 8, max: 10 } })));
  const pullHist = makeOccurrence({
    id: 'ses_pull_seed', date: '2026-12-18',
    dest: { exerciseId: 'pull_up', targetSignature: 'pullup', conventionKey: 'bodyweight' },
    sets: [1, 2, 3].map((i) => ({ setId: `pxs_${i}`, class: 'working', reps: 10, completed: true, loadMode: 'bodyweight' })),
  });
  const pullInput = evaluateInput({
    sets: pullSets, history: [pullHist], policy: { preset: 'bodyweight' },
    destOverrides: { exerciseId: 'pull_up', targetSignature: 'pullup', conventionKey: 'bodyweight', loadMode: 'bodyweight' },
  });
  const bodySim = simulateProgression({ input: pullInput, steps: [{ date: '2026-12-20' }, { date: '2026-12-27' }] });
  assert.deepEqual(recommendationTraceSummary(bodySim).map((s) => s.action), ['increase-reps', 'increase-reps']);
  assert.deepEqual(recommendationTraceSummary(bodySim).map((s) => s.reps), [11, 12]);
  assert.ok(bodySim.trace.every((entry) => entry.recommendation.targets.every((target) => target.loadKg == null)));
});

test('top sets with dependent percentage back-offs recalculate targets from the next/held top target', () => {
  const example = buildM2Example('bench-top-backoff');
  const request = (date, sessionOccurrenceId) => ({
    program: example.program, weekKey: '1', dayKey: 'mon', sessionDate: date,
    sessionOccurrenceId, trainingMaxes: example.trainingMaxes,
    equipment: example.equipment, context: example.context,
  });
  const baseInputs = buildRecommendationInputs(request('2026-12-20', 'ses_top_base'), []);
  const baseRec = buildNextSessionRecommendation(baseInputs.inputs[0]);
  const baselineOcc = performedOccurrenceFromRecommendation(baseRec, {
    sessionOccurrenceId: 'ses_top_prev', sessionDate: '2026-12-18',
    activationId: baseInputs.inputs[0].destination.activationId,
    programId: baseInputs.inputs[0].destination.programId,
    exerciseId: baseInputs.inputs[0].destination.exerciseId,
    setupId: baseInputs.inputs[0].destination.setupId,
    equipmentProfileId: baseInputs.inputs[0].destination.equipmentProfileId,
    targetSignature: baseInputs.inputs[0].destination.targetSignature,
    conventionKey: baseInputs.inputs[0].destination.conventionKey, daySlot: 'mon',
    status: 'finished', complete: true,
  });
  const nextInput = buildRecommendationInputs(request('2026-12-20', 'ses_top_next'), [baselineOcc]).inputs[0];
  const next = buildNextSessionRecommendation(nextInput);
  assert.equal(next.action, 'increase-weight');
  const top = next.targets.find((t) => t.class === 'top');
  const backoffs = next.targets.filter((t) => t.class === 'backoff');
  assert.equal(top.loadKg, 107.5);
  assert.ok(backoffs.every((t) => t.loadKg === 92.5), '85% of 107.5 rounded to 92.5');
  // Missed top set with non-hard effort holds top load and recomputes backoffs from held 105.
  const missOcc = {
    ...baselineOcc,
    sessionOccurrenceId: 'ses_top_miss',
    sets: baselineOcc.sets.map((set, i) => ({ ...set, reps: i === 0 ? 4 : 5 })),
  };
  const holdInput = buildRecommendationInputs(request('2026-12-20', 'ses_top_hold'), [missOcc]).inputs[0];
  const hold = buildNextSessionRecommendation(holdInput);
  assert.equal(hold.action, 'increase-reps');
  const heldTop = hold.targets.find((t) => t.class === 'top');
  assert.equal(heldTop.loadKg, 105);
  assert.ok(hold.targets.filter((t) => t.class === 'backoff').every((t) => t.loadKg === 90));
});

test('multi-year weekly simulation remains deterministic, valid and bounded', () => {
  const initialSets = [0, 1, 2].map((i) => ({ setId: `pxs_${i + 1}`, class: 'working', reps: 12, loadKg: 60, completed: true }));
  const initial = makeOccurrence({
    id: 'ses_multiyear_seed', date: '2026-12-18', reps: [12, 12, 12], load: 60,
    dest: { targetSignature: 'acc-3x8-12', conventionKey: 'weighted|standard|weighted' }, sets: initialSets,
  });
  const { input } = rangeInput([initial]);
  const start = Date.UTC(2026, 11, 20);
  const steps = Array.from({ length: 104 }, (_, index) => ({
    date: new Date(start + index * 7 * 86400000).toISOString().slice(0, 10),
  }));
  const t0 = performance.now();
  const sim = simulateProgression({ input, steps });
  const elapsed = performance.now() - t0;
  assert.equal(sim.ok, true);
  assert.equal(sim.trace.length, 104);
  assert.equal(sim.history.length, 105);
  assert.ok(elapsed < 6000, `two-year weekly simulation took ${elapsed.toFixed(2)} ms`);
  assert.equal(sim.trace.every((entry) => validateNextSessionRecommendation(entry.recommendation).ok), true);
  assert.deepEqual(
    recommendationTraceSummary(sim).map((entry) => entry.action),
    Array.from({ length: 104 }, (_, index) => (index % 5 === 0 ? 'increase-weight' : 'increase-reps')),
  );
  const loads = new Set(sim.trace.map((entry) => entry.recommendation.targets[0].loadKg));
  assert.ok(loads.size >= 20, `expected multi-year load progression, got ${loads.size} loads`);
  const again = simulateProgression({ input, steps });
  assert.deepEqual(again.finalRecommendation, sim.finalRecommendation);
  assert.deepEqual(recommendationTraceSummary(again), recommendationTraceSummary(sim));
  assert.equal(again.history.length, 105);
});
