# Releases and signed-build ledger

This is the canonical record of signed Android builds distributed by the
project. GitHub Release history alone is not a complete distribution ledger.

## Version-code baseline

Migration baseline floor (last distributed build before the fresh public identity): **1646**

First new-identity candidate (private migration verification): **1647** — not
publicly distributed. Security-hardening candidate: **1648** — not publicly
distributed. The authoritative version values live in `package.json`
(`version` and explicit integer `androidVersionCode`), never git commit count.

## Distribution ledger

| versionCode | versionName | Identity / source | Distribution |
| --- | --- | --- | --- |
| 1646 | 0.33.0 | Previous private Android identity (pre-migration baseline) | Private legacy build; not a public release and not part of the fresh public identity |
| 1647 | 0.33.0 | Fresh public identity (`app.openhybrid.android`), new project signing certificate | Private migration verification candidate only; never published to GitHub Releases or Actions artifacts |
| 1648 | 0.33.1 | Fresh public identity (`app.openhybrid.android`), new project signing certificate | Private security-hardening candidate only; never published |

The legacy private identity and its signing material remain outside the fresh
public project and are not reused for public applications. The new application
coexists with the legacy app under a distinct applicationId. Public Android
publication remains paused until separately approved.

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
  with explicit owner approval. Public publication is disabled until the owner
  enables it.
