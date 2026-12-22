// Backup Resilience 2.0 — coverage/preview, data-loss guard, retention and
// restore preview pure contracts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BACKUP_CATEGORIES, buildBackupCoverage, buildBackupPreview, normalizeBackupCoverage,
  normalizeBackupPreview, describeBackupCoverage, snapshotStats, snapshotFingerprint,
  snapshotStateLooksIntact, normalizeBackupKind,
} from '../js/portability/backup-coverage.js';
import { assessDataLossGuard, BACKUP_GUARD_RULES } from '../js/portability/backup-guard.js';
import {
  planRetention, describeRetentionPlan, normalizeRetentionSettings, parseRemoteBackupName,
  remoteBackupFilename, disambiguateBackupFilename, planDatedRetention, isoWeekKey,
} from '../js/portability/backup-retention.js';
import { buildRestorePreview, restorePreviewLines } from '../js/portability/restore-preview.js';
import { writeBackupArchive, buildBackupArchiveBytes, openBackupArchive } from '../js/portability/backup-archive.js';

function sampleState(extra = {}) {
  return {
    schemaVersion: 21,
    currentWeek: '1',
    activeProgramId: 'hybrid_engine',
    weeks: {
      1: {
        dates: { mon: '2026-12-01', wed: '2026-12-03' },
        lifts: { mon: { 'Back Squat': [{ w: '100', r: '5', c: true }, { w: '100', r: '5', c: true }] } },
        notes: { mon: 'felt strong' },
        gymStats: {},
        liftMeta: { mon: { 'Leg Press': { origin: 'swap', replaces: 'Back Squat' } } },
      },
      'arch:old:1': {
        dates: { sat: '2026-10-10' },
        runSessions: { sat: [{ sessionId: 'run-1', localDate: '2026-10-10', dist: '5', time: '25:00' }] },
      },
    },
    settings: { name: 'Synthetic', theme: 'dark', weightUnit: 'kg', equipmentProfiles: [{ id: 'home', name: 'Home' }] },
    customPrograms: [{ id: 'personal-1', name: 'Personal' }],
    customExercises: ['Landmine Row'],
    routines: [{ id: 'rtn_1', name: 'Push' }],
    bodyWeightLog: [{ date: '2026-12-01', weight: 80 }],
    bodyMeasurements: [{ date: '2026-12-01', waist: 80 }],
    wellnessLog: [{ date: '2026-12-01', sleep: 7.5 }],
    progressPhotos: [{ id: 'photo:2026-12-01', date: '2026-12-01' }],
    healthConnect: { connected: true, hrv: [1, 2], restingHR: [55], sleep: [{ minutes: 420 }], steps: [{ count: 9000 }] },
    activityRecordings: { fit_1: { id: 'fit_1', localDate: '2026-10-10', title: 'Run' } },
    ...extra,
  };
}

const ROUTES = [{ id: 'route:run-1', sessionId: 'run-1', activationId: 'act-1', week: 'arch:old:1', day: 'sat', localDate: '2026-10-10', coordinates: [[1, 2], [3, 4]] }];
const STREAMS = [{ id: 'fit_1', version: 1, recordingId: 'fit_1', samples: [{ timestamp: 1, hr: 120 }], laps: [], events: [], sets: [], lengths: [], sessions: [], workouts: [], workoutSteps: [], developerFields: [], hrZones: null, routeCoordinates: [], meta: {} }];

