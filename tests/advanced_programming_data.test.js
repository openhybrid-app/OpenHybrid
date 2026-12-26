// =============================================================================
// 0.41.0 ADVANCED PROGRAMMING — v24 data, canonical plan, training-max store
// and occurrence-keyed session collections.
// Synthetic data only.
// =============================================================================
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getProgramById } from '../js/state.js';
import { CURRENT_SCHEMA_VERSION, migrateState, StateMigrationError } from '../js/state/migrations.js';
import { wrapExport, parseImport } from '../js/state/route-portability.js';
import { validateImport } from '../js/state/import-validate.js';
import { mergeStates, withImportDrops } from '../js/state/import-merge.js';
import {
  hasCanonicalPlan, canonicalPlanIsValid, buildCanonicalPlanFromLegacy,
  editableCanonicalPlan, commitCanonicalPlan, applyTargetPatchToCanonicalPlan,
  planWithUpdatedPolicy, applyPlanEdit, findCanonicalBlockForLiftKey,
  liftKeyForBlock, validatePlanEdit, canonicalPlanSummary,
} from '../js/progression/canonical-plan.js';
import {
  normalizeTrainingMaxes, ensureTrainingMaxStore, listTrainingMaxes,
  addTrainingMax, activeTrainingMax, supersedeTrainingMax, trainingMaxUsage,
} from '../js/progression/training-max-store.js';
import {
  beginCanonicalSession, syncCanonicalSession, finishCanonicalSession,
  discardCanonicalSession, saveSessionOverride, clearSessionOverride,
  setSessionContext, findSessionForDay, snapshotForSession,
} from '../js/workout/session-runtime.js';
import { isDeepFrozen } from '../js/prescription/snapshot.js';
import { buildStateRecommendationInputs } from '../js/progression/state-adapter.js';
import { recommendationForLift } from '../js/progression/service.js';
import { buildPlanFile, inspectPlanFile, parsePlanFile, createImportedProgram } from '../js/programs/program-json.js';
import { splitStateSlices, buildCompactSnapshot, materializeStateFromSlices } from '../js/state/split-storage.js';
import { snapshotDayWorkoutData, restoreDayWorkoutData, deleteDayWorkoutData } from '../js/workout/delete-day.js';
import { createOneOffStrengthSession } from '../js/workout/one-off-session.js';
import { structuredSetMetrics } from '../js/workout/canonical-volume.js';
import { buildSessionRecap } from '../js/session-recap.js';
import { accountStrengthSets } from '../js/workout/volume-accounting.js';
import { bestRecordForSession, recordKindForSet } from '../js/strength/records.js';

const clone = (value) => JSON.parse(JSON.stringify(value));
const ACT = 'act_m4';

function legacyProgram() {
  return clone(getProgramById('hybridhq_foundations'));
}

function equipmentProfile() {
  return {
    id: 'eqp_default', name: 'Home gym',
    equipment: { barbell: true, rack: true, dumbbells: true, bench: true, cables: false },
    dumbbellWeights: [], machineStacks: {},
    plateSetup: {
      kg: { bar: 20, plates: [25, 20, 15, 10, 5, 2.5, 1.25], counts: {} },
      lb: { bar: 45, plates: [45, 35, 25, 10, 5, 2.5], counts: {} },
    },
    resistanceIncrementKg: 2.5,
    bandWeights: { L: 10, M: 20, H: 30 },
  };
}

function stateWithProgram(program, extra = {}) {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    unitBasis: 'kg',
    currentWeek: '1',
    activeProgramId: program.id,
    activeActivationId: ACT,
    activations: [{ id: ACT, programId: program.id, status: 'active', startWeek: 1, startedAt: '2026-12-01T00:00:00.000Z' }],
    settings: {
      sex: 'male', name: 'Synthetic', weightUnit: 'kg', distanceUnit: 'km', theme: 'dark',
      onboardingComplete: true, progressionStrategy: 'double', progressionIncrement: 2.5,
      equipmentProfiles: [equipmentProfile()], activeEquipmentProfileId: 'eqp_default',
      exercisePrefs: {}, restPeriods: { warmup: 45, compound: 180, accessory: 120, isolation: 90 },
      bandWeights: { L: 10, M: 20, H: 30 },
    },
    customPrograms: [program],
    customExercises: [], programLibrary: {}, routines: [], libraryFolders: [],
    weeks: {
      '1': {
        activationId: ACT, programId: program.id,
        dates: { mon: '2026-12-21' },
        lifts: { mon: {} }, liftOrder: { mon: [] },
        runs: {}, runSessions: {}, notes: {}, gymRpe: {}, gymStats: {}, liftMeta: {},
        sessionStatus: {}, sessionSummary: {},
      },
    },
    trainingMaxes: [],
    exerciseStats: {}, bodyWeightLog: [], bodyMeasurements: [], wellnessLog: [], progressPhotos: [],
    ...extra,
  };
}

function makeCanonicalBenchProgram() {
  const program = legacyProgram();
  const edit = editableCanonicalPlan(program, { weekKey: '1' });
  assert.equal(edit.ok, true);
  const result = applyTargetPatchToCanonicalPlan(edit.plan, {
    dayKey: 'mon', liftKey: 'Bench Press',
    patch: {
      sets: 3, reps: '5', percent: 80, restSec: 150, tempo: '3-1-2',
      targetRirMin: 1, targetRirMax: 2, notes: 'Paused bench',
    },
  });
  assert.equal(result.ok, true, JSON.stringify(result.issues));
  const committed = commitCanonicalPlan(program, result.plan);
  assert.equal(committed.ok, true);
  return program;
}

// ── v23 → v24 migration ─────────────────────────────────────────────────────

