# openHybrid — maintainer handoff

*Current baseline snapshot: 24 December 2026.*

## Current baseline · 0.39.0 (versionCode 1659) · 24 December 2026

**Merged, deployed, tagged and publicly released.** Public `main` at
`3b16fe763897f6e899492e2533acfb58cc3ad2e6` (PR #26 rebase merge; exact tree
parity with approved candidate head `1e6400f07031e0f273c7e2e67c84d4849075301a`,
tree `1ebf4280d5e9f25a9d9a6d9dd8d4a46922c7fcf9`; parent `ce839593` from merged
Phase 4B PR #25). Public version **0.39.0**, Android `versionCode` **1659**,
schema **v23** unchanged, internal build **`bc550779f037b`**, service-worker
cache **`openhybrid-v122-merge-h96727c5454dc`**.

- **Daily Coaching Correctness (Phase 4B, PR #25 merged as `ce839593`):** one
  pure read-only EffectiveDay resolver and shared DayDisposition feed Home,
  Today card, morning briefing, notifications, coach Q&A, Train
  landing/cockpit, Weekly Review, strength insights and week strip. Insufficient
  load baseline cannot be bypassed by recent RPE entries; deload, rest, skipped,
  moved, done, in-progress, one-off, ease-back and recover states suppress
  push/primed/PR/high-intensity copy; `resolveProgramPhase` is the single deload
  truth across progression, diagnostics, adaptive evaluation, stall list,
  insights, Hybrid Score and risk; adapted/return context and hybrid components
  stay truthful; weekly review resolves overrides/skips/moves per date. Schema
  stays v23 with no persisted fields or migration.
- **Studio 2.0:** semantic token/typography/spacing/flat-surface layer
  (`css/studio-2.css`), one inline SVG icon family replacing emoji controls,
  responsive bottom nav → tablet rail → persistent desktop sidebar with
  collapsible rail, Settings category rail, phone/tablet/desktop Home and coach
  surfaces, active workout exercise rail/logging/right Session Overview,
  History and Exercise Library desktop master-detail, onboarding/mandatory sex
  gate/shared sheets/dialogs, ≥44px targets, focus/keyboard/Back/Escape paths,
  reduced motion and 320px–3440px/200% text reflow. No new runtime framework,
  font, network resource, backend or stored field.
- **Final-review fixes:** Recovery Trends declares and labels its actual parent
  `progress/recovery-metrics`; Share Studio observation covers both
  `.share-studio` and `.actd-share-dialog`; backup-import restore verification
  waits for the real scheduled document reload (no restore data-safety defect
  found); set-row browser check waits for Home hydration after reload before
  cockpit entry (fixing a race observed once in CI). Regression coverage added
  for the navigation/selector contracts; tap map reports 0 defects.
- **Protected merge and checks:** PR #25 merged at `ce839593`; PR #26 passed
  exact-head Privacy audit, Web static verification, Android verification,
  three real-Chromium browser shards (91 checks), CodeQL/Analyze JavaScript,
  Semgrep, dependency review and Required verification before rebase merge at
  `3b16fe76`. Post-merge `main` Security scanning passed. Commits retain the
  OpenHybrid author identity; GitHub's rebase merge records its own committer
  attribution and `main` history was not rewritten. Tag-triggered release
  workflow failed closed at the disabled-publication guard as expected.
- **Static/browser verification:** clean release-worktree `npm ci` +
  `npm run verify` passed **4,574 Node tests (0 fail, 0 skip)** and smoke;
  local real-Chromium tap map 61/61 origins, 431 probed, 0 defects; backup-import
  browser check PASS; set-row browser check PASS; Studio 2.0 gallery/responsive
  matrix/contrast/performance/resize/phase3 rehearsal evidence under
  `docs/design/studio-2.0/`.
- **Production web:** Cloudflare Worker version
  `006386f0-1587-456f-b5a5-b0ecc0a6522b` deployed 24 Dec 2026 from
  `main@3b16fe763897f6e899492e2533acfb58cc3ad2e6` (message/tag
  `repo-3b16fe76`). Previous Worker `fca03915-08a9-426c-b266-e59e94c6bcf2`
  (0.38.0) and earlier versions remain preserved for rollback. Production
  verification passed 29 web assertions (strict CSP/security headers, no
  Cloudflare Web Analytics beacon or external scripts, canonical redirects,
  manifest/build/cache identity, 557/560 staged asset parity with zero
  mismatches), 12 installed 0.38.0 → 0.39.0 PWA upgrade assertions (profile,
  five weeks of training, recovery/body records, settings/layout/Health-off
  preferences and marker preserved, plus offline reload), 27 release
  acceptance assertions (320–1920px shells with 0 overflow, active-workout
  typed input continuity, backup Replace + Restore previous import backup,
  offline profile reload, `/demo` offline/responsive/zero external requests),
  81 demo isolation assertions and 60 Phase 3 feature/regression assertions.
- **Android verification and release:** Gradle clean unit tests/lint/release
  builds passed (JDK 21) with Garmin Personal API compiled; connected
  instrumentation completed 21 executed tests with 0 failures (3 design-skipped
  seed/restart phases); `verify-android-release.mjs --require-garmin-personal`
  verified `app.openhybrid.android` 0.39.0/1659, targetSdk 36, non-debuggable,
  certificate
  `48f2f16183534b4011c55aca641b557fd9aba3d535278d6ac62af87dbb9e0bc7`,
  compiled Garmin/AndroidKeyStore markers and embedded web runtime; signed
  public 0.38.0 → 0.39.0 emulator upgrade preserved app-private file and
  SharedPreferences markers and cold-launched with 0 fatal exceptions. Current
  GitHub pre-release
  **OpenHybrid 0.39.0 — Daily Coaching Correctness & Studio 2.0**
  (<https://github.com/openhybrid-app/OpenHybrid/releases/tag/v0.39.0>)
  publishes only `OpenHybrid-0.39.0.apk` (`4,607,222` bytes; SHA-256
  `d4ced325a3faa1dbf0166a7794a35feacd7df673b869062dbfbd0ecaf54a73c1`) and
  `SHA256SUMS.txt`; private AAB (`5,598,682` bytes; SHA-256
  `2b3c92d470227d6456d7f26026db48c195024b5fe9f04b1e8e7a9b3f5577cdf7`) is
  retained privately and never published. Anonymous download was verified
  against the checksum and release verifier. Annotated tag `v0.39.0` on `main`
  at `3b16fe763897f6e899492e2533acfb58cc3ad2e6` (tag object
  `83ba83cf0b8ca615a7072d143f0ae2dbff58c7c8`, tagger OpenHybrid).
- **Preserved public releases:** `v0.38.0` (`OpenHybrid-0.38.0.apk`, checksum
  `9af5c85b…`), `v0.37.1` (`7f32b3c3…`), `v0.37.0` (`5c0bba3a…`), `v0.36.1`,
  `v0.36.0`, `v0.35.0` and `v0.34.0` tags, release notes, APKs and checksums
  remain unchanged. The 0.38.1 privacy remediation (1657) was a platform/CI
  release with no app-version bump; no intermediate 0.38.2 release was
  published.
- **Release documentation:** `README.md`, `CHANGELOG.md`,
  `docs/release-notes/0.39.0.md`, deployment/handoff/roadmap/versioning/demo/
  design docs and the refreshed public 0.39.0 screenshot gallery updated in the
  release closeout documentation PR.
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
  **0.39.0**, schema **v23**, build **`bc550779f037b`**, service-worker cache
  **`openhybrid-v122-merge-h96727c5454dc`**, Worker version
  `006386f0-1587-456f-b5a5-b0ecc0a6522b` (deployed 24 Dec 2026 from
  `main@3b16fe763897f6e899492e2533acfb58cc3ad2e6`, tag `repo-3b16fe76`).
- **Current source baseline (`main`):** `package.json` version **0.39.0**,
  explicit Android `androidVersionCode` **1659** (migration floor **1646**;
  never decrease). Release commit `3b16fe76…` carries tag `v0.39.0`; preserved
  release commits `e4b2689a…` (`v0.38.0`), `5ee1097d…` (`v0.37.1`),
  `5a3c17b8…` (`v0.37.0`) and earlier `v0.36.1`, `v0.36.0`, `v0.35.0` and
  `v0.34.0` tags remain unchanged. Schema is **v23**.
- **Android identity:** `app.openhybrid.android`, project signing certificate
  SHA-256 `48f2f16183534b4011c55aca641b557fd9aba3d535278d6ac62af87dbb9e0bc7`.
  Keystore/passwords and recovery archives are held privately outside the
  repository; never commit or upload them.
- **Historical archive:** the pre-migration repository and recovery copies are
  preserved privately as read-only history and are not active development
  targets. Do not delete or rewrite them.

## Current product and stable surfaces

- **Released 0.39.0 (public beta):** Daily Coaching Correctness (Phase 4B) +
  Studio 2.0 on top of the preserved Phase 3 Adaptive Planning & Workout
  Flexibility, Phase 2 Personalisation & Everyday Training and 0.37.1 layout
  hotfix. Existing local-first surfaces remain: Settings 4.0, Workout
  Experience 3.0, Plans 3.0, native GPS/FIT/Health Connect, optional Android
  Garmin Connect Personal API build flag, local backup/restore and optional
  encrypted WebDAV backup.
- Public surfaces include 91 real-Chromium product checks, 524 declared
  navigation intents, 58 built-in programmes, 5,718 exercises (163 reviewed core
  + 5,555 imported, 185 reviewed instruction sets) and schema v23 additive
  migration/backup coverage.
- Settings → About retains help/support channels, optional Support OpenHybrid
  link and licence/version/build information.

## CI, security and deployment

- Public repository with protected `main`; required checks: `Required
  verification`, `Analyze JavaScript`/`CodeQL`, `Semgrep security scan`,
  `dependency-review`. Exact-head checks must be green; linear history, no
  force pushes/deletions or admin bypass. Squash is the normal public merge
  method; for the 0.39.0 release the maintainer temporarily enabled rebase
  merge to preserve the OpenHybrid author identity, then restored the
  repository setting (`allow_merge_commit=false`, `allow_squash_merge=true`,
  `allow_rebase_merge=false`). GitHub records its own committer attribution on
  rebased commits.
- Also enabled: Dependabot alerts/security updates, secret scanning and push
  protection, private vulnerability reporting; workflow permissions are
  read-only and no signing secrets are stored in GitHub Actions.
- Local gates: `npm run verify` (static, Node tests, smoke), `npm run
  browser:verify` (91 checks), `npm run preflight`, Android Gradle
  tests/lint/assemble and emulator instrumentation. Privacy gates run in
  `npm run verify` and exact-head CI; never bypass pre-commit/commit-msg/pre-push
  hooks.
- **Production web deployment is manual**, from a clean checkout of a verified
  `main` commit using authenticated `wrangler deploy --name openhybrid` with a
  source message/tag. Pushing/merging does not auto-deploy Cloudflare. Preserve
  the custom domain, manifest identity, service-worker scope and storage
  origin. Keep the previous Worker version for rollback. Full procedures,
  rollback and security gates are in [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)
  and [`docs/versioning.md`](docs/versioning.md).
- **Public Android beta published:** current GitHub pre-release `v0.39.0`
  ships signed Garmin-enabled `OpenHybrid-0.39.0.apk` and `SHA256SUMS.txt`;
  private AAB retained. `v0.38.0`, `v0.37.1`, `v0.37.0` and earlier
  `v0.36.1`–`v0.34.0` releases/assets remain preserved unchanged with their
  release notes. No Play Store listing exists. Publication used locally built,
  independently verified signed artifacts; no signing secrets are stored in
  Actions and tag-triggered publication remains fail-closed unless explicitly
  enabled with secrets. Release notes:
  [`docs/release-notes/0.39.0.md`](docs/release-notes/0.39.0.md),
  [`docs/release-notes/0.38.0.md`](docs/release-notes/0.38.0.md),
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
- Historical privacy exposure in old public GitHub objects/legacy metadata
  remains tracked privately; `main` history was not rewritten during this
  release and no GitHub Support contact was made.

## Remaining human gates

- **Post-release physical Android/Pixel acceptance (deferred, not yet
  completed):** cutout/keyboard/accessibility, native Back/focus,
  notification/lock-screen/OEM behaviour, pause/force-stop continuity, Live
  Updates chip/fallback, background GPS, Health Connect permission matrix,
  export/import and automatic backup folders for the published 0.39.0 APK.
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
  Do not start Phase 4C or self-hosting without explicit maintainer scope. See
  `ACCEPTANCE_CRITERIA.md`, `docs/DEPLOYMENT.md` and `docs/android-*`
  checklists.
