# 12 — Implementation sequence (post-review)

M1–M8 retained with refinements. Independent review conditionally approved Phase 1 and authorised **only** the corrective design/prototype pass plus isolated M1 pure foundations on a stacked draft branch. Each later milestone remains independently reviewable, testable and reversible; none ships until owner approval of the exact implementation PR. No production schema activation, UI integration or M2 work is authorised in this stage.

## M1 — Canonical prescription, identities and compatibility foundations (authorised, dormant)

**Goal:** executable pure foundations for the approved canonical model with zero production writes/UI/schema activation. Implemented on stacked draft branch based on corrected PR #34.

Scope delivered:
- Pure `js/prescription/`: `identity.js` (program/activation/scheduled occurrence/session occurrence/block/set/segment/performed IDs, recommendation ID, copy/collision/repair helpers), `model.js` (canonical block/set/segment/load/repetition/effort/policy/deload types, normalization, bounds), `legacy.js` (read-only legacy program/week/target adapter and derived non-authoritative mirror), `resolve.js` (effective prescriptions, training-max/reference/percent loads, source labels, rest/tempo/effort inheritance), `snapshot.js` (deep-frozen snapshot keyed by session occurrence), `migration-rehearsal.js` (isolated in-memory v23→v24 rehearsal only).
- Pure `js/progression/`: `effort.js` (one normalizer/reader/evaluator with malformed/conflicting neutral handling), `policy.js` (presets/inheritance/deload), `evidence.js` (environment/setup/target/convention/context comparability, return/stall helpers), `rounding.js` (ladders/plates/steps/ties/guards/requested-applied/feasibility), `training-max.js` (dated immutable records), `set-accounting.js` (final contribution matrix + legacy preservation), `evaluate.js` (one seven-stage evaluator, guards, overrides, explanation, deterministic ID).
- Synthetic fixtures/tests covering every worked example, previous bench/squat cases, 96-row precedence table, override/feasibility matrix, malformed effort, complex accounting/legacy drop preservation, identity/multi-session/snapshot immutability, environment/rounding/bodyweight/assisted/dumbbell cases, deterministic results, legacy parity, migration rehearsal and multi-year performance.
- Docs/prototype/evidence corrections delivered on PR #34; M1 branch contains only dormant modules/tests/docs/allowlist classification. No version bump, schema v24, migration entry, production UI, production engine replacement or persisted session structures.

Exit criteria: all existing 4,592 tests + M1 tests minus any baseline changes pass `npm run verify`; module/precache graph unchanged; code review of contracts/tests; no production imports of M1 modules. Production activation remains a later owner decision.

Dependencies: corrected Phase 1 package. Risks: hidden dual truth/adapter drift; controlled by strict authority rules, tests and no production imports.

## M2 — Advanced set programming (model, accounting, builder)

**Goal:** author and represent advanced set structures in programs/routines and materialise them correctly, without new progression decisions yet.

Scope:
- Set plan builder UI in target sheet (Set plan sheet, templates, per-set fields, structured segments, per-set rest/tempo/effort/notes, move/add/remove/duplicate, validation, Undo/cancel).
- Plan editor integration for repeated blocks/block identity (same exercise multiple blocks), day/week copy/undo/revisions, routine/plan JSON v3 import/export with adjustment report (no personal TMs), warm-up rows import (OpenGym) normalized.
- `js/workout/set-plan-builder.js`; `prescribeSetsForLift` materialises canonical rows carrying per-set fields (tempo now copied/displayed A4; per-set rest visible A5; drop/rest-pause/myo/cluster segments materialised for logging).
- New-session storage `week.blocks[day]` + snapshot written at materialisation/start (or M5 if smaller; to keep M2 execution coherent, include canonical block/snapshot write for new plan sessions here or split contract: M2 authoring + read-only expansion previews; M5 logging write. Recommendation: M2 includes model/accounting/builder + preview/expansion; M5 writes new session shape to limit risk. But creating a plan with advanced set plan then starting a workout in M2 would need materialisation. To keep each milestone shippable, either M2 includes materialisation/execution for advanced sets (large) or advanced UI stays behind a development flag until M5. Recommended: **M2 delivers full authoring + expansion + read-only materialisation preview + accounting tests**, hidden behind internal flag until M5 cockpit supports new rows; owner-approved release only after M5. Alternatively reorder M5 cockpit before exposing M2 UI.)
- `set-accounting.js` integrated into `set-utils`/analytics/PR/e1RM/muscle/session recap with legacy-vs-new matrix tests; legacy history unchanged.
- Add schema validation/merge/export tests for plan v2/blocks/snapshots/segments.

