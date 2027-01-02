# OpenHybrid 0.42.1 — previous / current / corrected feature-parity matrix

**Method:** rebuilt from the actual 0.41.2 (`fb284d36`) and 0.41.1 public
implementations, the 0.42.0 (`b9caeeae`) implementation and real rendered
workflows — not from capability-register counts alone. “0.41.2 location” names
the canonical owner/route. “0.42.0 status” records what a user could actually
discover, open and complete in the shipped New experience. “0.42.1 status”
records the corrected behavior in the New experience (Classic is never required).

**Statuses:** **Fully preserved** · **Improved** · **Relocated/equivalent** ·
**Restored** (partially/inaccessible/missing in 0.42.0, completed in 0.42.1).

## Summary of the independent 0.42.0 audit

0.42.0 passed its own assertions while numerous workflows were partially or
completely inaccessible in the New experience:

- **Inaccessible / genericised in 0.42.0:** Weekly Review, Monthly Report,
  Annual Review (all mapped to generic Consistency); full Progress hub
  (Pulse/Readiness/Balance/Muscles/Exercises/Endurance/Body/Fasting/Reviews
  bands, Compare periods, Share progress, Customize Progress, photo
  export/import); Strength Volume (Week/Trends), Gym Performance, exercise-
  specific detail, muscle detail, muscle load, Set Effort; Run Performance,
  Projections/VDOT/cross-reference; Recovery & Load metrics, training load,
  recovery trends; Bodyweight history/edit/goal, Measures & progress photos;
  Fasting analytics; Hybrid Score compatibility; Bodyweight/Measures Settings
  deep links.
- **Missing from New Home:** classic Home modules and their visibility/order
  editor, quick logging (weigh-in/check-in/empty workout/log activity/log past),
  live fast status, backup reminder, overtraining alert, first-run state,
  alternative workout chooser.
- **Layout/navigation defects:** History overlay covering/inerting the primary
  dock, 11-chip horizontally scrolling range rail, cumulative mobile padding,
  unused desktop width, 200% text clipping risk.
- **Preserved in 0.42.0:** the new Today surface itself, Today Brief/Why,
  readiness, seven-day strip, configurable Today indicators/cards, actual vs
  estimated strength-goal semantics, muscle map, portable goals/layout transfer,
  classic Train/Plans/Settings/History owners, and the additive schema-v24 data
  contracts.

## Feature matrix

### Home / Today

| Capability | 0.41.2 location / workflow | 0.42.0 New status | 0.42.1 location / status | Evidence |
| --- | --- | --- | --- | --- |
| Today decision, Start/Resume, partial/completed/rest/no-plan | Classic Home `#homeTodayCard` | Improved (new hero/Brief) | **Improved** — same decision + alt/picker shortcuts | Production Today checks; B.1 workflows |
| Training Brief + Why explanation | Classic Home brief/insight | Improved (structured Why dialog) | **Improved** — retained, deterministic provenance | Remediation Home + production |
| Daily readiness (Today vs 28-day baseline) | Classic Home readiness card + Recovery detail link | Improved visual, detailed legacy recovery lost | **Restored/Improved** — ring/baseline + full Recovery & load report links | Production + remediation Analytics depth |
| Seven-day activity rail with day detail/Back | Classic Home week strip/day detail | Improved state/duration/multisession strip | **Improved** — day dialog + Open in History | Production states/History checks |
| Today card full-workout disclosure / alternative session chooser | Classic Home `•••` menu / Today disclosure | **Missing in New Home** | **Restored** — `Choose another` + `Train` landing | Remediation Home group |
| Quick actions: weigh-in, check-in, empty workout, log activity, log past, active fast | Classic Home quick rows/modules/fast pill | **Missing** | **Restored** — quick action row + live fast chip | Remediation Home group |
| Classic Home modules: weekly performance, insight, recent PRs, recent activity, recovery/check-in, muscle map, endurance, hybrid balance, bodyweight, volume guide | Classic Home `#homeModules`, Customise Home order/visibility | **Missing (DOM replaced)** | **Restored** — canonical modules + classic module/order editor, hidden classic DOM kept live | Remediation Home group; gallery C home full |
| Overtraining/alert, backup reminder, first-run state | Classic Home alerts/nudge/first-run | **Missing** | **Restored** — canonical responsive nodes moved into New Home when active | Home.js integration + b1 regression |
| Personalise Today indicators/cards/goals/styles/nav | New in 0.42 | Improved (New only) | **Improved** — retained with explicit classic-module link | Production personalisation; B.1 |
| Appearance/theme/accent + classic Home/Progress customization | Classic Settings + Customise sheets | Settings preserved, Home customization inaccessible | **Restored** — existing Studio 3 sheets reachable inside New | B.1 navigation; remediation Home |

