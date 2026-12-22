// =============================================================================
// RESTORE CONTINUITY + ONBOARDING RESTORE PREVIEW
//
// Synthetic mid-program, rescheduled, substituted, multi-program, interrupted,
// no-active-program, legacy and long-break fixtures. The property under test is
// data safety: nothing may be silently defaulted, reset, advanced or replaced
// by a history-only merge.
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FIXTURE_ACTIVATION_ID, FIXTURE_ARCHIVED_PROGRAM_ID, FIXTURE_PROGRAM_ID,
  FIXTURE_SECOND_PROGRAM_ID, fixtureBackupEnvelope, fixtureMidProgramState,
} from '../scripts/lib/restore-continuity-fixture.mjs';
import { validateImport } from '../js/state/import-validate.js';
import { CURRENT_SCHEMA_VERSION, migrateState } from '../js/state/migrations.js';
import { mergeStates } from '../js/state/import-merge.js';
import { projectStateForMergeCategories } from '../js/portability/restore-categories.js';
import {
  buildRestoreStateSummary, findUnfinishedWorkout, normalizeRestoredPlanIdentity,
  restoreStateSummaryLines,
} from '../js/portability/restore-state-summary.js';
import { buildRestorePreview, restorePreviewLines } from '../js/portability/restore-preview.js';
import { buildBackupArchiveBytes, openBackupArchive } from '../js/portability/backup-archive.js';

function preparedFixture(options = {}) {
  const raw = fixtureMidProgramState(options);
  const checked = validateImport(raw, { currentSchemaVersion: CURRENT_SCHEMA_VERSION });
  assert.equal(checked.ok, true, checked.ok ? '' : checked.reason);
  assert.deepEqual(checked.dropped, [], 'the synthetic fixture needs no repair');
  const migrated = normalizeRestoredPlanIdentity(migrateState(checked.state));
  return { raw, checked, migrated };
}

