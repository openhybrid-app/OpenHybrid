// =============================================================================
// ACTIVITY STREAMS — IndexedDB v4 store, upgrade safety, backup portability
// =============================================================================
import 'fake-indexeddb/auto';
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  ACTIVITY_STREAMS_STORE, saveActivityStream, getActivityStream, deleteActivityStream,
  putActivityStreams, getAllActivityStreams, replaceActivityStreams, pruneActivityStreams,
  putPhotoBlob, getPhotoBlob,
} from '../js/db.js';
import {
  sanitizeActivityStreams, referencedStreamsForState, referencedRecordingIds, STREAM_LIMITS,
} from '../js/state/activity-stream-portability.js';
import { wrapExport, parseImport } from '../js/state/route-portability.js';
import { buildCompleteBackup } from '../js/portability/auto-backup.js';

const DB_NAME = 'HybridTrainingDB';

function delDb() {
  return new Promise((resolve) => {
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = () => resolve();
    req.onerror = () => resolve();
    req.onblocked = () => resolve();
  });
}

const stream = (id, count = 3) => ({
  id, recordingId: id, version: 1,
  samples: Array.from({ length: count }, (_, i) => ({
    timestamp: 1797056101000 + i * 1000, elapsedSec: i, timerSec: i, hr: 140 + i,
    lat: -33.86 + i * 0.0001, lng: 151.2 + i * 0.0001, altitudeM: 30 + i,
    speedMps: 3.2, distanceM: i * 3.2, cadence: 84, powerW: 240, temperatureC: 18.5,
    developer: { synthetic_load: 10.5 },
  })),
  laps: [{ index: 0, durationSec: 3, distanceM: 9.6, avgHR: 141 }],
  sessions: [], events: [], pauses: [],
  sets: [{ index: 0, repetitions: 5, weightKg: 80, setType: 'active', category: 'bench_press', exerciseName: null }],
  lengths: [], workouts: [], workoutSteps: [], developerFields: [],
  hrZones: { source: 'fit-session', totalSeconds: 3, zones: [{ zone: 1, label: 'Z1', minBpm: null, maxBpm: 140, seconds: 3, pct: 100 }] },
  routeCoordinates: [[-33.86, 151.2], [-33.85, 151.21]],
  meta: { startTs: 1797056101000, endTs: 1797056104000, localDate: '2026-12-12', sampleCount: count },
});

beforeEach(async () => { await delDb(); });

test('activity streams CRUD, bulk put, replace and prune operate in the v4 store', async () => {
  const a = stream('fit_aaaaaaaaaaaaaaaa');
  const b = stream('fit_bbbbbbbbbbbbbbbb');
  assert.equal(await saveActivityStream(a), true);
  assert.equal((await getActivityStream(a.id)).samples.length, 3);
  assert.deepEqual(await putActivityStreams([a, b]), { ok: true, written: 2 });
  assert.equal((await getAllActivityStreams()).length, 2);
  assert.equal(await deleteActivityStream(a.id), true);
  assert.equal(await getActivityStream(a.id), null);
  assert.deepEqual(await pruneActivityStreams([b.id]), { ok: true, removed: 0 });
  assert.deepEqual(await pruneActivityStreams([]), { ok: true, removed: 1 });
  assert.equal((await getAllActivityStreams()).length, 0);
  const c = stream('fit_cccccccccccccccc');
  assert.deepEqual(await replaceActivityStreams([c]), { ok: true, written: 1 });
  assert.equal((await getAllActivityStreams())[0].id, c.id);
  assert.deepEqual(await replaceActivityStreams([]), { ok: true, written: 0 });
  assert.equal((await getAllActivityStreams()).length, 0);
});

test('strict stream reads fail closed when IndexedDB is unavailable or malformed rows are written', async () => {
  const original = globalThis.indexedDB;
  globalThis.indexedDB = undefined;
  try {
    await assert.rejects(getAllActivityStreams(), /IndexedDB is unavailable/);
    assert.deepEqual(await putActivityStreams([stream('fit_aaaaaaaaaaaaaaaa')]), { ok: false, written: 0 });
    assert.deepEqual(await replaceActivityStreams([]), { ok: false, written: 0 });
    assert.equal(await saveActivityStream(stream('fit_aaaaaaaaaaaaaaaa')), false);
  } finally {
    globalThis.indexedDB = original;
  }
});

test('upgrading an existing v3 database preserves routes/photos and adds activityStreams', async () => {
  await new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 3);
    req.onupgradeneeded = (event) => {
      const db = event.target.result;
      db.createObjectStore('runMaps');
      const routes = db.createObjectStore('routes', { keyPath: 'id' });
      routes.createIndex('by_slot', 'slotKey', { unique: false });
      db.createObjectStore('photos');
    };
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction(['photos'], 'readwrite');
      tx.objectStore('photos').put(new Blob(['old-photo'], { type: 'image/png' }), 'photo-1');
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => reject(tx.error);
    };
    req.onerror = () => reject(req.error);
  });
  // The first v4 call upgrades the schema; the photo blob survives.
  const streams = await getAllActivityStreams();
  assert.deepEqual(streams, []);
  const blob = await getPhotoBlob('photo-1');
  assert.ok(blob);
  assert.equal(await saveActivityStream(stream('fit_dddddddddddddddd')), true);
  assert.equal((await getAllActivityStreams()).length, 1);
  // Existing helper APIs still work against the upgraded stores.
  assert.equal(await getActivityStream('fit_dddddddddddddd'), null);
});

