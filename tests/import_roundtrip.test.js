// ==========================================
// IMPORT ROUND-TRIP TESTS (tests/import_roundtrip.test.js)
//
// The property that makes a backup trustworthy: EXPORT produces a file that
// IMPORT accepts, and importing it twice changes nothing the second time.
//
// This walks the real seam the app uses — wrapExport → JSON text → parseImport →
// validateImport → migrateState → mergeStates — with no DOM and no storage, so a
// file shape that one side changes and the other forgets fails here.
// ==========================================
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { wrapExport, parseImport } from '../js/state/route-portability.js';
import { validateImport, MAX_IMPORT_BYTES } from '../js/state/import-validate.js';
import { CURRENT_SCHEMA_VERSION, migrateState } from '../js/state/migrations.js';
import { mergeStates, describeImport, withImportDrops } from '../js/state/import-merge.js';

const done = (w, r = 5) => ({ c: true, w: String(w), r: String(r) });

/** A realistic exported state at the CURRENT schema. */
function exportedState(overrides = {}) {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    unitBasis: 'kg',
    currentWeek: '2',
    activeProgramId: 'hybrid_engine',
    activeActivationId: 'act_a',
    settings: {
      name: 'Round Trip', weightUnit: 'kg', distanceUnit: 'km', weekStartDay: 'mon',
      theme: 'dark', onboardingComplete: true, targetWeight: 78, musclePriorities: { chest: 'grow' },
    },
    weeks: {
      '1': {
        activationId: 'act_a',
        dates: { mon: '2026-11-02', wed: '2026-11-04' },
        lifts: { mon: { 'Back Squat': [done(120), done(125)] }, wed: { 'Bench Press': [done(80)] } },
        notes: { mon: 'Felt strong' },
        sessionStatus: { mon: 'finished' },
      },
      '2': {
        activationId: 'act_a',
        dates: { mon: '2026-11-09' },
        lifts: { mon: { Deadlift: [done(180)] } },
        runSessions: { mon: [{ sessionId: 'run_a', dist: '5', time: '25:00', startTs: 1700000000000, type: 'run' }] },
      },
    },
    bodyWeightLog: [{ date: '2026-11-01', weight: 81 }, { date: '2026-11-20', weight: 80 }],
    bodyMeasurements: [{ date: '2026-11-20', waist: 82, bodyFat: 18 }],
    wellnessLog: [{ date: '2026-11-20', sleep: 7.5, mood: 4, soreness: 2 }],
    progressPhotos: [{ id: 'photo:2026-11-20', date: '2026-11-20', note: '', width: 900, height: 1200, bytes: 40000, updatedAt: 1 }],
    customPrograms: [{ id: 'p_custom', name: 'Mine', totalWeeks: 6, days: { mon: { lifts: ['Back Squat'] } } }],
    routines: [{
      id: 'rtn_a', name: 'Push day', kind: 'routine',
      days: { mon: { lifts: ['Bench Press'] } },
      prescriptions: { mon: { 'Bench Press': { sets: 3, reps: 8 } } },
    }],
    libraryFolders: [{ id: 'fld_a', name: 'Strength', sortOrder: 0 }],
    prGoals: { 'Bench Press': 100 },
    weekSchedule: { '2026-11-02': { mon: '2026-11-03' } },
    fastingSession: { active: false, startTime: null, goal: 16, history: [] },
    ...overrides,
  };
}

const EMPTY = {
  schemaVersion: CURRENT_SCHEMA_VERSION,
  currentWeek: '1', activeProgramId: '', activeActivationId: null,
  settings: {}, weeks: {},
  bodyWeightLog: [], bodyMeasurements: [], wellnessLog: [], progressPhotos: [],
  customPrograms: [], customExercises: [], routines: [], libraryFolders: [],
  weekSchedule: {}, prGoals: {}, programLibrary: {}, fastingSession: { active: false, startTime: null, goal: 16, history: [] },
};

