# Athlete Dashboard 0.42 — synthetic data and isolation

All three concepts read `concepts/concept-data.js`, a deterministic fictional
athlete ("Avery Synthetic") and mixed training week:

- Monday upper strength 60 min RPE 8 = 480 sRPE
- Tuesday F45 45 min RPE 8 = 360 sRPE (conditioning, zero running)
- Wednesday recovery walk 30 min, unrated
- Thursday lower strength 55 min RPE 8 = 440 sRPE
- Friday run 35 min RPE 5 = 175 sRPE
- Saturday enduro 90 min, unrated, motorised separately
- Sunday rest

No real athlete data, credentials, GPS routes, photos, device serials or health
records are included. Values are consistent with the 0.41.2 golden mixed-week
test.

Isolation:

- Files live under `docs/design/athlete-dashboard-0.42/`, `prototype/athlete-dashboard-0.42/`, `tests/athlete_dashboard_*.test.js` and `scripts/athlete-dashboard-042-*.mjs`.
- No file is imported by `js/` or referenced by `index.html`, `sw.js` or the
  staged production allowlist.
- Concepts load only local CSS (`css/tokens.css`, `concept.css`) and local data;
  no network request, remote font, analytics or CDN.
- Design concepts are excluded from `npm run precache:gen` output by the existing
  docs exclusion and module-graph boundary.


## Phase A.1 implementation-preview fixtures

`prototype/athlete-dashboard-0.42/fixtures.js` generates deterministic synthetic
states at runtime (no persisted real-athlete JSON):

- **experienced** — 26 weeks of mixed training, the golden 21–27 Dec 2026 mixed
  week (6 sessions, 4 rated / 2 unrated, 1,455 sRPE, 315 min: Upper A 60 min
  RPE 8 = 480, F45 45 min RPE 8 = 360 conditioning, recovery walk 30 min
  unrated, Lower A 55 min RPE 8 = 440, easy run 35 min RPE 5 = 175 with 1 km
  splits, Enduro 90 min unrated motorised with recorded distance/HR zones/
  provider load), a synthetic indoor-cycling session in an earlier week
  (45 min, 18 km, RPE 6), Garmin-style daily signals, wellness check-ins,
  noisy 120-day bodyweight log, planned Upper A on today (28 Dec 2026), and
  preview-only goal descriptors:
  - `Bench press 120 kg × 5` (actual rep goal; observed 105 kg × 5, not
    achieved despite 122.5 kg estimated 1RM)
  - `Squat 140 kg × 5` (actual rep goal; observed set achieves it)
  - `Bench press 140 kg estimated 1RM` (estimated goal)
  plus the legacy numeric `prGoals` (`Bench Press 130`, `Back Squat 170`,
  `Overhead Press 70`) preserved as estimated-1RM targets.
- **partial** — 3 weeks of history, no wearable/wellness/weigh-ins, unrated
  last-week F45 (3 rated / 3 unrated, 1,095 sRPE), missing bodyweight and
  recovery metrics.
- **stale** — experienced training with recovery readings older than the
  freshness window; readiness has no score.
- **empty** — no plan, no sessions, no measurements, no goals/signals.
- **planning** — experienced state plus a 30-minute unrated “Morning walk”
  recorded on today alongside the still-planned Upper A session (mixed
  planned/recorded day regression).
- **unrated** — experienced base with all last-week RPE/RIR removed, so the
  last-7 completed-day load is wholly unknown (`Unknown`, 0 of 6 rated) rather
  than zero; historical weeks remain rated so Progress shows partial coverage.

Preview-only fields `state.strengthGoals` and
`state.settings.dashboardPerformance` exist only in these synthetic states and
are documented as future additive persistence proposals in
`phase-a/11-remaining-limitations.md`; they are not production schema fields.
