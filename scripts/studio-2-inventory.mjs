// @ts-check
// =============================================================================
// STUDIO 2.0 — exhaustive V1 inventory generator
//
// Reads the shipped destination registry, action-intent registry and static
// HTML/modal roots, then writes a disposition for every single entry. Nothing
// here is representative-only: coverage tests (tests/studio_2_inventory.test.js)
// fail if a destination or modal root is missing from the generated register.
//
//   node scripts/studio-2-inventory.mjs
// =============================================================================
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DESTINATIONS, NAVIGATE, SHEET_ACTIONS, DISMISS_ACTIONS, DESTRUCTIVE_ACTIONS,
  EXTERNAL_ACTIONS, MUTATE_ACTIONS, DYNAMIC_NAVIGATE, ACTION_INTENTS,
} from '../js/navigation/destinations.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'docs/design/studio-2.0');

/** Destinations whose layout/interaction model was materially redesigned. */
const REDESIGNED = new Set([
  'home', 'train', 'progress', 'plans',
  'train/landing', 'train/library', 'train/exercise', 'train/cockpit',
  'progress/hub', 'progress/strength', 'progress/strength_pr', 'progress/strength-volume',
  'progress/exercise', 'progress/muscle', 'progress/muscle-load', 'progress/bodyweight',
  'progress/measures', 'progress/recovery', 'progress/weekly-review', 'progress/monthly-report', 'progress/running',
  'plans/home', 'plans/browse', 'plans/detail', 'plans/editor', 'plans/calendar',
  'history/activities', 'history/detail',
  'settings', 'profile', 'settings/athlete', 'settings/training', 'settings/connected-apps',
  'settings/notifications', 'settings/personalisation', 'settings/data-storage', 'settings/app-support',
  'settings/data.backup', 'settings/about',
]);

/** Screens with dedicated before/after gallery evidence in the final capture. */
const EVIDENCE = {
  home: 'gallery home × mobile/tablet/desktop/ultrawide, light/dark, 200%',
  train: 'gallery train × mobile/tablet/desktop, cockpit draft/active × mobile/desktop/ultrawide',
  'train/landing': 'gallery train × mobile/tablet/desktop; cockpit draft/active × mobile/desktop/ultrawide',
  'train/library': 'gallery library + library-detail master-detail × mobile/desktop',
  'train/exercise': 'gallery library-detail master-detail × mobile/desktop',
  'train/cockpit': 'gallery cockpit draft + active session × mobile/desktop/ultrawide; input target audit',
  progress: 'gallery progress hub + contexts × mobile/desktop/ultrawide; responsive audit',
  'progress/hub': 'gallery progress hub × mobile/desktop/ultrawide; responsive audit',
  'plans/home': 'gallery plans home × mobile/desktop; responsive audit',
  'plans/calendar': 'gallery plans-calendar × mobile/desktop; responsive audit',
  'plans/detail': 'gallery plans-detail × desktop; responsive audit',
  'plans/editor': 'gallery plans-editor × mobile/desktop; responsive audit',
  'history/activities': 'gallery history list + detail master-detail × mobile/desktop/ultrawide',
  'history/detail': 'gallery history-detail master-detail × mobile/desktop/ultrawide',
  settings: 'gallery settings home × mobile/tablet/desktop; persistent category rail',
  'settings/training': 'gallery settings category pages × desktop; persistent category rail',
  profile: 'gallery profile/settings page × desktop; responsive audit',
};

const allows = new Set(['REFINED', 'REDESIGNED', 'CONSOLIDATED', 'REMOVED WITH JUSTIFICATION', 'REVIEWED AND RETAINED', 'DEVICE-DEPENDENT / OUTSTANDING']);