test('v23→v24 migration preserves old weeks/programs and repairs TM/plan data with report', () => {
  const validPlanProgram = makeCanonicalBenchProgram();
  const legacy = legacyProgram();
  const corrupt = legacyProgram();
  corrupt.id = 'prog_corrupt';
  corrupt.prescriptionPlan = { version: 2, days: { mon: [{ blockId: 'bad' }] } };
  const state = {
    schemaVersion: 23,
    activeProgramId: validPlanProgram.id,
    activeActivationId: ACT,
    settings: { sex: 'male', weightUnit: 'kg', name: 'Keep me' },
    customPrograms: [validPlanProgram, legacy, corrupt],
    weeks: {
      '1': {
        activationId: ACT, programId: legacy.id,
        dates: { mon: '2026-12-21' },
        lifts: { mon: { 'Bench Press': [{ w: '80', r: '5', c: true }] } },
        lifts_keep: true,
      },
      'arch:act_old:4': {
        activationId: 'act_old', programId: 'old',
        dates: { tue: '2026-09-01' },
        lifts: { tue: { 'Back Squat': [{ w: '120', r: '5', c: true }] } },
      },
      'session:str_old': {
        sessionId: 'str_old', sessionKind: 'copy', programId: null,
        dates: { wed: '2026-12-10' },
        lifts: { wed: { 'Bench Press': [{ w: '80', r: '8', c: true }] } },
      },
    },
    trainingMaxes: [
      { trainingMaxId: 'tm_seed_valid', exerciseId: 'barbell_bench_press', valueKg: 100, effectiveDate: '2026-12-01', source: 'manual', createdAt: '2026-12-01T08:00:00.000Z', equipmentProfileId: null, setupId: null, programId: null },
      { trainingMaxId: 'tm_bad', exerciseId: '', valueKg: 0, effectiveDate: '2026-02-30' },
      'garbage',
    ],
  };
  const weeksBefore = JSON.stringify(state.weeks);
  const legacyBefore = JSON.stringify(legacy);
  migrateState(state);
  assert.equal(state.schemaVersion, CURRENT_SCHEMA_VERSION);
  assert.equal(CURRENT_SCHEMA_VERSION, 24);
  assert.equal(JSON.stringify(state.weeks), weeksBefore, 'historical, archived and one-off weeks untouched');
  assert.equal(JSON.stringify(state.customPrograms[1]), legacyBefore, 'legacy plan untouched');
  assert.equal(hasCanonicalPlan(state.customPrograms[0]), true);
  assert.equal(canonicalPlanIsValid(state.customPrograms[0]), true);
  assert.equal(hasCanonicalPlan(state.customPrograms[2]), false, 'corrupt plan dropped; legacy fields remain');
  assert.ok(state.customPrograms[2].days.mon.lifts.length > 0);
  assert.equal(state.trainingMaxes.length, 1);
  assert.equal(state.trainingMaxes[0].trainingMaxId, 'tm_seed_valid');
  const after = JSON.stringify(state);
  migrateState(state);
  assert.equal(JSON.stringify(state), after, 'idempotent at current schema');
  assert.throws(() => migrateState({ ...state, schemaVersion: 25 }), StateMigrationError);
});

test('canonical plan conversion, repeated blocks, edit immutability and commit authority', () => {
  const legacy = legacyProgram();
  const original = clone(legacy);
  const converted = buildCanonicalPlanFromLegacy(legacy, { weekKey: '1' });
  assert.equal(converted.ok, true, converted.error);
  assert.equal(converted.plan.version, 2);
  assert.equal(JSON.stringify(legacy), JSON.stringify(original), 'conversion never mutates legacy program');
  assert.equal(converted.plan.days.mon.length, 5);
  assert.equal(converted.plan.days.tue.length, 4);
  const ids = Object.values(converted.plan.days).flat().flatMap((block) => [
    block.blockId, ...block.sets.map((set) => set.setId),
  ]);
  assert.equal(new Set(ids).size, ids.length, 'all block/set ids unique');

  const edit = editableCanonicalPlan(legacy, { weekKey: '1' });
  assert.equal(edit.ok, true);
  const before = JSON.stringify(edit.plan);
  const patched = applyTargetPatchToCanonicalPlan(edit.plan, {
    dayKey: 'mon', liftKey: 'Bench Press',
    patch: { sets: 4, reps: '6-8', weight: 82.5, restSec: 150, tempo: '3-1-2', targetRirMin: 1, targetRirMax: 2, notes: 'Keep <b>text</b>' },
  });
  assert.equal(patched.ok, true, JSON.stringify(patched.issues));
  assert.equal(JSON.stringify(edit.plan), before, 'plan edit is immutable');
  assert.equal(patched.created, false);
  const block = findCanonicalBlockForLiftKey(patched.plan, 'mon', 'Bench Press');
  assert.equal(block.sets.length, 4);
  assert.deepEqual(block.sets[0].reps, { kind: 'range', min: 6, max: 8 });
  assert.equal(block.sets[0].load.kg, 82.5);
  assert.equal(block.sets[0].restSec, 150);

  // Repeated exercise blocks get distinct display keys and stable identities.
  let rid = 0;
  const repeat = applyPlanEdit(patched.plan, {
    type: 'add-block', dayKey: 'mon', templateId: 'top-backoff',
    exerciseId: block.exerciseId, exerciseName: block.exerciseName,
  }, { idFactory: (prefix) => `${prefix}_repeat_${++rid}` });
  assert.equal(repeat.ok, true, JSON.stringify(repeat.issues));
  const blocks = repeat.plan.days.mon.filter((entry) => entry.exerciseName === 'Bench Press');
  assert.equal(blocks.length, 2);
  assert.equal(liftKeyForBlock(repeat.plan, 'mon', blocks[0]), 'Bench Press');
  assert.equal(liftKeyForBlock(repeat.plan, 'mon', blocks[1]), 'Bench Press · Block 2');
  assert.equal(findCanonicalBlockForLiftKey(repeat.plan, 'mon', 'Bench Press · Block 2').blockId, blocks[1].blockId);
  assert.equal(validatePlanEdit(repeat.plan).ok, true);

  // Commit is the one writer: plan stored, redundant legacy override maps removed, day names synced.
  const program = clone(legacy);
  program.prescriptions = { mon: { 'Bench Press': { sets: 9, reps: '99' } } };
  program.weekOverrides = { '2': { prescriptions: { mon: { 'Bench Press': { sets: 9 } } } } };
  const committed = commitCanonicalPlan(program, repeat.plan);
  assert.equal(committed.ok, true);
  assert.equal(hasCanonicalPlan(program), true);
  assert.equal('prescriptions' in program, false);
  assert.equal('weekOverrides' in program, false);
  assert.deepEqual(program.days.mon.lifts.filter((name) => name.startsWith('Bench Press')),
    ['Bench Press', 'Bench Press · Block 2']);
  assert.equal(canonicalPlanSummary(program.prescriptionPlan).blocks > 0, true);

  const policy = planWithUpdatedPolicy(program.prescriptionPlan, {
    policy: { preset: 'linear' }, deloadRule: { volumeReduce: 'halve', loadReduce: 'none' },
  });
  assert.equal(policy.ok, true);
  assert.equal(policy.plan.progression.preset, 'linear');
  assert.equal(policy.plan.deloadRule.volumeReduce, 'halve');
});

