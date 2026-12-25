# 11 — Regression and acceptance test specification (post-review)

No production tests/code are added to the Phase 1 docs branch. The authorised **M1 pure foundation** is implemented and tested on its separate stacked draft branch, isolated from production writes/UI/schema. The full matrix below remains the gate for later milestones and release.

## A. Test layers and commands

| Layer | Owner / location | What it proves |
|---|---|---|
| M1 pure contract tests | `tests/m1_*.test.js` on the M1 stacked branch | Identity/occurrence rules, canonical model/bounds, legacy adapters, resolution/snapshots, rounding/effort/accounting, evidence comparability, policy precedence/truth tables, worked scenarios, training max, isolated migration rehearsal, multi-year performance |
| Future pure unit/model tests | `tests/*.test.js` | Remaining production integration contracts as milestones land |
| Fixture/model regression | `tests/fixtures/*`, helper builders | Worked scenarios S01–S23 become named deterministic fixtures with exact expected outputs |
| Static/smoke gates | `npm run typecheck`, `npm run verify`, module graph/CSP/allowlist/precache/theme guards | No orphan imports, no production schema/UI changes in M1, theme/version integrity |
| Real-Chromium browser checks | `scripts/lib/browser-check-inventory.mjs` check scripts | Actual UI interactions at 320/390/412/820/1440, Light/Studio/AMOLED, large text, keyboard/focus, geometry, offline, save failure, Undo — required when UI/storage integration begins |
| Performance | `scripts/performance-baseline.mjs` + M1 synthetic history test | M1 evidence/evaluator scale; later cold load/render/evaluate budgets with 3-year synthetic history |
| Android | Gradle tests/lint/assemble + JS mirror tests | Full-state mirror/serialization/restore when v24 persistence is enabled; no new native permissions/stores |

Commands: focused `node --test tests/m1_*.test.js` during M1; `npm run verify`; `npm run preflight` for high-risk production integration (M5/M8); `build-id:gen`/`precache:gen` only when shipped assets change (not for M1 dormant modules); `version:check`; privacy hooks; exact-head CI. M1 branch remains dormant: no production migration entry, no v24 persistence, no UI/default change.

## B. M1 executable test files (implemented on stacked branch)

| File | Required cases |
|---|---|
| `tests/m1_identity.test.js` | Valid/invalid/duplicate IDs; deterministic/random id factory; copy/remap; canonical plan duplicate id repair with report; session occurrence uniqueness; multiple sessions same day; scheduled occurrence determinism/repeat index; discard/restart/move/backdate/repeat identity rules; recommendation ID deterministic; override scope/expiry helper; collision retry failure path; restore/merge collision report. |
| `tests/m1_prescription_model.test.js` | Block/set/segment shapes, class/shape coherence, load/rep/effort target bounds, tempo/rest/note sanitization/caps, forward/cyclic percentage references rejected, repeated blocks distinct IDs, plan/day bounds, policy normalization/defaults/invalid skip, deload normalization (`autoApply:false`), training-max record validation. |
| `tests/m1_legacy_adapter_and_resolution.test.js` | Legacy straight sets expand to canonical sets; legacy week override/deload halving/time-distance/effort/tempo/notes/alternatives parity with `liftTarget`; legacy J&T/Shed readable without inventing structured roles; derived legacy mirror is non-authoritative/read-only; effective resolution source labels; percentage/relative/TM resolution; missing TM/reference `needs-input`; effort/rest/tempo inheritance; snapshot capture/deep-freeze/immutability across program/TM/equipment edits; multiple same-day snapshots independent; legacy week `legacy-unknown`; deterministic IDs/capture timestamps. |
| `tests/m1_rounding_effort_accounting.test.js` | Owned ladder next/previous/nearest tie-lower; dumbbell per-hand vs combined/basis; plate-buildable increases/nearest/tie-lower/infeasible cap; display-unit lb conversions; bodyweight/added/assisted/banding; weighted calisthenics total-load-ratio vs legacy ratio; step guard modes; unified effort reader malformed/out-of-range/non-half-step/RPE-only/conflicting pair/failure-conflict neutral; target evaluation coverage; final contribution matrix (warmup 0, ordinary/top/backoff 1, drop/rest-pause/myo/cluster parent 1 with segment volume once, no combined PR/e1RM, time/distance, bodyweight/assisted/banded, independent sides partial/complete, adapted/reduced, incomplete); legacy row accounting incl. legacy type D preserved exactly. |
| `tests/m1_evidence_policy_precedence.test.js` | Environment/setup/target/convention/date/slot filters; legacy fallback only opt-in and low confidence; adapted/reduced/deload/substitution skipped for older clean evidence; incomplete latest hard-block; return thresholds 14/15/41/42; evidence ordering/ties; policy precedence set > block > program > exercise > global > default with invalid candidate skip and chain; effort target precedence; **all 96 rows** of `18` guard truth table; all 20 stage E/F override/feasibility cells; override scope/expiry/original preservation/warnings/not-equipment-verified; deterministic recommendation ID. |
| `tests/m1_scenarios.test.js` | Executable fixtures for S01–S23 (including bench 105×5,5,4,4 and squat 120×5,3,3, dumbbell cap/step, machine stacks, different machines baseline, bodyweight/weighted/assisted, 8–12 double, top-set/back-off percentage/rounding/TM cycle preview, failed AMRAP, repeated stalls unrated/hard, return 15/42, reduced marker, deload completion/resume-same-load, missed workouts, exercise replacement, time-limited adapted, program changes/resumed activation, alternating gyms, hard-running recovery hold, recipe configs). Each asserts exact action/status/targets/policy source/equipment record/adjustments/warnings/explanation invariants. |
| `tests/m1_training_max_migration_perf.test.js` | TM record validation, active selection exact exercise/setup/environment/program scope/effective date/tie-break, no cross-scope fallback, append-only update/supersedes; isolated in-memory v23→v24 rehearsal: old fields/archives unchanged, active legacy draft untouched, corrupt/malformed repair report, idempotent/future-schema refusal, failure leaves input unmutated, multi-session occurrence records supported; multi-year synthetic history performance and deterministic repeated evaluation; audit echo/report of S01–S23 and truth-table counts. |
| `tests/runtime_graph_hygiene.test.js` (extended allowlist) | Explicitly classifies every new dormant M1 module as not reachable from app boot/precache; fails if production accidentally imports it or a new orphan appears. |

