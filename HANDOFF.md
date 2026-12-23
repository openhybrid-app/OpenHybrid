# openHybrid — maintainer handoff

*Current baseline snapshot: 23 December 2026.*

## Current baseline · 0.38.0 (versionCode 1656) · 24 December 2026

**Merged, deployed, tagged and publicly released.** Public `main` at
`e4b2689ababd048aa3fd688b799a137d19ff9bb8` (PR #22 squash; exact tree parity
with approved head `8f7b2ee41493634cb68e0bdccf2c5d8c8cac21ef`, tree
`c3717de5a8d2127e4229667096dc3a03aab3fc91`; parent `4f40c871`). Public version
**0.38.0**, Android `versionCode` **1656**, schema **v23** unchanged, internal
build **`bc14e7c4b9ac0`**, service-worker cache
**`openhybrid-v122-merge-h2cf91fa01dd3`**.

- **Phase 3 — Adaptive Planning & Workout Flexibility:** local-first,
  deterministic, offline capabilities on schema v23 with additive settings
  (`schedulePreferences`, `substitutions`), additive equipment-profile fields
  and optional session metadata only. Adaptive scheduling and missed-session
  previews with individual edits/Undo; multiple maintained training
  environments (gym switch temporary/persistent, completed-set
  `equipmentProfileId` stamp, no GPS); ranked exercise substitutions with
  honest differences and own-history/starting-load guidance (never automatic
  source-load transfer); fit-to-time adaptation (15/20/30/45/60/custom minutes)
  with before/after previews, priority/pin protection, honest refusal and
  `adapted` session records through completion/status/history; optional
  keep-useful-changes scopes in finish review; deterministic offline quick
  builder; optional return-after-a-break guidance using shared thresholds and
  dated app-origin evidence. No automatic rescheduling, progression change or
  history rewrite; ordinary daily logging flow unchanged.
- **Production web:** <https://openhybrid.app> runs **0.38.0** from Cloudflare
  Worker version `fca03915-08a9-426c-b266-e59e94c6bcf2` (deployed 24 Dec 2026
  from `main@e4b2689a`, tag `repo-e4b2689a`). Previous Worker `4cc86a31-d65e-4b9f-9960-9e56b6dcad72`
  (0.37.1) and earlier versions remain preserved in Cloudflare deployment
  history for rollback.
- **Interactive demo:** `/demo` exposes three maintained synthetic gyms
  (`Demo community gym`, `Home garage`, `Hotel gym`), schedule preferences,
  substitution preferences, quick builder, fit-to-time, swap and finish-keep
  surfaces while retaining strict per-tab storage isolation and blocked native
  services/backups/GPS/external requests.
- **Production verification:** strict CSP/security headers on `/` and `/demo`,
  no Cloudflare Web Analytics beacon, canonical `/index.html` and `/demo/`
  redirects, complete served-runtime parity (555/555 files byte-identical to
  the staged merged root), service worker active and offline reload, fresh boot
  with zero errors/external requests, installed 0.37.1 → 0.38.0 PWA upgrade
  preserving profile/history/settings/Health-off/layout/markers with offline
  reload, 29 web verification assertions, 60 production Phase 3 feature
  assertions (including ordinary logging/completion), 81 interactive demo
  assertions, 134 Phase 2 regression assertions, and 20 live production
  screenshots (dark/light, 390px/320px and 200% text) inspected with zero
  overflow, errors or external requests.
- **Static/browser verification:** clean-worktree `npm ci` + `npm run verify`
  passed typecheck/version/build-id/precache/workflow/theme guards,
  **4,495 Node tests (0 fail, 0 skip)** and smoke (`e4b2689a`). Local full
  real-Chromium inventory passed **91/91 checks in 1,135.3 s** (concurrency 3,
  one automatic contrast-audit timeout retry). Production-equivalent rehearsal
  passed 40 assertions; contrast audit passed 1,562 text runs (0 P0/P1/P2);
  performance baseline passed; tap map reached 61/61 origins with the same two
  pre-existing D3 rows unchanged and no new defects. Exact-head GitHub required
  checks on PR #22 (`8f7b2ee4`) all passed; post-merge `main` Security scanning
  passed.
- **Android verification and release:** Gradle 9.1.0 / JDK 21 unit tests and
  lint passed; connected instrumentation on API 36 emulator reported 21 test
  cases (18 passed, 3 design-skipped seed/restart phases, 0 failed/errors);
  signed release APK/AAB built with Garmin Personal API bridge and passed
  `verify-android-release.mjs --require-garmin-personal`; signed public 0.37.1
  APK → signed 0.38.0 APK in-place upgrade preserved app-private markers and
  cold-launched with zero fatal logcat exceptions. Current GitHub pre-release
  **OpenHybrid 0.38.0 — Adaptive Planning & Workout Flexibility**
  (<https://github.com/openhybrid-app/OpenHybrid/releases/tag/v0.38.0>)
  publishes only `OpenHybrid-0.38.0.apk` (`4,555,480` bytes; SHA-256
  `9af5c85b0ff8fa1a842d6f6c7dc0053a6e7941e0bd5db13a93910794d9d1d984`) and
  `SHA256SUMS.txt`; certificate
  `48f2f16183534b4011c55aca641b557fd9aba3d535278d6ac62af87dbb9e0bc7`. The AAB
  (`5,546,703` bytes; SHA-256
  `a5fd7a10dda38ced484e8acf32c1b20266789b9d5d14387403bf52b33d381c3a`) is
  retained privately and never published. Tag-triggered Action publication
  remains fail-closed (run failed at the disabled-publication guard, as with
  previous betas); local owner-authorised publication used the pre-built
  verified signed artifact.
- **Preserved public releases:** `v0.37.1` (`OpenHybrid-0.37.1.apk`, checksum
  `7f32b3c3…`), `v0.37.0` (`OpenHybrid-0.37.0.apk`, checksum `5c0bba3a…`),
  `v0.36.1`, `v0.36.0`, `v0.35.0` and `v0.34.0` tags, release notes, APKs and
  checksums remain unchanged. The v0.37.1 tag/commit remains
  `5ee1097db638eae914f01b707a54bd48fbb79a94` and v0.37.0 remains
  `5a3c17b83ac2ce7e716390b79b8581d07f9b892c`.
- **Release docs/public presentation:** `README.md`, `CHANGELOG.md`,
  `docs/release-notes/0.38.0.md`, deployment/handoff/roadmap/versioning/demo
  docs and the public production-screenshot gallery updated for 0.38.0.
- **Open owner/device gates:** physical Pixel 8 Pro acceptance, live Garmin
  Connect/Health Connect validation, legal/privacy review before any store
  submission. Cloudflare Web Analytics remains disabled and production `/` and
  `/demo` responses verified no beacon reference on 24 Dec 2026; keep it
  disabled.

## Canonical source and production

- **Repository:** <https://github.com/openhybrid-app/OpenHybrid> (public,
  AGPL-3.0-only) is the sole authoritative development source.