### Train, logger and workout outcomes

| Capability | 0.41.2 location / workflow | 0.42.0 New status | 0.42.1 status | Evidence |
| --- | --- | --- | --- | --- |
| Train landing, planned preview, empty workout, alternative workout | `js/train/view-train-landing.js` | Fully preserved (route reachable) | **Fully preserved / Improved** — aligned gutter and tab scroll memory | B.1 new-dashboard workflows/navigation |
| Active strength logger, set entry, warm-ups, drops, supersets, L/R, RIR/RPE, rest dock, volume breakdown | `#view-workout` cockpit | Fully preserved (hidden classic view reachable) | **Fully preserved** — untouched owner; destination/tests intact | Existing 104 suite: ux-active-workout, set-row, rest-timer, logger-release, independent-side |
| Empty workout + multi-exercise picker staging | Cockpit/picker | Fully preserved | **Fully preserved** | Existing suite + workflow journey 4 |
| Finish review → saved Studio recap → History | Finish modal + session recap | Fully preserved | **Fully preserved** | Workflow journey 1; finish-review/recap checks |
| Active-workout resume, rest notification return, no duplicate history | Classic Home/Train | Improved Today resume CTA, but old Home pathway missing | **Restored/Improved** — resume CTA plus all original active paths | B.1 workflows + remediation History |
| Exercise Library, catalogue, written guides, search/filter | Train/library | Fully preserved | **Fully preserved** | Existing library checks; b1 navigation |
| Quick Run/Walk/Fast/Conditioning/Activity/Fasting starts | Train quick start | Fully preserved | **Fully preserved** | B.1 navigation; existing quick-start checks |
| Workout settings, Fit-to-time, environment/schedule/adaptive tools | Cockpit + sheets | Fully preserved | **Fully preserved** | B.1 navigation; existing workout checks |

### History

| Capability | 0.41.2 location / workflow | 0.42.0 New status | 0.42.1 status | Evidence |
| --- | --- | --- | --- | --- |
| Exact-record History list/calendar/search/filter | `#activitiesScreen` overlay | **Broken as primary destination** (fixed overlay, dock inert/covered) | **Restored/Improved** — genuine primary view under persistent dock | Remediation History group; layout measurements |
| Activity detail, edit saved workout, delete + Undo, repeat, share, export | Exact detail screens | Fully preserved but in overlay | **Fully preserved/Improved** — detail Back/list, persistent dock | Workflow journey 2 updated; existing history checks |
| Garmin/imported HIIT recording detail + in-place edit | Activity detail metadata/editing | Fully preserved | **Fully preserved** | `training-integrity-browser-check.mjs`, existing detail tests |
| GPS run detail, maps, laps/splits, cadence/dynamics | Run detail/map owners | Fully preserved | **Fully preserved** | `map-route-browser-check.mjs`, running checks |
| Log non-strength activity / log past session | History header | Fully preserved but overlay | **Fully preserved/Improved** — plus Home quick shortcuts | Remediation Home; b1 navigation |
| Browser Back/Forward, Android Back, notification return, scroll | Overlay with history entry | Overlay interaction inconsistent with primary dock | **Restored/Improved** — static view stack + per-tab scroll memory | Remediation History group |

### Analytics / Progress (every analytical domain)

