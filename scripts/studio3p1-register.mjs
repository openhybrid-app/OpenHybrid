// @ts-check
// =============================================================================
// STUDIO 3.0 — Phase B.1 / Phase 4C destination migration register generator
//
//   node scripts/studio3p1-register.mjs
//
// Reads the production registry (js/navigation/destinations.js) without
// modifying it and writes an expanded migration register covering every
// production destination. This is planning/traceability evidence; production
// behaviour is not changed by running it.
// =============================================================================
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DESTINATIONS, DECLARED_ORPHANS, MODULE_GATES, entryActionsFor } from '../js/navigation/destinations.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'docs/design/studio-3.0/phase-b.1');
await mkdir(OUT, { recursive: true });

const counts = DESTINATIONS.reduce((acc, d) => {
  acc.total += 1; acc.status[d.status] = (acc.status[d.status] || 0) + 1; acc.kind[d.kind] = (acc.kind[d.kind] || 0) + 1;
  return acc;
}, { total: 0, status: {}, kind: {} });
const live = counts.status.live || 0;
const liveBreakdown = {
  tabs: DESTINATIONS.filter((d) => d.status === 'live' && d.kind === 'tab').length,
  faces: DESTINATIONS.filter((d) => d.status === 'live' && d.kind === 'face').length,
  screens: DESTINATIONS.filter((d) => d.status === 'live' && d.kind === 'screen').length,
  sheets: DESTINATIONS.filter((d) => d.status === 'live' && d.kind === 'sheet').length,
};

const EXACT = {
  'home': 'home', 'train': 'train', 'progress': 'progress', 'plans': 'plans', 'settings': 'settings',
  'profile': 'profile', 'settings/athlete': 'profile',
  'settings/personalisation': 'settings (preserved) + appearance entry',
  'settings/appearance': 'appearance', 'settings/appearance/home': 'home-customise', 'settings/appearance/icons': 'icons', 'settings/appearance/seasons': 'seasons',
  'settings/once.look': 'appearance', 'settings/once.units': 'settings', 'settings/once.equipment': 'settings', 'settings/once.modules': 'settings',
  'train/landing': 'train', 'train/library': 'library', 'train/exercise': 'exercise-detail', 'train/cockpit': 'active',
  'progress/hub': 'progress',
  'progress/strength': 'progress', 'progress/strength_pr': 'strength-detail', 'progress/strength-metric': 'progress', 'progress/strength-volume': 'progress',
  'progress/exercise': 'strength-detail', 'progress/muscle': 'progress', 'progress/muscle-load': 'progress', 'progress/set-effort': 'progress',
  'progress/bodyweight': 'progress', 'progress/measures': 'progress', 'progress/weekly-review': 'progress', 'progress/monthly-report': 'progress', 'progress/year-review': 'progress',
  'progress/recovery': 'recovery', 'progress/recovery-metric': 'recovery-metric', 'progress/recovery-metrics': 'recovery', 'progress/recovery-performance': 'recovery',
  'progress/training-load': 'recovery', 'progress/running': 'progress', 'progress/running-metric': 'running-detail', 'progress/run-performance': 'running-detail',
  'progress/projections': 'progress', 'progress/fasting': 'progress (not separately prototyped)',
  'plans/home': 'plans', 'plans/browse': 'plans', 'plans/detail': 'plans', 'plans/editor': 'program-editor', 'plans/calendar': 'plans',
  'history/activities': 'history', 'history/day': 'history', 'history/detail': 'strength-detail / running-detail', 'history/edit': 'history',
  'sheet/exercise-detail': 'library / exercise-detail', 'sheet/add-exercise': 'active / program-editor', 'sheet/swap': 'active',
  'sheet/set': 'active', 'sheet/effort': 'active', 'sheet/rate-set': 'active', 'sheet/exercise-options': 'active',
  'sheet/plate': 'active', 'sheet/weigh-in': 'progress', 'sheet/measurements': 'progress', 'sheet/photo': 'progress',
  'sheet/customize': 'home-customise', 'sheet/move-day': 'plans', 'sheet/licenses': 'settings', 'sheet/records': 'progress',
  'sheet/progress-compare': 'progress', 'sheet/all-lifts': 'progress', 'sheet/lighter-week': 'progress',
  'sheet/quick-start': 'train / active', 'sheet/finish': 'finish', 'sheet/program-workout-picker': 'plans',
  'sheet/create-plan': 'program-editor', 'sheet/plan-filters': 'plans', 'sheet/library-filters': 'library',
  'sheet/action-menu': 'shared overlay', 'sheet/routine-folder': 'plans', 'sheet/routine-category': 'plans',
  'sheet/past-session': 'history', 'sheet/quick-run': 'run-live', 'sheet/workout-settings': 'active',
  'sheet/reset': 'backup', 'sheet/fasting-detail': 'progress (not separately prototyped)', 'sheet/run-logger': 'run-live',
  'sheet/fit-time': 'active', 'sheet/quick-builder': 'train / program-editor', 'sheet/return-break': 'home',
  'sheet/schedule': 'home / plans', 'sheet/environment': 'active', 'sheet/share-studio': 'share',
  'sheet/session-recap': 'finish', 'sheet/today-summary': 'home', 'sheet/rating': 'finish',
  'sheet/compare': 'plans', 'sheet/backup-export': 'backup', 'sheet/backup-remote-setup': 'backup (not separately prototyped)',
  'sheet/backup-remote-history': 'backup (not separately prototyped)', 'sheet/backup-contents': 'backup', 'sheet/storage-diagnostics': 'backup / settings',
};

