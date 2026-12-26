# openHybrid 0.41.0 — Advanced Programming & Progression

**Design package + M1 foundations → production M4–M8 implementation and release**

> **Implementation status:** M1/M2/M3 foundations were consolidated and M4–M8
> were implemented and released in **OpenHybrid 0.41.0 — Advanced Programming &
> Progression** (versionCode 1662, schema v24). See
> [`docs/release-notes/0.41.0.md`](../../release-notes/0.41.0.md) and
> [`docs/release-0.41.0/README.md`](../../release-0.41.0/README.md) for the
> shipped implementation, verification and artifacts. The corpus below remains
> the normative design/specification record; its original Phase 1 planning
> status notes are historical.

- **Repository:** <https://github.com/openhybrid-app/OpenHybrid> (public, AGPL-3.0-only)
- **Baseline:** public `main` at `8bbcd2423df834efc8ce82a392d085e57501f261` (release **0.40.0 — Studio 3.0**, `androidVersionCode` 1660, schema **v23**)
- **Phase 1 branch:** `opencode/advanced-programming-phase-1` (draft PR updated with this corrective pass)
- **M1 stacked branch:** `opencode/advanced-programming-m1` (draft PR stacked on the corrected Phase 1 branch; dormant pure modules/tests only)
- **Date:** 25 December 2026
- **Status:** corrected after independent review conditional approval. **No production implementation, schema v24 persistence activation, version bump, merge, deployment, release or tag is authorised in this stage.** Both draft PRs stop for independent review.

## What this package contains

A complete Phase 1 audit and design for advanced set programming, an extensible deterministic progression engine, transparent next-session recommendations/overrides, and a progressive-disclosure Studio 3.0 experience. Every capability was traced from interface through persisted state, calculation, execution, history, analytics and subsequent recommendation in actual 0.40.0 source. Claims are separated into **confirmed in source**, **reproduced with deterministic assertions**, **publicly documented competitor capability**, **training evidence**, and **proposed/product heuristic**. The corrective pass replaces competing alternatives with explicit normative contracts.

| # | Document | Question it answers |
|---|---|---|
| 1 | [`01-existing-capability-audit.md`](01-existing-capability-audit.md) | What exists in 0.40.0 end to end, and what is wired/partial/missing? |
| 2 | [`02-feature-gap-matrix.md`](02-feature-gap-matrix.md) | What is required vs existing, and disposition/milestone? |
| 3 | [`03-competitive-research.md`](03-competitive-research.md) | What do comparable products document, and where is differentiation? |
| 4 | [`04-training-research-and-references.md`](04-training-research-and-references.md) | What does the literature support, and what is heuristic? |
| 5 | [`05-proposed-architecture.md`](05-proposed-architecture.md) | Module ownership, seven-stage contract, canonical authority and lifecycle |
| 6 | [`06-data-model-specification.md`](06-data-model-specification.md) | Exact v24 proposal, identities/occurrences, snapshots, bounds, final contribution matrix |
| 7 | [`07-progression-calculation-specification.md`](07-progression-calculation-specification.md) | Normative stages A–G, formulas, guards, rounding, overrides and explanations |
| 8 | [`08-worked-calculation-examples.md`](08-worked-calculation-examples.md) | Normative S01–S23 scenarios with exact outputs/fallbacks |
| 9 | [`09-ux-specification.md`](09-ux-specification.md) | Studio 3.0 surfaces, progressive disclosure (“Set plan”), accessibility and copy |
| 10 | [`10-migration-and-compatibility-strategy.md`](10-migration-and-compatibility-strategy.md) | Normative v24 additive migration, compatibility, rollback and recovery scenarios |
| 11 | [`11-regression-test-specification.md`](11-regression-test-specification.md) | M1 executable tests plus later UI/migration/browser/Android gates |
| 12 | [`12-implementation-milestones.md`](12-implementation-milestones.md) | M1–M8 sequence; M1 authorised as dormant foundations only |
| 13 | [`13-risk-register.md`](13-risk-register.md) | Residual risks, controls and review gates |
| 14 | [`14-recommended-release-scope.md`](14-recommended-release-scope.md) | Approved 0.41.0 loop scope and explicit deferrals |
| 15 | [`15-requirement-traceability-matrix.md`](15-requirement-traceability-matrix.md) | Requirement → contract → verification method |
| 16 | [`16-verification-evidence.md`](16-verification-evidence.md) | Corrected branch commands/results, limits and manual evidence |
| 17 | [`17-corrective-action-register.md`](17-corrective-action-register.md) | Review corrections, final owner decision register, architecture/storage decisions |
| 18 | [`18-precedence-truth-table.md`](18-precedence-truth-table.md) | Complete 96-row guard table, feasibility/override matrix and expiry rules |

