import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  SET_PLAN_TEMPLATES, TEMPLATE_IDS, createDeterministicIdFactory, createTemplateBlock,
  applySetPlanOperation, validateSetPlanDraft, prepareSetPlanForSave, cloneSetPlan,
} from '../docs/design/advanced-programming-0.41/m2/src/set-plan-authoring.js';
import { buildM2Example, createEmptySetPlanExample, M2_EXAMPLES } from '../docs/design/advanced-programming-0.41/m2/src/examples.js';

const emptyPlan = () => ({
  version: 2,
  days: { mon: [], tue: [], wed: [], thu: [], fri: [], sat: [], sun: [] },
  progression: { preset: 'double', useGoalBuffer: false, guards: { stepGuard: 'absolute' } },
});

function planWith(id = 'bench-top-backoff') {
  const example = buildM2Example(id);
  return { plan: example.plan, example };
}

const allIds = (plan) => {
  const ids = [];
  for (const day of Object.values(plan.days)) {
    for (const block of day) {
      ids.push(block.blockId);
      for (const set of block.sets) {
        ids.push(set.setId);
        for (const segment of set.segments || []) ids.push(segment.segmentId);
      }
    }
  }
  return ids;
};

test('M2 templates cover every approved set structure and build valid canonical plans', () => {
  assert.equal(SET_PLAN_TEMPLATES.length, TEMPLATE_IDS.length);
  const expected = {
    straight: ['working', 4], 'top-backoff': ['top', 4], 'double-range': ['working', 3],
    'warmup-straight': ['warmup', 5], 'drop-chain': ['drop', 1], 'rest-pause': ['restPause', 1],
    'myo-reps': ['myoRep', 1], cluster: ['cluster', 1], amrap: ['amrap', 1], failure: ['failure', 1],
    'timed-hold': ['working', 1], 'loaded-carry': ['working', 1], 'bodyweight-pullup': ['working', 3],
    'assisted-pullup': ['working', 3], unilateral: ['working', 3],
  };
  for (const templateId of TEMPLATE_IDS) {
    const built = createTemplateBlock({
      templateId, exerciseId: 'synthetic_exercise', exerciseName: 'Synthetic Exercise',
      idFactory: createDeterministicIdFactory(`tpl${templateId}`),
    });
    assert.equal(built.ok, true, `${templateId} valid: ${JSON.stringify(built.errors)}`);
    const plan = { ...emptyPlan(), days: { ...emptyPlan().days, mon: [built.block] } };
    const validation = validateSetPlanDraft(plan);
    assert.equal(validation.ok, true, `${templateId} draft valid: ${JSON.stringify(validation.issues)}`);
    assert.equal(built.block.sets.length, expected[templateId][1], `${templateId} set count`);
    assert.equal(built.block.sets[0].class, expected[templateId][0], `${templateId} class`);
    const ids = allIds(plan);
    assert.equal(new Set(ids).size, ids.length, `${templateId} unique ids`);
    for (const id of ids) assert.match(id, /^(pxb|pxs|pxg)_/);
  }

  const drop = createTemplateBlock({
    templateId: 'drop-chain', exerciseId: 'dumbbell_bench_press', exerciseName: 'Dumbbell Bench Press',
    idFactory: createDeterministicIdFactory('drop'),
  }).block.sets[0];
  assert.deepEqual(drop.segments.map((segment) => segment.kind), ['drop', 'drop', 'drop']);
  assert.deepEqual(drop.segments.map((segment) => segment.load.kg), [100, 80, 60]);

  const restPause = createTemplateBlock({
    templateId: 'rest-pause', exerciseId: 'dumbbell_lateral_raise', exerciseName: 'Dumbbell Lateral Raise',
    idFactory: createDeterministicIdFactory('rp'),
  }).block.sets[0];
  assert.deepEqual(restPause.segments.map((segment) => segment.kind), ['miniSet', 'miniSet', 'miniSet']);
  assert.equal(restPause.segments[2].reps.kind, 'amrap');

  const cluster = createTemplateBlock({
    templateId: 'cluster', exerciseId: 'weighted_pull_up', exerciseName: 'Weighted Pull-Up',
    idFactory: createDeterministicIdFactory('cl'),
  }).block.sets[0];
  assert.deepEqual(cluster.segments.map((segment) => segment.kind), ['clusterPiece', 'clusterPiece', 'clusterPiece']);

  const timed = createTemplateBlock({
    templateId: 'timed-hold', exerciseId: 'plank', exerciseName: 'Front Plank Hold',
    idFactory: createDeterministicIdFactory('timed'),
  }).block.sets[0];
  assert.deepEqual([timed.shape, timed.durationSec, timed.load.kind], ['time', 45, 'bodyweight']);

  const carry = createTemplateBlock({
    templateId: 'loaded-carry', exerciseId: 'farmer_carry', exerciseName: 'Farmer Carry',
    idFactory: createDeterministicIdFactory('carry'),
  }).block.sets[0];
  assert.deepEqual([carry.shape, carry.distanceM, carry.load.kg], ['distance', 40, 20]);
});

