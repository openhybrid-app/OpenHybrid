# Android 0.42.1 private candidate verification — final refined

**Private review candidate only — never published.** Existing signing identity
preserved; no key/password/credential committed. Final artifact directory:
`OpenHybrid-Private-Migration/candidate-0.42.1-1666-refined/` (outside the
repository). The earlier `candidate-0.42.1-1666-remediation/` directory is
preserved but superseded by this refined candidate. Prior 0.41.x/0.42.0
candidates and public releases are unchanged.

## Identity and artifacts

- Package `app.openhybrid.android`, versionName **0.42.1**, versionCode **1666**,
  minSdk 26, targetSdk 36, non-debuggable release, Garmin Personal API bridge
  compiled (`-Popenhybrid.garminPersonal=true`).
- Signing certificate SHA-256 (existing project identity, unchanged):
  `48f2f16183534b4011c55aca641b557fd9aba3d535278d6ac62af87dbb9e0bc7`.
- Shipped web build: version 0.42.1, build-id **`bf7cecc8fd921`**, schema v24,
  regenerated precache (`openhybrid-v122-merge-hcd141ba0fdcf`, including
  `css/dashboard-remediation.css`).

| Artifact (private) | Bytes | SHA-256 |
| --- | ---: | --- |
| `OpenHybrid-0.42.1.apk` | 5,145,741 | `fdec2901465968785efff521857a2137dffda45ec37057e8f639b5cb9634ec38` |
| `openhybrid-0.42.1-build1666.aab` | 6,149,482 | `457bcbe0a3fddf1731190fb36998755889dc2ab5721c90e2d1309c18871b95f3` |
| `OpenHybrid-0.42.0.apk` (upgrade base, published public build) | 5,134,827 | `38ca64e493d11453e3c03ea116bee484a92967e4da93677638345ff8f684df4a` |

Artifact hashes are recorded in the private candidate `SHA256SUMS.txt`; the AAB
stays private and unpublished.

## Verification executed

- **Gradle debug gate (JDK 21, cached Gradle 9.1.0, offline):**
  `testDebugUnitTest lintDebug assembleDebug assembleDebugAndroidTest` —
  **BUILD SUCCESSFUL**; **99/99 unit tests, 0 failures/errors**; lint **0 errors
  / 88 warnings**; debug/androidTest APKs assembled. Log:
  `evidence/gradle-debug.log`.
- **Signed release build:** `-Popenhybrid.garminPersonal=true assembleRelease
  bundleRelease` — **BUILD SUCCESSFUL**. Local signing read from the private
  maintainer keystore/signing directory only. Log: `evidence/gradle-release.log`.
- **Release artifact verification:** `node scripts/verify-android-release.mjs
  --apk … --aab … --bundletool … --version-code 1666 --version-name 0.42.1
  --require-garmin-personal` — **OK**: package ID, versionName/Code, targetSdk
  36, non-debuggable, certificate match, valid AAB signature and Garmin Personal
  API markers. Log: `evidence/release-verification.txt`.
- **Emulator instrumentation (headless AVD `openhybrid_sex`, API 36):**
  `connectedDebugAndroidTest` on the final tree — `29` tests reported, **0
  failed, 0 errors, 3 skipped** (the 3 skipped are the manual
  process-restart/upgrade seed/verify gates); animations disabled on the
  settled emulator. Log: `evidence/gradle-connected.log`,
  `evidence/instrumentation.xml`.
- **Signed in-place upgrade from public 0.42.0 (1665) with existing athlete
  data preserved:**
  - Clean public 0.42.0 APK (hash above) installed and launched.
  - A valid synthetic athlete state (`settings.name = "Upgrade Athlete"`, 146
    week entries incl. archived entries, 244 manual activities, 42 bodyweight
    entries, 21 wellness entries, 3 strength goals, fasting history, schema v24) was placed in the 0.42.0
    app-private state mirror; 0.42.0 was relaunched, confirmed the seeded state
    (screenshot-on-device check), then stopped.
  - `adb install -r OpenHybrid-0.42.1.apk` succeeded; package reports
    `versionName=0.42.1 versionCode=1666`, same `firstInstallTime`
    (`2026-12-30 19:10:33`), same signing certificate, MainActivity resumed, no
    FATAL EXCEPTION in logcat.
  - On-device mirror before vs after upgrade: identical byte size (513,208
    bytes), identical JSON for `schemaVersion` (24), `activeProgramId` (still
    `preview_hybrid_build`), `currentWeek` (5), `settings.name` ("Upgrade
    Athlete"), 146 week entries, 42 bodyweight entries, 21 wellness entries,
    244 manual activities, 3 strength goals and fasting-session data all equal.
  - Log: `evidence/signed-upgrade.log`. (Headless-emulator `adb screencap`
    displayed a compositor tile duplication of the WebView surface; CDP
    captures show the actual WebView render correctly, so final visual evidence
    uses CDP screenshots rather than the corrupted emulator `screencap` frames.)
- **Android WebView interactive check (debug shell with exact final web assets,
  WebView 133/API 36 emulator, CDP):** `evidence/android-webview-final-check.mjs`
  — **PASS, 26 CDP screenshots, 6/6 check groups, zero external requests, zero
  JS exceptions**:
  1. Home + Analytics render without horizontal overflow at 320/390/412/768/
     1440 CSS px (768/1440 captured at 1.25/0.75 DPR to fit the 1080px emulator
     surface; layout viewport widths exact).
  2. Compact category picker opens and all nine Analytics categories select
     without overflow; Strength, range 6M and History capture states verified.
  3. History is a static primary view under the persistent five-item dock
     (`aria-current=page`, nav not inert); detail Back and Android Back return
     to New Home.
  4. Legacy Weekly review opens inside New shell with persistent dock and
     returns to Analytics.
  5. Light, AMOLED, 200% text, empty/no-plan and partial/unrated states captured
     and visually verified.
  6. Settings, active Resume → cockpit → Android Back survive without state
     loss; final New Home restored.
  Log: `evidence/android-webview-final-check.log`,
  `evidence/webview-final-evidence.json`; all 26 captures are indexed in the
  public gallery under `gallery/d/android-webview-*.webp`.
- **Manual gates deferred (not simulated):** physical Pixel 8 Pro acceptance
  (sensors, permissions/alarms, real WebView/TalkBack, launcher timing,
  background GPS/Health Connect/notification behaviour), live Garmin Connect
  Personal API/Health Connect validation, Play Store submission, public
  tag/release publication, signing-identity or branch-protection changes.
