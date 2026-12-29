# Phase A.2 — Analytics hub, nine areas, ranges and interactive charts

*All values are composed read-only from canonical 0.41.2 owners over synthetic
fixtures. The preview adds no parallel accounting engine, no storage writes and no
production runtime change.*

## 1. Shared range system

One resolver (`resolveAnalyticsRange` in `prototype/athlete-dashboard-0.42-a2/analytics-model.js`)
feeds every area, chart, total, insight, table and drilldown.

| Family | Options |
|---|---|
| Rolling | **7D, 30D, 3M (90d), 1Y (365d), All** (earliest recorded date → range end; no previous window) |
| Completed weeks | **4W, 8W, 12W, 26W, 52W** — exact 4/8/12/26/52 × 7-day windows ending on the last completed calendar week (Sunday 27 Dec 2026 in fixtures) |
| Custom | Inclusive local dates via canonical `validateCustomRange`; invalid/reversed refused with inline error, Cancel/Back writes nothing |
| Anchors | Previous, Next (disabled at latest), Latest; completed-week anchors shift by whole week blocks (28/56/84/182/364 days) |
| Partial labelling | Rolling/custom windows ending mid-week carry `Partial final week` chip + period-note; completed-week ranges are complete and not partial |
| Comparison | Equal-length immediately preceding window (`previousRange`), displayed with real dates + day count; All has none; no unequal comparisons |
| Shared coherence | Same `range`/`previous` used by all nine areas; chart bucket totals equal range totals (rounded to displayed precision) |

Partial boundary handling: muscle exposure sums only canonical workouts whose
dates fall inside the selected range (boundary weeks are clipped, verified against
the weekly owner for a full week and by excluding Monday chest when selecting
24–26 Dec). Plan consistency sums canonical plan-analytics weeks overlapping the
range; current/partial weeks and upcoming occurrences are labelled and upcoming
sessions are not counted as missed. Plan weeks overlapping a mid-week custom
boundary are disclosed as week-overlapping occurrences.

## 2. Nine working Analytics areas

| Area | Content and rules |
|---|---|
| **Overview** | Range totals (time, known load + coverage, sessions rated/unrated, external working-set volume/sets, active days, strength goals), equal previous comparisons, interactive time chart (known load/session count in readout/table), sport mix, goals details, disclosure. Unrated buckets never become zero load. |
| **Strength** | Lift selector; Epley **estimated 1RM** (1 decimal, from canonical raw session estimate; explicitly not a tested max) vs actual best working sets by reps; volume/sets/frequency; setup/convention bucket disclosure; actual rep goals vs estimated targets (e1RM never satisfies an actual goal); estimated-1RM record timeline; canonical trailing completed-block context; front/back **licensed muscle map** (official anatomy geometry) with heat derived only from logged working sets; direct (credit ≥1) vs indirect/assisting credits; selected-muscle contributing exercises with direct/assisting credit totals; accessible muscle selector + table + disclosure; e1RM and working-set-volume charts. |
| **Load** | **ATL** (7-day EWMA) and **CTL** (28-day EWMA) aligned overlay chart from canonical daily sRPE timeline + owner constants, **TSB = CTL − ATL** balance chart, range known-load coverage, load baseline evidence, recovery context (today, separate/non-causal), rolling 7-day tolerance context, session load contributions, timeline table, chart-vs-canonical owner verification. Range selection never resets accumulated load. |
| **F45 & Conditioning** | F45/functional classes vs other conditioning; duration, sessions/week, focus/subtype mix where recorded (never inferred from HR), session RPE mean over rated sessions, known-load coverage, HR avg/max only when supplied, measured zone minutes only when recorded (unavailable ≠ zero), provider training load separate; no fabricated sets/distance. |
| **Running** | Canonical dated run history only; run distance/duration/pace (distance-weighted), longest run, HR, **cadence** (canonical `storedRunCadence`, duration-weighted), efficiency (pace ÷ avg HR, descriptive), walks separate and excluded from every run metric/best effort; **recorded splits by run**, **best efforts from recorded splits**, runs table, **other supported sports discoverable** (functional conditioning, motorised, walking, endurance/indoor cycling) with own units/notes; explicit preservation note for shipped Running route maps/overlays/privacy (no fabricated GPS). |
| **Recovery** | Metric selector: sleep (hours+minutes), HRV, resting HR, soreness/mood. Period mean over days with readings, coverage/completeness, latest/current, canonical readiness snapshot, personal baseline (status/median/count), source + freshness, sleep consistency, aligned training/recovery buckets (descriptive, no causal claim), gaps for missing days, readiness signals table, disclosure. |
| **Body** | Bodyweight latest/7-day mean/range change/21-day least-squares trend/target; **measured-only** entered body fat and tape sites (waist/chest/arm/thigh), raw weigh-ins, gap chart with visible gap markers, no fat/muscle inference from weight/photos, no goal ETA/tissue prediction. |
| **Motorsport** | Motorised duration/sessions, recorded motorised distance (evidence only, **never human-powered distance/pace**), known-load/sRPE coverage, HR, measured zone minutes only when supplied, provider load separate; modality-separated physiology. |
| **Consistency** | Plan adherence = logged planned occurrences ÷ due eligible planned occurrences from canonical `buildPlanAnalytics`; **no fixed five-session denominator**; planned/due/logged/finished/missed/skipped/moved/upcoming distinct (moved ≠ missed); extra/unlinked sessions count as activity but not planned adherence; active days, blocks/deloads; current partial week labelled; honest no-plan state. |

