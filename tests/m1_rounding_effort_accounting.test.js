import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  normalizeEquipmentContext, resolveLoadIncrease, resolveLoadDecrease, resolveLoadNearest,
  verifyLoadFeasible, snapDisplayToStep, reduceBandAssistance, applyLoadReduction,
} from '../docs/design/advanced-programming-0.41/m1/src/progression/rounding.js';
import {
  normalizeEffortReading, normalizeEffortTarget, evaluateEffort, normalizeEffortRir, normalizeEffortRpe,
} from '../docs/design/advanced-programming-0.41/m1/src/progression/effort.js';
import {
  accountPerformedSet, accountPerformedSets, accountLegacyPerformedSet,
} from '../docs/design/advanced-programming-0.41/m1/src/progression/set-accounting.js';
import { toCanonicalWeight } from '../js/metrics/weight-unit.js';

const KG_PLATES = { bar: 20, plates: [25, 20, 15, 10, 5, 2.5, 1.25], counts: {} };
const DB_LADDER = [10, 15, 20, 22.5, 25, 27.5, 30];

test('plate/ladder/step rounding, requested vs applied and tie-lower', () => {
  const plates = normalizeEquipmentContext({ unit: 'kg', stepKg: 2.5, plateSetup: KG_PLATES, stepGuard: 'absolute' });
  const inc = resolveLoadIncrease(105, plates);
  assert.equal(inc.ok, true);
  assert.equal(inc.appliedKg, 107.5);
  assert.equal(inc.rule, 'plate');
  assert.equal(inc.equipmentVerified, true);

  const nearest1 = resolveLoadNearest(89.25, plates);
  assert.equal(nearest1.appliedKg, 90);
  const nearest2 = resolveLoadNearest(91.375, plates);
  assert.equal(nearest2.appliedKg, 92.5);
  const tie = resolveLoadNearest(91.25, plates);
  assert.equal(tie.appliedKg, 90, 'exact midpoint chooses lower');
  assert.equal(tie.tiedLower, true);

  const stepTie = resolveLoadNearest(91.25, { unit: 'kg', stepKg: 2.5 });
  assert.equal(stepTie.appliedKg, 90);
  assert.equal(snapDisplayToStep(91.25, 2.5), 90);

  const dec = resolveLoadDecrease(100, plates);
  assert.equal(dec.ok, true);
  assert.equal(dec.appliedKg, 97.5);

  const ladder = normalizeEquipmentContext({ unit: 'kg', stepKg: 2.5, ladder: DB_LADDER, stepGuard: 'absolute' });
  assert.equal(resolveLoadIncrease(25, ladder).appliedKg, 27.5);
  const cap = resolveLoadIncrease(30, ladder);
  assert.equal(cap.ok, false);
  assert.equal(cap.blockedReason, 'equipment-cap');
  assert.equal(cap.appliedKg, 30);
  assert.equal(cap.requestedKg, 32.5);
  const ladderTie = resolveLoadNearest(26.25, { ...ladder, ladder: [25, 27.5] });
  assert.equal(ladderTie.appliedKg, 25);
  assert.equal(ladderTie.tiedLower, true);

  const underBar = resolveLoadNearest(15, plates);
  assert.equal(underBar.ok, false);
  assert.equal(underBar.blockedReason, 'below-bar');
  const noStep = resolveLoadIncrease(100, { unit: 'kg', stepKg: 5, plateSetup: { bar: 20, plates: [10], counts: {} } });
  assert.equal(noStep.ok, false);
  assert.equal(noStep.blockedReason, 'equipment-step');
});

