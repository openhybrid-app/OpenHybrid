# 11 — Competitive product review

Reviewed on 24 December 2026 from publicly documented product pages, official
help/manuals and independent reviews. Capabilities change; this is a product
landscape check, not feature-parity chasing. No proprietary assets, interfaces
or algorithms are copied. Sources are listed at the end.

## 11.1 Comparison

| Product / project | Publicly documented strengths (verified) | Documented limitations / trade-offs | Useful pattern or lesson for OpenHybrid | Do not copy |
|---|---|---|---|---|
| **Hevy** | Free unlimited logging; routines/program library; previous performance, RPE, rest timers, plate/warm-up calculator; charts for PRs/e1RM/volume/muscle groups/consistency; Hevy Trainer (Pro) gives progressive-overload weight/rep suggestions and personalised programs; recent updates added one-session/forever exercise swaps and program view. | Advanced stats/analytics and Trainer are Pro-gated; free history charts limited (3 months per help centre); cloud account/social model; exercise library partly proprietary media. | Clear per-exercise previous performance and one-tap set logging; "why this target" around a simple progression suggestion; optional swap scope (this session vs future) resembles OpenHybrid Phase 3. | Social feed/leaderboards; paid gating; proprietary videos/animation assets; copying its Trainer algorithm. |
| **Strong** | Focused, fast logger; previous performance, PR/1RM estimates, volume graphs (PRO), warm-up/plate calculators, RPE, supersets, Apple Health, body measurements, CSV export. | Primarily a log: no built-in generated program or automatic progression (consistent across official listing and independent 2026 review); charts are PRO; cloud sync; limited coaching. | Benchmark for low-friction set entry and honest scope: "we show your history, you choose the load" is a valid non-coaching mode. | Proprietary exercise animations/videos; forcing an account/cloud; bloating the logger with coaching interruptions. |
| **Garmin Connect / Garmin watches** | Training Readiness (sleep, recovery time, HRV status, acute load, sleep/stress history), HRV Status (needs ~3 weeks baseline), Training Status, Acute/Chronic Load and Load Ratio, Daily Suggested Workouts (adapt to training history/readiness/race event in calendar). | Algorithm is proprietary/opaque; event/readiness/load model is Garmin-device/Firstbeat-dependent; "Load Ratio"/ACWR thresholds can imply injury risk without transparent evidence; requires compatible hardware/night wear; app ecosystem lock-in. | Personal-baseline readiness and recovery time make physiological context legible; scheduled event awareness for tapering; explicit baseline-building state ("needs ~3 weeks"). | Proprietary algorithm, "body battery"/stress composite weights, hardware lock-in, opaque readiness/ACWR claims. |
| **Garmin Daily Suggested Workouts** | Daily run/ride suggestion based on previous activities, training status, sleep, HRV and Training Readiness; adapts to upcoming race events in training calendar; can adjust intensity on poor sleep/hard previous day; can be paused/dismissed/changed. | Watch-first, one-day-at-a-time, limited written rationale, primarily endurance (run/ride); requires compatible watch/HR data; no transparent explanation of model internals. | "One daily suggestion + optional override + event-aware taper" is a proven interaction model; OpenHybrid should add transparent reasons and multi-modal (strength + endurance) awareness. | Imitating Garmin's proprietary readiness-to-workout mapping; watch-only mandatory flow. |
| **Fitbod** | Muscle recovery heat map/fatigue percentages (0–100%), prioritises fresh muscles, 48–72 h recovery heuristic, manual recovery override, equipment-aware exercise selection, workout length, goal/rep-range templates, integrations with Apple Health/Fitbit/Strava; clearly disclaims recovery % as estimates. | Proprietary effectiveness data/algorithm; subscription; recovery is estimated from logged muscle work, not physiology; can look more precise than it is (though help docs are candid). | Transparent treatment of recovery/fatigue as heuristic and editable; muscle-level exposure can inform optional scheduling; keep missing data honest. | "87M/400M workouts" proprietary dataset claims; opaque exercise-scoring algorithm; forcing generated workouts over a coached programme. |
| **Alpha Progression** | Structured programs/periodisation; automatic weight & rep targets for individual sets; optional RIR; accounts for available weight increments and multiple gym profiles; automatic deloads; muscle priorities; Android/iOS/Apple Watch; large curated library. | Pro features/paywall; much of evidence positioning is vendor marketing; still largely lifting-focused (no hybrid endurance scheduling); many features can be complex. | Separate "target for each set", "available increments" and "multiple gyms" are strong practical patterns OpenHybrid already has/needs to connect; optional RIR not mandatory. | Proprietary program generation and marketing claims; locking basic plate math behind paywall; complexity. |
| **MacroFactor Workouts** | Rule-based Smart Progression (explicitly not generative AI) using logged weight, reps, RIR and expected performance; adjusts set-by-set and workout-to-workout; generated programs by goal/equipment/schedule; multiple gym profiles; charts/PRs; integrates with nutrition app. | Separate subscription/app from nutrition; no free tier beyond trial (per reviews); program generation initially narrow; RIR recommended though progression works without; no hybrid running/event coaching. | "Rule-based, not AI" framing and honest explanation of what inputs drive targets; bad day can ease load instead of forcing failed sets; gym profiles. | Its exact progression rule weights/algorithm or marketing copy; bundled nutrition scope. |
| **Runna** | Personalised race-focused running plans (5k to marathon/ultra, custom distances/duration), adaptability to missed runs/holidays/race date changes, schedule shifts/repeat weeks, integrated strength/mobility sessions, watch sync, race predictions, coach chat (paid). | Running-first/paid subscription; strength is supporting rather than full powerlifting/hybrid programme; plans tied to running goals; cloud/account service. | Event/race-date awareness, week adaptation around missed sessions and schedule changes (OpenHybrid Phase 3 already supports previewable moves/skips/return); keep adaptive changes explicit and user-confirmed. | Its proprietary plan-generation/coaching algorithms; subscription/chatbot dependency. |
| **TrainingPeaks** | Performance Management Chart (CTL fitness, ATL fatigue, TSB form), TSS/load model, training calendar/plan, analysis ecosystem; documents CTL/ATL/TSB glossary and uses 42-day CTL commonly. | Metrics are model estimates dependent on accurate threshold/load inputs; ACWR/TSB interpretations can be over-applied; coaching/analysis features require subscription. | Single visible load/fatigue/form trio, long-term CTL trend; but OpenHybrid's 28-day CTL is a documented variant and should be labelled; do not present TSB as "readiness". | Its proprietary TSS/PMC implementation details or paid ecosystem assumptions. |
| **Intervals.icu** | Free/donation training analytics; Fitness/Fatigue/Form chart (CTL/ATL/TSB) with multiple load models (power/HR/pace/RPE), configurable time constants, annotations for races/illness; import from Garmin/Strava/TrainingPeaks; plan calendar and ~140 metrics; API. | Analytics-first with dense UI and many knobs; relies on imported data quality; no native strength-logging/coaching workflow; not local-first; requires account/server sync. | Multiple load models and configurable constants are useful for transparency; annotations/events for context; clear distinction between descriptive metric and prescription. | Dense dashboard-first information architecture; account/server dependence; copying specific charts/UI. |
| **Athlytic** | Apple Watch/Health recovery score (HRV/RHR against personal ~60-day baseline), Effort/exertion 0–10, Target Exertion Zone, sleep quality/analysis, trend charts, on-device privacy posture per independent reviews. | Apple-only; readiness/recovery is proprietary and not a diagnosis; secondary reviews note another app's same number is not comparable; limited strength programming/hybrid planning. | Personal-baseline recovery, clear separation of "Recovery" and "Effort", glanceable "is today ready" summary; privacy-first positioning. | Its proprietary recovery formula; WHOOP-style jargon/scores; wellness-app dependency. |
| **Open-source: Liftosaur / LiftLog / wger / FitTrackee / FastTrak** | Liftosaur: AGPL-3.0 PWA, fully programmable progression/deload via Liftoscript, built-in 5/3/1/GZCLP/Starting Strength etc., muscle map, substitution, local-first/offline; wger: self-hosted routines/progression/nutrition; FitTrackee: self-hosted outdoor activity/GPX tracking; LiftLog: local-only lifting app with routine progression. | Each is narrower than hybrid OpenHybrid: Liftosaur is scripting/strength-centric, wger/fittrackee need self-hosting, LiftLog mobile-focused; less polished hybrid multi-modality platform. | Liftosaur's "program as explicit logic" validates keeping progression deterministic and testable; OpenHybrid's mixed-model approach (strict TS + adaptive) already offers more flexibility for casual lifters. Keep OpenHybrid's no-account/local-first and data ownership. | Don't turn progression into a scripting language for mainstream athletes; don't copy code/assets even under different licenses; AGPL attribution requirements matter. |

