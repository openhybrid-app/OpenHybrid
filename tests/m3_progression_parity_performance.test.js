// @ts-check
// M3 — adapter golden parity, read-only production projection, intentional
// difference register, malformed/historical handling, multi-year performance
// and isolation. Synthetic fixtures only; no production writes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import {
  EQUIPMENT, destSets, evaluateInput, makeOccurrence,
} from './m1_fixtures.mjs';
import {
  buildNextSessionRecommendation, serializeRecommendation,
  validateNextSessionRecommendation,
} from '../docs/design/advanced-programming-0.41/m3/src/recommendation.js';
import {
  shadowAgainstAdaptive, shadowAgainstStrictEngine, shadowAgainstSuggest, shadowCompare,
  toLegacyDecisionShape, toAdaptiveShape, toSuggestProgressionShape,
} from '../docs/design/advanced-programming-0.41/m3/src/shadow.js';
import {
  buildStateRecommendationInputs, occurrencesFromProductionState,
} from '../docs/design/advanced-programming-0.41/m3/src/state-adapter.js';
import { buildDestinationBlocks } from '../docs/design/advanced-programming-0.41/m3/src/plan-adapter.js';
import {
  INTENTIONAL_DIFFERENCES, differencesByArea,
} from '../docs/design/advanced-programming-0.41/m3/src/differences.js';
import { buildM2Example } from '../docs/design/advanced-programming-0.41/m2/src/examples.js';
import { rehearseV24Migration } from '../docs/design/advanced-programming-0.41/m1/src/prescription/migration-rehearsal.js';
import { CURRENT_SCHEMA_VERSION } from '../js/state/migrations.js';

const clone = (value) => JSON.parse(JSON.stringify(value));