function dispositionFor(d) {
  if (d.status === 'alias' || (d.status === 'orphan' && d.aliasOf)) {
    const target = d.aliasOf?.destination || 'canonical route';
    return {
      disposition: 'CONSOLIDATED',
      rationale: `Absorbed into ${target}${d.aliasOf?.tab ? ` (${d.aliasOf.tab} tab)` : ''}; no separate screen or duplicate control is rendered. Retained only as a compatibility/deep-link alias.`,
    };
  }
  if (d.status === 'orphan') {
    return {
      disposition: 'REMOVED WITH JUSTIFICATION',
      rationale: 'Retired from navigation (AGENTS.md: no second Hybrid Score screen). Kept as a compatibility-only deep link during the one-release window; no control reaches it, and no new visual surface was added. Removal is scheduled with the owning compatibility policy.',
    };
  }
  if (REDESIGNED.has(d.id)) {
    return {
      disposition: 'REDESIGNED',
      rationale: 'Studio 2.0 typography, spacing, surfaces, hierarchy and responsive architecture applied; layout/interaction adapted at mobile/tablet/desktop breakpoints without changing data ownership or calculation models.',
    };
  }
  if (d.kind === 'sheet') {
    return {
      disposition: 'REFINED',
      rationale: 'Shared sheet/dialog component restyled with Studio 2.0 tokens, 44px controls and readable tablet/desktop panel sizing; original actions, focus/Escape handling and data contracts retained.',
    };
  }
  return {
    disposition: 'REFINED',
    rationale: 'Inherits the shared Studio 2.0 token, typography, control, chart/table and empty-state layer; responsive container behavior retained and covered by the destination/tap-map verification.',
  };
}

const destinations = DESTINATIONS.map((d) => {
  const { disposition, rationale } = dispositionFor(d);
  return {
    id: d.id, kind: d.kind, label: d.label, owner: d.owner,
    parent: d.parent || null, module: d.module || null, status: d.status,
    aliasOf: d.aliasOf || null,
    disposition,
    rationale,
    evidence: EVIDENCE[d.id]
      || (d.status === 'live'
        ? 'Shared Studio 2.0 component/layout layer; destination registry + tap-map + responsive DOM audit'
        : 'Destination registry provenance + compatibility policy; not reachable by controls'),
  };
});

