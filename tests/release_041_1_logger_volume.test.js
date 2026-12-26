// =============================================================================
// 0.41.1 — structured volume, logger history, drop seeding and breakdown
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import { stampCompletedSet, catalogueLoadModel } from '../js/exercises/load-model.js';
import { setCompletedReps, setSummary } from '../js/set-utils.js';
import { accountStrengthSet, accountStrengthSets } from '../js/workout/volume-accounting.js';
import { dropSetSeed } from '../js/workout/drop-set.js';
import { exerciseLoggerHistory } from '../js/workout/exercise-history.js';
import {
  buildSavedWorkoutDraft, commitSavedWorkoutDraft, previewSavedWorkoutCorrection,
  savedSetConventionLabels,
} from '../js/workout/edit-saved.js';
import { buildSessionRecap, renderSessionRecapHTML } from '../js/session-recap.js';
import { collectStrengthPerformance } from '../js/activities/activity-physiology.js';
import { buildVolumeBreakdownModel, volumeBreakdownHTML } from '../js/workout/volume-breakdown.js';
import { activationPlanStartDate, isBeforeActivationPlanStart } from '../js/programs/plan-dates.js';
import { normaliseCadenceValue, storedRunCadence, normaliseFitCadenceEvidence } from '../js/activities/cadence.js';
import { computeChartGeometry } from '../js/analytics/charts/chart-geometry.js';
import { interactiveChartHTML } from '../js/analytics/charts/interactive-chart.js';

const baseState = () => ({
  settings: {
    sex: 'male', weightUnit: 'kg', distanceUnit: 'km', exercisePrefs: {},
    equipmentProfiles: [], activeEquipmentProfileId: null,
    activeWorkoutNotification: false,
  },
  weeks: {}, exerciseStats: {},
});

function benchAndAccessories(state) {
  const bench1 = stampCompletedSet({ w: '100', r: '5', c: true }, 'Barbell Bench Press', state);
  const bench2 = stampCompletedSet({ w: '100', r: '4', c: true }, 'Barbell Bench Press', state);
  const warm = stampCompletedSet({ w: '60', r: '8', c: true, type: 'W' }, 'Barbell Bench Press', state);
  const db = stampCompletedSet({ w: '20', r: '10', c: true }, 'Dumbbell Bench Press', state);
  const squat = stampCompletedSet({ w: '112.5', r: '5', c: true }, 'Barbell Back Squat', state);
  return { bench1, bench2, warm, db, squat };
}

/**
 * B — canonical structured drop-set programming: one structured parent row
 * (`class: 'drop'`) with two completed segments. Real stored shape includes the
 * ticked parent (`c: true`) and frozen calculation snapshot; the parent counts
 * once as a working-set equivalent and each segment contributes once.
 */
function canonicalStructuredDay(state) {
  const base = benchAndAccessories(state);
  const lungeConv = catalogueLoadModel('og_3339');
  const lungeDrop = stampCompletedSet({
    class: 'drop', shape: 'reps', loadMode: 'weighted', completed: true, basis: 'standard',
    loadModel: lungeConv, loadConvention: lungeConv, c: true,
    segments: [
      { kind: 'drop', w: '20', r: '10', c: true },
      { kind: 'drop', w: '15', r: '8', c: true },
    ],
  }, 'Dumbbell One Arm Lunge', state);
  return {
    lifts: {
      'Barbell Bench Press': [base.warm, base.bench1, base.bench2],
      'Dumbbell Bench Press': [base.db],
      'Dumbbell One Arm Lunge': [lungeDrop],
      'Barbell Back Squat': [base.squat],
    },
    liftsOrder: ['Barbell Bench Press', 'Dumbbell Bench Press', 'Dumbbell One Arm Lunge', 'Barbell Back Squat'],
  };
}

/**
 * A — ordinary live + Drop workflow: the lunge is two ordinary rows. The + Drop
 * shortcut seeds a separate `type: 'D'` row (20 kg → 15 kg via equipment-aware
 * rounding), so both completed rows count as working sets.
 */
