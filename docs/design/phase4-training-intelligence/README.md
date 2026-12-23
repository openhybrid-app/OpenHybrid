# OpenHybrid Phase 4A — Training Intelligence & Coaching 3.0

**Audit, architecture and product specification (documentation only)**

- **Repository:** <https://github.com/openhybrid-app/OpenHybrid>
- **Verified public baseline:** `public/main` at `7b490ad5` (release **0.38.0**,
  `v0.38.0`, `androidVersionCode` 1656, schema **v23**)
- **Audited branch:** `opencode/phase4a-training-intelligence-audit` (created
  from `public/main`; documentation, fixtures and mockups only)
- **Date:** 24 December 2026
- **Behaviour changed:** none. No production source, version, schema,
  service-worker cache or release state was modified. No tag, merge, deploy or
  publication was performed.

## What this package is

A complete audit and design milestone for making OpenHybrid a trustworthy,
understandable hybrid training coach. It inventories what exists, traces every
calculation to its owner and consumers, reproduces suspected inconsistencies
against the real 0.38.0 modules, reviews the training science, and specifies a
consolidated architecture, UX and implementation roadmap for Phases 4B–4G.

## Read in this order

| # | Document | Answer it gives |
|---|---|---|
| 00 | [`README.md`](README.md) | Scope, evidence index, reproduction commands |
| 01 | [`01-executive-summary.md`](01-executive-summary.md) | What is strong, broken, disconnected, needed and recommended |
| 02 | [`02-capability-inventory.md`](02-capability-inventory.md) | Every requested capability, classified KEEP / EXTEND / CONSOLIDATE / CORRECT / RETIRE / BUILD |
| 03 | [`03-calculation-ownership-map.md`](03-calculation-ownership-map.md) | One table of canonical owners, aliases and duplicated logic |
| 04 | [`04-dependency-diagrams.md`](04-dependency-diagrams.md) | Recommendation, load/risk, progression and Phase 3 dependencies |
| 05 | [`05-confirmed-defect-register.md`](05-confirmed-defect-register.md) | Reproduced defects with file/line, observed vs expected, severity |
| 06 | [`06-evidence-ledger.md`](06-evidence-ledger.md) | Peer-reviewed evidence, confidence levels and threshold critique |
| 07 | [`07-unified-architecture.md`](07-unified-architecture.md) | The one-verdict, one-owner coaching architecture proposal |
| 08 | [`08-recommendation-precedence-matrix.md`](08-recommendation-precedence-matrix.md) | Deterministic precedence and conflict resolution |
| 09 | [`09-athlete-scenario-matrix.md`](09-athlete-scenario-matrix.md) | 34 deterministic synthetic athlete scenarios |
| 10 | [`10-ux-proposal.md`](10-ux-proposal.md) | Home / Workout / Finish / Progress design + rendered mockups |
| 11 | [`11-competitive-assessment.md`](11-competitive-assessment.md) | Verified public capabilities of 14 comparable products/projects |
| 12 | [`12-performance-and-data-integrity.md`](12-performance-and-data-integrity.md) | Startup, heavy history, duplicate work, offline and data safety |
| 13 | [`13-implementation-roadmap.md`](13-implementation-roadmap.md) | Prioritised 4B–4G milestones with acceptance criteria |
| 14 | [`14-acceptance-and-regression-tests.md`](14-acceptance-and-regression-tests.md) | Proposed tests and regression coverage for each milestone |
| 15 | [`15-owner-decisions-and-report.md`](15-owner-decisions-and-report.md) | Owner-facing 8-point report and decisions requiring input |

## Reproducible evidence

| Artifact | Purpose |
|---|---|
| [`repro/repro-suspected-defects.mjs`](repro/repro-suspected-defects.mjs) | Read-only deterministic reproductions A1–E6 against 0.38.0 modules |
| [`evidence/repro-output.txt`](evidence/repro-output.txt) | Captured output of the reproduction run |
| [`evidence/import-closure-0.37.1-vs-0.38.0.txt`](evidence/import-closure-0.37.1-vs-0.38.0.txt) | Static startup import-closure comparison (plausible contributor; not causation) |
| [`mockups/mockup.html`](mockups/mockup.html) | Self-contained mobile-first Studio mockups (dark, Light, 320px, 200% text) |
| [`mockups/render-mockups.mjs`](mockups/render-mockups.mjs) | Real-Chromium renderer that produced the screenshots and geometry audit |
| [`screenshots/`](screenshots/) + [`screenshots/manifest.json`](screenshots/manifest.json) | 14 rendered screenshots and their measured layout/overflow audit |

### Run the reproductions

```bash
node docs/design/phase4-training-intelligence/repro/repro-suspected-defects.mjs
node docs/design/phase4-training-intelligence/mockups/render-mockups.mjs
```

Targeted baseline tests for the touched subsystems (0.38.0, unchanged):

```bash
node --test tests/day_verdict.test.js tests/brain_recommendations.test.js \
  tests/morning_briefing.test.js tests/load_baseline.test.js tests/risk.test.js \
  tests/progression_consistency.test.js tests/adaptive_progression.test.js \
  tests/adaptive_schedule.test.js tests/equipment_environments.test.js \
  tests/return_to_training.test.js tests/time_adaptation.test.js
# 119 tests · 119 pass · 0 fail
```

## Evidence rules used in this audit

- **Confirmed** = reproduced or directly traced through executing code.
- **Preserved** = existing behaviour that looks like a defect but is
  intentionally correct (documented so later work does not "fix" it).
- **Gap** = the capability is absent or an existing owner is not connected.
- Scientific references are listed with DOI/URL in
  [`06-evidence-ledger.md`](06-evidence-ledger.md). Product heuristics are
  labelled as heuristics, never presented as settled science.
- No medical diagnosis or injury probability is inferred from training
  metrics anywhere in this specification.
