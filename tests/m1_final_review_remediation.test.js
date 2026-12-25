import assert from 'node:assert/strict';
import { test } from 'node:test';
import { evaluateProgression } from '../docs/design/advanced-programming-0.41/m1/src/progression/evaluate.js';
import { detectRepeatedStall } from '../docs/design/advanced-programming-0.41/m1/src/progression/evidence.js';
import { EQUIPMENT, destSets, evaluateInput, makeOccurrence, makeSet } from './m1_fixtures.mjs';

const fullHistory = (mutate = (set) => set) => [makeOccurrence({
  reps: [5, 5, 5, 5],
  load: 105,
  sets: [1, 2, 3, 4].map((index) => mutate({
    setId: `pxs_${index}`, class: 'working', reps: 5, loadKg: 105, completed: true,
  }, index)),
})];

const evaluate = (history, extra = {}) => evaluateProgression(evaluateInput({ history, ...extra }));

test('final M1 regression: performed class/role must match the prescribed anchor or support set', () => {
  const baseline = evaluate(fullHistory());
  assert.equal(baseline.action, 'increase-weight');
  assert.equal(baseline.targets[0].loadKg, 107.5);

  for (const wrongClass of ['backoff', 'drop', 'restPause', 'myoRep', 'cluster', 'top', 'amrap', 'failure']) {
    const result = evaluate(fullHistory((set, index) => index === 1 ? { ...set, class: wrongClass } : set));
    assert.equal(result.action, 'maintain', wrongClass);
    assert.equal(result.status, 'held', wrongClass);
    assert.ok(result.warnings.includes('anchor-evidence:class-mismatch'), `${wrongClass}: ${result.warnings.join(',')}`);
    assert.equal(result.targets[0].loadKg, 105, wrongClass);
    const excluded = result.evidence.excluded.find((item) => item.reasons?.includes('anchor-class-mismatch'));
    assert.ok(excluded, wrongClass);
    assert.equal(excluded.setId, 'pxs_1', wrongClass);
  }

  // Prescribed role-compatible sets remain valid: top, AMRAP, failure and explicitly eligible back-off anchors.
  const topSets = destSets(Array.from({ length: 4 }, () => ({ class: 'top', loadKg: 105 })));
  const topResult = evaluate(fullHistory((set) => ({ ...set, class: 'top' })), { sets: topSets });
  assert.equal(topResult.action, 'increase-weight', 'prescribed top set');
  assert.equal(topResult.targets[0].loadKg, 107.5);

  const amrapSets = destSets(Array.from({ length: 4 }, () => ({ class: 'amrap', reps: { kind: 'amrap', min: 5, cap: 10 }, loadKg: 105 })));
  const amrapResult = evaluate(fullHistory((set) => ({ ...set, class: 'amrap' })), { sets: amrapSets, policy: { preset: 'training-max' } });
  assert.equal(amrapResult.action, 'increase-weight', 'prescribed AMRAP class');

  const failureSets = destSets(Array.from({ length: 4 }, () => ({ class: 'failure', loadKg: 105 })));
  const failureResult = evaluate(fullHistory((set) => ({ ...set, class: 'failure' })), { sets: failureSets });
  assert.ok(!failureResult.warnings.some((warning) => warning.includes('class-mismatch')), 'prescribed failure class');
  assert.equal(failureResult.targets[0].loadKg, 107.5);

  const backoffAnchorSets = destSets(Array.from({ length: 4 }, (_, index) => ({
    class: index % 2 === 0 ? 'top' : 'backoff', loadKg: 105, progressionEligible: true,
  })));
  const backoffHistory = fullHistory((set, index) => index === 2 || index === 4
    ? { ...set, class: 'backoff', loadKg: 105 }
    : { ...set, class: 'top' });
  const eligibleBackoff = evaluate(backoffHistory, {
    sets: backoffAnchorSets,
    policy: { preset: 'double', useGoalBuffer: false, anchorScope: 'all-working' },
  });
  assert.equal(eligibleBackoff.action, 'increase-weight', 'explicit eligible back-off anchor');
  assert.equal(eligibleBackoff.targets[0].loadKg, 107.5);
});

