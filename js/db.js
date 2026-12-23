// =============================================================================
// ROUTE STORAGE (js/db.js)
//
// GPS routes live in IndexedDB. v2 introduces stable, activation-aware records
// (see js/state/route-identity.js) so a route can no longer collide on the weak
// "week_day" coordinate:
//
//   • Store `routes` (keyPath `id`) holds rich records; index `by_slot` looks a
//     route up by (activation, week, day) without cross-activation collision.
//   • Legacy store `runMaps` (keyed "week_day") is RETAINED read-only — the v1→v2
//     upgrade copies its entries into `routes` (tagged activation `legacy`) but
//     never deletes them, so a failed/partial migration loses nothing and the
//     data is recoverable.
//
// Backward compatibility: routes written BEFORE the migration keep their prior
// (week, day) lookup semantics via the legacy fallback until overwritten; every
// route written after the migration is activation-isolated.
// =============================================================================
import {
  makeRouteRecord, legacyRecordsFromMap, slotKey, parseLegacyKey, MIGRATION_META_KEY,
} from './state/route-identity.js';
import { demoDatabaseName } from './demo/isolation.js';

export { MIGRATION_META_KEY };

const DB_NAME = demoDatabaseName('HybridTrainingDB');
export const DB_VERSION = 5;
const STORE_NAME = 'runMaps';   // legacy v1 store — retained
const ROUTES_STORE = 'routes';  // v2 rich-record store
const SLOT_INDEX = 'by_slot';
// v3: progress-photo blobs. Blobs never enter appState/localStorage; state holds
// metadata only (AGENTS.md), and deleting a record deletes its blob.
export const PHOTOS_STORE = 'photos';
// v4: FIT sensor streams/time-series live in IndexedDB, keyed by recording id.
// Only summaries and links enter appState/localStorage.
export const ACTIVITY_STREAMS_STORE = 'activityStreams';
// v5: dispose-only staging for bounded streaming restores/imports. Streams are
// validated batch-by-batch here, then promoted to activityStreams in one
// transaction so a failed restore never leaves a half-written live store.
export const BACKUP_STAGING_STORE = 'backupStaging';

// Route mutations are serialised. A Replace is a read/delete/write decision and
// must not interleave with a GPS save that started against the old data; the
// queue makes the order deterministic instead of relying on transaction timing.
let _routeMutationQueue = Promise.resolve();
function enqueueRouteMutation(task) {
  const run = _routeMutationQueue.then(task, task);
  _routeMutationQueue = run.then(() => undefined, () => undefined);
  return run;
}

/** Legacy v2 route-map rows become one deterministic, idempotent rich record. */
function importedLegacyRecords(routes) {
  return legacyRecordsFromMap(routes).map((r) => {
    const parsed = parseLegacyKey(r.legacyKey || '') || { week: r.week, day: r.day };
    return { ...r, id: `imp:${parsed.week}:${parsed.day}` };
  });
}

// Delete the entire IndexedDB database holding GPS route coordinates. Used by
// account/data deletion — routes are sensitive location data and must not
// survive a "delete everything" action. Resolves true on success, false if
// IndexedDB is unavailable or the delete is blocked/errors (caller decides how
// to report). Never rejects, so a deletion flow can't hang on it.
export function clearRouteDatabase() {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined' || !indexedDB?.deleteDatabase) { resolve(false); return; }
    let settled = false;
    const done = (ok) => { if (!settled) { settled = true; resolve(ok); } };
    try {
      const req = indexedDB.deleteDatabase(DB_NAME);
      req.onsuccess = () => done(true);
      req.onerror = () => done(false);
      // If another tab holds the DB open the delete is deferred ("blocked");
      // don't wait forever — report false so the caller can surface a partial.
      req.onblocked = () => done(false);
    } catch {
      done(false);
    }
  });
}

// Migrate legacy v1 "week_day" rows into the v2 `routes` store inside the upgrade
// transaction. Non-destructive: legacy rows are copied, never deleted. Records a
// meta row so a later read can confirm the migration ran. Runs synchronously off
// a cursor within the versionchange transaction.
function migrateV1toV2(upgradeTx) {
  let routes;
  try { routes = upgradeTx.objectStore(ROUTES_STORE); } catch { return; }
  if (!upgradeTx.db.objectStoreNames.contains(STORE_NAME)) {
    routes.put({ id: MIGRATION_META_KEY, migrated: 0, at: Date.now() });
    return;
  }
  const legacy = upgradeTx.objectStore(STORE_NAME);
  let migrated = 0;
  const cursorReq = legacy.openCursor();
  cursorReq.onsuccess = (e) => {
    const cursor = e.target.result;
    if (cursor) {
      const coords = cursor.value;
      if (Array.isArray(coords) && coords.length > 0) {
        const parsed = parseLegacyKey(String(cursor.key));
        const rec = makeRouteRecord({
          activationId: 'legacy',
          week: parsed ? parsed.week : String(cursor.key),
          day: parsed ? parsed.day : '',
          coordinates: coords,
          legacyKey: String(cursor.key),
        });
        routes.put(rec);
        migrated++;
      }
      cursor.continue();
    } else {
      routes.put({ id: MIGRATION_META_KEY, migrated, at: Date.now() });
    }
  };
}

