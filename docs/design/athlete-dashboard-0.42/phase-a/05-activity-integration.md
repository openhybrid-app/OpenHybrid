# Phase A — activity integration across all sources and modalities

This matrix defines how every supported activity enters the dashboard through the canonical 0.41.2 accounting engine (`js/activities/accounting.js`) and its classification/recording owners. The preview never builds a parallel session list; it reads `buildActivityAccounting` and displays attribution/provenance.

## 1. Canonical integration matrix

| Sport / modality | Canonical activity types / aliases | Canonical category | Entry / storage owners | Duration & effort | Distance & units | Physiology / provider evidence | Dashboard placement & rules |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **Strength** | `strength`; aliases `strength_training`, `weights`, `weight_training`, `free_weights`, `lifting`, legacy `gym` | `strength` | Native logger `js/workout.js` + `state.weeks[week].lifts/dates/gymStats/gymRpe`; standalone FIT strength recording; attached recordings enrich host; Garmin strength match | `gymStats.time` duration; explicit session RPE (`gymRpe`) else set-average RPE/RIR (failed set 10); missing RPE unknown | External volume kg from canonical set snapshots; bodyweight/assisted/bands not fabricated as external tonnage; machine/dumbbell conventions retained | HR/calories/TE/gym sets from recording or attached device; provider load separate | Today hero decision/Upper A; Week strength bars/load; Progress strength volume/goals/e1RM/records/muscle credits; activity contribution sheet. **Never** inferred from HR/class type. |
| **Running** | `running`, `trail_running`, `treadmill_running`; aliases `run`, `street_running`, etc.; legacy `run` | `running` | Native GPS tracker (`js/gps-tracker.js`), manual run logger, FIT/Garmin recording (`runSessions`/recording), History edit | `run.time` parse or recording `durationSec`/`elapsedSec`; run RPE or recording RPE; missing RPE unknown | Human distance km from `run.dist` or `recording.distanceM/1000`; pace distance-weighted eligible runs; splits stored (FIT metres vs GPS km handled by `best-efforts.js`) | avg/max HR, cadence normalised once (FIT strides/min ×2 → steps/min), HR zones, TE, calories, provider load, VO₂max kept as device fields | Week running minutes/distance; configurable Running indicator/chart (run distance, no fixed 5K slot); Progress Running & best efforts module with range-filtered 1k/1mi/5k/10k best efforts; running sheet; walks excluded from runs. |
| **Walking** | `walking`; aliases `walk`, `casual_walking`; run-session `type:'walk'` / legacy walk | `walking` | Manual activity, manual run/walk logger, FIT walking (`type: walk`) | Duration/effort as entered; walks commonly unrated | Human distance km; **never** in running pace/distance or 5 km best efforts | Recording physiology kept if present | Week Training mix (“Walking” separate, muted); balance excludes walk minutes (reported separately); Progress Running sheet shows walks separately; Today strip day card. |
| **HIIT / F45 / functional / conditioning** | `functional` (alias `f45`, `functional_training`, `metcon`, `boot_camp`, `bootcamp`, `obstacle`, `trucker_workout`), `hiit`, `cardio`, `circuit`, `cross_training` (alias `crossfit`), `elliptical`; optional class focus subtype `cardio` / `resistance` / `hybrid` / `other` | `conditioning` | Manual activity sheet; conditioning timer (`js/activities/conditioning-timer.js`); FIT/Garmin standalone recording; editable metadata sheet; never creates strength sets | Duration required, RPE optional; `sessionRpe` on recording; missing RPE keeps effort unknown (canonical 0 contribution, displayed Unknown/Unrated with coverage, never measured zero); active vs elapsed timer with paused note | No human distance normally; any stray distance does not become running or cycling or human distance | HR avg/max, zones 4–5 high-intensity minutes, TE, calories, provider training load retained; no invented sets/reps/volume; conditioning cards/modules only include conditioning-session HR zones (motorised recordings stay separate) | Week Training mix “Conditioning” (orange), session load points/Unrated/coverage; Today configurable Conditioning/F45 indicator and endurance card; Progress Conditioning & F45 module (duration/sessions/rated coverage/HR zones unavailable-or-real); activity contribution sheet shows 45 min × RPE 8 = 360 once, **0 running minutes**, 0 strength volume; F45 subtype displayed. |
| **Cycling / indoor cycling / mountain biking** | `cycling` (`bike`, `road_cycling`…), `indoor_cycling` (`spin`…), `mountain_biking` (`mtb`, `enduro_mountain_biking` — human mountain bike, distinct from motorised enduro) | `endurance` | Manual activity, Garmin/FIT recording, recording metadata edit | Duration required/recorded; RPE optional; missing effort unknown not zero | Human distance km (`humanDistance: true`) enters endurance distance/pace eligibility; never running pace or 5K best efforts; cycling indicator/chart uses canonical session types and shows recorded distance only when present | HR zones/TE/calories/provider load; cadence unit rpm preserved | Week Training mix “Endurance” (if present); configurable Cycling indicator/chart (explicit canonical cycling types; honest empty when none; no speed/power estimate); Progress More → Running & conditioning endurance minutes/session count; activity detail shows endurance minutes separate from conditioning/running. |
| **Swimming / rowing / hiking / skiing / snowboarding / multisport** | `swimming`, `rowing`, `hiking`, `skiing`, `snowboarding`, `multisport` | `endurance` (shared) | Manual activity / FIT recording / recording metadata edit | Duration; optional RPE | Human distance where supplied (m/km per owner rules); no running pace attribution | Recording physiology retained; provider units never converted | Endurance category minutes/sessions; activity detail contribution lines (endurance minutes, no running attribution); preserved existing Progress/analytics routes. |
| **Motocross / motorcycling / enduro** | `motocross` (`moto`, `moto_x`, `enduro_motocross`), `motorcycling` (`motorcycle_riding`, `motor_sports`…), `enduro` (`enduro_riding`) | `motorised` | Manual activity sheet, Garmin/FIT recording, metadata edit | Duration retained; RPE optional (rated motorised sRPE stays in total session load but excluded from cardio/balance/human endurance); unrated effort unknown | `recordedDistanceM` evidence only; canonical human `distanceM = null`; never enters running/cycling distance or pace | HR avg/max, zones 4–5, TE, calories, provider load kept; motorised physiology stays separate from conditioning/endurance cards | Week “Motorsport” (purple) separate; configurable Motorsport indicator/chart; Progress Motorsport & enduro module (duration/sessions/recorded distance/physiology/coverage); Motorsport sheet; Garmin practice in preview strip; contribution sheet flags motorised limitation. |
| **Mind-body / mobility** | `mobility`, `yoga`, `pilates` | `mindBody` | Manual activity, conditioning timer types, FIT recording | Duration; RPE optional | None/human distance if supplied as type allows | Physiology if recorded | Week mix row/total; Progress summary category minutes; activity detail contribution mindBody minutes; excluded from strength/endurance split. |
| **Other / unknown** | `other` (`unknown`, `sport`, `generic` normalises to empty/other); unknown FIT sport stays `other` until athlete overrides | `other` | Manual activity / FIT recording; user type override (`activityTypeOverrides`) | Duration; RPE optional | Only as human type rules allow; no automatic running inference from distance | Physiology if recorded | “Other” row/summary; never silently folded into running/strength. |