test('final M1 regression: performed shape, measurement fields and load mode must match prescribed evidence', () => {
  const shapeTime = evaluate(fullHistory((set, index) => index === 1
    ? { ...set, shape: 'time', durationSec: 45 }
    : set));
  assert.equal(shapeTime.action, 'maintain');
  assert.ok(shapeTime.warnings.includes('anchor-evidence:shape-mismatch'));
  assert.equal(shapeTime.targets[0].loadKg, 105);

  const conflictingShapeTimeout = evaluate(fullHistory((set, index) => index === 1
    ? { ...set, shape: 'time', reps: null, durationSec: 45 }
    : set));
  assert.equal(conflictingShapeTimeout.action, 'maintain');
  assert.ok(conflictingShapeTimeout.warnings.includes('anchor-evidence:shape-mismatch'));

  const conflictingMeasurements = evaluate(fullHistory((set, index) => index === 1
    ? { ...set, durationSec: 45 }
    : set));
  assert.equal(conflictingMeasurements.action, 'maintain');
  assert.ok(conflictingMeasurements.warnings.includes('anchor-evidence:measurement-mismatch'));

  const invalidReps = evaluate(fullHistory((set, index) => index === 1 ? { ...set, reps: 0 } : set));
  assert.equal(invalidReps.action, 'maintain');
  assert.ok(invalidReps.warnings.includes('anchor-evidence:invalid-measurement'));

  const wrongLoadMode = evaluate(fullHistory((set, index) => index === 1
    ? { ...set, loadMode: 'bodyweight', loadKg: null }
    : set));
  assert.equal(wrongLoadMode.action, 'maintain');
  assert.ok(wrongLoadMode.warnings.includes('anchor-evidence:load-mode-mismatch'));

  const invalidLoad = evaluate(fullHistory((set, index) => index === 1 ? { ...set, loadKg: -5 } : set));
  assert.equal(invalidLoad.action, 'maintain');
  assert.ok(invalidLoad.warnings.includes('anchor-evidence:invalid-load-evidence'));

  // Valid non-reps shapes remain compatible using their own prescribed shape.
  const timeSets = destSets([{ shape: 'time', durationSec: 45, reps: null, loadMode: 'bodyweight', loadKg: null }]);
  const timeHistory = [makeOccurrence({
    targetSignature: 'time-final', conventionKey: 'time',
    sets: [{ setId: 'pxs_1', class: 'working', durationSec: 45, completed: true, loadMode: 'bodyweight' }],
  })];
  const timeResult = evaluate(timeHistory, {
    sets: timeSets,
    destOverrides: { targetSignature: 'time-final', conventionKey: 'time' },
    policy: { preset: 'time', guards: { stepGuard: 'absolute' } },
  });
  assert.equal(timeResult.action, 'increase-duration');
  assert.ok(!timeResult.warnings.some((warning) => warning.includes('shape-mismatch')));
});

test('final M1 regression: set-level convention, basis and equipment identity are validated', () => {
  const basisMismatch = evaluate(fullHistory((set, index) => index === 1 ? { ...set, basis: 'each' } : set));
  assert.equal(basisMismatch.action, 'maintain');
  assert.ok(basisMismatch.warnings.includes('anchor-evidence:convention-mismatch'));

  const envMismatch = evaluate(fullHistory((set, index) => index === 1 ? { ...set, equipmentProfileId: 'gym_b' } : set));
  assert.equal(envMismatch.action, 'maintain');
  assert.ok(envMismatch.warnings.includes('anchor-evidence:environment-mismatch'));

  const setupMismatch = evaluate(fullHistory((set, index) => index === 1 ? { ...set, setupId: 'setup_b' } : set));
  assert.equal(setupMismatch.action, 'maintain');
  assert.ok(setupMismatch.warnings.includes('anchor-evidence:setup-mismatch'));

  const conventionMismatch = evaluate(fullHistory((set, index) => index === 1 ? { ...set, conventionKey: 'weighted|each|weighted' } : set));
  assert.equal(conventionMismatch.action, 'maintain');
  assert.ok(conventionMismatch.warnings.includes('anchor-evidence:convention-mismatch'));

  const matchingBasis = evaluate(fullHistory((set, index) => index === 1 ? { ...set, basis: 'standard' } : set));
  assert.equal(matchingBasis.action, 'increase-weight');
});

