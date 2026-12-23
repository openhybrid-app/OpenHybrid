# openHybrid — maintainer handoff

*Current baseline snapshot: 23 December 2026.*

## Phase 2 personalisation candidate · 0.37.0 (versionCode 1654) · 23 December 2026

**Unreleased, owner-review candidate — NOT merged, deployed, tagged or
published.** Branch `opencode/phase2-personalisation` is based on public `main`
`cfa3f8ad16cc767c75b4a8d180099931c688b4c3` (runtime `4096fbd7998133cac29f94d203c98bf00645994f`,
0.36.1 public beta, schema v23 unchanged). Target version `0.37.0`, Android
`versionCode 1654`, internal build `b51ddcb2630a9`, service-worker cache
`openhybrid-v122-merge-h1177d4ed668e`. Work is committed on branch
`opencode/phase2-personalisation` and prepared as draft PR
[#19](https://github.com/openhybrid-app/OpenHybrid/pull/19); no merge, tag,
GitHub Release, deployment or publication has been performed.

- **Delivered:** optional Strength / Hybrid / Running / Custom experience
  presets over existing preset-owned module switches, hybrid flag and
  Home/Progress hidden/order; presets are separated from health integrations
  (Health setting, provider connections/history and native WorkManager gate
  are never changed by a preset); Custom snapshot refreshes on manual changes,
  active Custom selection is idempotent, unlabelled 0.36.1 profiles stay
  untouched, distinct **Restore previous layout** action, onboarding focus
  derives a preset inside the existing five steps, chooser on Settings →
  Training → Modules with no new tab; Standard / Focus / Compact workout
  presentations over one live session (Focus keeps current exercise/next
  set/previous summary/rest; Compact denser rows; switching preserves
  inputs/completion/rest pause/scroll/calculations and 320/390/412px + 200%
  text); select-on-focus direct numeric entry and Enter flow including
  independent sides (side drafts survive reconciliation); equipment-aware Set
  options chips for configured bars/plates, dumbbells, machine stacks, bands
  and independent L/R sides in display units while bodyweight/assisted rows
  keep manual/assist/band controls and manual entry remains; immediate
  volume/PR refresh after correcting a completed set; quota fallback omitting
  only rebuildable derived caches; Health-off JS + Android native WorkManager
  gate for Garmin/Health background work; Fasting inactive background gate;
  demo Hybrid preset/Standard seed + health/preference/update isolation checks;
  reconciled roadmap/versioning/downgrade docs.
- **Evidence:** `npm run verify` passed typecheck/version/build-ID/precache/
  workflow/theme guards, **4,432 Node tests (0 fail, 0 skip)** and smoke.
  Dedicated `tests/experience_presets.test.js`,
  `tests/workout_presentation.test.js`, `tests/phase2_reliability.test.js`,
  `tests/health_bridge.test.js`; real-browser
  `scripts/phase2-experience-browser-check.mjs` (health-preserving presets,
  Custom lifecycle, Independent L/R chips, 320/390/412px @200% all modes,
  backup restore with new preset preferences) in the 90-check inventory;
  extended `scripts/demo-mode-browser-check.mjs`; compatible full-Chromium
  `performance-baseline.mjs` resolution; repeated metrics in
  `docs/design/phase2-workflow-metrics.json`; rendered before/after gallery in
  `docs/screenshots/phase2-personalisation/README.md`. Full details in
  `docs/design/phase2-personalisation.md`.
- **Android verification:** `connectedDebugAndroidTest` on emulator passed 21
  tests (24 incl. 3 phase-skipped, 0 failed) including
  `HealthBackgroundGateInstrumentedTest`; credential/staged-sync/restart/
  in-place-upgrade script passed; populated in-place signed upgrade from public
  0.36.1/1653 to 0.37.0/1654 verified programme/history/preferences/equipment/
  connected-service state and native markers preserved. Production HTML/CSP
  check confirmed the Cloudflare Web Analytics beacon is absent.
- **Private artifact:** the private candidate directory
  `candidate-0.37.0-1654/` outside the repository contains the signed
  Garmin-enabled `openhybrid-0.37.0-build1654.apk`
  (`4,461,204` bytes; SHA-256
  `5c0bba3a4dc600ce92272fd8decb09ade405b862f97cfcf20a1d447dbe338964`)
  and private AAB (`5,450,914` bytes; SHA-256
  `93519913532ba436035083d45e0d72a2cd17887b354d0a6fef42c8283fdac8aa`).
  `scripts/verify-android-release.mjs --require-garmin-personal` passed:
  `app.openhybrid.android 0.37.0 (1654)`, certificate
  `48f2f16183534b4011c55aca641b557fd9aba3d535278d6ac62af87dbb9e0bc7`.
  Artifacts are **not** published; AAB remains private.
- **Outstanding:** owner review of this exact branch/PR head, merge approval
  and green exact-head GitHub CI (draft PR #19 updated with this refinement);
  physical Pixel 8 Pro
  install/upgrade/logging/keyboard/rest/notification/inset/export checks; live
  Garmin/Health Connect validation; legal/privacy review. Downgrade guidance is
  now documented in `docs/DEPLOYMENT.md` (versionCode cannot decrease; export,
  uninstall/reinstall earlier signed APK, restore a compatible backup).

## Current baseline · 0.36.1 (versionCode 1653) · 23 December 2026

**Merged, deployed, tagged and publicly released.** Public `main` at
`4096fbd7998133cac29f94d203c98bf00645994f` (PR #17 squash; exact tree parity
with approved PR head `576c17e0` and 0.36.0 feature head PR #16
`c6d1eac1`). Public version `0.36.1`, Android `versionCode` `1653`;
`schemaVersion 23` unchanged. Internal build `b11140a643dec`, service-worker
cache `openhybrid-v122-merge-h0c7555319490`.

- **Production web:** <https://openhybrid.app> runs 0.36.1 from Cloudflare
  Worker version `fccdd695-2f06-4321-98fa-73cde6300649` (deployed 23 Dec 2026
  from `main@4096fbd7`, message/tag `repo-4096fbd7`). Edge `_headers` CSP
  (`frame-ancestors 'none'` over HTTP), `X-Frame-Options: DENY`, `nosniff`,
  `Referrer-Policy` and `_redirects` (`/demo` 200, `/demo/` 301) were verified
  on production. Anonymous production `/demo` acceptance passed: direct URL,
  refresh, Welcome Try Demo, populated-profile isolation, workout logging,
  Reset/Exit/Get started, offline shell, mobile/desktop layouts, headers,
  build/cache identity and expected console behavior.
- **Interactive public demo:** `/demo` and Welcome `Try Demo` boot the
  deterministic fictional athlete without onboarding. Isolation is installed
  before app modules: per-tab namespaced `localStorage`/`sessionStorage` via
  window proxy views plus `Storage.prototype` shim (named-property access,
  enumeration, writes and deletes cannot touch real keys), namespaced IndexedDB
  with raw `open`/`deleteDatabase` mapping and hidden real DB names; deletion
  restricted to `ohdemo:` DBs. Reset/Exit/Get started seal writes and clear
  only the active tab namespace; stale closed-tab namespaces reclaim after 24h;
  bfcache restore is safe; unavailable isolation fails closed without writing
  demo state. Native bridges, connected services, GPS/location prompts,
  backups/imports/exports, data reset and external network writes are blocked.
  Persistent Demo mode chip reserves a top strip (`--safe-top`) with no overlap
  at 320px/desktop/200%; sheet closes on Escape with backdrop/focus fix.
  `docs/demo-mode.md` has details.
- **Phase 1 reliability/SW hotfix:** `MainActivity.applySafeAreaToDocument()`
  guards null `documentElement` on cold launch; dev-only `js/types.d.ts`
  excluded from staged web/Android assets; dev-only `jsdom` 28.1.0 / `parse5`
  8.1.1 (`npm audit` 0); GitHub Releases publish only signed APK +
  `SHA256SUMS.txt` (AAB built/verified privately); service worker `/demo` shell
  prefers the canonical non-redirected cached root so Cloudflare's
  `/index.html` → `/` 307 does not break reload/offline (found during initial
  production acceptance; fixed in PR #17); cockpit Start waits for sticky-band
  geometry before scrolling.
- **Verification:** `npm run verify` passed (4,406 Node tests, 0 fail/skip;
  typecheck/version/build-id/precache/guards/smoke). Local `npm run preflight`
  passed **89/89 real-Chromium checks** in 1035.2 s (concurrency 3, 2 timeout
  retries passed); `scripts/demo-mode-browser-check.mjs` (now mirroring
  Cloudflare `/index.html` 307) passed with populated-profile isolation,
  named-property/IDB checks, Exit/orphan/fail-closed/Back/Forward/offline/
  320px/Escape/cockpit checks. Exact-head GitHub required checks for PR #16 and
  PR #17 (Web static, three browser shards, Android verification, security
  scans, aggregate) all green. Android `testDebugUnitTest` 99 tests 0 failures,
  `lintDebug` 107 warnings/0 errors, signed Garmin-enabled
  `assembleRelease`/`bundleRelease` and `verify-android-release.mjs
  --require-garmin-personal` passed (`app.openhybrid.android` 0.36.1/1653,
  certificate `48f2f161…e0bc7`). `connectedDebugAndroidTest` on API 36 emulator:
  20 passed, 0 failed, 3 design-skipped restart-seed phases. Final 0.36.1 APK
  installed and launched cleanly on emulator; web/Android runtime parity
  537/537 with 537 APK embedded assets byte-identical to staged root.
  Performance comparison with 0.35.0 showed no material regression (offline
  30/30 launches both; bounded DOM; FCP/start equivalent).
- **Public release:** GitHub pre-release `v0.36.1` (annotated tag on
  `4096fbd7`) — **OpenHybrid 0.36.1 — Reliability & Interactive Demo (0.36.0
  hotfix)** — publishes only `OpenHybrid-0.36.1.apk` (`4,444,131` bytes;
  SHA-256 `c7a5d9b262d63b86d47deac14b924c4bd75dea026fe56ad6dcce3103d5c30c34`)
  and `SHA256SUMS.txt`; downloaded/public artifact independently verified
  checksum, certificate, package/version and embedded assets. Private AAB
  (`5,432,721` bytes; SHA-256
  `2b9b189bd4c709816e5a1890ed544cdf4091d32b3f6262fcb111b640c7ec7956`) never
  published. `v0.36.0` (`OpenHybrid-0.36.0.apk`, `4,443,847` bytes; SHA-256
  `b0d35194e17beb7016db524601c7141bbf221ec32455e23fef57d3df84d5b957`) remains
  preserved as the initial 0.36.0 publication alongside unchanged 0.35.0/0.34.0
  releases. Tag-triggered release workflow remains fail-closed without
  publication variable/private signing secrets (manual owner-signed publication
  pattern as prior releases).
- **Private artifacts (outside repo):**
  `candidate-0.36.1-1653/` with signed Garmin-enabled APK/AAB,
  `SHA256SUMS.txt`, closeout/defect reports and evidence; `candidate-0.36.0-1652/`
  retained for the initial release.
- **Open owner/device gates:** physical Pixel 8 Pro acceptance (see
  `docs/android-phase-1-device-checklist.md`), live Garmin/Health Connect
  validation, legal/privacy review before any store submission. The production
  response checked on 23 Dec 2026 contains no Cloudflare Web Analytics beacon
  reference; keep automatic Web Analytics disabled for `openhybrid.app` (strict
  CSP remains `script-src 'self'`).

## Canonical source and production

- **Repository:** <https://github.com/openhybrid-app/OpenHybrid> (public,
  AGPL-3.0-only) is the sole authoritative development source.
- **Production web app:** <https://openhybrid.app> (Cloudflare Worker
  `openhybrid` custom domain; `www` redirects to the apex). Production at this
  snapshot: **0.36.1**, schema **v23**, build **`b11140a643dec`**, service-worker
  cache **`openhybrid-v122-merge-h0c7555319490`**, Worker version
  `fccdd695-2f06-4321-98fa-73cde6300649` (deployed 23 Dec 2026 from
  `main@4096fbd7998133cac29f94d203c98bf00645994f`, tag `repo-4096fbd7`).
  Preserved Worker versions in Cloudflare history: `9c18b0b0-6bfc-43a3-9765-a6969a7ce5d9`
  (initial 0.36.0), `b3385568-8d41-45ee-9cd9-ebd4fde78d13` (0.35.0, build
  `b71e4d69ab116`, cache `openhybrid-v122-merge-h2f7d9bc8ffea`),
  `96eb9f37-7e4d-4071-8acb-809d3c3b8c33` (0.34.0, build `b52e61923ddb8`,
  cache `openhybrid-v122-merge-he311d1003e78`) and
  `8da78706-d4fa-429c-90bb-676b4fb564f2` (0.33.1).
