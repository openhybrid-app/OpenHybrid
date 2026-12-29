# Phase B — capability matrix and preservation inventory (B.1 updated)

> **B.1.1 supersedes B.1 counts below:** inventory is **103** checks, register has **153/153 Critical** verified (144 baseline + 9 Phase B; 116 direct next-workflow + 37 New-shell navigation/return), gallery is **62 entries (53 screenshots + 9 sheets)** + 12 accents. The rows below are the historical B.1 milestone record; see R10–R15 rows and [`13-b11-correction-register.md`](13-b11-correction-register.md).

## Preserved baseline (recomputed from the checkout)

| Inventory | Baseline | Current candidate | Notes |
|---|---:|---:|---|
| Destinations | 140 (4 tab, 5 face, 74 screen, 57 sheet; 125 live/11 orphan/4 alias) | **140 unchanged** | Reused `open-activities` for History nav item; no new destination/orphan |
| Action intents | 552 | **552 unchanged** | New dashboard controls use private `data-dsh-*` intents handled by the dashboard controller; primary/History actions reuse declared intents |
| Settings entries/pages/categories | 87 / 14 / 7 | **87 / 14 / 7 unchanged** | Additive `settings.ui.dashboard` nested under existing `ui`; `strengthGoals` documented root data (NON_SETTINGS_STATE_KEYS) |
| Modules | 4 | **4 unchanged** | Module gates preserved in projections |
| Progress sections | 9 | **9 unchanged** | Internal Progress IDs/deep links preserved; Analytics areas added inside next experience |
| Capabilities (A.3 baseline) | 731 | **731 preserved + 35 new Phase B = 766 register** | [`capability-register.json`](capability-register.json) / `.md` generated and guarded by `npm run dashboard:register:check` |
| Critical capabilities with meaningful evidence | A.3 30/144 real-workflow | **153/153 real executable evidence** | 144 baseline + 9 new Phase B Critical; 116 direct next-dashboard workflow evidence + 37 New-shell navigation/return checks; 0 Critical lack next evidence |
| Exercises | 5,718 (163 reviewed core + 5,555 imported; 185 reviewed instruction sets) | **unchanged** | No exercise data changes |
| Browser check inventory | 99 existing | **103** (99 preserved + production dashboard + B.1 regression + B.1 next-dashboard workflows + B.1.1 new-navigation check) | Added to authoritative `scripts/lib/browser-check-inventory.mjs`; inventory fingerprint recomputed in Phase A.2 baseline |
| Schema / migration | v24 | **v24 unchanged** | Additive fields normalised without destructive migration |
| Version / Android code | 0.41.2 / 1664 (Phase A candidate) | **0.42.0 / 1665** | Deterministic production candidate bump; unpublished review candidate; private signed candidate verified (R13) |

Inventory counts are source-derived coverage; the machine-readable register
maps all **153 Critical** (144 baseline + 9 Phase B) and all 35 new Phase B
capabilities to specific shipped browser checks/Node tests with stable ID,
owner, entry point, Classic/New availability, evidence type, status and manual
gate. It remains a coverage ledger, not proof that every capability ran
independently; `npm run browser:verify` (103 checks) and `npm run verify`
remain required.

## Phase B.1 correction matrix (R1–R9)

