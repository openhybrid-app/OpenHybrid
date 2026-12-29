# Phase A.2 → Phase B — proposed staged plan, rollback and preservation gates

*Proposal only. Phase A.2 stops at independent review. No stage below is authorised,
started, merged, deployed or released by this branch.*

## 0. Entry gate (current stop point)

Review the Phase A.2 draft PR exact head with the P0 baseline, feature-parity
matrix, 63 focused tests, 17 browser-check groups, 68-image gallery and docs.
Required before Phase B:
1. Owner supplies the missing `OpenHybrid-042-Reference.zip` or an accessible
   reference capture; rerun reference inspection/capture before claiming visual
   parity.
2. Owner chooses navigation Option B (recommended four tabs + prominent History)
   or explicitly approves Option A five items. No fifth tab is assumed approved.
3. Owner accepts/edits additive persistence proposals for actual rep goals and
   indicator/presentation prefs; no schema change is made until separately approved.
4. Owner confirms production owner-observation fixes (see `05-calculations-and-owners.md` §3).
5. Exact-head CI green; no unresolved privacy/licence questions.

## 1. Stage plan

| Stage | Work | Gate before next stage |
|---|---|---|
| **1 · Reference re-baseline** | Once reference is available, inspect every A.2 reference screen/interaction outside the repo; record any visual/interaction corrections; update preview and capture new before/reference/after comparisons. | Owner/reviewer accepts visual direction/parity and correction register. Missing reference remains blocked; do not fake parity. |
| **2 · Contracts & additive persistence design** | Update `docs/ENGINEERING_CONTRACTS.md`, metric inventory, settings/schema/versioning docs and navigation/action registry plan. Define additive `state.strengthGoals` and `settings.ui.dashboard.performance` (optional presentation prefs) with validation, migration from v24, backup/import/merge/restore/Undo, ID conflict rules, legacy `prGoals` compatibility and privacy impact. | Approved exact schema/settings contract + tests plan; separate owner approval for migration; no implementation yet. |
| **3 · Canonical owner hardening** | Fix the seven A.1 owner observations in their owners with focused tests: completeness denominator, e1RM precision, legacy Home inline reads retirement/redirect, running real-clock week, explicit week-start parameter, modality-specific high-intensity fields, load through-date injection. Add synthetic golden/duplicate/supplementary/cadence/DST tests. | Owner tests green; no second formula; typecheck/docs updated. |
| **4 · Pure production view model** | Promote A.2 read model (`a2-model.js`, `analytics-model.js`) into an approved production pure module (e.g. `js/dashboard/...`), no DOM/storage; reuse canonical owners; add performance/caching keyed by state revision; keep synthetic preview fixtures outside production precache. | Unit/model/performance tests on multi-year history; no production UI change yet. |
| **5 · Design-system components** | Promote Studio components/tokens: Today variants + artwork topic, Training Brief/Why, provenance, ready strip states, nav proposal decision, Analytics hub/tabs, ranges, accessible chart component, muscle map wrapper, disclosure patterns. Preserve 44px/200%/reduced-motion/light-dark-AMOLED contrast. | Contrast/tap-map/browser visual review, 320/390/412/768/1440 + 200%, reduced motion, owner accepts. |
| **6 · Today + History integration** | Wire behind reviewable feature flag/rollback path to existing Home/History? Keep Today decision/history owners canonical. Preserve Training/Plans/logger flows and all existing destination IDs; if Option B, keep four tabs and prominent History (no fifth tab). Preserve mixed plan/recorded, duplicates, unknown load, active resume, notification entry, workout return, Settings gear. | Focused browser tests incl. offline, notification/Back/scroll restoration, logger return, edit/delete Undo unaffected; flag-off fallback verified. |
| **7 · Analytics hub + Progress compatibility** | Integrate nine areas/reports as production views over existing owners; preserve Progress hub and every existing Progress destination/deep link (redirect/alias plan for legacy `progress/*` IDs with no orphan growth). Do not duplicate shipped strength/muscle/running/recovery/body/muscle screens or their formulas. | All navigation/action intent tests; preserved screens browser checks; no orphan additions; chart/table/drilldown consistency. |
| **8 · Persistence activation (only if approved)** | Implement additive schema/settings version bump separately; migration with backup, validation, merge/restore/Undo; encrypted backup round-trip; goal editor and pref controls if approved; old v24 imports remain safe; no destructive migration. | Migration/reload/export/import/Undo/merge tests, privacy/security review, exact docs update. |
| **9 · Full verification & release prep** | Run full `npm run verify`, `npm run browser:verify` (99-check suite), `npm run preflight`, contrast/perf/tap audits, Android verification/physical Pixel, signed upgrade, live Garmin/Health Connect manual gates, licence/privacy docs, build-id/precache regeneration as required. | Green exact-head production CI, physical/manual/owner approvals, clean verified `main` checkout. Release/deploy/store publication only by explicit separate owner action. |