function openDB() {
  return new Promise((resolve, reject) => {
    let req;
    try { req = indexedDB.open(DB_NAME, DB_VERSION); }
    catch (err) { reject(err); return; }

    let settled = false;
    req.onerror = (e) => {
      if (settled) return;
      settled = true;
      reject(e.target.error || new Error('IndexedDB open failed'));
    };
    // Another open connection at the old version is preventing the upgrade.
    // Reject with a recognisable error so the caller can surface it instead of
    // hanging forever.
    req.onblocked = () => {
      if (settled) return;
      settled = true;
      reject(new Error('IndexedDB upgrade blocked by another open connection'));
    };
    req.onsuccess = (e) => {
      const db = e.target.result;
      // If a future version wants to upgrade, close so we don't block it.
      db.onversionchange = () => { try { db.close(); } catch (_) {} };
      // If we already rejected (e.g. the upgrade was blocked and later cleared),
      // this connection would leak and keep the event loop alive — close it.
      if (settled) { try { db.close(); } catch (_) {} return; }
      settled = true;
      resolve(db);
    };
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      const tx = e.target.transaction;
      // Keep the legacy store so nothing is lost (recovery + fallback reads).
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
      if (!db.objectStoreNames.contains(ROUTES_STORE)) {
        const store = db.createObjectStore(ROUTES_STORE, { keyPath: 'id' });
        store.createIndex(SLOT_INDEX, 'slotKey', { unique: false });
      }
      if (!db.objectStoreNames.contains(PHOTOS_STORE)) {
        db.createObjectStore(PHOTOS_STORE);
      }
      if (!db.objectStoreNames.contains(ACTIVITY_STREAMS_STORE)) {
        db.createObjectStore(ACTIVITY_STREAMS_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(BACKUP_STAGING_STORE)) {
        db.createObjectStore(BACKUP_STAGING_STORE, { keyPath: 'id' });
      }
      if (e.oldVersion < 2) migrateV1toV2(tx);
    };
  });
}

function closeQuietly(db) { try { db.close(); } catch (_) {} }

// Records-for-slot via the by_slot index. Resolves [] on any store/txn issue.
function recordsForSlot(db, activationId, week, day) {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(ROUTES_STORE, 'readonly');
      const idx = tx.objectStore(ROUTES_STORE).index(SLOT_INDEX);
      const req = idx.getAll(slotKey(activationId, String(week), String(day)));
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
      req.onerror = () => resolve([]);
    } catch { resolve([]); }
  });
}

function recordById(db, id) {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(ROUTES_STORE, 'readonly');
      const req = tx.objectStore(ROUTES_STORE).get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    } catch { resolve(null); }
  });
}

function latest(records) {
  let best = null;
  for (const r of records) if (!best || (r.updatedTs || 0) > (best.updatedTs || 0)) best = r;
  return best;
}

// Save (upsert) a route for a slot. Updates the existing record for
// (activation, week, day) in place — keeping its stable id — or creates a new
// one, so re-saving the same session never duplicates while different
// activations get distinct records. Returns the record id (or null on failure).
// ctx: { sessionId, activationId, programId, startTs, localDate, quality }
export function saveMapToDB(week, day, coordinates, ctx = {}) {
  return enqueueRouteMutation(() => saveMapToDBNow(week, day, coordinates, ctx));
}

async function saveMapToDBNow(week, day, coordinates, ctx = {}) {
  if (typeof indexedDB === 'undefined') return null;
  if (!Array.isArray(coordinates) || coordinates.length === 0) return null;
  let db;
  try { db = await openDB(); } catch { return null; }
  const activationId = ctx.activationId || 'legacy';
  const routeId = ctx.sessionId ? `route:${ctx.sessionId}` : null;
  const existing = routeId
    ? await recordById(db, routeId)
    : latest(await recordsForSlot(db, activationId, week, day));
  const rec = makeRouteRecord({
    id: existing ? existing.id : routeId,
    sessionId: ctx.sessionId || (existing && existing.sessionId) || null,
    activationId,
    programId: ctx.programId || (existing && existing.programId) || null,
    week, day,
    coordinates,
    startTs: existing ? existing.startTs : ctx.startTs,
    localDate: ctx.localDate || (existing && existing.localDate) || null,
    quality: ctx.quality || (existing && existing.quality) || null,
  });
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(ROUTES_STORE, 'readwrite');
      tx.objectStore(ROUTES_STORE).put(rec);
      tx.oncomplete = () => { closeQuietly(db); resolve(rec.id); };
      tx.onerror = () => { closeQuietly(db); resolve(null); };
    } catch { closeQuietly(db); resolve(null); }
  });
}

// Read the coordinates for a slot. Prefers the record for ctx.activationId; then
// falls back to a migrated `legacy` record; then to the raw v1 `runMaps` row —
// so pre-migration routes keep working exactly as before until overwritten.
export async function getMapFromDB(week, day, ctx = {}) {
  if (typeof indexedDB === 'undefined') return undefined;
  let db;
  try { db = await openDB(); } catch { return undefined; }

  if (ctx.sessionId) {
    const exact = await recordById(db, `route:${ctx.sessionId}`);
    if (exact) { closeQuietly(db); return exact.coordinates; }
    // A migrated state session may still point at a pre-session route that can
    // only be found by its legacy slot. New session ids must fail exact rather
    // than silently showing a sibling run's route.
    if (!String(ctx.sessionId).startsWith('run_legacy_')) {
      closeQuietly(db);
      return undefined;
    }
  }

  if (ctx.activationId) {
    const rec = latest(await recordsForSlot(db, ctx.activationId, week, day));
    if (rec) { closeQuietly(db); return rec.coordinates; }
  }
  const legacyRec = latest(await recordsForSlot(db, 'legacy', week, day));
  if (legacyRec) { closeQuietly(db); return legacyRec.coordinates; }

  // Raw v1 store fallback (routes present before the migration ran).
  return new Promise((resolve) => {
    const done = (v) => { closeQuietly(db); resolve(v); };
    try {
      if (!db.objectStoreNames.contains(STORE_NAME)) { done(undefined); return; }
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(`${week}_${day}`);
      req.onsuccess = (e) => done(e.target.result);
      req.onerror = () => done(undefined);
    } catch { done(undefined); }
  });
}