test('final M1 regression: structured segment evidence and independent sides are validated independently', () => {
  const supportDrop = makeSet({
    blockId: 'pxb_bench', order: 4, setId: 'pxs_drop', class: 'drop', shape: 'reps',
    loadKg: 80, reps: { kind: 'fixed', reps: 5 },
  });
  const destinationWithDrop = [...destSets(), supportDrop];
  const validDropSet = {
    setId: 'pxs_drop', class: 'drop', shape: 'reps', completed: true, loadMode: 'weighted', loadKg: 80,
    segments: [
      { performedSegmentId: 'pms_1_a', kind: 'drop', order: 0, completed: true, reps: 5, loadKg: 80 },
      { performedSegmentId: 'pms_1_b', kind: 'drop', order: 1, completed: true, reps: 5, loadKg: 60 },
    ],
  };
  const valid = evaluate(fullHistory((set) => set).map((row) => ({ ...row, sets: [...row.sets, validDropSet] })), { sets: destinationWithDrop });
  assert.equal(valid.action, 'increase-weight', 'valid support structure does not block anchors');

  const badKind = { ...validDropSet, segments: [{ ...validDropSet.segments[0], kind: 'miniSet' }] };
  const wrongKind = evaluate(fullHistory((set) => set).map((row) => ({ ...row, sets: [...row.sets, badKind] })), { sets: destinationWithDrop });
  assert.equal(wrongKind.action, 'maintain');
  assert.ok(wrongKind.warnings.includes('anchor-evidence:segment-kind-mismatch'));

  const badMeasurement = { ...validDropSet, segments: [{ ...validDropSet.segments[0], reps: 0 }] };
  const invalidSegment = evaluate(fullHistory((set) => set).map((row) => ({ ...row, sets: [...row.sets, badMeasurement] })), { sets: destinationWithDrop });
  assert.equal(invalidSegment.action, 'maintain');
  assert.ok(invalidSegment.warnings.includes('anchor-evidence:invalid-measurement'));

  const missingSegments = { ...validDropSet, segments: undefined };
  const noSegments = evaluate(fullHistory((set) => set).map((row) => ({ ...row, sets: [...row.sets, missingSegments] })), { sets: destinationWithDrop });
  assert.equal(noSegments.action, 'maintain');
  assert.ok(noSegments.warnings.includes('anchor-evidence:invalid-segment-evidence'));

  const incompleteDropSupport = { ...validDropSet, completed: false };
  const incompleteDrop = evaluate(fullHistory((set) => set).map((row) => ({ ...row, sets: [...row.sets, incompleteDropSupport] })), { sets: destinationWithDrop });
  assert.equal(incompleteDrop.action, 'increase-weight', 'incomplete support structure with valid segments ignored');

  const partialSide = {
    ...fullHistory()[0].sets[0],
    sides: {
      left: { completed: true, reps: 5, loadKg: 105 },
      right: { completed: false, reps: 5, loadKg: 105 },
    },
  };
  const incompleteSide = evaluate(fullHistory((set, index) => index === 1 ? partialSide : set));
  assert.equal(incompleteSide.action, 'maintain');
  assert.ok(incompleteSide.warnings.includes('anchor-evidence:incomplete-independent-side'));

  const sideOnly = {
    setId: 'pxs_1', class: 'working', completed: true, loadMode: 'weighted',
    sides: {
      left: { completed: true, reps: 5, loadKg: 105 },
      right: { completed: true, reps: 5, loadKg: 105 },
    },
  };
  const bothSides = evaluate(fullHistory((set, index) => index === 1 ? sideOnly : set));
  assert.equal(bothSides.action, 'increase-weight');
  assert.equal(bothSides.targets[0].loadKg, 107.5);

  const mismatchedSideLoads = {
    ...sideOnly,
    sides: {
      left: { completed: true, reps: 5, loadKg: 105 },
      right: { completed: true, reps: 5, loadKg: 100 },
    },
  };
  const sideConflict = evaluate(fullHistory((set, index) => index === 1 ? mismatchedSideLoads : set));
  assert.equal(sideConflict.action, 'maintain');
  assert.ok(sideConflict.warnings.includes('anchor-evidence:mixed-independent-sides'));
});

