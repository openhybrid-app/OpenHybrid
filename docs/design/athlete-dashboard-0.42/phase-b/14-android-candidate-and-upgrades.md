# Android 0.42.0 (1665) — private release-candidate evidence (R13)

*Private review candidate only — outside Git, never published. Existing
signing identity preserved; no key, password or credential committed.*
Artifact directory: `OpenHybrid-Private-Migration/candidate-0.42.0-1665/`
(outside the repository). Prior 0.41.x candidate artifacts and public releases
were left untouched.

## Signing identity and source

- Package `app.openhybrid.android`, versionName `0.42.0`, versionCode **1665**,
  minSdk 26, targetSdk 36, **non-debuggable release**, compiled Garmin Personal
  API bridge (`-Popenhybrid.garminPersonal=true`).
- Signing certificate SHA-256 (unchanged existing project identity):
  `48f2f16183534b4011c55aca641b557fd9aba3d535278d6ac62af87dbb9e0bc7`
  (keystore alias `openhybrid-release`, private keystore/password files read
  only from the maintainer-controlled private migration directory; not copied
  into the repo or artifacts).
- Shipped web build: version 0.42.0, build-id `bad6c1ba508c1`, precache `sw.js`
  regenerated; source candidate is the B.1.1 commit
  `831830b68b7b8a312d6870b267e378a2348bf925` on branch
  `opencode/athlete-dashboard-0.42-b`. The release artifacts were rebuilt after
  that commit with deterministic identical hashes; follow-up head
  `8d5b8cbaaf2aec6bd78fc6f53b822548b237a2e7` changed only the unshipped
  `prototype/` selector escaping (CodeQL) and subsequent evidence updates are
  docs-only, so the shipped web/Android tree and build-id are identical. Exact
  source commit, artifact SHA-256 and verification summary are also written to
  the private `evidence/RELEASE-EVIDENCE-SUMMARY.md`.

## Artifacts (private, not for publication)

| Artifact | Bytes | SHA-256 |
|---|---:|---|
| `OpenHybrid-0.42.0.apk` | 5,134,403 | `7c53167f3116d41bf813430a0b7272c68e84ef5895ccb7f19f073b82b29db15b` |
| `openhybrid-0.42.0-build1665.aab` | 6,138,026 | `0cf0b152ad5176fa05e1d5abe042c779c152c287077d22cae9d2c75f5e37b443` |
| `OpenHybrid-0.41.2-private-base.apk` (upgrade base) | 4,971,684 | `447aa86f4e102844b9e9cad1beed737bd5b00145c90f15d0041953ed4d20ecba` |

(Sizes and SHA-256 hashes are also recorded in the private candidate
`SHA256SUMS.txt` and final report.)

## Verification executed

- **Gradle (JDK 21 runtime, project JDK 17 target, offline, cached Gradle
  9.1.0):**
  - `testDebugUnitTest lintDebug assembleDebug assembleDebugAndroidTest` —
    **BUILD SUCCESSFUL**, **99/99 unit tests, 0 failures/errors**, lint
    **0 errors / 88 warnings**, debug + androidTest APKs assembled.
  - `-Popenhybrid.garminPersonal=true assembleRelease bundleRelease` —
    **BUILD SUCCESSFUL** (signed release APK + AAB).
- **Release artifact verification:**
  `node scripts/verify-android-release.mjs --apk … --aab … --bundletool
  <bundletool-all-1.17.2.jar> --version-code 1665 --version-name 0.42.0
  --require-garmin-personal` — **OK**: package ID, versionName/Code, targetSdk
  36, non-debuggable, APK+AAB certificate match, valid AAB signature, compiled
  Garmin Personal API markers. Log: `evidence/release-verification.txt`.
- **Emulator instrumentation (headless AVD `openhybrid_sex`, API 36):**
  `connectedDebugAndroidTest` — **29 tests, 0 failed, 3 skipped** (the 3 are
  the manual process-restart/upgrade seed/verify gates, run separately below);
  `scripts/android-personal-upgrade-check.sh` — **PASS**: genuine AndroidKeyStore
  credential tests 7/7, staged-sync/metadata 4/4, restart seed 1/1 → force-stop
  → restart verify 1/1; debug 0.41.2/1664 base in-place upgrade seed/verify also
  **PASS** (`evidence/android-debug-upgrade-final.log`).
- **Signed in-place upgrades** (`evidence/signed-upgrade-final.log`):
  - Public **0.41.1 (1663)** APK (SHA-256 `6e138f2482c23da71577237c7fc6398a18c59b0f0b6ae3a2f9dd7a4b3e0a1811`)
    installed and launched; `adb install -r OpenHybrid-0.42.0.apk` succeeded;
    dumpsys `0.42.0 / 1665`, same firstInstallTime, MainActivity top-resumed,
    signer cert unchanged.
  - Private **0.41.2 (1664)** signed base installed and launched; same in-place
    upgrade succeeded to `0.42.0 / 1665` with firstInstallTime preserved and
    same signing certificate.
  - Note: public GitHub release line is 0.41.1 (0.41.2 exists as a local/private
    base build from commit `9ed9dcd4`; no new public artifact was published).
- **Android WebView (debug app, same shipped web assets/shell, WebView
  DevTools/CDP; release debugging is disabled by design):**
  evidence `evidence/webview-dashboard-evidence.json`,
  `android-webview-dashboard.png`, `android-webview-active.png`:
  - New dashboard opens at 0.42.0 with five-item nav Home/Train/History/
    Analytics/Plans, zero document overflow, UA includes `OpenHybrid/0.42.0 (Android)`.
  - Analytics opens Strength with 3×3 category grid, `aria-current="page"`,
    hero/chart live.
  - History opens exact overlay; Android Back (`keyevent 4`) returns to New
    Home.
  - Active scenario shows Resume workout CTA; Resume opens the cockpit with
    active exercise rows; Android Back returns to New Home with state intact.
  - Zero external requests and zero runtime exceptions.
- Deferred manual gates (not simulated): physical Pixel 8 Pro arm/touch/
  safe-area/offline acceptance, live Garmin/Health Connect account validation,
  Play Store submission, public tag/GitHub release publication, signing-identity
  or branch-protection changes.

## Evidence files (outside Git)

`OpenHybrid-Private-Migration/candidate-0.42.0-1665/evidence/` contains the
Gradle debug/release/connected logs, `instrumentation.xml`,
`android-restart-final.log`, `android-debug-upgrade-final.log`,
`signed-upgrade-final.log`, `release-verification.txt`, WebView dashboard
check script/log/JSON/screenshots, and the 0.41.2 base build log. No credentials
or real athlete data are present; fixtures are synthetic.