| Requirement | Implemented surface/owners | Production evidence | Status / notes |
|---|---|---|---|
| **R1 strength metric integrity** | `strength-metrics.js`, `strength-model.js`, `analytics-model.js` selected-metric model, `view.js` observed panel/target | `athlete_dashboard_b1_strength_integrity.test.js` (11), browser R1 group, B1 workflows | **DONE**. Actual observed reps lead when actual goal selected; no e1RM substitution; multiple goals/units/history/setup isolation; all-nine audit |
| **R2/R3 persistence/restore/rollback** | `persistence-contract.js`, `layout-transfer.js`, `view.js` structured feedback + confirmation; `js/settings.js`, `js/state/import-merge.js`, Android mirror | `athlete_dashboard_b1_persistence.test.js` (8), browser R2/R3 group, next workflow Settings check, `athlete_dashboard_b_production.test.js` | **DONE**. Fail-closed invalid/malformed, explicit empty-goal confirm, structured truthful layout feedback, atomic add/mutation rollback on save false/throw, device-local privacy boundary |
| **R4 visual/readable/accessibility** | `css/dashboard-next.css`, vector artwork + Brief enrichment, measured chart SVG labels, collision filter, gallery script | Browser R4 chart/a11y groups (5 widths × 9 areas + themes/accents/200%/reduced/long names/large values/1040-day), 60 indexed entries (51 screenshots + 9 sheets) + 12 accents | **DONE**. Rendered labels ≥10.8 px, no overlap/outside/clipped points, 44px targets, no overflow; R0 external reference parity remains blocked |
| **R5 dependency/revision cache** | `cache-keys.js`, `athlete-model.js` lazy areas/only adapters, `dashboard/state.js`, `js/state.js` revision hooks | `athlete_dashboard_b1_performance_cache.test.js` (4), benchmark `performance-b1.json`, doc 12 | **DONE**. WeakMap managed revision + dependency signature skipping heavy fields; inactive Analytics lazy; bounded caches; 10y initial −47.5%, large GPS cached <0.01 ms |
| **R6 capability register + next-mode workflows** | `scripts/lib/athlete-dashboard-042-b1-capability-coverage.mjs`, `scripts/athlete-dashboard-042-b1-capability-register.mjs`, two new browser suites | `capability-register.{json,md}` (766; 144/144 Critical), `athlete_dashboard_b1_capability_register.test.js` (3), next-dashboard workflows 5 groups, regression 5 groups | **DONE**. Every Critical has real evidence; 107 Critical and 35 new Phase B capabilities include next-dashboard-enabled evidence; inventory 102 |
| **R7 defaults/introduction/demo** | `js/ui/customize.js` resolution/intro helpers, `js/state.js` fresh boot, onboarding finish, `js/demo/dataset.js`, `view.js` intro dialog | `athlete_dashboard_b1_default_intro.test.js` (5), browser R7 group (existing/fresh/demo/explicit/active/Escape/switch/reload) | **DONE**. Fresh installs default New; existing stay Classic until clear dismissible introduction; explicit prefs always win; classic reversible; demo uses New |
| **R8 gallery + inspection** | `scripts/athlete-dashboard-042-production-capture.mjs`, `previews/index.html`, `manifest.json` | 60 indexed entries across 38 groups (51 screenshots + 9 comparison/contact sheets; all 37 evidence areas) + 12 accent renders | **DONE**. Screenshots inspected; defects fixed (strip clipping, label overlap/default gap, hero CTA accent, appearance scroll); R0 remains blocked/unverified |
| **R9 verification/push/PR/CI** | Verification commands + docs + logical commits + PR #46 exact-head CI | [`05-verification.md`](05-verification.md), [`11-b1-correction-register.md`](11-b1-correction-register.md), PR #46 comment/CI | **IN PROGRESS → record exact results after final commit/push**; manual gates remain open |

## Phase B.1.1 hardening corrections (R10–R15)

| Requirement | Implemented surface/owners | Production evidence | Status / notes |
|---|---|---|---|
| **R10 `strengthGoals` boundaries** | `persistence-contract.js`, `import-validate.js`, `import-merge.js`, `settings.js`, `state/mirror.js`, `state.js`, `layout-transfer.js`; Node + Chromium regressions | `athlete_dashboard_b1_r10_strength_goals_boundaries.test.js` (7), browser R10 group (general JSON null/malformed/mixed/missing/empty confirmation/quota/reload), archive/snapshot/mirror/split/rollback matrix | **DONE**. Missing preserves local; null rejects with `goals-null`; malformed/mixed reject replacement and report merge deterministically; `[]` requires explicit confirmation; actual Android mirror path fails closed; legacy `prGoals` read-only; schema v24 |
| **R11 153 Critical register + New nav/return** | register generator + coverage map + `athlete-dashboard-042-b1-new-navigation-browser-check.mjs` | `capability-register.{json,md}` (153/153 Critical verified; 116 direct + 37 navigation/return; explicit 9 Phase B Critical results); inventory **103**; guard tests updated | **DONE**. Each Critical has stable ID/owner/production entry point/Classic+New availability/specific executable tests/evidence type/status/manual gate; 37 formerly Classic-only capabilities verified through New Shell/reversible switch; no generic/inventory references |
| **R12 targeted visual polish** | `js/dashboard/view.js`, `css/dashboard-next.css`, `scripts/athlete-dashboard-042-production-capture.mjs` | R12 browser group (3×3 mobile/tablet category grid, 9-col desktop, full accessible/current names, chart-first, grouped Strength 2+2/3/1 controls, multi-session weekly strip, 200% reflow); gallery **62 entries (53 screenshots + 9 sheets)**, 38 groups, 12 accents | **DONE**. All nine areas, 320–1440, themes/200%/states inspected; R0 reference parity remains blocked |
| **R13 private Android candidate** | Existing signing identity, Gradle builds, instrumentation, WebView CDP check, signed upgrades | [`14-android-candidate-and-upgrades.md`](14-android-candidate-and-upgrades.md): 99/99 unit tests, lint 0/88, 29 instrumented (3 skipped gates then restart/upgrade PASS), signed APK/AAB verify OK, upgrades 0.41.1→0.42.0 and private 0.41.2→0.42.0, WebView dashboard/nav/resume/Back PASS | **DONE (private, publication stopped)**. Artifacts outside Git; fixed cert/package/Garmin preserved; no secrets committed |
| **R14 main-target consolidation** | Public main 0.41.2 `fb284d36`; branch linear descendant; PR #46 retargeted to `main`; #44/#45 preserved open | PR #46 consolidated 0.42.0 candidate; main-target workflows include Required verification, privacy/static/Android/browser shards 1–3 and security scans (CodeQL/Semgrep/dependency review) | **DONE (exact-head CI recorded on PR)**; no merge/close/force/gate change; owner merge permission/approval remains owner decision |
| **R15 final verification** | Full local + Chromium + Android + main-target CI | [`05-verification.md`](05-verification.md): verify 4,996 tests PASS; 103/103 browser checks PASS; contrast/perf/tap; exact-head CI | **Local DONE; CI exact-head recorded pending final push**; manual gates remain honest |