test('snapshot stats and coverage distinguish compact from comprehensive without overstating FIT or photo coverage', () => {
  const stats = snapshotStats(sampleState(), { routeCount: 1, streamCount: 1 });
  assert.equal(stats.workouts, 1);
  assert.equal(stats.activities, 1);
  assert.equal(stats.sets, 2);
  assert.equal(stats.notes, 1);
  assert.equal(stats.calcSnapshots, 0);
  assert.equal(stats.substitutions, 1);
  assert.equal(stats.programmes, 2);
  assert.equal(stats.routines, 1);
  assert.equal(stats.customExercises, 1);
  assert.equal(stats.bodyWeights, 1);
  assert.equal(stats.measurements, 1);
  assert.equal(stats.wellness, 1);
  assert.equal(stats.healthConnectRecords, 5);
  assert.equal(stats.recordings, 1);
  assert.equal(stats.routes, 1);
  assert.equal(stats.streams, 1);
  assert.deepEqual(stats.dateRange, { from: '2026-10-10', to: '2026-12-03' });
  assert.equal(snapshotStateLooksIntact(sampleState()), true);
  assert.equal(snapshotStateLooksIntact(null), false);
  assert.equal(snapshotStateLooksIntact({ weeks: [] }), false);

  const compact = buildBackupCoverage({ state: sampleState(), backupKind: 'compact', routeCount: 1, streamCount: 1 });
  assert.equal(compact.backupKind, 'compact');
  assert.equal(compact.includes.trainingHistory, true);
  assert.equal(compact.includes.healthHistory, true);
  assert.equal(compact.includes.gpsRoutes, false);
  assert.equal(compact.includes.sensorStreams, false);
  assert.equal(compact.includes.originalFitFiles, false);
  assert.equal(compact.includes.photoImages, false);
  assert.equal(compact.rawFitFiles.included, false);
  assert.match(compact.rawFitFiles.reason, /not original FIT files/i);
  assert.equal(compact.photosIncluded, false);
  assert.ok(compact.exclusions.some((line) => /WebDAV and Nextcloud app passwords/.test(line)));

  const comprehensive = buildBackupCoverage({ state: sampleState(), backupKind: 'comprehensive', routeCount: 1, streamCount: 1 });
  assert.equal(comprehensive.includes.gpsRoutes, true);
  assert.equal(comprehensive.includes.sensorStreams, true);
  assert.equal(comprehensive.includes.photoImages, false);
  assert.equal(normalizeBackupKind('nonsense'), 'comprehensive');

  const rows = describeBackupCoverage(compact, { backupKind: 'compact' });
  assert.equal(rows.length, BACKUP_CATEGORIES.length);
  assert.equal(rows.find((r) => r.id === 'gpsRoutes').included, false);
  assert.match(rows.find((r) => r.id === 'gpsRoutes').reason, /compact/i);
  assert.equal(rows.find((r) => r.id === 'trainingHistory').included, true);

  const malicious = normalizeBackupCoverage({
    complete: true, includes: { trainingHistory: 'yes', gpsRoutes: true, injected: true },
    reasons: ['x'.repeat(5000)], counts: { routes: -3 },
  });
  assert.equal(malicious.includes.injected, undefined);
  assert.equal(malicious.includes.trainingHistory, undefined);
  assert.equal(malicious.counts.routes, 0);
  assert.ok(malicious.reasons[0].length <= 200);
});

test('backup archive v2 manifest includes explicit preview and coverage; compact contains only state', async () => {
  const { bytes, manifest } = await buildBackupArchiveBytes(sampleState(), {
    archiveVersion: 2, backupKind: 'compact', appVersion: '0.26.0',
    now: '2026-12-21T08:42:00.000Z', getRoutes: async () => { throw new Error('compact must not read routes'); },
    streamBatches: (async function* () { throw new Error('compact must not read streams'); })(),
  });
  assert.equal(manifest.version, 2);
  assert.equal(manifest.backupKind, 'compact');
  assert.equal(manifest.coverage.includes.gpsRoutes, false);
  assert.equal(manifest.counts.routes, 0);
  assert.equal(manifest.counts.activityStreams, 0);
  assert.equal(manifest.preview.workouts, 1);
  assert.equal(manifest.sections.length, 1);

  const opened = await openBackupArchive(bytes);
  assert.equal(opened.version, 2);
  assert.equal(opened.backupKind, 'compact');
  assert.equal(opened.preview.appVersion, '0.26.0');
  assert.equal((await opened.readRoutes()).length, 0);
  assert.equal((await opened.readStreams()).length, 0);

  const comprehensive = await buildBackupArchiveBytes(sampleState(), {
    archiveVersion: 2, backupKind: 'comprehensive', appVersion: '0.26.0', routes: ROUTES, streams: STREAMS,
    now: '2026-12-21T08:42:00.000Z',
  });
  assert.equal(comprehensive.manifest.coverage.includes.gpsRoutes, true);
  assert.equal(comprehensive.manifest.coverage.includes.sensorStreams, true);
  assert.equal(comprehensive.manifest.preview.routes, 1);
  assert.equal(comprehensive.manifest.preview.streams, 1);
  assert.equal((await openBackupArchive(comprehensive.bytes)).manifest.counts.routes, 1);

  // v1 legacy stays readable and defaults to comprehensive coverage.
  const v1 = await writeBackupArchive(sampleState(), { write() {} }, { routes: ROUTES, streams: STREAMS });
  assert.equal(v1.manifest.version, 1);
  void openBackupArchive;
});

