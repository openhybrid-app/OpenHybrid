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

- Public version **0.33.1**, schema **v23**, Android `versionCode` **1648**,
  package `app.openhybrid.android`.
- Repository source baseline: **0.34.0**, explicit Android `versionCode`
  **1650** (current private pre-release Onboarding 2.0 + restore continuity
  acceptance candidate; production web deployment remains 0.33.1 until an
  approved manual cutover).
- Runtime build **`b52e61923ddb8`**, service-worker cache
  **`openhybrid-v122-merge-he311d1003e78`** (content-derived; regenerate after
  shipped changes). Production web at 0.33.1 keeps its deployed build
  **`b66b9efbf6ee6`** and cache **`openhybrid-v122-merge-hb8fdc18a6d74`** until
  an approved cutover.
- Production deployment must preserve the `https://openhybrid.app` origin,
  manifest identity, service-worker scope and local storage keys so installed
  PWAs update without losing user data.

## Branch, review and CI requirements

`main` is protected. Required checks are:

- `Required verification` — static verification, three real-Chromium browser
  shards (88 checks), Android unit/lint/debug verification and the fail-closed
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
repository or its GitHub Actions secrets during normal development; release
publication remains disabled (`OPENHYBRID_PUBLIC_RELEASE_ENABLED` absent).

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

## Android release process (currently paused)

Public Android APK/AAB publication is **paused** until explicit maintainer
approval after physical-device and legal gates. The 0.34.0/1650 Onboarding 2.0 +
restore continuity acceptance candidate is built privately for device testing
only; the accepted Garmin-enabled 0.33.2/1649 candidate and previous verified
0.33.1/1648 candidate are preserved unchanged for upgrade and rollback testing.
None is distributed from the repository or GitHub Releases.

- Public version `package.json` `version` and explicit monotonic
  `androidVersionCode` must increase for production application changes
  (`scripts/check-version-bump.mjs`, `docs/versioning.md`).
- Project signing identity: package `app.openhybrid.android`, certificate
  SHA-256 `48f2f16183534b4011c55aca641b557fd9aba3d535278d6ac62af87dbb9e0bc7`.
  The private keystore and passwords remain offline/maintainer-controlled and
  are never committed. Signing material must be backed up privately.
- The release workflow (`.github/workflows/release-aab.yml`) validates the
  annotated tag, version, full verification, signed APK/AAB identity,
  targetSdk 36, non-debuggable packaging, certificate and compiled Garmin
  markers. Publication is fail-closed unless an authorised release explicitly
  enables the publication variable and provides private signing secrets.
- Do not create a public tag, GitHub Release or APK/AAB artifact until
  physical-device acceptance, Garmin/Health Connect live checks, legal review
  and explicit approval are complete.
- The optional external **Support OpenHybrid** link opens Ko-fi in the system
  browser and uses no embedded widget, script, tracking or payment processing.
  Review applicable Play/store distribution policies before enabling external
  funding links in any store-distributed build; the GitHub-sideload acceptance
  candidate includes the link.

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
