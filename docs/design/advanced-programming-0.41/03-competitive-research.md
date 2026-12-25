# 03 — Competitive and product research

*Checked 25 December 2026 from publicly documented official pages/help centres; vendor-authored claims are labelled as such. No proprietary code, assets, programs or interfaces are copied. This is a feature-landscape review, not a parity target.*

## A. Comparison table

| Product | Documented strengths relevant to programming | Documented limitations / trade-offs | Useful pattern or lesson for OpenHybrid | Do not copy |
|---|---|---|---|---|
| **Hevy** | Free logging with routines; per-set weight, reps, rep ranges and time; set types Warm-up / Normal / Failure / Drop; supersets/circuits; custom exercise/session notes; auto rest timer; optional RPE; warm-up calculator; previous values; PR/1RM/volume charts; Pro “Trainer” generates plans, adjusts working weights, allows exercise swaps (this session vs permanent), excluded exercises, injury exclusions and scheduled deloads. Official Trainer page says weights increase only after hitting the upper end of the rep range on all prescribed sets; optional deload every 6 weeks drops suggested weight ~40% while sets/reps stay the same. | Trainer is a Pro feature; cloud account/social feed; closed algorithm; much of advanced analysis Pro-gated; deload is simple fixed rule; proprietary exercise media; no hybrid running analytics/adaptive schedule equivalent. | Per-set targets and set-type menus are expected table stakes; explicit “hit top of range on every set”, persistent-vs-session swap scope, and simple deload explanation are clear models. **Opportunity:** local-first private, transparent rule explanation, mixed set structures, hybrid recovery context. | Social feed/leaderboards, paid gating, proprietary videos/animations, Trainer’s exact algorithm, cover/UI design. |
| **Strong** | Focused, fast logger with templates/routines, supersets, RPE, set tags (warm-up/drop/failure), previous values, warm-up calculator, plate calculator, PR/1RM estimates and charts (some PRO), Apple Health, CSV export, watch support. | Publicly positioned as a logger/template app rather than a coaching engine; no documented automatic progression/program periodisation; advanced charts are PRO; account/cloud sync; warm-up calculator PRO and only barbell/dumbbell/machine; no hybrid endurance load model. | Fast five-column-style logging and set tags/notes are proven; keeping a “no automatic change” simple path is legitimate. **Opportunity:** preserve Strong-like logging speed while adding optional transparent progression and flexible prescriptions. | Proprietary exercise media/visual presentation, required cloud account, copying its warm-up formula. |
| **Alpha Progression** | Progression recommendations for **each working set**, estimated 10RM model, planned rep target, available gym weights as a hard constraint, optional RIR target/logged RIR (or inferred RIR), same-plan-day vs last-workout reference setting, recommendations adapt intra-workout from logged sets, lighter same-weight/more-reps options when the next load is too big, deload marking, multiple gym profiles, offline recommendations, history/analytics, plan generator with periodisation/deloads. | Progression recommendations and much of programming are Pro; vendor-authored explanations with proprietary 10RM algorithm; mobile-only cloud-sync account; mostly strength/hypertrophy, not hybrid endurance scheduling; RIR when enabled requires an entry for every set. | **Best documented pattern to match:** targets per set, gym increments as a hard constraint, same-day vs last-session reference policy, recommend more reps rather than an unreasonable jump, explain why a weight went down, RIR optional. **Opportunity:** fully local/private, open deterministic rules, no paywall on basic logging, hybrid-aware recovery. | 10RM formula/algorithm, vendor marketing claims, visual bubbles/layout, paywall structure. |
| **Boostcamp** | 14,000+ programs (130+ coach-designed), free multi-week custom program builder with sets/reps/RPE/RPE range/%1RM targets, supersets, drop sets, warm-up templates, phases; free tracking/RPE/PRs/weekly report; Pro Auto Progression: linear for fixed reps, double progression for ranges, per-exercise step size and cadence, RPE above target holds weight, misses ease load via rep-max estimate; works only for user-loaded reps/weight (not %1RM, bodyweight, time/distance, AMRAP); 3 custom exercises free, unlimited Pro; community/social; cloud sync. | Auto Progression is Pro; closed rule details; cloud account/social; free advanced analytics limited; no hybrid running adaptation; percentage programs follow authored progression rather than Auto Progression; no per-set complex structures beyond drop/warm-up/superset. | Good example of documenting a bounded rule set (linear + double, cadence, step size, RPE brake, no autoreg on %/time/bodyweight) and setting honest scope. **Opportunity:** support %/bodyweight/time/distance with explicit rule and evidence; local-first/private; hybrid load. | Coach program catalog/content, social/community feed, UI, algorithm copy. |
| **Liftosaur** | Open-source (AGPL-3.0) scriptable strength tracker; programs as plain text with `liftoscript`; built-in linear (`lp`), double (`dp`), sum-of-reps and custom scripts with persistent state variables; custom per-exercise progression that runs on finish and rewrites program text; progression preview before commit and Suppress-once; per-set RPE/AMRAP/ask-weight; unilateral per-side logging; equipment/gym profiles including plates/bars; rounded plates with “Why is the weight adjusted?” sheet; variation ladders; timeline/state editing; many built-in programs. | Scripting language has a learning curve and is strength-centric; not designed as a hybrid strength+running/recovery coach; community/coach account ecosystem; complex custom scripts are powerful but not beginner-friendly; AGPL obligations for reuse. | **Strong pattern for trust:** show what the rule will do before/when finishing, preview changes, allow “suppress once”, explain a rounded weight with exact math/plates, and make progression deterministic/testable. **OpenHybrid should not** expose a full scripting language to mainstream athletes; offer bounded configurable policies instead. | Liftoscript source code/text format, UI assets, program text/community content, direct code reuse without AGPL review. |
| **KeyLifts** | Focused percentage-based strength tracker for 5/3/1 and related systems; 170+ templates across 5/3/1, GZCL, nSuns, Tactical Barbell, Starting Strength; automatic weights from a training max; custom percentage builder 1–52 weeks controlling exercises/sets/reps/percentages; AMRAP, Joker sets, Myo Reps and assistance work; plate/increment rounding; workout history/statistics; Apple Watch/Android/iOS; first four workouts free then Pro. | Narrow to percentage/5/3/1-style strength; template-driven rather than general strength+hypertrophy+hybrid; paid subscription after trial; cloud/account sync; limited auto-progression beyond training-max/percentage model; no hybrid endurance planning. | **Training max should be first-class:** entered once, displayed with its source, percentage sets show computed load and rounding, progression at cycle boundaries. **Opportunity:** make TM transparent/editable and not tied only to 5/3/1 templates; generic percentage/top-set rules; local-first/hybrid. | Template program text, brand/UI, paid model, proprietary calculations if any. |
| **RP Hypertrophy** | Hypertrophy-focused app with 100+ premade plans, custom mesocycle builder and Meso Builder targeting prioritized muscles; planned weekly weight/rep targets; adjusts training based on pump, soreness and workload feedback; fully customizable workouts; large technique video library; optional deload; subscription bundle with RP Diet. | Hypertrophy/bodybuilding scope, not powerlifting peaking or hybrid running; proprietary algorithm and feedback scores; subscription; cloud account; video-heavy; strong vendor persona/marketing claims. | **Volume-accumulation/intensification and subjective feedback** are useful concepts, but should be optional and explainable; mesocycle planning per muscle priority is a possible later extension. **Opportunity:** transparent volume landmarks/credits already exist in OpenHybrid; connect them to configurable accumulation/intensification rules without opaque scores. | Proprietary mesocycle algorithm, videos/imagery, marketing claims, bodybuilder-specific scoring. |
| **Fitbod** | Algorithmic workout planner: generates daily strength workouts from goals, experience, available equipment/gym profile and workout length; progressive overload based on recent performance; estimates strength and schedules muscle groups considering recent recovery; swap/replace exercises; exercise library/videos; integrations (Apple Health, Strava, etc.); subscription; states recovery/fatigue estimates are not physiological measurements. | Generated-workout model rather than a user-authored advanced program; proprietary algorithm/“workout intelligence” opaque; subscription; cloud/account; daily generation can feel less suitable for athletes following a specific periodized plan; not hybrid sports-specific programming. | **Recovery-aware exercise selection** and explicit equipment constraints are useful; honesty about estimates matters. **Opportunity:** let advanced athletes own the plan and see exactly why a load/exercise changes; keep recovery as advisory layer over their program rather than replacing the program. | Proprietary workout generation algorithm, “millions of workouts” marketing claims, UI/imagery. |
| **MacroFactor Workouts** | Rule-based Smart Progression (explicitly “not generative AI”): adjusts weights/reps during programs from performance, RIR targets and rep ranges; complete program generator by goal/equipment/time/multiple gym profiles; fully editable program builder; tracker covers rest, drop sets, RIR, failure sets, partials, myoreps, left/right weights/reps, smart warm-up suggestions, plate calculator, exercise swaps; RIR targets/tracking documented in the app's feature list and help articles; 900+ exercises; charts/PRs; no ads/privacy-first claim; paid trial; separate nutrition app. | Paid subscription; separate product from MacroFactor Nutrition; no hybrid running/routing; no import of past workout history (only approved program spreadsheets); program generation initially strength/hypertrophy focused; RIR recommended for progression evaluation; cloud account; proprietary rule weights. | **Closest competitor framing to this milestone:** rule-based not AI, editable programs, multiple gyms, smart progression, per-set advanced set tracking (partials/myoreps), privacy claims. **OpenHybrid differentiators:** fully offline/local-first no account, hybrid running+strength, recovery/readiness, transparent open rules and data portability. | Exact Smart Progression rule weights/algorithm, UI/layout, exercise media, proprietary program files. |
| **JuggernautAI** | Strength/powerlifting programming app; generates and adjusts a strength program based on logged performance/recovery with RPE-based autoregulation and sticking-point analysis; app-store subscription; coaching content ecosystem. | Proprietary AI-branded coaching/algorithm; strength-focused (powerlifting); subscription/account; opaque adaptation; less suitable as an open local-first hybrid tool. | RPE autoregulation and sticking-point review are relevant; OpenHybrid should keep adjustments explainable, bounded and athlete-controlled. **Opportunity:** transparent deterministic alternative to opaque “AI” strength coaching. | Proprietary AI model, branding, coaching content, UI. |
| **Adjacent hybrid/endurance: Runna, Garmin Daily Suggested Workouts** | Runna: personalised running plans, missed-run/race-date adaptation, strength/mobility support, watch integration, coach chat; Garmin: readiness/HRV/load-aware daily run/ride suggestions, event-aware taper, manual override/dismiss. | Running-first or hardware/proprietary ecosystem; no detailed strength set programming; cloud/account or watch-dependent; algorithm opacity; ACWR/readiness claims need caution. | Event/race awareness, explicit schedule adaptation and readiness-context are established UX patterns; OpenHybrid already has local schedule/return/readiness—connect them to recommendations without letting recovery overwrite the athlete’s program. | Proprietary plan generation, chat coaching, Garmin/Firstbeat algorithms/UI. |