- **Current source baseline (`main`):** `package.json` version **0.36.1**,
  explicit Android `androidVersionCode` **1653** (migration floor **1646**;
  never decrease); release commit
  `4096fbd7998133cac29f94d203c98bf00645994f` carries annotated tag `v0.36.1`;
  the earlier 0.36.0 feature commit `e3f0ef89e86a67e72d45464f43b1fa33805df1c6`
  carries tag `v0.36.0`. Schema is **v23**.
- **Public Android beta published:** GitHub pre-release `v0.36.1` (current)
  ships signed Garmin-enabled `OpenHybrid-0.36.1.apk` (`4,444,131` bytes;
  SHA-256 `c7a5d9b262d63b86d47deac14b924c4bd75dea026fe56ad6dcce3103d5c30c34`)
  and `SHA256SUMS.txt`; private AAB `5,432,721` bytes; SHA-256
  `2b9b189bd4c709816e5a1890ed544cdf4091d32b3f6262fcb111b640c7ec7956`. Preserved
  earlier releases: `v0.36.0` (`OpenHybrid-0.36.0.apk`, `4,443,847` bytes;
  SHA-256 `b0d35194e17beb7016db524601c7141bbf221ec32455e23fef57d3df84d5b957`),
  `v0.35.0` (`OpenHybrid-0.35.0.apk`, `4,418,662` bytes; SHA-256
  `2544a9876b01ef7d39a772a1f9f4c88d02d0632a7f3ec0cd475b54badbc3aee1`) and
  `v0.34.0` (`OpenHybrid-0.34.0.apk`, `4,404,663` bytes; SHA-256
  `cde68d8d7c02b5cc5ef404d0321657f30f17c78798bcd29f959758211aa4dd9e`), with
  their assets unchanged.
