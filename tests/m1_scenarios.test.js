import assert from 'node:assert/strict';
import { test } from 'node:test';
import { evaluateProgression } from '../docs/design/advanced-programming-0.41/m1/src/progression/evaluate.js';
import {
  EQUIPMENT, PLATES, DEST_BASE, destSets, evaluateInput, makeOccurrence, makeSet,
} from './m1_fixtures.mjs';
import { createTrainingMaxRecord } from '../docs/design/advanced-programming-0.41/m1/src/progression/training-max.js';
import { resolveEffectivePrescription } from '../docs/design/advanced-programming-0.41/m1/src/prescription/resolve.js';
import { normalizeProgramPrescriptionPlan } from '../docs/design/advanced-programming-0.41/m1/src/prescription/model.js';
import { overrideState, newOverrideId } from '../docs/design/advanced-programming-0.41/m1/src/prescription/identity.js';

const anchorTargets = (result) => result.targets.filter((t) => t.isAnchor);
const firstTarget = (result) => anchorTargets(result)[0] || result.targets[0];
const withPolicy = (preset, extra = {}) => ({ preset, ...extra });
const override = (target, extra = {}) => ({
  overrideId: newOverrideId({ suffix: 'ov1', timestamp: 0 }),
  sessionOccurrenceId: 'ses_next', scope: 'session', target,
  recommendationId: 'rec_ignored', original: { action: 'increase-weight', targetSummary: 'old', policySource: 'program', recommendationId: 'rec_ignored' },
  equipmentVerified: false, createdAt: '2026-12-20T08:00:00.000Z', ...extra,
});

test('S01 bench 105x5,5,4,4 target 4x5 returns increase-reps 105x5', () => {
  const result = evaluateProgression(evaluateInput());
  assert.equal(result.action, 'increase-reps');
  assert.equal(result.status, 'actionable');
  assert.equal(result.setCount, 4);
  assert.equal(anchorTargets(result).length, 4);
  for (const target of anchorTargets(result)) {
    assert.equal(target.loadKg, 105);
    assert.equal(target.reps, 5);
  }
  assert.equal(result.rule, 'double/rep-increase');
  assert.equal(result.policy.preset, 'double');
  assert.ok(result.explanation.length > 0);
  assert.equal(result.evidence.latest.sessionDate, '2026-12-18');
});

test('S01 hard effort and partial session guards', () => {
  const hardHistory = [makeOccurrence({ sets: [5, 5, 4, 4].map((r, i) => ({ setId: `pxs_${i + 1}`, class: 'working', reps: r, loadKg: 105, completed: true, rir: 0 })) })];
  const hard = evaluateProgression(evaluateInput({ history: hardHistory }));
  assert.equal(hard.action, 'maintain');
  assert.equal(hard.status, 'held');
  assert.equal(hard.adjustments.find((a) => a.type === 'hard-effort').applied, true);
  assert.equal(firstTarget(hard).loadKg, 105);
  assert.equal(firstTarget(hard).reps, 5);

  const partial = evaluateProgression(evaluateInput({ history: [makeOccurrence({ complete: false })] }));
  assert.equal(partial.action, 'maintain');
  assert.equal(partial.status, 'held');
  assert.match(partial.warnings.join(' '), /incomplete-latest/);
});

test('S02 squat 120x5,3,3 target 3x5 returns increase-reps 120x4', () => {
  const sets = destSets([{ exerciseId: 'barbell_squat', setId: 'pxs_s1' }, { exerciseId: 'barbell_squat', setId: 'pxs_s2' }, { exerciseId: 'barbell_squat', setId: 'pxs_s3' }]);
  const history = [makeOccurrence({ reps: [5, 3, 3], load: 120, dest: { exerciseId: 'barbell_squat' }, sets: [5, 3, 3].map((r, i) => ({ setId: `pxs_s${i + 1}`, class: 'working', reps: r, loadKg: 120, completed: true })) })];
  const result = evaluateProgression(evaluateInput({
    sets, history,
    destOverrides: { exerciseId: 'barbell_squat' }, policy: withPolicy('double', { useGoalBuffer: false }),
  }));
  assert.equal(result.action, 'increase-reps');
  assert.equal(anchorTargets(result).length, 3);
  for (const target of anchorTargets(result)) {
    assert.equal(target.loadKg, 120);
    assert.equal(target.reps, 4);
  }
  const linear = evaluateProgression(evaluateInput({
    sets, history, destOverrides: { exerciseId: 'barbell_squat' }, policy: withPolicy('linear'),
  }));
  assert.equal(linear.action, 'maintain');
  assert.equal(firstTarget(linear).reps, 5);
});

test('S03 dumbbell cap at 30 holds and retains requested step', () => {
  const ladder = [10, 15, 20, 22.5, 25, 27.5, 30];
  const sets = destSets([{ exerciseId: 'dumbbell_bench_press', loadMode: 'weighted', reps: { kind: 'range', min: 8, max: 12 } }, { exerciseId: 'dumbbell_bench_press', reps: { kind: 'range', min: 8, max: 12 } }, { exerciseId: 'dumbbell_bench_press', reps: { kind: 'range', min: 8, max: 12 } }]);
  const history = [makeOccurrence({
    exerciseId: 'dumbbell_bench_press', load: 30, reps: [12, 12, 12],
    dest: { exerciseId: 'dumbbell_bench_press', targetSignature: 'db-3x8-12', conventionKey: 'weighted|each|weighted' },
    sets: [0, 1, 2].map((i) => ({ setId: `pxs_${i + 1}`, class: 'working', reps: 12, loadKg: 30, completed: true, basis: 'each' })),
  })];
  const result = evaluateProgression(evaluateInput({
    sets, history,
    destOverrides: { exerciseId: 'dumbbell_bench_press', targetSignature: 'db-3x8-12', conventionKey: 'weighted|each|weighted', basis: 'each' },
    policy: withPolicy('double', { useGoalBuffer: false }),
    equipment: { ...EQUIPMENT, ladder, stepGuard: 'absolute' },
  }));
  assert.equal(result.action, 'maintain');
  assert.equal(result.status, 'held');
  assert.equal(firstTarget(result).loadKg, 30);
  assert.equal(firstTarget(result).reps, 12);
  assert.ok(result.warnings.some((w) => w.includes('equipment-equipment-cap')));
  assert.ok(result.equipment || result.targets[0].requestedLoadKg === 32.5);
  assert.equal(result.targets[0].requestedLoadKg, 32.5);
});

