// @ts-check
// =============================================================================
// OPTIONAL ENCRYPTED REMOTE BACKUPS (Android native bridge + browser session)
//
// Android is the complete implementation: credentials and the backup password
// are sealed by Android Keystore in native private storage, WebDAV traffic runs
// through native networking, and a staged encrypted archive is uploaded by a
// WorkManager worker. JavaScript never receives the WebDAV password and only
// reads the backup password into memory for the in-flight encryption.
//
// In a browser there is no persistent credential store and no background
// execution. A session-only configuration allows manual Test connection,
// Back up now, Restore and Delete using fetch; automatic scheduled backups are
// Android-only because browsers cannot reliably run network work in the
// background (and CORS may block a self-hosted server entirely).
// =============================================================================
import {
  getAllRouteRecords, getAllActivityStreamKeys, getAllActivityStreams,
  iterateActivityStreamBatches,
} from '../db.js';
import { APP_VERSION } from '../constants.js';
import { stripDeviceLocalMapConsentForExport } from '../map/map-preferences.js';
import { todayKey, localDayKey } from '../dates.js';
import { weekStartOf } from '../analytics/weekly-aggregate.js';
import { isRecoveryGatePending } from '../state/recovery-gate.js';
import {
  buildBackupPreview, normalizeBackupKind, snapshotFingerprint, snapshotStats,
  snapshotStateLooksIntact,
} from './backup-coverage.js';
import { assessDataLossGuard } from './backup-guard.js';
import {
  normalizeRetentionSettings, remoteBackupFilename, parseRemoteBackupName,
} from './backup-retention.js';
import {
  buildEncryptedBackupBytes, validateNewBackupPassword, writeEncryptedBackupArchive,
} from './backup-crypto.js';
import {
  createWebDavClient, validateWebDavConfig, publicWebDavConfig, describeWebDavError,
  WebDavError,
} from './webdav.js';

let callbackSeq = 0;
let _cachedRemoteStatus = null;
let _getState = null;
let _remoteInitialized = false;
let _remoteInFlight = null;

/** @type {{ config: any, prefs: any, lastSuccessAt: string|null, lastAttemptAt: string|null, lastError: string|null, lastErrorCode: string|null, lastUploadedName: string|null, lastStats: any, lastFingerprint: string|null, pendingUpload: boolean, pendingName: string|null } } */
const browserSession = {
  config: null,
  prefs: { schedule: 'off', wifiOnly: true, chargingOnly: false, retention: normalizeRetentionSettings({}) },
  lastSuccessAt: null,
  lastAttemptAt: null,
  lastError: null,
  lastErrorCode: null,
  lastUploadedName: null,
  lastStats: null,
  lastFingerprint: null,
  pendingUpload: false,
  pendingName: null,
};

function runtimeDefaults() {
  return {
    window: typeof window !== 'undefined' ? window : undefined,
    setTimeout: typeof setTimeout === 'function' ? setTimeout : undefined,
    clearTimeout: typeof clearTimeout === 'function' ? clearTimeout : undefined,
  };
}

function scheduleTimeout(runtime, callback, delay) {
  const timer = runtime.setTimeout;
  if (typeof timer !== 'function') return undefined;
  return Reflect.apply(timer, runtime.window || globalThis, [callback, delay]);
}

function cancelTimeout(runtime, timerId) {
  const clear = runtime.clearTimeout;
  if (typeof clear === 'function' && timerId !== undefined) {
    Reflect.apply(clear, runtime.window || globalThis, [timerId]);
  }
}

/** @param {Partial<ReturnType<typeof runtimeDefaults>>} [providedRuntime] */
export function remoteBackupSupported(providedRuntime = {}) {
  const runtime = { ...runtimeDefaults(), ...providedRuntime };
  const bridge = runtime.window?.HybridRemoteBackupBridge;
  return !!(bridge && typeof bridge.getStatus === 'function');
}

function nativeBridge(runtime) {
  const bridge = runtime.window?.HybridRemoteBackupBridge;
  if (!bridge || typeof bridge.getStatus !== 'function') return null;
  return bridge;
}

/** @param {string} method @param {any[]} args @param {any} runtime @param {number} [timeoutMs] */
function remoteCall(method, args, runtime, timeoutMs = 120000) {
  const win = runtime.window;
  const bridge = win?.HybridRemoteBackupBridge;
  if (!bridge || typeof bridge[method] !== 'function') {
    return Promise.resolve({ status: 'error', code: 'unavailable', message: 'Remote backup is unavailable on this device.' });
  }
  if (!win.__remoteBackupCB) win.__remoteBackupCB = {};
  const callbackId = `remote_${++callbackSeq}_${Date.now().toString(36)}`;
  return new Promise((resolve) => {
    let finished = false;
    const finish = (result) => {
      if (finished) return;
      finished = true;
      cancelTimeout(runtime, timer);
      try { delete win.__remoteBackupCB[callbackId]; } catch { /* ignore */ }
      resolve(result && typeof result === 'object' ? result : { status: 'error', code: 'invalid-response', message: 'Android returned an invalid remote backup result.' });
    };
    const timer = scheduleTimeout(runtime, () => finish({ status: 'error', code: 'timeout', retryable: true, message: 'The remote backup request timed out. It may still finish in the background.' }), timeoutMs);
    win.__remoteBackupCB[callbackId] = (json) => {
      try { finish(JSON.parse(json || '{}')); }
      catch { finish({ status: 'error', code: 'invalid-response', message: 'Android returned an invalid remote backup result.' }); }
    };
    try { Reflect.apply(bridge[method], bridge, [...args, callbackId]); }
    catch (error) { finish({ status: 'error', code: 'native-error', message: error instanceof Error ? error.message : 'Remote backup failed.' }); }
  });
}

