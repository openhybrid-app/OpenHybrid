// @ts-check
// =============================================================================
// OpenHybrid 0.42 Phase B.1 — machine-readable all-capability register
// -----------------------------------------------------------------------------
// Extends the preserved A.3 731-capability baseline with:
//   • real executable evidence mapped to every one of the 144 Critical
//     capabilities (never inventory-only);
//   • 35 new Phase B production capabilities with their own real evidence;
//   • explicit distinction between next-dashboard-enabled evidence and
//     preserved classic-owner browser/Node evidence (classic remains reachable
//     through the reversible switch).
//
//   node scripts/athlete-dashboard-042-b1-capability-register.mjs
//   node scripts/athlete-dashboard-042-b1-capability-register.mjs --check
// =============================================================================
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CRITICAL_COVERAGE, NEW_PHASE_B_CAPABILITIES, validateEvidence,
} from './lib/athlete-dashboard-042-b1-capability-coverage.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, 'docs/design/athlete-dashboard-0.42/phase-b');
const JSON_OUT = path.join(OUT_DIR, 'capability-register.json');
const MD_OUT = path.join(OUT_DIR, 'capability-register.md');
const BASELINE_PATH = path.join(ROOT, 'docs/design/athlete-dashboard-0.42/phase-a2/baseline.json');
const A3_PLAN_PATH = path.join(ROOT, 'docs/design/athlete-dashboard-0.42/phase-a3/production-regression-plan.json');

const baseline = JSON.parse(readFileSync(BASELINE_PATH, 'utf8'));
const a3Plan = JSON.parse(readFileSync(A3_PLAN_PATH, 'utf8'));
const CHECK = process.argv.includes('--check');

const CRITICAL_IDS = a3Plan.capabilities.filter((entry) => entry.risk === 'Critical').map((entry) => entry.id);
const errors = [];
if (CRITICAL_IDS.length !== 144) errors.push(`expected 144 Critical baseline capabilities, found ${CRITICAL_IDS.length}`);
for (const id of CRITICAL_IDS) {
  if (!CRITICAL_COVERAGE.has(id)) errors.push(`Critical capability missing evidence mapping: ${id}`);
}
for (const id of CRITICAL_COVERAGE.keys()) {
  if (!CRITICAL_IDS.includes(id)) errors.push(`evidence mapped to non-Critical/unknown capability: ${id}`);
}

const pathChecked = new Map();
/** @param {string} rel */
const evidencePathExists = (rel) => {
  if (!pathChecked.has(rel)) pathChecked.set(rel, existsSync(path.join(ROOT, rel)));
  return pathChecked.get(rel);
};
const checkEvidence = (ownerId, evidence) => {
  const problems = validateEvidence(evidence);
  for (const problem of problems) errors.push(`${ownerId}: ${problem}`);
  for (const entry of evidence || []) {
    if (!entry || !entry.path) continue;
    if (!evidencePathExists(entry.path)) errors.push(`${ownerId}: evidence path does not exist: ${entry.path}`);
    if (!['browser', 'node'].includes(entry.kind)) errors.push(`${ownerId}: invalid evidence kind ${entry.kind}`);
    if (!['next', 'classic', 'headless'].includes(entry.mode)) errors.push(`${ownerId}: invalid evidence mode ${entry.mode}`);
    if (entry.kind === 'node' && entry.mode !== 'headless') errors.push(`${ownerId}: node evidence must be headless`);
    if (entry.kind === 'browser' && entry.mode === 'headless') errors.push(`${ownerId}: browser evidence cannot be headless`);
  }
};

