# 18 — Risks and owner decisions

## 1. Decisions requiring owner approval before M1+ implementation

These are the blocking decisions from M0. Recommendations are given; owner may
choose otherwise. Decisions should be recorded/closed and canonical docs updated
before implementation, not left implicit.

| ID | Decision | Options | Recommendation | Milestone / impact |
| --- | --- | --- | --- | --- |
| **D1** | Mobile navigation direction | A four destinations + contextual Fuel/Coach; B five destinations adding Fuel; C personalised modular dock | **A** | M1/M2/M4/M5; all new UI/navigation registries/browser checks |
| **D2** | Scope approval vs current non-goals | Approve 0.43.0 consolidation of personalisation, desktop, optional self-host/sync, nutrition, coaching and update PRODUCT/ROADMAP/AGENTS; or reject/defer individual workstreams | **Approve scope with staged milestone gates**; explicitly record that optional server/sync and new modules are now authorised, still off by default | Blocks all implementation; records explicit decision replacing parked assumptions |
| **D3** | Personal background policy | (a) full-bleed hero + optional desktop framing, max 3 images, 12 MB/image/24 MB total, EXIF stripped, device-local, opt-in full backup; (b) contained-card only; (c) no backgrounds | **(a)** | M1 schema v25/storage/backup/contrast |
| **D4** | Launcher icon additions/seasonal auto switch | Add light/dark/monochrome adaptive variants + optional seasonal auto-switch (off default), or keep existing 9 icons only | **Add adaptive variants; seasonal auto-switch off default** | M1 Android aliases/icons/manifest/tests/device gate |
| **D5** | Food data licensing & shipping model | (a) legal review first; ship compact local starter pack and/or optional downloadable AFCD/USDA packs, separate source-labelled entries, OFF only online consented/proxy; (b) bundle full AFCD+USDA datasets in app; (c) online-only OFF | **(a)** — no combined redistributed database without legal clearance; no OFF images; attribution in UI/NOTICE | M4 scope, APK/precache size, legal/licence docs |
| **D6** | Barcode scanning implementation & permission | (a) Android on-device scanner library/bridge (ML Kit/ZXing/CameraX options) + manual barcode entry; evaluate privacy/licence; (b) web BarcodeDetector where available + manual; (c) no camera scan (manual only) | **Evaluate/choose on-device scanner preserving local frames; manual fallback mandatory; review dependency/licence before adding** | M4 dependency/security review; Android permission/camera physical gate |
| **D7** | Nutrition module default & diary storage | (a) opt-in default off for existing, optional onboarding for new; current-year diary in appState + older years split-storage slices; (b) nutrition appState-only unbounded; (c) separate IndexedDB diary store async | **(a)** | M4 schema v26/storage/budgets/migration |
| **D8** | Online food lookup default/architecture | (a) off by default, explicit consent, self-hosted proxy preferred, direct OFF fallback with consent/User-Agent/rate limits; (b) direct OFF always on; (c) server-only online lookup | **(a)** | M4 privacy/CSP/consent/server M3 integration |
| **D9** | Adaptive expenditure estimate thresholds/display | (a) require adequate evidence (e.g. ≥10 logged complete days in trailing 28 and ≥4–7 weight trend observations), show estimate±range/confidence/evidence, never auto-change; (b) lower threshold (more estimates with less confidence); (c) no expenditure estimate v1 | **(a)**; thresholds calibrated/approved in M4 spec | M4 model/coaching inputs |
| **D10** | Coaching rule thresholds/tone & decision storage | Approve doc 10 rule catalogue/thresholds/priority/confidence language; v27 decisions store; optional AI presentation excluded | **Approve deterministic rules, benchmarks calibratable; no AI dependency** | M5 schema v27/rules/UI/tests |
| **D11** | Optional server stack & dependencies | (a) Node.js 22 LTS + SQLite + Fastify/SimpleWebAuthn/Argon2id single container, multi-arch; (b) Go single binary + SQLite; (c) no server/sync | **(a)** with dependency/licence/security review; Go viable if owner prioritises smallest image | M3 dependencies/CI/deployment/security |
| **D12** | Sync conflict model & preference classes | (a) entity operation log + field merge + explicit same-field conflict UX; protected active workouts; stable legacy IDs; device-local prefs excluded by default (optional settings sync); blobs content-addressed resumable; (b) simpler whole-state LWW; (c) WebDAV-only | **(a)**; explicit owner decision on which preference groups (if any) sync by default (recommend device-local for appearance/layout; units/goals/equipment optional) | M3 protocol/entities/UX/tests |
| **D13** | Schema version milestones | Approve v25 (M1 personalisation/media metadata), v26 (M4 nutrition), v27 (M5 coaching decisions), sync state out of portable schema; no schema change before M0 approval | **Approve sequence; each migration independently gated** | M1/M4/M5/migration tests/backups |
| **D14** | 0.42.1 reconciliation & PR base | Wait for PR #48 squash; rebase 0.43.0 `--onto` new main (RECONCILIATION doc); M0 draft PR base `opencode/remediation-0.42.1` now, retarget after merge | **Follow documented - -onto replay; never merge old chain** | All implementation after PR #48 merges; branch hygiene |
| **D15** | Server backup retention/defaults & deletion | Default daily 02:00, retention 7 daily/4 weekly/3 monthly, verified test restore; profile deletion removes entities/blobs and expires backups per retention | **Approve defaults; configurable in env/UI** | M3 ops/disaster recovery/privacy |
| **D16** | Release identity | Version 0.43.0, Android `versionCode` 1667 at first production change (not M0 docs), schema version becomes actual latest migration at release, tag only after owner approval | **Approve provisional identity; re-verify mirrors/tests at implementation** | Milestone version/ledger/release |
| **D17** | Optional AI presentation | Keep out of 0.43.0 core; revisit as separate proposal with consent/local-first constraints | **Defer/no core dependency** | Privacy/scope expectations |
| **D18** | Desktop resizable panels / extra desktop scope | (a) defer resizable panes until core desktop shell/calendar/editor proven; (b) include bounded resizable panes in M2 | **(a)** — ship fixed responsive multi-pane first; revisit if user evidence needs resize | M2 complexity/performance/focus |
| **D19** (extra flag) | Design-system documentation reconciliation | `DESIGN_SYSTEM.md` currently says no independent accent picker while 0.42.1 Studio 3.0 has 12 accents+custom; reconcile doc with shipped reality + 0.43 additions before M1 implementation | **Update design-system doc as part of M1 (with owner review), no palette rollback** | Documentation/theme guards |
| **D20** (extra flag) | Food-data attribution/legal sign-off | Legal/privacy review of AFCD CC BY-SA 3.0 AU obligations, USDA CC0, OFF ODbL share-alike and whether packs are separate/downloadable; update NOTICE/PRIVACY/About licences | **Complete before any food data ships** | M4 release gate |

