// @ts-check
// =============================================================================
// PERSONAL BACKGROUNDS (js/appearance/backgrounds.js)
//
// Local-first personal Home backgrounds for 0.43.0 M1.
//
//   • Binary image blobs live ONLY in a dedicated IndexedDB database
//     (`HybridAppearanceDB`, demo-namespaced). appState/localStorage carries
//     bounded metadata only, under settings.studio3.backgrounds.
//   • Uploads are decoded, scaled down and re-encoded through a canvas. The
//     re-encode drops EXIF/GPS and every other embedded metadata block; the
//     original file is never stored or uploaded.
//   • Bounded: up to 3 images, <= 12 MiB input, <= 2.5 MiB optimised output,
//     <= 1920 px longest edge.
//   • Blobs are device-local. Ordinary backups carry metadata only; the
//     explicit "background pack" export is an opt-in portable copy, and
//     restoring metadata on another device surfaces missing-resource recovery
//     instead of silently dropping the references.
// =============================================================================
import { demoDatabaseName } from '../demo/isolation.js';

export const APPEARANCE_DB_NAME = demoDatabaseName('HybridAppearanceDB');
export const BACKGROUND_STORE = 'backgrounds';

export const BACKGROUND_LIMITS = Object.freeze({
  maxItems: 3,
  maxInputBytes: 12 * 1024 * 1024,
  maxOutputBytes: 2.5 * 1024 * 1024,
  maxDimension: 1920,
  minEdge: 32,
  maxNameLength: 60,
  maxMetaBytes: 64 * 1024,
});

export const BACKGROUND_MIME_TYPES = Object.freeze([
  'image/jpeg', 'image/png', 'image/webp', 'image/avif',
]);

export const BACKGROUND_SCOPES = Object.freeze([
  { id: 'home', label: 'Home only' },
  { id: 'dashboard', label: 'New dashboard' },
  { id: 'all', label: 'All main screens' },
]);

export const BACKGROUND_ID_RE = /^bg_[a-z0-9]{6,24}$/;

