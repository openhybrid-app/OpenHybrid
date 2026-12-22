// @ts-check
// =============================================================================
// GARMIN PERSONAL API BRIDGE (js/health/garmin-bridge.js)
//
// Talks to the Android JavascriptInterface `window.HybridGarminBridge`
// (android/.../GarminPersonalBridge.kt) with the same one-shot callback
// protocol as Health Connect:
//
//   bridge.getAvailabilityStatus()                        → 'AVAILABLE'|'DISABLED'|'NOT_SUPPORTED'
//   bridge.getStatus(callbackId)                          → { ok, configured, keyExpiresAt, ... }
//   bridge.saveApiKey(apiKey, callbackId)                 → { ok, configured, keyExpiresAt, ... }
//   bridge.clearCredentials(callbackId)                   → { ok }
//   bridge.sync(requestJson, callbackId)                  → { ok, results:[...], keyExpiresAt }
//   bridge.downloadActivity(activityId, callbackId)       → { ok, fileName, size, fitBase64 }
//
// Credentials NEVER enter appState or this module's persisted data: the API key
// is passed once to native (which stores it Keystore-encrypted) and bearer
// tokens stay inside the native client. Only non-sensitive sync results and
// connection metadata come back.
//
// Browser/PWA without the native hypothetical bridge degrades gracefully:
// isGarminBridgeAvailable() === false and no fake connected state is created.
// =============================================================================

import {
  applyGarminSyncResult,
  decodeBase64ToBytes,
  defaultGarminState,
  sanitizeGarminState,
} from './garmin-model.js';
import { extractGarminActivities, syncGarminActivities } from '../activities/garmin-ingest.js';
import { addDaysISO, localDayKey } from '../dates.js';

function bridge() {
  return (typeof window !== 'undefined') ? (/** @type {any} */ (window)).HybridGarminBridge : undefined;
}

/** True only when the native Garmin bridge is present AND enabled in this build. */
export function isGarminBridgeAvailable() {
  const b = bridge();
  if (!b || typeof b.getAvailabilityStatus !== 'function') return false;
  try { return b.getAvailabilityStatus() === 'AVAILABLE'; } catch { return false; }
}

/** 'AVAILABLE' | 'DISABLED' | 'NOT_SUPPORTED' | 'UNAVAILABLE'. */
export function getGarminBridgeAvailability() {
  const b = bridge();
  if (!b || typeof b.getAvailabilityStatus !== 'function') return 'NOT_SUPPORTED';
  try {
    const value = String(b.getAvailabilityStatus() || 'NOT_SUPPORTED');
    return ['AVAILABLE', 'DISABLED', 'NOT_SUPPORTED'].includes(value) ? value : 'NOT_SUPPORTED';
  } catch { return 'NOT_SUPPORTED'; }
}

if (typeof window !== 'undefined' && !(/** @type {any} */ (window)).__gmCB) {
  /** @type {any} */ (window).__gmCB = {};
}

let _cbSeq = 0;

function callBridge(method, invoke, { timeoutMs = 45000 } = {}) {
  return new Promise((resolve, reject) => {
    const b = bridge();
    if (!b || typeof b[method] !== 'function') { reject(new Error('bridge-unavailable')); return; }
    if (typeof window === 'undefined') { reject(new Error('bridge-unavailable')); return; }
    const w = /** @type {any} */ (window);
    if (!w.__gmCB) w.__gmCB = {};
    const id = `gm_${++_cbSeq}_${Date.now()}`;
    const timer = setTimeout(() => { delete w.__gmCB[id]; reject(new Error('bridge-timeout')); }, timeoutMs);
    w.__gmCB[id] = (jsonStr) => {
      clearTimeout(timer);
      delete w.__gmCB[id];
      try { resolve(jsonStr ? JSON.parse(jsonStr) : null); }
      catch { resolve(null); }
    };
    try { invoke(b, id); }
    catch (e) { clearTimeout(timer); delete w.__gmCB[id]; reject(e); }
  });
}

const STORAGE_CATEGORY = /^[a-z][a-z0-9-]{0,39}$/;