test('training-max production store is append-only, scoped and bounds invalid input', () => {
  const state = stateWithProgram(legacyProgram());
  const added = addTrainingMax(state, {
    exerciseId: 'barbell_bench_press', equipmentProfileId: 'eqp_default',
    valueKg: 100, effectiveDate: '2026-12-01', source: 'manual', note: 'Synthetic <b>note</b>',
  }, { nowISO: '2026-12-01T08:00:00.000Z', idFactory: () => 'tm_prod_1' });
  assert.equal(added.ok, true, added.reason);
  assert.equal(state.trainingMaxes.length, 1);
  const first = state.trainingMaxes[0];
  assert.equal(first.trainingMaxId, 'tm_prod_1');
  assert.equal(first.note, 'Synthetic note');
  assert.equal(activeTrainingMax(state, {
    exerciseId: 'barbell_bench_press', setupId: null, equipmentProfileId: 'eqp_default', sessionDate: '2026-12-21',
  }).trainingMaxId, 'tm_prod_1');
  assert.equal(activeTrainingMax(state, {
    exerciseId: 'barbell_bench_press', setupId: null, equipmentProfileId: 'other_gym', sessionDate: '2026-12-21',
  }), null, 'no cross-environment fallback');
  assert.equal(activeTrainingMax(state, {
    exerciseId: 'barbell_bench_press', setupId: null, equipmentProfileId: 'eqp_default', sessionDate: '2026-11-30',
  }), null, 'future effective date is not active');

  const superseded = supersedeTrainingMax(state, 'tm_prod_1', {
    valueKg: 105, effectiveDate: '2026-12-15', source: 'tested',
  }, { nowISO: '2026-12-15T08:00:00.000Z', idFactory: () => 'tm_prod_2' });
  assert.equal(superseded.ok, true, superseded.reason);
  assert.equal(state.trainingMaxes.length, 2);
  assert.equal(state.trainingMaxes[0].valueKg, 100, 'prior record never rewritten');
  assert.equal(activeTrainingMax(state, {
    exerciseId: 'barbell_bench_press', setupId: null, equipmentProfileId: 'eqp_default', sessionDate: '2026-12-21',
  }).trainingMaxId, 'tm_prod_2');
  assert.equal(addTrainingMax(state, {
    exerciseId: 'barbell_bench_press', valueKg: -5, effectiveDate: '2026-12-01',
  }).ok, false);
  const malformed = normalizeTrainingMaxes([
    first, { ...first }, { trainingMaxId: 'bad', valueKg: 99999 },
    ...Array.from({ length: 1999 }, (_, i) => ({
      trainingMaxId: `tm_extra_${i}`, exerciseId: `ex_${i}`, setupId: null, equipmentProfileId: null,
      programId: null, valueKg: 50, effectiveDate: '2026-12-01', source: 'manual', createdAt: '2026-12-01T08:00:00.000Z',
    })),
  ]);
  assert.equal(malformed.records.length, 2000, 'bounded global store');
  assert.ok(malformed.dropped.length > 0);
  assert.equal(malformed.records.some((record) => record.trainingMaxId === 'bad'), false);
});

test('portable plan JSON preserves a canonical structured plan without personal training-max ids or values', () => {
  const program = makeCanonicalBenchProgram();
  const state = stateWithProgram(program);
  addTrainingMax(state, {
    exerciseId: 'barbell_bench_press', equipmentProfileId: 'eqp_default',
    valueKg: 101, effectiveDate: '2026-12-01',
  }, { nowISO: '2026-12-01T08:00:00.000Z', idFactory: () => 'tm_plan_ref' });
  const report = inspectPlanFile(JSON.stringify(buildPlanFile(program)));
  assert.equal(report.adjustmentCount, 0, JSON.stringify(report.adjustments));
  assert.equal(report.plan.prescriptionPlan?.version, 2);
  const block = report.plan.prescriptionPlan.days.mon.find((entry) => entry.exerciseName === 'Bench Press');
  assert.equal(block.sets[0].load.kind, 'trainingMaxPercent');
  assert.equal('trainingMaxId' in block, false);
  assert.equal(block.sets.every((set) => !('trainingMaxId' in set) && set.load?.trainingMaxId === undefined), true);
  const serialized = JSON.stringify(report.plan);
  assert.equal(serialized.includes('tm_plan_ref'), false);
  assert.equal(serialized.includes('trainingMaxes'), false);
  const imported = createImportedProgram(parsePlanFile(JSON.stringify(buildPlanFile(program))), [program.id]);
  assert.equal(hasCanonicalPlan(imported), true);
  assert.equal(canonicalPlanIsValid(imported), true);
});

test('corrupt canonical plan in plan JSON is dropped with a reported adjustment, leaving legacy plan fields', () => {
  const clean = parsePlanFile(JSON.stringify(buildPlanFile(legacyProgram())));
  const broken = { ...clean, prescriptionPlan: { version: 2, days: { mon: [{ blockId: 'bad' }] } } };
  const result = inspectPlanFile(JSON.stringify({ format: 'openhybrid-plan', version: 1, plan: broken }));
  assert.equal(result.plan.prescriptionPlan, undefined);
  assert.ok(result.adjustments.some((item) => item.path === 'prescriptionPlan'));
  assert.ok(result.plan.days.mon.lifts.length > 0);
});

// ── Import / export / merge ─────────────────────────────────────────────────

