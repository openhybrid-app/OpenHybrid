// @ts-check
// =============================================================================
// OpenHybrid 0.42 Phase A.2 — P0 machine-readable baseline + parity matrix
// -----------------------------------------------------------------------------
// Recomputes the destination registry, action-intent registry, settings
// registry, modules, Progress sections and browser-check inventory from the
// current checkout, then writes a deterministic baseline JSON and readable
// feature-parity matrix. Never edits production code or data.
//
//   node scripts/athlete-dashboard-042-a2-baseline.mjs
//   node scripts/athlete-dashboard-042-a2-baseline.mjs --check
// =============================================================================
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  DESTINATIONS, ACTION_INTENTS, DECLARED_ORPHANS, NAVIGATE, SHEET_ACTIONS, DYNAMIC_NAVIGATE,
  DISMISS_ACTIONS, DESTRUCTIVE_ACTIONS, EXTERNAL_ACTIONS, MUTATE_ACTIONS,
} from '../js/navigation/destinations.js';
import { SETTINGS_REGISTRY, SETTINGS_PAGES, SETTINGS_SUBPAGES } from '../js/settings/registry.js';
import { A2_SCENARIOS } from '../prototype/athlete-dashboard-0.42-a2/fixtures.js';
import { SETTINGS_CATEGORIES } from '../js/settings/categories.js';
import { MODULES } from '../js/modules.js';
import { PROGRESS_SECTIONS } from '../js/analytics/progress-sections.js';
import {
  BROWSER_CHECK_INVENTORY, browserInventoryFingerprint,
} from './lib/browser-check-inventory.mjs';
import { computeRequiredAssets } from './gen-precache.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, 'docs/design/athlete-dashboard-0.42/phase-a2');
const JSON_OUT = path.join(OUT_DIR, 'baseline.json');
const MD_OUT = path.join(OUT_DIR, 'feature-parity-matrix.md');
const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

function productionGuard() {
  const assets = computeRequiredAssets().filter((asset) => asset !== './').sort();
  const digest = createHash('sha256');
  for (const asset of assets) {
    digest.update(asset); digest.update('\0');
    digest.update(readFileSync(path.join(ROOT, asset))); digest.update('\0');
  }
  return {
    shippedAssetCount: assets.length,
    shippedAssetAggregateSha256: digest.digest('hex'),
    packageVersion: pkg.version,
    androidVersionCode: pkg.androidVersionCode,
    note: 'Any change to a shipped/precached production asset, package version or versionCode changes this guard; compare against the preserved Phase A.2/A.3 evidence. Phase B production integration is documented separately under docs/design/athlete-dashboard-0.42/phase-b/.',
  };
}

const sortedCounts = (values) => Object.fromEntries(
  [...values.reduce((map, value) => map.set(value, (map.get(value) || 0) + 1), new Map()).entries()]
    .sort(([a], [b]) => String(a).localeCompare(String(b))),
);

function destinationPath(destination) {
  const open = destination.open;
  if (!open) return destination.parent ? `parent:${destination.parent}` : `screen:${destination.id}`;
  if (open.kind === 'tab') return `tab:${open.target}`;
  if (open.kind === 'hash') return open.value || `#${destination.id}`;
  if (open.kind === 'sheet') return `sheet:${open.selector || destination.id}`;
  return `${open.kind}:${open.target || open.value || destination.id}`;
}

