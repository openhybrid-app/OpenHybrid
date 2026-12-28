# Phase A — approved dashboard ↔ production functionality mapping

## Reference used

- **Primary visual reference:** the owner-supplied `OpenHybrid-Athlete-Dashboard.html` mockup (Today / Week / Progress).
- The live URL `https://openhybrid-studio-42-mx.blackbatch2.chatgpt.site` returned **HTTP 401 / ChatGPT sign-in required** to this environment. The owner-supplied HTML file is the same approved design and is preserved for review at [`../reference/owner-mockup.html`](../reference/owner-mockup.html) with only the synthetic first name/avatar initial and “Sample data” label sanitised. It is outside the runtime and precache.
- Supplementary local research: [`../CONCEPTS.md`](../CONCEPTS.md), [`../ARCHITECTURE.md`](../ARCHITECTURE.md), [`../VISUAL-DIRECTION.md`](../VISUAL-DIRECTION.md), and the three isolated concepts under `../concepts/`.

The mockup defines the visual language and glanceable hierarchy using simplified synthetic data; production behaviour keeps the complete existing feature set.

## 1. Today → Home (primary tab)

| Mockup block / behaviour | Existing production owner / behaviour | Preview implementation (`prototype/athlete-dashboard-0.42/`) | Production destination / action preserved |
| --- | --- | --- | --- |
| Header brand/logo, horizontal desktop nav, mobile bottom nav | `index.html` shell, `js/app.js`, `js/navigation/destinations.js`: **4** primary tabs Home/Train/Progress/Plans; History overlay; Settings via Home gear | Header uses the mockup layout with production’s four tabs; preview `A · Today / B · Week / C · Progress` switch is the design-review surface only | Home/Train/Progress/Plans tab routing, History overlay route, Settings gear unchanged |
| “Good morning, Avery” + date eyebrow | `.hm-greeting` + dateline in `js/home.js`; `dateLabel` | `model.today.greeting` (synthetic “Avery”) + long date | Same greeting semantics and calendar date |
| Mountain hero, pill, headline, facts, single CTA | `buildTodayCardModel` + `buildHomeTodayDetails` + `resolveEffectiveDay` + `resolveDayDisposition`; Home compact card/Train full card; one primary action | Deterministic owner-mockup layered mountain/forest SVG (same ridge/tree geometry, theme-token palette), pill, decision title, `6 exercises · ~60 min`, single CTA; CTA opens read-only Train surface notice | Production CTA remains `start-today-workout` / resume / review / choose plan; no auto-log or second recommendation |
| Readiness panel: 60-tick ring, score, status, Why link, three signal rows with sparklines, plain-language sentence | `buildReadinessSnapshot` + `buildRecoveryBrief` + `recovery-overview-model.js` + `readiness-scoring.js` + `health-sources.js` | Ring + real score/status/confidence; rows Sleep/HRV/Resting HR from `brief.rows`; missing → `—` + “No recent reading”; Why sheet shows scale, all signals, changes, gaps, method and non-diagnosis note | Why → existing Recovery (`progress/recovery` / `recovery-score` alias); check-in stays on Recovery screen |
| “Last 7 days” 7 day cards + “View week →” | Home week strip (`buildHomeWeekStrip` / `week-panel.js`) covers current calendar week; History overlay has exact rows/calendar | “Last 7 days” = 7 completed calendar days ending yesterday (preview today Mon 28 Dec → 21–27 Dec) from canonical accounting; cards show dominant modality icon/colour, title, minutes, selected state; click opens Day sheet | “View week →” opens History (`history/activities`) / preview Week; selecting a day never mutates |
| Three metric cards: Rated load, Bench press, 5 km time; each clickable with sparkline | `buildHomePerformanceMetrics`, `hybrid-load.js`, `exercise-detail.js`, `best-efforts.js`, `metrics/bodyweight.js` | `today.metrics` = canonical last-7-day sRPE load (1455 pts, 4 of 6 rated), Bench latest top set (105 kg × 5, Goal 130 kg e1RM) with e1RM sparkline, 5 km best recorded effort (29:10) with weekly sparkline; cards navigate to Progress with metric selected | Production Home `strengthWeek`/metric preference (`settings.studio3.home.metrics`) + Progress Strength/Running destinations remain |
| Header avatar / personalisation hint | Home Customize + Settings gear; Appearance & Personalisation (`settings.studio3`, `settings.ui`) | Avatar opens Personalise sheet: Studio 3 theme (dark/light/black), surface neutral/tinted, 12 accents + custom HEX, Home card show/hide/reorder backed by the real `settings.ui.home` functions (`moveCard`, `setCardVisible`, `resetSurface`). Preview writes memory only. | Production Settings → Appearance & Personalisation / Customise Home unchanged; no new preference store |
| (not in mockup) deeper Home functionality | Recovery details, coaching/intelligence, recent activity, recent PRs, muscle map/volume guide, endurance, balance, bodyweight | Added **below the fold** as flat panels in mockup style, in canonical `HOME_CARDS` order (minus fixed core), each with a drill-down sheet. Hidden/reordered with existing `settings.ui.home`. | All existing Home modules and deep links preserved; no wall-of-cards default above fold |
| (not in mockup) Daily briefing | Today card reasons / coaching + readiness evidence | “Open daily briefing” from Training intelligence card + briefing sheet with readiness/load/consistency/recovery reasons, provenance, missing-data note | Existing effective-day decision remains the only recommendation |

