import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  LOAD_TARGET_KINDS, SEGMENT_LOAD_KINDS, REP_TARGET_KINDS, EFFORT_AUTHORING_MODES,
  effortFormValues, effortFromForm, switchEffortInputMode, formatEffortForDisplay,
  loadFormValues, loadTargetFromForm, repTargetToForm, repTargetFromForm,
  segmentFormValuesFor, segmentPatchFromForm, setFormValuesFor, setPatchFromForm,
  blockFormValuesFor, blockPatchFromForm,
} from '../docs/design/advanced-programming-0.41/m2/src/set-plan-fields.js';
import {
  createDeterministicIdFactory, applySetPlanOperation, prepareSetPlanForSave, validateSetPlanDraft,
} from '../docs/design/advanced-programming-0.41/m2/src/set-plan-authoring.js';
import { expandSetPlanForPreview } from '../docs/design/advanced-programming-0.41/m2/src/set-plan-expansion.js';
import { buildPlanJsonV3, parsePlanJson } from '../docs/design/advanced-programming-0.41/m2/src/set-plan-json.js';
import {
  M2_EXAMPLES, buildM2Example, SYNTHETIC_LOAD_CONVENTIONS, SYNTHETIC_EQUIPMENT, SYNTHETIC_TMS,
} from '../docs/design/advanced-programming-0.41/m2/src/examples.js';
import { accountPerformedSet } from '../docs/design/advanced-programming-0.41/m1/src/progression/set-accounting.js';

const DAY = 'mon';
const factory = () => createDeterministicIdFactory('corr');
const CLONE = (value) => JSON.parse(JSON.stringify(value));

test('M2 segment editor converts and preserves every typed load target and rep shape', () => {
  const refSetId = 'pxs_0_ref1';
  const cases = [
    [{ kind: 'absolute', kg: 42.5 }, 'absolute', { kind: 'absolute', kg: 42.5 }],
    [{ kind: 'trainingMaxPercent', percent: 80, trainingMaxId: 'tm_0_bench120' }, 'trainingMaxPercent', { kind: 'trainingMaxPercent', percent: 80, trainingMaxId: 'tm_0_bench120' }],
    [{ kind: 'oneRmPercent', percent: 75 }, 'oneRmPercent', { kind: 'oneRmPercent', percent: 75 }],
    [{ kind: 'percentOfSet', refSetId, percent: 85 }, 'percentOfSet', { kind: 'percentOfSet', refSetId, percent: 85 }],
    [{ kind: 'relativeToSet', refSetId, offsetKg: -10 }, 'relativeToSet', { kind: 'relativeToSet', refSetId, offsetKg: -10 }],
    [{ kind: 'relativeToSet', refSetId, offsetPercent: 10 }, 'relativeToSet', { kind: 'relativeToSet', refSetId, offsetPercent: 10 }],
    [{ kind: 'bodyweight' }, 'bodyweight', { kind: 'bodyweight' }],
    [{ kind: 'addedLoad', kg: 10.5 }, 'addedLoad', { kind: 'addedLoad', kg: 10.5 }],
    [{ kind: 'assisted', assistKg: 20 }, 'assisted', { kind: 'assisted', assistKg: 20 }],
    [{ kind: 'assisted', band: 'M' }, 'assisted', { kind: 'assisted', band: 'M' }],
    [{ kind: 'banded', band: 'H', resistanceKg: 20 }, 'banded', { kind: 'banded', band: 'H', resistanceKg: 20 }],
    [{ kind: 'previous', fallback: 'bodyweight' }, 'previous', { kind: 'previous', fallback: 'bodyweight' }],
    [{ kind: 'unspecified' }, 'inherited', { kind: 'unspecified' }],
    [null, 'inherited', null],
  ];
  for (const [load, expectedKind, expectedLoad] of cases) {
    const segment = {
      segmentId: 'pxg_0_case', order: 0, kind: 'drop', load,
      reps: { kind: 'range', min: 6, max: 8 }, restBeforeSec: 15, note: 'before',
    };
    const form = segmentFormValuesFor(segment, 'reps');
    assert.equal(form.loadKind, expectedKind, `display kind for ${JSON.stringify(load)}`);
    assert.equal(form.repsKind, 'range');
    assert.equal(form.repsMin, '6');
    assert.equal(form.repsMax, '8');
    const parsed = segmentPatchFromForm({ ...form, note: 'after', repsMax: '10' }, segment, 'reps');
    assert.equal(parsed.ok, true, JSON.stringify(parsed.issues));
    assert.deepEqual(parsed.patch.load, expectedLoad, `typed load preserved for ${JSON.stringify(load)}`);
    assert.deepEqual(parsed.patch.reps, { kind: 'range', min: 6, max: 10 });
    assert.equal(parsed.patch.note, 'after');
    assert.equal(parsed.patch.restBeforeSec, 15);
  }

  // Shape-aware segment editors for time and distance parents.
  const timedForm = segmentFormValuesFor({ segmentId: 'pxg_0_t', kind: 'miniSet', load: null, durationSec: 30 }, 'time');
  assert.equal(timedForm.repsKind, 'fixed');
  assert.equal(timedForm.durationSec, '30');
  const timedPatch = segmentPatchFromForm({ ...timedForm, durationSec: '45' }, null, 'time');
  assert.equal(timedPatch.ok, true);
  assert.deepEqual(timedPatch.patch, { kind: 'miniSet', load: null, durationSec: 45, restBeforeSec: null, note: null });
  const distanceForm = segmentFormValuesFor({ segmentId: 'pxg_0_d', kind: 'miniSet', load: { kind: 'absolute', kg: 10 }, distanceM: 40 }, 'distance');
  const distancePatch = segmentPatchFromForm({ ...distanceForm, distanceM: '50' }, { load: { kind: 'absolute', kg: 10 } }, 'distance');
  assert.equal(distancePatch.ok, true);
  assert.equal(distancePatch.patch.distanceM, 50);
  assert.deepEqual(distancePatch.patch.load, { kind: 'absolute', kg: 10 });
  assert.equal(SEGMENT_LOAD_KINDS.includes('inherited'), true);
  assert.equal(SEGMENT_LOAD_KINDS.includes('unspecified'), false);
  assert.equal(LOAD_TARGET_KINDS.includes('oneRmPercent'), true);
});