test('S04 dumbbell 25->27.5 allowed absolute, 20->22.5 blocked by legacy guard', () => {
  const ladder = [10, 15, 20, 22.5, 25, 27.5, 30];
  const sets = destSets([{ reps: 8, loadKg: 25 }, { reps: 8, loadKg: 25 }, { reps: 8, loadKg: 25 }]);
  const dbDest = { exerciseId: 'dumbbell_bench_press', targetSignature: 'db-3x8', conventionKey: 'weighted|standard|weighted' };
  const history = [makeOccurrence({ reps: [8, 8, 8], load: 25, dest: dbDest })];
  const destOverrides = { exerciseId: 'dumbbell_bench_press', targetSignature: 'db-3x8', conventionKey: 'weighted|standard|weighted' };
  const absolute = evaluateProgression(evaluateInput({ sets, history, destOverrides, policy: withPolicy('double', { useGoalBuffer: false }), equipment: { ...EQUIPMENT, ladder, stepGuard: 'absolute' } }));
  assert.equal(absolute.action, 'increase-weight');
  assert.equal(firstTarget(absolute).loadKg, 27.5);
  const legacyAllowed = evaluateProgression(evaluateInput({ sets, history, destOverrides, policy: withPolicy('double', { useGoalBuffer: false, guards: { stepGuard: 'legacy-ratio' } }), equipment: { ...EQUIPMENT, ladder, stepGuard: 'legacy-ratio' } }));
  assert.equal(legacyAllowed.action, 'increase-weight');
  assert.equal(firstTarget(legacyAllowed).loadKg, 27.5);

  const sets20 = destSets([{ reps: 8, loadKg: 20 }, { reps: 8, loadKg: 20 }, { reps: 8, loadKg: 20 }]);
  const hist20 = [makeOccurrence({ reps: [8, 8, 8], load: 20, dest: dbDest })];
  const blocked = evaluateProgression(evaluateInput({ sets: sets20, history: hist20, destOverrides, policy: withPolicy('double', { useGoalBuffer: false, guards: { stepGuard: 'legacy-ratio' } }), equipment: { ...EQUIPMENT, ladder, stepGuard: 'legacy-ratio' } }));
  assert.equal(blocked.action, 'maintain');
  assert.equal(firstTarget(blocked).loadKg, 20);
  assert.ok(blocked.warnings.some((w) => w.includes('equipment-step-guard')));
  const absolute20 = evaluateProgression(evaluateInput({ sets: sets20, history: hist20, destOverrides, policy: withPolicy('double', { useGoalBuffer: false, guards: { stepGuard: 'absolute' } }), equipment: { ...EQUIPMENT, ladder, stepGuard: 'absolute' } }));
  assert.equal(absolute20.action, 'increase-weight');
  assert.equal(firstTarget(absolute20).loadKg, 22.5);
});

test('S05 machine stack owned rung 50->55', () => {
  const sets = destSets([{ exerciseId: 'cable_row', reps: 10, loadKg: 50 }, { exerciseId: 'cable_row', reps: 10, loadKg: 50 }, { exerciseId: 'cable_row', reps: 10, loadKg: 50 }]);
  const history = [makeOccurrence({ load: 50, reps: [10, 10, 10], dest: { exerciseId: 'cable_row', targetSignature: 'row-3x10', conventionKey: 'weighted|standard|weighted' }, sets: [0, 1, 2].map((i) => ({ setId: `pxs_${i + 1}`, class: 'working', reps: 10, loadKg: 50, completed: true })) })];
  const result = evaluateProgression(evaluateInput({
    sets, history,
    destOverrides: { exerciseId: 'cable_row', targetSignature: 'row-3x10', conventionKey: 'weighted|standard|weighted' },
    policy: withPolicy('double', { useGoalBuffer: false }),
    equipment: { ...EQUIPMENT, ladder: [40, 45, 50, 55, 60], stepGuard: 'absolute' },
  }));
  assert.equal(result.action, 'increase-weight');
  assert.equal(firstTarget(result).loadKg, 55);
  assert.equal(result.equipment.rule, 'owned-ladder');
});

test('S06 different machines are baseline, not compared across environment', () => {
  const sets = destSets([{ exerciseId: 'cable_row', reps: 10, loadKg: 50 }]);
  const history = [makeOccurrence({ load: 50, reps: [10], dest: { exerciseId: 'cable_row', equipmentProfileId: 'gym_b', targetSignature: 'row', conventionKey: 'weighted|standard|weighted' }, sets: [{ setId: 'pxs_1', class: 'working', reps: 10, loadKg: 50, completed: true, equipmentProfileId: 'gym_b' }] })];
  const result = evaluateProgression(evaluateInput({ sets, history, destOverrides: { exerciseId: 'cable_row', equipmentProfileId: 'gym_a', targetSignature: 'row', conventionKey: 'weighted|standard|weighted' } }));
  assert.equal(result.action, 'insufficient-evidence');
  assert.equal(result.status, 'needs-input');
  assert.equal(result.rule, 'baseline');
  assert.equal(firstTarget(result).loadKg, 50);
  assert.ok(result.warnings.includes('different-environment-baseline'));
  assert.ok(result.evidence.excluded.some((e) => e.reasons.includes('environment-mismatch')));
});

test('S07 bodyweight pull-ups increase reps with zero tonnage/no fake load', () => {
  const sets = destSets(Array.from({ length: 3 }, () => ({ exerciseId: 'pull_up', loadMode: 'bodyweight', loadKg: null, reps: { kind: 'range', min: 8, max: 10 } })));
  const history = [makeOccurrence({ reps: [10, 10, 10], load: null, dest: { exerciseId: 'pull_up', targetSignature: 'pullup-3x8-10', conventionKey: 'bodyweight' }, sets: [0, 1, 2].map((i) => ({ setId: `pxs_${i + 1}`, class: 'working', reps: 10, completed: true, loadMode: 'bodyweight' })) })];
  const result = evaluateProgression(evaluateInput({
    sets, history,
    destOverrides: { exerciseId: 'pull_up', targetSignature: 'pullup-3x8-10', conventionKey: 'bodyweight', loadMode: 'bodyweight' },
    policy: withPolicy('bodyweight'), equipment: EQUIPMENT,
  }));
  assert.equal(result.action, 'increase-reps');
  assert.equal(firstTarget(result).loadKg, null);
  assert.equal(firstTarget(result).reps, 11);
  assert.equal(firstTarget(result).loadMode, 'bodyweight');
});

