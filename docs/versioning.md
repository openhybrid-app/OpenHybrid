# Versioning and releases

OpenHybrid remains in pre-1.0 development; the current public release is
**0.36.1** (schema v23; migration baseline 0.33.0; production web at
`openhybrid.app` and the signed Android public beta both run 0.36.1). The
unreleased Phase 2 candidate targets **0.37.0** / `versionCode 1654` and is not
published until the owner approves and merges it. `v1.0.0` is reserved for the
first complete, stable public GitHub release.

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
(Settings 4.0), and the 0.36.0 Phase 1 release was **1652** (reliability +
interactive demo). The current public beta release is **1653** (0.36.1 patch
hotfix correcting the production `/demo` service-worker offline reload under
Cloudflare's `/index.html` canonical redirect). The unreleased Phase 2
candidate is **1654** (0.37.0 personalisation and everyday training), built
privately for owner review and not distributed. Production web is 0.36.1; the
0.34.0, 0.35.0 and 0.36.0 releases and assets remain preserved for
upgrade/rollback testing.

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
4. Android public beta `0.36.1` is the current published GitHub pre-release
   with an annotated `v0.36.1` tag on `main` (release commit
   `4096fbd7998133cac29f94d203c98bf00645994f`), the signed APK and
   `SHA256SUMS.txt`; the signed AAB is retained privately. The 0.34.0/0.35.0/
   0.36.0 releases and assets remain preserved. The unreleased `0.37.0` / 1654
   candidate stays private until explicit owner approval. Future Android
   releases require explicit owner approval and only an annotated tag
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
