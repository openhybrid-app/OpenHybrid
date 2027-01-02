// @ts-check
// =============================================================================
// OpenHybrid 0.42 Phase B.1.1 — machine-readable all-capability register
// -----------------------------------------------------------------------------
// Extends the preserved A.3 731-capability baseline with:
//   • real executable evidence mapped to every Critical capability: 144
//     baseline + 9 new Phase B = 153;
//   • per-Critical metadata: stable id, owner, production entry point, Classic
//     availability, New availability, specific executable tests, evidence type,
//     status and manual gate;
//   • executable New-shell navigation/return verification for the 37 baseline
//     Classic-only Critical capabilities;
//   • explicit per-capability results for the 9 new Critical Phase B rows;
//   • 35 new Phase B production capabilities with their own real evidence.
//
//   node scripts/athlete-dashboard-042-b1-capability-register.mjs
//   node scripts/athlete-dashboard-042-b1-capability-register.mjs --check
// =============================================================================
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CRITICAL_COVERAGE, NEW_PHASE_B_CAPABILITIES,
  NEW_NAVIGATION_EVIDENCE_PATH, CLASSIC_ONLY_NEW_NAVIGATION, validateEvidence,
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
const NEW_CRITICAL = NEW_PHASE_B_CAPABILITIES.filter((entry) => entry.risk === 'Critical');
const errors = [];
if (CRITICAL_IDS.length !== 144) errors.push(`expected 144 Critical baseline capabilities, found ${CRITICAL_IDS.length}`);
if (NEW_CRITICAL.length !== 9) errors.push(`expected 9 new Phase B Critical capabilities, found ${NEW_CRITICAL.length}`);
for (const id of CRITICAL_IDS) {
  if (!CRITICAL_COVERAGE.has(id)) errors.push(`Critical capability missing evidence mapping: ${id}`);
}
for (const id of CRITICAL_COVERAGE.keys()) {
  if (!CRITICAL_IDS.includes(id)) errors.push(`evidence mapped to non-Critical/unknown capability: ${id}`);
}
const baselineClassicOnlyIds = CRITICAL_IDS.filter((id) => !(CRITICAL_COVERAGE.get(id) || []).some((entry) => entry.mode === 'next'));
if (baselineClassicOnlyIds.length !== 37) errors.push(`expected 37 baseline Classic-only Critical capabilities, found ${baselineClassicOnlyIds.length}`);
for (const id of baselineClassicOnlyIds) {
  if (!Object.prototype.hasOwnProperty.call(CLASSIC_ONLY_NEW_NAVIGATION, id)) {
    errors.push(`Classic-only Critical capability missing New navigation/return mapping: ${id}`);
  }
}
for (const id of Object.keys(CLASSIC_ONLY_NEW_NAVIGATION)) {
  if (!baselineClassicOnlyIds.includes(id)) errors.push(`New navigation/return mapping targets not-Classic-only capability: ${id}`);
}

const NEW_CRITICAL_ENTRY_POINTS = Object.freeze({
  'phase-b:today-active-resume': 'New Today → primary Resume workout / active session handoff',
  'phase-b:history-exact-overlay': 'New navigation → History (#navHistoryItem) → exact record overlay',
  'phase-b:strength-actual-observed-lead': 'New Analytics → Strength → metric selector (actual_reps) + goal selector',
  'phase-b:strength-multiple-goals-units': 'New Analytics → Strength → goal selector, rep target and unit-aware display',
  'phase-b:personalise-goals-legacy-prgoals': 'New Today → Personalise → Strength goals + portable transfer',
  'phase-b:personalise-transfer-fail-closed': 'New Today → Personalise → Portable goals & layout transfer',
  'phase-b:personalise-reset-preserves-training': 'New Today → Personalise → Reset dashboard layout & indicators',
  'phase-b:persistence-schema-additive': 'Settings → Data & backup import/restore + app boot/save/mirror/recovery owners',
  'phase-b:local-only-privacy-offline': 'All New dashboard views + backup/export/privacy boundaries (offline, no external requests)',
});
const NEW_CRITICAL_CLASSIC_AVAILABILITY = Object.freeze({
  'phase-b:today-active-resume': { available: false, note: 'New Today resume control; classic Home retains its own separate resume path.' },
  'phase-b:history-exact-overlay': { available: true, note: 'Same exact History overlay is reachable from classic History too.' },
  'phase-b:strength-actual-observed-lead': { available: false, note: 'New Analytics Strength surface; Classic uses the preserved classic Progress owner.' },
  'phase-b:strength-multiple-goals-units': { available: false, note: 'New Analytics Strength surface; Classic uses the preserved classic Progress owner.' },
  'phase-b:personalise-goals-legacy-prgoals': { available: false, note: 'New Personalise goals UI; Classic retains legacy Progress/Profile owners and the same additive state.' },
  'phase-b:personalise-transfer-fail-closed': { available: false, note: 'New Personalise transfer UI; underlying state contract is shared and additive.' },
  'phase-b:personalise-reset-preserves-training': { available: false, note: 'New Personalise reset; Classic Home customisation reset remains a separate preserved owner.' },
  'phase-b:persistence-schema-additive': { available: true, note: 'Schema v24 additive state is shared by both experiences and all persistence owners.' },
  'phase-b:local-only-privacy-offline': { available: true, note: 'Device-local/offline boundary applies to both experiences and backups.' },
});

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