function intOr(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.trunc(n) : fallback;
}

function normalizeLastStats(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const stats = {
    workouts: intOr(raw.workouts), activities: intOr(raw.activities), routes: intOr(raw.routes),
    streams: intOr(raw.streams), recordings: intOr(raw.recordings), sets: intOr(raw.sets),
  };
  if (raw.dateRange && typeof raw.dateRange === 'object') {
    stats.dateRange = {
      from: typeof raw.dateRange.from === 'string' ? raw.dateRange.from : null,
      to: typeof raw.dateRange.to === 'string' ? raw.dateRange.to : null,
    };
  }
  return stats;
}

function normalizePreferences(raw = {}) {
  /** @type {any} */
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  return {
    schedule: ['off', 'daily', 'weekly'].includes(source.schedule) ? source.schedule : 'off',
    wifiOnly: source.wifiOnly !== false,
    chargingOnly: source.chargingOnly === true,
    retention: normalizeRetentionSettings(source.retention),
  };
}

function normalizeRemoteStatus(raw, platform) {
  /** @type {any} */
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const prefs = normalizePreferences(source);
  return {
    ...source,
    status: typeof source.status === 'string' ? source.status : 'ready',
    available: source.available !== false,
    platform,
    autoSupported: platform === 'android',
    configured: source.configured === true,
    url: typeof source.url === 'string' ? source.url : '',
    host: typeof source.host === 'string' ? source.host : '',
    username: typeof source.username === 'string' ? source.username : '',
    folder: typeof source.folder === 'string' ? source.folder : '',
    ...prefs,
    hasBackupPassword: source.hasBackupPassword === true,
    lastSuccessAt: typeof source.lastSuccessAt === 'string' ? source.lastSuccessAt : null,
    lastAttemptAt: typeof source.lastAttemptAt === 'string' ? source.lastAttemptAt : null,
    lastError: typeof source.lastError === 'string' ? source.lastError.slice(0, 400) : null,
    lastErrorCode: typeof source.lastErrorCode === 'string' ? source.lastErrorCode.slice(0, 80) : null,
    lastUploadedName: typeof source.lastUploadedName === 'string' ? source.lastUploadedName : null,
    lastStats: normalizeLastStats(source.lastStats),
    lastFingerprint: typeof source.lastFingerprint === 'string' ? source.lastFingerprint : null,
    pendingUpload: source.pendingUpload === true,
    pendingName: typeof source.pendingName === 'string' ? source.pendingName : null,
    scheduleDue: source.scheduleDue === true,
  };
}

function browserStatus() {
  if (!browserSession.config) {
    return normalizeRemoteStatus({
      status: 'ready', available: true, configured: false,
      ...browserSession.prefs,
    }, 'browser');
  }
  const pub = publicWebDavConfig(browserSession.config);
  return normalizeRemoteStatus({
    status: 'ready', available: true, configured: true,
    ...pub,
    ...browserSession.prefs,
    hasBackupPassword: !!browserSession.config.backupPassword,
    lastSuccessAt: browserSession.lastSuccessAt,
    lastAttemptAt: browserSession.lastAttemptAt,
    lastError: browserSession.lastError,
    lastErrorCode: browserSession.lastErrorCode,
    lastUploadedName: browserSession.lastUploadedName,
    lastStats: browserSession.lastStats,
    lastFingerprint: browserSession.lastFingerprint,
    pendingUpload: false,
    pendingName: null,
    scheduleDue: false,
  }, 'browser');
}

/** @param {Partial<ReturnType<typeof runtimeDefaults>>} [providedRuntime] */
/** @param {any} [providedRuntime] */
export async function getRemoteBackupStatus(providedRuntime = {}) {
  const runtime = { ...runtimeDefaults(), ...providedRuntime };
  let status;
  if (nativeBridge(runtime)) {
    const result = await remoteCall('getStatus', [], runtime, 15000);
    if (result?.status === 'error' && result.configured === undefined) {
      status = normalizeRemoteStatus({ status: 'error', available: true, configured: false, lastError: result.message || 'Could not check remote backup.', lastErrorCode: result.code || 'status-failed' }, 'android');
    } else {
      status = normalizeRemoteStatus(result, 'android');
    }
  } else {
    status = browserStatus();
  }
  _cachedRemoteStatus = status;
  return status;
}

/** Synchronous last-known remote status for initial Settings rendering. */
export function cachedRemoteBackupStatus() {
  return _cachedRemoteStatus;
}

/** @param {any} runtime @param {any} [options] */
function browserClientOptions(runtime, options = {}) {
  return {
    fetchImpl: options.fetchImpl || runtime.window?.fetch?.bind(runtime.window) || runtime.fetchImpl,
    allowInsecureLocal: options.allowInsecureLocal === true || runtime.allowInsecureLocal === true,
    timeoutMs: options.timeoutMs,
    uploadTimeoutMs: options.uploadTimeoutMs,
    maxResponseBytes: options.maxResponseBytes,
    maxBackupBytes: options.maxBackupBytes,
  };
}

/**
 * Save/update remote configuration. Android seals credentials + backup password
 * in native Keystore-backed storage; the browser keeps them in memory only for
 * this page session.
 */