The M1 suite must also keep all existing 4,592 Node tests, typecheck, privacy, version, build-id, precache, workflow/theme guards and smoke green. No M1 module is imported by production.

## C. Worked-scenario fixture assertions (M1 + later UI)

| Scenario ID | Key assertions |
|---|---|
| S01 bench 105×5,5,4,4 | action `increase-reps`; targets 105×5; no load change; explanation names lowest set/goal context only; hard/partial/equipment fallbacks. |
| S02 squat 120×5,3,3 | action `increase-reps`; target 120×4; linear/hard fallbacks. |
| S03 dumbbell cap 30 | action `maintain` held `equipment-cap`; no 32.5; requested 32.5/applied 30 retained; repProgression opt-in variant. |
| S04 dumbbell +2.5/hand | allowed `absolute`/owned rung 25→27.5; legacy guard blocks 20→22.5; `each` total volume 1320 vs 1200; e1RM per-hand never doubled. |
| S05 machine stack | 50→55 owned rung regardless global 2.5; rounding record; stack cap holds. |
| S06 different machines | environment mismatch excluded → baseline/`insufficient-evidence`; no 55 from Gym B; legacy only opt-in low confidence. |
| S07 bodyweight pull-ups | 3×10→3×11 reps; tonnage 0; no fake load/e1RM; maxReps/ceiling fallback. |
| S08 weighted pull-ups | added 10→12.5 allowed with `total-load-ratio` and bodyweight 80; `legacy-ratio` blocks; cap/unknown bodyweight fallback; added-load tonnage only. |
| S09 assisted pull-ups | assist 20→17.5; band `H→M→L→none`; assist 0→reps; hard holds; missing setup baseline; no records/e1RM. |
| S10 8–12 double | 12,11,10→target 11 at 60; all12→62.5×8; 12,12,11→target 12; hard holds 60×12. |
| S11 top set + % backoffs | top 105×5→107.5×5; backoff 89.25→90 and next 91.375→92.5; tie-lower rule; TM cycle preview non-persisted; missing TM `needs-input`; all-working scope; contribution counts. |
| S12 failed AMRAP | 102.5×4 vs min5→`maintain` 102.5×5, no TM update, rule `amrap-min-miss`; success 7 reps→105×5; over-cap no extra step; unsupported prose `needs-input`. |
| S13 repeated stalls | 3 comparable misses span14 no e1RM progress→`reduce-volume` 2×5 @100; hard/fatigue→`reduce-weight` 97.5×5×3 or reduce-volume fallback; improving reps/e1RM not stall; one miss not stall. |
| S14 return after break | 14 normal; 15 ease-back `resume` hold+rebuild reps; 42 restart requires starting load; imported-only no break; deload no double. |
| S15 reduced marker | reduced sessions excluded with reason, last clean15 days→ease-back 100×5; light logs not evidence; unmarked mismatch not load-up; 42+ restart; no medical copy. |
| S16 deload completion | deload action held; deload excluded; next week increase 102.5×5 default resume-progression vs maintain 100×5 resume-same-load; incomplete/no double/recovery hold. |
| S17 missed workouts | 21-day gap→resume ease-back hold100×5; missed sessions don't advance/fabricate; 13-day normal; moved/skipped metadata only. |
| S18 exercise replacement | new identity baseline; old PR/history unchanged; swap origin incomparable; no auto load transfer; return old exercise gap/evidence. |
| S19 time-limited | adapted skipped to older clean evidence or baseline; never increase from adapted; actual completed sets count history/volume; no stall penalty; anchors-intact deferred/not in 0.41 default. |
| S20 program changes | new activation baseline; archives preserved; PR all-time visible; edited target mismatch new baseline; resumed activation uses A1 evidence + last clean training date across programs. |
| S21 alternating gyms | Home 80×5→82.5 Home (plate buildable); Commercial 100×5→102.5 Commercial; no cross comparison; all surfaces same; legacy opt-in low confidence. |
| S22 hard running | watch/high convert increase to maintain 100×5 with recovery-hold adjustment; no policy/TM write; easy/no caution→102.5; stale missing neutral; override preserved; deload separate. |
| S23 recipes | 5/3/1-style TM120→102.5×5 + TM preview; Greyskull configured linear + resetAfterMisses2/resetPercent10→90 preview; hypertrophy double/triple add-set/reset; percentage block 112.5×4 /120×3; timed 45→50s, distance40→42.0m. |

