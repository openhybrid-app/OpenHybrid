import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalizeLegacyProgram, deriveLegacyProgramMirror } from '../docs/design/advanced-programming-0.41/m1/src/prescription/legacy.js';
import { resolveEffectivePrescription } from '../docs/design/advanced-programming-0.41/m1/src/prescription/resolve.js';
import {
  createPrescriptionSnapshot, validateSnapshot, getSessionSnapshot, isDeepFrozen,
} from '../docs/design/advanced-programming-0.41/m1/src/prescription/snapshot.js';
import { liftTarget, evaluateProgressionDecision, suggestProgression } from '../js/engine.js';
import { evaluateProgression } from '../docs/design/advanced-programming-0.41/m1/src/progression/evaluate.js';
import { normalizeProgramPrescriptionPlan } from '../docs/design/advanced-programming-0.41/m1/src/prescription/model.js';
import { createTrainingMaxRecord, normalizeTrainingMaxRecord } from '../docs/design/advanced-programming-0.41/m1/src/progression/training-max.js';

import { makeSet as makeSetFixture, makeOccurrence as makeOccurrenceFixture, DEST_BASE } from './m1_fixtures.mjs';
const IDS = (start = 0) => {
  let n = start;
  return (prefix) => {
    n += 1;
    // legacy adapter passes prefix pxb/pxs; raw valid format needs _<time>_<suffix>
    return `${prefix}_0_fix${n}`;
  };
};
const LEGACY_PROGRAM = () => ({
  id: 'legacy_prog', name: 'Legacy Plan', totalWeeks: 4, progressionStyle: 'double',
  days: {
    mon: { title: 'Upper', desc: '', runs: 'Rest', lifts: ['Barbell Bench Press', 'Dumbbell Row'] },
    tue: { title: 'Rest', desc: '', runs: 'Rest', lifts: [] },
    wed: { title: 'Lower', desc: '', runs: 'Rest', lifts: ['Back Squat'] },
    thu: { title: 'Rest', desc: '', runs: 'Rest', lifts: [] },
    fri: { title: 'Upper', desc: '', runs: 'Rest', lifts: ['Barbell Bench Press'] },
    sat: { title: 'Rest', desc: '', runs: 'Rest', lifts: [] },
    sun: { title: 'Rest', desc: '', runs: 'Rest', lifts: [] },
  },
  prescriptions: {
    mon: {
      'Barbell Bench Press': { sets: 4, reps: '5', tempo: '2-1-2', restSec: 180, targetRirMin: 1, targetRirMax: 2, weight: 100, notes: 'Pause on chest', alternatives: ['Dumbbell Bench Press'] },
      'Dumbbell Row': { sets: 3, reps: '8-12', restSec: 90 },
    },
    wed: { 'Back Squat': { sets: 3, reps: '5', weight: 120 } },
    fri: { 'Barbell Bench Press': { sets: 4, reps: '5-8', progressionStyle: 'rep-first' } },
  },
  weekOverrides: {
    '2': { prescriptions: { mon: { 'Barbell Bench Press': { sets: 5, reps: '4' } } } },
  },
  weeklyVolModifiers: {
    '1': { sets: 4, reps: '5', intensityLabel: 'Build' },
    '2': { sets: 4, reps: '5', intensityLabel: 'Build' },
    '3': { sets: 4, reps: '5', intensityLabel: 'Deload', deload: true },
    '4': { sets: 4, reps: '5', intensityLabel: 'Build' },
  },
});