- **Android identity:** `app.openhybrid.android`, project signing certificate
  SHA-256 `48f2f16183534b4011c55aca641b557fd9aba3d535278d6ac62af87dbb9e0bc7`.
  Keystore/passwords and recovery archives are held privately outside the
  repository; never commit or upload them.
- **Public presentation:** README and `docs/release-notes/0.36.1.md` updated
  for 0.36.1/1653 with refreshed canonical `/demo` screenshots; organisation
  profile repo `openhybrid-app/.github` commit
  `419726b28d722330a29680ebe6981737dec66df5` updated with prominent Try Demo /
  Open Web App / Download Android Beta actions and synthetic demo screenshots.
- **Historical archive:** the pre-migration repository and recovery copies are
  preserved privately as read-only history and are not active development
  targets. Do not delete or rewrite them.

## Current product and stable surfaces

- **Released 0.36.1 (public beta):** Phase 1 reliability/security release plus
  isolated interactive `/demo`, production edge headers/routes, Android
  cold-launch inset fix, dependency security update, keyboard/320px/200% demo
  polish and the production `/demo` service-worker offline-shell hotfix. Schema
  v23 unchanged; 0.36.0 and earlier releases preserved.
- Public release surfaces: Workout Experience 3.0, Settings 4.0, Plans 3.0,
  native GPS/FIT/Health Connect, optional Android Garmin Connect Personal API
  build flag, local backup/restore and WebDAV backup.