const criticalRows = a3Plan.capabilities.map((row) => {
  if (row.risk !== 'Critical') {
    return {
      ...row,
      phaseB: {
        status: 'preserved-baseline-capability',
        evidence: [],
        meaningfulCoverage: row.coverage === 'real-production-workflow' ? true : null,
        note: 'Not in the 144 Critical set; baseline A.3 coverage class preserved without promotion. See A.3 regression plan/requiredRegression for owning checks.',
      },
    };
  }
  const evidence = CRITICAL_COVERAGE.get(row.id) || [];
  checkEvidence(row.id, evidence);
  const nextEvidence = evidence.filter((entry) => entry.mode === 'next');
  const classicBrowser = evidence.filter((entry) => entry.kind === 'browser' && entry.mode === 'classic');
  const nodeEvidence = evidence.filter((entry) => entry.kind === 'node');
  return {
    ...row,
    coverage: nextEvidence.length ? 'next-dashboard-real-workflow' : 'preserved-classic-real-workflow',
    phaseB: {
      status: 'critical-verified',
      evidence,
      meaningfulCoverage: evidence.length > 0,
      nextDashboardEvidence: nextEvidence.length > 0,
      classicBrowserEvidence: classicBrowser.length > 0,
      nodeEvidence: nodeEvidence.length > 0,
      nextDashboardPaths: [...new Set(nextEvidence.map((entry) => entry.path))],
      note: nextEvidence.length
        ? 'Exercised by real next-dashboard-enabled browser workflow evidence; classic-owner coverage also retained where listed.'
        : 'Real classic-owner production browser/Node evidence retained; the owner surface remains reachable through the reversible Classic switch.',
    },
  };
});

if (criticalRows.length !== 731) errors.push(`expected 731 baseline capabilities, got ${criticalRows.length}`);
if (baseline.capabilities?.length && baseline.capabilities.length !== 731) errors.push('A.2 baseline capability count drifted from 731');

const seenNew = new Set();
const newRows = NEW_PHASE_B_CAPABILITIES.map((capability) => {
  if (seenNew.has(capability.id)) errors.push(`duplicate new Phase B capability id: ${capability.id}`);
  seenNew.add(capability.id);
  if (criticalRows.some((row) => row.id === capability.id)) errors.push(`new capability collides with baseline id: ${capability.id}`);
  checkEvidence(capability.id, capability.evidence);
  const nextEvidence = capability.evidence.filter((entry) => entry.mode === 'next');
  return {
    id: capability.id,
    type: capability.type,
    label: capability.label,
    owner: capability.owner,
    currentPath: capability.owner,
    proposedProduction: capability.owner,
    risk: capability.risk,
    coverage: 'new-phase-b-production',
    sourceStatus: 'implemented-phase-b1',
    requiredRegression: 'Rerun the listed B1/Phase B browser and Node evidence after any change to the owning module.',
    phaseB: {
      status: 'new-capability',
      evidence: capability.evidence,
      meaningfulCoverage: capability.evidence.length > 0,
      nextDashboardEvidence: nextEvidence.length > 0,
      classicBrowserEvidence: capability.evidence.some((entry) => entry.kind === 'browser' && entry.mode === 'classic'),
      nodeEvidence: capability.evidence.some((entry) => entry.kind === 'node'),
      nextDashboardPaths: [...new Set(nextEvidence.map((entry) => entry.path))],
      note: 'New Phase B production capability with real browser/Node evidence.',
    },
  };
});

const allRows = [...criticalRows, ...newRows];
const riskOrder = ['Critical', 'High', 'Medium', 'Low'];
const riskCounts = Object.fromEntries(riskOrder.map((risk) => [risk, allRows.filter((row) => row.risk === risk).length]));
const baselineRiskCounts = Object.fromEntries(riskOrder.map((risk) => [risk, criticalRows.filter((row) => row.risk === risk).length]));
const criticalEvidence = criticalRows.filter((row) => row.risk === 'Critical');
const meaningfulCritical = criticalEvidence.filter((row) => row.phaseB.meaningfulCoverage);
const nextCritical = criticalEvidence.filter((row) => row.phaseB.nextDashboardEvidence);
const browserCritical = criticalEvidence.filter((row) => row.phaseB.evidence.some((entry) => entry.kind === 'browser'));
const nodeCritical = criticalEvidence.filter((row) => row.phaseB.evidence.some((entry) => entry.kind === 'node'));

const evidencePathSet = new Set();
for (const row of allRows) for (const entry of row.phaseB.evidence || []) evidencePathSet.add(entry.path);