## 3. Interactive accessible charts

Every chart (including honest empty-chart state) provides:

- **Interaction:** click/tap dot/x-button/plot, horizontal pointer drag (touch
  `pan-y` preserves vertical scrolling), keyboard slider (Home/End/Arrow keys) and
  keyboard point buttons (Left/Right/Home/End moves selection + focus), visible
  selected crosshair/dot.
- **Readout:** selected period label, primary value + series label/unit, secondary
  readout values (known load/sessions/top set/etc.), contextual detail lines; gaps
  display `— (gap, not zero)` rather than zero.
- **Axes/units/ticks/legend:** Y ticks from a nice-scale, Y axis label with unit,
  X period labels, legend distinguishes plotted series vs readout-only series,
  explicit unit/X/point count/gap count/overlay meta.
- **Gap semantics:** null buckets draw dashed vertical gap markers and gap
  legend; no zero fill. Verified on Body 1Y (8 gaps) and old Recovery range (7/7 gaps).
- **Comparison toggle:** shows/hides equal-previous comparison text; non-comparable
  cases labelled; does not fabricate a previous period.
- **All values + method disclosure:** `<details>` table with every point including
  gaps, chart method, and keyboard/drag hint; drilldown sheet lists selected-point
  meaning and contributing records (session rows open canonical activity sheets).
- **Back behaviour:** drilldown is URL/history backed; browser/Android Back closes
  it, restores scroll and focus to the trigger.
- **No disconnected charts:** chart totals reconcile with range metrics/tables
  (Overview bucket sum vs total minutes; Strength volume buckets vs lift total;
  Load last chart point vs canonical owner ATL/CTL; body/recovery gaps vs missing).

## 4. Disclosure

Each area exposes source owners, calculation, aggregate, freshness, coverage,
known limitations and missing/unavailable items. Muscle map and charts carry
their own calculation/limitations details. Missing/unknown values are never
counted as zero, and descriptive/estimated metrics are labelled as such.

## 5. Verification highlights (see tests + browser check)

- 19 analytics tests cover mixed week, RPE edit, duplicate/supplementary/
  reclassified data, all range families/anchors/custom/partial/previous,
  coherence, gaps, load owner equality across 7 ranges, strength/muscle owner
  equality + boundary clipping, goals actual vs e1RM, strength goldens, running,
  recovery, body, conditioning/motorsport, consistency, disabled modules.
- Browser check groups 9–14 cover all ranges, all nine areas, chart interactions,
  comparison toggle, all-values table and drilldown Back.
