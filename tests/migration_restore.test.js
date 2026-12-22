// =============================================================================
// MIGRATION BACKUP/RESTORE PARITY (fresh public identity)
//
// The fresh public app (app.openhybrid.android) keeps the OpenHybrid 0.33.0
// schema v23 backup format. A backup produced by the legacy private 0.33.0 app
// must restore all portable user data without carrying credentials. Synthetic
// fixture only; no real athlete data.
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSyntheticAthleteState } from '../scripts/lib/synthetic-athlete.mjs';
import { migrateState, CURRENT_SCHEMA_VERSION } from '../js/state/migrations.js';
import { buildEncryptedBackupBytes, openEncryptedBackupArchive } from '../js/portability/backup-crypto.js';
import { validateImport } from '../js/state/import-validate.js';
import { mergeStates } from '../js/state/import-merge.js';
import { upsertManualActivity } from '../js/activities/manual-activities.js';
import { defaultGarminState } from '../js/health/garmin-model.js';
import { buildLinkedStrengthFixture } from '../scripts/lib/connected-athlete-hr-fixture.mjs';
import { RELEASE_APPLICATION_ID } from '../scripts/lib/release-version.mjs';

const PASSWORD = 'synthetic migration password';
const FAST = { minIterations: 1000, maxIterations: 5000 };

function syntheticMigrationState() {
  const state = buildSyntheticAthleteState({ theme: 'dark' });
  migrateState(state);
  assert.equal(state.schemaVersion, CURRENT_SCHEMA_VERSION);
  state.settings.name = 'Migration Synthetic Athlete';
  state.settings.progressionStrategy = 'linear';
  state.customExercises = ['Synthetic Landmine Press'];
  state.settings.exercisePrefs = { ...(state.settings.exercisePrefs || {}), 'Barbell Bench Press': { progressionStrategy: 'rep-first', setupId: 'setup_a' } };
  state.bodyMeasurements = [{ id: 'm1', date: '2026-11-30', site: 'waist', value: 82.4, unit: 'cm' }];
  state.bodyWeightLog = [{ date: '2026-11-30', kg: 82.1 }];
  state.wellnessLog = [{ date: '2026-11-30', sleep: 7.5, energy: 4 }];
  const added = upsertManualActivity(state, {
    activityType: 'functional', localDate: '2026-11-30', durationSec: 2700, rpe: 7, label: 'Synthetic F45',
  });
  assert.equal(added.ok, true);
  state.garmin = {
    ...defaultGarminState(),
    lastSync: 1795900000000,
    historyFrom: '2026-11-01',
    daily: { '2026-11-29': { date: '2026-11-29', steps: 9123, restingHR: 53, hrv: 47, sleepHours: 7.4 } },
    activities: { 9001: { id: '9001', state: 'linked', recordingId: 'fit_abcdef01', candidateId: 'synthetic-run' } },
  };
  const recording = JSON.parse(JSON.stringify(buildLinkedStrengthFixture().recording));
  recording.id = 'fit_abcdef01';
  recording.localDate = '2026-11-28';
  recording.activityType = 'running';
  recording.detectedActivityType = 'running';
  recording.originalTitle = 'Synthetic Garmin Run';
  recording.provider = { provider: 'garmin', activityId: '9001', sourceDeleted: false };
  state.activityRecordings = { ...(state.activityRecordings || {}), fit_abcdef01: recording };
  return state;
}

test('legacy 0.33.0 portable backup restores completely into the fresh public app identity', async () => {
  assert.equal(RELEASE_APPLICATION_ID, 'app.openhybrid.android');
  const source = syntheticMigrationState();
  const built = await buildEncryptedBackupBytes(source, PASSWORD, {
    backupKind: 'comprehensive', now: '2026-12-22T00:00:00.000Z', appVersion: '0.33.0',
    iterations: 1000, cryptoLimits: FAST,
  });
  const opened = await openEncryptedBackupArchive(built.bytes, PASSWORD, { limits: FAST });
  const archived = await opened.archive.readState();
  const checked = validateImport(archived, { currentSchemaVersion: CURRENT_SCHEMA_VERSION });
  assert.equal(checked.ok, true, JSON.stringify(checked));
  const restored = checked.state;

  // Athlete profile/preferences, history, exercise config/custom exercise and plans.
  assert.equal(restored.settings.name, 'Migration Synthetic Athlete');
  assert.equal(restored.settings.sex, 'male');
  assert.equal(restored.settings.progressionStrategy, 'linear');
  assert.equal(Object.keys(restored.weeks).length, Object.keys(source.weeks).length);
  assert.deepEqual(restored.weeks['5'].lifts.mon['Barbell Bench Press'].map((s) => s.r), source.weeks['5'].lifts.mon['Barbell Bench Press'].map((s) => s.r));
  assert.equal(restored.settings.exercisePrefs['Barbell Bench Press'].progressionStrategy, 'rep-first');
  assert.ok(restored.customExercises.includes('Synthetic Landmine Press'));
  assert.equal(restored.customPrograms.length, source.customPrograms.length);

  // Body measurements, manual activity, Garmin relationships and health/load data.
  assert.equal(restored.bodyMeasurements[0].value, 82.4);
  assert.equal(restored.bodyWeightLog[0].kg, 82.1);
  assert.equal(restored.wellnessLog[0].sleep, 7.5);
  assert.equal(restored.manualActivities.length, 1);
  assert.equal(restored.manualActivities[0].label, 'Synthetic F45');
  assert.equal(restored.garmin.configured, false, 'credentials/connection are never portable');
  assert.equal(restored.garmin.daily['2026-11-29'].steps, 9123);
  assert.equal(restored.garmin.activities[9001].recordingId, 'fit_abcdef01');
  assert.equal(restored.activityRecordings.fit_abcdef01.originalTitle, 'Synthetic Garmin Run');

  // Additive merge into an empty fresh-identity device keeps portable data and secrets excluded.
  const fresh = { schemaVersion: CURRENT_SCHEMA_VERSION, currentWeek: '1', settings: { sex: 'female', weightUnit: 'kg', distanceUnit: 'km' }, weeks: {}, activityRecordings: {}, activityTitles: {}, activityTypeOverrides: {}, manualActivities: [], plannedActivityLinks: {}, weekSchedule: {}, weekScheduleMeta: {}, weekScheduleExtras: {}, planRevisions: {}, bodyWeightLog: [], bodyMeasurements: [], wellnessLog: [], progressPhotos: [], customPrograms: [], customExercises: [], routines: [], programLibrary: {}, garmin: defaultGarminState() };
  const merged = mergeStates(fresh, restored);
  assert.equal(Object.keys(merged.state.weeks).length, Object.keys(source.weeks).length);
  assert.equal(merged.state.manualActivities.length, 1);
  assert.equal(merged.state.garmin.activities[9001].recordingId, 'fit_abcdef01');
  assert.equal(merged.state.garmin.connected, false);
});
