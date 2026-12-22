// =============================================================================
// M3.5 / M3.6 — CSV v2, native plan v2, routine JSON v1, training context v2,
// Markdown brief and returned-programme prompt/schema/example.
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTrainingCsv } from '../js/portability/csv-export.js';
import {
  applyWorkoutCsvImport, parseCsv, parseWorkoutCsv, previewWorkoutCsvImport,
} from '../js/portability/import-workout-csv.js';
import {
  PLAN_FILE_FORMAT, PLAN_FILE_VERSION, buildPlanFile, inspectPlanFile, parsePlanFile,
  planImportPreviewLines,
} from '../js/programs/program-json.js';
import {
  ROUTINE_FILE_FORMAT, ROUTINE_FILE_VERSION, buildRoutineFile, createImportedRoutine,
  findDuplicateRoutines, inspectRoutineFile, parseRoutineFile, routineFilename,
  routineFingerprint, routineImportPreviewLines,
} from '../js/routines/routine-json.js';
import {
  CONTEXT_INCLUDE_GROUPS, TRAINING_CONTEXT_FORMAT, TRAINING_CONTEXT_VERSION,
  buildTrainingContext, buildTrainingContextMarkdown, trainingContextFilename, contextMarkdownCell,
} from '../js/portability/training-context.js';
import {
  PLAN_RESPONSE_JSON_SCHEMA, PROGRAMME_REQUEST_INSTRUCTIONS, buildPlanResponseExample,
  buildProgrammeRequestPrompt, planExchangeFilename,
} from '../js/portability/programme-exchange.js';
import { catalogueLoadModel, stampCompletedSet } from '../js/exercises/load-model.js';
import { setExerciseConvention } from '../js/workout/exercise-config.js';
import { addExerciseSetup, newExerciseSetupId } from '../js/workout/exercise-setups.js';
import { exerciseConfigKey } from '../js/workout/exercise-prefs.js';
import { calculateSet } from '../js/workout/set-calculator.js';
import { setVolume } from '../js/set-utils.js';
import { resolveExercise } from '../js/exercises/catalog.js';
import { liftTarget, prescribeSetsForLift } from '../js/engine.js';
import { buildRoutineFromPlanDay, routineSourceWeek } from '../js/routines/model.js';
import { loadModelForSet } from '../js/workout/load-mode.js';

function headersOf(csv) {
  return parseCsv(csv)[0];
}

function rowsOf(csv) {
  const rows = parseCsv(csv);
  return rows.slice(1).map((row) => Object.fromEntries(rows[0].map((key, i) => [key, row[i] ?? ''])));
}

