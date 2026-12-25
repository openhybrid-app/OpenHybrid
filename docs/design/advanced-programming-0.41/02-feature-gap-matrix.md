# 02 — Feature gap matrix and disposition

Legend: **KEEP** = working owner/surface, preserve; **EXTEND** = keep owner, add capability; **CONSOLIDATE** = remove duplicate path or unify under one owner; **CORRECT** = existing behaviour is wrong/reliability gap; **BUILD** = absent; **DEFER** = later release, not 0.41.0. Baseline = 0.40.0 (`8bbcd242`). This is a proposal for review, not an implementation scope expansion.

## A. Product capability matrix

| Requirement / capability | Current status (evidence) | Disposition | Proposed owner / change | Milestone |
|---|---|---|---|---|
| Program creation, copy, template, activate, edit days | Fully implemented (`program_builder.js`, `editor-model.js`, `program-json.js`, `activation.js`) | KEEP + EXTEND | Keep existing UX/routes; add block/set-plan advanced editor behind disclosure | M4 |
| Program-level progression shape (Simple: steady/volume/intensity) | Fully implemented for weekly sets/reps/labels (`programs/progression.js`) | EXTEND | Keep weekly modifier output; add load/TM/effort/block policy as optional fields resolved through canonical policy | M3/M4 |
| Weekly per-week targets + deload | Fully implemented narrow scope | EXTEND | Preserve weekly modifiers; deload rules become configurable preview (not silent rewrite) | M3/M4 |
| Routine creation from session/plan day, folder/category/note/JSON | Partially implemented | EXTEND | Keep routines as templates; support new prescription blocks/per-set plan only where explicitly preserved; add blank routine builder? **Defer full routine editor** unless owner requests | M4/later |
| Exercise-level prescription: sets/reps/rest/load/effort/shape/load identity | Fully implemented | KEEP | Keep fields; migrate into canonical `ExerciseBlock`/`SetPlan` model | M1 |
| Per-set independent prescription: weight, reps, range, %, RIR/RPE, rest, tempo, class, progression eligibility, notes | Missing generic (`setLiftTarget` drops `setPlan`; J&T roles only) | BUILD | `PrescriptionSet` canonical model + set builder; legacy scalar expands to homogeneous sets | M1/M2/M4 |
| Straight sets | Fully implemented | KEEP | Default expansion of simple target to N identical working sets; no UX change | M1 |
| Warm-up sets, logged + auto ramp | Fully implemented (ramp opt-in) | KEEP + EXTEND | Preserve auto ramp; add optional prescribed warm-up sets/ramp template in plan/routine; do not auto-generate against athlete's will | M2 |
| Warm-up sets in plan (OpenGym warmupRows) | Missing/inaccessible | EXTEND | Normalize imported `warmupRows` into `PrescriptionSet` warm-ups, preserve unknown/report adjustments | M2/M4 |
| Top sets & back-off sets | J&T only; no generic; T1 TM unwired | BUILD + CONSOLIDATE | Generic set roles + top-set/back-off progression policy; migrate J&T special model to same engine adapter | M2/M3 |
| Ascending pyramid | Missing | BUILD | Set plan rows + load anchors (absolute/% previous/±increment) | M2 |
| Descending pyramid | Missing | BUILD | Same set plan model; no separate engine | M2 |
| Reverse pyramid | Missing | BUILD | Same; top-set anchor + back-off offsets | M2 |
| Drop sets | Partially implemented (manual row only, counts full set) | EXTEND + CORRECT | First-class set structure `drop` attached to parent or segment; explicit contribution rules; percentage-based chain config | M2/M7 |
| Percentage-based drop sets | Missing | BUILD | `% of parent load` segments with rounding/display; optional per-segment rest | M2 |
| Rest-pause sets | Missing | BUILD | Set structure `restPause` with mini-rep segments and intra-rest; counts one cluster set unless configured | M2/M7 |
| Myo-reps | Missing (J&T label only) | BUILD | Activation + mini-sets structure; default non-progression anchor; label/volume rules | M2/M7 |
| Cluster sets | Missing | BUILD | Intra-set rest segments; e1RM uses max contiguous segment not total; counts one set | M2/M7 |
| AMRAP sets | Partially implemented (`type:'F'` only) | EXTEND | Explicit AMRAP target object (`minReps`, `cap?`, `failureFlag?`), anchor eligibility, progression policy (failed AMRAP requirement) | M2/M3 |
| Failure sets | Partially implemented (boolean flag) | EXTEND | Keep `failure` flag; set class `failure` presentation/target; distinguish "AMRAP to failure" vs "working set taken to failure"; effort evidence | M2/M3 |
| Timed sets / isometric holds | Fully implemented | KEEP + EXTEND | Preserve; canonical shape on each `PrescriptionSet`; progression duration/distance; add isometric set class/rest/notes; fix TI1 non-rep route | M1/M3 |
| Tempo prescriptions | Implemented in storage/import but not surfaced/executed | CORRECT + EXTEND | Store on `PrescriptionSet`; materialise onto row; show in cockpit/target/explanation; validate `d-d-d`; optional TUT note (not automatic progression) | M2/M5 |
| Individual set rest periods | Legacy/import-only; UI writes exercise override | EXTEND + CORRECT | `restSec` per `PrescriptionSet`; preserve precedence; allow per-set override in builder/logger while keeping exercise default one tap | M2/M5 |
| Supersets, tri-sets, giant sets, circuits | Generic groups of any size with group rest | EXTEND | Keep generic group mechanics; add explicit group kind/label metadata (`superset`/`triSet`/`giantSet`/`circuit`) for display/rounds; no duplicate timing engine | M2/M5 |
| Unilateral / independent sides | Fully implemented | KEEP | Preserve `loadBasis`/`sides`; per-set side prescription optional; volume/PR contribution rules unchanged | M1/M2 |
| Repeated exercise blocks in one workout | Missing (duplicate validation, name-keyed map) | BUILD | `blockId` + ordered blocks per day; storage/history adapter; aggregate analytics by exercise identity | M1/M5/M7 |
| RIR/RPE logging | Fully implemented per set | KEEP | Preserve scales/optionality; one effort normalizer; keep RPE display derived from RIR | M1 |
| RIR/RPE targets | Exercise-level only; no per-set targets; two readers disagree on invalid imports | EXTEND + CORRECT | `targetEffort` per set/block with inheritance; unify `readSetEffort`/`progressionEffortReading`; explain optional status | M1/M3/M6 |
| Manual progression | Partially (athlete logs actuals; no explicit "manual" policy) | EXTEND | Explicit `manual` progression policy: no automatic change, suggestions present previous only | M3 |
| Linear load progression | Fully implemented (TI1/adaptive, style `linear`) | CONSOLIDATE | One policy engine handles linear for all exercise classes; preserve outcomes where supported | M1/M3 |
| Rep progression | Fully implemented (double/rep-first style behaviors) | CONSOLIDATE | Same engine; make public policy options and bounds explicit | M1/M3 |
| Double progression | Fully implemented default | KEEP + CONSOLIDATE | Keep default behavior; one engine; add tests for all scenarios | M1/M3 |
| Triple progression | Missing | BUILD | Policy: reps → sets/volume → load (or configured order) with explicit guard | M3 |
| Percentage-based progression | J&T model only; TM unwired; generic static labels only | BUILD | `TrainingMax` entity, `%` load prescription, percentage progression schedule; per-lift TM history | M1/M3/M4 |
| Training-max progression | J&T model only, unwired | BUILD | Stored TM + update rule (manual/auto increment), preview/undo, TM snapshot in history | M1/M3/M4 |
| Top-set and back-off progression | J&T Block-2 live back-off only; no generic progression | BUILD + CONSOLIDATE | Top-set anchor policy + backoff load rule; J&T model migrated/adapter; progression evidence from top set | M2/M3 |
| RIR-based autoregulation | Partially (`autoregulated` + effort target; holds hard, easier may advance) | EXTEND + CONSOLIDATE | Explicit effort policy options (target range, adjust magnitude, failure rules, history confidence) within one engine | M3 |
| RPE-based autoregulation | Same stored scale as RIR; no distinct policy | EXTEND | One normalizer + display mode; RPE-based policy maps to same canonical RIR evidence; no duplicate engine | M3 |
| Dynamic load progression | Partially (load-up/hold/reduce; no daily readiness load scaling except hold) | EXTEND | Configurable policy primitive: load adjustment rules; recovery layer remains advisory hold, never silent rewrite | M3 |
| Volume accumulation | Partially (weekly modifier shape) | EXTEND | Progression primitive add/remove sets with ceilings and preview; distinct from per-exercise set plan | M3 |
| Accumulation/intensification blocks | Labels/weekly modifiers only | EXTEND | Block-level policy phases (volume/intensification/deload) with explicit config; existing weekly phases preserved | M3/M4 |
| Wave loading | Catalog label only (no computation) | DEFER/BUILD | Implement as ordered prescription variants of existing policy primitives; 0.42 candidate | later |
| Undulating periodisation | Catalog weekly reps only | DEFER | Session/day-specific policy schedule; 0.42 after canonical engine | later |
| Time-based progression | Fully implemented for non-barbell timed sets in adaptive path | CONSOLIDATE/EXTEND | Same policy engine + duration increment/ceiling; support barbell timed holds | M3 |
| Distance-based progression | Fully implemented non-barbell adaptive path | CONSOLIDATE | Same policy engine + distance increment/ceiling | M3 |
| Bodyweight calisthenics progression | Fully implemented rep progression in adaptive path | KEEP + EXTEND | Add weighted transition/added-load rule configurable; record reps baseline; no transfer across setups | M3 |
| Weighted calisthenics | Present as weighted with added load, but step ratio relative to added load blocks small jumps | CORRECT + EXTEND | Treat added load relative to system load (bodyweight when known) or explicit absolute step policy; setup identity | M3/M7 |
| Assisted exercises | Fully implemented reduce-assistance; bands/assist kg | KEEP + EXTEND | Preserve; configurable assistance step / band progression; explicit unassisted transition | M3 |
| Configurable progression & deload rules | Limited global step/style/goal/recovery; deload only halves sets | BUILD | `ProgressionPolicy` + `DeloadRule` with bounded schema, inheritance and preview/undo | M3/M4 |
| Global defaults / program / block / exercise / individual prescription precedence | Partially (style precedence exists for 4 styles; targets and effort separate; no policy at block/set level) | CONSOLIDATE + EXTEND | One resolver with documented order and source labels; existing precedence preserved | M1/M3 |
| Recommendations: increase weight/reps/add set/maintain/reduce weight/reduce volume/repeat previous/deload/resume/insufficient evidence | Partially (TI1/adaptive actions cover load/reps/hold/reduce load/review volume/return; no add set/repeat/deload action in unified output) | EXTEND + CONSOLIDATE | `NextSessionRecommendation` structured output and explanation; actions include all required outcomes | M6 |
| Explanation/why: previous performance, next target, rule, evidence, rounding, overrides | Partially rationale strings, `target-why`, no unified explanation sheet | BUILD + EXTEND | Structured `evidence[]`, `rule`, `rounding`, `adjustments`, explanation sheet; preserve visible rationale | M6 |
| Evidence quality: completed vs prescribed, missed reps, effort/failure, warm-ups, substitutions, equipment changes, machine differences, interruptions, incomplete, deload, unplanned, recovery, history quality | Partially (strict validation in two engines; gaps A1/A2/A7/A8; some cases covered) | CONSOLIDATE + CORRECT | One evidence builder rejects/holds with reason codes; environment/substitution/adapted included; confidence label | M1/M6 |
| Deloads: planned/applied/custom, recovery recommendation, configurable rules | Partially (phase resolver + halving + lighter week; no load/%/configurable deload, recovery suggestion not applied) | EXTEND | `DeloadRule`/preview/apply/undo; recommendation action `deload`; never silent; existing phase owner canonical | M3/M6/M7 |
| Training block reviews | Fully implemented current scope | EXTEND | Incorporate new progression outcomes/PR rules and structured evidence; optional configurable block window later | M7 |
| Recovery intelligence | Fully implemented as context | KEEP + EXTEND | Show as adjustment layer in recommendation; add explicit user-chosen reduced/illness context without medical inference | M6/M7 |
| Adaptive planning (schedule/missed, environments, substitutions, time-fit, retention, return) | Fully implemented current scope | KEEP + EXTEND | Integrate environment filter and session intent into recommendation; preserve all existing flows | M1/M5/M6 |
| Training history / exact records | Fully implemented | EXTEND | Add blockId/setId snapshots, per-set prescription snapshot, repeated block display; preserve archived data | M1/M5/M7 |
| Personal records | Fully implemented current shapes; advanced role handling undefined | EXTEND + CORRECT | Eligibility matrix for technique sets; preserve all current PR rules/baselines | M1/M7 |
| Estimated 1RM | Fully implemented eligible weighted reps | EXTEND | Same exclusion/cohort rules per set class; cluster uses contiguous segment; labels remain estimates | M1/M7 |
| Equipment profiles / increments / rounding | Profiles fully; environment comparability broken; step policy over-restrictive for some setups | CORRECT + EXTEND | Environment filter in all evaluators; per-setup/machine identity; explicit rounding record & configurable step policy; preserve kg canonical | M1/M3/M7 |
| Backup/restore/import/export/migration | Fully implemented | EXTEND | Schema v24 additive/migration with validation, backup coverage, merge, OHB/JSON, split slices, Android mirror, roundtrip | M8 |
| Exercise catalogue | Fully implemented | KEEP + EXTEND | Stable canonical IDs + custom IDs; imported metadata; no media; keep 5,718 entries/185 instruction sets counts updated only by owning docs | M1/M4 |
| Android/browser/offline/CSP | Fully implemented current posture | KEEP | No new dependency/remote/account/telemetry; docs-only prototypes isolated; regenerate precache/build-id only when shipped files change | all |
| Performance with years of history | Baseline scripts/tests exist; new indexes/snapshots need budget | EXTEND | Pre-index history by exercise/setup/environment/date for recommendation; avoid O(n²) full scans; benchmark 3+ years synthetic | M8 |
| Future self-hosted sync compatibility | No sync/backend (explicit non-goal) | DESIGN ONLY | Stable IDs, deterministic merge, versioned snapshots/export; no sync client in 0.41 | architecture |