test('M3 compatibility adapters reach golden parity with production strict, suggestion and adaptive APIs', () => {
  // Strict production engine: 3x105x5 completed -> 107.5 kg load-up.
  const allHit = [1, 2, 3].map((index) => ({
    setId: `pxs_${index}`, class: 'working', reps: 5, loadKg: 105, completed: true,
  }));
  const m1Input = evaluateInput({
    sets: destSets(allHit),
    history: [makeOccurrence({ sets: allHit })],
    policy: { preset: 'double', useGoalBuffer: false },
  });
  const state = {
    currentWeek: '2', activeProgramId: 'prog_1', activeActivationId: 'act_1',
    settings: { weightUnit: 'kg', progressionIncrement: 2.5, progressionGoal: 'strength' },
    weeks: {
      '1': {
        activationId: 'act_1', programId: 'prog_1', dates: { mon: '2026-01-05' },
        sessionStatus: { mon: 'finished' },
        lifts: { mon: { 'Bench Press': allHit.map((set) => ({ w: String(set.loadKg), r: String(set.reps), tr: '5', c: true })) } },
      },
      '2': {
        activationId: 'act_1', programId: 'prog_1', dates: { mon: '2026-01-12' },
        sessionStatus: {}, lifts: { mon: { 'Bench Press': [] } },
      },
    },
  };
  const destination = {
    weekKey: '2', day: 'mon', exerciseName: 'Bench Press', sets: 3, low: 5, high: 5,
    date: '2026-01-12', style: 'double', unit: 'kg', increment: 2.5,
    programId: 'prog_1', activationId: 'act_1',
  };
  const occurrences = [{
    weekKey: '1', day: 'mon', date: '2026-01-05', activityId: 'strength:1:mon',
    programId: 'prog_1', activationId: 'act_1', storedExerciseNames: ['Bench Press'],
    workingSets: allHit.map((set) => ({ w: '105', r: '5', tr: '5', c: true })),
  }];
  const stateWeeksBefore = JSON.stringify(state.weeks);
  const strict = shadowAgainstStrictEngine(m1Input, { state, destination, options: { occurrences } }, 'strict-parity');
  assert.equal(strict.comparison.label, 'strict-parity');
  assert.equal(strict.comparison.identical, true, JSON.stringify(strict.comparison.differences));
  assert.equal(strict.compat.action, 'load-up');
  assert.equal(strict.compat.weight, 107.5);
  assert.equal(strict.compat.reps, 5);
  assert.equal(strict.legacy.action, 'load-up');
  assert.equal(strict.legacy.weight, 107.5);
  assert.equal(strict.legacy.reps, 5);
  assert.equal(JSON.stringify(state.weeks), stateWeeksBefore, 'strict shadow comparison leaves workout records unchanged');

  // suggestProgression parity for the same straight-set result.
  const suggestionSets = allHit.map((set) => ({ w: String(set.loadKg), r: String(set.reps), c: true }));
  const suggestionSetsBefore = JSON.stringify(suggestionSets);
  const suggest = shadowAgainstSuggest(m1Input, {
    sets: suggestionSets, repTarget: 5, options: { increment: 2.5, style: 'double' },
  }, 'suggest-parity');
  assert.equal(suggest.comparison.label, 'suggest-parity');
  assert.equal(suggest.comparison.identical, true, JSON.stringify(suggest.comparison.differences));
  assert.deepEqual(
    { action: suggest.legacy.action, weight: suggest.legacy.weight, reps: suggest.legacy.reps },
    { action: 'load-up', weight: 107.5, reps: 5 },
  );
  assert.equal(JSON.stringify(suggestionSets), suggestionSetsBefore, 'suggest shadow does not mutate rows');

  // Adaptive engine parity: owned 44 kg dumbbell ladder rung.
  const dbSets = destSets(Array.from({ length: 3 }, () => ({
    exerciseId: 'dumbbell_bench_press', loadKg: 40, reps: { kind: 'fixed', reps: 8 },
  })));
  const dbHistory = makeOccurrence({
    load: 40, reps: [8, 8, 8],
    dest: { exerciseId: 'dumbbell_bench_press', targetSignature: 'db-bench', conventionKey: 'weighted|standard|weighted' },
    sets: Array.from({ length: 3 }, (_, index) => ({
      setId: `pxs_${index + 1}`, class: 'working', reps: 8, loadKg: 40, completed: true, rir: 2,
    })),
  });
  const dbInput = evaluateInput({
    sets: dbSets, history: [dbHistory],
    policy: { preset: 'double', useGoalBuffer: false, guards: { stepGuard: 'absolute' } },
    destOverrides: { exerciseId: 'dumbbell_bench_press', targetSignature: 'db-bench', conventionKey: 'weighted|standard|weighted' },
    equipment: { ...EQUIPMENT, stepKg: 2.5, ladder: [20, 30, 40, 44], stepGuard: 'absolute' },
  });
  const adaptiveInput = {
    exerciseName: 'Dumbbell Bench Press', target: { sets: 3, reps: '8', targetRirMin: 1, targetRirMax: 2 },
    sets: [1, 2, 3].map(() => ({ w: '40', r: '8', c: true, rir: 2 })),
    loadMode: 'weighted', strategy: 'double', goal: 'strength', unit: 'kg', incrementKg: 2.5,
    ladder: [20, 30, 40, 44],
  };
  const adaptiveBefore = JSON.stringify(adaptiveInput);
  const adaptive = shadowAgainstAdaptive(dbInput, { input: adaptiveInput }, 'adaptive-parity');
  assert.equal(adaptive.comparison.identical, true, JSON.stringify(adaptive.comparison.differences));
  assert.equal(adaptive.recommendation.action, 'increase-weight');
  assert.equal(adaptive.recommendation.targets.find((target) => target.isAnchor).loadKg, 44);
  assert.equal(adaptive.legacy.action, 'load-up');
  assert.equal(adaptive.legacy.displayedWeight, 44);
  assert.equal(adaptive.legacy.reps, 8);
  assert.equal(JSON.stringify(adaptiveInput), adaptiveBefore, 'adaptive shadow does not mutate input');

  // Compatibility shapes preserve action vocabulary, status and recommendation id.
  const rec = buildNextSessionRecommendation(m1Input);
  assert.equal(toLegacyDecisionShape(rec).action, 'load-up');
  assert.equal(toSuggestProgressionShape(rec).action, 'load-up');
  assert.equal(toAdaptiveShape(rec).action, 'load-up');
  assert.equal(toLegacyDecisionShape(rec).recommendationId, rec.recommendationId);
  const baseline = buildNextSessionRecommendation(evaluateInput({ history: [] }));
  assert.equal(toLegacyDecisionShape(baseline).action, 'hold');
  assert.equal(baseline.status, 'needs-input');
});