test('S08 weighted pull-ups total-load ratio allows 10->12.5 added kg; legacy blocks', () => {
  const sets = destSets([{ exerciseId: 'weighted_pull_up', loadMode: 'addedLoad', loadKg: 10, reps: { kind: 'fixed', reps: 5 } }]);
  const history = [makeOccurrence({ load: 10, reps: [5], dest: { exerciseId: 'weighted_pull_up', targetSignature: 'wpull-1x5', conventionKey: 'addedLoad' }, sets: [{ setId: 'pxs_1', class: 'working', reps: 5, loadKg: 10, completed: true, loadMode: 'addedLoad' }] })];
  const destOverrides = { exerciseId: 'weighted_pull_up', targetSignature: 'wpull-1x5', conventionKey: 'addedLoad', loadMode: 'addedLoad' };
  const equipment = { ...EQUIPMENT, loadMode: 'addedLoad', ladder: [0, 2.5, 5, 7.5, 10, 12.5, 15], bodyweightKg: 80, stepGuard: 'total-load-ratio' };
  const total = evaluateProgression(evaluateInput({ sets, history, destOverrides, policy: withPolicy('weighted-calisthenics', { loadRule: { stepKg: 2.5 }, guards: { stepGuard: 'total-load-ratio' } }), equipment }));
  assert.equal(total.action, 'increase-weight');
  assert.equal(firstTarget(total).loadKg, 12.5);
  const legacy = evaluateProgression(evaluateInput({ sets, history, destOverrides, policy: withPolicy('weighted-calisthenics', { guards: { stepGuard: 'legacy-ratio' } }), equipment: { ...equipment, stepGuard: 'legacy-ratio', bodyweightKg: null } }));
  assert.equal(legacy.action, 'maintain');
  assert.equal(firstTarget(legacy).loadKg, 10);
});

test('S09 assisted pull-ups reduce assistance; band order and hard hold', () => {
  const mkSets = () => destSets([{ exerciseId: 'assisted_pull_up', loadMode: 'assisted', loadKg: null, assistKg: 20, reps: { kind: 'fixed', reps: 8 } }]);
  const history = [makeOccurrence({ load: null, reps: [8], dest: { exerciseId: 'assisted_pull_up', targetSignature: 'assist-1x8', conventionKey: 'assisted' }, sets: [{ setId: 'pxs_1', class: 'working', reps: 8, assistKg: 20, completed: true, loadMode: 'assisted' }] })];
  const base = evaluateInput({ sets: mkSets(), history, destOverrides: { exerciseId: 'assisted_pull_up', targetSignature: 'assist-1x8', conventionKey: 'assisted', loadMode: 'assisted' }, policy: withPolicy('assisted', { loadRule: { stepKg: 2.5 } }) });
  const result = evaluateProgression(base);
  assert.equal(result.action, 'reduce-assistance');
  assert.equal(firstTarget(result).assistKg, 17.5);
  assert.equal(firstTarget(result).loadKg, null);

  const zeroHistory = [makeOccurrence({ load: null, reps: [8], dest: { exerciseId: 'assisted_pull_up', targetSignature: 'assist-1x8', conventionKey: 'assisted' }, sets: [{ setId: 'pxs_1', class: 'working', reps: 8, assistKg: 0, completed: true, loadMode: 'assisted' }] })];
  const zeroSets = destSets([{ exerciseId: 'assisted_pull_up', loadMode: 'assisted', loadKg: null, assistKg: 0, reps: { kind: 'fixed', reps: 8 } }]);
  const zero = evaluateProgression({ ...base, destination: { ...base.destination, sets: zeroSets }, history: zeroHistory });
  assert.equal(zero.action, 'increase-reps');
  assert.equal(firstTarget(zero).reps, 9);

  const bandSets = destSets([{ exerciseId: 'assisted_pull_up', loadMode: 'assisted', loadKg: null, band: 'H', reps: { kind: 'fixed', reps: 8 } }]);
  const bandHistory = [makeOccurrence({ load: null, reps: [8], dest: { exerciseId: 'assisted_pull_up', targetSignature: 'assist-1x8', conventionKey: 'assisted' }, sets: [{ setId: 'pxs_1', class: 'working', reps: 8, band: 'H', completed: true, loadMode: 'assisted' }] })];
  const band = evaluateProgression({ ...base, destination: { ...base.destination, sets: bandSets }, history: bandHistory, equipment: { ...EQUIPMENT, bandWeights: { L: 10, M: 20, H: 30 } } });
  assert.equal(band.action, 'reduce-assistance');
  assert.equal(firstTarget(band).band, 'M');
  assert.equal(firstTarget(band).assistKg, 20);
});

test('S10 8-12 double progression exact rep-step behavior', () => {
  const sets = destSets(Array.from({ length: 3 }, () => ({ reps: { kind: 'range', min: 8, max: 12 }, loadKg: 60 })));
  const destOverrides = { targetSignature: 'acc-3x8-12', conventionKey: 'weighted|standard|weighted' };
  const hist = (reps) => [makeOccurrence({ reps, load: 60, dest: destOverrides, sets: reps.map((r, i) => ({ setId: `pxs_${i + 1}`, class: 'working', reps: r, loadKg: 60, completed: true })) })];
  const partial = evaluateProgression(evaluateInput({ sets, history: hist([12, 11, 10]), destOverrides, policy: withPolicy('double', { useGoalBuffer: false }) }));
  assert.equal(partial.action, 'increase-reps');
  assert.equal(firstTarget(partial).reps, 11);
  const allTop = evaluateProgression(evaluateInput({ sets, history: hist([12, 12, 12]), destOverrides, policy: withPolicy('double', { useGoalBuffer: false }) }));
  assert.equal(allTop.action, 'increase-weight');
  assert.equal(firstTarget(allTop).loadKg, 62.5);
  assert.equal(firstTarget(allTop).reps, 8);
  const notAll = evaluateProgression(evaluateInput({ sets, history: hist([12, 12, 11]), destOverrides, policy: withPolicy('double', { useGoalBuffer: false }) }));
  assert.equal(notAll.action, 'increase-reps');
  assert.equal(firstTarget(notAll).reps, 12);
  const hardHistory = [makeOccurrence({ reps: [12, 12, 12], load: 60, dest: destOverrides, sets: [0, 1, 2].map((i) => ({ setId: `pxs_${i + 1}`, class: 'working', reps: 12, loadKg: 60, completed: true, rir: i >= 1 ? 0 : 2 })) })];
  const hard = evaluateProgression(evaluateInput({ sets, history: hardHistory, destOverrides, policy: withPolicy('double', { useGoalBuffer: false }) }));
  assert.equal(hard.action, 'maintain');
  assert.equal(firstTarget(hard).loadKg, 60);
});

