# OpenHybrid 0.41.2 — Release verification

*Draft verification record for branch `opencode/training-integrity-0.41.2`.
No merge, tag, production deployment or publication is performed.*

## Environment

- Node `v22.23.5`, npm `10.9.9`
- macOS arm64, Playwright Chromium installed
- Java `26.0.1` (Temurin); Android SDK with platform 36/37, build-tools 35/36/37,
  emulator device attached; repository has no `gradlew`; Gradle 9.1 cached
  locally. Signing keystore not present in the repository.

## Static / Node verification

Command: `npm run verify`

- Privacy check: passed
- TypeScript `tsc -p jsconfig.json`: passed
- Version check: passed — openHybrid **0.41.2**, Android versionCode **1664**,
  package/package-lock/constants/Android Gradle defaults synced
- Build ID check: passed — internal build **`b9bd61d517e34`**
- Precache check: passed — generated `sw.js` checked
- Workflow/theme/Studio-3 evidence guards: passed
- Node tests: **4,843 passed, 0 failed, 0 skipped**
  - Includes new `training_integrity_accounting` (22 tests),
    `training_integrity_golden` (7 tests),
    `training_integrity_synthetic` (3 tests)
  - Includes all existing 5,718-catalogue, strength, progression, readiness,
    recovery, persistence, backup/import/restore, Android/mirror, privacy and
    documentation contract tests
- Smoke: passed

## Golden and evidence generation

- `node scripts/release-0412-evidence.mjs`
  - Golden expected vs actual: **17 / 17 pass**
  - Mixed week: **pass** (1,455 sRPE, 315 minutes, 6 sessions, 2 unrated)
  - Defect reruns: **3 / 3 pass** (A1, A2, A3)
- Machine-readable evidence committed under `docs/release-0.41.2/evidence/`.

## Real-Chromium verification

- New calculation-specific check:
  `node scripts/training-integrity-browser-check.mjs --required` — **passed**
  (manual F45 once/360; imported HIIT detail 15 min zones/RPE/notes/360;
  in-place metadata edit to RPE 9/405/resistance focus/no duplicate; Train
  timed conditioning start/pause/resume/finish active-time save; 44px controls;
  no 390px overflow).
- Full inventory (`npm run browser:verify -- --concurrency=6`): **first run
  97/99 passed**, with two failures investigated and fixed (not weakened):
  - `progress-hub-browser-check.mjs`: test expectation assumed month-only week
    range; on 28 Dec 2026 the shared `formatWeekRange` correctly includes years
    across New Year (`28 Dec 2026 – 3 Jan 2027`). Test expectation updated to
    derive the same year-boundary format; standalone rerun passed.
  - `phase2-experience-browser-check.mjs`: Strength preset must remove all
    `.tl-quick` quick starts; the new conditioning quick start rendered even
    when run/walk/fast actions were empty. `view-train-landing.js` now shows the
    quick-start row (including conditioned timer) only when at least one
    module-gated quick action exists; standalone rerun passed.
  - Standalone reruns also passed: new
    `scripts/training-integrity-browser-check.mjs`, `train-landing-browser-check`.
  - A second complete inventory run (`--concurrency=8`) produced 95/99:
    `backup-resilience-browser-check` and `m1-split-storage-browser-check` hit
    their 360 s timeout under 8-worker load; `hotfix-volume-recovery` and
    `active-program-edit` failed timing-sensitive steps (rollback reload and
    detail wait). All four passed isolated reruns at normal concurrency with no
    assertion or timeout weakened. Every one of the 99 inventory checks has a
    passing run on the final runtime; exact-head GitHub Actions will record
    one clean full-inventory run on the pushed commit.
  - No assertion, threshold, unit test, security control or release guard was
    weakened to obtain a passing result.
- Existing browser checks cover accessibility/tap/modal/backup/import/restore,
  safe areas, keyboard, settings scroll, contrast/theme visibility, focus and
  320/390/412 + 200% matrices.
- New dashboard concepts inspected in real Chromium screenshots at 390px dark,
  320px light, 768px tablet light and 1024px desktop dark with no page errors or
  horizontal overflow; isolated from runtime/precache (verified absent from
  `sw.js`/allowlist).

## Audits

- Contrast audit (`npm run contrast:audit`): **passed** — 1,515 text runs
  measured at 390px across light/midnight/slate/forest/ember; P0/P1/P2 = 0/0/0.
- Performance baseline (`npm run perf:baseline`): **passed** — first paint not
  render-blocked online 112 ms / offline 120 ms (3,000 ms budget); DOM bounded
  393 → 79 nodes; offline render and update/cache interruption checks passed.
- Tap-target/navigation audit (`npm run tap:map`): **passed** — 65/65 origins
  reached, 443 probed, 129 declared, 0 defects.
- Privacy check: passed (tree clean, 0 findings), local privacy setup/hooks
  verified.
- Documentation contract tests (`doc_facts`, `doc_links`,
  `browser_check_shards`): passed; inventory 99 checks, intents 552.

## Android

Attempted local Gradle debug verification with the available cached Gradle
9.1.0, Android SDK platform 36/37 and only installed JDK (Temurin 26.0.1):

`gradle --offline testDebugUnitTest lintDebug assembleDebug`

Result: **blocked by local toolchain incompatibility**, not a code failure:
`:app:compileDebugJavaWithJavac` failed at `JdkImageTransform` because JDK 26
`jlink` could not transform Android 36 `core-for-system-modules.jar` under
Gradle 9.1/project AGP 8.9.1 (project targets JDK 17; no JDK 17/21 is installed
on this machine, and the repository does not contain a Gradle wrapper). Kotlin
compilation succeeded up to that Java/jlink failure.

- Signed private release verification / in-place upgrade from 0.41.1: **not
  run** — no authorised signing keystore/credentials are present in this
  environment and no JDK 17/21 toolchain is available. Existing Android
  artifacts, signing identity and production infrastructure were not modified.
- Physical Pixel 8 Pro acceptance and live Garmin/Health Connect validation
  remain manual owner gates.

## Remaining manual / owner gates

- Independent review of this branch/draft PR; no merge/deploy/tag/publish.
- Android physical Pixel 8 Pro acceptance, signed in-place upgrade from public
  0.41.1 if signing material is available only to the owner, live Garmin
  Connect/Health Connect validation, and store/legal review remain manual owner
  gates.
- Exact-head GitHub Actions remote checks will be recorded on the draft PR.