## 11.2 What OpenHybrid already matches or beats

1. **Free, local-first, private hybrid training** — none of the loggers combine
   strength + running/endurance load + recovery + adaptive planning offline
   without account/cloud; Garmin requires hardware, Runna is running-first,
   Fitbod/MacroFactor/Hevy are paid/cloud, TrainingPeaks/Intervals are
   analytics-first, Liftosaur is strength/log-scripting.
2. **Transparent, deterministic progression** — two bounded evaluators with
   explicit validation/no-guess rules, equipment increments/ladders, effort
   optionality and return/deload awareness rival commercial offerings, and are
   more auditable than Fitbod/Hevy Trainer/Garmin proprietary models.
3. **Phase 3 flexibility** — previewable moves/skips/schedule shifts, multiple
   gyms/environments, substitutions, time-fit adaptation, optional retained
   changes and return-after-break are ahead of Strong/Hevy's lifting-only model
   and close to Runna's adaptation UX but cross-modal and local.
4. **Honest evidence gating** — baseline-building, stale data exclusion,
   missing RPE handling, no PRs for first-ever lifts and no fabricated history
   are better than the typical dashboard that shows a score from day one.

## 11.3 Where competitors are ahead (real opportunities, not parity chasing)

| Gap | Who demonstrates it | OpenHybrid opportunity |
|---|---|---|
| Event-aware tapering / race date | Garmin DSW, Runna | Optional local event dates (4E/4F) used by the existing phase/verdict + interference previews; no cloud. |
| Muscle-group recovery/exposure visibility | Fitbod | OpenHybrid has muscle credits/volume guide; expose a clear muscle exposure picture and optional scheduling suggestions (4E), clearly heuristic. |
| Clear per-set target explanation | MacroFactor Workouts, Alpha Progression, Hevy Trainer | One-line "why" under workout targets from `ProgressionContext` (4C/4G); OpenHybrid already has evidence fields. |
| Easy swap scope (this session vs future) | Hevy 2026 | Already implemented in Phase 3; make it discoverable and consistent with coaching copy. |
| Separate gym/machine profiles | Alpha Progression, MacroFactor Workouts | Already implemented; **must actually apply to progression/coaching** (E4). |
| Daily readiness summary that is glanceable | Garmin, Athlytic | Keep compact Home recovery summary (no gauge); fix source consistency and non-push semantics. |
| Week-level adaptive review | Runna, Fitbod | OpenHybrid weekly review exists; add one clear next-week focus/goal progress (4F). |

