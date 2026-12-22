// =============================================================================
// GARMIN ACTIVITY INGESTION & RECONCILIATION TESTS
// Synthetic FIT fixtures only; parser/stream/state/IndexedDB owners are real.
// =============================================================================
import 'fake-indexeddb/auto';
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { requiredFitFixtures } from '../scripts/lib/fit-fixture.mjs';
import {
  extractGarminActivities, classifyGarminActivityType, syncGarminActivities,
  setGarminActivityState, unlinkGarminRecordingProvider,
} from '../js/activities/garmin-ingest.js';
import { buildActivityHistory } from '../js/activities/model.js';
import { getRecording } from '../js/activities/recordings.js';
import { CURRENT_SCHEMA_VERSION } from '../js/state/migrations.js';
import { defaultGarminState } from '../js/health/garmin-model.js';
import { sanitizeImportedStateDetailed } from '../js/state/import-validate.js';
import { dateKey } from '../js/dates.js';

const DB_NAME = 'HybridTrainingDB';
const fx = requiredFitFixtures();

function delDb() {
  return new Promise((resolve) => {
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = () => resolve(); req.onerror = () => resolve(); req.onblocked = () => resolve();
  });
}

beforeEach(async () => { await delDb(); });

function base64(buffer) {
  return Buffer.from(buffer).toString('base64');
}

function garminSummary(id, fixture, overrides = {}) {
  return {
    activityId: id,
    activityName: overrides.activityName || 'Synthetic Garmin activity',
    activityType: { typeKey: overrides.typeKey || 'running' },
    activitySubType: overrides.subTypeKey ? { typeKey: overrides.subTypeKey } : undefined,
    startTimeGMT: new Date(overrides.startMs ?? fixture.start).toISOString(),
    duration: overrides.durationSec ?? 2400,
    distance: overrides.distanceM ?? 6000,
  };
}

function fakeDownload(map) {
  return async (id) => {
    const key = map[id];
    if (!key) return { ok: false, code: 'not-found' };
    const fixture = fx[key];
    return { ok: true, fileName: fixture.name, size: fixture.buffer.byteLength, fitBase64: base64(fixture.buffer) };
  };
}

function emptyState(weeks = {}) {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION, currentWeek: '1', activeActivationId: 'act_1',
    settings: { weightUnit: 'kg', distanceUnit: 'km' },
    weeks, activityTitles: {}, activityRecordings: {}, activityTypeOverrides: {},
    garmin: { ...defaultGarminState(), configured: true, connected: true },
  };
}

test('classifies Garmin activity type keys across the supported sports', () => {
  assert.equal(classifyGarminActivityType('running'), 'running');
  assert.equal(classifyGarminActivityType('treadmill_running'), 'treadmill_running');
  assert.equal(classifyGarminActivityType('trail_running'), 'trail_running');
  assert.equal(classifyGarminActivityType('road_biking'), 'cycling');
  assert.equal(classifyGarminActivityType('mountain_biking'), 'mountain_biking');
  assert.equal(classifyGarminActivityType('indoor_cycling'), 'indoor_cycling');
  assert.equal(classifyGarminActivityType('lap_swimming'), 'swimming');
  assert.equal(classifyGarminActivityType('functional_training'), 'functional');
  assert.equal(classifyGarminActivityType('hiit'), 'hiit');
  assert.equal(classifyGarminActivityType('motocross'), 'motocross');
  assert.equal(classifyGarminActivityType('enduro'), 'enduro');
  assert.equal(classifyGarminActivityType('motorcycling'), 'motorcycling');
  assert.equal(classifyGarminActivityType('strength_training'), 'strength');
  assert.equal(classifyGarminActivityType('alpine_skiing'), 'skiing');
  assert.equal(classifyGarminActivityType(null), 'other');
  // Source classification is retained in the extracted summary for diagnostics.
  const list = extractGarminActivities([
    { activityId: 123, activityName: 'Morning Run', activityType: { typeKey: 'running' }, startTimeGMT: '2026-12-20 20:00:00', duration: 1800, distance: 5000 },
    { activityId: 'bad', activityName: 'Bad' },
  ]);
  assert.equal(list.length, 1);
  assert.equal(list[0].id, '123');
  assert.equal(list[0].typeKey, 'running');
  assert.equal(list[0].activityType, 'running');
  assert.equal(list[0].title, 'Morning Run');
});