function ordinaryLiveDropDay(state) {
  const base = benchAndAccessories(state);
  const lunge = stampCompletedSet({ w: '20', r: '10', c: true }, 'Dumbbell One Arm Lunge', state);
  const drop = stampCompletedSet({ w: '15', r: '8', c: true, type: 'D' }, 'Dumbbell One Arm Lunge', state);
  return {
    lifts: {
      'Barbell Bench Press': [base.warm, base.bench1, base.bench2],
      'Dumbbell Bench Press': [base.db],
      'Dumbbell One Arm Lunge': [lunge, drop],
      'Barbell Back Squat': [base.squat],
    },
    liftsOrder: ['Barbell Bench Press', 'Dumbbell Bench Press', 'Dumbbell One Arm Lunge', 'Barbell Back Squat'],
  };
}

function summaryByLift(lifts) {
  return Object.fromEntries(Object.entries(lifts).map(([name, sets]) => {
    const totals = accountStrengthSets(sets);
    const reps = sets
      .filter((set) => accountStrengthSet(set).working)
      .reduce((sum, set) => sum + setCompletedReps(set), 0);
    return [name, {
      workingSets: totals.workingSets,
      workingVolumeKg: totals.workingVolumeKg,
      reps,
      partialSets: totals.partialSets,
      partialVolumeKg: totals.partialVolumeKg,
    }];
  }));
}

test('golden A (ordinary live + Drop) totals 2502.5 kg, 6 working sets and 60 reps from two lunge rows', () => {
  const state = baseState();
  const { lifts } = ordinaryLiveDropDay(state);
  const all = Object.values(lifts).flat();
  const totals = accountStrengthSets(all);
  assert.equal(totals.workingVolumeKg, 2502.5);
  assert.equal(totals.workingSets, 6, 'ordinary lunge + separate Drop row are two working sets');
  assert.equal(totals.warmupSets, 1);
  assert.equal(totals.warmupVolumeKg, 480, 'warm-up work stays separate from working volume');
  const reps = all
    .filter((set) => accountStrengthSet(set).working)
    .reduce((sum, set) => sum + setCompletedReps(set), 0);
  assert.equal(reps, 60);
  assert.deepEqual(summaryByLift(lifts), {
    'Barbell Bench Press': { workingSets: 2, workingVolumeKg: 900, reps: 9, partialSets: 0, partialVolumeKg: 0 },
    'Dumbbell Bench Press': { workingSets: 1, workingVolumeKg: 400, reps: 10, partialSets: 0, partialVolumeKg: 0 },
    'Dumbbell One Arm Lunge': { workingSets: 2, workingVolumeKg: 640, reps: 36, partialSets: 0, partialVolumeKg: 0 },
    'Barbell Back Squat': { workingSets: 1, workingVolumeKg: 562.5, reps: 5, partialSets: 0, partialVolumeKg: 0 },
  });
  const [lunge, drop] = lifts['Dumbbell One Arm Lunge'];
  assert.equal(lunge.type, undefined);
  assert.equal(drop.type, 'D', 'the live + Drop workflow stores a separate type-D row');
  assert.equal(accountStrengthSet(lunge).workingVolumeKg, 400);
  assert.equal(accountStrengthSet(drop).workingVolumeKg, 240);
  assert.equal(setCompletedReps(lunge), 20);
  assert.equal(setCompletedReps(drop), 16);
  // + Drop seeds from a 20 kg dumbbell through the actual kit and honestly
  // reports the rounded load (15 kg = 25% lighter, rounded from the 20% target).
  const seed = dropSetSeed(20, 'Dumbbell One Arm Lunge', state);
  assert.equal(seed.appliedKg, 15);
  assert.equal(seed.actualPercent, 25);
});

