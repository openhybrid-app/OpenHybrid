# openHybrid — maintainer handoff

*Current baseline snapshot: 23 December 2026.*

## Unreleased Phase 3 candidate · 0.38.0 (versionCode 1656)

Branch `opencode/phase3-adaptive-planning` implements Phase 3 Adaptive
Planning & Workout Flexibility on top of public `main@4f40c871` (0.37.1).
It is **not merged, tagged, deployed or published**; production web and the
Android public beta remain 0.37.1 (versionCode 1655). Candidate details and
verification evidence are in
[`docs/design/phase3-adaptive-planning.md`](docs/design/phase3-adaptive-planning.md)
and [`docs/release-notes/0.38.0.md`](docs/release-notes/0.38.0.md); signed
candidate APK/AAB artifacts are retained privately only.

## Current baseline · 0.37.1 (versionCode 1655) · 23 December 2026

**Merged, deployed, tagged and publicly released.** Public `main` at
`5ee1097db638eae914f01b707a54bd48fbb79a94` (PR #20 squash; exact tree parity
with approved head `ced3dd2add6b9a08a34262dfeee9d155c66cf32e`, tree
`963cb23c99ebafff0218087a145d78260855d20a`). This is the focused 0.37.1 layout
hotfix on top of the 0.37.0 feature release commit
`5a3c17b83ac2ce7e716390b79b8581d07f9b892c` (PR #19 squash; tag `v0.37.0`;
tree parity with `bd6e822d9c206a1898bf068f970c25c9a0ef4f0e`). Public version
**0.37.1**, Android `versionCode` **1655**, schema **v23** unchanged, internal
build **`ba2bbe8b8eaf8`**, service-worker cache
**`openhybrid-v122-merge-hf5c6c8f11e35`**.

- **0.37.0 — Personalisation & Workout Views:** Strength / Hybrid / Running /
  Custom training experiences over existing preset-owned module switches,
  hybrid flag and Home/Progress card layout; presets are independent of
  connected Health/Garmin state, never change provider credentials/permissions/
  history, and never re-enable an explicit Health-off preference. The Custom
  snapshot refreshes on manual module/card edits, active Custom selection is
  idempotent, existing profiles are never forced onto a preset, and a distinct
  **Restore previous layout** action restores the saved Custom layout. Health
  off now gates JS sync plus native Android WorkManager scheduling/workers for
  Garmin and Health Connect and resumes on explicit re-enable. Standard /
  Focus / Compact presentations share one live session and preserve entries,
  completion, paused rest, scroll and calculations at 320/390/412px and 200%
  text. Equipment-aware weight suggestions cover configured bars/EZ bars,
  owned plates, dumbbells, enabled machine/cable stacks, bands in display units
  and independent Left/Right side groups; manual entry remains. Direct numeric
  entry, Enter advancement, independent-side draft preservation, completed-set
  correction with immediate totals/PRs, interruption recovery and backup
  restore continuity are covered.
- **0.37.1 — layout hotfix:** A routine-started one-off session can show a long
  target diagnostic containing its session key. Header text/click-zone
  wrapping now keeps the 44px superset and exercise-settings controls inside
  the exercise card at 320/390/412px and 200% text. Added real-Chromium
  regression coverage; no calculation, persistence, preset, health, native or
  schema behaviour changed.
- **Production web:** <https://openhybrid.app> runs **0.37.1** from Cloudflare
  Worker version `4cc86a31-d65e-4b9f-9960-9e56b6dcad72` (deployed 23 Dec 2026
  from `main@5ee1097db638eae914f01b707a54bd48fbb79a94`, message/tag
  `repo-5ee1097d`). Previous Worker versions preserved for rollback:
  `ed80a36b-69c0-43a6-b21d-cea1549514f6` (0.37.0),
  `fccdd695-2f06-4321-98fa-73cde6300649` (0.36.1),
  `9c18b0b0-6bfc-43a3-9765-a6969a7ce5d9` (0.36.0),
  `b3385568-8d41-45ee-9cd9-ebd4fde78d13` (0.35.0),
  `96eb9f37-7e4d-4071-8acb-809d3c3b8c33` (0.34.0) and
  `8da78706-d4fa-429c-90bb-676b4fb564f2` (0.33.1). Edge `_headers` CSP
  (`frame-ancestors 'none'` over HTTP), `X-Frame-Options: DENY`, `nosniff`,
  `Referrer-Policy` and `_redirects` (`/demo` 200, `/demo/` 301) verified.