test('step guards, total-load ratio, bodyweight modes and display units', () => {
  const dbAbsolute = normalizeEquipmentContext({ unit: 'kg', stepKg: 2.5, ladder: DB_LADDER, stepGuard: 'absolute' });
  assert.equal(resolveLoadIncrease(20, dbAbsolute).ok, true);
  const dbLegacy = normalizeEquipmentContext({ unit: 'kg', stepKg: 2.5, ladder: DB_LADDER, stepGuard: 'legacy-ratio', exerciseClass: 'compound', strongEvidence: false });
  const blocked = resolveLoadIncrease(20, dbLegacy);
  assert.equal(blocked.ok, false);
  assert.equal(blocked.blockedReason, 'equipment-step-guard');
  assert.equal(blocked.requestedKg, 22.5);
  assert.equal(blocked.appliedKg, 20);
  const allowedStrong = resolveLoadIncrease(20, { ...dbLegacy, strongEvidence: true });
  assert.equal(allowedStrong.ok, true);
  assert.equal(allowedStrong.appliedKg, 22.5);
  const isolation = resolveLoadIncrease(20, { unit: 'kg', stepKg: 2.5, ladder: DB_LADDER, stepGuard: 'legacy-ratio', exerciseClass: 'isolation' });
  assert.equal(isolation.ok, false, '12.5% exceeds 10% isolation ceiling');

  // Weighted calisthenics: 10 -> 12.5 added kg at bodyweight 80 kg is +2.8% total.
  const weighted = normalizeEquipmentContext({
    unit: 'kg', stepKg: 2.5, ladder: [0, 2.5, 5, 7.5, 10, 12.5, 15], stepGuard: 'total-load-ratio',
    loadMode: 'addedLoad', bodyweightKg: 80, exerciseClass: 'compound',
  });
  const weightedOk = resolveLoadIncrease(10, weighted);
  assert.equal(weightedOk.ok, true);
  assert.equal(weightedOk.appliedKg, 12.5);
  assert.equal(weightedOk.guard.basis, 'total-load');
  const weightedLegacy = resolveLoadIncrease(10, { ...weighted, stepGuard: 'legacy-ratio' });
  assert.equal(weightedLegacy.ok, false, '+25% added load exceeds 20% ceiling without total-load basis');
  const bodyweight = resolveLoadIncrease(10, { unit: 'kg', stepKg: 2.5, loadMode: 'bodyweight' });
  assert.equal(bodyweight.ok, false);
  assert.equal(bodyweight.blockedReason, 'not-external-load');

  for (const mode of ['bodyweight', 'assisted', 'banded']) {
    const verdict = verifyLoadFeasible(10, { unit: 'kg', stepKg: 2.5, loadMode: mode });
    assert.equal(verdict.feasible, false);
  }
  const lbs = normalizeEquipmentContext({ unit: 'lbs', stepKg: toCanonicalWeight(5, 'lbs'), plateSetup: { bar: 45, plates: [45, 35, 25, 10, 5, 2.5], counts: {} }, stepGuard: 'absolute' });
  const incLbs = resolveLoadIncrease(toCanonicalWeight(135, 'lbs'), lbs);
  assert.equal(incLbs.ok, true);
  assert.equal(incLbs.appliedDisplay, 140);
  assert.equal(Number(incLbs.appliedKg.toFixed(2)), Number(toCanonicalWeight(140, 'lbs').toFixed(2)));
  assert.equal(reduceBandAssistance('H'), 'M');
  assert.equal(reduceBandAssistance('M'), 'L');
  assert.equal(reduceBandAssistance('L'), null);
  assert.equal(applyLoadReduction(100, 10, normalizeEquipmentContext({ unit: 'kg', stepKg: 2.5, plateSetup: KG_PLATES, stepGuard: 'absolute' })).appliedKg, 90);
});

test('equipment feasibility exact checks support owned rungs/plates/step grid', () => {
  assert.equal(verifyLoadFeasible(107.5, normalizeEquipmentContext({ unit: 'kg', stepKg: 2.5, ladder: DB_LADDER })).feasible, false);
  assert.equal(verifyLoadFeasible(27.5, normalizeEquipmentContext({ unit: 'kg', stepKg: 2.5, ladder: DB_LADDER })).feasible, true);
  assert.equal(verifyLoadFeasible(105, normalizeEquipmentContext({ unit: 'kg', stepKg: 2.5, plateSetup: KG_PLATES })).feasible, true);
  assert.equal(verifyLoadFeasible(104, normalizeEquipmentContext({ unit: 'kg', stepKg: 2.5, plateSetup: KG_PLATES })).feasible, false);
  assert.equal(verifyLoadFeasible(107.5, normalizeEquipmentContext({ unit: 'kg', stepKg: 2.5 })).feasible, true);
  assert.equal(verifyLoadFeasible(104, normalizeEquipmentContext({ unit: 'kg', stepKg: 2.5 })).feasible, false);
  assert.equal(verifyLoadFeasible(104, null).feasible, true);
  assert.equal(verifyLoadFeasible(0, null).feasible, false);
});

