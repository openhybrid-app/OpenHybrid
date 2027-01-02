// =============================================================================
// OpenHybrid 0.42 Phase B.1 / B.1.1 R6/R11 — capability register guard
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { BROWSER_CHECK_INVENTORY } from '../scripts/lib/browser-check-inventory.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const JSON_PATH = path.join(ROOT, 'docs/design/athlete-dashboard-0.42/phase-b/capability-register.json');
const MD_PATH = path.join(ROOT, 'docs/design/athlete-dashboard-0.42/phase-b/capability-register.md');
const A3_PATH = path.join(ROOT, 'docs/design/athlete-dashboard-0.42/phase-a3/production-regression-plan.json');

test('B1 R6 register covers 732 preserved + new Phase B capabilities with unchanged baseline metadata', () => {
  const register = JSON.parse(readFileSync(JSON_PATH, 'utf8'));
  const a3 = JSON.parse(readFileSync(A3_PATH, 'utf8'));
  assert.equal(register.summary.baselineCapabilities, 732);
  assert.equal(register.summary.newPhaseBCapabilities, 35);
  assert.equal(register.summary.totalCapabilities, 767);
  assert.equal(register.capabilities.length, 767);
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
  assert.equal(new Set(register.capabilities.map((row) => row.id)).size, 767, 'no duplicate capability ids');
});

test('B1.1 R11 all 153 Critical capabilities (144 + 9 Phase B) have complete per-capability metadata and executable evidence', () => {
  const register = JSON.parse(readFileSync(JSON_PATH, 'utf8'));
  const a3 = JSON.parse(readFileSync(A3_PATH, 'utf8'));
  const baselineCriticalIds = a3.capabilities.filter((row) => row.risk === 'Critical').map((row) => row.id);
  const newCriticalIds = register.capabilities.filter((row) => row.id.startsWith('phase-b:') && row.risk === 'Critical').map((row) => row.id);
  const allCriticalIds = [...baselineCriticalIds, ...newCriticalIds];
  assert.equal(baselineCriticalIds.length, 144);
  assert.equal(newCriticalIds.length, 9);
  assert.equal(allCriticalIds.length, 153);
  assert.equal(register.summary.critical.total, 153);
  assert.equal(register.summary.critical.baselineTotal, 144);
  assert.equal(register.summary.critical.newPhaseBTotal, 9);
  assert.equal(register.summary.critical.meaningfulCoverage, 153);
  assert.equal(register.summary.critical.missingMeaningfulCoverage, 0);
  assert.equal(register.summary.critical.all153Meaningful, true);
  assert.equal(register.summary.critical.all144Meaningful, true);
  assert.equal(register.summary.critical.preservedClassicOnlyEvidence, 0, 'no Critical capability lacks New evidence/navigation');
  assert.equal(register.summary.critical.navigationReturnVerified, 37, 'all 37 formerly Classic-only Criticals have New navigation/return evidence');
  assert.equal(register.summary.critical.withNextDashboardEvidence, 153);
  assert.equal(register.summary.critical.directNextWorkflowEvidence, 116);
  assert.ok(register.summary.critical.withBrowserEvidence >= 145);
  assert.equal(register.summary.critical.newPhaseB.total, 9);
  assert.equal(register.summary.critical.newPhaseB.meaningfulCoverage, 9);
  assert.equal(register.summary.critical.newPhaseB.withNextDashboardEvidence, 9);
  assert.equal(register.summary.critical.newPhaseB.results.length, 9);

  const checkedPaths = new Set();
  let navReturnRows = 0;
  for (const id of allCriticalIds) {
    const row = register.capabilities.find((entry) => entry.id === id);
    assert.ok(row, `missing Critical ${id}`);
    const p = row.phaseB;
    assert.equal(p.status, 'critical-verified', id);
    assert.equal(p.criticalStatus, 'verified', id);
    assert.equal(p.id, id, `${id}: stable id`);
    assert.ok(p.owner && p.owner.length > 2, `${id}: owner`);
    assert.ok(p.productionEntryPoint && p.productionEntryPoint.length > 3, `${id}: production entry point`);
    assert.equal(p.classicAvailability && typeof p.classicAvailability.available, 'boolean', `${id}: Classic availability explicit`);
    assert.equal(typeof p.newAvailability?.available, 'boolean', `${id}: New availability explicit`);
    assert.ok(p.newAvailability.available, `${id}: New availability verified`);
    assert.ok(['direct-workflow', 'navigation-return'].includes(p.newAvailability.coverage), `${id}: New coverage`);
    assert.ok(Array.isArray(p.specificExecutableTests) && p.specificExecutableTests.length > 0, `${id}: specific tests`);
    assert.ok(Array.isArray(p.evidenceTypes) && p.evidenceTypes.length > 0, `${id}: evidence type`);
    assert.ok(p.manualGate && p.manualGate.length > 10, `${id}: manual gate`);
    assert.equal(p.meaningfulCoverage, true, id);
    assert.ok(Array.isArray(p.evidence) && p.evidence.length > 0, id);
    assert.ok(p.evidence.some((entry) => entry.kind === 'browser' || entry.kind === 'node'), id);
    for (const entry of p.specificExecutableTests) {
      assert.ok(['browser', 'node'].includes(entry.kind), `${id}: executable kind`);
      assert.ok(['next', 'classic', 'headless'].includes(entry.mode), `${id}: executable mode`);
      assert.ok(entry.assertion && entry.assertion.length > 8, `${id}: evidence assertion must be specific`);
      assert.equal(/capability-register|browser-check-inventory|registry/i.test(`${entry.path} ${entry.assertion}`), false, `${id}: no inventory/file-only/generic evidence`);
      if (!checkedPaths.has(entry.path)) {
        assert.ok(existsSync(path.join(ROOT, entry.path)), `${id}: missing evidence ${entry.path}`);
        checkedPaths.add(entry.path);
      }
    }
    if (p.newAvailability.coverage === 'navigation-return') {
      navReturnRows += 1;
      assert.ok(p.evidence.some((entry) => entry.path === 'scripts/athlete-dashboard-042-b1-new-navigation-browser-check.mjs' && entry.mode === 'next'),
        `${id}: navigation/return browser evidence`);
      assert.ok(p.classicAvailability.available, `${id}: classic owner available`);
    }
  }
  assert.equal(navReturnRows, 37);

  // Explicit results for the 9 new Critical Phase B capabilities.
  const resultIds = register.summary.critical.newPhaseB.results.map((entry) => entry.id);
  assert.deepEqual([...resultIds].sort(), [...newCriticalIds].sort());
  for (const result of register.summary.critical.newPhaseB.results) {
    assert.equal(result.status, 'critical-verified');
    assert.equal(result.newAvailability.available, true);
    assert.equal(result.newAvailability.coverage, 'direct-workflow');
    assert.ok(result.specificExecutableTests.some((entry) => entry.mode === 'next'));
    assert.ok(result.manualGate.length > 10);
  }

  // Every new Phase B capability also names real evidence.
  for (const row of register.capabilities.filter((entry) => entry.id.startsWith('phase-b:'))) {
    assert.ok(row.phaseB.evidence.length > 0, row.id);
    for (const entry of row.phaseB.evidence) {
      assert.ok(existsSync(path.join(ROOT, entry.path)), `${row.id}: missing ${entry.path}`);
    }
  }
  assert.ok(register.summary.newPhaseB.withNextDashboardEvidence >= 30);
});

