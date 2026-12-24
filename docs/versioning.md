# Versioning and releases

OpenHybrid remains in pre-1.0 development; the current public release is
**0.39.0** (schema v23; migration baseline 0.33.0; production web at
`openhybrid.app` and the signed Android public beta both run 0.39.0, the Daily
Coaching Correctness & Studio 2.0 release). `v1.0.0` is reserved for the
first complete, stable public GitHub release. Phase 4B daily coaching
correctness was merged through PR #25 (`ce839593`) and delivered with Studio
2.0 through PR #26 (`3b16fe76`); the merged privacy remediation remains
`0.38.1`/1657. No intermediate **0.38.2** release was published.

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
**1658** but was never published separately; it shipped with Studio 2.0 as the
current public beta **1659** (0.39.0) through PR #25 + PR #26. The Studio 3.0 Phase 4C production
branch prepares public candidate **0.40.0** with explicit versionCode **1660**
(not released, tagged or deployed; the published production web/Android beta
remains 0.39.0/1659). The 0.34.0 through 0.38.0 releases and assets remain
preserved for upgrade/rollback testing.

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
4. Android public beta `0.39.0` is the current published GitHub pre-release
   with an annotated `v0.39.0` tag on `main` (release commit
   `3b16fe763897f6e899492e2533acfb58cc3ad2e6`, PR #26 rebase merge; tree parity
   `1ebf4280d5e9f25a9d9a6d9dd8d4a46922c7fcf9`), the signed Garmin-enabled APK
   `OpenHybrid-0.39.0.apk` (`4,607,222` bytes; SHA-256
   `d4ced325a3faa1dbf0166a7794a35feacd7df673b869062dbfbd0ecaf54a73c1`) and
   `SHA256SUMS.txt`; the signed AAB is retained privately. `v0.38.0`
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
