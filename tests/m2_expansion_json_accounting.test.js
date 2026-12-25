import assert from 'node:assert/strict';
import { test } from 'node:test';
import { performance } from 'node:perf_hooks';
import { M2_EXAMPLES, buildM2Example, createEmptySetPlanExample } from '../docs/design/advanced-programming-0.41/m2/src/examples.js';
import { expandSetPlanForPreview } from '../docs/design/advanced-programming-0.41/m2/src/set-plan-expansion.js';
import {
  buildPlanJsonV3, parsePlanJson, planJsonPreviewLines, deriveTrainingMaxRequirements, PLAN_JSON_VERSION,
} from '../docs/design/advanced-programming-0.41/m2/src/set-plan-json.js';
import { applySetPlanOperation, createDeterministicIdFactory, prepareSetPlanForSave } from '../docs/design/advanced-programming-0.41/m2/src/set-plan-authoring.js';
import { accountPerformedSet, accountPerformedSets } from '../docs/design/advanced-programming-0.41/m1/src/progression/set-accounting.js';

function expandExample(example, overrides = {}) {
  return expandSetPlanForPreview({
    program: example.program,
    weekKey: example.weekKey,
    dayKey: example.dayKey,
    sessionDate: example.sessionDate,
    trainingMaxes: example.trainingMaxes,
    loadConventions: example.loadConventions,
    equipment: example.equipment,
    context: example.context,
    ...overrides,
  });
}

function performedFromPreview(set, overrides = {}) {
  const performed = {
    class: set.class, shape: set.shape, loadMode: set.loadMode, completed: true,
    ...(set.loadConvention ? { loadModel: set.loadConvention } : {}),
    ...overrides,
  };
  if (set.shape === 'reps') performed.reps = overrides.reps ?? set.reps;
  if (set.shape === 'time') performed.durationSec = overrides.durationSec ?? set.durationSec;
  if (set.shape === 'distance') performed.distanceM = overrides.distanceM ?? set.distanceM;
  if (['weighted', 'addedLoad'].includes(set.loadMode)) performed.loadKg = overrides.loadKg ?? set.appliedLoadKg;
  if (set.loadMode === 'assisted') {
    performed.assistKg = overrides.assistKg ?? set.assistKg;
    if (set.band) performed.band = overrides.band ?? set.band;
  }
  if (set.loadMode === 'banded') performed.band = overrides.band ?? set.band;
  if (set.segments.length) {
    performed.segments = set.segments.map((segment, index) => ({
      kind: segment.kind,
      order: segment.order ?? index,
      completed: overrides.omitSegmentCompletion ? undefined : true,
      reps: overrides.segmentReps?.[index] ?? segment.reps,
      loadKg: segment.appliedLoadKg ?? undefined,
      durationSec: segment.durationSec ?? undefined,
      distanceM: segment.distanceM ?? undefined,
      ...(segment.loadConvention ? { loadModel: segment.loadConvention } : {}),
    }));
  }
  return performed;
}

test('M2 expansion materialises every synthetic example deterministically and read-only', () => {
  for (const meta of M2_EXAMPLES) {
    const example = buildM2Example(meta.id);
    const first = expandExample(example);
    const second = expandExample(example);
    assert.equal(first.ok, true, `${meta.id} ${JSON.stringify(first.errors)}`);
    assert.equal(first.readOnly, true, meta.id);
    assert.equal(first.syntheticPreviewOnly, true, meta.id);
    assert.equal(Object.isFrozen(first), true, `${meta.id} frozen`);
    assert.equal(Object.isFrozen(first.blocks[0]), true, `${meta.id} nested frozen`);
    assert.deepEqual(first, second, `${meta.id} deterministic`);
    assert.equal(JSON.stringify(first), JSON.stringify(second), `${meta.id} deterministic serialization`);
    assert.equal(first.summary.blockCount, example.program.prescriptionPlan.days.mon.length);
    assert.equal(first.summary.setCount, first.blocks.reduce((total, block) => total + block.sets.length, 0));
    assert.equal(first.summary.workingSetCount, first.blocks.reduce((total, block) => total + block.sets.filter((set) => !set.isWarmup).length, 0));
  }
});