## 2. Risk register

| # | Risk | Likelihood | Impact | Mitigation / owner gate |
| --- | --- | --- | --- | --- |
| R1 | Five workstreams become a shallow, partial release (“five new tabs/settings”) | High if rushed | High | Staged milestones; strict scope/acceptance per workstream; no placeholder features/settings; M0 owner decisions; prototype evidence first |
| R2 | 0.42.1 squash merge mis-reconciled → duplicate/lost changes in 0.43.0 | Medium | High | Follow `RECONCILIATION-0.42.1.md` exact `--onto` replay/range-diff/tree parity; never touch PR #48; explicit review before retarget |
| R3 | Food/licence violation or share-alike contamination | Medium | High (legal/publication) | Legal review D5/D20; separate source tables; attribution/NOTICE/tests; no OFF images; no copied competitor DB/media/code |
| R4 | Sync data loss/conflict/active-workout corruption | Medium | Critical | Invariants + protocol tests/fuzzing; tombstones; restore epochs; explicit conflict UI; active-session protections; backups; standalone unaffected; security review |
| R5 | Server auth/IDOR/network exposure vulnerability | Medium | Critical (health/location data) | Threat-model acceptance; established libs; passkeys/Argon2id; rate limits; IDOR/CSRF/CSP tests; localhost default; no owner infra in tests; security scans |
| R6 | Scope requires reopening parked product decisions without formal owner approval | High process risk | High | D2 explicitly requests owner approval; no production changes in M0; update canonical docs after approval |
| R7 | Storage quota/localStorage blow-up from nutrition/history | Medium | High | v26 storage strategy/split slices; budgets/measurements; quota errors preserve data; large-dataset tests |
| R8 | Performance regression from desktop/dashboard/nutrition history | Medium | Medium–High | Bounded DOM/virtualisation/lazy loading/cache revision; large 5-year fixtures; baseline budgets; M6 perf gate |
| R9 | Background photo contrast/privacy/storage problems | Medium | Medium–High | Contrast guard/live preview; EXIF strip/size caps/IndexedDB/device-local/opt-in; no upload; error states; visual/200% tests |
| R10 | Android launcher alias/icon regression/duplicate or missing entry | Medium | High (device usability) | Additive aliases, safe verified switch/rollback/repair, upgrade + emulator + physical device gates; no auto seasonal without opt-in |
| R11 | Nutrition/coaching overwhelm Home/cockpit or nag users | Medium | Medium–High | Navigation A; module off default; Today first; no controls in cockpit; quiet/empty states; no wearable punishment; dismiss/snooze/disable |
| R12 | Estimates/coaching perceived as medical advice/false precision | Medium | High (trust/legal) | Evidence/confidence/missing/range/estimate labels; no diagnoses/tissue claims; deterministic rules; owner-approved language; no AI dependency |
| R13 | Server maintenance/support burden/complexity too high | Medium | Medium | Single container/SQLite/healthcheck/docs/backups/restore tests; optional; standalone full feature set; no central service; owner home-server acceptance gate |
| R14 | Food lookup privacy (barcode/diet leak/IP) | Medium | High | Off default/explicit consent/user-initiated/no diary/profile fields/User-Agent/rate limits/proxy option; CSP/network tests |
| R15 | Dependency/licence/supply-chain risk (server/scanner) | Medium | Medium–High | Minimal dependencies, owner approval D6/D11, lockfile/audit/Semgrep/CodeQL/dependency review, licence/NOTICE, no runtime remote code/fonts |
| R16 | Accessibility/200% regressions across new surfaces | Medium | High | Reusable tokens/components; layout sweep/production browser matrix; 44px targets; reduce motion; manual screenshots inspected; no regressions to existing fixes |
| R17 | Existing feature loss during New/Classic/desktop refactors | Medium | Critical | Preservation matrix + full existing 104-check inventory + new checks on exact head; no parallel stores/owners; review exact diff |
| R18 | Test suite/runtime cost explodes (preflight slow/flaky) | Medium | Medium | Extend existing inventory thoughtfully; deterministic fixtures/clock; focused tests while developing; bounded timeouts/retries; no weakened gates; shard support |
| R19 | Offline/standalone behaviour accidentally depends on server/module/network | Medium | High | Standalone/server-absent test runs; no forced login; explicit optional setup; CSP/zero external before consent; service worker/precache unchanged unless shipped generated |
| R20 | Legal/privacy policy drift from new health/location data/server | Medium | High | Threat model/security review; update PRIVACY/SECURITY/NOTICE/docs before shipping; privacy audit CI; owner approval |
| R21 | Prototype/docs evidence mistaken for production features | Medium | Medium | Clear status vocabulary; M0 docs state proposed/prototyped only; gallery captions synthetic; no production claims; final review gate |
| R22 | M7 README rewrite done too early/overstated | Low (deferred) | Medium | Defer until stable; concise accurate capabilities/availability; review after M6 |
| R23 | Timezone/date/DST/data-identity bugs in nutrition/calendar/sync | Medium | Medium | Reuse canonical `js/dates.js` local date keys/identities; unit tests for DST/cross-midnight/timezones; server never uses wall clock for conflict ordering |
| R24 | Customisation/settings proliferation becomes a maze | Medium | Medium | Single owner per setting; grouped Settings IA/search; Customise Home one page; presets/reset; D1 concept A progressive disclosure |

## 3. Unresolved questions to settle during milestone specs (not blocking M0 review direction)

- Exact background image processing pipeline/limits on Android WebView versions
  and HEIC support; IndexedDB DB version bump vs separate media DB.
- Exact title/route names for Nutrition/Fuel settings leaf and Coach settings
  leaf; whether Coach gets a module/hide toggle in addition to Home/Progress
  customisation.
- Default server blob sync categories (routes/photos/streams on/off; appearance
  always local) and default server backup time/timezone.
- Whether `settings.ui.home` or `settings.studio3.home` owns dashboard presets
  to keep one source of truth (M1 spec must decide before schema v25).
- Exact scanner library (D6) after privacy/licence evaluation; Android camera
  permission wording and web fallback.
- AFCD/USDA pack format/size/legal packaging (D5/D20); whether to ship starter
  curated subset or only downloadable packs.
- Coaching thresholds for readiness/deload/volume based on owner preference and
  real evidence calibration (without overclaiming validation).
- Server stack final dependency list/licence/security audit (D11) and whether
  Fastify or minimal Node HTTP is preferable.
- Resizable desktop panes (D18) after M2 user evidence.
