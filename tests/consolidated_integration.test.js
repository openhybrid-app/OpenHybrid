// =============================================================================
// CONSOLIDATED 0.30.0 CROSS-FEATURE INTEGRATION CONTRACTS
//
// Pins the behaviour that spans the independently developed frozen branches:
// Garmin relationships/streams/manual decisions through encrypted backup and
// restore; native worker/credential isolation between Garmin and remote backup;
// and the known calculation regressions from the quality remediation work.
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildEncryptedBackupBytes, openEncryptedBackupArchive, BackupCryptoError } from '../js/portability/backup-crypto.js';
import { BACKUP_SECRET_EXCLUSIONS } from '../js/portability/backup-coverage.js';
import { validateImport, sanitizeImportedStateDetailed } from '../js/state/import-validate.js';
import { mergeStates } from '../js/state/import-merge.js';
import { CURRENT_SCHEMA_VERSION } from '../js/state/migrations.js';
import { defaultGarminState, sanitizeGarminState } from '../js/health/garmin-model.js';
import { buildLinkedStrengthFixture, LINKED_STRENGTH_DATE } from '../scripts/lib/connected-athlete-hr-fixture.mjs';
import { buildActivityDetailModel, renderActivityDetailHTML } from '../js/activities/activity-detail.js';
import { _paceFromDistTime } from '../js/workout/run-units.js';
import { formatHealthValue } from '../js/health/health-sources.js';
import { evaluateSessionCompletion, completionPresentation } from '../js/workout/completion-policy.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (relative) => readFileSync(path.join(ROOT, relative), 'utf8');
const KDF = 1000;
const FAST = { minIterations: 1000, maxIterations: 5000 };
const PASSWORD = 'correct horse battery staple';

function sampleStream(id, samples, startTs) {
  return {
    id,
    version: 1,
    recordingId: id,
    samples: samples.map((sample) => ({
      timestamp: sample.timestamp,
      elapsedSec: sample.elapsedSec,
      hr: sample.hr,
    })),
    laps: [],
    events: [],
    sets: [],
    lengths: [],
    sessions: [],
    workouts: [],
    workoutSteps: [],
    developerFields: [],
    hrZones: null,
    routeCoordinates: [],
    meta: { startTs, endTs: startTs + 2700 * 1000, localDate: LINKED_STRENGTH_DATE },
  };
}

function localDeviceState() {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    currentWeek: '1',
    activeProgramId: 'hybrid_engine',
    activeActivationId: null,
    settings: { name: 'Local Athlete', sex: 'female', weightUnit: 'kg', theme: 'dark' },
    weeks: {},
    bodyWeightLog: [], bodyMeasurements: [], wellnessLog: [], progressPhotos: [],
    customPrograms: [], customExercises: [], routines: [], libraryFolders: [],
    programLibrary: { bookmarks: [], completions: [], recentlyViewed: [], personalRatings: {}, activeFilters: {} },
    fastingSession: { active: false, startTime: null, goal: 16, history: [] },
    prGoals: {},
    profileSections: { order: [], hidden: [] }, dashboardTiles: { order: [], hidden: [] },
    activityTitles: {}, activityRecordings: {}, activityTypeOverrides: {},
    garmin: defaultGarminState(),
  };
}

