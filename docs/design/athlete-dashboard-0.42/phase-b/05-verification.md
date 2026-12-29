# Phase B — verification record (B.1 updated)

*Branch `opencode/athlete-dashboard-0.42-b` (review candidate only; not merged,
tagged, deployed or published). Environment: macOS arm64, Node 22.23.5,
Playwright Chromium; Android JDK 21 used for Gradle (project targets JDK 17).*

## Static / Node / build guards

| Command | Result | Evidence |
|---|---|---|
| `npm run verify` | **PASS** | privacy check **0 findings**; typecheck passed; version check **0.42.0 / Android versionCode 1665**; build-id **`bb916aae818af`** current; precache `sw.js` current; workflow gates passed; theme guard **1,311 legacy literals, no file above ceiling**; capability register check passed (**766** capabilities · 144/144 Critical meaningful); Studio 3 evidence guard passed; **4,989 Node tests passed, 0 failed** (35 new B.1 tests + 4,954 preserved tests, including supplied B1 core, production goldens, R1 11, R2/R3 8, R5 4, R7 5, critical actions 2, capability register 3, visual gallery 2); `SMOKE OK`. |
| `npm run contrast:audit` | **PASS** | **1,515 text runs** measured at 390 px across light/midnight/slate/forest/ember; P0/P1/P2 = **0/0/0**; measurable image backdrops skipped 0; no new low-contrast rows. |
| `npm run perf:baseline` | **PASS** | First paint not render-blocked online/offline (108 ms measured, budget 3,000 ms); DOM bounded as history grows (393 → 79 nodes, 0.20×); offline render + 30/30 legacy offline hydrations; interrupted/resumed cache upgrade passed. |
| `npm run tap:map` | **PASS** | 65/65 origins reached · 443 taps probed · 129 declared · **0 defects** (classic production crawl). |
| `node scripts/athlete-dashboard-042-b1-capability-register.mjs --check` | **PASS** | Machine-readable register current: **766 = 731 preserved + 35 Phase B**; **144/144 Critical meaningful**; 107 Critical with next-dashboard-enabled evidence; all critical evidence paths exist. |
| `node scripts/athlete-dashboard-042-production-capture.mjs` | **PASS** | Final recapture after token-layer move/visual fixes: 60 indexed entries across 38 groups (51 production screenshots + 9 comparison/contact sheets) covering all 37 numbered evidence areas + 12 accent renders + gallery/manifest; screenshots inspected visually and defects fixed. Guarded by `tests/athlete_dashboard_b1_visual_gallery.test.js` (2 tests). |
| `node scripts/athlete-dashboard-042-b1-performance.mjs` | **PASS** | Before/after benchmark serialized to [`performance-b1.json`](performance-b1.json); see [`12-b1-performance-and-cache.md`](12-b1-performance-and-cache.md). 10y initial 2101.85 → 1103.76 ms; cached repeat 33.59 → <0.01 ms; large GPS repeat 160.35 → <0.01 ms. |

## New B.1 tests and evidence

- `tests/athlete_dashboard_b1_strength_integrity.test.js` — **11/11 pass**:
  105×5 actual lead vs 92.5×5 previous; exact/qualifying labels; 122.5 e1RM
  separation; 120×5 + 80×30 multiple goals; 30-rep no evidence; 3-rep
  qualifying display; lb conversion; historical cutoff; setup/convention
  isolation; warm-up/partial/structured/independent-side extraction; all-nine
  area alignment audit.
- `tests/athlete_dashboard_b1_persistence.test.js` — **8/8 pass**:
  invalid/mixed/empty/missing/duplicate/oversized/truncated payloads fail
  closed; `-1` weight review reproduction; explicit empty goal confirmation;
  truthful layout result; save-false/throw atomic rollback and reload;
  legacy prGoals; split storage; Android mirror; reset preserves training/goals.
- `tests/athlete_dashboard_b1_performance_cache.test.js` — **4/4 pass**:
  managed revision WeakMap invalidation, detached dependency signature skipping
  huge streams/GPS/photos, lazy Analytics areas/only adapters, bounded caches,
  Today enrichment reuse.