## Reproducible evidence and design artefacts

| Artefact | Purpose |
|---|---|
| [`prototypes/index.html`](prototypes/index.html) | Isolated interactive Studio 3.0 design prototype using coherent synthetic fixtures only. **Not shipped.** |
| [`gallery/index.html`](gallery/index.html) + [`gallery/README.md`](gallery/README.md) | Indexed real-Chromium gallery (390/412/820/1440, Light/Studio/AMOLED, 100/200% text) including all required workout states |
| [`gallery/manifest.json`](gallery/manifest.json) | Machine-readable capture/geometry index |
| [`tools/audit-current-behaviour.mjs`](tools/audit-current-behaviour.mjs) | Read-only baseline probes with explicit assertions (fails on unexpected baseline drift) |
| [`evidence/current-behaviour.json`](evidence/current-behaviour.json) | Asserted synthetic probe output |
| [`tools/render-gallery.mjs`](tools/render-gallery.mjs) | Real-Chromium renderer + geometry/narrow audits |
| [`tools/verify-prototype.mjs`](tools/verify-prototype.mjs) | Prototype interaction + fixture-consistency verifier |
| [`evidence/prototype-verification.json`](evidence/prototype-verification.json) | Saved verifier output |

M1 modules/tests/evidence live on the stacked branch: `js/prescription/*`, `js/progression/*`, `tests/m1_*.test.js`, and `docs/design/advanced-programming-0.41/M1-IMPLEMENTATION.md`. They are not imported by the production app/precache and do not write state.

### Run the checks

```bash
node docs/design/advanced-programming-0.41/tools/audit-current-behaviour.mjs
node docs/design/advanced-programming-0.41/tools/verify-prototype.mjs
node docs/design/advanced-programming-0.41/tools/render-gallery.mjs
node --test tests/m1_*.test.js   # on the M1 stacked branch
npm run verify
```

## Accepted product/design decisions

- Keep ordinary beginner **sets × reps** workflows unchanged; use **“Set plan”** for progressive disclosure.
- Retain **15-day ease-back / 42-day restart** thresholds as transparent policy defaults (0–14 normal, 15–41 ease-back, 42+ restart).
- Optional **user-controlled reduced-training marker**; no medical inference.
- Retain the proposed 0.41.0 complete-loop scope and documented deferrals (wave/undulating periodisation, full guided myo/cluster UX, blank routine editor, automated circuit rounds, goal ETA projections, self-hosted sync, running expansion).
- Studio 3.0 visual language and local-first operation unchanged.

## Baseline facts confirmed during the audit

- **4,592 Node tests** pass on baseline 0.40.0; schema v23; Android versionCode 1660; public main baseline `8bbcd2423df834efc8ce82a392d085e57501f261`.
- Current UI exposes four progression styles, a global step/goal/recovery toggle, per-set shapes/effort/failure/sides, warm-up/drop/AMRAP type rows, legacy per-exercise rest preference, supersets/circuit groups and templates.
- Generic prescriptions hold one sets × reps pair per exercise/day; no per-set targets, structured blocks or repeated blocks.
- J&T training max exists in the model but is not wired to state/UI; progression evaluators ignore equipment environment; drop rows break comparability; tempo is stored but not materialised; per-set rest is not settable; preview and cockpit pass different inputs; duplicated effort readers disagree on malformed imports; `prGoals` is not read by progression. See `01` §C and `evidence/current-behaviour.json`.

## Evidence rules

- **Confirmed / asserted** means observed in 0.40.0 source or deterministic probes with assertions.
- **Normative** means approved in this corrective pass; **Future/deferred** is explicitly labelled.
- No medical/injury claims, no fabricated training data, no real athlete data, no secrets/personal paths.
- Visual evidence is generated with real Chromium at required viewports/themes/text scales and inspected; screenshots are design evidence, not proof production code changed.