test('golden B (canonical structured drop) totals 2502.5 kg, 5 working-set equivalents and 60 reps', () => {
  const state = baseState();
  const { lifts } = canonicalStructuredDay(state);
  const all = Object.values(lifts).flat();
  const totals = accountStrengthSets(all);
  assert.equal(totals.workingVolumeKg, 2502.5);
  assert.equal(totals.workingSets, 5, 'the structured parent is one working-set equivalent');
  assert.equal(totals.warmupSets, 1);
  assert.equal(totals.warmupVolumeKg, 480);
  const reps = all
    .filter((set) => accountStrengthSet(set).working)
    .reduce((sum, set) => sum + setCompletedReps(set), 0);
  assert.equal(reps, 60);
  assert.deepEqual(summaryByLift(lifts), {
    'Barbell Bench Press': { workingSets: 2, workingVolumeKg: 900, reps: 9, partialSets: 0, partialVolumeKg: 0 },
    'Dumbbell Bench Press': { workingSets: 1, workingVolumeKg: 400, reps: 10, partialSets: 0, partialVolumeKg: 0 },
    'Dumbbell One Arm Lunge': { workingSets: 1, workingVolumeKg: 640, reps: 36, partialSets: 0, partialVolumeKg: 0 },
    'Barbell Back Squat': { workingSets: 1, workingVolumeKg: 562.5, reps: 5, partialSets: 0, partialVolumeKg: 0 },
  });
  const lungeDrop = lifts['Dumbbell One Arm Lunge'][0];
  assert.equal(lungeDrop.class, 'drop');
  assert.equal(lungeDrop.segments.length, 2);
  const dropAccount = accountStrengthSet(lungeDrop);
  assert.equal(dropAccount.workingSet, 1);
  assert.equal(dropAccount.structured, true);
  assert.equal(dropAccount.segmentCount, 2);
  assert.equal(dropAccount.workingVolumeKg, 640, '20×10 per leg + 15×8 per leg = 400 + 240 = 640 kg');
  assert.equal(setCompletedReps(lungeDrop), 36);
  // Editing the second segment 8 → 9 reps/leg adds 30 kg, then restoring returns 640.
  const edited = structuredClone(lungeDrop);
  edited.segments[1].r = '9';
  assert.equal(accountStrengthSets([edited]).workingVolumeKg, 670);
  const restored = structuredClone(edited);
  restored.segments[1].r = '8';
  assert.equal(accountStrengthSets([restored]).workingVolumeKg, 640);
  // Both representations agree on tonnage and reps; the only difference is
  // whether the drop chain was stored as two rows (6 sets) or one structured
  // parent (5 working-set equivalents). Neither reinterprets historical rows.
  assert.equal(accountStrengthSets(Object.values(canonicalStructuredDay(state).lifts).flat()).workingVolumeKg,
    accountStrengthSets(Object.values(ordinaryLiveDropDay(state).lifts).flat()).workingVolumeKg);
});

test('volume explanations distinguish structured equivalents, ordinary drop rows, warm-ups and partial sides', () => {
  const state = baseState();
  const structured = canonicalStructuredDay(state);
  state.weeks = { '1': { lifts: { mon: structured.lifts }, liftOrder: { mon: structured.liftsOrder } } };
  const structuredModel = buildVolumeBreakdownModel(state, '1', 'mon');
  assert.equal(structuredModel.totals.workingSets, 5);
  assert.equal(structuredModel.totals.structuredWorkingSets, 1);
  const structuredRow = structuredModel.rows.find((row) => row.liftName === 'Dumbbell One Arm Lunge');
  assert.equal(structuredRow.structuredSets, 1);
  assert.equal(structuredRow.structuredSegments, 2);
  const structuredHtml = volumeBreakdownHTML(structuredModel);
  assert.match(structuredHtml, /5 working-set equivalents/);
  assert.match(structuredHtml, /1 structured \(2 segments, counted once\)/);
  assert.match(structuredHtml, /structured sets? count once/i);
  assert.match(structuredHtml, /2,502\.5 kg/);

  const ordinary = ordinaryLiveDropDay(state);
  const ordinaryState = baseState();
  ordinaryState.weeks = { '1': { lifts: { mon: ordinary.lifts }, liftOrder: { mon: ordinary.liftsOrder } } };
  const ordinaryModel = buildVolumeBreakdownModel(ordinaryState, '1', 'mon');
  assert.equal(ordinaryModel.totals.workingSets, 6);
  assert.equal(ordinaryModel.totals.structuredWorkingSets, 0);
  assert.equal(ordinaryModel.rows.find((row) => row.liftName === 'Dumbbell One Arm Lunge').structuredSets, 0);
  assert.doesNotMatch(volumeBreakdownHTML(ordinaryModel), /working-set equivalents/);

  const partialSide = stampCompletedSet({
    c: false,
    loadModel: { sideLogging: 'independent' },
    sides: {
      left: { w: '20', r: '8', c: true },
      right: { w: '20', r: '4', c: false },
    },
  }, 'Bulgarian Split Squat', state);
  structured.lifts['Bulgarian Split Squat'] = [partialSide];
  const partialState = baseState();
  partialState.weeks = { '1': { lifts: { mon: structured.lifts }, liftOrder: { mon: [...structured.liftsOrder, 'Bulgarian Split Squat'] } } };
  const partialModel = buildVolumeBreakdownModel(partialState, '1', 'mon');
  assert.equal(partialModel.totals.workingSets, 5);
  assert.equal(partialModel.totals.partialSets, 1);
  assert.equal(partialModel.totals.partialVolumeKg, 320);
  assert.match(volumeBreakdownHTML(partialModel), /1 partial-side set/);
  assert.match(volumeBreakdownHTML(partialModel), /1 warm-up excluded/);
  // Static explanation mode (Finish review / History) has no jump controls.
  const staticHtml = volumeBreakdownHTML(partialModel, { interactive: false });
  assert.doesNotMatch(staticHtml, /data-sheet-action="jump"/);
  assert.match(staticHtml, /data-volume-breakdown/);
});