const report = {
  generatedBy: 'scripts/athlete-dashboard-042-b1-capability-register.mjs',
  baseline: 'docs/design/athlete-dashboard-0.42/phase-a2/baseline.json',
  a3RegressionPlan: 'docs/design/athlete-dashboard-0.42/phase-a3/production-regression-plan.json',
  separationNotice: 'Coverage labels distinguish real next-dashboard workflows, preserved classic-owner production browser/Node evidence, and non-Critical baseline classes. New-dashboard evidence is explicitly identified; classic remains reachable through the reversible switch. Counts are never parity claims.',
  summary: {
    baselineCapabilities: 731,
    newPhaseBCapabilities: newRows.length,
    totalCapabilities: allRows.length,
    riskCounts: { baseline: baselineRiskCounts, total: riskCounts },
    critical: {
      total: criticalEvidence.length,
      meaningfulCoverage: meaningfulCritical.length,
      missingMeaningfulCoverage: criticalEvidence.length - meaningfulCritical.length,
      withBrowserEvidence: browserCritical.length,
      withNodeEvidence: nodeCritical.length,
      withNextDashboardEvidence: nextCritical.length,
      preservedClassicOnlyEvidence: criticalEvidence.length - nextCritical.length,
      all144Meaningful: meaningfulCritical.length === criticalEvidence.length && criticalEvidence.length === 144,
    },
    newPhaseB: {
      total: newRows.length,
      withNextDashboardEvidence: newRows.filter((row) => row.phaseB.nextDashboardEvidence).length,
      withBrowserEvidence: newRows.filter((row) => row.phaseB.evidence.some((entry) => entry.kind === 'browser')).length,
      withNodeEvidence: newRows.filter((row) => row.phaseB.evidence.some((entry) => entry.kind === 'node')).length,
    },
    uniqueEvidencePaths: evidencePathSet.size,
    evidencePaths: [...evidencePathSet].sort(),
  },
  capabilities: allRows,
};

