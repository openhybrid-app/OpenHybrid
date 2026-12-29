# Phase A.2 — verification record

*Local verification in the dedicated Phase A.2 worktree/branch. No production
runtime, precache, version, schema, signing or release file was modified. Exact-head
GitHub CI results are recorded on the draft PR after push (see PR description /
CI comment; the PR body records the exact reviewed head and base commit hashes so
this document does not chase its own commit hash).*

## 1. Local commands and results

| Command | Result | Notes |
|---|---|---|
| `npm run verify` | **PASS** | `privacy:check` tree clean 0 findings; `typecheck` passed; `version:check` openHybrid **0.41.2 / Android versionCode 1664**; `build-id:check` `b61dfcad01131` up to date; `precache:check` `sw.js` up to date; `workflow:check` verified; `theme:guard` 1311 legacy literals, no file above ceiling; `studio3:evidence:check` 24 images · 8.02 MiB / 10 MiB budget · 23 md / 110 links passed; `npm test` **4,913 passed, 0 failed**; `npm run smoke` **SMOKE OK**. |
| Focused preview suites: `tests/athlete_dashboard_preview.test.js` (12 A.1) + `tests/athlete_dashboard_corrections.test.js` (20 A.1) + `tests/athlete_dashboard_a2_analytics.test.js` (19) + `tests/athlete_dashboard_a2_model.test.js` (8) + `tests/athlete_dashboard_a2_baseline.test.js` (4) | **PASS** | **63 / 63 tests** (A.1 32 preserved + A.2 31 new), ~9.3 s. |
| `node --test tests/athlete_dashboard_a2_analytics.test.js` | **PASS** | 19 / 19 independent calculation, range, load owner, muscle/strength, golden, running/recovery/body/motorsport/consistency/gating tests. |
| `node --test tests/athlete_dashboard_a2_model.test.js` | **PASS** | 8 / 8 combined model, Brief/provenance, active/reduced/disabled/no-plan/rest/missed/planning, read-only/performance tests. |
| `node --test tests/athlete_dashboard_a2_baseline.test.js` | **PASS** | 4 / 4 diff guard, live registry counts, required fields/IDs, blocked/deferred reporting, production hash guard, no-storage/no-network source guard. |
| `node scripts/athlete-dashboard-042-a2-baseline.mjs --check` | **PASS** | 140 destinations, 552 action intents, 87 settings entries, **731 capabilities**; JSON + markdown byte-identical to live registry recomputation. |
| `node scripts/athlete-dashboard-042-a2-browser-check.mjs` | **PASS** | **17 / 17 real-Chromium check groups, 0 console/page errors**: all 12 scenarios × Today + Analytics; Today styles/artwork/Brief/provenance/strip; nav proposals + Personalise; Why sheet Back scroll+focus; readiness/Settings/notification/Train/Plans; all states incl. gated modules/mixed planning; History week/search/day Back date+scroll+focus/activity detail; ranges/custom validation/partial/equal previous; Overview; Strength e1RM/muscle map/table/goals; Load; remaining six areas; chart click/keyboard/drag/compare/table/drilldown Back; themes/responsive 320–1440/200% text/44px; workbench + legacy aliases; zero external requests/storage/IndexedDB writes. |
| `node scripts/athlete-dashboard-042-a2-capture.mjs` | **PASS** | **68 A.2 PNG captures** (~33 MiB) under `docs/design/athlete-dashboard-0.42/phase-a2/previews/` + `manifest.json` + indexed `previews/index.html`; zero console/page errors; A.2 reference explicitly marked BLOCKED / unverified. A.1 gallery preserved untouched. |
| `node scripts/athlete-dashboard-042-browser-check.mjs` (A.1) | Previously PASS | Preserved A.1 script and 10-group evidence untouched; A.1 model/tests still pass in focused suite. |
| `npm run browser:verify` / `npm run preflight` | **Not run for A.2** | Production runtime/precache unchanged; the production 99-check suite is not claimed for preview code. Promotion requires full preflight. |
| Android unit/lint/instrumentation, physical device, signed upgrade, live Garmin/Health Connect, store publication | **Not run** | Explicit out-of-scope manual/release gates; never simulated as done. |

## 2. Isolation / privacy / no production changes

- `privacy:check` passed with 0 findings after removing a local temp path from a
  design note; no real athlete data, credentials, private migration evidence,
  reference archive or personal paths are committed.
- `baseline.json.productionGuard`: **596 shipped/precached assets**, aggregate
  SHA-256 `1ff23041c4155a4df4053563d1dd6f0fe04abf3cf8fc81e72d352f7478b940ac`,
  package **0.41.2**, Android versionCode **1664** — recomputed by
  `tests/athlete_dashboard_a2_baseline.test.js`; any production asset/version change
  fails the guard.
- `computeRequiredAssets()` contains no `prototype/`, `athlete-dashboard-0.42-a2`
  or `docs/design` entries; shipped `index.html` has no preview reference;
  `sw.js`/`build-info` checks remain unchanged/current.
- Browser check injects blocked Storage/IndexedDB writes: zero writes attempted,
  localStorage/sessionStorage lengths remain 0, zero external requests, zero
  console/page errors.
- Preview code contains no `localStorage` write, IndexedDB open, fetch/XHR,
  production `state.js` import or write-path imports.

## 3. Changed-path audit (committed tree)

Only these areas are intended in the Phase A.2 branch:

- `prototype/athlete-dashboard-0.42-a2/**` — new isolated preview (copied A.1 base
  plus A.2 model/analytics/app/CSS/workbench fixtures/README/server).
- `scripts/athlete-dashboard-042-a2-baseline.mjs`,
  `scripts/athlete-dashboard-042-a2-browser-check.mjs`,
  `scripts/athlete-dashboard-042-a2-capture.mjs` — new tooling.
- `tests/athlete_dashboard_a2_analytics.test.js`,
  `tests/athlete_dashboard_a2_model.test.js`,
  `tests/athlete_dashboard_a2_baseline.test.js` — new tests.
- `docs/design/athlete-dashboard-0.42/phase-a2/**` — baseline JSON/matrix, docs,
  gallery manifest/index and 68 PNGs (33 MiB).
- `docs/design/athlete-dashboard-0.42/README.md` — link to Phase A.2 docs/gallery
  (documentation only).

No file under `js/`, `css/`, `index.html`, `sw.js`, `manifest.json`, Android,
`package.json`, `package-lock.json`, `js/build-info.js`, schema or version mirrors
is modified.

## 4. Review gates / unresolved decisions

- **Blocked:** A.2 reference visual parity (missing zip + HTTP 401 live URL).
- **Owner decision:** navigation Option A (five items) vs recommended Option B
  (four tabs + prominent History); persistence approval; any owner observations
  that need production owner fixes (preview dispositions documented).
- **Restart after any change:** rerun `npm run verify`, focused A2 tests, browser
  check and capture; regenerate P0 `--check` if registries/tooling change.
- **Exact-head CI:** must be green on the exact pushed draft PR head
  (Required verification, CodeQL/Analyze JavaScript, Semgrep, dependency-review,
  browser shards, Android verification, Privacy as configured). Record in the PR
  body/comment; no merge/deploy/tag/publication here.
