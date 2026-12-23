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

Current release: **0.38.0** (Phase 3 Adaptive Planning & Workout Flexibility;
schema v23, Android `versionCode` 1656) — production web at
[openhybrid.app](https://openhybrid.app/) with the interactive public demo at
[openhybrid.app/demo](https://openhybrid.app/demo) and the signed
Garmin-enabled Android **0.38.0 — Adaptive Planning & Workout Flexibility**
GitHub [pre-release](https://github.com/openhybrid-app/OpenHybrid/releases/tag/v0.38.0).
Phase 3 adds adaptive scheduling and missed-session previews with Undo,
multiple maintained training environments per gym with completed-set stamping
and no GPS, ranked exercise substitutions with honest starting-load guidance,
fit-to-time adaptation with before/after previews and honest adapted-session
records, optional keep-useful-changes scopes, a deterministic offline quick
workout builder, and optional return-after-a-break guidance. Recommendations
are local deterministic heuristics — private, inspectable and not medical
advice or scientifically validated individual prescriptions. The default daily
logging flow, schema v23, local-first privacy and existing 0.37.1 data remain
preserved. The 0.37.1 release and earlier v0.37.0/v0.36.1/v0.36.0/v0.35.0/
v0.34.0 releases/assets remain preserved. Settings 4.0, Onboarding 2.0,
Workout Experience 3.0, Plans 3.0, native GPS/running, recovery, exercise
library and optional Support OpenHybrid remain. There is no Play Store listing
and no stable `v1.0.0` release.

## Near-term priorities

1. Post-release physical Android device validation (Pixel 8 Pro) and
   accessibility improvements.
2. Live Garmin/Health Connect validation, rollback readiness and issue triage
   for the 0.38.0 public beta. Keep Cloudflare Web Analytics disabled for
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
