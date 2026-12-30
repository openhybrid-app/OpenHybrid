# Versioning and releases

OpenHybrid remains in pre-1.0 development; the current public release is
**0.41.1** (schema v24; migration baseline 0.33.0; production web at
`openhybrid.app` and the signed Android public beta both run 0.41.1, Smarter
Workout Logging & Interactive Maps). `v1.0.0` is reserved for the first
complete, stable public GitHub release. Smarter Workout Logging & Interactive
Maps 0.41.1 is merged to `main` at
`6d028032751c94b6e9bddcae2c0c2f0d348eaaee` (PR #41 squash merge from approved
head `7ba34dae16fb3a70d0971f2284c8ff382e2bf674`, tree parity
`707bf922bf3ca7cf1c4935308ad4261ab1bd3a59`) and released as annotated tag
`v0.41.1` (tag object `e8766091c8a206353422749c3e482e4aff26b2e7`). Preserved
Advanced Programming & Progression 0.41.0 is merged to `main` at
`024c8f0c449df41306a8402a0bd633b73227c622` and released as annotated tag
`v0.41.0` (tag object `c70ece2965d765c111c1f33b6756cb8b65fe0e39`); the
preserved Studio 3.0 release was merged through PR #32 (`50ac3672`, tree parity
with approved candidate `d90c1074`) and released as annotated tag `v0.40.0`;
the preserved 0.39.0 Daily Coaching Correctness & Studio 2.0 release was merged
through PR #26 (`3b16fe76`), the merged privacy remediation remains
`0.38.1`/1657, and no intermediate **0.38.2** release was published.

## Authoritative sources

| Value | Authoritative source | Mirrors / consumers |
|---|---|---|
| Public version / `versionName` | `package.json` `version` (strict `MAJOR.MINOR.PATCH` or `MAJOR.MINOR.PATCH-rc.N`) | `js/constants.js` `APP_VERSION`, `package-lock.json`, Android Gradle default |
| Android `versionCode` | `package.json` `androidVersionCode` (explicit positive integer) | Android Gradle default; release guard output |
| Internal build identifier | Content digest of shipped runtime assets in `js/build-info.js` | Displayed in Settings → App & support/About |
| Offline cache revision | Generated `CACHE_NAME` in `sw.js` | Service-worker lifecycle |

`versionCode` is **not** derived from git commit count. Fresh and shallow
clones therefore produce the same deterministic code. The migration baseline
floor is **1646**; the first new-identity candidate was **1647** (0.33.0), the
security-hardening candidate was **1648** (0.33.1), the 0.33.2 registration
candidate was **1649**, the 0.34.0 public beta was **1650** (Onboarding 2.0 +
complete backup restoration continuity), the 0.35.0 public beta was **1651**
(Settings 4.0), the 0.36.0 Phase 1 release was **1652** (reliability +
interactive demo), and the 0.36.1 hotfix was **1653** (production `/demo`
service-worker offline reload under Cloudflare's `/index.html` canonical
redirect). The 0.37.0 Phase 2 release was **1654** (Personalisation & Workout
Views); the 0.37.1 layout hotfix was **1655** (routine Standard-view header
containment at narrow widths and 200% text); and the preserved 0.38.0 Phase 3
release was **1656** (Adaptive Planning & Workout Flexibility). The merged
privacy remediation is **1657** (0.38.1; platform/publication hardening only,
no app-version bump). Phase 4B daily coaching consistency was prepared as
**1658** but was never published separately; it shipped with Studio 2.0 as
public beta **1659** (0.39.0) through PR #25 + PR #26. Studio 3.0 shipped as
the current public beta **0.40.0** with explicit versionCode **1660** through
PR #32 (release commit/tag `v0.40.0` at
`50ac3672e1d8507f74803e8bebcc75eed3de35cb`). The 0.34.0 through 0.39.0 releases
and assets remain preserved for upgrade/rollback testing.

The unpublished 0.40.1 hotfix candidate was privately signed as **1661**
(`opencode/hotfix-0.40.1`, commit `be669dff`); independent review directed a
single consolidated **0.41.0** release instead. The 1661 artifact remains
preserved privately and is never published standalone. The consolidated 0.41.0
foundation candidate uses **1662** so it upgrades over both public 1660 and
private 1661 installations; **1662 is published as the preserved public 0.41.0
release** (tag `v0.41.0`, commit `024c8f0c449df41306a8402a0bd633b73227c622`).
**1663 is now published as the current public 0.41.1 release** (tag `v0.41.1`,
commit `6d028032751c94b6e9bddcae2c0c2f0d348eaaee`). Production web serves 0.41.1.
The unreviewed 0.41.2 Training Integrity candidate used explicit code 1664.
The **0.42.0 Athlete Dashboard review candidate** (branch
`opencode/athlete-dashboard-0.42-b`, not merged/tagged/deployed/published) uses
explicit **1665** so it upgrades over both public 1663/0.41.1 and the 1664
candidate; package version is **0.42.0** and schema remains **v24**.