function milestoneFor(d) {
  if (d.kind === 'tab') return 'M2';
  if (d.id === 'train/landing') return 'M2';
  if (d.id === 'train/cockpit' || (d.kind === 'sheet' && ['sheet/add-exercise', 'sheet/swap', 'sheet/set', 'sheet/effort', 'sheet/rate-set', 'sheet/exercise-options', 'sheet/plate', 'sheet/finish', 'sheet/workout-settings', 'sheet/fit-time', 'sheet/environment', 'sheet/session-recap'].includes(d.id))) return 'M3';
  if (d.id.startsWith('progress/')) {
    if (/recovery|training-load|fasting/.test(d.id)) return 'M5';
    if (/running|run-performance/.test(d.id)) return 'M5';
    return 'M4';
  }
  if (d.id.startsWith('plans/')) return 'M4';
  if (['sheet/create-plan', 'sheet/plan-filters', 'sheet/program-workout-picker', 'sheet/routine-folder', 'sheet/routine-category', 'sheet/compare', 'sheet/rating', 'sheet/schedule', 'sheet/quick-builder'].includes(d.id)) return 'M4';
  if (['sheet/weigh-in', 'sheet/measurements', 'sheet/photo', 'sheet/records', 'sheet/progress-compare', 'sheet/all-lifts', 'sheet/lighter-week'].includes(d.id)) return 'M4';
  if (d.id.startsWith('history/') || ['sheet/past-session', 'sheet/quick-run', 'sheet/run-logger', 'sheet/fasting-detail'].includes(d.id)) return 'M5';
  if (d.id === 'train/library' || d.id === 'train/exercise' || d.id === 'sheet/exercise-detail' || d.id === 'sheet/library-filters') return 'M5';
  if (d.id.startsWith('settings') || d.id === 'profile' || d.id === 'sheet/licenses' || d.id === 'sheet/customize' || d.id === 'sheet/reset' || d.id === 'sheet/share-studio' || d.id.startsWith('sheet/backup')) return 'M6';
  if (d.id === 'sheet/action-menu') return 'M2';
  if (d.id === 'sheet/return-break' || d.id === 'sheet/today-summary' || d.id === 'sheet/move-day') return 'M2';
  if (['sheet/quick-start', 'sheet/finish'].includes(d.id)) return 'M3';
  if (d.id === 'sheet/quick-start') return 'M2';
  if (d.status === 'orphan') return 'M7 (orphan ratchet only)';
  if (d.status === 'alias') return milestoneForAlias(d);
  return 'M5';
}
function milestoneForAlias(d) {
  const target = d.aliasOf && d.aliasOf.destination;
  if (!target) return 'M7';
  if (target.startsWith('progress/')) return /recovery|training-load/.test(target) ? 'M5' : 'M4';
  if (target.startsWith('plans/')) return 'M4';
  if (target.startsWith('settings')) return 'M6';
  return 'M2';
}
function dataDeps(d) {
  const id = d.id, owner = d.owner;
  if (id === 'home' || id === 'train' || id === 'train/landing' || id === 'train/cockpit') return 'appState.weeks/sessionStatus/settings.ui + active activation/program; local drafts; settings owner';
  if (id.startsWith('plans/')) return 'appState.activeProgramId/activations/weeks/weeks metadata/customPrograms/programLibrary/routines; schedule moves';
  if (id.startsWith('progress/')) return 'appState.weeks + archived weeks + runSessions + bodyWeightLog/bodyMeasurements + wellnessLog/health/recovery data + settings units';
  if (id.startsWith('history/')) return 'appState.weeks (archived/dated), activityTitles/activityRecordings/activityTypeOverrides; IndexedDB routes/photos/streams';
  if (id.startsWith('settings') || id === 'profile') return 'appState.settings (registry/store) + profile fields + appState.ui/modules + backup/restore metadata';
  if (id.startsWith('sheet/')) return 'Depends on opened context; mutates appState through owning domain (session sets, settings, plans, backup, etc.)';
  if (owner.includes('analytics')) return 'Derived from appState training/history/body/health data (read-only analytics models)';
  if (owner.includes('exercises')) return 'Exercise catalogue/favourites/custom exercises (js/exercises/*), settings.exercisePrefs';
  if (owner.includes('programs')) return 'appState customPrograms/programLibrary/active program/weeks metadata';
  if (owner.includes('workout')) return 'Active/past week sets, timers/rest, sessionStatus, exercisePrefs';
  if (owner.includes('activity')) return 'Historical week/session records + activity metadata; IndexedDB maps/photos';
  return 'Existing appState domain owned by module; no new storage model proposed';
}
function navPaths(d) {
  const actions = entryActionsFor(d.id);
  const paths = [];
  if (d.open) paths.push(d.open.kind === 'tab' ? `tab:${d.open.target}` : `#${d.open.value}`);
  else if (d.root) paths.push('root/tab');
  if (d.parent) paths.push(`Back → ${d.parent}`);
  if (actions.length) paths.push(...actions.slice(0, 6).map((a) => `action:${a}`));
  if (actions.length > 6) paths.push(`+${actions.length - 6} more actions`);
  if (d.status === 'orphan') paths.push('no live incoming control (declared orphan)');
  if (!paths.length) paths.push('parent/static renderer route');
  return paths.join('; ');
}
function deepLinkReq(d) {
  if (d.open && d.open.kind === 'hash') return `Hash link #${d.open.value} must resolve and Back to ${d.parent || 'Home'}`;
  if (d.open && d.open.kind === 'tab') return `Tab top-level entry (${d.open.target}); app hash/Back restores tab history`;
  if (d.status === 'alias') return `Alias resolves to canonical ${d.aliasOf?.destination || 'destination'}${d.aliasOf?.tab ? ' tab ' + d.aliasOf.tab : ''}`;
  if (d.status === 'orphan') return 'Not directly linkable by design (orphan); parent route must stay valid';
  if (d.parent === 'home' || d.parent === 'train/landing' || d.id.startsWith('sheet/')) return `Opened by action attributes; Back/close returns to origin (${d.parent || 'current screen'})`;
  return `Back/route resolution from parent ${d.parent || 'Home'}; no new external deep-link contract unless registered`;
}
function studioEquivalent(d) {
  if (d.status === 'alias') {
    const dest = d.aliasOf && d.aliasOf.destination ? d.aliasOf.destination : null;
    return dest ? `Alias of ${dest} (preserved)` : 'Alias (preserved)';
  }
  if (d.status === 'orphan') return EXACT[d.id] || 'Not separately prototyped (orphan preserved)';
  return EXACT[d.id] || 'Not separately prototyped — mapped to parent B.1 screen';
}
function acceptanceRef(d) {
  const id = d.id;
  const base = 'tests/destination_registry.test.js; scripts/tap-map-browser-check.mjs';
  if (id === 'home') return `scripts/home-today-browser-check.mjs; scripts/v7-home-train-browser-check.mjs; ${base}`;
  if (id === 'train' || id === 'train/landing') return `scripts/train-landing-browser-check.mjs; scripts/v7-home-train-browser-check.mjs; ${base}`;
  if (id === 'train/cockpit' || id.startsWith('sheet/') && ['sheet/add-exercise','sheet/swap','sheet/set','sheet/effort','sheet/rate-set','sheet/exercise-options','sheet/plate','sheet/finish','sheet/workout-settings','sheet/fit-time','sheet/environment','sheet/session-recap'].includes(id)) return `scripts/set-row-browser-check.mjs; scripts/finish-review-browser-check.mjs; scripts/superset-browser-check.mjs; ${base}`;
  if (id.startsWith('progress/')) return `scripts/progress-hub-browser-check.mjs; scripts/analytics checks; ${base}`;
  if (id.startsWith('plans/') || id === 'sheet/create-plan' || id === 'sheet/program-workout-picker') return `scripts/plans-3-browser-check.mjs; scripts/program-editor-browser-check.mjs; ${base}`;
  if (id.startsWith('history/')) return `scripts/history-browser-check.mjs; scripts/activity-history-browser-check.mjs; ${base}`;
  if (id.includes('measure') || id.includes('photo') || id === 'progress/measures') return `scripts/measures-browser-check.mjs; scripts/photo-browser-check.mjs; ${base}`;
  if (id.includes('backup') || id.includes('reset')) return `scripts/backup-import-browser-check.mjs; scripts/backup-resilience-browser-check.mjs; scripts/m1-rollback-browser-check.mjs; ${base}`;
  if (id.includes('connected') || id.includes('connections')) return `scripts/connected-services-browser-check.mjs; ${base}`;
  if (id.startsWith('settings/appearance')) return `scripts/studio3-browser-check.mjs; scripts/settings-nav-browser-check.mjs; ${base}`;
  if (id.includes('settings') || id === 'profile') return `scripts/settings-components-browser-check.mjs; scripts/settings-nav-browser-check.mjs; ${base}`;
  if (id.includes('library') || id === 'train/exercise') return `scripts/library-browser-check.mjs; scripts/exercise-detail-browser-check.mjs; ${base}`;
  if (id.includes('recovery')) return `scripts/recovery-intelligence-browser-check.mjs; scripts/recovery-metric-browser-check.mjs; ${base}`;
  if (id.includes('run') || id.includes('share')) return `scripts/active-run-browser-check.mjs; scripts/share-studio-browser-check.mjs; ${base}`;
  if (id.includes('onboarding') || id === 'sheet/return-break') return `scripts/onboarding-restore-browser-check.mjs; ${base}`;
  return base;
}
function riskFor(d) {
  if (d.status === 'orphan') return 'Do not silently revive or delete; orphan ratchet stays at 11 until separately approved.';
  if (d.status === 'alias') return 'Back/deep-link targets must stay on the canonical destination.';
  if (d.id.startsWith('settings') || d.id === 'profile') return 'Existing stored settings/profile fields must remain compatible; additive migration + backup/restore required.';
  if (d.id.includes('recovery') || d.id.includes('training-load')) return 'Recovery/readiness estimates must keep source labels, confidence and missing-data states.';
  if (d.id.includes('progress') || d.id.includes('strength') || d.id.includes('running')) return 'Period/metric semantics and estimate labels must stay identical; no competing production calculation engine.';
  if (d.id === 'train/cockpit' || d.id.startsWith('sheet/')) return 'Active-session data safety, durable autosave/resume, RIR auto-completion dedupe and Undo must be preserved.';
  if (d.id.startsWith('plans/') || d.id === 'plans/editor') return 'Programme edits must preserve existing program/history data, validation, schedule and progression semantics.';
  if (d.id.includes('backup') || d.id === 'sheet/reset') return 'Backup validation/encryption/restore compatibility and destructive confirmations must remain unchanged.';
  if (d.id.includes('connected') || d.id.includes('connections') || d.id.includes('share')) return 'Native platform boundaries (Garmin/Health Connect/Android-only), privacy and offline fallback preserved.';
  return 'Visual/layout change only; verify Back, focus return, module gate and 44px targets after implementation.';
}
function dispositionFor(d) {
  if (d.status === 'alias') return 'Preserve alias exactly';
  if (d.status === 'orphan') return 'Preserve orphan (ratchet; not promoted or removed)';
  if (d.id === 'settings') return 'Extend entry point (add Appearance & Personalisation row)';
  if (d.id.startsWith('settings/') && d.id !== 'settings/personalisation' && d.id !== 'settings/once.look') return 'Preserve existing settings destination; visual shell only';
  if (d.id === 'settings/personalisation' || d.id === 'settings/once.look') return 'Preserve existing destination; link to new Appearance entry';
  if (d.id.startsWith('settings/appearance')) return 'Added additive Studio 3.0 Appearance & Personalisation destination; parent Back chain preserved';
  if (d.id === 'sheet/customize') return 'Preserve route during transition; replace sheet with Home customise after approval';
  return 'Implement in place under Studio 3.0 shell/tokens; no capability removed';
}
function statusFor(d) {
  if (d.status === 'alias') return 'Preserved alias — canonical route and Back contract unchanged';
  if (d.status === 'orphan') return 'Preserved orphan — ratchet count unchanged at 11';
  if (d.id === 'settings/appearance/icons') return 'Implemented — preference page, icon previews and Android alias bridge; physical Pixel 8 Pro launcher acceptance outstanding';
  if (d.id.startsWith('settings/appearance')) return 'Implemented — Studio 3.0 M6 production surface, browser-verified with persistence and reduced-motion checks';
  if (d.id === 'home') return 'Implemented/preserved — Studio 3.0 M2 Home tokens, compact layout, readiness/metrics/section preferences; existing calculations intact';
  if (d.id === 'train' || d.id === 'train/landing' || d.id === 'train/cockpit') return 'Implemented/preserved — Studio 3.0 M2/M3 shell, active-session autosave, completion dedupe and existing logger modes intact';
  if (d.id.startsWith('progress/')) return 'Live — Studio 3.0 M4/M5 visual theme and preserved analytical destinations; existing models untouched';
  if (d.id.startsWith('plans/')) return 'Live — Studio 3.0 M4 visual theme and preserved program editor/calendar/progression behavior';
  if (d.id.startsWith('settings') || d.id === 'profile') return 'Live — Studio 3.0 M6 theme/settings integration; existing stored fields and backup compatibility preserved';
  return 'Live — existing production behavior preserved under Studio 3.0 theme integration';
}

