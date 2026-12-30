# Phase A.3 — independent-review correction register (R0–R8)

**Scope:** corrections to PR #45 (base `opencode/athlete-dashboard-0.42`
@ `04f228f26bfb19108bec29bae089a4cea92b3876`) on branch
`opencode/athlete-dashboard-0.42-a2`, following reviewer decision **CHANGES
REQUESTED** on A.2 head `afd4b8e1cac1de448abad1782b055132ba9714e1`.

**Hard stop preserved:** no production runtime/asset change, no merge, no
deployment, no schema activation/version bump, no signing change, no tag, no
publication or store submission. Phase B has **not** started; independent
review of the corrected head is required first.

| ID | Requirement | Status | Evidence |
|---|---|---|---|
| **R0** | Locate/extract `~/Downloads/OpenHybrid-042-Reference.zip` (or owner-supplied location) outside repo; inspect root reference files and all nine Analytics sections; `previous/`/`original/` historical only; never substitute A.1 mockup | **BLOCKED / UNVERIFIED** (archive not present; live URL HTTP 401) | [`01-reference-status.md`](01-reference-status.md), `baseline.json` → `blocked:reference-archive-missing`, comparison sheets show explicit blocked reference column |
| **R1** | Remove competing weight×reps arithmetic from Strength analytics; use canonical owners; audit current/previous, buckets, summaries, drilldowns, tables, muscle map, dashboard totals; regress goldens and edge cases | **DONE** | [`02-calculations-and-owners.md`](02-calculations-and-owners.md) §1, [`strength-accounting.js`](../../../../prototype/athlete-dashboard-0.42-a2/strength-accounting.js), 7 R1 tests in [`athlete_dashboard_a3_corrections.test.js`](../../../../tests/athlete_dashboard_a3_corrections.test.js), golden scenario UI check |
| **R2** | Genuine previous-period series (solid current, dashed previous, legend, aligned positions, exact dates, values/delta/optional %, equivalent table, gaps/partials); fix Load historical ATL/CTL/TSB snapshots; range change never resets history | **DONE** | [`02-calculations-and-owners.md`](02-calculations-and-owners.md) §2, 4 R2 tests in [`athlete_dashboard_a3_corrections.test.js`](../../../../tests/athlete_dashboard_a3_corrections.test.js), R2 browser group (all nine areas, Load snapshot UI, All/partial/gaps) |
| **R3** | Contextual compact hero illustration (strength barbell artwork, not mountains), compact actionable Brief, readiness Today + 28-day baseline columns (Sleep/HRV/RHR), compact freshness, seven-day strip, personalised cards; preserve Athletic/Overview/artwork-off; technical provenance only in Why/info/disclosure; hide filenames/engineering terms in normal UI | **DONE** | [`03-today-and-analytics.md`](03-today-and-analytics.md) §1, R3 browser group, visible-copy hygiene assertions |
| **R4** | Compact Analytics: nine-area selector, compact dates, prominent metric + change, chart/comparison overlay/readout, expandable methodology, selectable supporting metrics, details/drilldowns, phone first view, sport-mix wrapping, remove repeated captions/redundant nav/duplicate summaries, preserve ranges/tools/depth | **DONE** | [`03-today-and-analytics.md`](03-today-and-analytics.md) §2, R4/R5 browser groups, phone first-view measurements for all nine areas |
| **R5** | Five-item navigation `Home / Train / History / Analytics / Plans` preferred review candidate; retain four-tab alternative; preserve legacy routes, Progress hub, exact-record History links, notifications, Android/browser Back, dates, filters, scroll/focus; no production nav change | **DONE** | [`04-navigation.md`](04-navigation.md), R5 browser group, A.2 nav check updated; A.2 doc addendum records superseded recommendation |
| **R6** | Preserve 731-capability register; replace generic owner/entry placeholders with specific modules/visible paths/proposed destinations; risk-prioritised production regression plan covering every capability; executable representative production browser journeys; separate inventory/simulated/real coverage; never claim parity from counts | **DONE** | [`05-baseline-and-production-regression.md`](05-baseline-and-production-regression.md), regenerated `phase-a2/baseline.json` + `feature-parity-matrix.md`, [`production-regression-plan.md`](production-regression-plan.md), [`production-workflow-results.json`](production-workflow-results.json), [`athlete_dashboard_a3_baseline_and_plan.test.js`](../../../../tests/athlete_dashboard_a3_baseline_and_plan.test.js) |
| **R7** | Prepare additive actual-goals and dashboard-preference contracts for owner review; schema v24 preserved; legacy numeric `prGoals`/history preserved; document validation/migration/import/export/restore/merge/rollback/Android mirror/device-local pref behaviour; no production persistence changes | **CONTRACT PREPARED — NOT ACTIVATED** | [`06-persistence-contract.md`](06-persistence-contract.md), pure [`persistence-contract.js`](../../../../prototype/athlete-dashboard-0.42-a2/persistence-contract.js), 8 tests in [`athlete_dashboard_a3_persistence_contract.test.js`](../../../../tests/athlete_dashboard_a3_persistence_contract.test.js) |
| **R8** | Run `npm run verify`, preserved preview tests, new regressions, baseline guard, browser verification, accessibility/performance checks; before/reference/after comparison sheets 390/412/768/1440 covering all nine areas, three Home styles, chart comparisons, selected metrics, volume reproductions, muscle maps, drilldowns, themes, 200%; inspect screenshots visually; push to PR #45; exact-head CI; correction register + evidence; stop before Phase B | **DONE except R0 visual parity blocked (documented) + exact-head CI recorded after push** | [`07-verification.md`](07-verification.md), [`previews/index.html`](previews/index.html), [`sheets/`](sheets/), exact-head CI table in verification doc / PR #45 comment |

## Hard-stop compliance (checked)

- **Production files untouched:** `productionGuard` recomputed in
  `phase-a2/baseline.json` — 0.41.2, schema v24, Android versionCode 1664,
  shipped assets 596, aggregate SHA-256 unchanged; isolation guard test passes.
- **No schema/version change:** package version 0.41.2, no migration, no
  production persistence, R7 contract is pure and unwired.
- **No merge/deploy/tag/signing/publication:** PR #45 branch only; draft until
  independent review. Exact-head CI is recorded after pushing the A.3 commit.
- **Phase B not started:** no production integration was implemented.

## Known non-visual gaps / manual gates (not simulated as done)

1. **R0 reference inspection** is blocked by the missing reference archive and
   HTTP 401 on the reference URL. If the owner supplies the archive, extract it
   outside the repo, serve it locally and rerun the comparison capture before
   treating visual parity as accepted.
2. Physical Android device/signed upgrade/live Garmin/Health Connect acceptance
   remain maintainer manual gates (unchanged from A.1/A.2).
3. `npm run verify` / preview browser checks are not a substitute for the full
   99-check production browser suite (`npm run browser:verify`) before any
   production integration; R6 executed 10 representative production workflows
   and labels coverage classes explicitly.