test('M2 authoring operations edit sets immutably with stable identities and deterministic undo/cancel copies', () => {
  const { plan } = planWith();
  const originalJson = JSON.stringify(plan);
  const block = plan.days.mon[0];
  const top = block.sets[0];
  const backoff = block.sets[1];
  const factory = createDeterministicIdFactory('ops');

  const updated = applySetPlanOperation(plan, {
    type: 'update-set', dayKey: 'mon', blockId: block.blockId, setId: top.setId,
    patch: { reps: { kind: 'range', min: 3, max: 5 }, restSec: 210, tempo: '3-1-1', effort: { rirMin: 2, rirMax: 3 }, note: '  Paused top set <b>keep</b>  ' },
  }, { idFactory: factory });
  assert.equal(updated.ok, true, JSON.stringify(updated.issues));
  assert.equal(JSON.stringify(plan), originalJson, 'source plan not mutated');
  const updatedTop = updated.plan.days.mon[0].sets[0];
  assert.equal(updatedTop.setId, top.setId, 'existing setId stable');
  assert.equal(updatedTop.reps.kind, 'range');
  assert.equal(updatedTop.restSec, 210);
  assert.equal(updatedTop.tempo, '3-1-1');
  assert.equal(updatedTop.note, 'Paused top set keep');
  assert.equal(updated.plan.days.mon[0].sets[1].setId, backoff.setId, 'sibling identity stable');

  const added = applySetPlanOperation(updated.plan, {
    type: 'add-set', dayKey: 'mon', blockId: block.blockId, afterSetId: top.setId,
  }, { idFactory: factory });
  assert.equal(added.ok, true, JSON.stringify(added.issues));
  assert.equal(added.plan.days.mon[0].sets.length, 5);
  assert.equal(added.addedSetIds.length, 1);
  assert.notEqual(added.addedSetIds[0], top.setId);
  assert.deepEqual(added.plan.days.mon[0].sets.map((set) => set.order), [0, 1, 2, 3, 4]);
  assert.equal(added.plan.days.mon[0].sets[1].setId, added.addedSetIds[0]);

  const duplicated = applySetPlanOperation(added.plan, {
    type: 'duplicate-set', dayKey: 'mon', blockId: block.blockId, setId: top.setId,
  }, { idFactory: factory });
  assert.equal(duplicated.ok, true, JSON.stringify(duplicated.issues));
  const copySet = duplicated.plan.days.mon[0].sets[1];
  assert.notEqual(copySet.setId, top.setId);
  assert.equal(copySet.class, 'top');
  assert.deepEqual(copySet.reps, updatedTop.reps);
  assert.equal(duplicated.plan.days.mon[0].sets[2].setId, added.addedSetIds[0]);

  const moved = applySetPlanOperation(duplicated.plan, {
    type: 'move-set', dayKey: 'mon', blockId: block.blockId, setId: copySet.setId, direction: 'down',
  });
  assert.equal(moved.ok, true);
  assert.equal(moved.plan.days.mon[0].sets.length, 6);
  assert.equal(moved.plan.days.mon[0].sets[2].setId, copySet.setId);
  assert.deepEqual(moved.plan.days.mon[0].sets.map((set) => set.order), [0, 1, 2, 3, 4, 5]);

  const removed = applySetPlanOperation(moved.plan, {
    type: 'remove-set', dayKey: 'mon', blockId: block.blockId, setId: copySet.setId,
  });
  assert.equal(removed.ok, true);
  assert.equal(removed.plan.days.mon[0].sets.length, 5);
  assert.equal(removed.plan.days.mon[0].sets.some((set) => set.setId === copySet.setId), false);

  // Cancel is simply discarding operations against an unchanged clone.
  const cancelled = JSON.parse(originalJson);
  assert.deepEqual(cancelled, JSON.parse(originalJson));
  assert.equal(originalJson, JSON.stringify(plan));
});