test('S11 top set + percentage back-offs with TM, rounding and TM cycle preview', () => {
  const program = {
    id: 'prog_1', prescriptionPlan: {
      version: 2, progression: { preset: 'top-set-backoff', guards: { stepGuard: 'absolute' } },
      days: {
        mon: [{
          blockId: 'pxb_squat', exerciseId: 'barbell_squat', exerciseName: 'Back Squat',
          sets: [
            { setId: 'pxs_top', order: 0, class: 'top', shape: 'reps', load: { kind: 'trainingMaxPercent', percent: 87.5 }, reps: { kind: 'fixed', reps: 5 }, restSec: 180, progressionRole: 'anchor' },
            { setId: 'pxs_bo1', order: 1, class: 'backoff', shape: 'reps', load: { kind: 'percentOfSet', refSetId: 'pxs_top', percent: 85 }, reps: { kind: 'fixed', reps: 5 }, progressionRole: 'support' },
            { setId: 'pxs_bo2', order: 2, class: 'backoff', shape: 'reps', load: { kind: 'percentOfSet', refSetId: 'pxs_top', percent: 85 }, reps: { kind: 'fixed', reps: 5 }, progressionRole: 'support' },
            { setId: 'pxs_bo3', order: 3, class: 'backoff', shape: 'reps', load: { kind: 'percentOfSet', refSetId: 'pxs_top', percent: 85 }, reps: { kind: 'fixed', reps: 5 }, progressionRole: 'support' },
          ],
        }], tue: [], wed: [], thu: [], fri: [], sat: [], sun: [],
      },
    },
  };
  const tm = createTrainingMaxRecord({ trainingMaxId: 'tm_0_squat', exerciseId: 'barbell_squat', setupId: null, equipmentProfileId: 'gym_a', programId: null, valueKg: 120, effectiveDate: '2026-12-01', source: 'manual', createdAt: '2026-12-01T08:00:00.000Z' });
  const resolved = resolveEffectivePrescription({
    program, weekKey: '1', dayKey: 'mon', sessionDate: '2026-12-18', trainingMaxes: [tm], equipment: EQUIPMENT,
    context: { programId: 'prog_1', equipmentProfileId: 'gym_a', setupId: null },
  });
  assert.equal(resolved.ok, true);
  const sets = resolved.blocks[0].sets.map((s) => ({ ...s, loadKg: s.appliedLoadKg }));
  const history = [makeOccurrence({
    dest: { exerciseId: 'barbell_squat', targetSignature: 'squat-top-bo', conventionKey: 'weighted|standard|weighted' },
    sets: [
      { setId: 'pxs_top', class: 'top', reps: 5, loadKg: 105, completed: true, rir: 2 },
      { setId: 'pxs_bo1', class: 'backoff', reps: 5, loadKg: 90, completed: true },
      { setId: 'pxs_bo2', class: 'backoff', reps: 5, loadKg: 90, completed: true },
      { setId: 'pxs_bo3', class: 'backoff', reps: 5, loadKg: 90, completed: true },
    ],
  })];
  const input = evaluateInput({
    sets, history,
    destOverrides: { exerciseId: 'barbell_squat', targetSignature: 'squat-top-bo', conventionKey: 'weighted|standard|weighted' },
    policy: { preset: 'top-set-backoff', guards: { stepGuard: 'absolute' }, loadRule: { mode: 'trainingMaxCycle' } },
    context: { trainingMaxValueKg: 120, trainingMaxId: 'tm_0_squat' },
  });
  const result = evaluateProgression(input);
  assert.equal(result.action, 'increase-weight');
  const top = result.targets.find((t) => t.setId === 'pxs_top');
  assert.equal(top.loadKg, 107.5);
  assert.equal(top.reps, 5);
  const backoffs = result.targets.filter((t) => t.class === 'backoff');
  assert.equal(backoffs.length, 3);
  for (const target of backoffs) {
    assert.equal(target.loadKg, 92.5);
    assert.equal(target.requestedLoadKg, 91.38);
  }
  assert.equal(result.trainingMaxPreview.currentValueKg, 120);
  assert.equal(result.trainingMaxPreview.nextValueKg, 122.5);
  assert.equal(result.trainingMaxPreview.requiresApply, true);
  assert.equal(anchorTargets(result).length, 1, 'only top set is an anchor');

  // Missing TM resolves to needs-input before evaluation.
  const missing = resolveEffectivePrescription({ program, weekKey: '1', dayKey: 'mon', sessionDate: '2026-12-18', trainingMaxes: [], equipment: EQUIPMENT, context: { programId: 'prog_1', equipmentProfileId: 'gym_a' } });
  assert.equal(missing.blocks[0].sets[0].resolved.status, 'needs-training-max');
  assert.equal(missing.blocks[0].sets[1].resolved.status, 'reference-unresolved');
});