test('legacy straight-set adapter reproduces liftTarget parity and stays read-only', () => {
  const program = LEGACY_PROGRAM();
  const before = JSON.stringify(program);
  for (const week of ['1', '2', '3']) {
    const legacy = normalizeLegacyProgram(program, { weekKey: week, idFactory: IDS() });
    assert.equal(legacy.ok, true);
    assert.equal(legacy.source, 'legacy-adapter');
    const resolved = resolveEffectivePrescription({
      program, weekKey: week, dayKey: 'mon', sessionDate: '2026-12-20', idFactory: IDS(),
    });
    assert.equal(resolved.ok, true);
    assert.equal(resolved.source, 'legacy-adapter');
    const block = resolved.blocks.find((b) => b.exerciseName === 'Barbell Bench Press');
    const expected = liftTarget(program.days.mon.desc, 'Barbell Bench Press', program.weeklyVolModifiers[week], {
      program, week, dayKey: 'mon',
    });
    assert.equal(block.sets.length, expected.sets);
    assert.equal(block.sets[0].shape, 'reps');
    assert.equal(block.sets[0].requested.reps.kind, 'fixed');
    assert.equal(block.sets[0].requested.reps.reps, Number(expected.reps));
    assert.equal(block.sets[0].requested.restSec, week === '2' ? null : 180);
    assert.equal(block.sets[0].requested.tempo, week === '2' ? null : '2-1-2');
    assert.deepEqual(block.sets[0].resolved.effort, week === '2' ? null : { rirMin: 1, rirMax: 2 });
    assert.equal(block.sets[0].resolved.restSec, week === '2' ? null : 180);
    assert.equal(block.sets[0].resolved.tempo, week === '2' ? null : '2-1-2');
    assert.equal(block.sets[0].requested.load.kind, week === '2' ? 'unspecified' : 'absolute');
    assert.equal(resolved.deloadApplied, week === '3');
    if (week === '3') {
      assert.equal(block.sets.length, 2, 'legacy deload halves 4 sets to 2');
    }
    if (week === '2') {
      assert.equal(block.sets.length, 5, 'legacy week override applies');
      assert.equal(block.sets[0].requested.reps.reps, 4);
    }
  }
  assert.equal(JSON.stringify(program), before, 'legacy read adapter does not mutate the program');
  const row = resolveEffectivePrescription({ program, weekKey: '1', dayKey: 'mon', sessionDate: '2026-12-20', idFactory: IDS() }).blocks.find((b) => b.exerciseName === 'Dumbbell Row');
  assert.equal(row.sets.length, 3);
  assert.equal(row.sets[0].requested.reps.kind, 'range');
  assert.deepEqual([row.sets[0].requested.reps.min, row.sets[0].requested.reps.max], [8, 12]);
  const fri = resolveEffectivePrescription({ program, weekKey: '1', dayKey: 'fri', sessionDate: '2026-12-20', idFactory: IDS() }).blocks[0];
  assert.equal(fri.sets[0].progression.preset, 'rep');
  assert.equal(fri.sets[0].policy.source, 'set');
  assert.equal(fri.sets[0].policy.policy.preset, 'rep');
});

test('legacy adapter notes/alternatives, time/distance and unsupported prose handling', () => {
  const program = LEGACY_PROGRAM();
  const resolved = resolveEffectivePrescription({ program, weekKey: '1', dayKey: 'mon', sessionDate: '2026-12-20', idFactory: IDS() });
  const bench = resolved.blocks.find((b) => b.exerciseName === 'Barbell Bench Press');
  assert.equal(bench.notes, 'Pause on chest');
  assert.deepEqual(bench.alternatives, ['Dumbbell Bench Press']);

  const timeProgram = {
    id: 'p_time', name: 'Timed', totalWeeks: 2,
    days: { mon: { title: 'Core', desc: '', runs: 'Rest', lifts: ['Plank'] } },
    prescriptions: { mon: { Plank: { sets: 3, reps: '45', mode: 'time', sec: 45, restSec: 60 } } },
    weeklyVolModifiers: { 1: { sets: 3, reps: '45' }, 2: { sets: 3, reps: '45' } },
  };
  const timeRes = resolveEffectivePrescription({ program: timeProgram, weekKey: '1', dayKey: 'mon', sessionDate: '2026-12-20', idFactory: IDS() });
  assert.equal(timeRes.ok, true);
  assert.equal(timeRes.blocks[0].sets[0].shape, 'time');
  assert.equal(timeRes.blocks[0].sets[0].resolved.durationSec, 45);

  const proseProgram = {
    id: 'p_prose', name: 'Prose', totalWeeks: 2,
    days: { mon: { title: 'Odd', desc: '', runs: 'Rest', lifts: ['Odd Lift'] } },
    prescriptions: { mon: { 'Odd Lift': { sets: 3, reps: 'max reps' } } },
    weeklyVolModifiers: { 1: { sets: 3, reps: 'max reps' }, 2: { sets: 3, reps: 'max reps' } },
  };
  const proseRes = resolveEffectivePrescription({ program: proseProgram, weekKey: '1', dayKey: 'mon', sessionDate: '2026-12-20', idFactory: IDS() });
  assert.equal(proseRes.ok, true);
  assert.equal(proseRes.blocks[0].sets[0].resolved.status, 'unsupported-reps');
  assert.ok(proseRes.unresolved.some((item) => item.status === 'unsupported-reps'));
});

