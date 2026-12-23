// @ts-check
// =============================================================================
// DEMO MODE ISOLATION (js/demo/isolation.js)
//
// The public demo runs the real application against a completely separate
// storage universe. Real user data is never read, written, merged, cleared or
// exposed in demo mode.
//
// Isolation is installed BEFORE any application module evaluates:
//   • localStorage and sessionStorage are namespaced through a Storage method
//     shim (`ohdemo:<namespace>:<key>`). Real keys are invisible and untouched.
//   • IndexedDB database names are suffixed by the same namespace (db.js and
//     state/split-storage.js call demoDatabaseName). Demo routes, streams,
//     photos and split slices therefore live in separate databases.
//   • Android native bridges (state mirror, Garmin, Health Connect, GPS,
//     notifications, automatic/remote backup, file export) are hidden so demo
//     mode cannot access credentials, request permissions or start background
//     work.
//   • Network writes, geolocation, notifications, wake lock and vibration are
//     disabled for the demo session.
//
// The namespace is stored in sessionStorage, so each browser tab gets its own
// isolated demo session while reloads preserve the in-demo changes. Nothing in
// this module writes an unprefixed localStorage key.
// =============================================================================

export const DEMO_NAMESPACE_MARKER = 'openhybrid_demo_namespace_v1';
export const DEMO_KEY_PREFIX = 'ohdemo:';
const NAMESPACE_RE = /^d_[a-z0-9]{8,32}$/;
const NATIVE_BRIDGES = Object.freeze([
  'HybridAutoBackupBridge',
  'HybridFileExportBridge',
  'HybridGarminBridge',
  'HybridGpsBridge',
  'HybridHealthBridge',
  'HybridNotifyBridge',
  'HybridRemoteBackupBridge',
  'HybridStateMirrorBridge',
]);

let active = false;
let namespace = '';
let prefix = '';
/** @type {null | { local: Storage, session: Storage, proto: any, originals: any }} */
let shim = null;

/** True when a location pathname addresses the public demo entry. */
export function isDemoLocation(locationLike) {
  if (!locationLike) return false;
  const path = String(locationLike.pathname || '').replace(/\/+$/, '') || '/';
  return path === '/demo' || path === '/demo.html';
}

/** True when the current tab is running the isolated demo environment. */
export function isDemoActive() {
  return active;
}

/** The active demo namespace (`d_…`) or empty string outside demo mode. */
export function demoNamespace() {
  return namespace;
}

/** Namespace any logical localStorage/sessionStorage key for demo mode. */
export function demoStorageKey(key) {
  const text = String(key);
  return active ? prefix + text : text;
}

/** Namespace any IndexedDB database name for demo mode. */
export function demoDatabaseName(name) {
  const text = String(name);
  return active ? `${prefix}db:${text}` : text;
}

/** Prefix used for every demo storage key (empty outside demo mode). */
export function demoPrefix() {
  return prefix;
}