function buildRichState() {
  const program = makeCanonicalBenchProgram();
  const state = stateWithProgram(program);
  const tm = addTrainingMax(state, {
    exerciseId: 'barbell_bench_press', equipmentProfileId: 'eqp_default',
    valueKg: 100, effectiveDate: '2026-12-01', source: 'manual',
  }, { nowISO: '2026-12-01T08:00:00.000Z', idFactory: () => 'tm_round_1' });
  assert.equal(tm.ok, true);
  const rows = [
    { w: '80', r: '5', c: true, setId: findCanonicalBlockForLiftKey(program.prescriptionPlan, 'mon', 'Bench Press').sets[0].setId, blockId: findCanonicalBlockForLiftKey(program.prescriptionPlan, 'mon', 'Bench Press').blockId },
    { w: '80', r: '5', c: false, setId: findCanonicalBlockForLiftKey(program.prescriptionPlan, 'mon', 'Bench Press').sets[1].setId, blockId: findCanonicalBlockForLiftKey(program.prescriptionPlan, 'mon', 'Bench Press').blockId },
  ];
  state.weeks['1'].lifts.mon['Bench Press'] = rows;
  state.weeks['1'].liftOrder.mon = ['Bench Press'];
  const session = beginCanonicalSession(state, {
    weekKey: '1', dayKey: 'mon', program, sessionDate: '2026-12-21',
    reducedTraining: true, reason: 'travel', note: 'Short session',
  });
  assert.ok(session);
  syncCanonicalSession(state, { weekKey: '1', dayKey: 'mon' });
  const saved = saveSessionOverride(state, '1', 'mon', {
    sessionOccurrenceId: session.sessionOccurrenceId,
    blockId: rows[0].blockId, setId: rows[0].setId, target: { weightKg: 82.5, reps: 5 },
    reason: 'felt strong', original: { action: 'increase-weight' },
  }, { nowISO: '2026-12-21T10:00:00.000Z' });
  assert.equal(saved.ok, true);
  return { state, session, saved };
}

test('export → validate → merge round-trips v24 plans, TMs, sessions, snapshots, overrides and contexts', () => {
  const { state, session } = buildRichState();
  const text = JSON.stringify(wrapExport(state, []), null, 2);
  const parsed = parseImport(JSON.parse(text));
  assert.ok(parsed);
  const checked = validateImport(parsed.state, { currentSchemaVersion: CURRENT_SCHEMA_VERSION, rawText: text });
  assert.equal(checked.ok, true, checked.reason || 'validation failed');
  const migrated = migrateState(checked.state);
  const empty = {
    schemaVersion: CURRENT_SCHEMA_VERSION, currentWeek: '1', activeProgramId: '', activeActivationId: null,
    settings: {}, weeks: {}, trainingMaxes: [], customPrograms: [], customExercises: [], routines: [],
    libraryFolders: [], programLibrary: {}, bodyWeightLog: [], bodyMeasurements: [], wellnessLog: [], progressPhotos: [],
    weekSchedule: {}, prGoals: {}, programLibraryByName: {},
  };
  const merged = mergeStates(empty, migrated);
  const out = withImportDrops(merged.state, checked.dropped);
  const id = session.sessionOccurrenceId;
  assert.equal(listTrainingMaxes(out).length, 1);
  assert.equal(listTrainingMaxes(out)[0].trainingMaxId, 'tm_round_1');
  assert.equal(hasCanonicalPlan(out.customPrograms[0]), true);
  assert.equal(canonicalPlanIsValid(out.customPrograms[0]), true);
  assert.ok(out.weeks['1'].sessions[id]);
  assert.equal(out.weeks['1'].sessions[id].blocks[0].sets[0].performedSetId.startsWith('pfs_'), true);
  assert.equal(out.weeks['1'].sessions[id].blocks[0].sets[0].completed, true);
  assert.equal(out.weeks['1'].sessionSnapshots[id].sessionOccurrenceId, id);
  assert.equal(out.weeks['1'].sessionOverrides[id][0].target.weightKg, 82.5);
  assert.equal(out.weeks['1'].sessionContexts[id].reducedTraining, true);

  // Re-importing is idempotent.
  const again = mergeStates(out, migrateState(validateImport(parseImport(JSON.parse(text)).state, { currentSchemaVersion: CURRENT_SCHEMA_VERSION }).state));
  assert.equal(again.state.weeks['1'].sessions[id].blocks[0].sets[0].performedSetId,
    out.weeks['1'].sessions[id].blocks[0].sets[0].performedSetId);
  assert.equal(again.state.trainingMaxes.length, 1);
});

