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
APK and preserved unchanged. Previous public beta release: **1651** (0.35.0,
Settings 4.0 public beta) — distributed 23 December 2026 as a GitHub
pre-release APK + checksums and preserved unchanged. Previous public beta
release: **1652** (0.36.0, Phase 1 reliability + interactive demo) — published
23 December 2026 as a GitHub pre-release APK + checksums and preserved
unchanged (superseded for the production web `/demo` offline shell by 0.36.1).
Previous public beta release: **1653** (0.36.1, Phase 1 hotfix) — published 23
December 2026 as a GitHub pre-release APK + checksums and preserved unchanged.
Previous public beta release: **1654** (0.37.0, Phase 2 personalisation and
everyday training) — published 23 December 2026 as a GitHub pre-release APK +
checksums and preserved unchanged. Previous public beta release: **1655**
(0.37.1, Personalisation & Workout Views layout hotfix) — published 23 December
2026 as a GitHub pre-release APK + checksums and preserved unchanged. Previous
public beta release: **1656** (0.38.0, Phase 3 Adaptive Planning & Workout
Flexibility) — published 24 December 2026 as a GitHub pre-release APK +
checksums and preserved unchanged. The merged privacy remediation is
**0.38.1/1657** (platform/publication hardening; no app-version bump). The
Phase 4B corrective candidate **1658** (0.38.2, daily coaching consistency)
was prepared and merged through PR #25 but never published separately; it
shipped together with Studio 2.0. Preserved public beta release: **1659**
(0.39.0, Daily Coaching Correctness & Studio 2.0) — published 24 December 2026
as a GitHub pre-release APK + checksums and preserved unchanged. Preserved
public beta release: **1660** (0.40.0, Studio 3.0) — published 25 December 2026
as a GitHub pre-release APK + checksums and preserved unchanged.
The 0.40.1 corrective candidate **1661** was prepared privately and preserved
for upgrade testing only; it was never published and no standalone 0.40.1
release artifacts are generated. The consolidated 0.41.0 release **1662** is
now the **published public beta release** (26 December 2026, GitHub
pre-release `v0.41.0`, annotated tag on `main` at `024c8f0c449df41306a8402a0bd633b73227c622`): APK and
`SHA256SUMS.txt` published; AAB retained privately; preserved unchanged. The
earlier foundation-only 1662 candidate was superseded and never published. The
next release **1663** (0.41.1, Smarter Workout Logging & Interactive Maps) is
now the **published public beta release** (27 December 2026, GitHub
preserved public beta release (27 December 2026, GitHub pre-release `v0.41.1`,
annotated tag on `main` at `6d028032751c94b6e9bddcae2c0c2f0d348eaaee`, tag
object `e8766091c8a206353422749c3e482e4aff26b2e7`): APK and `SHA256SUMS.txt`
published; AAB retained privately. The current public beta release **1665**
(0.42.0, Athlete Dashboard) was published 30 December 2026 as GitHub
pre-release `v0.42.0` (annotated tag on `main` at
`b9caeeaedeca5c16a23a85d497e6d12d7f9b4d7a`, tag object `523e919252e82b0d02dac5d37405eb58b4e2532f`): signed
Garmin-enabled APK and `SHA256SUMS.txt` published; AAB retained privately.
The authoritative version values live in `package.json` (`version` and explicit
integer `androidVersionCode`), never git commit count.

## Distribution ledger

| versionCode | versionName | Identity / source | Distribution |
| --- | --- | --- | --- |
| 1665 | 0.42.0 | Public identity (`app.openhybrid.android`), project signing certificate | **Current public beta pre-release published 30 Dec 2026** on GitHub Releases `v0.42.0` (annotated tag `v0.42.0` on `main` at `b9caeeaedeca5c16a23a85d497e6d12d7f9b4d7a`, tag object `523e919252e82b0d02dac5d37405eb58b4e2532f`, PR #46 squash merge from approved head `e9284f43da01f4de58218fac1e9ee51c53fcedf4`, tree parity `5a2294b52073014dd0f9c1a9ddb9bc51fc25211f`): `OpenHybrid-0.42.0.apk` (`5,134,827` bytes; SHA-256 `38ca64e493d11453e3c03ea116bee484a92967e4da93677638345ff8f684df4a`) + `SHA256SUMS.txt`; signed Garmin-enabled universal APK; AAB `openhybrid-0.42.0-build1665.aab` (`6,138,454` bytes; SHA-256 `b84dc74881e60e82b5f58e7a33521a9e60035ac3399f5adbb1bbb673a0fe47ac`) retained privately and never published; schema v24 preserved; tag-triggered release workflow failed closed at disabled publication guard (run `52663553149`); owner-authorised local publication used the pre-verified signed artifact |
| 1646 | 0.33.0 | Previous private Android identity (pre-migration baseline) | Private legacy build; not a public release and not part of the current public identity |
| 1647 | 0.33.0 | Public identity (`app.openhybrid.android`), project signing certificate | Private migration verification candidate only; never published to GitHub Releases or Actions artifacts |
| 1648 | 0.33.1 | Public identity (`app.openhybrid.android`), project signing certificate | Private security-hardening/acceptance candidate only; never published |
| 1649 | 0.33.2 | Public identity (`app.openhybrid.android`), project signing certificate | Private pre-release acceptance candidate (optional support/contact channels and documentation accuracy); preserved for upgrade testing; never published |
| 1650 | 0.34.0 | Public identity (`app.openhybrid.android`), project signing certificate | **Public beta pre-release published 23 Dec 2026** on GitHub Releases `v0.34.0`: `OpenHybrid-0.34.0.apk` (`4,404,663` bytes; SHA-256 `cde68d8d7c02b5cc5ef404d0321657f30f17c78798bcd29f959758211aa4dd9e`) + `SHA256SUMS.txt`; Garmin-enabled signed APK; AAB retained privately; never published as AAB |
| 1651 | 0.35.0 | Public identity (`app.openhybrid.android`), project signing certificate | **Public beta pre-release published 23 Dec 2026** on GitHub Releases `v0.35.0` (annotated tag on `main` release commit `317cf0fde80c5b7c106f3a7becd2124af868c41e`): `OpenHybrid-0.35.0.apk` (`4,418,662` bytes; SHA-256 `2544a9876b01ef7d39a772a1f9f4c88d02d0632a7f3ec0cd475b54badbc3aee1`) + `SHA256SUMS.txt`; Garmin-enabled signed APK; AAB (`5,406,895` bytes; SHA-256 `5529cb9296fff6befe80908d986747019c1fada6fa2aac6a83d209e623d71a0e`) retained privately and never published as AAB |
| 1652 | 0.36.0 | Public identity (`app.openhybrid.android`), project signing certificate | **Public beta pre-release published 23 Dec 2026** on GitHub Releases `v0.36.0` (annotated tag on `main` release commit `e3f0ef89e86a67e72d45464f43b1fa33805df1c6`): `OpenHybrid-0.36.0.apk` (`4,443,847` bytes; SHA-256 `b0d35194e17beb7016db524601c7141bbf221ec32455e23fef57d3df84d5b957`) + `SHA256SUMS.txt`; Garmin-enabled signed APK; AAB (`5,432,435` bytes; SHA-256 `d73073c72f5102501eae6728a678c34cbf5339c5d6d3a06a768de151db3f61a4`) retained privately; preserved unchanged, superseded for web `/demo` offline shell by 0.36.1 |
| 1653 | 0.36.1 | Public identity (`app.openhybrid.android`), project signing certificate | **Public beta pre-release published 23 Dec 2026** on GitHub Releases `v0.36.1` (annotated tag on `main` release commit `4096fbd7998133cac29f94d203c98bf00645994f`): `OpenHybrid-0.36.1.apk` (`4,444,131` bytes; SHA-256 `c7a5d9b262d63b86d47deac14b924c4bd75dea026fe56ad6dcce3103d5c30c34`) + `SHA256SUMS.txt`; Garmin-enabled signed APK; AAB (`5,432,721` bytes; SHA-256 `2b9b189bd4c709816e5a1890ed544cdf4091d32b3f6262fcb111b640c7ec7956`) retained privately and never published as AAB |
| 1654 | 0.37.0 | Public identity (`app.openhybrid.android`), project signing certificate | **Public beta pre-release published 23 Dec 2026** on GitHub Releases `v0.37.0` (annotated tag on `main` release commit `5a3c17b83ac2ce7e716390b79b8581d07f9b892c`): `OpenHybrid-0.37.0.apk` (`4,461,204` bytes; SHA-256 `5c0bba3a4dc600ce92272fd8decb09ade405b862f97cfcf20a1d447dbe338964`) + `SHA256SUMS.txt`; Garmin-enabled signed APK; AAB (`5,450,914` bytes; SHA-256 `93519913532ba436035083d45e0d72a2cd17887b354d0a6fef42c8283fdac8aa`) retained privately and never published as AAB; preserved unchanged |
| 1655 | 0.37.1 | Public identity (`app.openhybrid.android`), project signing certificate | **Public beta pre-release published 23 Dec 2026** on GitHub Releases `v0.37.1` (annotated tag on `main` hotfix commit `5ee1097db638eae914f01b707a54bd48fbb79a94`): `OpenHybrid-0.37.1.apk` (`4,461,352` bytes; SHA-256 `7f32b3c3555a0fb7dc0fb1242dcdb7fe8a50ebed116ce884f4b31dad1b161861`) + `SHA256SUMS.txt`; Garmin-enabled signed APK; AAB (`5,451,034` bytes; SHA-256 `1aac3eeffade537da5b80c640e88d3c61ba142ddf35c15af81baf77fedbe115c`) retained privately and never published as AAB; preserved unchanged |
| 1656 | 0.38.0 | Public identity (`app.openhybrid.android`), project signing certificate | **Public beta pre-release published 24 Dec 2026** on GitHub Releases `v0.38.0` (annotated tag on `main` release commit `e4b2689ababd048aa3fd688b799a137d19ff9bb8`): `OpenHybrid-0.38.0.apk` (`4,555,480` bytes; SHA-256 `9af5c85b0ff8fa1a842d6f6c7dc0053a6e7941e0bd5db13a93910794d9d1d984`) + `SHA256SUMS.txt`; Garmin-enabled signed APK; AAB (`5,546,703` bytes; SHA-256 `a5fd7a10dda38ced484e8acf32c1b20266789b9d5d14387403bf52b33d381c3a`) retained privately and never published as AAB |
| 1659 | 0.39.0 | Public identity (`app.openhybrid.android`), project signing certificate | **Preserved public beta pre-release published 24 Dec 2026** on GitHub Releases `v0.39.0` (annotated tag on `main` release commit `3b16fe763897f6e899492e2533acfb58cc3ad2e6`): `OpenHybrid-0.39.0.apk` (`4,607,222` bytes; SHA-256 `d4ced325a3faa1dbf0166a7794a35feacd7df673b869062dbfbd0ecaf54a73c1`) + `SHA256SUMS.txt`; Garmin-enabled signed APK; AAB (`5,598,682` bytes; SHA-256 `2b3c92d470227d6456d7f26026db48c195024b5fe9f04b1e8e7a9b3f5577cdf7`) retained privately and never published as AAB |
| 1660 | 0.40.0 | Public identity (`app.openhybrid.android`), project signing certificate | **Preserved public beta pre-release published 25 Dec 2026** on GitHub Releases `v0.40.0` (annotated tag on `main` release commit `50ac3672e1d8507f74803e8bebcc75eed3de35cb`, PR #32 squash merge; tree parity `745cff42973af0f2a545c959ddea4e7b8a3fcf6a`): `OpenHybrid-0.40.0.apk` (`4,672,477` bytes; SHA-256 `86096b091878c1f4077e0e5e4d51d15d378a65bbe0c72aaf484c1fe139c4af25`) + `SHA256SUMS.txt`; signed Garmin-enabled universal APK; AAB (`5,669,270` bytes; SHA-256 `5eed739bd21c25dba4ae1f279bfdb17f6fe5d2e9bee13b3e77ffbec6d18f81fb`) retained privately and never published as AAB |
| 1661 | 0.40.1 | Public identity (`app.openhybrid.android`), project signing certificate | **Private unreleased corrective candidate only** (never published; preserved for upgrade testing; no standalone 0.40.1 release artifacts generated): `OpenHybrid-0.40.1.apk` (`4,691,660` bytes; SHA-256 `ff4615296f10b6bdb1ff00a84e7dc466f5db26268784975710ff1fa98c2e9377`) + `openhybrid-0.40.1-build1661.aab` (`5,689,182` bytes; SHA-256 `b48dd92ab7f519b57111929d2bf8970a4a262013dc5645b8234e4f28eda4a055`), both retained outside the repository. Superseded by the consolidated 0.41.0 foundation candidate 1662 |
| 1663 | 0.41.1 | Public identity (`app.openhybrid.android`), project signing certificate | **Preserved public beta pre-release published 27 Dec 2026** on GitHub Releases `v0.41.1` (annotated tag `v0.41.1` on `main` at `6d028032751c94b6e9bddcae2c0c2f0d348eaaee`, tag object `e8766091c8a206353422749c3e482e4aff26b2e7`, PR #41 squash merge from approved head `7ba34dae16fb3a70d0971f2284c8ff382e2bf674`, tree parity `707bf922bf3ca7cf1c4935308ad4261ab1bd3a59`): `OpenHybrid-0.41.1.apk` (`4,948,913` bytes; SHA-256 `6e138f2482c23da71577237c7fc6398a18c59b0f0b6ae3a2f9dd7a4b3e0a1811`) + `SHA256SUMS.txt`; signed Garmin-enabled universal APK; AAB (`5,950,465` bytes; SHA-256 `c5ab6d0ea6256a854c92bc89a000fbe166103afa016dc05d522e19fb82bca5b5`) retained privately and never published; schema v24 preserved; tag-triggered release workflow failed closed at disabled publication guard (run `52014360064`); owner-authorised local publication used the pre-verified signed artifact |
| 1662 | 0.41.0 | Public identity (`app.openhybrid.android`), project signing certificate | **Preserved public beta pre-release published 26 Dec 2026** on GitHub Releases `v0.41.0` (annotated tag `v0.41.0` on `main` at `024c8f0c449df41306a8402a0bd633b73227c622`, tag object `c70ece2965d765c111c1f33b6756cb8b65fe0e39`): `OpenHybrid-0.41.0.apk` (`4,902,677` bytes; SHA-256 `27c4319b62bc5794763ccfd40e7fc0ce45b8042da355bf545f725f71c6830b83`) + `SHA256SUMS.txt`; signed Garmin-enabled universal APK; AAB (`5,903,458` bytes; SHA-256 `dcb4d2c8f74979bfe38d7e831a0d52ccb6b45b4c927f2135f743de12ada80029`) retained privately and never published; rebuilt final 0.41.0 replacement for the earlier unreleased foundation candidate |

The legacy private identity and its signing material remain outside the public
project and are not reused for public applications. The new application
coexists with the legacy app under a distinct applicationId. Public Android
distribution is a GitHub-only **public beta pre-release** as of 0.42.0/1665;
there is no Play Store listing and no public AAB download. The owner approved
the 0.42.0 public beta release; physical Pixel 8 Pro acceptance and live
Garmin/Health Connect validation remain separate post-release manual gates and
are not represented as completed. Production web at `https://openhybrid.app`
runs 0.42.0 as a PWA; public 0.41.1/1663, 0.41.0/1662, 0.40.0/1660,
0.39.0/1659, 0.38.0/1656, 0.37.1/1655, 0.37.0/1654, 0.36.1/1653, 0.36.0/1652,
0.35.0/1651 and 0.34.0/1650 release assets remain preserved for
upgrade/rollback testing.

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
  with explicit maintainer approval. The owner explicitly approved the
  0.34.0, 0.35.0, 0.36.0, 0.36.1, 0.37.0, 0.37.1, 0.38.0, 0.39.0, 0.40.0,
  0.41.0, 0.41.1 and 0.42.0 public beta publications; future tags/releases still
  require approval and the
  tag-workflow publication path remains fail-closed unless explicitly enabled.
  Deployment and release procedures are in `docs/DEPLOYMENT.md`.
