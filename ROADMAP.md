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

Current release: **0.35.0** (schema v23) — production web at
[openhybrid.app](https://openhybrid.app/) and the signed Garmin-enabled Android
**0.35.0 Public Beta** GitHub [pre-release](https://github.com/openhybrid-app/OpenHybrid/releases/tag/v0.35.0) (`versionCode 1651`). Settings 4.0
(redesigned searchable Settings, dedicated Profile editor, direct numeric/time
entry, improved equipment and connected services, simplified backup/restore)
joins Onboarding 2.0, complete backup restoration continuity, Workout
Experience 3.0, Plans 3.0, native GPS/running, recovery, exercise library and
backup/restore. Optional Support OpenHybrid links to the verified
https://ko-fi.com/openhybrid page only when selected. There is no Play Store
listing and no stable `v1.0.0` release.

## Near-term priorities

1. Post-release physical Android device validation (Pixel 8 Pro) and
   accessibility improvements.
2. Live Garmin/Health Connect validation, rollback readiness and issue triage
   for the 0.35.0 public beta.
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