- **Released 0.35.0 Settings 4.0 (public beta):** Profile summary card at the
  top of Settings; dedicated Profile editor (hero summary, compact Current
  Program, Identity/Body/Training goal/History & measures); 13-page information
  architecture with focused Training → Progression split; single-leaf
  categories (Notifications, Data & privacy, About) opening their destination
  directly from the landing while compatibility category hashes remain;
  installed version/build panel on About; direct keyboard numeric, date,
  duration and time inputs (`js/settings/numeric.js`, `numberControl`/
  `dateControl`/`durationControl`/`timeControl`, decimal/numeric inputmode,
  Enter/blur commit, Escape revert, inline errors, canonical unit conversion,
  feet/inches support, validated `m:ss` rest tiers); compact two-column
  equipment grid with full-width validated fields and visible units; reordered
  Backup → Restore & import with previous-import actions hidden until a copy
  exists; platform-aware connected services without dead Connect controls,
  provider error shown once, Delete only when readings exist; grouped
  notifications permission/status with permission requested on toggle; ranked
  search with provider detail results and duplicated Profile paths removed;
  read-only rows (exercise options/favourites → Exercise Library, muscle
  priorities → Volume Guide) and clean Settings overlay dismissal before
  History/library/analytics; retained Studio tokens, existing keys,
  backup/restore compatibility and legacy routes.