Exit criteria: model/unit tests for every structure/accounting rule; set builder browser check; plan JSON roundtrip; legacy analytics unchanged; no progression engine switch yet (policy resolver still existing, but new structures classify eligibility for M3).

Dependencies: M1. Requires explicit owner authorisation before any M2 work. Risks: storage shape blast radius, UI complexity, accounting regressions; controls: read adapter dual-shape, golden analytics tests, approved contribution matrix, MVP structures ship in 0.41 and others deferred (§14).

## M3 — One progression policy engine, training max, deload rules

**Goal:** replace TI1/adaptive/legacy progression calculations with one deterministic evaluator and explicit policies, returning all required outcomes.

Scope:
- `js/progression/policy.js`, `evaluate.js`, `rounding.js`, `training-max.js`, `evidence.js`; expose existing wrappers (`computeDiagnosticForLift`, `evaluateProgressionDecision`, `evaluateAdaptiveLift`, `resolveNextProgressionSlot`, `resolveNextAdaptiveSlot`, `suggestProgression`) as adapters so current UI keeps working unchanged.
- Policy inheritance/precedence/source labels; methods/recipes (manual, linear, rep, double, triple, autoregulated RIR/RPE, percentage, training-max, top-set-backoff, volume-accumulation, time, distance, bodyweight, weighted calisthenics, assisted); configurable deload rules; evidence comparability fixes A1/A2/A7/A8; environment/setup/machine identity; unified effort reader; requested/applied rounding records; goal awareness advisory (no fabricated ETA).
- New `state.trainingMaxes` record validation/merge with TM manager UI deferred to M4; engine can resolve TMs if records exist/fixture.
- Golden parity + scenario fixtures S01–S23 (model level); performance indexing for evidence.
- Updates to callers: engine wrappers, session recap/stall-list/strength-insight/session-preview switch to recommendation builder? Could keep simple adapter returning old diagnostic shape in M3, then M6 surfaces explanation; but avoid leaving divergent logic. Recommendation: build `recommendation.js` in M3 and migrate read-only consumers (Home/Train/cockpit/receipt/stall) to it in M6 after UI; during M3 wrappers derive old shape from new evaluator so no second engine. Existing UI reads same outputs via wrappers; new policy options not exposed until M4.

Exit criteria: 100% golden parity except listed fixes; S01–S23 model tests pass; performance budget; no mutation; `npm run verify` green; M1/M2 tests.

Dependencies: M1 (M2 for structures/accounting evidence). Risks: regression in progression suggestions, policy complexity, hidden behavior changes; controls: wrappers, golden suite, shadow compare (tests) before deleting old code, owner-approved exceptions list.

## M4 — Program and exercise editor integration

**Goal:** expose progression methods, training max, deload rules, weekly preview and set builder in Studio UI with progressive disclosure.

Scope:
- Policy sheet + Settings Progression/TM/deload rows (registry/search/nav/tests), target sheet “Set plan”/“Progression”/TM status, live example preview.
- Training max manager sheet (list/history/add/edit effective date/source/usage warnings), import/export/backup integration.
- Weekly progression preview extended with resolved target samples and deload rules; apply/Undo/save failure; program editor checks for missing TM/unsupported shape/equipment.
- Exercise progression history entry/route if approved; use existing exercise detail/route or declare new destination.
- Enable M2 advanced set builder UI (remove dev flag) once M5 cockpit read/preview supports rows, or coordinate release.

Exit criteria: browser checks for program editor/policy/TM/weekly preview/exercise history at sizes/themes/large text; keyboard/focus/Back; cancel zero writes; migration conversion on edit; all existing editor tests; contrast audit.

Dependencies: M2, M3. Risks: UI overload, scope, accessibility; controls: progressive disclosure, prototype validation and owner design review before implementation.

## M5 — Active workout execution and logging

**Goal:** log ordinary and advanced prescriptions accurately, fast, offline, with frozen snapshots and block identity.

