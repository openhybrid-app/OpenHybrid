# Phase A — audit of existing OpenHybrid functionality

*Baseline audited: verified 0.41.2 branch head `915f62d0` (schema v24, 140 declared destinations, 552 action intents). Source-only audit; no production file was modified.*

## 1. Shell, navigation and ownership

- **Four primary destinations** live in `nav.bottom-nav`: Home (`home`), Train (`workout` → `train/landing`), Progress (`analytics` → `progress/hub`) and Plans (`program` → `plans/home`). Mobile uses a fixed bottom bar with safe-area padding and 44px targets; desktop widens it to a rail/sidebar. Settings is reached by the Home gear (`open-settings`), not a fifth tab.
- **History is not a tab.** `#activitiesScreen` is a full-screen overlay route (`history/activities`) pushed with `pushNavigation`; it remembers its origin, filters, search, scroll and focus, supports desktop master-detail (≥1120px), and returns to the surface that opened it. Child routes: `history/day` (sheet), `history/detail`, `history/edit`.
- **Destination registry** `js/navigation/destinations.js` declares **140 destinations** (4 tabs, 5 faces, 74 screens, 57 sheets; 125 live, 4 aliases, 11 orphans; 115 ungated + recovery 9, running 9, fasting 2, health 5) and **552 action intents**. Every shipped `data-action` must be declared there.
- **Back/focus contracts** live in `js/navigation/history.js`: `pushNavigation`, `goBack`, `captureReturn` (scroll + focus identity + open `<details>`), `popstate` forward/back callbacks, plus Android hardware Back handling in `js/app.js`. Opening a detail must restore the exact list position/filter/tab.
- **One state owner** `appState` in `js/state.js` (schema v24, localStorage source, IndexedDB slices for archived weeks/activity recordings/streams/routes/photos, Android atomic mirror). No backend, account, telemetry or cloud dependency.

## 2. Home

Owner: `index.html#view-home`, `js/home.js`, `js/home/dashboard-model.js`, `js/home/home-model.js`, `js/home/view-home.js`, `js/home/today-card.js`, `js/home/week-strip.js`, `js/home/week-panel.js`, `js/home/hybrid-dashboard.js`, `js/ui/customize.js`.

- **Header**: wordmark, Customize (Home), Settings gear; greeting + calendar-day dateline.
- **Safety/live flags**: collapsible high-risk overtraining alert with acknowledgement (`ack-overtraining`); active fast pill (`open-fasting-detail`); rest-timer resume pill (`start-today-workout`).
- **Protected readiness** (`#homeReadiness`, not hideable): supplied by `buildReadinessSnapshot` + `buildRecoveryBrief`; states are supported score / limited signal / baseline building / no score; actions open Recovery (`progress/recovery`) or wellness check-in. Recovery module gates visibility.
- **Today card** (`#homeTodayCard`, compact `homeTodayCardHTML`): one decision from `buildTodayCardModel` + `resolveEffectiveDay` + `resolveDayDisposition`. States: `ready`, `in_progress`, `unresolved`, `completed`, `rest`, `no_plan`. Primary action is one button (start/resume/choose/review/plan); contextual overflow menu holds “Choose another workout” / “Move day”. Facts list exercises/sets/duration or completed summary; separate-activity link for imported/activity-only days.
- **Weekly overview** (`#homeWeekStrip`): seven interactive calendar cells from `buildHomeWeekStrip`/schedule owners, statuses done/finished/logged/upcoming/missed/rescheduled/rest, inline non-today detail with Move/Open Train/View activity. Pinned first in optional order.
- **Personalised modules** (`orderedCards('home')`, excluding pinned weekStrip): `insight` (training intelligence / fallback coaching note), `recovery` (check-in shortcut), `strengthWeek` (selected performance metrics: volume, duration, sessions, conditioning, 8-week sparklines, pace-matched comparison), `recentActivity`, `recentPRs`, `muscleMap`, `enduranceWeek`, `hybridBalance`, `bodyweight`, `volumeGuide`. First-run athlete sees recovery + insight only; first-run separate card + backup nudge exist.
- **States**: first run, empty history, rest day, no plan, in-progress, unresolved earlier session, completed day, separate run/walk/imported activity, offline notice, partial/weak readiness, missing health signals.
- **Personalisation**: `settings.ui.home { order, hidden, previewDensity? }` with `HOME_PINNED_CARD = 'weekStrip'`; `settings.studio3.home { readinessMode, metrics[≤4] }`; module/preset switches (`experience-presets.js`) only change presentation/module visibility. No training data is edited by layout changes.