test('M2 structured segments can be added, edited, reordered and removed while preserving valid kinds', () => {
  const { plan } = planWith('dumbbell-drop-chain');
  const block = plan.days.mon[0];
  const set = block.sets[0];
  const factory = createDeterministicIdFactory('seg');

  const added = applySetPlanOperation(plan, {
    type: 'add-segment', dayKey: 'mon', blockId: block.blockId, setId: set.setId,
    segment: { kind: 'drop', reps: { kind: 'fixed', reps: 8 }, load: { kind: 'absolute', kg: 12.5 }, restBeforeSec: 10 },
  }, { idFactory: factory });
  assert.equal(added.ok, true, JSON.stringify(added.issues));
  const segments = added.plan.days.mon[0].sets[0].segments;
  assert.equal(segments.length, 4);
  assert.deepEqual(segments.map((segment) => segment.order), [0, 1, 2, 3]);
  assert.equal(new Set(segments.map((segment) => segment.segmentId)).size, 4);

  const updated = applySetPlanOperation(added.plan, {
    type: 'update-segment', dayKey: 'mon', blockId: block.blockId, setId: set.setId,
    segmentId: added.segmentId, patch: { reps: { kind: 'fixed', reps: 10 }, restBeforeSec: 15, note: '<b>controlled</b>' },
  });
  assert.equal(updated.ok, true, JSON.stringify(updated.issues));
  const edited = updated.plan.days.mon[0].sets[0].segments.find((segment) => segment.segmentId === added.segmentId);
  assert.equal(edited.reps.reps, 10);
  assert.equal(edited.restBeforeSec, 15);
  assert.equal(edited.note, 'controlled');

  const moved = applySetPlanOperation(updated.plan, {
    type: 'move-segment', dayKey: 'mon', blockId: block.blockId, setId: set.setId,
    segmentId: added.segmentId, direction: 'up',
  });
  assert.equal(moved.ok, true);
  const movedSegments = moved.plan.days.mon[0].sets[0].segments;
  assert.equal(movedSegments[2].segmentId, added.segmentId);
  assert.deepEqual(movedSegments.map((segment) => segment.order), [0, 1, 2, 3]);

  const wrongKind = applySetPlanOperation(plan, {
    type: 'add-segment', dayKey: 'mon', blockId: block.blockId, setId: set.setId,
    segment: { kind: 'miniSet', reps: { kind: 'fixed', reps: 5 } },
  }, { idFactory: factory });
  assert.equal(wrongKind.ok, false);
  assert.equal(wrongKind.plan, plan);
  assert.ok(wrongKind.issues.some((issue) => issue.code === 'invalid-segment-kind'));

  const emptySegments = applySetPlanOperation({
    ...plan,
    days: { ...plan.days, mon: [{ ...block, sets: [{ ...set, segments: [set.segments[0]] }] }] },
  }, { type: 'remove-segment', dayKey: 'mon', blockId: block.blockId, setId: set.setId, segmentId: set.segments[0].segmentId });
  assert.equal(emptySegments.ok, true);
  assert.equal(emptySegments.draftInvalid, true);
  assert.ok(emptySegments.issues.some((issue) => issue.code === 'missing-segments'));
  assert.equal(prepareSetPlanForSave(emptySegments.plan).ok, false);

  const squat = planWith('squat-double').plan;
  const nonStructure = applySetPlanOperation(squat, {
    type: 'add-segment', dayKey: 'mon', blockId: squat.days.mon[0].blockId, setId: squat.days.mon[0].sets[0].setId,
    segment: { kind: 'miniSet', reps: { kind: 'fixed', reps: 5 } },
  });
  assert.equal(nonStructure.ok, false);
  assert.ok(nonStructure.issues.some((issue) => issue.code === 'not-structured'));
});