### Manual activity subtype / focus

- Conditioning-family types can carry optional `activitySubtype`: `cardio` (“Cardio focus”), `resistance` (“Resistance focus”), `hybrid` (“Hybrid strength + cardio”), `other` (“Other focus”), persisted on manual activity or recording and edited in place. It changes copy/label only; **never** fabricates strength sets, reps, volume, or muscle credits; it still contributes conditioning minutes (and sRPE if RPE supplied) only.
- Timing recorder saves one ordinary manual activity with active duration (elapsed/paused kept in notes); reload draft recovery is device-local; duplicate finish guards stable ID.

## 2. Source integration matrix

| Source | Identity / storage | How it enters canonical accounting | Duplicate / reconciliation rules | Dashboard provenance / note |
| --- | --- | --- | --- | --- |
| Native strength | `state.weeks[weekKey]` dated slots + `sessionId`; canonical id `strength:<sessionId>` or `strength:<week>:<day>` | Dated slot index from persisted `dates[day]`; requires working sets or non-empty gym metrics | Same session id deduped; archived weeks retained; attached recording enriches same row | Source “OpenHybrid”, app-logged; duration/RPE from session/sets. |
| Native/manual runs | `week.runSessions[day][]` (multi-session), legacy `runs` projection; `run:<sessionId>` | `runSessionsForDay` → each independent run | Same session id/imported check; multiple same-day runs remain separate | Source GPS/Manual/FIT; walks separate. |
| Manual activities | `state.manualActivities[]` with stable id; `manual:<id>` | Manual row synthesis; duration required; optional RPE/subtype/distance | Explicit `linkedRecordingId` merges onto recording once; dangling link keeps manual record; similar same-day manual+imported flagged ambiguous, never auto-merged | Source “Manual log”, user-entered; no physiology unless linked recording. |
| FIT / Garmin standalone activity | `state.activityRecordings[id]` + archived week `arch:fit:<id>` with `week.recordingId`; id `fit_[0-9a-f]{8,32}` | Recording supplies type/duration/distance/physiology; standalone activity row | Recording identity unique; re-import reconciles/updates same recording or asks review; conflicting metadata compared field-wise; source deletion never deletes history | Source “Garmin / FIT / imported”, recording provenance source labels; provider metrics separate units. |
| Attached/supplementary recording | `week.attachedRecordingId` on host strength/run | Enriches host session physiology; never creates second session | `recordingMatchesSession` scope check; detach leaves workout intact | Host source stays app-logged, physiology/device attribution shown separately. |
| Garmin Connect sync | `state.garmin.daily`, `state.garmin.activities`, provider match metadata | Health daily → readiness/recovery signals; activities → FIT/recording ingestion with match scoring | High-confidence unique match auto-attaches; lower/tie/conflict → needs review; source-deleted marked, history preserved; manual unlink creates separate/retained state per shipped flows | Provider label Garmin Connect; Garmin preferred over Health Connect; provider load/TE/VO₂max kept as device estimates. |
| Health Connect | `state.healthConnect.{hrv,restingHR,sleep,steps,vo2max(legacy inert)}` | Recovery/readiness signals only (not activity records) | Garmin preferred when both exist; conflicts named never averaged; field status/permissions owned by settings/bridge | Source label Health Connect; stale/missing explicit; no activity history fabricated from health buckets. |
| Backup / restore / merge / archived weeks | JSON backup/import + IndexedDB slices (`arch:*`, recordings) | Same canonical IDs/dates/linked recording ids preserved; archived weeks included | Existing import sanitization/merge rules; local state wins conflict policy per setting; ensure no lost data | Provenance preserved; preview tests verify restored/missing links not double counted (existing 0.41.2 tests). |