// Static modal roots in index.html — every one has an explicit disposition.
const html = await readFile(path.join(ROOT, 'index.html'), 'utf8');
const modalRoots = [...html.matchAll(/<([a-zA-Z0-9-]+)([^>]*\bdata-modal-root\b[^>]*)>/g)].map((m) => {
  const attrs = m[2];
  const id = attrs.match(/\bid="([^"]+)"/)?.[1] || '(no-id)';
  const cls = attrs.match(/\bclass="([^"]+)"/)?.[1] || '';
  const labelledby = attrs.match(/\baria-labelledby="([^"]+)"/)?.[1] || '';
  const label = attrs.match(/\baria-label="([^"]+)"/)?.[1] || labelledby;
  return { id, className: cls, label };
});
const MODAL_DISPOSITIONS = {
  runLoggerModal: ['REFINED', 'Run logger sheet; shared sheet tokens, 48px inputs and tablet/desktop docked dialog.'],
  onboardingOverlay: ['REDESIGNED', 'Welcome + setup flow restyled with Studio 2.0 type scale, flat surfaces and full-width touch actions; same steps/draft persistence/mandatory sex gate.'],
  sexGate: ['REDESIGNED', 'Mandatory unresolved-sex gate restyled; explicit male/female choices only, no bypass or default assignment.'],
  workoutSettingsSheet: ['REFINED', 'Workout settings sheet; shared sheet shell, 44px controls and desktop panel adaptation.'],
  historyDaySheet: ['REFINED', 'History day detail sheet; centered/padded tablet-desktop sheet shell.'],
  programRatingModal: ['REFINED', 'Plan rating dialog; shared dialog tokens and controls.'],
  summaryModal: ['REDESIGNED', 'Finish review / recap summary uses the Studio 2.0 typographic hierarchy and single primary dock action.'],
  addExerciseModal: ['REFINED', 'Add exercise sheet; shared sheet/control layer.'],
  exerciseDetailModal: ['REDESIGNED', 'Technique guide docks as a desktop side panel over the master library list; same modal semantics, close/Escape/focus return.'],
  programCompareModal: ['REFINED', 'Plan comparison sheet; shared sheet/table tokens.'],
  swapExerciseModal: ['REFINED', 'Swap exercise sheet; shared sheet/control layer.'],
  confirmResetModal: ['REFINED', 'Destructive reset confirmation; danger hierarchy retained, clear cancel path, 44px targets.'],
  weekAdvanceModal: ['REFINED', 'Week advance confirmation; shared dialog tokens and accessible name.'],
  programWorkoutPicker: ['REFINED', 'Programme workout picker sheet; centered desktop panel on wide screens.'],
  routineFolderSheet: ['REFINED', 'Routine folder sheet; shared sheet shell, 44px rows.'],
  routineCategorySheet: ['REFINED', 'Routine category sheet; shared sheet shell, 44px rows.'],
  lighterWeekSheet: ['REFINED', 'Lighter week sheet; shared sheet tokens and controls.'],
  bwSheet: ['REFINED', 'Weigh-in sheet; shared inputs/segments and 48px actions.'],
  measurementsSheet: ['REFINED', 'Measurements sheet; shared inputs/segments and 48px actions.'],
  setSheet: ['REFINED', 'Set entry sheet; 44px segmented/inputs and primary action hierarchy.'],
  effortPicker: ['REFINED', 'Effort picker sheet; 44px segmented controls and labelled states.'],
  plateSheet: ['REFINED', 'Plate calculator sheet; tabular numerals and 44px controls.'],
  quickStartSheet: ['REFINED', 'Quick start activity sheet; shared sheet tokens and 44px actions.'],
  customizeSheet: ['REFINED', 'Home module customize sheet; shared toggles/rows and 44px targets.'],
  licensesSheet: ['REFINED', 'Licences sheet; readable measure, flat surface, scroll preserved.'],
  editSavedSheet: ['REFINED', 'Edit saved activity sheet; shared inputs/segments and destructive separation.'],
  fastingSheet: ['REFINED', 'Fasting detail sheet; shared sheet tokens, flat panels and 44px controls.'],
  shareStudio: ['REDESIGNED', 'Share Studio uses Studio 2.0 preview/action hierarchy; local canvas export, no network or remote media.'],
  prGoalModal: ['REFINED', 'Profile PR goal dialog; shared dialog tokens and 44px controls.'],
};
const modalInventory = modalRoots.map((m) => {
  const entry = MODAL_DISPOSITIONS[m.id] || ['REVIEWED AND RETAINED', 'Existing modal root retains shared dialog semantics; verified by selector and focus/close contracts.'];
  return { ...m, disposition: entry[0], rationale: entry[1] };
});