// Preview representation is deliberately explicit and read-only. Production
// destination IDs, deep links and routes themselves are never changed.
const PREVIEW_AREA = Object.freeze({
  'progress': 'overview', 'progress/hub': 'overview', 'progress/strength': 'strength',
  'progress/strength_pr': 'strength', 'progress/strength-metric': 'strength', 'progress/strength-volume': 'strength',
  'progress/exercise': 'strength', 'progress/muscle': 'strength', 'progress/muscle-load': 'strength',
  'progress/set-effort': 'strength', 'progress/bodyweight': 'body', 'progress/measures': 'body',
  'progress/recovery': 'recovery', 'progress/recovery-metric': 'recovery', 'progress/recovery-performance': 'recovery',
  'progress/recovery-metrics': 'recovery', 'progress/recovery-score': 'recovery',
  'progress/training-load': 'load', 'progress/load-focus': 'load', 'progress/stress-balance': 'load',
  'progress/training-status': 'load', 'progress/running': 'running', 'progress/running-metric': 'running',
  'progress/run-performance': 'running', 'progress/projections': 'running', 'progress/hybrid-score': 'running',
  'progress/weekly-review': 'consistency', 'progress/monthly-report': 'consistency', 'progress/year-review': 'consistency',
  'progress/progress': 'consistency', 'progress/streak': 'consistency', 'progress/goal-progress': 'consistency',
  'progress/weekly-summary': 'consistency', 'progress/fasting': null,
});
function previewPathForDestination(destination) {
  const id = destination.id;
  if (id === 'home') return 'preview: screen=today';
  if (id === 'train' || id.startsWith('train/')) return 'preview: preserved Train surface sheet (read-only simulated entry from Today)';
  if (id === 'plans' || id.startsWith('plans/')) return 'preview: preserved Plans surface sheet (read-only simulated entry)';
  if (id === 'settings' || id.startsWith('settings/')) return 'preview: preserved Settings surface sheet from Today gear; appearance preview is in-memory';
  if (id === 'history/activities') return 'preview: screen=history';
  if (id === 'history/day' || id === 'history/detail') return 'preview: History day/activity sheet';
  if (Object.prototype.hasOwnProperty.call(PREVIEW_AREA, id)) {
    const area = PREVIEW_AREA[id];
    return area ? `preview: screen=analytics&area=${area}` : 'preview: module-gated notice (no data deleted)';
  }
  if (id === 'sheet/customize') return 'preview: Personalise sheet (appearance, nav, Today styles, indicators/cards)';
  if (id === 'sheet/progress-compare') return 'preview: Analytics custom date range + equal-length previous comparison';
  if (id === 'sheet/workout-settings' || id === 'sheet/today-summary') return 'preview: Train/resume read-only sheet';
  if (id === 'sheet/return-break') return 'preview: Today reduced-training state briefing';
  if (/^sheet\//.test(id)) return `preview: not recreated (production ${id} preserved; read-only preview never edits/writes)`;
  return 'preview: not recreated (production destination preserved unchanged)';
}
function destinationPrereqs(destination) {
  const prereqs = ['app-boot'];
  if (destination.module) prereqs.push(`module:${destination.module}=on`);
  if (destination.parent) prereqs.push(`parent:${destination.parent}`);
  if (destination.status && destination.status !== 'live') prereqs.push(`registry-status:${destination.status}`);
  return prereqs;
}
const PREVIEW_BROWSER_EVIDENCE = [
  'scripts/athlete-dashboard-042-a2-browser-check.mjs',
  'scripts/athlete-dashboard-042-a3-browser-check.mjs',
  'tests/athlete_dashboard_a2_analytics.test.js',
  'tests/athlete_dashboard_a3_corrections.test.js',
  'tests/athlete_dashboard_a3_persistence_contract.test.js',
  'tests/athlete_dashboard_a3_baseline_and_plan.test.js',
  'tests/athlete_dashboard_a2_baseline.test.js',
];


// Action owners are resolved from the real production source graph: scan JS
// modules for literal action ids, then map the owning module to its registered
// visible destination/path. Registry-only or dynamically composed ids fall back
// to explicit module/route rules rather than generic placeholders.
function listJsModules(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'vendor') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) listJsModules(full, out);
    else if (entry.name.endsWith('.js') && entry.name !== 'destinations.js') { const rel = path.relative(ROOT, full).split(path.sep).join('/'); if (rel !== 'js/app.js' && !rel.startsWith('js/demo/')) out.push(rel); }
  }
  return out;
}
function buildActionOwnerIndex() {
  const actions = new Set(Object.keys(ACTION_INTENTS));
  const counts = new Map();
  const modules = listJsModules(path.join(ROOT, 'js')).filter((rel) => rel !== 'js/navigation/destinations.js');
  for (const rel of modules) {
    let text = '';
    try { text = readFileSync(path.join(ROOT, rel), 'utf8'); } catch { continue; }
    const local = new Map();
    for (const match of text.matchAll(/[a-z][a-z0-9]*(?:-[a-z0-9]+)+/g)) {
      const token = match[0];
      if (actions.has(token)) local.set(token, (local.get(token) || 0) + 1);
    }
    for (const [token, count] of local) counts.set(token, [...(counts.get(token) || []), { rel, count }]);
  }
  const out = new Map();
  for (const [action, hits] of counts) {
    hits.sort((a, b) => b.count - a.count || a.rel.localeCompare(b.rel));
    out.set(action, hits[0].rel);
  }
  return out;
}
const SOURCE_ACTION_OWNERS = buildActionOwnerIndex();
const DESTINATION_BY_OWNER = (() => {
  const rank = { tab: 0, screen: 1, face: 2, sheet: 3 };
  const map = new Map();
  for (const dest of [...DESTINATIONS].sort((a, b) => (rank[a.kind] ?? 9) - (rank[b.kind] ?? 9) || (a.status || 'live').localeCompare(b.status || 'live') || a.id.localeCompare(b.id))) {
    if (!map.has(dest.owner)) map.set(dest.owner, dest);
  }
  return map;
})();
const FALLBACK_ACTION_ROUTES = [
  [/^(b-|builder|duplicate-program$|delete-program$|edit-active-program$|make-active-program$|make-active-from-detail$|customize-program$|restore-program$|resume-program-activation$|submit-program-rating$|rating-star$|compare-pick$|compare-reset$|open-plan-paste$|program-text-|copy-program-text$|plans-tab$|plans-|add-routine-to-program$|browse-|clear-browse-|confirm-week-advance$|cancel-week-advance$|select-program-workout$|copy-past-workout$)/, { owner: 'js/program_builder.js', path: '/plans/editor', destination: 'plans/editor' }],
  [/^(plans-calendar-|detail-week-|week-step|toggle-plan-day$|set-day$|home-week-)/, { owner: 'js/programs/plan-calendar.js', path: '/plans/calendar', destination: 'plans/calendar' }],
  [/^gps-/, { owner: 'js/gps-tracker.js', path: '/train', destination: 'train' }],
  [/^(map-|route-map-|set-map-|enable-map-tiles$)/, { owner: 'js/map/route-map.js', path: '/history/detail map', destination: 'history/detail' }],
  [/^(garmin-|unlink-garmin-|detach-recording$|set-health-source-priority$)/, { owner: 'js/health/garmin-bridge.js', path: '/settings/connections.garmin', destination: 'settings/connections.garmin' }],
  [/^hc-/, { owner: 'js/health/health-bridge.js', path: '/settings/connections.health-connect', destination: 'settings/connections.health-connect' }],
  [/^(fast-|set-fasting-default$)/, { owner: 'js/fasting.js', path: '/progress/fasting', destination: 'progress/fasting' }],
  [/^(set-sheet-|append-|remove-set$|cycle-set-|cycle-load$|pick-effort$|clear-effort$|toggle-set-failure$|toggle-side-check$|log-all-target$|use-previous-values$|swap-|rest-adjust$|rest-pause$|rest-preset$|reset-rest-override$|reset-rest-overrides$|clear-set-rest$|start-timer$)/, { owner: 'js/workout/set-sheet.js', path: 'sheet/set-sheet', destination: null }],
  [/^(save-edit-saved$|edit-recording-details$|rename-activity$|change-activity-type$|delete-activity$|undo-activity-delete$|rename-active-workout$|discard-finish-workout$|clear-activity-date$|save$|link-superset$|unlink-superset$|remove-from-superset$|expand-band$|expand-run$|open-conditioning-timer$|open-manual-activity-log$|save-run-log$|save-session-context$)/, { owner: 'js/workout/edit-saved.js', path: 'sheet/edit-saved', destination: 'sheet/edit-saved' }],
  [/^(ex-lib-|el-)/, { owner: 'js/exercises/view-library.js', path: '/train/library', destination: 'train/library' }],
  [/^(bw-|save-bw|edit-bw|delete-bw|set-weight-goal|set-pr-goal)/, { owner: 'js/analytics/views/view-bodyweight.js', path: '/progress/bodyweight', destination: 'progress/bodyweight' }],
  [/^(ms-|measures-|measurement-|measure-|edit-ms|delete-ms|save-measurements)/, { owner: 'js/analytics/views/view-measures.js', path: '/progress/measures', destination: 'progress/measures' }],
  [/^(photo|pick-avatar$)/, { owner: 'js/photos/library.js', path: '/settings/profile photo', destination: null }],
  [/^share-/, { owner: 'js/share/workout-share.js', path: 'sheet/share', destination: null }],
  [/^(export-|import-|auto-backup|remote-backup|download-import-backup|download-connected-diagnostics|ob-import-backup$|restore-import-backup$|open-training-context-sheet$|export-training-context$)/, { owner: 'js/portability/export-service.js', path: '/settings/data.backup', destination: 'settings/data.backup' }],
  [/^(request-|ob-notif)/, { owner: 'js/notifications.js', path: '/settings/training.reminders', destination: 'settings/training.reminders' }],
  [/^ob-/, { owner: 'js/onboarding.js', path: '/onboarding', destination: null }],
  [/^sex-gate-/, { owner: 'js/profile/sex-gate.js', path: '/settings/profile', destination: 'profile' }],
  [/^(set-theme$|set-palette$|set-reduced-motion$|reset-customize$|customize-reveal-section$|move-customize$|toggle-today-card$|restore-experience-layout$)/, { owner: 'js/studio3/appearance-page.js', path: '/settings/appearance', destination: 'settings/appearance' }],
  [/^(set-|reset-settings-page$|toggle-today-card$)/, { owner: 'js/settings/render.js', path: '/settings', destination: 'settings' }],
  [/^(equipment-profile-|equipment-plates-reset$|save-machine-stack$|remove-machine-stack$)/, { owner: 'js/equipment-profiles.js', path: '/settings/once.equipment', destination: 'settings/once.equipment' }],
  [/^(coach-ask$|story-metric$|copy-brief$|copy-prompt$|export-example$|export-schema$|copy-example$|copy-schema$)/, { owner: 'js/home/hybrid-dashboard.js', path: '/home', destination: 'home' }],
  [/^(switch-tab$|tile-nav$)/, { owner: 'js/app.js', path: '/primary tabs', destination: null }],
  [/^(routine|choose-routine|open-routine|close-routine|create-routine|duplicate-routine|favourite-routine|delete-routine|edit-routine|move-routine|rename-routine|add-routine|save-as-routine|save-day-as-routine)/, { owner: 'js/routines/model.js', path: 'sheet/routine-folder', destination: 'sheet/routine-folder' }],
  [/^(open-program-workout-picker$|close-program-workout-picker$|show-program-workouts$|show-copy-workouts$)/, { owner: 'js/workout/program-session-picker.js', path: 'sheet/program-workout-picker', destination: 'sheet/program-workout-picker' }],
  [/^(open-action-menu$|close-action-menu$)/, { owner: 'js/ui/action-menu.js', path: 'sheet/action-menu', destination: 'sheet/action-menu' }],
  [/^(open-quick-start$|close-quick-start$|qs-retry$)/, { owner: 'js/train/train-landing.js', path: 'sheet/quick-start', destination: 'sheet/quick-start' }],
  [/^(open-workout-settings$|close-workout-settings$)/, { owner: 'js/workout.js', path: 'sheet/workout-settings', destination: 'sheet/workout-settings' }],
  [/^(open-today-summary$|close-today-summary$|close-today-summary-nav$)/, { owner: 'js/home/session-summary.js', path: 'sheet/today-summary', destination: 'sheet/today-summary' }],
  [/^(open-reset-modal$|close-reset-modal$|reset-settings-page$|reset-customize$)/, { owner: 'js/settings/render.js', path: 'sheet/reset', destination: 'sheet/reset' }],
  [/^(rate-program$|rating-star$|submit-program-rating$|close-rating-modal$)/, { owner: 'js/programs/detail.js', path: 'sheet/rating', destination: 'sheet/rating' }],
  [/^(close-compare$|compare-pick$|compare-reset$)/, { owner: 'js/programs/compare-ui.js', path: 'sheet/compare', destination: 'sheet/compare' }],
  [/^(cancel-quick-activity$|close-run-logger$|save-run-log$)/, { owner: 'js/run-logger.js', path: 'sheet/run-logger', destination: 'sheet/run-logger' }],
  [/^(close-session-recap$)/, { owner: 'js/session-recap.js', path: 'sheet/session-recap', destination: 'sheet/session-recap' }],
  [/^(close-bw-sheet$|save-bw-sheet$|save-bw-goal$|bw-step$|bw-use-last$)/, { owner: 'js/bodyweight-sheet.js', path: '/progress/bodyweight', destination: 'progress/bodyweight' }],
  [/^(close-measurements-sheet$|save-measurements-sheet$)/, { owner: 'js/measurements-sheet.js', path: 'sheet/measurements', destination: 'sheet/measurements' }],
  [/^(close-pr-goal-modal$|confirm-pr-goal$|set-pr-goal$)/, { owner: 'js/analytics/views/view-strength.js', path: '/progress/strength', destination: 'progress/strength' }],
  [/^(execute-reset$|reset-all-data$)/, { owner: 'js/state.js', path: 'sheet/reset', destination: 'sheet/reset' }],
  [/^(garmin-disconnect$|garmin-delete-health-data$|hc-delete-data$|hc-toggle-connect$|garmin-connect$|hc-sync-now$|garmin-sync-now$|garmin-import-history$)/, { owner: 'js/health/garmin-bridge.js', path: '/settings/connections.integrations', destination: 'settings/connections.integrations' }],
  [/^(auto-backup-disable$|auto-backup-folder$|auto-backup-now$|remote-backup-now$|remote-backup-retry$|remote-backup-disconnect$)/, { owner: 'js/portability/auto-backup.js', path: '/settings/data.backup', destination: 'settings/data.backup' }],
  [/^(export-data$|export-compact-data$|export-training-context$|export-bodyweight-csv$|export-measurements-csv$|export-csv$|export-photos$|export-program-json$|export-routine-json$)/, { owner: 'js/portability/export-service.js', path: '/settings/data.backup', destination: 'settings/data.backup' }],
  [/^(import-data$|import-external-csv$|import-fit-files$|import-photos$|import-plan-json$|import-routine-json$|ob-import-backup$|restore-import-backup$|download-import-backup$)/, { owner: 'js/portability/import-fit.js', path: '/settings/data.backup', destination: 'settings/data.backup' }],
  [/^(request-notifications$|request-rest-alert-permissions$|ob-notif-enable$|ob-notif-skip$)/, { owner: 'js/notifications.js', path: '/settings/training.reminders', destination: 'settings/training.reminders' }],
  [/^(pick-avatar$)/, { owner: 'js/athlete-profile.js', path: '/settings/profile', destination: 'settings/athlete' }],
  [/^(download-connected-diagnostics$)/, { owner: 'js/health/connected-diagnostics.js', path: 'sheet/connected-diagnostics', destination: 'settings/connections.diagnostics' }],
  [/^(back-to-settings$|ob-back$|ob-back-recovery$|ob-next$|ob-quick-start$)/, { owner: 'js/onboarding.js', path: '/onboarding', destination: null }],
];
function fallbackRoute(action) {
  for (const [pattern, route] of FALLBACK_ACTION_ROUTES) if (pattern.test(action)) return route;
  return null;
}
function routeForAction(action, intentValue) {
  const targetId = NAVIGATE[action] || SHEET_ACTIONS[action] || null;
  if (targetId) {
    const target = DESTINATIONS.find((dest) => dest.id === targetId) || null;
    if (target) {
      let owner = target.owner;
      if (owner === 'js/app.js') {
        const sourceOwner = SOURCE_ACTION_OWNERS.get(action) || null;
        const fallback = fallbackRoute(action);
        if (sourceOwner && sourceOwner !== 'js/app.js') owner = sourceOwner;
        else if (fallback?.owner && fallback.owner !== 'js/app.js') owner = fallback.owner;
      }
      return {
        owner,
        currentPath: destinationPath(target),
        destination: target.id,
        entry: `${target.label} surface control → ${action}`,
        returnPath: target.parent ? `parent:${target.parent}` : 'root tab / native Back',
      };
    }
  }
  if (Object.prototype.hasOwnProperty.call(DYNAMIC_NAVIGATE, action)) {
    const route = action === 'open-analytics'
      ? { owner: 'js/analytics.js', path: '/progress/hub', destination: 'progress/hub' }
      : action === 'open-settings-page' || action === 'open-settings-category'
        ? { owner: 'js/settings/render.js', path: '/settings', destination: 'settings' }
        : { owner: 'js/app.js', path: '/', destination: null };
    return { owner: route.owner, currentPath: route.path, destination: route.destination, entry: `Primary navigation control → ${action}`, returnPath: route.destination ? 'native Back / root tab' : 'root tab / native Back' };
  }
  const fallback = fallbackRoute(action);
  if (fallback) {
    const dest = fallback.destination ? DESTINATIONS.find((entry) => entry.id === fallback.destination) : null;
    return {
      owner: fallback.owner,
      currentPath: dest ? destinationPath(dest) : fallback.path,
      destination: fallback.destination,
      entry: dest ? `${dest.label} (${dest.id}) control → ${action}` : `${fallback.owner} control → ${action}`,
      returnPath: dest?.parent ? `parent:${dest.parent}` : 'same surface / native Back',
    };
  }
  const sourceOwner = SOURCE_ACTION_OWNERS.get(action) || null;
  if (sourceOwner) {
    const dest = DESTINATION_BY_OWNER.get(sourceOwner) || null;
    return {
      owner: sourceOwner,
      currentPath: dest ? destinationPath(dest) : `${sourceOwner} (surface)`,
      destination: dest?.id || null,
      entry: dest ? `${dest.label} (${dest.id}) control → ${action}` : `${sourceOwner} control → ${action}`,
      returnPath: dest?.parent ? `parent:${dest.parent}` : 'same surface / native Back',
    };
  }
  return { owner: 'js/app.js', currentPath: '/', destination: null, entry: `Global shell control → ${action}`, returnPath: 'same surface / native Back' };
}
function productionReturnForAction(category, route) {
  if (category === 'navigate') return route.returnPath || 'native Back / parent destination';
  if (category === 'sheet' || category === 'dismiss') return 'close sheet / native Back restores triggering control + scroll';
  if (category === 'destructive') return 'confirmation then Undo/toast or parent destination';
  if (category === 'external') return 'OS picker/share completes then returns to owning surface';
  return 'stays on owning surface with inline feedback/Undo where applicable';
}

