// @ts-check
// =============================================================================
// SPLIT LOCALSTORAGE SLICES (archived weeks + activity recording metadata)
//
// Long histories put two unbounded payloads into `appState`, which is mirrored
// into localStorage: archived weeks (`arch:*`) and activity-recording metadata.
// localStorage is a ~5M-character quota, while IndexedDB is the right home for
// unbounded data. This module moves exactly those two categories into a
// separate IndexedDB database, tokenised per committed generation:
//
//   - `HybridStateSlicesDB` (separate from HybridTrainingDB so older cached
//     clients never hit a database version conflict with their v4 DB).
//   - Store keys are `<token>\u0000<key>`; a compact localStorage snapshot
//     carries `storageSplitVersion`, `storageSliceToken` and expected counts.
//   - A new token is written completely before the compact snapshot points to
//     it; a crash before the snapshot write leaves the old token intact, and a
//     crash after it leaves a complete verified new token. Orphan tokens are
//     removed after boot/commit.
//   - In-memory `appState` stays the synchronous canonical view; boot hydrates
//     the token slices before the app becomes ready.
//
// Pure helpers + IndexedDB operations only. No DOM, no state-module import.
// =============================================================================

import { demoDatabaseName } from '../demo/isolation.js';

export const STORAGE_SPLIT_VERSION = 1;
export const SLICE_DB_NAME = demoDatabaseName('HybridStateSlicesDB');
export const SLICE_DB_VERSION = 1;
export const ARCHIVED_WEEKS_STORE = 'archivedWeeks';
export const RECORDINGS_STORE = 'recordings';
export const STORAGE_SPLIT_MARKER_KEY = 'storageSplitVersion';
export const STORAGE_SLICE_TOKEN_KEY = 'storageSliceToken';
export const STORAGE_SLICE_COUNTS_KEY = 'storageSliceCounts';

const isRecord = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const SEP = '\u0000';
const TOKEN_RE = /^[A-Za-z0-9_-]{8,80}$/;

/** Archived activation/import/FIT weeks live under `arch:*` keys. */
export function isArchivedWeekKey(key) {
  return typeof key === 'string' && key.startsWith('arch:');
}

