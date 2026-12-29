// =============================================================================
// OpenHybrid 0.42 Phase A.3 — representative REAL PRODUCTION workflows
// -----------------------------------------------------------------------------
// The isolated A.3 preview cannot prove production functional preservation on
// its own. This runner executes representative existing production browser
// checks against the unchanged shipped app (the 99-check inventory) and records
// exact results. It never edits production code or data. These are
// representative high-risk workflows, NOT a claim that all 731 capabilities
// were individually regression-tested here.
//
//   node scripts/athlete-dashboard-042-a3-production-workflows.mjs
// =============================================================================
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'docs/design/athlete-dashboard-0.42/phase-a3/production-workflow-results.json');
const ONLY = process.argv.find((arg) => arg.startsWith('--only='))?.slice('--only='.length) || '';

export const PRODUCTION_WORKFLOWS = Object.freeze([
  { id: 'home', domain: 'Home & Today', script: 'scripts/home-today-browser-check.mjs', label: 'Home Today cards, readiness, indicators and layout controls', representativeCapabilities: ['dest:home', 'intent:open-customize', 'intent:switch-tab', 'intent:tile-nav'] },
  { id: 'workout-logging', domain: 'Workout logging', script: 'scripts/logger-release-browser-check.mjs', label: 'Active strength logger, set rows, warm-ups/drop sets, volume explanation/finish review', representativeCapabilities: ['dest:train', 'dest:train/cockpit', 'intent:append-set', 'intent:append-warmup-set', 'intent:append-drop-set', 'intent:open-set-sheet', 'intent:open-finish-modal', 'intent:ob-finish'] },
  { id: 'plan-activation', domain: 'Plans & activation', script: 'scripts/plans-active-banner-browser-check.mjs', label: 'Plan activation, active plan banner and plan calendar entry', representativeCapabilities: ['dest:plans', 'dest:plans/home', 'dest:plans/calendar', 'intent:make-active-program', 'intent:edit-active-program'] },
  { id: 'edits', domain: 'History edits', script: 'scripts/edit-saved-browser-check.mjs', label: 'Saved workout/activity edit, recalculation, delete with Undo and restore', representativeCapabilities: ['dest:history/detail', 'dest:history/edit', 'intent:save-edit-saved', 'intent:delete-activity', 'intent:undo-activity-delete', 'intent:change-activity-type'] },
  { id: 'history', domain: 'History & records', script: 'scripts/history-browser-check.mjs', label: 'Exact-record History surfaces, activity detail and calendar/day navigation', representativeCapabilities: ['dest:history/activities', 'dest:history/day', 'intent:open-activities', 'intent:open-activity-detail'] },
  { id: 'recovery', domain: 'Recovery & readiness', script: 'scripts/recovery-metric-browser-check.mjs', label: 'Recovery metric detail, baselines, confidence/freshness and missing states', representativeCapabilities: ['dest:progress/recovery', 'dest:progress/recovery-metric', 'dest:progress/recovery-metrics'] },
  { id: 'imports', domain: 'Import / export & backup', script: 'scripts/import-browser-check.mjs', label: 'Import validation, duplicate review, backup/export/restore paths', representativeCapabilities: ['dest:settings/data.backup', 'intent:import-data', 'intent:import-external-csv', 'intent:import-fit-files', 'intent:export-data'] },
  { id: 'maps', domain: 'Maps & routes', script: 'scripts/map-route-browser-check.mjs', label: 'Route map display, controls, privacy/tile consent and offline map boundaries', representativeCapabilities: ['dest:progress/running', 'dest:sheet/quick-run', 'intent:route-map-expand', 'intent:route-map-reset', 'intent:set-map-mode', 'intent:set-map-consent', 'intent:enable-map-tiles'] },
  { id: 'health-providers', domain: 'Health providers', script: 'scripts/connected-services-browser-check.mjs', label: 'Garmin Connect / Health Connect connection surfaces, source precedence and sync controls', representativeCapabilities: ['dest:settings/connections.integrations', 'dest:settings/connections.garmin', 'dest:settings/connections.health-connect', 'intent:garmin-connect', 'intent:garmin-sync-now', 'intent:hc-toggle-connect', 'intent:hc-sync-now'] },
  { id: 'settings', domain: 'Settings & appearance', script: 'scripts/settings-nav-browser-check.mjs', label: 'Settings navigation, theme/units/modules lookups and preserved settings destinations', representativeCapabilities: ['dest:settings', 'intent:open-settings', 'intent:set-theme', 'intent:set-unit', 'intent:set-week-start', 'intent:reset-customize'] },
]);