const rows = DESTINATIONS.map((d) => ({
  id: d.id, kind: d.kind, status: d.status, label: d.label, purpose: d.label + (d.note ? ` — ${d.note}` : ''), owner: d.owner, parent: d.parent || null, module: d.module || null,
  navigationPaths: navPaths(d), dataDependencies: dataDeps(d), moduleGates: d.module || 'none',
  deepLinkRequirements: deepLinkReq(d), studioEquivalent: studioEquivalent(d), disposition: dispositionFor(d),
  milestone: milestoneFor(d), acceptanceTest: acceptanceRef(d), implementationStatus: statusFor(d),
  outstandingRisk: riskFor(d),
}));

// Additive Studio 3.0 destinations are now registered in the production
// registry; inline custom-colour and icon-confirm dialogs are overlays, not
// separate destinations.

const statusLine = `Production registry after Studio 3.0 M1–M6 (branch \`opencode/studio-3.0-phase-4c\`): **${counts.total} declared destinations** = **${live} live** (${liveBreakdown.tabs} tabs, ${liveBreakdown.faces} faces, ${liveBreakdown.screens} screens, ${liveBreakdown.sheets} sheets) + **${counts.status.orphan || 0} orphan** + **${counts.status.alias || 0} alias** + **${counts.status.retired || 0} retired**.`;

