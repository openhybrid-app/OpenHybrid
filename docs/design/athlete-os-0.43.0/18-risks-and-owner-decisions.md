# 18 — Risks and owner decisions

## 1. Owner decisions — recorded status

M0 was reviewed independently and the owner gave **conditional approval to
proceed**. The following decisions are recorded from that review (2 January
2027) and supersede the earlier “awaiting decision” proposals. D2 approves the
complete consolidated 0.43.0 scope; all workstreams remain part of the intended
0.43.0 release, delivered through the gated milestone sequence in doc 16. M0
review corrections R1–R4 are recorded in
[M0-REVIEW-CORRECTIONS.md](M0-REVIEW-CORRECTIONS.md).

| ID | Owner decision (recorded) | Implementation implication |
| --- | --- | --- |
| **D1** | **Modified Concept A approved.** Preserve the existing New five-item default **Home | Train | History | Analytics | Plans**, the reversible optional four-item mode (Home | Train | Analytics | Plans + persistent History action) and Classic (Home | Train | Progress | Plans). Do not remove History to accommodate new modules; do not add a sixth/seventh permanent mobile tab. Nutrition and Coach integrate contextually through Home, Analytics, quick actions, Settings and desktop navigation. | M1/M2/M4/M5; navigation registry, prototype/docs/gallery and production checks updated; History remains genuine primary destination |
| **D2** | **Approve complete consolidated 0.43.0 scope** (M1–M7) with all continuing local-first, privacy and feature-preservation requirements. Reconcile `PRODUCT`, `ROADMAP`, `AGENTS` and related canonical docs with this authorised direction. | Canonical docs updated; implementation proceeds M1→M2/M4→M5→M3→M6; M7 deferred until stable |
| **D3** | **Approve personal background images:** local-first storage, metadata removal, image optimisation, bounded storage, explicit opt-in appearance backup. | M1 media store/settings/backup handling; no auto upload/sync |
| **D4** | **Approve additional adaptive launcher icons and optional seasonal automatic switching, disabled by default.** | M1 Android aliases/icons/repair/tests; web preview only |
| **D5/D20** | **Approve food-source investigation and architecture; retain legal/licensing approval before bundling or distributing third-party datasets.** | M4 source architecture; no third-party dataset ships without legal/licence sign-off and attribution |
| **D6** | **Approve optional barcode scanning with manual fallback; final dependency and permission review remains required.** | M4 design/implementation prepared; dependency/permission review before shipping scanner library/permission |
| **D7** | **Nutrition is opt-in. Core diary functionality must operate offline without a server.** | M1/M4 module default off existing; local offline diary/custom foods/favourites; server never required |
| **D8** | **Online product lookup requires explicit opt-in and must never embed private API credentials.** | M4 consent copy/architecture; server-side/user key policy; no keys in client |
| **D9** | **Approve evidence-gated expenditure estimates. No automatic target modification.** | M4 estimate model confidence/coverage guard; coaching preview only |
| **D10** | **Approve deterministic, explainable coaching with explicit acceptance, dismissal and reversal.** | M5 rules/contract/decision store/UI; no AI dependency |
| **D11** | **Provisionally approve Node, SQLite and Docker Compose.** Select a supported runtime and complete dependency, maintenance, privacy and security evaluation during M3. | M3 stack evaluation/security gates before implementation; final choice remains provisional until then |
| **D12** | **Approve incremental entity-level synchronisation with explicit conflicts, protected active workouts, idempotency, tombstones and recovery epochs.** | M3 protocol/UX/tests; client sync state outside portable backups |
| **D13** | **Approve staged schema evolution in principle. Each schema activation requires its own migration and verification gate.** | v25/v26/v27 prepared per milestone; no activation without gate/review (M1 additive preference shapes assessed separately; no schema bump unless required) |
| **D14** | **Approve documented stacked-branch reconciliation strategy.** | Follow `RECONCILIATION-0.42.1.md`; PR #48 remains frozen/untouched |
| **D15** | **Approve configurable backup retention with integrity checking and independently verified restoration.** | M3/SQLite/server backup/restore/retention tests/docs |
| **D16** | **Provisional identity 0.43.0 / Android 1667.** | Apply at first production change after verification; re-verify mirrors/monotonic code |
| **D17** | **Defer optional AI integration. Coaching must be fully functional without AI.** | M5 deterministic local implementation only |
| **D18** | **Approve responsive multi-pane desktop layouts. Evaluate resizable layouts based on usability evidence.** | M2 multi-pane fixed/responsive first; resize evaluation later with evidence |
| **D19** | **Reconcile `DESIGN_SYSTEM.md` with existing Studio accent functionality. No palette rollback.** | Canonical design doc updated to match shipped Studio 3.0 accents/custom picker and navigation defaults |