/** The exact pipeline the app runs, minus the DOM and storage writes. */
function importFile(text, { current = EMPTY } = {}) {
  const parsed = JSON.parse(text);
  const result = parseImport(parsed);
  assert.ok(result, 'the exported file is recognised');
  const checked = validateImport(result.state, {
    currentSchemaVersion: CURRENT_SCHEMA_VERSION,
    rawText: text,
  });
  assert.ok(checked.ok, `the exported file validates (${checked.ok ? '' : checked.reason})`);
  const migrated = migrateState(checked.state);
  const merged = mergeStates(current, migrated);
  return { ...merged, report: withImportDrops(merged.report, checked.dropped), parsed: result, migrated };
}

test('a current export imports into an empty device with every record intact', () => {
  const state = exportedState();
  const text = JSON.stringify(wrapExport(state, []), null, 2);
  const { state: merged } = importFile(text);
  assert.equal(merged.weeks['1'].lifts.mon['Back Squat'].length, 2);
  assert.equal(merged.weeks['2'].runSessions.mon[0].sessionId, 'run_a');
  assert.equal(merged.bodyWeightLog.length, 2);
  assert.equal(merged.bodyMeasurements[0].waist, 82);
  assert.equal(merged.progressPhotos[0].id, 'photo:2026-11-20');
  assert.equal(merged.customPrograms[0].id, 'p_custom');
  assert.equal(merged.routines[0].id, 'rtn_a');
  assert.equal(merged.libraryFolders[0].id, 'fld_a');
  assert.deepEqual(merged.weekSchedule, { '2026-11-02': { mon: '2026-11-03' } });
  assert.equal(merged.prGoals['Bench Press'], 100);
  assert.equal(merged.settings.name, 'Round Trip');
  assert.equal(merged.settings.targetWeight, 78);
  assert.equal(merged.activeActivationId, 'act_a');
});

test('importing the same export twice is idempotent', () => {
  const text = JSON.stringify(wrapExport(exportedState(), []), null, 2);
  const first = importFile(text);
  const second = importFile(text, { current: first.state });
  assert.ok(first.report.totals.added > 0);
  assert.equal(second.report.totals.added, 0);
  assert.equal(second.report.totals.updated, 0);
  assert.equal(second.report.totals.failed, 0);
});

test('re-exporting the merged state produces a file that imports cleanly again', () => {
  const first = importFile(JSON.stringify(wrapExport(exportedState(), []), null, 2));
  const reExported = JSON.stringify(wrapExport(first.state, []), null, 2);
  const second = importFile(reExported, { current: first.state });
  assert.equal(second.report.totals.added, 0, 'no drift between export and import');
  assert.equal(second.report.totals.failed, 0);
  assert.deepEqual(second.state.weeks, first.state.weeks);
});

test('an older backup (v17, pounds) upgrades exactly once and keeps its real mass', () => {
  const old = exportedState({
    schemaVersion: 17,
    unitBasis: undefined,
    settings: { ...exportedState().settings, weightUnit: 'lbs' },
    bodyWeightLog: [{ date: '2026-11-01', weight: 176.37 }],
    weeks: { '1': { dates: { mon: '2026-11-02' }, lifts: { mon: { 'Back Squat': [done(225)] } } } },
  });
  const text = JSON.stringify({ format: 'openhybrid-export', version: 3, state: old, routes: {} }, null, 2);
  const { state: merged, migrated } = importFile(text);
  assert.equal(migrated.schemaVersion, CURRENT_SCHEMA_VERSION);
  assert.equal(migrated.unitBasis, 'kg');
  assert.equal(migrated.settings.weightUnit, 'lbs', 'the display choice is preserved');
  assert.ok(Math.abs(migrated.bodyWeightLog[0].weight - 80) < 0.001, '176.37 lb is 80 kg');
  assert.ok(Math.abs(Number(merged.weeks['1'].lifts.mon['Back Squat'][0].w) - 102.06) < 0.01, '225 lb is 102.06 kg');
  // A second import of the SAME old file must not convert again.
  const again = importFile(text, { current: merged });
  assert.equal(again.state.bodyWeightLog[0].weight, migrated.bodyWeightLog[0].weight);
});