test('M2 rep target conversion preserves fixed/range/AMRAP/legacy text', () => {
  const targets = [
    { kind: 'fixed', reps: 8 },
    { kind: 'range', min: 6, max: 10 },
    { kind: 'amrap', min: 5, cap: 12 },
    { kind: 'amrap', min: 5, cap: null },
    { kind: 'legacy', text: '8-12 each side' },
  ];
  for (const target of targets) {
    const form = repTargetToForm(target);
    const parsed = repTargetFromForm(form);
    assert.equal(parsed.ok, true, JSON.stringify(target));
    assert.deepEqual(parsed.target, target);
  }
  assert.equal(repTargetFromForm({ repsKind: 'fixed', reps: '' }).ok, false);
  assert.equal(repTargetFromForm({ repsKind: 'range', repsMin: '10', repsMax: '5' }).ok, false);
  assert.equal(repTargetFromForm({ repsKind: 'amrap', repsMin: '5', repsCap: '3' }).ok, false);
  assert.equal(repTargetFromForm({ repsKind: 'legacy', repsText: '   ' }).ok, false);
  assert.equal(REP_TARGET_KINDS.includes('legacy'), true);
});

test('M2 explicit RIR/RPE authoring converts canonically, validates and toggles without losing effort', () => {
  assert.deepEqual(EFFORT_AUTHORING_MODES, ['rir', 'rpe']);
  assert.deepEqual(effortFromForm({ effortMode: 'rir', effortMin: '1', effortMax: '2' }).target, { rirMin: 1, rirMax: 2 });
  assert.deepEqual(effortFromForm({ effortMode: 'rpe', effortMin: '8', effortMax: '9' }).target, { rirMin: 1, rirMax: 2 });
  assert.deepEqual(effortFromForm({ effortMode: 'rpe', effortMin: '8.5', effortMax: '9.5' }).target, { rirMin: 0.5, rirMax: 1.5 });
  assert.deepEqual(effortFormValues({ rirMin: 1, rirMax: 2 }, 'rpe'), { effortMode: 'rpe', effortMin: '8', effortMax: '9' });
  assert.deepEqual(effortFormValues({ rpeMin: 8, rpeMax: 9 }, 'rir'), { effortMode: 'rir', effortMin: '1', effortMax: '2' });
  assert.equal(formatEffortForDisplay({ rirMin: 1, rirMax: 2 }), '1–2 RIR · 8–9 RPE');

  for (const invalid of [
    { effortMode: 'rpe', effortMin: '5', effortMax: '8' },
    { effortMode: 'rpe', effortMin: '8', effortMax: '10.5' },
    { effortMode: 'rpe', effortMin: '9', effortMax: '8' },
    { effortMode: 'rpe', effortMin: '8.25', effortMax: '9' },
    { effortMode: 'rir', effortMin: '0', effortMax: '5' },
    { effortMode: 'rir', effortMin: '2', effortMax: '1' },
    { effortMode: 'rir', effortMin: '1', effortMax: '2.25' },
    { effortMode: 'rir', effortMin: '1', effortMax: '' },
    { effortMode: 'rpe', effortMin: '', effortMax: '9' },
  ]) {
    const parsed = effortFromForm(invalid);
    assert.equal(parsed.ok, false, `rejects ${JSON.stringify(invalid)}`);
    assert.equal(parsed.issues[0].code, 'invalid-effort-target');
  }
  assert.deepEqual(effortFromForm({ effortMode: 'rir', effortMin: '', effortMax: '' }), { ok: true, target: null, issues: [] });

  const rirValues = { effortMode: 'rir', effortMin: '1.5', effortMax: '2.5' };
  const asRpe = switchEffortInputMode(rirValues, 'rpe');
  assert.equal(asRpe.effortMode, 'rpe');
  assert.equal(asRpe.effortMin, '7.5');
  assert.equal(asRpe.effortMax, '8.5');
  const backToRir = switchEffortInputMode(asRpe, 'rir');
  assert.equal(backToRir.effortMin, '1.5');
  assert.equal(backToRir.effortMax, '2.5');
  const invalidToggled = switchEffortInputMode({ effortMode: 'rir', effortMin: '9', effortMax: '1' }, 'rpe');
  assert.deepEqual(invalidToggled, { effortMode: 'rpe', effortMin: '9', effortMax: '1' });
  const blanksToggled = switchEffortInputMode({ effortMode: 'rir', effortMin: '', effortMax: '' }, 'rpe');
  assert.deepEqual(blanksToggled, { effortMode: 'rpe', effortMin: '', effortMax: '' });

  // Per-set form applies canonical RIR from RPE entry and rejects invalid values.
  const example = buildM2Example('squat-double');
  const set = example.plan.days.mon[0].sets[0];
  const form = setFormValuesFor(set, { effortMode: 'rpe' });
  assert.equal(form.effortMode, 'rpe');
  const rpePatch = setPatchFromForm({ ...form, effortMin: '7.5', effortMax: '9', note: 'RPE authored' }, set);
  assert.equal(rpePatch.ok, true, JSON.stringify(rpePatch.issues));
  assert.deepEqual(rpePatch.patch.effort, { rirMin: 1, rirMax: 2.5 });
  assert.deepEqual(rpePatch.patch.load, set.load);
  const badPatch = setPatchFromForm({ ...form, effortMin: '11', effortMax: '9' }, set);
  assert.equal(badPatch.ok, false);
  assert.equal(badPatch.patch, null);
  assert.equal(badPatch.issues[0].code, 'invalid-effort-target');
});

