// =============================================================================
// OpenHybrid 0.42 Phase B.1 — capability register guard
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const JSON_PATH = path.join(ROOT, 'docs/design/athlete-dashboard-0.42/phase-b/capability-register.json');
const MD_PATH = path.join(ROOT, 'docs/design/athlete-dashboard-0.42/phase-b/capability-register.md');
const A3_PATH = path.join(ROOT, 'docs/design/athlete-dashboard-0.42/phase-a3/production-regression-plan.json');

test('B1 R6 register covers 731 preserved + new Phase B capabilities with unchanged baseline metadata', () => {
  const register = JSON.parse(readFileSync(JSON_PATH, 'utf8'));
  const a3 = JSON.parse(readFileSync(A3_PATH, 'utf8'));
  assert.equal(register.summary.baselineCapabilities, 731);
  assert.equal(register.summary.newPhaseBCapabilities, 35);
  assert.equal(register.summary.totalCapabilities, 766);
  assert.equal(register.capabilities.length, 766);
  for (const original of a3.capabilities) {
    const row = register.capabilities.find((entry) => entry.id === original.id);
    assert.ok(row, `missing baseline capability ${original.id}`);
    assert.equal(row.type, original.type);
    assert.equal(row.label, original.label);
    assert.equal(row.owner, original.owner);
    assert.equal(row.risk, original.risk);
  }
  const baselineIds = new Set(a3.capabilities.map((entry) => entry.id));
  const newRows = register.capabilities.filter((entry) => !baselineIds.has(entry.id));
  assert.equal(newRows.length, 35);
  assert.ok(newRows.every((row) => row.id.startsWith('phase-b:')));
  assert.equal(new Set(register.capabilities.map((row) => row.id)).size, 766, 'no duplicate capability ids');
});

test('B1 R6 all 144 Critical capabilities have meaningful real evidence and valid paths', () => {
  const register = JSON.parse(readFileSync(JSON_PATH, 'utf8'));
  const a3 = JSON.parse(readFileSync(A3_PATH, 'utf8'));
  const criticalIds = a3.capabilities.filter((row) => row.risk === 'Critical').map((row) => row.id);
  assert.equal(criticalIds.length, 144);
  assert.equal(register.summary.critical.total, 144);
  assert.equal(register.summary.critical.meaningfulCoverage, 144);
  assert.equal(register.summary.critical.missingMeaningfulCoverage, 0);
  assert.equal(register.summary.critical.all144Meaningful, true);
  assert.ok(register.summary.critical.withBrowserEvidence >= 130);
  assert.ok(register.summary.critical.withNextDashboardEvidence >= 100,
    `expected strong next-dashboard-enabled coverage, got ${register.summary.critical.withNextDashboardEvidence}`);
  const checkedPaths = new Set();
  let realNextWorkflow = 0;
  for (const id of criticalIds) {
    const row = register.capabilities.find((entry) => entry.id === id);
    assert.ok(row);
    assert.equal(row.phaseB.meaningfulCoverage, true, id);
    assert.ok(Array.isArray(row.phaseB.evidence) && row.phaseB.evidence.length > 0, id);
    assert.ok(row.phaseB.evidence.some((entry) => entry.kind === 'browser' || entry.kind === 'node'), id);
    for (const entry of row.phaseB.evidence) {
      if (!checkedPaths.has(entry.path)) {
        assert.ok(existsSync(path.join(ROOT, entry.path)), `${id}: missing evidence ${entry.path}`);
        checkedPaths.add(entry.path);
      }
      assert.ok(entry.assertion && entry.assertion.length > 8, `${id}: evidence assertion must be specific`);
      if (entry.mode === 'next') realNextWorkflow += 1;
    }
  }
  assert.ok(realNextWorkflow > 100, `next-dashboard evidence entries expected, got ${realNextWorkflow}`);
  // Every new Phase B capability also names real evidence.
  for (const row of register.capabilities.filter((entry) => entry.id.startsWith('phase-b:'))) {
    assert.ok(row.phaseB.evidence.length > 0, row.id);
    for (const entry of row.phaseB.evidence) {
      assert.ok(existsSync(path.join(ROOT, entry.path)), `${row.id}: missing ${entry.path}`);
    }
  }
  assert.ok(register.summary.newPhaseB.withNextDashboardEvidence >= 30);
});

test('B1 R6 register outputs are in sync and the markdown companion names the new-dashboard workflows', () => {
  execFileSync(process.execPath, ['scripts/athlete-dashboard-042-b1-capability-register.mjs', '--check'], { cwd: ROOT, stdio: 'pipe' });
  const md = readFileSync(MD_PATH, 'utf8');
  assert.match(md, /Total capabilities\*\* \| \*\*766/);
  assert.match(md, /144 \/ 144/);
  assert.match(md, /athlete-dashboard-042-b1-new-dashboard-workflows\.mjs/);
  assert.match(md, /athlete-dashboard-042-b1-regression-browser-check\.mjs/);
  const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.match(pkg.scripts.verify, /dashboard:register:check/);
  assert.match(pkg.scripts['dashboard:register:check'], /athlete-dashboard-042-b1-capability-register\.mjs --check/);
});
