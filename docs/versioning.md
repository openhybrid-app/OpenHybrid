# Versioning and releases

OpenHybrid remains in pre-1.0 development; the current source pre-release
baseline is **0.33.2** (schema v23; migration baseline 0.33.0; production web
remains 0.33.1 until an approved cutover). `v1.0.0` is reserved for the first
complete, stable public GitHub release.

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
security-hardening candidate was **1648** (0.33.1) and the current
source/acceptance candidate is **1649** (0.33.2). Production web remains on
0.33.1 until an approved manual cutover.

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
4. Android public release is currently paused. When explicitly authorised,
   create only an annotated tag `v<package.json version>` on `main` with owner
   approval; the tag's first line is the user-facing release title and the
   remaining lines are release notes. The release workflow validates the
   version/tag, runs full verification, builds a signed release APK/AAB with
   the project signing identity, verifies package identity, targetSdk 36,
   non-debuggable packaging, certificate and compiled Garmin markers, and
   creates checksums. The APK and `SHA256SUMS.txt` are published; the AAB is
   verified internally but kept private for store submissions.
5. Public GitHub Release publication is gated by repository variable
   `OPENHYBRID_PUBLIC_RELEASE_ENABLED=true` plus explicit maintainer approval.
   While absent/false, tag builds fail closed before signing or publishing.
6. Never commit keystores, passwords, credentials or personal data. Signing
   secrets and recovery backups live privately outside the repository; the
   project certificate fingerprint is recorded in `docs/DEPLOYMENT.md`.