test('M2 expansion preserves genuine authoring examples, per-set fields and repeated block identity', () => {
  const bench = expandExample(buildM2Example('bench-top-backoff'));
  assert.equal(bench.ok, true);
  const benchBlock = bench.blocks[0];
  assert.equal(benchBlock.blockLabel, 'Barbell Bench Press');
  assert.equal(benchBlock.repeatedBlock, false);
  assert.deepEqual(benchBlock.sets.map((set) => set.class), ['top', 'backoff', 'backoff', 'backoff']);
  assert.deepEqual(benchBlock.sets.map((set) => set.loadKg), [105, 90, 90, 90]);
  assert.equal(benchBlock.sets[0].targetSummary, '5 reps');
  assert.equal(benchBlock.sets[0].loadSummary, '105 kg');
  assert.equal(benchBlock.sets[1].loadSummary, '85% of top set → 90 kg');
  assert.equal(benchBlock.sets[1].requestedLoadKg, 89.25);
  assert.equal(benchBlock.sets[0].restSec, 180);
  assert.equal(benchBlock.sets[1].restSec, 150);
  assert.equal(benchBlock.sets[0].tempo, '2-1-2');
  assert.deepEqual(benchBlock.sets[0].effort, { rirMin: 1, rirMax: 2 });
  assert.equal(benchBlock.sets[0].anchorCandidate, true);
  assert.equal(benchBlock.sets[1].anchorCandidate, false);
  assert.deepEqual(bench.summary, {
    blockCount: 1, distinctExerciseCount: 1, repeatedBlockCount: 0, setCount: 4, warmupSetCount: 0,
    workingSetCount: 4, plannedWorkingSetEquivalents: 4, structuredSetCount: 0, segmentCount: 0,
    anchorCandidateCount: 1, externalLoadSetCount: 4, needsTrainingMaxCount: 0, unresolvedCount: 0,
    warningCount: 0, deloadApplied: false, legacySource: false,
  });

  const squat = expandExample(buildM2Example('squat-double'));
  assert.equal(squat.blocks[0].sets.length, 3);
  assert.equal(squat.blocks[0].sets[0].targetSummary, '3–5 reps');
  assert.equal(squat.blocks[0].sets[0].loadKg, 120);
  assert.equal(squat.blocks[0].sets[0].reps, 3);
  assert.equal(squat.summary.anchorCandidateCount, 3);

  const pctExample = buildM2Example('percentage-block');
  const pct = expandExample(pctExample);
  assert.equal(pct.blocks[0].sets[0].targetSummary, '5 reps');
  assert.equal(pct.blocks[0].sets[0].loadKg, 105);
  assert.equal(pct.blocks[0].sets[0].loadSummary, '87.5% of training max → 105 kg');
  assert.equal(pct.blocks[0].sets[1].loadKg, 90);
  assert.equal(pct.blocks[0].sets[0].trainingMaxId, 'tm_0_bench120');
  const missingTm = expandExample(pctExample, { trainingMaxes: [] });
  assert.equal(missingTm.blocks[0].sets[0].status, 'needs-training-max');
  assert.ok(missingTm.summary.needsTrainingMaxCount >= 1);
  assert.ok(missingTm.summary.unresolvedCount >= 1);

  const drop = expandExample(buildM2Example('dumbbell-drop-chain')).blocks[0].sets[0];
  assert.equal(drop.class, 'drop');
  assert.equal(drop.targetSummary, '12 reps');
  assert.deepEqual(drop.segments.map((segment) => [segment.kind, segment.appliedLoadKg, segment.reps, segment.restBeforeSec]), [
    ['drop', 30, 12, 0], ['drop', 22.5, 12, 10], ['drop', 15, 12, 10],
  ]);
  assert.deepEqual(drop.segments.map((segment) => segment.targetSummary), ['12 reps', '12 reps', '12 reps']);

  const restPause = expandExample(buildM2Example('lateral-rest-pause')).blocks[0].sets[0];
  assert.equal(restPause.class, 'restPause');
  assert.deepEqual(restPause.segments.map((segment) => [segment.appliedLoadKg, segment.reps, segment.restBeforeSec]), [
    [12, 8, 0], [12, 4, 15], [12, 2, 15],
  ]);
  assert.equal(restPause.segments[2].targetSummary, '2+ AMRAP (cap 6)');

  const structure = expandExample(buildM2Example('structure-lab'));
  assert.deepEqual(structure.blocks.map((block) => block.sets[0].class), ['myoRep', 'cluster']);
  assert.equal(structure.blocks[0].sets[0].segments.length, 2);
  assert.equal(structure.blocks[0].sets[0].segments[0].appliedLoadKg, 20);
  assert.equal(structure.blocks[1].sets[0].segments.length, 3);
  assert.equal(structure.blocks[1].sets[0].segments[0].appliedLoadKg, 10);

  const pullups = expandExample(buildM2Example('pullup-modes'));
  assert.equal(pullups.blocks[0].sets[0].loadMode, 'bodyweight');
  assert.equal(pullups.blocks[0].sets[0].appliedLoadKg, null);
  assert.equal(pullups.blocks[0].sets[0].loadSummary, 'Bodyweight');
  assert.equal(pullups.blocks[1].sets[0].loadMode, 'assisted');
  assert.equal(pullups.blocks[1].sets[0].assistKg, 20);
  assert.equal(pullups.blocks[1].sets[0].loadSummary, 'Assist 20 kg');
  assert.equal(pullups.summary.externalLoadSetCount, 0);

  const unilateral = expandExample(buildM2Example('unilateral-lunge')).blocks[0].sets[0];
  assert.match(unilateral.note, /Each side independently/);
  assert.equal(unilateral.tempo, '3-1-1');

  const timed = expandExample(buildM2Example('timed-carry'));
  assert.deepEqual(timed.blocks.map((block) => block.sets[0].shape), ['time', 'distance']);
  assert.equal(timed.blocks[0].sets[0].targetSummary, '45 s');
  assert.equal(timed.blocks[0].sets[0].loadMode, 'bodyweight');
  assert.equal(timed.blocks[1].sets[0].targetSummary, '40 m');
  assert.equal(timed.blocks[1].sets[0].loadKg, 20);

  const repeated = expandExample(buildM2Example('repeated-bench'));
  assert.deepEqual(repeated.blocks.map((block) => block.blockLabel), ['Barbell Bench Press · Block 1', 'Barbell Bench Press · Block 2']);
  assert.equal(repeated.blocks.every((block) => block.repeatedBlock && block.sameExerciseBlockCount === 2), true);
  assert.notEqual(repeated.blocks[0].blockId, repeated.blocks[1].blockId);
  assert.equal(repeated.summary.distinctExerciseCount, 1);
  assert.equal(repeated.summary.repeatedBlockCount, 2);

  const targets = expandExample(buildM2Example('skill-targets'));
  assert.equal(targets.summary.warmupSetCount, 2);
  assert.equal(targets.summary.workingSetCount, 5);
  assert.equal(targets.summary.setCount, 7);
  assert.equal(targets.summary.anchorCandidateCount, 5);
  assert.deepEqual(targets.blocks.map((block) => block.sets.map((set) => set.class)), [
    ['warmup', 'warmup', 'working', 'working', 'working'], ['amrap'], ['failure'],
  ]);
});