const destinationCapabilities = DESTINATIONS.map((destination) => {
  const represented = !previewPathForDestination(destination).startsWith('preview: not recreated');
  return {
    id: `dest:${destination.id}`,
    type: `destination:${destination.kind}`,
    label: destination.label,
    currentPath: destinationPath(destination),
    prerequisites: destinationPrereqs(destination),
    newPath: represented ? previewPathForDestination(destination) : `production destination ${destination.id} (${destination.kind}) preserved unchanged — not recreated in the read-only preview`,
    proposedProductionDestination: destination.id,
    owner: destination.owner,
    reads: destination.module ? [`owner:${destination.owner}`, `appState`, `module:${destination.module}`] : [`owner:${destination.owner}`, 'appState'],
    writes: `Production owner ${destination.owner} only — preview is read-only and never writes`,
    entry: destination.root ? `primary navigation / deep link → ${destination.id}` : `parent:${destination.parent || 'root'} control → ${destination.id}`,
    return: destination.parent ? `parent:${destination.parent}` : 'root tab / native Back',
    evidence: represented
      ? ['P0 registry inventory', ...PREVIEW_BROWSER_EVIDENCE]
      : ['P0 registry inventory', 'Phase A.1 navigation preservation audit (docs/design/athlete-dashboard-0.42/phase-a/07-navigation-preservation.md)'],
    status: represented ? 'preview-represented-readonly' : 'production-preserved',
    coverage: represented ? 'simulated-preview' : 'inventory-only',
    productionStatus: destination.status || 'live',
    declaredOrphan: DECLARED_ORPHANS.includes(destination.id),
    verification: represented ? 'preview-journey-covered-readonly' : 'inventory-only-production-untouched',
  };
});

