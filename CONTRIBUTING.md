# Contributing to OpenHybrid

Thank you for helping improve OpenHybrid. Contributions are accepted under the
project's **AGPL-3.0-only** licence.

## Ground rules

- Keep the product local-first: no account, backend, cloud sync, analytics or
  advertising SDK, and no unsolicited network calls.
- Preserve existing data compatibility. Schema or storage changes must be
  additive, validated, backed up and round-trip tested.
- Use vanilla JavaScript ES modules and plain CSS. Do not add a bundler,
  framework or new runtime dependency without prior maintainer approval.
- Use the existing Studio design system (`DESIGN_SYSTEM.md`), components and
  tokens. Do not introduce a competing palette or parallel UI patterns.
- Never include real training, health, location, credential or personal data in
  issues, fixtures, screenshots or commits. Use synthetic fixtures.

## Development setup

Requirements: Node.js 20.19+ or 22.12+ (Node 20–22), npm, and (for Android) JDK 17 + Android SDK 36.

```bash
npm ci
npm run privacy:setup   # repo-local project identity + pre-commit/commit-msg/pre-push hooks
npm run privacy:setup:check
npm run verify          # privacy + static gates + Node tests + smoke
npm run browser:verify  # 88 real-Chromium checks
npm run preflight       # verify + full browser suite
```

Before any push to a public remote, the local hooks must be installed and clean.
They scan staged content, commit messages, every intermediate commit's tree and
metadata, annotated tags, release notes and publication artifacts; see
[`docs/PRIVACY_PUBLICATION.md`](docs/PRIVACY_PUBLICATION.md). Never bypass hooks
with `--no-verify`.

Android checks:

```bash
node scripts/stage-web-root.mjs android/app/src/main/assets/www
cd android
gradle testDebugUnitTest lintDebug assembleDebug assembleDebugAndroidTest
```

See `ARCHITECTURE.md`, `docs/ENGINEERING_CONTRACTS.md`,
`docs/ARCHITECTURE_DECISIONS.md`, `docs/versioning.md` and
`docs/DEPLOYMENT.md` for ownership, contracts, CI, deployment and release
rules. Production changes reach `main` only through the protected exact-head
PR checks; web deployment is a manual maintainer step, not an automatic branch
deploy.

## Support and contact

Public channels and privacy guidance are collected in [SUPPORT.md](SUPPORT.md):

- **General and project enquiries:** [contact@openhybrid.app](mailto:contact@openhybrid.app)
- **User support:** [support@openhybrid.app](mailto:support@openhybrid.app)
- **Bug reports:** [GitHub Issues — bug report](https://github.com/openhybrid-app/OpenHybrid/issues/new?template=bug_report.yml)
- **Feature requests:** [GitHub Issues — feature request](https://github.com/openhybrid-app/OpenHybrid/issues/new?template=feature_request.yml) (GitHub Discussions are not currently enabled)
- **Security vulnerabilities:** report privately to [security@openhybrid.app](mailto:security@openhybrid.app) or through [GitHub private vulnerability reporting](https://github.com/openhybrid-app/OpenHybrid/security/advisories/new); do not open a public issue. See [SECURITY.md](SECURITY.md).
- **Voluntary support:** [Buy me a coffee on Ko-fi](https://ko-fi.com/openhybrid) — optional; no feature depends on it.

Never send backups, health records, credentials, API keys, precise locations or
device identifiers. Support is best-effort with no response-time guarantee.

## Workflow

1. Open an issue or discussion for substantial changes before implementing.
2. Create a focused branch; keep changes small and avoid unrelated refactors.
3. Add regression tests and run the relevant real-browser/Android checks.
4. Regenerate `js/build-info.js` (`npm run build-id:gen`) and `sw.js`
   (`npm run precache:gen`) after shipped runtime changes.
5. Open a pull request using the template with real command results and
   screenshots inspected. Ensure all required checks pass.
6. Update `package.json` `version` and `androidVersionCode` for production
   changes. Never reset or reuse `androidVersionCode`.

## Pull request expectations

- Clear summary, user-visible result, data/privacy impact and non-goals.
- Tests covering regressions and edge cases; no weakened assertions or bypassed
  gates.
- Accessibility: keyboard/non-gesture paths, focus return, 44px targets,
  320/390/412px layouts and 200% text.
- Screenshots from synthetic data only.

By contributing, you confirm you have the right to submit the work under
AGPL-3.0-only and that third-party material is attributed in `NOTICE.md` and
`LICENSES/`.
