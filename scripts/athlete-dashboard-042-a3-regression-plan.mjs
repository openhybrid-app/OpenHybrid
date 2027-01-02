// @ts-check
// =============================================================================
// OpenHybrid 0.42 Phase A.3 — risk-prioritised production regression plan
// -----------------------------------------------------------------------------
// Covers every capability in the preserved baseline register (731) and keeps
// three coverage classes separate:
//   inventory-only → no preview recreation and no representative production
//                    browser execution recorded yet for that capability;
//   simulated-preview → read-only Phase A.3 preview journey exists;
//   real-production-workflow → a representative existing production browser
//                    check executed and passed against the unchanged app.
// Counts never claim full functional preservation by themselves.
//
//   node scripts/athlete-dashboard-042-a3-regression-plan.mjs
// =============================================================================
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASELINE = path.join(ROOT, 'docs/design/athlete-dashboard-0.42/phase-a2/baseline.json');
const WORKFLOW_RESULTS = path.join(ROOT, 'docs/design/athlete-dashboard-0.42/phase-a3/production-workflow-results.json');
const OUT_DIR = path.join(ROOT, 'docs/design/athlete-dashboard-0.42/phase-a3');
const OUT_MD = path.join(OUT_DIR, 'production-regression-plan.md');
const OUT_JSON = path.join(OUT_DIR, 'production-regression-plan.json');

const baseline = JSON.parse(readFileSync(BASELINE, 'utf8'));
const workflowReport = existsSync(WORKFLOW_RESULTS) ? JSON.parse(readFileSync(WORKFLOW_RESULTS, 'utf8')) : { workflows: [], summary: { total: 0, passed: 0, failed: 0 } };
const passedWorkflows = (workflowReport.workflows || []).filter((entry) => entry.status === 'pass');
const realCoverage = new Map();
for (const workflow of passedWorkflows) {
  for (const id of workflow.representativeCapabilities || []) {
    if (!realCoverage.has(id)) realCoverage.set(id, []);
    realCoverage.get(id).push(workflow.id);
  }
}

const CRITICAL_ACTION = /(delete|destructive|discard|reset|remove|restore|import|export|backup|merge|save-edit|set-sheet|append-|edit-|reclass|change-activity|sex-gate|connect|disconnect|sync-|set-unit|set-weight|set-week-start|set-theme|set-panel|apply-|confirm-|ob-next|ob-finish)/i;
const HIGH_ACTION = /(append|pick-|select-|set-|toggle-|move-|copy-|duplicate|rename|swap-|swap-|start-|finish|rating|submit|update|clear-|adjust|preset|protocol|log-|add-|create-|link-|unlink|set-map|gps-|fast-|record|reorder)/i;
const LOW_DEST = /(settings\/app.*support|settings\/settings|sheet\/(licenses|photo|share|compare|action-menu)|profile|about|appearance|once\.look|once\.units)/i;
const CRITICAL_DEST = /(history\/activities|history\/edit|history\/detail|sheet\/edit|sheet\/backup|sheet\/restore|sheet\/reset|settings\/data|settings\/connections|train\/(cockpit|landing|workout)|sheet\/(finish|set-sheet|workout-settings)|plans\/(editor|detail|activation)|sheet\/fit|sheet\/quick-run)/i;
const HIGH_DEST = /(train\/|plans\/|history\/|progress\/(strength|recovery|running|training-load|bodyweight|measures)|settings\/training|settings\/once\.|sheet\/)/i;

export function riskTier(capability) {
  const id = capability.id;
  const label = String(capability.label || '');
  const category = String(capability.intent || '');
  if (capability.type === 'action-intent') {
    if (category === 'destructive') return 'Critical';
    if (category === 'mutate' && CRITICAL_ACTION.test(label)) return 'Critical';
    if (category === 'external' && /(import|export|backup|connect|sync|delete|reset|avatar|gps|notif|auto-backup|remote-backup)/i.test(label)) return 'Critical';
    if (category === 'mutate') return HIGH_ACTION.test(label) ? 'High' : 'Medium';
    if (category === 'external') return 'High';
    if (category === 'sheet' || category === 'dismiss' || category === 'navigate') return 'High';
    return 'Medium';
  }
  if (capability.type?.startsWith('destination:')) {
    if (CRITICAL_DEST.test(id)) return 'Critical';
    if (LOW_DEST.test(id)) return 'Low';
    if (HIGH_DEST.test(id)) return 'High';
    return capability.type === 'destination:sheet' ? 'Medium' : 'Low';
  }
  // Preview-only controls and flows are preservation evidence, never production
  // runtime mutations; their risk is the production surface they emulate.
  if (/preview:(analytics|history|settings|active|notification|nav|theme|today|responsive|states)/.test(id)) return 'Medium';
  return 'Low';
}

function coverageOf(capability) {
  if (realCoverage.has(capability.id)) return 'real-production-workflow';
  if (capability.coverage === 'simulated-preview' || ['preview-only-simulated', 'preview-simulated-readonly', 'preview-represented-readonly'].includes(capability.status)) return 'simulated-preview';
  return 'inventory-only';
}