/** Reduce a native bridge failure to one stable sanitized code. Never echoes
 * raw native messages, credentials or tokens. */
function bridgeErrorCode(code, category) {
  const stable = String(code || '').trim().slice(0, 64);
  if (stable === 'token-storage-error') return stable;
  if (stable !== 'storage-error') return stable || 'key-rejected';
  const safeCategory = typeof category === 'string' && STORAGE_CATEGORY.test(category) ? category : '';
  return safeCategory ? `storage-${safeCategory}` : 'storage-error';
}

function ensureGarminState(state) {
  if (!state || typeof state !== 'object') throw new Error('missing-state');
  if (!state.garmin || typeof state.garmin !== 'object' || Array.isArray(state.garmin)) {
    state.garmin = defaultGarminState();
  }
  return state.garmin;
}

function applyNativeStatus(g, status, { preserveSyncError = true } = {}) {
  if (!status || typeof status !== 'object') return;
  g.configured = status.configured === true;
  g.keyExpiresAt = Number.isFinite(Number(status.keyExpiresAt)) ? Number(status.keyExpiresAt) : null;
  if (!g.configured) {
    g.connected = false;
    if (!preserveSyncError) g.lastError = null;
  }
  if (status.expired === true) {
    g.lastError = 'key-expired';
  }
}

/** Read native connection metadata (never the credential/key). */
export async function getGarminNativeStatus() {
  if (!isGarminBridgeAvailable()) return { ok: false, code: 'bridge-unavailable' };
  return callBridge('getStatus', (b, id) => b.getStatus(id));
}

/** Read metadata for the durable native background worker and staged handoff. */
export async function getGarminNativeSyncStatus() {
  if (!isGarminBridgeAvailable()) return { ok: false, code: 'bridge-unavailable' };
  const b = bridge();
  if (!b || typeof b.getSyncStatus !== 'function') return { ok: false, code: 'bridge-unavailable' };
  return callBridge('getSyncStatus', (br, id) => br.getSyncStatus(id), { timeoutMs: 15000 });
}

/** Push the non-sensitive sync scope to the native background worker. */
export async function configureGarminNativeSync({ syncHealth = true, syncActivities = true, days = 14, recentDays = 2, activityLimit = 100 } = {}) {
  if (!isGarminBridgeAvailable()) return { ok: false, code: 'bridge-unavailable' };
  const b = bridge();
  if (!b || typeof b.configureSync !== 'function') return { ok: false, code: 'bridge-unavailable' };
  try {
    return await callBridge('configureSync', (br, id) => br.configureSync(JSON.stringify({
      syncHealth: syncHealth !== false, syncActivities: syncActivities !== false,
      days: Math.max(1, Math.min(90, Math.round(Number(days) || 14))),
      recentDays: Math.max(0, Math.min(14, Math.round(Number(recentDays) || 2))),
      activityLimit: Math.max(1, Math.min(100, Math.round(Number(activityLimit) || 100))),
    }), id), { timeoutMs: 15000 });
  } catch { return { ok: false, code: 'bridge-timeout' }; }
}

/** Ask WorkManager to run a deferred native sync (network-gated). */
export async function scheduleGarminNativeSync(reason = 'background', delayMs = 0) {
  if (!isGarminBridgeAvailable()) return { ok: false, code: 'bridge-unavailable' };
  const b = bridge();
  if (!b || typeof b.scheduleSync !== 'function') return { ok: false, code: 'bridge-unavailable' };
  try {
    return await callBridge('scheduleSync', (br, id) => br.scheduleSync(String(reason || 'background'), String(Math.max(0, Math.round(Number(delayMs) || 0))), id), { timeoutMs: 15000 });
  } catch { return { ok: false, code: 'bridge-timeout' }; }
}

/** Cancel only the one-time deferred sync, leaving periodic work intact. */
export async function cancelGarminNativeScheduledSync() {
  if (!isGarminBridgeAvailable()) return { ok: false, code: 'bridge-unavailable' };
  const b = bridge();
  if (!b || typeof b.cancelScheduledSync !== 'function') return { ok: false, code: 'bridge-unavailable' };
  try { return await callBridge('cancelScheduledSync', (br, id) => br.cancelScheduledSync(id), { timeoutMs: 10000 }); }
  catch { return { ok: false, code: 'bridge-timeout' }; }
}