| Capability | 0.41.2 location / workflow | 0.42.0 New status | 0.42.1 status | Evidence |
| --- | --- | --- | --- | --- |
| New nine-area summary Analytics (Overview, Strength, Load, F45/Conditioning, Running, Recovery, Body, Motorsport, Consistency) | New in 0.42 | **Preserved** (but only surface) | **Improved** — full width, flattened sections, report links | Remediation layout/range; production suite |
| Coherent range controls | Classic Progress hub has its own single range control | **Defective** — 11 chips scroll horizontally mixing semantics | **Improved/Restored** — `1W 1M 3M 6M 1Y All Custom` + secondary Completed weeks; one visible primary group | Remediation range group; gallery B/C |
| Exact dates, previous/latest, equal-length previous period, custom dates | Classic Progress hub/date chip | Improved new chart readout; range rail defective | **Improved** — dates visible, range persists across areas | Remediation range group; remediation unit test |
| Overview / Progress hub bands: Pulse, Readiness, Balance, Muscles, Exercises, Endurance, Body, Fasting, Reviews | Classic Progress hub `#analytics-hub` | **Inaccessible in New** (only flattened area summaries) | **Restored** — full Progress hub via **All Progress bands & reports** inside New shell | Remediation Analytics depth group; gallery C reports hub |
| Compare periods, Share progress card, Customize Progress, photo export/import | Classic Progress hub header/controls | **Inaccessible** | **Restored** — same canonical hub controls inside New | Remediation Analytics depth group asserts share control; existing photo checks |
| Weekly Review (story, consistency, share, navigator) | `weekly-review` / `analytics-weekly-review` | **Missing — mapped to generic Consistency** | **Restored** — real Week review in New shell, Back to Analytics | Remediation Analytics depth + gallery |
| Monthly Report (30 days / 12 months, comparison) | `monthly-report`/`weekly-summary` | **Missing — mapped to Consistency** | **Restored** — real Month review | Remediation + gallery |
| Annual Review (year, best month, PRs, share) | `year-review` | **Missing — mapped to Consistency** | **Restored** — real Year review + share | Remediation + gallery |
| Week/Month/Year tabs + week navigator + exact review data | `view-reviews.js`, week-nav | **Missing** | **Restored** — canonical renderer in New shell | Remediation + existing progress checks |
| Strength overview / all-lift 1RM / records / PR history | `strength`/`strength_pr` + records sheet | **Reduced to generic Strength area** | **Restored** — direct Full Strength report + Records/all lifts controls; New area retained | Remediation contexts; production suite |
| Strength Volume: This week/Trends, weekly volume, muscle breakdown | `strength-volume`/`weekly-volume`/`gym-performance` | **Missing — mapped to generic Strength** | **Restored** — canonical Volume screen (tabs/trends) | Remediation contexts; existing strength-volume check |
| Exercise-specific history, estimated 1RM, rep records, setup/equipment distinctions | `exercise` detail/records | Partial only as select in New area | **Restored** — canonical exercise detail reachable from reports/Strength; New observed-rep/e1RM model preserved | Remediation context `exercise`; existing exercise/records checks |
| Actual strength goals, observed vs estimated, legacy `prGoals` read-only | New 0.42 goal model | Improved/Kept | **Improved** — same model + honest labels; unchanged | B.1 R1; calculation-integrity.md |
| Muscle map front/back + direct/indirect contributions | Classic muscle load + New 0.42 map | Improved New map, **muscle_detail inaccessible** | **Restored/Improved** — New map + full Muscle Load/Muscle detail reports | Remediation contexts; production suite |
| Set effort / proximity-to-failure analysis | `set-effort` | **Missing — mapped to generic Strength** | **Restored** — canonical Set Effort screen | Remediation context |
| Weekly volume / gym performance / set-effort chart and detail tables | Classic detailed owners | **Missing** | **Restored** — canonical owners in New shell | Remediation contexts; gallery C |
| Running overview, pace/efficiency/best efforts | `running` canonical report | **Reduced to generic Running area** | **Restored** — full Running report + New Running area | Remediation context; gallery |
| Running metrics detail: pace/speed/HR zones/cadence/elevation/dynamics/VDOT/cross-reference | `running-metric`, `run-performance`, `projections`, `avg-pace`, `vdot`, `run-crossref` | **Missing — mapped to generic Running** | **Restored** — canonical Running Metric, Run Performance and Projections screens | Remediation contexts |
| Run maps, route analysis, laps, splits | History run detail/map owner | Fully preserved via History | **Fully preserved/Improved** — primary History + maps preserved | Maps live checks; existing rerun |
| Recovery & load: readiness, training status, ATL/CTL/TSB, stress balance, load focus, recommendations | `recovery`, `recovery-score`, `training-status`, `load-focus`, `stress-balance` | **Reduced to generic Load/Recovery** | **Restored** — canonical Recovery & load screen | Remediation context |
| Recovery metrics: HRV, RHR, sleep, check-ins, recovery trend/performance, coverage | `recovery-metrics`, `recovery-metric`, `recovery-performance`, `training-load` | **Missing/reduced** | **Restored** — all canonical recovery detail screens | Remediation contexts; existing recovery checks |
| Bodyweight trends, history edit/delete, goal/rate, strength context | `bodyweight` | **Missing — mapped to generic Body** | **Restored** — canonical Bodyweight screen (Settings link too) | Remediation contexts + Settings bodyweight check |
| Body measurements, body composition, progress photos, photo viewer/export/import | `measures` + photos library | **Missing — mapped to generic Body** | **Restored** — canonical Measures/photos screen (Settings link too) | Remediation contexts; existing photo/measures checks |
| Fasting analytics | `fasting` | **Missing — mapped to generic Consistency** | **Restored** — canonical Fasting screen | Remediation context `fasting` |
| Hybrid Score compatibility route | `hybrid-score` | Preserved only through unmapped fallback | **Fully preserved** — still opens legacy destination in New | Production History/deep-link check |
| Running/Strength/Fasting module gates | Existing module registry | Preserved in areas/legacy fallback | **Fully preserved** — module-gated destinations continue to resolve | Existing module tests/browser checks |