test('legacy mirror is derived read-only and reports advanced omissions', () => {
  const program = LEGACY_PROGRAM();
  const plan = normalizeLegacyProgram(program, { weekKey: '1', idFactory: IDS() }).plan;
  const derived = deriveLegacyProgramMirror(plan);
  assert.equal(derived.ok, true);
  assert.deepEqual(derived.mirror.days.mon.lifts, ['Barbell Bench Press', 'Dumbbell Row']);
  assert.equal(derived.mirror.prescriptions.mon['Barbell Bench Press'].sets, 4);
  assert.equal(derived.mirror.prescriptions.mon['Barbell Bench Press'].tempo, '2-1-2');
  assert.equal(derived.mirror.prescriptions.mon['Barbell Bench Press'].weight, 100);
  assert.deepEqual(derived.report.omitted, []);

  // Repeated block and structured set plan cannot be represented in legacy map.
  const advanced = normalizeProgramPrescriptionPlan({
    version: 2,
    days: {
      mon: [
        { blockId: 'pxb_0_a', exerciseId: 'bench', exerciseName: 'Bench Press', sets: [{ setId: 'pxs_0_a', order: 0, class: 'top', shape: 'reps', load: { kind: 'absolute', kg: 100 }, reps: { kind: 'fixed', reps: 5 } }] },
        { blockId: 'pxb_0_b', exerciseId: 'bench', exerciseName: 'Bench Press', sets: [{ setId: 'pxs_0_b', order: 0, class: 'working', shape: 'reps', load: { kind: 'absolute', kg: 80 }, reps: { kind: 'fixed', reps: 8 } }] },
      ],
      tue: [], wed: [], thu: [], fri: [], sat: [], sun: [],
    },
  }, { idFactory: IDS() }).plan;
  const advMirror = deriveLegacyProgramMirror(advanced);
  assert.equal(advMirror.report.omitted.length, 1);
  assert.ok(advMirror.report.omitted.some((item) => item.reason === 'non-working-class'));
  assert.deepEqual(advMirror.mirror.days.mon.lifts, ['Bench Press'], 'only representable straight-set block is mirrored');
  assert.deepEqual(advanced.days.mon.map((b) => b.blockId), ['pxb_0_a', 'pxb_0_b'], 'source plan not changed');
});

const CANONICAL_PROGRAM = () => ({
  id: 'prog_plan', prescriptionPlan: {
    version: 2,
    defaultRestSec: 120,
    tempo: '2-1-2',
    effortTarget: { rirMin: 2, rirMax: 2 },
    deloadRule: { volumeReduce: 'halve', loadReduce: 'percent', loadPercent: 10 },
    progression: { preset: 'top-set-backoff' },
    days: {
      mon: [{
        blockId: 'pxb_0_bench', exerciseId: 'barbell_bench_press', exerciseName: 'Barbell Bench Press',
        notes: 'Controlled eccentric', alternatives: ['Dumbbell Bench Press'],
        effortTarget: { rirMin: 1, rirMax: 2 },
        sets: [
          { setId: 'pxs_0_top', order: 0, class: 'top', shape: 'reps', load: { kind: 'trainingMaxPercent', percent: 87.5 }, reps: { kind: 'fixed', reps: 5 }, restSec: 180, progressionRole: 'anchor' },
          { setId: 'pxs_0_bo', order: 1, class: 'backoff', shape: 'reps', load: { kind: 'percentOfSet', refSetId: 'pxs_0_top', percent: 85 }, reps: { kind: 'fixed', reps: 5 }, progressionRole: 'support' },
        ],
      }],
      tue: [], wed: [], thu: [], fri: [], sat: [], sun: [],
    },
  },
});
const TM = (overrides = {}) => createTrainingMaxRecord({
  trainingMaxId: 'tm_0_bench', exerciseId: 'barbell_bench_press', setupId: null,
  equipmentProfileId: 'gym_a', programId: null, valueKg: 120, effectiveDate: '2026-12-01',
  source: 'manual', createdAt: '2026-12-01T08:00:00.000Z', ...overrides,
}, { nowISO: '2026-12-01T08:00:00.000Z' });
const EQUIPMENT = { unit: 'kg', stepKg: 2.5, plateSetup: { bar: 20, plates: [25, 20, 15, 10, 5, 2.5, 1.25], counts: {} }, stepGuard: 'absolute' };