test('uploads a new external activity once with provider provenance and is idempotent on re-sync', async () => {
  const state = emptyState();
  const summaries = [garminSummary('9001', fx.running, { typeKey: 'running', startMs: fx.running.start, durationSec: 2400, distanceM: 6000 })];
  const downloads = [];
  const download = async (id) => { downloads.push(id); return fakeDownload({ 9001: 'running' })(id); };
  let saves = 0;
  const first = await syncGarminActivities(state, summaries, {
    now: 1000, downloadActivity: download, saveState: async () => { saves += 1; },
  });
  assert.equal(first.imported, 1);
  assert.equal(first.errors, 0);
  assert.equal(downloads.length, 1);
  assert.ok(saves >= 1, 'state is persisted after the batched import and final metadata');
  const recordings = Object.values(state.activityRecordings);
  assert.equal(recordings.length, 1);
  assert.equal(recordings[0].provider.provider, 'garmin');
  assert.equal(recordings[0].provider.activityId, '9001');
  assert.equal(recordings[0].provider.sourceDeleted, false);
  assert.equal(state.garmin.activities['9001'].state, 'synced');
  assert.equal(state.garmin.activities['9001'].recordingId, recordings[0].id);
  const rows = buildActivityHistory(state);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].kind, 'run');
  assert.equal(rows[0].origin, 'imported');

  // Re-sync same provider summary: no second download, no duplicate row.
  const second = await syncGarminActivities(state, summaries, {
    now: 2000, downloadActivity: download, saveState: async () => {},
  });
  assert.equal(second.linked, 1);
  assert.equal(second.imported, 0);
  assert.equal(downloads.length, 1);
  assert.equal(Object.values(state.activityRecordings).length, 1);
  assert.equal(buildActivityHistory(state).length, 1);
});

test('Garmin strength recording attaches to an existing OpenHybrid workout without touching logged sets', async () => {
  const fixture = fx.strengthSets;
  const localDate = dateKey(new Date(fixture.start));
  const day = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][new Date(`${localDate}T12:00:00Z`).getUTCDay()];
  const sets = [{ w: '100', r: '5', c: true }, { w: '100', r: '5', c: true }];
  const state = emptyState({
    '1': {
      activationId: 'act_1', dates: { [day]: localDate },
      lifts: { [day]: { 'Back Squat': structuredClone(sets) } },
      gymStats: { [day]: { startTs: fixture.start, time: '20:00' } },
      sessionStatus: { [day]: 'finished' }, sessionId: 's1', source: 'program',
    },
  });
  const before = JSON.stringify(state.weeks['1'].lifts[day]);
  const summaries = [garminSummary('9002', fixture, {
    typeKey: 'strength_training', startMs: fixture.start, durationSec: 1200, distanceM: 0, activityName: 'Strength',
  })];
  const result = await syncGarminActivities(state, summaries, {
    now: 1000, downloadActivity: fakeDownload({ 9002: 'strengthSets' }), saveState: async () => {},
  });
  assert.equal(result.enriched, 1, `summary ${JSON.stringify(result)}`);
  assert.equal(result.imported, 0);
  assert.equal(JSON.stringify(state.weeks['1'].lifts[day]), before, 'logged sets are byte-identical');
  const attachedId = state.weeks['1'].attachedRecordingId;
  assert.ok(attachedId);
  const rec = getRecording(state, attachedId);
  assert.equal(rec.attachmentKind, 'supplementary');
  assert.equal(rec.linkedActivityId, 'strength:s1');
  assert.equal(rec.provider.activityId, '9002');
  assert.equal(state.activityRecordings['fit_' + '0'.repeat(8)], undefined);
  const rows = buildActivityHistory(state);
  assert.equal(rows.length, 1, 'enriched strength workout never adds a second History row');
  assert.equal(rows[0].kind, 'strength');
  assert.equal(state.garmin.activities['9002'].state, 'synced');
  assert.equal(state.garmin.activities['9002'].recordingId, attachedId);
});

test('unmatched strength recording is external only and never fabricates sets or exercises', async () => {
  const state = emptyState();
  const fixture = fx.strengthSets;
  const summaries = [garminSummary('9003', fixture, {
    typeKey: 'strength_training', startMs: fixture.start, durationSec: 1200, distanceM: 0, activityName: 'Evening Strength',
  })];
  const result = await syncGarminActivities(state, summaries, {
    now: 1000, downloadActivity: fakeDownload({ 9003: 'strengthSets' }), saveState: async () => {},
  });
  assert.equal(result.imported, 1);
  const rows = buildActivityHistory(state);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].kind, 'strength');
  const week = Object.values(state.weeks).find((entry) => entry.recordingId);
  const day = Object.keys(week.lifts)[0];
  assert.deepEqual(week.lifts[day], {}, 'no exercise names invented from Garmin category codes');
});

