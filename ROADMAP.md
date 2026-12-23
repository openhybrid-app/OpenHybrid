# openHybrid — roadmap and priorities

*Public orientation. [`docs/IMPROVEMENT_ROADMAP.md`](docs/IMPROVEMENT_ROADMAP.md)
owns the current delivery table, capability matrix and settled choices; this
page is an entrypoint, not a second tracker.*

## Active direction

OpenHybrid is an experience-first, strength-first local fitness application:
make the complete plan → workout → saved record → progress cycle reliable,
private and pleasant to use. Studio is the approved visual language; do not
start a redesign, new analytics family or broader feature expansion without
reviewed maintainer scope. Running expansion is limited to maintaining the
existing native GPS run recording, FIT import/detail and regression checks.

Current release: **0.36.1** (schema v23, Android `versionCode 1653`, 0.36.0
hotfix) — production web at [openhybrid.app](https://openhybrid.app/) with the
interactive public demo at [openhybrid.app/demo](https://openhybrid.app/demo)
and the signed Garmin-enabled Android **0.36.1 Reliability & Interactive Demo**
GitHub [pre-release](https://github.com/openhybrid-app/OpenHybrid/releases/tag/v0.36.1).
Phase 1 adds the isolated interactive demo, production edge CSP/security
headers and `/demo` routing, Android cold-launch inset reliability, dependency
audit remediation (`npm audit` 0), APK-only public release packaging, and the
production `/demo` service-worker offline-shell hotfix. Settings 4.0,
Onboarding 2.0, Workout Experience 3.0, Plans 3.0, native GPS/running, recovery,
exercise library, backup/restore and optional Support OpenHybrid remain. The
initial v0.36.0 and earlier v0.35.0/v0.34.0 releases are preserved. There is no
Play Store listing and no stable `v1.0.0` release.

## Near-term priorities

1. Post-release physical Android device validation (Pixel 8 Pro) and
   accessibility improvements.
2. Live Garmin/Health Connect validation, rollback readiness and issue triage
   for the 0.36.1 public beta. Add owner Cloudflare Web Analytics auto-injection
   disablement for `openhybrid.app` (CSP already blocks the beacon).
3. Maintenance of data compatibility, offline PWA behaviour, security
   hardening and the exercise catalogue.
4. Complete privacy/legal review before any store listing; keep Play Store
   publication paused and retain AAB releases privately.

## Non-goals

- Account system, backend, cloud sync, advertising, analytics SDK or telemetry.
- Watch app or initial iOS application.
- Unlicensed exercise media or copied competitor assets.
- Premature `v1.0.0` or stable-release claims before the acceptance gates and
  physical-device validation complete.

See [`PRODUCT.md`](PRODUCT.md), [`ARCHITECTURE.md`](ARCHITECTURE.md),
[`DESIGN_SYSTEM.md`](DESIGN_SYSTEM.md), [`HANDOFF.md`](HANDOFF.md),
[`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) and
[`ACCEPTANCE_CRITERIA.md`](ACCEPTANCE_CRITERIA.md).