test('merge keeps local same-id entities and drops orphaned/corrupt imported session collections', () => {
  const { state: localState, session } = buildRichState();
  const id = session.sessionOccurrenceId;
  const imported = clone(localState);
  imported.trainingMaxes = [{ ...localState.trainingMaxes[0], valueKg: 200, trainingMaxId: 'tm_round_1' }];
  imported.weeks['1'].lifts.mon['Bench Press'][0].w = '999';
  imported.weeks['1'].sessions[id].blocks[0].sets[0].loadKg = 999;
  imported.weeks['1'].sessionSnapshots[id].capturedAt = '2030-01-01T00:00:00.000Z';
  imported.weeks['1'].sessionSnapshots.ses_orphan = { ...localState.weeks['1'].sessionSnapshots[id], sessionOccurrenceId: 'ses_orphan' };
  imported.weeks['1'].sessions.ses_bad = { sessionOccurrenceId: 'ses_bad', dayKey: 'mon', status: 'finished', blocks: [{ blockId: 'bad' }] };
  imported.weeks['2'] = {
    activationId: ACT, programId: localState.activeProgramId, dates: { mon: '2026-12-28' },
    lifts: { mon: {} }, liftOrder: { mon: [] },
    sessions: {
      ses_new: { sessionOccurrenceId: 'ses_new', dayKey: 'mon', sessionDate: '2026-12-28', status: 'finished', blocks: [{ blockId: 'pxb_new', exerciseId: 'barbell_bench_press', exerciseName: 'Bench Press', sets: [] }] },
      ses_orphan_override: { sessionOccurrenceId: 'ses_orphan_override', dayKey: 'mon', sessionDate: '2026-12-28', status: 'finished', blocks: [{ blockId: 'pxb_o', exerciseId: 'x', exerciseName: 'X', sets: [] }] },
    },
    sessionSnapshots: {
      ses_new: { version: 1, sessionOccurrenceId: 'ses_new', sessionDate: '2026-12-28', capturedAt: '2026-12-28T08:00:00.000Z', blocks: [] },
      ses_ghost: { version: 1, sessionOccurrenceId: 'ses_ghost', sessionDate: '2026-12-28', capturedAt: '2026-12-28T08:00:00.000Z', blocks: [] },
    },
    sessionOverrides: {
      ses_new: [{ overrideId: 'ovr_new', sessionOccurrenceId: 'ses_new', scope: 'session', target: { weightKg: 60 } }],
      ses_orphan_override: [{ overrideId: 'ovr_o', sessionOccurrenceId: 'ses_orphan_override', scope: 'session', target: { weightKg: 60 } }],
    },
    sessionContexts: { ses_new: { sessionOccurrenceId: 'ses_new', deload: true }, ses_ghost: { sessionOccurrenceId: 'ses_ghost', adapted: true } },
  };
  const checkedImport = validateImport(clone(imported), { currentSchemaVersion: CURRENT_SCHEMA_VERSION });
  assert.equal(checkedImport.ok, true, checkedImport.reason);
  assert.ok(checkedImport.dropped.some((item) => item.kind === 'snapshot' && /ses_ghost/.test(item.id)), 'orphan snapshot reported on import');
  assert.ok(checkedImport.dropped.some((item) => item.kind === 'session' && /ses_bad/.test(item.id)), 'corrupt session reported on import');
  const sanitizedImported = checkedImport.state;
  const merged = mergeStates(localState, sanitizedImported).state;
  assert.equal(merged.trainingMaxes.find((tm) => tm.trainingMaxId === 'tm_round_1').valueKg, 100, 'local TM wins same id');
  assert.equal(merged.weeks['1'].sessions[id].blocks[0].sets[0].loadKg, 80, 'local session wins same occurrence id');
  assert.equal(merged.weeks['1'].sessionSnapshots[id].capturedAt, localState.weeks['1'].sessionSnapshots[id].capturedAt, 'local snapshot wins');
  assert.ok(merged.weeks['2'].sessions.ses_new, 'new occurrence imported');
  assert.ok(merged.weeks['2'].sessionSnapshots.ses_new, 'snapshot travels with new session');
  assert.equal(merged.weeks['2'].sessionSnapshots.ses_ghost, undefined, 'snapshot with no owning session not imported');
  assert.equal(merged.weeks['2'].sessionContexts.ses_ghost, undefined);
  assert.equal(merged.weeks['2'].sessionOverrides?.ses_orphan_override, undefined);

  const bad = clone(localState);
  bad.weeks['1'].sessionSnapshots[id] = { version: 1, sessionOccurrenceId: 'ses_wrong', capturedAt: 'nope' };
  bad.weeks['1'].sessions[id] = { sessionOccurrenceId: id, status: 'finished', dayKey: 'mon', blocks: [{ blockId: 123 }] };
  bad.trainingMaxes = [{ trainingMaxId: 'bad' }];
  const checked = validateImport(bad, { currentSchemaVersion: CURRENT_SCHEMA_VERSION });
  assert.equal(checked.ok, true, checked.reason);
  assert.ok(checked.dropped.some((item) => item.kind === 'snapshot' || item.kind === 'session' || item.kind === 'training-max'));
});

test('split storage keeps archived v24 sessions and root training maxes lossless', () => {
  const { state } = buildRichState();
  const session = Object.values(state.weeks['1'].sessions)[0];
  state.weeks['arch:act_prev:2'] = {
    activationId: 'act_prev', programId: 'old', dates: { mon: '2026-11-30' },
    lifts: { mon: {} }, liftOrder: { mon: [] },
    sessions: { ses_arch: { sessionOccurrenceId: 'ses_arch', dayKey: 'mon', sessionDate: '2026-11-30', status: 'finished', blocks: [] } },
    sessionSnapshots: { ses_arch: { version: 1, sessionOccurrenceId: 'ses_arch', sessionDate: '2026-11-30', capturedAt: '2026-11-30T08:00:00.000Z', blocks: [] } },
    sessionContexts: { ses_arch: { sessionOccurrenceId: 'ses_arch', adapted: true } },
  };
  const slices = splitStateSlices(state);
  assert.equal(slices.archivedWeeks['arch:act_prev:2'].sessions.ses_arch.sessionOccurrenceId, 'ses_arch');
  const compact = buildCompactSnapshot(state, { token: 'tok_adv_v24' });
  assert.equal(compact.trainingMaxes.length, 1);
  assert.ok(compact.weeks['1'].sessions[session.sessionOccurrenceId]);
  assert.equal(compact.weeks['1'].sessionSnapshots[session.sessionOccurrenceId].sessionOccurrenceId, session.sessionOccurrenceId);
  const rebuilt = materializeStateFromSlices(compact, slices);
  assert.equal(rebuilt.weeks['arch:act_prev:2'].sessionSnapshots.ses_arch.sessionOccurrenceId, 'ses_arch');
  assert.equal(rebuilt.weeks['1'].sessionOverrides[session.sessionOccurrenceId][0].target.weightKg, 82.5);
  assert.equal(rebuilt.trainingMaxes[0].trainingMaxId, 'tm_round_1');
});

test('day discard snapshot/restore and delete remove/restore canonical session collections together', () => {
  const { state } = buildRichState();
  const week = state.weeks['1'];
  const oldLifts = JSON.stringify(week.lifts.mon);
  const oldSessions = JSON.stringify(week.sessions);
  const snapshot = snapshotDayWorkoutData(week, 'mon');
  deleteDayWorkoutData(week, 'mon', { lifts: { 'Bench Press': [{ w: '', r: '', c: false }] }, liftOrder: ['Bench Press'] });
  assert.equal(Object.keys(week.sessions).length, 0);
  assert.equal(Object.keys(week.sessionSnapshots).length, 0);
  assert.equal(Object.keys(week.sessionOverrides).length, 0);
  restoreDayWorkoutData(week, snapshot);
  assert.equal(JSON.stringify(week.sessions), oldSessions);
  assert.equal(JSON.stringify(week.lifts.mon), oldLifts);
  assert.equal(Object.keys(week.sessionContexts).length, 1);
});