## 11.4 Differentiation principles (do not copy)

- Stay **offline-first, account-free, no telemetry, no external AI**.
- Do not add a social feed, leaderboards, paid gating, hardware requirements,
  proprietary exercise media, or a chat coach.
- Prefer **explainable conservative heuristics** over opaque "AI" scores; show
  uncertainty and missing data.
- Do not chase a single universal "readiness" score; keep strength/endurance
  context and day intent visible.
- Do not turn Home into an analytics dashboard; Progress holds the depth.

## Sources (checked 24 Dec 2026)

- Hevy Help Centre, "Everything You Need to Know About the Hevy App (2026
  Features Guide)": <https://help.hevyapp.com/hc/en-us/articles/33106320824727-Everything-You-Need-to-Know-About-the-Hevy-App-2025-Features-Guide>
  and Hevy community update July 2026: <https://www.hevyapp.com/community-updates/july-26>
- Strong official site: <https://www.strong.app> and Google Play listing:
  <https://play.google.com/store/apps/details?id=io.strongapp.strong>; 2026
  independent review: <https://gymgod.app/blog/strong-app-review>
- Garmin support "What is the Acute and Chronic Load Feature": <https://support.garmin.com/en-US?faq=C6iHdy0SS05RkoSVbFz066>;
  Edge 1060 manual Daily Suggested Workouts:
  <https://www8.garmin.com/manuals/webhelp/GUID-D3621248-CC5B-4F04-B004-6F6FD9FDFEB0/EN-US/GUID-AFECC098-0B34-4913-9944-66E8DAF64039.html>;
  Garmin blog on HRV/Training Readiness: <https://www.garmin.com/en-US/blog/fitness/new-features-on-garmin-smartwatches-help-to-maximize-your-training>
- Fitbod Help Center "How does Fitbod choose which exercises": <https://help.fitbod.me/hc/en-us/articles/43489509474455>;
  Fitbod muscle recovery: <https://fitbod.me/blog/muscle-recovery>
- Alpha Progression blog "How Alpha Progression's Progression Recommendations Work": <https://alphaprogression.com/en/blog/alpha-progression-progression-recommendations>;
  comparison pages (vendor-authored; used only for feature descriptions)
- MacroFactor official Workouts page: <https://macrofactor.com/workouts>;
  MacroFactor Jan 2026 update: <https://macrofactorapp.com/mm-jan-2026>;
  independent 2026 review: <https://gymgod.app/blog/macrofactor-workouts-review>
- Runna official features: <https://www.runna.com/features>; Runna vs Strava:
  <https://www.runna.com/runna-vs-strava>
- TrainingPeaks glossary: <https://www.trainingpeaks.com/learn/articles/glossary-of-trainingpeaks-metrics>;
  TrainingPeaks Help glossary: <https://help.trainingpeaks.com/hc/en-us/articles/115001271712-Glossary>
- Intervals.icu fitness chart feature page: <https://www.intervals.icu/features/fitness-chart>
- Athlytic (independent reviews, no official feature page fetched):
  <https://www.corahealth.app/compare/athlytic>,
  <https://www.healthappinsider.com/en/reviews/athlytic-review>
- Liftosaur repository overview (mirror): <https://github.com/sachaventura2/liftosaur>;
  LiftLog/Liftosaur/wger/FitTrackee landscape:
  <https://github.com/dieterbe/awesome-health-fitness-oss>
