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

Current release: **0.37.1** (schema v23, Android `versionCode 1655`, 0.37.0
hotfix) — production web at [openhybrid.app](https://openhybrid.app/) with the
interactive public demo at [openhybrid.app/demo](https://openhybrid.app/demo)
and the signed Garmin-enabled Android **0.37.1 — Personalisation & Workout
Views (0.37.0 hotfix)** GitHub
[pre-release](https://github.com/openhybrid-app/OpenHybrid/releases/tag/v0.37.1).
Phase 2 adds Strength, Hybrid, Running and Custom training experiences separate
from connected health, independent Health background controls, Standard /
Focus / Compact workout views over one live session, equipment-aware weight
suggestions (bars/plates, dumbbells, stacks, bands and independent sides),
direct numeric entry and completed-set corrections, and backup/restore
continuity. The 0.37.1 patch keeps routine-session header controls inside the
exercise card at narrow widths and 200% text. The 0.37.0 release and earlier
v0.36.1/v0.36.0/v0.35.0/v0.34.0 releases/assets remain preserved. Settings 4.0,
Onboarding 2.0, Workout Experience 3.0, Plans 3.0, native GPS/running, recovery,
exercise library and optional Support OpenHybrid remain. There is no Play Store
listing and no stable `v1.0.0` release.

## Near-term priorities

1. Post-release physical Android device validation (Pixel 8 Pro) and
   accessibility improvements.
2. Live Garmin/Health Connect validation, rollback readiness and issue triage
   for the 0.37.1 public beta. Keep Cloudflare Web Analytics disabled for
   `openhybrid.app` (owner disabled it; production `/` and `/demo` verified no
   beacon reference and strict CSP remains in place).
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
