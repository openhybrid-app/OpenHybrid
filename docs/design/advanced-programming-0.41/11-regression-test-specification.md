# 11 — Regression and acceptance test specification

No production tests are added in this Phase 1 branch. This is the required test matrix for implementation approval and each milestone. Tests must be deterministic, synthetic, offline and must not weaken existing gates.

## A. Test layers and commands

| Layer | Owner / location | What it proves |
|---|---|---|
| Pure unit/model tests | `tests/*.test.js` (Node test runner) | Deterministic rules, validation, normalization, migration, merge, snapshots, contribution matrix, policy precedence, rounding/TM |
| Fixture/model regression | `tests/fixtures/*`, helper builders | Worked scenarios in [`08`](08-worked-calculation-examples.md) become named fixtures with exact expected outputs |
| jsdom/smoke/static gates | `npm run typecheck`, `npm run smoke`, module graph/CSP/allowlist/precache/theme/version guards | Wiring, no orphan modules, CSP/offline, theme literal ratchet |
| Real-Chromium browser checks | `scripts/*-browser-check.mjs` in the single inventory (`scripts/lib/browser-check-inventory.mjs`) | Actual UI interactions at 320/390/412/820/1440, Light/Studio/AMOLED, large text, keyboard, focus, geometry, offline, save failure, Undo |
| Performance | `scripts/performance-baseline.mjs` + new large-history fixture | Cold load/render/evaluate budgets with 3 years synthetic history |
| Android | existing Gradle tests/lint/assemble/instrumentation + JS mirror tests | Full-state mirror/serialization works with v24; no new native requirements |

Commands before commit/PR for implementation PRs: focused `node --test tests/<file>.js` during work; `npm run verify`; `npm run preflight` (verify + all 94+ browser checks; new checks added to the inventory) for high-risk M1/M5/M8 work; `npm run build-id:gen` and `npm run precache:gen` whenever shipped HTML/CSS/JS/assets/notices change (never expected for this docs-only branch); `npm run version:check`; plus exact-head CI gates. This Phase 1 branch remains docs-only and must not modify version/schema/shipped files.

## B. Unit/regression test files to add or extend

