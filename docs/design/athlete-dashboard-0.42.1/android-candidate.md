# Android 0.42.1 private candidate verification — notification reliability & workout audit

**Private review candidate only — never published.** Existing signing identity
preserved; no key/password/credential committed. Final artifact directory:
`OpenHybrid-Private-Migration/candidate-0.42.1-1666-workout-return/` (outside
the repository). Earlier `candidate-0.42.1-1666-corrections/`,
`candidate-0.42.1-1666-refined/` and `candidate-0.42.1-1666-remediation/`
directories, and all 0.41.x/0.42.0 candidates and public releases, are preserved
but superseded by this candidate.

## Identity and artifacts

- Package `app.openhybrid.android`, versionName **0.42.1**, versionCode **1666**,
  minSdk 26, targetSdk 36, non-debuggable release, Garmin Personal API bridge
  compiled (`-Popenhybrid.garminPersonal=true`).
- Signing certificate SHA-256 (existing project identity, unchanged):
  `48f2f16183534b4011c55aca641b557fd9aba3d535278d6ac62af87dbb9e0bc7`.
- Shipped web build: version 0.42.1, build-id **`b2f1389d60cd6`**, schema v24,
  regenerated precache
  (`openhybrid-v122-merge-h9551a30cf0dc`). Shipped code commit
  `84afdfd732ea5ec4b84f174f119e85af20f1c57e`.

| Artifact (private) | Bytes | SHA-256 |
| --- | ---: | --- |
| `OpenHybrid-0.42.1.apk` | 5,154,421 | `5e7a3737c955db990bb2b13445938d05e9349e811e308a87d731945818dbfe48` |
| `openhybrid-0.42.1-build1666.aab` | 6,158,727 | `0f686ea2e9217087899349227c3c296b2af9afbc5ea35dce5a7406504a05c77d` |
| `OpenHybrid-0.42.0.apk` (upgrade base, published public build) | 5,134,827 | `38ca64e493d11453e3c03ea116bee484a92967e4da936776383345ff8f684df4a` |

Artifact hashes are recorded in the private candidate `SHA256SUMS.txt`; the AAB
stays private and unpublished. `node scripts/privacy-check.mjs --artifact`
passed for the APK and AAB individually (0 findings).

## Verification executed

- **Gradle debug gate (JDK 21, cached Gradle 9.1.0, offline):**
  `testDebugUnitTest lintDebug assembleDebug assembleDebugAndroidTest` —
  **BUILD SUCCESSFUL**; **109/109 unit tests, 0 failures/errors/skipped** (the
  new `WorkoutReturnGateTest` contributes 10); lint **0 errors / 88 warnings**
  (unchanged warning count). Logs: `evidence/gradle-debug.log`,
  `evidence/lint-debug.txt`.
- **Signed release build:** `-Popenhybrid.garminPersonal=true assembleRelease
  bundleRelease` — **BUILD SUCCESSFUL**. Local signing read from the private
  maintainer keystore/signing directory only; no signing material was uploaded
  or committed. Log: `evidence/gradle-release.log`.
- **Release artifact verification:** `node scripts/verify-android-release.mjs
  --apk … --aab … --bundletool … --version-code 1666 --version-name 0.42.1
  --require-garmin-personal` — **OK**: package ID, versionName/Code, targetSdk
  36, non-debuggable, certificate match, valid AAB signature and Garmin Personal
  API markers. Log: `evidence/release-verification.txt`.
- **Emulator instrumentation (headless AVD `openhybrid_sex`, API 36):**
  `connectedDebugAndroidTest` — `29` tests reported, **0 failed, 0 errors, 3
  skipped** (the 3 skipped remain the manual process-restart/upgrade
  seed/verify gates). Animations disabled on the settled emulator. Logs:
  `evidence/gradle-connected.log`, `evidence/instrumentation.xml`.
