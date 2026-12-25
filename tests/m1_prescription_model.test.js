import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createEmptyPlan, normalizeProgramPrescriptionPlan, validateProgramPrescriptionPlan,
  normalizeLoadTarget, normalizeRepTarget, parseLegacyRepTarget,
  normalizeEffortTarget, sanitizeText, defaultProgressionRole, MAX_SETS_PER_BLOCK,
} from '../docs/design/advanced-programming-0.41/m1/src/prescription/model.js';
import { normalizeProgressionPolicy, normalizeDeloadRule, resolvePolicy } from '../docs/design/advanced-programming-0.41/m1/src/progression/policy.js';

const IDS = () => {
  let n = 0;
  return (prefix) => {
    n += 1;
    return `${prefix}_0_fixture${n}`;
  };
};
const mkSet = (setId, extra = {}) => ({
  setId, order: 0, class: 'working', shape: 'reps',
  load: { kind: 'absolute', kg: 100 }, reps: { kind: 'fixed', reps: 5 }, ...extra,
});
const mkPlan = () => ({
  version: 2,
  days: {
    mon: [{
      blockId: 'pxb_0_base', exerciseId: 'barbell_bench_press', exerciseName: 'Barbell Bench Press',
      sets: [
        mkSet('pxs_0_top', { class: 'top', order: 0, load: { kind: 'trainingMaxPercent', percent: 87.5 }, restSec: 180, tempo: '2-1-2', effort: { rirMin: 1, rirMax: 2 } }),
        mkSet('pxs_0_bo', { class: 'backoff', order: 1, load: { kind: 'percentOfSet', refSetId: 'pxs_0_top', percent: 85 }, reps: { kind: 'fixed', reps: 5 } }),
      ],
    }],
    tue: [],
  },
});

test('canonical plan normalization and strict validation accept valid structured shapes', () => {
  const raw = mkPlan();
  raw.days.mon.push({
    blockId: 'pxb_0_rp', exerciseId: 'barbell_bench_press', exerciseName: 'Barbell Bench Press',
    sets: [{
      setId: 'pxs_0_rp', order: 0, class: 'restPause', shape: 'reps',
      load: { kind: 'absolute', kg: 82.5 }, reps: { kind: 'fixed', reps: 8 },
      progressionRole: 'support', segments: [
        { segmentId: 'pxg_0_a', order: 0, kind: 'miniSet', reps: { kind: 'fixed', reps: 8 }, restBeforeSec: 15 },
        { segmentId: 'pxg_0_b', order: 1, kind: 'miniSet', reps: { kind: 'amrap', min: 2, cap: 6 }, restBeforeSec: 15 },
      ],
    }],
  });
  const validation = validateProgramPrescriptionPlan(raw);
  assert.deepEqual(validation.errors, []);
  assert.equal(validation.ok, true);
  const normalized = normalizeProgramPrescriptionPlan(raw, { idFactory: IDS() });
  assert.equal(normalized.ok, true);
  assert.deepEqual(normalized.adjustments, []);
  const block = normalized.plan.days.mon[0];
  assert.equal(block.sets[0].class, 'top');
  assert.equal(block.sets[0].progressionRole, 'anchor');
  assert.deepEqual(block.sets[0].effort, { rirMin: 1, rirMax: 2 });
  assert.equal(block.sets[1].load.refSetId, 'pxs_0_top');
  assert.equal(block.sets[1].progressionRole, 'support');
  assert.equal(normalized.plan.days.mon[1].sets[0].segments.length, 2);
  assert.equal(normalized.plan.days.tue.length, 0);
  assert.equal(normalized.plan.days.mon.length, 2, 'repeated exercise blocks preserved');
});

