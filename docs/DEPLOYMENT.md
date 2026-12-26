# Deployment, CI/CD and release operations

*Canonical operational reference for the public OpenHybrid repository.*

## Source and production ownership

- **Canonical repository:** <https://github.com/openhybrid-app/OpenHybrid>
  (public, AGPL-3.0-only).
- **Public production web app:** <https://openhybrid.app>, served by the
  Cloudflare Worker `openhybrid` on its custom domain. `www.openhybrid.app`
  redirects to the apex domain. `wrangler.json` stages the shipped allowlist
  (`scripts/stage-web-root.mjs`) into `_site`; `workers_dev` is disabled so the
  app is only published on the custom domain.
- Historical repositories and migration evidence are private maintainer
  archives, not development targets. New development, issues, pull requests,
  CI and production deployments originate from the canonical repository only.

## Current production baseline

- **Current released public beta:** **0.41.0 / versionCode 1662**, schema
  **v24**, title **OpenHybrid 0.41.0 — Advanced Programming & Progression**
  (release commit `024c8f0c449df41306a8402a0bd633b73227c622`, annotated tag `v0.41.0`, tag object `c70ece2965d765c111c1f33b6756cb8b65fe0e39`). Private
  0.40.1/1661 artifacts remain preserved but never published; the foundation-only 0.41.0 candidate is superseded by this final
  verified build.
- Public version **0.41.0**, schema **v24**, Android `versionCode` **1662**,
  package `app.openhybrid.android`.
- Repository source baseline: **0.41.0** (release commit `024c8f0c449df41306a8402a0bd633b73227c622`), which
  completes the M4–M8 implementation on top of the consolidated accepted
  M1/M2/M3 foundation and the previous 0.40.0 Studio 3.0 tree
  (`50ac3672e1d8507f74803e8bebcc75eed3de35cb`, tag `v0.40.0`). 0.41.0 adds
  canonical structured set plans, unified progression/training-max/deload
  policy, occurrence-keyed sessions and immutable snapshots, explanation and
  session-scoped overrides, truthful structured accounting/history and the
  additive schema v24 migration/import/merge/split-storage/backup support. The
  preserved 0.40.0, 0.39.0 (`3b16fe763897f6e899492e2533acfb58cc3ad2e6`), 0.38.0
  (`e4b2689ababd048aa3fd688b799a137d19ff9bb8`), earlier 0.37.x/0.36.x/0.35.0/
  0.34.0 releases and assets remain unchanged.