// Dump every stored route as { "week_day": [[lat,lng],…] } for export/backup —
// the portable shape route-portability validates. Latest record wins per
// week_day slot. Resolves {} if IndexedDB is unavailable so export never fails.
export async function getAllRoutes() {
  if (typeof indexedDB === 'undefined') return {};
  let db;
  try { db = await openDB(); } catch { return {}; }
  return new Promise((resolve) => {
    /** @type {Record<string, any>} */
    const out = {};
    /** @type {Record<string, number>} */
    const seenTs = {};
    try {
      const tx = db.transaction(ROUTES_STORE, 'readonly');
      const req = tx.objectStore(ROUTES_STORE).openCursor();
      req.onsuccess = (e) => {
        const cursor = e.target.result;
        if (cursor) {
          const r = cursor.value;
          if (r && r.id !== MIGRATION_META_KEY && Array.isArray(r.coordinates) && r.coordinates.length) {
            const k = `${r.week}_${r.day}`;
            if (!(k in seenTs) || (r.updatedTs || 0) >= seenTs[k]) {
              out[k] = r.coordinates;
              seenTs[k] = r.updatedTs || 0;
            }
          }
          cursor.continue();
        } else { closeQuietly(db); resolve(out); }
      };
      req.onerror = () => { closeQuietly(db); resolve(out); };
    } catch { closeQuietly(db); resolve(out); }
  });
}

// Rich portable records preserve every same-day session instead of collapsing
// to the latest `week_day` entry. The legitimate meta migration row is skipped;
// every other record is returned raw so validation can reject/repair it rather
// than this reader silently omitting it. Raw legacy rows with no represented
// legacyKey become synthetic records so fallback coverage is not lost.
//
// A failed, aborted or unavailable read REJECTS, and success resolves only when
// the read transaction has completed: a backup that silently omits routes is not
// a backup, and routes are the one dataset the athlete cannot recreate.
export async function getAllRouteRecords() {
  if (typeof indexedDB === 'undefined') {
    throw new Error('GPS routes could not be read because IndexedDB is unavailable.');
  }
  let db;
  try { db = await openDB(); }
  catch { throw new Error('GPS routes could not be opened for backup.'); }
  return new Promise((resolve, reject) => {
    /** @type {any[]} */
    const out = [];
    /** @type {Array<[string, any]>} */
    const legacyRows = [];
    let settled = false;
    const fail = (error) => {
      if (settled) return;
      settled = true;
      closeQuietly(db);
      reject(error instanceof Error ? error : new Error('GPS routes could not be read for backup.'));
    };
    try {
      const hasLegacy = db.objectStoreNames.contains(STORE_NAME);
      const stores = hasLegacy ? [ROUTES_STORE, STORE_NAME] : [ROUTES_STORE];
      const tx = db.transaction(stores, 'readonly');
      const req = tx.objectStore(ROUTES_STORE).openCursor();
      req.onsuccess = (e) => {
        const cursor = e.target.result;
        if (!cursor) return; // wait for tx.oncomplete
        const record = cursor.value;
        const legitimateMeta = record && typeof record === 'object'
          && record.id === MIGRATION_META_KEY
          && !Object.hasOwn(record, 'coordinates');
        if (!legitimateMeta) out.push(record);
        cursor.continue();
      };
      req.onerror = () => fail(new Error('GPS routes could not be read for backup.'));
      if (hasLegacy) {
        const legacyReq = tx.objectStore(STORE_NAME).openCursor();
        legacyReq.onsuccess = () => {
          const cursor = legacyReq.result;
          if (!cursor) return;
          legacyRows.push([String(cursor.key), cursor.value]);
          cursor.continue();
        };
        legacyReq.onerror = () => fail(new Error('Legacy GPS routes could not be read for backup.'));
      }
      // Resolve only after the transaction is complete. A cursor's last success
      // event is not proof that every queued read committed.
      tx.oncomplete = () => {
        if (settled) return;
        try {
          const represented = new Set(
            out
              .map((record) => (
                record && typeof record === 'object' && typeof record.legacyKey === 'string'
                  ? record.legacyKey
                  : ''
              ))
              .filter(Boolean),
          );
          for (const [key, coordinates] of legacyRows) {
            if (represented.has(key)) continue;
            const parsed = parseLegacyKey(key);
            out.push({
              id: `route:legacy-raw:${key}`,
              activationId: 'legacy',
              week: parsed ? parsed.week : key,
              day: parsed ? parsed.day : '',
              legacyKey: key,
              coordinates,
              updatedTs: Date.now(),
            });
          }
          settled = true;
          closeQuietly(db);
          resolve(out);
        } catch (error) { fail(error); }
      };
      // An aborted transaction may never fire `req.onerror` (quota, version
      // change, evicted connection) — without this the backup hangs forever.
      tx.onabort = () => fail(new Error('The GPS route read was aborted.'));
      tx.onerror = () => fail(new Error('The GPS route read failed.'));
    } catch (error) { fail(error); }
  });
}