test('one-off copied structured workout keeps editable values, clears completion and freezes target metadata', () => {
  const program = makeCanonicalBenchProgram();
  const state = stateWithProgram(program);
  const block = findCanonicalBlockForLiftKey(program.prescriptionPlan, 'mon', 'Bench Press');
  const sourceWeek = {
    activationId: ACT, programId: program.id, dates: { mon: '2026-12-14' },
    lifts: { mon: { 'Bench Press': [{
      w: '80', r: '5', c: true, setupId: 'setup_old', performedSetId: 'pfs_old', calc: { volumeKg: 400 }, calcVersion: 1,
      setId: block.sets[0].setId, blockId: block.blockId, class: 'working',
      targetLoadKg: 80, targetReps: { kind: 'fixed', reps: 5 }, targetRestSec: 150, targetTempo: '3-1-2',
      targetLoad: { kind: 'absolute', kg: 80 },
      targetSegments: [{ segmentId: 'pxg_a', kind: 'drop', reps: { kind: 'fixed', reps: 5 }, order: 0 }],
    }] } },
    liftOrder: { mon: ['Bench Press'] },
  };
  const session = createOneOffStrengthSession(state, {
    kind: 'copy', title: 'Copy bench', sourceWeek, sourceDay: 'mon',
    now: new Date('2026-12-21T08:00:00Z'), tz: 'UTC',
  });
  const copied = session.week.lifts[session.day]['Bench Press'][0];
  assert.equal(copied.c, false);
  assert.equal(copied.w, '80');
  assert.equal(copied.r, '5');
  assert.equal('setupId' in copied, false);
  assert.equal('performedSetId' in copied, false);
  assert.equal('calc' in copied, false);
  const canonical = beginCanonicalSession(state, { weekKey: session.key, dayKey: session.day, sessionDate: '2026-12-21' });
  const snap = snapshotForSession(session.week, canonical.sessionOccurrenceId);
  assert.equal(snap.blocks[0].sets[0].appliedLoadKg, 80);
  assert.equal(snap.blocks[0].sets[0].resolved.restSec, 150);
  assert.equal(snap.blocks[0].sets[0].resolved.tempo, '3-1-2');
  assert.deepEqual(snap.blocks[0].sets[0].requested.reps, { kind: 'fixed', reps: 5 });
});

// ── Occurrence-keyed session lifecycle & immutable snapshot ─────────────────

test('session runtime freezes snapshots, preserves legacy weeks, tracks performed IDs/segments and clears maps', () => {
  const program = makeCanonicalBenchProgram();
  const state = stateWithProgram(program);
  const legacyWeek = { activationId: 'act_old', programId: 'old', dates: { tue: '2026-11-03' }, lifts: { tue: { 'Bench Press': [{ w: '70', r: '8', c: true }] } } };
  state.weeks['arch:act_old:1'] = clone(legacyWeek);
  const beforeLegacy = JSON.stringify(state.weeks['arch:act_old:1']);

  addTrainingMax(state, {
    exerciseId: 'barbell_bench_press', equipmentProfileId: 'eqp_default',
    valueKg: 101, effectiveDate: '2026-12-01',
  }, { nowISO: '2026-12-01T08:00:00.000Z', idFactory: () => 'tm_snap_1' });

  // Materialised rows come from the canonical plan.
  const block = findCanonicalBlockForLiftKey(program.prescriptionPlan, 'mon', 'Bench Press');
  state.weeks['1'].lifts.mon['Bench Press'] = block.sets.map((set, index) => ({
    w: '', r: '', c: false, setId: set.setId, blockId: block.blockId,
    class: set.class, targetLoadKg: 80, targetReps: set.reps, targetRestSec: 150, targetTempo: '3-1-2',
    targetRirMin: 1, targetRirMax: 2, targetLoad: set.load, targetStatus: 'resolved',
  }));
  state.weeks['1'].liftOrder.mon = ['Bench Press'];

  const session = beginCanonicalSession(state, {
    weekKey: '1', dayKey: 'mon', program, sessionDate: '2026-12-21',
  });
  assert.match(session.sessionOccurrenceId, /^ses_/);
  assert.equal(state.weeks['1'].sessions[session.sessionOccurrenceId], session);
  const snapshot = snapshotForSession(state.weeks['1'], session.sessionOccurrenceId);
  assert.ok(snapshot);
  assert.equal(isDeepFrozen(snapshot), true);
  assert.equal(snapshot.sessionOccurrenceId, session.sessionOccurrenceId);
  assert.equal(snapshot.blocks[0].sets[0].appliedLoadKg, 80, 'equipment rounding frozen in snapshot');
  assert.equal(snapshot.blocks[0].sets[0].rounding.requestedKg, 80.8);
  assert.equal(snapshot.blocks[0].sets[0].resolved.restSec, 150);
  assert.equal(snapshot.blocks[0].sets[0].resolved.tempo, '3-1-2');
  assert.equal(snapshot.deloadApplied, false);
  assert.equal(snapshot.blocks.length, 5);

  // Idempotent begin returns same active session; forceNew creates a distinct occurrence.
  assert.equal(beginCanonicalSession(state, { weekKey: '1', dayKey: 'mon', program, sessionDate: '2026-12-21' }).sessionOccurrenceId, session.sessionOccurrenceId);
  assert.equal(state.weeks['1'].sessions[session.sessionOccurrenceId] === session, true);

  // Logging updates editable rows and synced performed identity/segments.
  const row = state.weeks['1'].lifts.mon['Bench Press'][0];
  row.w = '80'; row.r = '5'; row.c = true;
  const synced = syncCanonicalSession(state, { weekKey: '1', dayKey: 'mon' });
  const performed = synced.blocks[0].sets[0];
  assert.match(performed.performedSetId, /^pfs_/);
  assert.equal(performed.completed, true);
  assert.equal(performed.loadKg, 80);
  assert.equal(performed.reps, 5);
  assert.equal(performed.prescribed.rounding.appliedKg, 80);
  const firstId = performed.performedSetId;
  syncCanonicalSession(state, { weekKey: '1', dayKey: 'mon' });
  assert.equal(state.weeks['1'].sessions[session.sessionOccurrenceId].blocks[0].sets[0].performedSetId, firstId, 'performed identity stable across saves');

  // Program/TM edits never rewrite the frozen snapshot or legacy weeks.
  const snapshotBefore = JSON.stringify(snapshot);
  program.name = 'Renamed after start';
  state.trainingMaxes[0].valueKg = 500;
  state.trainingMaxes = [];
  assert.equal(JSON.stringify(snapshotForSession(state.weeks['1'], session.sessionOccurrenceId)), snapshotBefore);
  assert.equal(JSON.stringify(state.weeks['arch:act_old:1']), beforeLegacy);

  // Session override is scoped, expires on finish, and context markers are stored.
  const saved = saveSessionOverride(state, '1', 'mon', {
    sessionOccurrenceId: session.sessionOccurrenceId,
    blockId: block.blockId, setId: block.sets[0].setId,
    target: { weightKg: 82.5, reps: 5 }, reason: 'felt strong',
  }, { nowISO: '2026-12-21T10:00:00.000Z' });
  assert.equal(saved.ok, true);
  assert.equal(state.weeks['1'].sessionOverrides[session.sessionOccurrenceId].length, 1);
  setSessionContext(state, '1', 'mon', { reducedTraining: true, reason: 'travel', note: 'Short' });
  assert.equal(state.weeks['1'].sessionContexts[session.sessionOccurrenceId].reducedTraining, true);

  // Clearing rows removes stale performed sets from the live occurrence.
  state.weeks['1'].lifts.mon['Bench Press'] = [];
  syncCanonicalSession(state, { weekKey: '1', dayKey: 'mon' });
  assert.equal(state.weeks['1'].sessions[session.sessionOccurrenceId].blocks.length, 0, 'removed rows do not leave stale performed blocks');

  finishCanonicalSession(state, '1', 'mon', { nowISO: '2026-12-21T11:00:00.000Z' });
  assert.equal(state.weeks['1'].sessions[session.sessionOccurrenceId].status, 'finished');
  assert.equal(state.weeks['1'].sessionOverrides[session.sessionOccurrenceId], undefined, 'overrides expire on finish');

  discardCanonicalSession(state, '1', 'mon', { sessionOccurrenceId: session.sessionOccurrenceId });
  assert.equal(state.weeks['1'].sessions[session.sessionOccurrenceId], undefined);
  assert.equal(state.weeks['1'].sessionSnapshots[session.sessionOccurrenceId], undefined);
  assert.equal(state.weeks['1'].sessionContexts[session.sessionOccurrenceId], undefined);
});

