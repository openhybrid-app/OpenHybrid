# openHybrid — maintainer handoff

*Current baseline snapshot: 22 December 2026.*

## Canonical source and production

- **Repository:** <https://github.com/openhybrid-app/OpenHybrid> (public,
  AGPL-3.0-only) is the sole authoritative development source.
- **Production web app:** <https://openhybrid.app> (Cloudflare Worker
  `openhybrid` custom domain; `www` redirects to the apex). Production at this
  snapshot: **0.33.1**, schema **v23**, build **`b66b9efbf6ee6`**, service-worker
  cache **`openhybrid-v122-merge-hb8fdc18a6d74`**.
- **Current source baseline:** `package.json` version **0.34.0**, explicit
  Android `androidVersionCode` **1650** (migration floor **1646**; never
  decrease); build **`b52e61923ddb8`**, service-worker cache
  **`openhybrid-v122-merge-he311d1003e78`**. Schema **v23**. Production web remains on
  0.33.1 until a separately approved manual cutover. Previous signed
  `0.33.2`/`1649` acceptance candidate remains preserved unchanged.
- **Android identity:** `app.openhybrid.android`, project signing certificate
  SHA-256 `48f2f16183534b4011c55aca641b557fd9aba3d535278d6ac62af87dbb9e0bc7`.
  Keystore/passwords and recovery archives are held privately outside the
  repository; never commit or upload them without explicit release approval.
- **Historical archive:** the pre-migration repository and recovery copies are
  preserved privately as read-only history and are not active development
  targets. Do not delete or rewrite them.

## Current product and stable surfaces

- Workout Experience 3.0, Settings 3.0, Plans 3.0, native GPS/FIT/Health
  Connect, optional Android Garmin Connect Personal API build flag, local
  backup/restore and WebDAV backup.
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
- **Public Android publication remains paused** pending physical-device and
  legal acceptance and explicit approval. The latest private signed,
  Garmin-enabled 0.34.0/1650 Onboarding 2.0 candidate is for device testing
  only; the accepted 0.33.2/1649 and 0.33.1/1648 candidates are preserved for
  upgrade and rollback testing. No public tag, Release, APK or AAB is
  published.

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

- Physical Android/Pixel acceptance: cutout/keyboard/accessibility, native
  Back/focus, notification/lock-screen/OEM behaviour, pause/force-stop
  continuity, Live Updates chip/fallback, background GPS, Health Connect
  permission matrix, export/import and automatic backup folders.
- Live Garmin Personal API sync with owner-provided key and terms review.
- Legal/policy review of `docs/legal/` drafts before any store listing.
- Organisation profile update `openhybrid-app/.github#1` (official contact
  channels, local Ko-fi badge and 185-guide correction); the organisation
  public email was set to contact@openhybrid.app and verified. Merge remains
  with the owner.
- Review Android/Play distribution policy for the optional external Ko-fi link
  before any Play Store or store-distributed build (the GitHub-sideload
  acceptance candidate includes the link and is unaffected); verify the
  external link, mailto and copy fallback on the physical Pixel.
- Explicit maintainer approval for public Android release and release
  publication variable/tag creation. See `ACCEPTANCE_CRITERIA.md`,
  `docs/DEPLOYMENT.md` and `docs/android-*` checklists.
