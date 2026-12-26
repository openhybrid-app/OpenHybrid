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

Current release: **0.41.0** (Advanced Programming & Progression; schema v24,
Android `versionCode` 1662) — production web at
[openhybrid.app](https://openhybrid.app/) with the interactive public demo at
[openhybrid.app/demo](https://openhybrid.app/demo) and the signed Garmin-enabled
Android **0.41.0 — Advanced Programming & Progression** GitHub
[pre-release](https://github.com/openhybrid-app/OpenHybrid/releases/tag/v0.41.0).
0.41.0 completes the author → execute → next-target → explain/override loop:
Studio 3.0 canonical structured set plans and set-plan builder, per-set
targets/rest/tempo/effort/notes and structured segments, percentage/training-max
and relative loads, dated append-only training-max manager, unified
deterministic progression/deload rules with equipment rounding and honest
guards, occurrence-keyed sessions and immutable snapshots, transparent Why
explanations and session-scoped overrides, explicit reduced-training context
markers, truthful one-set-equivalent/segment-once accounting and primary-
segment PR/e1RM, progression history, additive CSV columns and schema v24
migration/backup/import/merge. Studio 3.0 appearance/local-first privacy and
existing 0.40.0/earlier data remain preserved. Physical Pixel 8 Pro acceptance
and live Garmin/Health Connect validation remain separate post-release manual
gates; there is no Play Store listing and no stable `v1.0.0` release.

## Near-term priorities

1. Post-release physical Android device validation (Pixel 8 Pro) for Studio
   3.0 appearance, launcher-icon switching, active-workout continuity and
   accessibility, then issue triage.
2. Live Garmin/Health Connect validation, rollback readiness and issue triage
   for the current 0.41.0 public beta. Keep Cloudflare Web Analytics disabled for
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