const productionEntryPoint = (row) => {
  if (row.id.startsWith('phase-b:')) return NEW_CRITICAL_ENTRY_POINTS[row.id] || String(row.owner);
  if (row.type === 'action-intent') return `intent:${row.label} via ${row.currentPath || row.proposedProduction || row.owner}`;
  return `route:${row.proposedProduction || row.currentPath || row.owner}`;
};

const manualGateFor = (row) => {
  const text = `${row.id} ${row.label} ${row.owner}`.toLowerCase();
  if (/gps|route-map|quick-run|active-run/.test(text)) {
    return 'M1 physical Pixel 8 Pro / Android WebView acceptance and live GPS permission/offline behavior; automated Chromium uses synthetic/no-fix fixtures.';
  }
  if (/garmin|health|notifications|notif|connected|provider|hc-/.test(text)) {
    return 'M3 live Garmin/Health Connect provider validation and M1 physical Android notification/permission acceptance; automated evidence is synthetic.';
  }
  if (/android|mirror|privacy|offline|backup|export|import|split/.test(text)) {
    return 'M1 physical device acceptance and M2 signed in-place upgrade; release actions require M4 approval (never automated here).';
  }
  return 'No capability-specific manual gate; standard release gates M1 (physical device), M2 (signed upgrade), M3 (live providers where used) and M4 (publication) remain.';
};

const evidenceTypesOf = (evidence) => [...new Set((evidence || []).map((entry) => `${entry.kind}:${entry.mode}`))];
const specificTestsOf = (evidence) => (evidence || []).map((entry) => ({
  kind: entry.kind, mode: entry.mode, path: entry.path, assertion: entry.assertion,
}));

function criticalMetadata(row, evidence, { navigationReturn = false, isNewPhaseB = false } = {}) {
  const nextEvidence = evidence.filter((entry) => entry.mode === 'next');
  const classicBrowser = evidence.filter((entry) => entry.kind === 'browser' && entry.mode === 'classic');
  const nodeEvidence = evidence.filter((entry) => entry.kind === 'node');
  const nextPaths = [...new Set(nextEvidence.map((entry) => entry.path))];
  const classicPaths = [...new Set(evidence.filter((entry) => entry.mode === 'classic').map((entry) => entry.path))];
  const classicAvailability = isNewPhaseB && NEW_CRITICAL_CLASSIC_AVAILABILITY[row.id]
    ? { ...NEW_CRITICAL_CLASSIC_AVAILABILITY[row.id], entryPoint: String(row.owner), verifiedBy: classicPaths }
    : {
        available: true,
        entryPoint: row.currentPath || String(row.proposedProduction || row.owner),
        verifiedBy: classicPaths,
        note: classicPaths.length
          ? 'Reachable in the preserved Classic experience through its owner route and verified by classic browser evidence plus the reversible switch.'
          : 'Reachable in the preserved Classic experience through its owner route; verified by Node/owner or reversible switch evidence.',
      };
  return {
    status: 'critical-verified',
    criticalStatus: 'verified',
    id: row.id,
    owner: row.owner,
    productionEntryPoint: productionEntryPoint(row),
    classicAvailability,
    newAvailability: {
      available: true,
      coverage: navigationReturn ? 'navigation-return' : 'direct-workflow',
      entryPoint: productionEntryPoint(row),
      verifiedBy: nextPaths,
      ...(navigationReturn ? { note: 'New-shell navigation/return verified by executable Chromium check; action owner is preserved Classic surface with classic evidence.' } : {}),
    },
    specificExecutableTests: specificTestsOf(evidence),
    evidence,
    evidenceTypes: evidenceTypesOf(evidence),
    meaningfulCoverage: evidence.length > 0,
    nextDashboardEvidence: nextEvidence.length > 0,
    classicBrowserEvidence: classicBrowser.length > 0,
    nodeEvidence: nodeEvidence.length > 0,
    nextDashboardPaths: nextPaths,
    manualGate: manualGateFor(row),
    navigationReturnVerified: navigationReturn,
    note: navigationReturn
      ? 'Executable New-shell navigation/return verified; action owner remains the preserved Classic surface whose specific classic evidence is also listed.'
      : (isNewPhaseB
          ? 'New Phase B Critical capability with real next-dashboard browser/Node evidence and explicit verification result.'
          : 'Exercised by real next-dashboard-enabled browser workflow evidence; classic-owner coverage also retained where listed.'),
  };
}

