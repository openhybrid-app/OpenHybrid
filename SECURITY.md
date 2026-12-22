# Security policy

## Supported versions

Only the `main` branch is supported. Older commits and pre-release candidates
are not maintained.

## Reporting a vulnerability

Please report suspected vulnerabilities privately through either:

- GitHub's private vulnerability reporting on the repository's
  **Security → Advisories → Report a vulnerability** page, or
- email to **security@openhybrid.app**.

Do **not** open a public GitHub issue for a suspected vulnerability, and do not
post exploit details, credentials, personal health data or precise location
data publicly. Reports are handled privately.

## Scope

In scope:

- web app (`js/`), service worker and precache behaviour
- `localStorage` / IndexedDB data handling
- Android WebView shell and its JavaScript bridges (`android/`)
- app-private state mirror, automatic backup and export/import
- JSON/CSV/FIT/OHB backup and restore handling
- external-link, mailto and support/funding link handling

openHybrid is local-first: there is no project account system, backend or cloud
sync, so there is no server authentication, RLS or account-deletion surface.

Out of scope:

- a compromised device or browser profile
- third-party map tile services
- denial of service against your own deployment
- issues requiring physical access to an unlocked device

## What to include

- affected version/commit and surface (PWA, Android or both)
- steps to reproduce with synthetic data
- impact
- suggested fix if available

Send only what is needed. Do not include training backups, health or location
records, credentials, API keys, tokens, logs containing personal data or device
identifiers. Replace sensitive values with synthetic examples.

## Response

This is a pre-release open-source project with no bug bounty and no guaranteed
response time or disclosure deadline. Reports are handled on a best-effort
basis. Valid reports will be acknowledged and fixed on `main` when practical;
allow reasonable time before public disclosure.

## Data safety

Never include another person's health, training or location data in a report.
Use synthetic values in screenshots and reproduction steps.
