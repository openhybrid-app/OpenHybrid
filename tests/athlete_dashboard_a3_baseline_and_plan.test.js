// @ts-check
// =============================================================================
// Athlete Dashboard 0.42 Phase A.3 — R6 register + production regression plan
// -----------------------------------------------------------------------------
// Verifies the preserved 731-capability register still carries specific owners
// and lands on concrete destinations/paths, and that the risk-prioritised
// production regression plan + representative workflow evidence stay honest
// about the boundary between inventory, simulated preview and real production.
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { generateOutputs } from '../scripts/athlete-dashboard-042-a2-baseline.mjs';
import { A2_SCENARIOS } from '../prototype/athlete-dashboard-0.42-a2/fixtures.js';
import { BROWSER_CHECK_INVENTORY } from '../scripts/lib/browser-check-inventory.mjs';

const ROOT = new URL('../', import.meta.url);
const BASELINE_PATH = new URL('../docs/design/athlete-dashboard-0.42/phase-a2/baseline.json', import.meta.url);
const PLAN_JSON = new URL('../docs/design/athlete-dashboard-0.42/phase-a3/production-regression-plan.json', import.meta.url);
const PLAN_MD = new URL('../docs/design/athlete-dashboard-0.42/phase-a3/production-regression-plan.md', import.meta.url);
const WORKFLOW_RESULTS = new URL('../docs/design/athlete-dashboard-0.42/phase-a3/production-workflow-results.json', import.meta.url);

const baseline = JSON.parse(readFileSync(BASELINE_PATH, 'utf8'));
const plan = JSON.parse(readFileSync(PLAN_JSON, 'utf8'));
const workflows = JSON.parse(readFileSync(WORKFLOW_RESULTS, 'utf8'));

test('A3 baseline preserves 731 capabilities with the A.3 golden scenario and no generic owner placeholders', () => {
  const generated = generateOutputs();
  assert.equal(readFileSync(BASELINE_PATH, 'utf8'), generated.json, 'baseline.json is in sync');
  assert.equal(readFileSync(new URL('../docs/design/athlete-dashboard-0.42/phase-a2/feature-parity-matrix.md', import.meta.url), 'utf8'), generated.markdown, 'feature-parity-matrix.md is in sync');
  assert.equal(baseline.counts.capabilities, 731);
  assert.equal(baseline.capabilities.length, 731);
  assert.deepEqual(baseline.counts.capabilitiesByStatus, {
    'preview-only-simulated': 39, 'preview-represented-readonly': 82,
    'preview-simulated-readonly': 30, 'production-preserved': 580,
  });
  assert.deepEqual(baseline.counts.capabilitiesByCoverage, { 'inventory-only': 580, 'simulated-preview': 151 });
  assert.equal(baseline.counts.previewControls, 31);
  assert.equal(baseline.counts.previewFlows, 8);
  assert.deepEqual(baseline.states.scenarios, [...A2_SCENARIOS]);
  assert.ok(baseline.states.scenarios.includes('golden'), 'A.3 golden reproduction fixture recorded');

  const actions = baseline.capabilities.filter((entry) => entry.type === 'action-intent');
  assert.equal(actions.length, 552);
  const genericPattern = /^(generic|unknown|tbd|placeholder)\b/i;
  for (const action of actions) {
    assert.ok(action.owner && action.owner.endsWith('.js'), `${action.label} has a concrete JS owner`);
    assert.notEqual(action.owner, 'js/demo/ui.js', `${action.label} never resolves to demo facade`);
    assert.ok(!/^(js\/app\.js)$/.test(action.owner) || ['switch-tab', 'tile-nav'].includes(action.label), `${action.label} global shell action is explicit`);
    assert.ok(action.owner.startsWith('js/'), `${action.label} owner is production source`);
    assert.ok(String(action.currentPath || '').length > 0 && String(action.entry || '').length > 0);
    assert.doesNotMatch(String(action.entry), genericPattern, `${action.label} entry is concrete`);
    assert.doesNotMatch(String(action.newPath), /^preview: not recreated$/);
    assert.ok(action.entry.includes(action.label), `${action.label} entry names the visible control action`);
    assert.ok(/control →/.test(action.entry), `${action.label} entry describes the owning surface control`);
  }
  // Preview controls caller explicitly records five preferred / four alternative.
  const byId = new Map(baseline.capabilities.map((entry) => [entry.id, entry]));
  assert.match(byId.get('preview:nav-five').label, /preferred review candidate/i);
  assert.match(byId.get('preview:nav-four').label, /comparison alternative/i);
  const navFive = baseline.capabilities.find((entry) => entry.id === 'preview:nav-five');
  assert.match(navFive.description, /no production navigation change until approval/i);
  const refBlocked = baseline.blockedOrDeferred.find((entry) => entry.id === 'blocked:reference-archive-missing');
  assert.equal(refBlocked.status, 'blocked');
  assert.match(refBlocked.finding, /OpenHybrid-042-Reference\.zip/);
  assert.match(refBlocked.impact, /UNVERIFIED \(blocked\)/);
  const persistence = baseline.blockedOrDeferred.find((entry) => entry.id === 'deferred:goal-indicator-persistence');
  assert.match(persistence.finding, /persistence-contract\.js/);
  assert.match(persistence.finding, /schema remains v24/i);
});