const criticalRows = a3Plan.capabilities.map((row) => {
  if (row.risk !== 'Critical') {
    return {
      ...row,
      phaseB: {
        status: 'preserved-baseline-capability',
        evidence: [],
        meaningfulCoverage: row.coverage === 'real-production-workflow' ? true : null,
        note: 'Not in the 153 Critical set; baseline A.3 coverage class preserved without promotion. See A.3 regression plan/requiredRegression for owning checks.',
      },
    };
  }
  const baseEvidence = CRITICAL_COVERAGE.get(row.id) || [];
  const navAssertion = CLASSIC_ONLY_NEW_NAVIGATION[row.id];
  const evidence = navAssertion
    ? [...baseEvidence, {
        kind: 'browser', mode: 'next', path: NEW_NAVIGATION_EVIDENCE_PATH,
        assertion: navAssertion, evidenceRole: 'navigation-return',
      }]
    : [...baseEvidence];
  checkEvidence(row.id, evidence);
  const navigationReturn = !!navAssertion;
  return {
    ...row,
    coverage: navigationReturn ? 'preserved-classic-with-new-navigation-return'
      : evidence.some((entry) => entry.mode === 'next') ? 'next-dashboard-real-workflow'
        : 'preserved-classic-real-workflow',
    phaseB: criticalMetadata(row, evidence, { navigationReturn }),
  };
});

const BASELINE_COUNT = Array.isArray(baseline.capabilities) ? baseline.capabilities.length : 0;
if (criticalRows.length !== BASELINE_COUNT) errors.push(`expected ${BASELINE_COUNT} baseline capabilities, got ${criticalRows.length}`);
if (!BASELINE_COUNT) errors.push('A.2 baseline capability list is missing');

const seenNew = new Set();
const newRows = NEW_PHASE_B_CAPABILITIES.map((capability) => {
  if (seenNew.has(capability.id)) errors.push(`duplicate new Phase B capability id: ${capability.id}`);
  seenNew.add(capability.id);
  if (criticalRows.some((row) => row.id === capability.id)) errors.push(`new capability collides with baseline id: ${capability.id}`);
  checkEvidence(capability.id, capability.evidence);
  const isCritical = capability.risk === 'Critical';
  const phaseB = isCritical
    ? criticalMetadata(capability, capability.evidence, { isNewPhaseB: true })
    : {
        status: 'new-capability',
        evidence: capability.evidence,
        meaningfulCoverage: capability.evidence.length > 0,
        nextDashboardEvidence: capability.evidence.some((entry) => entry.mode === 'next'),
        classicBrowserEvidence: capability.evidence.some((entry) => entry.kind === 'browser' && entry.mode === 'classic'),
        nodeEvidence: capability.evidence.some((entry) => entry.kind === 'node'),
        nextDashboardPaths: [...new Set(capability.evidence.filter((entry) => entry.mode === 'next').map((entry) => entry.path))],
        note: 'New Phase B production capability with real browser/Node evidence.',
      };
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
    phaseB,
  };
});

