# M2 — Advanced Set Programming isolated implementation record (synthetic / draft)

**Status:** authorised isolated M2 foundation implementation on stacked draft branch `opencode/advanced-programming-m2`, based on corrected M1 head `e600469aca16045db72fbb6605f5bc20e00ace89` (PR #35, itself based on accepted Phase 1 PR #34 at `2e9573ece44cde71684d9c21e30265d0134a17a7`). **Dormant and isolated:** no production route, `js/` runtime import, precache/build-id/version change, schema v24 activation, persisted session write, active workout execution integration, production progression-engine replacement or existing user-data change. Final M2 branch head is reported in draft PR and final delivery (self-referential SHA is deliberately not embedded in this file).

## A. Scope delivered and intentionally excluded

Implemented the approved M2 authoring/expansion/accounting/JSON milestone as pure isolated modules plus an internal development-only interactive harness:

- Canonical v2 prescription set-plan authoring over M1's canonical model: templates, per-set edit, add, duplicate, remove, reorder, structured segment operations, duplicate/repeated block identity, immutable operations with stable IDs, validation, Undo/Cancel/save-preparation.
- Deterministic read-only prescription expansion / workout materialisation preview over the M1 resolver: per-set inherited rest/tempo/effort, resolved/applied loads and rounding, structured segments with reference resolution, repeated block labels, planned set-equivalence summary, deep-frozen preview.
- Portable structured plan JSON v3 export/import plus legacy plan JSON v1/v2 straight-set compatibility through M1's read-only legacy adapter; personal training-max values/ref/setup stamps/history excluded; adjustment/sanitisation report; import draft only after validation.
- Real interactive Studio 3.0-native isolated harness with progressive disclosure through **Set plan**, 11 synthetic authoring examples + empty draft, 30 gallery screens, all required set structures/modes/shapes, validation/empty/override-free states, theme/accent/text-scale/reduced-motion support.
- 13 Node tests (model/authoring/validation/expansion/JSON/accounting/legacy parity/performance), 29-check real-Chromium functional/accessibility verification, 147 gallery captures and 540 responsive/theme/text layout audits.

**Deferred/not authorised here:** production schema v24 persistence/migration entry, production UI/route integration or feature flag exposure in `js/`, active logging/cockpit execution, production progression-engine replacement (M3), production editor integration (M4), production analytics/History integration (M7), Android mirror/persistence changes (M8), merge/deploy/release/tag/version bump, and documented 0.41 deferrals (wave/undulating periodisation, full guided myo/cluster UX beyond authoring/preview, routine blank editor, automated circuit rounds, goal ETA, self-hosted sync, running expansion).

## B. Architecture and data-authority decisions

- **One canonical prescription authority:** `program.prescriptionPlan` v2 remains the canonical plan shape from M1. Authoring operations return new canonical plans and never write legacy mirrors. Legacy straight-set plan JSON is read-only input converted to canonical structure with report.
- **Occurrence-keyed session architecture retained:** M2 documentation resolves stale milestone references to the approved `week.sessions[sessionOccurrenceId]` + `week.sessionSnapshots[sessionOccurrenceId]` contract (no `week.blocks[day]`/day-keyed snapshots). M2 writes no session/snapshot persistence; preview is read-only.
- **Stable identities:** existing `blockId`/`setId`/`segmentId` stay stable across edits/reorders; add/duplicate/copy operations mint fresh canonical prefixed IDs; duplicate block remaps internal percentage/relative references to copied sets/segments; `copiedFrom` records provenance; repeated exercise blocks receive distinct block/set identities.
- **Prescription vs method independence:** Set structure (`class`, load references, segments) is authored separately from progression policy/method; templates select starting structure only; back-offs remain support and dependent `% of top` preview recalculates from top target after rounding.
- **Accounting one owner:** M2 reuses M1 `accountPerformedSet`; tests derive synthetic performed rows from expanded previews and assert contribution invariants (warm-ups zero, structures one set-equivalent with segment volume once, no combined separated-rep PR/e1RM, bodyweight/assisted modes, independent sides, legacy straight-set parity).
- **Portable export boundary:** v3 plan JSON contains canonical plan structure + bounded metadata only. Recursive `trainingMaxId` refs and any `trainingMaxes`/equipment stamps are excluded/removed with report; percentage targets report TM requirements; unknown/dirty input is reported and sanitised; invalid/corrupt/future files fail closed.
- **Isolation:** all pure modules live under `docs/design/advanced-programming-0.41/m2/src/` (outside shipped `js/` allowlist), harness/gallery under `docs/design/advanced-programming-0.41/m2/{harness,gallery}`, tools under `docs/design/advanced-programming-0.41/tools/m2-*.mjs`, tests under `tests/m2_*.test.js`. No production asset or schema file changed; no version bump.

## C. Full implementation inventory

| Path | Role / key exports |
|---|---|
| `docs/design/advanced-programming-0.41/m2/src/set-plan-authoring.js` | `SET_PLAN_TEMPLATES`, `TEMPLATE_IDS`, `createDeterministicIdFactory`, `createTemplateBlock`, `applySetPlanOperation` (add/remove/duplicate/move/update blocks & sets; add/update/remove/move/duplicate structured segments; template replacement), `validateSetPlanDraft`, `prepareSetPlanForSave`, `cloneSetPlan` |
| `docs/design/advanced-programming-0.41/m2/src/set-plan-expansion.js` | `expandSetPlanForPreview` (read-only deep-frozen materialisation), `formatRepTarget`, `formatLoadSummary`, `formatSetTargetSummary`, `CLASS_LABELS`, `STRUCTURE_CLASSES`; segment load/reference resolution + inherited segment load summary |
| `docs/design/advanced-programming-0.41/m2/src/set-plan-json.js` | `PLAN_JSON_FORMAT`, `PLAN_JSON_VERSION` (3), `buildPlanJsonV3`, `parsePlanJson`, `planJsonPreviewLines`, `deriveTrainingMaxRequirements`; legacy v1/v2 straight-set adapter path; sanitisation/adjustment reports |
| `docs/design/advanced-programming-0.41/m2/src/examples.js` | `M2_EXAMPLES` (11 synthetic examples), `buildM2Example`, `createEmptySetPlanExample`, `SYNTHETIC_EQUIPMENT`, `DUMBBELL_EQUIPMENT`, `SYNTHETIC_TMS` |
| `docs/design/advanced-programming-0.41/m2/harness/index.html` | Isolated preview entry; loads existing Studio prototype CSS + M2 harness CSS/module; no production shell/state |
| `docs/design/advanced-programming-0.41/m2/harness/m2-harness.css` | Studio-token-based responsive harness styling, 44px controls, wraps at 320/200%, reduced-motion disable, no horizontal page scroll |
| `docs/design/advanced-programming-0.41/m2/harness/m2-harness.js` | Interactive examples library, set-plan builder, set/segment detail forms, templates, add/duplicate/reorder/remove, Undo/Cancel/Save validation, read-only preview, plan JSON export/import preview, Studio3 theme/accent/surface/text/reduced-motion controls |
| `docs/design/advanced-programming-0.41/tools/m2-harness-server.mjs` | Local-only 127.0.0.1 static server for the isolated ES-module harness; no external binding/deps/state |
| `docs/design/advanced-programming-0.41/tools/m2-verify.mjs` | 29-check real-Chromium interaction/a11y/error/local-only verifier; writes `m2/evidence/harness-verification.json` |
| `docs/design/advanced-programming-0.41/tools/m2-render-gallery.mjs` | Real-Chromium screenshot gallery + 540-target responsive/theme/text layout audit; writes `m2/gallery/{*.png,index.html,manifest.json}` |
| `docs/design/advanced-programming-0.41/tools/m2-evidence.mjs` | Deterministic M2 evidence collector; reruns tests, reads verifier/gallery and records large-plan performance; writes `m2/evidence.json` |
| `docs/design/advanced-programming-0.41/m2/tsconfig.json` | Isolated M2 TypeScript check config (all four `src` modules carry `// @ts-check` + JSDoc; `npx tsc -p ...` exit 0) |
| `tests/m2_authoring_model.test.js` | 6 tests: all 15 templates, valid shapes/segments/IDs, immutable operations/stable IDs, structured segment edits, repeated block duplicate/remap, validation failures/empty draft, template replacement/save authority |
| `tests/m2_expansion_json_accounting.test.js` | 7 tests: all examples deterministic/read-only, authoring/preview scenario assertions, empty/legacy truthfulness, v3 roundtrip all examples, personal-TM stripping/dirty/invalid/newer rejection/legacy v1-v2 report, canonical accounting matrix + legacy parity, 160-set performance/determinism |
| `docs/design/advanced-programming-0.41/m2/gallery/` | `index.html`, `manifest.json`, 147 synthetic PNG captures, `README.md` |
| `docs/design/advanced-programming-0.41/m2/evidence/` | `harness-verification.json` |
| `docs/design/advanced-programming-0.41/m2/evidence.json` | Combined test/harness/gallery/performance/inventory evidence |
| `docs/design/advanced-programming-0.41/M2-IMPLEMENTATION.md` | This implementation record + traceability matrix |
| `docs/design/advanced-programming-0.41/12-implementation-milestones.md` | Stale milestone storage references corrected to approved `week.sessions[sessionOccurrenceId]` + occurrence snapshots; M2 status note |

## D. Requirements traceability matrix

| # | Approved M2 requirement | Implementation | Executable / visual evidence |
|---|---|---|---|
| 1 | Canonical advanced prescription model | M1 canonical model retained; M2 authoring operations only produce canonical v2 blocks/sets/segments/policy/load/rep/effort targets | Template/operation validation tests; JSON canonical roundtrip all 11 examples |
| 2 | Set plan authoring and editing | `applySetPlanOperation`, builder screen, template chips, Undo/Cancel/Save validation | `m2_authoring_model` tests; harness checks 3–8 |
| 3 | Straight working sets | `straight`/`working` templates + default Set plan | Builder/preview bench/legacy captures; straight template test |
| 4 | Per-set weights, repetitions and ranges | Per-set load target form, fixed/range/AMRAP rep target, `update-set`, expansion target summary | `builder-detail`, `builder-squat`, preview squat/bench; detail edit verifier check |
| 5 | Top sets and configurable back-offs | `top-backoff` template with top anchor + configurable back-off count/%/load references; repeated support semantics | Bench top 105×5 + 3×90 kg preview; `preview-bench`; template assertions |
| 6 | Percentage-based prescriptions | `% training max` and `% of set` load targets; M1 resolver + M2 segment reference resolution; TM requirement reporting | `percentage-block` builder/preview/json; TM assignment/missing TM tests; no personal TM export |
| 7 | Drop-set chains | `drop-chain` class drop + 1..3 ordered `drop` segments with loads/reps/rest | `dumbbell-drop-chain` builder/detail/preview; drop accounting volume once; segment count tests |
| 8 | Rest-pause structures | `rest-pause` class restPause + `miniSet` segments, paused rest | `lateral-rest-pause` builder/preview; segment assertions; accounting primary contiguous piece |
| 9 | AMRAP and failure targets | `amrap` class with min/cap; `failure` class with explicit effort/guard semantics | `skill-targets` builder/preview; M1 AMRAP/failure evaluation truth retained; template/class tests |
| 10 | Warm-up prescriptions | `warmup-straight`/warm-up template; warm-up excluded from anchors/volume/planned set-eq | `skill-targets` builder/preview; accounting warm-up zero assertion; summary `warmupSetCount` |
| 11 | Timed and distance-based sets | `timed-hold` (shape time/durationSec) and `loaded-carry` (shape distance/distanceM) | `timed-carry` builder/preview; shape validation tests; time/distance accounting tests |
| 12 | Per-set RPE/RIR, tempo and rest | Effort target RIR min/max, tempo `d\d-\d`, rest seconds/0; detail form + expansion inheritance | Detailed edit verifier; bench preview rest 3:00 / RIR 1–2 / tempo 2-1-2; validation tests |
| 13 | Repeated exercise blocks | Distinct block IDs in authoring; duplicate-block remaps internal refs; repeated block labels in preview | `repeated-bench` builder/preview; duplicate-block test; preview headings Block 1/Block 2 |
| 14 | Set duplication, insertion, removal and reordering | Immutable add/duplicate/remove/move set + block operations; UI 44px up/down/duplicate/remove + Add set after selected; Undo | Authoring tests; harness builder ops check; repeated block duplicate check |
| 15 | Prescription expansion and read-only materialisation preview | `expandSetPlanForPreview` deep-frozen; inherited fields, resolved loads/rounding/TM/warnings/segments; summary | 11 preview screenshots; all-example determinism/read-only tests; harness preview checks |
| 16 | Canonical accounting and analytics contribution tests | Expansion rows converted to synthetic performed sets; M1 `accountPerformedSet`/`accountPerformedSets` invariants + legacy parity | Accounting test cases: top/back-off vol, drop/myo/cluster once, rest-pause no combined reps, warm-up 0, BW/assisted 0 tonnage, independent sides, time/distance, legacy straight 2100 kg |
| 17 | Plan JSON validation, sanitisation and round-trip fixtures | `buildPlanJsonV3`/`parsePlanJson` canonical v3, legacy v1/v2 read adapter, bounded metadata, unknown-field reports, HTML sanitisation, personal TM stripping, preview lines | Roundtrip all 11 examples; explicit personal TM stripping; dirty v3 reports; invalid/future/wrong-format/corrupt failures; legacy report; harness JSON checks |
| 18 | Legacy straight-set compatibility | M1 legacy adapter path in JSON export/import and expansion read-only | Legacy v2/v1 conversion test; legacy preview/accounting parity; harness legacy import check |

| Cross-cutting requirement | Evidence |
|---|---|
| Occurrence-keyed `week.sessions[sessionOccurrenceId]` docs; no `week.blocks[day]` | `12-implementation-milestones.md` corrected; M2 code has no persistence writes |
| Preserve immutable snapshots/stable identities | M1 snapshot tests retained; M2 ID stability/new-ID/remap tests |
| Simple sets × reps preserved; progressive disclosure via Set plan | Examples library + builder; empty draft starts via Add set/template; no production UI path touched |
| Studio 3.0 native visuals | Reuses Studio CSS primitives and actual `tokens.studio3.js` appearance model for Light/Studio/AMOLED/custom accents/surface tint |
| Responsive sizes 320,360,390,412,430,768,820,1024,1280,1440,1920 + phone landscape | 147 captures include key screens at every viewport + 540 layout audits covering all 30 screens × all 12 viewports, plus 320/390@200% and AMOLED/custom accent audits; 0 failures |
| Themes Light/dark/AMOLED/custom accents/200% text/keyboard/44px touch/reduced motion | 540 audits; custom `#d946ef`/Violet/Amber/tinted captures; 200% captures; verifier Tab/focus + target/name audit; reduced-motion capture+verifier style check |
| Genuine synthetic authoring examples (Bench 105×5+3×90; Squat 120×3–5; percentage TM; dumbbell drop; rest-pause lateral raises; bodyweight/assisted pull-ups; unilateral; timed/loaded carry; repeated blocks) | 11 `M2_EXAMPLES` + empty draft; builder/preview screenshots and tests assert exact targets/loads |
| Automated tests: golden legacy parity, accounting invariants, identity stability, validation, round-trip, deterministic expansion, accessibility, responsive layout, performance | 13 Node tests; 29 harness checks; 540 layout audits; 160-set performance in `m2/evidence.json` |
| No production isolation/schema/version/data changes | All files under `docs/design/...` + `tests/m2_*`; version remains 0.40.0/1660; schema v23; no `js/`/Android/package/config edits |

## E. Synthetic authoring examples (deterministic fixtures)

| Example ID | Structure / target | Preview result |
|---|---|---|
| `bench-top-backoff` | Top 105 kg × 5 + three 85%-of-top back-offs | Top 105 kg, back-offs requested 89.25 → 90 kg after plates; 1 anchor |
| `squat-double` | 3 × 3–5 reps @ 120 kg, Double progression method label | 120 kg range targets, 3 anchor candidates |
| `percentage-block` | Top 87.5% TM + 3 × 85% top back-offs | TM 120 kg → top 105 kg; back-offs 90 kg; no personal TM in JSON |
| `dumbbell-drop-chain` | Drop parent 30 kg + segments 30 / 22.5 / 15 kg × 12 | 1 set-equivalent, 3 segments, volume counted once per segment |
| `lateral-rest-pause` | Rest-pause 12 kg, 8 activation + mini-sets 4 / AMRAP 2–6 cap | 1 parent set, 3 mini-set segments, paused rest 15 s |
| `pullup-modes` | Bodyweight pull-up 3×6–10 and assisted pull-up 3×8 @ 20 kg assist | No external tonnage/e1RM; assisted mode |
| `unilateral-lunge` | Dumbbell split squat 3×8–10 @ 10 kg, each-side note + tempo | Independent sides note materialised; both sides required in accounting |
| `timed-carry` | 45 s plank hold + 40 m farmer carry @ 20 kg | Time and distance shapes resolved |
| `repeated-bench` | Two same-exercise Bench Press blocks with distinct IDs | Block 1/Block 2 labels; 5 unique performed/planned set IDs |
| `skill-targets` | 2 warm-ups + 3 working; AMRAP overhead press; failure weighted dip | Warm-ups excluded from working set-eq; AMRAP/failure classes preserved |
| `structure-lab` | Myo-rep curl 20 kg + cluster weighted pull-up 10 kg | Myo segments 2; cluster segments 3; each one parent set-equivalent |
| `empty` | Empty draft block | Save disabled; empty state until Add set/template adds valid set |

## F. Verification and saved evidence

Commands (local, synthetic only):

```bash
node --test tests/m2_*.test.js
node docs/design/advanced-programming-0.41/tools/m2-verify.mjs
npx tsc -p docs/design/advanced-programming-0.41/m2/tsconfig.json
node docs/design/advanced-programming-0.41/tools/m2-render-gallery.mjs
node docs/design/advanced-programming-0.41/tools/m2-evidence.mjs
npm run verify
```

Recorded results:

- **M2 Node tests:** 13 tests / 13 pass / 0 fail (`m2/evidence.json`; tests names and example matrix saved).
- **Isolated TypeScript:** `npx tsc -p docs/design/advanced-programming-0.41/m2/tsconfig.json` exit 0.
- **Harness verifier:** **29/29 checks pass**, 0 console/page errors, 0 external requests; covers examples, builder templates/Undo/Cancel, add/duplicate/reorder/remove/save, detail field editing/sanitisation/validation, empty revival, repeated blocks, segment editor/kind errors, previews all structures, JSON export/import/legacy/dirty/invalid, appearance/custom accent/200%/reduced motion, keyboard Tab and named/44px controls.
- **Gallery:** **147 real-Chromium captures**, **30 screens**, **540 layout audits**, **0 geometry/clipped/undersized failures**, 0 external requests, 0 console/page errors; manifest records all audit rows. Visual inspection covered key captures (Bench builder/preview, drop chain/detail/preview, validation state, JSON legacy import, custom accent, phone landscape, 390@200%). Gallery README summaries.
- **Performance** (`m2/evidence.json`, local Node v22.23.5, synthetic 8 blocks × 20 sets = 160 sets): JSON v3 export **1.93 ms**, parse **2.02 ms**, expansion **6.42 ms**, deterministic roundtrip `true`; 160 working set-equivalents, 160 external-load sets.
- **Full local `npm run verify`:** run on final M2 tree before delivery; expected total **4,690 Node tests (4,677 M1/corrected baseline + 13 M2)**; retained production baseline guards/typecheck/precache/version/smoke.
- **GitHub Actions:** exact-head M2 draft PR checks reported in final delivery; production schema/version/Android files unchanged so remote web-static/browser/Android checks apply to test changes and M2 remains docs/tests only.

## G. Remaining limitations and deferred work

- M2 is an isolated authoring/expansion/JSON/harness milestone, not a production UI or logging integration. No production route imports these modules; no schema v24 write, snapshot persistence, active workout cockpit, History/analytics UI integration or progression-engine replacement happened.
- Native production browser gates and Android Gradle/device acceptance remain later milestone/preflight gates; M2 verification uses the isolated local harness and real Chromium, not production app routes.
- Plan JSON v3 legacy v1/v2 conversion focuses on straight-set compatibility and reports ignored legacy modifiers/metadata; full production plan/routine import integration (including personal setup/TM manager UX, routines, multi-week modifiers) is deferred to later approved integration.
- `week.sessions[sessionOccurrenceId]`/snapshot persistence contracts remain documented/designed with M1 rehearsal only; M2 preview is read-only and does not materialise persisted workouts.
- Full guided myo-rep/cluster logging UX, rest-pause live logging, circuit/group rounds semantics, wave/undulating progression, routine blank editor, goal ETA and sync/running expansion remain explicitly deferred per approved 0.41 scope.
- No M3 work, production storage change, version bump, merge, deployment, release, signing change or tag was performed. Stop after M2 for independent review.