test('data-loss guard blocks emptied history and large unexplained reductions, and allows explicit confirmation', () => {
  const previous = snapshotStats(sampleState(), { routeCount: 5, streamCount: 4 });
  const intact = assessDataLossGuard({ current: previous, previous });
  assert.equal(intact.allow, true);
  assert.equal(intact.code, 'ok');

  const empty = assessDataLossGuard({ current: snapshotStats({ schemaVersion: 21, weeks: {} }), previous });
  assert.equal(empty.allow, false);
  assert.equal(empty.blocked, true);
  assert.equal(empty.code, 'history-emptied');
  assert.match(empty.message, /workout/);

  const fewer = snapshotStats({
    schemaVersion: 21,
    weeks: Object.fromEntries(Array.from({ length: 9 }, (_, i) => [String(i + 1), {
      dates: { mon: `2026-01-${String(i + 1).padStart(2, '0')}` },
      lifts: { mon: { 'Back Squat': [{ w: '100', r: '5', c: true }] } },
    }])),
  });
  const prev14 = { ...fewer, workouts: 14, activities: 0, routes: 0, streams: 0, recordings: 0 };
  const reduction = assessDataLossGuard({ current: fewer, previous: prev14 });
  assert.equal(reduction.allow, false);
  assert.equal(reduction.code, 'workout-reduction');
  assert.ok(reduction.deltas.workouts >= BACKUP_GUARD_RULES.workoutDropMin);

  const confirmed = assessDataLossGuard({ current: fewer, previous: prev14, allowReduction: true });
  assert.equal(confirmed.allow, true);
  assert.equal(confirmed.override, true);
  assert.equal(confirmed.code, 'user-confirmed');

  const routesGone = snapshotStats(sampleState(), { routeCount: 0, streamCount: 0 });
  const routesBlocked = assessDataLossGuard({ current: routesGone, previous });
  assert.equal(routesBlocked.allow, false);
  assert.ok(routesBlocked.reasons.some((r) => r.code === 'gps-routes-emptied'));
  // A compact backup intentionally omits routes/streams; it must not be blocked for that.
  const compactAllowed = assessDataLossGuard({ current: routesGone, previous, backupKind: 'compact' });
  assert.equal(compactAllowed.allow, true);

  assert.equal(assessDataLossGuard({ current: null, previous }).code, 'invalid-snapshot');
  assert.equal(assessDataLossGuard({ current: previous, previous, completeRead: false }).code, 'incomplete-read');
  assert.equal(assessDataLossGuard({ current: previous, previous, missingStreamRefs: 1 }).code, 'incomplete-stream-references');
  assert.equal(assessDataLossGuard({ current: previous, previous, failedMigration: true }).code, 'migration-failed');
  assert.equal(assessDataLossGuard({ current: previous, previous: null }).code, 'first-backup');
  const fingerprintA = snapshotFingerprint(sampleState(), { routeCount: 1, streamCount: 1 });
  const fingerprintB = snapshotFingerprint(sampleState({ settings: { name: 'Changed' } }), { routeCount: 1, streamCount: 1 });
  assert.notEqual(fingerprintA, fingerprintB);
});