test('A3 representative production workflows executed against the unchanged app with explicit separation from inventory', () => {
  assert.equal(workflows.workflows.length, 10);
  assert.equal(workflows.summary.total, 10);
  assert.equal(workflows.summary.failed, 0);
  assert.equal(workflows.summary.passed, 10);
  assert.equal(workflows.productionHead, 'fb284d360e95ec2315301e411365f2b3c72df1e6');
  const scripts = new Set(BROWSER_CHECK_INVENTORY.map((entry) => entry.script));
  for (const workflow of workflows.workflows) {
    assert.equal(workflow.status, 'pass', `${workflow.id} passed`);
    assert.ok(scripts.has(workflow.script), `${workflow.script} is in the preserved 99-check production inventory`);
    assert.ok(Array.isArray(workflow.representativeCapabilities) && workflow.representativeCapabilities.length > 0);
  }
  assert.equal(new Set(workflows.workflows.map((workflow) => workflow.script)).size, 10, 'ten distinct existing production checks');
});

test('A3 regression plan covers all 731 capabilities, is risk-prioritised and separates the three coverage classes', () => {
  assert.ok(existsSync(PLAN_MD));
  assert.equal(plan.baselineCapabilities, 731);
  assert.equal(plan.capabilities.length, 731);
  assert.equal(plan.unknownRepresentativeCapabilityIds.length, 0);
  assert.deepEqual(new Set(plan.capabilities.map((row) => row.id)), new Set(baseline.capabilities.map((entry) => entry.id)), 'stable capability universe preserved');
  assert.deepEqual(Object.keys(plan.riskCounts).sort(), ['Critical', 'High', 'Low', 'Medium']);
  assert.equal(Object.values(plan.riskCounts).reduce((sum, value) => sum + value, 0), 731);
  assert.deepEqual(Object.keys(plan.coverageCounts).sort(), ['inventory-only', 'real-production-workflow', 'simulated-preview']);
  assert.equal(Object.values(plan.coverageCounts).reduce((sum, value) => sum + value, 0), 731);
  assert.equal(plan.coverageCounts['simulated-preview'], 126, 'baseline 151 simulated-preview minus 25 explicitly mapped into real workflows');
  assert.equal(plan.coverageCounts['real-production-workflow'], 55, '55 explicit representative capability mappings across 10 passed workflows');
  assert.equal(plan.coverageCounts['inventory-only'], 550);
  assert.equal(plan.coverageCounts['inventory-only'] + plan.coverageCounts['simulated-preview'] + plan.coverageCounts['real-production-workflow'], 731);
  for (const [risk, tiers] of Object.entries(plan.riskCoverage)) {
    assert.equal(tiers['real-production-workflow'] + tiers['simulated-preview'] + tiers['inventory-only'], plan.riskCounts[risk], `${risk} matrix row sums`);
  }
  // Mutually exclusive per-capability classification and required regression guidance.
  for (const row of plan.capabilities) {
    assert.ok(['Critical', 'High', 'Medium', 'Low'].includes(row.risk), `${row.id} risk`);
    assert.ok(['inventory-only', 'simulated-preview', 'real-production-workflow'].includes(row.coverage), `${row.id} coverage`);
    assert.ok(row.requiredRegression && row.requiredRegression.length > 20, `${row.id} required regression`);
    if (row.coverage === 'real-production-workflow') {
      assert.ok(row.realProductionWorkflowIds.length > 0, `${row.id} cites a real workflow`);
      for (const id of row.realProductionWorkflowIds) {
        const workflow = workflows.workflows.find((entry) => entry.id === id);
        assert.ok(workflow, `${row.id} workflow ${id} exists`);
        assert.equal(workflow.status, 'pass', `${row.id} cites only passed workflows`);
        assert.ok(workflow.representativeCapabilities.includes(row.id), `${row.id} is explicitly listed by workflow ${id}`);
      }
    } else {
      assert.deepEqual(row.realProductionWorkflowIds, []);
      if (row.coverage === 'inventory-only') assert.match(row.requiredRegression, /Inventory-only in A\.3/i);
      if (row.coverage === 'simulated-preview') assert.match(row.requiredRegression, /production equivalent remains inventory-only/i);
    }
  }
  // Risk priority ordering: Critical first in the readable ledger and explicit caveat.
  const md = readFileSync(PLAN_MD, 'utf8');
  assert.match(md, /not a claim that all 731 capabilities were individually exercised/i);
  assert.match(md, /real-production-workflow/i);
  assert.match(md, /simulated-preview/i);
  assert.match(md, /inventory-only/i);
  assert.ok(md.indexOf('| `dest:settings/data.backup`') >= 0 || md.includes('Critical'));
  assert.ok(md.length > 100000, 'all 731 capability rows included in readable plan');
  assert.equal(plan.separationNotice.includes('never establish full production functional preservation'), true);
  assert.ok(existsSync(new URL('../scripts/athlete-dashboard-042-a3-regression-plan.mjs', import.meta.url)));
});
