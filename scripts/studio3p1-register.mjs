// @ts-check
// =============================================================================
// STUDIO 3.0 — Phase B.1 destination-level migration register generator
//
// Reads the production registry (js/navigation/destinations.js), never edits
// production files, and writes a reviewable register for every production
// destination under docs/design/studio-3.0/phase-b.1/.
//
//   node scripts/studio3p1-register.mjs
// =============================================================================
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DESTINATIONS, DECLARED_ORPHANS, MODULE_GATES } from '../js/navigation/destinations.js';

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

// Explicit mapping to B.1 prototype routes. `null` means "not separately
// prototyped; capability retained in production and design mapped to parent".
const EXACT = {
  'home': 'home', 'train': 'train', 'progress': 'progress', 'plans': 'plans', 'settings': 'settings',
  'profile': 'profile', 'settings/athlete': 'profile',
  'settings/personalisation': 'settings (preserved) + appearance entry',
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

const REFINED = new Set(['home', 'train', 'progress', 'plans', 'settings', 'profile', 'settings/athlete', 'settings/personalisation', 'settings/once.look',
  'train/landing', 'train/library', 'train/exercise', 'train/cockpit', 'progress/hub', 'progress/strength', 'progress/strength_pr',
  'progress/strength-metric', 'progress/strength-volume', 'progress/exercise', 'progress/muscle', 'progress/muscle-load', 'progress/set-effort',
  'progress/bodyweight', 'progress/measures', 'progress/weekly-review', 'progress/monthly-report', 'progress/year-review', 'progress/recovery',
  'progress/recovery-metric', 'progress/recovery-metrics', 'progress/recovery-performance', 'progress/training-load', 'progress/running',
  'progress/running-metric', 'progress/run-performance', 'progress/projections', 'plans/home', 'plans/browse', 'plans/detail', 'plans/editor',
  'plans/calendar', 'history/activities', 'history/detail', 'finish', 'run-live', 'share', 'backup', 'settings/data.backup']);

function disposition(d) {
  if (d.status === 'alias') return 'Preserve alias exactly';
  if (d.status === 'orphan') return 'Preserve orphan (ratchet; not promoted or removed)';
  if (d.id === 'settings') return 'Extend entry point (add Appearance & Personalisation row)';
  if (d.id.startsWith('settings/') && d.id !== 'settings/personalisation' && d.id !== 'settings/once.look') return 'Preserve existing settings destination; visual shell only';
  if (d.id === 'settings/personalisation' || d.id === 'settings/once.look') return 'Preserve existing destination; link to new Appearance entry';
  if (d.id === 'sheet/customize') return 'Preserve route during transition; replace sheet with Home customise after approval';
  if (REFINED.has(d.id)) return 'Refine visual shell / layout in place';
  return 'Restyle in place; no capability or route removal';
}
function prototypeMapping(d) {
  if (d.status === 'alias') {
    const dest = d.aliasOf && d.aliasOf.destination ? d.aliasOf.destination : null;
    return dest ? `Alias of ${dest} (preserved)` : 'Alias (preserved)';
  }
  if (d.status === 'orphan') return EXACT[d.id] || 'Not separately prototyped (orphan preserved in registry)';
  return EXACT[d.id] || 'Not separately prototyped — mapped to parent B.1 screen';
}
function risk(d) {
  if (d.status === 'orphan') return 'Do not silently revive or delete; keep ratchet count at 11 until separately approved.';
  if (d.status === 'alias') return 'Back/deep-link targets must stay on the canonical destination.';
  if (d.kind === 'sheet' && d.id.includes('backup')) return 'Data-safety semantics unchanged; backup validation/confirmation copy must remain.';
  if (d.id.includes('recovery') || d.id.includes('training-load')) return 'Recovery/readiness estimates must keep source labels and missing-data states.';
  if (d.id.includes('progress') || d.id.includes('strength') || d.id.includes('running')) return 'Period/metric semantics and estimate labels must stay identical; no new calculations in B.1 prototype.';
  if (d.id.includes('cockpit') || d.id.startsWith('sheet/')) return 'Active-session data safety, autosave/resume and Undo semantics are production requirements — not implemented by prototype.';
  if (d.id.startsWith('settings/')) return 'Existing stored preferences stay on their current owners; no schema migration in prototype.';
  if (d.id === 'plans/editor') return 'Programme save/discard must keep production persistence validation and rollback.';
  return 'Visual/layout change only. Verify Back, focus return and module gate after implementation.';
}
function capability(d) {
  if (d.status === 'alias') return 'No separate capability; canonical destination renders.';
  if (d.status === 'orphan') return 'Latent capability preserved in code; not exposed by B.1.';
  if (d.kind === 'tab') return 'Primary destination; four bottom destinations unchanged on mobile.';
  if (d.kind === 'sheet') return 'Overlay/selection/destructive flow retained; icon/theme chrome may change.';
  if (d.kind === 'face') return 'Sub-view of tab; parent/back chain preserved.';
  if (d.id.startsWith('progress/')) return 'Analytics, records, trends/drilldowns and honest estimates preserved.';
  if (d.id.startsWith('settings/')) return 'Stored setting ownership and validation preserved.';
  return 'Full production capability expected; prototype shows representative subset where noted.';
}
const rows = DESTINATIONS.map((d) => ({
  id: d.id, kind: d.kind, status: d.status, label: d.label, owner: d.owner, parent: d.parent || null, module: d.module || null,
  prototype: prototypeMapping(d), disposition: disposition(d), capability: capability(d), risk: risk(d),
}));

const proposed = [
  { id: 'settings/appearance', parent: 'settings', disposition: 'Proposed new destination (not in production registry)', mapping: 'appearance', notes: 'Appearance & Personalisation: Follow system/Light/Dark/AMOLED black, 12 accents + custom, neutral/tinted surfaces, links to Home customise, app icon and seasonal themes. Additive route; no existing route renamed.' },
  { id: 'settings/appearance/home', parent: 'settings/appearance', disposition: 'Proposed new destination (not in production registry)', mapping: 'home-customise', notes: 'Readiness mode, preferred performance metrics, reorder/hide optional sections with accessible buttons, restore defaults. Replaces the need to reach Home customise only from a sheet; old sheet retained during transition.' },
  { id: 'settings/appearance/icons', parent: 'settings/appearance', disposition: 'Proposed new destination (not in production registry)', mapping: 'icons', notes: 'Device-local launcher icon selection. Requires Android activity-alias implementation (see ANDROID_ICON_FEASIBILITY.md); never changes automatically.' },
  { id: 'settings/appearance/seasons', parent: 'settings/appearance', disposition: 'Proposed new destination (not in production registry)', mapping: 'seasons', notes: 'Optional seasonal themes: Off default, Automatic/Always on, Preview, accent override, intensity, animations, show during workouts, restore. Additive preference namespace only.' },
  { id: 'sheet/custom-colour', parent: 'settings/appearance', disposition: 'Proposed new sheet (not in production registry)', mapping: 'custom colour sheet in appearance', notes: 'Custom HEX/colour picker/recent/reset/apply/cancel. Could be a sheet to reuse existing overlay pattern; accessibility and invalid input states specified.' },
  { id: 'sheet/icon-confirm', parent: 'settings/appearance/icons', disposition: 'Proposed confirmation dialog (not in production registry)', mapping: 'icon confirm dialog in icons', notes: 'Confirmation before changing launcher icon, with fallback and no automatic change during active workout/GPS.' },
];

const statusLine = `Production registry at baseline 2ec21376c4e55dc8bc4756ee48a6ed254dbc1d3f: **${counts.total} declared destinations** = **${live} live** (${liveBreakdown.tabs} tabs, ${liveBreakdown.faces} faces, ${liveBreakdown.screens} screens, ${liveBreakdown.sheets} sheets) + **${counts.status.orphan || 0} orphan** + **${counts.status.alias || 0} alias** + **${counts.status.retired || 0} retired**.`;

let md = `# Studio 3.0 Phase B.1 — Destination-level migration register

Generated by \`scripts/studio3p1-register.mjs\` from the production registry
\`js/navigation/destinations.js\`. **No production destination, manifest, schema or
runtime file is changed by Phase B.1.** This is the adoption map for review.

## Reconciled registry inventory

${statusLine}

- Declared module gates: \`${MODULE_GATES.join('`, `')}\`.
- Declared orphan ratchet (\`DECLARED_ORPHANS\`, ${DECLARED_ORPHANS.length}): ${DECLARED_ORPHANS.map((id) => `\`${id}\``).join(', ')}.
- Every declared production destination below is retained. No capability is
  silently removed: \`Preserve alias\`, \`Preserve orphan\` and
  \`Restyle/refine in place\` are the only dispositions in this phase.

## Prototype screen-count reconciliation (23 vs 24)

- **Phase B (commit \`2ec21376\`)** had **23 prototype screens**: 5 core
  (Home, Train, Active, Progress, Plans) + 18 extended (Activity History, Strength
  detail, Running detail, Exercise Library, Exercise detail, Finish, Live GPS run,
  Share Studio, Program editor, Recovery dashboard, Recovery metric detail, Daily
  check-in, Settings, Profile editor, Connected apps, Backup & restore, Onboarding
  & restore entry, Component kit). The workbench's own \`CORE_SCREENS +
  EXTRA_SCREENS\` list is the source of truth and totals 23.
- The Phase B \`PARITY_AUDIT.md\` line "24 full screens (5 core + 19 extended)"
  was an arithmetic/documentation error (it counted an extra extended entry that
  is not in the workbench list). It is corrected here without modifying the
  preserved Phase B evidence directory.
- **Phase B.1** adds four extended screens — **Appearance & Personalisation**,
  **Customise Home**, **App icon selection**, **Seasonal themes** — giving
  **27 prototype screens** (5 core + 22 extended). Every Phase B screen is retained.

## Disposition legend

| Disposition | Meaning |
|---|---|
| Preserve alias exactly | Alias remains a pointer to its canonical destination. |
| Preserve orphan (ratchet; not promoted or removed) | Orphan count stays 11; no new links are added by B.1. |
| Extend entry point | Existing destination keeps identity and gains one entry row. |
| Preserve existing destination; link to new Appearance entry | Existing stored settings and route remain; optional shortcut only. |
| Preserve route during transition; replace sheet after approval | Phase B.1 prototype uses the dedicated Home customise screen; production sheet stays until implementation approval. |
| Refine visual shell / layout in place | Same route, parent, capability and stored data; B.1 visual hierarchy/typography/spacing changes. |
| Restyle in place; no capability or route removal | Same route and capability; only tokens/container simplification apply. |

## All ${counts.total} production destinations

| # | Destination ID | Kind | Status | Label | Parent | Owner | B.1 prototype coverage | Migration disposition | Risk / guardrail |
|---:|---|---|---|---|---|---|---|---|---|
${rows.map((r, i) => `| ${i + 1} | \`${r.id}\` | ${r.kind} | ${r.status} | ${r.label.replace(/\|/g, '\\|')} | ${r.parent ? `\`${r.parent}\`` : '—'} | \`${r.owner}\` | ${r.prototype} | ${r.disposition} | ${r.risk} |`).join('\n')}