## 2. Week → History (exact-record overlay / preview “B · Week”)

| Mockup block / behaviour | Existing production owner / behaviour | Preview implementation | Preserved destination / contract |
| --- | --- | --- | --- |
| “Your training week”, date range, prev/next week (added subtly) | History overlay header + filters/list/calendar (`js/activities.js`, `activities/model.js`, `calendar.js`); date-strict from persisted local dates | Week nav buttons + current-week jump; default last completed Mon–Sun week; selected day/bars; day sheet | History overlay remains route `history/activities` with all list/calendar/search/filter functions |
| Training time panel: 7 bars with values + day labels, total time link | Calendar-week `buildIndex`/activity rows; aggregated minutes | Bars from canonical daily accounting; height relative to week max; colours by dominant modality; click opens Day sheet; total opens mix sheet | Existing Progress/History records remain source |
| Training mix panel: stacked modality bar + rows (Strength/Conditioning/Running/Walking/Motorsport) | Canonical daily categories `strength`, `running`, `walking`, `conditioning`, `endurance`, `motorised`, `mindBody`, `other` | Stacked bar + labelled rows with minutes; includes all categories when present; excludes/handles missing honestly; `6 sessions` opens Week review | Same canonical category definitions, units never mixed |
| Session load panel: total pts, rated count, 7 rows with modality icon/title/date/duration/load or Unrated, chevron | `buildHybridTrainingLoad` / `buildBalanceModel` / canonical sessions; History rows show provenance/source | Total rated load, rated count; chronological session rows + rest/planned rows; Unrated for missing RPE; click opens canonical activity contribution sheet; “How it adds up ↗” opens load explanation with per-session `min × RPE` | History detail owns edit/delete+Undo/repeat/share/rename; preview is read-only |
| (not in mockup) unified record list | History list: type chips, specific type, source, search, date/activation, pagination, calendar, detail variants | Added below-fold **Unified history** panel: modality filter chips, search this week, exact canonical rows, source + subtype + distance/load, Day/Activity sheets; single-session/no-duplicate note; duplicate warnings surfaced | All History destinations (`history/activities`, `history/day`, `history/detail`, `history/edit`) and mutations preserved |
| Day/activity modal | `renderManualActivityDetailHTML`, `session-recap.js`, `activity-detail.js`, contribution transparency | Activity sheet shows facts, canonical contribution metrics, missing evidence, limitations, provenance/confidence, completeness and read-only note; Day sheet lists planned/logged sessions | Exact production detail/edit/share/delete flows stay shipped |

## 3. Progress → Analytics (Progress tab)

| Mockup block / behaviour | Existing production owner / behaviour | Preview implementation | Preserved destination / contract |
| --- | --- | --- | --- |
| “Your progress”, date range, A/B/C switch | Progress header (`view-progress-hub.js`) with range chips + custom range + equal-length comparison (`ranges.js`) | Preview date range uses 7D/30D/3M/1Y/All + Custom dialog validated by `validateCustomRange`; previous period shown in footer; metric switch | Existing 9-band hub, 24 real screens and range persistence unchanged |
| Main chart panel: metric switch (Rated load / Bench / 5 km), big value, change text, area/line chart with grid, value ticks, date labels, All values link | `buildProgressOverview`, `buildExerciseDetailModel`, `buildRunningMetricDetail`, `best-efforts.js`, `buildBalanceModel` | Three real metric series: canonical sRPE load per Progress bucket (`planOverviewBuckets`); Bench e1RM/sets via `buildExerciseDetailModel`; fastest 5 km per bucket from recorded run splits; equal-length previous comparison; accessible data table + role=img label + method note; header `More` summary + drill-downs | Production Progress Strength, Exercises, Running, Recovery/load, Reviews destinations remain the depth homes |
| Strength goals panel (3 bars with current/target) | `state.prGoals` map of target e1RM + `buildRecordIndex` comparable rows | Bench, Squat, Overhead Press target e1RM bars from `prGoals` and `recordIndex.rows`; labels explicit “est. 1RM targets (kg)”; click opens Lift sheet with best date, source and recent record events | Goals editor stays in Profile / Strength Records sheet (`progress/strength_pr`) |
| Readiness panel | Same `buildRecoveryBrief` / `buildReadinessSnapshot` owner | Same component as Today; Why sheet with full signals/baselines/gaps | Existing Recovery screen/metrics/trends preserved |
| “Last 7 days” strip | Home week strip / canonical day totals | Reuses Today strip (same data/selection) | “View week →” History overlay |
| (not in mockup) complete analytics access | Existing Progress bands + drilldowns (Pulse, Readiness, Exercises, Muscles, Body, Reviews, Balance, Endurance, Fasting) | Added **“More from your training”** panel: range summary cells (sessions/time/volume/sets/active days) + rows for Running & conditioning, Motorsport, Muscle exposure, Bodyweight & goal, Recovery & load, Training balance, Records & data quality; each opens a sheet with owner values, units, missing data and method; Links to Progress destinations remain | Every existing Progress screen/destination remains reachable; preview does not duplicate production screens |

