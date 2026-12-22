// @ts-check
// =============================================================================
// TEXT EXPORT SERVICE
// One contract for JSON/CSV across Android and the browser. Native and modern
// browser saves resolve only after the destination confirms the write. The
// anchor fallback is explicitly reported as "started", never falsely "saved".
// =============================================================================

import { writeBackupArchive } from './backup-archive.js';
import { writeEncryptedBackupArchive } from './backup-crypto.js';

let callbackSeq = 0;

function runtimeDefaults() {
  return {
    window: typeof window !== 'undefined' ? window : undefined,
    document: typeof document !== 'undefined' ? document : undefined,
    URL: typeof URL !== 'undefined' ? URL : undefined,
    Blob: typeof Blob !== 'undefined' ? Blob : undefined,
    setTimeout: typeof setTimeout === 'function' ? setTimeout : undefined,
    clearTimeout: typeof clearTimeout === 'function' ? clearTimeout : undefined,
  };
}

// WebKit rejects detached host-timer calls with `TypeError: Illegal invocation`.
// Runtime injection remains supported, but browser functions must receive their
// actual Window object rather than this plain runtime wrapper.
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

function normalizedFile(file) {
  if (!file || typeof file !== 'object') return null;
  const filename = typeof file.filename === 'string' ? file.filename.trim() : '';
  const content = typeof file.content === 'string' ? file.content : '';
  const mime = typeof file.mime === 'string' && file.mime.trim()
    ? file.mime.trim()
    : 'text/plain';
  return filename ? { filename, content, mime } : null;
}

function nativeSave(file, runtime) {
  const win = runtime.window;
  const bridge = win?.HybridFileExportBridge;
  if (!bridge || typeof bridge.saveTextFile !== 'function') return null;
  if (!win.__fileExportCB) win.__fileExportCB = {};
  const callbackId = `file_${++callbackSeq}_${Date.now()}`;
  return new Promise((resolve) => {
    const finish = (result) => {
      cancelTimeout(runtime, timer);
      delete win.__fileExportCB[callbackId];
      resolve({ ...result, adapter: 'android' });
    };
    const timer = scheduleTimeout(runtime, () => {
      finish({ status: 'error', message: 'Android save timed out.' });
    }, 120000);
    win.__fileExportCB[callbackId] = (json) => {
      try {
        const result = JSON.parse(json || '{}');
        const status = ['saved', 'cancelled', 'error'].includes(result.status)
          ? result.status
          : 'error';
        finish({ status, message: result.message || null, filename: result.filename || file.filename });
      } catch {
        finish({ status: 'error', message: 'Android returned an invalid save result.' });
      }
    };
    try {
      bridge.saveTextFile(file.filename, file.content, file.mime, callbackId);
    } catch (error) {
      finish({ status: 'error', message: error instanceof Error ? error.message : 'Android save failed.' });
    }
  });
}

async function pickerSave(file, runtime) {
  const picker = /** @type {any} */ (runtime.window)?.showSaveFilePicker;
  if (typeof picker !== 'function') return null;
  try {
    const handle = await Reflect.apply(picker, runtime.window, [{
      suggestedName: file.filename,
      types: [{ description: file.mime, accept: { [file.mime]: [`.${file.filename.split('.').pop()}`] } }],
    }]);
    const writable = await handle.createWritable();
    await writable.write(file.content);
    await writable.close();
    return { status: 'saved', adapter: 'browser-picker', filename: file.filename };
  } catch (error) {
    if (error && typeof error === 'object' && error.name === 'AbortError') {
      return { status: 'cancelled', adapter: 'browser-picker', filename: file.filename };
    }
    return { status: 'error', adapter: 'browser-picker', message: error instanceof Error ? error.message : 'Save failed.' };
  }
}

function downloadSave(file, runtime) {
  const doc = runtime.document;
  const Url = runtime.URL;
  const BlobCtor = runtime.Blob;
  if (!doc || !Url?.createObjectURL || !BlobCtor) {
    return { status: 'error', adapter: 'unavailable', message: 'File saving is unavailable.' };
  }
  const url = Url.createObjectURL(new BlobCtor([file.content], { type: `${file.mime};charset=utf-8` }));
  const anchor = doc.createElement('a');
  anchor.href = url;
  anchor.download = file.filename;
  anchor.hidden = true;
  doc.body?.appendChild(anchor);
  anchor.click();
  anchor.remove();
  scheduleTimeout(runtime, () => Url.revokeObjectURL(url), 0);
  return { status: 'started', adapter: 'browser-download', filename: file.filename };
}