test('encrypted comprehensive backup round-trips Garmin relationships, streams and manual decisions', async () => {
  const fixture = buildLinkedStrengthFixture();
  // The fixture's human-readable recording id is for display tests; use a
  // canonical FIT recording id for the storage/restore contract.
  const state = JSON.parse(JSON.stringify(fixture.state).replaceAll('fit_linkedstrength1', 'fit_abcdef12'));
  const recording = state.activityRecordings.fit_abcdef12;
  recording.provider = { ...recording.provider, manualSeparate: true, manualUnlink: true };
  state.garmin = {
    ...defaultGarminState(),
    configured: true,
    connected: true,
    daily: {
      [LINKED_STRENGTH_DATE]: { steps: 8432, restingHR: 51, hrv: 63, sleepHours: 7.5 },
    },
    activities: {
      9005: { id: '9005', state: 'synced', recordingId: 'fit_abcdef12', activityType: 'strength_training' },
    },
    fieldStatus: {
      steps: { days: 1, lastDate: LINKED_STRENGTH_DATE, endpoint: 'dailySummaries', error: false, updatedAt: fixture.startTs },
    },
  };
  const route = {
    id: 'route:run-linked', sessionId: 'run-linked', activationId: state.activeActivationId,
    week: '5', day: 'mon', localDate: LINKED_STRENGTH_DATE,
    coordinates: [[-33.8688, 151.2093], [-33.869, 151.2095], [-33.8692, 151.2098]],
  };
  const stream = sampleStream('fit_abcdef12', fixture.samples, fixture.startTs);

  const built = await buildEncryptedBackupBytes(state, PASSWORD, {
    routes: [route], streams: [stream], backupKind: 'comprehensive',
    now: '2026-12-21T10:00:00.000Z', appVersion: '0.30.0', iterations: KDF, cryptoLimits: FAST,
  });
  const cipherText = Buffer.from(built.bytes).toString('latin1');
  assert.equal(cipherText.includes('Felt strong; controlled tempo.'), false, 'encrypted backup must not leak plaintext');
  await assert.rejects(
    () => openEncryptedBackupArchive(built.bytes, 'wrong password entirely', { limits: FAST }),
    (error) => error instanceof BackupCryptoError && error.code === 'authentication-failed',
  );

  const opened = await openEncryptedBackupArchive(built.bytes, PASSWORD, { limits: FAST });
  const archivedState = await opened.archive.readState();
  const archivedRoutes = await opened.archive.readRoutes();
  const archivedStreams = await opened.archive.readStreams();
  assert.equal(archivedRoutes.length, 1);
  assert.deepEqual(archivedRoutes[0].coordinates, route.coordinates);
  assert.equal(archivedStreams.length, 1);
  assert.equal(archivedStreams[0].id, 'fit_abcdef12');
  assert.equal(archivedStreams[0].samples.length, fixture.samples.length);
  assert.equal(archivedStreams[0].samples[0].hr, fixture.samples[0].hr);
  assert.equal(archivedStreams[0].samples.at(-1).hr, fixture.samples.at(-1).hr);

  const checked = validateImport(archivedState, { currentSchemaVersion: CURRENT_SCHEMA_VERSION });
  assert.equal(checked.ok, true, JSON.stringify(checked));
  const imported = checked.state;
  assert.equal(imported.garmin.configured, false, 'connection state is device-only');
  assert.equal(imported.garmin.connected, false, 'a backup cannot claim a live connection');
  assert.equal(imported.garmin.daily[LINKED_STRENGTH_DATE].steps, 8432);
  assert.equal(imported.garmin.daily[LINKED_STRENGTH_DATE].sleepHours, 7.5);
  assert.equal(imported.garmin.activities['9005'].recordingId, 'fit_abcdef12');
  assert.equal(imported.activityRecordings.fit_abcdef12.provider.manualSeparate, true);
  assert.equal(imported.activityRecordings.fit_abcdef12.provider.manualUnlink, true);
  assert.equal(imported.activityRecordings.fit_abcdef12.provider.activityId, '9005');
  assert.equal(imported.activityRecordings.fit_abcdef12.linkedActivityId, 'strength:5:mon');
  const sourceSets = state.weeks['5'].lifts.mon['Barbell Back Squat'];
  const importedSets = imported.weeks['5'].lifts.mon['Barbell Back Squat'];
  assert.equal(importedSets[0].completedAt, sourceSets[0].completedAt);
  assert.equal(importedSets.at(-1).completedAt, sourceSets.at(-1).completedAt);

  // Additive merge into a fresh device adopts the portable data, retains the
  // explicit manual decisions, and keeps the local (unconfigured) connection.
  const merged = mergeStates(localDeviceState(), imported);
  assert.equal(merged.state.garmin.configured, false);
  assert.equal(merged.state.garmin.daily[LINKED_STRENGTH_DATE].hrv, 63);
  assert.equal(merged.state.activityRecordings.fit_abcdef12.provider.manualSeparate, true);
  assert.equal(merged.state.activityRecordings.fit_abcdef12.provider.manualUnlink, true);
  const mergedWeek = Object.values(merged.state.weeks)
    .find((week) => week?.lifts?.mon?.['Barbell Back Squat']?.[0]?.completedAt === sourceSets[0].completedAt);
  assert.ok(mergedWeek, 'completedAt timestamps survive merge');
  assert.equal(mergedWeek.lifts.mon['Barbell Back Squat'].length, 3, 'no strength sets invented or duplicated');

  // Explicit credential fields are never accepted from an imported backup.
  const hostile = sanitizeImportedStateDetailed({
    ...imported,
    garmin: { ...imported.garmin, configured: true, connected: true, apiKey: 'SECRET-KEY', token: 'SECRET-TOKEN' },
  });
  assert.equal(hostile.state.garmin.configured, false);
  assert.equal(hostile.state.garmin.connected, false);
  assert.equal(JSON.stringify(hostile.state).includes('SECRET-KEY'), false);
  assert.equal(JSON.stringify(hostile.state).includes('SECRET-TOKEN'), false);
  assert.ok(hostile.dropped.some((entry) => entry.kind === 'garmin' && entry.id === 'credentials'));
  const preserved = sanitizeGarminState({ ...imported.garmin, apiKey: 'SECRET-KEY', token: 'SECRET-TOKEN' }, { preserveConnection: true });
  assert.equal(JSON.stringify(preserved).includes('SECRET-KEY'), false);
  for (const exclusion of [/Garmin API keys and bearer tokens/, /WebDAV and Nextcloud app passwords/, /Backup encryption passwords/, /Android Keystore material/]) {
    assert.ok(BACKUP_SECRET_EXCLUSIONS.some((line) => exclusion.test(line)), `backup exclusions must state ${exclusion}`);
  }
});