## B. Sources (official/public; checked 25 Dec 2026)

**Hevy**
- Exercise Programming Options (per-set weight, reps, rep ranges, time, set types, supersets, notes, RPE): <https://www.hevyapp.com/features/exercise-programming-options>
- Hevy Trainer / Workout Plan Generator (program generation, automatic adjustments, swaps, injury exclusions, deload every 6 weeks ~40% weight drop): <https://www.hevyapp.com/features/workout-plan-generator>
- Trainer help article snippets indexed by search: “increases once you reach the top of the assigned rep range for every set in a single workout” — <https://help.hevyapp.com/hc/en-us/articles/45793537203991-How-does-progressive-overload-work-in-Hevy-Trainer> (page returned 403 to automated fetch; wording quoted from search index; verify manually before external use).

**Strong**
- Official site feature summary: <https://strong.app> (timed out on 25 Dec fetch; public feature list cached in search results).
- Warm-up Calculator help: <https://help.strongapp.io/article/171-warm-up-calculator>
- Set tag help: <https://help.strongapp.io/article/166-set-tags>

**Alpha Progression**
- How progression recommendations work (set-level targets, 10RM estimate, available weights, RIR, reference workout, worked examples, offline): <https://alphaprogression.com/en/blog/alpha-progression-progression-recommendations>
- Glossary/progression recommendations and deloads: <https://alphaprogression.com/en/glossary/progression-recommendations>
- Complete guide: <https://alphaprogression.com/en/blog/alpha-progression-guide>