| File (proposed) | Cases |
|---|---|
| `tests/prescription_model.test.js` | Normalize legacy program/day/lift/target to blocks/sets; legacy scalar expands to N homogeneous sets; legacy fields preserved; deload expansion floors at 2; invalid shapes/targets rejected; bounds; deterministic IDs; duplicates and unknown keys; plan JSON v2 legacy plan still parses. |
| `tests/prescription_resolve.test.js` | Precedence: set override > block/day > program > exercise > global > default; week override vs plan; source/chain labels; percentage/TM resolution; relative top-set/back-off reference ordering/cycle rejection; missing TM returns needs-training-max not 0/NaN; shape/time/distance exact; effort resolution; tempo/rest propagation to materialised rows. |
| `tests/prescription_snapshot.test.js` | Snapshot captured once at session start; program edits/TM edits after snapshot do not change snapshot/targets; historical receipt uses snapshot/date; legacy week gets legacy-unknown status; no rewrite on migration; Undo/restore exact; repeated block snapshot identity. |
| `tests/set_structures.test.js` | Set plan builder expansion for all classes: straight, warm-up, top, back-off, ascending/descending/reverse pyramid, drop chain (% of parent), percentage drop, rest-pause, myo-reps, cluster, AMRAP, failure, timed/isometric, distance; segments stored/validated; individual rest/tempo/effort/load/notes; per-set progress eligibility; supersets/tri/giant/circuit grouping with repeated blocks; no duplicate IDs; invalid combinations rejected; row materialisation keys/order complete. |
| `tests/set_accounting.test.js` | Contribution matrix: warm-up 0 excluded; straight/top/back-off 1; drop chain 1 set-equivalent + actual volume once; legacy type D preserved legacy accounting for old analytics, excluded from new progression; rest-pause/myo/cluster 1 set-equivalent, tonnage sums segments once, e1RM not summed; AMRAP/failure; timed/distance tonnage 0 but working set/records; supersets no extra counting; independent sides both completed=1/partial=0; bodyweight/assisted tonnage 0, e1RM no; legacy straight sets byte-identical volume/working sets/PRs; no double counting across recap/analytics/share/muscle credits. |
| `tests/progression_policy.test.js` | Policy normalization/defaults/custom policies/version; inheritance and invalid fallback with report; all methods/recipes: manual, linear, rep/rep-first, double, triple, autoregulated RIR/RPE, percentage, training-max, top-set-backoff, volume-accumulation, time, distance, bodyweight, weighted-calisthenics, assisted; configurable deload rule + effort/volume/load controls; 5/3/1-style, Greyskull-style, hypertrophy range, percentage block recipes as original configs. |
| `tests/progression_evidence.test.js` (extend existing) | Comparable filtering: activation/program scope, day/slot, canonical identity/aliases/custom, setup bucket, environment bucket (fix A1), machine/setup identity, substitutions/origin, legacy unstamped policy, adapted/return/reduced exclusion, unfinished/partial/incomplete side, extra/missing sets, target mismatch, tr/snapshot compatibility, uniform load/convention/cohort, date ordering, effort validation single owner (fix A7), confidence labels, missing/invalid/conflict neutral. |
| `tests/progression_evaluator.test.js` (extend `adaptive_progression`, `progression_consistency`, `progression_evidence`, `engine` or replace via compatibility suite) | All scenarios in `08` with exact outputs; guard precedence order; repeated stall; hard effort/failure; goal buffers; equipment guards `legacy-ratio`/`absolute`/`total-load-ratio`/`none`; ladder cap; plates; display-unit rounding; requested/applied record; reset reps floor; AMRAP min/cap; top-set percentage recalculation; deload resume policies; return thresholds 14/15/41/42; baseline/needs-input/unavailable outcomes; no mutation; injection of dates; malformed injected objects fail closed. |
| `tests/progression_golden_parity.test.js` | Generate/compare old vs new outputs on legacy fixtures for straight sets/styles/effort/returns/deload/equipment ladders; intentional differences must be listed explicitly (A1/A2/A7/A8 and approved policy changes), no unlisted diff. |
| `tests/training_max.test.js` | TM record validation/immutability/dates/sources; active selection per exercise/setup/environment/global; no fallback across setups/exercises/machines; effective date; program/block override; update via manual/test/rule preview; TM never auto-derived from e1RM/first set; snapshot preserves used TM; UI model rows/dependency list. |
| `tests/recommendation_object.test.js` | `NextSessionRecommendation` schema/actions/status/confidence/reason codes/evidence/adjustments/rounding/explanation; one object used by cockpit/preview/Home/recap/stall list; no divergent values; override session scoping/expiry/clear; explanation deterministic; no recommendations persisted onto program; historical receipt stable across later sessions. |
| `tests/recovery_return_deload_recommendation.test.js` | Recovery watch/high holds increase only (never silent reduce), opt-out, explanation names source/what clears; hybrid hard-running context; return 14/15/42; planned/applied/custom deload context precedence; deload completion resume policies; reduced/illness context exclusion; missed sessions don't advance; no medical claims copy guard; lighter week preview/apply/undo only untouched future week. |
| `tests/repeated_blocks_history.test.js` | Repeated exercise blocks in a plan/session/history/recap/share/CSV; analytics aggregate canonical exercise; blocks remain distinct in history; editing saved preserves identity/snapshot; deletion/Undo; copy/duplicate day/week IDs; routines preserve structure or report omissions; archived/numeric/session week adapter equivalence. |
| `tests/set_program_modes.test.js` | Unilateral/paired/independent sides with set plan; bodyweight/assisted/weighted/banded with per-set loads; timed/isometric/distance; rest precedence per-set > warmup > AMRAP > plan > exercise > tier; superset group rest with structures; tempo/effort per set; notes/alternatives; deload interactions; no fake load/volume/PR. |
| `tests/progression_migration_compat.test.js` (or extend `state_migrations`, `import_*`, `backup_*`, `program_json`) | v23→v24 preserves all old fields/archives byte-identical; new defaults; malformed repaired/report; idempotence-ish (state already v24 skipped); plan export/import v1/v2 legacy + v3 new; no personal TMs in shared plan/routine; adjustment report; backups compact/comprehensive include new fields; encrypted roundtrip; merge local wins/dedupe/caps/report; restore replace/migration/recovery gate; split storage/slices; Android mirror JS; CSV export/import compatibility; old backups readable. |
| `tests/progression_performance.test.js` | Evidence index correctness/invalidation on save/edit/import/delete; 3-year synthetic fixture (~600 sessions/20k sets/30 exercises/6 environments) lookup/evaluate within budget; cold boot non-regression; repeated blocks index; no O(n²) in trend/stall/PR paths; memory/serialized state bounds. |
| UI/model tests (`tests/progression_ux_models.test.js` etc.) | Pure view models for set builder/target sheet/rule preview/TM manager/weekly preview/progression history/next target/explanation/stall/deload/recap; wording source labels, unit formatting, empty/error/needs-TM states, copy guard (no medical claims), suggested target fills blanks only. |
| Destination/doc guards | `tests/destination_registry.test.js` for any new intents/screens; `doc_facts`/`doc_links` if counts/entry docs change; `type_scale`/theme/token/contrast guards if CSS added. |