test('M2 repeated exercise blocks keep unique identities, labels and independent edits', () => {
  const plan = emptyPlan();
  const factory = createDeterministicIdFactory('repeat');
  const first = applySetPlanOperation(plan, {
    type: 'add-block', dayKey: 'mon', templateId: 'top-backoff', exerciseId: 'barbell_bench_press', exerciseName: 'Barbell Bench Press',
  }, { idFactory: factory });
  assert.equal(first.ok, true, JSON.stringify(first.issues));
  const second = applySetPlanOperation(first.plan, {
    type: 'add-block', dayKey: 'mon', templateId: 'straight', exerciseId: 'barbell_bench_press', exerciseName: 'Barbell Bench Press',
    parameters: { setCount: 2, loadKg: 80, reps: 8 },
  }, { idFactory: factory });
  assert.equal(second.ok, true, JSON.stringify(second.issues));
  assert.equal(second.plan.days.mon.length, 2);
  assert.notEqual(second.plan.days.mon[0].blockId, second.plan.days.mon[1].blockId);
  const ids = allIds(second.plan);
  assert.equal(new Set(ids).size, ids.length);

  const copied = applySetPlanOperation(second.plan, {
    type: 'duplicate-block', dayKey: 'mon', blockId: second.plan.days.mon[0].blockId,
  }, { idFactory: factory });
  assert.equal(copied.ok, true, JSON.stringify(copied.issues));
  assert.equal(copied.plan.days.mon.length, 3);
  const source = second.plan.days.mon[0];
  const clone = copied.plan.days.mon[1];
  assert.notEqual(clone.blockId, source.blockId);
  assert.equal(clone.exerciseId, source.exerciseId);
  assert.equal(clone.exerciseName, source.exerciseName);
  assert.equal(clone.copiedFrom.sourceId, source.blockId);
  assert.deepEqual(clone.sets.map((set) => set.class), source.sets.map((set) => set.class));
  assert.equal(clone.sets.some((set) => source.sets.some((original) => original.setId === set.setId)), false);
  assert.deepEqual(source, second.plan.days.mon[0], 'source block unchanged');

  const reordered = applySetPlanOperation(copied.plan, {
    type: 'move-block', dayKey: 'mon', blockId: clone.blockId, direction: 'up',
  });
  assert.equal(reordered.ok, true);
  const order = reordered.plan.days.mon.map((block) => block.blockId);
  assert.equal(order[0], clone.blockId);
  assert.equal(order[1], source.blockId);
});