test('effective resolution handles training-max percentages, back-off references, inheritance and rounding', () => {
  const program = CANONICAL_PROGRAM();
  const before = JSON.stringify(program);
  const context = {
    programId: 'prog_plan', equipmentProfileId: 'gym_a', setupId: null,
    trainingMaxes: [TM()], exerciseRestSec: 90, exerciseTempo: '3-1-1', exerciseEffortTarget: { rirMin: 3, rirMax: 3 },
  };
  const resolved = resolveEffectivePrescription({
    program, weekKey: '1', dayKey: 'mon', sessionDate: '2026-12-20',
    unit: 'kg', trainingMaxes: [TM()], equipment: EQUIPMENT, context,
  });
  assert.equal(resolved.ok, true);
  assert.equal(resolved.source, 'canonical');
  const block = resolved.blocks[0];
  const top = block.sets[0];
  const backoff = block.sets[1];
  assert.equal(top.resolved.status, 'resolved');
  assert.equal(top.resolved.loadMode, 'weighted');
  assert.equal(top.requestedLoadKg, 105);
  assert.equal(top.appliedLoadKg, 105);
  assert.equal(top.trainingMaxId, 'tm_0_bench');
  assert.equal(top.resolved.effortSource, 'block');
  assert.equal(top.resolved.restSec, 180);
  assert.equal(top.resolved.tempo, '2-1-2');
  assert.equal(block.policy.source, 'program');
  assert.equal(block.policy.policy.preset, 'top-set-backoff');
  assert.equal(backoff.requestedLoadKg, 89.25);
  assert.equal(backoff.appliedLoadKg, 90, '85% of 105 = 89.25 rounded to nearest 2.5');
  assert.equal(backoff.resolved.loadMode, 'weighted');
  assert.equal(backoff.resolved.effort.rirMin, 1, 'block effort overrides plan/exercise');
  assert.equal(backoff.resolved.restSec, 120, 'plan default rest inherited');
  assert.equal(backoff.resolved.tempo, '2-1-2', 'plan tempo inherited');
  assert.equal(block.notes, 'Controlled eccentric');
  assert.deepEqual(block.alternatives, ['Dumbbell Bench Press']);
  assert.equal(JSON.stringify(program), before, 'resolution is read-only');
});

test('resolution reports missing TM/reference and honors deload volume/load rules', () => {
  const program = CANONICAL_PROGRAM();
  const noTm = resolveEffectivePrescription({
    program, weekKey: '1', dayKey: 'mon', sessionDate: '2026-12-20',
    trainingMaxes: [], equipment: EQUIPMENT, context: { programId: 'prog_plan', equipmentProfileId: 'gym_a' },
  });
  assert.equal(noTm.ok, true);
  assert.equal(noTm.blocks[0].sets[0].resolved.status, 'needs-training-max');
  assert.equal(noTm.blocks[0].sets[1].resolved.status, 'reference-unresolved');
  assert.ok(noTm.unresolved.some((u) => u.status === 'needs-training-max'));
  assert.ok(noTm.unresolved.some((u) => u.status === 'reference-unresolved'));

  const deload = resolveEffectivePrescription({
    program, weekKey: '1', dayKey: 'mon', sessionDate: '2026-12-20',
    trainingMaxes: [TM()], equipment: EQUIPMENT,
    context: { programId: 'prog_plan', equipmentProfileId: 'gym_a', isDeload: true },
  });
  assert.equal(deload.deloadApplied, true);
  assert.equal(deload.blocks[0].sets.length, 2, 'two sets are already at floor');
  // Deload load reduction applies to resolved loads: 105 * 0.9 = 94.5 -> 95 (plate)
  assert.equal(deload.blocks[0].sets[0].appliedLoadKg, 95);
  // Backoff 85% of deloaded top 94.5 = 80.325 -> 80
  assert.equal(deload.blocks[0].sets[1].appliedLoadKg, 80);
});