test('unified effort reader treats malformed/conflicting values neutral and never clamps', () => {
  assert.equal(normalizeEffortRir(6), null);
  assert.equal(normalizeEffortRir(1.2), null);
  assert.equal(normalizeEffortRir('2'), 2);
  assert.equal(normalizeEffortRir(-0.5), null);
  assert.equal(normalizeEffortRpe(11), null);
  assert.equal(normalizeEffortRpe('8.5'), 8.5);

  const normal = normalizeEffortReading({ rir: 2, rpe: 8 });
  assert.equal(normal.rated, true);
  assert.equal(normal.rir, 2);
  assert.equal(normal.rpe, 8);
  assert.equal(normal.state, 'rated');
  const rpeOnly = normalizeEffortReading({ rpe: 8.5 });
  assert.equal(rpeOnly.rated, true);
  assert.equal(rpeOnly.rir, 1.5);
  const invalid = normalizeEffortReading({ rir: 6 });
  assert.deepEqual([invalid.rated, invalid.rir, invalid.invalid, invalid.state], [false, null, true, 'invalid']);
  const conflictPair = normalizeEffortReading({ rir: 2, rpe: 9 });
  assert.equal(conflictPair.rated, false);
  assert.equal(conflictPair.conflict, true);
  assert.equal(conflictPair.failure, false);
  const failureOnly = normalizeEffortReading({ failure: true });
  assert.equal(failureOnly.failure, true);
  assert.equal(failureOnly.rated, false);
  assert.equal(failureOnly.rir, null);
  const contradictoryFailure = normalizeEffortReading({ rir: 2, failure: true });
  assert.equal(contradictoryFailure.rated, false);
  assert.equal(contradictoryFailure.conflict, true);
  assert.equal(contradictoryFailure.failure, false);
  const stringFailure = normalizeEffortReading({ failure: 'true', rir: 0 });
  assert.equal(stringFailure.rated, true);
  assert.equal(stringFailure.failure, true);
});

test('effort evaluation coverage and target/hard rules', () => {
  assert.equal(normalizeEffortTarget({ targetRirMin: 1, targetRirMax: 2 }).rpeMin, 8);
  assert.equal(normalizeEffortTarget({ targetRirMin: 1, targetRpeMin: 8 }), null);
  const inRange = evaluateEffort([{ rir: 1 }, { rir: 2 }], { rirMin: 1, rirMax: 2 });
  assert.equal(inRange.status, 'in-range');
  assert.equal(inRange.hard, false);
  const easier = evaluateEffort([{ rir: 3 }, { rir: 4 }], { rirMin: 1, rirMax: 2 });
  assert.equal(easier.status, 'easier');
  const mixed = evaluateEffort([{ rir: 0 }, { rir: 4 }], { rirMin: 1, rirMax: 2 });
  assert.equal(mixed.status, 'mixed');
  assert.equal(mixed.hard, true);
  const partial = evaluateEffort([{ rir: 0 }, {}, {}], { rirMin: 1, rirMax: 2 });
  assert.equal(partial.status, 'neutral');
  assert.equal(partial.ratedEnough, false);
  const unrated = evaluateEffort([{}, {}], null);
  assert.equal(unrated.status, 'unrated');
  assert.equal(unrated.hard, false);
  const noTargetHard = evaluateEffort([{ rir: 1 }, { rir: 1 }], null);
  assert.equal(noTargetHard.status, 'harder');
  assert.equal(noTargetHard.hard, true);
  const failure = evaluateEffort([{ failure: true }, {}], null);
  assert.equal(failure.status, 'harder');
  assert.equal(failure.failures, 1);
  const invalidIgnored = evaluateEffort([{ rir: 6 }, { rir: 2 }, { rir: 3 }], null);
  assert.equal(invalidIgnored.invalidCount, 1);
  assert.equal(invalidIgnored.ratedCount, 2);
  assert.equal(invalidIgnored.avgRir, 2.5);
  const warmupsIgnored = evaluateEffort([{ rir: 0, type: 'W' }, { rir: 3 }, { rir: 3 }], null);
  assert.equal(warmupsIgnored.workingCount, 2);
  assert.equal(warmupsIgnored.status, 'easier');
});

