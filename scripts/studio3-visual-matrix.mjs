// @ts-check
// =============================================================================
// STUDIO 3.0 — Phase 4C visual acceptance matrix generator
//
// Produces docs/design/studio-3.0/phase-4c/VISUAL_ACCEPTANCE_MATRIX.md from the
// canonical destination register + curated corrective-pass notes. Run after
// the final evidence gallery so counts and limitations are honest.
//
//   node scripts/studio3-visual-matrix.mjs [--gallery=<absolute dir>] [--out=<file>]
// =============================================================================
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = new Set(process.argv.slice(2));
const argValue = (name) => [...args].find((a) => a.startsWith(`${name}=`))?.slice(name.length + 1) || '';
const register = JSON.parse(readFileSync(path.join(ROOT, 'docs/design/studio-3.0/phase-b.1/DESTINATION_REGISTER.json'), 'utf8'));
const galleryDir = argValue('--gallery');
const outFile = argValue('--out')
  ? path.resolve(argValue('--out'))
  : path.join(ROOT, 'docs/design/studio-3.0/phase-4c/VISUAL_ACCEPTANCE_MATRIX.md');
let galleryStats = '';
if (galleryDir) {
  try {
    const manifest = JSON.parse(readFileSync(path.join(galleryDir, 'manifest.json'), 'utf8'));
    const shownDir = galleryDir.startsWith(os.homedir()) ? `~${galleryDir.slice(os.homedir().length)}` : galleryDir;
    galleryStats = `Fresh local gallery (outside Git): \`${shownDir}/index.html\` — ${manifest.counts.images} images / ${(manifest.counts.bytes / 1024 / 1024).toFixed(2)} MiB, generated ${manifest.generatedAt} from synthetic fixture (\`${manifest.fixture}\`). Capture issues: ${manifest.failures.length}.`;
  } catch { /* gallery optional */ }
}