## B. Required outcome checklist (objective)

| Objective | 0.40 baseline | 0.41 proposal |
|---|---|---|
| Program precisely how the athlete trains | Straight sets + weekly modifiers; exercise target sidecar; limited progression styles; J&T special-case | Canonical exercise blocks + per-set prescriptions, set structures, percentage/TM, configurable progression policies with inheritance/preview |
| Understand how each exercise progresses | Rationale strings, per-exercise preference, history/PR charts | Exercise progression history screen, rule/source labels, evidence, override/undo, configurable policy |
| Transparent, evidence-based next-session targets | Two evaluator paths + fallback; no unified object or explanation sheet; gaps A1–A9 | One deterministic `NextSessionRecommendation` with structured evidence, policy, rounding, confidence, fallback/hold reasons, explanation sheet |
| Preserve simplicity for ordinary users | Fast cockpit, simple sets×reps target sheet | Unchanged default path; all advanced controls behind “Set plan” / “Progression” disclosures; beginners never need terminology |
| Do not implement before approval | N/A | Phase 1 produces docs/prototypes/audit only; no production code/schema/version change |

## C. Explicitly not in 0.41.0 (recommended)

- Wave loading, undulating periodisation, full block auto-periodisation templates.
- Cross-device sync/accounts/cloud/backend; AI/LLM dependency; telemetry.
- Full circuit taxonomy semantics beyond metadata/display; automatic exercise generation.
- Running feature expansion (parked; preserve existing running).
- A general scripting language for athletes (Liftosaur-style); configurable policies + bounded advanced choices instead.
- Replacing every existing routine from old prescription shape all at once; migration is incremental, reversible and tested.

## D. Dependencies

```
M1 canonical prescription + identities + snapshot adapter
├── M2 advanced set programming (set plan, structures, contribution matrix)
├── M3 progression policy engine (one evaluator, policies, TM, deload)
│   ├── M4 editor integration (progressive disclosure)
│   ├── M5 execution & logging (per-set plan, rest/tempo, blocks)
│   └── M6 recommendation object + explanation sheet/overrides
│       └── M7 history/analytics/block integration
└── M8 migration/backup/import/accessibility/perf/verification gates (continuous + final)
```
