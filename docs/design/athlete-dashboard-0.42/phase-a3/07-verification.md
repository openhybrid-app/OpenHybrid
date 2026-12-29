# Phase A.3 — verification record

All commands run locally on 2026-12-29 from the dedicated worktree/branch
`opencode/athlete-dashboard-0.42-a2` (PR #45 base
`opencode/athlete-dashboard-0.42` @ `04f228f26bfb19108bec29bae089a4cea92b3876`).
No production runtime/asset, schema, version, signing or release file was
modified. Exact-head GitHub CI results are recorded on PR #45 after pushing the
A.3 commit (see PR body/comment; the PR records the exact reviewed head hash).

## Local commands and results

| Command | Result | Notes |
|---|---|---|
| `npm run verify` | **PASS** | `privacy:check` tree clean 0 findings; `typecheck` passed; `version:check` openHybrid **0.41.2 / Android versionCode 1664**; `build-id:check` `b61dfcad01131` up to date; `precache:check` `sw.js` up to date; `workflow:check` verified; `theme:guard` 1311 legacy literals no file above ceiling; `studio3:evidence:check` 24 images · 8.02 MiB / 10 MiB budget · 23 md / 110 links passed; `npm test` **4,938 passed, 0 failed** (A.1+A.2 preserved + 22 A.3 tests + 3 A.3.1 goal/portability tests); `npm run smoke` **SMOKE OK**. |
| Focused suites: `tests/athlete_dashboard_a2_analytics.test.js` (19) + `athlete_dashboard_a2_model.test.js` (8) + `athlete_dashboard_a2_baseline.test.js` (4) + `tests/athlete_dashboard_a3_corrections.test.js` (11) + `athlete_dashboard_a3_persistence_contract.test.js` (8) + `athlete_dashboard_a3_baseline_and_plan.test.js` (3) + `athlete_dashboard_a3_goals.test.js` (3) | **PASS** | **56 / 56 tests**. A.1 tests remain preserved in full `npm test`. |
| `node scripts/athlete-dashboard-042-a2-baseline.mjs --check` | **PASS** | 140 destinations, 552 action intents, 87 settings entries, **731 capabilities**; JSON + markdown byte-identical to live registry recomputation. |
| `node scripts/athlete-dashboard-042-a3-production-workflows.mjs` | **PASS** | **10 / 10 representative existing production browser workflows passed** against unchanged 0.41.2 (`fb284d36`): home, workout-logging, plan-activation, edits, history, recovery, imports, maps, health-providers, settings. Results: [`production-workflow-results.json`](production-workflow-results.json). Representative only, not all 731. |
| `node scripts/athlete-dashboard-042-a3-regression-plan.mjs` | **PASS** | Regenerated risk-prioritised plan covering all 731 capabilities: Critical 144 · High 364 · Medium 163 · Low 60; coverage 55 real-production-workflow / 126 simulated-preview / 550 inventory-only; 0 unknown representative IDs. |
| `node scripts/athlete-dashboard-042-a2-browser-check.mjs` | **PASS** | Updated preserved preview browser check after A.3.1: **18 / 18 real-Chromium check groups, 0 console/page errors**: 13 scenarios × Today/Analytics/History; Today/Analytics copy hierarchy; Personalise nav/style/artwork/themes/indicators/cards; Why/Readiness/Settings/Reminder/Train/Plans and Back; preview states; History filters/search URL reload + Back date/scroll/focus; ranges/custom validation/partial/previous dates; Overview/Strength/Load/remaining six areas; chart click/keyboard/drag/compare/table/drilldown; golden strength reproduction; themes/AMOLED/200% text/44px/first-view fit; workbench + legacy aliases; zero external requests/device-storage writes. |
| `node scripts/athlete-dashboard-042-a3-browser-check.mjs` | **PASS** | **8 / 8 real-Chromium check groups, 0 errors** (after the A.3.1 recovery phone-first-view CSS fix below): R3 compact Today/copy hygiene; R4 compact Analytics + phone first-view fit for all nine areas at 390/412 + 320px sport-mix wrap; R2 previous-period series across all nine areas (legend, exact dates, values/change, table, compare toggle, metric switch, All/partial/gaps); R2 Load previous snapshot UI; R1 golden volume reproductions + muscle map + drilldown; R5 nav/URL/Back/focus; themes/responsive/200%/44px/dialog accessibility; isolation. |
| `node scripts/athlete-dashboard-042-a3-capture.mjs` | **PASS** | **102 synthetic A.3 PNG captures** (~22 MiB) under `docs/design/athlete-dashboard-0.42/phase-a3/previews/` + `manifest.json` + indexed gallery; 4 before/reference/after comparison sheets in [`sheets/`](sheets/index.html) at 390/412/768/1440 covering three Home styles, all nine Analytics areas, chart comparisons, selected metrics, golden volume reproductions, muscle maps, drilldowns, light/dark/AMOLED/custom accent and 200% text. Reference column explicitly **BLOCKED**; A.1 images are historical before-context only. |
| `npm run contrast:audit` | **PASS** | 1,515 text runs measured (390px, light; midnight/slate/forest/ember accents): P0 0 · P1 0 · P2 0; no new low-contrast text. |
| `node scripts/tap-map-browser-check.mjs --surface=home --report-dir=/tmp/a3-tapmap` | **PASS** | Targeted production tap-map crawl on the Home origin against unchanged production: 1/1 origins reached · 18 probed · 2 declared · 0 defects (report kept outside repo; full multi-surface crawl not run). |
| `npm run perf:baseline` | **PASS** | First paint not render-blocked (online 120 ms, offline 100 ms, budget 3000 ms); DOM bounded as history grows (393 → 79 nodes, 0.20× budget); renders fully offline; PWA install/interrupted-update/upgrade offline checks passed. |
| `npm run browser:verify` (99 checks) / `npm run preflight` | **Not run for A.3** | No production runtime/precache change; production 99-check suite remains required before any production integration. A.3 ran 10 representative existing production workflows (table above). |
| Android unit/lint/instrumentation, physical device, signed upgrade, live Garmin/Health Connect, store publication | **Not run** | Explicit out-of-manual/release gates; never simulated as done. |