const WORKFLOW_TIMEOUT_MS = Number(process.env.A3_WORKFLOW_TIMEOUT_MS) || 600000;
const CONCURRENCY = Math.max(1, Math.min(4, Number(process.env.A3_WORKFLOW_CONCURRENCY) || 3));

function runOne(workflow) {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(process.execPath, [workflow.script], { cwd: ROOT, env: { ...process.env, CI: process.env.CI || '', OPENHYBRID_BROWSER_REQUIRED: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = ''; let stderr = ''; let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGTERM'); }, WORKFLOW_TIMEOUT_MS);
    child.stdout.on('data', (chunk) => { stdout += chunk.toString(); });
    child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      const durationMs = Date.now() - started;
      const tail = (value) => value.trim().split('\n').slice(-8).join('\n');
      resolve({
        id: workflow.id, domain: workflow.domain, label: workflow.label, script: workflow.script, representativeCapabilities: workflow.representativeCapabilities,
        status: code === 0 && !timedOut ? 'pass' : 'fail', exitCode: code, signal: signal || null, timedOut, durationMs,
        stdoutTail: tail(stdout), stderrTail: tail(stderr),
      });
    });
    child.on('error', (error) => { clearTimeout(timer); resolve({ id: workflow.id, domain: workflow.domain, label: workflow.label, script: workflow.script, representativeCapabilities: workflow.representativeCapabilities, status: 'fail', exitCode: null, signal: null, timedOut, durationMs: Date.now() - started, stdoutTail: '', stderrTail: String(error && error.message || error) }); });
  });
}

async function main() {
  const selected = ONLY ? PRODUCTION_WORKFLOWS.filter((entry) => entry.id === ONLY) : PRODUCTION_WORKFLOWS;
  if (!selected.length) throw new Error(`Unknown --only workflow: ${ONLY}`);
  const results = [];
  let cursor = 0;
  const worker = async () => {
    while (cursor < selected.length) {
      const workflow = selected[cursor];
      cursor += 1;
      process.stdout.write(`RUN ${workflow.id} (${workflow.script}) ...\n`);
      const result = await runOne(workflow);
      results.push(result);
      console.log(`${workflow.id}: ${result.status.toUpperCase()} ${Math.round(result.durationMs / 1000)}s`);
      if (result.status !== 'pass') console.log(`  stdout: ${result.stdoutTail}\n  stderr: ${result.stderrTail}`);
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, selected.length) }, () => worker()));
  const existing = ONLY ? (() => { try { return JSON.parse(readFileSync(OUT, 'utf8')); } catch { return null; } })() : null;
  const merged = existing?.workflows ? [...existing.workflows.filter((entry) => !results.some((row) => row.id === entry.id)), ...results] : results;
  const ordered = PRODUCTION_WORKFLOWS.map((workflow) => merged.find((row) => row.id === workflow.id)).filter(Boolean);
  const report = {
    generatedBy: 'scripts/athlete-dashboard-042-a3-production-workflows.mjs',
    scope: 'Representative existing production browser checks executed against the unchanged shipped app; not a claim of individual regression coverage for all 731 capabilities.',
    productionHead: 'fb284d360e95ec2315301e411365f2b3c72df1e6',
    inventoryFingerprint: 'fnv1a-41c5592d',
    syntheticDataOnly: true,
    summary: { total: ordered.length, passed: ordered.filter((row) => row.status === 'pass').length, failed: ordered.filter((row) => row.status !== 'pass').length },
    workflows: ordered,
  };
  mkdirSync(path.dirname(OUT), { recursive: true });
  writeFileSync(OUT, `${JSON.stringify(report, null, 2)}\n`);
  console.log(`Production representative workflows: ${report.summary.passed}/${report.summary.total} passed. Wrote ${path.relative(ROOT, OUT)}.`);
  if (report.summary.failed > 0 && !ONLY) process.exitCode = 1;
}

main().catch((error) => { console.error(error); process.exit(1); });
