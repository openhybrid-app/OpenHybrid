// @ts-check
// =============================================================================
// AUTOMATIC OFFLINE JSON BACKUPS (ANDROID)
//
// The native host owns the user-selected Storage Access Framework folder and
// bounded file rotation. JavaScript owns the portable export envelope so manual
// and automatic JSON backups contain the same state + GPS route records.
// =============================================================================

import {
  getAllRouteRecords, getAllActivityStreams, getAllActivityStreamKeys, iterateActivityStreamBatches,
} from '../db.js';
import { writeBackupArchive } from './backup-archive.js';
import { todayKey } from '../dates.js';
import { APP_VERSION } from '../constants.js';
import { wrapExport } from '../state/route-portability.js';
import { stripDeviceLocalMapConsentForExport } from '../map/map-preferences.js';
import { weekStartOf } from '../analytics/weekly-aggregate.js';
import { isRecoveryGatePending } from '../state/recovery-gate.js';
import {
  normalizeBackupKind, snapshotFingerprint, snapshotStats, snapshotStateLooksIntact,
} from './backup-coverage.js';
import { assessDataLossGuard } from './backup-guard.js';

let callbackSeq = 0;
let _getState = null;
let _backupInFlight = null;
let _initialized = false;

function runtimeDefaults() {
  return {
    window: typeof window !== 'undefined' ? window : undefined,
    document: typeof document !== 'undefined' ? document : undefined,
    setTimeout: typeof setTimeout === 'function' ? setTimeout : undefined,
    clearTimeout: typeof clearTimeout === 'function' ? clearTimeout : undefined,
  };
}

function unavailableStatus() {
  return { status: 'unavailable', available: false, configured: false };
}

/**
 * WebKit's host timers are Web IDL methods: calling a stored `window.setTimeout`
 * with the runtime wrapper as `this` throws `TypeError: Illegal invocation`.
 * Keep the injectable test seam, but always invoke browser timers with their
 * real Window receiver.
 * @param {any} runtime
 * @param {Function} callback
 * @param {number} delay
 */
function scheduleTimeout(runtime, callback, delay) {
  const timer = runtime.setTimeout;
  if (typeof timer !== 'function') return undefined;
  return Reflect.apply(timer, runtime.window || globalThis, [callback, delay]);
}

/** @param {any} runtime @param {any} timerId */
function cancelTimeout(runtime, timerId) {
  const clear = runtime.clearTimeout;
  if (typeof clear === 'function' && timerId !== undefined) {
    Reflect.apply(clear, runtime.window || globalThis, [timerId]);
  }
}

/** @param {string} method @param {any[]} args @param {any} runtime @param {number} [timeoutMs] */
function nativeCall(method, args, runtime, timeoutMs = 120000) {
  const win = runtime.window;
  const bridge = win?.HybridAutoBackupBridge;
  if (!bridge || typeof bridge[method] !== 'function') return Promise.resolve(unavailableStatus());
  if (!win.__autoBackupCB) win.__autoBackupCB = {};
  const callbackId = `backup_${++callbackSeq}_${Date.now()}`;
  return new Promise((resolve) => {
    let finished = false;
    const finish = (result) => {
      if (finished) return;
      finished = true;
      cancelTimeout(runtime, timer);
      delete win.__autoBackupCB[callbackId];
      resolve(result && typeof result === 'object' ? result : { status: 'error', message: 'Android returned an invalid backup result.' });
    };
    const timer = scheduleTimeout(runtime, () => finish({ status: 'error', message: 'Automatic backup timed out.' }), timeoutMs);
    win.__autoBackupCB[callbackId] = (json) => {
      try { finish(JSON.parse(json || '{}')); }
      catch { finish({ status: 'error', message: 'Android returned an invalid backup result.' }); }
    };
    try { bridge[method](...args, callbackId); }
    catch (error) { finish({ status: 'error', message: error instanceof Error ? error.message : 'Automatic backup failed.' }); }
  });
}

/** @param {Partial<ReturnType<typeof runtimeDefaults>>} [providedRuntime] */
export function automaticBackupSupported(providedRuntime = {}) {
  const runtime = { ...runtimeDefaults(), ...providedRuntime };
  return !!runtime.window?.HybridAutoBackupBridge;
}