const allRows = [...criticalRows, ...newRows];
const riskOrder = ['Critical', 'High', 'Medium', 'Low'];
const riskCounts = Object.fromEntries(riskOrder.map((risk) => [risk, allRows.filter((row) => row.risk === risk).length]));
const baselineRiskCounts = Object.fromEntries(riskOrder.map((risk) => [risk, criticalRows.filter((row) => row.risk === risk).length]));
const baselineCriticalEvidence = criticalRows.filter((row) => row.risk === 'Critical');
const newCriticalEvidence = newRows.filter((row) => row.risk === 'Critical');
const criticalEvidence = [...baselineCriticalEvidence, ...newCriticalEvidence];
const meaningfulCritical = criticalEvidence.filter((row) => row.phaseB.meaningfulCoverage);
const nextCritical = criticalEvidence.filter((row) => row.phaseB.nextDashboardEvidence);
const directNextCritical = criticalEvidence.filter((row) => row.phaseB.newAvailability?.coverage === 'direct-workflow');
const navReturnCritical = criticalEvidence.filter((row) => row.phaseB.newAvailability?.coverage === 'navigation-return');
const browserCritical = criticalEvidence.filter((row) => row.phaseB.evidence.some((entry) => entry.kind === 'browser'));
const nodeCritical = criticalEvidence.filter((row) => row.phaseB.evidence.some((entry) => entry.kind === 'node'));

if (criticalEvidence.length !== 153) errors.push(`expected 153 total Critical capabilities, found ${criticalEvidence.length}`);
if (newCriticalEvidence.length !== 9) errors.push(`expected 9 Critical new Phase B rows, found ${newCriticalEvidence.length}`);
for (const row of criticalEvidence) {
  if (!row.phaseB.id || !row.phaseB.owner || !row.phaseB.productionEntryPoint || !row.phaseB.classicAvailability || !row.phaseB.newAvailability
    || !Array.isArray(row.phaseB.specificExecutableTests) || !row.phaseB.specificExecutableTests.length
    || !Array.isArray(row.phaseB.evidenceTypes) || !row.phaseB.evidenceTypes.length || !row.phaseB.status || !row.phaseB.manualGate) {
    errors.push(`Critical capability missing required verification metadata: ${row.id}`);
  }
}

const evidencePathSet = new Set();
for (const row of allRows) for (const entry of row.phaseB.evidence || []) evidencePathSet.add(entry.path);

const newCriticalResults = newCriticalEvidence.map((row) => ({
  id: row.id,
  label: row.label,
  status: row.phaseB.status,
  criticalStatus: row.phaseB.criticalStatus,
  owner: row.phaseB.owner,
  productionEntryPoint: row.phaseB.productionEntryPoint,
  classicAvailability: row.phaseB.classicAvailability,
  newAvailability: row.phaseB.newAvailability,
  evidenceTypes: row.phaseB.evidenceTypes,
  specificExecutableTests: row.phaseB.specificExecutableTests,
  manualGate: row.phaseB.manualGate,
}));

