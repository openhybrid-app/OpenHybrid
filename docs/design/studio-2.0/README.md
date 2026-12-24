# Studio 2.0 — responsive design system and delivered visual refinement

**Status:** delivered in the **0.39.0 / Android versionCode 1659 / schema v23**
public beta via protected merge of PR #26, which carries merged Phase 4B PR #25
above the privacy remediation **0.38.1 / 1657**. No intermediate 0.38.2 release
was published. Studio 2.0 changes presentation only and preserves Phase
3/4A/4B behaviour, data ownership, schema, offline operation and calculation
models.

- **Release:** rebase-merged on protected `main` as
  `3b16fe763897f6e899492e2533acfb58cc3ad2e6` (tree parity
  `1ebf4280d5e9f25a9d9a6d9dd8d4a46922c7fcf9` with candidate head `1e6400f0`);
  annotated tag `v0.39.0`; production Worker
  `006386f0-1587-456f-b5a5-b0ecc0a6522b`; GitHub pre-release assets
  `OpenHybrid-0.39.0.apk` + `SHA256SUMS.txt`.
- **Baseline UI commit:** `8ba39cc3` (reconciled Phase 4B tree; the before
  screenshots were captured from the clean local 4B checkout `4647b2e8`, whose
  UI is identical).
- **Visual work:** `opencode/studio-2.0`, rebased onto merged `main@ce839593`
  and carrying Phase 4B + Studio 2.0 together as the 0.39.0 release candidate.
- **Android signed artifact:** built locally with the established private
  project signing identity and Garmin Personal API compiled in; verified as
  `app.openhybrid.android` 0.39.0/1659, non-debuggable, targetSdk 36,
  certificate
  `48f2f16183534b4011c55aca641b557fd9aba3d535278d6ac62af87dbb9e0bc7`.
  Signed public APK: `4,607,222` bytes; SHA-256
  `d4ced325a3faa1dbf0166a7794a35feacd7df673b869062dbfbd0ecaf54a73c1`.
  Private AAB retained and never published. Physical-device
  sensor/permission/alarm acceptance and store publication were not performed
  and are not claimed; the API 36 emulator verified a signed 0.38.0 → 0.39.0
  in-place upgrade with preserved app-private and SharedPreferences markers.

## 1. What Studio 2.0 delivers

Studio 2.0 is a single canonical visual + responsive layer (`css/studio-2.css`,
loaded after the legacy Studio/adaptive stylesheets and precached via
`scripts/gen-precache.mjs`). It refines existing components rather than adding
a second app, framework, dependency, font/network request, backend, account,
telemetry or storage field.

### Milestones (V1–V10)

| Milestone | Delivered | Evidence |
|---|---|---|
| **V1 Inventory / audit** | Exhaustive generated register of **129 destinations** (114 live, 11 orphan, 4 alias), **29 static modal roots**, **14 chrome/state surfaces**, **524 action intents** with explicit disposition per entry; baseline screenshot capture script. | [INVENTORY.md](INVENTORY.md), [inventory.json](inventory.json), [COMPONENTS.md](COMPONENTS.md), [INTERACTIONS.md](INTERACTIONS.md), `tests/studio_2_inventory.test.js` |
| **V2 Design system & shared components** | Typography scale, spacing/gutters/measures, semantic colour tokens via `var()`/`color-mix` only, radius/border/flat depth, focus-visible ring, reduced-motion, shared SVG icon family (pause/play/share/edit/alert/map-pin/timer/utensils/droplet/sun/more/filter/stop/watch/close/gear/chevrons), button/input/segmented/toggle/chip/card/list/table/chart/sheet/dialog/toast primitives. Emoji control glyphs replaced across static and dynamic UI. | [COMPONENTS.md](COMPONENTS.md), `css/studio-2.css`, `js/ui/icons.js`, `npm run theme:guard` (`scripts/theme-literal-check.mjs`) (1,309 legacy literals, no file above ceiling) |
| **V3 Home / Train / navigation** | Responsive mesh: mobile bottom nav → tablet 88px rail → desktop 232px persistent sidebar with OpenHybrid brand, sections, active states, secondary Settings/Help, collapsible rail; Home editorial single/two-column dashboard; Train landing session + week/aside/tail grids; refined week rail, modules, first-run/backup/empty states; sidebar collapse ephemeral (no storage). | Gallery Home/Train/empty/deload; [RESPONSIVE.md](RESPONSIVE.md) |
| **V4 Active workout / logging / completion** | Active sticky header reflows at 200% text; exercise rail becomes sticky left navigation; central logging with 44px+ inputs; wide desktop/ultrawide sticky right Session Overview context; rest pill SVG pause/resume, 44px controls; paused panel; finish review + recap hierarchy; duration/fit/return sheets; no data/calculation changes. | Gallery cockpit draft/active/paused/finish-review/200%; `tests/rest_timer_pause.test.js` updated for SVG state; browser checks |
| **V5 Running / endurance** | Run logger/import/quick activity/GPS controls restyled with 44px+ targets, SVG pause/stop icons, flat cards, readable mapping/empty/error states; running Progress contexts (`progress/running`, overview/stats) inside responsive analytics canvas. | Gallery `progress-running`, cockpit run/mobile; destination register |
| **V6 Plans / editor / calendar / library** | Plans home/detail/calendar/week-grid/editor use bounded wide canvas, multi-column cards, 7-day board styling, 44px rows/actions, accessible button/menu alternatives to drag. Exercise Library list + detail master-detail at ≥1120px (list stays beside detail; back returns focus), technique modal docks right; anatomy/region alternatives retained. | Gallery plans/plans-detail/plans-calendar/plans-editor/library/library-detail; [RESPONSIVE.md](RESPONSIVE.md) |
| **V7 Progress / recovery / History** | 2/3-column analytics band grid, fluid charts/tables, 44px date links/ranges/compare actions; recovery/running/monthly contexts; History master-detail at ≥1120px (persistent selectable list beside open record, in-place record swap, Back returns to list; mobile list→detail unchanged). | Gallery progress contexts/history list+detail; matrix records |
| **V8 Settings / onboarding / remaining** | Persistent Settings category rail (tablet icon rail, desktop labelled sidebar, all existing categories/routes; mobile directory retained); readable settings measure, search/cards/rows; onboarding/welcome/step profile/mandatory sex gate restyled with 55px choices, 44px+ actions and draft-preserving flow; sex gate explicit only; fasting/demo/share/toasts/offline/undo/celebration/dialogs restyled; default icon/form controls. | Gallery settings/onboarding/sexgate; [INTERACTIONS.md](INTERACTIONS.md) |
| **V9 Consistency / accessibility** | Exhaustive component/interaction dispositions, 44×44 target floor, focus-visible, keyboard/Escape/Back contracts, axis alignment/wrapping, contrast audit, 200% text and zoom reflow, reduced motion, accessible names/state text, documentation of anatomy SVG graphic exception and device gates. | [ACCESSIBILITY.md](ACCESSIBILITY.md), [INTERACTIONS.md](INTERACTIONS.md), contrast audit, matrix, browser checks |
| **V10 Final visual acceptance / regression** | Before/after gallery (matched 67 scenes), responsive gallery + matrix across required viewports/zoom, `verify`, full 91-check browser suite, tap-map, contrast audit, performance baseline and phase 3 rehearsal; rendered PNGs inspected, not merely generated. | [VERIFICATION.md](VERIFICATION.md), [screenshots/README.md](screenshots/README.md), `evidence/` |