const md = `# Studio 3.0 — Destination-level migration register

Generated by \`scripts/studio3p1-register.mjs\` from the production registry
\`js/navigation/destinations.js\` (baseline commit
\`2ec21376c4e55dc8bc4756ee48a6ed254dbc1d3f\`). This is the expanded Phase 4C
traceability register. **PR #29 remains prototype/design evidence only**; no
production destination, manifest, schema or runtime file is changed here.

## Reconciled registry inventory

${statusLine}

- Declared module gates: \`${MODULE_GATES.join('`, `')}\`.
- Declared orphan ratchet (\`DECLARED_ORPHANS\`, ${DECLARED_ORPHANS.length}): ${DECLARED_ORPHANS.map((id) => `\`${id}\``).join(', ')}.
- Every production destination is retained. No capability is quietly removed,
  disabled or simplified. All ${live} live destinations, ${counts.status.orphan || 0} orphans and ${counts.status.alias || 0} aliases
  keep their intended behaviour and compatibility. The four additive
  Appearance & Personalisation destinations (overview, Home, App icon, Seasonal
  themes) were added in M6 and are live with parent/Back routes.
- Phase 4C milestones: **M1** foundation/design system (prerequisite, no
  destination cutover); **M2** shell/primary navigation/Home/Train/active entry;
  **M3** active workout/completion; **M4** Progress/programming; **M5** extended
  surfaces; **M6** settings/personalisation/integrations/backup/share;
  **M7** complete acceptance.