/**
 * @param {{filename: string, content: string, mime: string}} file
 * @param {Partial<ReturnType<typeof runtimeDefaults>>} [providedRuntime]
 * @returns {Promise<{status: string, adapter: string, filename?: string, message?: string|null}>}
 */
export async function saveTextExport(file, providedRuntime = {}) {
  const normalized = normalizedFile(file);
  if (!normalized) return { status: 'error', adapter: 'unavailable', message: 'Invalid export file.' };
  const runtime = { ...runtimeDefaults(), ...providedRuntime };
  const native = nativeSave(normalized, runtime);
  if (native) return native;
  const picker = await pickerSave(normalized, runtime);
  if (picker) return picker;
  return downloadSave(normalized, runtime);
}

/** The adapter saveTextExport will use on this device, in the same order. */
export function currentExportAdapter(providedRuntime = {}) {
  const runtime = { ...runtimeDefaults(), ...providedRuntime };
  const win = /** @type {any} */ (runtime.window);
  if (win?.HybridFileExportBridge && typeof win.HybridFileExportBridge.saveTextFile === 'function') {
    return 'android';
  }
  if (typeof win?.showSaveFilePicker === 'function') return 'browser-picker';
  return 'browser-download';
}

/** Short name for the adapter that handled a save. */
export function exportAdapterLabel(adapter) {
  if (adapter === 'android') return 'Android file picker';
  if (adapter === 'browser-picker') return 'browser save picker';
  if (adapter === 'browser-download') return 'browser download';
  return 'file save';
}

/** What the current adapter can actually confirm, stated before Save. */
export function exportAdapterSummary(adapter) {
  if (adapter === 'android') return 'Android file picker · confirms the save';
  if (adapter === 'browser-picker') return 'Browser save picker · confirms the save';
  if (adapter === 'browser-download') return 'Browser download · only confirms it started';
  return 'File saving is unavailable';
}

/** Honest user copy for each platform-confirmed outcome. */
export function exportResultMessage(result, label = 'Data') {
  if (result?.status === 'saved') {
    const confirmation = result.adapter === 'android'
      ? ' · Android confirmed'
      : result.adapter === 'browser-picker'
        ? ' · browser confirmed'
        : '';
    return { message: `${label} saved ✓${confirmation}`, error: false };
  }
  if (result?.status === 'started') return { message: 'Download started — check your Downloads folder.', error: false };
  if (result?.status === 'cancelled') return { message: 'Export cancelled.', error: false };
  return { message: result?.message || 'Export failed. Please try again.', error: true };
}


/**
 * Save binary bytes (a zip) the same way `saveTextExport` saves text.
 *
 * Text exports go through the Android storage bridge; binary has no bridge
 * method yet, so this uses the platform download path and reports honestly when
 * it cannot (the caller shows the message).
 *
 * @param {{ filename: string, bytes: Uint8Array, mime: string }} file
 * @param {any} [providedRuntime]
 */
export async function saveBinaryExport(file, providedRuntime = {}) {
  const runtime = providedRuntime;
  const Url = runtime.URL || (typeof URL !== 'undefined' ? URL : undefined);
  const doc = runtime.document || (typeof document !== 'undefined' ? document : undefined);
  const BlobCtor = runtime.Blob || (typeof Blob !== 'undefined' ? Blob : undefined);
  const win = runtime.window || (typeof window !== 'undefined' ? window : undefined);

  // Android: the photo archive is the only copy of those bytes, so it MUST go
  // through the native binary bridge. A shell that exposes the text-only bridge
  // cannot write a zip at all — an anchor into a blob: URL reaches a download
  // listener that has no blob: branch, so nothing lands. Say so instead of
  // claiming success (this used to report "saved" while writing nothing).
  const bridge = win?.HybridFileExportBridge;
  if (bridge && typeof bridge.saveBinaryFile === 'function') {
    return await saveBinaryNative(file, win, bridge, runtime);
  }
  if (bridge) {
    return {
      status: 'error',
      adapter: 'android',
      message: 'Photo export needs a newer app version. Update openHybrid and try again.',
    };
  }

  if (!doc || !Url?.createObjectURL || !BlobCtor) return { status: 'unavailable' };
  try {
    const blob = new BlobCtor([new Uint8Array(file.bytes)], { type: file.mime || 'application/octet-stream' });
    const url = Url.createObjectURL(blob);
    const anchor = doc.createElement('a');
    anchor.href = url;
    anchor.download = file.filename;
    anchor.rel = 'noopener';
    doc.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => { try { Url.revokeObjectURL(url); } catch { /* already gone */ } }, 4000);
    // A browser download is a hand-off, not a confirmed write. Same honesty rule
    // the text path already follows.
    return { status: 'started', adapter: 'browser-download', filename: file.filename };
  } catch {
    return { status: 'error' };
  }
}