test('M2 typed segment loads survive edit, save, duplicate, reorder, export/import, preview and Undo', () => {
  const example = buildM2Example('bench-top-backoff');
  const factoryIds = factory();
  const blockId = example.plan.days.mon[0].blockId;
  const topId = example.plan.days.mon[0].sets[0].setId;
  const dropId = example.plan.days.mon[0].sets[1].setId;
  const original = CLONE(example.plan);
  const undoStack = [CLONE(example.plan)];

  // Convert a back-off to a drop set; the model creates one inherited segment.
  const converted = applySetPlanOperation(example.plan, {
    type: 'update-set', dayKey: DAY, blockId, setId: dropId, patch: { class: 'drop' },
  }, { idFactory: factoryIds });
  assert.equal(converted.ok, true, JSON.stringify(converted.issues));
  undoStack.push(CLONE(converted.plan));
  let plan = converted.plan;
  let dropSet = plan.days.mon[0].sets[1];
  assert.equal(dropSet.segments.length, 1);
  assert.equal(dropSet.segments[0].load, null);

  // Segment 1: percent of the earlier top set.
  let form = segmentFormValuesFor(dropSet.segments[0], 'reps');
  let parsed = segmentPatchFromForm({
    ...form, loadKind: 'percentOfSet', loadRefSetId: topId, loadPercent: '80',
    repsKind: 'fixed', reps: '8', restBeforeSec: '15', note: 'Percent drop',
  }, dropSet.segments[0], 'reps');
  assert.equal(parsed.ok, true, JSON.stringify(parsed.issues));
  let op = applySetPlanOperation(plan, {
    type: 'update-segment', dayKey: DAY, blockId, setId: dropId,
    segmentId: dropSet.segments[0].segmentId, patch: parsed.patch,
  }, { idFactory: factoryIds });
  assert.equal(op.ok, true, JSON.stringify(op.issues));
  undoStack.push(CLONE(op.plan));
  plan = op.plan;

  // Segment 2: relative kg to the top set; segment 3 remains inherited (null).
  op = applySetPlanOperation(plan, {
    type: 'add-segment', dayKey: DAY, blockId, setId: dropId,
  }, { idFactory: factoryIds });
  assert.equal(op.ok, true, JSON.stringify(op.issues));
  const secondId = op.segment.segmentId;
  plan = op.plan;
  op = applySetPlanOperation(plan, {
    type: 'add-segment', dayKey: DAY, blockId, setId: dropId,
  }, { idFactory: factoryIds });
  assert.equal(op.ok, true, JSON.stringify(op.issues));
  const thirdId = op.segment.segmentId;
  plan = op.plan;
  dropSet = plan.days.mon[0].sets[1];
  assert.equal(dropSet.segments.length, 3);
  const secondSegment = dropSet.segments.find((segment) => segment.segmentId === secondId);
  form = segmentFormValuesFor(secondSegment, 'reps');
  parsed = segmentPatchFromForm({
    ...form, loadKind: 'relativeToSet', loadRefSetId: topId, loadRelativeMode: 'kg', loadRelativeValue: '-5',
    repsKind: 'range', repsMin: '6', repsMax: '8', restBeforeSec: '10',
  }, secondSegment, 'reps');
  assert.equal(parsed.ok, true, JSON.stringify(parsed.issues));
  op = applySetPlanOperation(plan, {
    type: 'update-segment', dayKey: DAY, blockId, setId: dropId, segmentId: secondId, patch: parsed.patch,
  }, { idFactory: factoryIds });
  assert.equal(op.ok, true, JSON.stringify(op.issues));
  undoStack.push(CLONE(op.plan));
  plan = op.plan;
  dropSet = plan.days.mon[0].sets[1];
  const firstSegment = dropSet.segments[0];
  assert.deepEqual(firstSegment.load, { kind: 'percentOfSet', refSetId: topId, percent: 80 });
  assert.deepEqual(dropSet.segments[1].load, { kind: 'relativeToSet', refSetId: topId, offsetKg: -5 });
  assert.equal(dropSet.segments[2].load, null);

  // Editing only reps/note preserves both typed segment loads.
  const beforeEdit = CLONE(plan);
  undoStack.push(CLONE(plan));
  dropSet = plan.days.mon[0].sets[1];
  const editForm = segmentFormValuesFor(dropSet.segments[0], 'reps');
  parsed = segmentPatchFromForm({ ...editForm, reps: '9', note: 'Edited note only' }, dropSet.segments[0], 'reps');
  assert.equal(parsed.ok, true, JSON.stringify(parsed.issues));
  assert.deepEqual(parsed.patch.load, firstSegment.load);
  op = applySetPlanOperation(plan, {
    type: 'update-segment', dayKey: DAY, blockId, setId: dropId, segmentId: firstSegment.segmentId, patch: parsed.patch,
  }, { idFactory: factoryIds });
  assert.equal(op.ok, true, JSON.stringify(op.issues));
  plan = op.plan;
  dropSet = plan.days.mon[0].sets[1];
  assert.deepEqual(dropSet.segments[0].load, { kind: 'percentOfSet', refSetId: topId, percent: 80 });
  assert.deepEqual(dropSet.segments[1].load, { kind: 'relativeToSet', refSetId: topId, offsetKg: -5 });
  assert.equal(dropSet.segments[2].load, null);
  assert.equal(dropSet.segments[0].reps.reps, 9);
  assert.equal(dropSet.segments[0].note, 'Edited note only');
  assert.equal(dropSet.segments[0].note.includes('<'), false);

  // Undo restores the exact prior plan snapshot (immutability).
  const savedBeforeUndo = undoStack.pop();
  assert.deepEqual(savedBeforeUndo, beforeEdit);
  assert.notDeepEqual(plan, savedBeforeUndo);

  // Duplicate set: fresh identities, typed segment loads preserved and internal refs remapped.
  op = applySetPlanOperation(plan, {
    type: 'duplicate-set', dayKey: DAY, blockId, setId: dropId,
  }, { idFactory: factoryIds });
  assert.equal(op.ok, true, JSON.stringify(op.issues));
  const duplicate = op.plan.days.mon[0].sets.find((set) => set.setId === op.setId);
  assert.notEqual(duplicate.setId, dropId);
  assert.deepEqual(duplicate.segments.map((segment) => segment.load?.kind ?? 'inherited'), ['percentOfSet', 'relativeToSet', 'inherited']);
  assert.equal(duplicate.segments[0].load.refSetId, topId, 'reference to an earlier set is preserved');
  assert.equal(new Set(duplicate.segments.map((segment) => segment.segmentId)).size, 3);
  assert.equal(duplicate.segments.some((segment) => dropSet.segments.some((old) => old.segmentId === segment.segmentId)), false);
  plan = op.plan;

  // Reorder a valid dependent set down while remaining after its reference set.
  const orderBefore = plan.days.mon[0].sets.map((set) => set.setId);
  op = applySetPlanOperation(plan, {
    type: 'move-set', dayKey: DAY, blockId, setId: dropId, direction: 'down',
  }, { idFactory: factoryIds });
  assert.equal(op.ok, true, JSON.stringify(op.issues));
  const movedDrop = op.plan.days.mon[0].sets.find((set) => set.setId === dropId);
  assert.deepEqual(movedDrop.segments.map((segment) => segment.load?.kind ?? 'inherited'), ['percentOfSet', 'relativeToSet', 'inherited']);
  assert.equal(op.plan.days.mon[0].sets.map((set) => set.setId).indexOf(dropId) > orderBefore.indexOf(dropId), true);
  plan = op.plan;

  // Trying to reorder a dependent set before its reference fails closed without data loss.
  const failingMove = applySetPlanOperation(plan, {
    type: 'move-set', dayKey: DAY, blockId, setId: dropId, toIndex: 0,
  }, { idFactory: factoryIds });
  assert.equal(failingMove.ok, false);
  assert.equal(failingMove.plan, plan);
  assert.ok(failingMove.issues.some((issue) => issue.code === 'invalid-load-reference'));

  // Save preparation, portable JSON export/import round-trip and preview keep typed loads.
  const saved = prepareSetPlanForSave(plan, { idFactory: factoryIds });
  assert.equal(saved.ok, true, JSON.stringify(saved.issues));
  assert.equal(validateSetPlanDraft(plan).ok, true);
  const validBlock = saved.plan.days.mon[0];
  const validDrop = validBlock.sets.find((set) => set.setId === dropId);
  assert.deepEqual(validDrop.segments.map((segment) => segment.load), [
    { kind: 'percentOfSet', refSetId: topId, percent: 80 },
    { kind: 'relativeToSet', refSetId: topId, offsetKg: -5 },
    null,
  ]);

  const program = { ...example.program, prescriptionPlan: saved.plan };
  const exported = buildPlanJsonV3(program, { exportedAt: '2026-12-20T00:00:00.000Z' });
  assert.equal(exported.ok, true);
  const imported = parsePlanJson(exported.json, { idFactory: factoryIds });
  assert.equal(imported.ok, true, JSON.stringify(imported.errors || []));
  assert.equal(imported.report.adjustmentCount, 0);
  const importedDrop = imported.plan.days.mon[0].sets.find((set) => set.setId === dropId);
  assert.deepEqual(importedDrop.segments.map((segment) => segment.load), validDrop.segments.map((segment) => segment.load));

  const preview = expandSetPlanForPreview({
    program: imported.program, weekKey: example.weekKey, dayKey: example.dayKey,
    sessionDate: example.sessionDate, trainingMaxes: example.trainingMaxes,
    loadConventions: example.loadConventions, equipment: example.equipment,
    context: { ...example.context, programId: imported.program.id },
  });
  assert.equal(preview.ok, true, JSON.stringify(preview.errors || []));
  const previewDrop = preview.blocks[0].sets.find((set) => set.setId === dropId);
  assert.deepEqual(previewDrop.segments.map((segment) => segment.loadTarget), [
    { kind: 'percentOfSet', refSetId: topId, percent: 80 },
    { kind: 'relativeToSet', refSetId: topId, offsetKg: -5 },
    null,
  ]);
  assert.equal(previewDrop.segments[0].status, 'resolved');
  assert.equal(previewDrop.segments[0].requestedLoadKg, 84, '80% of the applied 105 kg top set');
  assert.equal(previewDrop.segments[1].status, 'resolved');
  assert.equal(previewDrop.segments[1].requestedLoadKg, 100, '105 kg top set minus 5 kg');
  assert.equal(previewDrop.segments[2].status, previewDrop.status, 'inherited segment follows parent resolution');
  assert.equal(previewDrop.segments[2].appliedLoadKg, previewDrop.appliedLoadKg);
  assert.match(previewDrop.segments[2].loadSummary, /inherited/i);

  // Nothing mutated the original example plan.
  assert.deepEqual(CLONE(example.plan), original);
});

