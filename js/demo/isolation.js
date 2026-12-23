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
const DEMO_DB_NAME_RE = /^ohdemo:d_[a-z0-9]{8,32}:db:/;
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
let sealed = false;
let namespace = '';
let prefix = '';
/** @type {null | { local: Storage, session: Storage, proto: any, originals: any, localView: any, sessionView: any, idbView: any, nativeIdb: any }} */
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

const DEMO_LAST_SEEN_KEY = '__last_seen';

function logicalDemoKeys(nativeStore, keyPrefix, originals = null) {
  return listPrefixedKeys(nativeStore, keyPrefix, originals)
    .map((full) => full.slice(keyPrefix.length))
    .filter((key) => key !== DEMO_LAST_SEEN_KEY);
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
      if (sealed) return undefined;
      const mapped = logicalKeyFor(this, String(key));
      if (mapped == null) throw new win.TypeError('Invalid storage key');
      return originals.setItem.call(store, mapped, String(value));
    };
    proto.removeItem = function removeItem(key) {
      const store = storageFor(this);
      if (!store) return originals.removeItem.call(this, key);
      if (sealed) return undefined;
      const mapped = logicalKeyFor(this, String(key));
      if (mapped == null) return undefined;
      return originals.removeItem.call(store, mapped);
    };
    proto.clear = function clear() {
      const store = storageFor(this);
      if (!store) return originals.clear.call(this);
      if (sealed) return undefined;
      for (const full of listPrefixedKeys(store, prefix, originals)) originals.removeItem.call(store, full);
    };
    proto.key = function key(index) {
      const store = storageFor(this);
      if (!store) return originals.key.call(this, index);
      const visible = logicalDemoKeys(store, prefix, originals);
      return index >= 0 && index < visible.length ? visible[index] : null;
    };
    if (originals.length && originals.length.configurable) {
      Object.defineProperty(proto, 'length', {
        configurable: true,
        get() {
          const store = storageFor(this);
          if (!store) return originals.length.get.call(this);
          return logicalDemoKeys(store, prefix, originals).length;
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

  shim = { local: nativeLocal, session: nativeSession, proto, originals, localView: null, sessionView: null, idbView: null, nativeIdb: null };
  active = true;

  // Replace the window storage getters with proxies too: Chromium exposes real
  // localStorage keys through named-property access (`localStorage[key]` /
  // `Object.keys(localStorage)`), which bypasses Storage.prototype shims.
  // Views expose only the current demo namespace's keys, methods and length.
  const viewFor = (nativeStore, isSessionStore) => {
    const methods = {
      getItem(key) {
        return originals.getItem.call(nativeStore, prefix + String(key));
      },
      setItem(key, value) {
        if (sealed) return undefined;
        return originals.setItem.call(nativeStore, prefix + String(key), String(value));
      },
      removeItem(key) {
        if (sealed) return undefined;
        return originals.removeItem.call(nativeStore, prefix + String(key));
      },
      clear() {
        if (sealed) return undefined;
        for (const full of listPrefixedKeys(nativeStore, prefix, originals)) {
          originals.removeItem.call(nativeStore, full);
        }
      },
      key(index) {
        const visible = logicalDemoKeys(nativeStore, prefix, originals);
        return index >= 0 && index < visible.length ? visible[index] : null;
      },
    };
    const methodNames = new Set(Object.keys(methods));
    const protoObj = win.Storage?.prototype || proto;
    const objProto = Object.getPrototypeOf(protoObj) || Object.prototype;
    const storageProtoValue = (prop) => {
      if (prop in protoObj) return protoObj[prop];
      if (prop in objProto) return objProto[prop];
      return undefined;
    };
    return new Proxy(nativeStore, {
      get(target, prop) {
        if (typeof prop === 'string') {
          if (prop === 'length') return logicalDemoKeys(nativeStore, prefix, originals).length;
          if (methodNames.has(prop)) return methods[prop];
          const inherited = storageProtoValue(prop);
          if (typeof inherited === 'function') {
            return (...args) => inherited.apply(target, args);
          }
          if (inherited !== undefined) return inherited;
          if (prop === DEMO_LAST_SEEN_KEY) return undefined;
          const value = originals.getItem.call(nativeStore, prefix + prop);
          return value === null ? undefined : value;
        }
        return Reflect.get(target, prop, target);
      },
      set(target, prop, value) {
        if (typeof prop === 'string' && prop !== 'length' && !methodNames.has(prop)) {
          if (!sealed) originals.setItem.call(nativeStore, prefix + prop, String(value));
        }
        return true;
      },
      has(target, prop) {
        if (typeof prop === 'string') {
          if (prop === 'length' || methodNames.has(prop)) return true;
          if (prop === DEMO_LAST_SEEN_KEY) return false;
          return originals.getItem.call(nativeStore, prefix + prop) !== null;
        }
        return false;
      },
      deleteProperty(target, prop) {
        if (typeof prop === 'string' && prop !== DEMO_LAST_SEEN_KEY && !sealed) {
          originals.removeItem.call(nativeStore, prefix + prop);
        }
        return true;
      },
      ownKeys() {
        return logicalDemoKeys(nativeStore, prefix, originals);
      },
      getOwnPropertyDescriptor(target, prop) {
        if (typeof prop !== 'string' || prop === DEMO_LAST_SEEN_KEY) return undefined;
        const value = originals.getItem.call(nativeStore, prefix + prop);
        if (value === null) return undefined;
        return { value, writable: true, enumerable: true, configurable: true };
      },
    });
  };

  const winDescBefore = {
    local: Object.getOwnPropertyDescriptor(win, 'localStorage'),
    session: Object.getOwnPropertyDescriptor(win, 'sessionStorage'),
    idb: Object.getOwnPropertyDescriptor(win, 'indexedDB'),
  };
  try {
    const localView = viewFor(nativeLocal, false);
    const sessionView = viewFor(nativeSession, true);
    Object.defineProperty(win, 'localStorage', {
      configurable: true, enumerable: true, get: () => localView,
    });
    Object.defineProperty(win, 'sessionStorage', {
      configurable: true, enumerable: true, get: () => sessionView,
    });
    shim.localView = localView;
    shim.sessionView = sessionView;
  } catch {
    try {
      if (winDescBefore.local) Object.defineProperty(win, 'localStorage', winDescBefore.local);
      if (winDescBefore.session) Object.defineProperty(win, 'sessionStorage', winDescBefore.session);
    } catch { /* ignore */ }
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
    active = false;
    shim = null;
    return false;
  }

  // Namespace raw IndexedDB open/delete calls and hide real database names from
  // demo enumeration. Existing app callers already use demoDatabaseName; raw
  // names are mapped as well so no demo code can open a real database.
  try {
    const nativeIdb = win.indexedDB;
    if (nativeIdb && typeof nativeIdb.open === 'function') {
      const nativeOpen = nativeIdb.open.bind(nativeIdb);
      const nativeDelete = typeof nativeIdb.deleteDatabase === 'function' ? nativeIdb.deleteDatabase.bind(nativeIdb) : null;
      const nativeDatabases = typeof nativeIdb.databases === 'function' ? nativeIdb.databases.bind(nativeIdb) : null;
      const mapName = (name) => {
        const text = String(name);
        return text.startsWith(prefix) ? text : `${prefix}db:${text}`;
      };
      const idbView = new Proxy(nativeIdb, {
        get(target, prop) {
          if (prop === 'open') {
            return (name, version) => (version === undefined ? nativeOpen(mapName(name)) : nativeOpen(mapName(name), version));
          }
          if (prop === 'deleteDatabase' && nativeDelete) return (name) => nativeDelete(mapName(name));
          if (prop === 'databases' && nativeDatabases) {
            return async () => (await nativeDatabases()).filter((db) => String(db?.name || '').startsWith(prefix));
          }
          const value = Reflect.get(target, prop, target);
          return typeof value === 'function' ? value.bind(target) : value;
        },
      });
      if (winDescBefore.idb && winDescBefore.idb.configurable) {
        Object.defineProperty(win, 'indexedDB', {
          configurable: true, enumerable: true, get: () => idbView,
        });
        shim.idbView = idbView;
        shim.nativeIdb = nativeIdb;
      }
    }
  } catch { /* IndexedDB wrapping is defense-in-depth; app DB names are namespaced */ }

  // Record a lightweight last-seen marker so orphaned demo namespaces from
  // closed tabs can be reclaimed later without ever touching real storage.
  try {
    originals.setItem.call(nativeLocal, `${prefix}${DEMO_LAST_SEEN_KEY}`, new Date().toISOString());
  } catch { /* quota or privacy mode: demo still works in memory */ }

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

  // Back/Forward cache can restore an exited demo document after its namespace
  // was cleared. Unseal only when its namespace still has data; otherwise
  // reload so the demo reseeds cleanly without ever touching real storage.
  try {
    win.addEventListener('pageshow', (event) => {
      if (!event?.persisted || !active) return;
      sealed = false;
      if (logicalDemoKeys(shim.local, prefix, shim.originals).length === 0) {
        try { win.location.reload(); } catch { /* ignore */ }
      }
    });
  } catch { /* ignore */ }

  return true;
}

function deleteDatabaseNamed(win, name) {
  if (typeof name !== 'string' || !DEMO_DB_NAME_RE.test(name)) return Promise.resolve(false);
  return new Promise((resolve) => {
    try {
      const idb = shim?.idbView || win.indexedDB;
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
 * Remove demo namespaces left behind by closed/crashed demo tabs. Only keys
 * under the `ohdemo:` prefix and namespaced demo databases are considered, and
 * a namespace is kept while its last-seen marker is newer than maxAgeMs (or is
 * the current tab's namespace). Real application storage is never touched.
 */
export async function cleanupOrphanDemoNamespaces(
  win = typeof window !== 'undefined' ? window : null,
  { maxAgeMs = 24 * 60 * 60 * 1000, nowMs = Date.now() } = {},
) {
  if (!active || !shim) return { removedNamespaces: 0, removedKeys: 0, removedDatabases: 0 };
  const currentNs = namespace;
  const prefixRe = /^ohdemo:(d_[a-z0-9]{8,32}):/;
  const allLocalKeys = listPrefixedKeys(shim.local, DEMO_KEY_PREFIX, shim.originals);
  const nsKeys = new Map();
  for (const full of allLocalKeys) {
    const match = prefixRe.exec(full);
    if (!match) continue;
    const ns = match[1];
    if (!nsKeys.has(ns)) nsKeys.set(ns, []);
    nsKeys.get(ns).push(full);
  }
  const dbByNs = new Map();
  try {
    const idb = shim.nativeIdb || shim.idbView || win?.indexedDB;
    if (idb && typeof idb.databases === 'function') {
      for (const info of (await idb.databases()) || []) {
        const name = String(info?.name || '');
        if (!name.startsWith(DEMO_KEY_PREFIX)) continue;
        const parts = name.slice(DEMO_KEY_PREFIX.length).split(':');
        if (!parts[0] || !NAMESPACE_RE.test(parts[0])) continue;
        if (!dbByNs.has(parts[0])) dbByNs.set(parts[0], []);
        dbByNs.get(parts[0]).push(name);
      }
    }
  } catch { /* database enumeration unsupported: keys still clean */ }

  const namespaces = new Set([...nsKeys.keys(), ...dbByNs.keys()]);
  let removedNamespaces = 0;
  let removedKeys = 0;
  let removedDatabases = 0;
  for (const ns of namespaces) {
    if (ns === currentNs) continue;
    let lastSeen = 0;
    const marker = shim.originals.getItem.call(shim.local, `ohdemo:${ns}:${DEMO_LAST_SEEN_KEY}`);
    if (marker) lastSeen = Date.parse(marker) || 0;
    if (lastSeen > 0 && nowMs - lastSeen < maxAgeMs) continue;
    let touched = false;
    for (const full of nsKeys.get(ns) || []) {
      try { shim.originals.removeItem.call(shim.local, full); removedKeys += 1; touched = true; } catch { /* ignore */ }
    }
    for (const dbName of dbByNs.get(ns) || []) {
      if (await deleteDatabaseNamed(win, dbName)) { removedDatabases += 1; touched = true; }
    }
    if (touched) removedNamespaces += 1;
  }
  return { removedNamespaces, removedKeys, removedDatabases };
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
    const idb = shim.idbView || win?.indexedDB;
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
  // Seal writes before clearing so an unload flush cannot recreate the old
  // namespace state after it was removed. Reload installs a fresh namespace.
  sealed = true;
  await clearDemoData(win);
  try { win?.location?.reload?.(); } catch { /* ignore */ }
  return true;
}

/** Exit the demo into the real application origin (real data or welcome). */
export async function exitDemo(win = typeof window !== 'undefined' ? window : null, options = {}) {
  if (!win) return false;
  if (active) {
    // Seal writes and remove only this demo namespace before leaving so
    // unload flushes cannot recreate it and closed-tab demo data does not
    // consume real localStorage quota.
    sealed = true;
    try { await clearDemoData(win); } catch { /* never block exit */ }
  }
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