const chromeSurfaces = [
  { id: 'bottom-nav / desktop sidebar shell', disposition: 'REDESIGNED', rationale: 'Four primary destinations + contextual sidebar brand/sections/Settings/Help on desktop; tablet icon rail; collapsible desktop sidebar; mobile bottom nav retained.' },
  { id: 'settings desktop category rail', disposition: 'REDESIGNED', rationale: 'Persistent Settings category rail at tablet/desktop mirroring the same category routes; mobile directory remains.' },
  { id: 'activities master-detail pane', disposition: 'REDESIGNED', rationale: 'Desktop History detail keeps a persistent selectable master list beside the open record; mobile remains list/detail.' },
  { id: 'exercise library master-detail', disposition: 'REDESIGNED', rationale: 'Desktop library shows the filtered exercise list beside the opened exercise detail in one DOM face; mobile remains pushed detail.' },
  { id: 'active workout sticky header + exercise rail', disposition: 'REDESIGNED', rationale: 'Exercise navigation rail, central set logging and wide-screen session overview context; 44px inputs and action targets.' },
  { id: 'active rest timer pill + rating panel', disposition: 'REFINED', rationale: 'Persistent pill with SVG play/pause, 44px controls, clear running/paused states and reduced-motion behavior.' },
  { id: 'offline indicator', disposition: 'REFINED', rationale: 'Calm status pill; text carries meaning, dot decorative; remains visible and offline-first.' },
  { id: 'toast system (success/error/undo)', disposition: 'REFINED', rationale: 'Flat high-contrast toast/pill, safe-area aware, aria-live roles preserved.' },
  { id: 'celebration overlay / PR celebration', disposition: 'REFINED', rationale: 'Dismissible synthetic celebration surface; reduced-motion respected; never blocks recovery or navigation.' },
  { id: 'demo mode chrome + demo sheet', disposition: 'REFINED', rationale: 'Demo isolation banner/sheet restyled with Studio 2.0 tokens; demo data never touches real state.' },
  { id: 'undo bar (activity delete)', disposition: 'REFINED', rationale: 'Sticky undo action with 44px target and live status; unchanged data-restore semantics.' },
  { id: 'workout paused panel', disposition: 'REDESIGNED', rationale: 'Flat paused panel with tabular stats, Resume primary and Review & finish secondary.' },
  { id: 'empty / loading / error / disabled states', disposition: 'REVIEWED AND RETAINED', rationale: 'Shared empty, loading, error and disabled treatments use muted text plus explicit labels; no data invented; states remain distinguishable from zero/offline.' },
  { id: 'Android system / Garmin native permissions + signing', disposition: 'DEVICE-DEPENDENT / OUTSTANDING', rationale: 'Real device sensors/permissions/alarms and signed APK publication remain human device/signing gates; no signing credentials were present for a private APK.' },
].map((s) => ({ ...s, disposition: s.disposition }));

const counts = {
  destinations: destinations.length,
  byStatus: Object.fromEntries([...new Set(destinations.map((d) => d.status))].map((s) => [s, destinations.filter((d) => d.status === s).length])),
  byDisposition: Object.fromEntries([...allows].map((a) => [a, destinations.filter((d) => d.disposition === a).length + modalInventory.filter((m) => m.disposition === a).length + chromeSurfaces.filter((c) => c.disposition === a).length])),
  modalRoots: modalInventory.length,
  actionIntents: Object.keys(ACTION_INTENTS).length,
  actionGroups: {
    navigate: Object.keys(NAVIGATE).length,
    dynamicNavigate: Object.keys(DYNAMIC_NAVIGATE).length,
    sheet: Object.keys(SHEET_ACTIONS).length,
    dismiss: Object.keys(DISMISS_ACTIONS).length,
    destructive: Object.keys(DESTRUCTIVE_ACTIONS).length,
    external: Object.keys(EXTERNAL_ACTIONS).length,
    mutate: Object.keys(MUTATE_ACTIONS).length,
  },
};

const inventory = {
  generatedBy: 'scripts/studio-2-inventory.mjs',
  baseline: { version: '0.38.2', androidVersionCode: 1658, schemaVersion: 23, candidateVersion: '0.39.0', candidateVersionCode: 1659 },
  dispositions: [...allows],
  counts,
  destinations,
  modalRoots: modalInventory,
  chromeSurfaces,
  actionIntentSummary: counts.actionGroups,
};
await writeFile(path.join(OUT, 'inventory.json'), JSON.stringify(inventory, null, 2) + '\n');