test('M2 block and set authoring exposes every supported canonical field and preserves it', () => {
  const example = buildM2Example('bench-top-backoff');
  const factoryIds = factory();
  const blockId = example.plan.days.mon[0].blockId;
  const block = example.plan.days.mon[0];
  const form = blockFormValuesFor(block);
  assert.equal(form.exerciseName, 'Barbell Bench Press');
  const parsed = blockPatchFromForm({
    ...form,
    notes: 'Updated block notes',
    alternatives: 'Dumbbell Bench Press, Machine Chest Press, Push-Up',
    restSec: '150',
    tempo: '3-1-1',
    groupId: 'grp_A1',
    groupKind: 'triSet',
    trainingMaxId: 'tm_0_bench120',
    deloadRuleJson: JSON.stringify({
      volumeReduce: 'percent', volumePercent: 40, loadReduce: 'percent', loadPercent: 12.5,
      effortCapRir: 3, durationWeeks: 2, cadenceWeeks: 4,
    }),
    progressionJson: JSON.stringify({
      preset: 'autoregulated', useGoalBuffer: true, guards: { stepGuard: 'absolute' },
    }),
    blockEffortMode: 'rpe', blockEffortMin: '8', blockEffortMax: '9',
  });
  assert.equal(parsed.ok, true, JSON.stringify(parsed.issues));
  assert.deepEqual(parsed.patch.alternatives, ['Dumbbell Bench Press', 'Machine Chest Press', 'Push-Up']);
  assert.deepEqual(parsed.patch.effortTarget, { rirMin: 1, rirMax: 2 });
  const updated = applySetPlanOperation(example.plan, {
    type: 'update-block', dayKey: DAY, blockId, patch: parsed.patch,
  }, { idFactory: factoryIds });
  assert.equal(updated.ok, true, JSON.stringify(updated.issues));
  const updatedBlock = updated.plan.days.mon[0];
  assert.equal(updatedBlock.notes, 'Updated block notes');
  assert.deepEqual(updatedBlock.alternatives, ['Dumbbell Bench Press', 'Machine Chest Press', 'Push-Up']);
  assert.equal(updatedBlock.restSec, 150);
  assert.equal(updatedBlock.tempo, '3-1-1');
  assert.equal(updatedBlock.groupId, 'grp_A1');
  assert.equal(updatedBlock.groupKind, 'triSet');
  assert.equal(updatedBlock.trainingMaxId, 'tm_0_bench120');
  assert.equal(updatedBlock.deloadRule.volumeReduce, 'percent');
  assert.equal(updatedBlock.deloadRule.volumePercent, 40);
  assert.equal(updatedBlock.deloadRule.loadPercent, 12.5);
  assert.equal(updatedBlock.deloadRule.effortCapRir, 3);
  assert.equal(updatedBlock.progression.preset, 'autoregulated');
  assert.equal(updatedBlock.progression.guards.stepGuard, 'absolute');
  assert.deepEqual(updatedBlock.effortTarget, { rirMin: 1, rirMax: 2 });

  // Conversion toggles preserve intended effort and canonical storage.
  const toggled = switchEffortInputMode({
    blockEffortMode: 'rpe', blockEffortMin: '8', blockEffortMax: '9',
  }, 'rir', 'blockEffort');
  assert.deepEqual(toggled, { blockEffortMode: 'rir', blockEffortMin: '1', blockEffortMax: '2' });

  // Clearing optional fields works and invalid values fail closed.
  const cleared = blockPatchFromForm({
    ...blockFormValuesFor(updatedBlock),
    notes: '', alternatives: '', restSec: '', tempo: '', groupId: '', groupKind: '',
    trainingMaxId: '', deloadRuleJson: '', progressionJson: '', blockEffortMode: 'rir', blockEffortMin: '', blockEffortMax: '',
  });
  assert.equal(cleared.ok, true, JSON.stringify(cleared.issues));
  const clearedPlan = applySetPlanOperation(updated.plan, {
    type: 'update-block', dayKey: DAY, blockId, patch: cleared.patch,
  }, { idFactory: factoryIds });
  assert.equal(clearedPlan.ok, true, JSON.stringify(clearedPlan.issues));
  const bareBlock = clearedPlan.plan.days.mon[0];
  for (const key of ['notes', 'alternatives', 'restSec', 'tempo', 'groupId', 'groupKind', 'trainingMaxId', 'deloadRule', 'progression', 'effortTarget']) {
    assert.equal(bareBlock[key] ?? null, null, `${key} cleared`);
  }
  for (const [field, value] of [
    ['restSec', '901'], ['tempo', 'bad'], ['groupId', 'has space'], ['groupKind', 'triset'],
    ['trainingMaxId', 'bad'], ['deloadRuleJson', '{"volumeReduce":"percent"}'],
    ['progressionJson', '{"preset":"unknown"}'], ['progressionJson', '{bad json'],
    ['blockEffortMin', '9'], ['exerciseName', '   '], ['exerciseId', 'has space'],
  ]) {
    const bad = blockPatchFromForm({ ...form, [field]: value });
    assert.equal(bad.ok, false, `rejects ${field}=${value}`);
    assert.equal(bad.patch, null);
  }

  // Per-set progression policy, legacy rep text, structure options and all load kinds.
  const set = example.plan.days.mon[0].sets[0];
  let setForm = setFormValuesFor(set);
  let setParsed = setPatchFromForm({
    ...setForm,
    repsKind: 'legacy', repsText: '5+ AMRAP-ish',
    progressionJson: JSON.stringify({ preset: 'rep', useGoalBuffer: false, guards: { stepGuard: 'absolute' } }),
  }, set);
  assert.equal(setParsed.ok, true, JSON.stringify(setParsed.issues));
  assert.deepEqual(setParsed.patch.reps, { kind: 'legacy', text: '5+ AMRAP-ish' });
  assert.equal(setParsed.patch.progression.preset, 'rep');
  let setOp = applySetPlanOperation(example.plan, {
    type: 'update-set', dayKey: DAY, blockId, setId: set.setId, patch: setParsed.patch,
  }, { idFactory: factoryIds });
  assert.equal(setOp.ok, true, JSON.stringify(setOp.issues));
  let updatedSet = setOp.plan.days.mon[0].sets[0];
  assert.deepEqual(updatedSet.reps, { kind: 'legacy', text: '5+ AMRAP-ish' });
  assert.equal(updatedSet.progression.preset, 'rep');

  // Editing another field preserves legacy reps and progression policy.
  setForm = setFormValuesFor(updatedSet);
  assert.equal(setForm.repsKind, 'legacy');
  assert.equal(setForm.repsText, '5+ AMRAP-ish');
  assert.match(setForm.progressionJson, /"preset": "rep"/);
  setParsed = setPatchFromForm({ ...setForm, restSec: '200' }, updatedSet);
  assert.equal(setParsed.ok, true, JSON.stringify(setParsed.issues));
  assert.deepEqual(setParsed.patch.reps, { kind: 'legacy', text: '5+ AMRAP-ish' });
  assert.equal(setParsed.patch.progression.preset, 'rep');
  setOp = applySetPlanOperation(setOp.plan, {
    type: 'update-set', dayKey: DAY, blockId, setId: set.setId, patch: setParsed.patch,
  }, { idFactory: factoryIds });
  assert.equal(setOp.ok, true, JSON.stringify(setOp.issues));
  updatedSet = setOp.plan.days.mon[0].sets[0];
  assert.equal(updatedSet.restSec, 200);
  assert.deepEqual(updatedSet.reps, { kind: 'legacy', text: '5+ AMRAP-ish' });

  // Structured class transition creates a compatible segment and structure options.
  let plan = setOp.plan;
  let transition = applySetPlanOperation(plan, {
    type: 'update-set', dayKey: DAY, blockId, setId: set.setId, patch: { class: 'drop' },
  }, { idFactory: factoryIds });
  assert.equal(transition.ok, true, JSON.stringify(transition.issues));
  plan = transition.plan;
  let dropSet = plan.days.mon[0].sets[0];
  assert.equal(dropSet.segments.length, 1);
  assert.equal(dropSet.segments[0].kind, 'drop');
  assert.deepEqual(dropSet.segments[0].reps, { kind: 'legacy', text: '5+ AMRAP-ish' });
  setForm = setFormValuesFor(dropSet);
  assert.equal(setForm.structureDropMode, '');
  setParsed = setPatchFromForm({
    ...setForm,
    structureDropMode: 'percentOfParent',
    structureRestPauseSeconds: '20',
    structureMyoMiniSetTarget: '4',
    structureClusterRestSec: '15',
    structureClusterRepsPerSegment: '3, 3, 2',
  }, dropSet);
  assert.equal(setParsed.ok, true, JSON.stringify(setParsed.issues));
  assert.deepEqual(setParsed.patch.structureOptions, {
    dropMode: 'percentOfParent', restPauseSeconds: 20, myoMiniSetTarget: 4,
    clusterRestSec: 15, clusterRepsPerSegment: [3, 3, 2],
  });
  let optionsOp = applySetPlanOperation(plan, {
    type: 'update-set', dayKey: DAY, blockId, setId: set.setId, patch: setParsed.patch,
  }, { idFactory: factoryIds });
  assert.equal(optionsOp.ok, true, JSON.stringify(optionsOp.issues));
  plan = optionsOp.plan;
  dropSet = plan.days.mon[0].sets[0];
  assert.equal(dropSet.structureOptions.dropMode, 'percentOfParent');

  // Shape change updates structured segments coherently.
  setForm = setFormValuesFor(dropSet);
  setParsed = setPatchFromForm({ ...setForm, shape: 'time', durationSec: '45' }, dropSet);
  assert.equal(setParsed.ok, true, JSON.stringify(setParsed.issues));
  let shapeOp = applySetPlanOperation(plan, {
    type: 'update-set', dayKey: DAY, blockId, setId: set.setId, patch: setParsed.patch,
  }, { idFactory: factoryIds });
  assert.equal(shapeOp.ok, true, JSON.stringify(shapeOp.issues));
  plan = shapeOp.plan;
  dropSet = plan.days.mon[0].sets[0];
  assert.equal(dropSet.shape, 'time');
  assert.equal(dropSet.segments[0].reps, null);
  assert.equal(dropSet.segments[0].durationSec, 45);

  // Returning to a non-structured class clears segments and structure options.
  setForm = setFormValuesFor(dropSet);
  setParsed = setPatchFromForm({ ...setForm, class: 'working', shape: 'reps', repsKind: 'fixed', reps: '8' }, dropSet);
  assert.equal(setParsed.ok, true, JSON.stringify(setParsed.issues));
  const backOp = applySetPlanOperation(plan, {
    type: 'update-set', dayKey: DAY, blockId, setId: set.setId, patch: setParsed.patch,
  }, { idFactory: factoryIds });
  assert.equal(backOp.ok, true, JSON.stringify(backOp.issues));
  const working = backOp.plan.days.mon[0].sets[0];
  assert.equal(working.class, 'working');
  assert.equal(working.segments, null);
  assert.equal(working.structureOptions, null);
  assert.deepEqual(working.reps, { kind: 'fixed', reps: 8 });
  assert.deepEqual(working.progression, updatedSet.progression);

  // Every load target kind round-trips through form fields and update-set.
  const topId = example.plan.days.mon[0].sets[0].setId;
  const loads = [
    [{ loadKind: 'absolute', loadKg: '82.5' }, { kind: 'absolute', kg: 82.5 }],
    [{ loadKind: 'trainingMaxPercent', loadPercent: '80', loadTrainingMaxId: 'tm_0_bench120' }, { kind: 'trainingMaxPercent', percent: 80, trainingMaxId: 'tm_0_bench120' }],
    [{ loadKind: 'oneRmPercent', loadPercent: '75' }, { kind: 'oneRmPercent', percent: 75 }],
    [{ loadKind: 'percentOfSet', loadRefSetId: topId, loadPercent: '85' }, { kind: 'percentOfSet', refSetId: topId, percent: 85 }],
    [{ loadKind: 'relativeToSet', loadRefSetId: topId, loadRelativeMode: 'kg', loadRelativeValue: '-5' }, { kind: 'relativeToSet', refSetId: topId, offsetKg: -5 }],
    [{ loadKind: 'relativeToSet', loadRefSetId: topId, loadRelativeMode: 'percent', loadRelativeValue: '10' }, { kind: 'relativeToSet', refSetId: topId, offsetPercent: 10 }],
    [{ loadKind: 'bodyweight' }, { kind: 'bodyweight' }],
    [{ loadKind: 'addedLoad', loadKg: '12.5' }, { kind: 'addedLoad', kg: 12.5 }],
    [{ loadKind: 'assisted', loadAssistKg: '20' }, { kind: 'assisted', assistKg: 20 }],
    [{ loadKind: 'assisted', loadBand: 'M' }, { kind: 'assisted', band: 'M' }],
    [{ loadKind: 'banded', loadBand: 'H', loadResistanceKg: '25' }, { kind: 'banded', band: 'H', resistanceKg: 25 }],
    [{ loadKind: 'previous', loadFallback: 'bodyweight' }, { kind: 'previous', fallback: 'bodyweight' }],
    [{ loadKind: 'unspecified' }, { kind: 'unspecified' }],
  ];
  const loadSetId = example.plan.days.mon[0].sets[1].setId;
  let loadPlan = backOp.plan;
  for (const [fields, expected] of loads) {
    const currentSet = loadPlan.days.mon[0].sets.find((item) => item.setId === loadSetId);
    const loadParsed = loadTargetFromForm(fields, { allowInherited: false });
    assert.equal(loadParsed.ok, true, `load parse ${JSON.stringify(fields)}: ${JSON.stringify(loadParsed.issues)}`);
    assert.deepEqual(loadParsed.load, expected);
    assert.equal(JSON.stringify(loadFormValues(expected)).length > 2, true);
    const formValues = { ...setFormValuesFor(currentSet), ...fields };
    if (fields.loadKind === 'assisted') {
      if ('loadBand' in fields) formValues.loadAssistKg = '';
      else formValues.loadBand = '';
    }
    const patchParsed = setPatchFromForm(formValues, currentSet);
    assert.equal(patchParsed.ok, true, JSON.stringify(patchParsed.issues));
    const loadOp = applySetPlanOperation(loadPlan, {
      type: 'update-set', dayKey: DAY, blockId, setId: currentSet.setId, patch: patchParsed.patch,
    }, { idFactory: factoryIds });
    assert.equal(loadOp.ok, true, `${JSON.stringify(fields)} -> ${JSON.stringify(loadOp.issues)}`);
    loadPlan = loadOp.plan;
    assert.deepEqual(loadPlan.days.mon[0].sets.find((item) => item.setId === loadSetId).load, expected);
  }
  const assistedBoth = loadTargetFromForm({ loadKind: 'assisted', loadAssistKg: '20', loadBand: 'L' }, { allowInherited: false });
  assert.equal(assistedBoth.ok, false);
  assert.match(assistedBoth.issues[0].message, /either assist kg or a band/i);
  const invalidProgression = setPatchFromForm({ ...setFormValuesFor(loadPlan.days.mon[0].sets[0]), progressionJson: '{"preset":"nope"}' }, loadPlan.days.mon[0].sets[0]);
  assert.equal(invalidProgression.ok, false);
  assert.equal(invalidProgression.patch, null);
});

