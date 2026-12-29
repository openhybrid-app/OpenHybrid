# Phase B — capability matrix and preservation inventory

## Preserved baseline (recomputed from the checkout)

| Inventory | Baseline | Current candidate | Notes |
|---|---:|---:|---|
| Destinations | 140 (4 tab, 5 face, 74 screen, 57 sheet; 125 live/11 orphan/4 alias) | **140 unchanged** | Reused `open-activities` for History nav item; no new destination/orphan |
| Action intents | 552 | **552 unchanged** | New dashboard controls use private `data-dsh-*` intents handled by the dashboard controller; primary/History actions reuse declared intents |
| Settings entries/pages/categories | 87 / 14 / 7 | **87 / 14 / 7 unchanged** | Additive `settings.ui.dashboard` nested under existing `ui`; `strengthGoals` documented root data (NON_SETTINGS_STATE_KEYS) |
| Modules | 4 | **4 unchanged** | Module gates preserved in projections |
| Progress sections | 9 | **9 unchanged** | Internal Progress IDs/deep links preserved; Analytics areas added inside next experience |
| Capabilities (A.3 baseline) | 731 | **731 preserved** | Historical baseline files remain the A.2/A.3 evidence trail; Phase B matrix below records production implementation |
| Exercises | 5,718 (163 reviewed core + 5,555 imported; 185 reviewed instruction sets) | **unchanged** | No exercise data changes |
| Browser check inventory | 99 existing | **100** (99 preserved + 1 permanent Phase B production dashboard check) | Added to authoritative `scripts/lib/browser-check-inventory.mjs`; all existing scripts unchanged |
| Schema / migration | v24 | **v24 unchanged** | Additive fields normalised without destructive migration |
| Version / Android code | 0.41.2 / 1664 (Phase A candidate) | **0.42.0 / 1665** | Deterministic production candidate bump; unpublished review candidate |

Inventory counts are source-derived coverage, not proof that every capability
was functionally exercised. The full existing browser suite and Android gates
remain required; see verification and limitations registers.

## Phase B implementation matrix (B1–B8)

| Requirement | Implemented surface/owners | Production evidence | Status / notes |
|---|---|---|---|
| **B1 foundation** | `js/dashboard/period.js`, `strength-accounting.js`, `strength-model.js`, `dashboard-model.js`, `analytics-model.js`, `athlete-model.js` | `athlete_dashboard_b1.test.js`, `athlete_dashboard_b_production.test.js`, existing A2/A3 golden suites | **Implemented**. Canonical owners reused; no prototype imports in production; read-only; cache content-keyed |
| **B2 navigation** | `js/dashboard/view.js` (`syncDashboardNavigation`, routing), `index.html` nav item, `js/state.js` switch | production browser check #1, #8; existing destination/settings/nav/History checks | **Implemented**. Classic default/reversible; 5-item default next; 4-tab alternative; History exact overlay; Progress deep links mapped/fallback |
| **B3 Today** | `renderToday`, read model, context artwork, Why/readiness/day dialogs, active resume, reduced/empty/partial/stale | browser check #2, #6; A.2/A.3 model tests; production goldens | **Implemented**. Real data only; athlete-facing copy; first-view fit at 390/412 |
| **B4 History** | Existing `js/activities.js` overlay/calendar/day sheets + Today day sheet handoff | existing history/activity/edit/import/map checks; browser check #8; existing training-integrity tests | **Preserved/connected**. Planned vs recorded, multiple activities/day, morning walk vs outstanding strength, edit-without-duplicate, map consent remain owner-tested |
| **B5 Analytics** | All nine areas in `analytics-model.js` + `view.js` (charts, readouts, tables, muscle map, drilldown) | browser check #3, #4; production goldens; A.2 analytics tests | **Implemented**. 12 range modes incl custom/completed weeks; prev/next/latest; selected rep targets; actual goal lead; e1RM separate; chart bounds/mobile fit |
| **B6 Personalisation/persistence** | Personalise sheet in `view.js`; `persistence-contract.js`; `layout-transfer.js`; state/import/merge/settings/export sanitisation; Settings Appearance switch | browser check #1, #3; production tests #7–#11; import/merge/restore/split/mirror tests | **Implemented**, schema v24 additive. Indicators/cards/goals/styles/nav; legacy `prGoals`; explicit portable layout; device-local backup boundary; reset preserves goals/training |
| **B7 Visual/responsive** | `css/dashboard-next.css` using Studio 3 tokens; gallery | browser check #2, #4, #6, #7; previews gallery; contrast audit | **Implemented**; compare [`04-visual-review-and-gallery.md`](04-visual-review-and-gallery.md). R0 reference archive parity remains blocked |
| **B8 Review candidate** | version 0.42.0 / 1665; build-id/precache; scripts/docs/tests | [`05-verification.md`](05-verification.md), release notes, rollback, physical checklist | **Candidate ready** for independent review; manual gates explicitly not claimed |

## Explicit non-goals / preserved boundaries

- No backend/account/cloud sync, subscription, nutrition, auth or self-hosting
  changes; no remote analytics/fonts/exercise media.
- No new framework/bundler/runtime dependency.
- No real athlete data, credentials, signing material, store publication,
  merge/deploy/tag or branch-protection change.
- No change to existing 99 browser check assertions; new check runs alongside.
- No fabricated physiology, body composition, data or reference parity.