## Isolation / privacy / no production changes

- `privacy:check` clean with 0 findings on the working tree.
- `baseline.json.productionGuard`: **596 shipped/precached assets**, aggregate
  SHA-256 `1ff23041c4155a4df4053563d1dd6f0fe04abf3cf8fc81e72d352f7478b940ac`,
  package **0.41.2**, Android versionCode **1664** — unchanged and asserted by
  `tests/athlete_dashboard_a2_baseline.test.js` and
  `tests/athlete_dashboard_a3_baseline_and_plan.test.js`.
- `computeRequiredAssets()` contains no `prototype/` or `phase-a3` entries;
  shipped `index.html`/`sw.js`/`build-info` untouched/current.
- Preview browser checks block Storage/IndexedDB writes: zero writes attempted,
  localStorage/sessionStorage empty, zero external requests, zero console/page
  errors. Preview code still has no storage write, IndexedDB, fetch/XHR or
  production state write import.
- R7 contract module is pure and not imported by production or preview runtime
  (preview state remains synthetic in-memory). No schema/version/persistence
  change.

## Visual review

Rendered captures were opened and visually inspected (Today dark/light/390
viewport/Athletic/Overview, Analytics Overview 1440, Strength 390/200%, Golden
lunge/overview, Load 390, Recovery no-previous, chart drilldown, comparison
sheet). Findings confirmed: compact contextual barbell hero, compact Brief with
fit above fixed nav on 390px, Today + 28-day baseline readiness columns, clean
seven-day strip, compact Analytics range/area/hero/chart hierarchy, visible
solid/dashed comparison series and readout, wrapped sport-mix rows, muscle map
and drilldowns working, Light/AMOLED themes intact, 200% text reflow without
horizontal overflow. Reference parity remains blocked (R0).

## Changed-path audit (A.3 commit)

Only preview, preview tooling/tests and design-review documentation changed:

- `prototype/athlete-dashboard-0.42-a2/{analytics-model.js,a2-model.js,app.js,dashboard-model.js,dashboard.css,fixtures.js,strength-accounting.js,persistence-contract.js}`
- `scripts/athlete-dashboard-042-a3-production-workflows.mjs`, `scripts/athlete-dashboard-042-a3-regression-plan.mjs`, `scripts/athlete-dashboard-042-a3-browser-check.mjs`, `scripts/athlete-dashboard-042-a3-capture.mjs`
- updated `scripts/athlete-dashboard-042-a2-baseline.mjs`, `scripts/athlete-dashboard-042-a2-browser-check.mjs`
- `tests/athlete_dashboard_a3_{corrections,persistence_contract,baseline_and_plan}.test.js`; updated `tests/athlete_dashboard_a2_{analytics,model}.test.js`
- `docs/design/athlete-dashboard-0.42/phase-a2/{baseline.json,feature-parity-matrix.md}` (A.3 corrected register) + A.3 addenda in phase-a2 reference/navigation docs
- `docs/design/athlete-dashboard-0.42/phase-a3/**` (docs, JSON plans/results, 102 preview PNGs + gallery, 4 comparison sheets)
- `docs/design/athlete-dashboard-0.42/README.md` (link/addendum only)

No file under `js/`, `css/`, `index.html`, `sw.js`, `manifest.json`, Android,
`package.json`, `package-lock.json`, `js/build-info.js`, schema or version
mirrors was modified.

## A.3.1 patch follow-up

`OpenHybrid-A3.1.patch` was applied with `git am` on top of `c99f3b77`
(commit `11649d88`, goal evidence scoping, mobile/nav refinements, preview-31
comparison screenshots and tests). All earlier A.3 captures, comparison sheets,
baseline/plan records and correction docs were preserved.

A follow-up preview-only CSS fix keeps the Recovery chart plot above the fixed
bottom nav at 390px after the A.3.1 chart typography/control adjustments
(136px minimum plot height at ≤400px). No production, schema, version, signing
or persistence file changed. Re-ran `npm run verify` (4,938/4,938 tests, smoke
OK), focused suites (56/56), baseline `--check`, A.2 preview browser check
(18/18) and A.3 preview browser check (8/8).