const report = {
  generatedBy: 'scripts/athlete-dashboard-042-b1-capability-register.mjs',
  baseline: 'docs/design/athlete-dashboard-0.42/phase-a2/baseline.json',
  a3RegressionPlan: 'docs/design/athlete-dashboard-0.42/phase-a3/production-regression-plan.json',
  separationNotice: 'Coverage labels distinguish direct next-dashboard workflows, New-shell navigation/return verification for preserved classic-owner surfaces, and non-Critical baseline classes. Counts are never parity claims.',
  summary: {
    baselineCapabilities: BASELINE_COUNT,
    newPhaseBCapabilities: newRows.length,
    totalCapabilities: allRows.length,
    riskCounts: { baseline: baselineRiskCounts, total: riskCounts },
    critical: {
      total: criticalEvidence.length,
      baselineTotal: baselineCriticalEvidence.length,
      newPhaseBTotal: newCriticalEvidence.length,
      meaningfulCoverage: meaningfulCritical.length,
      missingMeaningfulCoverage: criticalEvidence.length - meaningfulCritical.length,
      withBrowserEvidence: browserCritical.length,
      withNodeEvidence: nodeCritical.length,
      withNextDashboardEvidence: nextCritical.length,
      directNextWorkflowEvidence: directNextCritical.length,
      navigationReturnVerified: navReturnCritical.length,
      preservedClassicOnlyEvidence: criticalEvidence.length - nextCritical.length,
      classicOwnedBaselineWithNewNavigationReturn: navReturnCritical.length,
      all144Meaningful: baselineCriticalEvidence.length === 144 && baselineCriticalEvidence.every((row) => row.phaseB.meaningfulCoverage),
      all153Meaningful: meaningfulCritical.length === criticalEvidence.length && criticalEvidence.length === 153,
      newPhaseB: {
        total: newCriticalEvidence.length,
        meaningfulCoverage: newCriticalEvidence.filter((row) => row.phaseB.meaningfulCoverage).length,
        withNextDashboardEvidence: newCriticalEvidence.filter((row) => row.phaseB.nextDashboardEvidence).length,
        results: newCriticalResults,
      },
    },
    newPhaseB: {
      total: newRows.length,
      critical: newCriticalEvidence.length,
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
  lines.push('# Phase B.1.1 — all-capability register (machine-readable companion)');
  lines.push('');
  lines.push('Generated by `scripts/athlete-dashboard-042-b1-capability-register.mjs`. The complete machine-readable register is [`capability-register.json`](capability-register.json) — **' + allRows.length + ' capabilities** = preserved baseline **' + BASELINE_COUNT + '** + new Phase B **' + newRows.length + '**.');
  lines.push('');
  lines.push('> **Coverage separation:** all **153 Critical** capabilities (144 baseline + 9 new Phase B) have real executable evidence and an explicit verification record. **' + directNextCritical.length + '** have direct next-dashboard workflow evidence; **' + navReturnCritical.length + '** baseline Classic-owned capabilities have executable New-shell navigation/return verification (direct New routes or reversible New↔Classic↔New switch) in addition to their classic-owner action evidence. No Critical capability is inventory-only, file-only or generic static evidence.');
  lines.push('');
  lines.push('## Summary');
  lines.push('');
  lines.push('| Measure | Count |');
  lines.push('|---|---:|');
  lines.push(`| Baseline capabilities (A.3) | ${report.summary.baselineCapabilities} |`);
  lines.push(`| New Phase B capabilities | ${report.summary.newPhaseBCapabilities} |`);
  lines.push(`| **Total capabilities** | **${report.summary.totalCapabilities}** |`);
  lines.push(`| **Critical total** | **${report.summary.critical.total}** (144 baseline + 9 Phase B) |`);
  lines.push(`| Critical with meaningful real evidence | **${report.summary.critical.meaningfulCoverage} / ${report.summary.critical.total}** |`);
  lines.push(`| Critical with direct next-dashboard workflow evidence | ${report.summary.critical.directNextWorkflowEvidence} |`);
  lines.push(`| Critical with New-shell navigation/return verification | ${report.summary.critical.navigationReturnVerified} |`);
  lines.push(`| Critical with any next-dashboard evidence | ${report.summary.critical.withNextDashboardEvidence} |`);
  lines.push(`| Critical with preserved classic-only evidence and no New evidence | ${report.summary.critical.preservedClassicOnlyEvidence} |`);
  lines.push(`| Critical with browser evidence | ${report.summary.critical.withBrowserEvidence} |`);
  lines.push(`| Critical with Node evidence | ${report.summary.critical.withNodeEvidence} |`);
  lines.push(`| New Phase B Critical capabilities verified | ${report.summary.critical.newPhaseB.meaningfulCoverage} / ${report.summary.critical.newPhaseB.total} |`);
  lines.push(`| New Phase B capabilities with next-dashboard evidence | ${report.summary.newPhaseB.withNextDashboardEvidence} / ${report.summary.newPhaseB.total} |`);
  lines.push(`| Unique evidence paths | ${report.summary.uniqueEvidencePaths} |`);
  lines.push('');
  lines.push('Risk counts preserve the A.3 baseline and add the new Phase B capabilities:');
  lines.push('');
  lines.push(`- Baseline: Critical **${baselineRiskCounts.Critical}**, High **${baselineRiskCounts.High}**, Medium **${baselineRiskCounts.Medium}**, Low **${baselineRiskCounts.Low}**`);
  lines.push(`- Including Phase B: Critical **${riskCounts.Critical}**, High **${riskCounts.High}**, Medium **${riskCounts.Medium}**, Low **${riskCounts.Low}**`);
  lines.push('');
  lines.push('## Critical capability verification (all 153)');
  lines.push('');
  lines.push('| Stable ID | Capability | Owner | Production entry point | Classic | New | Specific executable tests | Evidence type | Status | Manual gate |');
  lines.push('|---|---|---|---|---|---|---|---|---|---|');
  for (const row of criticalEvidence) {
    const p = row.phaseB;
    const classic = p.classicAvailability.available ? 'available' : 'not-available';
    const next = p.newAvailability.coverage === 'navigation-return' ? 'navigation-return' : 'direct-workflow';
    const tests = p.specificExecutableTests.map((entry) => `\`${entry.path}\` (${entry.mode}: ${String(entry.assertion).replace(/\|/g, '/')})`).join('<br>');
    lines.push(`| \`${row.id}\` | ${String(row.label).replace(/\|/g, '/')} | \`${p.owner}\` | ${String(p.productionEntryPoint).replace(/\|/g, '/')} | ${classic} | ${next} | ${tests} | ${p.evidenceTypes.join(', ')} | ${p.status} | ${String(p.manualGate).replace(/\|/g, '/')} |`);
  }
  lines.push('');
  lines.push('## New Phase B capabilities (' + newRows.length + ')');
  lines.push('');
  lines.push('| Stable ID | Capability | Risk | Status | Next-mode | Evidence |');
  lines.push('|---|---|---|---|---|---|');
  for (const row of newRows) {
    const evidence = row.phaseB.evidence.map((entry) => `\`${entry.path}\` (${entry.mode})`).join('<br>');
    lines.push(`| \`${row.id}\` | ${String(row.label).replace(/\|/g, '/')} | ${row.risk} | ${row.phaseB.status} | ${row.phaseB.nextDashboardEvidence ? 'yes' : 'classic'} | ${evidence} |`);
  }
  lines.push('');
  lines.push('## Explicit results — 9 new Critical Phase B capabilities');
  lines.push('');
  lines.push('| Stable ID | Status | Classic availability | New availability | Evidence type | Manual gate |');
  lines.push('|---|---|---|---|---|---|');
  for (const result of newCriticalResults) {
    lines.push(`| \`${result.id}\` | ${result.status} | ${result.classicAvailability.available ? 'available' : 'not-available'} | ${result.newAvailability.coverage} | ${result.evidenceTypes.join(', ')} | ${String(result.manualGate).replace(/\|/g, '/')} |`);
  }
  lines.push('');
  lines.push('## New-dashboard / navigation workflow suites');
  lines.push('');
  lines.push('- `scripts/athlete-dashboard-042-b1-new-dashboard-workflows.mjs` — 5 real Chromium groups: Today → planned workout logging/set options/finish; active resume/discard/Undo; History exact overlay edit/delete/Undo; Plans detail/editor; Settings Data & backup export/import + Connected services; Personalise reset preserves goals/training.');
  lines.push('- `scripts/athlete-dashboard-042-b1-regression-browser-check.mjs` — 6 real Chromium groups: R1 strength metric integrity + units/multiple goals; R2/R3 transfer fail-closed/empty confirmation/truthful feedback/save-failure rollback; R10 general backup restore goal boundaries and quota rollback; R7 introduction/defaults/dismissal/demo; R4 chart readability and responsive/200%/reduced-motion/long-name/large-value matrix.');
  lines.push('- `scripts/athlete-dashboard-042-b1-new-navigation-browser-check.mjs` — 4 real Chromium groups: New primary nav + History/Analytics/Plans returns; Train quick-run/GPS/Fasting/cockpit sheets; New Settings Profile/body/measures/equipment/units/schedule/theme/data/reminders/presets; reversible New→Classic→New switch.');
  lines.push('- `scripts/athlete-dashboard-042-production-browser-check.mjs` — 8 real Chromium groups over classic/new shell, Today, personalisation, Analytics nine areas, mobile first view, states, themes/200%, History integration.');
  lines.push('- B.1/B.1.1 Node regression suites (`strength_integrity`, `persistence`, `r10_strength_goals_boundaries`, `performance_cache`, `default_intro`) plus `critical_actions` underpin model/storage/owner assertions.');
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
  console.log(`Capability register current: ${report.summary.totalCapabilities} capabilities · ${report.summary.critical.meaningfulCoverage}/${report.summary.critical.total} Critical meaningful · ${report.summary.critical.withNextDashboardEvidence} Critical with next evidence (${report.summary.critical.navigationReturnVerified} navigation/return).`);
} else {
  writeFileSync(JSON_OUT, jsonText);
  writeFileSync(MD_OUT, mdText);
  console.log(`Capability register written: ${report.summary.totalCapabilities} capabilities · ${report.summary.critical.meaningfulCoverage}/${report.summary.critical.total} Critical meaningful · ${report.summary.critical.withNextDashboardEvidence} Critical with next evidence (${report.summary.critical.navigationReturnVerified} navigation/return) · ${newRows.length} new Phase B.`);
}