function intentCategory(intentValue) {
  if (intentValue.startsWith('navigate:')) return 'navigate';
  if (intentValue.startsWith('sheet:')) return 'sheet';
  if (intentValue === 'dismiss') return 'dismiss';
  if (intentValue === 'destructive') return 'destructive';
  if (intentValue === 'external') return 'external';
  if (intentValue === 'mutate') return 'mutate';
  return 'other';
}
const PREVIEW_ACTION_PATTERNS = [
  [/^(open-settings|open-settings-result|open-settings-profile|open-profile|back-to-settings)$/, 'preview: Settings surface sheet (read-only)'],
  [/^open-activities|^open-activity-detail|^history-day-full|^open-day|^home-open-day-activity/, 'preview: History list/day/activity sheet'],
  [/^start-today-workout$|^open-train-cockpit$|^ob-finish$|^qs-workout$|^start-empty-workout$|^start-routine$/, 'preview: Train/resume read-only sheet (never starts or writes a session)'],
  [/^open-fasting-analytics$/, 'preview: module-gated notice (preview never fabricates fasting data)'],
  [/^switch-tab$|^tile-nav$/, 'preview: five-item or four-tab + prominent History navigation proposals; internal IDs/deep links preserved'],
  [/^open-analytics$/, 'preview: screen=analytics with nine working areas and range context'],
  [/^open-settings-page$|^open-settings-category$/, 'preview: Settings surface sheet / appearance sheet'],
];
function previewPathForAction(action, intentValue) {
  if (action === 'open-customize') return 'preview: Personalise sheet (appearance, nav, Today style/artwork, indicators, cards)';
  if (action === 'open-records') return 'preview: screen=analytics&area=strength (records & goals tables)';
  if (action === 'open-progress-compare') return 'preview: Analytics custom dates + equal-length previous comparison';
  if (action === 'open-all-values') return 'preview: chart All values sheet and table';
  if (action === 'open-lighter-week' || action === 'open-return-sheet' || action === 'open-volume-recovery') return 'preview: Today reduced-training state (return context) + read-only sheets';
  if (action === 'open-licenses') return 'preview: preserved About/Settings surface sheet (licence/notice owners unchanged)';
  if (action === 'open-move-day' || action === 'open-schedule-sheet') return 'preview: History planned vs recorded day sheet (read-only; no move is written)';
  for (const [pattern, mapped] of PREVIEW_ACTION_PATTERNS) if (pattern.test(action)) return mapped;
  if (intentValue.startsWith('navigate:')) return 'preview: not individually recreated (production navigation intent preserved)';
  if (intentValue.startsWith('sheet:')) return 'preview: not individually recreated (production sheet intent preserved)';
  return 'preview: not recreated (production control/mutation preserved; preview is read-only)';
}
const actionCapabilities = Object.entries(ACTION_INTENTS).map(([action, intentValueRaw]) => {
  const intentValue = String(intentValueRaw);
  const category = intentCategory(intentValue);
  const preview = previewPathForAction(action, intentValue);
  const represented = !preview.startsWith('preview: not ');
  const route = routeForAction(action, intentValue);
  const target = route.destination || (intentValue.includes(':') && category === 'navigate' ? intentValue.split(':')[1] : null);
  return {
    id: `intent:${action}`,
    type: 'action-intent',
    label: action,
    intent: category,
    declaredIntent: intentValue,
    targetDestination: target && target !== 'dynamic' ? target : null,
    currentPath: route.currentPath,
    prerequisites: ['app-boot', `surface:${route.destination || route.owner}`],
    newPath: represented ? preview : `production control preserved in ${route.owner}${route.destination ? ` (${route.destination})` : ''} — not recreated in the read-only preview`,
    owner: route.owner,
    reads: `state and selectors owned by ${route.owner}`,
    writes: category === 'mutate' || category === 'destructive'
      ? `Production control in ${route.owner} may mutate appState through its owner; never triggered by preview`
      : 'None (navigation/sheet/dismiss/external control only; preview mapping is read-only)',
    entry: route.entry,
    return: productionReturnForAction(category, route),
    evidence: represented ? ['P0 intent inventory', 'source-owner resolution', 'preview simulated read-only mapping'] : ['P0 intent inventory', 'source-owner resolution'],
    status: represented ? 'preview-simulated-readonly' : 'production-preserved',
    coverage: represented ? 'simulated-preview' : 'inventory-only',
    verification: represented ? 'inventory-mapped; production control untouched' : 'inventory-only-production-untouched',
  };
});