## 2. Screen-by-screen coverage summary (V3–V8)

All 129 destinations, 29 modal roots and 14 non-destination chrome/state
surfaces have explicit dispositions in [INVENTORY.md](INVENTORY.md). Materially
redesigned surfaces: Home, Train landing, active cockpit, Exercise Library +
exercise detail, Progress hub and key analytics contexts, Plans home/detail/
calendar/editor, History list/detail, Settings + profile, onboarding/sex gate,
workout finish review, share studio. Shared sheet/dialog, chart, table, list,
empty/error/loading and form components were refined across every destination.
No destination was dropped; aliases consolidate into canonical routes and the
retired `progress/hybrid-score` remains only as a compatibility deep link with
its justification recorded.

Rendered screenshots were captured for every major surface in both themes and
across phone/tablet/desktop/ultrawide scales, plus responsive matrix coverage
for all required viewports. Screens that are deep subviews not individually
photographed in the gallery are still enumerated in the inventory and covered
by the shared component layer, the destination registry tests, tap-map crawl
and responsive DOM audit. This is a visual/presentation candidate: no health
metric, prescription, progression, effective-day, deload, history, backup or
import decision was changed by Studio 2.0.

## 3. Responsive architecture (mobile / tablet / laptop / desktop / ultrawide)

See [RESPONSIVE.md](RESPONSIVE.md) for full detail. Highlights:

- Content-driven widths: mobile single column, tablet rail + two-lane layouts,
  desktop persistent sidebar + bounded editorial canvases, ultrawide centered
  canvas with sidebar/rail attached to the viewport edge.
- Same DOM nodes adapt: bottom nav → tablet rail → desktop sidebar; Settings
  rail; History master list; Library master list + detail; active workout
  exercise navigator/logging/overview; sheets → centered/docked panels.
- Resizing/rotation/zoom preserves state: no duplicate app tree, no lost
  workout input, no repeated navigation, no reset filters/session, no storage
  writes from layout adaptation.
- Target sizes stay ≥44×44 even with mouse; primary actions 48–52px.
- Reduced motion disables transitions/animations; focus-visible and keyboard
  paths remain first-class.

## 4. Data safety, offline, performance and scope guards

- **No schema/storage changes:** schema stays **v23**; Studio 2.0 adds no
  `appState` fields, migrations, backups, remote services, accounts, analytics,
  external AI or network media. The only added interactive state is the
  ephemeral sidebar collapse DOM class (not persisted).
- **Offline/PWA:** `css/studio-2.css` added to `scripts/gen-precache.mjs` CORE
  and `sw.js` REQUIRED_ASSETS; `js/build-info.js` and `sw.js` regenerated via
  `npm run build-id:gen` / `npm run precache:gen`; service-worker cache hash
  changes with the shipped assets. No remote runtime resources added.