## 3. Cross-source invariants the dashboard relies on

1. **One physical session once:** explicit manual→recording link reconciles; duplicate recording identity keeps richer row; attached recording never adds a row; ambiguous same-day manual/imported comparisons are reported for review only.
2. **Modality attribution:** running distance only from running category; conditioning (F45/HIIT/functional/cardio/circuit/cross-training/elliptical) never becomes running minutes or strength volume; cycling/swimming/rowing are endurance, not running pace; walking separate; motocross/enduro/motorcycling are motorised with recorded distance outside human distance/pace.
3. **Load definition:** sRPE = RPE × minutes only when both known; `rpeSource` names user/session/set-average/recording; missing RPE = unknown (0 load, unrated); provider training load/TE/calories/VO₂max never added to sRPE.
4. **Distance:** human distance (`distanceM`) for running/walking/endurance only; motorised `recordedDistanceM` is separate evidence; walking never pace/5K; rows without distance don't get values.
5. **Physiology:** device physiology only from recordings; high-intensity minutes from HR zones 4–5 only when zone evidence exists, otherwise unavailable (not zero); HR zones summed from zone list (zone number ≥4, label digits fallback); consumer estimates labelled.
6. **Units never mixed on a card:** kg strength volume vs sRPE points vs running km/pace vs provider units vs conditioning minutes vs muscle credits are displayed separately and only converted at display boundary (weight lb/kg, distance mi/km, pace).