test('mid-program legacy fixture upgrades losslessly and keeps every training-environment field', () => {
  const { migrated } = preparedFixture({ schemaVersion: 18 });
  assert.equal(migrated.schemaVersion, CURRENT_SCHEMA_VERSION);
  assert.equal(migrated.activeProgramId, FIXTURE_PROGRAM_ID);
  assert.equal(migrated.activeActivationId, FIXTURE_ACTIVATION_ID);
  assert.equal(migrated.currentWeek, '4');
  assert.equal(migrated.weekStartedAt, '2026-10-26');
  assert.deepEqual(migrated.activations.map((entry) => entry.id), [FIXTURE_ACTIVATION_ID, 'act_fixture_paused']);
  assert.equal(migrated.activations[1].status, 'paused');

  // Complete environment: active + archived programs, routine/folder/custom exercises.
  assert.deepEqual(migrated.customPrograms.map((program) => program.id),
    [FIXTURE_PROGRAM_ID, FIXTURE_SECOND_PROGRAM_ID, FIXTURE_ARCHIVED_PROGRAM_ID]);
  assert.equal(migrated.customPrograms.find((program) => program.id === FIXTURE_ARCHIVED_PROGRAM_ID).archived, true);
  assert.equal(migrated.routines[0].id, 'rtn_fixture_push');
  assert.deepEqual(migrated.libraryFolders, [{ id: 'fld_fixture_strength', name: 'Fixture Strength' }]);
  assert.deepEqual(migrated.customExercises, ['Fixture Landmine Row', 'Fixture Sled Push']);

  // History: completed/partial weeks, substitution, moved day, extra session, archived run.
  assert.deepEqual(Object.keys(migrated.weeks).sort(),
    ['1', '2', '3', '4', 'arch:fixture_old_run:1']);
  assert.equal(migrated.weeks['1'].liftMeta.mon['Landmine Row'].origin, 'swap');
  assert.equal(migrated.weeks['1'].liftMeta.mon['Landmine Row'].replaces, 'Romanian Deadlift');
  assert.equal(migrated.weeks['2'].lifts.mon['Back Squat'][0].w, '92.5');
  assert.equal(migrated.weeks['1'].runSessions.sat[0].sessionId, 'run_fixture_w1');
  assert.equal(migrated.weeks['4'].lifts.mon['Back Squat'][1].c, false);
  assert.equal(migrated.weeks['4'].gymStats.mon.time, '11:20');
  assert.equal(migrated.weeks['1'].sessionSummary.mon.modified, true);

  // Scheduling/versioning/progression/preferences/deload state.
  assert.deepEqual(migrated.weekSchedule, { '2026-11-09': { thu: '2026-11-10' } });
  assert.equal(migrated.weekScheduleMeta['2026-11-09'].thu.status, 'moved');
  assert.equal(migrated.weekScheduleExtras['2026-11-09'][0].title, 'Fixture Extra Core Session');
  assert.equal(migrated.planRevisions[FIXTURE_PROGRAM_ID][0].id, 'rev_fixture_1');
  assert.equal(migrated.deloadApplied, '4');
  assert.equal(migrated._deloadDismissedWeek, '3');
  assert.equal(migrated.settings.progressionStrategy, 'double');
  assert.equal(migrated.settings.progressionGoal, 'strength');
  assert.equal(migrated.settings.progressionIncrement, 2.5);
  assert.equal(migrated.settings.recoveryAwareProgression, true);
  assert.equal(migrated.settings.equipmentTier, 'home');
  assert.equal(migrated.settings.activeEquipmentProfileId, 'eqp_fixture_home');
  assert.equal(migrated.settings.equipmentProfiles.length, 2);
  assert.equal(migrated.settings.exercisePrefs['Back Squat'].activeSetupId, 'exs_fixture_lowbar');
  assert.equal(migrated.settings.exercisePrefs['Back Squat'].setups[0].incrementKg, 2.5);
  assert.equal(migrated.settings.weightGoal, 'cut');
  assert.equal(migrated.settings.weeklyFrequency, 'high');
  assert.equal(migrated.settings.sessionMinutes, 60);
  assert.equal(migrated.settings.defaultBodyWeight, 72.5);

  // Source records and device-history slices survive; credentials/connection flags do not claim this device.
  assert.equal(migrated.bodyWeightLog.length, 3);
  assert.equal(migrated.bodyMeasurements[0].waist, 81);
  assert.equal(migrated.wellnessLog[0].sleep, 7.5);
  assert.equal(migrated.progressPhotos[0].id, 'photo:2026-11-15');
  assert.equal(migrated.activityRecordings.fit_fedcba9876543210.title, 'Fixture Treadmill Run');
  assert.equal(migrated.healthConnect.hrv[0].rmssd, 58);
  assert.equal(migrated.garmin.daily['2026-11-14'].steps, 8500);
  assert.equal(migrated.garmin.configured, false, 'Garmin device connection is not imported');
  assert.equal(migrated.garmin.connected, false);
});

test('interrupted workout is detected for both program drafts and one-off sessions', () => {
  const program = preparedFixture({ unfinished: 'program' }).migrated;
  const programDraft = findUnfinishedWorkout(program);
  assert.equal(programDraft.present, true);
  assert.equal(programDraft.kind, 'program');
  assert.equal(programDraft.weekKey, '4');
  assert.equal(programDraft.day, 'mon');
  assert.equal(programDraft.title, 'Lower Strength');
  assert.equal(programDraft.date, '2026-11-16');

  const oneOff = preparedFixture({ unfinished: 'one-off' }).migrated;
  const oneOffDraft = findUnfinishedWorkout(oneOff);
  assert.equal(oneOffDraft.present, true);
  assert.equal(oneOffDraft.kind, 'one-off');
  assert.equal(oneOffDraft.title, 'Fixture Unfinished One-Off');
  assert.equal(oneOffDraft.weekKey, 'session:str_fixture_unfinished');

  const clean = preparedFixture({ unfinished: 'none' }).migrated;
  assert.equal(findUnfinishedWorkout(clean).present, false);
});

