# Athlete Dashboard 0.42 — Phase A.2 isolated preview

Read-only, synthetic-data-only interactive preview for Phase A.2 of the OpenHybrid
Athlete Dashboard design. **Nothing in this folder ships in the runtime, staged web
root, service worker or Android bundle.** Production files, schema v24, version,
signing and release assets are untouched.

## Run locally

```bash
node prototype/athlete-dashboard-0.42-a2/serve.mjs
# open http://127.0.0.1:8080/prototype/athlete-dashboard-0.42-a2/
# add ?embed=1 to hide the design-review workbench
```

No install or build is needed. The preview imports Studio 3 tokens and canonical
read-only 0.41.2 owners from the repository root. It never calls the network,
never writes localStorage/IndexedDB/state and never starts a workout.

## What is in the preview

- **Navigation proposals:** five items (`Home / Train / History / Analytics / Plans`)
  and four tabs (`Home / Train / Analytics / Plans`, with Analytics as the Progress label and internal Progress IDs/deep links preserved) with a prominent History action
  and Settings gear. Internal `Progress`/History IDs and `?screen=progress|week`
  preview aliases remain valid.
- **Today:** Performance / Athletic / Overview styles, toggleable activity artwork,
  deterministic local Training Brief + Why sheet, programme target/next session,
  active resume, reduced-training mode, readiness provenance/last sync, rolling
  completed-day strip with planned/missed/recorded/completed/rest states,
  configurable indicators and optional cards (in-memory only).
- **History:** planned vs recorded day resolution, week navigation, search/filter,
  canonical session load/coverage, day/activity contribution sheets, mixed
  planned/recorded day. Day selection, scroll and focus restore across Back.
- **Analytics:** nine working areas — Overview, Strength (front/back licensed
  muscle map with direct/indirect credits + contributing exercises + accessible
  table), Load (ATL/CTL overlays, TSB balance, coverage/baseline), F45 & Conditioning,
  Running (splits, best efforts, HR, cadence, efficiency, maps preserved in shipped
  owner, other sports discoverable), Recovery, Body (measured-only), Motorsport,
  Consistency (plan occurrences, no fixed five-session denominator).
- **Ranges:** 7D / 30D / 3M / 1Y / All, 4 / 8 / 12 / 26 / 52 completed weeks,
  custom inclusive dates, previous/next/latest anchors, partial labelling,
  equal-length previous comparisons.
- **Interactive accessible charts:** pointer/touch click, drag and keyboard
  slider/point-button controls; axes/ticks/legend/unit; selected readout;
  comparison toggle; visible gaps (never zero-filled); All values table and
  method disclosure; drilldown sheet with Back restoring scroll/focus.
- **States:** experienced, partial, empty, stale, planning, unrated, active,
  reduced, disabled modules, no plan, rest and missed.
- **Appearance:** Studio dark / Light / AMOLED black, 12 accents + custom HEX,
  320/390/412/768/1440 widths, 200% text, 44px targets, safe-area mobile nav.

## Reference availability — blocked

The Phase A.2 reference archive `OpenHybrid-042-Reference.zip` was not present in
uploads or filesystem search, and the live preview URL returns HTTP 401. **A.2
visual parity against the new reference is unverified.** The preview follows the
written A.2 requirements and the approved Studio language; it does not claim
pixel parity to the unavailable reference. See
`docs/design/athlete-dashboard-0.42/phase-a2/02-reference-and-visual-evidence.md`.

## Verification

```bash
node scripts/athlete-dashboard-042-a2-baseline.mjs --check
node --test tests/athlete_dashboard_a2_analytics.test.js tests/athlete_dashboard_a2_model.test.js tests/athlete_dashboard_a2_baseline.test.js
node scripts/athlete-dashboard-042-a2-browser-check.mjs
node scripts/athlete-dashboard-042-a2-capture.mjs
```

Docs, P0 baseline, feature-parity matrix, P2–P5 traceability, persistence proposal,
verification record and Phase B plan live under
`docs/design/athlete-dashboard-0.42/phase-a2/`; visual gallery at
`docs/design/athlete-dashboard-0.42/phase-a2/previews/index.html`.