// Read the route store and raw legacy keys as one snapshot. Used before a
// Replace that cannot prove GPS coverage, so preserved routes can be checked
// against the imported run attribution. Rejects on any read failure: the caller
// must fail closed rather than assume there is nothing to misattribute.
export async function getRoutePreservationSnapshot() {
  if (typeof indexedDB === 'undefined') {
    throw new Error('GPS routes could not be read because IndexedDB is unavailable.');
  }
  let db;
  try { db = await openDB(); }
  catch { throw new Error('GPS routes could not be read.'); }
  return new Promise((resolve, reject) => {
    let settled = false;
    const fail = (error) => {
      if (settled) return;
      settled = true;
      closeQuietly(db);
      reject(error instanceof Error ? error : new Error('GPS routes could not be read.'));
    };
    try {
      const stores = [ROUTES_STORE];
      const hasLegacy = db.objectStoreNames.contains(STORE_NAME);
      if (hasLegacy) stores.push(STORE_NAME);
      const tx = db.transaction(stores, 'readonly');
      /** @type {any[]} */
      const records = [];
      /** @type {string[]} */
      let legacyKeys = [];
      const routeReq = tx.objectStore(ROUTES_STORE).openCursor();
      routeReq.onsuccess = () => {
        const cursor = routeReq.result;
        if (!cursor) return;
        const record = cursor.value;
        if (record && record.id !== MIGRATION_META_KEY) records.push(record);
        cursor.continue();
      };
      routeReq.onerror = () => fail(new Error('GPS routes could not be read.'));
      if (hasLegacy) {
        const keyReq = tx.objectStore(STORE_NAME).getAllKeys();
        keyReq.onsuccess = () => { legacyKeys = Array.isArray(keyReq.result) ? keyReq.result.map(String) : []; };
        keyReq.onerror = () => fail(new Error('Legacy GPS routes could not be read.'));
      }
      tx.oncomplete = () => {
        if (settled) return;
        settled = true;
        closeQuietly(db);
        resolve({ records, legacyKeys });
      };
      tx.onerror = () => fail(new Error('GPS routes could not be read.'));
      tx.onabort = () => fail(new Error('The GPS route read was aborted.'));
    } catch (error) { fail(error); }
  });
}

// Restore routes from an export ({ "week_day": coords }). Idempotent: re-importing
// the same file upserts the same `imported` slot rather than appending. `coords`
// are already validated by sanitizeRoutes. Returns the number written.
export function putRoutes(routes) {
  return enqueueRouteMutation(() => putRoutesNow(routes));
}

async function putRoutesNow(routes) {
  if (typeof indexedDB === 'undefined' || !routes) return 0;
  const recs = importedLegacyRecords(routes);
  if (recs.length === 0) return 0;
  let db;
  try { db = await openDB(); } catch { return 0; }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(ROUTES_STORE, 'readwrite');
      const store = tx.objectStore(ROUTES_STORE);
      for (const r of recs) store.put(r);
      tx.oncomplete = () => { closeQuietly(db); resolve(recs.length); };
      tx.onerror = () => { closeQuietly(db); resolve(0); };
    } catch { closeQuietly(db); resolve(0); }
  });
}

// Restore already-sanitized rich records. Stable ids make repeated imports
// idempotent, while distinct session ids on one slot remain distinct.
export function putRouteRecords(records) {
  return enqueueRouteMutation(() => putRouteRecordsNow(records));
}

async function putRouteRecordsNow(records) {
  if (typeof indexedDB === 'undefined' || !Array.isArray(records) || records.length === 0) return 0;
  let db;
  try { db = await openDB(); } catch { return 0; }
  const recs = records.map((r) => makeRouteRecord(r)).filter((r) => r.id !== MIGRATION_META_KEY);
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(ROUTES_STORE, 'readwrite');
      const store = tx.objectStore(ROUTES_STORE);
      for (const r of recs) store.put(r);
      tx.oncomplete = () => { closeQuietly(db); resolve(recs.length); };
      tx.onerror = () => { closeQuietly(db); resolve(0); };
    } catch { closeQuietly(db); resolve(0); }
  });
}

// Replace ALL route coverage in one transaction scoped to the route stores.
// Used by a verified JSON Replace: rich records and legacy fallback rows are
// cleared together, the migration bookkeeping row is kept, and an explicit
// empty record list is a real zero rather than a no-op. On any failure the
// transaction aborts and the previous route store remains intact.
export function replaceRouteRecords(records) {
  return enqueueRouteMutation(() => replaceRouteStoreNow(records));
}

export function replaceRoutes(routes) {
  return enqueueRouteMutation(() => replaceRouteStoreNow(importedLegacyRecords(routes)));
}

async function replaceRouteStoreNow(records) {
  if (typeof indexedDB === 'undefined' || !Array.isArray(records)) return { ok: false, written: 0 };
  let recs;
  try { recs = records.map((r) => makeRouteRecord(r)); }
  catch { return { ok: false, written: 0 }; }
  let db;
  try { db = await openDB(); } catch { return { ok: false, written: 0 }; }
  return new Promise((resolve) => {
    let settled = false;
    const done = (result) => {
      if (settled) return;
      settled = true;
      closeQuietly(db);
      resolve(result);
    };
    try {
      const stores = [ROUTES_STORE];
      if (db.objectStoreNames.contains(STORE_NAME)) stores.push(STORE_NAME);
      const tx = db.transaction(stores, 'readwrite');
      const routeStore = tx.objectStore(ROUTES_STORE);
      if (db.objectStoreNames.contains(STORE_NAME)) tx.objectStore(STORE_NAME).clear();
      let written = 0;
      const cursorReq = routeStore.openCursor();
      cursorReq.onsuccess = (event) => {
        try {
          const cursor = event.target.result;
          if (cursor) {
            if (cursor.primaryKey !== MIGRATION_META_KEY) cursor.delete();
            cursor.continue();
            return;
          }
          for (const rec of recs) {
            if (rec.id === MIGRATION_META_KEY) continue;
            routeStore.put(rec);
            written++;
          }
        } catch {
          try { tx.abort(); } catch { done({ ok: false, written: 0 }); }
        }
      };
      tx.oncomplete = () => done({ ok: true, written });
      tx.onerror = () => done({ ok: false, written: 0 });
      tx.onabort = () => done({ ok: false, written: 0 });
    } catch { done({ ok: false, written: 0 }); }
  });
}