/** Acknowledge an applied durable stage id (only the exact pending stage clears). */
export async function ackGarminStagedSync(stagedId) {
  if (!isGarminBridgeAvailable()) return { ok: false, code: 'bridge-unavailable' };
  const b = bridge();
  if (!b || typeof b.ackStagedSync !== 'function') return { ok: false, code: 'bridge-unavailable' };
  try { return await callBridge('ackStagedSync', (br, id) => br.ackStagedSync(String(stagedId || ''), id), { timeoutMs: 15000 }); }
  catch { return { ok: false, code: 'bridge-timeout' }; }
}

/** Connect: hand the user's Personal API key directly to native storage.
 * The key is not returned, logged, saved to state or placed in the clipboard. */
export async function saveGarminApiKey(state, apiKey, save, { timeoutMs = 45000 } = {}) {
  if (!isGarminBridgeAvailable()) throw new Error('bridge-unavailable');
  const key = String(apiKey || '').trim();
  if (!key) throw new Error('empty-key');
  if (key.length > 512 || /\s/.test(key)) throw new Error('invalid-key');
  const g = ensureGarminState(state);
  const result = await callBridge('saveApiKey', (b, id) => b.saveApiKey(key, id), { timeoutMs });
  if (!result || result.ok !== true) {
    const code = bridgeErrorCode(result?.code, result?.category);
    g.lastError = code;
    if (result?.configured === true) {
      // The API key itself is stored; only the token cache failed.
      g.configured = true;
      g.connected = false;
    }
    if (typeof save === 'function') await save(true);
    throw new Error(code);
  }
  g.configured = true;
  g.connected = result.connected === true;
  g.keyExpiresAt = Number.isFinite(Number(result.keyExpiresAt)) ? Number(result.keyExpiresAt) : null;
  g.lastError = null;
  if (typeof save === 'function') await save(true);
  return { ok: true, configured: true, keyExpiresAt: state.garmin.keyExpiresAt };
}

/** Remove the credential and cached bearer token from native storage. Stored
 * historical Garmin readings stay until the owner explicitly deletes them. */
export async function clearGarminCredentials(state, save) {
  if (!isGarminBridgeAvailable()) throw new Error('bridge-unavailable');
  const g = ensureGarminState(state);
  let result;
  try {
    result = await callBridge('clearCredentials', (b, id) => b.clearCredentials(id), { timeoutMs: 15000 });
  } catch (err) {
    g.lastError = String(err?.message || 'disconnect-failed').slice(0, 64);
    if (typeof save === 'function') await save(true);
    throw err;
  }
  g.configured = false;
  g.connected = false;
  g.keyExpiresAt = null;
  g.lastError = null;
  g.lastAttemptAt = null;
  g.lastAutoAttemptAt = null;
  g.lastAutoSuccessAt = null;
  g.nextAutoSyncAt = null;
  g.consecutiveFailures = 0;
  g.pendingRecordings = [];
  if (result && result.ok === false) g.lastError = 'disconnect-failed';
  if (typeof save === 'function') await save(true);
  return { ok: !(result && result.ok === false) };
}

/** Remove imported Garmin health summaries and transient provider metadata.
 * Imported activities/recordings are history and are intentionally NOT
 * deleted here; the connected-services UI explains the separate per-activity
 * delete/detach controls. */
export function deleteGarminImportedHealthData(state) {
  const g = ensureGarminState(state);
  g.daily = {};
  g.fieldStatus = {};
  g.lastSync = null;
  g.historyFrom = null;
  return { ok: true };
}

/**
 * Apply one native sync payload (direct or staged) to canonical state and
 * ingest activities through the existing FIT/Garmin owner. Never stores
 * credentials or raw responses in appState.
 */