/** A collision-resistant slice generation token. */
export function mintSliceToken() {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `tok_${crypto.randomUUID().replace(/-/g, '')}`;
    }
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(16);
      crypto.getRandomValues(bytes);
      return `tok_${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
    }
  } catch { /* fall through */ }
  return `tok_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 14)}`;
}

export function isValidSliceToken(token) {
  return typeof token === 'string' && TOKEN_RE.test(token);
}

/** True when a saved snapshot advertises a committed split generation. */
export function isSplitSnapshot(value) {
  return isRecord(value)
    && value[STORAGE_SPLIT_MARKER_KEY] === STORAGE_SPLIT_VERSION
    && isValidSliceToken(value[STORAGE_SLICE_TOKEN_KEY]);
}

/** True when a snapshot carries any split-storage marker, valid or not. */
export function hasSplitStorageMarkers(value) {
  return isRecord(value) && (
    STORAGE_SPLIT_MARKER_KEY in value
    || STORAGE_SLICE_TOKEN_KEY in value
    || STORAGE_SLICE_COUNTS_KEY in value
  );
}

/** Marker counts must be present, non-negative integers; absent counts fail closed. */
export function isValidSliceCounts(value) {
  return isRecord(value)
    && Number.isInteger(value.archivedWeeks) && value.archivedWeeks >= 0
    && Number.isInteger(value.recordings) && value.recordings >= 0;
}

export function splitSnapshotToken(value) {
  return isSplitSnapshot(value) ? value[STORAGE_SLICE_TOKEN_KEY] : null;
}

/**
 * Decide how boot finalization treats the current root under the exclusive
 * lock. The snapshot loaded before the lock only identifies the generation
 * this tab hydrated; another tab may have committed, replaced or reset it.
 * - `adopt`: a different committed split token is now live; load it instead of
 *   migrating or re-finalizing the stale snapshot.
 * - `reload`: this tab's loaded split token is no longer the live root; fail
 *   closed instead of reviving its slices.
 * - `continue`: unchanged root; run the normal boot branch.
 * @param {{ currentToken?: string | null, loadedToken?: string | null }} [state]
 * @returns {'adopt' | 'reload' | 'continue'}
 */
export function splitBootRootAction({ currentToken = null, loadedToken = null } = {}) {
  if (currentToken && currentToken !== loadedToken) return 'adopt';
  if (loadedToken && currentToken !== loadedToken) return 'reload';
  return 'continue';
}

/** Strip split-storage bookkeeping fields from a parsed snapshot in place. */
export function stripStorageMarkers(value) {
  if (isRecord(value)) {
    delete value[STORAGE_SPLIT_MARKER_KEY];
    delete value[STORAGE_SLICE_TOKEN_KEY];
    delete value[STORAGE_SLICE_COUNTS_KEY];
  }
  return value;
}

/**
 * Split state into persisted slice payloads and live counters without mutating
 * the input. Archived weeks and recordings are shallow-cloned maps; values keep
 * their original object references (JSON-safe app state).
 * @param {any} state
 */
export function splitStateSlices(state) {
  const archivedWeeks = {};
  const liveWeeks = {};
  const weeks = isRecord(state?.weeks) ? state.weeks : {};
  for (const [key, value] of Object.entries(weeks)) {
    if (isArchivedWeekKey(key)) archivedWeeks[key] = value;
    else liveWeeks[key] = value;
  }
  const recordings = {};
  const sourceRecordings = isRecord(state?.activityRecordings) ? state.activityRecordings : {};
  for (const [id, value] of Object.entries(sourceRecordings)) {
    if (isRecord(value) && typeof value.id === 'string') recordings[id] = value;
  }
  return {
    liveWeeks,
    archivedWeeks,
    recordings,
    counts: {
      archivedWeeks: Object.keys(archivedWeeks).length,
      recordings: Object.keys(recordings).length,
    },
  };
}

export function hasOffloadableSlices(state) {
  const weeks = isRecord(state?.weeks) ? state.weeks : {};
  if (Object.keys(weeks).some(isArchivedWeekKey)) return true;
  const recordings = isRecord(state?.activityRecordings) ? state.activityRecordings : {};
  return Object.keys(recordings).length > 0;
}

export function storageSliceCounts(state) {
  const weeks = isRecord(state?.weeks) ? state.weeks : {};
  let archivedWeeks = 0;
  for (const key of Object.keys(weeks)) if (isArchivedWeekKey(key)) archivedWeeks += 1;
  const recordings = isRecord(state?.activityRecordings) ? state.activityRecordings : {};
  let recordingCount = 0;
  for (const value of Object.values(recordings)) if (isRecord(value) && typeof value.id === 'string') recordingCount += 1;
  return { archivedWeeks, recordings: recordingCount };
}

/**
 * Build the compact localStorage snapshot: all live state/settings/history
 * except archived weeks (replaced by live numeric weeks) and recordings
 * (replaced by an empty map + expected slice counts). Does not mutate state.
 * @param {any} state
 * @param {{ token?: string|null }} [options]
 */
export function buildCompactSnapshot(state, options = {}) {
  const slices = splitStateSlices(state);
  const compact = {
    ...state,
    weeks: slices.liveWeeks,
    activityRecordings: {},
  };
  const token = options.token;
  if (token) {
    compact[STORAGE_SPLIT_MARKER_KEY] = STORAGE_SPLIT_VERSION;
    compact[STORAGE_SLICE_TOKEN_KEY] = token;
    compact[STORAGE_SLICE_COUNTS_KEY] = slices.counts;
  } else {
    delete compact[STORAGE_SPLIT_MARKER_KEY];
    delete compact[STORAGE_SLICE_TOKEN_KEY];
    delete compact[STORAGE_SLICE_COUNTS_KEY];
  }
  return compact;
}

/**
 * Rebuild a full state object from a parsed compact snapshot + loaded slices.
 * Strips split markers from the returned object.
 */
export function materializeStateFromSlices(compactState, slices) {
  const base = { ...compactState };
  stripStorageMarkers(base);
  const weeks = isRecord(base.weeks) ? { ...base.weeks } : {};
  const archivedWeeks = isRecord(slices?.archivedWeeks) ? slices.archivedWeeks : {};
  for (const [key, value] of Object.entries(archivedWeeks)) {
    if (isArchivedWeekKey(key)) weeks[key] = value;
  }
  const recordings = {};
  const source = isRecord(slices?.recordings) ? slices.recordings : {};
  for (const [id, value] of Object.entries(source)) {
    if (isRecord(value) && typeof value.id === 'string') recordings[id] = value;
  }
  // An older cached client can add recordings/archived weeks to the compact
  // root without knowing about the slice DB (the root marker is preserved by
  // its object spread). Root entries are newer, so they win over slices.
  const rootRecordings = isRecord(base.activityRecordings) ? base.activityRecordings : {};
  for (const [id, value] of Object.entries(rootRecordings)) {
    if (isRecord(value) && typeof value.id === 'string') recordings[id] = value;
  }
  base.weeks = weeks;
  base.activityRecordings = recordings;
  return base;
}

/** Root archived weeks/recordings written by an older cached client. */
export function splitRootExtras(compactState) {
  const archivedWeeks = {};
  const weeks = isRecord(compactState?.weeks) ? compactState.weeks : {};
  for (const [key, value] of Object.entries(weeks)) {
    if (isArchivedWeekKey(key)) archivedWeeks[key] = value;
  }
  const recordings = {};
  const source = isRecord(compactState?.activityRecordings) ? compactState.activityRecordings : {};
  for (const [id, value] of Object.entries(source)) {
    if (isRecord(value) && typeof value.id === 'string') recordings[id] = value;
  }
  return { archivedWeeks, recordings, count: Object.keys(archivedWeeks).length + Object.keys(recordings).length };
}

/** Check expected marker counts match loaded slices; missing/invalid counts fail closed. */
export function sliceCountsMatchMarker(compactState, slices) {
  const expected = compactState?.[STORAGE_SLICE_COUNTS_KEY];
  const actual = {
    archivedWeeks: Object.keys(slices?.archivedWeeks || {}).length,
    recordings: Object.keys(slices?.recordings || {}).length,
  };
  if (!isValidSliceCounts(expected)) {
    return { ok: false, reason: 'slice-count-marker-invalid', expected: null, actual };
  }
  const ok = expected.archivedWeeks === actual.archivedWeeks
    && expected.recordings === actual.recordings;
  return {
    ok,
    reason: ok ? null : 'slice-count-mismatch',
    expected: { archivedWeeks: expected.archivedWeeks, recordings: expected.recordings },
    actual,
  };
}

/** Compare two slice payloads field-for-field (used to verify migrations). */
export function sameSliceContent(a, b) {
  if (!isRecord(a) || !isRecord(b)) return false;
  const aw = isRecord(a.archivedWeeks) ? a.archivedWeeks : {};
  const bw = isRecord(b.archivedWeeks) ? b.archivedWeeks : {};
  const ak = Object.keys(aw).sort();
  const bk = Object.keys(bw).sort();
  if (ak.length !== bk.length) return false;
  for (let i = 0; i < ak.length; i += 1) {
    if (ak[i] !== bk[i]) return false;
    if (JSON.stringify(aw[ak[i]]) !== JSON.stringify(bw[bk[i]])) return false;
  }
  const ar = isRecord(a.recordings) ? a.recordings : {};
  const br = isRecord(b.recordings) ? b.recordings : {};
  const ark = Object.keys(ar).sort();
  const brk = Object.keys(br).sort();
  if (ark.length !== brk.length) return false;
  for (let i = 0; i < ark.length; i += 1) {
    if (ark[i] !== brk[i]) return false;
    if (JSON.stringify(ar[ark[i]]) !== JSON.stringify(br[brk[i]])) return false;
  }
  return true;
}

// ---- IndexedDB token operations -------------------------------------------

function _idb() {
  return typeof indexedDB !== 'undefined' ? indexedDB : null;
}

function openSliceDB() {
  return new Promise((resolve, reject) => {
    const idb = _idb();
    if (!idb) { reject(new Error('IndexedDB is unavailable.')); return; }
    let req;
    try { req = idb.open(SLICE_DB_NAME, SLICE_DB_VERSION); }
    catch (error) { reject(error); return; }
    let settled = false;
    req.onerror = () => {
      if (settled) return;
      settled = true;
      reject(req.error || new Error('Slice database could not be opened.'));
    };
    req.onblocked = () => {
      if (settled) return;
      settled = true;
      reject(new Error('Slice database upgrade is blocked.'));
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => { try { db.close(); } catch { /* ignore */ } };
      if (settled) { try { db.close(); } catch { /* ignore */ } return; }
      settled = true;
      resolve(db);
    };
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(ARCHIVED_WEEKS_STORE)) db.createObjectStore(ARCHIVED_WEEKS_STORE);
      if (!db.objectStoreNames.contains(RECORDINGS_STORE)) db.createObjectStore(RECORDINGS_STORE);
    };
  });
}

function closeDB(db) { try { db.close(); } catch { /* ignore */ } }

function prefixed(token, key) { return `${token}${SEP}${key}`; }
function tokenPrefix(token) { return `${token}${SEP}`; }
function keyRangeForToken(token) {
  const prefix = tokenPrefix(token);
  return IDBKeyRange.bound(prefix, `${prefix}\uffff`);
}
function tokenFromPrefixedKey(key) {
  const text = String(key);
  const at = text.indexOf(SEP);
  return at > 0 ? text.slice(0, at) : null;
}
function unprefixed(key) {
  const text = String(key);
  const at = text.indexOf(SEP);
  return at >= 0 ? text.slice(at + 1) : text;
}

function emptySlices() {
  return { archivedWeeks: {}, recordings: {}, counts: { archivedWeeks: 0, recordings: 0 } };
}

/**
 * Replace all slice rows for a token in one atomic transaction, then read them
 * back to verify content before returning ok. Used for legacy split migration
 * and new-token import commits.
 * @param {string} token
 * @param {{ archivedWeeks?: Record<string, any>, recordings?: Record<string, any> }} slices
 */
export async function writeTokenSlices(token, slices) {
  if (!isValidSliceToken(token)) return { ok: false, counts: { archivedWeeks: 0, recordings: 0 } };
  let db;
  try { db = await openSliceDB(); } catch { return { ok: false, counts: { archivedWeeks: 0, recordings: 0 } }; }
  const archived = isRecord(slices?.archivedWeeks) ? slices.archivedWeeks : {};
  const recordings = isRecord(slices?.recordings) ? slices.recordings : {};
  const counts = {
    archivedWeeks: Object.keys(archived).length,
    recordings: Object.keys(recordings).length,
  };
  for (const [key, value] of Object.entries(archived)) {
    if (!isArchivedWeekKey(key) || !isRecord(value)) {
      return { ok: false, counts: { archivedWeeks: 0, recordings: 0 } };
    }
  }
  for (const [id, value] of Object.entries(recordings)) {
    if (!isRecord(value) || typeof value.id !== 'string') {
      return { ok: false, counts: { archivedWeeks: 0, recordings: 0 } };
    }
    void id;
  }
  const wrote = await new Promise((resolve) => {
    let settled = false;
    const done = (ok) => { if (settled) return; settled = true; resolve(ok); };
    try {
      const tx = db.transaction([ARCHIVED_WEEKS_STORE, RECORDINGS_STORE], 'readwrite');
      const weeksStore = tx.objectStore(ARCHIVED_WEEKS_STORE);
      const recStore = tx.objectStore(RECORDINGS_STORE);
      const range = keyRangeForToken(token);
      for (const store of [weeksStore, recStore]) {
        const cursorReq = store.openCursor(range);
        cursorReq.onsuccess = () => {
          const cursor = cursorReq.result;
          if (!cursor) return;
          cursor.delete();
          cursor.continue();
        };
      }
      for (const [key, value] of Object.entries(archived)) {
        if (isArchivedWeekKey(key)) weeksStore.put(value, prefixed(token, key));
      }
      for (const [id, value] of Object.entries(recordings)) {
        recStore.put(value, prefixed(token, id));
      }
      tx.oncomplete = () => done(true);
      tx.onerror = () => done(false);
      tx.onabort = () => done(false);
    } catch { done(false); }
  });
  if (!wrote) { closeDB(db); return { ok: false, counts: { archivedWeeks: 0, recordings: 0 } }; }
  closeDB(db);
  const readBack = await readTokenSlices(token);
  if (!readBack.ok || !sameSliceContent(readBack, { archivedWeeks: archived, recordings })) {
    return { ok: false, counts: { archivedWeeks: 0, recordings: 0 } };
  }
  return { ok: true, counts };
}

/**
 * Read all slices for one token. Strict about transaction completion so a
 * restore/migration never proceeds on a partial read.
 * @param {string} token
 */
export async function readTokenSlices(token) {
  if (!isValidSliceToken(token)) return { ok: false, ...emptySlices() };
  let db;
  try { db = await openSliceDB(); } catch { return { ok: false, ...emptySlices() }; }
  const result = await new Promise((resolve) => {
    let settled = false;
    const done = (value) => { if (settled) return; settled = true; resolve(value); };
    try {
      const tx = db.transaction([ARCHIVED_WEEKS_STORE, RECORDINGS_STORE], 'readonly');
      const archivedWeeks = {};
      const recordings = {};
      const range = keyRangeForToken(token);
      const weeksReq = tx.objectStore(ARCHIVED_WEEKS_STORE).openCursor(range);
      weeksReq.onsuccess = () => {
        const cursor = weeksReq.result;
        if (!cursor) return;
        const key = unprefixed(cursor.key);
        const value = cursor.value;
        if (isArchivedWeekKey(key) && isRecord(value)) archivedWeeks[key] = value;
        cursor.continue();
      };
      weeksReq.onerror = () => { try { tx.abort(); } catch { done({ ok: false, ...emptySlices() }); } };
      const recReq = tx.objectStore(RECORDINGS_STORE).openCursor(range);
      recReq.onsuccess = () => {
        const cursor = recReq.result;
        if (!cursor) return;
        const id = unprefixed(cursor.key);
        const value = cursor.value;
        if (isRecord(value) && typeof value.id === 'string') recordings[id] = value;
        cursor.continue();
      };
      recReq.onerror = () => { try { tx.abort(); } catch { done({ ok: false, ...emptySlices() }); } };
      tx.oncomplete = () => done({
        ok: true, archivedWeeks, recordings,
        counts: { archivedWeeks: Object.keys(archivedWeeks).length, recordings: Object.keys(recordings).length },
      });
      tx.onerror = () => done({ ok: false, ...emptySlices() });
      tx.onabort = () => done({ ok: false, ...emptySlices() });
    } catch { done({ ok: false, ...emptySlices() }); }
  });
  closeDB(db);
  return result;
}

/**
 * Atomically apply incremental upserts/deletes to one token. Used by normal
 * saves; failure leaves the previous committed slices intact.
 * @param {string} token
 * @param {{
 *   archiveUpserts?: Record<string, any>,
 *   archiveDeletes?: string[],
 *   recordingUpserts?: Record<string, any>,
 *   recordingDeletes?: string[],
 * }} changes
 */
export async function updateTokenSlices(token, changes = {}) {
  if (!isValidSliceToken(token)) return { ok: false, written: 0 };
  let db;
  try { db = await openSliceDB(); } catch { return { ok: false, written: 0 }; }
  const archiveUpserts = isRecord(changes.archiveUpserts) ? changes.archiveUpserts : {};
  const archiveDeletes = Array.isArray(changes.archiveDeletes) ? changes.archiveDeletes : [];
  const recordingUpserts = isRecord(changes.recordingUpserts) ? changes.recordingUpserts : {};
  const recordingDeletes = Array.isArray(changes.recordingDeletes) ? changes.recordingDeletes : [];
  const written = await new Promise((resolve) => {
    let settled = false;
    const done = (count) => { if (settled) return; settled = true; resolve(count); };
    try {
      const tx = db.transaction([ARCHIVED_WEEKS_STORE, RECORDINGS_STORE], 'readwrite');
      const weeksStore = tx.objectStore(ARCHIVED_WEEKS_STORE);
      const recStore = tx.objectStore(RECORDINGS_STORE);
      for (const key of archiveDeletes) {
        if (isArchivedWeekKey(key)) weeksStore.delete(prefixed(token, key));
      }
      for (const [key, value] of Object.entries(archiveUpserts)) {
        if (isArchivedWeekKey(key)) weeksStore.put(value, prefixed(token, key));
      }
      for (const id of recordingDeletes) recStore.delete(prefixed(token, id));
      for (const [id, value] of Object.entries(recordingUpserts)) {
        recStore.put(value, prefixed(token, id));
      }
      let count = archiveDeletes.length + recordingDeletes.length
        + Object.keys(archiveUpserts).length + Object.keys(recordingUpserts).length;
      tx.oncomplete = () => done(count);
      tx.onerror = () => done(-1);
      tx.onabort = () => done(-1);
    } catch { done(-1); }
  });
  closeDB(db);
  return written < 0 ? { ok: false, written: 0 } : { ok: true, written };
}

/** Delete every token except the kept generations (current + import backup). */
export async function cleanupTokensExcept(keepTokens = []) {
  const keep = new Set((Array.isArray(keepTokens) ? keepTokens : [keepTokens]).filter(isValidSliceToken));
  let db;
  try { db = await openSliceDB(); } catch { return { ok: false, removed: 0 }; }
  const removed = await new Promise((resolve) => {
    let settled = false;
    const done = (count) => { if (settled) return; settled = true; resolve(count); };
    try {
      const tx = db.transaction([ARCHIVED_WEEKS_STORE, RECORDINGS_STORE], 'readwrite');
      let count = 0;
      for (const storeName of [ARCHIVED_WEEKS_STORE, RECORDINGS_STORE]) {
        const req = tx.objectStore(storeName).openCursor();
        req.onsuccess = () => {
          const cursor = req.result;
          if (!cursor) return;
          const token = tokenFromPrefixedKey(cursor.key);
          if (!token || !keep.has(token)) {
            cursor.delete();
            count += 1;
          }
          cursor.continue();
        };
        req.onerror = () => { try { tx.abort(); } catch { done(-1); } };
      }
      tx.oncomplete = () => done(count);
      tx.onerror = () => done(-1);
      tx.onabort = () => done(-1);
    } catch { done(-1); }
  });
  closeDB(db);
  return removed < 0 ? { ok: false, removed: 0 } : { ok: true, removed };
}

/** Clear every slice row (reset/delete all data). */
export async function clearAllSliceData() {
  let db;
  try { db = await openSliceDB(); } catch { return false; }
  const ok = await new Promise((resolve) => {
    let settled = false;
    const done = (value) => { if (settled) return; settled = true; resolve(value); };
    try {
      const tx = db.transaction([ARCHIVED_WEEKS_STORE, RECORDINGS_STORE], 'readwrite');
      tx.objectStore(ARCHIVED_WEEKS_STORE).clear();
      tx.objectStore(RECORDINGS_STORE).clear();
      tx.oncomplete = () => done(true);
      tx.onerror = () => done(false);
      tx.onabort = () => done(false);
    } catch { done(false); }
  });
  closeDB(db);
  return ok;
}

/** Delete every row belonging to one token (used to clean an abandoned migration). */
export async function deleteTokenSlices(token) {
  if (!isValidSliceToken(token)) return { ok: false, removed: 0 };
  let db;
  try { db = await openSliceDB(); } catch { return { ok: false, removed: 0 }; }
  const removed = await new Promise((resolve) => {
    let settled = false;
    const done = (value) => { if (settled) return; settled = true; resolve(value); };
    try {
      const tx = db.transaction([ARCHIVED_WEEKS_STORE, RECORDINGS_STORE], 'readwrite');
      const range = keyRangeForToken(token);
      let count = 0;
      for (const storeName of [ARCHIVED_WEEKS_STORE, RECORDINGS_STORE]) {
        const req = tx.objectStore(storeName).openCursor(range);
        req.onsuccess = () => {
          const cursor = req.result;
          if (!cursor) return;
          cursor.delete();
          count += 1;
          cursor.continue();
        };
        req.onerror = () => { try { tx.abort(); } catch { done(-1); } };
      }
      tx.oncomplete = () => done(count);
      tx.onerror = () => done(-1);
      tx.onabort = () => done(-1);
    } catch { done(-1); }
  });
  closeDB(db);
  return removed < 0 ? { ok: false, removed: 0 } : { ok: true, removed };
}

/** Read a token's slices or null; used by settings for split restore snapshots. */
export async function readSplitSnapshotState(compactParsed) {
  if (!isSplitSnapshot(compactParsed)) {
    return hasSplitStorageMarkers(compactParsed)
      ? { ok: false, reason: 'split-snapshot-invalid', token: null }
      : null;
  }
  const token = compactParsed[STORAGE_SLICE_TOKEN_KEY];
  const slices = await readTokenSlices(token);
  if (!slices.ok) return { ok: false, reason: 'slice-read-failed', token };
  const counts = sliceCountsMatchMarker(compactParsed, slices);
  if (!counts.ok) return { ok: false, reason: counts.reason || 'slice-count-mismatch', token, counts };
  return { ok: true, token, state: materializeStateFromSlices(compactParsed, slices), slices };
}

// ---- Mutation dirty tracking -------------------------------------------------
// Explicit owner marks catch in-place nested edits (historical set edits,
// recording link rewrites). Key/reference diffs are an additional safety net in
// state.js for additions, deletions and replaced objects.

let _dirtyArchiveKeys = new Set();
let _dirtyArchivesAll = false;
let _dirtyRecordings = false;
let _dirtyGeneration = 0;

function bumpDirty() { _dirtyGeneration += 1; }

export function markStateSlicesDirty(options = {}) {
  if (options?.allArchives) _dirtyArchivesAll = true;
  else if (Array.isArray(options?.archiveWeekKeys)) {
    for (const key of options.archiveWeekKeys) {
      if (isArchivedWeekKey(key)) _dirtyArchiveKeys.add(key);
    }
  }
  if (options?.recordings) _dirtyRecordings = true;
  bumpDirty();
}

export function markArchivedWeekDirty(weekKey) {
  if (isArchivedWeekKey(weekKey)) { _dirtyArchiveKeys.add(weekKey); bumpDirty(); }
}

export function markRecordingsDirty() {
  _dirtyRecordings = true;
  bumpDirty();
}

export function peekSliceDirty() {
  return {
    any: _dirtyArchivesAll || _dirtyRecordings || _dirtyArchiveKeys.size > 0,
    archivesAll: _dirtyArchivesAll,
    archiveKeys: [..._dirtyArchiveKeys],
    recordings: _dirtyRecordings,
    generation: _dirtyGeneration,
  };
}

export function clearSliceDirty() {
  _dirtyArchiveKeys = new Set();
  _dirtyArchivesAll = false;
  _dirtyRecordings = false;
  _dirtyGeneration += 1;
}

/** Clear dirty marks only when no newer mutation landed during an async write. */
export function clearSliceDirtyIfGeneration(generation) {
  if (generation !== _dirtyGeneration) return false;
  clearSliceDirty();
  return true;
}

/** Read previous/current rows for specific keys — used for rollback capture. */
export async function readSliceRows(token, { archiveKeys = [], recordingIds = [] } = {}) {
  if (!isValidSliceToken(token)) return { ok: false, archivedWeeks: {}, recordings: {} };
  let db;
  try { db = await openSliceDB(); } catch { return { ok: false, archivedWeeks: {}, recordings: {} }; }
  const result = await new Promise((resolve) => {
    let settled = false;
    const done = (value) => { if (settled) return; settled = true; resolve(value); };
    try {
      const tx = db.transaction([ARCHIVED_WEEKS_STORE, RECORDINGS_STORE], 'readonly');
      const archivedWeeks = {};
      const recordings = {};
      const weeksStore = tx.objectStore(ARCHIVED_WEEKS_STORE);
      const recStore = tx.objectStore(RECORDINGS_STORE);
      let pending = 0;
      const finishIfDone = () => { if (pending === 0) { /* completion resolves via tx.oncomplete */ } };
      for (const key of archiveKeys) {
        if (!isArchivedWeekKey(key)) continue;
        pending += 1;
        const req = weeksStore.get(prefixed(token, key));
        req.onsuccess = () => { if (req.result !== undefined) archivedWeeks[key] = req.result; };
        req.onerror = () => { try { tx.abort(); } catch { done({ ok: false, archivedWeeks: {}, recordings: {} }); } };
      }
      for (const id of recordingIds) {
        pending += 1;
        const req = recStore.get(prefixed(token, id));
        req.onsuccess = () => { if (req.result !== undefined) recordings[id] = req.result; };
        req.onerror = () => { try { tx.abort(); } catch { done({ ok: false, archivedWeeks: {}, recordings: {} }); } };
      }
      finishIfDone();
      tx.oncomplete = () => done({ ok: true, archivedWeeks, recordings });
      tx.onerror = () => done({ ok: false, archivedWeeks: {}, recordings: {} });
      tx.onabort = () => done({ ok: false, archivedWeeks: {}, recordings: {} });
    } catch { done({ ok: false, archivedWeeks: {}, recordings: {} }); }
  });
  closeDB(db);
  return result;
}