/**
 * Android WebView has no Web Share API. The trusted bundled host can open the
 * Android Sharesheet for one exported workout PNG.
 * @param {{filename: string, bytes: Uint8Array, title: string, caption: string}} file
 */
export function shareNativeWorkoutPng(file) {
  const runtime = runtimeDefaults();
  const win = /** @type {any} */ (runtime.window);
  const bridge = win?.HybridFileExportBridge;
  if (typeof bridge?.shareWorkoutPng !== 'function') return null;
  return saveBinaryNative({ ...file, mime: 'image/png' }, win, bridge, runtime,
    (id) => bridge.shareWorkoutPng(file.filename, base64FromBytes(file.bytes), file.title, file.caption, id));
}

/**
 * Send binary bytes through the Android bridge and wait for its confirmation.
 * At most one export runs at a time (the native side enforces that too).
 */
function saveBinaryNative(file, win, bridge, runtime,
  send = (id) => bridge.saveBinaryFile(file.filename, base64FromBytes(file.bytes), file.mime, id)) {
  return new Promise((resolve) => {
    const id = `bin_${++callbackSeq}_${Date.now()}`;
    let done = false;
    const finish = (value) => {
      if (done) return;
      done = true;
      cancelTimeout(runtime, timer);
      try { delete win.__fileExportCB[id]; } catch { /* ignore */ }
      resolve({ ...value, adapter: 'android' });
    };
    const timer = scheduleTimeout(runtime, () => {
      finish({ status: 'error', message: 'Android save timed out.' });
    }, 120000);
    if (!win.__fileExportCB) win.__fileExportCB = {};
    win.__fileExportCB[id] = (json) => {
      try {
        const result = JSON.parse(json || '{}');
        const status = ['saved', 'cancelled', 'started', 'error'].includes(result.status) ? result.status : 'error';
        finish({ status, message: result.message || null, filename: result.filename || file.filename });
      } catch {
        finish({ status: 'error', message: 'Android returned an invalid save result.' });
      }
    };
    try {
      send(id);
    } catch (error) {
      finish({ status: 'error', message: error instanceof Error ? error.message : 'Android save failed.' });
    }
  });
}

/** Chunked base64 so a multi-MB archive cannot blow the argument stack. */
function base64FromBytes(bytes) {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < data.length; i += CHUNK) {
    binary += String.fromCharCode.apply(null, data.subarray(i, i + CHUNK));
  }
  if (typeof btoa === 'function') return btoa(binary);
  // No btoa (old WebView / odd shell): fall back to the URL-safe-free base64 of
  // an ArrayBuffer via a temporary binary string. Reports an honest failure
  // rather than throwing an undefined reference.
  throw new Error('This device cannot encode the photo archive.');
}

// =============================================================================
// STREAMING BACKUP EXPORT (OHB archive)
// Browser save-picker writes bounded chunks directly; the browser-download
// fallback collects compressed Blob parts; Android uses a bounded chunked
// native writer (base64 chunks appended to the SAF stream), with a base64
// binary fallback for older test hosts.
// =============================================================================

function concatBytes(parts) {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let at = 0;
  for (const part of parts) { out.set(part, at); at += part.length; }
  return out;
}

function splitBytes(bytes, size) {
  const out = [];
  for (let at = 0; at < bytes.length; at += size) out.push(bytes.subarray(at, Math.min(bytes.length, at + size)));
  return out;
}

function bridgeCall(bridge, method, args, win, runtime, timeoutMs = 120000) {
  if (!bridge || typeof bridge[method] !== 'function') {
    return Promise.resolve({ status: 'error', message: 'This Android build cannot save the backup file.' });
  }
  if (!win.__fileExportCB) win.__fileExportCB = {};
  const callbackId = `file_${++callbackSeq}_${Date.now().toString(36)}`;
  return new Promise((resolve) => {
    let done = false;
    const finish = (value) => {
      if (done) return;
      done = true;
      cancelTimeout(runtime, timer);
      try { delete win.__fileExportCB[callbackId]; } catch { /* ignore */ }
      resolve(value && typeof value === 'object' ? value : { status: 'error', message: 'Android returned an invalid file result.' });
    };
    const timer = scheduleTimeout(runtime, () => finish({ status: 'error', message: 'Android file operation timed out.' }), timeoutMs);
    win.__fileExportCB[callbackId] = (json) => {
      try { finish(JSON.parse(json || '{}')); }
      catch { finish({ status: 'error', message: 'Android returned an invalid file result.' }); }
    };
    try { Reflect.apply(bridge[method], bridge, [...args, callbackId]); }
    catch (error) { finish({ status: 'error', message: error instanceof Error ? error.message : 'Android file operation failed.' }); }
  });
}

