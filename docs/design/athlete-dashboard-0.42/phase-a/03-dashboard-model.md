# Phase A — unified read-only Athlete Dashboard model

## 1. Purpose and boundary

The 0.42 dashboard is a **pure read model and presentation layer** over the single existing `appState` (schema v24). It owns no training data, no store, no calculation formula and no background work. The canonical accounting and domain owners from 0.41.2 remain the only calculation owners; the dashboard composes their outputs once and presents them in the approved mockup visual language.

```
one appState (schema v24, localStorage / IndexedDB slices / Android mirror)
        │
        ├─ canonical activity accounting ── daily rows + sessions + duplicates
        ├─ readiness / recovery evidence ── score, confidence, rows, baselines
        ├─ hybrid load / baseline gate ──── tolerance, dimensions, flags
        ├─ ranges / summary / balance ───── period totals + comparison
        ├─ strength / running / best efforts / records
        ├─ bodyweight / muscle exposure / plan decision
        │
        ▼
buildAthleteDashboard(state, { todayISO, tz, range, selectedWeekStart })   ← pure, read-only
        │
        ├─ Today  (hero decision, readiness, last 7 days, metrics, cards)
        ├─ Week   (History week: days, modality mix, session load, unified history)
        └─ Progress (range, chart series, goals, readiness, More drilldowns)
        │
        ▼
preview renderers (prototype/athlete-dashboard-0.42/app.js)
        │
        ▼ (post-review promotion only)
production Home / History / Progress in Studio 3.0 tokens and navigation registry
```

**Phase A.1 amendments (review corrections R1–R7):** the preview model now
also exposes `model.calendar` (`rolling7Completed`, `currentWeek`,
`previousWeek`), date-derived weekday labels on every day, `totals.loadDisplay`
and per-day `loadSummary` (unknown/partial/complete/empty coverage — canonical
accounting totals are unchanged), independent actual/estimated
`progress.strength.goals`, configurable `performance` indicators driving
`today.metrics` and dynamic `progress.chartMetrics`/`chartMetricOrder` (no
fixed bench/5K), `week.days[].plannedItems`/`outcome` separating recorded
sessions from planned/missed/moved/skipped/substituted states, and nine
expandable `progress.modules` built from canonical owners with disclosures and
previous-period comparisons. Full requirement mapping is in
[`10-correction-register.md`](10-correction-register.md); additive persistence
proposals are in [`11-remaining-limitations.md`](11-remaining-limitations.md).

**No production screen is replaced by this Phase A deliverable.** The implemented preview model and UI live under `prototype/athlete-dashboard-0.42/` (excluded from the staged web root/precache) and are exercised by `tests/athlete_dashboard_preview.test.js`.

## 2. Implemented preview model contract

`prototype/athlete-dashboard-0.42/dashboard-model.js` exports:

- `buildAthleteDashboard(state, options)` — pure, synchronous, side-effect-free. Options:
  - `todayISO` (`YYYY-MM-DD`, always injected by preview; default fallback `localDayKey(new Date())` only for generic callers),
  - `tz` (optional IANA timezone, e.g. `Australia/Sydney`),
  - `now` (optional `Date` used by Today card detail estimate),
  - `range` (`7d` / `30d` / `3m` / `1y` / `all` or `{ id:'custom', startISO, endISO }`; defaults to stored `settings.ui.progress.range` or `30d`),
  - `selectedWeekStart` (Monday/configured week start; default = week containing yesterday, so a Monday-morning dashboard opens the last completed week like the mockup),
  - `selectedDate` (optional day highlight).
- `buildActivityDetail(state, sessionId, options)` — on-demand canonical session + `buildActivityContributionModel` + provenance for the activity sheet.
- Formatting/date helpers (`formatDurationMinutes`, `formatPace`, `formatDistanceKm`, `longWeekRange`) and re-exports for the preview only.

### Returned model (view-model)