const previewControls = [
  ['preview:nav-five', 'Navigation proposal · five items (preferred review candidate)', 'Preferred review candidate: Home, Train, History, Analytics, Plans. Preserves internal IDs via preview route mapping and legacy aliases; no production navigation change until approval.', 'data-nav-option=five', 'none', 'Home/Train/History/Analytics/Plans', 'aria-current on active item', 'browser-check: nav proposals'],
  ['preview:nav-four', 'Navigation proposal · four tabs + prominent History (comparison alternative)', 'Comparison alternative: four primary tabs Home/Train/Analytics/Plans (Analytics as Progress label, internal Progress ID/deep links preserved) plus prominent History button and Settings gear.', 'data-nav-option=four', 'none', 'Home, Train, Analytics (Progress ID), Plans; History button; gear', 'aria-current on active item', 'browser-check: nav proposals'],
  ['preview:today-brief', 'Today · compact Training Brief + Why sheet', 'Compact actionable brief (scheduled/completed/changed/why, programme target/next session); detailed provenance stays in Why sheet with technical details expandable.', 'screen=today .ad-brief', 'app boot; synthetic fixture', 'Today brief / Why this brief button', 'Back closes sheet, restores scroll + focus', 'browser-check: Today brief'],
  ['preview:today-styles', 'Today style switch · Performance / Athletic / Overview', 'Three owner-approved compositions; Performance uses contextual compact workout illustration, Athletic bold alternative, Overview text-led data-first without hero art.', 'todayStyle=performance|athletic|overview', 'none', 'Personalise sheet or workbench', 'mode persists in preview URL; mobile Back is browser navigation', 'browser-check: Today styles'],
  ['preview:today-artwork', 'Today activity artwork on/off', 'Original contextual vector artwork per activity (barbell, running, cycling, conditioning, motorsport, recovery); optional without hiding the decision.', 'art=on|off', 'none', 'Personalise sheet or workbench', 'scroll/focus restored', 'browser-check: artwork off'],
  ['preview:active-resume', 'Active workout resume entry', 'Active resume offered first; read-only Train sheet explains existing logger lifecycle and workout return.', 'scenario=active', 'fixture state active workout', 'Today hero Resume workout / brief quick action', 'Back returns to Today scroll/date state', 'browser-check: active/resume'],
  ['preview:notification-entry', 'Notification entry flow', 'Local notification context opens Today decision; no permission request, network or storage.', 'data-action=notification-entry', 'Today loaded', 'Training Brief / hero button', 'Back returns to Today', 'browser-check: notification entry'],
  ['preview:readiness-provenance', 'Readiness with Today + 28-day baseline columns & compact freshness', 'Sleep/HRV/resting HR Today vs 28-day baseline columns, score/confidence/compact freshness; detailed last sync/source precedence/missing inputs remain in Readiness sheet.', 'screen=today .ad-panel--readiness', 'fixture signals', 'Readiness panel / Why button', 'Readiness sheet Back closes', 'browser-check: readiness provenance'],
  ['preview:strip-semantics', 'Last 7 days strip semantics', 'Rolling completed days excluding today; planned, missed, rest, recorded and completed stay distinct; date-labelled.', 'screen=today .ad-week-strip', 'today fixture', 'strip day button', 'Day sheet Back restores selected date + scroll', 'browser-check: history/date restoration'],
  ['preview:indicator-config', 'Configurable performance indicators', 'Add, remove, reorder, show/hide indicators; cards/chart follow list; in-memory only, no schema activation.', 'sheet=customise .ad-indicator-row', 'Today loaded', 'Personalise sheet', 'Reopens sheet with focus restored', 'browser-check: indicator customise'],
  ['preview:home-cards', 'Optional Today card visibility/order', 'Uses shipped settings.ui.home order/hidden lists in memory; hiding never deletes data.', 'sheet=customise .ad-customise-list', 'Today loaded', 'Personalise sheet', 'focus restored', 'browser-check: customise'],
  ['preview:history-week', 'History week view · planned vs recorded', 'Week navigation, bars, modality mix, session load, unified history search/filter, planned states distinct from recorded.', 'screen=history', 'app boot', 'Nav History / Today View in History', 'Back/week nav + selected day/scroll restored', 'browser-check: history'],
  ['preview:history-day', 'History day sheet', 'Planned vs recorded facts, sessions, outstanding/missed states, load coverage.', 'screen=history&date=YYYY-MM-DD', 'date in selected week', 'day bar/row', 'Back closes sheet; date and scroll restored', 'browser-check: history/date restoration'],
  ['preview:activity-detail', 'Canonical activity detail sheet', 'Read-only contribution, missing evidence, provenance, motorised distance limitation, duplicate review flag.', 'sheet=activity&sheetId=...', 'canonical session id', 'day sheet / history row', 'Back closes sheet, focus returns', 'browser-check: activity sheet'],
  ['preview:analytics-ranges', 'Analytics ranges · 7D/30D/3M/1Y/All + 4/8/12/26/52 completed weeks', 'Shared range resolution across nine areas, previous/next/latest anchors, custom inclusive dates, partial labelling, equal-length previous window.', 'screen=analytics&range=...&offset=...', 'app boot', 'Analytics range controls', 'Back restores previous range/anchor/scroll', 'browser-check: ranges'],
  ['preview:analytics-custom', 'Custom analytics dates', 'Validated inclusive local dates; invalid/reversed refused; no writes on cancel.', 'sheet=custom-range', 'Analytics open', 'Custom dates button', 'Cancel/Back leaves state unchanged', 'browser-check: custom range'],
  ['preview:analytics-overview', 'Analytics · Overview', 'Time, known/unknown load coverage, sessions, external volume, goals, mix, interactive time chart and comparison.', 'screen=analytics&area=overview', 'app boot', 'area tabs', 'Back restores prior area/range', 'browser-check: nine areas'],
  ['preview:analytics-strength', 'Analytics · Strength + muscle map', 'Estimated 1RM and actual best sets, volume/frequency/goals, canonical block context, front/back licensed muscle map with direct/indirect credits and contributing exercises + accessible table.', 'screen=analytics&area=strength', 'eligible strength history or honest empty', 'area tabs; exercise/muscle selectors', 'Back restores selection/scroll', 'browser-check: strength/muscle map'],
  ['preview:analytics-load', 'Analytics · Load', 'ATL/CTL EWMA overlays, TSB balance view, coverage, baseline context, session contributions; canonical owner verification.', 'screen=analytics&area=load', 'recovery & health modules on', 'area tabs', 'Back restores prior state', 'browser-check: load verification'],
  ['preview:analytics-conditioning', 'Analytics · F45 & Conditioning', 'F45/functional vs other conditioning, duration, sRPE coverage, HR/zone availability, provider load separate, no fabricated sets/distance.', 'screen=analytics&area=conditioning', 'app boot', 'area tabs', 'Back restores state', 'browser-check: nine areas'],
  ['preview:analytics-running', 'Analytics · Running', 'Splits/best efforts/HR/cadence/efficiency, maps preserved in shipped Running owner, walks separate, other sports discoverable with own units.', 'screen=analytics&area=running', 'running module on', 'area tabs', 'Back restores state', 'browser-check: running'],
  ['preview:analytics-recovery', 'Analytics · Recovery', 'Sleep h+m, HRV, resting HR, soreness/mood baselines, coverage, provenance, freshness, missing gaps, aligned descriptive training rows.', 'screen=analytics&area=recovery', 'recovery & health modules on', 'area tabs; metric selector', 'Back restores state', 'browser-check: recovery'],
  ['preview:analytics-body', 'Analytics · Body', 'Weight trends and entered-only waist/tape/body-fat; no inference from weight/photos, gaps not zero.', 'screen=analytics&area=body', 'health module on', 'area tabs', 'Back restores state', 'browser-check: body'],
  ['preview:analytics-motorsport', 'Analytics · Motorsport', 'Motorised duration/sRPE/physiology separate; recorded motorised distance never human-powered; unavailable zones not zero.', 'screen=analytics&area=motorsport', 'app boot', 'area tabs', 'Back restores state', 'browser-check: motorsport'],
  ['preview:analytics-consistency', 'Analytics · Consistency', 'Plan adherence = logged/due eligible planned occurrences; no fixed five-session denominator; missed/skipped/moved distinct; extra activities separate; blocks/deloads.', 'screen=analytics&area=consistency', 'active plan or honest no-plan state', 'area tabs', 'Back restores state', 'browser-check: consistency'],
  ['preview:analytics-charts', 'Interactive accessible charts with genuine previous-period series', 'Solid current vs dashed previous aligned series, legend, click/tap/drag, keyboard slider/point buttons, selected current+previous dates/values/absolute+optional % change readout, selectable supporting metrics, gaps, All values/previous table/disclosure, drilldown; aggregate header with headline metric + interactive chart visible in phone first view.', 'screen=analytics [data-chart-wrap]', 'chart has data or honest empty', 'chart plot, slider, point buttons, drilldown', 'Back closes drilldown; scroll/focus restored', 'browser-check: chart interactivity'],
  ['preview:analytics-disclosure', 'Analytics calculation & disclosure', 'Source owners, calculation, aggregate, freshness, coverage, limitations, missing/unavailable for area and muscle map.', 'screen=analytics .ad-analytics-disclosure', 'any area', 'scroll / details', 'native Back', 'browser-check: disclosure'],
  ['preview:states', 'Fixture states · empty/partial/stale/planning/unrated/active/reduced/disabled/no-plan/rest/missed/golden', 'Read-only synthetic states covering missing, stale, unrated, in-progress, reduced, gated modules, no plan, rest, missed days and the A.3 golden strength reproduction (2,502.5 kg / 60 reps); no fabrication.', 'scenario=...', 'none', 'workbench or preview URL', 'reset preview returns experienced Today', 'browser-check: state matrix'],
  ['preview:settings-preserved', 'Settings gear & preserved surfaces', 'Gear opens Settings sheet with registry counts/categories; Train/Plans sheets enumerate preserved production surfaces; no production settings writes.', 'data-action=open-preserved&surface=settings|train|plans', 'app boot', 'gear / nav', 'Back closes sheet', 'browser-check: preserved surfaces'],
  ['preview:theme-appearance', 'Studio 3 themes, accents, custom colour', 'Dark/Light/AMOLED + 12 accents + custom HEX, in memory only; contrast tokens come from shipped Studio 3 owner.', 'theme=dark|light|black&accent=...', 'none', 'Personalise sheet or workbench', 'Back restores previous theme/scroll', 'browser-check: themes'],
  ['preview:responsive', 'Responsive 320/390/412/768/1440 + 200% text', 'No document horizontal overflow; bottom primary nav on mobile with safe-area clearance; reduced motion respected; 44px targets.', 'viewport + text=200', 'none', 'device/browser zoom', 'native Back', 'browser-check: responsive/overflow + capture gallery'],
].map(([id, label, description, newPath, prerequisites, entry, returnInfo, evidence]) => ({
  id, type: 'preview-control', label, description, currentPath: 'prototype/athlete-dashboard-0.42-a2/ (new isolated preview)',
  prerequisites: String(prerequisites).split('; ').filter(Boolean),
  newPath, owner: 'prototype/athlete-dashboard-0.42-a2/app.js + analytics-model.js + a2-model.js',
  reads: ['preview fixture state (synthetic only)', 'canonical production read-only owners'], writes: 'In-memory preview UI state only — no localStorage/IndexedDB/network/production writes',
  entry, return: returnInfo, evidence: [evidence, ...PREVIEW_BROWSER_EVIDENCE], status: 'preview-only-simulated', coverage: 'simulated-preview', verification: 'browser-and-unit-covered',
}));