- **Signed in-place upgrade from public 0.42.0 (1665) with existing synthetic
  athlete data preserved:**
  - Clean public 0.42.0 APK (hash above) installed and launched.
  - Valid synthetic athlete state (`settings.name = "Upgrade Athlete"`, 146
    week entries incl. archived, 244 manual activities, 42 bodyweight entries,
    21 wellness entries, 3 strength goals, 24 schema) seeded in the app-private
    0.42.0 mirror; 0.42.0 relaunched to confirm, then stopped.
  - `adb install -r OpenHybrid-0.42.1.apk` succeeded; package reports
    `versionName=0.42.1 versionCode=1666`, same `firstInstallTime`
    (`2026-12-28 10:02:42`), same signing certificate, MainActivity resumed, no
    FATAL EXCEPTION.
  - On-device mirror before vs after upgrade identical byte size (513,209
    bytes; SHA-256
    `6935dc380c07ac5058969a7ee93b04cf1a0af8f2306d764b16430bb6f9b357d7`),
    byte-identical JSON for `schemaVersion` 24, `activeProgramId`
    `preview_hybrid_build`, `currentWeek` 5, `settings.name` "Upgrade Athlete",
    146 week entries, 42 bodyweight entries, 21 wellness entries, 244 manual
    activities, 3 strength goals and fasting-session data.
  - Logs: `evidence/signed-upgrade.log`, `evidence/upgrade-data-preservation.txt`.
- **Android WebView notification reliability + workout audit (headless API 36
  emulator, 412×915 CSS native viewport, shifted synthetic clock):** 37
  functional checks passed across two runs (26 main + 11 lifecycle), 15
  inspected screenshots, **zero external requests, zero JS exceptions**:
  - Active logging: weight/rep entry, completion/undo, warm-up exclusion,
    exercise switching/rail, superset/circuit rest-after-last and in-place
    completion, exercise substitution, pause/resume (inert logging, frozen
    elapsed/rest), real IME keyboard open/type/Back dismissal, finish/discard;
    finish summary = live totals = History (700 kg/2 sets; separate 1,060 kg
    warm-up/drop/dumbbell/bodyweight calculation case).
  - Real native return: `am start -a app.openhybrid.android.OPEN_WORKOUT`
    returns from Analytics, History and Settings preserving exercise, inputs,
    rest and scroll; force-stop + cold `OPEN_WORKOUT` restores active session,
    logged set, unfinished input and rest timer; stale taps after finish/discard
    never reopen a cockpit; airplane-mode offline cold launch renders.
  - Rest/notifications: ongoing card posted/cancelled, pause/resume, ±15 s,
    native receiver `REST_ADD` reconciled once, skip, background + lock/unlock
    continuity, 30 s expiry, notification action return.
  - Usability: published safe-area insets (48.76 px top / 32 px bottom), Light /
    dark / AMOLED / 200% text no horizontal overflow, all five destinations,
    Android Back History→Home and cockpit→Train landing.
  - Logs/evidence: `evidence/audit-json/android-workout-audit.json`,
    `evidence/audit-json/android-lifecycle-audit.json`,
    `evidence/audit-screenshots/`; method in
    [`android-workout-audit.md`](android-workout-audit.md).
- **Updated Android WebView visual captures:** the same final debug web assets
  were captured via WebView CDP into 28 PNGs (preserved in
  `evidence/android-webview/` with `webview-final-evidence.json`), and the
  public gallery `d/android-webview-*.webp` set was refreshed from them (6
  groups, 28 captures, zero external requests, zero JS exceptions).
- **Local web verification on the code tree:** `npm run verify` **PASS**:
  privacy, typecheck, version 0.42.1/1666, build-id
  `b2f1389d60cd6`, precache `openhybrid-v122-merge-h9551a30cf0dc`,
  workflow/theme/register/Studio-3 guards, **5,012 Node tests passed, 0
  failed**, smoke. Full Chromium inventory **104/104 checks passed** in
  1,431.9 s (`--concurrency=4`; 4 checks hit their bounded timeout and passed
  on their documented retry: c2-observation 180 s, backup-import 420 s,
  athlete-dashboard-0421-remediation 300 s, touch-target 240 s; no timeout was
  ignored and no assertion was weakened). Contrast audit PASS (1,515 runs,
  0 findings); performance baseline PASS (first paint online 148 ms / offline
  152 ms; DOM bounded 393→79 nodes; 30/30 offline legacy launches);
  tap-map audit PASS. Evidence copied to candidate `evidence/`.

## Exact-head GitHub CI (code commit `84afdfd732ea5ec4b84f174f119e85af20f1c57e`)

See [`verification.md`](verification.md) and the PR #48 delivery report for
exact run IDs/conclusions. The final candidate artifact was built from this
exact code commit; subsequent documentation/evidence commits change no shipped
asset or build identity.