- **Production web app:** <https://openhybrid.app> (Cloudflare Worker
  `openhybrid` custom domain; `www` redirects to the apex). Current snapshot:
  **0.38.0**, schema **v23**, build **`bc14e7c4b9ac0`**, service-worker cache
  **`openhybrid-v122-merge-h2cf91fa01dd3`**, Worker version
  `fca03915-08a9-426c-b266-e59e94c6bcf2` (deployed 24 Dec 2026 from
  `main@e4b2689ababd048aa3fd688b799a137d19ff9bb8`, tag `repo-e4b2689a`).
- **Current source baseline (`main`):** `package.json` version **0.38.0**,
  explicit Android `androidVersionCode` **1656** (migration floor **1646**;
  never decrease). Release commit `e4b2689a…` carries tag `v0.38.0`; preserved
  release commits `5ee1097d…` (`v0.37.1`), `5a3c17b8…` (`v0.37.0`) and earlier
  `v0.36.1`, `v0.36.0`, `v0.35.0` and `v0.34.0` tags remain unchanged. Schema
  is **v23**.
- **Android identity:** `app.openhybrid.android`, project signing certificate
  SHA-256 `48f2f16183534b4011c55aca641b557fd9aba3d535278d6ac62af87dbb9e0bc7`.
  Keystore/passwords and recovery archives are held privately outside the
  repository; never commit or upload them.
- **Historical archive:** the pre-migration repository and recovery copies are
  preserved privately as read-only history and are not active development
  targets. Do not delete or rewrite them.

## Current product and stable surfaces

- **Released 0.38.0 (public beta):** Phase 3 Adaptive Planning & Workout
  Flexibility on top of the preserved Phase 2 Personalisation & Everyday
  Training and 0.37.1 layout hotfix. Existing local-first surfaces remain:
  Settings 4.0, Workout Experience 3.0, Plans 3.0, native GPS/FIT/Health
  Connect, optional Android Garmin Connect Personal API build flag, local
  backup/restore and optional encrypted WebDAV backup.
- Public surfaces include 91 real-Chromium product checks, 524 declared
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
  browser:verify` (91 checks), `npm run preflight`, Android Gradle
  tests/lint/assemble and emulator instrumentation.
- **Production web deployment is manual**, from a clean checkout of a verified
  `main` commit using authenticated `wrangler deploy --name openhybrid` with a
  source message/tag. Pushing/merging does not auto-deploy Cloudflare. Preserve
  the custom domain, manifest identity, service-worker scope and storage
  origin. Keep the previous Worker version for rollback. Full procedures,
  rollback and security gates are in [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)
  and [`docs/versioning.md`](docs/versioning.md).
- **Public Android beta published:** current GitHub pre-release `v0.38.0`
  ships signed Garmin-enabled `OpenHybrid-0.38.0.apk` and `SHA256SUMS.txt`;
  private AAB retained. `v0.37.1`, `v0.37.0` and earlier `v0.36.1`–`v0.34.0`
  releases/assets remain preserved unchanged with their release notes. No Play
  Store listing exists. Publication used locally built, independently verified
  signed artifacts; no signing secrets are stored in Actions and tag-triggered
  publication remains fail-closed unless explicitly enabled with secrets.
  Release notes: [`docs/release-notes/0.38.0.md`](docs/release-notes/0.38.0.md),
  [`docs/release-notes/0.37.1.md`](docs/release-notes/0.37.1.md) and
  [`docs/release-notes/0.37.0.md`](docs/release-notes/0.37.0.md).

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
  export/import and automatic backup folders for the published 0.38.0 APK.
- **Post-release live Garmin/Health Connect validation** with owner-provided
  key and accounts; no Garmin endorsement or completed legal review is implied.
- Legal/policy review of `docs/legal/` drafts before any store listing.
- Keep Cloudflare automatic Web Analytics injection disabled for
  `openhybrid.app`; owner disabled it and production `/` and `/demo` responses
  verified no beacon reference on 24 Dec 2026. Strict CSP (`script-src 'self'`)
  continues to block external beacon scripts if re-enabled.
- Review Android/Play distribution policy for the optional external Ko-fi link
  before any Play Store or store-distributed build; verify the external link,
  mailto and copy fallback on the physical Pixel.
- Store publication remains paused; future store distribution, signing-secret
  automation and release workflow enablement require separate owner approval.
  See `ACCEPTANCE_CRITERIA.md`, `docs/DEPLOYMENT.md` and `docs/android-*`
  checklists.