## Increment rules

- Production web/Android changes require a newer `version` and a strictly
  greater `androidVersionCode` over the PR base (enforced by
  `scripts/check-version-bump.mjs`).
- Documentation, tests and internal tooling changes do not require a version
  bump.
- Never reset, reuse or decrease `androidVersionCode`; it must exceed the
  baseline floor and every previous release.
- `npm run version:check` verifies all mirrors and the explicit Android
  `versionCode` source. `npm run build-id:gen` and `npm run precache:gen`
  regenerate content-derived build and cache identities after shipped changes.

## Release process

1. Update `package.json` `version` and `androidVersionCode`, sync mirrors, and
   run `npm run verify` plus the relevant browser/Android gates.
2. Merge through a protected `main` PR with all required checks green on the
   exact head.
3. Web production deployment is a **manual maintainer release step** from a
   clean verified `main` checkout using authenticated `wrangler deploy`; see
   `docs/DEPLOYMENT.md`. Preserve the production origin and record the source
   commit in the Worker version message/tag.
4. Android public beta `0.41.1` is the current published GitHub pre-release
   with an annotated `v0.41.1` tag on `main` (release commit `6d028032751c94b6e9bddcae2c0c2f0d348eaaee`,
   tag object `e8766091c8a206353422749c3e482e4aff26b2e7`),
   the signed Garmin-enabled APK `OpenHybrid-0.41.1.apk` (`4,948,913`
   bytes; SHA-256 `6e138f2482c23da71577237c7fc6398a18c59b0f0b6ae3a2f9dd7a4b3e0a1811`) and `SHA256SUMS.txt`; the signed AAB
   (`5,950,465` bytes; SHA-256 `c5ab6d0ea6256a854c92bc89a000fbe166103afa016dc05d522e19fb82bca5b5`) is retained privately and is
   never published as an AAB. The previous public `v0.41.0` pre-release
   (`024c8f0c449df41306a8402a0bd633b73227c622`, tag object `c70ece2965d765c111c1f33b6756cb8b65fe0e39`;
   `OpenHybrid-0.41.0.apk`, `4,902,677` bytes; SHA-256
   `27c4319b62bc5794763ccfd40e7fc0ce45b8042da355bf545f725f71c6830b83`) is
   preserved unchanged. The preserved `v0.40.0` pre-release
   (`50ac3672e1d8507f74803e8bebcc75eed3de35cb`; `OpenHybrid-0.40.0.apk`,
   `4,672,477` bytes; SHA-256
   `86096b091878c1f4077e0e5e4d51d15d378a65bbe0c72aaf484c1fe139c4af25`) is
   preserved unchanged. The preserved `v0.39.0` release
   (`3b16fe763897f6e899492e2533acfb58cc3ad2e6`), `v0.38.0`
   (`e4b2689ababd048aa3fd688b799a137d19ff9bb8`), `v0.37.1` (hotfix
   commit `5ee1097db638eae914f01b707a54bd48fbb79a94`), `v0.37.0` (release
   commit `5a3c17b83ac2ce7e716390b79b8581d07f9b892c`) and the
   0.34.0/0.35.0/0.36.0/0.36.1 releases and assets remain preserved. Future
   Android releases require explicit owner approval and only an annotated tag
   `v<package.json version>` on `main`;
   the tag's first line is the user-facing release title and the remaining
   lines are release notes. The release workflow validates the version/tag,
   runs full verification, builds a signed Garmin-enabled release APK/AAB with
   the project signing identity, verifies package identity, targetSdk 36,
   non-debuggable packaging, certificate and compiled Garmin markers, and
   creates checksums.
5. Automated tag-workflow publication remains gated by repository variable
   `OPENHYBRID_PUBLIC_RELEASE_ENABLED=true` plus signing secrets and explicit
   maintainer approval; while absent/false, tag builds fail closed before
   signing or publishing. When signing secrets are not configured, an
   explicitly owner-authorised release may use the secure local publication
   process with the pre-verified signed artifact, without uploading private
   signing material unnecessarily.
6. Never commit keystores, passwords, credentials or personal data. Signing
   secrets and recovery backups live privately outside the repository; the
   project certificate fingerprint is recorded in `docs/DEPLOYMENT.md`.