### Conditioning, Motorports, Recovery and reports

| Capability | 0.41.2 location / workflow | 0.42.0 New status | 0.42.1 status | Evidence |
| --- | --- | --- | --- | --- |
| F45/HIIT/functional class manual + timer logging, session RPE once | Conditioning quick start/History/Progress hub | New area summary only; detailed hub missing | **Restored/Improved** — New Conditioning area + full Progress hub + History detail | Training integrity live 48 checks; remediation hub |
| Walking, cycling, swimming, other activities | Quick starts/History/Progress hub | Preserved via History/Train; hub missing | **Restored** — quick starts + History + hub bands | Existing quick-start/activity checks |
| Motorsport/enduro: duration, sRPE, physiology separate from human-powered | History/New Motorsport area | Summary only; hub missing | **Restored/Improved** — New area + Progress hub/History | Training integrity live |
| Unknown effort remains unknown (not zero) | Training integrity + New indicators | Preserved | **Preserved** — tests unchanged | Training integrity live; b1 regression |

### Plans, Settings, data and other surfaces

| Capability | 0.41.2 location / workflow | 0.42.0 New status | 0.42.1 status | Evidence |
| --- | --- | --- | --- | --- |
| Plans home, active block overview, My Plans/Discover/Routines, create/import | `#view-program` | Fully preserved via Plans tab | **Fully preserved / Improved** — aligned shell + scroll memory | B.1 workflows/navigation; existing plans checks |
| Program detail, editor, week/day/set plan/prescription, training maxes, progression, calendar, analytics, archives | Program owner + sheets | Fully preserved | **Fully preserved** | B.1 workflow + existing program checks |
| Routines/folders management | Plans Routines | Fully preserved | **Fully preserved** | B.1 navigation |
| Settings all categories/leaves, Profile, Appearance/personalisation, equipment, units, schedule, modules, progression, reminders | Settings overlay | Fully preserved | **Fully preserved / Improved** — Bodyweight/Measures links now open real owners | B.1 navigation; remediation |
| Garmin Connect, Health Connect, connected services, activity matching, FIT import, diagnostics | Settings connected apps | Fully preserved | **Fully preserved** | B.1 workflows; existing connected checks |
| Backup/export/restore/merge/encrypted/WebDAV/auto-backup/undo | Settings Data + sheets | Fully preserved | **Fully preserved** — regression caught hidden classic render side effects and fixed | B.1 workflows + R10 regression PASS |
| Onboarding, mandatory sex gate, welcome restore, `/demo`, offline/PWA/SW | App shell | Fully preserved | **Fully preserved** (new mount files precached; no demo/classic changes) | Existing onboarding/demo/PWA checks; precache guard |
| Share Studio, body photos, notifications, reminders, active run tracking, maps | Existing owners | Fully preserved | **Fully preserved** — untouched owners; navigation regression protected | Existing 104-check suite |

