// =============================================================================
// R2 OSM TILE ENDPOINT POLICY + R3 DEVICE-LOCAL MAP TILE CONSENT
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {
  DEFAULT_MAP_PREFS, MAP_PROVIDER_INFO, canRequestMapTiles, mergeMapPrefs,
  normalizeImportedMapPrefs, normalizeMapPrefs, readMapPrefs, restoreMapPrefsForDevice,
  safeTileTemplate, stripDeviceLocalMapConsentForExport, tileProviderFor, writeMapPrefs,
} from '../js/map/map-preferences.js';
import { sanitizeImportedStateDetailed } from '../js/state/import-validate.js';
import { mergeStates } from '../js/state/import-merge.js';
import { wrapExport } from '../js/state/route-portability.js';
import { buildBackupArchiveBytes, openBackupArchive } from '../js/portability/backup-archive.js';
import { chooseMirrorRestore } from '../js/state/mirror.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(ROOT, rel), 'utf8');

test('R2 standard OSM endpoint is exact and legacy tile subdomains are absent', () => {
  assert.equal(MAP_PROVIDER_INFO.url, 'https://tile.openstreetmap.org/{z}/{x}/{y}.png');
  assert.equal('subdomains' in MAP_PROVIDER_INFO, false);
  assert.match(MAP_PROVIDER_INFO.attribution, /OpenStreetMap/);
  assert.match(MAP_PROVIDER_INFO.attribution, /openstreetmap\.org\/copyright/);
  assert.equal(MAP_PROVIDER_INFO.maxZoom, 19);
  assert.equal(tileProviderFor(DEFAULT_MAP_PREFS).url, 'https://tile.openstreetmap.org/{z}/{x}/{y}.png');
  // Self-hosted same-origin templates remain supported.
  assert.equal(safeTileTemplate('./tiles/{z}/{x}/{y}.png'), './tiles/{z}/{x}/{y}.png');
  assert.equal(tileProviderFor({ tileTemplate: './tiles/{z}/{x}/{y}.png' }).id, 'self-hosted');
  assert.equal(tileProviderFor({ tileTemplate: './tiles/{z}/{x}/{y}.png' }).url, './tiles/{z}/{x}/{y}.png');
});

test('R2 CSP, provider and Android WebView require the exact OSM host and no {s} legacy fallback', () => {
  const html = read('index.html');
  const headers = read('_headers');
  const webFiles = ['js/map/map-preferences.js', 'js/map/route-map.js', 'js/workout-map.js', 'js/gps-tracker.js'];
  for (const [label, text] of [['index.html', html], ['_headers', headers]]) {
    assert.match(text, /img-src 'self' data: blob: https:\/\/tile\.openstreetmap\.org;/, `${label} allows exact OSM host`);
    assert.doesNotMatch(text, /\*\.tile\.openstreetmap\.org/);
    assert.doesNotMatch(text, /basemaps\.cartocdn\.com/);
  }
  assert.match(html, /<meta name="referrer" content="strict-origin-when-cross-origin">/);
  for (const rel of webFiles) {
    const text = read(rel);
    assert.doesNotMatch(text, /\{s\}\.tile\.openstreetmap\.org/, `${rel} must not use legacy OSM subdomains`);
    assert.doesNotMatch(text, /\|\|\s*'abc'/, `${rel} must not silently inject subdomains into the standard provider`);
  }
  const android = read('android/app/src/main/java/app/openhybrid/android/MainActivity.kt');
  assert.match(android, /OpenHybrid\/\$\{BuildConfig\.VERSION_NAME\} \(Android\)/);
  assert.match(android, /settings\.userAgentString = /);
});

test('R2/R3 exported backups never contain device-local tile consent; local state is not mutated', async () => {
  const local = {
    schemaVersion: 24, currentWeek: '1', weeks: {},
    settings: {
      map: { mode: 'interactive', tileConsent: true, overlay: 'pace', tileTemplate: '' },
    },
  };
  const stripped = stripDeviceLocalMapConsentForExport(local);
  assert.equal(stripped.settings.map.tileConsent, false);
  assert.equal(stripped.settings.map.mode, 'interactive');
  assert.equal(stripped.settings.map.overlay, 'pace');
  assert.equal(local.settings.map.tileConsent, true, 'export helper must not mutate live state');

  const envelope = wrapExport(local, []);
  assert.equal(envelope.state.settings.map.tileConsent, false);
  assert.equal(envelope.state.settings.map.mode, 'interactive');
  assert.equal(envelope.state.settings.map.overlay, 'pace');

  const { bytes } = await buildBackupArchiveBytes(local, { routes: [], streams: [] });
  const archive = await openBackupArchive(bytes);
  const archived = await archive.readState();
  assert.equal(archived.settings.map.tileConsent, false);
  assert.equal(archived.settings.map.mode, 'interactive');
  assert.equal(archived.settings.map.overlay, 'pace');
});

test('R3 import sanitizer strips imported consent and reports it without losing map preferences', () => {
  const imported = {
    weeks: { '1': {} }, currentWeek: '1', schemaVersion: 24,
    settings: {
      map: { mode: 'interactive', tileConsent: true, overlay: 'pace', tileTemplate: './tiles/{z}/{x}/{y}.png' },
    },
  };
  const { state, dropped } = sanitizeImportedStateDetailed(imported);
  assert.deepEqual(state.settings.map, {
    mode: 'interactive', tileConsent: false, overlay: 'pace', tileTemplate: './tiles/{z}/{x}/{y}.png',
  });
  assert.ok(dropped.some((entry) => entry.id === 'map.tileConsent' && /device-local/.test(entry.reason)));
  assert.equal(canRequestMapTiles(state.settings.map), false, 'imported interactive mode does not grant tile permission');

  const malformed = sanitizeImportedStateDetailed({
    weeks: { '1': {} }, currentWeek: '1', schemaVersion: 24,
    settings: { map: { mode: 'nope', tileConsent: 'yes', overlay: 'nope', tileTemplate: 'https://evil.example/{z}/{x}/{y}.png' } },
  });
  assert.deepEqual(malformed.state.settings.map, { ...DEFAULT_MAP_PREFS });
  assert.equal(canRequestMapTiles(malformed.state.settings.map), false);
});