## C. Worked-scenario fixture assertions (required exact expectations)

Create a table-driven fixture (`tests/fixtures/progression-scenarios.mjs`, synthetic only) covering `08` items 1–23 with at minimum:

| Scenario ID | Key assertions |
|---|---|
| S01 bench 105×5,5,4,4 | action increase-reps; targets 105×5; no load change; explanation names lowest set; goal not jumped; fallback hard/partial/equipment. |
| S02 squat 120×5,3,3 | action increase-reps; target 120×4; fallback linear/hard. |
| S03 dumbbell cap 30 | maintain/equipment-cap; no 32.5; requested 32.5 blocked; alternatives; repProgression config variant. |
| S04 dumbbell +2.5/hand | allowed with `absolute`/owned 25→27.5; legacy guard 20→22.5 held; volume double for basis each; e1RM per-hand. |
| S05 machine stack | 50→55 owned rung regardless global 2.5; rounding record; cap alternative. |
| S06 different machines | environment mismatch → baseline/insufficient; no 55 from Gym B; legacy policy behaviour explicit. |
| S07 bodyweight pull-ups | 3×10→3×11 reps; tonnage 0; no fake load/e1RM; ceiling/transition. |
| S08 weighted pull-ups | added 10→12.5 allowed with total-load guard/bodyweight 80; legacy ratio holds; fallback unknown bodyweight. |
| S09 assisted pull-ups | assist 20→17.5; band H→M/L→none; 0 assist→reps; no records; missing/override. |
| S10 8–12 double | 12,11,10→target 11 at 60; all 12→62.5×8; 12,12,11→target 12; hard hold. |
| S11 top set + % backoffs | top 105×5→107.5×5; backoff 89.25→90 and next 91.375→92.5; TM cycle variant; missing TM needs-input; backoff failure policy; contribution counts. |
| S12 failed AMRAP | 102.5×4 vs min 5→maintain/repeat 102.5×5, no TM update; failure hold; success 102.5×7→policy outcome cap/min; over-cap; unsupported prose. |
| S13 repeated stalls | 3 misses span 14 days no e1RM progress→review-volume; hard/fatigue→reduce to 97.5 (or no-lighter fallback); improving reps not stall; 1 miss not stall. |
| S14 return after two weeks | 14 normal; 15 ease-back hold/rebuild reps; 42 restart; imported-only no break; deload avoids double; override. |
| S15 illness reduced | reduced sessions excluded; last clean 15 days→ease-back 100×5; light logs not evidence; no medical copy; fallback no flag/unflagged mismatch; >42 restart. |
| S16 deload completion | planned deload halves/optionally load −10%; deload excluded; next week 102.5×5 (resume-progression) vs 100×5 (resume-same-load); incomplete deload; no double deload; recovery hold override. |
| S17 missed workouts | 21-day gap→ease-back hold 100×5; missed sessions don't advance/fabricate; 13-day gap normal; skipped/moved schedule only; no fake data. |
| S18 exercise replacement | new identity baseline; old bench PR/history unchanged; swap origin incomparable; no auto load transfer; return to old exercise gap/evidence; routine/plan copy. |
| S19 time-limited | adapted excluded default; trimmed sets → maintain/repeat; anchors-intact config variant; impossible window refusal; history Adapted badge; no stall penalty. |
| S20 program changes | new activation baseline; archived old weeks preserved; PR all-time still visible; resume old activation context; edited target mismatch new baseline; target compatibility. |
| S21 alternating gyms | Home 80×5→82.5 at Home; Commercial 100×5→102.5 at Commercial; no cross comparison; logger/preview/cockpit agree; unstamped legacy policy. |
| S22 hard running | watch/high holds 100×5 with adjustment; no program/TM mutation; easy run/no caution→102.5; stale/missing data neutral; override recorded; deload separate; no medical claims. |
| S23 recipes | 5/3/1-style TM 120→week % loads/rounding/cycle preview; Greyskull linear/AMRAP/reset preview; hypertrophy triple add-set→load; percentage block loads/rounding; timed/distance 45→50s / 40→42m. |