/** @param {Partial<ReturnType<typeof runtimeDefaults>>} [providedRuntime] */
export function getAutomaticBackupStatus(providedRuntime = {}) {
  const runtime = { ...runtimeDefaults(), ...providedRuntime };
  return nativeCall('getStatus', [], runtime, 15000);
}

/** @param {Partial<ReturnType<typeof runtimeDefaults>>} [providedRuntime] */
export function chooseAutomaticBackupFolder(providedRuntime = {}) {
  const runtime = { ...runtimeDefaults(), ...providedRuntime };
  return nativeCall('chooseFolder', [], runtime);
}

/** @param {Partial<ReturnType<typeof runtimeDefaults>>} [providedRuntime] */
export function disableAutomaticBackup(providedRuntime = {}) {
  const runtime = { ...runtimeDefaults(), ...providedRuntime };
  return nativeCall('disable', [], runtime, 15000);
}

/**
 * Build the exact versioned JSON envelope used by manual and automatic backup.
 * Refuse partial route reads: a backup is complete or it is not written.
 * @param {any} state
 * @param {{getRoutes?:()=>Promise<any[]>,getStreams?:()=>Promise<any[]>,appVersion?:string}} [deps]
 */
export async function buildCompleteBackup(state, deps = {}) {
  const getRoutes = deps.getRoutes || getAllRouteRecords;
  const routeRecords = await getRoutes();
  if (!Array.isArray(routeRecords)) {
    throw new Error('GPS routes could not be read; no backup was written.');
  }
  let streamRecords;
  if (typeof deps.getStreams === 'function') streamRecords = await deps.getStreams();
  else if (typeof indexedDB === 'undefined') streamRecords = [];
  else streamRecords = await getAllActivityStreams();
  if (!Array.isArray(streamRecords)) {
    throw new Error('Activity sensor streams could not be read; no backup was written.');
  }
  const payload = wrapExport(state, routeRecords, {
    appVersion: deps.appVersion || APP_VERSION,
    // These are the affirmative evidence that both IndexedDB store reads
    // completed. wrapExport still re-checks sanitizer drops and exact counts.
    routeRead: { complete: true, count: routeRecords.length },
    activityStreams: streamRecords,
    streamRead: { complete: true, count: streamRecords.length },
  });
  if (!payload.routeCoverage.complete || payload.routeRecords.length !== routeRecords.length) {
    throw new Error('Route validation did not preserve every route.');
  }
  if (!payload.activityStreamsCoverage.complete || payload.activityStreams.length !== streamRecords.length) {
    throw new Error('Activity stream validation did not preserve every sensor stream.');
  }
  return {
    payload,
    content: JSON.stringify(payload, null, 2),
    routeCount: routeRecords.length,
    streamCount: streamRecords.length,
  };
}

function depsAppVersion(options) {
  return typeof options?.appVersion === 'string' && options.appVersion ? options.appVersion : APP_VERSION;
}

function autoChunkedSupported(runtime) {
  const bridge = runtime.window?.HybridAutoBackupBridge;
  return !!(bridge
    && typeof bridge.beginAutomaticBackup === 'function'
    && typeof bridge.writeAutomaticBackupChunk === 'function'
    && typeof bridge.finishAutomaticBackup === 'function');
}

function concatBytes(parts) {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let at = 0;
  for (const part of parts) { out.set(part, at); at += part.length; }
  return out;
}

