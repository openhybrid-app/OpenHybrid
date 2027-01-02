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

Current production release: **0.42.0** (**Athlete Dashboard** public beta; schema v24,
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
5. **0.43.0 — The Personal Athlete OS (owner-approved, in development):** consolidate personalisation/visual customisation, desktop/tablet optimisation, optional self-hosting and cross-device synchronisation, opt-in nutrition and food tracking, deterministic intelligent coaching, cross-feature integration/quality and deferred README/release preparation. The approved M0 research, architecture, interactive prototypes, 16-concept visual gallery and decisions D1–D19 are in [`docs/design/athlete-os-0.43.0/`](docs/design/athlete-os-0.43.0/README.md); implementation proceeds through the milestone gates there. The frozen 0.42.1 candidate (PR #48) remains untouched pending owner acceptance.

0.43.0 preserves the existing local-first, offline, privacy and feature-preservation rules, the New five-item navigation default (`Home | Train | History | Analytics | Plans`), the optional four-item mode and Classic behaviour. Optional capabilities remain opt-in; no central account/backend is introduced.

## Provisional future directions (not part of 0.42.0)

These directions are not delivered in 0.42.0; those marked 0.43.0 are owner-approved for the current development programme:

- 0.43.0 personalisation and visual customisation (approved, in development).
- 0.43.0 desktop/tablet optimisation (approved, in development).
- 0.43.0 optional self-hosting and cross-device synchronisation (approved, in development).
- 0.43.0 opt-in nutrition and food tracking (approved, in development; food-source legal/licensing approval before distribution).
- 0.43.0 deterministic explainable coaching (approved, in development; optional AI deferred).
- Season planning, long-term athletic goals, connected health data centre (provisional future directions, not current 0.43.0 commitments).
## Non-goals

- Central account system, central cloud backend, advertising, analytics SDK or telemetry. (Optional user-owned self-hosted sync is approved under 0.43.0 user-owned-server/privacy gates.)
- Watch app or initial iOS application.
- Unlicensed exercise media or copied competitor assets.
- Premature `v1.0.0` or stable-release claims before the acceptance gates and
  physical-device validation complete.

See [`PRODUCT.md`](PRODUCT.md), [`ARCHITECTURE.md`](ARCHITECTURE.md),
[`DESIGN_SYSTEM.md`](DESIGN_SYSTEM.md), [`HANDOFF.md`](HANDOFF.md),
[`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) and
[`ACCEPTANCE_CRITERIA.md`](ACCEPTANCE_CRITERIA.md).