test('CSV export v2 is additive, preserves old column order and round-trips conventions and independent sides', () => {
  const state = {
    currentWeek: '1',
    settings: { weightUnit: 'kg', exercisePrefs: {}, effortTrackingMode: 'off', restTiers: { warmup: 45, compound: 180, accessory: 120, isolation: 90 }, restOverrides: {} },
    bodyWeightLog: [{ date: '2026-11-16', weight: 80 }],
    weeks: {
      '2': {
        activationId: 'act_export', programId: 'hybrid_engine', dates: { mon: '2026-11-16' },
        lifts: { mon: {} }, liftOrder: { mon: [] }, liftMeta: { mon: {} }, notes: { mon: '' }, runs: {}, runSessions: {},
      },
    },
  };
  setExerciseConvention(state, 'Bulgarian Split Squat', {
    laterality: 'unilateral', sideStructure: 'paired', repEntry: 'per-side',
    sideLogging: 'independent', implementsMovedPerRep: 2, weightEntry: 'per-implement', sideUnit: 'leg',
  });
  setExerciseConvention(state, 'Pull-Up', { loadClass: 'assisted-bodyweight', supportsAssistance: true });
  const setup = addExerciseSetup(state, 'Bench Press', { name: 'Competition pause', loadModel: { implementsMovedPerRep: 1 } });
  assert.ok(setup);
  state.settings.exercisePrefs[exerciseConfigKey('Bulgarian Split Squat')].setups = [{ id: setup.id, name: 'Leg setup' }];
  state.settings.exercisePrefs[exerciseConfigKey('Bulgarian Split Squat')].activeSetupId = setup.id;

  const full = stampCompletedSet({
    w: '', r: '', c: true, rir: 2, tempo: '3-1-2', setupId: setup.id, note: 'paused',
    loadModel: { sideLogging: 'independent' },
    sides: { left: { w: '20', r: '10', c: true, rir: 2 }, right: { w: '20', r: '10', c: true } },
  }, 'Bulgarian Split Squat', state);
  const partial = stampCompletedSet({
    w: '', r: '', c: false, loadModel: { sideLogging: 'independent' },
    sides: { left: { w: '20', r: '10', c: true }, right: { w: '20', r: '10', c: false } },
  }, 'Bulgarian Split Squat', state);
  const assisted = stampCompletedSet({ w: '', r: '8', c: true, loadMode: 'assisted', assistKg: '20', rir: 1 }, 'Pull-Up', state);
  state.weeks['2'].lifts.mon['Bulgarian Split Squat'] = [full, partial];
  state.weeks['2'].lifts.mon['Pull-Up'] = [assisted];
  state.weeks['2'].liftOrder.mon = ['Bulgarian Split Squat', 'Pull-Up'];

  const csv = buildTrainingCsv(state, ['mon']);
  const header = headersOf(csv);
  // Legacy columns keep their exact prefix positions; convention columns append.
  assert.deepEqual(header.slice(0, 18), [
    'WeekKey', 'ActivationId', 'ProgramId', 'Day', 'Date', 'Exercise', 'Set',
    'WeightKg', 'Reps', 'Completed', 'SetMode', 'HoldSec', 'CarryDist', 'SetType',
    'RIR', 'SetNote', 'SetBasis', 'Failed',
  ]);
  for (const column of [
    'LoadMode', 'LoadClass', 'ImplementsPerRep', 'WeightEntry', 'RepEntry', 'Laterality',
    'SideStructure', 'SideLogging', 'SideUnit', 'AssistKg', 'Band', 'Tempo', 'SetupId',
    'CalcVersion', 'CalcSnapshot', 'SetLoadModel', 'LeftWeightKg', 'LeftReps', 'LeftCompleted',
    'RightWeightKg', 'RightReps', 'RightCompleted', 'RunSessionId',
  ]) assert.ok(header.includes(column), `header includes ${column}`);

  const exported = rowsOf(csv);
  const fullRow = exported.find((row) => row.LeftCompleted === 'true' && row.RightCompleted === 'true');
  assert.ok(fullRow);
  assert.equal(fullRow.LoadMode, 'weighted');
  assert.equal(fullRow.ImplementsPerRep, '2');
  assert.equal(fullRow.WeightEntry, 'per-implement');
  assert.equal(fullRow.RepEntry, 'per-side');
  assert.equal(fullRow.Laterality, 'unilateral');
  assert.equal(fullRow.SideLogging, 'independent');
  assert.equal(fullRow.SideUnit, 'leg');
  assert.equal(fullRow.Tempo, '3-1-2');
  assert.equal(fullRow.SetNote, 'paused');
  assert.equal(fullRow.SetupId, setup.id);
  assert.equal(fullRow.LeftWeightKg, '20');
  assert.equal(fullRow.LeftReps, '10');
  assert.equal(JSON.parse(fullRow.CalcSnapshot).version, 2);
  assert.ok(fullRow.SetLoadModel.includes('sideLogging'));

  const parsed = parseWorkoutCsv(csv, { unit: 'kg' });
  assert.equal(parsed.detected.includesConventions, true);
  assert.equal(parsed.detected.includesSides, true);
  assert.equal(parsed.detected.includesAssistBand, true);
  const session = parsed.sessions[0];
  const squatSets = session.entries['Bulgarian Split Squat'];
  assert.equal(squatSets.length, 2);
  const importedFull = squatSets[0];
  assert.equal(importedFull.c, true);
  assert.equal(importedFull.calcVersion, 2);
  assert.equal(importedFull.calc.sideLogging, 'independent');
  assert.equal(importedFull.note, 'paused');
  assert.equal(importedFull.tempo, '3-1-2');
  assert.equal(importedFull.note, 'paused');
  assert.equal(importedFull.setupId, setup.id);
  assert.equal(importedFull.sides.left.rir, 2);
  assert.equal(importedFull.rir, 2);
  assert.equal(calculateSet(importedFull).volumeKg, calculateSet(full).volumeKg);
  assert.equal(calculateSet(importedFull).volumeKg, 800);
  const importedPartial = squatSets[1];
  assert.equal(importedPartial.c, false);
  assert.equal(calculateSet(importedPartial).partial, true);
  assert.equal(calculateSet(importedPartial).volumeKg, 400);
  assert.equal(setVolume(importedPartial), 400);
  const pullUp = session.entries['Pull-Up'][0];
  assert.equal(pullUp.loadMode, 'assisted');
  assert.equal(pullUp.assistKg, '20');
  assert.equal(calculateSet(pullUp).volumeKg, 0, 'assistance stays non-tonnage after round-trip');

  // Apply into a fresh state; metadata and side work remain identical.
  const target = { weeks: {}, customExercises: [] };
  const applied = applyWorkoutCsvImport(target, parsed, { resolveName: (name) => resolveExercise(name)?.name || null });
  assert.equal(applied.added.length, 1);
  const importedWeek = target.weeks[applied.added[0]];
  const appliedSquat = importedWeek.lifts.mon['Bulgarian Split Squat'][0];
  assert.equal(calculateSet(appliedSquat).volumeKg, 800);
  assert.equal(appliedSquat.sides.right.r, '10');
  assert.equal(parseWorkoutCsv(csv, { unit: 'kg' }).totalSets, 3);
});

test('CSV import keeps legacy files safe, links legacy side rows and reports duplicate previews', () => {
  const legacy = 'date,exercise,weight,unit,reps\n2026-11-02,Bench,100,kg,5\n';
  const parsed = parseWorkoutCsv(legacy, { unit: 'kg' });
  assert.equal(parsed.detected.includesConventions, false);
  assert.equal(parsed.detected.includesSides, false);
  const state = { weeks: {}, customExercises: [] };
  assert.equal(previewWorkoutCsvImport(state, parsed).duplicates, 0);
  const first = applyWorkoutCsvImport(state, parsed, { resolveName: () => null });
  assert.equal(first.added.length, 1);
  assert.equal(JSON.stringify(state.weeks[first.added[0]].lifts.mon.Bench).includes('calc'), false);
  assert.equal(previewWorkoutCsvImport(state, parsed).duplicates, 1);
  const second = applyWorkoutCsvImport(state, parsed, { resolveName: () => null });
  assert.equal(second.added.length, 0);
  assert.equal(second.skipped.length, 1);

  const sideRows = parseWorkoutCsv([
    'date,exercise,set,side,weight,reps',
    '2026-11-02,One-Arm Dumbbell Row,1,L,30,10',
    '2026-11-02,One-Arm Dumbbell Row,1,R,30,10',
    '2026-11-03,Bulgarian Split Squat,1,L,20,8',
  ].join('\n'), { unit: 'kg' });
  const sideState = { weeks: {}, customExercises: [] };
  const sideResult = applyWorkoutCsvImport(sideState, sideRows, { resolveName: (name) => resolveExercise(name)?.name || null });
  const rowSets = Object.values(sideState.weeks[sideResult.added[0]].lifts.mon)[0];
  assert.equal(rowSets.length, 1);
  assert.equal(rowSets[0].sides.left.r, '10');
  assert.equal(rowSets[0].sides.right.r, '10');
  assert.equal(calculateSet(rowSets[0]).completed, true);
  assert.equal(calculateSet(rowSets[0]).partial, false);
  const bssSet = Object.values(sideState.weeks[sideResult.added[1]].lifts.tue)[0][0];
  assert.equal(bssSet.c, false);
  assert.equal(calculateSet(bssSet).partial, true);
  assert.equal(calculateSet(bssSet).volumeKg, 20 * 2 * 8, 'only the completed left side (pair per-hand × 8)');
});