test('M3 read-only state adapter projects canonical and legacy v23 rows without mutation', () => {
  // Canonical repeated-plan shape with explicit row class/identity.
  const bench = buildM2Example('bench-top-backoff');
  const benchDests = buildDestinationBlocks({
    program: bench.program, weekKey: '1', dayKey: 'mon', sessionDate: '2026-12-20',
    sessionOccurrenceId: 'ses_state_probe', trainingMaxes: bench.trainingMaxes,
    equipment: bench.equipment, context: bench.context,
  });
  const benchSets = benchDests.destinations[0].sets;
  const storedRows = benchSets.map((set) => ({
    w: String(set.loadKg), r: String(set.repsTarget.reps), c: true,
    setId: set.setId, blockId: set.blockId, class: set.class, calc: { version: 2 },
  }));
  const benchState = {
    schemaVersion: 23, currentWeek: '2',
    activeActivationId: bench.context.activationId, activeProgramId: bench.context.programId,
    trainingMaxes: bench.trainingMaxes,
    settings: {
      sex: 'male', weightUnit: 'kg', equipmentProfiles: bench.equipment ? [bench.equipment] : [],
      activeEquipmentProfileId: bench.equipment?.id ?? null,
    },
    weeks: {
      '1': {
        activationId: bench.context.activationId, programId: bench.context.programId,
        dates: { mon: '2026-12-18' }, sessionStatus: { mon: 'finished' },
        lifts: { mon: { 'Barbell Bench Press': storedRows, 'Other Exercise': [{ w: '50', r: '10', c: true }] } },
      },
      '2': {
        activationId: bench.context.activationId, programId: bench.context.programId,
        dates: { mon: '2026-12-20' }, sessionStatus: { mon: 'in_progress' },
        lifts: { mon: { 'Barbell Bench Press': storedRows } },
      },
    },
  };
  const benchBefore = JSON.stringify(benchState);
  const benchRequest = {
    program: bench.program, liftName: 'Barbell Bench Press',
    weekKey: '1', dayKey: 'mon', sessionDate: '2026-12-20',
    sessionOccurrenceId: 'ses_state_bench', trainingMaxes: bench.trainingMaxes,
    equipment: bench.equipment, context: bench.context,
  };
  const built = buildStateRecommendationInputs(benchState, benchRequest);
  assert.equal(built.ok, true);
  assert.equal(built.inputs.length, 1);
  assert.equal(built.history.length, 1, 'in-progress draft and unrelated lift are not evidence');
  assert.equal(built.history[0].source, 'production-state-read-only-projection');
  assert.deepEqual(built.history[0].sets.map((set) => [set.setId, set.blockId]), benchSets.map((set) => [set.setId, set.blockId]));
  const benchRec = buildNextSessionRecommendation(built.inputs[0]);
  assert.equal(benchRec.action, 'increase-weight');
  assert.equal(benchRec.targets.find((target) => target.class === 'top').loadKg, 107.5);
  assert.ok(benchRec.targets.filter((target) => target.class === 'backoff').every((target) => target.loadKg === 92.5));
  assert.equal(JSON.stringify(benchState), benchBefore, 'state adapter never mutates weeks or stored rows');

  const projected = occurrencesFromProductionState(benchState, {
    exerciseNames: ['Barbell Bench Press'], exerciseIds: { 'Barbell Bench Press': 'barbell_bench_press' },
  });
  assert.equal(projected.length, 1);
  assert.equal(projected[0].status, 'finished');
  const withInProgress = occurrencesFromProductionState(benchState, {
    exerciseNames: ['Barbell Bench Press'], exerciseIds: { 'Barbell Bench Press': 'barbell_bench_press' },
    includeInProgress: true,
  });
  assert.equal(withInProgress.length, 2);
  assert.equal(JSON.stringify(benchState), benchBefore);

  // Legacy straight rows without canonical identity keep positional fallback.
  const squat = buildM2Example('squat-double');
  const legacyState = {
    schemaVersion: 23, currentWeek: '2',
    activeActivationId: squat.context.activationId, activeProgramId: squat.context.programId,
    trainingMaxes: squat.trainingMaxes, settings: { sex: 'male', weightUnit: 'kg' },
    weeks: {
      '1': {
        activationId: squat.context.activationId, programId: squat.context.programId,
        dates: { mon: '2026-12-18' }, sessionStatus: { mon: 'finished' },
        lifts: { mon: { 'Barbell Back Squat': [1, 2, 3].map(() => ({ w: '120', r: '5', c: true })) } },
      },
    },
  };
  const legacyBefore = JSON.stringify(legacyState);
  const legacyBuilt = buildStateRecommendationInputs(legacyState, {
    program: squat.program, liftName: 'Barbell Back Squat',
    weekKey: '1', dayKey: 'mon', sessionDate: '2026-12-20',
    sessionOccurrenceId: 'ses_state_legacy', trainingMaxes: squat.trainingMaxes,
    equipment: squat.equipment, context: squat.context,
  });
  assert.equal(legacyBuilt.ok, true);
  assert.equal(legacyBuilt.history[0].sets.every((set) => set.setId === undefined && set.blockId === undefined), true);
  const legacyRec = buildNextSessionRecommendation(legacyBuilt.inputs[0]);
  assert.equal(legacyRec.action, 'increase-weight');
  assert.equal(legacyRec.targets.every((target) => target.loadKg === 122.5 && target.reps === 3), true);
  assert.equal(JSON.stringify(legacyState), legacyBefore);

  // The same projection is deterministic on repeat.
  const repeat = buildStateRecommendationInputs(benchState, benchRequest);
  assert.equal(
    serializeRecommendation(buildNextSessionRecommendation(repeat.inputs[0])),
    serializeRecommendation(benchRec),
  );
});

