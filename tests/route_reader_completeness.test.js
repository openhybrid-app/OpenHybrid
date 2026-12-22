// =============================================================================
// ROUTE READER COMPLETENESS
//
// Exercises the actual fake-IndexedDB reader, not an injected getRoutes stub.
// The reader must distinguish unavailable storage from a successful empty read,
// pass malformed rows through to validation, account for raw legacy fallback
// rows, and resolve only after the read transaction completes.
// =============================================================================
import 'fake-indexeddb/auto';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  DB_VERSION,
  getAllRouteRecords,
  getRoutePreservationSnapshot,
  MIGRATION_META_KEY,
} from '../js/db.js';
import { buildCompleteBackup } from '../js/portability/auto-backup.js';

const DB_NAME = 'HybridTrainingDB';
const ROUTES_STORE = 'routes';
const LEGACY_STORE = 'runMaps';
const state = () => ({ currentWeek: '1', weeks: {} });
const validRecord = (id = 'route:run_one', sessionId = 'run_one') => ({
  id,
  sessionId,
  activationId: 'act_one',
  week: '1',
  day: 'mon',
  startTs: 100,
  updatedTs: 101,
  coordinates: [[1, 1], [2, 2]],
});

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
    req.onupgradeneeded = (event) => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains(LEGACY_STORE)) db.createObjectStore(LEGACY_STORE);
      if (!db.objectStoreNames.contains(ROUTES_STORE)) {
        const store = db.createObjectStore(ROUTES_STORE, { keyPath: 'id' });
        store.createIndex('by_slot', 'slotKey', { unique: false });
      }
      if (!db.objectStoreNames.contains('photos')) db.createObjectStore('photos');
      if (!db.objectStoreNames.contains('activityStreams')) db.createObjectStore('activityStreams', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('backupStaging')) db.createObjectStore('backupStaging', { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function putRaw(store, key, value) {
  const db = await rawOpen();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    const target = tx.objectStore(store);
    if (key === undefined) target.put(value);
    else target.put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

beforeEach(async () => { await delDb(); });

test('an unavailable IndexedDB is a failed read, never a successful empty read', async () => {
  const original = globalThis.indexedDB;
  globalThis.indexedDB = undefined;
  try {
    await assert.rejects(getAllRouteRecords(), /IndexedDB is unavailable/);
    await assert.rejects(getRoutePreservationSnapshot(), /IndexedDB is unavailable/);
  } finally {
    globalThis.indexedDB = original;
  }
});

test('malformed rows are passed through and a complete backup refuses them', async () => {
  await putRaw(ROUTES_STORE, undefined, validRecord());
  await putRaw(ROUTES_STORE, undefined, { id: 'route:bad', week: '1', day: 'tue' });
  await putRaw(ROUTES_STORE, undefined, { id: MIGRATION_META_KEY, migrated: 1, at: 1 });

  const records = await getAllRouteRecords();
  assert.deepEqual(records.map((record) => record.id).sort(), ['route:bad', 'route:run_one']);
  assert.ok(!records.some((record) => record.id === MIGRATION_META_KEY), 'the legitimate meta row is skipped');

  await assert.rejects(
    buildCompleteBackup(state(), { getRoutes: getAllRouteRecords }),
    /did not preserve every route/,
  );
});

test('unrepresented raw legacy rows are synthesized, not omitted', async () => {
  await putRaw(LEGACY_STORE, '1_mon', [[3, 3], [4, 4]]);

  const records = await getAllRouteRecords();
  const legacy = records.find((record) => record.legacyKey === '1_mon');
  assert.ok(legacy, 'the raw legacy route is represented');
  assert.deepEqual(legacy.coordinates, [[3, 3], [4, 4]]);
  assert.equal(legacy.activationId, 'legacy');

  const complete = await buildCompleteBackup(state(), { getRoutes: getAllRouteRecords });
  const parsed = JSON.parse(complete.content);
  assert.equal(parsed.routeCoverage.complete, true);
  assert.equal(parsed.routeCoverage.count, 1);
  assert.equal(parsed.routeRecords[0].legacyKey, '1_mon');
});

test('a represented legacy row is not duplicated', async () => {
  await putRaw(LEGACY_STORE, '1_mon', [[3, 3], [4, 4]]);
  await putRaw(ROUTES_STORE, undefined, {
    ...validRecord('route:legacy', ''),
    sessionId: null,
    activationId: 'legacy',
    legacyKey: '1_mon',
    coordinates: [[3, 3], [4, 4]],
  });

  const records = await getAllRouteRecords();
  assert.equal(records.filter((record) => record.legacyKey === '1_mon').length, 1);
});

test('malformed raw legacy rows are passed to validation and refuse a backup', async () => {
  await putRaw(LEGACY_STORE, '1_mon', 'not-a-route');

  const records = await getAllRouteRecords();
  assert.equal(records.length, 1);
  assert.equal(records[0].legacyKey, '1_mon');

  await assert.rejects(
    buildCompleteBackup(state(), { getRoutes: getAllRouteRecords }),
    /did not preserve every route/,
  );
});

test('a successful read resolves only after the transaction completes', async () => {
  await putRaw(ROUTES_STORE, undefined, validRecord());
  const realTransaction = IDBDatabase.prototype.transaction;
  let resolved = false;

  IDBDatabase.prototype.transaction = function transaction(...args) {
    const tx = realTransaction.apply(this, args);
    return new Proxy(tx, {
      get(target, prop) {
        const value = target[prop];
        return typeof value === 'function' ? value.bind(target) : value;
      },
      set(target, prop, value) {
        if (prop === 'oncomplete') {
          target[prop] = (event) => setTimeout(() => value(event), 30);
          return true;
        }
        target[prop] = value;
        return true;
      },
    });
  };

  try {
    const promise = getAllRouteRecords().then((records) => {
      resolved = true;
      return records;
    });
    await new Promise((resolve) => setTimeout(resolve, 5));
    assert.equal(resolved, false, 'the cursor must not resolve before tx.oncomplete');
    const records = await promise;
    assert.equal(records.length, 1);
  } finally {
    IDBDatabase.prototype.transaction = realTransaction;
  }
});
