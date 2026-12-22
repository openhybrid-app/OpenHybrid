// =============================================================================
// V0 — ATOMIC ROUTE REPLACEMENT (tests/v0_route_replace.test.js)
//
// Replace must clear/replace only the route stores in ONE transaction, keep the
// migration meta row, never touch progress-photo blobs, and abort back to the
// previous routes on failure. These are the storage guarantees the JSON Replace
// UI relies on.
// =============================================================================
import 'fake-indexeddb/auto';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  DB_VERSION,
  MIGRATION_META_KEY,
  saveMapToDB,
  getMapFromDB,
  getAllRoutes,
  getAllRouteRecords,
  getRoutePreservationSnapshot,
  putRouteRecords,
  replaceRouteRecords,
  replaceRoutes,
  putPhotoBlob,
  getPhotoBlob,
} from '../js/db.js';

const DB_NAME = 'HybridTrainingDB';
const LEGACY_STORE = 'runMaps';
const ROUTES_STORE = 'routes';

function delDb() {
  return new Promise((resolve) => {
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = () => resolve();
    req.onerror = () => resolve();
    req.onblocked = () => resolve();
  });
}

function rawOpen() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function seedLegacyMap(entries) {
  await getAllRoutes(); // ensure the v3 stores exist
  const db = await rawOpen();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(LEGACY_STORE, 'readwrite');
    const store = tx.objectStore(LEGACY_STORE);
    for (const [key, value] of Object.entries(entries)) store.put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

async function readLegacyMap() {
  const db = await rawOpen();
  const out = await new Promise((resolve, reject) => {
    const tx = db.transaction(LEGACY_STORE, 'readonly');
    const req = tx.objectStore(LEGACY_STORE).getAllKeys();
    const values = tx.objectStore(LEGACY_STORE).getAll();
    tx.oncomplete = () => {
      const record = {};
      req.result.forEach((key, index) => { record[String(key)] = values.result[index]; });
      resolve(record);
    };
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  return out;
}

async function readMigrationMeta() {
  const db = await rawOpen();
  const value = await new Promise((resolve, reject) => {
    const tx = db.transaction(ROUTES_STORE, 'readonly');
    const req = tx.objectStore(ROUTES_STORE).get(MIGRATION_META_KEY);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
  db.close();
  return value;
}

const photoBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 9, 8, 7, 6]);
const photoBlob = () => new Blob([photoBytes], { type: 'image/jpeg' });

async function expectPhotoIntact(id) {
  const blob = await getPhotoBlob(id);
  assert.ok(blob, 'the progress-photo blob survives a route replacement');
  assert.deepEqual([...new Uint8Array(await blob.arrayBuffer())], [...photoBytes]);
}

const record = (sessionId, coordinates, week = '1', day = 'mon') => ({
  id: `route:${sessionId}`,
  sessionId,
  activationId: 'act_new',
  week,
  day,
  startTs: 100,
  coordinates,
});

beforeEach(async () => { await delDb(); });

test('replaceRouteRecords replaces rich and legacy route coverage in one transaction', async () => {
  await saveMapToDB(1, 'mon', [[1, 1], [2, 2]], { activationId: 'act_local', sessionId: 'run_old' });
  await seedLegacyMap({ '2_tue': [[3, 3], [4, 4]] });
  await putPhotoBlob('photo:2026-11-10', photoBlob());
  const meta = await readMigrationMeta();
  assert.ok(meta, 'the migration bookkeeping row exists before the replace');

  const result = await replaceRouteRecords([
    record('run_a', [[10, 10], [11, 11]]),
    record('run_b', [[12, 12], [13, 13]]),
  ]);
  assert.deepEqual(result, { ok: true, written: 2 });

  const records = await getAllRouteRecords();
  assert.deepEqual(records.map((entry) => entry.id).sort(), ['route:run_a', 'route:run_b']);
  assert.deepEqual(await readLegacyMap(), {}, 'obsolete legacy fallback rows are cleared');
  assert.deepEqual(await readMigrationMeta(), meta, 'migration bookkeeping is preserved');
  await expectPhotoIntact('photo:2026-11-10');
});

test('an explicit empty replace is a real zero, not a no-op', async () => {
  await saveMapToDB(1, 'mon', [[1, 1], [2, 2]], { activationId: 'act_local', sessionId: 'run_old' });
  await seedLegacyMap({ '2_tue': [[3, 3], [4, 4]] });
  await putPhotoBlob('photo:2026-11-11', photoBlob());

  const result = await replaceRouteRecords([]);
  assert.deepEqual(result, { ok: true, written: 0 });
  assert.deepEqual(await getAllRouteRecords(), []);
  assert.deepEqual(await readLegacyMap(), {});
  assert.ok(await readMigrationMeta(), 'the migration row survives an explicit zero');
  await expectPhotoIntact('photo:2026-11-11');
});

test('a verified v2 map writes deterministic, idempotent route records', async () => {
  const first = await replaceRoutes({ '3_wed': [[5, 5], [6, 6]] });
  assert.deepEqual(first, { ok: true, written: 1 });
  assert.deepEqual(await getMapFromDB(3, 'wed'), [[5, 5], [6, 6]]);
  const again = await replaceRoutes({ '3_wed': [[5, 5], [6, 6]] });
  assert.deepEqual(again, { ok: true, written: 1 });
  const records = await getAllRouteRecords();
  assert.equal(records.length, 1, 'replacing the same map is idempotent');
  assert.equal(records[0].id, 'imp:3:wed');
});

test('a route transaction failure rolls back to the previous routes and keeps photos', async () => {
  await saveMapToDB(1, 'mon', [[7, 7], [8, 8]], { activationId: 'act_local', sessionId: 'run_old' });
  await putPhotoBlob('photo:2026-11-12', photoBlob());

  const originalPut = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function put(value, key) {
    if (value && value.id === 'route:force-fail') throw new Error('quota');
    return originalPut.call(this, value, key);
  };
  try {
    const result = await replaceRouteRecords([
      record('run_new', [[9, 9], [10, 10]]),
      record('force-fail', [[11, 11], [12, 12]]),
    ]);
    assert.deepEqual(result, { ok: false, written: 0 });
  } finally {
    IDBObjectStore.prototype.put = originalPut;
  }

  assert.deepEqual(await getMapFromDB(1, 'mon', { activationId: 'act_local', sessionId: 'run_old' }), [[7, 7], [8, 8]]);
  assert.deepEqual((await getAllRouteRecords()).map((entry) => entry.id), ['route:run_old']);
  await expectPhotoIntact('photo:2026-11-12');
});

test('the preservation snapshot reads rich records and raw legacy keys together', async () => {
  await saveMapToDB(1, 'mon', [[1, 1], [2, 2]], { activationId: 'act_local', sessionId: 'run_local' });
  await seedLegacyMap({ '2_tue': [[3, 3], [4, 4]] });
  const snapshot = await getRoutePreservationSnapshot();
  assert.deepEqual(snapshot.records.map((entry) => entry.id), ['route:run_local']);
  assert.deepEqual(snapshot.legacyKeys, ['2_tue']);
});

test('an imported route cannot overwrite the migration bookkeeping row', async () => {
  await getAllRoutes();
  const meta = await readMigrationMeta();
  assert.ok(meta);
  const written = await putRouteRecords([
    { id: MIGRATION_META_KEY, week: '1', day: 'mon', coordinates: [[1, 1], [2, 2]] },
  ]);
  assert.equal(written, 0);
  assert.deepEqual(await readMigrationMeta(), meta);
});

test('route mutations are serialised so a replace cannot be clobbered by a concurrent save', async () => {
  const save = saveMapToDB(4, 'mon', [[1, 1], [2, 2]], { activationId: 'act_local', sessionId: 'run_save' });
  const replace = replaceRouteRecords([record('run_new', [[20, 20], [21, 21]], '4', 'mon')]);
  await Promise.all([save, replace]);

  const records = await getAllRouteRecords();
  assert.deepEqual(records.map((entry) => entry.id), ['route:run_new']);
  assert.deepEqual(await getMapFromDB(4, 'mon', { activationId: 'act_new', sessionId: 'run_new' }), [[20, 20], [21, 21]]);
});
