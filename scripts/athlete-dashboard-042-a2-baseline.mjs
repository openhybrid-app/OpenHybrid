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
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  DESTINATIONS, ACTION_INTENTS, DECLARED_ORPHANS, NAVIGATE, SHEET_ACTIONS, DYNAMIC_NAVIGATE,
  DISMISS_ACTIONS, DESTRUCTIVE_ACTIONS, EXTERNAL_ACTIONS, MUTATE_ACTIONS,
} from '../js/navigation/destinations.js';
import { SETTINGS_REGISTRY, SETTINGS_PAGES, SETTINGS_SUBPAGES } from '../js/settings/registry.js';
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
    note: 'Any change to a shipped/precached production asset, package version or versionCode changes this guard; Phase A.2 must leave all of them untouched.',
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
  'tests/athlete_dashboard_a2_analytics.test.js',
  'tests/athlete_dashboard_a2_baseline.test.js',
];

const destinationCapabilities = DESTINATIONS.map((destination) => {
  const represented = !previewPathForDestination(destination).startsWith('preview: not recreated');
  return {
    id: `dest:${destination.id}`,
    type: `destination:${destination.kind}`,
    label: destination.label,
    currentPath: destinationPath(destination),
    prerequisites: destinationPrereqs(destination),
    newPath: previewPathForDestination(destination),
    owner: destination.owner,
    reads: destination.module ? [`appState`, `module:${destination.module}`] : ['appState'],
    writes: 'Production owner only — A.2 preview is read-only and never writes',
    entry: destination.root ? 'primary navigation / deep link' : `parent:${destination.parent || 'root'}`,
    return: destination.parent ? `parent:${destination.parent}` : 'root tab / native Back',
    evidence: represented
      ? ['P0 registry inventory', ...PREVIEW_BROWSER_EVIDENCE]
      : ['P0 registry inventory', 'Phase A.1 preservation audit (docs/design/athlete-dashboard-0.42/phase-a/07-navigation-preservation.md)'],
    status: represented ? 'preview-represented-readonly' : 'production-preserved',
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
  const target = intentValue.includes(':') && category === 'navigate' ? intentValue.split(':')[1] : null;
  return {
    id: `intent:${action}`,
    type: 'action-intent',
    label: action,
    intent: category,
    declaredIntent: intentValue,
    targetDestination: target && target !== 'dynamic' ? target : null,
    currentPath: `action:${action}`,
    prerequisites: ['app-boot', 'owning production surface mounted'],
    newPath: preview,
    owner: 'js/navigation/destinations.js (declared intent) + owning production surface',
    reads: 'Owning production surface canonical selectors',
    writes: category === 'mutate' || category === 'destructive'
      ? 'Production control may mutate appState through its owner; never triggered by A.2 preview'
      : 'None (navigation/sheet/dismiss/external production control only)',
    entry: 'visible control in owning production screen',
    return: category === 'navigate' ? 'native Back / parent destination' : category === 'sheet' || category === 'dismiss' ? 'close sheet / Back restores focus' : 'owning surface',
    evidence: represented ? ['P0 intent inventory', 'preview simulated read-only mapping'] : ['P0 intent inventory'],
    status: represented ? 'preview-simulated-readonly' : 'production-preserved',
    verification: represented ? 'inventory-mapped; production control untouched' : 'inventory-only-production-untouched',
  };
});

const previewControls = [
  ['preview:nav-five', 'Navigation proposal · five items', 'Five destinations: Home, Train, History, Analytics, Plans. Preserves internal IDs via preview route mapping and legacy aliases.', 'data-nav-option=five', 'none', 'Home/Train/History/Analytics/Plans', 'aria-current on active item', 'browser-check: nav proposals'],
  ['preview:nav-four', 'Navigation proposal · four tabs + prominent History', 'Four primary tabs Home/Train/Analytics/Plans (Analytics as Progress label, internal Progress ID/deep links preserved) plus prominent History button and Settings gear; fifth tab not assumed approved.', 'data-nav-option=four', 'none', 'Home, Train, Analytics (Progress ID), Plans; History button; gear', 'aria-current on active item', 'browser-check: nav proposals'],
  ['preview:today-brief', 'Today · Training Brief + Why sheet', 'Scheduled/completed/changed/why, planned vs completed, programme target/phase/next session, local deterministic provenance.', 'screen=today .ad-brief', 'app boot; synthetic fixture', 'Today brief / Why this brief button', 'Back closes sheet, restores scroll + focus', 'browser-check: Today brief'],
  ['preview:today-styles', 'Today style switch · Performance / Athletic / Overview', 'Three owner-approved compositions; Overview is text-led without hero art.', 'todayStyle=performance|athletic|overview', 'none', 'Today intro style buttons or workbench', 'mode persists in preview URL; mobile Back is browser navigation', 'browser-check: Today styles'],
  ['preview:today-artwork', 'Today activity artwork on/off', 'Deterministic local activity-themed ridge artwork; can be turned off without hiding the decision.', 'art=on|off', 'none', 'Personalise sheet or workbench', 'scroll/focus restored', 'browser-check: artwork off'],
  ['preview:active-resume', 'Active workout resume entry', 'Active resume offered first; read-only Train sheet explains existing logger lifecycle and workout return.', 'scenario=active', 'fixture state active workout', 'Today hero Resume workout / brief quick action', 'Back returns to Today scroll/date state', 'browser-check: active/resume'],
  ['preview:notification-entry', 'Notification entry flow', 'Local notification context opens Today decision; no permission request, network or storage.', 'data-action=notification-entry', 'Today loaded', 'Training Brief / hero button', 'Back returns to Today', 'browser-check: notification entry'],
  ['preview:readiness-provenance', 'Readiness provenance & freshness', 'Score, confidence, last reading, last provider sync, source precedence, missing inputs excluded.', 'screen=today .ad-panel--readiness', 'fixture signals', 'Readiness panel / Why button', 'Readiness sheet Back closes', 'browser-check: readiness provenance'],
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
  ['preview:analytics-charts', 'Interactive accessible charts', 'Click/tap/drag, keyboard slider + point buttons (Arrow/Home/End), readout, legend, axes/units/ticks, gaps, comparison toggle, All values table/disclosure, drilldown sheet.', 'screen=analytics [data-chart-wrap]', 'chart has data or honest empty', 'chart plot, slider, point buttons, drilldown', 'Back closes drilldown; scroll/focus restored', 'browser-check: chart interactivity'],
  ['preview:analytics-disclosure', 'Analytics calculation & disclosure', 'Source owners, calculation, aggregate, freshness, coverage, limitations, missing/unavailable for area and muscle map.', 'screen=analytics .ad-analytics-disclosure', 'any area', 'scroll / details', 'native Back', 'browser-check: disclosure'],
  ['preview:states', 'Fixture states · empty/partial/stale/planning/unrated/active/reduced/disabled/no-plan/rest/missed', 'Read-only synthetic states covering missing, stale, unrated, in-progress, reduced, gated modules, no plan, rest and missed days; no fabrication.', 'scenario=...', 'none', 'workbench or preview URL', 'reset preview returns experienced Today', 'browser-check: state matrix'],
  ['preview:settings-preserved', 'Settings gear & preserved surfaces', 'Gear opens Settings sheet with registry counts/categories; Train/Plans sheets enumerate preserved production surfaces; no production settings writes.', 'data-action=open-preserved&surface=settings|train|plans', 'app boot', 'gear / nav', 'Back closes sheet', 'browser-check: preserved surfaces'],
  ['preview:theme-appearance', 'Studio 3 themes, accents, custom colour', 'Dark/Light/AMOLED + 12 accents + custom HEX, in memory only; contrast tokens come from shipped Studio 3 owner.', 'theme=dark|light|black&accent=...', 'none', 'Personalise sheet or workbench', 'Back restores previous theme/scroll', 'browser-check: themes'],
  ['preview:responsive', 'Responsive 320/390/412/768/1440 + 200% text', 'No document horizontal overflow; bottom primary nav on mobile with safe-area clearance; reduced motion respected; 44px targets.', 'viewport + text=200', 'none', 'device/browser zoom', 'native Back', 'browser-check: responsive/overflow + capture gallery'],
].map(([id, label, description, newPath, prerequisites, entry, returnInfo, evidence]) => ({
  id, type: 'preview-control', label, description, currentPath: 'prototype/athlete-dashboard-0.42-a2/ (new isolated preview)',
  prerequisites: String(prerequisites).split('; ').filter(Boolean),
  newPath, owner: 'prototype/athlete-dashboard-0.42-a2/app.js + analytics-model.js + a2-model.js',
  reads: ['preview fixture state (synthetic only)', 'canonical production read-only owners'], writes: 'In-memory preview UI state only — no localStorage/IndexedDB/network/production writes',
  entry, return: returnInfo, evidence: [evidence, ...PREVIEW_BROWSER_EVIDENCE], status: 'preview-only-simulated', verification: 'browser-and-unit-covered',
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
  writes: 'History state URL + in-memory preview state only', entry, return: returnInfo, evidence: PREVIEW_BROWSER_EVIDENCE, status: 'preview-only-simulated', verification: 'browser-and-unit-covered',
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
    requirement: 'Extract OpenHybrid-042-Reference.zip outside the repo and inspect every reference screen/interaction for A.2 visual parity.',
    finding: 'OpenHybrid-042-Reference.zip is not present in the uploaded files or filesystem search (Downloads/Desktop/Documents/temp/worktree); the live preview URL https://openhybrid-studio-42-mx.blackbatch2.chatgpt.site returns HTTP 401 (ChatGPT sign-in).',
    impact: 'Phase A.2 visual parity against the new reference is UNVERIFIED. Implementation follows the written Phase A.2 requirements and reuses the preserved A.1 preview language; no missing reference asset is fabricated or committed.',
    ownerAction: 'Provide the archive (outside repo is fine) or an accessible reference capture; rerun capture/comparison before treating visual parity as accepted.',
  },
  { id: 'deferred:production-integration', status: 'deferred', requirement: 'No production integration, schema v24 activation, persistence writes, version bump, signing or release in Phase A.2.', finding: 'All A.2 work is isolated under prototype/ and docs/design/athlete-dashboard-0.42/phase-a2/; production JS/CSS/HTML/sw.js/schema/package.json are unchanged.' },
  { id: 'deferred:goal-indicator-persistence', status: 'deferred', requirement: 'Additive persistence for actual rep goals and indicator/navigation/today-style preferences requires separate approval.', finding: 'Preview keeps preferences in memory/URL only; docs/design/athlete-dashboard-0.42/phase-a2/06-persistence-and-owners.md proposes additive persistence and resolution of A.1 owner observations without schema activation.' },
  { id: 'deferred:physical-and-live-provider-gates', status: 'out-of-scope-manual-gate', requirement: 'Physical Android device, signed upgrade, live Garmin/Health Connect validation.', finding: 'Out of scope for Phase A.2 preview; synthetic fixtures only. These remain maintainer manual gates.' },
  { id: 'deferred:full-production-browser-suite', status: 'required-before-merge', requirement: 'Production full browser suite / preflight for production changes.', finding: 'Phase A.2 adds isolated preview tests; no production runtime files changed, so no production browser regression is claimed from the A.2 preview suite. Required repo verification runs locally and in PR #CI.' },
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
      scenarios: ['experienced', 'partial', 'empty', 'stale', 'planning', 'unrated', 'active', 'reduced', 'disabled', 'noplan', 'rest', 'missed'],
      note: 'All preview states are synthetic; no real athlete data, credentials or private migration evidence.',
    },
  };
}