test('ambiguous matching requires review; ignore and restore preserve history and never auto-link', async () => {
  const fixture = fx.strengthSets;
  const localDate = dateKey(new Date(fixture.start));
  const day = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][new Date(`${localDate}T12:00:00Z`).getUTCDay()];
  const state = emptyState({
    '1': {
      activationId: 'act_1', dates: { [day]: localDate },
      lifts: { [day]: { 'Back Squat': [{ w: '100', r: '5', c: true }] } },
      gymStats: { [day]: { time: '20:00' } }, sessionStatus: { [day]: 'finished' }, sessionId: 's1', source: 'program',
    },
    '2': {
      activationId: 'act_1', dates: { [day]: localDate },
      lifts: { [day]: { 'Bench Press': [{ w: '80', r: '5', c: true }] } },
      gymStats: { [day]: { time: '20:00' } }, sessionStatus: { [day]: 'finished' }, sessionId: 's2', source: 'program',
    },
  });
  const summaries = [garminSummary('9004', fixture, { typeKey: 'strength_training', startMs: fixture.start, durationSec: 1200, distanceM: 0 })];
  const result = await syncGarminActivities(state, summaries, {
    now: 1000, downloadActivity: fakeDownload({ 9004: 'strengthSets' }), saveState: async () => {},
  });
  assert.equal(result.review, 1);
  assert.equal(state.garmin.activities['9004'].state, 'needs-review');
  assert.equal(state.weeks['1'].attachedRecordingId, undefined);
  assert.equal(state.weeks['2'].attachedRecordingId, undefined);
  assert.equal(Object.values(state.activityRecordings).length, 0);
  assert.equal(setGarminActivityState(state, '9004', 'ignore').state, 'ignored');
  assert.equal(setGarminActivityState(state, '9004', 'ignore').ok, true);
  // Ignored activities are skipped on re-sync without downloading.
  const ignored = await syncGarminActivities(state, summaries, {
    now: 2000, downloadActivity: async () => { throw new Error('should not download ignored'); }, saveState: async () => {},
  });
  assert.equal(ignored.ignored, 1);
  assert.equal(setGarminActivityState(state, '9004', 'restore').state, 'pending');
});

test('source deletion marks provider metadata but never deletes OpenHybrid history; unlink is non-destructive', async () => {
  const state = emptyState();
  const summaries = [garminSummary('9005', fx.running, { typeKey: 'running', startMs: fx.running.start, durationSec: 2400, distanceM: 6000 })];
  await syncGarminActivities(state, summaries, {
    now: 1000, downloadActivity: fakeDownload({ 9005: 'running' }), saveState: async () => {},
  });
  const recordingId = state.garmin.activities['9005'].recordingId;
  const localDate = new Date(fx.running.start).toISOString().slice(0, 10);
  const deleted = await syncGarminActivities(state, [], {
    now: 2000, rangeStart: localDate, rangeEnd: localDate, completeActivityList: true,
    downloadActivity: async () => { throw new Error('none to download'); }, saveState: async () => {},
  });
  assert.equal(deleted.sourceDeleted, 1);
  assert.equal(state.garmin.activities['9005'].sourceDeleted, true);
  assert.equal(state.garmin.activities['9005'].state, 'source-deleted');
  assert.equal(getRecording(state, recordingId).provider.sourceDeleted, true);
  assert.ok(buildActivityHistory(state).length >= 1, 'OpenHybrid keeps the authoritative imported history');
  const unlinked = unlinkGarminRecordingProvider(state, recordingId);
  assert.equal(unlinked.ok, true);
  assert.equal(getRecording(state, recordingId).provider, undefined);
  assert.equal(state.garmin.activities['9005'].state, 'pending');
  assert.ok(buildActivityHistory(state).length >= 1);
});

test('Garmin provider metadata survives backup sanitizer and rejects fabricated ids', () => {
  const state = emptyState();
  state.activityRecordings.fit_abcdef12 = {
    id: 'fit_abcdef12', activityType: 'running', startTs: 1000, localDate: '2026-12-20', durationSec: 100,
    provider: { provider: 'garmin', activityId: '12345', sourceDeleted: false, lastSeenAt: 99, activityTypeKey: 'running' },
  };
  const out = sanitizeImportedStateDetailed(state).state;
  assert.equal(out.activityRecordings.fit_abcdef12.provider.activityId, '12345');
  const bad = sanitizeImportedStateDetailed({
    activityRecordings: {
      fit_abcdef12: {
        id: 'fit_abcdef12', activityType: 'running', startTs: 1000, localDate: '2026-12-20', durationSec: 100,
        provider: { provider: 'garmin', activityId: '../evil', token: 'leak' },
      },
    },
    garmin: { apiKey: 'leak', activities: { '1': { id: '1', state: 'synced' } } },
  }).state;
  assert.equal(bad.activityRecordings.fit_abcdef12.provider, undefined);
  assert.equal(JSON.stringify(bad).includes('leak'), false);
  assert.equal(bad.garmin.activities['1'].state, 'synced');
});