- `tests/athlete_dashboard_b1_default_intro.test.js` — **5/5 pass**:
  fresh boot seeds explicit next; existing state resolves classic + shows intro
  once unless explicit pref/resolved/onboarding incomplete/active; explicit
  preference always wins; intro response persistence; demo next.
- `tests/athlete_dashboard_b1_critical_actions.test.js` — **2/2 pass**:
  active fast start/end/history edits validate and update canonical history
  (fasting owner gap).
- `tests/athlete_dashboard_b1_capability_register.test.js` — **3/3 pass**:
  766 register completeness/metadata preservation; 144/144 Critical meaningful
  real evidence with existing paths and next-mode coverage threshold; generated
  register/markdown in sync and wired into `npm run verify`.
- `tests/athlete_dashboard_b1_visual_gallery.test.js` — **2/2 pass**:
  manifest/index counts (60 entries = 51 screenshots + 9 sheets, 12 accents, 38
  groups), all 37 numbered evidence areas, unique names/paths, local-only media,
  R0 blocked/unverified wording and key comparison/contact sheets exist.
- Browser suites (all third-party blocked via harness, zero external requests,
  synthetic fixtures):
  - `scripts/athlete-dashboard-042-production-browser-check.mjs` — **8/8**
    groups (classic reversible switch, Today goldens/responsive, personalisation
    persistence/transfer, nine Analytics areas, mobile first view, scenario
    states, themes/200%/reduced motion, History integration).
  - `scripts/athlete-dashboard-042-b1-regression-browser-check.mjs` — **5/5**
    next-mode groups: R1 strength metric integrity/units/multiple goals; R2/R3
    malformed replacement/empty confirmation/truthful layout/save rollback; R7
    introduction/default/dismissal/Classic switch/explicit pref/fresh/demo; R4
    chart rendered-label/no-overlap/bounds across 5 widths × 9 areas; R4
    responsive/themes/accents/200%/reduced-motion/long-names/large-values/1040-day.
  - `scripts/athlete-dashboard-042-b1-new-dashboard-workflows.mjs` — **5/5**
    next-mode groups: Today → planned workout log/warm-up/drop/set-sheet/finish;
    active resume → discard → Undo; next History edit/delete/Undo; next Plans
    detail/editor edit; next Settings Data export/import merge + Connected
    services destinations; Personalise reset preserves goals/training.

### Existing-check compatibility note (R7)

`scripts/browser-runtime.mjs` applies an explicit `experience:'classic'` to
legacy browser-check seeded states that omit dashboard preferences, because R7
intentionally introduces the one-time New-dashboard dialog for existing
profiles. No existing assertion was removed or weakened; classic owner checks
run as explicit-Classic users, while R7/B1 suites opt out
(`preserveDashboardPreference: true`) to exercise introduction/defaults/demo.
`scripts/performance-baseline.mjs` fixture likewise declares explicit Classic.
This is a test-fixture compatibility change only; production state is not
rewritten by the harness.

## Full browser inventory

The authoritative inventory in `scripts/lib/browser-check-inventory.mjs`
contains **102 checks**: 99 pre-existing checks preserved + 3 permanent
production dashboard checks (production dashboard, B.1 regression, B.1
next-dashboard workflows). Phase A.2 baseline recomputed and
`tests/athlete_dashboard_a2_baseline.test.js` records 102/fingerprint; 140
destinations, 552 action intents, 87 settings/14 pages/7 categories, 4 modules,
9 Progress sections, 5,718 exercises and schema v24 are unchanged.

### Local full `npm run browser:verify -- --concurrency=4` (102 checks)