test('B1.1 R11 register outputs are in sync, inventory is recomputed and new-dashboard/navigation workflows are named', () => {
  execFileSync(process.execPath, ['scripts/athlete-dashboard-042-b1-capability-register.mjs', '--check'], { cwd: ROOT, stdio: 'pipe' });
  const md = readFileSync(MD_PATH, 'utf8');
  assert.match(md, /Total capabilities\*\* \| \*\*767/);
  assert.match(md, /Critical total\*\* \| \*\*153/);
  assert.match(md, /153 \/ 153/);
  assert.match(md, /athlete-dashboard-042-b1-new-dashboard-workflows\.mjs/);
  assert.match(md, /athlete-dashboard-042-b1-regression-browser-check\.mjs/);
  assert.match(md, /athlete-dashboard-042-b1-new-navigation-browser-check\.mjs/);
  assert.match(md, /Explicit results — 9 new Critical Phase B capabilities/);
  const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.match(pkg.scripts.verify, /dashboard:register:check/);
  assert.match(pkg.scripts['dashboard:register:check'], /athlete-dashboard-042-b1-capability-register\.mjs --check/);
  // Inventory recomputed after adding the navigation/return check.
  assert.equal(BROWSER_CHECK_INVENTORY.length, 105);
  assert.equal(BROWSER_CHECK_INVENTORY.some((entry) => entry.script === 'scripts/athlete-dashboard-042-b1-new-navigation-browser-check.mjs'), true);
  assert.equal(BROWSER_CHECK_INVENTORY.some((entry) => entry.script === 'scripts/athlete-dashboard-0421-remediation-browser-check.mjs'), true);
});