// Delete the route(s) for a slot: the ctx.activationId record(s), plus the
// legacy `runMaps` row and any migrated `legacy` record for the same week/day so
// a "clear this day" leaves nothing behind.
export function deleteMapFromDB(week, day, ctx = {}) {
  return enqueueRouteMutation(() => deleteMapFromDBNow(week, day, ctx));
}

async function deleteMapFromDBNow(week, day, ctx = {}) {
  if (typeof indexedDB === 'undefined') return;
  let db;
  try { db = await openDB(); } catch { return; }

  const ids = [];
  if (ctx.sessionId) {
    ids.push(`route:${ctx.sessionId}`);
  } else if (ctx.activationId) {
    for (const r of await recordsForSlot(db, ctx.activationId, week, day)) ids.push(r.id);
  }
  if (!ctx.sessionId) {
    for (const r of await recordsForSlot(db, 'legacy', week, day)) ids.push(r.id);
  }

  await new Promise((resolve) => {
    try {
      const tx = db.transaction(ROUTES_STORE, 'readwrite');
      const store = tx.objectStore(ROUTES_STORE);
      for (const id of ids) store.delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch { resolve(); }
  });
  // Also clear the raw v1 row if the whole slot is being cleared.
  if (ctx.sessionId) { closeQuietly(db); return; }
  await new Promise((resolve) => {
    const done = () => { closeQuietly(db); resolve(); };
    try {
      if (!db.objectStoreNames.contains(STORE_NAME)) { done(); return; }
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(`${week}_${day}`);
      tx.oncomplete = () => done();
      tx.onerror = () => done();
    } catch { done(); }
  });
}

// ---------------------------------------------------------------------------
// PROGRESS PHOTO BLOBS (v3)
//
// Keyed by the photo id (`photo:<YYYY-MM-DD>`), so re-saving the same date
// replaces its blob instead of accumulating orphans. Every call resolves rather
// than rejecting: a photo failure must never break a save or a render.
// ---------------------------------------------------------------------------

/**
 * @param {string} id
 * @param {Blob} blob
 * @returns {Promise<boolean>}
 */
export async function putPhotoBlob(id, blob) {
  if (typeof indexedDB === 'undefined' || !id || !blob) return false;
  let db;
  try { db = await openDB(); } catch { return false; }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(PHOTOS_STORE, 'readwrite');
      tx.objectStore(PHOTOS_STORE).put(blob, id);
      tx.oncomplete = () => { closeQuietly(db); resolve(true); };
      tx.onerror = () => { closeQuietly(db); resolve(false); };
      // `onerror` is not guaranteed for every aborted transaction (quota,
      // a version change, an evicted connection). Without this the promise
      // never settles, so Save stayed disabled behind an open sheet forever.
      tx.onabort = () => { closeQuietly(db); resolve(false); };
    } catch { closeQuietly(db); resolve(false); }
  });
}

/** @param {string} id @returns {Promise<Blob|null>} */
export async function getPhotoBlob(id) {
  if (typeof indexedDB === 'undefined' || !id) return null;
  let db;
  try { db = await openDB(); } catch { return null; }
  return new Promise((resolve) => {
    const done = (value) => { closeQuietly(db); resolve(value || null); };
    try {
      const tx = db.transaction(PHOTOS_STORE, 'readonly');
      const req = tx.objectStore(PHOTOS_STORE).get(id);
      req.onsuccess = () => done(req.result);
      req.onerror = () => done(null);
      tx.onabort = () => done(null);
    } catch { done(null); }
  });
}

/** @param {string} id @returns {Promise<boolean>} */
export async function deletePhotoBlob(id) {
  if (typeof indexedDB === 'undefined' || !id) return false;
  let db;
  try { db = await openDB(); } catch { return false; }
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(PHOTOS_STORE, 'readwrite');
      tx.objectStore(PHOTOS_STORE).delete(id);
      tx.oncomplete = () => { closeQuietly(db); resolve(true); };
      tx.onerror = () => { closeQuietly(db); resolve(false); };
      tx.onabort = () => { closeQuietly(db); resolve(false); };
    } catch { closeQuietly(db); resolve(false); }
  });
}

/** Every stored blob, for the export archive. @returns {Promise<Array<{id:string, blob:Blob}>>} */
export async function getAllPhotoBlobs() {
  if (typeof indexedDB === 'undefined') return [];
  let db;
  try { db = await openDB(); } catch { return []; }
  return new Promise((resolve) => {
    const out = [];
    try {
      const tx = db.transaction(PHOTOS_STORE, 'readonly');
      const req = tx.objectStore(PHOTOS_STORE).openCursor();
      req.onsuccess = (event) => {
        const cursor = event.target.result;
        if (cursor) {
          if (cursor.value) out.push({ id: String(cursor.key), blob: cursor.value });
          cursor.continue();
        } else { closeQuietly(db); resolve(out); }
      };
      req.onerror = () => { closeQuietly(db); resolve(out); };
      tx.onabort = () => { closeQuietly(db); resolve(out); };
    } catch { closeQuietly(db); resolve(out); }
  });
}


// ---------------------------------------------------------------------------
// ACTIVITY SENSOR STREAMS (v4)
//
// Large timestamped samples, laps, events and recorded-set evidence belong in
// IndexedDB, not localStorage/appState. The stream record is one JSON-safe
// object keyed by the deterministic recording id:
//   { id, version, recordingId, samples, laps, events, lengths, sets,
//     workouts, workoutSteps, developerFields, pauses, meta }
// All writes resolve only after the transaction completes; failures return
// false / reject so callers never report a successful import or backup when a
// sensor stream could not be stored.
// ---------------------------------------------------------------------------