/** @param {any} [input] @param {any} [providedRuntime] */
export async function configureRemoteBackup(input = {}, providedRuntime = {}) {
  const runtime = { ...runtimeDefaults(), ...providedRuntime };
  const bridge = nativeBridge(runtime);
  if (bridge) {
    const payload = {
      url: input.url, username: input.username, password: input.password, folder: input.folder,
      backupPassword: input.backupPassword,
      schedule: input.schedule, wifiOnly: input.wifiOnly, chargingOnly: input.chargingOnly,
      retention: normalizeRetentionSettings(input.retention),
    };
    if (payload.password) validateWebDavConfig({ url: input.url, username: input.username, password: input.password, folder: input.folder });
    if (payload.backupPassword) {
      const check = validateNewBackupPassword(payload.backupPassword);
      if (!check.ok) return { status: 'error', code: 'weak-password', message: check.message };
    }
    const result = await remoteCall('configure', [JSON.stringify(payload)], runtime, 30000);
    return result?.status === 'error' ? result : normalizeRemoteStatus(result, 'android');
  }
  try {
    const existing = browserSession.config;
    const password = input.password || (existing && input.url === existing.url && input.username === existing.username ? existing.password : '');
    const backupPassword = input.backupPassword || (existing ? existing.backupPassword : '');
    const validated = validateWebDavConfig({ ...input, password }, { allowInsecureLocal: runtime.allowInsecureLocal === true });
    const pwdCheck = validateNewBackupPassword(backupPassword);
    if (!pwdCheck.ok) return { status: 'error', code: 'weak-password', message: pwdCheck.message };
    browserSession.config = { ...validated, backupPassword };
    browserSession.prefs = normalizePreferences({
      schedule: input.schedule, wifiOnly: input.wifiOnly, chargingOnly: input.chargingOnly, retention: input.retention,
    });
    return browserStatus();
  } catch (error) {
    return { status: 'error', code: error instanceof WebDavError ? error.code : 'invalid-config', message: describeWebDavError(error) };
  }
}

/** @param {any} [input] @param {any} [providedRuntime] */
export async function updateRemoteBackupPreferences(input = {}, providedRuntime = {}) {
  const runtime = { ...runtimeDefaults(), ...providedRuntime };
  const prefs = normalizePreferences(input);
  if (nativeBridge(runtime)) {
    const result = await remoteCall('updatePrefs', [JSON.stringify(prefs)], runtime, 15000);
    return result?.status === 'error' ? result : normalizeRemoteStatus(result, 'android');
  }
  if (!browserSession.config) return { status: 'error', code: 'not-configured', message: 'Connect a backup server first.' };
  browserSession.prefs = prefs;
  return browserStatus();
}

export async function disconnectRemoteBackup(providedRuntime = {}) {
  const runtime = { ...runtimeDefaults(), ...providedRuntime };
  if (nativeBridge(runtime)) return remoteCall('clearConfig', [], runtime, 15000);
  browserSession.config = null;
  browserSession.lastSuccessAt = null;
  browserSession.lastAttemptAt = null;
  browserSession.lastError = null;
  browserSession.lastErrorCode = null;
  browserSession.lastUploadedName = null;
  browserSession.lastStats = null;
  browserSession.lastFingerprint = null;
  browserSession.pendingUpload = false;
  browserSession.pendingName = null;
  return browserStatus();
}

/**
 * Test a connection. `input` may carry form values before saving; when omitted
 * on Android the saved configuration is used. Credentials are never persisted
 * by a test.
 */
export async function testRemoteConnection(input = null, providedRuntime = {}, options = {}) {
  const runtime = { ...runtimeDefaults(), ...providedRuntime };
  if (nativeBridge(runtime)) {
    const payload = input && typeof input === 'object' ? JSON.stringify(input) : '';
    const result = await remoteCall('testConnection', [payload], runtime, 45000);
    if (result.status === 'ok' || result.ok === true) {
      return { ok: true, status: 'ok', ...result };
    }
    return {
      ok: false, status: 'error',
      code: result.code || result.status || 'error',
      message: result.message || 'Could not connect to the WebDAV server.',
      retryable: result.retryable === true,
    };
  }
  try {
    const configInput = input && typeof input === 'object'
      ? {
        url: input.url,
        username: input.username,
        password: input.password || (browserSession.config
          && input.url === browserSession.config.url && input.username === browserSession.config.username
          ? browserSession.config.password : ''),
        folder: input.folder,
      }
      : (browserSession.config ? {
        url: browserSession.config.url, username: browserSession.config.username,
        password: browserSession.config.password, folder: browserSession.config.folder,
      } : null);
    if (!configInput) return { ok: false, status: 'error', code: 'not-configured', message: 'Enter the WebDAV connection details first.' };
    const client = createWebDavClient(configInput, browserClientOptions(runtime, options));
    const result = await client.testConnection();
    return { ok: true, status: 'ok', ...result };
  } catch (error) {
    return {
      ok: false, status: 'error',
      code: error instanceof WebDavError ? error.code : 'error',
      message: describeWebDavError(error),
      retryable: error instanceof WebDavError ? error.retryable : false,
    };
  }
}

/** @param {any} runtime @param {{ config?: any, fetchImpl?: any }} [options] */
async function browserClientFor(runtime, options = {}) {
  if (!browserSession.config) throw new WebDavError('not-configured', 'Connect a backup server first.');
  const config = options.config || browserSession.config;
  return createWebDavClient(config, browserClientOptions(runtime, options));
}