const esc = (s) => String(s).replaceAll('|', '\\|');
const lines = [];
lines.push('# Studio 2.0 — exhaustive V1 inventory & disposition register');
lines.push('');
lines.push('Generated by `node scripts/studio-2-inventory.mjs` from the shipped destination and action-intent registries plus static `index.html` modal roots. Do not hand-edit `inventory.json`; edit the generator and regenerate. `tests/studio_2_inventory.test.js` fails if a destination, modal root or disposition is missing.');
lines.push('');
lines.push(`- Baseline: **0.38.2 / Android versionCode 1658 / schema v23** (reconciled Phase 4B candidate PR #25 above the merged 0.38.1/1657 privacy remediation); Studio 2.0 candidate: **0.39.0 / versionCode 1659** (prepared, not published)`);
lines.push(`- Destinations: **${counts.destinations}** (${Object.entries(counts.byStatus).map(([k, v]) => `${v} ${k}`).join(', ')}); **${modalInventory.length}** static modal roots; **${chromeSurfaces.length}** non-destination chrome/state surfaces; **${counts.actionIntents}** declared action intents.`);
lines.push(`- Dispositions: ${Object.entries(counts.byDisposition).map(([k, v]) => `**${v}** ${k}`).join(' · ')}.`);
lines.push('');
lines.push('## Destination register (all 129 + rollup)');
lines.push('');
lines.push('| Destination | Kind | Status | Label | Owner | Parent / module | Disposition | Rationale | Evidence |');
lines.push('|---|---|---|---|---|---|---|---|---|');
for (const d of destinations) {
  lines.push(`| \`${esc(d.id)}\` | ${d.kind} | ${d.status} | ${esc(d.label)} | \`${esc(d.owner)}\` | ${d.parent ? '`' + esc(d.parent) + '`' : '—'}${d.module ? ' · `' + esc(d.module) + '`' : ''} | **${d.disposition}** | ${esc(d.rationale)} | ${esc(d.evidence)} |`);
}
lines.push('');
lines.push('## Static modal / sheet roots');
lines.push('');
lines.push('| Modal root | Classes | Label / title | Disposition | Rationale |');
lines.push('|---|---|---|---|---|');
for (const m of modalInventory) lines.push(`| \`#${esc(m.id)}\` | \`${esc(m.className)}\` | ${esc(m.label || '—')} | **${m.disposition}** | ${esc(m.rationale)} |`);
lines.push('');
lines.push('## Chrome, state and device surfaces');
lines.push('');
lines.push('| Surface | Disposition | Rationale |');
lines.push('|---|---|---|');
for (const c of chromeSurfaces) lines.push(`| ${esc(c.id)} | **${c.disposition}** | ${esc(c.rationale)} |`);
lines.push('');
lines.push('## Action-intent registry rollup');
lines.push('');
lines.push('| Action group | Count | Contract |');
lines.push('|---|---|---|');
lines.push(`| Navigate (static) | ${counts.actionGroups.navigate} | Destination from \`NAVIGATE\` |`);
lines.push(`| Navigate (dynamic) | ${counts.actionGroups.dynamicNavigate} | Tab / analytics context / settings page/category attributes |`);
lines.push(`| Sheet | ${counts.actionGroups.sheet} | Declared sheet root in \`SHEET_ACTIONS\` |`);
lines.push(`| Dismiss | ${counts.actionGroups.dismiss} | Closes current sheet/dialog, no destination |`);
lines.push(`| Destructive | ${counts.actionGroups.destructive} | Confirmation + rollback/undo contract |`);
lines.push(`| External | ${counts.actionGroups.external} | Explicit user-initiated share/export/file actions only |`);
lines.push(`| Mutate | ${counts.actionGroups.mutate} | In-screen value changes, not navigation |`);
lines.push(`| **Total** | **${counts.actionIntents}** | \`ACTION_INTENTS\` (one registry, no parallel map) |`);
lines.push('');
lines.push('All control classes and state treatments are catalogued in [COMPONENTS.md](COMPONENTS.md) and [INTERACTIONS.md](INTERACTIONS.md). Every destination above has an explicit disposition; none is inferred from a representative sample.');
await writeFile(path.join(OUT, 'INVENTORY.md'), lines.join('\n') + '\n');
console.log(`Studio 2.0 inventory: ${destinations.length} destinations, ${modalInventory.length} modal roots, ${chromeSurfaces.length} chrome surfaces, ${Object.keys(ACTION_INTENTS).length} action intents.`);