**Boostcamp**
- Features/free vs Pro: <https://boostcamp.app/features>
- Auto Progression (linear/double, step size, cadence, RPE brake, scope exclusions, worked examples): <https://boostcamp.app/features/auto-progression>
- Program builder: <https://boostcamp.app/features/program-builder>

**Liftosaur**
- Progressions and State (linear/double/sum/custom, preview, suppress-once, rounding “why adjusted”, equipment/gyms): <https://liftosaur.com/features/progressions>
- Set types: AMRAP, RPE, ask-weight, unilateral per-side: <https://liftosaur.com/features/set-types>
- Documentation: <https://liftosaur.com/doc>

**KeyLifts**
- Product/features/pricing: <https://keylifts.com/product>
- Template/percentage/5-3-1 guides: <https://keylifts.com/templates>

**RP Hypertrophy**
- Official app page (templates/meso builder/feedback-driven adjustments): <https://rpstrength.com/pages/hypertrophy-app>
- Progression article (RIR/volume progression example): <https://rpstrength.com/blogs/articles/progressing-for-hypertrophy>

**Fitbod**
- FAQs/help index (search-indexed; automated fetch returned 403): <https://fitbod.me/faqs>
- How Fitbod creates your workout: <https://help.fitbod.me/hc/en-us/articles/360004429814-How-Fitbod-Creates-Your-Workout>
- How Fitbod adapts as I get stronger: <https://help.fitbod.me/hc/en-us/articles/43492523917207-How-does-Fitbod-adapt-as-I-get-stronger>
- Muscle recovery context: <https://fitbod.me/blog/muscle-recovery>