test('an empty file is refused before parsing', () => {
  const checked = validateImport(null, { currentSchemaVersion: CURRENT_SCHEMA_VERSION });
  assert.equal(checked.ok, false);
  assert.equal(checked.reason, 'not-object');
});

test('a file over the byte limit is refused and says so', () => {
  const rawText = 'x'.repeat(MAX_IMPORT_BYTES + 1);
  const checked = validateImport({ currentWeek: '1', weeks: { 1: {} } }, {
    currentSchemaVersion: CURRENT_SCHEMA_VERSION,
    rawText,
  });
  assert.equal(checked.ok, false);
  assert.equal(checked.reason, 'too-large');
});

test('a JSON array is refused as a backup', () => {
  assert.equal(parseImport([1, 2, 3]), null);
  const checked = validateImport([1, 2, 3], { currentSchemaVersion: CURRENT_SCHEMA_VERSION });
  assert.equal(checked.ok, false);
  assert.equal(checked.reason, 'not-object');
});

test('the preview describes exactly what the file will add', () => {
  const shape = describeImport(exportedState(), { schemaVersion: CURRENT_SCHEMA_VERSION });
  assert.equal(shape.weeks, 2);
  assert.equal(shape.loggedDays, 3);
  assert.equal(shape.sets, 4);
  assert.equal(shape.exercises, 3);
  assert.equal(shape.runs, 1);
  assert.equal(shape.bodyWeights, 2);
  assert.equal(shape.photos, 1);
  assert.equal(shape.routines, 1);
  assert.equal(shape.programs, 1);
  assert.deepEqual(shape.dateRange, { from: '2026-11-01', to: '2026-11-20' });
});

test('a partial failure never leaves a half-written state: merge is pure', () => {
  const current = JSON.parse(JSON.stringify(EMPTY));
  const before = JSON.stringify(current);
  const text = JSON.stringify(wrapExport(exportedState({
    routines: [{ id: 'rtn_bad', name: 'Broken' }, exportedState().routines[0]],
  }), []), null, 2);
  const { state, report } = importFile(text, { current });
  assert.equal(JSON.stringify(current), before, 'the live state object is untouched');
  assert.equal(state.routines.length, 1, 'the valid routine survives');
  assert.ok(report.totals.failed >= 1, 'the broken routine is reported');
});

test('Home previewDensity survives JSON export and restore, and invalid import values normalize to Standard', () => {
  const withCompact = exportedState({
    settings: {
      ...exportedState().settings,
      ui: { home: { hidden: ['insight'], previewDensity: 'compact' }, progress: { hidden: ['body'], order: ['pulse'] } },
    },
  });
  const text = JSON.stringify(wrapExport(withCompact, []), null, 2);
  const { state, migrated } = importFile(text);
  assert.equal(migrated.settings.ui.home.previewDensity, 'compact');
  assert.equal(state.settings.ui.home.previewDensity, 'compact');
  assert.deepEqual(state.settings.ui.home.hidden, ['insight']);
  // Standard is an explicit choice and also round-trips.
  const standardText = JSON.stringify(wrapExport(exportedState({
    settings: { ...exportedState().settings, ui: { home: { hidden: [], previewDensity: 'standard' }, progress: { hidden: [], order: [] } } },
  }), []));
  assert.equal(importFile(standardText).state.settings.ui.home.previewDensity, 'standard');
  // Invalid imported values are dropped by the validated import migration and render Standard.
  const invalidText = JSON.stringify(wrapExport(exportedState({
    settings: { ...exportedState().settings, ui: { home: { hidden: [], previewDensity: 'giant' }, progress: { hidden: [], order: [] } } },
  }), []));
  const invalid = importFile(invalidText);
  assert.equal('previewDensity' in invalid.state.settings.ui.home, false);
  // A restored/imported file with no valid choice renders Standard.
  assert.equal(importFile(JSON.stringify(wrapExport(exportedState(), []))).state.settings.ui?.home?.previewDensity ?? 'standard', 'standard');
});