/** @param {any} stream */
function validStreamRecord(stream) {
  return !!(stream && typeof stream === 'object' && typeof stream.id === 'string' && stream.id
    && stream.id.length <= 220 && stream.id !== '__proto__');
}

/** Upsert one activity sensor stream. @param {any} stream @returns {Promise<boolean>} */
export async function saveActivityStream(stream) {
  if (typeof indexedDB === 'undefined' || !validStreamRecord(stream)) return false;
  let db;
  try { db = await openDB(); } catch { return false; }
  return new Promise((resolve) => {
    let settled = false;
    const done = (ok) => { if (settled) return; settled = true; closeQuietly(db); resolve(ok); };
    try {
      const tx = db.transaction(ACTIVITY_STREAMS_STORE, 'readwrite');
      tx.objectStore(ACTIVITY_STREAMS_STORE).put(stream);
      tx.oncomplete = () => done(true);
      tx.onerror = () => done(false);
      tx.onabort = () => done(false);
    } catch { done(false); }
  });
}

/** @param {string} id @returns {Promise<any|null>} */
export async function getActivityStream(id) {
  if (typeof indexedDB === 'undefined' || typeof id !== 'string' || !id) return null;
  let db;
  try { db = await openDB(); } catch { return null; }
  return new Promise((resolve) => {
    let settled = false;
    const done = (val) => { if (settled) return; settled = true; closeQuietly(db); resolve(val || null); };
    try {
      const tx = db.transaction(ACTIVITY_STREAMS_STORE, 'readonly');
      const req = tx.objectStore(ACTIVITY_STREAMS_STORE).get(id);
      req.onsuccess = () => done(req.result);
      req.onerror = () => done(null);
      tx.onabort = () => done(null);
    } catch { done(null); }
  });
}

/** @param {string} id @returns {Promise<boolean>} */
export async function deleteActivityStream(id) {
  if (typeof indexedDB === 'undefined' || typeof id !== 'string' || !id) return false;
  let db;
  try { db = await openDB(); } catch { return false; }
  return new Promise((resolve) => {
    let settled = false;
    const done = (ok) => { if (settled) return; settled = true; closeQuietly(db); resolve(ok); };
    try {
      const tx = db.transaction(ACTIVITY_STREAMS_STORE, 'readwrite');
      tx.objectStore(ACTIVITY_STREAMS_STORE).delete(id);
      tx.oncomplete = () => done(true);
      tx.onerror = () => done(false);
      tx.onabort = () => done(false);
    } catch { done(false); }
  });
}

/** Upsert several activity streams in one transaction. @param {any[]} streams @returns {Promise<{ok:boolean,written:number}>} */
export async function putActivityStreams(streams) {
  if (!Array.isArray(streams)) return { ok: false, written: 0 };
  if (streams.length === 0) return { ok: true, written: 0 };
  if (typeof indexedDB === 'undefined') return { ok: false, written: 0 };
  const recs = streams.filter(validStreamRecord);
  if (recs.length !== streams.length) return { ok: false, written: 0 };
  let db;
  try { db = await openDB(); } catch { return { ok: false, written: 0 }; }
  return new Promise((resolve) => {
    let settled = false;
    const done = (result) => { if (settled) return; settled = true; closeQuietly(db); resolve(result); };
    try {
      const tx = db.transaction(ACTIVITY_STREAMS_STORE, 'readwrite');
      const store = tx.objectStore(ACTIVITY_STREAMS_STORE);
      for (const rec of recs) store.put(rec);
      tx.oncomplete = () => done({ ok: true, written: recs.length });
      tx.onerror = () => done({ ok: false, written: 0 });
      tx.onabort = () => done({ ok: false, written: 0 });
    } catch { done({ ok: false, written: 0 }); }
  });
}

/**
 * Strict full read for backup/export. Rejects on unavailable/failed IndexedDB
 * so a backup cannot silently omit sensor streams.
 * @returns {Promise<any[]>}
 */
export async function getAllActivityStreams() {
  if (typeof indexedDB === 'undefined') throw new Error('Activity sensor streams could not be read because IndexedDB is unavailable.');
  let db;
  try { db = await openDB(); } catch { throw new Error('Activity sensor streams could not be opened for backup.'); }
  return new Promise((resolve, reject) => {
    let settled = false;
    const fail = (err) => {
      if (settled) return;
      settled = true;
      closeQuietly(db);
      reject(err instanceof Error ? err : new Error('Activity sensor streams could not be read for backup.'));
    };
    try {
      const tx = db.transaction(ACTIVITY_STREAMS_STORE, 'readonly');
      const req = tx.objectStore(ACTIVITY_STREAMS_STORE).openCursor();
      const out = [];
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) return;
        if (validStreamRecord(cursor.value)) out.push(cursor.value);
        cursor.continue();
      };
      req.onerror = () => fail(new Error('Activity sensor streams could not be read for backup.'));
      tx.oncomplete = () => {
        if (settled) return;
        settled = true;
        closeQuietly(db);
        resolve(out);
      };
      tx.onerror = () => fail(new Error('Activity sensor stream read failed.'));
      tx.onabort = () => fail(new Error('Activity sensor stream read was aborted.'));
    } catch (error) { fail(error); }
  });
}

/** Replace ALL activity streams in one transaction (JSON Replace restore). @param {any[]} streams */
export async function replaceActivityStreams(streams) {
  if (typeof indexedDB === 'undefined' || !Array.isArray(streams)) return { ok: false, written: 0 };
  const recs = streams.filter(validStreamRecord);
  if (recs.length !== streams.length) return { ok: false, written: 0 };
  let db;
  try { db = await openDB(); } catch { return { ok: false, written: 0 }; }
  return new Promise((resolve) => {
    let settled = false;
    const done = (result) => { if (settled) return; settled = true; closeQuietly(db); resolve(result); };
    try {
      const tx = db.transaction(ACTIVITY_STREAMS_STORE, 'readwrite');
      const store = tx.objectStore(ACTIVITY_STREAMS_STORE);
      store.clear();
      for (const rec of recs) store.put(rec);
      tx.oncomplete = () => done({ ok: true, written: recs.length });
      tx.onerror = () => done({ ok: false, written: 0 });
      tx.onabort = () => done({ ok: false, written: 0 });
    } catch { done({ ok: false, written: 0 }); }
  });
}

