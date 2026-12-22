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

Current source build: **0.34.0** (schema v23; production web remains 0.33.1
until an approved cutover) — Workout Experience 3.0 with pause/resume and
native notifications, Settings 3.0, Plans 3.0 with weekly layouts, executable
copies, progression hierarchy, hybrid activities and analytics, plus existing
running, recovery, exercise library, backup/restore and the public
repository/security/CI baseline. Optional Support OpenHybrid links to the
verified https://ko-fi.com/openhybrid page only when selected.

## Near-term priorities

1. Physical Android device validation and accessibility improvements.
2. Complete privacy/legal review and explicit public Android release gates;
   keep public Android distribution paused until approved.
3. Maintenance of data compatibility, offline PWA behaviour, security
   hardening and the exercise catalogue.
4. Maintainer review of platform privacy/legal drafts before any store listing.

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