test('set structure and progression method are independent: top set + back-offs under Double progression', () => {
  const sets = destSets([
    { setId: 'pxs_top', class: 'top', load: { kind: 'absolute', kg: 105 }, repss: undefined, reps: { kind: 'fixed', reps: 5 }, progressionRole: 'anchor' },
    { setId: 'pxs_bo1', class: 'backoff', load: { kind: 'percentOfSet', refSetId: 'pxs_top', percent: 85 }, reps: { kind: 'fixed', reps: 5 }, progressionRole: 'support' },
    { setId: 'pxs_bo2', class: 'backoff', load: { kind: 'percentOfSet', refSetId: 'pxs_top', percent: 85 }, reps: { kind: 'fixed', reps: 5 }, progressionRole: 'support' },
  ]).map(({ repss, ...set }) => set);
  const history = [makeOccurrence({
    load: 105, reps: [5, 5, 5],
    sets: [
      { setId: 'pxs_top', class: 'top', reps: 5, loadKg: 105, completed: true, rir: 2 },
      { setId: 'pxs_bo1', class: 'backoff', reps: 5, loadKg: 90, completed: true },
      { setId: 'pxs_bo2', class: 'backoff', reps: 5, loadKg: 90, completed: true },
    ],
  })];
  const result = evaluateProgression(evaluateInput({
    sets, history, policy: { preset: 'double', useGoalBuffer: false, guards: { stepGuard: 'absolute' } },
    equipment: { ...EQUIPMENT, stepGuard: 'absolute' },
  }));
  assert.equal(result.action, 'increase-weight');
  assert.equal(result.policy.preset, 'double');
  assert.equal(result.targets.find((t) => t.setId === 'pxs_top').loadKg, 107.5);
  for (const id of ['pxs_bo1', 'pxs_bo2']) {
    const target = result.targets.find((t) => t.setId === id);
    assert.equal(target.loadKg, 92.5, 'dependent % of top back-off follows next top target');
    assert.equal(target.requestedLoadKg, 91.38);
    assert.equal(target.progressionEligible, false);
  }
});
test('S12 failed AMRAP holds target and grants no TM update; success steps once', () => {
  const sets = destSets([{ class: 'top', reps: { kind: 'amrap', min: 5, cap: 10 }, loadKg: 102.5 }]);
  const destOverrides = { targetSignature: 'amrap-5', conventionKey: 'weighted|standard|weighted' };
  const history = [makeOccurrence({ load: 102.5, reps: [4], dest: destOverrides, sets: [{ setId: 'pxs_1', class: 'top', reps: 4, loadKg: 102.5, completed: true, rir: 0 }] })];
  const failed = evaluateProgression(evaluateInput({ sets, history, destOverrides, policy: withPolicy('training-max') }));
  assert.equal(failed.action, 'maintain');
  assert.equal(failed.status, 'held');
  assert.equal(firstTarget(failed).loadKg, 102.5);
  assert.equal(firstTarget(failed).reps, 5);
  assert.equal(failed.rule, 'training-max/hold');
  assert.equal(failed.trainingMaxPreview, null);

  const successHistory = [makeOccurrence({ load: 102.5, reps: [7], dest: destOverrides, sets: [{ setId: 'pxs_1', class: 'top', reps: 7, loadKg: 102.5, completed: true, rir: 1 }] })];
  const success = evaluateProgression(evaluateInput({ sets, history: successHistory, destOverrides, policy: withPolicy('training-max'), context: { trainingMaxValueKg: 120 } }));
  assert.equal(success.action, 'increase-weight');
  assert.equal(firstTarget(success).loadKg, 105);
  const overCapHistory = [makeOccurrence({ load: 102.5, reps: [12], dest: destOverrides, sets: [{ setId: 'pxs_1', class: 'top', reps: 12, loadKg: 102.5, completed: true }] })];
  const overCap = evaluateProgression(evaluateInput({ sets, history: overCapHistory, destOverrides, policy: withPolicy('training-max') }));
  assert.equal(overCap.action, 'increase-weight');
  assert.equal(firstTarget(overCap).loadKg, 105, 'one step only despite over-cap reps');
});

test('S13 repeated stalls: unrated reduces volume, hard reduces weight, progress is not stall', () => {
  const sets = destSets(Array.from({ length: 3 }, () => ({ reps: { kind: 'fixed', reps: 5 }, loadKg: 100 })));
  const destOverrides = { targetSignature: 'db-3x5', conventionKey: 'weighted|standard|weighted' };
  const mk = (date, id, reps = [5, 4, 4], effort = {}) => makeOccurrence({ id, date, load: 100, reps, dest: destOverrides, sets: reps.map((r, i) => ({ setId: `pxs_${i + 1}`, class: 'working', reps: r, loadKg: 100, completed: true, ...effort })) });
  const unrated = evaluateProgression(evaluateInput({
    sets, destOverrides, policy: withPolicy('double', { useGoalBuffer: false }),
    history: [mk('2026-12-11', 'ses_3'), mk('2026-12-04', 'ses_2'), mk('2026-11-27', 'ses_1')],
    destinationDate: '2026-12-15',
  }));
  assert.equal(unrated.action, 'reduce-volume');
  assert.equal(unrated.setCount, 2);
  assert.equal(firstTarget(unrated).loadKg, 100);
  assert.equal(unrated.evidence.stall.stalled, true);
  assert.equal(unrated.evidence.stall.spanDays, 14);

  const hard = evaluateProgression(evaluateInput({
    sets, destOverrides, policy: withPolicy('double', { useGoalBuffer: false }),
    history: [mk('2026-12-11', 'ses_3', [5, 4, 4], { rir: 0 }), mk('2026-12-04', 'ses_2'), mk('2026-11-27', 'ses_1')],
    destinationDate: '2026-12-15',
  }));
  assert.equal(hard.action, 'reduce-weight');
  assert.equal(firstTarget(hard).loadKg, 97.5);
  assert.equal(hard.setCount, 3);

  const fours = (date, id) => makeOccurrence({
    id, date, load: 100, reps: [4, 4, 4], dest: destOverrides,
    sets: [0, 1, 2].map((i) => ({ setId: `pxs_${i + 1}`, class: 'working', reps: 4, loadKg: 100, completed: true })),
  });
  const improving = evaluateProgression(evaluateInput({
    sets, destOverrides, policy: withPolicy('double', { useGoalBuffer: false }),
    history: [mk('2026-12-11', 'ses_3', [5, 5, 4]), fours('2026-12-04', 'ses_2'), fours('2026-11-27', 'ses_1')],
    destinationDate: '2026-12-15',
  }));
  assert.notEqual(improving.evidence.stall?.stalled, true);
  assert.equal(improving.action, 'increase-reps');
  const oneMiss = evaluateProgression(evaluateInput({
    sets, destOverrides, policy: withPolicy('double', { useGoalBuffer: false }),
    history: [mk('2026-12-11', 'ses_1')], destinationDate: '2026-12-15',
  }));
  assert.equal(oneMiss.evidence.stall?.stalled, undefined);
  assert.equal(oneMiss.action, 'increase-reps');
});

test('S14 return staging thresholds 14/15/42 and ease-back hold', () => {
  const sets = destSets([{ loadKg: 100 }, { loadKg: 100 }, { loadKg: 100 }, { loadKg: 100 }]);
  const history = [makeOccurrence({ date: '2026-12-01', reps: [5, 5, 5, 5], load: 100 })];
  const at = (date) => evaluateProgression(evaluateInput({ sets, history, destinationDate: date }));
  assert.equal(at('2026-12-14').action, 'increase-weight', '13 days normal');
  assert.equal(at('2026-12-15').action, 'increase-weight', '14 days normal');
  const ease = at('2026-12-16');
  assert.equal(ease.action, 'resume');
  assert.equal(ease.status, 'held');
  assert.equal(firstTarget(ease).loadKg, 100);
  assert.equal(firstTarget(ease).reps, 5);
  assert.equal(ease.evidence.returnStage, 'ease-back');
  const restart = evaluateProgression(evaluateInput({ sets, history, destinationDate: '2027-01-12' }));
  assert.equal(restart.action, 'resume');
  assert.equal(restart.status, 'needs-input');
  assert.equal(firstTarget(restart).loadKg, null);
  assert.ok(restart.warnings.some((w) => w.includes('return-restart')));
});

