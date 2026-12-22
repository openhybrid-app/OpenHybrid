// =============================================================================
// SERVICE-WORKER INSTALL CACHE DECISION
//
// The install handler runs in the worker realm, so the page cannot inject a
// cache-inspection failure into it. This harness evaluates the real `sw.js` in a
// VM with a mocked Cache/CacheStorage pair and drives its install event. It
// proves the narrow promise: only a cache we positively know was incomplete may
// be deleted when the install fails. An uninspectable cache must be kept — it
// may be the active same-name cache serving the athlete.
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const SOURCE = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
const CACHE_NAME = /const CACHE_NAME = '([^']+)';/.exec(SOURCE)?.[1] ?? '';
if (!CACHE_NAME) throw new Error('sw.js no longer declares a CACHE_NAME');

/**
 * @param {{match:(asset:string)=>Promise<unknown>, addAll:(assets:ReadonlyArray<string>)=>Promise<void>}} cacheHooks
 */
function loadWorker(cacheHooks) {
  const listeners = new Map();
  const deleted = [];
  const cache = { ...cacheHooks, add: async () => {}, put: async () => {} };
  const caches = {
    open: async () => cache,
    delete: async (name) => { deleted.push(name); return true; },
    keys: async () => [],
    match: async () => undefined,
  };
  const self = {
    addEventListener: (type, handler) => { listeners.set(type, handler); },
    skipWaiting: async () => {},
    clients: { claim: async () => {}, matchAll: async () => [] },
    location: new URL('https://openhybrid.test/sw.js'),
  };
  const sandbox = {
    self,
    caches,
    console: { log() {}, warn() {}, error() {} },
    URL,
    URLSearchParams,
    Request,
    Response,
    Headers,
    AbortController,
    fetch: async () => { throw new Error('network disabled in this harness'); },
    setTimeout,
    clearTimeout,
    Promise,
    Set,
    Map,
    Date,
    Math,
    JSON,
  };
  vm.createContext(sandbox);
  vm.runInContext(SOURCE, sandbox, { filename: 'sw.js' });
  return { listeners, deleted };
}

/** @param {{listeners:Map<string,Function>}} worker */
async function runInstall(worker) {
  let pending;
  const handler = worker.listeners.get('install');
  assert.ok(handler, 'sw.js must register an install listener');
  handler({ waitUntil: (promise) => { pending = promise; } });
  assert.ok(pending, 'install must register its work with waitUntil');
  await pending;
}

test('a failed reinstall keeps a cache that was already complete', async () => {
  const worker = loadWorker({
    match: async () => ({ ok: true }),
    addAll: async () => { throw new Error('required asset unavailable'); },
  });
  await assert.rejects(runInstall(worker), /required asset unavailable/);
  assert.deepEqual(worker.deleted, [], 'the active same-name cache must survive a failed reinstall');
});

test('a failed install keeps an uninspectable cache rather than deleting the active one', async () => {
  const worker = loadWorker({
    match: async () => { throw new Error('cache inspection failed'); },
    addAll: async () => { throw new Error('required asset unavailable'); },
  });
  await assert.rejects(runInstall(worker), /required asset unavailable/);
  assert.deepEqual(worker.deleted, [], 'an inspection error is not proof of a partial install');
});

test('a failed install deletes a cache proven incomplete', async () => {
  let matches = 0;
  const worker = loadWorker({
    match: async () => (++matches === 1 ? null : { ok: true }),
    addAll: async () => { throw new Error('required asset unavailable'); },
  });
  await assert.rejects(runInstall(worker), /required asset unavailable/);
  assert.deepEqual(worker.deleted, [CACHE_NAME], 'a proven partial cache must be removed before the next update');
});