test('recap and historical activity detail explanations include structured, partial and warm-up accounting', () => {
  const state = baseState();
  const day = canonicalStructuredDay(state);
  const partial = stampCompletedSet({
    c: false,
    loadModel: { sideLogging: 'independent' },
    sides: {
      left: { w: '20', r: '8', c: true },
      right: { w: '20', r: '4', c: false },
    },
  }, 'Bulgarian Split Squat', state);
  day.lifts['Bulgarian Split Squat'] = [partial];
  day.liftsOrder.push('Bulgarian Split Squat');
  state.weeks = {
    '1': {
      dates: { mon: '2026-12-21' },
      lifts: { mon: day.lifts },
      liftOrder: { mon: day.liftsOrder },
      notes: { mon: '' }, gymRpe: { mon: '' }, gymStats: { mon: {} }, bodyWeight: { mon: '' }, runs: {},
    },
  };
  const recap = buildSessionRecap(state, '1', 'mon', null, 'strength');
  assert.equal(recap.tonnage, 2503, 'recap surfaces keep the existing whole-kg display rounding');
  assert.equal(recap.workingSets, 5);
  assert.equal(recap.partialTonnage, 320);
  const lunge = recap.lifts.find((lift) => lift.name === 'Dumbbell One Arm Lunge');
  assert.equal(lunge.structuredSets, 1);
  assert.equal(lunge.structuredSegments, 2);
  const html = renderSessionRecapHTML(recap, [], null, 'summary', { studio: true });
  assert.match(html, /data-volume-explanation/);
  assert.match(html, /How working volume is calculated/);
  assert.match(html, /5 working-set equivalents/);
  assert.match(html, /1 structured \(2 segments, counted once\)/);
  assert.match(html, /1 partial-side set \(320 kg\)/);
  assert.match(html, /warm-up excluded/);
  const breakdown = renderSessionRecapHTML(recap, [], null, 'breakdown', { studio: true });
  assert.match(breakdown, /data-volume-explanation/);

  const strength = collectStrengthPerformance(state, '1', 'mon');
  assert.equal(strength.workingSets, 5);
  assert.equal(strength.structuredSets, 1);
  assert.equal(strength.partialSets, 1);
  assert.equal(strength.partialVolume, 320);
  assert.equal(strength.volume, 2503);
  const lungeRow = strength.volumeRows.find((row) => row.exercise === 'Dumbbell One Arm Lunge');
  assert.equal(lungeRow.structuredSets, 1);
  assert.equal(lungeRow.structuredSegments, 2);
  assert.equal(lungeRow.volume, 640);
});

