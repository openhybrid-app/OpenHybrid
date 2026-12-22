// =============================================================================
// READINESS SINGLE OWNER
//
// Home, Progress and the Recovery screen must read one readiness calculation.
// The second call site (Recovery Stats) used stale sleep and a different load
// source, so the same morning could read two scores. This ratchet fails the
// build if a production module calls computeReadiness() directly again.
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Every .js file under js/ except the scoring module that DEFINES the formula. */
function productionSources(dir = path.join(ROOT, 'js'), out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) productionSources(full, out);
    else if (entry.isFile() && entry.name.endsWith('.js')) out.push(full);
  }
  return out;
}

const OWNER = path.join(ROOT, 'js/analytics/readiness.js');
const DEFINITION = path.join(ROOT, 'js/analytics/scoring/readiness-scoring.js');

test('only readiness.js may call computeReadiness()', () => {
  const offenders = [];
  for (const file of productionSources()) {
    if (file === OWNER || file === DEFINITION) continue;
    const body = readFileSync(file, 'utf8');
    if (/\bcomputeReadiness\s*\(/.test(body)) {
      offenders.push(path.relative(ROOT, file));
    }
  }
  assert.deepEqual(offenders, [], `readiness must have one owner; call buildReadinessSnapshot instead:\n${offenders.join('\n')}`);
});