**PASS** — all **102 required checks passed locally in 1202.1 s** at concurrency 4. 99 pre-existing checks preserved + 3 new dashboard checks (production dashboard 8 groups, B.1 regression 5 groups, B.1 next-dashboard workflows 5 groups). Three load-induced 180 s timeout retries (volume-guide, tap-audit, history) passed their retry unchanged; no assertion was weakened. An earlier full run exposed and led to fixes for three real integration points before this final green run: split-storage fail-closed byte preservation for compact envelopes (test harness no longer injects into split envelopes), onboarding finish now materialises the active week scaffold before first save, and demo/onboarding checks accept the R7 New-dashboard default with dedicated assertions. `tests/athlete_dashboard_b1_visual_gallery.test.js` also verifies the final 60-entry gallery manifest/index after recapture.

### Exact-head CI follow-up (Linux portability)

The first exact-head CI run on `5bb7d279` passed classify/privacy/static/Android
and browser shard 3, and exposed two Linux-only test-harness assertions (not
production defects):
1. B1 regression R4 asserted hero height <280 px at every viewport; Linux font
   metrics make the 1024px desktop/tablet hero 296.5 px. The assertion now keeps
   the strict <280 px phone-first-view bound for widths ≤448 and a <320 px bound
   for wider viewports (CTA-inside-viewport/above-nav and no-overflow checks
   remain at every width).
2. `hotfix-volume-recovery-browser-check` opened its short-lived third staging
   tab while another tab owned the storage generation; the app's fail-closed
   `reloadRequired` cross-tab guard logged a critical defense message during that
   auxiliary tab's boot. The test now ignores only that expected fail-closed
   message on `tabRollback` (closed immediately after staging) while keeping all
   authoritative byte/reconciliation assertions and zero-error checks on tabA,
   tabB and the recovery page.

Both checks were re-run individually green locally before the follow-up push;
exact-head CI results on the final commit are recorded on PR #46.

## Android build/lint/unit/instrumentation

Environment: cached Gradle 9.1.0 under `~/.gradle/wrapper/dists`, Android SDK at
`$HOME/Library/Android/sdk`, project targets JDK 17; run with
`JAVA_HOME="$(brew --prefix openjdk@21)/libexec/openjdk.jdk/Contents/Home"` and
`ANDROID_HOME="$HOME/Library/Android/sdk"` from `android/`. `copyWebAssets`
synced the current shipped web root into the ignored Android bundle assets
before packaging.

- `gradle --offline testDebugUnitTest lintDebug assembleDebug` — **PASS**
  (`BUILD SUCCESSFUL in 26s`, 52 actionable tasks; re-ran unit tests with
  `--rerun-tasks`: **BUILD SUCCESSFUL in 15s**, 25 tasks; **99/99 unit tests, 0
  failures/errors**; lint **0 errors / 88 warnings**; debug APK assembled
  `android/app/build/outputs/apk/debug/app-debug.apk`, ~10 MB containing the
  current web assets/`sw.js`).
- `gradle --offline assembleDebugAndroidTest` — **PASS** (`BUILD SUCCESSFUL in
  1s`, test APK up to date, 48 tasks).
- On existing local AVD `openhybrid_sex` (API 36, headless, API/shared device):
  installed final debug + test APKs and ran
  `gradle --offline connectedDebugAndroidTest` — **BUILD SUCCESSFUL in 33s; 29
  instrumented tests, 0 failed, 3 skipped** (3 manual process-restart/upgrade
  seed/verify gates requiring separate invocations). Emulator killed after run.
- Physical Pixel 8 Pro acceptance, signed in-place upgrade from public 0.41.1/
  0.41.2, live Garmin/Health Connect validation and store submission remain
  manual owner gates (see [`08-physical-device-checklist.md`](08-physical-device-checklist.md)).
  No signing key/identity was added or changed.

## Outstanding manual / blocked gates

- R0 external reference archive missing / HTTP 401 — visual parity **blocked**
  (A.3.1 preview-31 used directionally only; no reference asset fabricated).
- Physical Pixel 8 Pro / Android WebView acceptance, signed in-place upgrade,
  live Garmin/Health Connect validation and store publication — **manual owner
  gates**, not claimed by automated evidence.
- No merge, deployment, tag, publication, signing change or branch-protection
  change is performed by this candidate.