/** Delete streams not referenced by the supplied recording ids (cleanup only). @param {Iterable<string>} keepIds */
export async function pruneActivityStreams(keepIds) {
  if (typeof indexedDB === 'undefined') return { ok: false, removed: 0 };
  const keep = new Set(Array.from(keepIds || []).filter((id) => typeof id === 'string'));
  let db;
  try { db = await openDB(); } catch { return { ok: false, removed: 0 }; }
  return new Promise((resolve) => {
    let settled = false; let removed = 0;
    const done = (ok) => { if (settled) return; settled = true; closeQuietly(db); resolve({ ok, removed }); };
    try {
      const tx = db.transaction(ACTIVITY_STREAMS_STORE, 'readwrite');
      const store = tx.objectStore(ACTIVITY_STREAMS_STORE);
      const req = store.openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) return;
        if (!keep.has(String(cursor.key))) { cursor.delete(); removed += 1; }
        cursor.continue();
      };
      req.onerror = () => done(false);
      tx.oncomplete = () => done(true);
      tx.onerror = () => done(false);
      tx.onabort = () => done(false);
    } catch { done(false); }
  });
}

/** Keys only — bounded existence checks for merge/restore without loading streams. */
export async function getAllActivityStreamKeys() {
  if (typeof indexedDB === 'undefined') return [];
  let db;
  try { db = await openDB(); } catch { return []; }
  return new Promise((resolve) => {
    const done = (value) => { closeQuietly(db); resolve(value); };
    try {
      const tx = db.transaction(ACTIVITY_STREAMS_STORE, 'readonly');
      const req = tx.objectStore(ACTIVITY_STREAMS_STORE).getAllKeys();
      req.onsuccess = () => done((Array.isArray(req.result) ? req.result : []).map(String));
      req.onerror = () => done([]);
      tx.onabort = () => done([]);
    } catch { done([]); }
  });
}

/** Clear the dispose-only restore staging store. */
export async function clearBackupStagingStreams() {
  if (typeof indexedDB === 'undefined') return false;
  let db;
  try { db = await openDB(); } catch { return false; }
  return new Promise((resolve) => {
    let settled = false;
    const done = (ok) => { if (settled) return; settled = true; closeQuietly(db); resolve(ok); };
    try {
      const tx = db.transaction(BACKUP_STAGING_STORE, 'readwrite');
      tx.objectStore(BACKUP_STAGING_STORE).clear();
      tx.oncomplete = () => done(true);
      tx.onerror = () => done(false);
      tx.onabort = () => done(false);
    } catch { done(false); }
  });
}

/** Stage already-sanitized streams in bounded batches (no live data touched). */
export async function putBackupStagingStreams(streams) {
  if (!Array.isArray(streams)) return { ok: false, written: 0 };
  if (streams.length === 0) return { ok: true, written: 0 };
  if (typeof indexedDB === 'undefined') return { ok: false, written: 0 };
  const recs = streams.filter(validStreamRecord);
  if (recs.length !== streams.length) return { ok: false, written: 0 };
  let db;
  try { db = await openDB(); } catch { return { ok: false, written: 0 }; }
  return new Promise((resolve) => {
    let settled = false;
    const done = (result) => { if (settled) return; settled = true; closeQuietly(db); resolve(result); };
    try {
      const tx = db.transaction(BACKUP_STAGING_STORE, 'readwrite');
      const store = tx.objectStore(BACKUP_STAGING_STORE);
      for (const rec of recs) store.put(rec);
      tx.oncomplete = () => done({ ok: true, written: recs.length });
      tx.onerror = () => done({ ok: false, written: 0 });
      tx.onabort = () => done({ ok: false, written: 0 });
    } catch { done({ ok: false, written: 0 }); }
  });
}

/**
 * Promote staged streams to the live store as a Replace in ONE transaction.
 * keepIds filters to streams referenced by the incoming state; null keeps all.
 * A failure/abort keeps the previous live streams and staged rows intact.
 */
export async function replaceActivityStreamsFromStaging(keepIds = null) {
  if (typeof indexedDB === 'undefined') return { ok: false, written: 0 };
  const keep = keepIds == null ? null : new Set(Array.from(keepIds).map(String));
  let db;
  try { db = await openDB(); } catch { return { ok: false, written: 0 }; }
  return new Promise((resolve) => {
    let settled = false;
    const done = (result) => { if (settled) return; settled = true; closeQuietly(db); resolve(result); };
    try {
      const tx = db.transaction([ACTIVITY_STREAMS_STORE, BACKUP_STAGING_STORE], 'readwrite');
      const live = tx.objectStore(ACTIVITY_STREAMS_STORE);
      const staging = tx.objectStore(BACKUP_STAGING_STORE);
      live.clear();
      let written = 0;
      const req = staging.openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) return;
        const value = cursor.value;
        if (validStreamRecord(value) && (!keep || keep.has(value.id))) {
          live.put(value);
          written += 1;
        }
        cursor.continue();
      };
      req.onerror = () => { try { tx.abort(); } catch { done({ ok: false, written: 0 }); } };
      tx.oncomplete = () => {
        // Clear staging in a second transaction only after the live swap committed.
        const cleanup = db.transaction(BACKUP_STAGING_STORE, 'readwrite');
        cleanup.objectStore(BACKUP_STAGING_STORE).clear();
        cleanup.oncomplete = () => done({ ok: true, written });
        cleanup.onerror = () => done({ ok: true, written });
        cleanup.onabort = () => done({ ok: true, written });
      };
      tx.onerror = () => done({ ok: false, written: 0 });
      tx.onabort = () => done({ ok: false, written: 0 });
    } catch { done({ ok: false, written: 0 }); }
  });
}