## 4. Planned vs recorded day integration (R5)

Week/day composition keeps canonical recorded sessions (`buildActivityAccounting`)
separate from `EffectiveDay` planned items. Each day exposes:

- `sessions`: canonical accounted sessions (e.g. a 30-minute unrated Morning
  walk) with `loadSummary` coverage;
- `plannedItems`: non-recorded EffectiveDay items mapped to `planned`,
  `in_progress`, `unfinished`, `missed` (historical planned without logged
  work), `skipped`, `moved` (with `movedTo`), `completed` or `substituted`
  (completed with explicit canonical `liftMeta` replacement metadata);
- `outcome`: aggregate day state (`planned`, `in_progress`, `missed`, `skipped`,
  `moved`, `substituted`, `completed`, `partial`, `recorded`, `rest`) plus
  counts; an unrelated recorded activity never marks a pending planned day
  `completed`.

Week rows, Week review and the day sheet render recorded sessions and planned
items in separate labelled sections. Morning walk + planned evening Upper A
shows both; completed planned strength plus an extra walk stays completed with
both recorded; multi-session recorded days remain separate; missed/moved/
skipped/substituted states stay explicit. Canonical History/edit/delete/Undo
flows remain unchanged in production.

## 5. Phase A.1 fixture additions

- **Cycling:** one deterministic synthetic indoor-cycling manual session
  (45 min, 18 km, RPE 6) in an earlier week within the 30-day Progress range;
  it is outside the last-7 completed-day window, so the Today Cycling card is
  honestly empty while the 30-day chart/module shows the session.
- **Planning scenario:** records a 30-minute unrated “Morning walk” on today
  (28 Dec 2026) alongside the still-planned Upper A session to exercise the
  mixed planned/recorded day path.
- **Unrated scenario:** removes gym RPE and set RIR/RPE + run/F45 RPE for the
  last week so the 7-day load is wholly unknown (`Unknown`, 0 of 6 rated) while
  earlier weeks remain rated.
- **Strength goal descriptors:** preview-only `state.strengthGoals` adds
  independent actual (`Bench press 120 kg × 5`, `Squat 140 kg × 5`) and
  estimated (`Bench press 140 kg estimated 1RM`) goals while preserving the
  three legacy numeric `prGoals` targets as estimated-1RM goals.
- **Indicator config:** preview-only `settings.dashboardPerformance` selects
  Rated load, Bench Press lift and Running distance; the model default without
  stored config chooses the first eligible lift dynamically (no hardcoded
  bench/5K dependency).

## 6. Preview fixture coverage

`prototype/athlete-dashboard-0.42/fixtures.js` deliberately includes:
- native strength Upper A / Lower A (6 exercises / 4 exercises, multi-week progression, sets with weights/reps),
- manual F45 conditioning (`functional` + subtype alternating hybrid/resistance/cardio; last week `hybrid`, 45 min, RPE 8 → 360 sRPE, 0 running minutes),
- manual recovery walks (30 min, unrated; separate walking),
- native/FIT-style easy runs with recorded 1 km splits (5 km best effort from splits; walks excluded),
- Garmin/FIT motorised practice recordings (enduro/motocross, 90 min, recorded distance, avg/max HR, HR zones 4–5 evidence, provider load; unrated last week; human distance null),
- Garmin daily recovery signals (HRV, resting HR, sleep, stress, Body Battery, steps, VO2max) and wellness check-ins,
- bodyweight log with noisy 120-day trend and target/rate goal,
- program week 5 planned Upper A session + completed previous weeks,
- partial scenario: unrated F45, missing wearables/wellness/weigh-ins, short history/baseline building; empty scenario: no data; stale scenario: recovery readings older than freshness window; planning scenario: morning walk + planned Upper A; unrated scenario: all last-week effort unknown.

All values are deterministic and fictional; no real athlete data or unlicensed media.