test('native plan JSON v2 keeps structured prescription fields, reports bounds and stays backwards compatible', () => {
  const program = {
    name: 'Structured Block',
    totalWeeks: 4,
    tagline: 'Tagline',
    description: 'Description',
    category: 'custom',
    difficulty: 'intermediate',
    equipment: ['barbell'],
    goals: ['strength'],
    notes: 'Deload after week 3 if joints feel heavy.',
    progressionStyle: 'double',
    days: {
      mon: { title: 'Push', lifts: ['Bench Press', 'Farmer Carry'], runs: 'Rest' },
      tue: { title: 'Rest', lifts: [], runs: 'Rest' },
    },
    prescriptions: {
      mon: {
        'Bench Press': {
          sets: 4, reps: '5', weight: 100, restSec: 120,
          targetRirMin: 1, targetRirMax: 2,
          loadModel: { implementsMovedPerRep: 2, weightEntry: 'per-hand' },
          groupId: 'A',
        },
        'Farmer Carry': { sets: 3, reps: '0', mode: 'distance', dist: 40, sec: 60, basis: 'each' },
      },
    },
    weeklyVolModifiers: {
      1: { sets: 4, reps: 6, intensityLabel: 'Build' },
      4: { sets: 2, reps: 8, intensityLabel: 'Deload', deload: true },
    },
  };
  const file = buildPlanFile(program);
  assert.equal(file.format, PLAN_FILE_FORMAT);
  assert.equal(file.version, 2);
  assert.equal(PLAN_FILE_VERSION, 2);
  assert.equal(file.plan.notes, program.notes);
  assert.equal(file.plan.prescriptions.mon['Bench Press'].targetRirMin, 1);
  assert.equal(file.plan.prescriptions.mon['Bench Press'].restSec, 120);
  assert.equal(file.plan.prescriptions.mon['Bench Press'].groupId, 'A');
  assert.deepEqual(file.plan.prescriptions.mon['Bench Press'].loadModel, { implementsMovedPerRep: 2 },
    'export keeps only valid load convention fields');
  const fileInspection = inspectPlanFile(JSON.stringify(file));
  assert.equal(fileInspection.adjustmentCount, 0);

  const cleanFile = buildPlanFile({
    ...program,
    prescriptions: {
      mon: {
        'Bench Press': { ...program.prescriptions.mon['Bench Press'], loadModel: { implementsMovedPerRep: 2, weightEntry: 'per-implement' } },
        'Farmer Carry': program.prescriptions.mon['Farmer Carry'],
      },
    },
  });
  const clean = inspectPlanFile(JSON.stringify(cleanFile));
  assert.equal(clean.adjustmentCount, 0);
  const roundTrip = parsePlanFile(JSON.stringify(cleanFile));
  assert.deepEqual(roundTrip, cleanFile.plan);
  assert.equal(roundTrip.prescriptions.mon['Farmer Carry'].mode, 'distance');
  assert.equal(roundTrip.prescriptions.mon['Farmer Carry'].dist, 40);
  assert.equal(roundTrip.prescriptions.mon['Farmer Carry'].basis, 'each');
  assert.equal(roundTrip.weeklyVolModifiers['4'].deload, true);
  assert.equal(roundTrip.weeklyVolModifiers['1'].sets, 4);

  const dirty = inspectPlanFile(JSON.stringify({
    format: 'openhybrid-plan', version: 2, plan: {
      ...program,
      days: { ...program.days, mon: { ...program.days.mon, lifts: ['Bench Press'] } },
      prescriptions: { mon: { 'Bench Press': {
        sets: 4, reps: '5', mode: 'hold', sec: 999999, dist: -3, loadMode: 'magnet', bw: 'yes',
        band: 'XL', assistKg: -5, basis: 'weird', groupId: 'not a group!',
        loadModel: { implementsMovedPerRep: 99, junk: true }, notes: 'ignored',
      } } },
      weeklyVolModifiers: { 1: { sets: 99, reps: 0, intensityLabel: 'Build', extra: true } },
    },
  }));
  const byPath = Object.fromEntries(dirty.adjustments.map((entry) => [entry.path, entry]));
  assert.equal(dirty.plan.prescriptions.mon['Bench Press'].sets, 4);
  assert.equal('mode' in dirty.plan.prescriptions.mon['Bench Press'], false);
  assert.equal('sec' in dirty.plan.prescriptions.mon['Bench Press'], false);
  assert.equal('loadMode' in dirty.plan.prescriptions.mon['Bench Press'], false);
  assert.equal('bw' in dirty.plan.prescriptions.mon['Bench Press'], false);
  assert.equal('band' in dirty.plan.prescriptions.mon['Bench Press'], false);
  assert.equal('basis' in dirty.plan.prescriptions.mon['Bench Press'], false);
  assert.equal('groupId' in dirty.plan.prescriptions.mon['Bench Press'], false);
  assert.equal('loadModel' in dirty.plan.prescriptions.mon['Bench Press'], false);
  assert.match(byPath['prescriptions.mon.Bench Press.mode'].reason, /unsupported set shape/);
  assert.match(byPath['prescriptions.mon.Bench Press.loadModel'].reason, /invalid load convention value|unsupported load convention/);
  assert.equal(dirty.plan.weeklyVolModifiers['1'].sets, 20);
  assert.equal(dirty.plan.weeklyVolModifiers['1'].reps, 1);
  assert.match(byPath['weeklyVolModifiers.1.extra'].reason, /unsupported field ignored/);

  // Newer envelope versions are refused rather than silently misread; legacy v1 remains readable.
  assert.throws(() => inspectPlanFile(JSON.stringify({ format: 'openhybrid-plan', version: 99, plan: program })), /newer version/);
  assert.equal(parsePlanFile(JSON.stringify({ format: 'openhybrid-plan', version: 1, plan: program })).name, 'Structured Block');
  assert.match(planImportPreviewLines(clean.plan, clean, []).join('\n'), /No normalization changes are needed/);
});