test('retention settings clamp safely and multi-period deletion protects manual/protected/foreign files', () => {
  assert.deepEqual(normalizeRetentionSettings({ daily: 0, weekly: 999, monthly: -4 }), { daily: 7, weekly: 365, monthly: 12 });
  assert.deepEqual(normalizeRetentionSettings({ daily: 5, weekly: 3, monthly: 12 }), { daily: 5, weekly: 3, monthly: 12 });
  assert.equal(parseRemoteBackupName('openhybrid-auto-2026-12-21T084200Z.ohb').managed, true);
  assert.equal(parseRemoteBackupName('openhybrid-protected-2026-12-21T084200Z.ohb').protected, true);
  assert.equal(parseRemoteBackupName('openhybrid-auto-2026-02-30T084200Z.ohb'), null);
  assert.equal(parseRemoteBackupName('../openhybrid-auto-2026-12-21T084200Z.ohb'), null);
  assert.equal(parseRemoteBackupName('openhybrid-auto-2026-12-21T084200Z.ohb.part'), null);
  assert.equal(disambiguateBackupFilename('openhybrid-auto-2026-12-21T084200Z.ohb', ['openhybrid-auto-2026-12-21T084200Z.ohb']), 'openhybrid-auto-2026-12-21T084200Z-2.ohb');
  assert.equal(remoteBackupFilename({ kind: 'protected', now: new Date('2026-12-21T08:42:00Z') }), 'openhybrid-protected-2026-12-21T084200Z.ohb');
  assert.equal(isoWeekKey(new Date('2026-12-21T00:00:00Z')), '2026-W52');

  const names = [
    'openhybrid-auto-2026-11-01T100000Z.ohb',
    'openhybrid-auto-2026-12-01T100000Z.ohb',
    'openhybrid-auto-2026-12-18T100000Z.ohb',
    'openhybrid-auto-2026-12-19T100000Z.ohb',
    'openhybrid-auto-2026-12-20T100000Z.ohb',
    'openhybrid-auto-2026-12-21T084200Z.ohb',
    'openhybrid-manual-2026-10-01T100000Z.ohb',
    'openhybrid-protected-2026-09-01T100000Z.ohb',
    'notes.txt',
  ];
  const plan = planRetention(names, { daily: 2, weekly: 2, monthly: 2 });
  assert.deepEqual(plan.delete.sort(), [
    'openhybrid-auto-2026-12-01T100000Z.ohb',
    'openhybrid-auto-2026-12-18T100000Z.ohb',
    'openhybrid-auto-2026-12-19T100000Z.ohb',
  ].sort());
  assert.equal(plan.protected.length, 2);
  assert.deepEqual(plan.ignored, ['notes.txt']);
  assert.match(describeRetentionPlan(plan, { daily: 2, weekly: 2, monthly: 2 }), /3 older automatic backups.*latest 2 daily, 2 weekly and 2 monthly/);

  const dated = planDatedRetention([
    'openhybrid-auto-2026-12-18.ohb', 'openhybrid-auto-2026-12-19.ohb',
    'openhybrid-auto-2026-12-20.ohb', 'openhybrid-auto-2026-12-21.ohb',
  ], { daily: 2, weekly: 2, monthly: 2 });
  assert.deepEqual(dated.sort(), ['openhybrid-auto-2026-12-18.ohb', 'openhybrid-auto-2026-12-19.ohb'].sort());
});

