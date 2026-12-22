# openHybrid — maintainer handoff

*Current baseline snapshot: 23 December 2026.*

## Canonical source and production

- **Repository:** <https://github.com/openhybrid-app/OpenHybrid> (public,
  AGPL-3.0-only) is the sole authoritative development source.
- **Production web app:** <https://openhybrid.app> (Cloudflare Worker
  `openhybrid` custom domain; `www` redirects to the apex). Production at this
  snapshot: **0.34.0**, schema **v23**, build **`b52e61923ddb8`**, service-worker
  cache **`openhybrid-v122-merge-he311d1003e78`**; previous production Worker
  version `8da78706-d4fa-429c-90bb-676b4fb564f2` (0.33.1) is retained for rollback.
- **Current source baseline (unreleased worktree branch `opencode/settings-4.0`):**
  `package.json` version **0.35.0**, explicit Android `androidVersionCode`
  **1651** (migration floor **1646**; never decrease); build
  **`b71e4d69ab116`**, service-worker cache
  **`openhybrid-v122-merge-h2f7d9bc8ffea`**. Schema **v23**. This is the
  **final refined Settings 4.0 acceptance candidate**, built privately for owner
  review and upgrade validation from public 0.34.0. It is **not merged, deployed,
  tagged or published**; production web, schema and public Android release remain
  **0.34.0 / 1650** (`b52e61923ddb8`, cache
  `openhybrid-v122-merge-he311d1003e78`).
- **Public Android beta published (unchanged):** GitHub pre-release `v0.34.0`
  ships the signed Garmin-enabled `OpenHybrid-0.34.0.apk` (`4,404,663` bytes;
  SHA-256 `cde68d8d7c02b5cc5ef404d0321657f30f17c78798bcd29f959758211aa4dd9e`)
  and `SHA256SUMS.txt`; the signed AAB is retained privately. Previous
  `0.33.2`/`1649` and `0.33.1`/`1648` candidates remain preserved unchanged for
  upgrade/rollback testing.
- **Private 0.35.0 Settings 4.0 acceptance candidate (final refinement):** signed Garmin-enabled
  `OpenHybrid-0.35.0.apk` (versionCode 1651, same project certificate) —
  `4,418,662` bytes; SHA-256
  `2544a9876b01ef7d39a772a1f9f4c88d02d0632a7f3ec0cd475b54badbc3aee1`;
  private AAB `5,406,895` bytes; SHA-256
  `5529cb9296fff6befe80908d986747019c1fada6fa2aac6a83d209e623d71a0e`.
  Private maintainer copy lives in the existing outside-repository
  `candidate-0.35.0-1651/` migration folder; the owner delivery package is the
  dated 2026-12-23 acceptance folder outside the repository (paths omitted
  from tracked docs).
- **Android identity:** `app.openhybrid.android`, project signing certificate
  SHA-256 `48f2f16183534b4011c55aca641b557fd9aba3d535278d6ac62af87dbb9e0bc7`.
  Keystore/passwords and recovery archives are held privately outside the
  repository; never commit or upload them without explicit release approval.
- **Historical archive:** the pre-migration repository and recovery copies are
  preserved privately as read-only history and are not active development
  targets. Do not delete or rewrite them.

## Current product and stable surfaces

- Public release surfaces: Workout Experience 3.0, Settings 3.0, Plans 3.0,
  native GPS/FIT/Health Connect, optional Android Garmin Connect Personal API
  build flag, local backup/restore and WebDAV backup.