test('M3 intentional differences register is complete and shadow difference reports stay explicit', () => {
  assert.equal(INTENTIONAL_DIFFERENCES.length, 12);
  assert.deepEqual(INTENTIONAL_DIFFERENCES.map((entry) => entry.id), Array.from({ length: 12 }, (_, index) => `D-${String(index + 1).padStart(2, '0')}`));
  for (const entry of INTENTIONAL_DIFFERENCES) {
    assert.equal(typeof entry.area, 'string');
    assert.ok(entry.area.length > 0, entry.id);
    assert.ok(entry.baseline.length > 0, entry.id);
    assert.ok(entry.m3.length > 0, entry.id);
    assert.ok(Array.isArray(entry.evidence) && entry.evidence.length > 0, entry.id);
    for (const rel of entry.evidence) assert.equal(existsSync(rel), true, `${entry.id} evidence missing: ${rel}`);
  }
  assert.equal(differencesByArea(INTENTIONAL_DIFFERENCES[0].area).length > 0, true);
  const comparison = shadowCompare(
    { action: 'increase-weight', weight: 107.5, reps: 5, reasonCode: 'double/load-increase' },
    { action: 'hold', weight: 105, reps: 5 },
    'documented-difference',
  );
  assert.equal(comparison.identical, false);
  assert.deepEqual(comparison.differences.map((item) => item.field), ['action', 'weight']);
  assert.ok(comparison.differences.every((item) => item.kind === 'intentional-or-regression'));
});