**MacroFactor Workouts**
- Official Workouts page and FAQ (rule-based not generative AI, multiple gyms, set types, partials, myoreps, RIR, smart warm-ups, import limits, program builder): <https://macrofactor.com/workouts>
- Smart Progression help article indexed at <https://help.macrofactorapp.com/en/articles/305-understanding-and-using-smart-progressions> (fetch 404 on 25 Dec; search index wording used; verify live before external publication).

**JuggernautAI**
- Official site: <https://juggernautai.app> (app store listing: <https://apps.apple.com/us/app/juggernautai/id1515756471>)

**Runna / Garmin (adjacent)**
- Runna features: <https://www.runna.com/features>
- Garmin support acute/chronic load: <https://support.garmin.com/en-US?faq=C6iHdy0SS05RkoSVbFz066>

## C. What OpenHybrid already matches or beats

1. **Local-first, account-free, private hybrid training.** None of the reviewed products combine strength + running/endurance + recovery + adaptive scheduling without an account/cloud. WebDAV in OpenHybrid is user-configured backup, not a backend.
2. **Evidence-honest ordinary logging.** Warm-up exclusion, shape-aware holds/carries (no invented reps), independent L/R sides, frozen calculation snapshots, setup/convention cohort records and no first-ever PR are stronger than most loggers and are already tested.
3. **Adaptive flexibility already shipped.** Schedule moves/skips/shifts, environments, substitutions with reasons, Fit-to-time, finish retention and Return-after-break are ahead of Strong/Hevy-style loggers and close to Runna’s adaptation UX across modalities.
4. **Transparent deterministic machinery.** `liftTarget`, strict validation, effort/fatigue guards, equipment ladders, return staging and recovery-aware holds are auditable offline; there is no external AI dependency.
5. **Offline/Android parity.** Same PWA/WebView app with local persistence, Android atomic mirror, optional file/remote backup and strict CSP—no forced account or proprietary hardware.

## D. Where competitors are ahead (real opportunities)