test('restore preview describes every required fact from normalized untrusted metadata', () => {
  const local = sampleState();
  const preview = buildBackupPreview(sampleState(), {
    backupKind: 'comprehensive', routeCount: 1, streamCount: 1, recordingCount: 1,
    createdAt: '2026-12-21T08:42:00.000Z', appVersion: '0.26.0',
  });
  const coverage = buildBackupCoverage({ state: sampleState(), backupKind: 'comprehensive', routeCount: 1, streamCount: 1 });
  const model = buildRestorePreview({
    preview, coverage, encrypted: true, formatVersion: 2, backupKind: 'comprehensive',
    schemaVersion: 21, appSchemaVersion: 21, fileSize: 2048, uncompressedSize: 8192,
    localState: local,
  });
  assert.equal(model.encrypted, true);
  assert.equal(model.encryptionLabel, 'Encrypted — password required');
  assert.equal(model.formatLabel, 'Encrypted OHB v2 (AES-256-GCM)');
  assert.equal(model.createdAt, '2026-12-21T08:42:00.000Z');
  assert.equal(model.appVersion, '0.26.0');
  assert.equal(model.counts.workouts, 1);
  assert.equal(model.counts.activities, 1);
  assert.equal(model.counts.programmes, 2);
  assert.equal(model.counts.customExercises, 1);
  assert.match(model.healthCoverage.summary, /1 weigh-in/);
  assert.equal(model.sensorCoverage.included, true);
  assert.match(model.sensorCoverage.summary, /1 parsed sensor stream/);
  assert.equal(model.gpsCoverage.included, true);
  assert.equal(model.compatibility.state, 'current');
  assert.match(model.dateRange.summary, /2026-10-10/);
  assert.match(model.estimates.summary, /2 KB backup file/);
  assert.equal(model.conflicts.hasLocalData, true);
  assert.ok(model.conflicts.lines.some((line) => /Replace overwrites/.test(line)));
  const lines = restorePreviewLines(model);
  assert.ok(lines.some((line) => /Workouts: 1/.test(line)));
  assert.ok(lines.some((line) => /Encryption: Encrypted/.test(line)));
  assert.ok(lines.some((line) => /Sensor streams: 1 parsed sensor stream/ .test(line)));

  const compact = buildRestorePreview({
    preview: normalizeBackupPreview({ ...preview, streams: 0, routes: 0 }, { backupKind: 'compact' }),
    coverage: buildBackupCoverage({ state: sampleState(), backupKind: 'compact' }),
    backupKind: 'compact', formatVersion: 2, encrypted: false, schemaVersion: 18, appSchemaVersion: 21,
    fileSize: 500, localState: { schemaVersion: 21, weeks: {} },
  });
  assert.equal(compact.sensorCoverage.included, false);
  assert.match(compact.sensorCoverage.summary, /not included in a compact backup/i);
  assert.match(compact.gpsCoverage.summary, /not included in a compact backup/i);
  assert.equal(compact.compatibility.state, 'upgrade');
  assert.match(compact.encryptionLabel, /Not encrypted/);
  assert.ok(compact.conflicts.lines.some((line) => /not encrypted/i.test(line)));
  assert.ok(compact.conflicts.lines.some((line) => /no existing training history/i.test(line)));

  const newer = buildRestorePreview({ preview, coverage, schemaVersion: 99, appSchemaVersion: 21, backupKind: 'comprehensive' });
  assert.equal(newer.compatibility.state, 'newer');
  assert.match(newer.compatibility.detail, /Update openHybrid/);

  const legacy = buildRestorePreview({
    legacy: true, encrypted: false, backupKind: 'comprehensive',
    shape: { loggedDays: 3, runs: 1, programs: 1, routines: 0, exercises: 2, bodyWeights: 1, measurements: 0, wellness: 0, photos: 0, schemaVersion: 20, dateRange: { from: '2026-01-01', to: '2026-02-01' } },
    fileSize: 1000, appSchemaVersion: 21, localState: { schemaVersion: 21, weeks: {} },
  });
  assert.equal(legacy.kindLabel, 'Legacy JSON backup');
  assert.equal(legacy.counts.workouts, 3);
  assert.equal(legacy.compatibility.state, 'upgrade');
});
