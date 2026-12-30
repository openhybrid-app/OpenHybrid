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

## Final refinement pass (D)

- **Category navigation:** compact expandable picker on mobile (header shows the
  current category; 3×3 grid default at normal text; true 200% text enlarges
  labels to 25.28px and reflows via a container query to 2 columns at 390px /
  1 column at 320px without a viewport font cap) and persistent nine-category
  navigation on desktop (≥901px). Keyboard opening moves focus into the list;
  arrows / Home / End move between categories; Escape and selection restore
  focus to the picker; accessible names state the full category and current
  state, with 44px targets.
- **Charts:** phone plot height 178px; metric series are tab-style controls;
  legend and actions are separated from the plot; values table scrolls locally
  at a 560px minimum width instead of crushing the period column.
- **Range controls:** compact period row with date range and partial-week badge,
  Completed weeks secondary `<select>`, previous/next arrows; at ≤420px the
  date line spans the row and weeks + arrows share the next row without
  scrolling. Selected/anchored/completed-week exact dates persist across
  categories; opening the Progress hub passes `reportRange` so a 180-day,
  completed-week or historical window becomes the exact custom date range on
  the hub (verified by the remediation browser check).
- **Chart interactions:** period detail dialog contributing records now show
  real labels/values (`label/value` contract; unit test checks every area/chart
  point detail row); series switch, compare toggle, data-point selection and
  the all-values disclosure are covered by captures in the D gallery.
- **Report discovery:** `Reports ↓` focuses the first detailed-report link; each
  of the nine areas exposes its canonical reports and the Progress hub.
- **Strength controls:** readable full-row Exercise / Goal / Metric / Observed
  target controls, observed-rep best and actual vs estimated goal panels, and
  interactive muscle map/detail all remain reachable.
- **Legacy report cohesion:** canonical legacy screens now inherit Studio
  segmented tabs, teal accent mapping, flat cards and non-hover-lift surfaces;
  Week in Review uses a calendar icon and streak pips instead of emoji/blue
  boxes. They remain the canonical owners with unchanged calculations.
- **Verification:** all nine categories and their controls were exercised at
  320 and 1440 in Chromium and on Android WebView; the gallery includes every
  category, picker (including true 200% reflow), date control, chart
  interaction and detailed report. The R2/R3 permanent groups were added to
  `scripts/athlete-dashboard-0421-remediation-browser-check.mjs` (now 9 groups)
  and the Android WebView script checks the 200% picker in WebView too.

## Final independent-review corrections (R2/R3)

- **Missing-data semantics (R2):** every one of the nine Analytics categories
  now separates recorded zero (`0 kg` external volume when working sets were
  logged, `0%` adherence when planned sessions were due), no recorded sessions
  (explicit `No … recorded` headline / chart / comparison / empty panel),
  unknown duration (sessions/classes exist but no duration recorded — gap with
  `Duration unknown …`, never `0 min`) and missing observations (recovery days,
  weigh-ins, readings). The selected-point readout, values table, chart empty
  state, comparison and period-detail dialog all use the same model wording.
  Canonical period accounting was preserved; only its coverage wording now
  distinguishes unrated sessions from missing duration.
- **Picker accessibility (R3):** removed the `min(.79rem, 4.15vw)` viewport cap,
  which had prevented true 200% text enlargement. The picker now keeps the
  compact 3×3 layout at normal size, enlarges text genuinely at 200%, derives
  the 2-/1-column reflow from a container query (rem-based, so it responds to
  both text scaling and width), and keeps 44px targets, keyboard navigation
  and focus return. A 320px/200% strength support-grid overflow exposed while
  auditing the same pass was fixed by making the support grid rem-relative and
  allowing long labels to wrap.

## Remaining Analytics observations

Restored legacy owners remain their established canonical screens with legacy
density and some decorative emoji remaining in PR rows (for example trophy
markers that existing tests also assert). They are functionally complete,
token-driven and visually aligned with the New shell; a future dedicated
redesign could still re-author every legacy screen with the newer editorial
components. This is recorded as a visual-cohesion limitation, not a functional
gap.