test('load, rep and effort target bounds reject invalid values', () => {
  assert.deepEqual(normalizeLoadTarget({ kind: 'absolute', kg: 100.456 }), { kind: 'absolute', kg: 100.46 });
  for (const invalid of [null, {}, { kind: 'absolute', kg: 0 }, { kind: 'absolute', kg: 1501 }, { kind: 'absolute', kg: NaN },
    { kind: 'trainingMaxPercent', percent: 0 }, { kind: 'trainingMaxPercent', percent: 151 },
    { kind: 'trainingMaxPercent', percent: 90, trainingMaxId: 'bad' },
    { kind: 'percentOfSet', refSetId: '', percent: 80 }, { kind: 'percentOfSet', refSetId: 'pxs_x', percent: 0 },
    { kind: 'relativeToSet', refSetId: 'pxs_x', offsetKg: 2.5, offsetPercent: 5 },
    { kind: 'relativeToSet', refSetId: 'pxs_x' }, { kind: 'addedLoad', kg: -1 },
    { kind: 'assisted', assistKg: 10, band: 'L' }, { kind: 'assisted' },
    { kind: 'banded' }, { kind: 'previous', fallback: 'other' }, { kind: 'bogus' }]) {
    assert.equal(normalizeLoadTarget(invalid), null, JSON.stringify(invalid));
  }
  assert.deepEqual(normalizeLoadTarget({ kind: 'bodyweight' }), { kind: 'bodyweight' });
  assert.deepEqual(normalizeLoadTarget({ kind: 'addedLoad', kg: 10 }), { kind: 'addedLoad', kg: 10 });
  assert.deepEqual(normalizeLoadTarget({ kind: 'assisted', band: 'M' }), { kind: 'assisted', band: 'M' });
  assert.deepEqual(normalizeLoadTarget({ kind: 'banded', band: 'H' }), { kind: 'banded', band: 'H' });

  assert.deepEqual(normalizeRepTarget({ kind: 'range', min: 8, max: 8 }), { kind: 'fixed', reps: 8 });
  assert.deepEqual(normalizeRepTarget({ kind: 'range', min: 8, max: 12 }), { kind: 'range', min: 8, max: 12 });
  assert.deepEqual(normalizeRepTarget({ kind: 'amrap', min: 5, cap: 10 }), { kind: 'amrap', min: 5, cap: 10 });
  for (const invalid of [{ kind: 'fixed', reps: 0 }, { kind: 'fixed', reps: 101 }, { kind: 'range', min: 12, max: 8 },
    { kind: 'range', min: 8, max: 101 }, { kind: 'amrap', min: 5, cap: 4 }, { kind: 'legacy', text: '<script>' }]) {
    assert.equal(normalizeRepTarget(invalid), null, JSON.stringify(invalid));
  }
  assert.deepEqual(parseLegacyRepTarget('5/3/1+'), { kind: 'legacy', text: '5/3/1+' });
  assert.deepEqual(parseLegacyRepTarget('8-12'), { kind: 'range', min: 8, max: 12 });
  assert.deepEqual(parseLegacyRepTarget('5+'), { kind: 'amrap', min: 5, cap: null });

  assert.deepEqual(normalizeEffortTarget({ targetRpeMin: 8, targetRpeMax: 9 }), { rirMin: 1, rirMax: 2, rpeMin: 8, rpeMax: 9 });
  assert.deepEqual(normalizeEffortTarget({ targetRirMin: 1, targetRirMax: 2 }), { rirMin: 1, rirMax: 2, rpeMin: 8, rpeMax: 9 });
  for (const invalid of [{}, { targetRirMin: -1 }, { targetRirMax: 5 }, { targetRirMin: 2, targetRirMax: 1 },
    { targetRpeMin: 11 }, { targetRirMin: 1, targetRpeMin: 8 }]) {
    assert.equal(normalizeEffortTarget(invalid), null, JSON.stringify(invalid));
  }
});

test('shape/segment coherence, tempo/rest/time/distance and references fail closed in strict validation', () => {
  const invalidCases = [
    (plan) => { plan.days.mon[0].sets[0].load = { kind: 'percentOfSet', refSetId: 'pxs_0_bo', percent: 90 }; }, // forward ref
    (plan) => { plan.days.mon[0].sets[0].load = { kind: 'percentOfSet', refSetId: 'pxs_0_top', percent: 90 }; }, // self ref (not earlier)
    (plan) => { plan.days.mon[0].sets[0].reps = null; },
    (plan) => { plan.days.mon[0].sets[0].shape = 'time'; },
    (plan) => { plan.days.mon[0].sets[0].shape = 'time'; plan.days.mon[0].sets[0].durationSec = 0; },
    (plan) => { plan.days.mon[0].sets[0].tempo = '3-1'; },
    (plan) => { plan.days.mon[0].sets[0].restSec = 901; },
    (plan) => { plan.days.mon[0].sets[0].class = 'drop'; },
    (plan) => { plan.days.mon[0].sets[0].segments = [{ segmentId: 'pxg_0_x', order: 0, kind: 'miniSet', reps: { kind: 'fixed', reps: 8 } }]; },
    (plan) => { plan.days.mon[0].sets[0].effort = { rirMin: 3, rirMax: 1 }; },
    (plan) => { plan.days.mon[0].blockId = 'bad'; },
    (plan) => { plan.days.mon.push({ ...plan.days.mon[0] }); }, // duplicate blockId
  ];
  for (const mutate of invalidCases) {
    const raw = mkPlan();
    mutate(raw);
    const validation = validateProgramPrescriptionPlan(raw);
    assert.equal(validation.ok, false, 'expected invalid plan');
    assert.ok(validation.errors.length > 0);
  }
  const timePlan = mkPlan();
  timePlan.days.mon[0].sets[0].shape = 'time';
  timePlan.days.mon[0].sets[0].reps = null;
  timePlan.days.mon[0].sets[0].durationSec = 45;
  assert.equal(validateProgramPrescriptionPlan(timePlan).ok, true);
  const distancePlan = mkPlan();
  distancePlan.days.mon[0].sets[0].shape = 'distance';
  distancePlan.days.mon[0].sets[0].reps = null;
  distancePlan.days.mon[0].sets[0].distanceM = 40;
  assert.equal(validateProgramPrescriptionPlan(distancePlan).ok, true);
  const dropPlan = mkPlan();
  dropPlan.days.mon[0].sets[0].class = 'drop';
  dropPlan.days.mon[0].sets[0].segments = [{ segmentId: 'pxg_0_drop', order: 0, kind: 'drop', reps: { kind: 'fixed', reps: 8 }, restBeforeSec: 10 }];
  assert.equal(validateProgramPrescriptionPlan(dropPlan).ok, true);
  dropPlan.days.mon[0].sets[0].segments[0].kind = 'miniSet';
  assert.equal(validateProgramPrescriptionPlan(dropPlan).ok, false);
});