- **Local files only:** new CSS/JS uses existing patterns/imports; icons are
  inline SVG; synthetic fixtures only; no real athlete data or credentials.
- **Performance:** shared CSS layer + small inline icon additions; no runtime
  framework/dependency added. Baseline performance check result in
  [VERIFICATION.md](VERIFICATION.md).
- **Scope boundary:** no Phase 4C or self-hosting work was started. The 0.39.0
  release combines merged Phase 4B (PR #25) with Studio 2.0 (PR #26).

## 5. Verification summary

See [VERIFICATION.md](VERIFICATION.md) for commands, exact results and raw
artifacts. In brief:

- `npm run verify`: **PASS — 4,574 tests passed** on the reconciled candidate
  (privacy, typecheck, version `0.39.0`/versionCode `1659`, build-id, precache,
  workflow, theme guards, unit tests, smoke). Full log:
  `evidence/verify-final.txt`.
- Focused real-browser checks rerun after the visual corrective pass: Home/Today,
  V7 Home/Train, core ergonomics, Progress hub, Settings/Settings components,
  History, Activity history, C2 observation, Program editor, Phase 2
  experiences, UX1 active workout, and the 91-check required PR CI browser
  shards on the exact head. Logs/results are in `VERIFICATION.md`.
- `npm run contrast:audit`: PASS (1,517 measured text runs; 0 P0/P1/P2).
- `npm run tap:map -- --required`: **PASS** — 61/61 origins reached, 431
  controls probed, 126 declared, **0 defects**. The two pre-existing 4B D3
  rows were fixed: Recovery Trends now matches its All recovery metrics parent
  and Back label, and Share Studio's observation root covers both Share Studio
  and the Activity share dialog.
- `node scripts/backup-import-browser-check.mjs --required`: **PASS** — full
  backup/import safety and layout coverage; restore verification waits for the
  scheduled document reload instead of racing a fixed timeout.
- `node scripts/set-row-browser-check.mjs --required`: **PASS** after waiting
  for Home hydration following reload before cockpit navigation (stabilizing a
  race observed once in CI).
- Studio 2.0 gallery: **67 matched before/after scenes, 0 failures/overflow**;
  refreshed rendered PNGs inspected, including corrected tablet Home,
  mobile/desktop cockpit and desktop/mobile Home.
- Responsive matrix: **353 records, 29 viewport/zoom entries × 8 surfaces +
  200% text, 0 failures, 0px overflow, 0 small rectangular targets**; resize
  continuity check PASS (typed workout input survives rotation/resize;
  master-detail/collapse/sheet continuity).
- `npm run perf:baseline`: PASS — first paint 116ms online / 100ms offline
  (budget 3000ms), bounded DOM (74 active nodes), full offline render and
  update integrity (`evidence/perf-baseline.txt`).
- `npm run phase3:rehearsal`: PASS — production headers/redirects, offline
  PWA/demo, 0.37.1 upgrade path and 320px/200% planned/routine/empty workouts
  (`evidence/phase3-rehearsal.txt`).

Signed Android candidate verification passed (`verify-android-release.mjs
--require-garmin-personal`); physical-device acceptance remains deferred and is
not claimed (see limitations in [ACCESSIBILITY.md](ACCESSIBILITY.md)).

## 6. Review map

| File / area | Purpose |
|---|---|
| [`INVENTORY.md`](INVENTORY.md) / [`inventory.json`](inventory.json) | Exhaustive destination, modal, chrome/state register with dispositions |
| [`COMPONENTS.md`](COMPONENTS.md) | Design tokens, component families, states and intentional removals |
| [`INTERACTIONS.md`](INTERACTIONS.md) | Every tappable/focusable control family, target, states, keyboard/pointer behavior |
| [`RESPONSIVE.md`](RESPONSIVE.md) | Breakpoints, responsive differences, matrix viewports, resize continuity |
| [`ACCESSIBILITY.md`](ACCESSIBILITY.md) | WCAG 2.2 AA evidence, exceptions and device limitations |
| [`screenshots/README.md`](screenshots/README.md) | Before/after paired gallery, measured diffs, responsive gallery |
| [`VERIFICATION.md`](VERIFICATION.md) | Exact commands/results and artifact paths |
| `css/studio-2.css` | Canonical Studio 2.0 tokens, components, screen refinements, responsive architecture |
| `scripts/studio-2-inventory.mjs` | Regenerates exhaustive register |
| `scripts/studio-2-capture.mjs` | Deterministic gallery + responsive matrix capture |
| `scripts/studio-2-gallery-readme.mjs` | Regenerates gallery README from manifests |
| `scripts/studio-2-resize-check.mjs` | Focused resize/rotation continuity check (typed workout input, master-detail, Settings rail, collapse, open sheet) |
| `tests/studio_2_inventory.test.js` | Guards complete coverage, dispositions and shell/master-detail wiring |
| `js/navigation/destinations.js` | Untouched single source of truth for destinations/intents |
| `scripts/gen-precache.mjs`, `sw.js`, `js/build-info.js` | Offline precache/build identity regeneration |
