# openHybrid — maintainer handoff

*Current baseline snapshot: 23 December 2026.*

## Phase 1 candidate · 0.36.0 (versionCode 1652) · 23 December 2026

**Not merged, deployed, tagged or publicly released.** Worktree branch
`opencode/phase-1-production-hardening` from public `main@0d4b4bdd`
(`0.35.0`/1651 baseline). Candidate version `0.36.0`, versionCode `1652`;
`schemaVersion 23` unchanged. Internal build id `be3b0ee27a348` and
service-worker cache `openhybrid-v122-merge-hf6008c241204` are regenerated from
the shipped assets.

- **Interactive public demo:** Welcome `Try demo` and clean `/demo` URL boot a
  deterministic fictional athlete (16-week hybrid plan, 12 completed + current
  week, archived activation, runs/routes, recovery/wellness, measurements,
  photos, routines, preferences and simulated provider labels) without
  onboarding. Isolation is installed before app modules: namespaced
  `localStorage`/`sessionStorage` (`ohdemo:<tab>:`) and IndexedDB
  (`demoDatabaseName`) leave real profile data and routes untouched across
  tabs, reload, Reset demo, Exit demo and Get started. Native bridges, connected
  services, GPS/location prompts, backups/imports/exports, data reset and
  external network writes are blocked. Demo generation/UI are dynamic-imported
  only for `/demo`; `sw.js` serves the cached shell offline for `/demo`.
  `_redirects` serves `/demo` as a 200 rewrite; `_headers` delivers the CSP
  (including `frame-ancestors 'none'`) and security headers at the edge, with
  the ignored meta `frame-ancestors` removed. Details:
  [`docs/demo-mode.md`](docs/demo-mode.md).
- **Dependencies/release workflow:** dev-only `jsdom` 28.1.0 (`parse5` 8.1.1),
  zero audit findings. GitHub Releases publish only the signed universal APK
  and `SHA256SUMS.txt`; the AAB is still built/verified internally and kept
  private. Workflow-gate failure-injection tests updated.
- **Android reliability fix:** `MainActivity.applySafeAreaToDocument()` now
  guards a null `document.documentElement` during cold launch (previously
  logged `TypeError: Cannot read properties of null (reading 'style')` before
  `onPageFinished` republished the insets); covered by
  `tests/safe_area_guard.test.js`.
- **Verification (local candidate):** `npm run verify` passed typecheck,
  version/build-id/precache, workflow/theme guards, all 4,406 Node tests and
  smoke; `scripts/demo-mode-browser-check.mjs` passed with a populated real
  profile open in another tab, demo edits/logging/finish, reset/exit/start,
  blocked services/network and offline boot; `onboarding-restore` browser check
  passed; full `npm run preflight` passed **89/89 real-Chromium checks** in
  950.3 s (concurrency 3, one timeout retry on `plans-archive-browser-check`
  which then passed); performance baseline passed (online FCP 124 ms, offline 112 ms,
  bounded DOM, 30/30 offline launches); Android `testDebugUnitTest` (99 tests),
  `lintDebug` (107 warnings, 0 errors), `assembleRelease`/`bundleRelease`,
  `verify-android-release.mjs --require-garmin-personal` passed certificate
  `48f2f161…e0bc7`; emulator upgrade from public 0.35.0/1651 with populated
  synthetic state to signed 0.36.0/1652 preserved `firstInstallTime`, all
  state/programme/weeks and booted cleanly; staged web root and Android
  `assets/www` matched (538/538 runtime files, `.nojekyll` platform-only).
- **Private acceptance artifacts (outside repo):** the owner's private
  `candidate-0.36.0-1652` archive with signed Garmin-enabled APK (`4,441,079` bytes; SHA-256
  `8a90c5b41dec078af888aff0be76ff49128522a69d85df84035e59369e4fb171`) and
  AAB (`5,429,677` bytes; SHA-256
  `d32f9521e9445e1b09e4123db4bfc633d420b1994ea7deae743f214da23d0a2b`), plus
  `SHA256SUMS.txt`. Never publish the AAB.
- **Open owner/device gates:** physical Pixel 8 Pro acceptance (see
  [`docs/android-phase-1-device-checklist.md`](docs/android-phase-1-device-checklist.md)),
  live Garmin/Health Connect, Cloudflare production deployment of 0.36.0
  (headers/demo route), disabling Cloudflare Web Analytics auto-injection for
  the zone (available Wrangler OAuth token lacks zone-settings write; CSP was
  not weakened), and legal/privacy review before any store submission. The
  current public 0.35.0 site/release remains untouched.


