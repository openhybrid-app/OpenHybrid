# Analytics restoration report

## 0.42.0 problem

The 0.42.0 renderer answered every mapped legacy context with a summary area
inside its own nine-area renderer (`ANALYTICS_CONTEXT_AREAS`). Explicit requests
for weekly/monthly/year reviews, volume/gym performance, exercise/muscle/set
effort detail, running metrics/projections, recovery/load metrics, bodyweight,
measures/photos and fasting therefore displayed a generic category instead of
the canonical owner screen. Its range rail placed all 11 controls in one
horizontal scroller, mixing rolling, completed-week and custom semantics.

## 0.42.1 architecture

- `renderDashboardAnalytics(context)` owns **only** the top-level New Analytics
  hub (`context` missing/`hub`, and no legacy-hub request).
- All explicit report/detail contexts return `false` and set
  `#view-analytics[data-dsh-next="legacy"]`; the preserved classic DOM renders
  the complete canonical owner screen inside the New shell. No Classic switch,
  no destination-registry duplication, no second calculation engine.
- New Analytics offers direct report links per area plus **All Progress bands &
  reports**, which opens the original Progress hub (bands, Compare periods,
  Share, Customize, photo import/export) through a legacy-hub flag on the
  existing `hub` destination (no new route ID).
- The original top-level `hub` route still opens New Analytics when selected
  normally (tab click or Back from details). Back labels use **Analytics** in
  New mode.
- Existing deep links, aliases and module gates continue to resolve through
  `js/navigation/destinations.js`.

## Range system

| Control | IDs | Semantics |
| --- | --- | --- |
| Primary rolling presets | `7d`, `30d`, `3m`, `6m`, `1y` | Fixed-length rolling windows: 7, 30, 90, **180**, 365 days; support previous/next/latest anchors; previous period is immediately preceding equal-length window |
| Primary all time | `all` | Earliest recorded date through today; no equal-length previous period |
| Primary custom | `custom` | Inclusive validated local dates (existing dialog) |
| Secondary **Completed weeks** | `4w`, `8w`, `12w`, `26w`, `52w` | Existing Monday/Sunday-start completed calendar-week windows ending before current week; unchanged definitions |

The primary row displays `1W 1M 3M 6M 1Y All Custom`; completed weeks live only
in the clearly labelled secondary `<select>`. The selected range persists across
categories; exact represented dates remain visible in the range title/readout;
no primary control horizontally scrolls. Existing 7D/30D/3M/1Y/completed-week
calculation definitions were not changed; only the labels displayed for the
rolling presets were clarified to `1W`/`1M` while IDs stayed stable.

## Canonical detail owners now reachable inside New

| Domain | Owner sections reachable without Classic |
| --- | --- |
| Progress hub | All bands, Compare periods, Share progress, Customize Progress, photo export/import |
| Reviews | Weekly Review (Week), Monthly Report (Month), Annual Review (Year) including share and week navigator |
| Strength | Full Strength report, Records/all lifts, Volume (This week/Trends), Gym performance, exercise detail, Muscle Load/Muscle detail, Set Effort, muscle map/contributions |
| Running | Full Running report, Running Metric detail (pace/speed/HR zones/cadence/elevation), Run Performance, Projections/VDOT/cross-reference; maps/laps/splits in History |
| Recovery/load | Full Recovery & Load (readiness, stats, ATL/CTL/TSB, load focus/stress balance), all recovery metrics, recovery metric detail, recovery trends/performance, training load detail |
| Body | Bodyweight history/edit/goal, Measurements & progress photos |
| Other | Fasting analytics, Hybrid Score compatibility, Conditioning/Motorsport via hub/History |

## Remaining Analytics observations

Restored legacy owners use their established Studio-era styles and occasionally
legacy emoji/copy inside the Week/Reviews module; they are functionally complete
and token-driven, but a future dedicated pass could homogenise every legacy
report to the newer New Analytics editorial rhythm. This is recorded as a
remaining visual limitation, not a functional gap.