test('historical editing keeps structured rows intact and previews canonical volume changes', () => {
  const state = baseState();
  const day = canonicalStructuredDay(state);
  state.weeks = {
    '1': {
      dates: { mon: '2026-12-21' },
      lifts: { mon: JSON.parse(JSON.stringify(day.lifts)) },
      liftOrder: { mon: [...day.liftsOrder] },
      notes: { mon: '' }, gymRpe: { mon: '' }, gymStats: { mon: {} }, bodyWeight: { mon: '' }, runs: {},
    },
  };
  const draft = buildSavedWorkoutDraft(state.weeks['1'], 'mon');
  const baseline = previewSavedWorkoutCorrection(state, '1', 'mon', draft);
  assert.equal(baseline.before.volumeKg, 2502.5);
  assert.equal(baseline.before.sets, 5, 'structured parent counts once in the saved editor');
  assert.equal(baseline.material, false, 'opening the editor causes no material change');
  // Edit an ordinary historical set (squat 5 → 6 reps): +112.5 kg, set count unchanged.
  draft.lifts['Barbell Back Squat'][0].r = '6';
  const squatEdit = previewSavedWorkoutCorrection(state, '1', 'mon', draft);
  assert.equal(squatEdit.before.volumeKg, 2502.5);
  assert.equal(squatEdit.after.volumeKg, 2615);
  assert.equal(squatEdit.after.sets, 5);
  // Restore, then edit a structured segment (drop 8 → 9 reps/leg): +30 kg,
  // still one working-set equivalent, and history is only changed on commit.
  draft.lifts['Barbell Back Squat'][0].r = '5';
  draft.lifts['Dumbbell One Arm Lunge'][0].segments[1].r = '9';
  const structuredEdit = previewSavedWorkoutCorrection(state, '1', 'mon', draft);
  assert.equal(structuredEdit.before.volumeKg, 2502.5);
  assert.equal(structuredEdit.after.volumeKg, 2532.5);
  assert.equal(structuredEdit.after.sets, 5);
  assert.equal(state.weeks['1'].lifts.mon['Dumbbell One Arm Lunge'][0].segments[1].r, '8', 'preview never mutates stored history');
  commitSavedWorkoutDraft(state.weeks['1'], 'mon', draft);
  const stored = state.weeks['1'].lifts.mon['Dumbbell One Arm Lunge'][0];
  assert.equal(stored.class, 'drop');
  assert.equal(stored.segments.length, 2);
  assert.equal(stored.segments[1].r, '9');
  const committed = accountStrengthSets(Object.values(state.weeks['1'].lifts.mon).flat());
  assert.equal(committed.workingVolumeKg, 2532.5);
  assert.equal(committed.workingSets, 5);
});

test('B1 conventions stay readable in set summaries and B8 historical labels name the convention', () => {
  const state = baseState();
  const db = stampCompletedSet({ w: '20', r: '10', c: true }, 'Dumbbell Bench Press', state);
  const lunge = stampCompletedSet({ w: '20', r: '10', c: true }, 'Dumbbell One Arm Lunge', state);
  assert.equal(setSummary(db, 'kg'), '20kg each × 10');
  assert.equal(setSummary(lunge, 'kg'), '20kg × 10/leg');
  assert.equal(setSummary({ w: '', r: '1', c: true }, 'kg'), '1 rep');
  const dbLabels = savedSetConventionLabels(db, 'Dumbbell Bench Press', 'kg', state);
  assert.equal(dbLabels.weight, 'Weight (kg each)');
  assert.equal(dbLabels.reps, 'Reps');
  const lungeLabels = savedSetConventionLabels(lunge, 'Dumbbell One Arm Lunge', 'kg', state);
  assert.equal(lungeLabels.weight, 'Weight (kg)');
  assert.equal(lungeLabels.reps, 'Reps/leg');
  assert.equal(lungeLabels.repsSuffix, '/leg');
  const assisted = savedSetConventionLabels({ w: '', r: '8', c: true, loadMode: 'assisted', assistKg: '20' }, 'Assisted Pull-Up', 'kg', state);
  assert.equal(assisted.weight, 'Assist (kg)');
  assert.equal(assisted.weightField, 'assistKg');
});

test('B9 first-ever session does not surface the current session as a previous best', () => {
  const state = baseState();
  state.exerciseStats = { 'barbell_bench_press': { allTimeMax: 120, legacyMax: 0 } };
  state.weeks = { '1': { lifts: { mon: { 'Barbell Bench Press': [stampCompletedSet({ w: '100', r: '5', c: true }, 'Barbell Bench Press', state)] } } } };
  const history = exerciseLoggerHistory(state, 'Barbell Bench Press', { weekKey: '1', day: 'mon', beforeDate: '2026-12-21' });
  assert.equal(history.latest, null);
  assert.equal(history.globalBestEstimated1RM, 0, 'current session aggregate is not a previous record');
  // A real prior dated workout remains visible.
  state.weeks['1'].dates = { mon: '2026-12-20' };
  const prior = exerciseLoggerHistory(state, 'Barbell Bench Press', { weekKey: '2', day: 'mon', beforeDate: '2026-12-21' });
  assert.ok(prior.latest);
  assert.ok(prior.globalBestEstimated1RM > 0);
});