test('structured contribution matrix: warmups, straight sets, structures, no combined PR/e1RM', () => {
  const warm = accountPerformedSet({ class: 'warmup', shape: 'reps', reps: 10, loadKg: 20, completed: true, loadMode: 'weighted' });
  assert.deepEqual([warm.workingSets, warm.volumeKg, warm.muscleCredits, warm.prEligible, warm.e1rmEligible, warm.progressionAnchorEligible], [0, 0, 0, false, false, false]);

  const straight = accountPerformedSet({ class: 'top', shape: 'reps', reps: 5, loadKg: 105, completed: true, loadMode: 'weighted' });
  assert.equal(straight.workingSets, 1);
  assert.equal(straight.volumeKg, 525);
  assert.equal(straight.muscleCredits, 1);
  assert.equal(straight.prEligible, true);
  assert.equal(straight.e1rmEligible, true);
  assert.equal(straight.progressionAnchorEligible, true);

  const backoff = accountPerformedSet({ class: 'backoff', shape: 'reps', reps: 5, loadKg: 90, completed: true, loadMode: 'weighted' });
  assert.equal(backoff.workingSets, 1);
  assert.equal(backoff.progressionAnchorEligible, false);

  const dumbbell = accountPerformedSet({ class: 'working', shape: 'reps', reps: 12, loadKg: 30, basis: 'each', completed: true, loadMode: 'weighted' });
  assert.equal(dumbbell.workingSets, 1);
  assert.equal(dumbbell.volumeKg, 30 * 12 * 2);
  const combined = accountPerformedSet({ class: 'working', shape: 'reps', reps: 12, loadKg: 30, basis: 'standard', completed: true, loadMode: 'weighted' });
  assert.equal(combined.volumeKg, 30 * 12, 'per-hand basis doubles once; combined basis does not');
  assert.equal(dumbbell.volumeKg, combined.volumeKg * 2);

  const drop = accountPerformedSet({
    class: 'drop', shape: 'reps', loadMode: 'weighted', loadKg: 100, completed: true,
    segments: [
      { order: 0, completed: true, loadKg: 100, reps: 5 },
      { order: 1, completed: true, loadKg: 80, reps: 5 },
      { order: 2, completed: false, loadKg: 60, reps: 5 },
    ],
  });
  assert.equal(drop.workingSets, 1, 'drop chain is one set-equivalent');
  assert.equal(drop.volumeKg, 500 + 400, 'volume sums each completed segment once');
  assert.equal(drop.muscleCredits, 1);
  assert.equal(drop.prEligible, true, 'primary segment can be a record');
  assert.equal(drop.e1rmEligible, true);
  assert.equal(drop.progressionAnchorEligible, false);
  assert.equal(drop.completedSegmentCount, 2);

  const restPause = accountPerformedSet({
    class: 'restPause', shape: 'reps', loadMode: 'weighted', loadKg: 80, completed: true,
    segments: [
      { order: 0, completed: true, reps: 8 },
      { order: 1, completed: true, reps: 4 },
      { order: 2, completed: true, reps: 4 },
    ],
  });
  assert.equal(restPause.workingSets, 1);
  assert.equal(restPause.volumeKg, 80 * 16);
  assert.equal(restPause.e1rmEligible, true);
  assert.equal(restPause.recordKind, 'e1rm');
  assert.equal(restPause.volumeKg, 1280, 'separated reps never combined for e1RM: primary segment 8 reps not 16');

  const myo = accountPerformedSet({
    class: 'myoRep', shape: 'reps', loadMode: 'weighted', loadKg: 60, completed: true,
    segments: [
      { order: 0, completed: true, reps: 8 },
      { order: 1, completed: true, reps: 4 },
      { order: 2, completed: true, reps: 3 },
    ],
  });
  assert.equal(myo.workingSets, 1);
  assert.equal(myo.volumeKg, 60 * 15);
  assert.equal(myo.e1rmEligible, true, 'activation segment 8 reps is the only e1RM candidate');

  const cluster = accountPerformedSet({
    class: 'cluster', shape: 'reps', loadMode: 'weighted', loadKg: 100, completed: true,
    segments: [
      { order: 0, completed: true, reps: 3 },
      { order: 1, completed: true, reps: 4 },
      { order: 2, completed: true, reps: 2 },
    ],
  });
  assert.equal(cluster.workingSets, 1);
  assert.equal(cluster.volumeKg, 100 * 9);
  assert.equal(cluster.e1rmEligible, true);
  assert.equal(cluster.recordKind, 'e1rm');

  const bw = accountPerformedSet({ class: 'working', shape: 'reps', reps: 10, completed: true, loadMode: 'bodyweight' });
  assert.equal(bw.workingSets, 1);
  assert.equal(bw.volumeKg, 0);
  assert.equal(bw.prEligible, false);
  assert.equal(bw.e1rmEligible, false);
  assert.equal(bw.progressionAnchorEligible, true);

  const assisted = accountPerformedSet({ class: 'working', shape: 'reps', reps: 8, assistKg: 20, completed: true, loadMode: 'assisted' });
  assert.equal(assisted.workingSets, 1);
  assert.equal(assisted.volumeKg, 0);
  assert.equal(assisted.prEligible, false);

  const banded = accountPerformedSet({ class: 'working', shape: 'reps', reps: 10, band: 'H', completed: true, loadMode: 'banded' });
  assert.equal(banded.workingSets, 1);
  assert.equal(banded.volumeKg, 0);
  assert.equal(banded.prEligible, false);

  const hold = accountPerformedSet({ class: 'working', shape: 'time', durationSec: 45, completed: true, loadMode: 'bodyweight' });
  assert.equal(hold.workingSets, 1);
  assert.equal(hold.workSeconds, 45);
  assert.equal(hold.volumeKg, 0);
  assert.equal(hold.recordKind, 'hold');
  assert.equal(hold.prEligible, true);
  assert.equal(hold.e1rmEligible, false);

  const carry = accountPerformedSet({ class: 'working', shape: 'distance', distanceM: 40, loadKg: 20, completed: true, loadMode: 'weighted' });
  assert.equal(carry.workingSets, 1);
  assert.equal(carry.distanceM, 40);
  assert.equal(carry.volumeKg, 0);
  assert.equal(carry.recordKind, 'carry');
});