### Previously open questions — resolved by the above / M0 corrections

- **R3 resolved:** `settings.ui.home` is the canonical layout owner (order,
  hidden, card styles/sizes, quick actions, presets, greeting presentation);
  `settings.studio3` is the canonical appearance owner. Presets are saved
  snapshots under `settings.ui.home.presets`, never a second authority. See
  `07-personalisation-and-appearance.md` §6.
- Navigation is D1 (modified Concept A), not the original four-only proposal.
- Personal background, launcher adaptive/seasonal icon policy, nutrition
  opt-in/offline/barcode/online consent, evidence-gated estimates, deterministic
  coaching, schema sequence, reconciliation, backup retention, release identity,
  deferred AI and desktop multi-pane direction are all recorded above.
- Remaining implementation-time detail decisions (not blocking M1): exact
  background processing caps/DB choice, exact Fuel/Coach settings leaf routes,
  server blob-sync category defaults and backup timezone, coaching threshold
  calibration, final M3 runtime dependency list/security audit, resizable panes
  after usability evidence, food-pack legal packaging.

## 2. Risk register

| # | Risk | Likelihood | Impact | Mitigation / owner gate |
| --- | --- | --- | --- | --- |
| R1 | Five workstreams become a shallow, partial release (“five new tabs/settings”) | High if rushed | High | Staged milestones; strict scope/acceptance; no placeholder features/settings; owner decisions recorded; M1 complete before M2–M5; prototype evidence first |
| R2 | 0.42.1 squash merge mis-reconciled → duplicate/lost changes in 0.43.0 | Medium | High | Follow `RECONCILIATION-0.42.1.md` exact `--onto` replay/range-diff/tree parity; never touch PR #48; review before retarget |
| R3 | Food/licence violation or share-alike contamination | Medium | High (legal/publication) | D5/D20 legal approval before shipping data; separate source tables; attribution/NOTICE/tests; no OFF images; no copied competitor DB/media/code |
| R4 | Sync data loss/conflict/active-workout corruption | Medium | Critical | Invariants + protocol tests/fuzzing; tombstones; restore epochs; explicit conflict UI; active-session protections; backups; standalone unaffected; security review |
| R5 | Server auth/IDOR/network exposure vulnerability | Medium | Critical (health/location data) | Threat-model acceptance; established libs; passkeys/Argon2id; rate limits; IDOR/CSRF/CSP tests; localhost default; no owner infra in tests; security scans |
| R6 | Scope expands beyond owner-approved 0.43.0 direction | Low–Medium | High | D2 recorded; canonical docs reconciled; each milestone spec/owner review; no M7 rewrite until stable; no other workstreams silently added |
| R7 | Storage quota/localStorage blow-up from nutrition/history | Medium | High | v26 storage strategy/split slices; budgets/measurements; quota errors preserve data; large-dataset tests |
| R8 | Performance regression from desktop/dashboard/nutrition history | Medium | Medium–High | Bounded DOM/virtualisation/lazy loading/cache revision; large 5-year fixtures; baseline budgets; M6 perf gate; M1 background launch/memory/scroll measurements |
| R9 | Background photo contrast/privacy/storage problems | Medium | Medium–High | Contrast guard/live preview; metadata strip/size caps/local binary storage/device-local/opt-in backup; no upload; error states; visual/200% tests; M1 measurements |
| R10 | Android launcher alias/icon regression/duplicate or missing entry | Medium | High (device usability) | Additive aliases, verified switching/rollback/repair/launch repair, upgrade + emulator + physical gates; seasonal auto off by default; M1 tests |
| R11 | Nutrition/coaching overwhelm Home/cockpit or nag users | Medium | Medium–High | Navigation D1 five-item default; contextual modules; module off default; Today first; no controls in cockpit; quiet states; dismiss/snooze/disable |
| R12 | Estimates/coaching perceived as medical advice/false precision | Medium | High (trust/legal) | Evidence/confidence/missing/range/estimate labels; no diagnoses/tissue claims; deterministic rules; owner-approved language; no AI dependency; R2 observation fixes as precedent |
| R13 | Server maintenance/support burden/complexity too high | Medium | Medium | Single container/SQLite/healthcheck/docs/backups/restore tests; optional; standalone full feature set; no central service; owner home-server acceptance gate |
| R14 | Food lookup privacy (barcode/diet leak/IP) | Medium | High | Off default/explicit consent/user-initiated/no diary/profile fields/User-Agent/rate limits/proxy option; CSP/network tests |
| R15 | Dependency/licence/supply-chain risk (server/scanner) | Medium | Medium–High | Minimal dependencies; D6/D11 provisional approvals; lockfile/audit/Semgrep/CodeQL/dependency review; licence/NOTICE; no runtime remote code/fonts |
| R16 | Accessibility/200% regressions across new surfaces | Medium | High | Reusable tokens/components; R4 stronger detector/fixtures; production browser matrix; 44px targets; reduce motion; manual screenshots inspected; no regressions to existing fixes |
| R17 | Existing feature loss during M1/desktop/New/Classic refactors | Medium | Critical | Preservation matrix + full existing 104-check inventory + new checks on exact head; five-item/four-item/Classic verified; no parallel stores/owners; review exact diff |
| R18 | Test suite/runtime cost explodes (preflight slow/flaky) | Medium | Medium | Extend inventory thoughtfully; deterministic fixtures/clock; focused tests while developing; bounded timeouts/retries; no weakened gates; shard support |
| R19 | Offline/standalone behaviour accidentally depends on server/module/network | Medium | High | Standalone/server-absent test runs; no forced login; explicit optional setup; CSP/zero external before consent; service worker/precache generated and verified |
| R20 | Legal/privacy policy drift from new health/location data/server | Medium | High | Threat model/security review; update PRIVACY/SECURITY/NOTICE/docs before shipping; privacy audit CI; owner approval |
| R21 | Prototype/docs evidence mistaken for production features | Medium | Medium | Clear status vocabulary; M1 production evidence separate from M0 prototype evidence; no production claims before verified |
| R22 | M7 README rewrite done too early/overstated | Low (deferred) | Medium | Defer until stable; concise accurate capabilities/availability; review after M6 |
| R23 | Timezone/date/DST/data-identity bugs in nutrition/calendar/sync | Medium | Medium | Reuse canonical `js/dates.js` local date keys/identities; unit tests for DST/cross-midnight/timezones; server never uses wall clock for conflict ordering |
| R24 | Customisation/settings proliferation becomes a maze | Medium | Medium | Single owner per setting (R3); grouped Settings IA/search; Customise Home one page; presets/reset; M1 settings review |
| R25 | Background-image launch/memory/scroll/offline impact not measured | Medium | Medium | M1 must measure launch/memory/scroll/storage/offline impact and record actual numbers/limitations |
| R26 | Verification detector blind spots recur | Medium | Medium | R4 explicit exceptions + regression fixtures kept in M0 verification and ported as production checks where applicable |