test('B10 drop-set seeding rounds with the athlete equipment and reports the actual percentage', () => {
  const state = baseState();
  const seed = dropSetSeed(20, 'Dumbbell Bench Press', state);
  assert.equal(seed.ok, true);
  assert.equal(seed.appliedKg, 15);
  assert.equal(seed.targetKg, 16);
  assert.equal(seed.actualPercent, 25);
  assert.equal(seed.exact, false);
  assert.match(seed.message, /15 kg/);
  assert.match(seed.message, /25% lighter/);
  assert.match(seed.message, /rounded from 16 kg/);
  // A seed that lands exactly on an achievable step is reported as exact.
  const exact = dropSetSeed(40, 'Barbell Bench Press', state);
  assert.equal(exact.ok, true);
  assert.equal(exact.appliedKg, 32.5);
  assert.equal(exact.actualPercent, 18.8);
  assert.equal(exact.exact, false, 'does not pretend 32.5 is 32');
});

test('interactive volume breakdown uses canonical accounting and separates partial/warm-up work', () => {
  const state = baseState();
  const { lifts } = canonicalStructuredDay(state);
  const partialSide = stampCompletedSet({
    c: false,
    loadModel: { sideLogging: 'independent' },
    sides: {
      left: { w: '20', r: '8', c: true },
      right: { w: '20', r: '4', c: false },
    },
  }, 'Bulgarian Split Squat', state);
  lifts['Bulgarian Split Squat'] = [partialSide];
  state.weeks = { '1': { lifts: { mon: lifts }, liftOrder: { mon: ['Barbell Bench Press', 'Dumbbell Bench Press', 'Dumbbell One Arm Lunge', 'Barbell Back Squat', 'Bulgarian Split Squat'] } } };
  const model = buildVolumeBreakdownModel(state, '1', 'mon');
  assert.equal(model.totals.workingVolumeKg, 2502.5);
  assert.equal(model.totals.workingSets, 5);
  assert.equal(model.totals.partialSets, 1);
  assert.equal(model.totals.partialVolumeKg, 320);
  assert.equal(model.totalReps, 60, 'warm-up reps and partial side reps are not counted as working reps');
  assert.equal(model.rows.length, 5);
  const lungeRow = model.rows.find((row) => row.liftName === 'Dumbbell One Arm Lunge');
  assert.equal(lungeRow.workingVolumeKg, 640);
  assert.equal(lungeRow.workingSets, 1);
  const html = volumeBreakdownHTML(model);
  assert.match(html, /2,502\.5 kg/);
  assert.match(html, /Bulg.*Split Squat/);
  assert.match(html, /1 partial-side set/);
  assert.match(html, /warm-up.*excluded/i);
  assert.match(html, /data-sheet-action="jump"/);
  assert.equal(volumeBreakdownHTML(buildVolumeBreakdownModel(baseState(), '1', 'mon')).includes('No completed sets yet'), true);
});

test('B5 activation start guard excludes pre-activation dates but respects explicit start dates', () => {
  const explicit = { activeActivationId: 'a1', activations: [{ id: 'a1', startDate: '2026-12-24', startedAt: '2026-12-24T08:00:00Z', status: 'active' }] };
  assert.equal(activationPlanStartDate(explicit), '2026-12-24');
  assert.equal(isBeforeActivationPlanStart(explicit, '2026-12-23'), true);
  assert.equal(isBeforeActivationPlanStart(explicit, '2026-12-24'), false);
  const legacy = { activeActivationId: 'a2', activations: [{ id: 'a2', legacy: true, startedAt: '2026-12-26T08:00:00Z', status: 'active' }] };
  assert.equal(activationPlanStartDate(legacy), null, 'legacy migration timestamp is not historical evidence');
  assert.equal(isBeforeActivationPlanStart(legacy, '2026-12-20'), false);
});