test('snapshots are immutable, keyed by session occurrence and independent for same-day sessions', () => {
  const program = CANONICAL_PROGRAM();
  const context = {
    programId: 'prog_plan', equipmentProfileId: 'gym_a', setupId: null,
    trainingMaxes: [TM()], exerciseRestSec: 90,
  };
  const input = {
    sessionOccurrenceId: 'ses_0_morning', scheduledOccurrenceId: 'occ_0_slot',
    programId: 'prog_plan', activationId: 'act_0_run', program,
    weekKey: '1', dayKey: 'mon', sessionDate: '2026-12-20',
    capturedAt: '2026-12-20T07:00:00.000Z', unit: 'kg',
    equipmentProfileId: 'gym_a', setupId: null,
    trainingMaxes: [TM()], equipment: EQUIPMENT, context,
  };
  const morning = createPrescriptionSnapshot(input);
  const afternoon = createPrescriptionSnapshot({
    ...input, sessionOccurrenceId: 'ses_0_evening', capturedAt: '2026-12-20T17:00:00.000Z',
  });
  assert.equal(morning.version, 1);
  assert.equal(morning.sessionOccurrenceId, 'ses_0_morning');
  assert.equal(afternoon.sessionOccurrenceId, 'ses_0_evening');
  assert.equal(morning.sessionDate, '2026-12-20');
  assert.deepEqual(morning.trainingMaxIds, ['tm_0_bench']);
  assert.equal(morning.blocks[0].sets[0].appliedLoadKg, 105);
  assert.equal(morning.blocks[0].sets[1].appliedLoadKg, 90);
  assert.equal(isDeepFrozen(morning), true);
  assert.equal(Object.isFrozen(morning.blocks[0].sets[0]), true);
  assert.throws(() => { morning.blocks[0].sets[0].appliedLoadKg = 500; }, TypeError);
  assert.throws(() => { morning.blocks.push({}); }, TypeError);
  assert.equal(validateSnapshot(morning, { sessionOccurrenceId: 'ses_0_morning' }).ok, true);
  assert.equal(validateSnapshot(morning, { sessionOccurrenceId: 'ses_0_other' }).ok, false);

  // Later program/TM edits do not alter the captured snapshot.
  const editedProgram = CANONICAL_PROGRAM();
  editedProgram.prescriptionPlan.days.mon[0].sets[0].load.percent = 80;
  const nextSnapshot = createPrescriptionSnapshot({
    ...input, program: editedProgram, trainingMaxes: [TM({ valueKg: 130, trainingMaxId: 'tm_0_new', createdAt: '2026-12-21T08:00:00.000Z', effectiveDate: '2026-12-21' })],
    sessionDate: '2026-12-21', capturedAt: '2026-12-21T08:30:00.000Z',
  });
  assert.equal(morning.blocks[0].sets[0].appliedLoadKg, 105, 'old snapshot unchanged');
  assert.equal(nextSnapshot.blocks[0].sets[0].requestedLoadKg, 104, '80% of 130 = 104');
  assert.throws(() => createPrescriptionSnapshot({ ...input, sessionOccurrenceId: 'bad' }));
  assert.throws(() => createPrescriptionSnapshot({ ...input, capturedAt: 'not-a-time' }));

  const legacyWeek = { lifts: { mon: { 'Barbell Bench Press': [] } }, sessionStatus: { mon: 'finished' } };
  assert.equal(getSessionSnapshot(legacyWeek, 'ses_0_morning').status, 'legacy-unknown');
  const newWeek = { sessions: { ses_0_morning: {} }, sessionSnapshots: { ses_0_morning: morning } };
  assert.equal(getSessionSnapshot(newWeek, 'ses_0_morning').status, 'present');
  assert.equal(getSessionSnapshot(newWeek, 'ses_0_missing').status, 'missing');
});


