# 16 — Verification and evidence record

Baseline: public `main` `8bbcd2423df834efc8ce82a392d085e57501f261` (0.40.0 Studio 3.0, schema v23, Android `androidVersionCode` 1660).
Branch: `opencode/advanced-programming-phase-1`.
Date: 25 December 2026.

Phase 1 changes are **documentation, isolated design prototypes, synthetic evidence and audit tooling only**. No production JS/CSS/HTML, `index.html`, service worker, package/version, Android files, schema/migration source or shipped assets were modified. No version bump, schema change, merge, deployment, release or tag was performed.

## A. Baseline verification (unchanged public/main)

Command run on the baseline before edits:

```bash
npm run verify
```

Result: **exit 0** — privacy check, typecheck, version 0.40.0/1660, build-id, precache, workflow, theme guard, **4,592 Node tests (0 fail, 0 skip)**, smoke (`SMOKE OK — app graph imported and home rendered without throwing`).

Targeted baseline suites relevant to the audit:

```bash
node --test tests/adaptive_progression.test.js tests/progression_consistency.test.js \
  tests/progression_evidence.test.js tests/progression_preferences.test.js \
  tests/equipment_profiles.test.js tests/equipment_environments.test.js \
  tests/return_to_training.test.js tests/block_review.test.js \
  tests/block_deload.test.js tests/deload_consistency.test.js \
  tests/builder_progression.test.js tests/builder_progression_shapes.test.js \
  tests/program_editor.test.js tests/program_json.test.js tests/program_phase.test.js \
  tests/routines_model.test.js tests/routine_note.test.js tests/substitution_engine.test.js \
  tests/time_adaptation.test.js tests/adaptive_schedule.test.js
```

Result: **255 tests, 255 pass, 0 fail**. A separate targeted run of progression/preferences/program-editor suites reported **82 tests, 82 pass, 0 fail**. These are existing tests verifying the baseline capabilities, not tests of the proposed design.

## B. Deterministic current-behaviour audit probes

Command:

```bash
node docs/design/advanced-programming-0.41/tools/audit-current-behaviour.mjs
```

Output: [`evidence/current-behaviour.json`](evidence/current-behaviour.json) (synthetic dates/loads, read-only; `setLiftTarget` probe mutates only its local throwaway fixture object).

Key reproduced findings:

| Probe | Observed 0.40.0 behaviour |
|---|---|
| `bench_105x5_5_4_4_target_4x5` | `rep-up`, weight 105 kg, reps 5, reason “lowest set was 4 reps… aim for 5 next time” |
| `squat_120x5_3_3_target_3x5` | `rep-up`, 120 kg, reps 4 (next target builds the weakest set rather than jumping to 5) |
| `dumbbell_cap_30kg` | hold at 30 kg, `no available equipment step above 30 kg` |
| `dumbbell_2_5kg_increment` | 25→27.5 allowed (+10%); 20→22.5 held by 10% compound reference heuristic despite owned 2.5 kg ladder |
| `machine_cross_environment` | Gym B 50 kg history produced a 55 kg recommendation while Gym A was active — confirmed progression evaluator does not filter environment |
| `bodyweight_weighted_assisted` | bodyweight 10→11 reps; weighted added 10→12.5 held as +25% of added load; assisted 20→17.5 kg |
| `drop_set_interaction` | extra drop row → `uncomparable` (4 sets vs 3); drop load within prescribed count → mixed-load `uncomparable` |
| `prescription_structure` | `setPlan` discarded by `setLiftTarget`; `tempo` stored in target but not materialised into set rows; materialised keys only `w,r,c` |
| `jt_training_max` | J&T T1/T2a return `load:null`, `needsTrainingMax:true` (no TM entry/state connection) |
| `partial_session` | 2 of 3 prescribed sets → `insufficient-evidence` |
| `repeated_misses` | 3 comparable misses → `review-volume` |
| `return_thresholds` | 12/14 normal; 15/21/41 ease-back; 42 restart |
| `effort_reader_inconsistency` | imported RIR 6: adaptive `readSetEffort` says invalid/unrated; strict engine reader says rated RIR 6 |
| `long_term_goal` | `prGoals` exists for profile/records but progression never reads it; no goal-aware intermediate step |

## C. Prototype verification (isolated design artefact)

### C.1 Functional interaction checks

Command:

```bash
node docs/design/advanced-programming-0.41/tools/verify-prototype.mjs
```

Result: **14 functional checks passed, 0 failed, 0 console/page errors, 0 external requests**; saved in [`evidence/prototype-verification.json`](evidence/prototype-verification.json). Covers: program editor render, progression tab, method selector updates live example, save toast, drop-chain toggle, simple target opens set builder, Use target fills blank rows only (does not tick), explanation/override save/clear, weekly preview apply/undo, deload preview apply/undo, training-max edit new record display, stall preview, receipt render, local-only requests.