test('normalization repairs duplicate/invalid ids and reports every repair', () => {
  const raw = mkPlan();
  raw.days.mon[0].sets[1].setId = 'pxs_0_top';
  raw.days.mon.push({
    blockId: 'pxb_0_base', exerciseId: 'x', exerciseName: 'X', sets: [mkSet('pxs_0_x')],
  });
  raw.days.mon[0].sets[0].segments = undefined;
  const normalized = normalizeProgramPrescriptionPlan(raw, { idFactory: IDS() });
  assert.equal(normalized.ok, true);
  const ids = [];
  for (const block of normalized.plan.days.mon) {
    for (const set of block.sets) ids.push(set.setId);
    ids.push(block.blockId);
  }
  assert.equal(new Set(ids).size, ids.length, 'all repaired ids unique');
  assert.ok(normalized.adjustments.some((a) => a.kind === 'id-repaired' && a.reason === 'duplicate-id'));
  assert.ok(normalized.adjustments.filter((a) => a.kind === 'id-repaired').length >= 2);
});

test('bounds enforce per-block set caps and sanitize text', () => {
  assert.equal(MAX_SETS_PER_BLOCK, 20);
  for (const invalid of [null, [], { version: 1, days: {} }, { version: 2, days: [] }]) {
    assert.equal(normalizeProgramPrescriptionPlan(invalid, { idFactory: IDS() }).ok, false);
  }
  const raw = mkPlan();
  raw.days.mon[0].sets = Array.from({ length: 21 }, (_, i) => mkSet(`pxs_0_${i}`, { order: i }));
  assert.equal(validateProgramPrescriptionPlan(raw).ok, false);
  assert.equal(sanitizeText('<b>Hello</b>\n world', 40), 'Hello world');
  assert.equal(defaultProgressionRole('warmup'), 'notEligible');
  assert.equal(defaultProgressionRole('backoff'), 'support');
  assert.equal(defaultProgressionRole('drop'), 'support');
  assert.equal(defaultProgressionRole('working'), 'anchor');
  assert.deepEqual(createEmptyPlan().days.tue, []);
});

test('policy normalization, aliases, inheritance and deload normalization', () => {
  const double = normalizeProgressionPolicy('double');
  assert.equal(double.preset, 'double');
  assert.equal(double.useGoalBuffer, true);
  assert.equal(double.guards.respectRecoveryCaution, true);
  assert.equal(double.guards.stepGuard, 'legacy-ratio');
  assert.equal(normalizeProgressionPolicy('rep-first').preset, 'rep');
  assert.equal(normalizeProgressionPolicy('rep-first').repRule.extraReps, 2);
  assert.equal(normalizeProgressionPolicy('autoregulated-rir').preset, 'autoregulated');
  assert.equal(normalizeProgressionPolicy('weighted-calisthenics').guards.stepGuard, 'total-load-ratio');
  assert.equal(normalizeProgressionPolicy('unknown'), null);
  assert.equal(normalizeProgressionPolicy({ preset: 'double', guards: { stepGuard: 'bogus' } }), null);
  assert.equal(normalizeProgressionPolicy({ preset: 'double', volumeRule: { baseSets: 9, maxSets: 5 } }), null);
  assert.equal(normalizeProgressionPolicy({ preset: 'linear', loadRule: { resetAfterMisses: 2 } }).loadRule.resetPercent, 10);
  assert.equal(normalizeProgressionPolicy({ preset: 'double', guards: { afterDeload: 'resume-same-load' } }).guards.afterDeload, 'resume-same-load');
  assert.equal(normalizeProgressionPolicy({ preset: 'double', guards: { adaptedEvidence: 'anchors-intact' } }), null);
  const resolved = resolvePolicy({
    explicit: { preset: 'bogus' },
    set: null,
    block: 'linear',
    program: 'double',
    exercise: 'rep-first',
    global: 'manual',
  });
  assert.equal(resolved.source, 'block');
  assert.equal(resolved.policy.preset, 'linear');
  assert.deepEqual(resolved.chain.map((c) => [c.source, c.valid]), [['explicit', false], ['block', true]]);
  const fallback = resolvePolicy({});
  assert.equal(fallback.source, 'default');
  assert.equal(fallback.policy.preset, 'double');
  const deload = normalizeDeloadRule({ volumeReduce: 'percent', volumePercent: 25, loadReduce: 'percent', loadPercent: 10, cadenceWeeks: 4, autoApply: true });
  assert.equal(deload.autoApply, false);
  assert.equal(deload.volumeReduce, 'percent');
  assert.equal(normalizeDeloadRule({ volumeReduce: 'bogus' }), null);
  assert.equal(normalizeDeloadRule({ loadReduce: 'percent', loadPercent: 51 }), null);
});