export async function listRemoteBackups(providedRuntime = {}, options = {}) {
  const runtime = { ...runtimeDefaults(), ...providedRuntime };
  if (nativeBridge(runtime)) {
    const result = await remoteCall('listBackups', [], runtime, 45000);
    if (result.status === 'error' && result.ok !== true) {
      return { ok: false, status: 'error', backups: [], code: result.code || 'error', message: result.message || 'Could not list remote backups.' };
    }
    const backups = Array.isArray(result.backups) ? result.backups.map((entry) => {
      const parsed = parseRemoteBackupName(entry?.name);
      if (!parsed) return null;
      return {
        name: parsed.name, kind: parsed.kind, managed: parsed.managed, protected: parsed.protected,
        size: Number.isFinite(Number(entry.size)) ? Number(entry.size) : null,
        lastModified: typeof entry.lastModified === 'string' ? entry.lastModified : null,
        timestamp: parsed.timestamp,
        at: parsed.at.toISOString(),
      };
    }).filter(Boolean) : [];
    backups.sort((a, b) => b.timestamp - a.timestamp || a.name.localeCompare(b.name));
    return { ok: true, status: 'ok', backups };
  }
  try {
    const client = await browserClientFor(runtime, options);
    const backups = await client.listBackups();
    return { ok: true, status: 'ok', backups };
  } catch (error) {
    return {
      ok: false, status: 'error', backups: [],
      code: error instanceof WebDavError ? error.code : 'error',
      message: describeWebDavError(error),
      retryable: error instanceof WebDavError ? error.retryable : false,
    };
  }
}

export async function deleteRemoteBackup(name, providedRuntime = {}, options = {}) {
  const runtime = { ...runtimeDefaults(), ...providedRuntime };
  const parsed = parseRemoteBackupName(name);
  if (!parsed) return { ok: false, status: 'error', code: 'invalid-name', message: 'Only identified OpenHybrid backups can be deleted.' };
  if (nativeBridge(runtime)) {
    const result = await remoteCall('deleteBackup', [parsed.name], runtime, 30000);
    return result.status === 'deleted' || result.ok === true
      ? { ok: true, status: 'deleted', name: parsed.name }
      : { ok: false, status: 'error', code: result.code || 'error', message: result.message || 'Could not delete that remote backup.' };
  }
  try {
    const client = await browserClientFor(runtime, options);
    await client.deleteBackup(parsed.name);
    return { ok: true, status: 'deleted', name: parsed.name };
  } catch (error) {
    return {
      ok: false, status: 'error',
      code: error instanceof WebDavError ? error.code : 'error',
      message: describeWebDavError(error),
    };
  }
}

function bytesToBase64(bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, /** @type {any} */ (bytes.subarray(i, i + chunk)));
  }
  return btoa(binary);
}