- **Interactive public demo:** `/demo` and Welcome `Try demo` boot the
  deterministic fictional athlete (**Maya Chen**) without onboarding. Isolation
  is installed before app modules: per-tab namespaced storage proxy views,
  namespaced IndexedDB with hidden real DB names, restricted deletion, safe
  Reset/Exit/Get started, 24h orphan reclamation, bfcache-safe cleanup and
  fail-closed initialisation. Native bridges, connected services, GPS/location
  prompts, backups/imports/exports, data reset and external writes are blocked.
  The demo exposes all four experiences and Standard/Focus/Compact views with
  equipment-aware weight suggestions and workout completion. Production
  acceptance verified direct `/demo`, Welcome Try demo, refresh and offline
  reload using the 0.37.1 service-worker cache, concurrent real/demo tabs,
  real profile localStorage/IndexedDB byte-for-byte unchanged across edits,
  reset, exit and Back/Forward, no permission prompts/external requests,
  mobile and desktop layouts, and zero page errors.
- **Production verification:** identity/build/cache, manifest, complete
  production asset parity (540/540 shipped runtime files byte-identical to
  staged merged source), strict CSP/security headers, canonical redirects,
  beacon absence on both `/` and `/demo`, zero online page/console errors,
  offline reload serving 0.37.1, populated 0.37.0→0.37.1 and earlier
  0.36.1→0.37.0→0.37.1 installed-PWA upgrades preserving data/Custom/Health-off
  with no forced preset, 134 production Phase 2 feature assertions, 81 production
  demo assertions and 5/5 production routine-header geometry checks passed.
- **Verification:** clean `npm run verify` passed typecheck/version/build-id/
  precache/workflow/theme guards, **4,432 Node tests (0 fail, 0 skip)** and
  smoke (an initial clean-main run under simultaneous full-browser/emulator
  load hit one home-aggregation perf-threshold flake at 69.26 ms; the idle
  rerun passed, and exact-head GitHub `Web static verification` passed).
  Local full real-Chromium inventory passed **90/90 checks in 1,480.7 s**
  (concurrency 2, one automatic timeout retry); `node scripts/run-browser-checks.mjs --report=...`
  evidence is in the private candidate directory. Exact-head GitHub required
  checks on PR #20 (`ced3dd2a`) and PR #19 (`bd6e822d`) all passed: Required
  verification, three browser shards, Android verification, Web static
  verification, CodeQL/Analyze JavaScript, Semgrep and dependency review.
  Merged trees match exact heads.
- **Android verification:** Gradle JDK 21 / Gradle 9.1.0 `testDebugUnitTest
  lintDebug assembleDebug assembleDebugAndroidTest assembleRelease bundleRelease
  -Popenhybrid.garminPersonal=true` passed. `connectedDebugAndroidTest` on API
  36 emulator reported 24 tests with 3 design-skipped restart/upgrade seed
  phases, 0 failed; `scripts/verify-android-release.mjs
  --require-garmin-personal` passed `app.openhybrid.android 0.37.1 (1655)`,
  certificate
  `48f2f16183534b4011c55aca641b557fd9aba3d535278d6ac62af87dbb9e0bc7`. A public
  signed 0.37.0 APK upgraded in place (`adb install -r`) to signed 0.37.1 on
  the API 36 emulator preserving app-private marker files/prefs and launching
  without fatal errors. Earlier 0.37.0 verification included populated signed
  upgrade from public 0.36.1/1653 and HealthBackgroundGate instrumentation.