| Field | Contents |
| --- | --- |
| `meta` | `todayISO`, `tz`, read-only/local-only flags, `cardLayout` (visible ordered `HOME_CARDS` ids) |
| `athlete` | name/greeting, goal, level, program name, week number/total weeks, phase label, display units |
| `today` | `dateISO`, `dateLabel`, `weekday`, `greeting`; `decision` (state/tone/eyebrow/title/subtitle/meta/guidance/primary/secondary/preview/program/week/duration); `card` (raw Today card), `details`, `effectiveDay`; `readiness` (hasScore, score, rawScore, status, tone, confidence, inputCount, limiting, baseline states, updatedText, sentence, summaryLine, changes, rows, signals, trend, dataAvailability, recommendation, evidence, snapshot, brief — sleep rows formatted `Xh Ym`); `briefing`; `last7` (rolling completed days, `range.semantics`, date-derived weekdays, per-day `loadSummary`); `metrics` (configured performance indicators, each with `kind`, `value`, `valueText`, `unit`, `sub`, sparkline values, goal/provenance notes, `chartId`); `performance` (config/catalog/options); flattened optional card data; `hybridLoad` |
| `week` | `startISO`, `endISO`, `kind` (`current/previous/historical-calendar-week`), `isCurrentWeek`, `isPreviousWeek`, `containsToday`, `currentWeekStart`, `calendarPreviousWeekStart`, previous/next starts, `days[7]` (date-derived weekday/day labels, canonical `sessions`, separate `plannedItems` with derived `status`, `outcome`, `hasRecorded`, `hasPendingPlanned`, `loadSummary`, category maps), `sessions`, `totals`, `metrics` (with `loadDisplay`), `summary`, `balance`, `duplicates`, `selectedDate`, `title` |
| `progress` | `range`, `rangeLabel`, `periodNote`, `isPartial`, `previousRange`, `previousRangeLabel`, `summary`/`previousSummary` (with `loadDisplay`/coverage), `comparisons` (unknown/partial-aware load comparison), `totals`, `balance`, `endurance`, `buckets` (with per-bucket `loadSummary`, rating counts, cycling/conditioning/active-day series), dynamic `chartMetrics` + `chartMetricOrder` + `defaultChartMetric` (always `load` plus charts for configured indicators; no fixed `bench`/`fiveK`), `strength { goals (actual + estimated), records, recentEvents, liftDetails }`, `running { ...endurance, paceSecPerKm, bestEfforts, totalSessionsAllTime }`, `cycling`, `conditioning`, `motorsport`, `muscle`, `bodyweight`, `modules[9]` (expandable analytical modules with metrics/comparisons/details/partial notes/disclosure), `provenance` |
| `accounting` | canonical `sessions`, `duplicates`, `excluded`, `daily` snapshot returned by the single accounting pass |
| `hybridLoad` | canonical 7/28/90 summary, dimensions, windows, series, duplicates/excluded |
| `dataQuality` | schema, local/read-only flags, duplicate/excluded counts/details, missing wearable/bodyweight/baseline flags, load baseline evidence, update date, honesty notes |
| `calendar` | `todayISO`, `weekStartDay`, `rolling7Completed` (today−7…today−1, completed days), `currentWeek`, `previousWeek` — explicit semantics distinct from rolling Progress ranges |
| `performance` | Normalized preview indicator config, catalog with availability, lift/goal options, Today indicator models |

Every number keeps its canonical unit until a renderer formats it: **kg** for weight/volume/e1RM, **km** for human distance, **seconds** for duration/pace internals, **sRPE points** for session load, provider units for Garmin training load/TE/VO₂max, minutes for conditioning/HR-zone exposure, **credits** for heuristic muscle exposure.

### Canonical owner calls (no competing formulas)