function randomNamespace() {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(8);
      crypto.getRandomValues(bytes);
      return `d_${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
    }
  } catch { /* fall through */ }
  return `d_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`.slice(0, 20);
}

function listPrefixedKeys(nativeStorage, keyPrefix, originals = null) {
  const out = [];
  try {
    // Always use the saved native Storage methods: after installation the
    // prototype methods are shimmed, so calling storage.key()/length here would
    // recurse into this shim forever.
    const total = originals?.length?.get
      ? Number(originals.length.get.call(nativeStorage)) || 0
      : Number(nativeStorage.length) || 0;
    for (let i = 0; i < total; i += 1) {
      const key = originals?.key
        ? originals.key.call(nativeStorage, i)
        : nativeStorage.key(i);
      if (typeof key === 'string' && key.startsWith(keyPrefix)) out.push(key);
    }
  } catch { /* ignore */ }
  return out;
}

/**
 * Install isolation for the current document. Idempotent and cheap to call
 * before modules evaluate. Returns true only when demo isolation is active.
 * @param {any} [win]
 */
export function installDemoIsolation(win = typeof window !== 'undefined' ? window : null) {
  if (active) return true;
  if (!win || !isDemoLocation(win.location)) return false;
  let nativeLocal;
  let nativeSession;
  try {
    nativeLocal = win.localStorage;
    nativeSession = win.sessionStorage;
  } catch {
    return false;
  }
  if (!nativeLocal || !nativeSession) return false;

  // One namespace per browser tab. sessionStorage survives reload/Back/Forward
  // and is not shared with a real application tab.
  let ns = '';
  try { ns = nativeSession.getItem(DEMO_NAMESPACE_MARKER) || ''; } catch { /* ignore */ }
  if (!NAMESPACE_RE.test(ns)) {
    ns = randomNamespace();
    try { nativeSession.setItem(DEMO_NAMESPACE_MARKER, ns); } catch { return false; }
  }

  const proto = win.Storage && win.Storage.prototype;
  if (!proto) return false;
  const originals = {
    getItem: proto.getItem,
    setItem: proto.setItem,
    removeItem: proto.removeItem,
    clear: proto.clear,
    key: proto.key,
    length: Object.getOwnPropertyDescriptor(proto, 'length'),
  };
  if (!originals.getItem || !originals.setItem || !originals.removeItem || !originals.clear || !originals.key) {
    return false;
  }

  namespace = ns;
  prefix = `${DEMO_KEY_PREFIX}${ns}:`;
  const isLocal = (self) => self === nativeLocal;
  const isSession = (self) => self === nativeSession;
  const logicalKeyFor = (self, key) => {
    if (typeof key !== 'string') return null;
    if (isSession(self) && key === DEMO_NAMESPACE_MARKER) return key;
    return prefix + key;
  };
  const storageFor = (self) => (isLocal(self) ? nativeLocal : isSession(self) ? nativeSession : null);

  try {
    proto.getItem = function getItem(key) {
      const store = storageFor(this);
      if (!store) return originals.getItem.call(this, key);
      const mapped = logicalKeyFor(this, String(key));
      return mapped == null ? null : originals.getItem.call(store, mapped);
    };
    proto.setItem = function setItem(key, value) {
      const store = storageFor(this);
      if (!store) return originals.setItem.call(this, key, value);
      const mapped = logicalKeyFor(this, String(key));
      if (mapped == null) throw new win.TypeError('Invalid storage key');
      return originals.setItem.call(store, mapped, String(value));
    };
    proto.removeItem = function removeItem(key) {
      const store = storageFor(this);
      if (!store) return originals.removeItem.call(this, key);
      const mapped = logicalKeyFor(this, String(key));
      if (mapped == null) return undefined;
      return originals.removeItem.call(store, mapped);
    };
    proto.clear = function clear() {
      const store = storageFor(this);
      if (!store) return originals.clear.call(this);
      for (const full of listPrefixedKeys(store, prefix, originals)) originals.removeItem.call(store, full);
    };
    proto.key = function key(index) {
      const store = storageFor(this);
      if (!store) return originals.key.call(this, index);
      let visible = listPrefixedKeys(store, prefix, originals).map((full) => full.slice(prefix.length));
      if (isSession(this)) {
        if (originals.getItem.call(store, DEMO_NAMESPACE_MARKER) != null) visible.unshift(DEMO_NAMESPACE_MARKER);
      }
      return index >= 0 && index < visible.length ? visible[index] : null;
    };
    if (originals.length && originals.length.configurable) {
      Object.defineProperty(proto, 'length', {
        configurable: true,
        get() {
          const store = storageFor(this);
          if (!store) return originals.length.get.call(this);
          let count = listPrefixedKeys(store, prefix, originals).length;
          if (isSession(this) && originals.getItem.call(store, DEMO_NAMESPACE_MARKER) != null) count += 1;
          return count;
        },
      });
    }
  } catch {
    // Restore any partial shim and fail closed (do not initialise demo).
    try {
      proto.getItem = originals.getItem;
      proto.setItem = originals.setItem;
      proto.removeItem = originals.removeItem;
      proto.clear = originals.clear;
      proto.key = originals.key;
      if (originals.length) Object.defineProperty(proto, 'length', originals.length);
    } catch { /* ignore */ }
    namespace = '';
    prefix = '';
    return false;
  }

  shim = { local: nativeLocal, session: nativeSession, proto, originals };
  active = true;
  try {
    win.document?.documentElement?.setAttribute('data-demo-boot', 'pending');
    win.document?.documentElement?.classList.add('demo-mode');
  } catch { /* ignore */ }

  // Hide every native integration bridge before any app module can call it.
  for (const bridge of NATIVE_BRIDGES) {
    try {
      Object.defineProperty(win, bridge, {
        configurable: true,
        enumerable: false,
        get: () => undefined,
        set: () => {},
      });
    } catch { /* best-effort; feature guards still fail closed */ }
  }

  // No permission prompts or hardware access from demo mode.
  try {
    const geo = win.navigator?.geolocation;
    if (geo) {
      const denied = (success, failure) => {
        if (typeof failure === 'function') {
          try { failure({ code: 1, message: 'Location is disabled in demo mode.' }); } catch { /* ignore */ }
        }
      };
      geo.getCurrentPosition = (success, failure) => denied(success, failure);
      geo.watchPosition = (success, failure) => { denied(success, failure); return 0; };
      geo.clearWatch = () => {};
    }
    if (win.Notification && typeof win.Notification.requestPermission === 'function') {
      win.Notification.requestPermission = () => Promise.resolve('denied');
    }
    if (win.navigator?.wakeLock && typeof win.navigator.wakeLock.request === 'function') {
      win.navigator.wakeLock.request = () => Promise.reject(new Error('Wake lock is disabled in demo mode.'));
    }
    if (typeof win.navigator?.vibrate === 'function') {
      win.navigator.vibrate = () => false;
    }
    // Block cross-origin or state-changing network requests from demo code.
    // Same-origin GETs (static assets, service worker) still work offline.
    const nativeFetch = win.fetch?.bind(win);
    if (nativeFetch) {
      win.fetch = (input, init = {}) => {
        let requestUrl = '';
        let method = 'GET';
        try {
          if (typeof input === 'string') requestUrl = input;
          else if (input && typeof input.url === 'string') requestUrl = input.url;
          else requestUrl = String(input);
          method = String(init?.method || (input && input.method) || 'GET').toUpperCase();
          const url = new URL(requestUrl, win.location.href);
          if (url.origin !== win.location.origin || !['GET', 'HEAD'].includes(method)) {
            return Promise.reject(new Error('Network access is disabled in demo mode.'));
          }
        } catch (error) {
          if (error instanceof Error && /demo mode/i.test(error.message)) return Promise.reject(error);
          return Promise.reject(new Error('Network access is disabled in demo mode.'));
        }
        return nativeFetch(input, init);
      };
    }
  } catch { /* non-fatal */ }

  return true;
}

function deleteDatabaseNamed(win, name) {
  return new Promise((resolve) => {
    try {
      const idb = win.indexedDB;
      if (!idb || typeof idb.deleteDatabase !== 'function') { resolve(false); return; }
      let settled = false;
      const done = (ok) => { if (!settled) { settled = true; resolve(ok); } };
      const req = idb.deleteDatabase(name);
      req.onsuccess = () => done(true);
      req.onerror = () => done(false);
      req.onblocked = () => done(false);
    } catch { resolve(false); }
  });
}

/**
 * Clear every key/database owned by the active demo namespace, preserving the
 * namespace marker so a reload re-seeds a fresh demo. Real storage is never
 * touched. Returns { ok, removedKeys, removedDatabases }.
 */
export async function clearDemoData(win = typeof window !== 'undefined' ? window : null) {
  if (!active || !shim) return { ok: false, removedKeys: 0, removedDatabases: 0 };
  let removedKeys = 0;
  for (const full of listPrefixedKeys(shim.local, prefix, shim.originals)) {
    try { shim.originals.removeItem.call(shim.local, full); removedKeys += 1; } catch { /* ignore */ }
  }
  for (const full of listPrefixedKeys(shim.session, prefix, shim.originals)) {
    try { shim.originals.removeItem.call(shim.session, full); removedKeys += 1; } catch { /* ignore */ }
  }
  const dbNames = new Set();
  try {
    const idb = win?.indexedDB;
    if (idb && typeof idb.databases === 'function') {
      const list = await idb.databases();
      for (const info of list || []) {
        const name = String(info?.name || '');
        if (name.startsWith(`${prefix}db:`)) dbNames.add(name);
      }
    }
  } catch { /* fall through to known names */ }
  dbNames.add(demoDatabaseName('HybridTrainingDB'));
  dbNames.add(demoDatabaseName('HybridStateSlicesDB'));
  let removedDatabases = 0;
  for (const name of dbNames) {
    if (await deleteDatabaseNamed(win, name)) removedDatabases += 1;
  }
  return { ok: true, removedKeys, removedDatabases };
}

/** Clear demo data and reload into a fresh sample dataset. */
export async function resetDemo(win = typeof window !== 'undefined' ? window : null) {
  if (!active) return false;
  await clearDemoData(win);
  try { win?.location?.reload?.(); } catch { /* ignore */ }
  return true;
}

/** Exit the demo into the real application origin (real data or welcome). */
export function exitDemo(win = typeof window !== 'undefined' ? window : null, options = {}) {
  if (!win) return false;
  const target = options.welcome === true ? '/?welcome=1' : '/';
  try { win.location.assign(target); } catch { win.location.href = target; }
  return true;
}

// Auto-install at import time so the namespaced Storage exists before any
// state/database module reads it. Safe no-op outside `/demo` and in Node.
export const demoInstalledAtLoad = (() => {
  try {
    if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
      return installDemoIsolation(window);
    }
  } catch { /* ignore */ }
  return false;
})();
