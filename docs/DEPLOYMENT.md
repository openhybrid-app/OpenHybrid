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

- Public version **0.36.1**, schema **v23**, Android `versionCode` **1653**,
  package `app.openhybrid.android`.
- Repository source baseline: **0.36.1** (release commit
  `4096fbd7998133cac29f94d203c98bf00645994f`, annotated tag `v0.36.1`; PRs #16
  and #17). The signed Garmin-enabled `0.36.1` Android public beta APK
  (`OpenHybrid-0.36.1.apk`, `4,444,131` bytes; SHA-256
  `c7a5d9b262d63b86d47deac14b924c4bd75dea026fe56ad6dcce3103d5c30c34`) and
  `SHA256SUMS.txt` are published on GitHub pre-release `v0.36.1`; the signed
  AAB (`5,432,721` bytes; SHA-256
  `2b9b189bd4c709816e5a1890ed544cdf4091d32b3f6262fcb111b640c7ec7956`) is
  retained privately and never published. The initial `v0.36.0` pre-release
  (`OpenHybrid-0.36.0.apk`, `4,443,847` bytes; SHA-256
  `b0d35194e17beb7016db524601c7141bbf221ec32455e23fef57d3df84d5b957`) and the
  previous `v0.35.0`/`v0.34.0` releases/assets remain preserved unchanged for
  upgrade/rollback testing. `v0.36.1` is the 0.36.0 hotfix for production
  `/demo` service-worker offline reloads under Cloudflare's canonical
  `/index.html` → `/` redirect.
- Runtime build **`b11140a643dec`**, service-worker cache
  **`openhybrid-v122-merge-h0c7555319490`** (content-derived; regenerate after
  shipped changes). Production web at `https://openhybrid.app` serves 0.36.1
  from Cloudflare Worker version
  `fccdd695-2f06-4321-98fa-73cde6300649` (deployed 23 Dec 2026 from
  `main@4096fbd7998133cac29f94d203c98bf00645994f`, message/tag
  `repo-4096fbd7`). Previous production Worker versions
  `9c18b0b0-6bfc-43a3-9765-a6969a7ce5d9` (initial 0.36.0), `b3385568-8d41-45ee-9cd9-ebd4fde78d13`
  (0.35.0), `96eb9f37-7e4d-4071-8acb-809d3c3b8c33` (0.34.0) and
  `8da78706-d4fa-429c-90bb-676b4fb564f2` (0.33.1) are preserved in Cloudflare
  deployment history for rollback.
- Production deployment must preserve the `https://openhybrid.app` origin,
  manifest identity, service-worker scope and local storage keys so installed
  PWAs update without losing user data. Schema remains v23.
- **Edge headers and demo route (verified on production 23 Dec 2026):**
  `_headers` emits `Content-Security-Policy` (identical to the app CSP plus
  HTTP-only `frame-ancestors 'none'`), `X-Frame-Options: DENY`,
  `X-Content-Type-Options: nosniff` and `Referrer-Policy` on `/` and `/demo`.
  `_redirects` serves `/demo` as a 200 rewrite of the app shell and `/demo/`
  as a 301 redirect to `/demo`. The ignored meta `frame-ancestors` directive
  was removed. Production `/demo` anonymous acceptance passed (direct URL,
  refresh, Welcome Try Demo, populated-profile isolation, interactive
  workout, Reset/Exit/Get started, offline shell, mobile/desktop, response
  headers, build/cache identity).
- **Production console warnings (investigated 23 Dec 2026):** the
  `frame-ancestors` meta warning is fixed in production 0.36.1. Cloudflare
  still auto-injects `static.cloudflareinsights.com/beacon.min.js` into
  responses for the zone; strict CSP blocks it and OpenHybrid receives no
  analytics. Automatic Web Analytics injection must be disabled for the
  `openhybrid.app` site in Cloudflare (Analytics & Logs → Web Analytics →
  Manage site → Disable automatic setup, or an authorised zone-settings API
  token). The available Wrangler OAuth token has `zone:read` only (zone
  settings endpoints return `9109 Unauthorized`), so this remains an owner
  dashboard/API-token action; CSP was not weakened and no tracking was
  introduced.

## Branch, review and CI requirements

`main` is protected. Required checks are:

- `Required verification` — static verification, three real-Chromium browser
  shards (90 checks), Android unit/lint/debug verification and the fail-closed
  aggregate.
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
configured for a future release. The 0.34.0 and 0.35.0 public betas were built,
signed, verified and published using the locally held owner signing identity.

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
current owner-authorised `OpenHybrid 0.36.1 — Reliability & Interactive Demo
(0.36.0 hotfix)` pre-release (annotated tag `v0.36.1` on `main` at
`4096fbd7998133cac29f94d203c98bf00645994f`) publishes only
the signed Garmin-enabled universal APK `OpenHybrid-0.36.1.apk` (`4,444,131`
bytes; SHA-256
`c7a5d9b262d63b86d47deac14b924c4bd75dea026fe56ad6dcce3103d5c30c34`; signing
certificate SHA-256
`48f2f16183534b4011c55aca641b557fd9aba3d535278d6ac62af87dbb9e0bc7`) and
`SHA256SUMS.txt`. The signed AAB is retained privately and is never published.
The initial `OpenHybrid 0.36.0 — Reliability & Interactive Demo` pre-release
(tag `v0.36.0`, `OpenHybrid-0.36.0.apk`, `4,443,847` bytes; SHA-256
`b0d35194e17beb7016db524601c7141bbf221ec32455e23fef57d3df84d5b957`), the
`OpenHybrid 0.35.0 — Settings 4.0 Public Beta` release (tag `v0.35.0`,
`OpenHybrid-0.35.0.apk` `4,418,662` bytes; SHA-256
`2544a9876b01ef7d39a772a1f9f4c88d02d0632a7f3ec0cd475b54badbc3aee1`) and the
`OpenHybrid 0.34.0 — Public Beta` release (tag `v0.34.0`, `OpenHybrid-0.34.0.apk`
`4,404,663` bytes; SHA-256
`cde68d8d7c02b5cc5ef404d0321657f30f17c78798bcd29f959758211aa4dd9e`) remain
published and unchanged. There is no Play Store listing. Physical Pixel 8 Pro
acceptance and live Garmin/Health Connect validation for 0.36.1 are deferred to
post-release testing and are not represented as complete; legal privacy/terms
drafts still require review before any store submission.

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
  private signing secrets. For the 0.34.0, 0.35.0, 0.36.0 and 0.36.1 betas, owner-authorised
  local publication used the pre-built, independently verified signed APK/AAB
  and did not upload signing material to Actions.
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