/** @type {Record<string, { reference:string, implementation:string, differences:string, action:string, evidence:string, limits:string }>} */
const CURATED = {
  home: {
    reference: 'Phase B.1 mobile hierarchy (readiness → Today → pinned week → modules) and desktop dashboard (b1-27-screens, compare-home, desktop-tablet, home-states).',
    implementation: 'Brand mark + wordmark header; protected Daily readiness card above Today (with honest no-check-in prompt when no signals exist); flat Today surface card; weekly calendar pinned directly below Today; canonical unified Home order/visibility; flat module cards (Coaching, Recovery details, Performance metrics, stack/recent, etc.); B.1 typography/control layer.',
    differences: 'Desktop groups readiness/Today/week in the left lane and modules in the right lane (reference places Today in the right lane); readiness displays the real production readiness model/prompt rather than prototype mock 82; exact spacing/type sizes are close but not pixel-identical.',
    action: 'Replaced legacy Home presentation layer with B.1 surface/hierarchy CSS; added protected readiness mount + empty-state prompt; unified Studio 3 grouped controls and Customise Home on settings.ui.home; removed duplicate Studio 3 section state; pinned week in render/normalize/import.',
    evidence: 'scripts/home-today-browser-check.mjs; scripts/v7-home-train-browser-check.mjs; scripts/studio3-browser-check.mjs; scripts/studio3-home-browser-check.mjs; scripts/customize-browser-check.mjs; tests/studio3_home_corrective.test.js; gallery Home mobile/tablet/desktop dark+light.',
    limits: 'Readiness copy/data depends on real wellness/wearable data; no fabricated score is shown for a no-check-in profile.',
  },
  train: {
    reference: 'Phase B.1 Train landing: compact head, flat Today session card, schedule/quick actions, quiet preparation and secondary ways (b1-27-screens, desktop-tablet).',
    implementation: 'Compact Train head/date, flat Today card, past/next prescription list styling, flat way rows, quick activity tiles, compact preparation disclosure, library/recent rows; shared B.1 header/card/control layer.',
    differences: 'Production keeps its existing section order (Today → choose another → preparation → more ways → quick log/library/recent) rather than the prototype Today/History tabs and quick-start placement above details; controls and behaviors are production-owned.',
    action: 'Applied B.1 card/heading/row/action styling without changing Train navigation, logging, schedule or destination owners.',
    evidence: 'scripts/train-landing-browser-check.mjs; scripts/v7-home-train-browser-check.mjs; scripts/ux-active-workout-browser-check.mjs; gallery Train mobile/tablet/desktop.',
    limits: 'Not a pixel clone of the prototype landing composition; section order remains production.',
  },
  active: {
    reference: 'Phase B.1 active logger: calm top bar, focused exercise card, suggestion block, large inputs, readable set ledger, 44px controls, 320/200% reflow (b1-27-screens, logger-gallery).',
    implementation: 'Opaque bordered sticky session chrome; flat exercise cards and suggestion/technique blocks; larger input fields and next-set tint; calmer ledger rows and rail; subdued rest/active states; compact spacing budgets.',
    differences: 'Production retains its multi-row set table and Use-suggestion interaction rather than the prototype single-set focused logger; the production logger has more controls (per-row RPE/RIR, plate/load modes, superset/unilateral tools) that remain required.',
    action: 'Restyled cockpit presentation, fixed sticky chrome opacity for readability/contrast tests, kept all logging/rest/progression behavior intact; hardened autosave/completion guards with added regression coverage.',
    evidence: 'scripts/ux-active-workout-browser-check.mjs; scripts/wlc05-effort-browser-check.mjs; scripts/independent-side-effort-browser-check.mjs; scripts/finish-review-browser-check.mjs; scripts/active-reliability-browser-check.mjs; gallery Active mobile/tablet/desktop.',
    limits: 'Interaction model differs from prototype focused logger by design (no training behavior change); prototype keyboard-only focused flow not adopted.',
  },
  progress: {
    reference: 'Phase B.1 Progress: compact head, pill period/focus controls, flat momentum chart card, pinned exercises/records, full-width supporting bands (b1-27-screens, desktop-tablet).',
    implementation: 'Compact hub head/subtitle; 44px surface controls; action-filled selected period chip; flat hero card without glow, larger metric value, segmented metric pills, summary tiles; pinned rail beside hero; full-width records and training map; corrected desktop grid to avoid narrow letter-wrapping columns; B.1 flat band/chart styling.',
    differences: 'Prototype headline metric tiles are replaced by production hero metric pills + summary tiles + analytical bands; production header retains units/method/share/customise controls; exact band composition/values are production owners.',
    action: 'Rewrote Progress presentation CSS/grid; fixed desktop three-column squeeze; removed gradients; raised metric/focus controls to 44px; added readable chart/label tokens.',
    evidence: 'scripts/progress-hub-browser-check.mjs; scripts/contrast-audit.mjs; scripts/theme-visibility-browser-check.mjs; gallery Progress mobile/tablet/desktop + responsive matrix.',
    limits: 'Headline-tile strip from prototype is not recreated as separate duplicated data; analytics semantics remain authoritative.',
  },
  plans: {
    reference: 'Phase B.1 Plans: compact header, flat active plan card, progression timeline, schedule/day panel, insight and clear program actions (b1-27-screens, desktop-tablet).',
    implementation: 'Compact Plans head/actions and tabs; flat active plan card with compact elapsed pill, schedule tiles, progress rail, stats and actions; flat Plans overview/training block panels; B.1 cards/buttons/rows; program builder day cards restyled.',
    differences: 'Prototype 8-week node timeline, separate schedule/insight composition and phase chips are only partially represented by production’s active-plan progress rail/overview block; copy is Program/Programs as required.',
    action: 'Applied B.1 hierarchy/surface styling to Plans home, active banner, calendar, detail and editor; updated stale Programme assertions to Program terminology without removing behavioural checks.',
    evidence: 'scripts/plans-active-banner-browser-check.mjs; scripts/plans-studio-browser-check.mjs; scripts/plans-3-browser-check.mjs; scripts/program-editor-browser-check.mjs; gallery Plans mobile/tablet/desktop.',
    limits: 'Production data/overview ownership retained instead of duplicating prototype timeline model; sub-screens inherit shared layer.',
  },
  history: {
    reference: 'Phase B.1 History/Activity history (b1-27-screens).',
    implementation: 'Shared B.1 typography, flat cards/rows, controls, spacing and dark/light tokens; existing History layout/owners preserved.',
    differences: 'Prototype-specific History composition (summary tiles/calendar emphasis) not fully re-composed in this pass.',
    action: 'Shared corrective visual layer; verified navigation/Back/filters still pass existing History checks.',
    evidence: 'scripts/activity-history-browser-check.mjs; gallery History mobile/tablet/desktop.',
    limits: 'Deep-list layout remains production legacy structure under the shared Studio 3.0 surface layer.',
  },
  library: {
    reference: 'Phase B.1 Exercise Library and Exercise detail (b1-27-screens).',
    implementation: 'Shared B.1 tokens/cards/headers/controls, tablet/desktop multi-column grid rules retained.',
    differences: 'Prototype search/row density and detail composition not fully recreated; production catalogue/guides ownership preserved.',
    action: 'Shared layer; checked responsive grid and 44px rows remain intact.',
    evidence: 'scripts/exercise-library-browser-check.mjs; scripts/exercise-picker-browser-check.mjs; gallery Library mobile/tablet/desktop.',
    limits: 'Detailed sub-layout parity not claimed.',
  },
  running: {
    reference: 'Phase B.1 Running detail / live run (b1-27-screens, logger-gallery run-live).',
    implementation: 'Shared B.1 token/control layer applied; quick-start/GPS/native behavior preserved.',
    differences: 'Prototype route/map art and running detail composition are not pixel-identical; production GPS/native limits remain.',
    action: 'Shared layer; GPS/native paths untouched; existing run checks pass.',
    evidence: 'scripts/active-run-browser-check.mjs; scripts/run-* and GPS tests; gallery Running capture.',
    limits: 'Live GPS route capture depends on platform and remains a physical-device gate.',
  },
  recovery: {
    reference: 'Phase B.1 Recovery, Daily check-in and recovery metric screens (b1-27-screens).',
    implementation: 'Home protected readiness card + optional Recovery details card; shared flat cards, typography and controls on recovery surfaces.',
    differences: 'Prototype recovery hero/metric layout not fully re-composed; production analytics/readiness owners preserved.',
    action: 'Readiness separated from optional recovery details; honest prompt for no check-in; shared styling.',
    evidence: 'scripts/recovery-intelligence-browser-check.mjs; scripts/home-today-browser-check.mjs; gallery Recovery/check-in.',
    limits: 'Data availability states (no wearable/limited signal) intentionally show production’s honest states rather than mock numbers.',
  },
  settings: {
    reference: 'Phase B.1 Settings and Appearance & Personalisation (b1-27-screens, desktop-tablet).',
    implementation: 'Flat Settings cards/rows, compact header, B.1 controls and spacing; Appearance pages use flat cards, accent swatches, live preview, desktop multi-column layout.',
    differences: 'Settings retains production sections/owners and some legacy row internals; prototype component kit is not a wholesale replacement.',
    action: 'Shared B.1 layer + Settings/Appearance CSS refinements; existing settings navigation, persistence and validation unchanged.',
    evidence: 'scripts/settings-nav-browser-check.mjs; scripts/settings-* checks; scripts/studio3-browser-check.mjs; gallery Settings/Appearance.',
    limits: 'Per-page legacy internals remain under the shared layer.',
  },
  'settings/appearance': {
    reference: 'Phase B.1 Appearance & Personalisation (b1-27-screens, desktop-tablet).',
    implementation: 'Live preview, flat cards, selected chips, accent swatches/custom panel, grouped personalisation links; B.1 typography and desktop two-column page grid.',
    differences: 'Prototype preview card content is illustrative; production preview uses real token application and icon set; fine spacing differs.',
    action: 'Unified Home customisation, pinned week, honest no-check-in readiness and preview-only/native icon clarity; desktop grid refinement.',
    evidence: 'scripts/studio3-browser-check.mjs; scripts/studio3-home-browser-check.mjs; Android instrumented launcher tests; gallery Appearance mobile/tablet/desktop/AMOLED.',
    limits: 'Launcher icon changes remain Android-device-only and require physical Pixel acceptance; PWA preview only.',
  },
  'settings/appearance/home': {
    reference: 'Phase B.1 Customise Home (b1-27-screens).',
    implementation: 'Grouped canonical sections with pinned week, show/hide switches, keyboard reorder controls, readiness mode/metrics controls, restore defaults; consistent with Customise Home sheet.',
    differences: 'Grouped rows condense multiple legacy cards (recent activity + recent PRs) into one section; advanced modules remain in the Customise Home sheet.',
    action: 'Single canonical ui.home source; removed duplicate Studio 3 section arrays; import normalisation pins week; controls at 44px.',
    evidence: 'scripts/studio3-browser-check.mjs; scripts/studio3-home-browser-check.mjs; scripts/customize-browser-check.mjs; tests/studio3_home_corrective.test.js.',
    limits: 'No drag-and-drop; explicit up/down buttons are the accessible reorder path.',
  },
  'settings/appearance/icons': {
    reference: 'Phase B.1 App icon (b1-27-screens, icon-gallery).',
    implementation: 'Nine original icon previews, mask tabs, monochrome preview, honest web preview-only mode, native Android mode via verified bridge, restore Original.',
    differences: 'Icon art/mask preview approximation uses existing production assets; Android themed-icon rendering depends on launcher/Android version.',
    action: 'Rewrote native bridge (MATCH_DISABLED_COMPONENTS, atomic API 33+, sequential fallback, verify/rollback, corrupt-pref repair, direct MainActivity aliases); removed LauncherIconActivity trampoline.',
    evidence: 'android/app/src/androidTest/java/app/openhybrid/android/Studio3LauncherIconInstrumentedTest.kt (API 36 emulator); scripts/studio3-browser-check.mjs; gallery Icons capture.',
    limits: 'Physical Pixel 8 Pro launcher/pinned-shortcut behaviour remains a human acceptance gate; web cannot change launcher icon.',
  },
  'settings/appearance/seasons': {
    reference: 'Phase B.1 Seasonal themes (seasonal-gallery, b1-27-screens).',
    implementation: 'Off-default seasonal controls, automatic window, preview, intensity, motion and active-workout suppression; restyled cards/toggles.',
    differences: 'Seasonal decoration art is production-authored and intentionally subtle; exact prototype ornament differs.',
    action: 'Shared layer + existing seasonal runtime behavior preserved; reduced-motion and active-workout suppression retained.',
    evidence: 'scripts/studio3-browser-check.mjs; scripts/seasonal-theme tests; gallery Seasons captures.',
    limits: 'Device date/season transitions verified deterministically in tests; physical-device visual check remains manual.',
  },
  onboarding: {
    reference: 'Phase B.1 Onboarding/welcome (b1-27-screens).',
    implementation: 'Shared B.1 typography/surface/control layer on existing onboarding flow and welcome overlay.',
    differences: 'Onboarding steps/content remain production-owned; prototype welcome composition not recreated in detail.',
    action: 'Shared visual layer only; mandatory sex gate, draft/restore and accessibility preserved.',
    evidence: 'scripts/onboarding-restore-browser-check.mjs; scripts/mandatory-sex-browser-check.mjs; gallery Onboarding dark/light.',
    limits: 'Onboarding flow is large; detailed per-step visual parity not claimed beyond shared layer.',
  },
};