/**
 * Promote staged streams for Merge in one transaction: keep existing local
 * streams, add staged referenced streams whose id is not already present,
 * prune live streams not referenced by the merged state, then clear staging.
 */
export async function mergeActivityStreamsFromStaging(keepIds, existingIds = []) {
  if (typeof indexedDB === 'undefined') return { ok: false, written: 0 };
  const keep = new Set(Array.from(keepIds || []).map(String));
  const existing = new Set(Array.from(existingIds || []).map(String));
  let db;
  try { db = await openDB(); } catch { return { ok: false, written: 0 }; }
  return new Promise((resolve) => {
    let settled = false;
    const done = (result) => { if (settled) return; settled = true; closeQuietly(db); resolve(result); };
    try {
      const tx = db.transaction([ACTIVITY_STREAMS_STORE, BACKUP_STAGING_STORE], 'readwrite');
      const live = tx.objectStore(ACTIVITY_STREAMS_STORE);
      const staging = tx.objectStore(BACKUP_STAGING_STORE);
      let written = 0;
      let fatal = false;
      const pruneReq = live.openCursor();
      pruneReq.onsuccess = () => {
        const cursor = pruneReq.result;
        if (!cursor) return;
        if (!keep.has(String(cursor.key))) cursor.delete();
        cursor.continue();
      };
      pruneReq.onerror = () => { fatal = true; try { tx.abort(); } catch { done({ ok: false, written: 0 }); } };
      const req = staging.openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) return;
        const value = cursor.value;
        if (validStreamRecord(value) && keep.has(value.id) && !existing.has(value.id)) {
          live.put(value);
          written += 1;
        }
        cursor.continue();
      };
      req.onerror = () => { fatal = true; try { tx.abort(); } catch { done({ ok: false, written: 0 }); } };
      tx.oncomplete = () => {
        if (fatal) { done({ ok: false, written: 0 }); return; }
        const cleanup = db.transaction(BACKUP_STAGING_STORE, 'readwrite');
        cleanup.objectStore(BACKUP_STAGING_STORE).clear();
        cleanup.oncomplete = () => done({ ok: true, written });
        cleanup.onerror = () => done({ ok: true, written });
        cleanup.onabort = () => done({ ok: true, written });
      };
      tx.onerror = () => done({ ok: false, written: 0 });
      tx.onabort = () => done({ ok: false, written: 0 });
    } catch { done({ ok: false, written: 0 }); }
  });
}

/**
 * Bounded page read for streaming exports/restores. Strict: rejects on
 * cursor/transaction failure so a backup never silently omits streams.
 * @param {string|null} afterId
 * @param {number} [limit]
 * @returns {Promise<{ok:boolean, streams:any[], lastId:string|null, done:boolean}>}
 */
export async function getActivityStreamBatch(afterId = null, limit = 32) {
  if (typeof indexedDB === 'undefined') return { ok: false, streams: [], lastId: null, done: true };
  let db;
  try { db = await openDB(); } catch { return { ok: false, streams: [], lastId: null, done: true }; }
  const take = Math.max(1, Math.min(200, Math.round(Number(limit) || 32)));
  return new Promise((resolve) => {
    let settled = false;
    const done = (value) => { if (settled) return; settled = true; closeQuietly(db); resolve(value); };
    try {
      const tx = db.transaction(ACTIVITY_STREAMS_STORE, 'readonly');
      const store = tx.objectStore(ACTIVITY_STREAMS_STORE);
      const keysReq = store.getAllKeys(afterId != null ? IDBKeyRange.lowerBound(String(afterId), true) : null, take);
      keysReq.onsuccess = () => {
        const keys = Array.isArray(keysReq.result) ? keysReq.result : [];
        if (!keys.length) { done({ ok: true, streams: [], lastId: null, done: true }); return; }
        const values = [];
        let remaining = keys.length;
        for (const key of keys) {
          const getReq = store.get(key);
          getReq.onsuccess = () => {
            if (validStreamRecord(getReq.result)) values.push(getReq.result);
            remaining -= 1;
            if (remaining === 0) {
              const lastKey = keys[keys.length - 1];
              done({
                ok: true,
                streams: values,
                lastId: typeof lastKey === 'string' ? lastKey : String(lastKey),
                done: keys.length < take,
              });
            }
          };
          getReq.onerror = () => { try { tx.abort(); } catch { done({ ok: false, streams: [], lastId: null, done: true }); } };
        }
      };
      keysReq.onerror = () => done({ ok: false, streams: [], lastId: null, done: true });
      tx.onerror = () => done({ ok: false, streams: [], lastId: null, done: true });
      tx.onabort = () => done({ ok: false, streams: [], lastId: null, done: true });
    } catch { done({ ok: false, streams: [], lastId: null, done: true }); }
  });
}

/** Async iterator of bounded activity stream batches for streaming archive export. */
export async function* iterateActivityStreamBatches({ batchSize = 32 } = {}) {
  let afterId = null;
  for (;;) {
    const result = await getActivityStreamBatch(afterId, batchSize);
    if (!result.ok) throw new Error('Activity sensor streams could not be read for backup.');
    if (result.streams.length) yield result.streams;
    if (result.done || !result.lastId) break;
    afterId = result.lastId;
  }
}