- **Published Android public beta (GitHub pre-releases, APK + checksums only):**
  - Current `v0.41.0` — **OpenHybrid 0.41.0 — Advanced Programming & Progression** —
    `OpenHybrid-0.41.0.apk` (`4,902,677` bytes; SHA-256 `27c4319b62bc5794763ccfd40e7fc0ce45b8042da355bf545f725f71c6830b83`) and
    `SHA256SUMS.txt`; signed Garmin-enabled universal APK; private AAB
    (`5,903,458` bytes; SHA-256 `dcb4d2c8f74979bfe38d7e831a0d52ccb6b45b4c927f2135f743de12ada80029`) never published.
  - Preserved `v0.40.0` — **OpenHybrid 0.40.0 — Studio 3.0** —
    `OpenHybrid-0.40.0.apk` (`4,672,477` bytes; SHA-256
    `86096b091878c1f4077e0e5e4d51d15d378a65bbe0c72aaf484c1fe139c4af25`) and
    `SHA256SUMS.txt`; signed Garmin-enabled universal APK; private AAB
    (`5,669,270` bytes; SHA-256
    `5eed739bd21c25dba4ae1f279bfdb17f6fe5d2e9bee13b3e77ffbec6d18f81fb`) never
    published.
  - Preserved `v0.39.0` — **OpenHybrid 0.39.0 — Daily Coaching Correctness &
    Studio 2.0** — `OpenHybrid-0.39.0.apk` (`4,607,222` bytes; SHA-256
    `d4ced325a3faa1dbf0166a7794a35feacd7df673b869062dbfbd0ecaf54a73c1`) and
    `SHA256SUMS.txt`; signed Garmin-enabled universal APK; private AAB
    (`5,598,682` bytes; SHA-256
    `2b3c92d470227d6456d7f26026db48c195024b5fe9f04b1e8e7a9b3f5577cdf7`) never
    published.
  - Preserved `v0.38.0` — **OpenHybrid 0.38.0 — Adaptive Planning & Workout
    Flexibility** — `OpenHybrid-0.38.0.apk` (`4,555,480` bytes; SHA-256
    `9af5c85b0ff8fa1a842d6f6c7dc0053a6e7941e0bd5db13a93910794d9d1d984`) and
    `SHA256SUMS.txt`; signed Garmin-enabled universal APK; private AAB
    (`5,546,703` bytes; SHA-256
    `a5fd7a10dda38ced484e8acf32c1b20266789b9d5d14387403bf52b33d381c3a`) never
    published.
  - Preserved `v0.37.1` — **OpenHybrid 0.37.1 — Personalisation & Workout Views
    (0.37.0 hotfix)** — `OpenHybrid-0.37.1.apk` (`4,461,352` bytes; SHA-256
    `7f32b3c3555a0fb7dc0fb1242dcdb7fe8a50ebed116ce884f4b31dad1b161861`) and
    `SHA256SUMS.txt`; signed Garmin-enabled universal APK; private AAB
    (`5,451,034` bytes; SHA-256
    `1aac3eeffade537da5b80c640e88d3c61ba142ddf35c15af81baf77fedbe115c`) never
    published.
  - Preserved `v0.37.0` — **OpenHybrid 0.37.0 — Personalisation & Workout
    Views** — `OpenHybrid-0.37.0.apk` (`4,461,204` bytes; SHA-256
    `5c0bba3a4dc600ce92272fd8decb09ade405b862f97cfcf20a1d447dbe338964`) and
    `SHA256SUMS.txt`; private AAB (`5,450,914` bytes; SHA-256
    `93519913532ba436035083d45e0d72a2cd17887b354d0a6fef42c8283fdac8aa`) never
    published.
  - Preserved earlier releases: `v0.36.1` (`OpenHybrid-0.36.1.apk`,
    `4,444,131` bytes; SHA-256
    `c7a5d9b262d63b86d47deac14b924c4bd75dea026fe56ad6dcce3103d5c30c34`; private
    AAB `5,432,721` bytes; SHA-256
    `2b9b189bd4c709816e5a1890ed544cdf4091d32b3f6262fcb111b640c7ec7956`),
    `v0.36.0` (`OpenHybrid-0.36.0.apk`, `4,443,847` bytes; SHA-256
    `b0d35194e17beb7016db524601c7141bbf221ec32455e23fef57d3df84d5b957`),
    `v0.35.0` (`OpenHybrid-0.35.0.apk`, `4,418,662` bytes; SHA-256
    `2544a9876b01ef7d39a772a1f9f4c88d02d0632a7f3ec0cd475b54badbc3aee1`) and
    `v0.34.0` (`OpenHybrid-0.34.0.apk`, `4,404,663` bytes; SHA-256
    `cde68d8d7c02b5cc5ef404d0321657f30f17c78798bcd29f959758211aa4dd9e`), with
    their checksums and release notes unchanged. There is no Play Store listing
    and no public AAB download.