Scope:
- Canonical `week.blocks[day]` new-session storage + `week.prescriptionSnapshot[day]` capture; legacy adapter for active old session; draft/flush/rollback/exactly-once contracts updated for blockId/setId/segments.
- Cockpit/templates rendering: ordinary straight sets unchanged; advanced block grouping/role tags, per-set tempo/rest/effort/notes, structure segment entry (drop/rest-pause/myo/cluster), target vs previous vs performed; suggestion fills blanks only; rest timer precedence per-set; supersets/circuit groups with repeated blocks; independent sides/timed/distance/bodyweight/assisted/weighted.
- Finish review/receipt/summary/History/Activity detail/edit-saved/delete+Undo/Repeat/Save routine handle blocks/snapshots/segments; CSV v2 additive columns and training-context export; plan/routine copy to one-off; adapted/reduced/time/return metadata markers.
- Session preview/cockpit/recommendation consistency: use same resolved snapshot/suggestion; per-set rest UI override vs exercise default resolved; tempo displayed.

Exit criteria: full cockpit/finish/history browser checks at 320/390/412/820/1440 Light/Studio/AMOLED/200%; ordinary session tap/keystroke unchanged; advanced structures log/correct/reload/finish/undo without double count; draft/save failure recovery; offline; backup/roundtrip; CSV/import; performance.

Dependencies: M1–M3 (M4 can be parallel after M2/M3; keep feature flag gating). Risks: highest regression risk (active workout/history/data integrity); controls: feature flag dark launch, extended tests, manual synthetic walkthrough, owner device acceptance, `npm run preflight`.

## M6 — Recommendations, explanations and overrides

**Goal:** one transparent next-session recommendation across every surface with a complete explanation sheet and athlete overrides.

Scope:
- `js/progression/recommendation.js` owner; `NextSessionRecommendation` schema; migrate cockpit, Train preview, Home insight, session recap, stall list, exercise history/detail, Progress to same object (remove duplicate diagnostic calls/parameter mismatches A6).
- Explanation sheet (“Next target”): result/last time/why/rule+source/evidence/equipment rounding/adjustments/recovery/return/deload/confidence/overrides; Use target fills blank fields only; manual override sheet (session only vs make default vs edit prescription) with week-scoped storage/clear/expiry; historical receipt stable.
- Stall/plateau review sheet actions; deload recommendation/preview/apply/undo and completion summary; recovery hold explanation/what clears; reduced-training context marker if approved; hybrid running evidence; missed/return/adapted/deload/equipment-change/substitution/baseline/needs-TM states.
- Post-workout progression summary in receipt; no mandatory extra screen.

Exit criteria: all scenario browser checks for explanation/override/stall/deload/receipt/preview consistency; accessibility/narration/200% geometry; copy guard no medical claims; no auto-write; override/reload/clear/Undo; performance (indexed evidence).

Dependencies: M3, M4, M5. Risks: scope creep/new copy/overload; controls: progressive disclosure, prototype-reviewed layouts, one recommendation owner, explainability tests.

## M7 — History, analytics, training block integration

**Goal:** advanced structures and recommendation outcomes are truthful everywhere.

Scope:
- History/Activity detail/receipt breakdown for blocks/snapshots/segments/repeated exercises/adapted/reduced/deload labels; edit saved corrections with preview before/after/PR restamp; export/share privacy preserved.
- Analytics: record/e1RM/set records/session recap/volume/muscle credits/progress charts respect contribution matrix; repeated blocks aggregate by canonical exercise; progression history uses snapshots; settings/wording updated.
- Training block review uses new outcomes/evidence; optional block-level progression summary for 0.41 scope; deload completion recognized; stall list uses unified recommendation.
- Documentation/help/NOTICE unchanged except if new UI copy; update contracts/architecture/roadmap/handoff at implementation time.

Exit criteria: all analytics/record/recap/history tests, browser History/share/progress checks, cross-surface consistency tests; no historical value changes for legacy rows; new structured data totals verified by hand fixtures; performance fixtures.

Dependencies: M5, M6. Risks: analytics drift/duplicate counting; controls: single set-accounting owner, golden fixtures, cross-surface checks.

## M8 — Migration hardening, accessibility, performance, release gates

**Goal:** safe rollout with complete data integrity and verification.