test('plan v2 structured prescription conventions drive blank rows, targets and routine copies', () => {
  const source = {
    format: 'openhybrid-plan', version: 2,
    plan: {
      name: 'Structured Exchange', totalWeeks: 4, progressionStyle: 'double',
      days: {
        mon: {
          title: 'Conventions', runs: 'Rest',
          lifts: ['Bulgarian Split Squat', 'Pull-Up', 'Farmer Carry'],
        },
      },
      prescriptions: {
        mon: {
          'Bulgarian Split Squat': {
            sets: 3, reps: '8', weight: 20, restSec: 120, targetRirMin: 1, targetRirMax: 2,
            loadMode: 'weighted', basis: 'each',
            loadModel: {
              loadClass: 'external-load', laterality: 'unilateral', sideStructure: 'paired',
              repEntry: 'per-side', sideLogging: 'independent', implementsMovedPerRep: 2,
              weightEntry: 'per-implement', sideUnit: 'leg',
            },
          },
          'Pull-Up': {
            sets: 2, reps: '6', loadMode: 'assisted', assistKg: 20,
            loadModel: { loadClass: 'assisted-bodyweight', supportsAssistance: true },
          },
          'Farmer Carry': { sets: 2, reps: '0', mode: 'distance', dist: 40, sec: 60, basis: 'each' },
        },
      },
    },
  };
  const inspected = inspectPlanFile(JSON.stringify(source));
  assert.equal(inspected.adjustmentCount, 0, JSON.stringify(inspected.adjustments));
  const program = { id: 'prog_structured', ...inspected.plan };
  const state = { settings: { weightUnit: 'kg', exercisePrefs: {} } };
  const context = { program, week: '1', dayKey: 'mon' };

  const squatTarget = liftTarget('', 'Bulgarian Split Squat', {}, context);
  assert.equal(squatTarget.loadModel.sideLogging, 'independent');
  assert.equal(squatTarget.basis, 'each');
  const squatRow = prescribeSetsForLift('1', 'mon', 'Bulgarian Split Squat', '', {}, context)[0];
  assert.equal(squatRow.loadModel.sideLogging, 'independent');
  assert.equal(squatRow.basis, 'each');
  assert.equal(loadModelForSet('Bulgarian Split Squat', state, squatRow).weightEntryDefault, 'per-implement');
  assert.equal(loadModelForSet('Bulgarian Split Squat', state, squatRow).laterality, 'unilateral');

  const pullUpTarget = liftTarget('', 'Pull-Up', {}, context);
  assert.equal(pullUpTarget.loadMode, 'assisted');
  assert.equal(pullUpTarget.assistKg, 20);
  const pullUpRow = prescribeSetsForLift('1', 'mon', 'Pull-Up', '', {}, context)[0];
  assert.equal(pullUpRow.loadMode, 'assisted');
  assert.equal(pullUpRow.assistKg, '20');

  const carryTarget = liftTarget('', 'Farmer Carry', {}, context);
  assert.equal(carryTarget.mode, 'distance');
  assert.equal(carryTarget.dist, 40);
  assert.equal(carryTarget.sec, 60);
  const carryRow = prescribeSetsForLift('1', 'mon', 'Farmer Carry', '', {}, context)[0];
  assert.equal(carryRow.mode, 'distance');
  assert.equal(carryRow.basis, 'each');

  const routine = buildRoutineFromPlanDay(program, 'mon', { name: 'Convention day' });
  assert.equal(routine.prescriptions.mon['Bulgarian Split Squat'].loadModel.sideLogging, 'independent');
  assert.equal(routine.prescriptions.mon['Pull-Up'].loadMode, 'assisted');
  assert.equal(routine.prescriptions.mon['Pull-Up'].assistKg, 20);
  assert.equal(routine.prescriptions.mon['Farmer Carry'].mode, 'distance');
  assert.equal(routine.prescriptions.mon['Farmer Carry'].dist, 40);
  assert.equal(routine.prescriptions.mon['Farmer Carry'].sec, 60);
  const sourceWeek = routineSourceWeek(routine).sourceWeek;
  assert.equal(sourceWeek.lifts.mon['Bulgarian Split Squat'][0].loadModel.sideLogging, 'independent');
  assert.equal(sourceWeek.lifts.mon['Pull-Up'][0].loadMode, 'assisted');
  assert.equal(sourceWeek.lifts.mon['Pull-Up'][0].assistKg, '20');
  assert.equal(sourceWeek.lifts.mon['Farmer Carry'][0].mode, 'distance');
  assert.equal(sourceWeek.lifts.mon['Farmer Carry'][0].dist, 40);
  assert.equal(sourceWeek.lifts.mon['Farmer Carry'][0].sec, 60);
});

