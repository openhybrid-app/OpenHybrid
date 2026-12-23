# Releases and signed-build ledger

This is the canonical record of signed Android builds prepared or distributed
by the project. GitHub Release history alone is not a complete distribution
ledger.

## Version-code baseline

Migration baseline floor (last distributed build before the fresh public identity): **1646**

First new-identity candidate (private migration verification): **1647** — not
publicly distributed. Security-hardening candidate: **1648** — not publicly
distributed. Previous 0.33.2 acceptance candidate: **1649** — not publicly
distributed. Previous public beta release: **1650** (0.34.0, Onboarding 2.0 +
complete backup restoration continuity) — distributed as a GitHub pre-release
APK and preserved unchanged. Current public beta release: **1651** (0.35.0,
Settings 4.0 public beta) — distributed 23 December 2026 as a GitHub
pre-release APK + checksums. Phase 1 acceptance candidate: **1652** (0.36.0) —
private candidate only; not distributed publicly. The authoritative version values live in `package.json`
(`version` and explicit integer `androidVersionCode`), never git commit count.

## Distribution ledger

| versionCode | versionName | Identity / source | Distribution |
| --- | --- | --- | --- |
| 1646 | 0.33.0 | Previous private Android identity (pre-migration baseline) | Private legacy build; not a public release and not part of the current public identity |
| 1647 | 0.33.0 | Public identity (`app.openhybrid.android`), project signing certificate | Private migration verification candidate only; never published to GitHub Releases or Actions artifacts |
| 1648 | 0.33.1 | Public identity (`app.openhybrid.android`), project signing certificate | Private security-hardening/acceptance candidate only; never published |
| 1649 | 0.33.2 | Public identity (`app.openhybrid.android`), project signing certificate | Private pre-release acceptance candidate (optional support/contact channels and documentation accuracy); preserved for upgrade testing; never published |
| 1650 | 0.34.0 | Public identity (`app.openhybrid.android`), project signing certificate | **Public beta pre-release published 23 Dec 2026** on GitHub Releases `v0.34.0`: `OpenHybrid-0.34.0.apk` (`4,404,663` bytes; SHA-256 `cde68d8d7c02b5cc5ef404d0321657f30f17c78798bcd29f959758211aa4dd9e`) + `SHA256SUMS.txt`; Garmin-enabled signed APK; AAB retained privately; never published as AAB |
| 1651 | 0.35.0 | Public identity (`app.openhybrid.android`), project signing certificate | **Public beta pre-release published 23 Dec 2026** on GitHub Releases `v0.35.0` (annotated tag on `main` release commit `317cf0fde80c5b7c106f3a7becd2124af868c41e`): `OpenHybrid-0.35.0.apk` (`4,418,662` bytes; SHA-256 `2544a9876b01ef7d39a772a1f9f4c88d02d0632a7f3ec0cd475b54badbc3aee1`) + `SHA256SUMS.txt`; Garmin-enabled signed APK; AAB (`5,406,895` bytes; SHA-256 `5529cb9296fff6befe80908d986747019c1fada6fa2aac6a83d209e623d71a0e`) retained privately and never published as AAB |
| 1652 | 0.36.0 | Public identity (`app.openhybrid.android`), project signing certificate | Phase 1 reliability + interactive public demo acceptance candidate; signed Garmin-enabled APK retained privately for owner acceptance, never published unless explicitly approved; AAB retained privately |

The legacy private identity and its signing material remain outside the public
project and are not reused for public applications. The new application
coexists with the legacy app under a distinct applicationId. Public Android
distribution is a GitHub-only **public beta pre-release** as of 0.35.0/1651;
there is no Play Store listing and no public AAB download. Post-release physical
Pixel 8 Pro acceptance and live Garmin/Health Connect validation remain
outstanding and are not represented as completed. Production web at
`https://openhybrid.app` runs 0.35.0 as a PWA; public 0.34.0/1650 release assets
remain preserved for upgrade/rollback testing.

## Version policy

- `package.json` `version` is the authoritative public semantic version
  (`MAJOR.MINOR.PATCH` or `-rc.N`).
- `package.json` `androidVersionCode` is the authoritative explicit integer
  Android versionCode. Every production Android/PWA update must increment it
  monotonically above the migration floor and every previous release.
- `js/constants.js` `APP_VERSION` and `package-lock.json` mirror `version`;
  Android Gradle derives defaults from `package.json`. Release guards verify all
  values and fail closed on regression or reuse.
- `js/build-info.js` remains a content-derived internal build identifier and the
  service-worker cache revision remains content-derived; neither is a versionCode.
- Annotated release tags are `v<package.json version>` on `main`, only created
  with explicit maintainer approval. The owner explicitly approved the 0.34.0
  and 0.35.0 public beta publications; future tags/releases still require
  approval and the tag-workflow publication path remains fail-closed unless
  explicitly enabled. Deployment and release procedures are in
  `docs/DEPLOYMENT.md`.
