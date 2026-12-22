# Releases and signed-build ledger

This is the canonical record of signed Android builds prepared or distributed
by the project. GitHub Release history alone is not a complete distribution
ledger.

## Version-code baseline

Migration baseline floor (last distributed build before the fresh public identity): **1646**

First new-identity candidate (private migration verification): **1647** — not
publicly distributed. Security-hardening candidate: **1648** — not publicly
distributed. Previous 0.33.2 acceptance candidate: **1649** — not publicly
distributed. Current source/pre-release acceptance candidate: **1650** (0.34.0,
Onboarding 2.0 + welcome restore continuity) — not publicly distributed. The
authoritative version values live in `package.json` (`version` and explicit
integer `androidVersionCode`), never git commit count.

## Distribution ledger

| versionCode | versionName | Identity / source | Distribution |
| --- | --- | --- | --- |
| 1646 | 0.33.0 | Previous private Android identity (pre-migration baseline) | Private legacy build; not a public release and not part of the current public identity |
| 1647 | 0.33.0 | Public identity (`app.openhybrid.android`), project signing certificate | Private migration verification candidate only; never published to GitHub Releases or Actions artifacts |
| 1648 | 0.33.1 | Public identity (`app.openhybrid.android`), project signing certificate | Private security-hardening/acceptance candidate only; never published |
| 1649 | 0.33.2 | Public identity (`app.openhybrid.android`), project signing certificate | Private pre-release acceptance candidate (optional support/contact channels and documentation accuracy); preserved for upgrade testing; never published |
| 1650 | 0.34.0 | Public identity (`app.openhybrid.android`), project signing certificate | Private Onboarding 2.0 + complete backup restore continuity acceptance candidate; never published |

The legacy private identity and its signing material remain outside the public
project and are not reused for public applications. The new application
coexists with the legacy app under a distinct applicationId. Public Android
publication remains paused pending physical-device and legal acceptance and
explicit maintainer approval. Production web at `https://openhybrid.app` runs
0.33.1 as a PWA only; no public Android APK/AAB is distributed.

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
  with explicit maintainer approval. Public publication is disabled until the
  owner enables it; deployment and release procedures are in
  `docs/DEPLOYMENT.md`.