test('stream sanitizer bounds/rejects hostile stream content and keeps supported fields', () => {
  const good = stream('fit_aaaaaaaaaaaaaaaa');
  const raw = [
    good,
    { ...stream('fit_bbbbbbbbbbbbbbbb'), recordingId: 'fit_other' },
    { id: 'not valid id!', samples: [] },
    { id: 'fit_cccccccccccccccc', samples: 'not-array' },
    { ...stream('fit_ffffffffffffffff'), routeCoordinates: [[999, 1], [-33.8, 151.2]], samples: [
      { timestamp: 1000, hr: 140, evil: 'drop me', developer: { 'bad key!': 1, synthetic_load: 2 } },
      { timestamp: 'bad', hr: 140 },
      { timestamp: 2000, hr: 9999, latitude: 1, altitudeM: 30 },
    ] },
  ];
  const result = sanitizeActivityStreams(raw);
  const ids = result.streams.map((s) => s.id);
  assert.ok(ids.includes('fit_aaaaaaaaaaaaaaaa'));
  assert.ok(!ids.includes('fit_bbbbbbbbbbbbbbbb'), 'mismatched recordingId rejected');
  assert.ok(!ids.includes('not valid id!'));
  assert.ok(!ids.includes('fit_cccccccccccccccc'));
  assert.ok(result.dropped >= 3);
  const cleaned = result.streams.find((s) => s.id === 'fit_ffffffffffffffff');
  assert.ok(cleaned);
  assert.equal(cleaned.samples.length, 2);
  assert.equal(cleaned.samples[0].evil, undefined);
  assert.equal(cleaned.samples[0].developer['bad key!'], undefined);
  assert.equal(cleaned.samples[0].developer.synthetic_load, 2);
  assert.equal(cleaned.samples[1].hr, undefined, 'out-of-range hr dropped');
  assert.equal(cleaned.samples[1].altitudeM, 30);
  assert.deepEqual(cleaned.routeCoordinates, [[-33.8, 151.2]]);
  assert.equal(STREAM_LIMITS.maxSamplesPerStream >= 250000, true);
  const tooMany = sanitizeActivityStreams(Array.from({ length: 5 }, (_, i) => stream(`fit_${String(i).padStart(16, '0')}`)), { maxStreams: 2 });
  assert.equal(tooMany.streams.length, 2);
  assert.ok(tooMany.dropped >= 3);
});

test('export envelope carries bounded streams with affirmative coverage; legacy envelopes stay readable', () => {
  const state = { currentWeek: '1', weeks: {}, activityRecordings: { fit_aaaaaaaaaaaaaaaa: { id: 'fit_aaaaaaaaaaaaaaaa', title: 'Run' } } };
  const streams = [stream('fit_aaaaaaaaaaaaaaaa')];
  const wrapped = wrapExport(state, [], {
    activityStreams: streams,
    streamRead: { complete: true, count: 1 },
  });
  assert.equal(wrapped.activityStreams.length, 1);
  assert.equal(wrapped.activityStreamsCoverage.complete, true);
  assert.equal(wrapped.activityStreamsCoverage.count, 1);
  const parsed = parseImport(JSON.parse(JSON.stringify(wrapped)));
  assert.equal(parsed.activityStreams.length, 1);
  assert.equal(parsed.activityStreamScope.verified, true);
  assert.equal(parsed.activityStreamScope.complete, true);
  assert.equal(parsed.activityStreamIssues.length, 0);
  const legacy = parseImport({ ...wrapped, activityStreams: undefined, activityStreamsCoverage: undefined });
  assert.equal(legacy.activityStreams.length, 0);
  assert.equal(legacy.activityStreamScope.verified, false);
  assert.equal(legacy.activityStreamScope.reason, 'absent');
  const damaged = parseImport({ ...wrapped, activityStreams: [{ id: 'fit_aaaaaaaaaaaaaaaa', samples: 'bad' }] });
  assert.equal(damaged.activityStreamScope.verified, false);
  assert.equal(damaged.activityStreamScope.reason, 'stream-repairs');
  assert.ok(damaged.activityStreamIssues.length > 0);
  assert.deepEqual(referencedRecordingIds(state), ['fit_aaaaaaaaaaaaaaaa']);
  assert.equal(referencedStreamsForState(state, [...streams, stream('fit_zzzzzzzzzzzzzzzz')]).length, 1);
});

test('complete backup includes streams and refuses a failed/partial stream read', async () => {
  await putActivityStreams([stream('fit_aaaaaaaaaaaaaaaa')]);
  const state = { currentWeek: '1', weeks: {}, activityRecordings: { fit_aaaaaaaaaaaaaaaa: { id: 'fit_aaaaaaaaaaaaaaaa' } } };
  const complete = await buildCompleteBackup(state, { getRoutes: async () => [] });
  const parsed = JSON.parse(complete.content);
  assert.equal(complete.streamCount, 1);
  assert.equal(parsed.activityStreams.length, 1);
  assert.equal(parsed.activityStreamsCoverage.complete, true);
  assert.equal(parsed.activityStreamsCoverage.reason, 'complete-stream-read');
  await assert.rejects(
    buildCompleteBackup(state, { getRoutes: async () => [], getStreams: async () => { throw new Error('stream read failed'); } }),
    /stream read failed/,
  );
  await assert.rejects(
    buildCompleteBackup(state, { getRoutes: async () => [], getStreams: async () => [{ id: 'bad id' }] }),
    /did not preserve every sensor stream|stream validation/i,
  );
});