test('routine JSON v1 exports only template content, round-trips, reports adjustments and detects duplicates', () => {
  const stored = {
    kind: 'routine', id: 'rtn_original', name: 'Upper Pull', folderId: 'fld_1',
    createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-02T00:00:00.000Z',
    source: { activityId: 'str_1', programId: 'hybrid_engine', day: 'mon', date: '2026-11-01' },
    note: 'Warm up shoulders.', category: 'gym',
    days: { mon: { title: 'Upper Pull', badge: 'Routine', color: 'var(--accent-blue)', desc: '', runs: 'Rest', lifts: ['Barbell Row', 'Face Pull'] } },
    prescriptions: {
      mon: {
        'Barbell Row': {
          sets: 4, reps: '8', weight: 70, restSec: 120, targetRirMin: 1, targetRirMax: 2,
          loadModel: { weightEntry: 'combined', implementsMovedPerRep: 1 }, groupId: 'A',
        },
        'Face Pull': { sets: 3, reps: '12', weight: 25, restSec: 60, band: 'M', basis: 'each' },
      },
    },
    totalWeeks: 1,
    weeklyVolModifiers: { 1: { sets: 3, reps: 10, intensityLabel: '' } },
  };
  const file = buildRoutineFile(stored);
  assert.equal(file.format, ROUTINE_FILE_FORMAT);
  assert.equal(file.version, ROUTINE_FILE_VERSION);
  assert.equal(ROUTINE_FILE_VERSION, 1);
  const text = JSON.stringify(file);
  for (const forbidden of ['rtn_original', 'fld_1', 'str_1', 'createdAt', 'updatedAt', 'setupId']) {
    assert.equal(text.includes(forbidden), false, `routine export omits ${forbidden}`);
  }
  assert.equal(file.routine.note, 'Warm up shoulders.');
  assert.equal(file.routine.category, 'gym');
  assert.equal(file.routine.prescriptions.mon['Barbell Row'].loadModel.weightEntry, 'combined');
  const clean = inspectRoutineFile(text);
  assert.equal(clean.adjustmentCount, 0);
  assert.deepEqual(clean.adjustments, []);
  const parsed = parseRoutineFile(text);
  assert.deepEqual(parsed, file.routine);
  assert.equal(routineFingerprint(clean.routine), routineFingerprint(stored));
  assert.deepEqual(findDuplicateRoutines(clean.routine, [stored]), [{ id: 'rtn_original', name: 'Upper Pull' }]);
  assert.deepEqual(findDuplicateRoutines(clean.routine, []), []);
  assert.equal(routineFilename(stored), 'upper-pull.json');
  const preview = routineImportPreviewLines(clean.routine, clean, [{ id: 'rtn_original', name: 'Upper Pull' }]).join('\n');
  assert.match(preview, /Upper Pull · 2 exercises · 7 sets/);
  assert.match(preview, /Includes a routine note/);
  assert.match(preview, /Duplicate warning: "Upper Pull" already matches this routine content/);
  assert.match(preview, /No normalization changes are needed/);
  assert.match(preview, /template content only: history, folders, settings, playback identities and personal setup definitions are not included/);
  assert.match(preview, /Nothing is saved until you confirm/);

  const imported = createImportedRoutine(clean.routine, ['rtn_original']);
  assert.match(imported.id, /^rtn_/);
  assert.notEqual(imported.id, 'rtn_original');
  assert.equal(imported.kind, 'routine');
  assert.equal(imported.folderId, null);
  assert.equal(imported.name, 'Upper Pull');
  assert.equal(imported.note, 'Warm up shoulders.');
  assert.equal(imported.category, 'gym');
  assert.deepEqual(imported.days.mon.lifts, ['Barbell Row', 'Face Pull']);
  assert.equal(imported.prescriptions.mon['Barbell Row'].sets, 4);

  const dirty = inspectRoutineFile(JSON.stringify({
    format: 'openhybrid-routine', version: 1, routine: {
      name: '  Dirty Routine  ',
      note: 'x'.repeat(600),
      category: 'unknown',
      extra: true,
      days: { mon: { title: 'Day', lifts: ['Row', 'Missing', ''], desc: 5, extra: 1 } },
      prescriptions: {
        mon: {
          Row: {
            sets: 3, reps: '8', weight: 9999, restSec: -10, mode: 'weird', basis: 'no',
            loadMode: 'magnet', band: 'XL', bw: 'yes', assistKg: -1,
            targetRirMin: 4, targetRirMax: 1, groupId: 'bad id', loadModel: { implementsMovedPerRep: 1, junk: true },
          },
          Ghost: { sets: 3, reps: '8' },
        },
      },
      progressionStyle: 'mystery',
    },
  }));
  const paths = Object.fromEntries(dirty.adjustments.map((entry) => [entry.path, entry]));
  assert.equal(dirty.routine.name, 'Dirty Routine');
  assert.equal(dirty.routine.note.length, 500);
  assert.equal('category' in dirty.routine, false);
  assert.equal('extra' in dirty.routine, false);
  assert.equal(dirty.routine.days.mon.desc, '');
  assert.equal('Ghost' in dirty.routine.prescriptions.mon, false, 'prescription for a lift not on the day is dropped');
  assert.deepEqual(dirty.routine.days.mon.lifts, ['Row'], 'a lift with no prescription is omitted');
  const row = dirty.routine.prescriptions.mon.Row;
  assert.equal(row.weight, 500);
  assert.equal(row.restSec, 0);
  assert.equal(row.mode, undefined);
  assert.equal(row.band, undefined);
  assert.equal(row.targetRirMin, undefined);
  assert.equal(row.groupId, undefined);
  assert.deepEqual(row.loadModel, { implementsMovedPerRep: 1 });
  assert.match(paths['routine.name'].reason, /trimmed/);
  assert.match(paths['routine.note'].reason, /limited to 500/);
  assert.match(paths['routine.category'].reason, /unknown category/);
  assert.match(paths['routine.days.mon.lifts'].reason, /invalid exercise name/);
  assert.match(paths['routine.prescriptions.mon.Missing'].reason, /prescription must be an object; omitted/);
  assert.match(paths['routine.prescriptions.mon.Ghost'].reason, /not on this day/);
  assert.match(paths['routine.prescriptions.mon.Row.weight'].reason, /clamped/);
  assert.match(paths['routine.prescriptions.mon.Row.targetRirMin'].reason, /omitted/);
  assert.match(paths['routine.progressionStyle'].reason, /unsupported progression style/);
  assert.throws(() => inspectRoutineFile(JSON.stringify({ format: 'openhybrid-routine', version: 9, routine: stored })), /newer version/);
  assert.throws(() => inspectRoutineFile(JSON.stringify({ format: 'other', routine: stored })), /not an openHybrid routine/);
  assert.throws(() => inspectRoutineFile(JSON.stringify({ format: 'openhybrid-routine', version: 1, routine: { ...stored, days: { mon: { lifts: [] } }, prescriptions: {} } })), /no exercises/);
  assert.equal(planExchangeFilename('2026-11-24', 'schema'), 'openhybrid-plan-schema-2026-11-24.json');
});