test('E2 cadence normalisation is source/semantics aware and preserves raw values', () => {
  // No semantics: conservative pass-through (never a numeric threshold guess).
  assert.deepEqual(normaliseCadenceValue(85, 'running'), { value: 85, normalised: false, sourceValue: 85, unit: 'spm' });
  assert.deepEqual(normaliseCadenceValue(85, 'running', { sourceUnit: 'strides/min' }), { value: 170, normalised: true, sourceValue: 85, unit: 'spm' });
  assert.deepEqual(normaliseCadenceValue(110, 'running', { sourceUnit: 'steps/min' }), { value: 110, normalised: false, sourceValue: 110, unit: 'spm' });
  assert.deepEqual(normaliseCadenceValue(170, 'running', { sourceUnit: 'strides/min' }), { value: 340, normalised: true, sourceValue: 170, unit: 'spm' });
  assert.deepEqual(normaliseCadenceValue(112, 'walking'), { value: 112, normalised: false, sourceValue: 112, unit: 'spm' });
  assert.deepEqual(normaliseCadenceValue(90, 'cycling'), { value: 90, normalised: false, sourceValue: 90, unit: 'rpm' });
  assert.equal(normaliseCadenceValue(null, 'running').value, null);
  // Legacy raw FIT projections (no marker) convert uniformly; new/declared runs never double.
  assert.equal(storedRunCadence({ type: 'run', source: 'fit', avgCadence: 84 }), 168);
  assert.equal(storedRunCadence({ type: 'run', source: 'fit', avgCadence: 110, cadenceNormalization: { applied: false, sourceUnit: 'steps/min', factor: 1 } }), 110);
  assert.equal(storedRunCadence({ type: 'run', source: 'fit', avgCadence: 168, cadenceNormalization: { applied: true, sourceUnit: 'strides/min', factor: 2 } }), 168);
  assert.equal(storedRunCadence({ type: 'run', source: 'fit', avgCadence: 170 }), 340);
  assert.equal(storedRunCadence({ type: 'walk', source: 'fit', avgCadence: 112 }), 112);
  assert.equal(storedRunCadence({ type: 'run', source: 'manual', avgCadence: 84 }), 84);
  const samples = [{ cadence: 84 }, { cadence: 160 }];
  const sessions = [{ avgCadence: 84, maxCadence: 92 }];
  const laps = [{ avgCadence: 84 }];
  const aggregate = { avgCadence: 84, maxCadence: 92 };
  const result = normaliseFitCadenceEvidence({ activityType: 'running', samples, sessions, laps, aggregate, sourceSemantics: { sourceUnit: 'strides/min' } });
  assert.equal(result.applied, true);
  assert.equal(result.factor, 2);
  assert.equal(samples[0].cadence, 168);
  assert.equal(samples[0].sourceCadence, 84);
  assert.equal(samples[1].cadence, 320, 'raw stride-rate semantics convert the whole recording uniformly');
  assert.equal(sessions[0].avgCadence, 168);
  assert.equal(laps[0].avgCadence, 168);
  assert.equal(aggregate.avgCadence, 168);
  const cycling = normaliseFitCadenceEvidence({ activityType: 'cycling', samples: [{ cadence: 84 }], aggregate: { avgCadence: 84 } });
  assert.equal(cycling.applied, false);
  assert.equal(cycling.kind, 'cycling');
});

test('E1 chart geometry keeps genuine zeros and missing breaks inside the plot bounds', () => {
  const geometry = computeChartGeometry({ values: [0, 5, null, 0], width: 360, height: 210, zeroBaseline: false });
  for (const point of geometry.points) {
    assert.ok(point.x >= geometry.plotLeft && point.x <= geometry.plotRight, 'x inside plot');
    assert.ok(point.y >= geometry.plotTop && point.y <= geometry.plotBottom, 'y inside plot');
  }
  assert.equal(geometry.points[2].missing, true);
  assert.equal(geometry.points[2].value, 0, 'missing sample is a break, not a fabricated reading');
  assert.equal(geometry.minValue, 0);
  assert.ok(geometry.maxValue > 5);
  const flatZero = computeChartGeometry({ values: [0, 0, 0], width: 360, height: 210, zeroBaseline: false });
  assert.ok(flatZero.points.every((point) => point.y >= flatZero.plotTop && point.y <= flatZero.plotBottom));
  const html = interactiveChartHTML({
    id: 'e1-test', title: 'Test', points: geometry.points.map((point, index) => ({ x: index, value: point.value })),
    geometry, linePath: geometry.linePath, areaPath: geometry.areaPath,
    yFormat: String, xFormat: String, tooltipHTML: ['a', 'b', 'c', 'd'],
  });
  assert.match(html, /clipPath/);
  assert.match(html, /<g clip-path="url\(#ichart\d+Clip\)">/);
});