## Proposed additive destinations for production implementation (not yet registered)

These are **not** production destinations in Phase B.1 and must not be counted
in the ${counts.total} registry total until a future approved implementation adds
them with tests, parent/back declarations and touch-target coverage.

| Proposed ID | Parent | Prototype coverage | Notes |
|---|---|---|---|
${proposed.map((p) => `| \`${p.id}\` | \`${p.parent}\` | ${p.mapping} | ${p.disposition}. ${p.notes} |`).join('\n')}

## Storage and data-safety notes for adoption

- Appearance, custom colour, recent colours, Home layout, seasonal preferences and
  app-icon selection are **device-local preferences**; no new backend, account or
  network call is proposed. Production must add a validated, versioned additive
  schema migration with backup/restore/defaults; the prototype only stores its
  state in \`window.__PF_SESSION\` in memory.
- Launcher icon selection must be Android-local and separate from appearance
  preferences; iOS/PWA browsers cannot programmatically change the home-screen icon.
- Active-session autosave/resume/Undo, backup/restore and programme persistence are
  shown as interaction prototypes only; production implementation needs its own
  validation, migration, backup and round-trip tests.
- The 11 orphans and 4 aliases remain frozen at their Phase B baseline counts.
`;

await writeFile(path.join(OUT, 'DESTINATION_REGISTER.md'), md);
const json = {
  generatedFrom: 'js/navigation/destinations.js', baseCommit: '2ec21376c4e55dc8bc4756ee48a6ed254dbc1d3f', counts, liveBreakdown,
  orphans: DECLARED_ORPHANS, rows, proposed, prototypeScreens: { phaseB: 23, phaseB1: 27, core: 5, extendedPhaseB1: 22 },
};
await writeFile(path.join(OUT, 'DESTINATION_REGISTER.json'), JSON.stringify(json, null, 2) + '\n');
console.log(`Wrote destination register: ${counts.total} destinations, live ${live} (${liveBreakdown.tabs}/${liveBreakdown.faces}/${liveBreakdown.screens}/${liveBreakdown.sheets}), orphan ${counts.status.orphan}, alias ${counts.status.alias}.`);