test('M2 expansion reads empty drafts and legacy straight-set plans honestly', () => {
  const empty = createEmptySetPlanExample();
  const emptyExpansion = expandExample(empty);
  assert.equal(emptyExpansion.ok, false);
  assert.equal(emptyExpansion.readOnly, true);
  assert.ok(emptyExpansion.errors.length > 0);

  const legacyProgram = {
    id: 'legacy_plan_1', name: 'Legacy Straight Plan', totalWeeks: 4,
    days: { mon: { title: 'Push', lifts: ['Barbell Bench Press'], runs: 'Rest' } },
    prescriptions: { mon: { 'Barbell Bench Press': { sets: 3, reps: '5', weight: 100, restSec: 120 } } },
    weeklyVolModifiers: { 1: { sets: 3, reps: '5' } },
  };
  const exported = buildPlanJsonV3(legacyProgram, { exportedAt: '2026-12-20T00:00:00.000Z' });
  assert.equal(exported.ok, true, JSON.stringify(exported.errors));
  assert.equal(exported.source, 'legacy-adapter');
  assert.equal(exported.file.version, PLAN_JSON_VERSION);
  const imported = parsePlanJson(exported.json);
  assert.equal(imported.ok, true, JSON.stringify(imported.errors));
  assert.equal(imported.migratedFromLegacy, false);
  const legacyExpansion = expandSetPlanForPreview({
    program: imported.program, weekKey: '1', dayKey: 'mon', sessionDate: '2026-12-20',
    trainingMaxes: [], equipment: undefined, context: { programId: imported.program.id },
  });
  assert.equal(legacyExpansion.ok, true, JSON.stringify(legacyExpansion.errors));
  assert.equal(legacyExpansion.source, 'canonical', 'v3 export carries canonical plan, not legacy runtime fields');
  assert.equal(legacyExpansion.blocks.length, 1);
  assert.equal(legacyExpansion.blocks[0].sets.length, 3);
  assert.equal(legacyExpansion.blocks[0].sets.every((set) => set.class === 'working' && set.reps === 5 && set.loadKg === 100), true);
  assert.equal(legacyExpansion.summary.warmupSetCount, 0);
  assert.equal(legacyExpansion.summary.workingSetCount, 3);
});