function requiredRegression(capability, coverage) {
  if (coverage === 'real-production-workflow') {
    return `Representative production workflow executed and passed: ${realCoverage.get(capability.id).join(', ')}. Rerun the mapped production browser check after any change touching ${capability.owner}; expand into owning domain checks before promotion.`;
  }
  if (coverage === 'simulated-preview') {
    return `Preview journey exists (${(capability.evidence || []).find((line) => /browser-check|test/.test(line)) || 'preview evidence'}); production equivalent remains inventory-only for this capability. Run owning production browser checks from the 99-check inventory plus the preview regression before promoting the related surface.`;
  }
  return `Inventory-only in A.3: run the owning production browser check(s) for ${capability.owner}${capability.targetDestination ? ` (destination ${capability.targetDestination})` : ''}; add focused regression if no existing check reaches this control. Do not treat registry inventory as execution evidence.`;
}

const rows = baseline.capabilities.map((capability) => {
  const coverage = coverageOf(capability);
  return {
    id: capability.id,
    type: capability.type,
    label: capability.label,
    owner: capability.owner,
    currentPath: capability.currentPath,
    proposedProduction: capability.proposedProductionDestination || capability.targetDestination || null,
    risk: riskTier(capability),
    coverage,
    simulatedPreview: capability.coverage === 'simulated-preview' || ['preview-only-simulated', 'preview-simulated-readonly', 'preview-represented-readonly'].includes(capability.status),
    realProductionWorkflowIds: realCoverage.get(capability.id) || [],
    requiredRegression: requiredRegression(capability, coverage),
    sourceStatus: capability.status,
  };
});
const countBy = (key) => Object.fromEntries([...rows.reduce((map, row) => map.set(row[key], (map.get(row[key]) || 0) + 1), new Map()).entries()].sort(([a], [b]) => String(a).localeCompare(String(b))));
const riskOrder = ['Critical', 'High', 'Medium', 'Low'];
const coverageOrder = ['real-production-workflow', 'simulated-preview', 'inventory-only'];
const riskCounts = countBy('risk');
const coverageCounts = countBy('coverage');
const riskCoverage = Object.fromEntries(riskOrder.map((risk) => [risk, Object.fromEntries(coverageOrder.map((coverage) => [coverage, rows.filter((row) => row.risk === risk && row.coverage === coverage).length]))]));
const unknownRepresentative = [...realCoverage.keys()].filter((id) => !baseline.capabilities.some((capability) => capability.id === id));

const report = {
  generatedBy: 'scripts/athlete-dashboard-042-a3-regression-plan.mjs',
  baseline: 'docs/design/athlete-dashboard-0.42/phase-a2/baseline.json',
  baselineCapabilities: baseline.capabilities.length,
  productionWorkflowResults: 'docs/design/athlete-dashboard-0.42/phase-a3/production-workflow-results.json',
  productionWorkflowSummary: workflowReport.summary || { total: 0, passed: 0, failed: 0 },
  separationNotice: 'Inventory-only, simulated preview coverage and real production workflow coverage are distinct. Inventory counts and preview tests never establish full production functional preservation.',
  riskCounts,
  coverageCounts,
  riskCoverage,
  unknownRepresentativeCapabilityIds: unknownRepresentative,
  workflows: (workflowReport.workflows || []).map((workflow) => ({ id: workflow.id, domain: workflow.domain, script: workflow.script, status: workflow.status, durationMs: workflow.durationMs, representativeCapabilities: workflow.representativeCapabilities })),
  capabilities: rows,
};