function bytesToBase64(bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function createAutoBackupSink({ dayKey, weekKey, reason }, runtime) {
  let transferId = null;
  let prepared = false;
  let aborted = false;
  const fail = (res) => {
    const error = new Error(res?.message || 'Automatic backup failed.');
    /** @type {any} */ (error).backupResult = res;
    return error;
  };
  return {
    async begin() {
      if (prepared) return null;
      const res = await nativeCall('beginAutomaticBackup', [dayKey, weekKey, reason], runtime);
      if (res.status !== 'ready' || !res.transferId) return res;
      transferId = String(res.transferId);
      prepared = true;
      return null;
    },
    async write(bytes) {
      if (!prepared || aborted) throw fail({ status: 'error', message: 'Automatic backup was not started.' });
      const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
      for (let at = 0; at < data.length; at += 256 * 1024) {
        const piece = data.subarray(at, Math.min(data.length, at + 256 * 1024));
        const res = await nativeCall('writeAutomaticBackupChunk', [transferId, bytesToBase64(piece)], runtime);
        if (res.status !== 'written') throw fail(res);
      }
    },
    async finish() {
      if (!prepared) return { status: 'error', message: 'Automatic backup was not started.' };
      const id = transferId;
      transferId = null;
      return nativeCall('finishAutomaticBackup', [id], runtime);
    },
    async abort() {
      aborted = true;
      if (transferId) {
        const id = transferId;
        transferId = null;
        try {
          if (typeof runtime.window?.HybridAutoBackupBridge?.abortAutomaticBackup === 'function') {
            await nativeCall('abortAutomaticBackup', [id], runtime, 5000);
          }
        } catch { /* best-effort */ }
      }
    },
  };
}

/** @param {any} status @param {string} [dayKey] */
export function automaticBackupDue(status, dayKey = todayKey()) {
  return !!status?.configured && status.lastBackupDay !== dayKey;
}

/**
 * Write a full portable backup when Android has a configured folder.
 * @param {string} [reason]
 * @param {{force?:boolean,runtime?:Partial<ReturnType<typeof runtimeDefaults>>,getRoutes?:()=>Promise<any[]>,state?:any,dayKey?:string,streamBatches?:AsyncIterable<any[]>|Iterable<any[]>,streams?:any[],streamKeys?:string[],streamCount?:number,backupKind?:string,allowReduction?:boolean,compress?:boolean,signal?:AbortSignal,onProgress?:(event:any)=>void}} [options]
 */
export async function runAutomaticBackup(reason = 'manual', options = {}) {
  if (_backupInFlight) return _backupInFlight;
  const runtime = { ...runtimeDefaults(), ...(options.runtime || {}) };
  if (!automaticBackupSupported(runtime)) return unavailableStatus();
  if (isRecoveryGatePending()) {
    return {
      status: 'blocked',
      available: true,
      configured: false,
      message: 'Restore or set up your profile before writing a backup.',
    };
  }

  _backupInFlight = (async () => {
    const status = await getAutomaticBackupStatus(runtime);
    if (!status?.configured) return { ...status, status: status?.status || 'not-configured' };
    const dayKey = options.dayKey || todayKey();
    if (!options.force && reason === 'daily' && !automaticBackupDue(status, dayKey)) {
      return { status: 'current', available: true, configured: true, lastBackupAt: status.lastBackupAt, lastBackupDay: status.lastBackupDay };
    }
    const state = options.state || _getState?.();
    if (!state) return { status: 'error', available: true, configured: true, message: 'Training data is not ready.' };
    const weekKey = weekStartOf(dayKey);
    if (autoChunkedSupported(runtime)) {
      // Clone the training state synchronously before any await so the archive
      // represents one coherent snapshot even if a workout/Garmin save lands
      // while GPS routes or sensor streams are being read.
      let snapshot = null;
      try { snapshot = stripDeviceLocalMapConsentForExport(JSON.parse(JSON.stringify(state))); } catch { snapshot = null; }
      const backupKind = normalizeBackupKind(options.backupKind || 'comprehensive');
      const comprehensive = backupKind === 'comprehensive';
      const nowIso = new Date().toISOString();
      const previous = status.lastStats && typeof status.lastStats === 'object' ? status.lastStats : null;
      let routeRecords = null;
      let streamKeys = null;
      let streamCount = 0;
      try {
        if (comprehensive) {
          routeRecords = await (options.getRoutes || getAllRouteRecords)();
          if (!Array.isArray(routeRecords)) {
            return { status: 'error', available: true, configured: true, message: 'GPS routes could not be read; no backup was written.' };
          }
          if (Array.isArray(options.streams)) {
            streamKeys = options.streams.map((stream) => stream?.id).filter(Boolean);
          } else if (Array.isArray(options.streamKeys)) {
            streamKeys = options.streamKeys;
          } else if (Number.isFinite(Number(options.streamCount))) {
            streamKeys = new Array(Math.max(0, Math.trunc(Number(options.streamCount)))).fill('stream');
          } else {
            streamKeys = await getAllActivityStreamKeys();
          }
          streamCount = streamKeys.length;
        }
      } catch (error) {
        return {
          status: 'error', available: true, configured: true,
          message: error instanceof Error ? error.message : 'GPS routes or sensor streams could not be read; no backup was written.',
        };
      }
      const recordingCount = snapshotStats(snapshot || {}).recordings;
      const currentStats = snapshotStats(snapshot || {}, {
        routeCount: comprehensive ? routeRecords.length : (previous?.routes ?? 0),
        streamCount: comprehensive ? streamCount : (previous?.streams ?? 0),
        recordingCount,
      });
      const guard = assessDataLossGuard({
        current: currentStats,
        previous,
        allowReduction: options.allowReduction === true,
        stateValid: snapshotStateLooksIntact(snapshot),
        completeRead: true,
        backupKind,
      });
      if (!guard.allow) {
        return {
          status: 'blocked-data-loss', available: true, configured: true,
          code: guard.code, message: guard.message, guard,
        };
      }
      const fingerprint = snapshotFingerprint(snapshot, {
        routeCount: currentStats.routes,
        streamCount: currentStats.streams,
        recordingCount,
      });
      const lastAt = status.lastBackupAt || status.lastSuccessAt || null;
      if (reason === 'session' && status.lastFingerprint === fingerprint && lastAt) {
        return {
          status: 'current', available: true, configured: true,
          lastBackupAt: lastAt, lastBackupDay: status.lastBackupDay, fingerprint,
        };
      }
      const sink = createAutoBackupSink({ dayKey, weekKey, reason }, runtime);
      const early = await sink.begin();
      if (early) {
        return { ...early, status: early.status === 'ready' ? 'error' : early.status, available: true, configured: true };
      }
      try {
        const deps = {
          appVersion: depsAppVersion(options),
          archiveVersion: 2,
          backupKind,
          compress: options.compress,
          signal: options.signal,
          onProgress: options.onProgress,
          now: nowIso,
          routeCount: comprehensive ? routeRecords.length : currentStats.routes,
          streamCount: comprehensive ? streamCount : currentStats.streams,
          recordingCount,
        };
        if (comprehensive) {
          deps.getRoutes = async () => routeRecords;
          if (Array.isArray(options.streams)) deps.streams = options.streams;
          else if (options.streamBatches) deps.streamBatches = options.streamBatches;
          else if (!Array.isArray(options.streamKeys) && Number.isFinite(Number(options.streamCount))) {
            deps.getStreams = async () => [];
          } else deps.streamBatches = iterateActivityStreamBatches();
        }
        await writeBackupArchive(snapshot, sink, deps);
        const saved = await sink.finish();
        if (saved?.status === 'saved' && typeof runtime.window?.HybridAutoBackupBridge?.recordSnapshot === 'function') {
          await nativeCall('recordSnapshot', [fingerprint, JSON.stringify(currentStats)], runtime, 15000).catch(() => null);
        }
        return {
          available: true, configured: true, lastBackupAt: nowIso, lastBackupDay: dayKey,
          fingerprint, stats: currentStats, ...saved,
        };
      } catch (error) {
        await sink.abort();
        return {
          status: 'error', available: true, configured: true,
          message: error instanceof Error ? error.message : 'Automatic backup failed.',
        };
      }
    }
    // Older Android shell / test host without the chunked archive bridge: keep
    // the legacy v4 JSON path (bounded by the native 100 MB message guard).
    let complete;
    try { complete = await buildCompleteBackup(state, { getRoutes: options.getRoutes }); }
    catch (error) {
      return { status: 'error', available: true, configured: true, message: error instanceof Error ? error.message : 'Backup data could not be prepared.' };
    }
    return nativeCall('writeAutomaticBackup', [complete.content, dayKey, weekKey, reason], runtime);
  })();

  try { return await _backupInFlight; }
  finally { _backupInFlight = null; }
}

/**
 * Attach once. Session checkpoints overwrite latest/current-day/current-week
 * files; boot performs only a once-per-day catch-up when one is due.
 * @param {()=>any} getState
 * @param {{document?:Document}} [provided]
 */
export function initAutomaticBackups(getState, provided = {}) {
  _getState = getState;
  if (_initialized) return;
  _initialized = true;
  const doc = provided.document || (typeof document !== 'undefined' ? document : null);
  doc?.addEventListener('session:finished', () => { void runAutomaticBackup('session', { force: true }); });
  doc?.addEventListener('backup:checkpoint', () => { void runAutomaticBackup('session', { force: true }); });
}

export function checkDailyAutomaticBackup() {
  return runAutomaticBackup('daily');
}
