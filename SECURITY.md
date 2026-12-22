# Security policy

## Supported versions

Only the `main` branch is supported. Older commits are not maintained.

## Reporting a vulnerability

Please use GitHub's private vulnerability reporting on the repository's
**Security → Advisories → Report a vulnerability** page. Do not open a public
issue containing exploit details, credentials, personal health data or precise
location data. Never include personal health information, credentials or
location data in a public issue. Security reports are handled privately.

## Scope

In scope:

- web app (`js/`), service worker and precache behaviour
- `localStorage` / IndexedDB data handling
- Android WebView shell and its JavaScript bridges (`android/`)
- app-private state mirror, automatic backup and export/import
- JSON/CSV/FIT/OHB backup and restore handling

openHybrid is local-first: there is no project account system, backend or cloud
sync, so there is no server authentication, RLS or account-deletion surface.

Out of scope:

- a compromised device or browser profile
- third-party map tile services
- denial of service against your own deployment
- issues requiring physical access to an unlocked device

## What to include

- affected version/commit
- steps to reproduce
- impact
- suggested fix if available
- whether the issue affects the PWA, Android app, or both

## Response

This is a pre-release open-source project with no bug bounty. Reports are handled
on a best-effort basis. Valid reports will be acknowledged and fixed on `main`;
allow reasonable time before public disclosure.

## Data safety

Never include another person's health, training or location data in a report.
Use synthetic values in screenshots and reproduction steps.