test('legacy straight-set progression parity with existing strict/shared rules', () => {
  const program = LEGACY_PROGRAM();
  const bench = makeSetFixture();
  // Existing engine destination (same fixture as audit) returns rep-up 105x5.
  const legacyState = {
    currentWeek: '2', activeProgramId: program.id, activeActivationId: 'act_1', customPrograms: [program],
    settings: { weightUnit: 'kg', progressionIncrement: 2.5, progressionGoal: 'strength', exercisePrefs: {} },
    weeks: {
      '1': {
        activationId: 'act_1', programId: program.id, dates: { mon: '2026-12-18' }, sessionStatus: { mon: 'finished' },
        lifts: { mon: { 'Barbell Bench Press': [5, 5, 4, 4].map((r) => ({ c: true, w: '105', r: String(r), tr: '5', loadMode: 'weighted' })) } },
        liftMeta: { mon: {} },
      },
      '2': {
        activationId: 'act_1', programId: program.id, dates: { mon: '2026-12-20' }, lifts: { mon: { 'Barbell Bench Press': [] } }, liftMeta: { mon: {} },
      },
    },
  };
  const oldDecision = evaluateProgressionDecision(legacyState, {
    weekKey: '2', day: 'mon', exerciseName: 'Barbell Bench Press',
    sets: 4, low: 5, high: 5, date: '2026-12-20', unit: 'kg', increment: 2.5,
  }, {
    occurrences: [{
      weekKey: '1', day: 'mon', date: '2026-12-18', activityId: 'strength:test:1',
      storedExerciseNames: ['Barbell Bench Press'],
      workingSets: [5, 5, 4, 4].map((r) => ({ c: true, w: '105', r: String(r), tr: '5', loadMode: 'weighted' })),
    }],
  });
  assert.equal(oldDecision.action, 'rep-up');
  assert.equal(oldDecision.weight, 105);
  assert.equal(oldDecision.reps, 5);
  const newResult = evaluateProgression({
    sessionOccurrenceId: 'ses_next', destinationDate: '2026-12-20',
    destination: {
      ...DEST_BASE, sets: [1, 2, 3, 4].map((i) => makeSetFixture({ setId: `pxs_${i}` })), policy: { preset: 'double', useGoalBuffer: false, guards: { stepGuard: 'absolute' } },
    },
    history: [{
      ...makeOccurrenceFixture({ id: 'ses_prev', date: '2026-12-18', reps: [5, 5, 4, 4], load: 105 }),
    }],
    context: {}, equipment: EQUIPMENT,
  });
  assert.equal(newResult.action, 'increase-reps');
  assert.equal(newResult.targets[0].loadKg, oldDecision.weight);
  assert.equal(newResult.targets[0].reps, oldDecision.reps);

  // Squat shared-rule parity: 120x5,3,3 target 3x5 -> next min target 4.
  const oldSquat = suggestProgression([
    { c: true, w: '120', r: '5' }, { c: true, w: '120', r: '3' }, { c: true, w: '120', r: '3' },
  ], 5, { style: 'double', increment: 2.5, unit: 'kg', show: String });
  assert.equal(oldSquat.action, 'rep-up');
  assert.equal(oldSquat.weight, 120);
  assert.equal(oldSquat.reps, 4);
  const newSquat = evaluateProgression({
    sessionOccurrenceId: 'ses_squat_next', destinationDate: '2026-12-20',
    destination: {
      ...DEST_BASE, exerciseId: 'barbell_squat', targetSignature: 'squat-3x5', conventionKey: 'weighted|standard|weighted',
      sets: [1, 2, 3].map((i) => makeSetFixture({ setId: `pxs_${i}`, exerciseId: 'barbell_squat', loadKg: 120 })),
      policy: { preset: 'double', useGoalBuffer: false, guards: { stepGuard: 'absolute' } },
    },
    history: [makeOccurrenceFixture({
      id: 'ses_squat_prev', date: '2026-12-18', reps: [5, 3, 3], load: 120,
      dest: { exerciseId: 'barbell_squat', targetSignature: 'squat-3x5', conventionKey: 'weighted|standard|weighted' },
    })],
    context: {}, equipment: EQUIPMENT,
  });
  assert.equal(newSquat.action, 'increase-reps');
  assert.equal(newSquat.targets[0].loadKg, oldSquat.weight);
  assert.equal(newSquat.targets[0].reps, oldSquat.reps);
});