test('S15 reduced training marker excluded; last clean date drives ease-back without medical inference', () => {
  const sets = destSets([{ loadKg: 100 }, { loadKg: 100 }, { loadKg: 100 }, { loadKg: 100 }]);
  const clean = makeOccurrence({ id: 'ses_clean', date: '2026-12-01', reps: [5, 5, 5, 5], load: 100 });
  const reduced = ['2026-12-04', '2026-12-08', '2026-12-12'].map((date, i) => makeOccurrence({
    id: `ses_red_${i}`, date, load: 60, reps: [5, 5, 5], reducedTraining: true, reason: 'illness',
    sets: [0, 1, 2].map((j) => ({ setId: `pxs_${j + 1}`, class: 'working', reps: 5, loadKg: 60, completed: true })),
  }));
  const result = evaluateProgression(evaluateInput({ sets, history: [reduced[2], reduced[1], reduced[0], clean], destinationDate: '2026-12-16' }));
  assert.equal(result.action, 'resume');
  assert.equal(result.evidence.returnStage, 'ease-back');
  assert.equal(firstTarget(result).loadKg, 100);
  assert.ok(result.evidence.excluded.some((e) => e.reasons.includes('reduced-session')));
  assert.ok(!result.explanation.join(' ').match(/diagnos|illness|injured|medical advice/i));
});

test('S16 deload held; completion resumes progression or configured same-load hold', () => {
  const sets = destSets();
  const clean = makeOccurrence({ id: 'ses_clean', date: '2026-12-08', reps: [5, 5, 5, 5], load: 100 });
  const deload = makeOccurrence({ id: 'ses_deload', date: '2026-12-15', reps: [5, 5], load: 90, deload: true, sets: [0, 1].map((i) => ({ setId: `pxs_${i + 1}`, class: 'working', reps: 5, loadKg: 90, completed: true })) });
  const cleanDeload = makeOccurrence({ id: 'ses_clean_deload', date: '2026-12-08', reps: [5, 5], load: 100, sets: [0, 1].map((i) => ({ setId: `pxs_${i + 1}`, class: 'working', reps: 5, loadKg: 100, completed: true })) });
  const during = evaluateProgression(evaluateInput({ sets: destSets([{ loadKg: 90 }, { loadKg: 90 }]), history: [deload, cleanDeload], destinationDate: '2026-12-15', context: { deload: true } }));
  assert.equal(during.action, 'deload');
  assert.equal(during.status, 'held');
  assert.equal(firstTarget(during).loadKg, 90);
  const sets100 = destSets([{ loadKg: 100 }, { loadKg: 100 }, { loadKg: 100 }, { loadKg: 100 }]);
  const after = evaluateProgression(evaluateInput({ sets: sets100, history: [deload, clean], destinationDate: '2026-12-22', context: { afterDeload: true } }));
  assert.equal(after.action, 'increase-weight');
  assert.equal(firstTarget(after).loadKg, 102.5, 'resumes from last clean evidence 100->102.5');
  const same = evaluateProgression(evaluateInput({ sets: sets100, history: [deload, clean], destinationDate: '2026-12-22', context: { afterDeload: true }, policy: withPolicy('double', { guards: { afterDeload: 'resume-same-load' } }) }));
  assert.equal(same.action, 'maintain');
  assert.equal(firstTarget(same).loadKg, 100);
});

test('S17 missed workouts do not advance or fabricate; 21-day gap eases back', () => {
  const sets = destSets([{ loadKg: 100 }, { loadKg: 100 }, { loadKg: 100 }, { loadKg: 100 }]);
  const clean = makeOccurrence({ date: '2026-12-01', reps: [5, 5, 5, 5], load: 100 });
  const skipped = makeOccurrence({ id: 'ses_skipped', date: '2026-12-08', reps: [5, 5, 5, 5], load: 100, status: 'skipped', complete: false, sets: [] });
  const result = evaluateProgression(evaluateInput({ sets, history: [skipped, clean], destinationDate: '2026-12-22' }));
  assert.equal(result.action, 'resume');
  assert.equal(result.evidence.returnStage, 'ease-back');
  assert.equal(firstTarget(result).loadKg, 100);
  assert.ok(result.evidence.excluded.some((e) => e.reasons.includes('not-performed-session')));
});

test('S18/S20 new exercise or activation is baseline; edited target mismatch new baseline', () => {
  const sets = destSets([{ exerciseId: 'dumbbell_bench_press', reps: { kind: 'range', min: 8, max: 12 } }]);
  const history = [makeOccurrence({ dest: { exerciseId: 'dumbbell_bench_press' }, sets: [{ setId: 'pxs_1', class: 'working', reps: 5, loadKg: 60, completed: true }] })];
  const replacement = evaluateProgression(evaluateInput({ sets, history, destOverrides: { exerciseId: 'dumbbell_bench_press', targetSignature: 'db-3x8-12' } }));
  assert.equal(replacement.action, 'insufficient-evidence');
  assert.equal(replacement.rule, 'baseline');

  const newActivation = evaluateProgression(evaluateInput({ sets: destSets(), history: [makeOccurrence({ activationId: 'act_other' })] }));
  assert.equal(newActivation.action, 'insufficient-evidence');
  assert.equal(newActivation.rule, 'baseline');

  const mismatch = evaluateProgression(evaluateInput({ history: [makeOccurrence({ targetSignature: 'old-3x8' })] }));
  assert.equal(mismatch.action, 'insufficient-evidence');
  assert.ok(mismatch.evidence.excluded.some((e) => e.reasons.includes('target-mismatch')));
});

test('S19 adapted session excluded, never used for increase; older clean evidence applies', () => {
  const sets = destSets();
  const clean = makeOccurrence({ id: 'ses_clean', date: '2026-12-10', reps: [5, 5, 5, 5], load: 100 });
  const adapted = makeOccurrence({ id: 'ses_adapted', date: '2026-12-15', reps: [5, 5, 5], load: 100, adapted: true });
  const withPrior = evaluateProgression(evaluateInput({ sets, history: [adapted, clean], destinationDate: '2026-12-17' }));
  assert.equal(withPrior.action, 'increase-weight');
  assert.equal(firstTarget(withPrior).loadKg, 102.5);
  assert.ok(withPrior.evidence.excluded.some((e) => e.reasons.includes('adapted-session')));
  const noPrior = evaluateProgression(evaluateInput({ sets, history: [adapted], destinationDate: '2026-12-17' }));
  assert.equal(noPrior.action, 'insufficient-evidence');
});