const DEFAULT_NOTE = {
  reference: 'Approved Phase B.1 design system (tokens, flat surfaces, sentence-case hierarchy, quiet controls).',
  implementation: 'Inherits the shared Studio 3.0 B.1 CSS/token layer (flat surfaces, typography, 44px controls, dark/light/AMOLED, safe spacing).',
  differences: 'Destination-specific interior composition remains the existing production layout; no bespoke template rewrite in this corrective pass.',
  action: 'Shared corrective layer applied; behavioral contract and destination owner unchanged.',
  evidence: 'Full browser inventory + theme/contrast/tap checks; destination-level accepted in destination register.',
  limits: 'Detailed pixel parity with the prototype screen is not claimed for this destination.',
};

const ALIAS = {
  'train/landing': 'train', 'train/cockpit': 'active', 'train/library': 'library',
  'progress/hub': 'progress', 'progress/recovery': 'recovery', 'progress/running': 'running',
  'plans/home': 'plans', 'plans/browse': 'plans', 'plans/detail': 'plans', 'plans/editor': 'plans', 'plans/calendar': 'plans',
  'history/activities': 'history', 'sheet/customize': 'settings/appearance/home', 'sheet/finish': 'active',
};
const rows = register.rows.filter((row) => row.status === 'live');
const body = rows.map((row) => {
  const note = CURATED[row.id] || CURATED[ALIAS[row.id]] || DEFAULT_NOTE;
  const label = `${row.label || row.id} (\`${row.id}\`, ${row.kind})`;
  return `| ${label.replace(/\|/g, '\\|')} | ${note.reference} | ${note.implementation} | ${note.differences} | ${note.action} | ${note.evidence} | ${note.limits} |`;
}).join('\n');