Scope:
- Complete schema v24 migration/backup/import/merge/split-slice/Android mirror coverage; old-version backup compatibility; recovery/report UI copy; automatic backup fingerprints; old/new plan JSON/routine JSON/CSV/FIT training context.
- Accessibility execution: all new surfaces at 320/390/412/820/1440, 200% text, Light/Studio/AMOLED, reduced motion, keyboard-only, screen-reader labels, 44px target audit, safe areas; contrast audit baseline; tap map/new intents; focus/Back.
- Performance: 3-year synthetic large-history benchmark, migration timing, boot/render regression checks; bundle/module graph/precache/build-id/version gates (production implementation would bump version per policy; Phase 1 does not).
- Full `npm run verify`, `npm run preflight` (all browser checks including new), Android Gradle tests/lint/assemble and relevant instrumentation/emulator upgrade/backup checks; privacy checks; exact-head CI on implementation PR; owner device/hardware gates recorded separately (not simulated as done).
- Release notes/docs/review evidence; owner approval exact commit; no automatic deployment/release/tag from agent.

Exit criteria: all required gates green on exact head; owner review; risk register items closed/accepted. Phase 1 branch ends earlier at draft PR without any of this production work.

Dependencies: all. Risks: gate/time, hidden data bug; controls: no time-out ignores, original failures reported, recovery/rollback rehearsals, synthetic fixtures only.

## Priority assessment (value × risk × complexity)

| Feature / milestone | User value | Complexity | Regression risk | Dependencies | Recommended release |
|---|---|---|---|---|---|
| M1 foundations + schema/adapters | Enabling; no visible change | High | Medium (data) | — | 0.41.0 foundation |
| M2 basic set builder + core structures (top/back-off, % back-off, drop chain, rest-pause, AMRAP, warm-up/timed/tempo/per-set rest) | High for intermediate/advanced | High | High (logging/analytics) | M1 | 0.41.0 (full myo/cluster/pyramids maybe 0.42 if risk) |
| M3 one progression engine + TM + Double/Linear/Rep/Manual/Autoregulated/Top-set-backoff/Time/Distance/Bodyweight/Assisted/Deload rule | High | High | High | M1/M2 | 0.41.0 |
| M4 editor/policy/TM/weekly preview | High discoverability | Medium | Medium | M2/M3 | 0.41.0 |
| M5 cockpit/logging/history snapshots | Essential | High | Very high | M1–M3 | 0.41.0 |
| M6 explanation/override/stall/deload UX | Core differentiator | Medium-High | Medium | M3/M4/M5 | 0.41.0 |
| M7 analytics/block integration | Essential trust | Medium | Medium | M5/M6 | 0.41.0 core, deeper analytics 0.42 |
| M8 migration/a11y/perf gates | Required | Medium | High if skipped | all | continuous + 0.41.0 |
| Wave loading, undulating periodisation | Niche/advanced | Medium | Medium | M3 | later (0.42+) |
| Full circuit kinds semantics/rounds UI | Moderate | Medium | Medium | M2/M5 | 0.41.0 metadata/labels, advanced semantics later |
| Myo-rep/cluster full guided logging | Niche | Medium-High | Medium | M2/M5 | 0.42 |
| Tri-set/giant-set distinct automation beyond group rest | Low-Moderate | Low-Medium | Low | M2/M5 | 0.42 |
| Routine blank editor / full structured routine editor | Moderate | Medium | Medium | M2/M4 | 0.42 |
| Goal/E1RM projections with ranges | Moderate | Medium | Medium | M3/M7 | 0.42 |
| Self-hosted sync compatibility/client | Separate decision | Very high | Very high | all | explicit future decision; not 0.41 |

**Sequencing recommendation:** keep M1–M6 in one cohesive 0.41.0 release for a complete user loop (author → execute → next target → explain/override), with M7/M8 gates; do not expose advanced set structures before the unified recommendation/explanation exists (avoid two generations of UI in one release). If schedule/risk requires, split 0.41.0 into "M1–M5 + minimal explanation" and 0.42 for M6/M7? That is not recommended because unexplained suggestions/advanced sets without override/explanation weakens the product promise. Better descope niche structures (myo/cluster/pyramids/wave) than cut explanation/quality.

## Resourcing / slices (suggested implementation PR sequence after approval)

1. M1 model/legacy adapter/schema migration tests (no UI).
2. M2 model/accounting/set builder + plan JSON, behind flag.
3. M3 policy engine + TM model + deload/rounding with wrappers/parity, model tests.
4. M4 editor/policy/TM/weekly preview UI.
5. M5 cockpit/logging/session snapshots/receipt/History integration.
6. M6 recommendation object/explanation/overrides/stall/deload UX.
7. M7 analytics/block integration + M8 hardening/perf/a11y.
Each slice must pass `npm run verify`; final implementation requires `npm run preflight`, Android/release checks as applicable, privacy and exact-head CI. Prototypes in this branch are not shipped and need not remain in production precache.
