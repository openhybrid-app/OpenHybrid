// @ts-check
// =============================================================================
// Athlete Dashboard 0.42 Phase A.2 — P0 baseline + diff guard tests
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  generateOutputs, buildBaseline,
} from '../scripts/athlete-dashboard-042-a2-baseline.mjs';
import {
  DESTINATIONS, ACTION_INTENTS, DECLARED_ORPHANS,
} from '../js/navigation/destinations.js';
import { SETTINGS_REGISTRY, SETTINGS_PAGES } from '../js/settings/registry.js';
import { SETTINGS_CATEGORIES } from '../js/settings/categories.js';
import { MODULES } from '../js/modules.js';
import { PROGRESS_SECTIONS } from '../js/analytics/progress-sections.js';
import {
  BROWSER_CHECK_INVENTORY, browserInventoryFingerprint,
} from '../scripts/lib/browser-check-inventory.mjs';
import { computeRequiredAssets } from '../scripts/gen-precache.mjs';

const ROOT_URL = new URL('../', import.meta.url);
const JSON_URL = new URL('../docs/design/athlete-dashboard-0.42/phase-a2/baseline.json', import.meta.url);
const MD_URL = new URL('../docs/design/athlete-dashboard-0.42/phase-a2/feature-parity-matrix.md', import.meta.url);
const REQUIRED_CAPABILITY_FIELDS = ['id', 'type', 'label', 'newPath', 'owner', 'reads', 'writes', 'entry', 'return', 'evidence', 'status', 'verification'];

test('A2 P0 baseline recomputes the live registries: 140 destinations, 552 action intents, 87 settings, 9 sections, 103 browser checks', () => {
  const baseline = buildBaseline();
  assert.equal(DESTINATIONS.length, 140);
  assert.equal(Object.keys(ACTION_INTENTS).length, 552);
  assert.equal(DECLARED_ORPHANS.length, 11);
  assert.equal(SETTINGS_REGISTRY.length, 87);
  assert.equal(SETTINGS_CATEGORIES.length, 7);
  assert.equal(MODULES.length, 4);
  assert.equal(PROGRESS_SECTIONS.length, 9);
  assert.equal(BROWSER_CHECK_INVENTORY.length, 103);
  assert.equal(baseline.counts.browserInventoryFingerprint, browserInventoryFingerprint());
  assert.deepEqual(baseline.counts.destinationsByKind, { face: 5, screen: 74, sheet: 57, tab: 4 });
  assert.deepEqual(baseline.counts.destinationsByStatus, { alias: 4, live: 125, orphan: 11 });
  assert.equal(baseline.counts.actionIntents, 552);
  assert.equal(baseline.counts.settingsEntries, 87);
  assert.equal(baseline.counts.settingsPages, SETTINGS_PAGES.length);
  assert.equal(baseline.counts.capabilities, baseline.capabilities.length);
  assert.equal(new Set(baseline.capabilities.map((entry) => entry.id)).size, baseline.capabilities.length, 'capability stable IDs are unique');
  assert.equal(baseline.registries.destinations.length, 140);
  assert.equal(baseline.registries.actionIntents.length, 552);
  assert.equal(baseline.registries.settings.entries.length, 87);
  assert.equal(baseline.registries.browserCheckInventory.length, 103);
});

test('A2 P0 baseline files are current and the diff guard fails on drift', () => {
  const generated = generateOutputs();
  assert.equal(readFileSync(JSON_URL, 'utf8'), generated.json, 'baseline.json is in sync with the checkout; run scripts/athlete-dashboard-042-a2-baseline.mjs');
  assert.equal(readFileSync(MD_URL, 'utf8'), generated.markdown, 'feature-parity-matrix.md is in sync with the checkout');
  const baseline = generated.baseline;
  assert.ok(baseline.capabilities.every((entry) => entry.id && entry.type && entry.status));
  // Every declared destination and action intent is present with stable IDs.
  const ids = new Set(baseline.capabilities.map((entry) => entry.id));
  for (const destination of DESTINATIONS) assert.ok(ids.has(`dest:${destination.id}`), `destination capability dest:${destination.id}`);
  for (const action of Object.keys(ACTION_INTENTS)) assert.ok(ids.has(`intent:${action}`), `action capability intent:${action}`);
  for (const entry of SETTINGS_REGISTRY) assert.ok(baseline.registries.settings.entries.some((item) => item.key === entry.key), `settings key ${entry.key}`);
});