test('Garmin and remote-backup native workers, credentials and disconnect paths stay isolated', () => {
  const main = read('android/app/src/main/java/app/openhybrid/android/MainActivity.kt');
  const garminScheduler = read('android/app/src/main/java/app/openhybrid/android/GarminSyncScheduler.kt');
  const garminWorker = read('android/app/src/main/java/app/openhybrid/android/GarminSyncWorker.kt');
  const healthGate = read('android/app/src/main/java/app/openhybrid/android/HealthBackgroundGate.kt');
  const backupWorker = read('android/app/src/main/java/app/openhybrid/android/RemoteBackupWorker.kt');
  const healthWorker = read('android/app/src/main/java/app/openhybrid/android/HealthSyncWorker.kt');
  const garminStore = read('android/app/src/main/java/app/openhybrid/android/GarminCredentialStore.kt');
  const backupStore = read('android/app/src/main/java/app/openhybrid/android/RemoteBackupStore.kt');
  const garminBridge = read('android/app/src/main/java/app/openhybrid/android/GarminPersonalBridge.kt');
  const backupBridge = read('android/app/src/main/java/app/openhybrid/android/RemoteBackupBridge.kt');
  const healthBridge = read('android/app/src/main/java/app/openhybrid/android/HybridHealthBridge.kt');
  const gradle = read('android/app/build.gradle.kts');

  const workNames = [
    ...garminScheduler.matchAll(/const val (?:UNIQUE_ONCE|UNIQUE_PERIODIC) = "([^"]+)"/g),
    ...backupWorker.matchAll(/const val (?:PERIODIC_WORK|UPLOAD_WORK) = "([^"]+)"/g),
    ...healthWorker.matchAll(/const val WORK_NAME\s*=\s*"([^"]+)"/g),
  ].map((match) => match[1]);
  assert.equal(workNames.length, 5, `expected five unique WorkManager names, found ${workNames.join(', ')}`);
  assert.equal(new Set(workNames).size, workNames.length, 'Garmin, remote backup and Health Connect workers must not collide');
  assert.ok(workNames.some((name) => /garmin/.test(name)));
  assert.ok(workNames.some((name) => /remote-backup/.test(name)));

  // Background scheduling is reconciled through the explicit Health module
  // gate; disabled modules cancel WorkManager work and workers re-check it.
  assert.match(main, /HealthBackgroundGate\.reconcile\(this\)/);
  assert.match(healthGate, /HealthSyncScheduler\.cancel\(context\)/);
  assert.match(healthGate, /GarminSyncScheduler\.cancel\(context\)/);
  assert.match(healthGate, /GarminSyncScheduler\.schedulePeriodic\(context\)/);
  assert.match(garminScheduler, /HealthBackgroundGate\.isEnabled\(context\)/);
  assert.match(garminWorker, /HealthBackgroundGate\.isEnabled\(context\)/);
  assert.match(healthWorker, /HealthBackgroundGate\.isEnabled\(appContext\)/);
  assert.match(healthBridge, /setBackgroundSyncEnabled\(enabled: Boolean\)/);
  assert.match(main, /runCatching \{ RemoteBackupScheduler\.apply\(this\) \}/);
  assert.match(main, /addJavascriptInterface\(remoteBackupBridge, "HybridRemoteBackupBridge"\)/);
  assert.match(main, /if \(BuildConfig\.GARMIN_PERSONAL_API\) \{\s*addJavascriptInterface\(garminBridge, "HybridGarminBridge"\)/,
    'the Garmin bridge stays opt-in behind the Garmin build flag');
  assert.match(gradle, /System\.getenv\("OPENHYBRID_GARMIN_PERSONAL"\)\s*\n\s*\?: "false"/);
  assert.match(gradle, /buildConfigField\("boolean", "GARMIN_PERSONAL_API", garminPersonalEnabled\.toString\(\)\)/);

  const garminAlias = /const val KEY_ALIAS = "([^"]+)"/.exec(garminStore)?.[1];
  const garminPrefs = /const val PREFS_NAME = "([^"]+)"/.exec(garminStore)?.[1];
  const backupAlias = /private const val ALIAS = "([^"]+)"/.exec(backupStore)?.[1];
  const backupVault = /private const val VAULT_PREFS = "([^"]+)"/.exec(backupStore)?.[1];
  const backupPrefs = /const val PREFS = "([^"]+)"/.exec(backupStore)?.[1];
  for (const value of [garminAlias, garminPrefs, backupAlias, backupVault, backupPrefs]) {
    assert.ok(value, 'credential storage constants must be explicit');
  }
  assert.notEqual(garminAlias, backupAlias, 'Keystore aliases must be separate');
  assert.equal(new Set([garminPrefs, backupVault, backupPrefs]).size, 3, 'credential/preferences stores must be separate');

  // Disconnecting either provider cancels only its own WorkManager work.
  assert.doesNotMatch(garminBridge, /RemoteBackupScheduler/);
  assert.doesNotMatch(backupBridge, /GarminSyncScheduler/);
  assert.match(garminBridge, /GarminSyncScheduler\.cancel\(appContext\)/);
  assert.match(backupBridge, /RemoteBackupScheduler\.cancelAll\(context\)/);
  assert.doesNotMatch(JSON.stringify(defaultGarminState()), /"(apiKey|accessToken|token|password|secret)"/i);
});