## 2. Rollback plan

- **Feature flag/fallback:** all production UI integration is staged behind a
  reviewable flag/build path; flag off returns the shipped Today/History/Progress
  owners without data migration. Remove flag only after physical/owner acceptance.
- **Additive storage only:** new `strengthGoals` / preference fields are additive;
  legacy `prGoals` and existing Home card/UI settings remain readable and unchanged.
  Older builds ignore unknown fields; backups made before migration remain
  restorable. If activation fails validation, stop activation and restore the
  pre-migration backup; never destructively rewrite legacy data.
- **Canonical owner rollback:** owner hardening changes are isolated, individually
  tested and revertible commits; preview composition remains read-only until
  promoted. No production owner consumes preview-only fields.
- **Navigation rollback:** if Option B/A causes discoverability issues, internal
  IDs/deep links stay stable so routing can be reverted independently of screens;
  no fifth-tab registry change is made without approval.
- **Service worker/release:** any shipped asset change updates generated
  build-id/precache via scripts only; release failure keeps prior verified PWA/
  Android build available; no store publication in Phase A.2.

## 3. Preservation tests required for Phase B (must stay green)

1. Full existing 99-check production browser inventory (unchanged) + new focused
   Today/History/Analytics/chart/muscle-map/Back/accessibility journeys.
2. P0 baseline diff guard recomputed with intentional registry updates only when
   approved; every existing destination ID/action intent accounted for; no new
   undeclared orphans.
3. Preserved surfaces: Train logger/active cockpit/GPS/manual/conditioning/FIT;
   Plans activation/editor/revisions/calendar; History edit/delete+Undo/repeat/
   share; Settings/Profile/About/licences; notifications/Android Back; export/
   backup/import/merge/restore.
4. Data integrity: one-session-once accounting, duplicate review/manual link/
   supplementary recording, unknown load/RPE/HR-zones never zero, mixed week
   golden, RPE edits/reclassification/restore, strength goldens 2,502.5/60/5-or-6/
   640/400, bench +12.5, actual vs e1RM goals, cadence, body measured-only,
   consistency denominator, plan missed/skipped/moved/upcoming, DST/leap/locale
   weeks, date-derived weekdays.
5. Charts: click/tap/drag/keyboard, readout/legend/units/ticks, equal-previous
   toggle, gaps, All values table, drilldown Back/scroll/focus, coherent numbers
   across chart/totals/insights/table/drilldown.
6. Accessibility/design: 320/390/412/768/1440, 200% text, light/dark/AMOLED/
   accents/custom, reduced motion, 44px targets, safe areas, focus return, no
   horizontal overflow, contrast audit/tap map.
7. Isolation/privacy: synthetic fixtures only, zero external requests/analytics,
   no device storage writes except approved production persistence owners, schema
   migration/backup tests, no credentials/real athlete data, notices/licences.
8. Release gates: offline install/update, build-id/precache/version guards,
   Android Gradle/unit/instrumentation, physical Pixel acceptance, signed upgrade,
   live provider manual validation, store publication approvals.

## 4. Explicit non-goals carried forward

- No backend/account/cloud sync or new remote service.
- No fabricated health/training data, no inferred body composition, no untested
  1RM claim, no causal recovery claims, no predictor mislabelled as measured.
- No new dependency/framework/bundler in runtime; vanilla ES modules + CSS.
- No parallel progress/audit tracker; update owning registries/docs instead.
- No merge/deploy/tag/publication without exact-head owner review and gates.