## D. Browser/interaction tests required when production UI/storage lands

1. Program editor/set plan: repeated blocks, set plans, validation, Save/Cancel zero writes, Undo, reload, 320/390/412/820/1440/200%, themes, 44px, focus/Back.
2. Policy/TM/weekly preview: inheritance, live example, missing TM, dependency usage, effective dates, preview/apply/undo, save failure rollback.
3. Exercise progression history: clean/adapted/reduced/different gym/deload/incomplete rows, filters, historical Why frozen after later sessions.
4. Cockpit advanced logging: ordinary path unchanged tap/keystroke; top/back-off/drop/rest-pause/segment logging; per-set rest/tempo/effort; suggestion fills blanks only; draft flush/save failure/retry; Finish/Undo/receipt/History no double count.
5. Explanation/override: all state variants, original+override+feasibility warning displayed, session expiry/restart clear, make-default explicit write, focus/Back/200% text.
6. Stall/deload: evidence and preview/apply/undo, no writes on cancel, block review integration.
7. Identity/migration/backup: multiple sessions same day, moved/backdated/restarted/repeated sessions, v23 backup migration/rehearsal, active draft preservation, corruption/quota/future schema, split storage/IndexedDB/Android mirror, merge/replace reports, shared exports exclude personal TM/setup stamps.
8. Accessibility/geometry sweep and contrast/tap audit.

## E. Acceptance criteria mapping

| Criterion | Verification |
|---|---|
| AC1 beginner sets×reps path unchanged, no progression jargon or extra steps | Existing browser tests; new regression/tap comparison when UI lands |
| AC2 complex structures authored/executed/corrected; matrix accounting exact; legacy kept | M1 set-accounting tests; later structure/cockpit/recap/History tests |
| AC3 one deterministic evaluator with all policies/precedence/guards | M1 policy/evidence/evaluator tests incl. 96-row table and S01–S23; later parity wrappers |
| AC4 one recommendation across surfaces; explanation and override preserve original/warnings | M1 recommendation/override tests; later cross-surface/browser checks |
| AC5 immutable occurrence identity/snapshots; multiple same-day/moved/backdated/repeated sessions; old history intact | M1 identity/snapshot/rehearsal tests; later migration/backup/storage integration |
| AC6 local-first/offline/no new dependency/permissions; backup/restore/mirror safe | Static/no-network checks; later browser/Android/migration tests |
| AC7 accessible Studio surfaces at all required viewports/themes/text scales | Corrected prototype gallery/geometry now; later production browser/contrast/tap gates |
| AC8 multi-year history within budget | M1 pure performance test; later production boot/render baseline |
| AC9 verify/privacy/browser/Android/exact-head CI green | M1 verify/CI; later full preflight/Android/exact-head release gates |

## F. Existing tests that must stay green

All baseline suites listed in the Phase 1 audit plus `runtime_graph_hygiene.test.js`, `web_root_allowlist.test.js`, `precache_manifest.test.js`, theme/contrast/type-scale/doc guards, smoke, and all 94+ browser checks when relevant. M1 adds tests only; it does not modify production behavior, schema, version or UI.

## G. Evidence rules

No flaky test may be hidden or weakened; failures must be investigated and reported honestly. Visual evidence must be real Chromium captures inspected visually, with synthetic data only. No production test is claimed as run when only isolated M1 tests ran.
