# Android 0.42.1 private candidate verification

**Private review candidate only — never published.** Existing signing identity
preserved; no key/password/credential committed. Artifact directory:
`OpenHybrid-Private-Migration/candidate-0.42.1-1666-remediation/` (outside the
repository). Prior 0.41.x/0.42.0 candidates and public releases are preserved
unchanged.

## Identity and artifacts

- Package `app.openhybrid.android`, versionName **0.42.1**, versionCode **1666**,
  minSdk 26, targetSdk 36, non-debuggable release, Garmin Personal API bridge
  compiled (`-Popenhybrid.garminPersonal=true`).
- Signing certificate SHA-256 (existing project identity, unchanged):
  `48f2f16183534b4011c55aca641b557fd9aba3d535278d6ac62af87dbb9e0bc7`.
- Shipped web build: version 0.42.1, build-id **`b00cc121b04ac`**, regenerated
  precache (including `css/dashboard-remediation.css`), schema v24.

| Artifact (private) | Bytes | SHA-256 |
| --- | ---: | --- |
| `OpenHybrid-0.42.1.apk` | 5,141,845 | `ed64058e95193c4651fd8e9ac376ae3c4d8ec36169fc3237ec3f24cb25be3214` |
| `openhybrid-0.42.1-build1666.aab` | 6,145,564 | `4316b2928eda8c6555aaf6788ac253eaa16f5f82a29e6a7d75fdb099921d29ca` |
| `OpenHybrid-0.42.0.apk` (upgrade base, existing public build) | 5,134,827 | `38ca64e493d11453e3c03ea116bee484a92967e4da93677638345ff8f684df4a` |

Artifact hashes are recorded in the private candidate `SHA256SUMS.txt`.

## Verification executed

- **Gradle debug gate (JDK 21, offline cached Gradle 9.1.0):**
  `testDebugUnitTest lintDebug assembleDebug assembleDebugAndroidTest` —
  **BUILD SUCCESSFUL**; **99/99 unit tests, 0 failures/errors**; lint **0 errors
  / 88 warnings**; debug/androidTest APKs assembled.
- **Signed release build:** `-Popenhybrid.garminPersonal=true assembleRelease
  bundleRelease` — **BUILD SUCCESSFUL**. Local signing read from the private
  maintainer keystore/signing directory only.
- **Release artifact verification:** `node scripts/verify-android-release.mjs
  --apk … --aab … --bundletool … --version-code 1666 --version-name 0.42.1
  --require-garmin-personal` — **OK**: package ID, versionName/Code, targetSdk
  36, non-debuggable, APK+AAB certificate match, valid AAB signature and Garmin
  Personal API markers. Log: `evidence/release-verification.txt`.
- **Emulator instrumentation (headless AVD `openhybrid_sex`, API 36):**
  first run after cold boot hit an emulator WebView/AssetManager process crash
  in two launcher-icon tests while the AVD was still settling; after disabling
  window/transition/animator scales on the emulator and rerunning the unchanged
  test command, `connectedDebugAndroidTest` passed **29 tests, 0 failed,
  0 errors, 3 skipped** (the 3 skipped are the manual process-restart/upgrade
  seed/verify gates). Log: `evidence/gradle-connected.log`,
  `evidence/instrumentation.xml`.
- **Signed in-place upgrade from public 0.42.0 (1665):** installed the exact
  published public `OpenHybrid-0.42.0.apk` (hash above), launched it, then
  `adb install -r OpenHybrid-0.42.1.apk` succeeded; package reports
  `versionName=0.42.1 versionCode=1666`, `firstInstallTime` preserved
  (`2026-12-30 15:34:11`), same certificate, MainActivity resumed, no crash in
  logcat. Log: `evidence/signed-upgrade.log`.
- **Android WebView interactive check (debug shell with final web assets,
  WebView 133/API 36 emulator, CDP):** New dashboard opens at 0.42.1, five-item
  nav, zero overflow, zero external requests/exceptions; Analytics opens
  Strength with 3×3 category grid, active state, live chart; History opens as
  the new primary view under the persistent dock and Android Back returns to
  New Home; active resume opens the cockpit and Android Back returns without
  losing state. Evidence: `evidence/android-webview-dashboard-check.log`,
  `webview-dashboard-evidence.json`, `android-webview-dashboard.png`,
  `android-webview-active.png` (copied into the public gallery under
  `gallery/c/`). One transient WebView reload timeout on the first cold debug
  launch passed on unchanged rerun; no code change was needed.
- **Manual gates deferred (not simulated):** physical Pixel 8 Pro acceptance
  (sensors, permissions/alarms, real WebView/TalkBack, launcher timing,
  background GPS/Health Connect/notification behaviour), live Garmin Connect
  Personal API/Health Connect validation, Play Store submission, public
  tag/release publication, signing-identity or branch-protection changes.