function renderMarkdown(baseline) {
  const lines = [];
  const c = baseline.counts;
  lines.push('# Athlete Dashboard 0.42 Phase A.2 — P0 feature parity matrix');
  lines.push('');
  lines.push('Generated from the current checkout by `scripts/athlete-dashboard-042-a2-baseline.mjs`. The complete machine-readable inventory (every destination, all 552 action intents, settings, modules, browser inventory, preview controls, flows and blocked/deferred items with stable IDs, paths, prerequisites, owners, reads/writes, entry/return, evidence and status) lives in [`baseline.json`](baseline.json). Run `node scripts/athlete-dashboard-042-a2-baseline.mjs --check` to fail on drift.');
  lines.push('');
  lines.push('This is a **read-only Phase A.2 preview audit**: production routes, IDs, data stores and schema are untouched. "preview-represented-readonly" / "preview-simulated-readonly" means the preview exercises the capability with synthetic data and no durable writes; "production-preserved" means the capability remains in the shipped 0.41.2 app and is not recreated in the preview.');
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
  lines.push(`| Capabilities in JSON | ${c.capabilities} | ${Object.entries(c.capabilitiesByStatus).map(([k, v]) => `${k} ${v}`).join(', ')} |`);
  lines.push('');
  lines.push('## Reference availability (blocked / unverified)');
  lines.push('');
  lines.push('| Item | Status | Impact / owner action |');
  lines.push('|---|---|---|');
  for (const item of baseline.blockedOrDeferred) lines.push(`| ${item.id.replace(/\|/g, '/')} | ${item.status} | ${item.finding.replace(/\|/g, '/')}${item.ownerAction ? ` **Owner action:** ${item.ownerAction.replace(/\|/g, '/')}` : ''} ${item.impact ? `**Impact:** ${item.impact}` : ''} |`);
  lines.push('');
  lines.push('**Visual parity note:** the Phase A.2 reference archive (`OpenHybrid-042-Reference.zip`) was not supplied in the upload/filesystem and the live URL returns HTTP 401. New-reference visual parity is therefore **unverified (blocked)**; do not treat the preview gallery as approved parity evidence until the owner supplies an accessible reference.');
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
  lines.push('- **Not claimed by Phase A.2:** new-reference visual parity (blocked by missing archive), production integration/schema v24/goals persistence, physical Android/signed-upgrade/live Garmin or Health Connect validation. These are explicitly deferred above.');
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
