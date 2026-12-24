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

Current release: **0.39.0** (Daily Coaching Correctness & Studio 2.0; schema
v23, Android `versionCode` 1659) — production web at
[openhybrid.app](https://openhybrid.app/) with the interactive public demo at
[openhybrid.app/demo](https://openhybrid.app/demo) and the signed
Garmin-enabled Android **0.39.0 — Daily Coaching Correctness & Studio 2.0**
GitHub [pre-release](https://github.com/openhybrid-app/OpenHybrid/releases/tag/v0.39.0).
Phase 4B makes one read-only effective-day resolver and shared daily decision
drive Home, Today, coaching, reminders, Train/cockpit and Weekly Review, so
deload weeks, rest days, skipped or moved sessions, retained overrides and
adapted/return workouts stay honest without push/PR contradictions. Studio 2.0
adds one semantic token and inline-SVG design system with phone/tablet/desktop
responsive navigation, Settings category rail, History/Library master-detail,
a clearer active-workout cockpit and ≥44px accessible controls across Light
and Studio dark. Schema v23, local-first privacy and existing 0.38.0 data
remain preserved, alongside Phase 3 adaptive planning and Phase 2
personalisation. The 0.38.0, 0.37.1, 0.37.0 and earlier public releases/assets
remain preserved. There is no Play Store listing and no stable `v1.0.0`
release.

## Near-term priorities

1. Post-release physical Android device validation (Pixel 8 Pro) and
   accessibility improvements.
2. Live Garmin/Health Connect validation, rollback readiness and issue triage
   for the 0.39.0 public beta. Keep Cloudflare Web Analytics disabled for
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
