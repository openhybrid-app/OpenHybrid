# OpenHybrid 0.42 — Athlete Dashboard Phase A.3 review corrections

Phase A.3 applies the independent-review corrections R0–R8 to PR #45 on branch
`opencode/athlete-dashboard-0.42-a2` (base
`opencode/athlete-dashboard-0.42` @ `04f228f26bfb19108bec29bae089a4cea92b3876`),
preserving all Phase A.1/A.2 work. **No production runtime, persistence, schema,
version, signing, tag, deployment or release changes were made. Phase B has not
started; independent review of the corrected head is next.**

## Evidence index

| Document | Contents |
|---|---|
| [`00-correction-register.md`](00-correction-register.md) | R0–R8 status, evidence links, hard-stop compliance, non-visual gaps |
| [`01-reference-status.md`](01-reference-status.md) | R0 reference archive search/recheck and **BLOCKED / UNVERIFIED** status |
| [`02-calculations-and-owners.md`](02-calculations-and-owners.md) | R1 canonical strength accounting regressions + R2 previous-period series/Load snapshots |
| [`03-today-and-analytics.md`](03-today-and-analytics.md) | R3 Today + R4 Analytics UI corrections and phone first-view evidence |
| [`04-navigation.md`](04-navigation.md) | R5 five-item preferred candidate + four-tab alternative + preservation |
| [`05-baseline-and-production-regression.md`](05-baseline-and-production-regression.md) | R6 731-capability register, risk-prioritised plan, 10 real production workflows |
| [`06-persistence-contract.md`](06-persistence-contract.md) | R7 additive goals/preferences contract (schema v24, not activated) |
| [`07-verification.md`](07-verification.md) | R8 local verification/browser/capture/audit commands and results |
| [`08-traceability.md`](08-traceability.md) | Requirement → files/tests/evidence map |
| [`production-regression-plan.md`](production-regression-plan.md) | Risk-prioritised production regression ledger for all 731 capabilities |
| [`production-workflow-results.json`](production-workflow-results.json) | Exact results of 10 existing production browser checks |
| [`previews/index.html`](previews/index.html) | A.3 visual evidence gallery (**102 synthetic captures**) |
| [`sheets/index.html`](sheets/index.html) | Before / Reference (BLOCKED) / After comparison sheets at 390/412/768/1440 |

## Commands

```sh
node scripts/athlete-dashboard-042-a2-baseline.mjs --check
node scripts/athlete-dashboard-042-a3-production-workflows.mjs   # 10 representative existing production checks
node scripts/athlete-dashboard-042-a3-regression-plan.mjs         # regenerates risk-prioritised ledger
node scripts/athlete-dashboard-042-a2-browser-check.mjs           # updated preserved preview check (18 groups)
node scripts/athlete-dashboard-042-a3-browser-check.mjs           # A.3 review-correction browser check
node scripts/athlete-dashboard-042-a3-capture.mjs                 # 102 captures + comparison sheets
npm run verify                                                    # full local repo gate
```

## Scope warning

The A.3 preview is isolated and read-only over synthetic fixtures. The reference
archive `OpenHybrid-042-Reference.zip` is still missing and the reference URL
returns HTTP 401, so **R0 visual parity is unverified (blocked)**. Comparison
sheets never substitute the A.1 mockup for the missing reference. R6 production
workflow evidence is representative, not a claim that all 731 capabilities were
individually regression-tested; full production preflight/browser suite remains
required before any production integration.

[Follow-up A.3.1 review and comparisons](09-preview-31.md)