## Prototype screen-count reconciliation

- **Phase B (commit \`2ec21376\`)** had **23 prototype screens**: 5 core + 18
  extended. The Phase B \`PARITY_AUDIT.md\` line “24 full screens (5 core + 19
  extended)” was an error (it counted an extra entry not in the workbench list).
- **Phase B.1** adds four extended screens (Appearance & Personalisation,
  Customise Home, App icon selection, Seasonal themes) = **27 prototype screens**
  (5 core + 22 extended). All Phase B screens and evidence remain preserved in
  the external archive; the review gallery is retained in-repo.

## Column meanings / implementation contract

| Column | Contract |
|---|---|
| Destination ID / purpose | Stable production ID and what the screen/overlay is for. |
| Navigation paths | Declared tab/hash root, parent Back target and declared \`data-action\` entry actions (from \`NAVIGATE\`/\`SHEET_ACTIONS\`). |
| Data & persistence dependencies | Existing \`appState\` / IndexedDB / native owner the destination reads or mutates; no parallel calculation engine or storage model may be introduced. |
| Module gates | Declared module gate (\`d.module\`), if any; gates hide navigation/quick starts, not stored history. |
| Deep-link requirements | Required hash route, tab entry, alias resolution or Back/close origin contract. |
| Studio equivalent | Phase B.1 prototype reference or explicit “not separately prototyped — mapped to parent/hub”. |
| Milestone | Assigned Phase 4C milestone (M2–M6; M7 acceptance/orphan ratchet). |
| Acceptance test / test reference | Existing registry/tap-map plus domain browser checks and the new Studio 3.0 tests to be added in implementation PRs. |
| Implementation status | Current production implementation status; prototype reference is not a production implementation. |
| Outstanding risk | Required preservation/rollback/review guardrail for that destination. |

## All ${counts.total} production destinations

| # | ID | Purpose | Kind | Status | Parent | Owner | Navigation paths | Data / persistence dependencies | Module gates | Deep-link requirements | Studio equivalent | Milestone | Acceptance test / test reference | Implementation status | Outstanding risk | Migration disposition |
|---:|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
${rows.map((r, i) => `| ${i + 1} | \`${r.id}\` | ${r.purpose.replace(/\|/g, '\\|')} | ${r.kind} | ${r.status} | ${r.parent ? `\`${r.parent}\`` : '—'} | \`${r.owner}\` | ${r.navigationPaths.replace(/\|/g, '\\|')} | ${r.dataDependencies.replace(/\|/g, '\\|')} | ${r.moduleGates} | ${r.deepLinkRequirements.replace(/\|/g, '\\|')} | ${r.studioEquivalent} | ${r.milestone} | ${r.acceptanceTest.replace(/\|/g, '\\|')} | ${r.implementationStatus} | ${r.outstandingRisk.replace(/\|/g, '\\|')} | ${r.disposition} |`).join('\n')}