test('S21 alternating gyms use environment-scoped evidence independently', () => {
  const sets = destSets();
  const home = makeOccurrence({ id: 'ses_home', date: '2026-12-05', load: 80, reps: [5, 5, 5, 5], dest: { equipmentProfileId: 'home' } });
  const commercial = makeOccurrence({ id: 'ses_comm', date: '2026-12-09', load: 100, reps: [5, 5, 5, 5], dest: { equipmentProfileId: 'commercial' } });
  const homeEquipment = { unit: 'kg', stepKg: 2.5, plateSetup: { bar: 20, plates: [20, 10, 5, 2.5, 1.25], counts: {} }, stepGuard: 'absolute' };
  const atHome = evaluateProgression(evaluateInput({
    sets: destSets([{ loadKg: 80 }, { loadKg: 80 }, { loadKg: 80 }, { loadKg: 80 }]),
    history: [commercial, home], destOverrides: { equipmentProfileId: 'home' }, equipment: homeEquipment, destinationDate: '2026-12-12',
  }));
  assert.equal(atHome.action, 'increase-weight');
  assert.equal(firstTarget(atHome).loadKg, 82.5);
  const atCommercial = evaluateProgression(evaluateInput({
    sets: destSets(), history: [home, commercial], destOverrides: { equipmentProfileId: 'commercial' }, destinationDate: '2026-12-12',
  }));
  assert.equal(atCommercial.action, 'increase-weight');
  assert.equal(firstTarget(atCommercial).loadKg, 102.5);
});

test('S22 recovery hold converts increase to maintain, override remains explicit', () => {
  const sets = destSets([{ loadKg: 100 }, { loadKg: 100 }, { loadKg: 100 }, { loadKg: 100 }]);
  const history = [makeOccurrence({ date: '2026-12-15', load: 100, reps: [5, 5, 5, 5], sets: [0, 1, 2, 3].map((i) => ({ setId: `pxs_${i + 1}`, class: 'working', reps: 5, loadKg: 100, completed: true, rir: 2 })) })];
  for (const signal of ['watch', 'high']) {
    const held = evaluateProgression(evaluateInput({ sets, history, destinationDate: '2026-12-19', context: { recoverySignal: signal } }));
    assert.equal(held.action, 'maintain');
    assert.equal(held.status, 'held');
    assert.equal(firstTarget(held).loadKg, 100);
    assert.equal(firstTarget(held).reps, 5);
    assert.equal(held.adjustments.find((a) => a.type === 'recovery-hold').applied, true);
    assert.equal(held.policy.preset, 'double');
    const overridden = evaluateProgression(evaluateInput({
      sets, history, destinationDate: '2026-12-19',
      context: { recoverySignal: signal, override: override({ weightKg: 102.5, reps: 5 }) },
    }));
    assert.equal(overridden.action, 'manual-selection');
    assert.equal(firstTarget(overridden).loadKg, 102.5);
    assert.equal(overridden.original.action, 'maintain');
    assert.equal(overridden.original.targets[0].loadKg, 100);
    assert.equal(overridden.override.equipmentVerified, true);
    assert.equal(overridden.override.originalAction, 'maintain');
  }
  const normal = evaluateProgression(evaluateInput({ sets, history, destinationDate: '2026-12-19' }));
  assert.equal(normal.action, 'increase-weight');
  assert.equal(firstTarget(normal).loadKg, 102.5);
  const optOut = evaluateProgression(evaluateInput({ sets, history, destinationDate: '2026-12-19', context: { recoverySignal: 'high' }, policy: withPolicy('double', { guards: { respectRecoveryCaution: false } }) }));
  assert.equal(optOut.action, 'increase-weight');
});