export function newBackgroundId() {
  let suffix = '';
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(9);
      crypto.getRandomValues(bytes);
      suffix = Array.from(bytes, (b) => (b % 36).toString(36)).join('');
    }
  } catch { /* fallback below */ }
  if (suffix.length < 6) suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`.slice(0, 12);
  return `bg_${suffix.replace(/[^a-z0-9]/g, '').slice(0, 18)}`;
}

const clampNumber = (value, min, max, fallback) => {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, Math.round(number * 100) / 100));
};

function cleanName(value, fallback = 'Background') {
  const text = String(value == null ? '' : value)
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, BACKGROUND_LIMITS.maxNameLength);
  return text || fallback;
}

/**
 * Validate/normalise one stored background metadata entry (no binary data).
 * @param {any} raw
 * @returns {null | {id:string,name:string,width:number,height:number,bytes:number,createdAt:string}}
 */
export function normalizeBackgroundMeta(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const id = String(raw.id == null ? '' : raw.id).trim();
  if (!BACKGROUND_ID_RE.test(id)) return null;
  const width = clampNumber(raw.width, BACKGROUND_LIMITS.minEdge, 8192, 0);
  const height = clampNumber(raw.height, BACKGROUND_LIMITS.minEdge, 8192, 0);
  if (width <= 0 || height <= 0) return null;
  const bytes = clampNumber(raw.bytes, 1, BACKGROUND_LIMITS.maxOutputBytes, 0);
  if (bytes <= 0) return null;
  const created = typeof raw.createdAt === 'string' ? raw.createdAt : '';
  const createdAt = created && !Number.isNaN(Date.parse(created)) ? new Date(created).toISOString() : new Date(0).toISOString();
  return {
    id,
    name: cleanName(raw.name, 'Background'),
    width: Math.round(width),
    height: Math.round(height),
    bytes: Math.round(bytes),
    createdAt,
  };
}

/**
 * Normalise settings.studio3.backgrounds. Bounded and safe for any partial or
 * hostile input: unknown ids, duplicates and oversized lists are dropped.
 * @param {any} raw
 */
export function normalizeBackgroundPrefs(raw) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  /** @type {Array<{id:string,name:string,width:number,height:number,bytes:number,createdAt:string}>} */
  const items = [];
  const seen = new Set();
  for (const entry of Array.isArray(source.items) ? source.items : []) {
    if (items.length >= BACKGROUND_LIMITS.maxItems) break;
    const item = normalizeBackgroundMeta(entry);
    if (!item || seen.has(item.id)) continue;
    seen.add(item.id);
    items.push(item);
  }
  const requestedActive = typeof source.activeId === 'string' ? source.activeId.trim() : '';
  const activeId = items.some((item) => item.id === requestedActive) ? requestedActive : '';
  const scope = ['home', 'dashboard', 'all'].includes(source.scope) ? source.scope : 'home';
  return {
    activeId,
    dim: clampNumber(source.dim, 0, 85, 55),
    blur: clampNumber(source.blur, 0, 20, 0),
    focusX: clampNumber(source.focusX, 0, 100, 50),
    focusY: clampNumber(source.focusY, 0, 100, 50),
    zoom: clampNumber(source.zoom, 100, 200, 100),
    scope,
    items,
  };
}

/** @param {any} settings */
export function backgroundPrefsFrom(settings) {
  return normalizeBackgroundPrefs(settings?.studio3?.backgrounds);
}

export function backgroundById(prefs, id) {
  return normalizeBackgroundPrefs(prefs).items.find((item) => item.id === id) || null;
}

/** Metadata entries whose binary blob is not present in the supplied id set. */
export function missingBackgroundItems(prefs, presentIds) {
  const present = presentIds instanceof Set ? presentIds : new Set(presentIds || []);
  const normalized = normalizeBackgroundPrefs(prefs);
  return normalized.items.filter((item) => !present.has(item.id));
}

/** Validate a selected file before decoding. */
export function validateBackgroundFile(file) {
  if (!file || typeof file !== 'object') return { ok: false, reason: 'Choose an image file.' };
  const type = String(file.type || '').toLowerCase();
  const size = Number(file.size);
  if (!BACKGROUND_MIME_TYPES.includes(type)) {
    return { ok: false, reason: 'Choose a JPEG, PNG, WebP or AVIF image. SVG and other file types are not supported.' };
  }
  if (!Number.isFinite(size) || size <= 0) return { ok: false, reason: 'That image file is empty or unreadable.' };
  if (size > BACKGROUND_LIMITS.maxInputBytes) {
    return { ok: false, reason: `That image is larger than ${Math.round(BACKGROUND_LIMITS.maxInputBytes / (1024 * 1024))} MB. Choose a smaller image.` };
  }
  return { ok: true };
}

function loadImageElement(source) {
  return new Promise((resolve, reject) => {
    if (typeof Image === 'undefined' || typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
      reject(new Error('Image decoding is unavailable in this environment.'));
      return;
    }
    const url = URL.createObjectURL(source);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That image could not be decoded.')); };
    img.src = url;
  });
}

function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve, reject) => {
    if (typeof canvas.toBlob !== 'function') { reject(new Error('Image encoding is unavailable in this environment.')); return; }
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('That image could not be encoded.'));
    }, type, quality);
  });
}

/**
 * Decode, bound and re-encode an image through a canvas. Re-encoding removes
 * EXIF/GPS/XMP/IPTC and all embedded metadata because only decoded pixels are
 * copied into the fresh output.
 *
 * @param {any} file File/Blob-like input
 * @param {{ decode?: (file:any) => Promise<any>, createCanvas?: (w:number,h:number) => any, type?: string }} [opts]
 */
export async function optimizeBackgroundImage(file, opts = {}) {
  const check = validateBackgroundFile(file);
  if (!check.ok) throw new Error(check.reason);
  let source;
  if (typeof opts.decode === 'function') {
    source = await opts.decode(file);
  } else if (typeof createImageBitmap === 'function') {
    try { source = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
    catch { throw new Error('That image could not be decoded.'); }
  } else {
    source = await loadImageElement(file);
  }
  const sourceWidth = Math.max(0, Number(source?.width) || 0);
  const sourceHeight = Math.max(0, Number(source?.height) || 0);
  if (!sourceWidth || !sourceHeight) throw new Error('That image has no readable dimensions.');
  let scale = Math.min(1, BACKGROUND_LIMITS.maxDimension / Math.max(sourceWidth, sourceHeight));
  let width = Math.max(1, Math.round(sourceWidth * scale));
  let height = Math.max(1, Math.round(sourceHeight * scale));
  if (Math.max(width, height) < BACKGROUND_LIMITS.minEdge) throw new Error('That image is too small to use as a background.');
  const outputType = opts.type === 'image/webp' ? 'image/webp' : 'image/jpeg';
  const createCanvas = typeof opts.createCanvas === 'function'
    ? opts.createCanvas
    : (w, h) => {
        if (typeof document === 'undefined') throw new Error('Image processing is unavailable in this environment.');
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        return canvas;
      };
  let attempts = [{ scale, quality: 0.86 }, { scale, quality: 0.76 }, { scale, quality: 0.64 }, { scale: scale * 0.8, quality: 0.72 }, { scale: scale * 0.65, quality: 0.7 }];
  let lastBlob = null;
  try {
    for (const attempt of attempts) {
      width = Math.max(1, Math.round(sourceWidth * attempt.scale));
      height = Math.max(1, Math.round(sourceHeight * attempt.scale));
      if (Math.max(width, height) < BACKGROUND_LIMITS.minEdge) break;
      const canvas = createCanvas(width, height);
      const ctx = canvas.getContext?.('2d');
      if (ctx) {
        if (outputType === 'image/jpeg') {
          ctx.fillStyle = 'black';
          ctx.fillRect(0, 0, width, height);
        }
        ctx.drawImage(source, 0, 0, width, height);
      }
      const blob = await canvasToBlob(canvas, outputType, attempt.quality);
      lastBlob = blob;
      if (blob.size <= BACKGROUND_LIMITS.maxOutputBytes) {
        return { blob, width, height, bytes: blob.size, type: outputType };
      }
      if (typeof canvas.width === 'number') { canvas.width = 0; canvas.height = 0; }
    }
  } finally {
    try { source?.close?.(); } catch { /* ignore */ }
  }
  void lastBlob;
  throw new Error('That image could not be optimised within the size limit. Try a smaller or simpler image.');
}

function openAppearanceDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('Local image storage is unavailable.')); return; }
    let req;
    try { req = indexedDB.open(APPEARANCE_DB_NAME, 1); }
    catch { reject(new Error('Local image storage is unavailable.')); return; }
    let settled = false;
    req.onerror = () => { if (!settled) { settled = true; reject(new Error('Local image storage could not be opened.')); } };
    req.onblocked = () => { if (!settled) { settled = true; reject(new Error('Local image storage is busy in another tab. Close other tabs and try again.')); } };
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(BACKGROUND_STORE)) db.createObjectStore(BACKGROUND_STORE);
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => { try { db.close(); } catch { /* ignore */ } };
      if (settled) { try { db.close(); } catch { /* ignore */ } return; }
      settled = true;
      resolve(db);
    };
  });
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error || new Error('Local image storage failed.'));
    tx.onabort = () => reject(tx.error || new Error('Local image storage was interrupted.'));
  });
}

/**
 * Map a local storage failure to honest user copy. Quota errors are explicit;
 * other storage failures leave existing data untouched and advise retrying.
 * @param {any} err
 */
export function describeBackgroundStorageError(err) {
  const name = String(err?.name || '');
  const message = String(err?.message || '');
  if (name === 'QuotaExceededError' || /quota/i.test(`${name} ${message}`)) {
    return 'There is not enough local storage for another background. Remove one image or free device storage and try again.';
  }
  return 'The background image could not be saved on this device.';
}

/** Store one processed background blob. Rejects on quota/storage failure. */
export async function saveBackgroundBlob(id, record) {
  if (!BACKGROUND_ID_RE.test(String(id || ''))) throw new Error('Invalid background identifier.');
  const blob = record?.blob;
  if (!(blob instanceof Blob)) throw new Error('Invalid background image data.');
  if (blob.size > BACKGROUND_LIMITS.maxOutputBytes) throw new Error('Background image exceeds the local size limit.');
  const db = await openAppearanceDb();
  try {
    const tx = db.transaction(BACKGROUND_STORE, 'readwrite');
    tx.objectStore(BACKGROUND_STORE).put({
      id,
      blob,
      type: record.type || blob.type || 'image/jpeg',
      width: Number(record.width) || 0,
      height: Number(record.height) || 0,
      bytes: blob.size,
      createdAt: typeof record.createdAt === 'string' ? record.createdAt : new Date().toISOString(),
    }, id);
    await txDone(tx);
  } catch (err) {
    throw new Error(describeBackgroundStorageError(err));
  } finally { try { db.close(); } catch { /* ignore */ } }
}

/** @returns {Promise<null | {id:string,blob:Blob,type:string,width:number,height:number,bytes:number,createdAt:string}>} */
export async function getBackgroundBlob(id) {
  if (!BACKGROUND_ID_RE.test(String(id || ''))) return null;
  let db;
  try { db = await openAppearanceDb(); } catch { return null; }
  try {
    const tx = db.transaction(BACKGROUND_STORE, 'readonly');
    const record = await new Promise((resolve) => {
      const req = tx.objectStore(BACKGROUND_STORE).get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
    if (!record || !(record.blob instanceof Blob)) return null;
    return record;
  } catch { return null; } finally { try { db.close(); } catch { /* ignore */ } }
}

export async function deleteBackgroundBlob(id) {
  if (!BACKGROUND_ID_RE.test(String(id || ''))) return false;
  let db;
  try { db = await openAppearanceDb(); } catch { return false; }
  try {
    const tx = db.transaction(BACKGROUND_STORE, 'readwrite');
    tx.objectStore(BACKGROUND_STORE).delete(id);
    await txDone(tx);
    return true;
  } catch { return false; } finally { try { db.close(); } catch { /* ignore */ } }
}

export async function listBackgroundBlobIds() {
  let db;
  try { db = await openAppearanceDb(); } catch { return []; }
  try {
    const tx = db.transaction(BACKGROUND_STORE, 'readonly');
    const keys = await new Promise((resolve) => {
      const req = tx.objectStore(BACKGROUND_STORE).getAllKeys();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result.filter((k) => typeof k === 'string') : []);
      req.onerror = () => resolve([]);
    });
    return keys;
  } catch { return []; } finally { try { db.close(); } catch { /* ignore */ } }
}

export async function clearAppearanceDatabase() {
  if (typeof indexedDB === 'undefined' || typeof indexedDB.deleteDatabase !== 'function') return false;
  return new Promise((resolve) => {
    let settled = false;
    const done = (ok) => { if (!settled) { settled = true; resolve(ok); } };
    try {
      const req = indexedDB.deleteDatabase(APPEARANCE_DB_NAME);
      req.onsuccess = () => done(true);
      req.onerror = () => done(false);
      req.onblocked = () => done(false);
    } catch { done(false); }
  });
}

/** Read every referenced blob for an explicit opt-in background pack. */
export async function collectBackgroundPack(prefs) {
  const normalized = normalizeBackgroundPrefs(prefs);
  const entries = [];
  for (const item of normalized.items) {
    const record = await getBackgroundBlob(item.id);
    if (!record) continue;
    entries.push({ meta: item, record });
  }
  return entries;
}

function bytesToBase64(bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunk)));
  }
  return btoa(binary);
}
function base64ToBytes(text) {
  const binary = atob(text);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}
export async function blobToBase64(blob) {
  const buffer = await blob.arrayBuffer();
  return bytesToBase64(new Uint8Array(buffer));
}
export function base64ToBlob(text, type) {
  return new Blob([base64ToBytes(text)], { type });
}

/**
 * Explicit opt-in portable appearance background pack (metadata + images).
 * Never written automatically to backups/sync.
 */
export async function buildBackgroundPack(prefs, { now = new Date().toISOString() } = {}) {
  const normalized = normalizeBackgroundPrefs(prefs);
  const entries = await collectBackgroundPack(normalized);
  const items = [];
  const includedIds = new Set();
  for (const { meta, record } of entries) {
    includedIds.add(meta.id);
    items.push({ meta, type: record.type || 'image/jpeg', dataBase64: await blobToBase64(record.blob) });
  }
  return {
    format: 'openhybrid-appearance-pack',
    version: 1,
    exportedAt: now,
    includesBlobs: true,
    prefs: {
      activeId: includedIds.has(normalized.activeId) ? normalized.activeId : '',
      dim: normalized.dim, blur: normalized.blur,
      focusX: normalized.focusX, focusY: normalized.focusY, zoom: normalized.zoom,
      scope: normalized.scope,
      items: normalized.items.filter((item) => includedIds.has(item.id)),
    },
    items,
  };
}

/**
 * Validate an imported background pack before any write. Returns clean records
 * to apply atomically; any invalid item rejects the whole pack.
 * @param {any} payload
 */
export function validateBackgroundPack(payload) {
  const maxBytes = BACKGROUND_LIMITS.maxOutputBytes * BACKGROUND_LIMITS.maxItems + BACKGROUND_LIMITS.maxMetaBytes;
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return { ok: false, reason: 'That file is not an openHybrid background pack.' };
  if (payload.format !== 'openhybrid-appearance-pack') return { ok: false, reason: 'That file is not an openHybrid background pack.' };
  if (payload.version !== 1) return { ok: false, reason: 'That background pack uses an unsupported version.' };
  if (!Array.isArray(payload.items) || payload.items.length > BACKGROUND_LIMITS.maxItems) return { ok: false, reason: 'A background pack can contain at most 3 images.' };
  const packPrefs = normalizeBackgroundPrefs(payload.prefs);
  const items = [];
  const seen = new Set();
  let total = 0;
  for (const raw of payload.items) {
    if (!raw || typeof raw !== 'object') return { ok: false, reason: 'The background pack contains an invalid image entry.' };
    const meta = normalizeBackgroundMeta(raw.meta);
    if (!meta || seen.has(meta.id)) return { ok: false, reason: 'The background pack contains invalid or duplicate metadata.' };
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(raw.type)) return { ok: false, reason: 'The background pack contains an unsupported image type.' };
    if (typeof raw.dataBase64 !== 'string' || !raw.dataBase64 || raw.dataBase64.length > Math.ceil(BACKGROUND_LIMITS.maxOutputBytes * 1.4)) {
      return { ok: false, reason: 'The background pack contains an oversized or missing image.' };
    }
    let bytes;
    try { bytes = base64ToBytes(raw.dataBase64); } catch { return { ok: false, reason: 'The background pack image data is not valid.' }; }
    if (!bytes.length || bytes.length > BACKGROUND_LIMITS.maxOutputBytes) return { ok: false, reason: 'The background pack contains an oversized image.' };
    total += bytes.length;
    if (total > BACKGROUND_LIMITS.maxOutputBytes * BACKGROUND_LIMITS.maxItems) return { ok: false, reason: 'The background pack is too large.' };
    // Check common raster signatures (JPEG FFD8, PNG 89504E47, WebP RIFF….WEBP).
    const isJpeg = raw.type === 'image/jpeg' && bytes[0] === 0xff && bytes[1] === 0xd8;
    const isPng = raw.type === 'image/png' && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
    const isWebp = raw.type === 'image/webp' && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;
    if (!isJpeg && !isPng && !isWebp) return { ok: false, reason: 'The background pack image data does not match its declared type.' };
    seen.add(meta.id);
    items.push({ meta, type: raw.type, blob: new Blob([bytes], { type: raw.type }) });
  }
  const includedIds = new Set(items.map((entry) => entry.meta.id));
  if (items.length < packPrefs.items.length || !packPrefs.items.every((entry) => includedIds.has(entry.id))) {
    return { ok: false, reason: 'The background pack metadata references images that are not included.' };
  }
  if (packPrefs.activeId && !includedIds.has(packPrefs.activeId)) {
    return { ok: false, reason: 'The background pack active image is not included.' };
  }
  return { ok: true, prefs: packPrefs, items, totalBytes: Math.min(total, maxBytes) };
}

/** Restore a validated pack into the local binary store. Rolls back if any write fails. */
export async function restoreBackgroundPack(validated) {
  if (!validated?.ok) throw new Error(validated?.reason || 'Invalid background pack.');
  let writtenCount = 0;
  try {
    for (const entry of validated.items) {
      await saveBackgroundBlob(entry.meta.id, {
        blob: entry.blob, type: entry.type,
        width: entry.meta.width, height: entry.meta.height,
        createdAt: entry.meta.createdAt,
      });
      writtenCount += 1;
    }
  } catch (err) {
    for (const entry of validated.items.slice(0, writtenCount)) {
      try { await deleteBackgroundBlob(entry.meta.id); } catch { /* best effort rollback */ }
    }
    throw err;
  }
  return validated.prefs;
}
