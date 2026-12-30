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

Current release: **0.42.0** (**Athlete Dashboard** public beta; schema v24,
Android `versionCode` 1665) — production web at
[openhybrid.app](https://openhybrid.app/) with the interactive public demo at
[openhybrid.app/demo](https://openhybrid.app/demo) and the signed Garmin-enabled
Android **OpenHybrid 0.42.0 — Athlete Dashboard** GitHub
[pre-release](https://github.com/openhybrid-app/OpenHybrid/releases/tag/v0.42.0).
0.42.0 delivers the production Athlete Dashboard: personalised Today with
Training Brief, Why and readiness; seven-day activity strip; configurable
indicators/cards; five-item navigation with History and four-tab alternative;
nine-area Analytics with ranges/custom dates/comparisons/drilldowns/readable
charts/muscle map; actual vs estimated strength goals; Personalise/portable
goals-layout transfer; fresh-install New default and existing-install Classic
with dismissible reversible introduction; strict fail-closed strength-goal
validation; and preserved 0.41.2 canonical training integrity, 0.41.1 Smarter
Workout Logging & Interactive Maps, 0.41.0 Advanced Programming and Studio 3.0
features, on unchanged schema v24. Physical Pixel 8 Pro acceptance, live
Garmin/Health Connect validation and privacy/terms review remain separate
post-release owner gates; there is no Play Store listing and no stable
`v1.0.0` release.

## Near-term priorities

1. Post-release physical Android device validation (Pixel 8 Pro) for the 0.42.0
   Athlete Dashboard, navigation/History/Back, active-workout resume and
   notification return, accessibility, launcher-icon switching and Studio 3.0
   appearance, then issue triage.
2. Live Garmin/Health Connect validation, rollback readiness and issue triage
   for the current 0.42.0 public beta. Keep Cloudflare Web Analytics disabled
   for `openhybrid.app` (production `/` and `/demo` verified no beacon
   reference and strict CSP remains in place).
3. Maintenance of schema-v24 data compatibility, offline PWA behaviour,
   security hardening and the exercise catalogue.
4. Complete privacy/legal review before any store listing; keep Play Store
   publication paused and retain AAB releases privately.
5. Await owner feedback before commencing 0.42.1.

## Provisional future directions (not implemented in 0.42.0)

These are provisional roadmap directions only, not current commitments or
delivered features:

- 0.42.1 personalised visual experience refinement.
- Season planning and long-term athletic goals.
- Connected health data centre.
- Nutrition and body composition.
- Optional self-hosting and cross-device synchronisation.
- Explainable personalised coaching.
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