async function applyGarminSyncPayload(state, save, payload, opts = {}, context = {}) {
  const g = ensureGarminState(state);
  const syncHealth = opts.syncHealth !== false && g.syncHealth !== false;
  const syncActivities = opts.syncActivities !== false && g.syncActivities !== false;
  const now = Number.isFinite(Number(opts.now)) ? Number(opts.now) : Date.now();
  const applied = applyGarminSyncResult(state, payload, { now, includeHealth: opts.includeHealth !== false && syncHealth });
  if (!applied.ok) {
    if (payload?.code === 'storage-error') {
      g.lastError = bridgeErrorCode('storage-error', payload?.category);
      applied.reason = g.lastError;
    }
    if (typeof save === 'function') await save(true);
    return applied;
  }

  let collected = null;
  if (syncActivities && applied.activities != null) {
    collected = extractGarminActivities(applied.activities);
    const extra = typeof context.paginate === 'function' ? await context.paginate(collected) : [];
    if (Array.isArray(extra) && extra.length) collected = collected.concat(extra);
  }
  if (syncActivities && collected != null) {
    const complete = context.completeActivityList === true;
    const activitySummary = await syncGarminActivities(state, collected, {
      now: Date.now(),
      rangeStart: context.rangeStart,
      rangeEnd: context.rangeEnd,
      completeActivityList: complete,
      maxDownloads: opts.maxDownloads,
      saveState: save,
    });
    applied.activitiesSummary = activitySummary;
  }

  if (isRecordState(state.garmin)) {
    state.garmin.connected = true;
    state.garmin.configured = true;
    state.garmin.lastSync = now;
    state.garmin.lastError = null;
    state.garmin = sanitizeGarminState(state.garmin, { preserveConnection: true });
  }
  if (typeof save === 'function') await save(true);
  if (typeof document !== 'undefined') {
    try { document.dispatchEvent(new CustomEvent('app:garmin-synced', { detail: { source: 'sync' } })); } catch { /* non-browser host */ }
  }
  return applied;
}

/**
 * Pull Garmin health summaries and activity summaries over a date range.
 * Nightly sync defaults to 30 days; the owner can request a 90/365-day
 * historical import from Connected services.
 *
 * @param {any} state
 * @param {(suppressToast?: boolean) => any} [save]
 * @param {{ days?: number, today?: string|Date, syncHealth?: boolean, syncActivities?: boolean, activityStart?: number, activityLimit?: number, recentDays?: number, timeoutMs?: number, maxActivityPages?: number, maxDownloads?: number, now?: number }} [opts]
 */
export async function syncGarmin(state, save, opts = {}) {
  if (!isGarminBridgeAvailable()) throw new Error('bridge-unavailable');
  const g = ensureGarminState(state);
  const days = Math.max(1, Math.min(400, Math.round(Number(opts.days) || 30)));
  const endDate = opts.today instanceof Date
    ? localDayKey(opts.today)
    : (typeof opts.today === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(opts.today) ? opts.today : localDayKey(new Date()));
  const startDate = addDaysISO(endDate, -(days - 1));
  const syncHealth = opts.syncHealth !== false && g.syncHealth !== false;
  const syncActivities = opts.syncActivities !== false && g.syncActivities !== false;
  const activityLimit = Math.max(1, Math.min(100, Math.round(Number(opts.activityLimit) || 50)));
  const firstStart = Math.max(0, Math.round(Number(opts.activityStart) || 0));
  const timeoutMs = Math.max(30000, Number(opts.timeoutMs) || 240000);
  const request = {
    startDate,
    endDate,
    health: syncHealth,
    activities: syncActivities,
    activityStart: firstStart,
    activityLimit,
    recentDays: Math.max(0, Math.min(14, Math.round(Number(opts.recentDays ?? (days >= 30 ? 7 : 0)) || 0))),
  };
  const payload = await callBridge(
    'sync',
    (b, id) => b.sync(JSON.stringify(request), id),
    { timeoutMs },
  );
  const context = {
    rangeStart: startDate,
    rangeEnd: endDate,
    completeActivityList: false,
    paginate: syncActivities ? async (initial) => {
      const extra = [];
      let page = 1;
      let lastCount = initial.length;
      let offset = firstStart + activityLimit;
      const maxPages = Math.max(1, Math.min(10, Math.round(Number(opts.maxActivityPages) || 10)));
      let complete = lastCount < activityLimit;
      while (!complete && page < maxPages) {
        const pagePayload = await callBridge(
          'sync',
          (b, id) => b.sync(JSON.stringify({
            startDate, endDate, health: false, activities: true,
            activityStart: offset, activityLimit, recentDays: 0,
          }), id),
          { timeoutMs },
        );
        if (!pagePayload || pagePayload.ok !== true) break;
        const pageResult = Array.isArray(pagePayload.results)
          ? pagePayload.results.find((result) => result && result.endpoint === 'activities' && Number(result.status) >= 200 && Number(result.status) < 300)
          : null;
        const pageItems = extractGarminActivities(pageResult?.body);
        extra.push(...pageItems);
        lastCount = pageItems.length;
        complete = lastCount < activityLimit;
        offset += activityLimit;
        page += 1;
      }
      if (activityLimit > 0 && page === maxPages && lastCount >= activityLimit) complete = false;
      context.completeActivityList = complete;
      return extra;
    } : null,
  };
  return applyGarminSyncPayload(state, save, payload, {
    ...opts, syncHealth, syncActivities, now: Number.isFinite(Number(opts.now)) ? Number(opts.now) : Date.now(),
  }, context);
}

