# Phase A.3 — traceability index

| Area | Implementation | Tests / evidence | Docs |
|---|---|---|---|
| **R0 reference** | No reference asset added | `baseline.json` → `blocked:reference-archive-missing`; blocked columns in `sheets/compare-*.html` | [`01-reference-status.md`](01-reference-status.md) |
| **R1 canonical Strength** | `strength-accounting.js`; `analytics-model.js` Strength/Overview; preview `dashboard-model.js` canonical range totals; `fixtures.js` `golden` scenario | 7 R1 tests in `tests/athlete_dashboard_a3_corrections.test.js`; A.3 browser golden group; A.2 golden test | [`02-calculations-and-owners.md`](02-calculations-and-owners.md) §1 |
| **R2 previous series + Load** | `analytics-model.js` aligned buckets/previous points across all areas; Load full-history snapshots; readout/table in `app.js` | 4 R2 tests in `tests/athlete_dashboard_a3_corrections.test.js`; A.3 browser previous-series + Load groups; A.2 load/range/gap tests | [`02-calculations-and-owners.md`](02-calculations-and-owners.md) §2 |
| **R3 Today** | `app.js` `activityArt`, compact Brief/readiness markup; `a2-model.js` baseline rows/freshness/friendly source labels; `dashboard.css` | A.2/A.3 browser Today groups; visible-copy hygiene assertions; Today captures at 390/412/768/1440 + styles/themes/200% | [`03-today-and-analytics.md`](03-today-and-analytics.md) §1 |
| **R4 Analytics** | `app.js` compact range/area/hero/chart/readout/table/supporting metrics; `dashboard.css` phone-first chart fit/sport-mix wrap | A.2/A.3 browser ranges/areas/chart/interaction/responsive groups; all nine areas at 390/412/768/1440 captures | [`03-today-and-analytics.md`](03-today-and-analytics.md) §2 |
| **R5 navigation** | `app.js` five-item default + four-tab alternative; History `filter`/`q` URL persistence; legacy alias preservation | A.2/A.3 browser nav/History/Back/focus groups; A.2 doc addendum | [`04-navigation.md`](04-navigation.md) |
| **R6 register + plan** | `scripts/athlete-dashboard-042-a2-baseline.mjs` owner resolution/coverage; `scripts/athlete-dashboard-042-a3-regression-plan.mjs`; `scripts/athlete-dashboard-042-a3-production-workflows.mjs`; `fixtures.js` golden scenario | `baseline.json`/`feature-parity-matrix.md`; `production-regression-plan.{md,json}`; `production-workflow-results.json`; `tests/athlete_dashboard_a3_baseline_and_plan.test.js`; A.2 baseline test | [`05-baseline-and-production-regression.md`](05-baseline-and-production-regression.md) |
| **R7 persistence contract** | `prototype/athlete-dashboard-0.42-a2/persistence-contract.js` (pure, unwired) | 8 tests in `tests/athlete_dashboard_a3_persistence_contract.test.js`; `baseline.json` deferred note | [`06-persistence-contract.md`](06-persistence-contract.md) |
| **R8 verification** | All above + `scripts/athlete-dashboard-042-a3-browser-check.mjs`, `scripts/athlete-dashboard-042-a3-capture.mjs`, updated A.2 check | Local verify/browser/capture/audit results, 102 captures, 4 comparison sheets | [`07-verification.md`](07-verification.md), [`previews/index.html`](previews/index.html), [`sheets/index.html`](sheets/index.html) |

## Stable baseline IDs preserved

- 140 destinations, 552 action intents, 87 settings entries, 9 Progress sections,
  99 production browser checks, **731 capabilities**.
- Preview controls/flows: R5 labels updated in-place (`preview:nav-five` preferred
  review candidate, `preview:nav-four` comparison alternative); no new capability
  ID added or removed. `scenario=golden` is a synthetic fixture state of the
  existing `preview:states` capability.

## Hard-stop checklist

- [x] No production runtime/CSS/HTML/SW/version/schema/signing/tag change
  (recomputed production guard in `phase-a2/baseline.json` unchanged).
- [x] No merge, no deployment, no store publication.
- [x] Phase B not started; independent review of the corrected head required.
- [ ] R0 reference visual parity — **blocked** pending owner archive (not simulated as done).