test('M2 plan JSON v3 round-trips every example without personal training-max data', () => {
  for (const meta of M2_EXAMPLES) {
    const example = buildM2Example(meta.id);
    const built = buildPlanJsonV3(example.program, { exportedAt: '2026-12-20T00:00:00.000Z' });
    assert.equal(built.ok, true, `${meta.id} ${JSON.stringify(built.errors)}`);
    assert.equal(built.file.format, 'openhybrid-plan');
    assert.equal(built.file.version, 3);
    assert.equal(built.file.exportedAt, '2026-12-20T00:00:00.000Z');
    assert.equal(JSON.stringify(built.file).includes('trainingMaxId'), false, `${meta.id} carries no personal TM reference`);
    assert.equal(JSON.stringify(built.file).includes('trainingMaxes'), false, `${meta.id} carries no TM collection`);
    assert.equal(JSON.stringify(built.file).includes('equipmentProfileId'), false, `${meta.id} carries no personal setup stamp`);
    const parsed = parsePlanJson(built.json);
    assert.equal(parsed.ok, true, `${meta.id} ${JSON.stringify(parsed.errors)}`);
    assert.equal(parsed.version, 3);
    assert.equal(parsed.migratedFromLegacy, false);
    assert.equal(parsed.report.adjustmentCount, 0, `${meta.id} clean roundtrip report`);
    assert.deepEqual(parsed.plan, built.plan, `${meta.id} canonical plan roundtrip`);
    assert.equal(parsed.metadata.name, built.metadata.name);
    assert.equal(parsed.metadata.totalWeeks, 4);
    assert.deepEqual(parsed.requiresTrainingMax, built.requiresTrainingMax);
    assert.equal(JSON.stringify(parsed.plan), JSON.stringify(built.plan));
    if (meta.id === 'percentage-block') {
      assert.equal(parsed.requiresTrainingMax.length, 1);
      assert.equal(parsed.requiresTrainingMax[0].percent, 87.5);
      assert.equal(parsed.warnings.includes('training-max-required:1'), true);
    } else {
      assert.equal(parsed.requiresTrainingMax.length, 0);
    }
  }
});