/**
 * Create a sequential streaming export sink for an OHB archive.
 * @param {{ filename: string, mime: string }} file
 * @param {Partial<ReturnType<typeof runtimeDefaults>>} [providedRuntime]
 */
export function createStreamingBackupSink(file, providedRuntime = {}) {
  const runtime = { ...runtimeDefaults(), ...providedRuntime };
  const win = /** @type {any} */ (runtime.window);
  const doc = runtime.document;
  const bridge = win?.HybridFileExportBridge;
  const hasChunked = !!bridge
    && typeof bridge.saveFileChunkedBegin === 'function'
    && typeof bridge.writeFileChunk === 'function'
    && typeof bridge.finishFileChunked === 'function';
  const hasBinary = !!bridge && typeof bridge.saveBinaryFile === 'function';
  const picker = win?.showSaveFilePicker;
  const adapter = hasChunked
    ? 'android'
    : hasBinary
      ? 'android'
      : bridge
        ? 'unavailable'
        : typeof picker === 'function'
          ? 'browser-picker'
          : 'browser-download';

  let prepared = false;
  let writable = null;
  let transferId = null;
  /** @type {Uint8Array[]} */
  let parts = [];
  let aborted = false;

  const fail = (result) => {
    const error = new Error(result?.message || 'Backup export failed.');
    /** @type {any} */ (error).exportResult = { ...result, adapter };
    return error;
  };

  return {
    adapter,
    filename: file.filename,
    mime: file.mime,
    async begin() {
      if (prepared) return null;
      if (adapter === 'unavailable') {
        return { status: 'error', adapter, message: 'Backup save needs the updated openHybrid Android app.' };
      }
      if (adapter === 'android') {
        if (hasChunked) {
          const res = await bridgeCall(bridge, 'saveFileChunkedBegin', [file.filename, file.mime], win, runtime);
          if (res.status !== 'ready' || !res.transferId) {
            return {
              status: ['cancelled', 'error'].includes(res.status) ? res.status : 'error',
              adapter: 'android',
              filename: file.filename,
              message: res.message || null,
            };
          }
          transferId = String(res.transferId);
        }
        prepared = true;
        return null;
      }
      if (adapter === 'browser-picker') {
        try {
          const handle = await Reflect.apply(picker, runtime.window, [{
            suggestedName: file.filename,
            types: [{ description: 'openHybrid backup', accept: { [file.mime]: [`.${file.filename.split('.').pop()}`] } }],
          }]);
          writable = await handle.createWritable();
          prepared = true;
          return null;
        } catch (error) {
          const cancelled = error && typeof error === 'object' && /** @type {any} */ (error).name === 'AbortError';
          return {
            status: cancelled ? 'cancelled' : 'error',
            adapter: 'browser-picker',
            filename: file.filename,
            message: cancelled ? null : (error instanceof Error ? error.message : 'Save failed.'),
          };
        }
      }
      parts = [];
      prepared = true;
      return null;
    },
    async write(bytes) {
      if (!prepared) throw fail({ status: 'error', message: 'Backup export was not started.' });
      if (aborted) throw fail({ status: 'cancelled' });
      const chunk = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
      if (adapter === 'android') {
        if (hasChunked) {
          for (const piece of splitBytes(chunk, 256 * 1024)) {
            const res = await bridgeCall(bridge, 'writeFileChunk', [transferId, base64FromBytes(piece)], win, runtime);
            if (res.status !== 'written') throw fail(res);
          }
        } else {
          parts.push(chunk.slice());
        }
        return;
      }
      if (adapter === 'browser-picker') {
        try { await writable.write(chunk); }
        catch (error) { throw fail({ status: 'error', message: error instanceof Error ? error.message : 'Could not write the backup file.' }); }
        return;
      }
      if (adapter === 'browser-download') {
        parts.push(chunk.slice());
        return;
      }
      throw fail({ status: 'error', message: 'Backup saving is unavailable.' });
    },
    async finish() {
      if (!prepared) return { status: 'error', adapter, filename: file.filename, message: 'Backup export was not started.' };
      if (adapter === 'android') {
        if (hasChunked) {
          const id = transferId;
          transferId = null;
          const res = await bridgeCall(bridge, 'finishFileChunked', [id], win, runtime);
          return { ...res, adapter: 'android', filename: res.filename || file.filename };
        }
        const all = concatBytes(parts);
        parts = [];
        const res = await bridgeCall(bridge, 'saveBinaryFile', [file.filename, base64FromBytes(all), file.mime], win, runtime);
        return { ...res, adapter: 'android', filename: res.filename || file.filename };
      }
      if (adapter === 'browser-picker') {
        try { await writable.close(); writable = null; }
        catch (error) { return { status: 'error', adapter, filename: file.filename, message: error instanceof Error ? error.message : 'Save failed.' }; }
        return { status: 'saved', adapter: 'browser-picker', filename: file.filename };
      }
      if (adapter === 'browser-download') {
        const Url = runtime.URL;
        const BlobCtor = runtime.Blob;
        if (!doc || !Url?.createObjectURL || !BlobCtor) {
          return { status: 'error', adapter: 'unavailable', message: 'File saving is unavailable.' };
        }
        const blob = new BlobCtor(/** @type {any} */ (parts), { type: file.mime });
        parts = [];
        const url = Url.createObjectURL(blob);
        const anchor = doc.createElement('a');
        anchor.href = url;
        anchor.download = file.filename;
        anchor.hidden = true;
        doc.body?.appendChild(anchor);
        anchor.click();
        anchor.remove();
        scheduleTimeout(runtime, () => Url.revokeObjectURL(url), 0);
        return { status: 'started', adapter: 'browser-download', filename: file.filename };
      }
      return { status: 'error', adapter: 'unavailable', message: 'File saving is unavailable.' };
    },
    async abort() {
      aborted = true;
      if (adapter === 'android' && transferId && hasChunked) {
        const id = transferId;
        transferId = null;
        try { await bridgeCall(bridge, 'abortFileChunked', [id], win, runtime, 5000); } catch { /* best-effort */ }
      } else if (adapter === 'browser-picker' && writable) {
        const active = writable;
        writable = null;
        try { await active.abort(); } catch { try { await active.close(); } catch { /* ignore */ } }
      }
      parts = [];
    },
  };
}