The verifier uses the repo's Playwright Chromium resolver; all network requests other than `file:` are blocked and aborted.

### C.2 Gallery render and layout/geometry audit

Command:

```bash
node docs/design/advanced-programming-0.41/tools/render-gallery.mjs
```

Result: **62 real-Chromium captures, 0 geometry failures**. Gallery index: [`gallery/index.html`](gallery/index.html); manifest: [`gallery/manifest.json`](gallery/manifest.json); README: [`gallery/README.md`](gallery/README.md).

| Viewport/theme | Captures |
|---|---|
| 390×844 Light + Studio dark, all 13 screens | 26 |
| 390×844 Light + Studio dark, 200% text, 4 key screens | 8 |
| 412×844 Studio dark + AMOLED, 6 key screens | 12 |
| 820×1180 Light + Studio dark, 4 key screens | 8 |
| 1440×900 Light + Studio dark, 4 key screens | 8 |
| **Total** | **62** |

Narrow/large-text audit (`manifest.narrowLayoutAudit`): **26 checks** (all 13 screens × Light/dark at 320×568, 200% text) — **0 horizontal overflow, 0 clipped controls**. All captures use the isolated local prototype only; no real athlete data, no production app storage.

### C.3 Visual inspection

PNGs were opened and inspected directly (not merely generated). States inspected include:
- 390×844 Studio dark and Light: program editor Progression tab, simple target sheet, set builder, workout (advanced + simple blocks/rest dock), explanation sheet, weekly preview, progression history, receipt, deload preview.
- 412×844 AMOLED and Studio dark workout; 820×1180 Light tablet workout; 1440×900 studio dark desktop program editor; 390×844 200% explanation and workout.
- Issues found and fixed before final capture: blank module load under `file://` (prototype script changed to a local classic script; still zero network), mobile tabbar leaking on desktop, sheet background full-height blank spaces, overflow at 320/200% in program/rule/stall/simple/receipt, 200% set-row value clipping, chip wrapping, duplicate Override label, set-builder load select clipping. Final render repeated clean; see [`gallery/README.md`](gallery/README.md).

Limitations of prototype evidence:
- Prototype mirrors Studio tokens/components but does not ship production CSS/classes/routes; implementation must pass real browser/contrast/tap/origin/a11y gates (`11-regression-test-specification.md`). Prototype screenshots are design evidence, not proof production behavior changed.
- Gallery captures are design prototypes in Light/Studio/AMOLED and 100/200% text; actual color contrast audit of production UI was not re-run because no production styles changed.

## D. Final branch verification

Command run on the final branch before commit:

```bash
npm run verify
```

Result: **exit 0** — privacy check passed, typecheck passed, version 0.40.0 / versionCode 1660 passed, build-id passed, precache passed, workflow/theme guards passed, **4,592 Node tests passed (0 fail, 0 skip)**, smoke passed. No production files changed, so build-id/precache mirrors remain valid.

Also run/checked:

- `npm run privacy:setup` and `npm run privacy:setup:check` — local privacy hooks installed/verified once per worktree; pre-commit/commit-msg/pre-push hooks are used (not bypassed) for the branch commit/push.
- `node --check docs/design/advanced-programming-0.41/prototypes/prototype.js` — passed.
- `node docs/design/advanced-programming-0.41/tools/audit-current-behaviour.mjs` — passed; evidence JSON refreshed.
- `node docs/design/advanced-programming-0.41/tools/verify-prototype.mjs` — passed 14/14.
- `node docs/design/advanced-programming-0.41/tools/render-gallery.mjs` — passed 62/62, 0 geometry failures, 26/26 narrow audit.
- `git diff --stat public/main...HEAD` (after commit) — documentation/prototype/gallery-only paths; no production source/config/version/schema/Android changes. Exact file list is in the final PR and commit.

Not run / intentionally not claimed:
- Full `npm run browser:verify` (94 production browser checks) was not run for this docs-only branch; it is not applicable to docs/prototype-only changes and no production code changed. Baseline `npm run verify` was run before and after edits.
- Android Gradle/device tests were not run: no Android/native/shipped runtime files changed. Physical device/legal/release gates remain human maintainer gates and were not simulated.
- No full implementation tests exist yet; the required regression suite for implementation approval is specified in `11-regression-test-specification.md` and is not claimed as passed.

## E. Privacy and publication hygiene

- Synthetic data only: fictional athlete `Sam Rivera`, synthetic dates/loads/targets; no real athlete data, credentials, secrets, personal filesystem paths or external URLs in evidence. Competitor/research URLs appear only as public citations in documentation.
- Prototype/gallery live under `docs/design/advanced-programming-0.41/`, outside the staged web-root allowlist and precache; no production module imports them; no network requests.
- Commit and push use the repository privacy hooks; branch based on public main; draft PR only; no merge/deploy/release/tag.