test('M2 preview resolves every segment load kind with inherited and reference semantics', () => {
  const example = buildM2Example('bench-top-backoff');
  const factoryIds = factory();
  const blockId = example.plan.days.mon[0].blockId;
  const topId = example.plan.days.mon[0].sets[0].setId;
  const dropId = example.plan.days.mon[0].sets[1].setId;
  let plan = applySetPlanOperation(example.plan, {
    type: 'update-set', dayKey: DAY, blockId, setId: dropId, patch: { class: 'drop' },
  }, { idFactory: factoryIds }).plan;
  const segmentLoads = [
    { kind: 'percentOfSet', refSetId: topId, percent: 80 },
    { kind: 'relativeToSet', refSetId: topId, offsetKg: -5 },
    { kind: 'relativeToSet', refSetId: topId, offsetPercent: 10 },
    null,
    { kind: 'trainingMaxPercent', percent: 80, trainingMaxId: 'tm_0_bench120' },
    { kind: 'oneRmPercent', percent: 75 },
    { kind: 'previous', fallback: 'bodyweight' },
    { kind: 'absolute', kg: 42.5 },
    { kind: 'bodyweight' },
    { kind: 'assisted', band: 'M' },
    { kind: 'banded', band: 'H', resistanceKg: 25 },
  ];
  let dropSet = plan.days.mon[0].sets[1];
  for (let i = 1; i < segmentLoads.length; i += 1) {
    const added = applySetPlanOperation(plan, { type: 'add-segment', dayKey: DAY, blockId, setId: dropId }, { idFactory: factoryIds });
    assert.equal(added.ok, true, JSON.stringify(added.issues));
    plan = added.plan;
  }
  dropSet = plan.days.mon[0].sets[1];
  assert.equal(dropSet.segments.length, segmentLoads.length);
  for (let i = 0; i < segmentLoads.length; i += 1) {
    const segment = dropSet.segments[i];
    const patch = {
      kind: 'drop',
      load: segmentLoads[i],
      reps: { kind: 'fixed', reps: 8 },
      restBeforeSec: i === 0 ? 0 : 10,
    };
    const op = applySetPlanOperation(plan, {
      type: 'update-segment', dayKey: DAY, blockId, setId: dropId, segmentId: segment.segmentId, patch,
    }, { idFactory: factoryIds });
    assert.equal(op.ok, true, `${JSON.stringify(segmentLoads[i])}: ${JSON.stringify(op.issues)}`);
    plan = op.plan;
  }
  const preview = expandSetPlanForPreview({
    program: { ...example.program, prescriptionPlan: plan },
    weekKey: example.weekKey, dayKey: example.dayKey, sessionDate: example.sessionDate,
    trainingMaxes: SYNTHETIC_TMS, loadConventions: example.loadConventions,
    equipment: example.equipment,
    context: { ...example.context, programId: example.program.id, oneRmKg: 100, previousLoadKg: 80 },
  });
  assert.equal(preview.ok, true, JSON.stringify(preview.errors || []));
  const previewDrop = preview.blocks[0].sets.find((set) => set.setId === dropId);
  assert.equal(previewDrop.segments.length, segmentLoads.length);
  assert.deepEqual(previewDrop.segments.map((segment) => segment.loadTarget), segmentLoads);
  for (const segment of previewDrop.segments) {
    assert.equal(segment.status, 'resolved', `${JSON.stringify(segment.loadTarget)} resolved`);
  }
  const [pct, relKg, relPct, inherited, tm, oneRm, previous, absolute, bodyweight, assisted, banded] = previewDrop.segments;
  assert.equal(pct.requestedLoadKg, 84);
  assert.equal(relKg.requestedLoadKg, 100);
  assert.equal(relPct.requestedLoadKg, 115.5);
  assert.equal(inherited.appliedLoadKg, previewDrop.appliedLoadKg);
  assert.equal(inherited.appliedLoadKg, 90);
  assert.match(inherited.loadSummary, /inherited/i);
  assert.equal(tm.trainingMaxId, 'tm_0_bench120');
  assert.equal(tm.requestedLoadKg, 96);
  assert.equal(oneRm.requestedLoadKg, 75);
  assert.equal(previous.requestedLoadKg, 80);
  assert.equal(absolute.requestedLoadKg, 42.5);
  assert.equal(bodyweight.loadMode, 'bodyweight');
  assert.equal(assisted.loadMode, 'assisted');
  assert.equal(assisted.band, 'M');
  assert.equal(assisted.assistKg, 20);
  assert.equal(banded.loadMode, 'banded');
  assert.equal(banded.band, 'H');
  assert.equal(banded.bandResistanceKg, 25);
  assert.equal(previewDrop.loadConvention.implementsMovedPerRep, 1);
});

