# openHybrid 0.41.0 — Advanced Programming & Progression

**Phase 1: existing capability audit, research, data/progression specification and Studio 3.0 design prototypes**

- **Repository:** <https://github.com/openhybrid-app/OpenHybrid> (public, AGPL-3.0-only)
- **Baseline:** public `main` at `8bbcd2423df834efc8ce82a392d085e57501f261` (release **0.40.0 — Studio 3.0**, `androidVersionCode` 1660, schema **v23**)
- **Audit branch:** `opencode/advanced-programming-phase-1`
- **Date:** 25 December 2026
- **Status:** PROPOSED — awaiting independent technical/product review. **This package does not implement production functionality, change schema, bump version, merge, merge/ deploy or release anything.**

## What this package contains

A complete Phase 1 audit and design for advanced set programming, an extensible progression engine, transparent next-session recommendations, and a progressive-disclosure Studio 3.0 experience. Every capability was traced from its interface through persisted state, calculation, execution, history, analytics and subsequent recommendation in the actual 0.40.0 source. Claims are separated into **confirmed in source**, **reproduced with a deterministic probe**, **publicly documented competitor capability**, **training evidence**, and **proposed design/product heuristic**.

Read in this order:

| # | Document | Question it answers |
|---|---|---|
| 1 | [`01-existing-capability-audit.md`](01-existing-capability-audit.md) | What actually exists in 0.40.0, end to end, and where is it wired, partial or missing? |
| 2 | [`02-feature-gap-matrix.md`](02-feature-gap-matrix.md) | What is required vs existing, and what is the disposition? |
| 3 | [`03-competitive-research.md`](03-competitive-research.md) | What do credible comparable products document, and where can OpenHybrid differentiate? |
| 4 | [`04-training-research-and-references.md`](04-training-research-and-references.md) | What does the literature support, what is emerging, and what remains a heuristic? |
| 5 | [`05-proposed-architecture.md`](05-proposed-architecture.md) | How should the canonical prescription, progression and recommendation layers be owned? |
| 6 | [`06-data-model-specification.md`](06-data-model-specification.md) | Exact proposed shapes, identities, snapshots, invariants and bounds. |
| 7 | [`07-progression-calculation-specification.md`](07-progression-calculation-specification.md) | Deterministic progression rules, precedence, rounding, eligibility and fallbacks. |
| 8 | [`08-worked-calculation-examples.md`](08-worked-calculation-examples.md) | Worked scenarios with inputs, calculations, outputs, explanations and fallback behaviour. |
| 9 | [`09-ux-specification.md`](09-ux-specification.md) | Studio 3.0 surfaces, progressive disclosure, states, copy and accessibility. |
| 10 | [`10-migration-and-compatibility-strategy.md`](10-migration-and-compatibility-strategy.md) | Schema v24 proposal, legacy compatibility, backup/import/merge, history protection. |
| 11 | [`11-regression-test-specification.md`](11-regression-test-specification.md) | Required pure, browser, migration and performance tests. |
| 12 | [`12-implementation-milestones.md`](12-implementation-milestones.md) | Order of work, dependencies and regression gates. |
| 13 | [`13-risk-register.md`](13-risk-register.md) | Material risks, controls and open decisions. |
| 14 | [`14-recommended-release-scope.md`](14-recommended-release-scope.md) | What should ship in 0.41.0 and what warrants a later release. |
| 15 | [`15-requirement-traceability-matrix.md`](15-requirement-traceability-matrix.md) | Requirement → document → owner → verification method. |
| 16 | [`16-verification-evidence.md`](16-verification-evidence.md) | Commands run, results, limits and manual evidence. |

## Reproducible evidence and design artefacts

| Artefact | Purpose |
|---|---|
| [`prototypes/index.html`](prototypes/index.html) | Interactive, self-contained Studio 3.0 design prototype using synthetic data only. **Design artefact — not shipped, no production code touched.** |
| [`gallery/index.html`](gallery/index.html) + [`gallery/README.md`](gallery/README.md) | Indexed visual gallery (real Chromium captures at 390/412/820/1440, Light/Studio/AMOLED, large text). |
| [`gallery/manifest.json`](gallery/manifest.json) | Machine-readable gallery index (screen, viewport, theme, text scale, dimensions). |
| [`tools/audit-current-behaviour.mjs`](tools/audit-current-behaviour.mjs) | Read-only deterministic probes against 0.40.0 modules. |
| [`evidence/current-behaviour.json`](evidence/current-behaviour.json) | Captured probe output (synthetic data only). |
| [`tools/render-gallery.mjs`](tools/render-gallery.mjs) | Real-Chromium renderer that produced and measured the gallery. |