## Restored and previously inaccessible features

**Explicitly restored in 0.42.1 (inaccessible, partially preserved, genericised
or missing in 0.42.0 New):**

- Primary History as a real destination with persistent navigation, active tab,
  list/detail Back, browser/Android Back/Forward, scroll memory.
- Every detailed Analytics/Progress screen previously collapsed by
  `ANALYTICS_CONTEXT_AREAS`: **Weekly Review**, **Monthly Review**, **Annual
  Review**, the complete **Progress hub and its nine bands**, Compare Periods,
  Share progress, Customize Progress and progress photo export/import.
- **Strength**: full Strength report, records/all lifts, Volume (Week/Trends),
  Gym performance, exercise-specific detail, muscle load/detail, Set Effort.
- **Running**: full Running report, Run performance, metric detail (pace/speed/
  HR zones/cadence/elevation/dynamics/VDOT/cross-reference/race projections),
  with maps/laps/splits retained in History run details.
- **Recovery & load**: full Recovery & load screen, all recovery metrics,
  recovery metric detail, recovery trends/performance, training load detail.
- **Body**: Bodyweight history/edit/goal screen and Measures/body-composition/
  photos screen (including Settings Profile links).
- **Fasting** analytics and **Hybrid Score** compatibility.
- **Home**: quick logging/actions, live fast status, classic modules, module
  order/visibility editor, alerts/backup reminder/first-run, alternative workout
  chooser.
- Existing varied Classic/New navigation state: Classic and four-tab behavior
  preserved unchanged; no feature requires switching the app to Classic.

## Explicitly not removed or altered

All existing Train, logger, finish/recap, History detail, Plans, Exercise
Library, Settings, Profile, Garmin/Health Connect, backup/restore, map consent,
onboarding/demo, notifications and PWA/Android owners remain in place. Schema
v24, canonical calculation owners and accepted golden/validation semantics are
unchanged.

## Final refinement and independent-review verification (D · 0.42.1)

The refinement pass (compact mobile category picker, persistent desktop
navigation, larger charts, simplified range row, readable Strength selectors,
History refinements and cohesive legacy report styling) plus the final
independent-review corrections R1–R3 (prescription ID sanitisation, missing-data
semantics across all nine Analytics categories, and true 200% picker text with
keyboard/reflow accessibility) are purely additive to this matrix — no
capability, data contract or owner was removed:

- **All nine Analytics categories** remain selectable and readable at 320, 390,
  412, 768 and 1440px and in Android WebView, with per-area report links,
  controls, charts/empty states and exact date range preserved across category
  switches.
- **Complete historical Progress functionality** remains reachable via the
  Progress hub and every report link (Week/Month/Year reviews, Strength,
  Running, Recovery/Load, Body, Measures, Fasting, Set Effort, muscle load).
- **Strength goals, muscle analytics, running analytics, recovery, conditioning,
  F45, motorsport, body measurements, maps, reporting, exports and
  personalisation** remain intact and were exercised by the full 104-check
  Chromium inventory, Node tests and Android checks.
- The permanent remediation browser script grew to **9 groups** by adding a
  nine-area/320–1440 readability and control-layout regression plus the final
  R2 missing-data and R3 picker-accessibility groups. The B1 regression 200%
  check now requires true 25px+ labels and an accessible 2-column reflow rather
  than a capped 3×3 grid.
- The A/B/C/D gallery records **248 real captures** (browser + 28 Android
  WebView), including every category, picker (normal and true 200% reflow),
  date control, chart interaction, detailed report, History state, theme,
  text-scale and athlete state.
