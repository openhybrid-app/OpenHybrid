# Versioning and releases

OpenHybrid remains in pre-1.0 development; the current public baseline is
**0.33.1** (schema v23; migration baseline 0.33.0). `v1.0.0` is reserved for the first complete, stable
public GitHub release.

## Authoritative sources

| Value | Authoritative source | Mirrors / consumers |
| --- | --- | --- |
| Public version / `versionName` | `package.json` `version` (strict `MAJOR.MINOR.PATCH` or `MAJOR.MINOR.PATCH-rc.N`) | `js/constants.js` `APP_VERSION`, `package-lock.json`, Android Gradle default |
| Android `versionCode` | `package.json` `androidVersionCode` (explicit positive integer) | Android Gradle default; release guard output |
| Internal build identifier | Content digest of shipped runtime assets in `js/build-info.js` | Displayed in Settings → App & support/About |
| Offline cache revision | Generated `CACHE_NAME` in `sw.js` | Service-worker lifecycle |

`versionCode` is **not** derived from git commit count. Fresh and shallow
clones therefore produce the same deterministic code. The migration baseline
floor is **1646**; the first new-identity candidate was **1647** and the
security-hardening candidate is **1648**.

## Increment rules

- Production web/Android changes require a newer `version` and a strictly
  greater `androidVersionCode` over the PR base (enforced by
  `scripts/check-version-bump.mjs`).
- Documentation, tests and internal tooling changes do not require a version
  bump.
- Never reset, reuse or decrease `androidVersionCode`; it must exceed the
  baseline floor and every previous GitHub Release.
- `npm run version:check` verifies all mirrors and the explicit Android
  `versionCode` source. `npm run build-id:gen` and `npm run precache:gen`
  regenerate content-derived build and cache identities after shipped changes.

## Release process

1. Update `package.json` `version` and `androidVersionCode`, sync mirrors, and
   run `npm run verify` plus the relevant browser/Android gates.
2. Create an annotated tag `v<package.json version>` on `main` only with owner
   approval. The tag's first line is the user-facing release title and the
   remaining lines are release notes.
3. The release workflow validates the version/tag, runs full verification,
   builds a signed release APK/AAB with the project's new signing identity,
   verifies package identity, targetSdk 36, non-debuggable release packaging,
   signature certificate and compiled Garmin markers, and creates checksums.
4. Public GitHub Release publication is gated by repository variable
   `OPENHYBRID_PUBLIC_RELEASE_ENABLED=true` plus explicit owner approval. While
   the variable is absent/false, tag builds fail closed before signing or
   publishing.
5. Never commit keystores, passwords, credentials or personal data. New-repo
   signing secrets live in GitHub Actions secrets and are backed up privately.
