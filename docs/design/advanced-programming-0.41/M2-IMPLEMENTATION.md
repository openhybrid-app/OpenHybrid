# M2 — Advanced Set Programming isolated implementation record (synthetic / draft)

**Status:** authorised isolated M2 foundation implementation on stacked draft branch `opencode/advanced-programming-m2`, based on corrected M1 head `e600469aca16045db72fbb6605f5bc20e00ace89` (PR #35, itself based on accepted Phase 1 PR #34 at `2e9573ece44cde71684d9c21e30265d0134a17a7`). **Dormant and isolated:** no production route, `js/` runtime import, precache/build-id/version change, schema v24 activation, persisted session write, active workout execution integration, production progression-engine replacement or existing user-data change. Final M2 branch head is reported in draft PR and final delivery (self-referential SHA is deliberately not embedded in this file).

## A. Scope delivered and intentionally excluded

Implemented the approved M2 authoring/expansion/accounting/JSON milestone as pure isolated modules plus an internal development-only interactive harness. A post-review correction pass addressed semantic data loss when editing segment fields, explicit RIR/RPE authoring, unsupported model authoring fields and propagation of the corrected production loading conventions into isolated fixtures (see §H and updated matrix rows 19–24):

- Canonical v2 prescription set-plan authoring over M1's canonical model: templates, per-set edit, add, duplicate, remove, reorder, structured segment operations, duplicate/repeated block identity, immutable operations with stable IDs, validation, Undo/Cancel/save-preparation.
- Deterministic read-only prescription expansion / workout materialisation preview over the M1 resolver: per-set inherited rest/tempo/effort, resolved/applied loads and rounding, structured segments with reference resolution, repeated block labels, planned set-equivalence summary, deep-frozen preview.
- Portable structured plan JSON v3 export/import plus legacy plan JSON v1/v2 straight-set compatibility through M1's read-only legacy adapter; personal training-max values/ref/setup stamps/history excluded; adjustment/sanitisation report; import draft only after validation.
- Real interactive Studio 3.0-native isolated harness with progressive disclosure through **Set plan**, 11 synthetic authoring examples + empty draft, 30 gallery screens, all required set structures/modes/shapes, validation/empty/override-free states, theme/accent/text-scale/reduced-motion support.
- 20 Node tests (model/authoring/validation/expansion/JSON/accounting/legacy parity/performance + correction regressions), 32-check real-Chromium functional/accessibility verification, 147 gallery captures and 540 responsive/theme/text layout audits.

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
| `docs/design/advanced-programming-0.41/m2/src/set-plan-authoring.js` | `SET_PLAN_TEMPLATES`, `TEMPLATE_IDS`, `createDeterministicIdFactory`, `createTemplateBlock`, `applySetPlanOperation` (add/remove/duplicate/move/update blocks & sets incl. all block metadata, progression, deload, alternatives, TM refs, effort target; add/update/remove/move/duplicate structured segments; class/shape transitions; template replacement), `validateSetPlanDraft`, `prepareSetPlanForSave`, `cloneSetPlan` |
| `docs/design/advanced-programming-0.41/m2/src/set-plan-fields.js` | Pure authoring form conversion for every load kind (absolute/TM %/1RM %/% of set/relative kg or %/bodyweight/added/assisted/banded/previous/unspecified/inherited), rep shapes incl. legacy text, explicit RIR/RPE canonical normalization + toggle, set progression/structure options, complete block metadata validation (notes, alternatives, rest, tempo, group, TM, effort, progression policy, deload rule) |
| `docs/design/advanced-programming-0.41/m2/src/set-plan-expansion.js` | `expandSetPlanForPreview` (read-only deep-frozen materialisation), `formatRepTarget`, `formatLoadSummary`, `formatSetTargetSummary`, `CLASS_LABELS`, `STRUCTURE_CLASSES`; segment load/reference resolution + inherited segment load summary |
| `docs/design/advanced-programming-0.41/m2/src/set-plan-json.js` | `PLAN_JSON_FORMAT`, `PLAN_JSON_VERSION` (3), `buildPlanJsonV3`, `parsePlanJson`, `planJsonPreviewLines`, `deriveTrainingMaxRequirements`; legacy v1/v2 straight-set adapter path; sanitisation/adjustment reports |
| `docs/design/advanced-programming-0.41/m2/src/examples.js` | `M2_EXAMPLES` (11 synthetic examples), `buildM2Example`, `createEmptySetPlanExample`, `SYNTHETIC_EQUIPMENT`, `DUMBBELL_EQUIPMENT`, `SYNTHETIC_TMS` |
| `docs/design/advanced-programming-0.41/m2/harness/index.html` | Isolated preview entry; loads existing Studio prototype CSS + M2 harness CSS/module; no production shell/state |
| `docs/design/advanced-programming-0.41/m2/harness/m2-harness.css` | Studio-token-based responsive harness styling, 44px controls, wraps at 320/200%, reduced-motion disable, no horizontal page scroll |
| `docs/design/advanced-programming-0.41/m2/harness/m2-harness.js` | Interactive examples library, set-plan builder, typed set/segment detail forms with RPE/RIR toggle, complete block metadata editor, templates, add/duplicate/reorder/remove, Undo/Cancel/Save validation, read-only preview, plan JSON export/import preview, Studio3 theme/accent/surface/text/reduced-motion controls |
| `docs/design/advanced-programming-0.41/tools/m2-harness-server.mjs` | Local-only 127.0.0.1 static server for the isolated ES-module harness; no external binding/deps/state |
| `docs/design/advanced-programming-0.41/tools/m2-verify.mjs` | 32-check real-Chromium interaction/a11y/error/local-only verifier; writes `m2/evidence/harness-verification.json` |
| `docs/design/advanced-programming-0.41/tools/m2-render-gallery.mjs` | Real-Chromium screenshot gallery + 540-target responsive/theme/text layout audit; writes `m2/gallery/{*.png,index.html,manifest.json}` |
| `docs/design/advanced-programming-0.41/tools/m2-evidence.mjs` | Deterministic M2 evidence collector; reruns tests, reads verifier/gallery and records large-plan performance; writes `m2/evidence.json` |
| `docs/design/advanced-programming-0.41/m2/tsconfig.json` | Isolated M2 TypeScript check config (all four `src` modules carry `// @ts-check` + JSDoc; `npx tsc -p ...` exit 0) |
| `tests/m2_authoring_model.test.js` | 6 tests: all 15 templates, valid shapes/segments/IDs, immutable operations/stable IDs, structured segment edits, repeated block duplicate/remap, validation failures/empty draft, template replacement/save authority |
| `tests/m2_expansion_json_accounting.test.js` | 7 tests: all examples deterministic/read-only, authoring/preview scenario assertions, empty/legacy truthfulness, v3 roundtrip all examples, personal-TM stripping/dirty/invalid/newer rejection/legacy v1-v2 report, canonical accounting matrix + legacy parity, 160-set performance/determinism |
| `tests/m2_authoring_corrections.test.js` | 7 tests: every segment load kind preserved through edit/note changes; rep/legacy conversion; explicit RIR/RPE canonical conversion/validation/toggle; typed segment loads across edit/save/undo/duplicate/reorder/export/import/preview; complete block/set field authoring incl. policy, deload, alternatives, TM refs, structured transitions and all load kinds; preview resolution for every segment load kind; corrected convention propagation in fixtures/accounting |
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
| 4 | Per-set weights, repetitions and ranges | Per-set load target form for every load kind incl. `trainingMaxPercent`/`oneRmPercent`/`percentOfSet`/`relativeToSet`/bodyweight/added/assisted/banded/previous/unspecified; fixed/range/AMRAP/legacy rep target; `update-set`, expansion target summary | `builder-detail`, `builder-squat`, preview squat/bench; detail edit verifier check; corrections tests 1, 2, 4, 5 |
| 5 | Top sets and configurable back-offs | `top-backoff` template with top anchor + configurable back-off count/%/load references; repeated support semantics | Bench top 105×5 + 3×90 kg preview; `preview-bench`; template assertions |
| 6 | Percentage-based prescriptions | `% training max` (incl. explicit block/set `trainingMaxId`), `% of 1RM`, `% of set`, relative ±kg/% load targets; M1 resolver + M2 segment reference resolution (incl. deload once, band weights); TM requirement reporting | `percentage-block` builder/preview/json; TM assignment/missing TM tests; no personal TM export; corrections tests 1, 4, 5, 6 |
| 7 | Drop-set chains | `drop-chain` class drop + 1..3 ordered `drop` segments with typed loads/reps/rest; segment editor preserves percent/relative/absolute/inherited/TM/banded configs | `dumbbell-drop-chain` builder/detail/preview; drop accounting volume once; segment count tests; corrections tests 1, 4, 6; verifier typed segment check |
| 8 | Rest-pause structures | `rest-pause` class restPause + `miniSet` segments, paused rest | `lateral-rest-pause` builder/preview; segment assertions; accounting primary contiguous piece |
| 9 | AMRAP and failure targets | `amrap` class with min/cap; `failure` class with explicit effort/guard semantics | `skill-targets` builder/preview; M1 AMRAP/failure evaluation truth retained; template/class tests |
| 10 | Warm-up prescriptions | `warmup-straight`/warm-up template; warm-up excluded from anchors/volume/planned set-eq | `skill-targets` builder/preview; accounting warm-up zero assertion; summary `warmupSetCount` |
| 11 | Timed and distance-based sets | `timed-hold` (shape time/durationSec) and `loaded-carry` (shape distance/distanceM) | `timed-carry` builder/preview; shape validation tests; time/distance accounting tests |
| 12 | Per-set RPE/RIR, tempo and rest | Explicit RIR or RPE range entry (half steps) converted to canonical `{rirMin,rirMax}`, convention toggle preserving intended effort, validated before mutation; canonical dual display; tempo `d-d-d`, rest seconds/0; block/plan/set inheritance | Detailed edit verifier; bench preview rest 3:00 / 1–2 RIR · 8–9 RPE / tempo 2-1-2; validation tests; corrections test 3; verifier RPE check |
| 13 | Repeated exercise blocks | Distinct block IDs in authoring; duplicate-block remaps internal refs; repeated block labels in preview | `repeated-bench` builder/preview; duplicate-block test; preview headings Block 1/Block 2 |
| 14 | Set duplication, insertion, removal and reordering | Immutable add/duplicate/remove/move set + block operations; UI 44px up/down/duplicate/remove + Add set after selected; Undo | Authoring tests; harness builder ops check; repeated block duplicate check |
| 15 | Prescription expansion and read-only materialisation preview | `expandSetPlanForPreview` deep-frozen; inherited fields, resolved loads/rounding/TM/warnings/segments; summary | 11 preview screenshots; all-example determinism/read-only tests; harness preview checks |
| 16 | Canonical accounting and analytics contribution tests | Expansion rows converted to synthetic performed sets; M1 `accountPerformedSet`/`accountPerformedSets` invariants + legacy parity | Accounting test cases: top/back-off vol, drop/myo/cluster once, rest-pause no combined reps, warm-up 0, BW/assisted 0 tonnage, independent sides, time/distance, legacy straight 2100 kg |
| 17 | Plan JSON validation, sanitisation and round-trip fixtures | `buildPlanJsonV3`/`parsePlanJson` canonical v3, legacy v1/v2 read adapter, bounded metadata, unknown-field reports, HTML sanitisation, personal TM stripping, preview lines | Roundtrip all 11 examples; explicit personal TM stripping; dirty v3 reports; invalid/future/wrong-format/corrupt failures; legacy report; harness JSON checks |
| 18 | Legacy straight-set compatibility | M1 legacy adapter path in JSON export/import and expansion read-only | Legacy v2/v1 conversion test; legacy preview/accounting parity; harness legacy import check |
| 19 | Segment editor preserves typed load semantics | `set-plan-fields.js` converts every segment load kind to/from form fields; `update-segment` keeps typed config; inherited represented as null/unspecified consistently; no destructive rebuild | Corrections tests 1, 4, 5, 6; verifier typed segment load flow |
| 20 | Explicit RIR and RPE authoring | RIR/RPE mode entry, half-step range validation, canonical `{rirMin,rirMax}` storage, RPE↔RIR conversion with endpoint swap, empty toggle and invalid-entry handling | Corrections test 3; verifier RPE conversion/toggle/invalid-range flow; M1 effort tests retained |
| 21 | Complete model authoring field review | Blocks author/edit/preserve every canonical field (exercise identity, notes, alternatives, rest, tempo, group id/kind, training max ref, effort target, progression policy, deload rule, provenance immutable); sets author/ preserve class/shape/load/reps/duration/distance/rest/tempo/effort/role/eligibility/segments/structureOptions/progression/note; every load/rep kind; structured class/shape transitions stay valid | Corrections test 5; verifier block metadata and set policy flows; JSON whitelist retained |
| 22 | Corrected production loading semantics propagated to isolated fixtures | M2 fixtures declare explicit synthetic loading conventions (paired per-implement dumbbells ×2, single/combined never doubled, weighted-bodyweight added load only, bodyweight/assisted zero external tonnage); expansion carries convention metadata; M1 accounting consumes explicit convention and keeps legacy `basis:'each'`; independent-side partial work preserved separately | Corrections test 7; updated M2 accounting expectations; M1 account tests retained |
| 23 | Save/undo/duplicate/reorder/export/import/preview data safety | Prepared saves report no silent adjustments for typed segments; Undo restores exact snapshot; duplicate mints fresh IDs and remaps internal refs; invalid forward-ref reorder fails closed without data loss; v3 export/import round-trips typed segment loads with zero adjustments | Corrections test 4; M1 immutability/ID tests retained; JSON roundtrip tests |
| 24 | Honest traceability and refreshed evidence | Matrix rows updated; harness verifier extended to 32 checks; gallery regenerated (147 captures/540 audits); deterministic evidence includes correction test file and field converter | `m2/evidence.json`, `m2/evidence/harness-verification.json`, `m2/gallery/manifest.json`; this table |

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

- **M2 Node tests:** 20 tests / 20 pass / 0 fail (`m2/evidence.json`; includes 7 correction regressions covering typed segments, explicit RIR/RPE, complete block/set fields, preview load resolution and convention propagation).
- **Isolated TypeScript:** `npx tsc -p docs/design/advanced-programming-0.41/m2/tsconfig.json` exit 0.
- **Harness verifier:** **32/32 checks pass**, 0 console/page errors, 0 external requests; covers examples, builder templates/Undo/Cancel, add/duplicate/reorder/remove/save, detail field editing/sanitisation/validation, explicit RPE authoring/conversion/toggle, typed segment loads + inherited selector, per-set progression policy validation, complete block metadata authoring, empty revival, repeated blocks, segment editor/kind errors, previews all structures, JSON export/import/legacy/dirty/invalid, appearance/custom accent/200%/reduced motion, keyboard Tab and named/44px controls.
- **Gallery:** **147 real-Chromium captures**, **30 screens**, **540 layout audits**, **0 geometry/clipped/undersized failures**, 0 external requests, 0 console/page errors; manifest records all audit rows. Visual inspection covered key captures (Bench builder/preview, drop chain/detail/preview, validation state, JSON legacy import, custom accent, phone landscape, 390@200%). Gallery README summaries.
- **Performance** (`m2/evidence.json`, local Node v22.23.5, synthetic 8 blocks × 20 sets = 160 sets): JSON v3 export ~2 ms, parse ~2 ms, expansion ~8 ms, deterministic roundtrip `true`; 160 working set-equivalents, 160 external-load sets (exact run values recorded in `m2/evidence.json`).
- **Full local `npm run verify`:** passed on the corrected M2 tree before delivery — **4,697 Node tests / 4,697 pass / 0 fail** (4,677 M1/corrected baseline + 20 M2), plus retained production baseline privacy/typecheck/precache/version/guards/smoke.
- **GitHub Actions:** exact-head M2 draft PR checks reported in final delivery; production schema/version/Android files unchanged so remote web-static/browser/Android checks apply to test changes and M2 remains docs/tests only.

## H. Post-review correction pass (authorised targeted corrections)

1. **Segment load preservation:** the harness previously rebuilt every segment patch from only an absolute-kilogram field, silently converting/dropping percent, relative, band, training-max and inherited loads. A dedicated pure field conversion module now round-trips every load kind and rep shape, and `update-segment` preserves the typed config across unrelated edits, Undo, duplicate/reorder, save, JSON export/import and preview.
2. **Explicit RPE/RIR authoring:** the detail editor offers explicit RIR or RPE range entry with half-step validation, canonical `{rirMin,rirMax}` storage and a convention toggle that keeps the intended effort (RIR 1–2 ↔ RPE 8–9). Invalid or partial ranges are rejected before mutating the draft; display shows both conventions.
3. **Full authoring field review:** the harness/model now author, edit and preserve every supported block field (notes, alternatives, rest, tempo, group id/kind, trainingMaxId, effort target, progression policy, deload rule; provenance stays read-only), per-set progression policy and structure options, every load kind (including banded, 1RM %, training-max ID, previous, added load), legacy rep text and structured class/shape transitions (auto-compatible segment creation/clear on class switches; segment shape sync).
4. **Preview loading semantics:** segment resolution handles training-max %, 1RM %, previous, relative kg/%, percent-of-set, inherited, added, bodyweight, assisted (incl. band weights) and banded targets consistently with M1 (deload applied once; reference sets resolved from their applied loads); preview also exposes block effort/deload/TM fields and set structure/policy fields.
5. **Corrected production loading semantics in isolated fixtures:** M2 fixtures declare explicit loading conventions (paired dumbbells per implement counts both implements; combined/single-implement entries are never blindly doubled; weighted-bodyweight counts added load only; bodyweight/assisted/banded fabricate no external tonnage). Expansion carries `loadConvention`, M1 accounting consumes it while retaining legacy `basis:'each'` parity, and independent-side partial work remains separate. No production `js/` module is imported or integrated.
6. **Evidence refreshed:** new regression test file, 32-check harness verifier and regenerated 147-capture/540-audit gallery; traceability matrix rows 19–24 record the exact coverage.

## G. Remaining limitations and deferred work

- M2 is an isolated authoring/expansion/JSON/harness milestone, not a production UI or logging integration. No production route imports these modules; no schema v24 write, snapshot persistence, active workout cockpit, History/analytics UI integration or progression-engine replacement happened.
- Native production browser gates and Android Gradle/device acceptance remain later milestone/preflight gates; M2 verification uses the isolated local harness and real Chromium, not production app routes.
- Plan JSON v3 legacy v1/v2 conversion focuses on straight-set compatibility and reports ignored legacy modifiers/metadata; full production plan/routine import integration (including personal setup/TM manager UX, routines, multi-week modifiers) is deferred to later approved integration.
- `week.sessions[sessionOccurrenceId]`/snapshot persistence contracts remain documented/designed with M1 rehearsal only; M2 preview is read-only and does not materialise persisted workouts.
- Full guided myo-rep/cluster logging UX, rest-pause live logging, circuit/group rounds semantics, wave/undulating progression, routine blank editor, goal ETA and sync/running expansion remain explicitly deferred per approved 0.41 scope.
- No M3 work, production storage change, version bump, merge, deployment, release, signing change or tag was performed. Stop after M2 for independent review.