const previewFlows = [
  ['flow:today-brief-why-back', 'Today → Training Brief → Why sheet → Back', 'screen=today → sheet=why', 'preview: Today brief', 'Why this brief button', 'Back closes sheet and restores prior URL/scroll/focus'],
  ['flow:history-day-back', 'History day selection → Day sheet → Back', 'screen=history → date=...&sheet=day', 'History day bar/row', 'day button', 'Back restores previous scroll + selected date'],
  ['flow:analytics-chart-drilldown', 'Analytics chart point → Drilldown → Back', 'screen=analytics → chart sheet', 'chart point/readout', 'Open period detail', 'Back closes sheet and restores chart selection/scroll'],
  ['flow:analytics-range-navigation', 'Analytics range → previous/next/latest/custom', 'screen=analytics&range=...&offset=...', 'no previous range before latest', 'range controls', 'Back restores previous range/anchor/scroll'],
  ['flow:notification-entry', 'Notification entry → Today decision → Back', 'notification entry context (simulated local)', 'Today loaded', 'Training Brief notification button', 'Back returns to prior surface/scroll'],
  ['flow:workout-return-resume', 'Active workout → Resume (read-only Train context) → Back', 'scenario=active', 'active workout fixture', 'Resume workout', 'Back returns to Today decision; finish/return contract owned by production logger'],
  ['flow:settings-gear', 'Settings gear → preserved Settings sheet → Back', 'header gear button', 'app boot', 'gear button', 'Back closes sheet, restores focus'],
  ['flow:legacy-deep-links', 'Legacy screen=progress / screen=week aliases', 'preview ?screen=progress|week', 'app boot', 'deep link', 'Maps to Analytics/History without changing production internal IDs'],
].map(([id, label, newPath, prerequisites, entry, returnInfo]) => ({
  id, type: 'preview-flow', label, currentPath: 'prototype/athlete-dashboard-0.42-a2/ (new isolated preview)', prerequisites: String(prerequisites).split('; ').filter(Boolean),
  newPath, owner: 'prototype/athlete-dashboard-0.42-a2/app.js', reads: ['synthetic preview fixture', 'URL query + History state'],
  writes: 'History state URL + in-memory preview state only', entry, return: returnInfo, evidence: PREVIEW_BROWSER_EVIDENCE, status: 'preview-only-simulated', coverage: 'simulated-preview', verification: 'browser-and-unit-covered',
}));

const settingsPages = SETTINGS_PAGES.map((page) => ({ id: page.id, label: page.label || page.id, section: page.section || page.group || null, route: page.route || null }));
const settingsEntries = SETTINGS_REGISTRY.map((entry) => ({ key: entry.key, label: entry.label, page: entry.page, group: entry.group, section: entry.section, type: entry.type }));
const sections = PROGRESS_SECTIONS.map((section) => ({
  id: section.id, label: section.label, parent: section.parent || null, module: section.module || null, defaultVisible: section.defaultVisible !== false,
  children: (section.children || []).map((child) => typeof child === 'string' ? { id: child } : { id: child.id, label: child.label || child.id, module: child.module || null }),
}));

const blockedOrDeferred = [
  {
    id: 'blocked:reference-archive-missing',
    status: 'blocked',
    requirement: 'R0: locate ~/Downloads/OpenHybrid-042-Reference.zip (or owner-supplied location), extract outside repo, serve locally and inspect root index.html/analytics.js/analytics.css/studio.js/studio.css/plate.svg and all nine Analytics sections for visual parity.',
    finding: 'A.3 recheck: OpenHybrid-042-Reference.zip is not present at ~/Downloads/OpenHybrid-042-Reference.zip or other owner-supplied locations searched (Downloads/Desktop/Documents/cloud/temp/worktree); the live preview URL https://openhybrid-studio-42-mx.blackbatch2.chatgpt.site returns HTTP 401 (ChatGPT sign-in).',
    impact: 'Phase A.3 visual parity against the new A.3 reference is UNVERIFIED (blocked). Implementation follows the written A.3 review corrections and preserves the A.1/A.2 preview language; previous/ and original/ historical material was not substituted for the missing root reference. No missing reference asset is fabricated or committed.',
    ownerAction: 'Provide the archive (outside repo is fine) or an accessible reference capture; rerun capture/comparison before treating visual parity as accepted.',
  },
  { id: 'deferred:production-integration', status: 'deferred', requirement: 'No production integration, schema v24 activation, persistence writes, version bump, signing or release in Phase A.3.', finding: 'All A.3 corrections are isolated under prototype/ and docs/design/athlete-dashboard-0.42/phase-a3/; production JS/CSS/HTML/sw.js/schema/package.json are unchanged.' },
  { id: 'deferred:goal-indicator-persistence', status: 'deferred', requirement: 'Additive persistence for actual rep goals and indicator/navigation/today-style preferences requires separate owner approval.', finding: 'A.3 prepared the pure, non-wired contract in prototype/athlete-dashboard-0.42-a2/persistence-contract.js and docs/design/athlete-dashboard-0.42/phase-a3/06-persistence-contract.md; schema remains v24, legacy numeric prGoals/history stay preserved, preferences remain device-local and activation is deferred.' },
  { id: 'deferred:physical-and-live-provider-gates', status: 'out-of-scope-manual-gate', requirement: 'Physical Android device, signed upgrade, live Garmin/Health Connect validation.', finding: 'Out of scope for Phase A.3 preview; synthetic fixtures only. These remain maintainer manual gates.' },
  { id: 'deferred:full-production-browser-suite', status: 'required-before-merge', requirement: 'Production full browser suite / preflight for production changes.', finding: 'Phase A.3 executed 10 representative existing production browser workflows against the unchanged shipped app (docs/design/athlete-dashboard-0.42/phase-a3/production-workflow-results.json); this is representative evidence, not a claim that all 731 capabilities were individually regression-tested. Full 99-check production browser suite/preflight remains required before any production integration.' },
];