## D. Browser/interaction tests (new checks added to inventory; no orphan manual gates)

Use synthetic fixture and existing browser runtime; each check covers geometry, focus, states, actual interactions (not only DOM strings):

1. **Program editor advanced:** Plans → edit → target sheet → Set plan → add top/back-off/drop/rest-pause; per-set rest/tempo/effort/notes; validation; Save/Cancel (Cancel zero writes; Save persists/reloads); Undo; scope week override; repeated exercise block; 320/390/412/820/1440/200%/Light/Studio/AMOLED; no horizontal overflow; 44px targets; modal focus/Back.
2. **Policy sheet + weekly preview:** choose method, customize step/effort/cadence, live example updates; inherit/reset; preview weeks before/after, completed weeks kept; apply/Undo; invalid/unsupported shape message; save failure rollback; reload.
3. **Training max:** add/edit/effective date/source/unit kg-lb; dependency usage; missing TM warnings; new record preserves history/snapshot; cancel no writes; import/merge roundtrip UI; search/settings link/Back.
4. **Exercise progression history:** timeline with clean/held/adapted/reduced/different-gym/deload/partial rows; filters; historical Why frozen after later session; empty state; keyboard/Back/focus; 390/820 geometry.
5. **Cockpit advanced logging:** ordinary straight-set session unchanged tap count/visual; advanced top/back-off/drop/rest-pause rows log segments/results; per-set rest/tempo/effort; suggestion fills blanks only, no auto complete; save failure/retry; reload mid-set/draft flush; Finish/Undo; receipt next-time rows + Why; no double count on recap/History.
6. **Explanation/override:** Why opens sheet, result/last time/why/equipment/recovery/return/deload/adapted variants; Use target fills blanks; Adjust this session persists override/reload/expiry/clear; Make default writes exercise preference only after confirm; Edit rule opens scoped policy; focus return; 320/200%/dark/light.
7. **Stall/deload:** repeated stalls evidence sheet at 390/320/200%; reduce-load/action preview/apply/undo; deload preview/apply/undo only untouched week; completed deload receipt/next target; no writes on cancel; block review integration.
8. **Backup/migration/offline:** v23 synthetic state upgrade → new fields/defaults, old workouts/PRs/archives unchanged, old UI paths work; export/encrypt/restore roundtrip includes TMs/plans/snapshots; merge preview/report/cancel; offline cold load; split storage slices; Android Shell smoke (where CI emulator available).
9. **Accessibility/geometry sweep:** target sizes, names/roles, keyboard-only, screen-reader labels for set structure/explanation, focus trap/return, 44px, safe areas, no overlap at 320/390/412/820/1440, Light/Studio/AMOLED, 200% text; reduced motion; theme contrast audit baseline update if new UI colors (should not need new colors).

## E. Acceptance criteria mapping