test('M2 plan JSON strips explicit personal TM refs, reports dirty fields and rejects invalid/newer files', () => {
  const example = buildM2Example('percentage-block');
  const program = JSON.parse(JSON.stringify(example.program));
  const block = program.prescriptionPlan.days.mon[0];
  block.trainingMaxId = 'tm_personal_secret_block';
  block.sets[0].load.trainingMaxId = 'tm_personal_secret_load';
  const built = buildPlanJsonV3(program, { exportedAt: '2026-12-20T00:00:00.000Z' });
  assert.equal(built.ok, true, JSON.stringify(built.errors));
  assert.equal(JSON.stringify(built.file).includes('tm_personal_secret'), false);
  assert.equal(built.report.adjustmentCount, 2);
  assert.equal(built.report.adjustments.every((item) => /personal training-max reference omitted/.test(item.reason)), true);
  const parsed = parsePlanJson(built.json);
  assert.equal(parsed.ok, true, JSON.stringify(parsed.errors));
  assert.equal(parsed.requiresTrainingMax[0].explicitTrainingMaxId, null);
  assert.equal(parsed.requiresTrainingMax.length, 1);

  const clean = parsePlanJson(built.json);
  const dirty = JSON.parse(built.json);
  dirty.extraEnvelope = { hidden: true };
  dirty.plan.extraPayload = 'ignored';
  dirty.plan.prescriptionPlan.extraPlanField = 'unsupported';
  const dirtyBlock = dirty.plan.prescriptionPlan.days.mon[0];
  dirtyBlock.extraBlockField = 42;
  dirtyBlock.tempo = 'not-tempo';
  const dirtySet = dirtyBlock.sets[0];
  dirtySet.extraSetField = 'x';
  dirtySet.note = '<script>alert(1)</script>  keep this note  ';
  dirtySet.load.extraLoadField = 'y';
  const dirtyParsed = parsePlanJson(dirty, { idFactory: createDeterministicIdFactory('dirty') });
  assert.equal(dirtyParsed.ok, true, JSON.stringify(dirtyParsed.errors));
  assert.equal(dirtyParsed.report.adjustmentCount > 0, true);
  const reasons = dirtyParsed.report.adjustments.map((item) => `${item.path}:${item.reason}`).join('\n');
  for (const expected of ['file.extraEnvelope', 'plan.extraPayload', 'plan.prescriptionPlan.extraPlanField', 'extraBlockField', 'extraSetField', 'extraLoadField']) {
    assert.match(reasons, new RegExp(expected.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  }
  assert.equal(dirtyParsed.plan.days.mon[0].sets[0].note, 'alert(1) keep this note');
  assert.equal(dirtyParsed.plan.days.mon[0].tempo, null, 'invalid block tempo removed/reported');
  assert.equal(JSON.stringify(dirtyParsed.plan).includes('extraSetField'), false);

  const invalidJson = parsePlanJson('{bad');
  assert.equal(invalidJson.ok, false);
  assert.equal(invalidJson.errors[0].code, 'invalid-json');
  const future = parsePlanJson(JSON.stringify({ format: 'openhybrid-plan', version: 4, plan: {} }));
  assert.equal(future.ok, false);
  assert.equal(future.errors[0].code, 'newer-version');
  const wrongFormat = parsePlanJson(JSON.stringify({ format: 'other', version: 3 }));
  assert.equal(wrongFormat.ok, false);
  assert.equal(wrongFormat.errors[0].code, 'wrong-format');
  const missingName = parsePlanJson(JSON.stringify({ format: 'openhybrid-plan', version: 3, plan: { prescriptionPlan: { version: 2, days: {} } } }));
  assert.equal(missingName.ok, false);
  assert.equal(missingName.errors[0].code, 'missing-name');
  const missingPlan = parsePlanJson(JSON.stringify({ format: 'openhybrid-plan', version: 3, plan: { name: 'X', totalWeeks: 1 } }));
  assert.equal(missingPlan.ok, false);
  assert.equal(missingPlan.errors[0].code, 'missing-prescription-plan');
  const corrupt = parsePlanJson(JSON.stringify({ format: 'openhybrid-plan', version: 3, plan: { name: 'Corrupt', totalWeeks: 1, prescriptionPlan: { version: 2, days: { mon: [{ blockId: 'bad', sets: [] }] } } } }));
  assert.equal(corrupt.ok, false);
  assert.ok(corrupt.errors.length > 0);

  const legacyV2 = {
    format: 'openhybrid-plan', version: 2, extraEnvelopeField: 1,
    plan: {
      name: '  Legacy Bench Plan  ', totalWeeks: 200, extraLegacyField: true,
      days: { mon: { title: 'Push', lifts: ['Barbell Bench Press'], extraDayField: true } },
      prescriptions: { mon: { 'Barbell Bench Press': { sets: 3, reps: '5', weight: 100, restSec: 120 } } },
      weeklyVolModifiers: { 1: { sets: 3, reps: '5' } },
    },
  };
  const legacyParsed = parsePlanJson(JSON.stringify(legacyV2), { idFactory: createDeterministicIdFactory('legacy') });
  assert.equal(legacyParsed.ok, true, JSON.stringify(legacyParsed.errors));
  assert.equal(legacyParsed.migratedFromLegacy, true);
  assert.equal(legacyParsed.version, 2);
  assert.equal(legacyParsed.metadata.name, 'Legacy Bench Plan');
  assert.equal(legacyParsed.metadata.totalWeeks, 104);
  assert.equal(legacyParsed.warnings.includes('legacy-v2-plan-adapted-to-straight-sets'), true);
  assert.equal(legacyParsed.plan.days.mon[0].sets.length, 3);
  assert.equal(legacyParsed.plan.days.mon[0].sets.every((set) => set.class === 'working' && set.reps.kind === 'fixed' && set.reps.reps === 5), true);
  const legacyReasons = legacyParsed.report.adjustments.map((item) => item.path).join('\n');
  assert.match(legacyReasons, /extraEnvelopeField/);
  assert.match(legacyReasons, /extraLegacyField/);
  assert.match(legacyReasons, /days\.mon\.extraDayField/);

  const badLegacy = parsePlanJson(JSON.stringify({ format: 'openhybrid-plan', version: 1, plan: { name: 'Empty', days: {} } }));
  assert.equal(badLegacy.ok, false);

  const previewLines = planJsonPreviewLines(legacyParsed).join('\n');
  assert.match(previewLines, /Legacy Bench Plan · 104 weeks/);
  assert.match(previewLines, /Legacy straight-set plan converted/);
  assert.match(previewLines, /normalization adjustment/);
  assert.match(previewLines, /Nothing is saved until you confirm Import as draft/);
  assert.match(planJsonPreviewLines(clean).join('\n'), /No normalization changes are needed/);
  assert.match(planJsonPreviewLines(missingName).join('\n'), /could not be validated/);
  assert.deepEqual(deriveTrainingMaxRequirements(clean.plan), clean.requiresTrainingMax);
});

test('M2 canonical accounting invariants and legacy straight-set parity hold on expanded plans', () => {
  const bench = expandExample(buildM2Example('bench-top-backoff'));
  const benchSets = bench.blocks[0].sets.map((set) => accountPerformedSet(performedFromPreview(set, { reps: 5 })));
  assert.deepEqual(benchSets.map((item) => item.workingSets), [1, 1, 1, 1]);
  assert.deepEqual(benchSets.map((item) => item.volumeKg), [525, 450, 450, 450]);
  assert.equal(benchSets.every((item) => item.muscleCredits === 1), true);
  assert.deepEqual(benchSets.map((item) => item.progressionAnchorEligible), [true, false, false, false]);
  assert.equal(benchSets.reduce((total, item) => total + item.volumeKg, 0), 1875);

  const squat = expandExample(buildM2Example('squat-double'));
  const squatAccount = accountPerformedSets(squat.blocks[0].sets.map((set) => performedFromPreview(set, { reps: 5 })));
  assert.equal(squatAccount.totals.workingSets, 3);
  assert.equal(squatAccount.totals.volumeKg, 1800);

  const dropSet = expandExample(buildM2Example('dumbbell-drop-chain')).blocks[0].sets[0];
  const dropAccount = accountPerformedSet(performedFromPreview(dropSet, { segmentReps: [12, 12, 12] }));
  assert.equal(dropAccount.workingSets, 1);
  assert.equal(dropAccount.volumeKg, 1620, 'paired dumbbells per implement: (30+22.5+15) x 12 x 2 implements');
  assert.equal(dropAccount.e1rmEligible, true);
  assert.equal(dropAccount.progressionAnchorEligible, false);
  assert.equal(dropAccount.recordKind, 'e1rm');

  const restSet = expandExample(buildM2Example('lateral-rest-pause')).blocks[0].sets[0];
  const restAccount = accountPerformedSet(performedFromPreview(restSet, { segmentReps: [8, 4, 5] }));
  assert.equal(restAccount.workingSets, 1);
  assert.equal(restAccount.volumeKg, 408, 'paired dumbbell lateral raise counts both implements');
  assert.equal(restAccount.e1rmEligible, true);
  const restSegments = performedFromPreview(restSet, { segmentReps: [8, 4, 5] }).segments;
  assert.equal(restSegments.reduce((total, segment) => total + (segment.reps || 0), 0), 17, 'separated reps summed only for volume, not PR/e1RM');
  assert.equal(restAccount.recordKind, 'e1rm');

  const structure = expandExample(buildM2Example('structure-lab'));
  const myo = accountPerformedSet(performedFromPreview(structure.blocks[0].sets[0], { segmentReps: [8, 5] }));
  const cluster = accountPerformedSet(performedFromPreview(structure.blocks[1].sets[0], { segmentReps: [3, 3, 3] }));
  assert.deepEqual([myo.workingSets, myo.volumeKg], [1, 520], 'paired dumbbell curls count both implements');
  assert.deepEqual([cluster.workingSets, cluster.volumeKg], [1, 90], 'weighted bodyweight counts added load only');
  assert.equal(myo.prEligible && cluster.prEligible, true);

  const targets = expandExample(buildM2Example('skill-targets'));
  const warm = targets.blocks[0].sets[0];
  const warmAccount = accountPerformedSet(performedFromPreview(warm, { reps: 10 }));
  assert.deepEqual([warmAccount.workingSets, warmAccount.volumeKg, warmAccount.muscleCredits, warmAccount.prEligible, warmAccount.e1rmEligible], [0, 0, 0, false, false]);
  const working = accountPerformedSets(targets.blocks[0].sets.filter((set) => !set.isWarmup).map((set) => performedFromPreview(set, { reps: 5 })));
  assert.equal(working.totals.workingSets, 3);
  assert.equal(working.totals.volumeKg, 1575);
  const amrap = accountPerformedSet(performedFromPreview(targets.blocks[1].sets[0], { reps: 5 }));
  const failure = accountPerformedSet(performedFromPreview(targets.blocks[2].sets[0], { reps: 6 }));
  assert.deepEqual([amrap.workingSets, amrap.volumeKg, failure.workingSets, failure.volumeKg], [1, 250, 1, 120]);

  const pullups = expandExample(buildM2Example('pullup-modes'));
  const bodyweight = accountPerformedSet(performedFromPreview(pullups.blocks[0].sets[0], { reps: 8 }));
  const assisted = accountPerformedSet(performedFromPreview(pullups.blocks[1].sets[0], { reps: 8 }));
  assert.deepEqual([bodyweight.workingSets, bodyweight.volumeKg, bodyweight.prEligible, bodyweight.e1rmEligible], [1, 0, false, false]);
  assert.deepEqual([assisted.workingSets, assisted.volumeKg, assisted.prEligible, assisted.e1rmEligible], [1, 0, false, false]);

  const unilateral = expandExample(buildM2Example('unilateral-lunge')).blocks[0].sets[0];
  assert.equal(unilateral.loadConvention.weightEntry, 'per-implement');
  assert.equal(unilateral.loadConvention.implementsMovedPerRep, 2);
  assert.equal(unilateral.loadConvention.sideLogging, 'independent');
  const bothSides = accountPerformedSet({
    class: 'working', shape: 'reps', loadMode: 'weighted', loadKg: 10, completed: true,
    loadModel: unilateral.loadConvention,
    sides: { left: { completed: true, reps: 8, loadKg: 10 }, right: { completed: true, reps: 8, loadKg: 10 } },
  });
  const oneSide = accountPerformedSet({
    class: 'working', shape: 'reps', loadMode: 'weighted', loadKg: 10, completed: true,
    loadModel: unilateral.loadConvention,
    sides: { left: { completed: true, reps: 8, loadKg: 10 }, right: { completed: false, reps: 4, loadKg: 10 } },
  });
  assert.equal(unilateral.note.includes('both sides'), true);
  assert.deepEqual([bothSides.workingSets, bothSides.volumeKg], [1, 320], 'each side: 10 kg per hand x 2 implements x 8 reps; both sides sum once');
  assert.deepEqual([oneSide.workingSets, oneSide.completed, oneSide.partial, oneSide.partialVolumeKg], [0, false, true, 160], 'partial side preserves only completed-side work separately');

  const timed = expandExample(buildM2Example('timed-carry'));
  const timedAccount = accountPerformedSet(performedFromPreview(timed.blocks[0].sets[0], { durationSec: 45 }));
  const carryAccount = accountPerformedSet(performedFromPreview(timed.blocks[1].sets[0], { distanceM: 40 }));
  assert.deepEqual([timedAccount.workingSets, timedAccount.workSeconds, timedAccount.recordKind], [1, 45, 'hold']);
  assert.deepEqual([carryAccount.workingSets, carryAccount.distanceM, carryAccount.recordKind], [1, 40, 'carry']);

  // Legacy straight sets preserve the existing working-set / tonnage rules.
  const legacy = {
    id: 'legacy_parity', name: 'Legacy Parity Plan', totalWeeks: 1,
    days: { mon: { title: 'Push', lifts: ['Barbell Bench Press'] } },
    prescriptions: { mon: { 'Barbell Bench Press': { sets: 4, reps: '5', weight: 105 } } },
  };
  const legacyBuilt = buildPlanJsonV3(legacy);
  const legacyParsed = parsePlanJson(legacyBuilt.json);
  const legacyRows = expandSetPlanForPreview({
    program: legacyParsed.program, weekKey: '1', dayKey: 'mon', sessionDate: '2026-12-20',
    trainingMaxes: [], equipment: undefined, context: { programId: legacyParsed.program.id },
  }).blocks[0].sets;
  assert.equal(legacyRows.length, 4);
  assert.equal(legacyRows.every((row) => row.class === 'working' && row.appliedLoadKg === 105 && row.reps === 5), true);
  assert.equal(legacyRows.map((row) => accountPerformedSet(performedFromPreview(row, { reps: 5 }))).reduce((total, row) => total + row.volumeKg, 0), 2100);
});

test('M2 authoring, expansion, accounting and JSON roundtrip remain bounded on a large synthetic plan', () => {
  const empty = { version: 2, days: { mon: [], tue: [], wed: [], thu: [], fri: [], sat: [], sun: [] } };
  const factory = createDeterministicIdFactory('large');
  let plan = empty;
  for (let blockIndex = 0; blockIndex < 8; blockIndex += 1) {
    const added = applySetPlanOperation(plan, {
      type: 'add-block', dayKey: 'mon', templateId: 'straight',
      exerciseId: `synthetic_exercise_${blockIndex}`, exerciseName: `Synthetic Exercise ${blockIndex + 1}`,
      parameters: { setCount: 20, loadKg: 100 + blockIndex, reps: 5 },
    }, { idFactory: factory });
    assert.equal(added.ok, true, JSON.stringify(added.issues));
    plan = added.plan;
  }
  const program = { id: 'prog_m2_large', name: 'Large Synthetic Plan', totalWeeks: 12, prescriptionPlan: plan };
  const t0 = performance.now();
  const built = buildPlanJsonV3(program, { exportedAt: '2026-12-20T00:00:00.000Z' });
  assert.equal(built.ok, true, JSON.stringify(built.errors));
  const parseMs = performance.now() - t0;
  const t1 = performance.now();
  const parsed = parsePlanJson(built.json);
  assert.equal(parsed.ok, true, JSON.stringify(parsed.errors));
  assert.deepEqual(parsed.plan, built.plan);
  const jsonMs = performance.now() - t1;
  const t2 = performance.now();
  const expanded = expandSetPlanForPreview({
    program: parsed.program, weekKey: '1', dayKey: 'mon', sessionDate: '2026-12-20',
    trainingMaxes: [], equipment: undefined, context: { programId: parsed.program.id },
  });
  assert.equal(expanded.ok, true, JSON.stringify(expanded.errors));
  const expandMs = performance.now() - t2;
  assert.equal(expanded.summary.setCount, 160);
  assert.equal(expanded.summary.workingSetCount, 160);
  assert.equal(expanded.summary.blockCount, 8);
  const accounted = accountPerformedSets(expanded.blocks.flatMap((block) => block.sets.map((set) => performedFromPreview(set, { reps: 5 }))));
  assert.equal(accounted.totals.workingSets, 160);
  assert.equal(accounted.totals.volumeKg, 5 * 20 * (100 + 101 + 102 + 103 + 104 + 105 + 106 + 107));
  assert.ok(parseMs < 500, `JSON build bounded: ${parseMs.toFixed(1)}ms`);
  assert.ok(jsonMs < 500, `JSON parse bounded: ${jsonMs.toFixed(1)}ms`);
  assert.ok(expandMs < 500, `expansion bounded: ${expandMs.toFixed(1)}ms`);
  const metadata = { parseMs: Math.round(parseMs * 100) / 100, jsonMs: Math.round(jsonMs * 100) / 100, expandMs: Math.round(expandMs * 100) / 100 };
  assert.equal(Object.keys(metadata).length, 3);
});