test('R3 fresh-device merge adopts interactive presentation but never consent; revocation survives restore and merge', () => {
  const fresh = { schemaVersion: 24, currentWeek: '1', weeks: {}, settings: { map: { ...DEFAULT_MAP_PREFS } } };
  const imported = {
    schemaVersion: 24, currentWeek: '1', weeks: {},
    settings: { map: { mode: 'interactive', tileConsent: true, overlay: 'pace', tileTemplate: '' } },
  };
  const sanitized = sanitizeImportedStateDetailed(imported).state;
  const mergedFresh = mergeStates(fresh, sanitized).state;
  assert.equal(mergedFresh.settings.map.mode, 'interactive');
  assert.equal(mergedFresh.settings.map.overlay, 'pace');
  assert.equal(mergedFresh.settings.map.tileConsent, false);
  assert.equal(canRequestMapTiles(mergedFresh.settings.map), false);
  // Even a raw imported consent=true passed directly to merge never grants consent.
  const rawMerged = mergeStates(fresh, imported).state;
  assert.equal(rawMerged.settings.map.tileConsent, false);

  const localRevoked = {
    schemaVersion: 24, currentWeek: '1', weeks: {},
    settings: { map: { mode: 'interactive', tileConsent: false, overlay: 'standard', tileTemplate: '' } },
  };
  const restoredAfterRevoke = restoreMapPrefsForDevice(imported.settings.map, localRevoked.settings.map);
  assert.equal(restoredAfterRevoke.mode, 'interactive');
  assert.equal(restoredAfterRevoke.tileConsent, false);
  assert.equal(canRequestMapTiles(restoredAfterRevoke), false);
  const mergedAfterRevoke = mergeStates(localRevoked, imported).state;
  assert.equal(mergedAfterRevoke.settings.map.tileConsent, false);
  assert.equal(canRequestMapTiles(mergedAfterRevoke.settings.map), false);

  // Existing local consent remains valid on the same installation.
  const localConsent = {
    schemaVersion: 24, currentWeek: '1', weeks: {},
    settings: { map: { mode: 'interactive', tileConsent: true, overlay: 'heartRate', tileTemplate: '' } },
  };
  const restoredLocal = restoreMapPrefsForDevice(
    { mode: 'route', tileConsent: false, overlay: 'standard', tileTemplate: '' },
    localConsent.settings.map,
  );
  assert.equal(restoredLocal.mode, 'route');
  assert.equal(restoredLocal.overlay, 'standard');
  assert.equal(restoredLocal.tileConsent, true, 'local consent is retained on the same installation');
  assert.equal(canRequestMapTiles(restoredLocal), false, 'route mode still requests no tiles');
  const mergedLocal = mergeStates(localConsent, imported).state;
  assert.equal(mergedLocal.settings.map.mode, 'interactive');
  assert.equal(mergedLocal.settings.map.tileConsent, true);

  // A fresh device with no local map prefs never gains consent.
  const freshRestore = restoreMapPrefsForDevice(imported.settings.map, undefined);
  assert.equal(freshRestore.tileConsent, false);
  assert.equal(canRequestMapTiles(freshRestore), false);
});

test('R3 unavailable storage, malformed preferences and device-private mirror behavior fail safely', () => {
  assert.deepEqual(normalizeImportedMapPrefs({ mode: 'interactive', tileConsent: true, overlay: 'elevation' }), {
    mode: 'interactive', tileConsent: false, overlay: 'elevation', tileTemplate: '',
  });
  const throwing = {};
  Object.defineProperty(throwing, 'tileConsent', { get() { throw new Error('storage unavailable'); } });
  Object.defineProperty(throwing, 'mode', { get() { throw new Error('storage unavailable'); } });
  assert.deepEqual(normalizeMapPrefs(throwing), { ...DEFAULT_MAP_PREFS });
  assert.equal(canRequestMapTiles(throwing), false);
  assert.deepEqual(normalizeMapPrefs({ mode: 'interactive', tileConsent: 1, overlay: 'bad' }), {
    mode: 'interactive', tileConsent: false, overlay: 'standard', tileTemplate: '',
  });
  assert.deepEqual(writeMapPrefs(null, { tileConsent: true }), { ...DEFAULT_MAP_PREFS });
  assert.equal(readMapPrefs({ settings: null }).tileConsent, false);
  assert.equal(safeTileTemplate({ toString() { throw new Error('bad'); } }), '');
  assert.equal(restoreMapPrefsForDevice({ mode: 'interactive', tileConsent: true }, null).tileConsent, false);
  assert.equal(mergeMapPrefs(null, { mode: 'interactive', tileConsent: true }).tileConsent, false);

  // The Android private mirror is same-device recovery storage, not a portable
  // backup: it keeps valid local consent and is never accepted as import input.
  const mirrorState = JSON.stringify({
    schemaVersion: 24, currentWeek: '1', weeks: {},
    settings: { map: { mode: 'interactive', tileConsent: true, overlay: 'standard', tileTemplate: '' } },
  });
  const choice = chooseMirrorRestore({ localRaw: null, mirrorJson: mirrorState, mirrorSavedAt: '2026-12-27T00:00:00Z' });
  assert.equal(choice.restore, true);
  assert.equal(choice.state.settings.map.tileConsent, true);
});
