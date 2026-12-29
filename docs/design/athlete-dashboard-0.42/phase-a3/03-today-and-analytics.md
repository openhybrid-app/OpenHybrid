# Phase A.3 — R3/R4 Today and Analytics visual/interaction corrections

## R3 — Today

Implemented in `prototype/athlete-dashboard-0.42-a2/app.js`,
`a2-model.js` and `dashboard.css`:

- **Contextual compact hero illustration:** deterministic local vector artwork
  replaces the generic mountain/ridge scene with activity-specific illustrations:
  strength uses a barbell with plate stacks, plus running track, cycling bike,
  conditioning equipment, motorsport, and recovery moon/rest artwork. Every SVG
  has a descriptive accessible label; `art=off` or Overview removes it.
- **Compact actionable Training Brief:** reduced to title, concise summary,
  up to three reason/value facts, programme/next-session meta and quiet
  Programme/Resume/Reminder actions. Longer technical reasoning stays in the
  **Why this brief** sheet; technical provenance is collapsed under a
  `Technical provenance` disclosure inside that info sheet.
- **Readiness Today + 28-day baseline columns:** Sleep, HRV and resting heart
  rate each show today's value against the canonical personal 28-day baseline
  (e.g. Sleep 7h 48m vs 7h 51m; HRV 68 vs 66 ms; RHR 49 vs 49 bpm) with an
  explicit `TODAY / 28-DAY BASELINE` header. A compact freshness line shows
  updated/source/confidence (or stale/building/missing state) instead of long
  technical annotations.
- **Seven-day strip + personalised cards** preserved: completed/planned/missed/
  skipped/moved states stay distinct, missing RPE stays effort-unknown, metric
  cards follow the Personalise selection, and hide/restore never deletes data.
- **Preserved compositions:** Performance, Athletic (bold editorial + compact
  stats) and Overview (text-led, no art), plus artwork on/off; all selectable
  from Personalise and URL/workbench.
- **Visible-copy hygiene:** normal Today/History/Analytics copy no longer shows
  filenames (`*.js`), `EWMA`, `sRPE`, `e1RM`, `canonical`, `owner`, `schema` or
  `production`; those remain only in Why/info/technical disclosure where
  provenance is expected. A.3 browser checks assert this on visible `innerText`
  (closed disclosures excluded).

## R4 — Analytics

- **Compact hierarchy:** persistent nine-area selector, compact range title/date
  span, range chips + previous/next/latest, custom-date sheet, then one hero
  metric with its comparison/direction, then the interactive chart. Removed the
  duplicate intro controls/captions and duplicated summary block; area summary
  lives in the expandable methodology disclosure.
- **Hero metric + meaningful change:** each area's headline metric is prominent
  with its primary comparison. Signed TSB with a negative previous baseline
  shows absolute load-point change rather than a misleading percentage.
- **Chart/comparison overlay/readout:** solid current line, optional dashed
  previous-period line, legend (including "no data" when previous has none and
  gap counts), point selection by click/tap/drag/keyboard slider/buttons,
  readout with exact current and previous dates, current/previous values,
  absolute change and optional percentage, compare toggle, and a comparable
  current + previous + change table with methodology note.
- **Selectable supporting metrics:** supporting metric cards and in-chart metric
  buttons switch the active series and readout (for example Strength
  e1RM ↔ working volume ↔ working sets; Overview training time ↔ known load ↔
  sessions; Load ATL ↔ CTL ↔ TSB; Recovery sleep/HRV etc.).
- **Methodology & depth:** calculation, sources, aggregate, freshness, coverage,
  limitations and missing-data notes stay in an expandable
  `How this is calculated & data notes` disclosure; tables/details, extra
  charts, further period comparisons, muscle map table and drilldowns remain
  available below.
- **Phone first view:** CSS refinements compact hero/chart spacing and keep the
  chart plot 150px minimum on phones. Browser checks verify for **all nine
  areas at 390×844 and 412×915** that the selected metric hero starts and the
  full chart plot fits above the fixed bottom navigation, and that no area
  causes horizontal document overflow. Sport-mix labels wrap at 320px with no
  internal table overflow.
- **No overflow/reduced text:** 320/390/412/768/1440 widths and 200% text maps
  are checked with expanded disclosures; 44px interactive targets are asserted
  on mobile.
