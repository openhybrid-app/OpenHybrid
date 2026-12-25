# 16 — Verification and evidence record

Baseline: public `main` `8bbcd2423df834efc8ce82a392d085e57501f261` (0.40.0 Studio 3.0, schema v23, Android `androidVersionCode` 1660).
Branch: `opencode/advanced-programming-phase-1`.
Date: 25 December 2026.

The corrective Phase 1 changes are **documentation, isolated design prototypes, synthetic evidence and audit tooling only**. No production JS/CSS/HTML, `index.html`, service worker, package/version, Android files, schema/migration source or shipped assets were modified. The authorised M1 pure modules/tests are isolated on the separate stacked branch `opencode/advanced-programming-m1`; they are not part of PR #34 and are not imported by production. No version bump, schema activation, merge, deployment, release or tag was performed.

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

## B. Deterministic current-behaviour audit probes (asserted)

Command:

```bash
node docs/design/advanced-programming-0.41/tools/audit-current-behaviour.mjs
```

Output: [`evidence/current-behaviour.json`](evidence/current-behaviour.json) (synthetic dates/loads, read-only; `setLiftTarget` probe mutates only its local throwaway fixture object). **15 explicit baseline assertions pass**; unexpected baseline drift throws and fails the audit rather than silently overwriting evidence.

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

Result: **27 functional/fixture-consistency checks passed, 0 failed, 0 console/page errors, 0 external requests**; saved in [`evidence/prototype-verification.json`](evidence/prototype-verification.json). Covers the original flows plus coherent fixture checks for all 10 workout states: before start, active, top set + rest timer, partial back-offs, completed, failed target, equipment cap, recovery hold, manual override, and repeated blocks (distinct `blockId`s). It asserts exact volume/set counts from the fixture, rest timer present only while running, no volume with zero completed sets, failed-target marking, no fabricated equipment target, Use-target fills blanks without ticking, and override/flows.

The verifier uses the repo's Playwright Chromium resolver; all network requests other than `file:` are blocked and aborted.

### C.2 Gallery render and layout/geometry audit

Command:

```bash
node docs/design/advanced-programming-0.41/tools/render-gallery.mjs
```

Result: **82 real-Chromium captures, 0 geometry failures**. Gallery index: [`gallery/index.html`](gallery/index.html); manifest: [`gallery/manifest.json`](gallery/manifest.json); README: [`gallery/README.md`](gallery/README.md).

| Viewport/theme | Captures |
|---|---|
| 390×844 Light + Studio dark, all 22 screens | 44 |
| 390×844 Light + Studio dark, 200% text, 4 key screens | 8 |
| 412×844 Studio dark + AMOLED, 7 key screens | 14 |
| 820×1180 Light + Studio dark, 4 key screens | 8 |
| 1440×900 Light + Studio dark, 4 key screens | 8 |
| **Total** | **82** |

Narrow/large-text audit (`manifest.narrowLayoutAudit`): **44 checks** (all 22 screens × Light/dark at 320×568, 200% text) — **0 horizontal overflow, 0 clipped controls**. All captures use the isolated local prototype only; no real athlete data, no production app storage.

### C.3 Visual inspection

PNGs were opened and inspected directly (not merely generated). Corrective inspection covered new Light/Dark captures: top set completed with running rest timer (537.5 kg, 1/4 sets, 2:46), partial back-offs (1,462.5 kg, 3/4), completed workout (1,925 kg, 4/4), failed AMRAP target (410 kg, 1/1, failure badge), equipment cap (2,160 kg, 3/3, no fabricated target), repeated Bench Press blocks (1,925 kg, 4/7, distinct blockIds), plus the existing program/set-builder/explanation/override/receipt/tablet/AMOLED/200% captures. Earlier visual fixes remain; see [`gallery/README.md`](gallery/README.md).

Limitations of prototype evidence:
- Prototype mirrors Studio tokens/components but does not ship production CSS/classes/routes; implementation must pass real browser/contrast/tap/origin/a11y gates (`11-regression-test-specification.md`). Prototype screenshots are design evidence, not proof production behavior changed.
- Gallery captures are design prototypes in Light/Studio/AMOLED and 100/200% text; actual color contrast audit of production UI was not re-run because no production styles changed.

## D. Corrected branch verification

The corrective pass ran `npm run verify`, the asserted audit, the 26-check prototype verifier and the 82-capture/44-layout gallery render on the final corrected branch (see final PR checks). Baseline command run before edits:

```bash
npm run verify
```

Result: **exit 0** — privacy check passed, typecheck passed, version 0.40.0 / versionCode 1660 passed, build-id passed, precache passed, workflow/theme guards passed, **4,592 Node tests passed (0 fail, 0 skip)**, smoke passed. No production files changed, so build-id/precache mirrors remain valid.

Also run/checked:

- `npm run privacy:setup` and `npm run privacy:setup:check` — local privacy hooks installed/verified once per worktree; pre-commit/commit-msg/pre-push hooks are used (not bypassed) for the branch commit/push.
- `node --check docs/design/advanced-programming-0.41/prototypes/prototype.js` — passed.
- `node docs/design/advanced-programming-0.41/tools/audit-current-behaviour.mjs` — passed; evidence JSON refreshed.
- `node docs/design/advanced-programming-0.41/tools/verify-prototype.mjs` — passed 27/27, 0 errors, 0 external requests.
- `node docs/design/advanced-programming-0.41/tools/render-gallery.mjs` — passed 82/82, 0 geometry failures, 44/44 narrow audit.
- `git diff --stat public/main...HEAD` (after commit) — documentation/prototype/gallery-only paths; no production source/config/version/schema/Android changes. Exact file list is in the final PR and commit.

Not run / intentionally not claimed:
- Full `npm run browser:verify` (94 production browser checks) was not run for this docs-only branch; it is not applicable to docs/prototype-only changes and no production code changed. Baseline `npm run verify` was run before and after edits.
- Android Gradle/device tests were not run: no Android/native/shipped runtime files changed. Physical device/legal/release gates remain human maintainer gates and were not simulated.
- M1 pure implementation tests are **not** on this branch; they exist on the separate stacked draft branch `opencode/advanced-programming-m1`, whose own verification report records the executable tests, scenario/truth-table results, legacy parity and performance evidence. No M1 test is claimed as run on PR #34.

## E. Privacy and publication hygiene

- Synthetic data only: fictional athlete `Sam Rivera`, synthetic dates/loads/targets; no real athlete data, credentials, secrets, personal filesystem paths or external URLs in evidence. Competitor/research URLs appear only as public citations in documentation.
- Prototype/gallery live under `docs/design/advanced-programming-0.41/`, outside the staged web-root allowlist and precache; no production module imports them; no network requests.
- Commit and push use the repository privacy hooks; branch based on public main; draft PR only; no merge/deploy/release/tag.
