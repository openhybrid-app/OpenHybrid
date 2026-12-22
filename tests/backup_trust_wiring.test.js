// =============================================================================
// ST9 — backup trust is wired to the real export outcome (static guard)
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

test('export activity is recorded only for a confirmed save or started download', () => {
  const settings = read('js/settings.js');
  assert.match(settings, /exportActivityRecorded\(result\)/);
  assert.match(settings, /appState\.lastBackupAt = new Date\(\)\.toISOString\(\)/);
  assert.doesNotMatch(settings, /lastBackupAt[\s\S]{0,80}cancelled/);
});

test('Data leads with Create backup and shows truthful activity and adapter provenance', () => {
  const render = read('js/settings/render.js');
  assert.match(render, /describeLastBackup\(state\?\.lastBackupAt\)/);
  assert.match(render, /label: 'Create backup'/);
  assert.match(render, /label: 'Last export activity'/);
  assert.match(render, /label: 'Save method'/);
  assert.match(render, /exportAdapterSummary\(currentExportAdapter\(\)\)/);
  assert.match(render, /Backup archives do not include progress photo images/);
  assert.match(render, /backup\.detail/);
});

test('Reset and storage copy name JSON, photo ZIP and the real state size', () => {
  const settings = read('js/settings.js');
  const render = read('js/settings/render.js');
  assert.match(settings, /Progress photos need the separate photo ZIP/);
  assert.match(settings, /previous import recovery copy is removed/);
  assert.match(render, /label: 'App state text'/);
  assert.match(render, /routes and photos are separate/);
});

test('the timestamp is metadata at the root, not a new setting', () => {
  const state = read('js/state.js');
  assert.match(state, /lastBackupAt: null/);
  assert.match(state, /typeof appState\.lastBackupAt !== 'string'/);
  const registry = read('js/settings/registry.js');
  // Backup metadata is not a settings-like root value, so it must NOT be in the
  // settings-like allowlist (which only names user-facing root settings).
  assert.doesNotMatch(registry, /NON_SETTINGS_STATE_KEYS[\s\S]{0,80}lastBackupAt/);
});