test('independent sides, incomplete sets and aggregate totals', () => {
  const full = accountPerformedSet({
    class: 'working', shape: 'reps', loadMode: 'weighted', completed: true,
    sides: { left: { completed: true, loadKg: 20, reps: 8 }, right: { completed: true, loadKg: 20, reps: 8 } },
  });
  assert.equal(full.workingSets, 1);
  assert.equal(full.volumeKg, 320);
  assert.equal(full.e1rmEligible, true);
  const partial = accountPerformedSet({
    class: 'working', shape: 'reps', loadMode: 'weighted', completed: true,
    sides: { left: { completed: true, loadKg: 20, reps: 8 }, right: { completed: false, loadKg: 20, reps: 0 } },
  });
  assert.equal(partial.workingSets, 0);
  assert.equal(partial.partial, true);
  assert.equal(partial.volumeKg, 0);
  assert.equal(partial.prEligible, false);
  assert.equal(partial.progressionAnchorEligible, false);
  const incomplete = accountPerformedSet({ class: 'working', shape: 'reps', reps: 5, loadKg: 100, completed: false, loadMode: 'weighted' });
  assert.equal(incomplete.workingSets, 0);
  assert.equal(incomplete.volumeKg, 0);
  const totals = accountPerformedSets([
    { class: 'warmup', shape: 'reps', reps: 10, loadKg: 20, completed: true, loadMode: 'weighted' },
    { class: 'working', shape: 'reps', reps: 5, loadKg: 100, completed: true, loadMode: 'weighted' },
    { class: 'drop', shape: 'reps', loadKg: 100, completed: true, segments: [{ order: 0, completed: true, reps: 5 }, { order: 1, completed: true, reps: 5 }] },
  ]);
  assert.equal(totals.totals.workingSets, 2);
  assert.equal(totals.totals.volumeKg, 500 + 1000, 'warmup excluded; both drop segments inherit parent load 100 and are counted once');
});

test('legacy accounting preserves existing drop-set and straight-set calculations', () => {
  const legacyBench = { c: true, w: '100', r: '5' };
  const legacyDrop = { c: true, w: '80', r: '10', type: 'D' };
  const legacyWarm = { c: true, w: '40', r: '10', type: 'W' };
  const bench = accountLegacyPerformedSet(legacyBench, { exerciseName: 'Barbell Bench Press' });
  assert.equal(bench.accountingMode, 'legacy');
  assert.equal(bench.workingSets, 1);
  assert.equal(bench.volumeKg, 500);
  assert.equal(bench.progressionAnchorEligible, true);
  const drop = accountLegacyPerformedSet(legacyDrop, { exerciseName: 'Barbell Bench Press' });
  assert.equal(drop.workingSets, 1, 'existing 0.40 counted legacy type D as one working set');
  assert.equal(drop.volumeKg, 800, 'existing tonnage preserved');
  assert.equal(drop.legacyTechnique, true);
  assert.equal(drop.progressionAnchorEligible, false, 'technique row excluded from new progression anchors');
  const warm = accountLegacyPerformedSet(legacyWarm, { exerciseName: 'Barbell Bench Press' });
  assert.equal(warm.workingSets, 0);
  assert.equal(warm.volumeKg, 0);
  const viaOption = accountPerformedSet(legacyBench, { legacy: true, exerciseName: 'Barbell Bench Press' });
  assert.equal(viaOption.accountingMode, 'legacy');
  assert.equal(viaOption.volumeKg, 500);
});