function base64ToBytes(text) {
  const binary = atob(String(text || ''));
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

/** Random-access source backed by an Android-downloaded private cache file. */
function nativeFileSource(token, size, runtime) {
  return {
    size,
    async readRange(start, end) {
      const s = Math.max(0, Math.trunc(Number(start)));
      const e = Math.min(size, Math.trunc(Number(end)));
      if (!Number.isSafeInteger(s) || !Number.isSafeInteger(e) || s < 0 || e < s) {
        throw new WebDavError('out-of-range', 'The requested backup range is invalid.');
      }
      if (s === e) return new Uint8Array(0);
      const out = new Uint8Array(e - s);
      let at = 0;
      while (s + at < e) {
        const length = Math.min(256 * 1024, e - (s + at));
        const result = await remoteCall('readDownloadedBackupChunk', [token, s + at, length], runtime, 30000);
        if (result.status !== 'ok' || typeof result.data !== 'string') {
          throw new WebDavError('unreadable-source', result.message || 'The downloaded backup could not be read.');
        }
        const piece = base64ToBytes(result.data);
        if (!piece.length || piece.length > length) {
          throw new WebDavError('unreadable-source', 'The downloaded backup returned an invalid chunk.');
        }
        out.set(piece.subarray(0, Math.min(piece.length, out.length - at)), at);
        at += Math.min(piece.length, out.length - at);
      }
      return out;
    },
  };
}

/**
 * Download a remote backup and return a random-access source suitable for the
 * archive/encrypted readers. Call `release()` when finished to delete the
 * private native cache file.
 */
export async function openRemoteBackupSource(name, providedRuntime = {}, options = {}) {
  const runtime = { ...runtimeDefaults(), ...providedRuntime };
  const parsed = parseRemoteBackupName(name);
  if (!parsed) throw new WebDavError('invalid-name', 'That remote file is not an OpenHybrid backup.');
  if (nativeBridge(runtime)) {
    const result = await remoteCall('downloadBackup', [parsed.name], runtime, 300000);
    if (result.status !== 'ready' || !result.token || !Number.isSafeInteger(Number(result.size)) || Number(result.size) <= 0) {
      throw new WebDavError(result.code || 'error', result.message || 'The remote backup could not be downloaded.');
    }
    const token = String(result.token);
    const size = Number(result.size);
    const source = nativeFileSource(token, size, runtime);
    let released = false;
    return {
      name: parsed.name, size, kind: parsed.kind, source, platform: 'android',
      release: async () => {
        if (released) return;
        released = true;
        await remoteCall('releaseDownloadedBackup', [token], runtime, 10000).catch(() => null);
      },
    };
  }
  const client = await browserClientFor(runtime, options);
  const downloaded = await client.downloadBackup(parsed.name, { maxBytes: options.maxBytes });
  return {
    name: parsed.name, size: downloaded.size, kind: parsed.kind,
    source: downloaded.source, platform: 'browser',
    release: async () => {},
  };
}

export async function releaseDownloadedBackup(token, providedRuntime = {}) {
  const runtime = { ...runtimeDefaults(), ...providedRuntime };
  if (!nativeBridge(runtime) || !token) return { status: 'ok' };
  return remoteCall('releaseDownloadedBackup', [String(token)], runtime, 10000);
}

function cloneBackupState(state) {
  try { return stripDeviceLocalMapConsentForExport(JSON.parse(JSON.stringify(state))); }
  catch { return null; }
}

function depsAppVersion(options) {
  return typeof options?.appVersion === 'string' && options.appVersion ? options.appVersion : APP_VERSION;
}

function safeMessage(error, fallback) {
  if (error instanceof WebDavError) return error.message;
  if (error instanceof Error && error.message) {
    // Never allow a password-shaped field to leak through a generic error.
    return error.message.replace(/password\s*[:=]\s*\S+/gi, 'password [redacted]').slice(0, 400);
  }
  return fallback;
}

/**
 * Capture a coherent snapshot and write an encrypted remote backup.
 * Android stages a native temp file and queues the WorkManager upload; the
 * browser encrypts in memory and uploads with fetch.
 *
 * @param {any} state
 * @param {{
 *   runtime?: Partial<ReturnType<typeof runtimeDefaults>>,
 *   force?: boolean,
 *   allowReduction?: boolean,
 *   backupKind?: 'compact'|'comprehensive',
 *   kind?: 'auto'|'manual'|'protected',
 *   reason?: string,
 *   state?: any,
 *   now?: Date,
 *   appVersion?: string,
 *   getRoutes?: () => Promise<any[]>,
 *   getStreamKeys?: () => Promise<any[]>,
 *   streamBatches?: AsyncIterable<any[]>|Iterable<any[]>,
 *   streams?: any[],
 *   getStreams?: () => Promise<any[]>,
 *   missingStreamRefs?: number,
 *   iterations?: number,
 *   chunkSize?: number,
 *   cryptoLimits?: any,
 *   signal?: AbortSignal,
 *   onProgress?: (event: any) => void,
 *   fetchImpl?: any,
 *   allowInsecureLocal?: boolean,
 *   getBackupPassword?: () => string,
 * }} [options]
 */
export async function runRemoteBackup(state, options = {}) {
  if (_remoteInFlight) return _remoteInFlight;
  _remoteInFlight = (async () => {
    const runtime = { ...runtimeDefaults(), ...(options.runtime || {}) };
    const android = !!nativeBridge(runtime);
    if (!android && !browserSession.config) {
      return { status: 'not-configured', message: 'Connect a backup server first.' };
    }
    if (isRecoveryGatePending()) {
      return { status: 'blocked', message: 'Restore or set up your profile before writing a backup.' };
    }
    const status = android ? await getRemoteBackupStatus(runtime) : browserStatus();
    if (!status.configured) return { status: 'not-configured', message: 'Connect a backup server first.' };
    if (!android && status.pendingUpload) return { status: 'pending', pending: true, message: 'A backup is already waiting to upload.' };
    if (android && !options.force && status.pendingUpload) {
      return { status: 'pending', pending: true, message: 'A backup is already waiting to upload.' };
    }
    const sourceState = options.state || state;
    if (!sourceState) return { status: 'error', code: 'invalid-snapshot', message: 'Training data is not ready.' };
    const snapshot = cloneBackupState(sourceState);
    const backupKind = normalizeBackupKind(options.backupKind || 'comprehensive');
    const comprehensive = backupKind === 'comprehensive';
    const previous = status.lastStats;
    const now = options.now instanceof Date && !Number.isNaN(options.now.getTime()) ? options.now : new Date();
    const createdAt = now.toISOString();
    const appVersion = depsAppVersion(options);
    const kind = options.kind === 'manual' || options.kind === 'protected' ? options.kind : 'auto';
    const reason = typeof options.reason === 'string' && /^[a-z][a-z-]{0,31}$/.test(options.reason) ? options.reason : 'manual';

    let routeRecords = null;
    let streamKeys = null;
    let streamCount = 0;
    try {
      if (comprehensive) {
        routeRecords = await (options.getRoutes || getAllRouteRecords)();
        if (!Array.isArray(routeRecords)) {
          return { status: 'error', code: 'incomplete-read', message: 'GPS routes could not be read; no backup was written.' };
        }
        if (Array.isArray(options.streams)) {
          streamKeys = options.streams.map((stream) => stream?.id).filter(Boolean);
        } else {
          streamKeys = await (options.getStreamKeys || getAllActivityStreamKeys)();
          if (!Array.isArray(streamKeys)) {
            return { status: 'error', code: 'incomplete-read', message: 'Activity sensor streams could not be read; no backup was written.' };
          }
        }
        streamCount = streamKeys.length;
      }
    } catch (error) {
      return { status: 'error', code: 'incomplete-read', message: safeMessage(error, 'GPS routes or sensor streams could not be read; no backup was written.') };
    }

    const recordingCount = snapshotStats(snapshot || {}).recordings;
    const currentStats = snapshotStats(snapshot || {}, {
      routeCount: comprehensive ? routeRecords.length : (previous?.routes ?? 0),
      streamCount: comprehensive ? streamCount : (previous?.streams ?? 0),
      recordingCount,
    });
    const intact = snapshotStateLooksIntact(snapshot);
    const guard = assessDataLossGuard({
      current: currentStats,
      previous,
      allowReduction: options.allowReduction === true,
      completeRead: true,
      stateValid: intact,
      backupKind,
      missingStreamRefs: options.missingStreamRefs || 0,
    });
    if (!guard.allow) {
      return {
        status: 'blocked-data-loss',
        code: guard.code,
        message: guard.message,
        guard,
        previous: guard.previous,
        current: guard.current,
      };
    }
    const fingerprint = snapshotFingerprint(snapshot, {
      routeCount: currentStats.routes,
      streamCount: currentStats.streams,
      recordingCount,
    });
    if (!options.force && status.lastFingerprint === fingerprint && status.lastSuccessAt && !status.pendingUpload) {
      return { status: 'current', message: 'No meaningful changes since the last backup.', fingerprint };
    }
    const preview = buildBackupPreview(snapshot, {
      backupKind,
      routeCount: comprehensive ? routeRecords.length : currentStats.routes,
      streamCount: comprehensive ? streamCount : currentStats.streams,
      recordingCount,
      createdAt,
      appVersion,
    });
    const filename = remoteBackupFilename({ kind, now });

    if (android) {
      const passwordResult = await remoteCall('getBackupPassword', [], runtime, 10000);
      const backupPassword = passwordResult?.password;
      if (typeof backupPassword !== 'string' || !backupPassword) {
        return { status: 'error', code: 'password-missing', message: 'The backup password is unavailable. Reconnect the server to set it again.' };
      }
      const meta = {
        filename, kind, backupKind, reason, fingerprint,
        stats: currentStats, createdAt, appVersion,
        dayKey: localDayKey(now), weekKey: weekStartOf(localDayKey(now)),
        routeCount: preview.routes, streamCount: preview.streams,
      };
      const begin = await remoteCall('beginRemoteBackup', [JSON.stringify(meta)], runtime, 30000);
      if (begin.status !== 'ready' || !begin.transferId) {
        return { status: 'error', code: begin.code || 'staging-failed', message: begin.message || 'Could not prepare the encrypted backup upload.' };
      }
      const transferId = String(begin.transferId);
      const sink = {
        async write(bytes) {
          const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
          for (let at = 0; at < data.length; at += 256 * 1024) {
            const piece = data.subarray(at, Math.min(data.length, at + 256 * 1024));
            const res = await remoteCall('writeRemoteBackupChunk', [transferId, bytesToBase64(piece)], runtime, 120000);
            if (res.status !== 'written') {
              const error = new Error(res.message || 'Could not write the encrypted backup staging file.');
              /** @type {any} */ (error).code = res.code || 'write-failed';
              throw error;
            }
          }
        },
      };
      try {
        const writeDeps = {
          backupKind,
          preview,
          appVersion,
          now: createdAt,
          onProgress: options.onProgress,
          signal: options.signal,
          iterations: options.iterations,
          chunkSize: options.chunkSize,
          cryptoLimits: options.cryptoLimits,
          routeCount: preview.routes,
          streamCount: preview.streams,
          recordingCount,
        };
        if (comprehensive) {
          writeDeps.getRoutes = async () => routeRecords;
          if (Array.isArray(options.streams)) writeDeps.streams = options.streams;
          else writeDeps.streamBatches = options.streamBatches || iterateActivityStreamBatches();
        }
        const summary = await writeEncryptedBackupArchive(snapshot, sink, backupPassword, writeDeps);
        const finished = await remoteCall('finishRemoteBackup', [transferId], runtime, 30000);
        if (finished.status === 'error') {
          return { status: 'error', code: finished.code || 'queue-failed', message: finished.message || 'The encrypted backup could not be queued for upload.' };
        }
        return {
          status: 'queued',
          pending: finished.pending !== false,
          message: 'Encrypted backup prepared. It will upload in the background when your server is reachable.',
          filename, fingerprint, stats: currentStats, preview,
          summary: summary?.encryption || null,
          pendingName: finished.pendingName || filename,
        };
      } catch (error) {
        await remoteCall('abortRemoteBackup', [transferId], runtime, 5000).catch(() => null);
        return {
          status: 'error', code: /** @type {any} */ (error)?.code || 'encryption-failed',
          message: safeMessage(error, 'The encrypted backup could not be created.'),
        };
      }
    }

    // Browser session flow: manual encrypted upload via fetch.
    const password = options.getBackupPassword ? options.getBackupPassword() : browserSession.config.backupPassword;
    const pwdCheck = validateNewBackupPassword(password);
    if (!pwdCheck.ok) return { status: 'error', code: 'weak-password', message: pwdCheck.message };
    try {
      const writeDeps = {
        backupKind,
        preview,
        appVersion,
        now: createdAt,
        iterations: options.iterations,
        chunkSize: options.chunkSize,
        cryptoLimits: options.cryptoLimits,
        routeCount: preview.routes,
        streamCount: preview.streams,
        recordingCount,
      };
      if (comprehensive) {
        writeDeps.getRoutes = async () => routeRecords;
        if (Array.isArray(options.streams)) writeDeps.streams = options.streams;
        else writeDeps.getStreams = options.getStreams || getAllActivityStreams;
      }
      const bytes = await buildEncryptedBackupBytes(snapshot, password, writeDeps);
      const client = await browserClientFor(runtime, options);
      browserSession.lastAttemptAt = new Date().toISOString();
      const uploaded = await client.uploadBackup({
        name: filename,
        body: bytes.bytes,
        kind,
        now,
        retention: browserSession.prefs.retention,
      });
      browserSession.lastSuccessAt = new Date().toISOString();
      browserSession.lastAttemptAt = browserSession.lastSuccessAt;
      browserSession.lastError = null;
      browserSession.lastErrorCode = null;
      browserSession.lastUploadedName = uploaded.name;
      browserSession.lastStats = currentStats;
      browserSession.lastFingerprint = fingerprint;
      return {
        status: 'saved', filename: uploaded.name, fingerprint, stats: currentStats,
        preview, deleted: uploaded.deleted, pruneWarning: uploaded.pruneWarning,
      };
    } catch (error) {
      browserSession.lastAttemptAt = new Date().toISOString();
      browserSession.lastError = safeMessage(error, 'The encrypted backup could not be uploaded.');
      browserSession.lastErrorCode = error instanceof WebDavError ? error.code : 'error';
      return {
        status: 'error',
        code: browserSession.lastErrorCode,
        message: browserSession.lastError,
        retryable: error instanceof WebDavError ? error.retryable : false,
      };
    }
  })();
  try { return await _remoteInFlight; }
  finally { _remoteInFlight = null; }
}

function scheduleDue(status, now = new Date()) {
  if (!status?.configured || !status.schedule || status.schedule === 'off') return false;
  if (status.scheduleDue === true) return true;
  if (!status.lastSuccessAt) return true;
  const last = new Date(status.lastSuccessAt);
  if (Number.isNaN(last.getTime())) return true;
  const today = localDayKey(now);
  if (status.schedule === 'daily') return localDayKey(last) !== today;
  if (status.schedule === 'weekly') return weekStartOf(localDayKey(last)) !== weekStartOf(today);
  return false;
}

/**
 * Boot/session catch-up. Android's WorkManager wakes on schedule and retries
 * staged uploads; when the app is open this captures a fresh snapshot if data
 * changed or the schedule is due. A temporarily unreachable server is only a
 * status message and never blocks the app.
 */
export async function checkScheduledRemoteBackup(state, options = {}) {
  const runtime = { ...runtimeDefaults(), ...(options.runtime || {}) };
  if (!nativeBridge(runtime)) return { status: 'not-supported', message: 'Automatic remote backup is available in the Android app.' };
  const status = await getRemoteBackupStatus(runtime);
  if (!status.configured || status.schedule === 'off') return { status: 'not-scheduled' };
  if (status.pendingUpload) {
    if (typeof runtime.window?.HybridRemoteBackupBridge?.uploadPending === 'function') {
      await remoteCall('uploadPending', [], runtime, 10000).catch(() => null);
    }
    return { status: 'pending', pending: true };
  }
  const now = options.now instanceof Date ? options.now : new Date();
  if (!scheduleDue(status, now)) return { status: 'current' };
  return runRemoteBackup(state, { ...options, force: false, reason: status.schedule === 'weekly' ? 'weekly' : 'daily' });
}

/** Kick off a retry for a staged upload without capturing new data. */
export async function retryPendingRemoteUpload(providedRuntime = {}) {
  const runtime = { ...runtimeDefaults(), ...providedRuntime };
  if (!nativeBridge(runtime)) return { status: 'error', message: 'Automatic upload is available in the Android app.' };
  return remoteCall('uploadPending', [], runtime, 15000);
}

/** Poll briefly for a queued Android upload to finish so the UI can be honest. */
export async function waitForRemoteUploadOutcome(providedRuntime = {}, { timeoutMs = 15000, pollMs = 500 } = {}) {
  const runtime = { ...runtimeDefaults(), ...providedRuntime };
  if (!nativeBridge(runtime)) return browserStatus();
  const start = Date.now();
  let last = await getRemoteBackupStatus(runtime);
  while (last.pendingUpload && Date.now() - start < timeoutMs) {
    await new Promise((resolve) => {
      const set = runtime.setTimeout || setTimeout;
      set(resolve, pollMs);
    });
    last = await getRemoteBackupStatus(runtime);
  }
  return last;
}

/** Read the current backup password only to encrypt an on-demand capture. */
export async function getRetainedBackupPassword(providedRuntime = {}) {
  const runtime = { ...runtimeDefaults(), ...providedRuntime };
  if (!nativeBridge(runtime)) return browserSession.config?.backupPassword || '';
  const result = await remoteCall('getBackupPassword', [], runtime, 10000);
  return typeof result?.password === 'string' ? result.password : '';
}

/**
 * Attach once for automatic capture after sessions and boot schedule checks.
 * @param {()=>any} getState
 * @param {{ document?: Document }} [provided]
 */
export function initRemoteBackups(getState, provided = {}) {
  _getState = getState;
  if (_remoteInitialized) return;
  _remoteInitialized = true;
  const doc = provided.document || (typeof document !== 'undefined' ? document : null);
  doc?.addEventListener('session:finished', () => {
    const state = _getState?.();
    if (!state) return;
    void runRemoteBackup(state, { reason: 'session', force: false }).catch(() => null);
  });
}

/* ------------------------------------------------------------------------- */
/* Status presentation                                                        */
/* ------------------------------------------------------------------------- */

function formatBackupClock(iso, now = new Date()) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const sameDay = localDayKey(date) === localDayKey(now);
  const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(date);
  if (sameDay) return `today at ${time}`;
  const yesterday = new Date(now.getTime() - 86400000);
  if (localDayKey(date) === localDayKey(yesterday)) return `yesterday at ${time}`;
  const day = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' }).format(date);
  return `${day} at ${time}`;
}