## 3. Train and activity recording

Owners: `js/train/train-landing.js`, `view-train-landing.js`, `js/workout.js`, `js/app.js`, `js/gps-tracker.js`, `js/run-logger.js`, `js/activities/manual-activity-sheet.js`, `js/activities/conditioning-timer.js`, `js/fit/fit-engine.js`, `js/activities/garmin-ingest.js`, `js/portability/import-fit.js`, `js/exercises/view-library*.js`.

- **Train landing**: today card (full prescription via `todayCardHTML`), preparation/targets disclosure (recovery, setup, targets, effort/rest, substitutions), quick starts **Run / Walk / Fast / Conditioning** (module-gated), Choose another workout, Start empty workout, Build a workout, Schedule & missed sessions, Gym & equipment, Return after a break, saved routines, Repeat a previous workout, week rail (four prior weeks), Log an activity (Run/Walk/Fast/Conditioning), Exercise library row, Recent activity.
- **Exercise library**: 5,718 entries (163 reviewed core + 5,555 imported; 185 reviewed instruction sets); search/scopes/filters/anatomy, custom exercises, favourite; detail tabs Overview/Performance/Technique; no movement media dependency.
- **Active workout cockpit** (`#view-workout`, `js/workout.js`): day selector, start/resume, pause/resume, sticky active header (working volume, sets, session clock, Fit to time, Finish), rest dock with ±15s/skip/rate set, exercise rail, per-exercise card (previous values, next suggestion/target rationale, per-set weight/reps/time/distance/RIR-RPE, warm-up/drop/AMAP/unilateral/superset/drop/rest-pause/cluster, plate hints, notes, swap/substitution, drag reorder), session overview (duration, HR, calories, TE, session RPE, notes), Fit to time, schedule moves/skips, finish review/summary modal with save failure recovery, discard.
- **Activity capture paths**:
  - native strength logging with canonical set/volume snapshots,
  - GPS Run/Walk (live tracking, pause/resume, splits, map consent gated; Android foreground service + recovery),
  - manual run logger (date, distance, time, RPE, HR, elevation, notes),
  - manual activity sheet for all non-strength canonical types (duration required, optional distance/RPE/intensity/class focus/subtype/notes; edits preserve recording identity links),
  - conditioning timer (active vs elapsed, pause/resume, draft recovery, RPE/notes/focus; writes one manual activity),
  - FIT import (single/batch, preview/reconciliation/attach/replace/update, streams in IndexedDB),
  - Garmin Connect activity metadata sync + matching (high-confidence auto-attach only; review state otherwise; source deletion never deletes history),
  - Health Connect/Garmin health fields (recovery inputs, not a separate activity store).
- **Offline contract**: every record saves locally; failed saves roll back with honest status; Undo for destructive history actions.

## 4. Progress and analytics

Owners: `js/analytics.js`, `js/analytics/progress-dashboard.js`, `progress-sections.js`, `progress-overview.js`, `views/view-progress-hub.js` and 24 Progress screens.

- **One hub** with range controls (`RANGES`: `7d`, `30d`, `3m`, `1y`, `all` + inclusive `custom`), equal-length previous-period comparison, focus All/Strength/Endurance, summary strip (`sessions`, `time`, `volume`, `sets`, `active days`), compact controls, method disclosure, History link, Share/Customize actions.
- **9 bands** (`PROGRESS_SECTIONS`): Pulse, Readiness (`recovery`), Main exercises, Muscles, Body, Reviews, Balance (`hybridTraining`), Endurance (`running`), Fasting (`fasting`).
  - **Pulse**: current calendar-week sessions, planned-day adherence, streak/rest-day/freeze logic, data table.
  - **Readiness**: today's score/status/confidence/limiting/check-in, baseline-building and no-signal states.
  - **Main exercises**: top lifts, e1RM, change, sparkline, PR flag, stall checks; destinations All lifts, Records, Volume, Set effort.
  - **Muscles**: credited-set distribution, group by week/month/year, body map, ranked rows, landmark status.
  - **Body**: weight chart/7-day average/21-day rate/goal corridor/status, entered body fat, measurements/photos (privacy switch); routes Bodyweight and Measures.
  - **Reviews**: Week / Month / Year (weekly recap, block review, monthly report, year review/heatmap).
  - **Balance**: strength vs endurance split in one currency (sRPE or minutes), walking excluded/reported.
  - **Endurance**: run distance vs previous, pace/runs/time/longest, walks excluded; routes Running, Run performance, Projections (labelled estimates).
  - **Fasting**: goal attainment, 14-day bars, streak, stats, correlations, calendar; route Fasting.