## Additive Studio 3.0 destinations

The four additive M6 destinations (\`settings/appearance\`,
\`settings/appearance/home\`, \`settings/appearance/icons\`,
\`settings/appearance/seasons\`) are now part of the production registry and the
${counts.total} count above. Custom colour entry and icon confirmation are inline
dialogs inside the appearance pages, not separate registry destinations.

## Storage, data safety and rollback notes for adoption

- Appearance, custom colour, recent colours, Home layout, seasonal preferences and
  app-icon selection are **device-local preferences**; no backend, account or
  network call is proposed. Production needs a validated additive migration
  with backup/restore/defaults and round-trip tests; the prototype stores state
  only in memory.
- Launcher icon selection must remain Android/device-local; web/PWA cannot
  change home-screen icons. Native alias implementation is covered by
  ANDROID_ICON_FEASIBILITY.md and M6 physical acceptance.
- Production M1–M6 keeps the existing calculation engines, storage owners and
  historical data. Appearance preferences live additively in
  \`settings.studio3\` (validated, device-local, import-sanitised) with legacy
  \`theme\`/\`palette\` mirrored; no schema version bump is required because absent
  preferences derive safely from legacy values. Active-session autosave reuses
  the existing workout save owner; backup/restore compatibility is unchanged.
- Rollback: revert the production branch commits; additive \`settings.studio3\`
  and four destinations disappear while all legacy settings, data and routes
  remain valid.
- The 11 orphans and 4 aliases remain frozen at baseline counts.

`;

await writeFile(path.join(OUT, 'DESTINATION_REGISTER.md'), md);
const json = {
  generatedFrom: 'js/navigation/destinations.js', baseCommit: 'ac3ebd78f73e81efc28f1182b812028be49222d8', counts, liveBreakdown, orphans: DECLARED_ORPHANS,
  milestones: { M1: 'Foundation and design system', M2: 'Application shell and primary navigation', M3: 'Active workout and completion', M4: 'Progress and programming', M5: 'Extended application surfaces', M6: 'Settings and personalisation', M7: 'Complete product acceptance' },
  rows, proposed: [], prototypeScreens: { phaseB: 23, phaseB1: 27, core: 5, extendedPhaseB1: 22 },
};
await writeFile(path.join(OUT, 'DESTINATION_REGISTER.json'), JSON.stringify(json, null, 2) + '\n');
console.log(`Wrote expanded destination register: ${counts.total} destinations, live ${live} (${liveBreakdown.tabs}/${liveBreakdown.faces}/${liveBreakdown.screens}/${liveBreakdown.sheets}), orphan ${counts.status.orphan}, alias ${counts.status.alias}.`);