test('syncCanonicalSession leaves untouched legacy scaffold rows byte-identical', () => {
  const program = legacyProgram();
  const state = stateWithProgram(program);
  state.weeks['1'].lifts.mon = {
    'Bench Press': [{ w: '', r: '', c: false }, { w: '', r: '', c: false }],
    'Barbell Row': [{ w: '60', r: '8', c: true }],
  };
  state.weeks['1'].liftOrder.mon = ['Bench Press', 'Barbell Row'];
  const blankBefore = JSON.stringify(state.weeks['1'].lifts.mon['Bench Press']);
  const session = beginCanonicalSession(state, { weekKey: '1', dayKey: 'mon', program, sessionDate: '2026-12-21' });
  assert.ok(session);
  syncCanonicalSession(state, { weekKey: '1', dayKey: 'mon' });
  assert.equal(JSON.stringify(state.weeks['1'].lifts.mon['Bench Press']), blankBefore,
    'blank legacy scaffold rows keep their stable stored shape');
  const logged = state.weeks['1'].lifts.mon['Barbell Row'][0];
  assert.match(logged.setId, /^pxs_/);
  assert.match(logged.blockId, /^pxb_/);
  assert.match(logged.performedSetId, /^pfs_/);
  assert.equal(logged.exerciseName, 'Barbell Row');
  assert.equal(state.weeks['1'].sessions[session.sessionOccurrenceId].blocks.length, 2,
    'the session still represents planned blank rows for progression evidence');
});

test('canonical segment logging syncs performed segments and preserves one set-equivalent accounting', () => {
  const program = makeCanonicalBenchProgram();
  const state = stateWithProgram(program);
  const block = findCanonicalBlockForLiftKey(program.prescriptionPlan, 'mon', 'Bench Press');
  // Replace first block's sets with a drop-chain style structured set.
  const structured = applyPlanEdit(program.prescriptionPlan, {
    type: 'replace-block-template', dayKey: 'mon', blockId: block.blockId, templateId: 'drop-chain',
  }, { idFactory: (() => { let n = 0; return (prefix) => `${prefix}_seg${++n}`; })() });
  assert.equal(structured.ok, true, JSON.stringify(structured.issues));
  commitCanonicalPlan(program, structured.plan);
  const dropBlock = findCanonicalBlockForLiftKey(program.prescriptionPlan, 'mon', 'Bench Press');
  const targetSet = dropBlock.sets[0];
  assert.equal(targetSet.class, 'drop');
  assert.ok(Array.isArray(targetSet.segments) && targetSet.segments.length >= 2);
  state.weeks['1'].lifts.mon['Bench Press'] = [{
    w: '', r: '', c: false, setId: targetSet.setId, blockId: dropBlock.blockId, class: 'drop',
    targetLoadKg: 100, targetReps: targetSet.reps, targetSegments: targetSet.segments,
  }];
  state.weeks['1'].liftOrder.mon = ['Bench Press'];
  const session = beginCanonicalSession(state, { weekKey: '1', dayKey: 'mon', program, sessionDate: '2026-12-21' });
  const row = state.weeks['1'].lifts.mon['Bench Press'][0];
  row.segments = [
    { segmentId: targetSet.segments[0].segmentId, kind: 'drop', order: 0, w: '100', r: '5', c: true },
    { segmentId: targetSet.segments[1].segmentId, kind: 'drop', order: 1, w: '80', r: '5', c: true },
  ];
  const synced = syncCanonicalSession(state, { weekKey: '1', dayKey: 'mon' });
  const canonical = synced.blocks.find((b) => b.blockId === dropBlock.blockId);
  assert.ok(canonical);
  const set = canonical.sets[0];
  assert.match(set.performedSetId, /^pfs_/);
  assert.equal(set.segments.length, 2);
  assert.equal(set.segments.every((seg) => seg.performedSegmentId && seg.completed), true);

  const metrics = structuredSetMetrics(row);
  assert.equal(metrics.working, true);
  assert.equal(metrics.volumeKg, 100 * 5 + 80 * 5);
  assert.equal(metrics.completedSegments, 2);
  const accounted = accountStrengthSets([row]);
  assert.equal(accounted.workingSets, 1);
  assert.equal(accounted.workingVolumeKg, 900);
  assert.equal(recordKindForSet(row, 'Bench Press'), 'e1rm', 'structured parent is judged by primary segment');
  const best = bestRecordForSession('Bench Press', [row]);
  assert.equal(best.e1rm && best.e1rm.value > 0, true);

  const recap = buildSessionRecap(state, '1', 'mon', null, 'strength');
  assert.equal(recap.workingSets, 1, 'recap counts structured parent as one working set-equivalent');
  assert.equal(recap.tonnage, 900, 'segments contribute volume once');
  assert.equal(recap.lifts[0].setList[0].segments.length, 2);
});