- **24 real screens / drilldowns**: Strength/Records & Stats tabs, Volume week/trends, exercise/muscle entities, Muscle load, Set effort, Bodyweight, Measures, Weekly review; Month/Year reports, Recovery & load, Recovery metric detail, All recovery metrics, Recovery performance, Training load, Running/Stats, Running metric, Run performance, Projections, Fasting, plus retired Hybrid Score orphan. Aliases route `recovery-score`/`training-status` to Recovery and `progress`/`streak` to Review week.
- **Data range discipline**: `resolveRange` / `previousRange` / `inRange`; dated evidence only; undated/future work excluded from dated analytics with counts; no paywall/cap.
- **Existing estimates/limitations**: Epley e1RM, VDOT/race projections, readiness heuristics, body-fat estimation intentionally absent, bodyweight goal ETA intentionally absent.

## 5. History

Owners: `js/activities.js`, `js/activities/model.js`, `activities/calendar.js`, `activities/activity-detail.js`, `session-recap.js`, `workout/edit-saved.js`, `activities/recordings.js`, `activities/rename-dialog.js`, `activities/activity-share.js`.

- **Exact record**: one row per real physical session — strength sessions, independent runs/walks, standalone/manual activities, imported recordings; multiple same-day sessions stay distinct; date-strict from persisted local dates.
- **List/calendar**: filters (All / Strength / Runs & walks / Other), activity-type select, source select (app vs imported), instant search, optional date/activation filter; List/Calendar toggle; calendar month navigation + day sheet; pagination (60 at a time, “Show N more”).
- **Detail**: strength/run recap (summary/breakdown tabs, lifts/sets/muscle map/PR evidence, repeat, edit, share, rename, delete), manual activity detail + edit, sensor recording detail (adaptive type layout, headline metrics, tile grid, timestamp charts with data-table disclosure, HR zones, laps, sets, workout steps, physiology/TE/developer fields, route map with consent, Garmin review/link/ignore/relink/unlink, attach/detach recording).
- **Mutations**: edit strength/run; edit recording metadata/RPE/focus/type; rename/reset title; delete with exact confirmation + Undo (state restored; orphan cleanup finalises after Undo window); repeat strength as one-off workout; save as routine; share PNG cards (opt-in route/workout data; no serials/raw GPS by default by choice); log past session/activity.
- **Desktop/back**: master-detail list/detail ≥1120px; mobile pushes detail; Back returns to exact list state.

## 6. Plans

Owners: `js/programs/library.js`, `plans-home-model.js`, `active-plan-banner.js`, `plans-overview.js`, `detail.js`, `calendar.js`, `plan-analytics.js`, `editor-model.js`, `js/program_builder.js`, `js/routines/*`.

- **My plans**: active plan banner (week %, 7-day schedule, next up), active overview (phase/week, adherence, next sessions, calendar, analytics), saved/imported/custom/finished/archived plan rows, duplicate/rename/share/export/archive/restore/delete, plan import/paste/training-context export.
- **Discover**: searchable catalogue, recommended basis, collections, filters/sort, compare/save, plan detail (weeks/days/level/session length, week stepper, exact targets, progression, cautions, equipment fit).
- **Routines**: folders, categories, notes, start/duplicate/rename/add to plan/export/delete; routines are templates, not activatable programs.
- **Plan detail**: authored week/day prescriptions, equipment fit, progression overview, analytics, edit/customise, start/activate.
- **Plan editor**: Plan → Schedule/Progression/Analysis; week-specific overrides, day session/activity/routine editing, exercise picker/targets, deload/week modifiers, progression style/policy/simple & advanced shapes, live validation, preview, revisions/restore, undo, auto-save.
- **Calendar**: active plan week grid with move/skip/postpone/copy/match/log activity, start-date editor, undo toasts, statuses preserved.
- **Plan analytics**: planned vs logged sessions/sets/minutes/volume, adherence, missed/skipped/moved/copies, modality mix, estimated muscle credits, frequency, trend, blocks; clearly labelled estimates.

## 7. Recovery and wellness

Owners: `js/analytics/readiness.js`, `scoring/readiness-scoring.js`, `recovery-baseline.js`, `recovery-overview-model.js`, `recovery-detail.js`, `recovery-performance.js`, `js/metrics/wellness.js`, `js/health/health-sources.js`, `views/view-recovery*.js`.