/**
 * Plain-language remote backup health for Settings and Home integration.
 * @param {any} status
 * @param {{ supported?: boolean, now?: Date }} [options]
 */
/** @param {any} status @param {{ supported?: boolean, now?: Date }} [options] */
export function describeRemoteBackupStatus(status, { supported = true, now = new Date() } = {}) {
  if (!supported) {
    return {
      state: 'unavailable', label: 'Encrypted remote backup needs the Android app',
      detail: 'Manual encrypted file backups remain available here. Automatic remote backups run on Android.',
      indicatorOn: false, attention: false, lastSuccessLabel: 'Never', scheduleLabel: 'Off',
    };
  }
  const platform = status?.platform === 'browser' ? 'browser' : 'android';
  const configured = status?.configured === true;
  const configuredPrefs = normalizePreferences(status);
  const scheduleLabel = configuredPrefs.schedule === 'daily'
    ? `Daily${configuredPrefs.wifiOnly ? ' · Wi-Fi only' : ''}${configuredPrefs.chargingOnly ? ' · charging' : ''}`
    : configuredPrefs.schedule === 'weekly'
      ? `Weekly${configuredPrefs.wifiOnly ? ' · Wi-Fi only' : ''}${configuredPrefs.chargingOnly ? ' · charging' : ''}`
      : 'Off';
  const lastSuccessLabel = status?.lastSuccessAt ? formatBackupClock(status.lastSuccessAt, now) : 'Never';
  if (!configured) {
    return {
      state: 'setup', label: 'Set up encrypted remote backup',
      detail: 'Optional. Connect your own Nextcloud or WebDAV server; local backups remain available.',
      indicatorOn: false, attention: false, lastSuccessLabel, scheduleLabel, platform,
    };
  }
  const folderLabel = `${status?.host || status?.url || 'WebDAV'}${status?.folder ? ` · ${status.folder}` : ''}`;
  if (platform === 'browser') {
    return {
      state: 'browser-session', label: 'WebDAV connected for this session',
      detail: `${folderLabel} · Manual encrypted backups only in a browser. Automatic background backups need the Android app.`,
      indicatorOn: true, attention: false, lastSuccessLabel, scheduleLabel: 'Manual only', platform,
    };
  }
  if (status?.pendingUpload) {
    if (status?.lastError) {
      return {
        state: 'pending-error', label: 'Encrypted backup could not upload yet',
        detail: `${status.lastError} The backup is still on this phone and will retry.`,
        indicatorOn: false, attention: true, lastSuccessLabel, scheduleLabel, platform,
      };
    }
    return {
      state: 'pending', label: 'Encrypted backup waiting to upload',
      detail: `${status?.pendingName || 'A backup'} is ready on this phone and will upload when the server is reachable.`,
      indicatorOn: false, attention: true, lastSuccessLabel, scheduleLabel, platform,
    };
  }
  if (status?.lastErrorCode === 'auth-failed' || status?.lastErrorCode === '401' || status?.lastErrorCode === '403') {
    return {
      state: 'credential-error', label: 'Nextcloud rejected the app password',
      detail: `${status?.lastError || 'Update the dedicated app password, then test the connection again.'} Local training data is safe.`,
      indicatorOn: false, attention: true, lastSuccessLabel, scheduleLabel, platform,
    };
  }
  if (status?.lastErrorCode === 'storage-full' || status?.lastErrorCode === '507') {
    return {
      state: 'storage-full', label: 'Nextcloud storage is full',
      detail: `${status?.lastError || 'Free space on the server or choose another folder.'} Local training data is safe.`,
      indicatorOn: false, attention: true, lastSuccessLabel, scheduleLabel, platform,
    };
  }
  if (status?.lastErrorCode === 'unreachable' || status?.lastErrorCode === 'timeout' || status?.lastErrorCode === 'offline') {
    return {
      state: 'offline', label: 'Backup server unreachable',
      detail: 'Your local training is safe. This is usually because the VPN or Tailscale connection is off. openHybrid will retry without blocking the app.',
      indicatorOn: false, attention: true, lastSuccessLabel, scheduleLabel, platform,
    };
  }
  if (status?.lastError) {
    return {
      state: 'failed', label: 'Last backup could not be uploaded',
      detail: `${status.lastError} Local training data is safe.`,
      indicatorOn: false, attention: true, lastSuccessLabel, scheduleLabel, platform,
    };
  }
  if (!status?.lastSuccessAt) {
    return {
      state: 'connected', label: 'Connected — no backup uploaded yet',
      detail: `${folderLabel} · Use Back up now to write the first encrypted backup.`,
      indicatorOn: true, attention: false, lastSuccessLabel, scheduleLabel, platform,
    };
  }
  const last = new Date(status.lastSuccessAt);
  const stale = Number.isFinite(last.getTime()) && (now.getTime() - last.getTime()) > 7 * 86400000;
  if (stale) {
    return {
      state: 'stale', label: 'Last backup is more than a week old',
      detail: `${folderLabel} · Last successful backup ${lastSuccessLabel}.`,
      indicatorOn: false, attention: true, lastSuccessLabel, scheduleLabel, platform,
    };
  }
  return {
    state: 'connected',
    label: `Your training data was backed up ${lastSuccessLabel}.`,
    detail: `${folderLabel} · ${configuredPrefs.schedule === 'off' ? 'Automatic backup is off — use Back up now when you want a new copy.' : `Automatic backup: ${scheduleLabel}`}`,
    indicatorOn: true, attention: false, lastSuccessLabel, scheduleLabel, platform,
  };
}