/**
 * Write a complete OHB archive through the platform export adapter and report
 * the same honest `{status, adapter}` result shape as saveTextExport.
 */
export async function exportBackupArchive(state, file, deps = {}, providedRuntime = {}) {
  const sink = createStreamingBackupSink(file, providedRuntime);
  const early = await sink.begin();
  if (early) return { result: early, summary: null };
  try {
    const summary = await writeBackupArchive(state, sink, deps);
    const result = await sink.finish();
    return { result, summary };
  } catch (error) {
    await sink.abort();
    const result = /** @type {any} */ (error)?.exportResult
      || (/** @type {any} */ (error)?.name === 'AbortError'
        ? { status: 'cancelled', adapter: sink.adapter, filename: file.filename }
        : { status: 'error', adapter: sink.adapter, filename: file.filename, message: error instanceof Error ? error.message : 'Backup export failed.' });
    return { result, summary: null };
  }
}

/**
 * Write a password-protected (AES-256-GCM) OHB v2 backup through the platform
 * export adapter. The password is used only for the in-flight derivation and is
 * never placed in the filename, result, state or logs.
 */
export async function exportProtectedBackupArchive(state, file, password, deps = {}, providedRuntime = {}) {
  const sink = createStreamingBackupSink(file, providedRuntime);
  const early = await sink.begin();
  if (early) return { result: early, summary: null };
  try {
    const summary = await writeEncryptedBackupArchive(state, sink, password, deps);
    const result = await sink.finish();
    return { result, summary };
  } catch (error) {
    await sink.abort();
    const result = /** @type {any} */ (error)?.exportResult
      || (/** @type {any} */ (error)?.name === 'AbortError'
        ? { status: 'cancelled', adapter: sink.adapter, filename: file.filename }
        : {
          status: 'error', adapter: sink.adapter, filename: file.filename,
          code: /** @type {any} */ (error)?.code || null,
          message: error instanceof Error ? error.message : 'Encrypted backup export failed.',
        });
    return { result, summary: null };
  }
}