- **One readiness owner** `buildReadinessSnapshot`: merges Garmin Connect preferred / Health Connect fallback (never averages conflicting providers), current wellness check-in, persisted EWMA load gated by dated load baseline (28 observed days, 8 loaded days, 21-day return gap), and forward-fills only dated evidence. Weights: HRV 0.27, sleep 0.27, load 0.23, resting HR 0.10, wellness 0.13 (renormalised over available signals). Five bands: Needs rest 0–39, Low 40–54, Moderate 55–69, Ready 70–84, Peak 85–100. Confidence: 1 signal low, 2 moderate, ≥3 high.
- **Recovery intelligence** `recovery-baseline.js` / `recovery-detail.js`: 28-day robust median/MAD personal baselines per metric; statuses missing / insufficient / stale / conflicting / normal / meaningful / sustained; explicit data-gap list; never diagnoses.
- **Recovery screen** (`progress/recovery`): today readiness score, 5-band scale, optional 14/28-day trend, shared practical decision sentence, evidence rows, training-load stacked bars (resistance vs cardio/conditioning, separate windows, tolerance descriptors), daily wellness check-in form. Drilldowns: Recovery metrics, metric detail (range history/usual band/comparison), Recovery trends (7D/4W/1Y), Training load. Module gate `settings.modules.recovery = false` hides the screen/destinations and Home readiness/recovery prompts.
- **Check-in**: sleep (0–12h form range, explicit 0 supported with `sleepObserved`), mood/soreness/energy/motivation/perceived recovery 1–5; missing fields omitted; save rollback; `app:wellness-saved`.
- **Module gates**: `running` (9 destinations), `fasting` (2), `health` (5 Settings destinations), `recovery` (9); `hybridTraining` is a presentation preference, not a fifth module.

## 8. Canonical 0.41.2 accounting foundation

- `js/activities/accounting.js`: `buildCanonicalActivitySessions` + `buildActivityAccounting` produce one canonical session per physical record across native strength, native/manual/imported runs, manual activities, standalone FIT/Garmin recordings, attached/supplementary recordings. Categories: strength, running, walking, conditioning, endurance, motorised, mindBody, other. Each session carries source/origin/provenance, local date, duration/moving/elapsed, RPE + RPE source, sRPE load, human vs recorded motorised distance, physiology/provider fields, eligibility flags, completeness, linked recording identity.
- Daily timeline `aggregateActivitySessionsByDay` / `dailyActivityAccounting` fills contiguous rest days as true zero rows and preserves the legacy training-load projection.
- Duplicate rules: explicit manual→recording link reconciles once; duplicate recording identity keeps richer row; ambiguous same-day similar manual/imported pair is flagged `possible-duplicate-activity` for review and **never auto-merged**; dangling links keep manual record once.
- Independent golden evidence: mixed week = 6 sessions, 1,455 sRPE (480 + 360 + 440 + 175), 315 min, 4 rated, 2 unrated; F45 45 min RPE 8 = 360 once, 0 running minutes; imported HIIT unrated = 45 conditioning min, 0 load; Epley 105×5 = 122.5 kg.
- **Known owner drift to avoid in a new dashboard** (from the code audit): `js/home/dashboard-model.js` has legacy inline bodyweight/big3/pace/health reads and real-clock fasting; `js/home/home-model.js` uses History rows for some Home performance metrics; `js/metrics/metrics-running.js` weekly helpers are program-week-only; `js/analytics/strength-detail.js` etc. default to real clock. The new dashboard model therefore composes the canonical dated owners directly and always injects `todayISO`/`tz`/`now`.

## 9. Verification / constraints relevant to 0.42

- Schema stays **v24**; no dashboard read needs a migration. New optional preferences (if later approved) belong under `settings.ui.*` / `settings.studio3.*` with settings registry descriptors and sanitization, not a new store.
- Production staged web root is an allowlist (`index.html`, `manifest.json`, `sw.js`, icons, notices, `css/`, `js/`, `assets/`) plus fixed files; `docs/` and `prototype/` are excluded from the PWA/APK and precache graph. `sw.js` is generated by `npm run precache:gen`.
- Existing gates: `npm run verify` (typecheck, version, build-id, precache, workflow, theme literals, Studio 3 evidence, Node tests, smoke); `npm run preflight` adds 99 real-Chromium browser checks. Preview additions must not enter the shipped module graph or precache.
- Hard product rules from `PRODUCT.md` / `DESIGN_SYSTEM.md`: local-first/offline, no accounts/cloud/telemetry/remote AI, one metric owner, Studio 3.0 visual language, four bottom destinations, History exact record, 44px targets, Light + Studio dark, 320px/200% text, no fabricated values, first-ever lift is baseline not PR.