export function buildBaseline() {
  const destinationsByKind = sortedCounts(DESTINATIONS.map((d) => d.kind));
  const destinationsByStatus = sortedCounts(DESTINATIONS.map((d) => d.status || 'live'));
  const actionsByIntent = sortedCounts(Object.values(ACTION_INTENTS).map((value) => intentCategory(String(value))));
  const capabilities = [...destinationCapabilities, ...actionCapabilities, ...previewControls, ...previewFlows];
  const statuses = sortedCounts(capabilities.map((entry) => entry.status));
  const verification = sortedCounts(capabilities.map((entry) => entry.verification));
  return {
    schema: 'openhybrid.athlete-dashboard-042-a2.baseline',
    schemaVersion: 1,
    generatedBy: 'scripts/athlete-dashboard-042-a2-baseline.mjs',
    packageVersion: pkg.version,
    sourceCommitNote: 'Recompute from the checkout rather than trusting a stored commit; --check fails on drift.',
    syntheticDataOnly: true,
    readOnlyPreview: true,
    productionGuard: productionGuard(),
    counts: {
      destinations: DESTINATIONS.length,
      destinationsByKind,
      destinationsByStatus,
      declaredOrphans: DECLARED_ORPHANS.length,
      actionIntents: Object.keys(ACTION_INTENTS).length,
      actionsByIntent,
      settingsEntries: SETTINGS_REGISTRY.length,
      settingsPages: SETTINGS_PAGES.length,
      settingsSubpages: SETTINGS_SUBPAGES.length,
      settingsCategories: SETTINGS_CATEGORIES.length,
      modules: MODULES.length,
      progressSections: PROGRESS_SECTIONS.length,
      browserCheckInventory: BROWSER_CHECK_INVENTORY.length,
      browserInventoryFingerprint: browserInventoryFingerprint(),
      capabilities: capabilities.length,
      capabilitiesByStatus: statuses,
      capabilitiesByVerification: verification,
      capabilitiesByCoverage: sortedCounts(capabilities.map((entry) => entry.coverage || (entry.status === 'preview-only-simulated' || entry.status === 'preview-simulated-readonly' || entry.status === 'preview-represented-readonly' ? 'simulated-preview' : 'inventory-only'))),
      previewControls: previewControls.length,
      previewFlows: previewFlows.length,
    },
    registries: {
      destinations: DESTINATIONS.map((d) => ({
        id: d.id, kind: d.kind, label: d.label, owner: d.owner, parent: d.parent || null, module: d.module || null,
        status: d.status || 'live', root: d.root === true, open: d.open || null, declaredOrphan: DECLARED_ORPHANS.includes(d.id),
      })),
      actionIntents: Object.entries(ACTION_INTENTS).map(([action, intent]) => ({ action, intent: String(intent), category: intentCategory(String(intent)) })).sort((a, b) => a.action.localeCompare(b.action)),
      actionSources: {
        navigate: Object.keys(NAVIGATE).sort(), sheets: Object.keys(SHEET_ACTIONS).sort(), dynamicNavigate: Object.keys(DYNAMIC_NAVIGATE).sort(),
        dismiss: [...DISMISS_ACTIONS].sort(), destructive: [...DESTRUCTIVE_ACTIONS].sort(), external: [...EXTERNAL_ACTIONS].sort(), mutate: [...MUTATE_ACTIONS].sort(),
      },
      settings: {
        entries: settingsEntries, pages: settingsPages, subpages: SETTINGS_SUBPAGES.map((sub) => ({ id: sub.id, label: sub.label || sub.id, page: sub.page || null })),
        categories: SETTINGS_CATEGORIES.map((category) => ({ id: category.id, label: category.label, route: category.route, leaves: category.leaves || [] })),
      },
      modules: MODULES.map((module) => ({ id: module.id, label: module.label, description: module.description || '' })),
      progressSections: sections,
      browserCheckInventory: BROWSER_CHECK_INVENTORY.map((entry) => ({ script: entry.script, seconds: entry.seconds })).sort((a, b) => a.script.localeCompare(b.script)),
    },
    capabilities,
    blockedOrDeferred,
    states: {
      source: 'prototype/athlete-dashboard-0.42-a2/fixtures.js',
      scenarios: [...A2_SCENARIOS],
      note: 'All preview states are synthetic; no real athlete data, credentials or private migration evidence.',
    },
  };
}