## 4. Existing production function → 0.42 location (complete)

| Existing function | Where it lives in the 0.42 experience | Preview evidence |
| --- | --- | --- |
| Today decision / plan context / EffectiveDay | Home hero + daily briefing; CTA continues to Train | Hero + briefing + Train sheet |
| Home week strip / day inspection | Home “Last 7 days” + Week/History day sheet | Today strip + Week day sheet |
| Readiness + recovery baselines + check-in | Readiness panel + Why sheet; recovery details module; Production Recovery screen retains check-in | Ring, signals, Why sheet, Recovery details card |
| Strength performance/records/goals/muscle volume | Home metrics/recent PRs/muscle cards; Progress main chart + goals + More sheets; Progress Strength/Records/Volume destinations | Bench card, Strength goals, Lift sheet, Records & data quality sheet |
| Running/endurance/conditioning/motorsport | Progress 5 km metric + Running & conditioning/Motorsport rows; Home endurance card | 5 km chart, running sheet, motorsport sheet |
| Bodyweight / measurements / photos | Home/Progress bodyweight cards + sheet; existing Progress Body/Measures destinations | Bodyweight sheet + Trends |
| Training load (sRPE, resistance vs cardio, tolerances) | Progress load chart + load sheet; Home load metric; Recovery/load sheet | Load sheet, Progress chart, More → Recovery & load |
| Balance (strength vs endurance) | Home balance card; Progress balance row/sheet; existing Balance band | Balance card/sheet |
| History exact record/list/calendar/search/edit/delete/repeat/share | Week screen Unified history + Day/Activity sheets; shipped History overlay owns mutations | Week history filters/search, day/activity sheets |
| Train logger, quick starts, GPS, manual logs, conditioning timer, FIT/Garmin import | Preserved Train tab and CTA target | Train preserved sheet links to shipped flows |
| Plans library/editor/calendar/analytics/routines | Preserved Plans tab | Plans preserved sheet |
| Recovery screen/check-in/metrics/trends | Readiness drilldowns + Production Recovery screens | Why/readiness/more recovery sheets |
| Settings/Appearance/Connected services/Data & backup/About | Preserved Settings gear + Appearance integration | Personalise sheet uses real Studio 3 tokens/customize functions; Settings notice |
| Garmin Connect / Health Connect | Merged health reader for signals; recording contribution sources; Settings connections pages unchanged | Signals source labels, activity detail provenance, missing/conflict honesty |
| Fasting, reviews, projections, fasting stats, plan analytics | Existing destinations retained without duplicating on dashboard cards | Navigation preservation table (07) lists every destination |

## 5. Intentional differences from the mockup and their reasons

1. **Four bottom tabs instead of five.** AGENTS.md/DESIGN_SYSTEM.md require Home, Train, Progress, Plans; History is an exact-record overlay and Analytics is the Progress tab. The mockup header/bottom-nav visual treatment is preserved.
2. **Real data values and labels.** Score 82 instead of 84, actual 5 km best 29:10, actual goals/rows, real dates (today 28 Dec 2026 synthetic fixture; last completed week 21–27 Dec 2026). No demo slider mutating RPE in a fake week; preview is read-only and contribution details link to shipped edit flows.
3. **Honest provenance/missing text.** Small provenance lines, Unrated labels, “Baseline” ring state, missing reading dashes and method notes are added without changing the panel rhythm.
4. **Accessibility additions.** Visible avatar on mobile for the Personalise sheet, 44px controls, headings/labels, data-table disclosures and `role="img"` chart labels; no colour-only status.
5. **Expansion below the fold / in sheets.** The mockup’s three screens remain the first viewport; complete existing functionality is reached through the metrics, More panel, cards and sheets rather than crowding the default glance.
6. **Read-only preview.** No edits/deletes/logging occur in the preview; production routes and data stores are untouched until independent review approves promotion.

## 6. Promotion boundary

The preview code is under `prototype/athlete-dashboard-0.42/` and docs under `docs/design/athlete-dashboard-0.42/`; neither is imported by `js/`, referenced by `index.html`/`sw.js`, or included in the staged production allowlist/precache. Promotion to production Home/History/Progress requires review approval and must follow the M1–M8 milestones with production route declarations, settings registrations, tests and release verification; this task stops at the review gate.