test('no-active-program backups stay no-active-plan honestly (missing reference too)', () => {
  const empty = preparedFixture({ includeActivePlan: false });
  assert.equal(empty.migrated.activeProgramId, '');
  assert.equal(empty.migrated.activeActivationId, null);
  assert.equal(empty.migrated.currentWeek, '4', 'saved week number is not reset to 1');
  assert.equal(empty.migrated.weeks['4'].lifts.mon['Back Squat'][0].c, true, 'history is untouched');
  const summary = buildRestoreStateSummary(empty.migrated, { today: '2026-11-16' });
  assert.equal(summary.activeProgram.hasPlan, false);
  assert.equal(summary.activeProgram.reason, 'none');
  assert.equal(summary.nextSession.present, false);
  const lines = restoreStateSummaryLines(summary).join('\n');
  assert.match(lines, /Active program: none .*no default plan will be activated/);
  assert.match(lines, /Next session: no active plan/);
  assert.doesNotMatch(lines, /Hybrid Engine/);

  const missing = preparedFixture({ activeProgramId: 'deleted_fixture_plan' });
  assert.equal(missing.migrated.activeProgramId, 'deleted_fixture_plan', 'unresolved reference is not silently replaced');
  const missingSummary = buildRestoreStateSummary(missing.migrated, { today: '2026-11-16' });
  assert.equal(missingSummary.activeProgram.hasPlan, false);
  assert.equal(missingSummary.activeProgram.reason, 'missing');
  assert.match(restoreStateSummaryLines(missingSummary).join('\n'), /saved reference is unavailable/);
});

test('long break never advances the program or changes the saved week', () => {
  const { migrated } = preparedFixture({ weekStartedAt: '2026-08-03' });
  assert.equal(migrated.currentWeek, '4');
  assert.equal(migrated.weekStartedAt, '2026-08-03');
  assert.equal(migrated.deloadApplied, '4');
  const summary = buildRestoreStateSummary(migrated, { today: '2026-11-16' });
  assert.equal(summary.currentWeek, 4);
  assert.equal(summary.activeProgram.weekLabel, 'Week 4 of 8');
});

test('state summary names active plan, current week, next session, unfinished work, photos and reconnects', () => {
  const { migrated } = preparedFixture();
  const summary = buildRestoreStateSummary(migrated, { today: '2026-11-16' });
  assert.equal(summary.activeProgram.hasPlan, true);
  assert.equal(summary.activeProgram.name, 'Fixture Mid-Program Block');
  assert.equal(summary.activeProgram.weekLabel, 'Week 4 of 8');
  assert.equal(summary.customPrograms, 2);
  assert.equal(summary.archivedPrograms, 1);
  assert.equal(summary.routines, 1);
  assert.equal(summary.archivedWeeks, 1);
  assert.equal(summary.scheduleEdits.total, 2);
  assert.equal(summary.nextSession.present, true);
  assert.equal(summary.nextSession.title, 'Lower Strength');
  assert.equal(summary.nextSession.label, 'Today');
  assert.equal(summary.unfinishedWorkout.present, true);
  assert.equal(summary.photos.metadataEntries, 1);
  assert.equal(summary.photos.requiresArchive, true);
  assert.deepEqual(summary.deviceBound.reconnectNames, ['Health Connect', 'Garmin Connect']);

  const text = restoreStateSummaryLines(summary).join('\n');
  assert.match(text, /Active program: Fixture Mid-Program Block · Week 4 of 8/);
  assert.match(text, /Next session: Lower Strength · Today/);
  assert.match(text, /2 custom programs · 1 archived · 1 routine · 1 archived week kept · 2 scheduling changes/);
  assert.match(text, /Unfinished workout: Lower Strength \(2026-11-16\) — resume it from Home after restore/);
  assert.match(text, /Progress photos: 1 date\/note entry in the backup — image files use the separate photo ZIP/);
  assert.match(text, /Device reconnections: Health Connect · Garmin Connect/);
});