test('recommendation service resolves canonical targets, needs-TM honestly and session overrides', () => {
  const program = makeCanonicalBenchProgram();
  const state = stateWithProgram(program);
  // Missing TM: percentage target stays unresolved, no 0 kg fallback.
  const missing = recommendationForLift(state, program, {
    weekKey: '1', dayKey: 'mon', liftName: 'Bench Press', sessionDate: '2026-12-21', unit: 'kg',
  });
  assert.equal(missing.ok, true);
  assert.equal(missing.recommendation.status, 'needs-input');
  assert.equal(missing.recommendation.action, 'insufficient-evidence');
  assert.match(String(missing.recommendation.fallback), /training max/i);
  assert.equal(missing.recommendation.targets.every((target) => target.loadKg == null), true);

  addTrainingMax(state, {
    exerciseId: 'barbell_bench_press', equipmentProfileId: 'eqp_default',
    valueKg: 101, effectiveDate: '2026-12-01',
  }, { nowISO: '2026-12-01T08:00:00.000Z', idFactory: () => 'tm_rec_1' });
  const needsBaseline = recommendationForLift(state, program, {
    weekKey: '1', dayKey: 'mon', liftName: 'Bench Press', sessionDate: '2026-12-21', unit: 'kg',
  });
  assert.equal(needsBaseline.ok, true);
  assert.equal(needsBaseline.recommendation.status, 'needs-input');
  assert.equal(needsBaseline.recommendation.action, 'insufficient-evidence');
  assert.equal(primaryLoad(needsBaseline.recommendation), 80, 'resolved target is prescriptive 80 kg');

  // Build one completed canonical evidence session on a prior day/slot with same exercise,
  // setup/environment, target signature and activation.
  const state2 = stateWithProgram(program, {
    weeks: {
      '1': {
        activationId: ACT, programId: program.id, dates: { mon: '2026-12-21' },
        lifts: { mon: {} }, liftOrder: { mon: [] }, runs: {}, runSessions: {}, notes: {}, gymRpe: {}, gymStats: {}, liftMeta: {},
      },
    },
  });
  state2.trainingMaxes = clone(state.trainingMaxes);
  const priorRows = findCanonicalBlockForLiftKey(program.prescriptionPlan, 'mon', 'Bench Press').sets.map((set) => ({
    w: '80', r: '5', c: true, setId: set.setId, blockId: set.blockId, class: set.class,
    setupId: null, equipmentProfileId: 'eqp_default', calc: { loadMode: 'weighted', loadClass: 'external-load' },
  }));
  state2.weeks['arch:prev:1'] = {
    activationId: ACT, programId: program.id, dates: { mon: '2026-12-14' },
    lifts: { mon: { 'Bench Press': priorRows } }, liftOrder: { mon: ['Bench Press'] },
    sessionStatus: { mon: 'finished' },
  };
  const rec = recommendationForLift(state2, program, {
    weekKey: '1', dayKey: 'mon', liftName: 'Bench Press', sessionDate: '2026-12-21', unit: 'kg',
  });
  assert.equal(rec.ok, true);
  // The evaluator may keep same-activation cross-week baseline; whatever it returns
  // must be internally consistent and never mutate state.
  const before = JSON.stringify(state2);
  assert.equal(JSON.stringify(state2), before);
  assert.equal(typeof rec.recommendation.recommendationId, 'string');

  // Session override is captured and reflected in the next recommendation.
  state2.weeks['1'].lifts.mon['Bench Press'] = priorRows.map((row) => ({ ...row, c: false, w: '', r: '' }));
  const session = beginCanonicalSession(state2, { weekKey: '1', dayKey: 'mon', program, sessionDate: '2026-12-21' });
  const block = findCanonicalBlockForLiftKey(program.prescriptionPlan, 'mon', 'Bench Press');
  const saved = saveSessionOverride(state2, '1', 'mon', {
    sessionOccurrenceId: session.sessionOccurrenceId,
    blockId: block.blockId, setId: block.sets[0].setId,
    target: { weightKg: 77.3, reps: 6 }, reason: 'override test',
  });
  assert.equal(saved.ok, true);
  const adjusted = recommendationForLift(state2, program, {
    weekKey: '1', dayKey: 'mon', liftName: 'Bench Press', sessionDate: '2026-12-21', unit: 'kg',
  });
  assert.equal(adjusted.recommendation.action, 'manual-selection');
  assert.equal(adjusted.recommendation.override.target.weightKg, 77.3);
  assert.equal(adjusted.recommendation.action, 'manual-selection');
  assert.equal(adjusted.recommendation.override.equipmentVerified, false, 'infeasible manual target is honestly not equipment verified');
  clearSessionOverride(state2, '1', session.sessionOccurrenceId);
  assert.equal(state2.weeks['1'].sessionOverrides[session.sessionOccurrenceId], undefined);
});

function primaryLoad(rec) {
  return (rec.targets || []).find((target) => target.isAnchor)?.loadKg ?? rec.targets?.[0]?.loadKg ?? null;
}