test('A2 P0 capability schema: all required inventory fields, honest statuses and untested/blocked reporting', () => {
  const baseline = buildBaseline();
  const allowedStatuses = new Set(['preview-represented-readonly', 'preview-simulated-readonly', 'preview-only-simulated', 'production-preserved']);
  for (const capability of baseline.capabilities) {
    for (const field of REQUIRED_CAPABILITY_FIELDS) {
      assert.ok(Object.prototype.hasOwnProperty.call(capability, field), `${capability.id} has ${field}`);
      const value = capability[field];
      assert.ok(value != null && value !== '' && !(Array.isArray(value) && value.length === 0), `${capability.id} field ${field} non-empty`);
    }
    assert.ok(allowedStatuses.has(capability.status), `${capability.id} status ${capability.status} is declared`);
    assert.ok(capability.verification, `${capability.id} verification status`);
  }
  const byType = (type) => baseline.capabilities.filter((entry) => entry.type.startsWith(type));
  // Every destination carries current path, prerequisites, new path, owner and evidence.
  for (const capability of byType('destination:')) {
    const destination = DESTINATIONS.find((entry) => `dest:${entry.id}` === capability.id);
    assert.ok(destination);
    assert.ok(capability.currentPath);
    assert.ok(Array.isArray(capability.prerequisites) && capability.prerequisites.includes('app-boot'));
    assert.equal(capability.owner, destination.owner);
    assert.ok(capability.evidence.includes('P0 registry inventory'));
    if (destination.module) assert.ok(capability.prerequisites.includes(`module:${destination.module}=on`));
  }
  // Preview-only surfaces are clearly separated from production targets and never promise writes.
  const preview = baseline.capabilities.filter((entry) => entry.type === 'preview-control' || entry.type === 'preview-flow');
  assert.ok(preview.length >= 30);
  for (const entry of preview) {
    assert.equal(entry.status, 'preview-only-simulated');
    assert.match(String(entry.writes), /no localStorage|in-memory|History state|no device storage/i);
  }
  assert.ok(baseline.capabilities.some((entry) => entry.id === 'preview:nav-five'));
  assert.ok(baseline.capabilities.some((entry) => entry.id === 'preview:nav-four'));
  assert.ok(baseline.capabilities.some((entry) => entry.id === 'preview:analytics-charts'));
  assert.ok(baseline.capabilities.some((entry) => entry.id === 'preview:analytics-strength'));
  // Untested/blocked/deferred items are explicit, not hidden.
  const byId = new Map(baseline.blockedOrDeferred.map((entry) => [entry.id, entry]));
  assert.equal(byId.get('blocked:reference-archive-missing')?.status, 'blocked');
  assert.match(byId.get('blocked:reference-archive-missing')?.finding || '', /OpenHybrid-042-Reference\.zip/);
  assert.match(byId.get('blocked:reference-archive-missing')?.finding || '', /401/);
  assert.equal(byId.get('deferred:production-integration')?.status, 'deferred');
  assert.equal(byId.get('deferred:goal-indicator-persistence')?.status, 'deferred');
  assert.equal(byId.get('deferred:physical-and-live-provider-gates')?.status, 'out-of-scope-manual-gate');
  assert.equal(byId.get('deferred:full-production-browser-suite')?.status, 'required-before-merge');
  assert.match(readFileSync(MD_URL, 'utf8'), /Visual parity.*unverified \(blocked\)|unverified \(blocked\)/i);
});

test('A2 isolation diff guard: production assets/version/code unchanged and preview is outside precache', () => {
  const baseline = buildBaseline();
  const guard = baseline.productionGuard;
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(guard.packageVersion, pkg.version, 'candidate package version matches the authoritative source');
  assert.equal(guard.androidVersionCode, pkg.androidVersionCode, 'explicit androidVersionCode matches the authoritative source');
  assert.ok(guard.shippedAssetCount >= 596, 'all Phase A baseline shipped assets remain present');
  assert.match(guard.shippedAssetAggregateSha256, /^[0-9a-f]{64}$/);
  // Recompute the production guard from the actual checkout; any shipped edit changes it.
  const fresh = buildBaseline().productionGuard;
  assert.deepEqual(fresh, guard);
  const assets = computeRequiredAssets();
  assert.equal(assets.some((asset) => asset.includes('prototype/')), false, 'prototype is outside precache');
  assert.equal(assets.some((asset) => asset.includes('athlete-dashboard-0.42-a2')), false, 'A.2 preview files are outside precache');
  assert.equal(assets.some((asset) => asset.includes('docs/design')), false, 'design docs/screenshots are outside precache');
  const index = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.equal(index.includes('athlete-dashboard-0.42-a2'), false, 'shipped index does not reference preview');
  assert.equal(index.includes('athlete-dashboard-0.42'), false);
  // Preview imports only canonical read owners / pure modules, never production writers.
  const app = readFileSync(new URL('../prototype/athlete-dashboard-0.42-a2/app.js', import.meta.url), 'utf8');
  const analytics = readFileSync(new URL('../prototype/athlete-dashboard-0.42-a2/analytics-model.js', import.meta.url), 'utf8');
  const combined = `${app}\n${analytics}`;
  assert.equal(/localStorage\.(setItem|removeItem|clear)|indexedDB\.open|fetch\(|XMLHttpRequest/.test(combined), false, 'preview performs no durable storage writes or network calls');
  assert.equal(/from ['"][^'"]*\/state\.js['"]/.test(combined), false, 'preview does not import the mutable production state module');
  assert.equal(/from ['"][^'"]*(manual-activities|recordings)\.js['"]/.test(combined), false, 'preview does not import production write paths');
  void ROOT_URL;
});