test('M2 synthetic fixtures propagate corrected production loading conventions without blind doubling or zeroing', () => {
  for (const meta of M2_EXAMPLES) {
    const example = buildM2Example(meta.id);
    const preview = expandSetPlanForPreview({
      program: example.program, weekKey: example.weekKey, dayKey: example.dayKey,
      sessionDate: example.sessionDate, trainingMaxes: example.trainingMaxes,
      loadConventions: example.loadConventions, equipment: example.equipment, context: example.context,
    });
    assert.equal(preview.ok, true, `${meta.id}: ${JSON.stringify(preview.errors || [])}`);
    for (const block of preview.blocks) {
      assert.ok(example.loadConventions[block.exerciseId], `${meta.id} declares a convention for ${block.exerciseId}`);
      for (const set of block.sets) {
        assert.ok(set.loadConvention, `${meta.id} ${set.setId} carries its convention`);
        for (const segment of set.segments) assert.ok(segment.loadConvention, `${meta.id} segment carries its convention`);
      }
    }
  }

  const previewOf = (id) => {
    const example = buildM2Example(id);
    return {
      example,
      preview: expandSetPlanForPreview({
        program: example.program, weekKey: example.weekKey, dayKey: example.dayKey,
        sessionDate: example.sessionDate, trainingMaxes: example.trainingMaxes,
        loadConventions: example.loadConventions, equipment: example.equipment, context: example.context,
      }),
    };
  };
  const performed = (set, overrides = {}) => {
    const row = {
      class: set.class, shape: set.shape, loadMode: set.loadMode, completed: true,
      ...(set.loadConvention ? { loadModel: set.loadConvention } : {}),
      ...overrides,
    };
    if (set.shape === 'reps') row.reps = overrides.reps ?? set.reps;
    if (['weighted', 'addedLoad'].includes(set.loadMode)) row.loadKg = overrides.loadKg ?? set.appliedLoadKg;
    if (set.loadMode === 'assisted') {
      row.assistKg = set.assistKg;
      if (set.band) row.band = set.band;
    }
    if (set.loadMode === 'banded') row.band = set.band;
    if (set.segments.length) {
      row.segments = set.segments.map((segment, index) => ({
        kind: segment.kind, order: segment.order ?? index, completed: true,
        reps: overrides.segmentReps?.[index] ?? segment.reps,
        loadKg: segment.appliedLoadKg ?? undefined,
        ...(segment.loadConvention ? { loadModel: segment.loadConvention } : {}),
      }));
    }
    return row;
  };

  const drop = previewOf('dumbbell-drop-chain');
  const dropAccount = accountPerformedSet(performed(drop.preview.blocks[0].sets[0], { segmentReps: [12, 12, 12] }));
  assert.equal(dropAccount.workingSets, 1);
  assert.equal(dropAccount.volumeKg, 1620, 'paired dumbbells: per-hand loads count both implements');
  const withConvention = (row, convention) => ({
    ...row, loadModel: convention,
    segments: (row.segments || []).map((segment) => ({ ...segment, loadModel: convention })),
  });
  const dropRow = performed(drop.preview.blocks[0].sets[0], { segmentReps: [12, 12, 12] });
  const dropCombined = accountPerformedSet(withConvention(dropRow, {
    ...SYNTHETIC_LOAD_CONVENTIONS.dumbbellPair, weightEntry: 'combined',
  }));
  assert.equal(dropCombined.volumeKg, 810, 'an explicit combined entry is never doubled');
  const dropSingle = accountPerformedSet(withConvention(dropRow, {
    ...SYNTHETIC_LOAD_CONVENTIONS.dumbbellPair, implementsMovedPerRep: 1, weightEntry: 'combined',
  }));
  assert.equal(dropSingle.volumeKg, 810, 'a single-implement convention counts once');

  const rest = previewOf('lateral-rest-pause');
  const restAccount = accountPerformedSet(performed(rest.preview.blocks[0].sets[0], { segmentReps: [8, 4, 5] }));
  assert.equal(restAccount.volumeKg, 408);

  const lab = previewOf('structure-lab');
  const myo = accountPerformedSet(performed(lab.preview.blocks[0].sets[0], { segmentReps: [8, 5] }));
  const cluster = accountPerformedSet(performed(lab.preview.blocks[1].sets[0], { segmentReps: [3, 3, 3] }));
  assert.deepEqual([myo.workingSets, myo.volumeKg], [1, 520]);
  assert.deepEqual([cluster.workingSets, cluster.volumeKg], [1, 90]);

  const lunge = previewOf('unilateral-lunge');
  const lungeSet = lunge.preview.blocks[0].sets[0];
  const bothSides = accountPerformedSet({
    class: 'working', shape: 'reps', loadMode: 'weighted', loadKg: 10, completed: true,
    loadModel: lungeSet.loadConvention,
    sides: { left: { completed: true, reps: 8, loadKg: 10 }, right: { completed: true, reps: 8, loadKg: 10 } },
  });
  const oneSide = accountPerformedSet({
    class: 'working', shape: 'reps', loadMode: 'weighted', loadKg: 10, completed: true,
    loadModel: lungeSet.loadConvention,
    sides: { left: { completed: true, reps: 8, loadKg: 10 }, right: { completed: false, reps: 4, loadKg: 10 } },
  });
  assert.deepEqual([bothSides.workingSets, bothSides.volumeKg], [1, 320]);
  assert.deepEqual([oneSide.workingSets, oneSide.partial, oneSide.partialVolumeKg], [0, true, 160]);

  const pullups = previewOf('pullup-modes');
  const bodyweight = accountPerformedSet(performed(pullups.preview.blocks[0].sets[0], { reps: 8 }));
  const assisted = accountPerformedSet(performed(pullups.preview.blocks[1].sets[0], { reps: 8 }));
  assert.deepEqual([bodyweight.workingSets, bodyweight.volumeKg], [1, 0]);
  assert.deepEqual([assisted.workingSets, assisted.volumeKg], [1, 0]);

  const bench = previewOf('bench-top-backoff');
  assert.equal(
    bench.preview.blocks[0].sets.map((set) => accountPerformedSet(performed(set, { reps: 5 })).volumeKg).reduce((a, b) => a + b, 0),
    1875,
  );
  assert.equal(SYNTHETIC_EQUIPMENT.unit, 'kg');
});