- **Public Android releases:** current GitHub pre-release **OpenHybrid 0.37.1 —
  Personalisation & Workout Views (0.37.0 hotfix)** on
  <https://github.com/openhybrid-app/OpenHybrid/releases/tag/v0.37.1> publishes
  only `OpenHybrid-0.37.1.apk` (`4,461,352` bytes; SHA-256
  `7f32b3c3555a0fb7dc0fb1242dcdb7fe8a50ebed116ce884f4b31dad1b161861`) and
  `SHA256SUMS.txt`; downloaded anonymously and independently verified:
  checksum, certificate, package `app.openhybrid.android`, version 0.37.1/1655,
  targetSdk 36, compiled Garmin Personal API markers and 540/540 embedded
  assets byte-identical to merged source. Preserved `v0.37.0` pre-release
  (`OpenHybrid-0.37.0.apk`, `4,461,204` bytes; SHA-256
  `5c0bba3a4dc600ce92272fd8decb09ade405b862f97cfcf20a1d447dbe338964`), `v0.36.1`
  (`OpenHybrid-0.36.1.apk`, `4,444,131` bytes; SHA-256
  `c7a5d9b262d63b86d47deac14b924c4bd75dea026fe56ad6dcce3103d5c30c34`), `v0.36.0`,
  `v0.35.0` and `v0.34.0` assets/tags/notes remain unchanged. All signed AABs
  remain private and are never published.
- **Private artifacts (outside repo):** `candidate-0.37.1-1655/` (APK/AAB,
  public-release copy, verification/evidence), `candidate-0.37.0-1654/` (APK/AAB,
  public verification, release acceptance evidence), and earlier candidate
  archives retained.
- **Public presentation:** README, CHANGELOG, `docs/release-notes/0.37.0.md`
  and `0.37.1.md`, deployment/handoff/roadmap/versioning/demo docs updated for
  0.37.0/0.37.1; public gallery refreshed from production `/demo` (Maya Chen)
  including Standard/Focus/Compact views, experience presets and equipment
  weight choices; organisation profile `openhybrid-app/.github` updated with
  prominent Try Demo / Open Web App / Download Android Beta actions and
  refreshed Focus/Compact demo screenshots.
- **Open owner/device gates:** physical Pixel 8 Pro acceptance, live Garmin
  Connect/Health Connect validation, legal/privacy review before any store
  submission. Cloudflare Web Analytics is disabled by the owner and production
  `/` and `/demo` responses contain no beacon reference; keep it disabled.
  Strict CSP remains `script-src 'self'`.

## Canonical source and production

- **Repository:** <https://github.com/openhybrid-app/OpenHybrid> (public,
  AGPL-3.0-only) is the sole authoritative development source.
- **Production web app:** <https://openhybrid.app> (Cloudflare Worker
  `openhybrid` custom domain; `www` redirects to the apex). Current snapshot:
  **0.37.1**, schema **v23**, build **`ba2bbe8b8eaf8`**, service-worker cache
  **`openhybrid-v122-merge-hf5c6c8f11e35`**, Worker version
  `4cc86a31-d65e-4b9f-9960-9e56b6dcad72` (deployed 23 Dec 2026 from
  `main@5ee1097db638eae914f01b707a54bd48fbb79a94`, tag `repo-5ee1097d`).
- **Current source baseline (`main`):** `package.json` version **0.37.1**,
  explicit Android `androidVersionCode` **1655** (migration floor **1646**;
  never decrease). Release commits `5ee1097d…` (tag `v0.37.1`) and `5a3c17b8…`
  (tag `v0.37.0`) carry the 0.37.x releases; earlier `v0.36.1`, `v0.36.0`,
  `v0.35.0` and `v0.34.0` tags remain preserved. Schema is **v23**.
- **Android identity:** `app.openhybrid.android`, project signing certificate
  SHA-256 `48f2f16183534b4011c55aca641b557fd9aba3d535278d6ac62af87dbb9e0bc7`.
  Keystore/passwords and recovery archives are held privately outside the
  repository; never commit or upload them.
- **Historical archive:** the pre-migration repository and recovery copies are
  preserved privately as read-only history and are not active development
  targets. Do not delete or rewrite them.

## Current product and stable surfaces

- **Released 0.37.1 (public beta):** Phase 2 Personalisation & Everyday
  Training, plus the 0.37.1 Standard-view header containment hotfix. Existing
  local-first surfaces remain: Settings 4.0, Workout Experience 3.0, Plans 3.0,
  native GPS/FIT/Health Connect, optional Android Garmin Connect Personal API
  build flag, local backup/restore and optional encrypted WebDAV backup.