const md = `# Studio 3.0 Phase 4C — Visual acceptance matrix

Status: corrective production pass on draft PR #32 (candidate **0.40.0 / Android versionCode 1660**, schema **v23**). Published production remains 0.39.0; no merge, deploy, release, tag or signing change is claimed. Physical Pixel 8 Pro acceptance remains a human gate.

${galleryStats ? `\n${galleryStats}\n` : ''}
The approved Phase B.1 prototype is the visual reference. This matrix compares the corrected production candidate against that reference for every **live** destination in \`DESTINATION_REGISTER.json\` (${rows.length} live destinations; ${register.counts.total} total = ${register.counts.status.live} live + ${register.counts.status.orphan} orphan + ${register.counts.status.alias} alias). Coarse parity is claimed only where stated; remaining differences are listed rather than hidden.

| Destination | Reference | Implementation | Differences | Corrective action | Verification evidence | Remaining limitations |
|---|---|---|---|---|---|---|
${body}

## Corrections verified outside visual review

- **Home customisation:** protected readiness above Today; pinned weekly calendar directly below Today in render/normalize/import/move; one canonical \`settings.ui.home\` for grouped Studio 3 controls and Customise Home; hidden Recovery details cannot hide essential readiness/active-session recovery; reset restores documented default and preserves Progress preferences; legacy density preserved.
- **Android launcher icons:** native bridge uses \`MATCH_DISABLED_COMPONENTS\`, explicit enabled-state discovery, API 33+ atomic \`setComponentEnabledSettings\` with sequential enable→disable fallback, verification, rollback, corrupt preference repair and direct \`.MainActivity\` aliases; web remains clearly preview-only. Emulator-proven via instrumented tests; physical-device launcher/shortcut/GPS acceptance remains manual.
- **Active workout reliability:** persistent completion-key guard (replaced WeakSet) survives re-rendered checkboxes; debounced draft save flushes immediately on \`visibilitychange\`/\`pagehide\`, cancels on discard/finish and cannot write across a changed session context; double finish is exactly-once; re-completion keeps one set entry; reset blur prevents focusout resurrecting a cleared draft.
- **Terminology/branding:** production Program/Programs terminology applied across UI, navigation, coaching, dialogs and user-facing docs while preserving persisted identifiers/import keys/historical content; brand mark and \`openHybrid\` wordmark restored, outdated “Studio 2.0” chrome label replaced with Studio 3.0.

## Visual review method

- Fresh isolated Chromium captures with the fictional deterministic synthetic athlete (\`scripts/lib/synthetic-athlete.mjs\`), fixed clock 2026-11-30, reduced motion, local assets only; mobile 320/360/390/412/430, landscape 844×390, tablet 768/820/1024, desktop 1280/1440/1920; dark and light, plus AMOLED appearance capture; three-way comparison against preserved 0.39.0 baseline and approved Phase B.1 prototype references.
- Manual inspection of rendered screenshots was performed for Home, Train, Active, Progress, Plans, History, Library, Recovery, Settings, Appearance pages, Onboarding and key interaction states. Differences listed above are the honest remaining gaps.
`;
writeFileSync(outFile, md);
console.log(`Wrote ${outFile} (${rows.length} live destinations).`);