test('S23 recipe configurations: triple, hypertrophy, percentage block, time/distance, Greyskull reset', () => {
  // Triple at 4x12, maxSets 5 -> add set.
  const tripleSets = destSets(Array.from({ length: 4 }, () => ({ reps: { kind: 'range', min: 8, max: 12 }, loadKg: 60 })));
  const tripleHistory = [makeOccurrence({ reps: [12, 12, 12, 12], load: 60, dest: { targetSignature: 'acc-4x8-12', conventionKey: 'weighted|standard|weighted' }, sets: [0, 1, 2, 3].map((i) => ({ setId: `pxs_${i + 1}`, class: 'working', reps: 12, loadKg: 60, completed: true })) })];
  const triple = evaluateProgression(evaluateInput({
    sets: tripleSets, history: tripleHistory,
    destOverrides: { targetSignature: 'acc-4x8-12', conventionKey: 'weighted|standard|weighted' },
    policy: withPolicy('triple', { volumeRule: { mode: 'addSet', everyNSuccesses: 1, maxSets: 5, baseSets: 3 } }),
  }));
  assert.equal(triple.action, 'add-set');
  assert.equal(triple.setCount, 5);
  assert.equal(firstTarget(triple).loadKg, 60);
  assert.equal(firstTarget(triple).reps, 12);
  // At max sets -> load up and reset to base sets.
  const maxSets = destSets(Array.from({ length: 5 }, () => ({ reps: { kind: 'range', min: 8, max: 12 }, loadKg: 60 })));
  const maxHist = [makeOccurrence({ reps: [12, 12, 12, 12, 12], load: 60, dest: { targetSignature: 'acc-5x8-12', conventionKey: 'weighted|standard|weighted' }, sets: [0, 1, 2, 3, 4].map((i) => ({ setId: `pxs_${i + 1}`, class: 'working', reps: 12, loadKg: 60, completed: true })) })];
  const atMax = evaluateProgression(evaluateInput({
    sets: maxSets, history: maxHist, destOverrides: { targetSignature: 'acc-5x8-12', conventionKey: 'weighted|standard|weighted' },
    policy: withPolicy('triple', { volumeRule: { mode: 'addSet', everyNSuccesses: 1, maxSets: 5, baseSets: 3 } }),
  }));
  assert.equal(atMax.action, 'increase-weight');
  assert.equal(firstTarget(atMax).loadKg, 62.5);
  assert.equal(firstTarget(atMax).reps, 8);
  assert.equal(atMax.setCount, 3);

  // Time and distance increment formulas.
  const timeSets = destSets(Array.from({ length: 3 }, () => ({ class: 'working', shape: 'time', durationSec: 45, reps: null, loadMode: 'bodyweight', loadKg: null })));
  const timeHist = [makeOccurrence({ targetSignature: 'time-3x45', conventionKey: 'time', dest: { targetSignature: 'time-3x45', conventionKey: 'time' }, sets: [0, 1, 2].map((i) => ({ setId: `pxs_${i + 1}`, class: 'working', durationSec: 45, completed: true, loadMode: 'bodyweight' })) })];
  const time = evaluateProgression(evaluateInput({ sets: timeSets, history: timeHist, destOverrides: { targetSignature: 'time-3x45', conventionKey: 'time' }, policy: withPolicy('time') }));
  assert.equal(time.action, 'increase-duration');
  assert.equal(firstTarget(time).durationSec, 50);
  const distanceSets = destSets(Array.from({ length: 3 }, () => ({ class: 'working', shape: 'distance', distanceM: 40, reps: null, loadMode: 'bodyweight', loadKg: null })));
  const distanceHist = [makeOccurrence({ targetSignature: 'distance-3x40', conventionKey: 'distance', dest: { targetSignature: 'distance-3x40', conventionKey: 'distance' }, sets: [0, 1, 2].map((i) => ({ setId: `pxs_${i + 1}`, class: 'working', distanceM: 40, completed: true, loadMode: 'bodyweight' })) })];
  const distance = evaluateProgression(evaluateInput({ sets: distanceSets, history: distanceHist, destOverrides: { targetSignature: 'distance-3x40', conventionKey: 'distance' }, policy: withPolicy('distance') }));
  assert.equal(distance.action, 'increase-distance');
  assert.equal(firstTarget(distance).distanceM, 42);

  // Greyskull-style linear miss reset preview to 90 kg.
  const resetSets = destSets([{ loadKg: 100, reps: { kind: 'fixed', reps: 5 } }]);
  const resetHistory = [
    makeOccurrence({ id: 'ses_r2', date: '2026-12-11', load: 100, reps: [4], dest: { targetSignature: 'lin-1x5' }, sets: [{ setId: 'pxs_1', class: 'working', reps: 4, loadKg: 100, completed: true }] }),
    makeOccurrence({ id: 'ses_r1', date: '2026-12-08', load: 100, reps: [4], dest: { targetSignature: 'lin-1x5' }, sets: [{ setId: 'pxs_1', class: 'working', reps: 4, loadKg: 100, completed: true }] }),
  ];
  const reset = evaluateProgression(evaluateInput({
    sets: resetSets, history: resetHistory, destOverrides: { targetSignature: 'lin-1x5', conventionKey: 'weighted|standard|weighted' },
    policy: withPolicy('linear', { loadRule: { resetAfterMisses: 2, resetPercent: 10 } }),
  }));
  assert.equal(reset.action, 'reduce-weight');
  assert.equal(firstTarget(reset).loadKg, 90);

  // Percentage strength block targets resolve via dated TM with nearest rounding.
  const program = {
    id: 'prog_pct', prescriptionPlan: { version: 2, days: { mon: [{ blockId: 'pxb_0_squat', exerciseId: 'barbell_squat', exerciseName: 'Back Squat', sets: [{ setId: 'pxs_0_s', order: 0, class: 'top', shape: 'reps', load: { kind: 'trainingMaxPercent', percent: 80 }, reps: { kind: 'fixed', reps: 4 } }] }], tue: [], wed: [], thu: [], fri: [], sat: [], sun: [] } },
  };
  const tm = createTrainingMaxRecord({ trainingMaxId: 'tm_0_140', exerciseId: 'barbell_squat', setupId: null, equipmentProfileId: 'gym_a', programId: null, valueKg: 140, effectiveDate: '2026-12-01', source: 'manual', createdAt: '2026-12-01T08:00:00.000Z' });
  const pct = resolveEffectivePrescription({ program, weekKey: '1', dayKey: 'mon', sessionDate: '2026-12-20', trainingMaxes: [tm], equipment: EQUIPMENT, context: { programId: 'prog_pct', equipmentProfileId: 'gym_a' } });
  assert.equal(pct.blocks[0].sets[0].requestedLoadKg, 112);
  assert.equal(pct.blocks[0].sets[0].appliedLoadKg, 112.5);
});

test('override stage: scope mismatch/expiry/invalid and feasibility warning preserve original', () => {
  const input = evaluateInput();
  const base = evaluateProgression(input);
  assert.equal(base.action, 'increase-reps');
  const valid = override({ weightKg: 110, reps: 5 });
  const applied = evaluateProgression(evaluateInput({ context: { override: valid } }));
  assert.equal(applied.action, 'manual-selection');
  assert.equal(firstTarget(applied).loadKg, 110);
  assert.equal(firstTarget(applied).reps, 5);
  assert.equal(applied.original.action, 'increase-reps');
  assert.equal(applied.original.warnings.length, base.warnings.length);
  assert.equal(applied.override.equipmentVerified, true);
  assert.match(applied.explanation.join(' '), /Your override/);

  const infeasible = override({ weightKg: 104, reps: 5 });
  const unverified = evaluateProgression(evaluateInput({ context: { override: infeasible } }));
  assert.equal(unverified.action, 'manual-selection');
  assert.equal(firstTarget(unverified).loadKg, 104);
  assert.equal(unverified.override.equipmentVerified, false);
  assert.equal(unverified.equipmentVerified, false);
  assert.ok(unverified.warnings.some((w) => w.includes('manual-target-not-equipment-verified')));
  assert.equal(unverified.original.action, 'increase-reps');

  const wrongSession = override({ weightKg: 110 }, { sessionOccurrenceId: 'ses_other' });
  const ignored = evaluateProgression(evaluateInput({ context: { override: wrongSession } }));
  assert.equal(ignored.action, 'increase-reps');
  assert.ok(ignored.warnings.some((w) => w.includes('invalid-override-ignored:session-mismatch')));
  const expired = override({ weightKg: 110 }, { expiresAt: '2026-12-20T00:00:00.000Z' });
  const ignoredExpired = evaluateProgression(evaluateInput({ context: { override: expired } }));
  assert.equal(ignoredExpired.action, 'increase-reps');
  assert.ok(ignoredExpired.warnings.some((w) => w.includes('invalid-override-ignored:expired')));
  const badTarget = override({ reps: 0 });
  const ignoredBad = evaluateProgression(evaluateInput({ context: { override: badTarget } }));
  assert.equal(ignoredBad.action, 'increase-reps');
  assert.ok(ignoredBad.warnings.some((w) => w.includes('invalid-override-ignored:invalid-reps')));
  const ended = evaluateProgression(evaluateInput({ context: { override: override({ reps: 6 }), sessionEnded: true } }));
  assert.equal(ended.action, 'increase-reps');
});