- Public surfaces include 90 real-Chromium product checks, 517 declared
  navigation intents, 58 built-in programmes, 5,718 exercises (163 reviewed core
  + 5,555 imported, 185 reviewed instruction sets) and schema v23 additive
  migration/backup coverage.
- Settings → About retains help/support channels, optional Support OpenHybrid
  link and licence/version/build information.

## CI, security and deployment

- Public repository with protected `main`; required checks: `Required
  verification`, `Analyze JavaScript`/`CodeQL`, `Semgrep security scan`,
  `dependency-review`. Exact-head checks must be green; squash merge only,
  linear history, no force pushes/deletions or admin bypass.
- Also enabled: Dependabot alerts/security updates, secret scanning and push
  protection, private vulnerability reporting; workflow permissions are
  read-only and no signing secrets are stored in GitHub Actions.
- Local gates: `npm run verify` (static, Node tests, smoke), `npm run
  browser:verify` (90 checks), `npm run preflight`, Android Gradle
  tests/lint/assemble and emulator instrumentation.
- **Production web deployment is manual**, from a clean checkout of a verified
  `main` commit using authenticated `wrangler deploy --name openhybrid` with a
  source message/tag. Pushing/merging does not auto-deploy Cloudflare. Preserve
  the custom domain, manifest identity, service-worker scope and storage
  origin. Keep the previous Worker version for rollback. Full procedures,
  rollback and security gates are in [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)
  and [`docs/versioning.md`](docs/versioning.md).
- **Public Android beta published:** current GitHub pre-release `v0.37.1`
  ships signed Garmin-enabled `OpenHybrid-0.37.1.apk` and `SHA256SUMS.txt`;
  private AAB retained. `v0.37.0` and earlier `v0.36.1`–`v0.34.0` releases/assets
  remain preserved unchanged with their release notes. No Play Store listing
  exists. Publication used locally built, independently verified signed
  artifacts; no signing secrets are stored in Actions and tag-triggered
  publication remains fail-closed unless explicitly enabled with secrets.
  Release notes: [`docs/release-notes/0.37.1.md`](docs/release-notes/0.37.1.md)
  and [`docs/release-notes/0.37.0.md`](docs/release-notes/0.37.0.md).

## Data, privacy and backup boundaries

- Local-first on device; no account/backend/cloud sync, advertising SDK,
  crash reporter or analytics. Android adds an app-private atomic state mirror;
  Android Keystore stores device-bound credentials; backups exclude secrets.
- Garmin Connect Personal API support is an optional Android build-flag
  integration using each user's own key; it is not affiliated with or endorsed
  by Garmin and carries no Garmin endorsement or completed legal review.
- User data is exportable via validated JSON/CSV/FIT and encrypted backups;
  project recovery archives, signing material and private migration evidence
  remain outside the public repository.

## Remaining human gates

- **Post-release physical Android/Pixel acceptance (deferred, not yet
  completed):** cutout/keyboard/accessibility, native Back/focus,
  notification/lock-screen/OEM behaviour, pause/force-stop continuity, Live
  Updates chip/fallback, background GPS, Health Connect permission matrix,
  export/import and automatic backup folders for the published 0.37.1 APK.
- **Post-release live Garmin/Health Connect validation** with owner-provided
  key and accounts; no Garmin endorsement or completed legal review is implied.
- Legal/policy review of `docs/legal/` drafts before any store listing.
- Keep Cloudflare automatic Web Analytics injection disabled for
  `openhybrid.app`; owner disabled it and production `/` and `/demo` responses
  verified no beacon reference on 23 Dec 2026. Strict CSP (`script-src 'self'`)
  continues to block external beacon scripts if re-enabled.
- Review Android/Play distribution policy for the optional external Ko-fi link
  before any Play Store or store-distributed build; verify the external link,
  mailto and copy fallback on the physical Pixel.
- Store publication remains paused; future store distribution, signing-secret
  automation and release workflow enablement require separate owner approval.
  See `ACCEPTANCE_CRITERIA.md`, `docs/DEPLOYMENT.md` and `docs/android-*`
  checklists.