| Dashboard concern | Owner used | What the dashboard does (and does not do) |
| --- | --- | --- |
| One physical session / daily modality totals | `buildActivityAccounting` (`accounting.js`) with shared `indexSlotsByDate` | Calls once per model build; filters/sums canonical daily rows and canonical session views for windows. Does **not** re-read `weeks`/`manualActivities` to construct sessions or recalculate load. |
| Activity transparency | `buildActivityContributionModel` on demand | Shows exact contribution, included/excluded, missing evidence, confidence, data origin, limitations. |
| Today decision | `resolveEffectiveDay` (`coaching/effective-day.js`) → `buildTodayCardModel` + `buildHomeTodayDetails` | Displays the existing day state/title/primary intent and facts; no second recommendation engine. |
| Readiness / recovery | `buildReadinessSnapshot` (`analytics/readiness.js`) + `buildRecoveryBrief` (`recovery-overview-model.js`) | Displays score, status, confidence, limiting signal, rows, baselines, trend, missing/stale state. No score recomputation. |
| Load context | `buildHybridTrainingLoad`, `buildLoadBaselineEvidence` | Displays tolerance/dimensions/baseline gate and duplicate count; no new load formula or composite score. |
| Range & comparison | `resolveRange`, `previousRange`, `planOverviewBuckets` (`ranges.js`, `progress-overview.js`) | Same 7D/30D/3M/1Y/All/custom vocabulary; equal-length previous window; buckets reused for chart x-axis. |
| Range summary | `buildRangeSummary` (`range-summary.js`) + canonical daily row sums | Strength volume/sets/run/walk totals from the owner; category minutes/load/sessions from canonical daily rows. Session counts use canonical session list so F45/manual/motorised are not omitted. |
| Strength series / goals | `buildExerciseDetailModel` (Bench), `buildRecordIndex` (records/goals) | Chart points, latest top set, PR events and goal comparison come from owners. No Epley reimplementation. |
| Running / 5 km | `collectRunningHistory`, `buildBestEfforts`, `bestEffortForRun`, `formatEffortTime`, `buildEnduranceModel` | Chart/best effort uses recorded splits, lap-aligned interpolation and walks exclusion. No VDOT/race fabrication. |
| Balance | `buildBalanceModel` | One basis (sRPE when both sides rated, otherwise minutes); walking/motorised excluded. |
| Bodyweight | `buildBodyweightModel` | Latest, 7-day average, 21-day least-squares rate, corridor/status, target, range points. Values stay canonical; no body-fat/ETA estimation. |
| Muscle exposure | `buildMuscleLoadModel` (`analytics/muscle-load.js` → `analytics/volume-guide.js`) | Last completed week's weighted set credits, priorities, status, recovery elapsed days. No HR-derived muscle volume. |
| Activity detail | `buildActivityDetail` + `buildActivityContributionModel` | Exact contribution metrics/missing evidence/limitations only. |
| Configurable indicators | `exercise-detail`/`exercise-history`, `pr-index`, `endurance`/running history, canonical accounting sessions/daily rows, `bodyweight`, readiness, `recomputeLoadMetrics`, `accounting` | Indicator builders read canonical owner outputs only; charts and cards use the same normalized indicator config; unavailable values stay empty; no fixed bench/5K calculation path. |
| Strength goals | `pr-index` (`buildRecordIndex`), `workflow/exercise-history` (`exercisePerformanceHistory`), `analytics/comparability` active setup | Numeric `prGoals` remains estimated-1RM targets; actual rep goals check observed working sets (weight/reps) and never use e1RM to satisfy a rep goal. |
| Analytical modules | `range-summary`, `exercise-detail`, `muscle-load`, `endurance`, `best-efforts`, accounting sessions, `recovery-detail`, `load_models`+`formatFormTSB`, `hybrid-load`, `body-metrics`/`bodyweight`/`measurements`, `plan-analytics`, `metrics-load.streakView` | Modules compose canonical owner outputs with equal-length comparisons via `period-comparison`; no model re-implements Epley, EWMA, best-effort interpolation or plan adherence. |
| Load coverage | canonical accounting sessions/daily rows | Read totals remain canonical; presentation helper labels unknown/partial/complete coverage and never displays unrated load as measured zero. |

**Read-model sums are allowed only over canonical output rows** (e.g. totaling `daily[row].categories[category].minutes`, counting canonical sessions, distinct dates). No dashboard code calculates sRPE, e1RM, readiness weights, pace, bodyweight rate, muscle credits, best-effort interpolation or duplicate resolution.

## 3. Data quality, provenance and missingness

- **Provenance vocabulary:** measured/device estimate (Garmin/FIT physiology/distance/duration), user-entered (manual activity/session RPE/wellness/weigh-in), app-logged (native strength/run), derived estimate (readiness, e1RM, VDOT/race estimates, provider TE/load/VO₂max). Activity sheet and provenance sheet expose source/origin/confidence/completeness; charts expose method notes.
- **Missing is missing:** `durationSec = 0` with `eligibility.duration = false` when unknown; `rpe = null` means effort unknown, **load 0 and no rated-session credit**, never zero effort; unavailable heart-rate zones are `null`/unavailable, never zero; motorised distance is `recordedDistanceM` only with `distanceM = null`; missing bodyweight/health rows are null/empty, not zero; no score when baseline/wearable evidence is insufficient.
- **Stale/future/conflicting inputs:** readiness/recovery owners exclude stale (>2 days except wellness today/sleep 2 days) and future readings; Health Connect/Garmin conflicts are named, never averaged; load baseline gate rules are displayed; future weigh-ins excluded from bodyweight model.
- **Duplicate/accounting transparency:** ambiguous same-day manual/imported pairs are flagged (`duplicates`), never auto-merged; explicit links reconciled once; dangling links keep the manual record; duplicate recording identity keeps richer row; excluded/undated legacy records counted in `dataQuality` and contribution detail.
- **No fabricated conclusions:** copy explicitly labels e1RM/readiness/HR/TE as estimates/heuristics, avoids diagnoses/ETA/tissue change, and keeps motorised/conditioning/walking separate. Every chart has a textual data table/method disclosure and `role="img"` summary in the preview.

## 4. Personalisation without a new store