### Run the audit and prototype checks

```bash
node docs/design/advanced-programming-0.41/tools/audit-current-behaviour.mjs
node docs/design/advanced-programming-0.41/tools/render-gallery.mjs
```

The prototype is intentionally isolated under `docs/design/advanced-programming-0.41/`. It is not imported by the app, is not in `sw.js`, is not in the production web root allowlist, and uses no network, remote font, analytics or real athlete data.

## Baseline facts confirmed during the audit

- **4,592 Node tests** pass on the baseline (`npm run verify`), with typecheck, version/build-id/precache/workflow/theme guards and smoke.
- The active public schema is **v23**; archived weeks can live in `HybridStateSlicesDB`, synchronized logically through the one `appState` object.
- Current UI exposes **four** progression styles (`double`, `linear`, `rep-first`, `autoregulated`), a global step/size and goal buffer, per-case recovery caution and return staging.
- Current logger supports rep, timed and distance set shapes; warm-up (`W`), drop (`D`) and AMRAP (`F`) types; a separate failure flag; RIR 0–4 in half steps (stored with derived RPE 6–10); tempo; per-exercise rest preference; supersets/circuit groups; and independent L/R sides.
- Generic prescriptions hold **one sets × reps pair per exercise per week** (`sets`, `reps`, optional rest/load/effort/shape/load identity/tempo/notes/alternatives/circuit group). There is **no generic per-set target model**.
- `state.exercisePrefs` and plan prescriptions support exercise-level effort ranges but not per-set effort/repetition progressions.
- The built-in J&T Shed model computes top-set + back-off and percentage-based work, but its **training max is not connected to state or UI**; the model returns `needsTrainingMax: true` and `load: null` (reproduced in probe output).
- Progression evaluators do not pass the active **equipment/environment profile** into history, so recommendations can compare loads from two different gyms/machines (reproduced). The logger's previous-values panel *does* filter by environment, so surfaces can disagree.
- Drop sets are valid working rows in progression history; adding one can make the session uncomparable or change set counts (reproduced).
- Rest per set exists only as a legacy/imported field: the current set sheet writes an **exercise-level remembered override** and clears the row's own `restSec`.
- Prescription `tempo` is stored/exported but is not copied into materialised set rows or shown in the logger; prescription notes/alternatives are also not surfaced in the cockpit/preview.
- Recovery and return logic is rich but currently separate from the progression policy; there is no explicit illness/reduced-training context and no single explanation sheet that joins previous performance, rule, evidence, rounding and recovery adjustment.

## Owner decisions requested after review

The review package deliberately states a recommended default for every material policy choice. Maintainers should confirm or amend these seven items before implementation starts:

1. **Canonical model direction:** introduce a v24 canonical prescription/block model and keep legacy fields as a derived compatibility mirror, rather than stretching the current name-keyed sidecar indefinitely.
2. **History protection:** freeze an immutable per-session prescription snapshot at session start/completion, while keeping legacy history untouched.
3. **Set-equivalent accounting:** counts/volume/PR/e1RM/progression eligibility matrix in §6/§7 (especially drop sets, rest-pause, myo-reps, cluster sets and back-off sets).
4. **Policy precedence:** manual override > deload/return > recovery hold layer > exercise rule > program/global default; recovery never rewrites long-term policy.
5. **Easing-back threshold:** retain 15/42-day thresholds as documented heuristics (14 days remains normal) or adjust after owner review.
6. **0.41.0 scope:** ship the narrow, coherent M1–M6+partial M7 slice recommended in [`14-recommended-release-scope.md`](14-recommended-release-scope.md); hold wave/undulating blocks, full circuit taxonomy and cross-device sync for later releases.
7. **Mode labels:** keep beginner surface as “sets × reps” and progressively disclose “Set plan” (not “Advanced programming”) so ordinary logging remains unchanged.

## Evidence rules used

- **Confirmed / reproduced** means observed in the 0.40.0 source or the deterministic probe script.
- **Documented** means stated on an official product page/help centre (or clearly labelled independent source for limitations); competitor marketing claims are not treated as evidence of training efficacy.
- **Supported / emerging / heuristic** follow the training-research ledger. No medical or injury-prediction claim is made anywhere in this design.
- Proposed behaviour is clearly labelled **PROPOSED** and is not described as shipped.