## Canonical source and production

- **Repository:** <https://github.com/openhybrid-app/OpenHybrid> (public,
  AGPL-3.0-only) is the sole authoritative development source.
- **Production web app:** <https://openhybrid.app> (Cloudflare Worker
  `openhybrid` custom domain; `www` redirects to the apex). Production at this
  snapshot: **0.35.0**, schema **v23**, build **`b71e4d69ab116`**, service-worker
  cache **`openhybrid-v122-merge-h2f7d9bc8ffea`**, Worker version
  `b3385568-8d41-45ee-9cd9-ebd4fde78d13` (deployment
  `f90425e1-7f3e-4cf1-aaf8-fff041644d8a`, deployed 23 Dec 2026 from release
  commit `317cf0fde80c5b7c106f3a7becd2124af868c41e`). The previous production
  Worker version `96eb9f37-7e4d-4071-8acb-809d3c3b8c33` (0.34.0, build
  `b52e61923ddb8`, cache `openhybrid-v122-merge-he311d1003e78`) is retained in
  Cloudflare history for rollback; earlier `8da78706-d4fa-429c-90bb-676b4fb564f2`
  (0.33.1) is also preserved.
- **Current source baseline (`main`):** `package.json` version **0.35.0**,
  explicit Android `androidVersionCode` **1651** (migration floor **1646**;
  never decrease); release commit
  `317cf0fde80c5b7c106f3a7becd2124af868c41e` carries annotated tag `v0.35.0`.
  Documentation-only updates after the release commit preserve identical
  staged runtime assets/build/cache. Schema is **v23**.
- **Public Android beta published:** GitHub pre-release `v0.35.0`
  (`OpenHybrid 0.35.0 — Settings 4.0 Public Beta`) ships the signed
  Garmin-enabled `OpenHybrid-0.35.0.apk` (`4,418,662` bytes; SHA-256
  `2544a9876b01ef7d39a772a1f9f4c88d02d0632a7f3ec0cd475b54badbc3aee1`) and
  `SHA256SUMS.txt`; the signed AAB (`5,406,895` bytes; SHA-256
  `5529cb9296fff6befe80908d986747019c1fada6fa2aac6a83d209e623d71a0e`) is
  retained privately. The previous `v0.34.0` public beta release and assets
  remain preserved and unchanged.
- **Android identity:** `app.openhybrid.android`, project signing certificate
  SHA-256 `48f2f16183534b4011c55aca641b557fd9aba3d535278d6ac62af87dbb9e0bc7`.
  Keystore/passwords and recovery archives are held privately outside the
  repository; never commit or upload them.
- **Historical archive:** the pre-migration repository and recovery copies are
  preserved privately as read-only history and are not active development
  targets. Do not delete or rewrite them.

## Current product and stable surfaces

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
- **Public Android beta published:** GitHub pre-release `v0.35.0`
  (`OpenHybrid 0.35.0 — Settings 4.0 Public Beta`) ships the signed
  Garmin-enabled `OpenHybrid-0.35.0.apk` (`4,418,662` bytes; SHA-256
  `2544a9876b01ef7d39a772a1f9f4c88d02d0632a7f3ec0cd475b54badbc3aee1`) and
  `SHA256SUMS.txt`; the signed AAB is retained privately and no Play Store
  listing exists. Publication used the locally built and independently verified
  signed artifact; no signing secrets are stored in Actions and the
  tag-triggered workflow remains fail-closed unless explicitly enabled with
  signing secrets. Release notes and beta limitations are in
  [`docs/release-notes/0.35.0.md`](docs/release-notes/0.35.0.md).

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
  export/import and automatic backup folders for the published 0.35.0 APK.
- **Post-release live Garmin/Health Connect validation** with owner-provided
  key and accounts; no Garmin endorsement or completed legal review is implied.
- Legal/policy review of `docs/legal/` drafts before any store listing.
- Organisation profile (`openhybrid-app/.github`) updated for the 0.35.0 public
  beta release links and contact channels; the organisation public email
  remains contact@openhybrid.app.
- Review Android/Play distribution policy for the optional external Ko-fi link
  before any Play Store or store-distributed build (the GitHub-pre-release
  public beta includes the link and is unaffected); verify the external link,
  mailto and copy fallback on the physical Pixel.
- Store publication remains paused; future store distribution, signing-secret
  automation and release workflow enablement require separate owner approval.
  See `ACCEPTANCE_CRITERIA.md`, `docs/DEPLOYMENT.md` and `docs/android-*`
  checklists.