function renderMarkdown(baseline) {
  const lines = [];
  const c = baseline.counts;
  lines.push('# Athlete Dashboard 0.42 Phase A.2/A.3 — P0 feature parity matrix');
  lines.push('');
  lines.push('Generated from the current checkout by `scripts/athlete-dashboard-042-a2-baseline.mjs`. The complete machine-readable inventory (every destination, all 552 action intents, settings, modules, browser inventory, preview controls, flows and blocked/deferred items with stable IDs, paths, prerequisites, owners, reads/writes, entry/return, evidence and status) lives in [`baseline.json`](baseline.json). Run `node scripts/athlete-dashboard-042-a2-baseline.mjs --check` to fail on drift.');
  lines.push('');
  lines.push('This is a **read-only Phase A.2/A.3 preview audit**: production routes, IDs, data stores and schema are untouched. The A.3 correction pass replaced generic action owner/entry placeholders with source-resolved modules and visible paths/proposed destinations while preserving all 731 stable capability IDs. "preview-represented-readonly" / "preview-simulated-readonly" means the preview exercises the capability with synthetic data and no durable writes; "production-preserved" means the capability remains in the shipped 0.41.2 app and is not recreated in the preview.');
  lines.push('');
  lines.push('## Baseline counts (recomputed)');
  lines.push('');
  lines.push('| Registry | Count | Breakdown |');
  lines.push('|---|---:|---|');
  lines.push(`| Destinations | ${c.destinations} | ${Object.entries(c.destinationsByKind).map(([k, v]) => `${k} ${v}`).join(', ')} · status: ${Object.entries(c.destinationsByStatus).map(([k, v]) => `${k} ${v}`).join(', ')} |`);
  lines.push(`| Declared orphans (must only shrink) | ${c.declaredOrphans} | ${baseline.registries.destinations.filter((d) => d.declaredOrphan).map((d) => `\`${d.id}\``).join(', ')} |`);
  lines.push(`| Action intents | ${c.actionIntents} | ${Object.entries(c.actionsByIntent).map(([k, v]) => `${k} ${v}`).join(', ')} |`);
  lines.push(`| Settings registry | ${c.settingsEntries} entries / ${c.settingsPages} pages / ${c.settingsSubpages} subpages / ${c.settingsCategories} categories | ${baseline.registries.settings.categories.map((entry) => entry.label).join(', ')} |`);
  lines.push(`| Modules | ${c.modules} | ${baseline.registries.modules.map((entry) => entry.label || entry.id).join(', ')} |`);
  lines.push(`| Progress sections | ${c.progressSections} | ${baseline.registries.progressSections.map((entry) => entry.label || entry.id).join(', ')} |`);
  lines.push(`| Production browser-check inventory | ${c.browserCheckInventory} | fingerprint \`${c.browserInventoryFingerprint}\` |`);
  lines.push(`| Capabilities in JSON | ${c.capabilities} | status: ${Object.entries(c.capabilitiesByStatus).map(([k, v]) => `${k} ${v}`).join(', ')} · coverage: ${Object.entries(c.capabilitiesByCoverage || {}).map(([k, v]) => `${k} ${v}`).join(', ')} |`);
  lines.push('');
  lines.push('## Reference availability (blocked / unverified)');
  lines.push('');
  lines.push('| Item | Status | Impact / owner action |');
  lines.push('|---|---|---|');
  for (const item of baseline.blockedOrDeferred) lines.push(`| ${item.id.replace(/\|/g, '/')} | ${item.status} | ${item.finding.replace(/\|/g, '/')}${item.ownerAction ? ` **Owner action:** ${item.ownerAction.replace(/\|/g, '/')}` : ''} ${item.impact ? `**Impact:** ${item.impact}` : ''} |`);
  lines.push('');
  lines.push('**Visual parity note:** the Phase A.3 reference archive (`OpenHybrid-042-Reference.zip`) was not supplied in the upload/filesystem and the live URL returns HTTP 401. New-reference visual parity is therefore **unverified (blocked)**; do not treat the preview gallery as approved parity evidence until the owner supplies an accessible reference.');
  lines.push('');
  lines.push('## Destination inventory (all ' + c.destinations + ' stable IDs)');
  lines.push('');
  lines.push('| Stable ID | Kind | Label | Current path | Prerequisites / module | A.2 preview path | Owner | Status / verification |');
  lines.push('|---|---|---|---|---|---|---|---|');
  for (const entry of baseline.capabilities.filter((cap) => cap.type.startsWith('destination:'))) {
    const rawId = entry.id.slice(5);
    lines.push(`| \`${rawId}\` | ${entry.type.slice(12)} | ${String(entry.label).replace(/\|/g, '/')} | \`${String(entry.currentPath).replace(/\|/g, '/')}\` | ${entry.prerequisites.join(', ').replace(/\|/g, '/')} | ${entry.newPath.replace(/\|/g, '/')} | \`${entry.owner}\` | ${entry.status} · ${entry.verification}${entry.productionStatus !== 'live' ? ` · registry:${entry.productionStatus}` : ''} |`);
  }
  lines.push('');
  lines.push('## Action-intent inventory (all ' + c.actionIntents + ' declared IDs)');
  lines.push('');
  lines.push('Every action ID is present in `baseline.json` under `capabilities[id="intent:..."]` with declared intent, target, current/new path, owner, reads/writes, entry/return, evidence and status. The readable grouping below covers every ID; preview row status distinguishes simulated read-only mappings from production-preserved controls.');
  lines.push('');
  for (const category of ['navigate', 'sheet', 'dismiss', 'destructive', 'external', 'mutate']) {
    const list = baseline.registries.actionIntents.filter((entry) => entry.category === category);
    lines.push(`### ${category} (${list.length} action IDs)`);
    lines.push('');
    lines.push(list.map((entry) => `\`${entry.action}\``).join(' · '));
    lines.push('');
  }
  lines.push('### Action-level preview mapping (controls with explicit simulated read-only counterparts)');
  lines.push('');
  lines.push('| Action ID | Declared intent | A.2 preview path | Status |');
  lines.push('|---|---|---|---|');
  for (const entry of baseline.capabilities.filter((cap) => cap.type === 'action-intent' && cap.status === 'preview-simulated-readonly')) {
    lines.push(`| \`${entry.label}\` | \`${entry.declaredIntent}\` | ${String(entry.newPath).replace(/\|/g, '/')} | ${entry.status} |`);
  }
  lines.push('');
  lines.push('## Preview capability matrix (new A.2 controls and flows)');
  lines.push('');
  lines.push('| Stable ID | Capability | New path | Prerequisites | Entry → return | Reads / writes | Evidence | Status |');
  lines.push('|---|---|---|---|---|---|---|---|');
  for (const entry of baseline.capabilities.filter((cap) => cap.type === 'preview-control' || cap.type === 'preview-flow')) {
    lines.push(`| \`${entry.id}\` | **${entry.label}** — ${entry.description ? entry.description.replace(/\|/g, '/') : entry.newPath} | ${String(entry.newPath).replace(/\|/g, '/')} | ${entry.prerequisites.join(', ').replace(/\|/g, '/')} | ${entry.entry} → ${entry.return} · ${entry.evidence[0].replace(/\|/g, '/')} | ${Array.isArray(entry.reads) ? entry.reads.join('; ') : entry.reads} / ${entry.writes} | ${entry.verification} | ${entry.status} |`);
  }
  lines.push('');
  lines.push('## Settings registry entries (preserved owners)');
  lines.push('');
  lines.push('| Key | Label | Page | Group | Type |');
  lines.push('|---|---|---|---|---|');
  for (const entry of baseline.registries.settings.entries) lines.push(`| \`${entry.key}\` | ${String(entry.label).replace(/\|/g, '/')} | \`${entry.page}\` | ${entry.group || '—'} | ${entry.type} |`);
  lines.push('');
  lines.push('## Modules, Progress sections and browser inventory');
  lines.push('');
  for (const module of baseline.registries.modules) lines.push(`- **Module \`${module.id}\`** — ${module.label}${module.description ? `: ${module.description}` : ''}`);
  for (const section of baseline.registries.progressSections) lines.push(`- **Progress section \`${section.id}\`** — ${section.label}${section.parent ? ` (parent: \`${section.parent}\`)` : ''}${section.children.length ? ` · children: ${section.children.map((child) => `\`${child.id}\``).join(', ')}` : ''}`);
  lines.push(`- **Browser-check inventory** — ${c.browserCheckInventory} scripts; fingerprint \`${c.browserInventoryFingerprint}\`; this preview never edits or replaces the inventory.`);
  lines.push('');
  lines.push('## Verification boundary');
  lines.push('');
  lines.push('- **Unit/model tests** independently recompute preview analytics against canonical 0.41.2 owners and fixtures.');
  lines.push('- **Preview browser checks** exercise the preview through visible UI only (synthetic data, no storage writes).');
  lines.push('- **Not claimed by Phase A.2/A.3:** new-reference visual parity (blocked by missing archive), production integration/schema v24/goals persistence, physical Android/signed-upgrade/live Garmin or Health Connect validation. These are explicitly deferred above.');
  lines.push('');
  return lines.join('\n');
}

export function generateOutputs() {
  const baseline = buildBaseline();
  return { baseline, json: `${JSON.stringify(baseline, null, 2)}\n`, markdown: `${renderMarkdown(baseline)}\n` };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const { json, markdown, baseline } = generateOutputs();
  if (process.argv.includes('--check')) {
    let currentJson = '';
    let currentMd = '';
    try { currentJson = readFileSync(JSON_OUT, 'utf8'); } catch { /* missing */ }
    try { currentMd = readFileSync(MD_OUT, 'utf8'); } catch { /* missing */ }
    if (currentJson !== json || currentMd !== markdown) {
      console.error('Phase A.2 P0 baseline drift detected. Re-run: node scripts/athlete-dashboard-042-a2-baseline.mjs');
      process.exitCode = 1;
    } else {
      console.log(`Phase A.2 baseline up to date: ${baseline.counts.destinations} destinations, ${baseline.counts.actionIntents} action intents, ${baseline.counts.settingsEntries} settings, ${baseline.counts.capabilities} capabilities.`);
    }
  } else {
    mkdirSync(OUT_DIR, { recursive: true });
    writeFileSync(JSON_OUT, json);
    writeFileSync(MD_OUT, markdown);
    console.log(`Wrote ${path.relative(ROOT, JSON_OUT)} and ${path.relative(ROOT, MD_OUT)} (${baseline.counts.capabilities} capabilities).`);
  }
}