- **Unreleased 0.35.0 Settings 4.0 branch (final refinement):** Profile summary
  card at the top of Settings; dedicated Profile editor (hero summary, compact
  Current Program, Identity/Body/Training goal/History & measures); 13-page
  information architecture with focused Training → Progression split;
  single-leaf categories (Notifications, Data & privacy, About) opening their
  destination directly from the landing while compatibility category hashes
  remain; installed version/build panel on About; direct keyboard numeric,
  date, duration and time inputs (`js/settings/numeric.js`, `numberControl`/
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
  backup/restore compatibility and legacy routes. Local final-tree evidence:
  `npm run verify` PASS (4,395 Node tests), full `npm run preflight` PASS
  (88/88 browser checks), Android Gradle tests/lint/release PASS, emulator
  instrumentation PASS (20 tests/3 gated skipped/0 failures), signed upgrade
  smoke from public 0.34.0 PASS, exact-head draft PR #14 CI result recorded in the 2026-12-23
  delivery report (draft PR remains unmerged).
- Settings → About now provides **Help & support** (documentation, GitHub bug
  and feature reports, support@openhybrid.app, security@openhybrid.app with
  copy fallback, source code) and optional **Support OpenHybrid** linking to
  the verified `https://ko-fi.com/openhybrid` only on explicit tap. No prompts,
  reminders, tracking, widgets, payment processing, state change or stored
  preference are added. README, `.github/FUNDING.yml`, `SUPPORT.md` and the
  organisation profile use the same official channels.
- 88 real-Chromium product checks, 514 declared navigation intents, 58 built-in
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
  browser:verify` (88 checks), `npm run preflight`, Android Gradle
  tests/lint/assemble and emulator instrumentation.
- **Production web deployment is manual**, from a clean checkout of a verified
  `main` commit using authenticated `wrangler deploy --name openhybrid` with a
  source message/tag. Pushing/merging does not auto-deploy Cloudflare. Preserve
  the custom domain, manifest identity, service-worker scope and storage
  origin. Keep the previous Worker version for rollback. Full procedures,
  rollback and security gates are in [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)
  and [`docs/versioning.md`](docs/versioning.md).
- **Public Android beta published:** GitHub pre-release `v0.34.0`
  (`OpenHybrid 0.34.0 — Public Beta`) ships the signed Garmin-enabled
  `OpenHybrid-0.34.0.apk` (`4,404,663` bytes; SHA-256
  `cde68d8d7c02b5cc5ef404d0321657f30f17c78798bcd29f959758211aa4dd9e`) and
  `SHA256SUMS.txt`; the signed AAB is retained privately and no Play Store
  listing exists. Publication used the locally verified signed artifact; no
  signing secrets are stored in Actions and the tag-triggered workflow remains
  fail-closed unless explicitly enabled with signing secrets.

## Data, privacy and backup boundaries

- Local-first on device; no account/backend/cloud sync, advertising SDK,
  crash reporter or analytics. Android adds an app-private atomic state mirror;
  Android Keystore stores device-bound credentials; backups exclude secrets.
- Garmin Connect Personal API support is an optional Android build-flag
  integration using each user's own key; it is not affiliated with or endorsed
  by Garmin.
- User data is exportable via validated JSON/CSV/FIT and encrypted backups;
  project recovery archives, signing material and private migration evidence
  remain outside the public repository.

## Remaining human gates

- **Post-release physical Android/Pixel acceptance (deferred, not yet
  completed):** cutout/keyboard/accessibility, native Back/focus,
  notification/lock-screen/OEM behaviour, pause/force-stop continuity, Live
  Updates chip/fallback, background GPS, Health Connect permission matrix,
  export/import and automatic backup folders for the published 0.34.0 APK.
- **Post-release live Garmin/Health Connect validation** with owner-provided
  key and accounts; no Garmin endorsement or completed legal review is implied.
- Legal/policy review of `docs/legal/` drafts before any store listing.
- Organisation profile update: `openhybrid-app/.github#1` merged the official
  contact channels, local Ko-fi badge and 185-guide correction; the
  `0.34.0` public-beta release links are updated in the organisation profile.
  The organisation public email remains contact@openhybrid.app.
- Review Android/Play distribution policy for the optional external Ko-fi link
  before any Play Store or store-distributed build (the GitHub-pre-release
  public beta includes the link and is unaffected); verify the external link,
  mailto and copy fallback on the physical Pixel.
- Store publication remains paused; future store distribution, signing-secret
  automation and release workflow enablement require separate owner approval.
  See `ACCEPTANCE_CRITERIA.md`, `docs/DEPLOYMENT.md` and `docs/android-*`
  checklists.