- Settings → About provides **Help & support** (documentation, GitHub bug and
  feature reports, support@openhybrid.app, security@openhybrid.app with copy
  fallback, source code) and optional **Support OpenHybrid** linking to the
  verified `https://ko-fi.com/openhybrid` only on explicit tap. No prompts,
  reminders, tracking, widgets, payment processing, state change or stored
  preference are added. README, release notes, `SUPPORT.md`, `.github/FUNDING.yml`
  and the organisation profile use the same official channels.
- 89 real-Chromium product checks, 514 declared navigation intents, 58 built-in
  programmes, 5,718 exercises (163 reviewed core + 5,555 imported, 185
  reviewed instruction sets), schema v23 migration/backup coverage.

## CI, security and deployment

- Public repository with protected `main`; required checks: `Required
  verification`, `Analyze JavaScript`/`CodeQL`, `Semgrep security scan`,
  `dependency-review`. Exact-head checks must be green; squash merge only,
  linear history, no force pushes/deletions or admin bypass.
- Also enabled: Dependabot alerts/security updates, secret scanning and push
  protection, private vulnerability reporting; workflow permissions are
  read-only and no signing secrets are stored in GitHub Actions.
- Local gates: `npm run verify` (static, Node tests, smoke), `npm run
  browser:verify` (89 checks), `npm run preflight`, Android Gradle
  tests/lint/assemble and emulator instrumentation.
- **Production web deployment is manual**, from a clean checkout of a verified
  `main` commit using authenticated `wrangler deploy --name openhybrid` with a
  source message/tag. Pushing/merging does not auto-deploy Cloudflare. Preserve
  the custom domain, manifest identity, service-worker scope and storage
  origin. Keep the previous Worker version for rollback. Full procedures,
  rollback and security gates are in [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)
  and [`docs/versioning.md`](docs/versioning.md).
- **Public Android beta published:** current GitHub pre-release `v0.36.1`
  (`OpenHybrid 0.36.1 — Reliability & Interactive Demo (0.36.0 hotfix)`) ships
  the signed Garmin-enabled `OpenHybrid-0.36.1.apk` (`4,444,131` bytes; SHA-256
  `c7a5d9b262d63b86d47deac14b924c4bd75dea026fe56ad6dcce3103d5c30c34`) and
  `SHA256SUMS.txt`; private AAB retained. `v0.36.0` and earlier `v0.35.0`/`v0.34.0`
  releases/assets remain preserved unchanged with their release notes. No Play
  Store listing exists. Publication used locally built, independently verified
  signed artifacts; no signing secrets are stored in Actions and the
  tag-triggered workflow remains fail-closed unless explicitly enabled with
  signing secrets. Release notes: [`docs/release-notes/0.36.1.md`](docs/release-notes/0.36.1.md).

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
  export/import and automatic backup folders for the published 0.36.1 APK.
- **Post-release live Garmin/Health Connect validation** with owner-provided
  key and accounts; no Garmin endorsement or completed legal review is implied.
- Legal/policy review of `docs/legal/` drafts before any store listing.
- Organisation profile (`openhybrid-app/.github`) updated in commit
  `419726b28d722330a29680ebe6981737dec66df5` for 0.36.1 with Try Demo / Open
  Web App / Download Android Beta actions and synthetic demo screenshots; the
  organisation public email remains contact@openhybrid.app.
- Keep Cloudflare automatic Web Analytics injection disabled for `openhybrid.app`;
  production response check on 23 Dec 2026 found no beacon reference, and
  strict CSP (`script-src 'self'`) would block external beacon scripts.
- Review Android/Play distribution policy for the optional external Ko-fi link
  before any Play Store or store-distributed build (the GitHub-pre-release
  public beta includes the link and is unaffected); verify the external link,
  mailto and copy fallback on the physical Pixel.
- Store publication remains paused; future store distribution, signing-secret
  automation and release workflow enablement require separate owner approval.
  See `ACCEPTANCE_CRITERIA.md`, `docs/DEPLOYMENT.md` and `docs/android-*`
  checklists.
