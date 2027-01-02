# 17 — Acceptance criteria and verification strategy

*Status: M0 evidence below is for the isolated docs/prototype package only. It
does not claim any production feature implemented, verified on a physical device
or released.*

## 1. Evidence model and status

| Term | Meaning |
| --- | --- |
| **Proposed** | Design/architecture/acceptance criteria documented for review |
| **Prototyped** | Isolated interactive prototype under `docs/design/athlete-os-0.43.0/prototypes/` |
| **Verified (prototype)** | Automated real-Chromium checks + visually inspected captures of the prototype |
| **Implemented** | Production code change (none in M0) |
| **Verified (production)** | Required unit/browser/Android/security checks on production code (not applicable in M0) |
| **Physically accepted** | Owner's physical Android/device checklist passed (not applicable in M0) |
| **Released** | Merged/deployed/tagged/published with owner approval (not applicable; PR #48 frozen) |

## 2. M0 gates and results

### 2.1 Required deliverables checklist

| Requirement | Where | Status |
| --- | --- | --- |
| Current-state audit | `01-current-state-audit.md` | Complete |
| Feature preservation matrix | `02-feature-preservation-matrix.md` | Complete |
| Product research/sources/licensing | `03-competitive-research.md` (+ doc 09 sources) | Complete; legal review still required before shipping food data |
| Product information architecture | `04-product-information-architecture.md` | Complete |
| Navigation & discoverability incl. alternatives | `05-navigation-and-discoverability.md`, prototype `#/navigation` | Complete (A/B/C compared; A recommended) |
| Mobile/tablet/desktop layouts | `06-visual-system-and-responsive-layouts.md`, `08-desktop-and-tablet.md`, captures | Complete for M0 design (production implementation later) |
| Shared data model/schema evolution | `11-shared-data-model-and-schema-evolution.md` | Complete proposal; no migration activated |
| Self-hosting/sync architecture (+ sync protocol appendix) | `12-self-hosting-and-synchronisation-architecture.md`, `19-sync-protocol-appendix.md` | Complete proposal; no server/sync code |
| Nutrition sources & licensing | `03-competitive-research.md`, `09-nutrition-and-food-tracking.md` | Complete with legal gates flagged |
| Coaching calculation contracts | `10-coaching-calculation-contracts.md` | Complete proposal |
| Privacy/security/threat model | `13-privacy-security-threat-model.md` | Complete M0 threat model; security acceptance gate before M3 |
| Performance/storage budgets | `14-performance-and-storage-budgets.md` | Proposed with measurement plan |
| Migration/rollback strategy | `15-migration-and-rollback-strategy.md` | Complete proposal |
| Milestone dependencies | `16-milestone-dependencies-and-sequence.md` | Complete proposal |
| Acceptance criteria & verification strategy | this document + milestone ACs in docs 07–12 | Complete |
| Risks & owner decisions | `18-risks-and-owner-decisions.md` | 18 decisions + risk register |
| 16 high-quality visual concepts + multiple design alternatives | prototype + gallery + `06`, `05`, `18` | Complete: 16/16 concept groups, 89 captures, 4 comparison sheets (including R1 History/four-item, R2 readiness provenance) |
| Functional interactive prototypes with deterministic synthetic data | `prototypes/` (`data.js`, `app.js`, `prototype.css`, `index.html`) | Complete: 20 routes, 74 interaction assertions, no network |
| Real rendered screenshots, visual comparisons, indexed gallery | `gallery/index.html`, `gallery/manifest.json`, verification JSON | Complete, 17.32 MiB evidence; visually inspected; R4 stronger detector + fixtures |
| Isolated from production behaviour | docs-only under `docs/design/...`; not imported by `js/`, not in `sw.js`/staged root | Verified by test/check + existing precache/staging guards |
| Frozen 0.42.1 untouched | no changes to PR #48 branch/head; M0 branch from its head | Verified by branch/commit evidence |
| Reconciliation strategy documented | `RECONCILIATION-0.42.1.md` | Complete |

### 2.2 Real-browser prototype verification

Scripts:

```bash
node scripts/athlete-os-043-prototype-check.mjs
node scripts/athlete-os-043-capture.mjs
```

`scripts/athlete-os-043-prototype-check.mjs` result recorded in
`verification/layout-measurements.json` and
`verification/interaction-checks.json`:

- **399 renders** (21 routes × widths 320, 360, 390, 412, 768, 1024, 1280, 1440,
  1920, 2560 at 100% dark; 21 routes × 320/390/768/1024/1440 at 200% text;
  21 routes × 390/1440 in Light and AMOLED).
- **0 failures** for document horizontal overflow, visible element clipped
  outside viewport (excluding inner scroll containers), interactive controls
  <44×44 CSS px, page errors, external network requests.
- **93/93 checks passed** (including 92 real click/input/verification assertions and the R4 detector regression fixtures
  across appearance, home background, diary/search/barcode, recipe, coaching,
  weekly review, conflicts, sync, server wizard, editor, calendar, navigation,
  Home↔Food navigation).
- Interaction checks verify stored/visible outcomes including:
  - Light/violet/contrast/launcher/season/reset appearance state;
  - photo background renders, sliders update live, picker opens/selects,
    Remove gives Studio surface, Restore returns hero;
  - diary kJ toggle, entry remove + Undo, water +250 ml, Add food from live
    filtered search updates totals and persists on return to diary;
  - barcode unknown vs cached match, explicit online consent toggle;
  - recipe servings recompute (447→894 kcal per serving), add ingredient, save
    increments version (v4) while history note keeps v3;
  - coaching alternative/accept preview-only/Undo/dismiss+Undo;
  - weekly review accept preview-only/Undo;
  - conflicts candidate select/resolve Android value/Undo/protected active
    workout;
  - sync regenerated pairing code, revoke/restore, sync-now receipt;
  - server test connection/access step/backup step/test backup;
  - editor unsaved draft/add exercise/save/discard restores saved;
  - calendar day selection/filter; navigation A/B dock switch; Home↔Food links.

`scripts/athlete-os-043-capture.mjs` result recorded in
`gallery/manifest.json`:

- **89 screen captures** + **4 comparison sheets** (17.32 MiB), covering all
  **16 required concepts** with at least one real capture each (validated by
  script); sections: core concepts, design alternatives/comparisons, responsive
  widths, themes, 200% text, interactive states, supporting surfaces.
- Captures are deterministic synthetic data only; the only external-looking
  name is reserved/non-routable placeholder `openhybrid.home.arpa` /
  `athlete.home.arpa`; no requests leave localhost.

### 2.3 Visual inspection record (M0)

Inspected actual rendered screenshots (not only generated):
Home dark/light/AMOLED/320/200%/full; Home photo before/after removal/picker;
desktop dashboard dark/light/AMOLED/1024/768/1920/2560/390/200%; calendar
dark/light/1024/Tuesday-selected; editor dark/light/draft; food diary dark/
light/AMOLED/320/200%/kJ/added-food; search light/dark; scan dark/light; recipe
dark/light/saved; analytics desktop/mobile/200%; coaching dark/light/320/200%/
accepted; weekly review dark/light/accepted; server setup install/access/backup
dark/light; sync dark/light/1024/mobile/regenerated-code; conflicts dark/light/
mobile/resolved; appearance dark/light/320/200%/full/violet-icon-season;
navigation dark/light/mobile/A-B-C; alternatives dark/mobile; background
treatments; desktop food dark/light; comparison sheets current-vs-proposed,
themes, responsive dashboard, 200% text.

Issues found and fixed during visual review: photo inline custom-property quote
bug hiding the hero image; calendar mid-word breaks from nowrap/chip width;
200% header gear clipping, subnav clipping, week-target <44px at 320–360,
conflict chip overflow, pair-code/inline min-width overflow, desktop table/
insight path overflow, calendar 200% column squeeze, home 200% CTA basis
overflow; accent contrast assertion selector; several test string case fixes.
All re-run after fixes: layout 0 failures (399 renders), interactions 93/93.

M0 review corrections R1–R4 subsequently applied and verified:** see
[M0-REVIEW-CORRECTIONS.md](M0-REVIEW-CORRECTIONS.md). The corrected prototype
sweep now includes 21 routes (History added), a stricter R4 detector (ancestor
clipping, truncation/text-enlargement, clipped SVG chart labels, dock clearance,
focused-input overlap, obscured controls) with positive/negative regression
fixtures, R1 five-item default/optional four-item/History checks, and R2
readiness observation separation checks; final counts are 399 renders / 0
failures and 93/93 checks.

### 2.4 Repository verification (docs-only change)

This M0 change set adds only:
`docs/design/athlete-os-0.43.0/**`, `scripts/athlete-os-043-capture.mjs`,
`scripts/athlete-os-043-prototype-check.mjs`, and one docs-only Node test
(`tests/athlete_os_043_design.test.js`). It does **not** touch shipped assets,
package version, schema, migrations, Android or precache. `build-id:gen`/
`precache:gen` are therefore unchanged/not needed.

Actual result on the final M0 working tree (recorded before commit):

- `npm run privacy:setup` / `npm run privacy:setup:check` — PASSED (local
  project identity, hooks and private snapshot installed/verified).
- `npm run verify` — **PASSED** (exit 0): privacy tree check, `typecheck`
  (`tsc -p jsconfig.json`), `version:check` (package remains 0.42.1 /
  `androidVersionCode` 1666; documentation-only change), `build-id:check`,
  `precache:check`, `workflow:check`, `theme:guard`,
  `studio3:evidence:check`, Node tests **5,021 passed / 0 failed** (5,012
  baseline + 8 M0 docs/evidence tests + 1 privacy batching test), and `smoke` (`SMOKE OK`).
- Repository tooling note: `scripts/lib/privacy-git.mjs` `readGitBlobs()` was changed from one `git cat-file --batch` (256 MiB `maxBuffer`) to bounded 256-blob batches because the existing index's unique blobs (~255 MiB) plus the M0 gallery exceeded the single buffer. Fail-closed error rules and scanning of every blob are preserved; `tests/privacy_failclosed.test.js` gained a 270-blob batch-boundary test. This is the only non-docs/prototype/test change in the M0 branch and is separated in its own commit.
- The prototype scripts above were run separately and are not part of
  `npm run verify`/the production browser inventory (they test isolated docs
  prototypes only): 399 renders / 0 failures; 93/93 checks; 89 captures + 4
  sheets.
- `npm run browser:verify` (104 production checks) and `preflight` were **not**
  run for M0 because no shipped runtime/UI/Android file changed; the existing
  production gate remains the requirement for the first implementation
  milestone.

## 3. Implementation acceptance strategy (M1–M6)

Each implementation milestone must follow:

1. **Spec first** per `ACCEPTANCE_CRITERIA.md` (objective/user problem, scope/
   non-goals, files/owners, required layout/interaction, technical requirements,
   edge cases, GIVEN/WHEN/THEN acceptance criteria, required tests/deliverables).
2. **Pure model tests first** for calculations/identity/validation; preserve one
   owner per metric.
3. **Data safety gates:** migration snapshot/validation; import/merge/restore/
   Undo; cancel no-write; export/import round-trip; encrypted/full backups;
   Android mirror; no credentials/device-local leak.
4. **Real-browser verification** on the actual app shell (not only prototype):
   - existing 104-check inventory plus new checks registered in
     `scripts/lib/browser-check-inventory.mjs` (with inventory count/docs
     updated together);
   - new screens: mobile 320/360/390/412, tablet 768, desktop 1024/1280/1440/
     1920/2560 as applicable; Light/Dark/AMOLED; 200% text; populated/empty/
     partial/error/offline/module-off states; keyboard/tab/Back/focus/scroll;
     measured 44px targets/no horizontal overflow/no clipping;
   - synchronized screenshots/evidence committed under the owning milestone
     docs/gallery; inspect every screenshot (no “generated = checked”).
5. **Android verification** when touching native/bridges/icons/camera/sync/
   background/permissions: Gradle unit/lint/debug/release build, emulator
   instrumentation/WebView tests, signed in-place upgrade with synthetic data,
   and separate physical Pixel 8 Pro owner checklist for hardware/launcher/
   camera/battery/lock-screen behaviours. Never claim emulator = hardware.
6. **Security/privacy gates:** Semgrep/CodeQL/dependency-review/privacy audit on
   exact PR head; threat-model review for M3; food legal/licence review for M4;
   no secrets/real data; CSP/allowlist/precache/theme/workflow/version guards.
7. **Performance measurement:** `perf:baseline`, milestone-specific large
   dataset benchmarks, budgets doc 14; record actual numbers not promises.
8. **Documentation/handoff:** canonical roadmap/handoff/contracts/notices
   updated; limitations/decisions recorded; exact commit/branch/PR and
   evidence; no parallel trackers.

## 4. Per-milestone acceptance summary

| Milestone | Key acceptance gates |
| --- | --- |
| M1 | AC-M1-1..7 (doc 07): existing appearance/icons preserved; contrast/theme/200% passes; background live preview/cancel/Save/strip/caps/opt-in backup; dashboard prefs/presets presentation-only; Android icon switching/repair/upgrade + physical gate; v25 migration/merge/restore round-trip |
| M2 | AC-M2-1..7 (doc 08): preservation at mobile; 320–2560/200%/themes geometry; sidebar/focus/restore; calendar/editor canonical mutations+keyboard alternatives; History master/detail, analytics, desktop food reuse; 5-year performance; visual/keyboard checks |
| M4 | AC-M4-1..7 (doc 09): off state no clutter/network; diary math/undo/units/dates/copy; recipe versions/snapshots/validation; offline search/provenance/consent/no-key-in-client/barcode/custom; targets/trend/estimate guards/no auto/exercise double-count; v26 migration/portability/sync/backups; accessibility/visuals |
| M5 | AC-M5-1..6 (doc 10): contract/invariants; rule tests incl. insufficient/stale/first-lift/unrated/hybrid/motorsport; preview-only accept/reversible decisions/no silent writes; visual/accessibility/no workout interference; no-wearable/no-nutrition; weekly numbers reconcile/export local |
| M3 | Doc 12 §8 + doc 13 gates: server integration/security/IDOR/rate-limit/pair/session/backup-restore/protocol matrix/active-workout/clock skew/tombstones/restore epoch/blobs/standalone parity/Android physical; Docker multi-arch; docs/runbooks; security review; no owner infrastructure |
| M6 | All existing tests + new browser checks; 13 synthetic fixtures; cross-feature integration/nav/settings/terminology; accessibility/200%; offline/server parity; Android lifecycle/battery/memory; import/export/backup/restore; performance large dataset; limitations documented; `preflight` + Android checks/visual evidence |
| M7 | Owner-approved README structure/content accurate; release identity/schema/versionCode/changelog/notes/evidence complete; required CI + Android/physical/legal gates; explicit release/deploy/tag approval; no unapproved publication |

## 5. Failure/evidence discipline

- Never weaken a test, skip a gate, conceal a flaky failure or replace a real
  browser/device check with source inspection.
- A timeout/failure must be investigated/rerun with evidence; report the original
  failure and cause.
- Docs/prototypes may not be used as proof a production feature works; state
  the exact status.
- If a plan conflicts with repository contracts or owner direction, flag it and
  seek a decision instead of silently changing architecture/scope.
