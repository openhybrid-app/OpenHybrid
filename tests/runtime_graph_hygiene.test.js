import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { reachableModules, ROOT } from '../scripts/module-graph.mjs';

// These modules are deliberately not part of the app boot/precache graph.
// They are executable verification/build metadata, not unused UI code.
const TOOLING_ONLY = {
  'js/analytics/metric-inventory.js': 'analytics contract tested by the metric-inventory tests',
  'js/navigation/tap-map.js': 'pure classifier for the audit and unit tests',
  'js/site.js': 'canonical metadata for icon generation and site-origin tests',
};

function jsFiles(dir = 'js') {
  return readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((entry) => {
    const relative = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return entry.name === 'vendor' ? [] : jsFiles(relative);
    return entry.name.endsWith('.js') ? [relative] : [];
  });
}

test('every first-party JS module is runtime-reachable or explicitly verification/build metadata', () => {
  const live = new Set(reachableModules(['js/app.js', 'js/sw-reload.js']));
  const outsideRuntime = jsFiles().filter((file) => !live.has(file)).sort();
  assert.deepEqual(outsideRuntime, Object.keys(TOOLING_ONLY).sort(), 'classify or remove orphaned modules; do not silently keep retired UI');
});