| Gap | Who demonstrates it | OpenHybrid opportunity / differentiator |
|---|---|---|
| Per-set weight/rep/range targets and set-specific guidance | Hevy, Alpha Progression, Liftosaur, Boostcamp builder, MacroFactor | Canonical per-set `PrescriptionSet` + set-plan builder; show per-set target and why; preserve simple straight-set flow |
| Visible progression rule preview/explanation at set/exercise level | Alpha Progression, Liftosaur, Boostcamp Auto Progression, MacroFactor | One `NextSessionRecommendation` object + explanation sheet (previous performance, next target, rule, evidence, rounding, recovery/return adjustment); no opaque score |
| Training max management and percentage workloads | KeyLifts, Liftosaur, Hevy %-based plans, Boostcamp %1RM | First-class TM entity with history/source, percent load resolution, rounding detail; generic beyond a single template |
| Advanced set structures (drop/rest-pause/myo/cluster) with correct accounting | MacroFactor, Liftosaur, KeyLifts (some), RP (methods) | First-class set structures with explicit volume/working-set/PR/e1RM/fatigue eligibility matrix—avoid double counting and preserve ordinary logs |
| Multiple gyms/machine identity beyond simple profile labels | Alpha Progression, MacroFactor, Liftosaur | Profile + machine/setup stable identity, environment-aware progression history and explanation of cross-gym uncomparability (fixes A1) |
| Rule-based not generative AI + privacy | MacroFactor claims rule-based/privacy-first; Liftosaur open source; OpenHybrid is local-first/open source | Publish deterministic rule specification, tests, no telemetry/account; let athletes inspect/export their rules/evidence |
| Hybrid awareness | Runna/Garmin (endurance), OpenHybrid already strength+running | Connect hard running/recovery/load context as an explicit advisory layer on next-session target, never silently rewriting program policy |
| Beginner simplicity with optional depth | Strong/Hevy logging speed; RP guided plans | Studio progressive disclosure: ordinary sets × reps by default; “Set plan”/“Progression” sheets only when wanted |
| Open formats and portability | Liftosaur plain-text/open, OpenHybrid local backup | Stable IDs, versioned export, lossless round-trip, documented migration; no lock-in |

## E. Differentiation principles (do not copy)

- Stay **offline-first, local-first, account-free, no telemetry, no remote AI**; no new backend or cloud dependency.
- Do **not** copy competitor names, visual layouts, icons, animation/media, program texts, algorithms or proprietary scoring. Implement original bounded rules and original Studio UI.
- Prefer **transparent deterministic heuristics** with evidence and uncertainty over proprietary scores or “AI” claims; keep scientific claims calibrated.
- Move slowly on **advanced set types**: they are useful for intermediate/advanced lifters but must not complicate the ordinary logger or inflate volume/PRs.
- Differentiate through **hybrid context + privacy + transparency + flexibility**, not by matching every Pro feature.
- Keep **one source of truth** for each metric/rule; expose rule options and previews rather than hidden automation.

## F. Competitive lessons distilled into design requirements

1. **Simple default must remain one screen and fast.** Hevy/Strong show what users expect from logging; advanced options belong in sheets/disclosures.
2. **Show the calculation, not just the number.** Alpha Progression/Liftosaur show why a weight changed, available weights, rounding, and what happens when the athlete under/over-performs.
3. **Rule-based progression can be explained in a compact rule card and examples.** Boostcamp/MacroFactor demonstrate linear/double/RIR braking without needing generative AI.
4. **Training max needs to be visible and editable.** KeyLifts shows TM-centric programming is valuable; OpenHybrid’s J&T model currently has the calculation but not the connection.
5. **Gym/machine context matters practically.** Alpha Progression/MacroFactor treat available equipment as a constraint; OpenHybrid must fix environment comparability and expose cross-profile identity.
6. **Advanced sets require accounting rules.** Competitors let users log drops/partials/myoreps; OpenHybrid can differentiate by explicitly defining contribution and never inflating set counts/PRs.
7. **Preview and undo are expected.** Liftosaur suppress-once and Alpha/MacroFactor adjustments suggest show-before-write, apply-to-scope, undo, and never rewrite completed history.
8. **No dark patterns or pay-to-log.** OpenHybrid’s free/local-first approach is a differentiator; no paywall gating basic logging/progression.