function markdown() {
  const lines = [];
  const c = baseline.counts;
  lines.push('# Phase A.3 — risk-prioritised production regression plan');
  lines.push('');
  const capCount = baseline.capabilities.length;
  const destCount = baseline.registries?.destinations?.length || 0;
  const actionCount = baseline.registries?.actionIntents?.length || 0;
  lines.push(`Generated from the preserved ${capCount}-capability baseline and the executed representative production workflow results. **This is a plan and coverage ledger, not a claim that all ${capCount} capabilities were individually exercised.** The isolated preview never proves production preservation by itself.`);
  lines.push('');
  lines.push('## Coverage separation (mutually exclusive per capability)');
  lines.push('');
  lines.push('| Coverage class | Count | Meaning |');
  lines.push('|---|---:|---|');
  lines.push(`| real-production-workflow | ${coverageCounts['real-production-workflow'] || 0} | A representative existing production browser check executed and **passed** against the unchanged shipped app for an explicitly mapped representative capability. Only the listed representative IDs, not a whole domain. |`);
  lines.push(`| simulated-preview | ${coverageCounts['simulated-preview'] || 0} | Read-only Phase A.3 isolated preview journey exists over synthetic fixtures; production control is untouched. |`);
  lines.push(`| inventory-only | ${coverageCounts['inventory-only'] || 0} | Registry/source inventory only; no preview recreation and no representative production browser execution recorded for this exact capability. |`);
  lines.push(`| **Total** | **${rows.length}** | Matches baseline ${capCount} capabilities (destinations ${destCount} + action intents ${actionCount} + preview controls/flows ${Math.max(0, capCount - destCount - actionCount)}). |`);
  lines.push('');
  lines.push('### Representative production workflows executed (real app, unchanged production head)');
  lines.push('');
  lines.push('| Workflow | Domain | Existing production script | Status | Duration | Representative capabilities mapped |');
  lines.push('|---|---|---|---|---:|---:|');
  for (const workflow of workflowReport.workflows || []) {
    lines.push(`| ${workflow.id} | ${workflow.domain} | \`${workflow.script}\` | **${workflow.status}** | ${Math.round((workflow.durationMs || 0) / 1000)}s | ${(workflow.representativeCapabilities || []).length} |`);
  }
  lines.push('');
  lines.push('> **Important boundary:** these ten existing production checks are representative high-risk journeys (Home, workout logging, plan activation, edits, History, recovery, import/export, maps, health providers, settings). They do **not** exercise every capability; every other capability remains inventory-only or simulated-preview as classified below. Full `npm run browser:verify` (the complete browser-check inventory) remains required for any production integration stage.');
  lines.push('');
  lines.push('## Risk × coverage matrix (all capabilities)');
  lines.push('');
  lines.push('| Risk | Total | real-production-workflow | simulated-preview | inventory-only |');
  lines.push('|---|---:|---:|---:|---:|');
  for (const risk of riskOrder) lines.push(`| **${risk}** | ${riskCounts[risk] || 0} | ${riskCoverage[risk]['real-production-workflow']} | ${riskCoverage[risk]['simulated-preview']} | ${riskCoverage[risk]['inventory-only']} |`);
  lines.push(`| **Total** | **${rows.length}** | **${coverageCounts['real-production-workflow'] || 0}** | **${coverageCounts['simulated-preview'] || 0}** | **${coverageCounts['inventory-only'] || 0}** |`);
  lines.push('');
  lines.push('## Risk-prioritised regression rules');
  lines.push('');
  lines.push('- **Critical:** data mutation/deletion/reset/backup/import/restore/merge, workout set logging and finish, plan activation/edit, history edits, health provider connections/sync, identity/sex gate, units/week start/theme persistence, and destructive actions. Every affected capability needs owning production browser checks plus preview regression and, where applicable, migration/merge/Undo tests before promotion.');
  lines.push('- **High:** navigation, sheets, routine/plan/history/analytics surfaces, recovery/running/strength views, settings operations and import/export UI. Run the owning production checks and explicit Back/focus/offline checks.');
  lines.push('- **Medium:** read-only analytical views, Progress dashboards, appearance/personalisation controls and preview-only comparison strategies. Run domain checks and preserve navigation/layout invariants.');
  lines.push('- **Low:** support/about/licence/static informational destinations with no data mutation. Verify links, accessibility and precache/offline inclusion during release checks.');
  lines.push('');
  lines.push('## Capability-by-capability regression ledger (all ' + rows.length + ')');
  lines.push('');
  lines.push('| Stable ID | Capability | Owner | Proposed production target / current path | Risk | Coverage | Required production regression |');
  lines.push('|---|---|---|---|---|---|---|');
  for (const risk of riskOrder) {
    for (const row of rows.filter((entry) => entry.risk === risk)) {
      const description = `${row.type} — ${String(row.label).replace(/\|/g, '/')}`;
      const target = `${row.proposedProduction || '—'} · ${String(row.currentPath || '').replace(/\|/g, '/')}`;
      lines.push(`| \`${row.id}\` | ${description} | \`${row.owner}\` | ${target} | ${row.risk} | ${row.coverage} | ${String(row.requiredRegression).replace(/\|/g, '/')} |`);
    }
  }
  lines.push('');
  lines.push('## Production execution gates for Phase B');
  lines.push('');
  lines.push('1. Re-run the ten representative workflows on the candidate production branch before merge; all must pass.');
  lines.push('2. For each Critical/High capability touched by a production stage, run its owning production browser check(s) plus the preview regression; add missing checks rather than relying on inventory.');
  lines.push('3. Run the full 99-check production inventory (`npm run browser:verify`) and `npm run verify`; complete physical Android/signed-upgrade/live provider manual gates separately.');
  lines.push('4. Keep the coverage ledger updated only from real execution output; never relabel inventory-only or simulated-preview rows as production-verified without evidence.');
  lines.push('');
  return `${lines.join('\n')}\n`;
}

mkdirSync(OUT_DIR, { recursive: true });
writeFileSync(OUT_JSON, `${JSON.stringify(report, null, 2)}\n`);
writeFileSync(OUT_MD, markdown());
console.log(`Regression plan: ${rows.length} capabilities · coverage ${JSON.stringify(coverageCounts)} · risk ${JSON.stringify(riskCounts)} · representative workflows ${workflowReport.summary?.passed ?? 0}/${workflowReport.summary?.total ?? 0} passed.`);
if (unknownRepresentative.length) console.log('Unknown representative IDs (ignored):', unknownRepresentative.join(', '));
