# Athlete Dashboard 0.42 — isolated implementation preview

Phase A visual/architectural preview of the owner-approved Today / Week / Progress dashboard, built over the real canonical 0.41.2 owners and Studio 3.0 tokens. **This folder is not imported by the shipped app, `index.html` or `sw.js`, and is excluded from the staged PWA/APK web root.**

## Launch

From the repository root:

```bash
node prototype/athlete-dashboard-0.42/serve.mjs
# open http://127.0.0.1:8080/prototype/athlete-dashboard-0.42/
```

`PORT=8090` changes the port. Any static server rooted at the repository works.

## URL parameters

- `screen=today|week|progress` — review screen (Today = Home, Week = History, Progress = Analytics)
- `scenario=experienced|partial|empty|stale` — synthetic data states
- `theme=dark|light|black` — Studio 3 appearance modes
- `accent=teal|blue|violet|sunset|crimson|forest|rose|amber|ice|indigo|lime|mono|custom` + `custom=%23rrggbb`
- `range=7d|30d|3m|1y|all` — Progress range
- `text=200` — 200% root text stress mode
- `metric=load|bench|fiveK` — initial Progress metric
- `week=YYYY-MM-DD` — selected week start (Monday)
- `embed=1` — hide the design-review workbench bar for clean captures

The in-page workbench bar repeats screen/scenario/theme/accent/range/text controls when not embedded.

## What works

- **Today**: hero primary decision + layered mountain artwork; readiness ring/signals; Last 7 days strip; Rated load / Bench press / 5 km metric cards; below-fold optional modules (Training intelligence, Recovery details, Recent activity, Recent personal records, Muscle exposure, Running & conditioning, Training balance, Bodyweight & goal, Muscle volume) in canonical `settings.ui.home` order.
- **Week (History)**: previous/next/this week; Training time bars; Training mix stacked bar/rows; Session load list with rated points/Unrated/rest; Unified history filter chips + search; day/activity/week-review/load/mix sheets.
- **Progress**: metric switch (Rated load / Bench / 5 km), range switch 7D/30D/3M/1Y/All + Custom date dialog validated by the shipped `validateCustomRange`; chart with data table/method; Strength goals from `prGoals` + records; Readiness; Last 7 days; “More from your training” range summary + dimension rows with deep sheets.
- **Drilldowns**: readiness/why, daily briefing, activity canonical contribution, day detail, load arithmetic, training mix, week review, all values, lift goal, running & conditioning, motorsport, muscle exposure, bodyweight & goal, recovery & load, training balance, records & data quality.
- **Personalisation**: avatar → Appearance & layout sheet: theme/surface/accent + custom HEX (reusing Studio 3 tokens) and Home card show/hide/reorder/restore (reusing real `settings.ui.home` functions). All preview changes are in memory; nothing is persisted.
- **Read-only**: no logging/editing/deleting; production actions are described in preserved-surface sheets.

## Files

- `index.html` — preview shell + review workbench
- `dashboard.css` — mockup-aligned Studio token styles + responsive/a11y rules
- `dashboard-model.js` — pure read-only view model over canonical owners (`buildAthleteDashboard`, `buildActivityDetail`)
- `fixtures.js` — deterministic synthetic states (experienced / partial / empty / stale) and long-history benchmark fixture
- `app.js` — renderer, dialogs, interactions, appearance/customize wiring
- `serve.mjs` — zero-dependency local server

## Verification

```bash
node --test tests/athlete_dashboard_preview.test.js
node scripts/athlete-dashboard-042-capture.mjs
```

See [`../../docs/design/athlete-dashboard-0.42/phase-a/`](../../docs/design/athlete-dashboard-0.42/phase-a/) for the audit, mapping, model/metric/integration/interaction docs, visual comparisons and verification record.