function contextState() {
  const state = {
    currentWeek: '2',
    activeProgramId: 'hybrid_engine',
    settings: {
      sex: 'male', name: 'Private Athlete', weightUnit: 'kg', distanceUnit: 'km',
      fitnessGoal: 'hybrid', weightGoal: 'maintain', fitnessLevel: 'intermediate', equipmentTier: 'gym',
      equipment: { barbell: true, rack: true, dumbbells: true },
      exercisePrefs: {},
      effortTrackingMode: 'rir',
    },
    bodyWeightLog: [{ date: '2026-11-20', weight: 78.4 }],
    progressPhotos: [{ id: 'photo:2026-11-20', date: '2026-11-20' }],
    healthConnect: { steps: [{ date: '2026-11-20', value: 10000 }] },
    weeks: {
      '1': {
        dates: { mon: '2026-11-16', tue: '2026-11-17' },
        lifts: { mon: { 'Bench Press': [
          { c: true, w: '100', r: '5', rir: 2, isPR: true, prKind: 'e1rm', note: 'secret set note', setupId: 'exs_secret_setup' },
        ] } },
        notes: { mon: 'secret session note' },
        runs: { tue: { dist: '5', time: '25:00', route: [{ lat: 1, lng: 2 }] } },
      },
      '2': {
        dates: { mon: '2026-11-23' },
        lifts: { mon: { 'Bench Press': [
          { c: true, w: '102.5', r: '5', rir: 1 },
          { c: true, w: '60', r: '12', failure: true },
        ] } },
      },
    },
  };
  setExerciseConvention(state, 'Bench Press', { implementsMovedPerRep: 2, weightEntry: 'per-implement', laterality: 'bilateral' });
  const rawBench = state.weeks['2'].lifts.mon['Bench Press'][0];
  state.weeks['2'].lifts.mon['Bench Press'][0] = stampCompletedSet(rawBench, 'Bench Press', state);
  setExerciseConvention(state, 'Bulgarian Split Squat', {
    laterality: 'unilateral', sideStructure: 'paired', repEntry: 'per-side',
    sideLogging: 'independent', implementsMovedPerRep: 2, weightEntry: 'per-implement', sideUnit: 'leg',
  });
  const partial = stampCompletedSet({
    w: '', r: '', c: false, loadModel: { sideLogging: 'independent' },
    sides: { left: { w: '20', r: '10', c: true, rir: 2 }, right: { w: '20', r: '10', c: false } },
  }, 'Bulgarian Split Squat', state);
  state.weeks['2'].lifts.mon['Bulgarian Split Squat'] = [partial];
  state.settings.exercisePrefs[exerciseConfigKey('Bench Press')].note = 'secret exercise note';
  state.settings.exercisePrefs[exerciseConfigKey('Bench Press')].setups = [{ id: 'exs_home_setup', name: 'Home bench' }];
  state.settings.exercisePrefs[exerciseConfigKey('Bench Press')].activeSetupId = 'exs_home_setup';
  return state;
}

const contextProgram = {
  id: 'prog_test', name: 'Test Plan', totalWeeks: 8, progressionStyle: 'double',
  days: { mon: { title: 'Upper', desc: '', lifts: ['Bench Press'] } },
  weeklyVolModifiers: { 2: { sets: 4, reps: 5, intensityLabel: 'Build' } },
};

test('training context v2 stays compact/private by default and gains explicit facts only when detailed', () => {
  const state = contextState();
  const today = '2026-11-24';
  const compact = buildTrainingContext(state, { program: contextProgram, todayISO: today });
  assert.equal(compact.format, TRAINING_CONTEXT_FORMAT);
  assert.equal(compact.version, 2);
  assert.equal(TRAINING_CONTEXT_VERSION, 2);
  assert.equal(compact.options.detail, 'compact');
  assert.equal(compact.options.include.notes, false);
  assert.deepEqual(compact.privacy, {
    nameIncluded: false, notesIncluded: false, gpsIncluded: false, photosIncluded: false, healthRecordsIncluded: false,
  });
  assert.equal(compact.profile.fitnessGoal, 'hybrid');
  assert.deepEqual(compact.profile.equipment, ['barbell', 'dumbbell', 'rack'].filter((item) => item === 'barbell' || item === 'rack' || item === 'dumbbells' && false).concat('dumbbells'));
  assert.equal(compact.body.weight, 78.4);
  assert.equal(compact.activePlan.week, 2);
  assert.equal(compact.conventions.units.includes('kilograms'), true);
  assert.equal(compact.conventions.effort.includes('Unrated'), true);
  assert.equal(compact.workload.uncertainties.some((line) => /unrated, not RIR 0/.test(line)), true);
  const text = JSON.stringify(compact);
  for (const forbidden of ['Private Athlete', 'secret set note', 'secret session note', 'secret exercise note', 'exs_home_setup', 'exs_secret_setup', 'route', 'progressPhotos', 'healthConnect']) {
    assert.equal(text.includes(forbidden), false, `compact context omits ${forbidden}`);
  }
  const first = compact.recent.trainingDays.find((day) => day.date === '2026-11-16');
  assert.deepEqual(first.exercises[0].sets[0], { weight: 100, reps: 5, rir: 2 });
  assert.equal('convention' in first.exercises[0].sets[0], false);
  const partialDay = compact.recent.trainingDays.find((day) => day.date === '2026-11-23');
  const partial = partialDay.exercises.find((entry) => entry.name === 'Bulgarian Split Squat').sets[0];
  assert.equal(partial.partial, true);
  assert.equal(partial.completedSides, 1);
  assert.deepEqual(partial.sideEffort.left, { completed: true, rir: 2 });
  assert.deepEqual(partial.sides.left, { weight: 20, reps: 10, completed: true, rir: 2 });
  assert.deepEqual(partial.sides.right, { weight: 20, reps: 10, completed: false });
  const completeState = contextState();
  completeState.weeks['2'].lifts.mon['Bulgarian Split Squat'].push(stampCompletedSet({
    w: '', r: '', c: true, loadModel: { sideLogging: 'independent' },
    sides: { left: { w: '22.5', r: '8', c: true, rir: 1 }, right: { w: '25', r: '6', c: true, rpe: 9, failure: true } },
  }, 'Bulgarian Split Squat', completeState));
  const completeCompact = buildTrainingContext(completeState, { program: contextProgram, todayISO: today });
  const completeSideSet = completeCompact.recent.trainingDays.find((day) => day.date === '2026-11-23')
    .exercises.find((entry) => entry.name === 'Bulgarian Split Squat').sets[1];
  assert.deepEqual(completeSideSet.sides, {
    left: { weight: 22.5, reps: 8, completed: true, rir: 1 },
    right: { weight: 25, reps: 6, completed: true, rpe: 9, failure: true },
  });
  assert.equal(completeSideSet.weight, null, 'an independent-side set never fabricates a top-level 0 kg weight');
  assert.equal(completeSideSet.reps, null);
  assert.equal(compact.progress.prs[0].kind, 'e1rm');
  assert.equal(compact.progress.prs[0].exercise, 'Bench Press');
  assert.equal(compact.progress.weeklyVolume.length, 8);
  assert.ok(compact.progress.muscleDistribution.some((entry) => entry.muscle === 'chest' && entry.creditedSets > 0));
  assert.equal(compact.progress.progression.exercises.some((entry) => entry.exercise === 'Bench Press' && entry.bestEstimated1rm > 0), true);

  const detailed = buildTrainingContext(state, { program: contextProgram, todayISO: today, detail: 'detailed' });
  const detailedFirst = detailed.recent.trainingDays.find((day) => day.date === '2026-11-16').exercises[0].sets[0];
  assert.equal(detailedFirst.convention.source, 'legacy-stored');
  assert.equal(detailedFirst.volumeKg, 500, 'legacy untagged row uses the published historical formula');
  const detailedTagged = detailed.recent.trainingDays.find((day) => day.date === '2026-11-23')
    .exercises.find((entry) => entry.name === 'Bench Press').sets[0];
  assert.equal(detailedTagged.convention.source, 'frozen-snapshot');
  assert.equal(detailedTagged.convention.weightMeans, 'each');
  assert.ok(detailedTagged.estimated1rm.value > 0);
  const detailedSides = detailed.recent.trainingDays.find((day) => day.date === '2026-11-23')
    .exercises.find((entry) => entry.name === 'Bulgarian Split Squat').sets[0];
  assert.equal(detailedSides.sides.left.weight, 20);
  assert.equal(detailedSides.sides.right.completed, false);
  assert.equal(detailedSides.partial, true);
  assert.equal('setupId' in detailedTagged, false, 'personal setup identities are never exported');
});