## Legacy Phase B implementation matrix (B1–B8)

| Requirement | Implemented surface/owners | Production evidence | Status / notes |
|---|---|---|---|
| **B1 foundation** | `js/dashboard/period.js`, `strength-accounting.js`, `strength-model.js`, `dashboard-model.js`, `analytics-model.js`, `athlete-model.js`, `cache-keys.js` | `athlete_dashboard_b1.test.js`, `athlete_dashboard_b_production.test.js`, B1 suites | **Implemented**. Canonical owners reused; no prototype imports in production; read-only; revision/dependency-keyed cache |
| **B2 navigation** | `js/dashboard/view.js` (`syncDashboardNavigation`), `index.html` nav item, `js/state.js` switch | Production browser check #1/#8; existing destination/settings/nav/History checks; next workflows | **Implemented**. Classic/New reversible; five-item default; four-item alternative; History exact overlay; Progress deep links mapped/fallback |
| **B3 Today** | `renderToday`, read model, context artwork, Brief/Why/readiness/day dialogs, active resume, reduced/empty/partial/stale | Production browser check #2/#6; B1 regression R7; next workflows | **Implemented**. Real data only; athlete-facing copy; first-view fit at 390/412 |
| **B4 History** | Existing `js/activities.js` overlay/calendar/day sheets + Today day sheet handoff | Existing history/activity/edit/import/map checks; production browser check #8; next workflow History | **Preserved/connected**. Planned vs recorded, multiple activities/day, morning walk vs outstanding strength, edit-without-duplicate, map consent |
| **B5 Analytics** | All nine areas in `analytics-model.js` + `view.js` (charts, readouts, tables, muscle map, drilldown) | Production browser check #3/#4; B1 regression R1/R4; next workflow suites | **Implemented**. 12 range modes incl custom/completed weeks; prev/next/latest; selected rep targets; actual goal lead; e1RM separate; measured chart labels/bounds/mobile fit |
| **B6 Personalisation/persistence** | Personalise sheet in `view.js`; `persistence-contract.js`; `layout-transfer.js`; state/import/merge/settings/export sanitisation; Settings Appearance switch | Production browser check #1/#3; B1 persistence/transfer tests; next workflows | **Implemented**, schema v24 additive. Indicators/cards/goals/styles/nav; legacy `prGoals`; explicit portable layout; device-local backup boundary; reset preserves goals/training |
| **B7 Visual/responsive** | `css/dashboard-next.css` using Studio 3 tokens; expanded gallery | Browser R4 + production browser check #2/#4/#7; previews gallery; contrast audit | **Implemented**; compare [`04-visual-review-and-gallery.md`](04-visual-review-and-gallery.md). R0 reference parity remains blocked |
| **B8 Review candidate** | version 0.42.0 / 1665; build-id/precache; scripts/docs/tests | [`05-verification.md`](05-verification.md), release notes, rollback, physical checklist | **Candidate ready for independent review**; manual gates explicitly not claimed |

## Explicit non-goals / preserved boundaries

- No backend/account/cloud sync, subscription, nutrition, auth or self-hosting changes; no remote analytics/fonts/exercise media.
- No new framework/bundler/runtime dependency.
- No real athlete data, credentials, signing material, store publication, merge/deploy/tag or branch-protection change.
- No change to existing browser check assertions (classics preserved); new checks run alongside.
- No fabricated physiology, body composition, data or reference parity.