- **Home card layout:** reuses `settings.ui.home { order, hidden, previewDensity? }` through the real `js/ui/customize.js` functions (`normalizeUi`, `orderedCards`, `isCardVisible`, `moveCard`, `setCardVisible`, `resetSurface`). `weekStrip` stays pinned first. Today decision + Readiness are protected and not part of the hideable catalogue. The preview's Personalise sheet toggles/reorders the actual `HOME_CARDS` ids; `model.meta.cardLayout` reflects visible order. Hiding a card never deletes data or blocks a deep link.
- **Appearance:** reuses `settings.studio3` appearance model (`js/theme/tokens.studio3.js`) — 12 accents + custom HEX, light/dark/AMOLED black, neutral/tinted surfaces. The preview calls `applyStudio3Tokens`; no palette duplication.
- **No schema migration:** dashboard reads existing schema v24 fields only. Phase A.1 preview reads optional synthetic `settings.dashboardPerformance` and `state.strengthGoals` only inside the prototype fixtures; future production persistence for indicator preferences and actual/estimated goals is proposed separately in [`11-remaining-limitations.md`](11-remaining-limitations.md) §2 and requires settings/schema registry, migration, backup, merge/restore and round-trip tests; none is added or activated in Phase A.1.
- **Device-local:** preview uses in-memory state only and never writes localStorage; no network/analytics/remote fonts/images. Production layout values remain device-local presentation preferences.

## 5. Performance model

- One `buildActivityAccounting` pass shares `indexSlotsByDate` with readiness/baseline and range summaries; dates are injected (`todayISO`, `tz`) for deterministic results.
- The preview caches the model per `(scenario, range, selectedWeekStart, settings.ui)` key and rebuilds only when those change; screen switches, sheet opens, day selection and chart metric switches do not recompute (all three progress series are built once).
- Node verification after Phase A.1: the 26-week experienced fixture builds in roughly **80–120 ms**; the 730-day/553-session long-history fixture builds in roughly **240–270 ms** and passes a bounded `< 3000 ms` regression test with no state mutation (`tests/athlete_dashboard_preview.test.js`).
- Production promotion should additionally profile on low-end Android and split optional below-fold widgets lazily if needed; the read-model is pure so it is cacheable by the existing state revision/signature pattern.

## 6. Optional future sync boundary (not implemented)

Consistent with the existing architecture boundary: no central OpenHybrid service, no account or cloud dependency. Any future sync must be optional/self-hosted, exchange append-only immutable session identities/explicit settings with deterministic user-visible conflict resolution (never last-writer-wins on training records), keep credentials outside backups, exclude sync secrets from export/import, reconcile duplicates by source recording identity (not date), and report partial failures honestly. **No sync code, schema field or network call is added in Phase A.**

## 7. Delivery milestones and current gate

| Milestone | Scope | Status after Phase A |
| --- | --- | --- |
| **M1** Architecture + shared dashboard components | Read-only model, tokens, charts, panel/hero/readiness/strip/sheet components, state fixtures, tests | **Preview implemented and verified** (not wired into production) |
| **M2** Today dashboard | Home hero decision, mountain artwork, readiness, last 7 days, metric strip, below-fold cards | **Preview implemented; production replacement awaits review** |
| **M3** Week calendar + unified History | Week navigation/day sheet/modality mix/session load/unified history drilldowns | **Preview implemented; production History untouched** |
| **M4** Progress + interactive analytics | Metric/range switches, custom range, equal-length comparison, goals, More drilldowns, chart data tables | **Preview implemented; production Progress untouched** |
| **M5** Sport-specific dashboards | Surfacing all sport categories (strength, running, conditioning/F45, cycling, walking, swimming, motorsport, etc.) | Drilldowns cover existing categories; production sport screens remain owners; deeper M5 views deferred |
| **M6** Recovery & athlete insights | Full readiness/recovery/load/training intelligence drilldowns | Preview sheets expose existing owners; production Recovery screen remains owner |
| **M7** Personalisation/configurable layouts | Studio 3 appearance + existing `settings.ui.home` toggles/reorder | Preview reuses real appearance/customise functions; production promotion/possibly new layout ids deferred |
| **M8** Comprehensive verification & release readiness | Real-browser production checks, Android/live provider gates, owner review | Phase A preview checks only; production/Android/Garmin live gates not run/claimed |

**Stopping rule after Phase A.1:** the review corrections R1–R8 are implemented and evidenced in the isolated preview (see [`10-correction-register.md`](10-correction-register.md)); independent visual, architectural and persistence-contract review is required before any Phase B production screen replacement, additive schema/settings change, route declaration, version bump or deployment.