test('restore preview distinguishes full restore from partial/merge and exposes the state summary', () => {
  const { migrated } = preparedFixture();
  const preview = {
    backupKind: 'comprehensive', generatedAt: '2026-11-16T08:00:00.000Z', appVersion: '0.33.2',
    workouts: 6, activities: 2, programmes: 3, routines: 1, customExercises: 2,
    bodyWeights: 3, measurements: 1, wellness: 1, progressPhotos: 1, schemaVersion: 23,
    dateRange: { from: '2026-10-26', to: '2026-11-16' },
  };
  const coverage = {
    version: 2, backupKind: 'comprehensive', complete: true, partial: false, reasons: [],
    photosIncluded: false, photoScope: 'separate-zip', includes: {}, exclusions: [], counts: { routes: 0, activityStreams: 0 },
  };
  const full = buildRestorePreview({
    preview, coverage, state: migrated, backupKind: 'comprehensive', encrypted: true,
    formatVersion: 2, schemaVersion: 23, appSchemaVersion: 23, fileSize: 2048,
    localState: { schemaVersion: 23, weeks: {} }, restoreMode: 'onboarding',
  });
  assert.equal(full.restoreScope.kind, 'full');
  assert.equal(full.restoreScope.label, 'Full backup archive');
  assert.equal(full.restoreOperation.mode, 'full-restore');
  assert.equal(full.stateSummary.activeProgram.name, 'Fixture Mid-Program Block');
  const fullLines = restorePreviewLines(full).join('\n');
  assert.match(fullLines, /Restore scope: Full backup archive/);
  assert.match(fullLines, /Active program: Fixture Mid-Program Block/);
  assert.match(fullLines, /Plans & schedules: 2 custom programs/);

  const merge = buildRestorePreview({
    preview, coverage, state: migrated, backupKind: 'comprehensive', encrypted: false,
    formatVersion: 2, schemaVersion: 23, appSchemaVersion: 23, fileSize: 2048,
    localState: { schemaVersion: 23, weeks: {} }, restoreMode: 'merge',
  });
  assert.equal(merge.restoreOperation.mode, 'merge');
  assert.match(merge.restoreOperation.label, /Merge into current data/);
  assert.match(merge.restoreOperation.detail, /never switches your active program/);

  const compact = buildRestorePreview({
    preview: { ...preview, backupKind: 'compact', routes: 0, streams: 0 },
    coverage: { ...coverage, backupKind: 'compact', includes: { gpsRoutes: false, sensorStreams: false } },
    state: migrated, backupKind: 'compact', schemaVersion: 23, appSchemaVersion: 23, localState: { weeks: {} },
  });
  assert.equal(compact.restoreScope.kind, 'compact');

  const partial = buildRestorePreview({
    preview, coverage: { ...coverage, complete: false, partial: true }, state: migrated,
    backupKind: 'comprehensive', schemaVersion: 23, appSchemaVersion: 23, localState: { weeks: {} },
  });
  assert.equal(partial.restoreScope.kind, 'partial');
  assert.equal(partial.restoreScope.complete, false);
});

test('history-only merge never replaces the active program or moves current week', () => {
  const { migrated: incoming } = preparedFixture();
  const current = {
    schemaVersion: 23, currentWeek: '2', activeProgramId: 'my_current_plan',
    activeActivationId: 'act_current', settings: { name: 'Current Athlete', sex: 'male', onboardingComplete: true },
    weeks: {
      '2': { activationId: 'act_current', dates: { mon: '2026-11-09' }, lifts: { mon: { 'Bench Press': [{ c: true, w: '80', r: '5' }] } } },
    },
    customPrograms: [], customExercises: [], routines: [], libraryFolders: [],
    bodyWeightLog: [], bodyMeasurements: [], wellnessLog: [], progressPhotos: [],
    weekSchedule: {}, prGoals: {}, programLibrary: {}, fastingSession: {},
  };
  const projected = projectStateForMergeCategories(incoming, ['history']);
  assert.equal('activeProgramId' in projected, false);
  assert.equal('activeActivationId' in projected, false);
  const merged = mergeStates(current, projected).state;
  assert.equal(merged.activeProgramId, 'my_current_plan');
  assert.equal(merged.activeActivationId, 'act_current');
  assert.equal(merged.currentWeek, '2');
  assert.equal(merged.weeks['2'].lifts.mon['Bench Press'][0].w, '80');
  const archived = Object.keys(merged.weeks).filter((key) => key.startsWith('arch:merge:'));
  assert.ok(archived.length > 0, 'foreign-run history is kept as archived history');
  assert.ok(!archived.includes('4'), 'active numeric slot is not replaced');

  // The same guarantee holds on an unclaimed/fresh default profile: a full
  // history-only projection does not switch Hybrid Engine to the file plan.
  const fresh = {
    schemaVersion: 23, currentWeek: '1', activeProgramId: 'hybrid_engine', activeActivationId: 'act_fresh',
    settings: { name: '', onboardingComplete: false }, weeks: {
      '1': { activationId: 'act_fresh', dates: {}, lifts: {}, runSessions: {} },
    },
    bodyWeightLog: [], customPrograms: [], customExercises: [], routines: [], libraryFolders: [],
  };
  const historyOnly = mergeStates(fresh, projectStateForMergeCategories(incoming, ['history'])).state;
  assert.equal(historyOnly.activeProgramId, 'hybrid_engine');
  assert.equal(historyOnly.activeActivationId, 'act_fresh');
  assert.equal(historyOnly.currentWeek, '1');
});