/**
 * Combined status for the top of Backup and data (manual or automatic).
 * @param {{ state?: any, localAuto?: any, remote?: any, now?: Date }} [options]
 */
export function describeBackupHealth({ state, localAuto, remote, now = new Date() } = {}) {
  const remoteModel = remote || describeRemoteBackupStatus(null, { supported: false });
  if (remoteModel.state === 'connected' || remoteModel.state === 'browser-session' || remoteModel.state === 'pending') {
    return { tone: remoteModel.attention ? 'warning' : 'success', label: remoteModel.label, detail: remoteModel.detail, source: 'remote' };
  }
  if (remoteModel.attention) {
    return { tone: 'warning', label: remoteModel.label, detail: remoteModel.detail, source: 'remote' };
  }
  const localStatus = localAuto || null;
  if (localStatus?.state === 'configured') {
    return { tone: 'success', label: localStatus.label, detail: localStatus.detail, source: 'local' };
  }
  if (localStatus?.state === 'error' || localStatus?.state === 'configured-error') {
    return { tone: 'warning', label: localStatus.label, detail: localStatus.detail, source: 'local' };
  }
  const lastAt = state?.lastBackupAt;
  if (lastAt) {
    const label = formatBackupClock(lastAt, now);
    return {
      tone: 'success',
      label: `Your training data was backed up ${label}.`,
      detail: 'Manual export activity recorded. Set up automatic backup to keep it fresh.',
      source: 'manual',
    };
  }
  return {
    tone: 'neutral',
    label: 'No backup recorded yet',
    detail: 'Create an encrypted backup or set up automatic backup. All data stays on this device.',
    source: 'none',
  };
}

export { browserSession as _browserRemoteSession };