| Criterion | Verification |
|---|---|
| AC1 Straight-set beginner can create plan with sets×reps and complete workout with no mention of progression concepts | Existing program-editor/cockpit browser checks unchanged + new regression; snapshot/AX copy review; default simple path test |
| AC2 Advanced set structures can be authored, executed, corrected and retain prescription snapshot; volume/working sets/PR/e1RM/progression accounting matches matrix without double counting | `set_structures`, `set_accounting`, `prescription_snapshot`, `repeated_blocks_history`, cockpit/recap browser checks |
| AC3 One progression engine supports configured policies/precedence and all worked scenarios deterministically | `progression_policy`, `progression_evaluator`, golden parity, scenario fixtures S01–S23 |
| AC4 Next target is identical across cockpit/Train/Home/receipt/stall list; explanation shows previous/target/rule/evidence/rounding/override; recovery hold does not rewrite policy | `recommendation_object`, `recovery_return_deload_recommendation`, browser explanation/cockpit/preview checks |
| AC5 History retains what was prescribed/performed; program edits/migrations never rewrite past records; repeated blocks/legacy adapters readable | `prescription_snapshot`, `progression_migration_compat`, migration/backup/import tests, browser migration/restore |
| AC6 Offline/local-first/no new dependency/network/permissions; backups include new fields and restore old data | `backup_*`, `import_*`, CSP/allowlist/module graph/precache/perf tests, offline browser check, Android tests |
| AC7 Accessible Studio surfaces at required viewports/themes/text sizes, 44px targets, keyboard/Back/focus | Geometry/AX browser checks, `contrast:audit`, `tap:map` for new controls, visual gallery inspection |
| AC8 Performance with 3-year history and large imported state within budget; no O(n²) regression | `progression_performance`, performance baseline; browser timing |
| AC9 Verification gates: `npm run verify`, full browser suite, Android tests, privacy checks, exact-head CI green | Implementation report with commands/evidence; this Phase 1 package records docs-only baseline verification in `16` |

## F. Existing tests that must stay green (non-exhaustive anchors)

`engine.test.js`, `adaptive_progression.test.js`, `progression_consistency.test.js`, `progression_evidence.test.js`, `progression_preferences.test.js`, `equipment_profiles.test.js`, `equipment_environments.test.js`, `exercise_setups.test.js`, `warmup_ramp.test.js`, `set_utils.test.js`, `set_calculator.test.js`, `m3_conventions_sides.test.js`, `m3_historical_corrections.test.js`, `m3_portability.test.js`, `workout_logging.test.js`, `workout_correctness.test.js`, `session_completion_policy.test.js`, `time_adaptation.test.js`, `return_to_training.test.js`, `substitution_engine.test.js`, `adaptive_schedule.test.js`, `block_review.test.js`, `block_deload.test.js`, `deload_consistency.test.js`, `builder_progression.test.js`, `builder_progression_shapes.test.js`, `program_editor*.test.js`, `program_json.test.js`, `program_isolation.test.js`, `routines_model.test.js`, `state_migrations.test.js`, `import_*.test.js`, `backup_*.test.js`, `export_service.test.js`, `pr_index.test.js`, `strength_records.test.js`, `e1rm_correctness.test.js`, `set_records.test.js`, `progress_comparability.test.js`, `weekly_aggregate`/`cross_surface_weekly_progress`, `destination_registry.test.js`, `doc_facts.test.js`, `doc_links.test.js`, `runtime_graph_hygiene.test.js`, `web_root_allowlist.test.js`, `csp_vendored_runtime.test.js`, `precache_manifest.test.js`, `phase2_reliability.test.js`, `phase4b_regressions.test.js`, `smoke.mjs`, and all 94+ browser checks in the single inventory.

## G. Evidence rules for implementation PRs

- No flaky/timeout bypass: record failures, rerun isolated, state cause; do not weaken checks.
- Visual evidence must be real Chromium captures with synthetic data at required viewports/themes/text scales, inspected; screenshots not proof of interaction — pair with browser assertions.
- Update docs/contracts alongside owning code; no new parallel tracker.
- This Phase 1 branch adds no production tests/code; its docs/prototype checks are recorded in `16-verification-evidence.md`.