test('full merge into an unclaimed default profile adopts the file plan, week and activation', () => {
  const { migrated: incoming } = preparedFixture();
  const fresh = {
    schemaVersion: 23, currentWeek: '1', activeProgramId: 'hybrid_engine', activeActivationId: 'act_fresh',
    weekStartedAt: null, settings: { name: '', onboardingComplete: false },
    weeks: { '1': { activationId: 'act_fresh', dates: {}, lifts: {}, runSessions: {}, notes: {}, gymStats: {} } },
    bodyWeightLog: [], bodyMeasurements: [], wellnessLog: [], progressPhotos: [],
    customPrograms: [], customExercises: [], routines: [], libraryFolders: [],
    activations: [{ id: 'act_fresh', programId: 'hybrid_engine', status: 'active' }],
  };
  const merged = mergeStates(fresh, incoming);
  assert.equal(merged.state.activeProgramId, FIXTURE_PROGRAM_ID);
  assert.equal(merged.state.activeActivationId, FIXTURE_ACTIVATION_ID);
  assert.equal(merged.state.currentWeek, '4');
  assert.equal(merged.state.weekStartedAt, '2026-10-26');
  assert.equal(merged.state.weeks['4'].lifts.mon['Back Squat'][0].w, '95');
  assert.equal(merged.state.weeks['1'].activationId, FIXTURE_ACTIVATION_ID);
  assert.ok(merged.state.activations.some((entry) => entry.id === FIXTURE_ACTIVATION_ID));
  assert.equal(merged.state.weeks['arch:fixture_old_run:1'].lifts.mon['Back Squat'][0].w, '85',
    'the file’s archived history keeps its own archived slot');
});

test('OHB archive round-trip restores the same complete fixture state', async () => {
  const raw = fixtureMidProgramState({ schemaVersion: CURRENT_SCHEMA_VERSION });
  const { bytes } = await buildBackupArchiveBytes(raw, {
    archiveVersion: 2, backupKind: 'comprehensive', appVersion: '0.34.0',
    now: '2026-11-16T08:00:00.000Z', routes: [], streams: [],
  });
  const archive = await openBackupArchive(bytes);
  const stateFromArchive = await archive.readState();
  assert.equal(stateFromArchive.activeProgramId, FIXTURE_PROGRAM_ID);
  assert.equal(stateFromArchive.currentWeek, '4');
  assert.equal(stateFromArchive.weeks['3'].liftMeta.tue !== undefined, true);
  assert.equal(stateFromArchive.weekScheduleExtras['2026-11-09'][0].title, 'Fixture Extra Core Session');
  const checked = validateImport(stateFromArchive, { currentSchemaVersion: CURRENT_SCHEMA_VERSION });
  assert.equal(checked.ok, true);
  assert.deepEqual(checked.dropped, []);
  const migrated = normalizeRestoredPlanIdentity(migrateState(checked.state));
  assert.equal(migrated.activeActivationId, FIXTURE_ACTIVATION_ID);
  assert.equal(migrated.customPrograms.length, 3);
  assert.equal(migrated.planRevisions[FIXTURE_PROGRAM_ID].length, 1);
  assert.equal(migrated.settings.progressionStrategy, 'double');
  assert.equal(migrated.healthConnect.hrv[0].rmssd, 58);
  assert.equal(migrated.garmin.daily['2026-11-14'].steps, 8500);
  assert.equal(JSON.stringify(migrated.weeks), JSON.stringify(raw.weeks));
});

test('fixture envelope validates with a legacy schema and no route data claims', () => {
  const envelope = fixtureBackupEnvelope({ schemaVersion: 18 });
  assert.equal(envelope.format, 'openhybrid-export');
  assert.equal(envelope.state.activeProgramId, FIXTURE_PROGRAM_ID);
  assert.equal(envelope.state.weeks['4'].sessionStatus.mon, 'in_progress');
});