test('final M1 regression: unrelated, support and warm-up incompleteness cannot block completed anchors', () => {
  const baseline = evaluate(fullHistory());
  assert.equal(baseline.action, 'increase-weight');

  const foreign = {
    blockId: 'pxb_foreign', setId: 'pxs_foreign_1', class: 'working', reps: 5, loadKg: 105, completed: false,
  };
  const foreignResult = evaluate(fullHistory((set) => set).map((row) => ({ ...row, sets: [...row.sets, foreign] })));
  assert.equal(foreignResult.action, 'increase-weight', 'foreign block incomplete set ignored');
  assert.equal(foreignResult.targets[0].loadKg, 107.5);

  const unrelatedExercise = {
    blockId: 'pxb_squat', exerciseId: 'barbell_squat', setId: 'pxs_squat_1', class: 'working', reps: 5, loadKg: 120, completed: false,
  };
  const unrelatedResult = evaluate(fullHistory((set) => set).map((row) => ({ ...row, sets: [...row.sets, unrelatedExercise] })));
  assert.equal(unrelatedResult.action, 'increase-weight', 'different exercise block ignored');

  const supportDestination = [...destSets(), makeSet({ order: 4, setId: 'pxs_support', class: 'backoff', loadKg: 90 })];
  const incompleteSupport = { setId: 'pxs_support', class: 'backoff', reps: 5, loadKg: 90, completed: false };
  const supportResult = evaluate(fullHistory((set) => set).map((row) => ({ ...row, sets: [...row.sets, incompleteSupport] })), { sets: supportDestination });
  assert.equal(supportResult.action, 'increase-weight', 'incomplete support row ignored');

  const minimalSupport = { setId: 'pxs_support', class: 'backoff', completed: false };
  const minimalSupportResult = evaluate(fullHistory((set) => set).map((row) => ({ ...row, sets: [...row.sets, minimalSupport] })), { sets: supportDestination });
  assert.equal(minimalSupportResult.action, 'increase-weight', 'incomplete support row with no performed measurements ignored');

  const warmupDestination = [...destSets(), makeSet({ order: 4, setId: 'pxs_warm', class: 'warmup', loadKg: 40 })];
  const incompleteWarmup = { setId: 'pxs_warm', class: 'warmup', reps: 10, loadKg: 40, completed: false };
  const warmupResult = evaluate(fullHistory((set) => set).map((row) => ({ ...row, sets: [...row.sets, incompleteWarmup] })), { sets: warmupDestination });
  assert.equal(warmupResult.action, 'increase-weight', 'incomplete warm-up row ignored');
  const minimalWarmup = { setId: 'pxs_warm', class: 'warmup', completed: false };
  const minimalWarmupResult = evaluate(fullHistory((set) => set).map((row) => ({ ...row, sets: [...row.sets, minimalWarmup] })), { sets: warmupDestination });
  assert.equal(minimalWarmupResult.action, 'increase-weight', 'incomplete warm-up row with no performed measurements ignored');

  const foreignIdless = { blockId: 'pxb_foreign', class: 'working', reps: 5, loadKg: 105, completed: false };
  const foreignIdlessResult = evaluate(fullHistory((set) => set).map((row) => ({ ...row, sets: [...row.sets, foreignIdless] })));
  assert.equal(foreignIdlessResult.action, 'increase-weight', 'identity-less foreign-block incomplete row ignored');

  const mixedIdlessIncomplete = { class: 'working', reps: 2, loadKg: 105, completed: false };
  const mixedResult = evaluate(fullHistory((set) => set).map((row) => ({ ...row, sets: [...row.sets, mixedIdlessIncomplete] })));
  assert.equal(mixedResult.action, 'maintain');
  assert.ok(mixedResult.warnings.includes('anchor-evidence:missing-evidence-identity'));

  const incompleteAnchor = evaluate(fullHistory((set, index) => index === 1 ? { ...set, completed: false } : set));
  assert.equal(incompleteAnchor.action, 'maintain');
  assert.equal(incompleteAnchor.status, 'held');
  assert.ok(incompleteAnchor.warnings.some((warning) => warning.startsWith('incomplete-latest')));

  const occurrenceIncomplete = evaluate([makeOccurrence({ complete: false, reps: [5, 5, 5, 5], load: 105 })]);
  assert.equal(occurrenceIncomplete.action, 'maintain');
  assert.ok(occurrenceIncomplete.warnings.some((warning) => warning.startsWith('incomplete-latest')));

  const statusUnfinished = evaluate([makeOccurrence({ status: 'in_progress', reps: [5, 5, 5, 5], load: 105 })]);
  assert.equal(statusUnfinished.action, 'maintain');
  assert.ok(statusUnfinished.warnings.some((warning) => warning.startsWith('incomplete-latest')));
});

test('final M1 regression: contradictory role evidence is excluded consistently from stalls and progression', () => {
  const effective = { targetSignature: 'bench-stall-final', conventionKey: 'weighted|standard|weighted' };
  const row = (id, date, patch = (set) => set) => makeOccurrence({
    id, date, load: 100, complete: true, status: 'finished', ...effective, dest: effective,
    sets: [1, 2, 3].map((index) => patch({
      setId: `pxs_${index}`, class: 'working', reps: 4, loadKg: 100, completed: true,
    }, index)),
  });
  const sets = destSets([{ loadKg: 100 }, { loadKg: 100 }, { loadKg: 100 }]);
  const rows = [
    row('ses_stall_3', '2026-12-11', (set, index) => index === 1 ? { ...set, class: 'backoff' } : set),
    row('ses_stall_2', '2026-12-04'),
    row('ses_stall_1', '2026-11-27'),
  ];
  const result = evaluate(rows, { sets, destinationDate: '2026-12-15', destOverrides: effective, policy: { preset: 'double', useGoalBuffer: false } });
  assert.equal(result.action, 'maintain');
  assert.notEqual(result.action, 'reduce-volume');
  assert.ok(result.warnings.includes('anchor-evidence:class-mismatch'));
  assert.equal(result.evidence.stall, null);

  // Direct stall helper with an explicit matcher also refuses the contradictory row.
  const stall = detectRepeatedStall(rows, {
    shape: 'reps', threshold: 5,
    matchSets: (candidate) => candidate.sets.every((set, index) => index > 0 || set.class === 'working') ? candidate.sets : null,
  });
  assert.equal(stall.stalled, false);
  assert.equal(stall.reason, 'invalid-anchor-evidence');
});