/** Drain a bounded encrypted stage produced by the native background worker. */
export async function drainGarminStagedSync(state, save, opts = {}) {
  if (!isGarminBridgeAvailable()) return { ok: false, code: 'bridge-unavailable', applied: false };
  const b = bridge();
  if (!b || typeof b.readStagedSync !== 'function') return { ok: true, applied: false };
  let staged;
  try {
    staged = await callBridge('readStagedSync', (br, id) => br.readStagedSync(id), { timeoutMs: 60000 });
  } catch (error) {
    return { ok: false, code: String(error?.message || 'staged-read-failed').slice(0, 64), applied: false };
  }
  if (!staged || staged.ok === false) {
    return { ok: false, code: String(staged?.code || 'staged-read-failed').slice(0, 64), applied: false };
  }
  if (staged.empty === true || !Array.isArray(staged.results) || !staged.results.length) {
    return { ok: true, applied: false };
  }
  const request = isRecordState(staged.request) ? staged.request : {};
  const payload = { ...staged, ok: true };
  const result = await applyGarminSyncPayload(state, save, payload, {
    syncHealth: request.health !== false,
    syncActivities: request.activities !== false,
    includeHealth: request.health !== false,
    maxDownloads: opts.maxDownloads,
    now: Number.isFinite(Number(staged.stagedAt)) ? Number(staged.stagedAt) : Date.now(),
  }, {
    rangeStart: typeof request.startDate === 'string' ? request.startDate : undefined,
    rangeEnd: typeof request.endDate === 'string' ? request.endDate : undefined,
    completeActivityList: false,
  });
  if (result?.ok === true && staged.id) await ackGarminStagedSync(staged.id);
  return { ...result, applied: true, stagedId: staged.id || null, stagedAt: Number.isFinite(Number(staged.stagedAt)) ? Number(staged.stagedAt) : null };
}

function isRecordState(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

/** Download one original Garmin activity file (ZIP containing FIT bytes). */
export async function downloadGarminActivityFile(activityId, { timeoutMs = 90000 } = {}) {
  if (!isGarminBridgeAvailable()) throw new Error('bridge-unavailable');
  const id = String(activityId || '');
  if (!/^[0-9]{1,24}$/.test(id)) throw new Error('invalid-activity-id');
  const result = await callBridge(
    'downloadActivity',
    (b, cbId) => b.downloadActivity(id, cbId),
    { timeoutMs },
  );
  if (!result || result.ok !== true) throw new Error(String(result?.code || 'download-failed').slice(0, 64));
  return result;
}

/** Decode a native base64 FIT payload to bytes for the existing FIT engine. */
export function decodeGarminFitBase64(base64) {
  return decodeBase64ToBytes(base64);
}