function markdown() {
  const lines = [];
  lines.push('# Phase B.1 — all-capability register (machine-readable companion)');
  lines.push('');
  lines.push('Generated by `scripts/athlete-dashboard-042-b1-capability-register.mjs`. The complete machine-readable register is [`capability-register.json`](capability-register.json) — **' + allRows.length + ' capabilities** = preserved baseline **731** + new Phase B **' + newRows.length + '**.');
  lines.push('');
  lines.push('> **Coverage separation:** every one of the **144 Critical** baseline capabilities has real executable evidence (browser workflow and/or Node test). `withNextDashboardEvidence` means a real Chromium workflow ran with the New dashboard enabled; other Critical capabilities retain real classic-owner browser/Node coverage reachable through the reversible Classic switch. No Critical capability is inventory-only or preview-only.');
  lines.push('');
  lines.push('## Summary');
  lines.push('');
  lines.push('| Measure | Count |');
  lines.push('|---|---:|');
  lines.push(`| Baseline capabilities (A.3) | ${report.summary.baselineCapabilities} |`);
  lines.push(`| New Phase B capabilities | ${report.summary.newPhaseBCapabilities} |`);
  lines.push(`| **Total capabilities** | **${report.summary.totalCapabilities}** |`);
  lines.push(`| Critical with meaningful real evidence | **${report.summary.critical.meaningfulCoverage} / ${report.summary.critical.total}** |`);
  lines.push(`| Critical with next-dashboard-enabled evidence | ${report.summary.critical.withNextDashboardEvidence} |`);
  lines.push(`| Critical with preserved classic-owner browser/Node evidence | ${report.summary.critical.preservedClassicOnlyEvidence} |`);
  lines.push(`| Critical with browser evidence | ${report.summary.critical.withBrowserEvidence} |`);
  lines.push(`| Critical with Node evidence | ${report.summary.critical.withNodeEvidence} |`);
  lines.push(`| New Phase B capabilities with next-dashboard evidence | ${report.summary.newPhaseB.withNextDashboardEvidence} / ${report.summary.newPhaseB.total} |`);
  lines.push(`| Unique evidence paths | ${report.summary.uniqueEvidencePaths} |`);
  lines.push('');
  lines.push('Risk counts preserve the A.3 baseline and add the new Phase B capabilities:');
  lines.push('');
  lines.push(`- Baseline: Critical **${baselineRiskCounts.Critical}**, High **${baselineRiskCounts.High}**, Medium **${baselineRiskCounts.Medium}**, Low **${baselineRiskCounts.Low}**`);
  lines.push(`- Including Phase B: Critical **${riskCounts.Critical}**, High **${riskCounts.High}**, Medium **${riskCounts.Medium}**, Low **${riskCounts.Low}**`);
  lines.push('');
  lines.push('## Critical capability evidence (all 144)');
  lines.push('');
  lines.push('| Stable ID | Capability | Owner | Next-mode | Meaningful evidence |');
  lines.push('|---|---|---|---|---|');
  for (const row of criticalEvidence) {
    const next = row.phaseB.nextDashboardEvidence ? 'yes' : 'classic-owner';
    const evidence = row.phaseB.evidence.map((entry) => `\`${entry.path}\` (${entry.mode})` ).join('<br>');
    lines.push(`| \`${row.id}\` | ${String(row.label).replace(/\|/g, '/')} | \`${row.owner}\` | ${next} | ${evidence} |`);
  }
  lines.push('');
  lines.push('## New Phase B capabilities (' + newRows.length + ')');
  lines.push('');
  lines.push('| Stable ID | Capability | Risk | Next-mode | Evidence |');
  lines.push('|---|---|---|---|---|');
  for (const row of newRows) {
    const evidence = row.phaseB.evidence.map((entry) => `\`${entry.path}\` (${entry.mode})`).join('<br>');
    lines.push(`| \`${row.id}\` | ${row.label} | ${row.risk} | ${row.phaseB.nextDashboardEvidence ? 'yes' : 'classic'} | ${evidence} |`);
  }
  lines.push('');
  lines.push('## New-dashboard-enabled workflow suites');
  lines.push('');
  lines.push('- `scripts/athlete-dashboard-042-b1-new-dashboard-workflows.mjs` — 5 real Chromium groups: Today → planned workout logging/set options/finish; active resume/discard/Undo; History exact overlay edit/delete/Undo; Plans detail/editor; Settings Data & backup export/import + Connected services; Personalise reset preserves goals/training.');
  lines.push('- `scripts/athlete-dashboard-042-b1-regression-browser-check.mjs` — 5 real Chromium groups: R1 strength metric integrity + units/multiple goals; R2/R3 transfer fail-closed/empty confirmation/truthful feedback/save-failure rollback; R7 introduction/defaults/dismissal/demo; R4 chart rendered-label readability and responsive/200%/reduced-motion/long-name/large-value matrix.');
  lines.push('- `scripts/athlete-dashboard-042-production-browser-check.mjs` — 8 real Chromium groups over classic/new shell, Today, personalisation, Analytics nine areas, mobile first view, states, themes/200%, History integration.');
  lines.push('- All four B.1 Node regression suites (`strength_integrity`, `persistence`, `performance_cache`, `default_intro`) plus `critical_actions` underpin model/storage/owner assertions.');
  lines.push('');
  return `${lines.join('\n')}\n`;
}

if (errors.length) {
  console.error(`Capability register validation failed (${errors.length}):`);
  for (const error of errors) console.error(` - ${error}`);
  process.exit(1);
}

const jsonText = `${JSON.stringify(report, null, 2)}\n`;
const mdText = markdown();
if (CHECK) {
  let stale = false;
  for (const [file, expected] of [[JSON_OUT, jsonText], [MD_OUT, mdText]]) {
    if (!existsSync(file) || readFileSync(file, 'utf8') !== expected) {
      console.error(`Stale capability register output: ${path.relative(ROOT, file)}`);
      stale = true;
    }
  }
  if (stale) process.exit(1);
  console.log(`Capability register current: ${report.summary.totalCapabilities} capabilities · ${report.summary.critical.meaningfulCoverage}/${report.summary.critical.total} Critical meaningful · ${report.summary.critical.withNextDashboardEvidence} Critical next-mode.`);
} else {
  writeFileSync(JSON_OUT, jsonText);
  writeFileSync(MD_OUT, mdText);
  console.log(`Capability register written: ${report.summary.totalCapabilities} capabilities · ${report.summary.critical.meaningfulCoverage}/${report.summary.critical.total} Critical meaningful · ${report.summary.critical.withNextDashboardEvidence} Critical next-mode · ${newRows.length} new Phase B.`);
}
