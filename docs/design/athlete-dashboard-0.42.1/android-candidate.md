# Android 0.42.1 private candidate verification — final corrected

**Private review candidate only — never published.** Existing signing identity
preserved; no key/password/credential committed. Final artifact directory:
`OpenHybrid-Private-Migration/candidate-0.42.1-1666-corrections/` (outside the
repository). Earlier `candidate-0.42.1-1666-refined/` and
`candidate-0.42.1-1666-remediation/` directories are preserved but superseded by
this final corrected candidate. Prior 0.41.x/0.42.0 candidates and public
releases are unchanged.

## Identity and artifacts

- Package `app.openhybrid.android`, versionName **0.42.1**, versionCode **1666**,
  minSdk 26, targetSdk 36, non-debuggable release, Garmin Personal API bridge
  compiled (`-Popenhybrid.garminPersonal=true`).
- Signing certificate SHA-256 (existing project identity, unchanged):
  `48f2f16183534b4011c55aca641b557fd9aba3d535278d6ac62af87dbb9e0bc7`.
- Shipped web build: version 0.42.1, build-id **`bdcf2eb2dcc64`**, schema v24,
  regenerated precache (`openhybrid-v122-merge-h6fe7d0de338e`, including
  `css/dashboard-remediation.css`). Shipped code commit
  `7696af528957a3cea6e460019bfecd073ca54eda`.

| Artifact (private) | Bytes | SHA-256 |
| --- | ---: | --- |
| `OpenHybrid-0.42.1.apk` | 5,153,309 | `c625f32a8c47d431ce856c6e9e8cec0f77c3aa10afa52e79a66e1bfbb4a5b62f` |
| `openhybrid-0.42.1-build1666.aab` | 6,157,037 | `de6fefa1acc92a451a6525c20212e9adf81edead25f58f1ff16cae3dd8ee211d` |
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
  `connectedDebugAndroidTest` on the final corrected tree — `29` tests reported,
  **0 failed, 0 errors, 3 skipped** (the 3 skipped are the manual
  process-restart/upgrade seed/verify gates); animations disabled on the
  settled emulator. A first freshly booted attempt hit the transient emulator
  `AssetManager is open but the native object is gone` crash in
  `WebViewAssetLoader`; the immediate bounded rerun passed 29/0/0/3. Log:
  `evidence/gradle-connected.log`, `evidence/instrumentation.xml`.
- **Signed in-place upgrade from public 0.42.0 (1665) with existing athlete
  data preserved:**
  - Clean public 0.42.0 APK (hash above) installed and launched.
  - A valid synthetic athlete state (`settings.name = "Upgrade Athlete"`, 146
    week entries incl. archived entries, 244 manual activities, 42 bodyweight
    entries, 21 wellness entries, 3 strength goals, fasting history, schema v24) was placed in the 0.42.0
    app-private state mirror; 0.42.0 was relaunched, confirmed the seeded state,
    then stopped.
  - `adb install -r OpenHybrid-0.42.1.apk` succeeded; package reports
    `versionName=0.42.1 versionCode=1666`, same `firstInstallTime`
    (`2026-12-30 22:54:22`), same signing certificate, MainActivity resumed, no
    FATAL EXCEPTION in logcat.
  - On-device mirror before vs after upgrade: identical byte size (513,200
    bytes; SHA-256
    `41519f6b9f3bcc1c027579ce0e8ccc2b85d7e2280c7edf98d0b4165c63eee517`),
    identical JSON for `schemaVersion` (24), `activeProgramId` (still
    `preview_hybrid_build`), `currentWeek` (5), `settings.name` ("Upgrade
    Athlete"), 146 week entries, 42 bodyweight entries, 21 wellness entries,
    244 manual activities, 3 strength goals and fasting-session data all equal.
  - Logs: `evidence/signed-upgrade.log`, `evidence/upgrade-data-preservation.txt`. (Headless-emulator `adb screencap`
    displayed a compositor tile duplication of the WebView surface; CDP
    captures show the actual WebView render correctly, so final visual evidence
    uses CDP screenshots rather than the corrupted emulator `screencap` frames.)
- **Android WebView interactive check (debug shell with exact final web assets,
  WebView 133/API 36 emulator, CDP):** `evidence/android-webview-final-check.mjs`
  — **PASS, 28 CDP screenshots, 6/6 check groups, zero external requests, zero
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
     and visually verified. At 200% text the category picker was opened and
     verified in WebView: **2 readable columns, 25.28px labels, 0 overflow,
     0 clipped labels, 0 targets under 44px** (`picker200` in
     `evidence/webview-final-evidence.json`), with the new
     `android-webview-picker-open-390-200pct` and
     `android-webview-analytics-390-state-noplan` captures.
  6. Settings, active Resume → cockpit → Android Back survive without state
     loss; final New Home restored.
  Log: `evidence/android-webview-final-check.log`,
  `evidence/webview-final-evidence.json`; all 28 captures are indexed in the
  public gallery under `gallery/d/android-webview-*.webp`.
- **Manual gates deferred (not simulated):** physical Pixel 8 Pro acceptance
  (sensors, permissions/alarms, real WebView/TalkBack, launcher timing,
  background GPS/Health Connect/notification behaviour), live Garmin Connect
  Personal API/Health Connect validation, Play Store submission, public
  tag/release publication, signing-identity or branch-protection changes.