test('consolidated calculation regressions stay fixed across integrated modules', () => {
  // Running pace rollover: 5 km in 24:58 is 5:00/km, never 4:59 or 5:60.
  assert.equal(_paceFromDistTime(5, '24:58'), '5:00');
  // Sleep values render one decimal without floating-point artefacts.
  assert.equal(formatHealthValue('sleepHours', 7.25), '7.3 h');
  assert.equal(formatHealthValue('sleepHours', 7), '7.0 h');

  const program = {
    days: { mon: { title: 'Lift', lifts: ['Squat', 'Bench'], runs: 'Rest' } },
    weeklyVolModifiers: { '1': { sets: 2, reps: 5, intensityLabel: 'Build' } },
  };
  const set = (complete, type = '') => ({ w: '100', r: '5', c: complete, type });
  const state = (week) => ({ currentWeek: '1', weeks: { '1': week } });
  const warmupOnly = evaluateSessionCompletion(state({ lifts: { mon: { Squat: [set(true, 'W'), set(true, 'W')] } } }), program, 1, 'mon');
  assert.equal(warmupOnly.complete, false);
  assert.equal(warmupOnly.anyLogged, false, 'warm-ups alone cannot complete working sets');
  assert.equal(warmupOnly.actual.sets, 0);
  assert.equal(warmupOnly.actual.warmups, 2);
  assert.equal(completionPresentation(warmupOnly).action, null, 'warm-up-only work cannot be finished as training');

  const unrelated = evaluateSessionCompletion(state({
    lifts: { mon: { Squat: [set(false), set(false)], Bench: [set(false), set(false)], 'Press Under': Array.from({ length: 10 }, () => set(true)) } },
    liftMeta: { mon: { 'Press Under': { origin: 'added' } } },
  }), program, 1, 'mon');
  assert.equal(unrelated.planned.completedSets, 0);
  assert.equal(unrelated.actual.extraSets, 10);
  assert.equal(unrelated.complete, false);
  assert.equal(unrelated.outcome, 'partial');

  const linkedAlternative = evaluateSessionCompletion(state({
    lifts: { mon: { Squat: [set(false), set(false)], 'Goblet Squat': [set(true), set(true)], Bench: [set(true), set(true)] } },
    liftMeta: { mon: { 'Goblet Squat': { origin: 'alternative', alternativeFor: 'Squat' } } },
  }), program, 1, 'mon');
  assert.equal(linkedAlternative.planned.completedSets, 4);
  assert.equal(linkedAlternative.actual.extraSets, 0);
  assert.equal(linkedAlternative.complete, true);

  // Garmin completion gaps: 06:05/06:09/06:14/06:23/06:27 → 240/270/540 s.
  const fixture = buildLinkedStrengthFixture();
  const model = buildActivityDetailModel(fixture.state, fixture.activity, fixture.recording, fixture.stream);
  assert.deepEqual(model.physiology.betweenSetGaps.intervalsSec, [240, 300, 540, 240]);
  assert.equal(model.physiology.betweenSetGaps.minSec, 240);
  assert.equal(model.physiology.betweenSetGaps.medianSec, 270);
  assert.equal(model.physiology.betweenSetGaps.maxSec, 540);
  const html = renderActivityDetailHTML(model, { chartField: 'hr' });
  assert.match(html, /4:30/);
  assert.doesNotMatch(html, /75:00:00/);
});