test('M3 multi-year evaluation is deterministic, bounded, immutable and handles malformed/historical rows', () => {
  const history = [];
  const start = Date.UTC(2024, 0, 5);
  for (let index = 0; index < 468; index += 1) {
    const date = new Date(start + index * 2.33 * 86400000).toISOString().slice(0, 10);
    const load = 100 + Math.floor(index / 100) * 2.5;
    const reps = index % 3 === 0 ? [5, 4, 4] : index % 3 === 1 ? [5, 5, 4] : [5, 5, 5];
    history.push({
      sessionOccurrenceId: `ses_perf_${index}`, sessionDate: date,
      activationId: 'act_1', programId: 'prog_1', exerciseId: 'barbell_bench_press',
      setupId: null, equipmentProfileId: 'gym_a', targetSignature: 'bench-4x5',
      conventionKey: 'weighted|standard|weighted', daySlot: 'mon', status: 'finished', complete: true,
      sets: reps.map((value, setIndex) => ({
        setId: `pxs_${setIndex + 1}`, blockId: 'pxb_bench', class: 'working', shape: 'reps',
        reps: value, loadKg: load, completed: true,
      })),
    });
  }
  const input = evaluateInput({
    history,
    destinationDate: '2027-01-01',
    sessionOccurrenceId: 'ses_perf_next',
    sets: destSets(Array.from({ length: 3 }, () => ({
      blockId: 'pxb_bench', reps: 5, loadKg: 110,
    }))),
    policy: { preset: 'double', useGoalBuffer: false, guards: { stepGuard: 'absolute' } },
    equipment: { ...EQUIPMENT, stepGuard: 'absolute' },
  });
  const inputBefore = JSON.stringify(input);
  const t0 = performance.now();
  const first = buildNextSessionRecommendation(input);
  const firstMs = performance.now() - t0;
  const t1 = performance.now();
  const second = buildNextSessionRecommendation(input);
  const secondMs = performance.now() - t1;
  assert.ok(firstMs < 1500, `first multi-year evaluation took ${firstMs.toFixed(2)} ms`);
  assert.ok(secondMs < 1500, `second multi-year evaluation took ${secondMs.toFixed(2)} ms`);
  assert.deepEqual(first, second);
  assert.equal(validateNextSessionRecommendation(first).ok, true);
  assert.equal(serializeRecommendation(first), serializeRecommendation(second));
  assert.equal(JSON.stringify(input), inputBefore, 'multi-year input is not mutated');

  // Malformed, same-session, future and identity-less rows are excluded; valid
  // historical evidence still produces the same deterministic recommendation.
  const valid = makeOccurrence({ id: 'ses_hist_valid', date: '2026-12-18', reps: [5, 5, 5, 5], load: 105 });
  const malformedInput = evaluateInput({
    history: [
      null, { sessionOccurrenceId: 'bad' },
      { ...valid, sessionOccurrenceId: 'ses_next', sessionDate: '2026-12-18' },
      { ...valid, sessionOccurrenceId: 'ses_future', sessionDate: '2026-12-21' },
      valid,
    ],
    destinationDate: '2026-12-20', sessionOccurrenceId: 'ses_next',
  });
  const malformedBefore = JSON.stringify(malformedInput);
  const recovered = buildNextSessionRecommendation(malformedInput);
  assert.equal(recovered.action, 'increase-weight');
  assert.equal(recovered.targets.every((target) => target.isAnchor), true);
  assert.equal(validateNextSessionRecommendation(recovered).ok, true);
  assert.equal(JSON.stringify(malformedInput), malformedBefore);

  // 0.41.0 promotes the additive v24 schema and the accepted M3 runtime
  // modules into production; the isolated docs rehearsal stays non-persisting.
  assert.equal(CURRENT_SCHEMA_VERSION, 24);
  const rehearsal = rehearseV24Migration({ schemaVersion: 23, weeks: {}, customPrograms: [] });
  assert.equal(rehearsal.report.persistenceEnabled, false);
  assert.equal(rehearsal.report.toVersion, 24);
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  assert.equal(sw.includes('./js/progression/service.js'), true, 'production M3 progression service is precached');
  assert.equal(sw.includes('advanced-programming-0.41/m3'), false, 'isolated design docs remain outside production precache');
});
