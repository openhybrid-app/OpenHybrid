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
- `scenario=experienced|partial|empty|stale|planning|unrated` — synthetic data states
- `theme=dark|light|black` — Studio 3 appearance modes
- `accent=teal|blue|violet|sunset|crimson|forest|rose|amber|ice|indigo|lime|mono|custom` + `custom=%23rrggbb`
- `range=7d|30d|3m|1y|all` — Progress range
- `text=200` — 200% root text stress mode
- `metric=<chart-metric-id>` — initial Progress metric (e.g. `load`, `lift:barbell_bench_press`, `running`, or a configured lift/goal/indicator chart ID)
- `week=YYYY-MM-DD` — selected week start (anchor date)
- `embed=1` — hide the design-review workbench bar for clean captures

The in-page workbench bar repeats screen/scenario/theme/accent/range/text controls when not embedded.

## What works (Phase A.1)

- **Today**: hero primary decision + layered mountain artwork; compact readiness (sleep in hours+minutes `7h 48m`, mobile panel ~223px at 390px); explicitly **Last 7 completed days** strip; configurable performance indicator cards driven by `settings.dashboardPerformance.indicators` (default fixture: Rated load with coverage, Bench Press lift, Running distance; no fixed bench/5K slot) with add/replace/hide/reorder/remove/restore controls; below-fold optional modules (Training intelligence, Recovery details, Recent activity, Recent personal records, Muscle exposure, Running & conditioning, Training balance, Bodyweight & goal, Muscle volume) in canonical `settings.ui.home` order; prominent header **History** button.
- **Week (History)**: previous/current/historical calendar-week semantics; date-derived weekday labels; previous/next/this week; Training time bars; Training mix; Session load with unknown/partial rated coverage (never `0 pts` for unrated); planned vs recorded rows preserved separately (morning walk does not hide planned Upper A; missed/moved/skipped/substituted states); Unified history filter chips + search; day/activity/week-review/load/mix sheets.
- **Progress**: dynamic chart metric switch driven by configured indicators + Rated load (no fixed bench/5K); range switch 7D/30D/3M/1Y/All + validated custom range; equal-length previous-window comparisons; load coverage and unknown-load gaps; Strength goals with independent actual rep-specific and estimated-1RM goals (rep goals achieved only by observed working sets); Readiness; Last 7 completed days; More sheets; nine expandable analytical modules (strength/rep-specific progression, muscle exposure/working sets, running/best efforts, conditioning/F45, recovery/physiological trends, ATL/CTL/TSB/load coverage, bodyweight/body composition, motorsport/enduro, consistency/adherence) with current/previous comparisons, partial-period notes and full calculation/source/freshness/coverage/limitations/missing disclosures.
- **Drilldowns**: readiness/why, daily briefing, activity canonical contribution, day detail (recorded + planned), load arithmetic with unrated coverage, training mix, week review, all values, actual/estimated lift goal sheet, running & conditioning, motorsport, muscle exposure, bodyweight & goal, recovery & load, training balance, records & data quality.
- **Personalisation**: avatar → Appearance & layout sheet: theme/surface/accent + custom HEX (reusing Studio 3 tokens), Home card show/hide/reorder/restore (reusing real `settings.ui.home` functions) and performance indicator controls (order/replace via lift or goal selector/hide/remove/add/restore). All preview changes are in memory; nothing is persisted and localStorage stays empty.
- **Read-only**: no logging/editing/deleting; production actions are described in preserved-surface sheets. Zero external network requests.

## Files

- `index.html` — preview shell + review workbench
- `dashboard.css` — mockup-aligned Studio token styles + responsive/a11y rules
- `dashboard-model.js` — pure read-only view model over canonical owners (`buildAthleteDashboard`, `buildActivityDetail`)
- `fixtures.js` — deterministic synthetic states (`experienced / partial / empty / stale / planning / unrated`) and long-history benchmark fixture
- `app.js` — renderer, dialogs, interactions, appearance/customize/indicator wiring
- `serve.mjs` — zero-dependency local server

## Verification

```bash
node --test tests/athlete_dashboard_preview.test.js tests/athlete_dashboard_corrections.test.js
node scripts/athlete-dashboard-042-browser-check.mjs
node scripts/athlete-dashboard-042-capture.mjs
npm run verify
```

Visual evidence gallery: [`../../docs/design/athlete-dashboard-0.42/previews/index.html`](../../docs/design/athlete-dashboard-0.42/previews/index.html).
See [`../../docs/design/athlete-dashboard-0.42/phase-a/`](../../docs/design/athlete-dashboard-0.42/phase-a/) for the correction register (R1–R8), remaining limitations, production sequence, audit/mapping/model/metric/integration/interaction docs and verification record.