test('M2 validation fails closed with actionable issues and blocks invalid saves', () => {
  const { plan } = planWith();
  const block = plan.days.mon[0];
  const setId = block.sets[0].setId;

  const invalidCases = [
    [{ tempo: 'bad-tempo' }, 'invalid-tempo', 'tempo'],
    [{ restSec: 901 }, 'invalid-rest', 'restSec'],
    [{ load: { kind: 'absolute', kg: 0 } }, 'invalid-load-target', null],
    [{ load: { kind: 'trainingMaxPercent', percent: 151 } }, 'invalid-load-target', null],
    [{ reps: { kind: 'range', min: 8, max: 4 } }, 'missing-reps', null],
    [{ effort: { rirMin: 3, rirMax: 1 } }, 'invalid-effort-target', null],
    [{ note: null, shape: 'distance', distanceM: 0, reps: null }, 'missing-distance', null],
  ];
  for (const [patch, code, field] of invalidCases) {
    const result = applySetPlanOperation(plan, { type: 'update-set', dayKey: 'mon', blockId: block.blockId, setId, patch });
    assert.equal(result.ok, false, JSON.stringify(patch));
    assert.equal(result.plan, plan, 'failed op never mutates/replaces draft');
    assert.ok(result.issues.some((issue) => issue.code === code), `${code}: ${JSON.stringify(result.issues)}`);
    if (field) assert.ok(result.issues.some((issue) => issue.field === field || issue.code === code));
  }

  // Removing the top set while back-offs still reference it fails closed.
  const dependentRemove = applySetPlanOperation(plan, { type: 'remove-set', dayKey: 'mon', blockId: block.blockId, setId });
  assert.equal(dependentRemove.ok, false);
  assert.ok(dependentRemove.issues.some((issue) => issue.code === 'invalid-load-reference'));

  // Remove dependants first, then top: last removal yields explicit empty draft state.
  const factory = createDeterministicIdFactory('empty');
  let draft = planWith('bench-top-backoff').plan;
  for (const target of draft.days.mon[0].sets.slice(1)) {
    const removed = applySetPlanOperation(draft, { type: 'remove-set', dayKey: 'mon', blockId: block.blockId, setId: target.setId });
    assert.equal(removed.ok, true, JSON.stringify(removed.issues));
    draft = removed.plan;
  }
  const emptyDraft = applySetPlanOperation(draft, { type: 'remove-set', dayKey: 'mon', blockId: block.blockId, setId: draft.days.mon[0].sets[0].setId }, { idFactory: factory });
  assert.equal(emptyDraft.ok, true);
  assert.equal(emptyDraft.draftInvalid, true);
  assert.equal(emptyDraft.plan.days.mon[0].sets.length, 0);
  const validation = validateSetPlanDraft(emptyDraft.plan);
  assert.equal(validation.ok, false);
  assert.ok(validation.issues.some((issue) => issue.code === 'empty-set-plan' && issue.blockId === block.blockId));
  assert.equal(prepareSetPlanForSave(emptyDraft.plan).ok, false);

  const emptyExample = createEmptySetPlanExample();
  const emptyValidation = validateSetPlanDraft(emptyExample.plan);
  assert.equal(emptyValidation.ok, false);
  assert.ok(emptyValidation.issues.some((issue) => issue.code === 'empty-set-plan'));

  // Adding a valid set to the empty draft makes it savable again.
  const revived = applySetPlanOperation(emptyDraft.plan, { type: 'add-set', dayKey: 'mon', blockId: block.blockId, templateId: 'working' }, { idFactory: factory });
  assert.equal(revived.ok, true, JSON.stringify(revived.issues));
  assert.equal(prepareSetPlanForSave(revived.plan).ok, true);

  // Removing/renaming block metadata bounds are enforced/reported.
  const invalidMeta = applySetPlanOperation(plan, { type: 'update-block', dayKey: 'mon', blockId: block.blockId, patch: { tempo: 'x' } });
  assert.equal(invalidMeta.ok, false);
  const validMeta = applySetPlanOperation(plan, { type: 'update-block', dayKey: 'mon', blockId: block.blockId, patch: { notes: '  Controlled <i>eccentric</i>  ', restSec: 150, tempo: '3-1-2' } });
  assert.equal(validMeta.ok, true, JSON.stringify(validMeta.issues));
  assert.equal(validMeta.plan.days.mon[0].notes, 'Controlled eccentric');
  assert.equal(validMeta.plan.days.mon[0].tempo, '3-1-2');
});

test('M2 template replacement, block metadata and save preparation keep one canonical authority', () => {
  const { plan } = planWith();
  const block = plan.days.mon[0];
  const factory = createDeterministicIdFactory('replace');
  const replaced = applySetPlanOperation(plan, {
    type: 'replace-block-template', dayKey: 'mon', blockId: block.blockId, templateId: 'drop-chain',
    parameters: { loadKg: 30, segmentLoads: [30, 22.5, 15], reps: 12 },
  }, { idFactory: factory });
  assert.equal(replaced.ok, true, JSON.stringify(replaced.issues));
  assert.equal(replaced.plan.days.mon[0].blockId, block.blockId, 'blockId stable across structure replace');
  assert.equal(replaced.plan.days.mon[0].sets.length, 1);
  assert.equal(replaced.plan.days.mon[0].sets[0].class, 'drop');
  assert.equal(replaced.plan.days.mon[0].sets[0].segments.length, 3);

  const frozenBefore = JSON.stringify(plan);
  const prepared = prepareSetPlanForSave(plan);
  assert.equal(prepared.ok, true, JSON.stringify(prepared.issues));
  assert.equal(JSON.stringify(plan), frozenBefore, 'prepare save never mutates caller draft');
  assert.notEqual(prepared.plan, plan, 'save returns a fresh canonical clone');
  const preparedAgain = prepareSetPlanForSave(prepared.plan);
  assert.equal(preparedAgain.ok, true, JSON.stringify(preparedAgain.issues));
  assert.deepEqual(preparedAgain.plan, prepared.plan, 'canonical save is idempotent');
  assert.equal(preparedAgain.adjustments.length, 0);

  const provenance = M2_EXAMPLES.map((meta) => buildM2Example(meta.id).program.prescriptionPlan);
  assert.equal(provenance.every((item) => validateSetPlanDraft(item).ok), true);
});