- Runtime build **`b449bda4de0a7`**, service-worker cache
  **`openhybrid-v122-merge-hcb9e0524641e`** (content-derived; regenerate after
  shipped changes). Production web at `https://openhybrid.app` serves 0.41.0
  from Cloudflare Worker `openhybrid` version `60dc2325-9310-49b7-9108-3f135f06cf46` (deployed 26 Dec
  2026 from `main@024c8f0c449df41306a8402a0bd633b73227c622`, message/tag `repo-024c8f0`). Previous
  production Worker versions (`e5536e0f-6c23-4c21-869e-b07afb117a7c` for 0.40.0;
  `006386f0-1587-456f-b5a5-b0ecc0a6522b` for 0.39.0,
  `fca03915-08a9-426c-b266-e59e94c6bcf2` (0.38.0),
  `4cc86a31-d65e-4b9f-9960-9e56b6dcad72` (0.37.1),
  `ed80a36b-69c0-43a6-b21d-cea1549514f6` (0.37.0),
  `fccdd695-2f06-4321-98fa-73cde6300649` (0.36.1),
  `9c18b0b0-6bfc-43a3-9765-a6969a7ce5d9` (0.36.0),
  `b3385568-8d41-45ee-9cd9-ebd4fde78d13` (0.35.0),
  `96eb9f37-7e4d-4071-8acb-809d3c3b8c33` (0.34.0) and
  `8da78706-d4fa-429c-90bb-676b4fb564f2` (0.33.1) are preserved in Cloudflare
  deployment history for rollback (`npx wrangler rollback <version-id>
  --name openhybrid`).
- Production deployment must preserve the `https://openhybrid.app` origin,
  manifest identity, service-worker scope and local storage keys so installed
  PWAs update without losing user data. The current schema is v24 (additive from
  v23; existing storage keys, split-storage collections and Android mirror data
  stay compatible).
- **Edge headers and demo route (verified on production 25 Dec 2026):**
  `_headers` emits `Content-Security-Policy` (identical to the app CSP plus
  HTTP-only `frame-ancestors 'none'`), `X-Frame-Options: DENY`,
  `X-Content-Type-Options: nosniff` and `Referrer-Policy` on `/` and `/demo`.
  `_redirects` serves `/demo` as a 200 rewrite of the app shell and `/demo/`
  as a 301 redirect to `/demo`. The ignored meta `frame-ancestors` directive
  was removed. For 0.40.0, the staged production root contained 565 files with
  no forbidden repository paths, Wrangler dry-run was clean, and live
  verification confirmed 0.40.0/build `bf6a12e927efd`/cache
  `openhybrid-v122-merge-hd900c0c36b21`, strict CSP and security headers, no
  analytics beacon, canonical redirects (`www` 301 → apex, `/index.html` 307 →
  `/`, `/demo/` 301 → `/demo`), `/demo` 200, manifest/icons, active service
  worker, seeded existing synthetic profile survival across reload and offline
  reload, no external requests or page errors, and phone/tablet/desktop
  responsive layouts (tablet 88px rail intended). The preserved 0.39.0
  production acceptance passed 29 web assertions, 12 installed 0.38.0 → 0.39.0
  PWA upgrade assertions, 27 release acceptance assertions, 81 demo isolation
  assertions and 60 Phase 3 feature/regression assertions.
- **Analytics and production response (verified 25 Dec 2026):** the
  `frame-ancestors` meta warning was fixed in 0.36.1. The owner has disabled
  Cloudflare Web Analytics for `openhybrid.app`; production `/` and `/demo`
  responses checked on 25 Dec 2026 contain no
  `static.cloudflareinsights.com/beacon.min.js`, `cloudflareinsights` or
  `data-cf-beacon` reference, and strict CSP remains `script-src 'self'`. Keep
  automatic Web Analytics injection disabled; CSP continues to block external
  beacon scripts if the dashboard setting is ever re-enabled, and OpenHybrid
  adds no analytics or tracking.

## Branch, review and CI requirements

`main` is protected. Required checks are:

- `Required verification` — always-on privacy audit (tree, generated evidence,
  every PR commit tree/metadata/message, tags and screenshot metadata), static
  verification, three real-Chromium browser shards (98 checks), Android
  unit/lint/debug verification and the fail-closed aggregate.
- `Analyze JavaScript` and `CodeQL` — CodeQL analysis.
- `Semgrep security scan` — retained Semgrep Community ruleset.
- `dependency-review` — Dependency review on pull requests.

Required checks must be green on the exact PR head; the branch is kept
up-to-date, linear-history and squash-merge-only. Force pushes, deletions and
admin bypass are disabled. Merge approval is the maintainer's responsibility;
never merge a pending, cancelled, skipped or failing required check.

Also enabled: Dependabot alerts and security updates, secret scanning and push
protection, private vulnerability reporting, and read-only default workflow
permissions. Never commit keystores, passwords, tokens, personal data or
private paths. Signing/deployment credentials are not stored in this
repository or its GitHub Actions secrets during normal development; the
tag-triggered release workflow remains fail-closed unless
`OPENHYBRID_PUBLIC_RELEASE_ENABLED` and private signing secrets are explicitly
configured for a future release. The 0.34.0, 0.35.0, 0.36.0, 0.36.1,
0.37.0 and 0.37.1 public betas were built, signed, verified and published
using the locally held owner signing identity.

## Web deployment (manual, explicit release step)

Production web deployment is **manual**; pushing or merging to `main` does not
automatically deploy Cloudflare. A maintainer performs it only after the
merged exact commit has green required checks and cutover is approved:

1. Start from a clean checkout of the verified `main` commit; run `npm ci` and
   `npm run verify` plus relevant checks.
2. Run `npx wrangler deploy --dry-run --name openhybrid` and review staged
   assets (no internal docs/tests/scripts).
3. Authenticate Wrangler to the project Cloudflare account and deploy from
   that clean tree with an identifiable source message and tag, for example:

   ```bash
   npx wrangler deploy --name openhybrid \
     --message "Production deploy from openhybrid-app/OpenHybrid@<commit>" \
     --tag "repo-<short-commit>"
   ```

4. Verify production: build id, version, service-worker cache, CSP,
   manifest, precache assets, service-worker control, offline reload and the
   installed-PWA upgrade path; confirm `https://openhybrid.app` remains 200
   and no Android download is advertised.
5. Keep the previous Cloudflare Worker version in deployment history before
   deploying. Rollback is `npx wrangler rollback <previous-version-id>
   --name openhybrid`; also preserve the private historical archive and
   original release artifacts as recovery resources.

The app is an unchanged-origin PWA; never change storage keys or introduce a
new service-worker/domain migration as part of routine release work.

## Android release process (public beta published)

Public Android distribution is in **public beta** on GitHub Releases. The
current owner-authorised `OpenHybrid 0.41.0 — Advanced Programming & Progression`
pre-release (annotated tag `v0.41.0` on `main` at `024c8f0c449df41306a8402a0bd633b73227c622`, tag object `c70ece2965d765c111c1f33b6756cb8b65fe0e39`) publishes only the signed Garmin-enabled universal APK
`OpenHybrid-0.41.0.apk` (`4,902,677` bytes; SHA-256 `27c4319b62bc5794763ccfd40e7fc0ce45b8042da355bf545f725f71c6830b83`;
signing certificate SHA-256
`48f2f16183534b4011c55aca641b557fd9aba3d535278d6ac62af87dbb9e0bc7`) and
`SHA256SUMS.txt`. The signed AAB (`5,903,458` bytes; SHA-256 `dcb4d2c8f74979bfe38d7e831a0d52ccb6b45b4c927f2135f743de12ada80029`)
is retained privately and is never published. The previous `v0.40.0` release
and all earlier assets remain preserved. The preserved 0.39.0 pre-release
(`OpenHybrid 0.39.0 — Daily Coaching Correctness & Studio 2.0`, tag `v0.39.0`
on `main` at `3b16fe763897f6e899492e2533acfb58cc3ad2e6`,
`OpenHybrid-0.39.0.apk`, `4,607,222` bytes; SHA-256
`d4ced325a3faa1dbf0166a7794a35feacd7df673b869062dbfbd0ecaf54a73c1`), the 0.38.0
pre-release (`OpenHybrid 0.38.0 — Adaptive Planning & Workout Flexibility`, tag
`v0.38.0` on `main` at `e4b2689ababd048aa3fd688b799a137d19ff9bb8`,
`OpenHybrid-0.38.0.apk`, `4,555,480` bytes; SHA-256
`9af5c85b0ff8fa1a842d6f6c7dc0053a6e7941e0bd5db13a93910794d9d1d984`), the 0.37.1
pre-release (`OpenHybrid 0.37.1 — Personalisation & Workout Views (0.37.0
hotfix)`, tag `v0.37.1` on `main` at
`5ee1097db638eae914f01b707a54bd48fbb79a94`, `OpenHybrid-0.37.1.apk`,
`4,461,352` bytes; SHA-256
`7f32b3c3555a0fb7dc0fb1242dcdb7fe8a50ebed116ce884f4b31dad1b161861`), the 0.37.0
pre-release (`OpenHybrid 0.37.0 — Personalisation & Workout Views`, tag
`v0.37.0` on `main` at `5a3c17b83ac2ce7e716390b79b8581d07f9b892c`,
`OpenHybrid-0.37.0.apk`, `4,461,204` bytes; SHA-256
`5c0bba3a4dc600ce92272fd8decb09ade405b862f97cfcf20a1d447dbe338964`) and
earlier `v0.36.1`, `v0.36.0`, `v0.35.0` and `v0.34.0` releases/assets remain
preserved and unchanged. Public release notes and known beta limitations are in
[`docs/release-notes/0.41.0.md`](release-notes/0.41.0.md),
[`docs/release-notes/0.40.0.md`](release-notes/0.40.0.md),
[`docs/release-notes/0.39.0.md`](release-notes/0.39.0.md),
[`docs/release-notes/0.38.0.md`](release-notes/0.38.0.md),
[`docs/release-notes/0.37.1.md`](release-notes/0.37.1.md) and
[`docs/release-notes/0.37.0.md`](release-notes/0.37.0.md). There is no Play
Store listing. The owner approved the 0.41.0 public beta release; physical
Pixel 8 Pro acceptance and live Garmin/Health Connect validation remain
separate post-release manual gates and are not represented as complete.
Privacy/terms drafts still require review before any store submission.

- Public version `package.json` `version` and explicit monotonic
  `androidVersionCode` must increase for production application changes
  (`scripts/check-version-bump.mjs`, `docs/versioning.md`).
- Project signing identity: package `app.openhybrid.android`, certificate
  SHA-256 `48f2f16183534b4011c55aca641b557fd9aba3d535278d6ac62af87dbb9e0bc7`.
  The private keystore and passwords remain offline/maintainer-controlled and
  are never committed or uploaded unnecessarily. Signing material must be
  backed up privately.
- The release workflow (`.github/workflows/release-aab.yml`) validates an
  annotated tag, version, full verification, signed APK identity,
  targetSdk 36, non-debuggable packaging, certificate and compiled Garmin
  markers. Its tag-triggered publication path remains fail-closed unless an
  authorised release explicitly enables the publication variable and supplies
  private signing secrets. For the 0.34.0, 0.35.0, 0.36.0, 0.36.1, 0.37.0,
  0.37.1, 0.38.0, 0.39.0 and 0.40.0 betas, owner-authorised local publication
  used the pre-built, independently verified signed APK/AAB and did not upload
  signing material to Actions.
- Future public releases still require owner approval, a newer semver/versionCode,
  preserve the same signing identity and upgrade compatibility, and publish
  only the APK/checksums; retain the AAB privately and never overwrite an
  existing tag/release. The workflow builds and verifies the AAB internally for
  store-preparation safeguards but never copies it to release assets, uploads
  it as a workflow artifact or attaches it to a GitHub Release.
- The optional external **Support OpenHybrid** link opens Ko-fi in the system
  browser and uses no embedded widget, script, tracking or payment processing.
  Review applicable Play/store distribution policies before enabling external
  funding links in any store-distributed build; the GitHub-sideload public beta
  includes the link.

## Android versionCode, downgrade restrictions and recovery

Android and the bundled WebView treat the manifest `versionCode` as a strictly
increasing installation gate. A device refuses an APK whose `versionCode` is
lower than the installed build (`INSTALL_FAILED_VERSION_DOWNGRADE`), and the
project policy never resets, reuses or lowers `package.json`
`androidVersionCode` to work around that check. Rolling back to an earlier
signed APK therefore requires an uninstall/reinstall, not an in-place downgrade:

1. **Export first.** On the current build open Settings → Data & privacy →
   Data & backup and create a complete JSON/`.ohb` backup (plus the separate
   photo ZIP and any FIT files you need). Android app-private storage, the
   app-private mirror and connected-service credentials are removed when the
   app is uninstalled; exports are the portable copy. Check that the backup
   file opens or previews before uninstalling.
2. **Keep the identity.** Use only an APK signed by the project signing
   certificate (`48f2f16183534b4011c55aca641b557fd9aba3d535278d6ac62af87dbb9e0bc7`)
   for `app.openhybrid.android`. A differently signed or legacy-identity APK
   cannot replace the installed app without uninstalling, and its data is not
   interchangeable through in-place upgrade.
3. **Uninstall and install the older APK.** This clears local app data. Install
   the preserved older signed APK and complete the required profile/Sex setup.
4. **Restore the backup.** Use Welcome → Restore from backup (or Settings →
   Data & privacy → Restore & import) and preview before confirming. Backups
   written by a newer schema may be newer than the older app supports; the
   older build validates and refuses future schemas safely. Prefer a backup
   exported by that older version, or restore to the newer version again if
   the older build cannot read the newer backup.
5. **Web/PWA rollback is separate.** Rolling back the Cloudflare Worker/static
   deployment does not clear browser localStorage or IndexedDB on visitors'
   devices; export/import or reset remain the user-controlled recovery path.

Never publish an older `versionCode`, edit the installed app's data directly or
simulate a downgrade by changing signing identity. Physical-device downgrade
drills remain a maintainer/device gate.

## Backups, recovery and privacy

- User data is local-first; exports, encrypted backups and optional WebDAV
  uploads are user-controlled. Backups exclude credentials and signing
  material. Android Keystore secrets and the app-private mirror remain on the
  device.
- Project recovery archives, historical source backups and signing material
  are retained privately outside this repository by maintainers. Never place
  private evidence, personal identifiers, credentials or recovery paths in
  public issues, docs, commits or artifacts.
- Security reports use GitHub private vulnerability reporting or
  security@openhybrid.app; see `SECURITY.md`. Support and general contact use
  the published addresses in `SUPPORT.md`. Privacy requirements are summarised in `PRIVACY.md` and
  formal drafts live under `docs/legal/` for review before any store listing.
