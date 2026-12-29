# Phase B — verification record

*Branch `opencode/athlete-dashboard-0.42-b` (review candidate only; not merged,
tagged, deployed or published). Environment: macOS arm64, Node 22.23.5,
Playwright Chromium; system default JDK 26.0.1, Homebrew JDK 21 used for Android
(project targets JDK 17).*

## Static / Node / build guards

| Command | Result | Evidence |
|---|---|---|
| `npm run verify` | **PASS** | privacy check 0 findings; typecheck passed; version check **0.42.0 / Android versionCode 1665**; build-id **`b085b999f7d63`** current; precache `sw.js` current; workflow gates passed; theme guard 1311 legacy literals/no new literals; Studio 3 evidence guard passed; **4,954 Node tests passed, 0 failed** (includes 13 new production dashboard/persistence/owner-fix tests + 3 supplied B1 core tests + all preserved A.1–A.3.1 and pre-existing tests); `SMOKE OK`. |
| `node scripts/athlete-dashboard-042-production-browser-check.mjs` | **PASS** | **8/8 real-Chromium check groups** against production build with synthetic fixtures: classic→next Settings switch/five-item nav/History→classic; Today values/first-view/responsive 320–1440/44px targets; personalisation indicators/cards/goals/transfer/reset/reload persistence; nine Analytics areas/ranges/charts/tables/drilldown/focus/strength actual-vs-estimated/muscle map; mobile Analytics plot first-view fit 390/412; nine scenario states/day dialogs/Back; Light/dark/AMOLED + 200% text + reduced motion; History/deep-link integration. Runtime ~95 s locally; no console/page errors; zero external requests. |
| `npm run contrast:audit` | **PASS** | 1,515 text runs measured across light/midnight/slate/forest/ember at 390 px; P0/P1/P2 = 0/0/0; no new low-contrast text (existing ratchet unchanged). New dashboard uses the same Studio 3 tokens and audited theme surfaces. |
| `npm run perf:baseline` | **PASS** | First paint not render-blocked online/offline (within 3,000 ms budget); DOM bounded as history grows; offline render/update/cache-interruption checks passed. Production read model cache performance bounded (see `02-calculation-and-golden-evidence.md`). |
| `npm run tap:map` | **PASS** | 65/65 origins reached · 443 taps probed · 129 declared · 0 defects (classic production crawl). |
| `npm run browser:verify -- --concurrency=4` (100 checks) | **PASS locally; exact-head CI re-run pending final compact CSS commit** | Local full inventory run: **all 100 required checks passed** in 1102.8 s (1 load-induced timeout retry on `m1-rollback-browser-check`, passed retry; no assertion change) — 99 pre-existing checks unchanged + new production dashboard check 8/8 (123.3 s). That run passed on commit `c9a75f4c`; the subsequent CI shard 3 on Linux exposed two first-view overflow assertions due to Linux font metrics (`Today` strip 31.5 px and Strength chart 14.9 px over the fixed nav), fixed by compacting mobile padding/gaps/non-interactive line boxes only (no information removed, all 44 px controls retained, new screenshots recaptured). The production check re-passed 8/8 locally on the compacted CSS; exact-head CI results are recorded on PR #46. |
| `node scripts/athlete-dashboard-042-production-capture.mjs` | **PASS** | 11 real production screenshots captured to `phase-b/previews/` and inspected. |

## Golden and persistence coverage

- Supplied B1 patch tests: `tests/athlete_dashboard_b1.test.js` 3/3 pass.
- Production model/persistence suite: `tests/athlete_dashboard_b_production.test.js`
  13/13 pass — mixed week 1,455/315/6, F45 360→315/edit 1,410, structured
  2,502.5 kg/60 reps/5 sets, unknown effort vs zero, motorsport separation,
  range boundaries/leap/DST-safe dates, cached determinism/invalidation,
  3-year synthetic history, exact actual-vs-estimated goals (104.96 vs 105,
  230 lb target, future evidence), schema-v24 additive contract/export/import,
  merge/device-local prefs, backup stripping, explicit layout opt-in/rollback,
  Android mirror/split storage/reset, planning morning walk + planned
  strength distinction, and resolved owner observations (completeness
  denominator, one-decimal detail e1RM, injected running reference date,
  injected load through-date).
- Existing A.1/A.2/A.3.1 suites and all pre-existing tests remain green with no
  assertion or threshold weakened.

## Browser inventory

The authoritative inventory in `scripts/lib/browser-check-inventory.mjs`
contains **100** checks: the 99 pre-existing checks untouched plus
`scripts/athlete-dashboard-042-production-browser-check.mjs` (300 s bounded
timeout). Baseline recomputation and `tests/athlete_dashboard_a2_baseline.test.js`
record the updated count/fingerprint; the 731-capability historical baseline
and all destination/action/settings/module/section/exercise counts are
preserved.

## Android build/lint/unit/instrumentation

Environment: cached Gradle 9.1.0, Android SDK at
`$HOME/Library/Android/sdk`, project targets JDK 17. Default JDK 26
first failed at the known Gradle/AGP `JdkImageTransform` `jlink` toolchain
incompatibility (not a code failure). Re-run with the installed Homebrew JDK 21:

`JAVA_HOME="$(brew --prefix openjdk@21)/libexec/openjdk.jdk/Contents/Home" ANDROID_HOME="$HOME/Library/Android/sdk" gradle --offline testDebugUnitTest lintDebug assembleDebug`

- **PASS** — `BUILD SUCCESSFUL in 48s`; 52 actionable tasks (Kotlin compiled,
  unit tests passed **99/99, 0 failed**, lint **0 errors / 88 warnings**,
  debug APK assembled at `android/app/build/outputs/apk/debug/app-debug.apk`,
  9.9 MB). APK contains `assets/www/js/dashboard/view.js`,
  `assets/www/css/dashboard-next.css` and updated `index.html`/`sw.js`.
- `gradle --offline assembleDebugAndroidTest` — **PASS** (3s), instrumentation
  test APK assembled at
  `android/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk`.
- **On-emulator instrumentation** — started the existing local AVD
  `openhybrid_sex` headless (API 36), installed the final debug APK
  (`10 MB`), and ran `gradle --offline connectedDebugAndroidTest`:
  **BUILD SUCCESSFUL in 21s; 29 instrumented tests, 0 failed, 3 skipped**
  (the three skipped tests are the manual process-restart/upgrade seed/gate
  variants that require separate invocations). The final debug APK was
  reassembled with the final web assets before this run.
- Physical Pixel 8 Pro acceptance, signed in-place upgrade from public 0.41.1/
  0.41.2, live Garmin/Health Connect validation and store submission remain
  manual owner gates (see
  [`08-physical-device-checklist.md`](08-physical-device-checklist.md)). No
  signing key/identity was added or changed.

## Outstanding manual / blocked gates

- R0 external reference archive missing / HTTP 401 — visual parity blocked.
- Physical device, signed upgrade, live provider validation and publication
  require separate owner action.