test('training context options select ranged compact/detailed groups and opt-in notes deterministically', () => {
  const state = contextState();
  const today = '2026-11-24';
  const ranged = buildTrainingContext(state, {
    program: contextProgram, todayISO: today,
    fromISO: '2026-11-17', toISO: '2026-11-23',
    include: { notes: true, activePlan: false, conventions: false, workload: false, prs: false, volume: false, conditioning: false, muscleDistribution: false },
  });
  assert.equal(ranged.options.range.mode, 'custom');
  assert.deepEqual(ranged.recent.window, { start: '2026-11-17', end: '2026-11-23', days: 7 });
  assert.equal(ranged.activePlan, null);
  assert.equal('conventions' in ranged, false);
  assert.equal('workload' in ranged, false);
  assert.deepEqual(ranged.recent.trainingDays.map((day) => day.date).sort(), ['2026-11-23']);
  assert.equal(ranged.privacy.notesIncluded, true);
  const noted = ranged.recent.trainingDays.find((day) => day.date === '2026-11-23')
    .exercises.find((entry) => entry.name === 'Bench Press').sets[0];
  assert.equal(noted.note, undefined, 'set note only existed on 16 Nov, outside range');
  assert.equal(ranged.recent.exerciseNotes[0].exercise, 'Bench Press');
  assert.equal(ranged.recent.exerciseNotes[0].note, 'secret exercise note');
  assert.equal('weeklyVolume' in ranged.progress, false);
  assert.equal('prs' in ranged.progress, false);
  assert.equal('conditioning' in ranged.progress, false);
  assert.equal('muscleDistribution' in ranged.progress, false);
  assert.equal('volumeKg' in ranged.recent.weeks[0], false);
  assert.equal('distanceKm' in ranged.recent.weeks[0], false);

  const notesRange = buildTrainingContext(state, {
    program: contextProgram, todayISO: today,
    fromISO: '2026-11-15', toISO: '2026-11-17',
    detail: 'compact',
    include: { notes: true, liftingHistory: false, conditioning: true, activePlan: false },
  });
  const runDay = notesRange.recent.trainingDays.find((day) => day.date === '2026-11-17');
  assert.ok(runDay.run);
  assert.equal(runDay.exercises, undefined);
  const sessionNotesDay = notesRange.recent.trainingDays.find((day) => day.date === '2026-11-16');
  assert.equal(sessionNotesDay, undefined, 'a strength-only day is omitted when lifting history is excluded');

  const effortOff = buildTrainingContext(state, { todayISO: today, include: { effort: false } });
  const effortSet = effortOff.recent.trainingDays.find((day) => day.date === '2026-11-16').exercises[0].sets[0];
  assert.equal('rir' in effortSet, false);
  assert.equal('failure' in effortSet, false);

  const fourWeeks = buildTrainingContext(state, { todayISO: today, recentWeeks: 4 });
  assert.equal(fourWeeks.recent.window.weeks, 4);
  assert.equal(fourWeeks.recent.window.start, '2026-10-28');
  assert.equal(fourWeeks.recent.weeks.length, 4);
  assert.equal(trainingContextFilename(today), 'openhybrid-training-context-2026-11-24.json');
  assert.equal(trainingContextFilename(today, { format: 'markdown' }), 'openhybrid-training-context-2026-11-24.md');
  assert.throws(() => buildTrainingContext(state, { todayISO: today, fromISO: '2026-11-24', toISO: '2026-11-01' }), /invalid date range/);
  assert.throws(() => buildTrainingContext(state, { todayISO: today, fromISO: '2024-01-01', toISO: '2026-11-24' }), /limited to 366 days/);

  // Custom-range weekly buckets start at the range's first calendar week and
  // are clipped to exact inclusive bounds, so later dates cannot leak in.
  const clipped = buildTrainingContext(state, {
    program: contextProgram, todayISO: today, fromISO: '2026-11-17', toISO: '2026-11-22',
  });
  assert.deepEqual(clipped.recent.trainingDays.map((day) => day.date), ['2026-11-17']);
  assert.equal(clipped.recent.weeks.length, 1);
  assert.equal(clipped.recent.weeks[0].weekStart, '2026-11-16');
  assert.equal(clipped.recent.weeks[0].volumeKg, 0, '23 Nov strength sits outside the selected custom range');
  assert.equal(clipped.recent.weeks[0].distanceKm, 5);
  assert.equal(clipped.progress.weeklyVolume[0].volumeKg, 0);
  const spanning = buildTrainingContext(state, {
    program: contextProgram, todayISO: today, fromISO: '2026-11-17', toISO: '2026-11-23',
  });
  assert.deepEqual(spanning.recent.weeks.map((week) => week.weekStart), ['2026-11-16', '2026-11-23']);
  assert.equal(spanning.recent.weeks[0].volumeKg, 0);
  assert.equal(spanning.recent.weeks[0].distanceKm, 5);
  assert.ok(spanning.recent.weeks[1].volumeKg > 0);

  // Markdown brief is deterministic and mirrors the selected context.
  const md = buildTrainingContextMarkdown(ranged);
  assert.equal(md, buildTrainingContextMarkdown(ranged));
  assert.match(md, /^# openHybrid training context/);
  assert.match(md, /Range: 2026-11-17 to 2026-11-23 \(7 days\)/);
  assert.match(md, /^## Recent training \(1 shown of 1 dated sessions in window\)/m);
  assert.match(md, /Bench Press: 102\.5 kg × 5 reps · RIR 1/);
  assert.match(md, /Exercise notes/);
  assert.doesNotMatch(md, /Private Athlete/);
  assert.doesNotMatch(md, /undefined|\[object Object\]/);
  const compactMd = buildTrainingContextMarkdown(buildTrainingContext(state, { todayISO: today, program: contextProgram }));
  assert.match(compactMd, /## Active plan: Test Plan/);
  assert.match(compactMd, /## Convention and calculation facts/);
  assert.match(compactMd, /## Weekly volume/);
  assert.match(compactMd, /## Data quality and uncertainty/);
  assert.doesNotMatch(compactMd, /secret note|Private Athlete/);
});

test('Markdown table cells escape backslashes before pipes and collapse newlines', () => {
  assert.equal(contextMarkdownCell('a|b\nc'), 'a|b c'.replace('|', '\\|'));
  assert.equal(contextMarkdownCell('ends\\|pipe'), 'ends\\\\\\|pipe');
});

test('programme request prompt and returned-plan schema/example match the owning plan contract', () => {
  assert.deepEqual(CONTEXT_INCLUDE_GROUPS.map((group) => group.id), [
    'goals', 'activePlan', 'equipment', 'liftingHistory', 'effort', 'progression', 'prs',
    'volume', 'muscleDistribution', 'conditioning', 'conventions', 'workload', 'notes',
  ]);
  assert.equal(PLAN_RESPONSE_JSON_SCHEMA.$schema, 'https://json-schema.org/draft/2020-12/schema');
  assert.equal(PLAN_RESPONSE_JSON_SCHEMA.properties.format.const, PLAN_FILE_FORMAT);
  assert.equal(PLAN_RESPONSE_JSON_SCHEMA.properties.version.const, PLAN_FILE_VERSION);
  const targets = PLAN_RESPONSE_JSON_SCHEMA.properties.plan.properties.prescriptions.properties.mon.additionalProperties;
  for (const field of ['sets', 'reps', 'restSec', 'weight', 'targetRirMin', 'targetRirMax', 'mode', 'loadMode', 'basis', 'groupId', 'loadModel']) {
    assert.ok(targets.properties[field], `schema documents ${field}`);
  }
  const example = buildPlanResponseExample();
  assert.equal(example.format, PLAN_FILE_FORMAT);
  assert.equal(example.version, PLAN_FILE_VERSION);
  const inspected = inspectPlanFile(JSON.stringify(example));
  assert.equal(inspected.adjustmentCount, 0, `example must import cleanly: ${JSON.stringify(inspected.adjustments)}`);
  assert.equal(parsePlanFile(JSON.stringify(example)).name, example.plan.name);
  // Every exercise named by the app-authored example must resolve to a
  // reviewed catalogue lift with no hidden confirmation prompt, otherwise an
  // imported example silently logs zero volume/records.
  const exampleNames = new Set([
    ...Object.values(example.plan.days).flatMap((day) => day.lifts || []),
    ...Object.values(example.plan.prescriptions).flatMap((day) => Object.keys(day || {})),
  ]);
  assert.ok(exampleNames.size > 0);
  for (const name of exampleNames) {
    const resolved = resolveExercise(name);
    assert.ok(resolved, `example exercise "${name}" resolves to the catalogue`);
    assert.equal(catalogueLoadModel(name).requiresConfirmation, false, `example exercise "${name}" needs no hidden load confirmation`);
    const stamped = stampCompletedSet({ c: true, w: '50', r: '6' }, name, { settings: { weightUnit: 'kg' } });
    assert.ok(calculateSet(stamped).volumeKg > 0, `example exercise "${name}" calculates weighted volume`);
  }
  assert.ok(exampleNames.has('Barbell Overhead Press'));

  const promptOnly = buildProgrammeRequestPrompt();
  assert.ok(promptOnly.startsWith(PROGRAMME_REQUEST_INSTRUCTIONS));
  assert.match(promptOnly, /Return exactly one JSON object matching the openhybrid-plan v2 schema/);
  assert.match(promptOnly, /"format": "openhybrid-plan"/);
  assert.match(promptOnly, /never activated automatically/);
  assert.doesNotMatch(PROGRAMME_REQUEST_INSTRUCTIONS, /mon\/tue\/wed\/thu\/thu/);

  const context = buildTrainingContext(contextState(), { program: contextProgram, todayISO: '2026-11-24' });
  const markdownPrompt = buildProgrammeRequestPrompt(context);
  assert.match(markdownPrompt, /--- ATHLETE TRAINING CONTEXT ---/);
  assert.match(markdownPrompt, /# openHybrid training context/);
  assert.equal(markdownPrompt.includes('Private Athlete'), false);
  const jsonPrompt = buildProgrammeRequestPrompt(context, { format: 'json' });
  assert.match(jsonPrompt, /"format": "openhybrid-training-context"/);
  assert.doesNotMatch(jsonPrompt, /Private Athlete/);
});
