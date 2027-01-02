# OpenHybrid 0.43.0 — The Personal Athlete OS

**M0 discovery, architecture and product design — completed for independent review. M1 personalisation implementation in progress on a dedicated branch — see [M1-PERSONALISATION.md](M1-PERSONALISATION.md).**

| | |
| --- | --- |
| **Status** | **M0 COMPLETE (reviewed; R1–R4 corrections + D1–D19 recorded). M1 IMPLEMENTED on `opencode/0.43.0-m1-personalisation` — STOP FOR INDEPENDENT REVIEW.** No deployment, tag or release. |
| **Integration branch** | `opencode/0.43.0-athlete-os` |
| **Base (frozen 0.42.1 candidate)** | `0827d841694b0147b6b4b31fb982fa2066897589` (draft PR #48, branch `opencode/remediation-0.42.1`, frozen pending physical owner acceptance — untouched) |
| **Provisional release identity** | Version **0.43.0**, Android `versionCode` **1667** (strictly greater than 1666 for the 0.42.1 candidate and 1665 for public 0.42.0; re-verify at implementation/release). Schema **v24 remains active** during M0; proposed additive milestones are v25 (personalisation), v26 (nutrition), v27 (coaching), with sync operational state kept outside portable `appState`. |
| **Scope delivered** | M0: all five workstreams researched and designed; 16 required high-quality visual concepts; multiple navigation/business alternatives; schema, sync, coaching, nutrition/licensing, privacy/threat model, performance/storage, migration/rollback, milestone and acceptance proposals; deterministic interactive prototype; 89 real Chromium captures + 4 comparison sheets; layout/accessibility measurements; interaction evidence. |
| **Evidence** | M0: [gallery/index.html](gallery/index.html) · [prototypes/index.html](prototypes/index.html) · [verification/interaction-checks.json](verification/interaction-checks.json) · [verification/layout-measurements.json](verification/layout-measurements.json). **M1:** [M1-PERSONALISATION.md](M1-PERSONALISATION.md) · [m1/gallery/index.html](m1/gallery/index.html) |

> **Reviewer note:** M0 was deliberately isolated (documentation/prototype scripts only). M1 now changes production `js/`, `css/`, settings/navigation registries, Android resources/bridge, tests and package identity **0.43.0 / Android 1667** on its dedicated branch `opencode/0.43.0-m1-personalisation` stacked on the M0 corrected integration branch. PR #48 / the frozen 0.42.1 branch remains untouched; nothing is deployed, tagged or released.

**M0 review corrections applied:** see [M0-REVIEW-CORRECTIONS.md](M0-REVIEW-CORRECTIONS.md) for R1–R4 evidence and owner decisions D1–D19 (all approved; D1 = modified Concept A preserving five-item default).

## Read in this order

| # | Document | Purpose |
| --- | --- | --- |
| 1 | [01-current-state-audit.md](01-current-state-audit.md) | What 0.42.1 actually contains, module ownership, constraints and gaps for each workstream. |
| 2 | [02-feature-preservation-matrix.md](02-feature-preservation-matrix.md) | Mandatory non-regression contract for every existing capability. |
| 3 | [03-competitive-research.md](03-competitive-research.md) | Public product/technical research with sources, verified licensing and differentiation. |
| 4 | [04-product-information-architecture.md](04-product-information-architecture.md) | Product IA, module ownership, settings structure and personas/fixtures. |
| 5 | [05-navigation-and-discoverability.md](05-navigation-and-discoverability.md) | Three mobile navigation alternatives, recommendation, desktop sidebar, focus mode. |
| 6 | [06-visual-system-and-responsive-layouts.md](06-visual-system-and-responsive-layouts.md) | Studio extension, 320–2560 px layouts, 200% text, tablet/desktop rules and the 16-concept map. |
| 7 | [07-personalisation-and-appearance.md](07-personalisation-and-appearance.md) | M1: appearance, personal backgrounds, launcher icons, dashboard presets. |
| 8 | [08-desktop-and-tablet.md](08-desktop-and-tablet.md) | M2: performance desktop/tablet architecture and interaction design. |
| 9 | [09-nutrition-and-food-tracking.md](09-nutrition-and-food-tracking.md) | M4: diary, recipes, targets/body composition, food sources and licensing. |
| 10 | [10-coaching-calculation-contracts.md](10-coaching-calculation-contracts.md) | M5: deterministic coaching inputs, outputs, confidence, rule contracts and reversibility. |
| 11 | [11-shared-data-model-and-schema-evolution.md](11-shared-data-model-and-schema-evolution.md) | Shared data model, identity, schema v25–v27 proposal and portability rules. |
| 12 | [12-self-hosting-and-sync-architecture.md](12-self-hosting-and-sync-architecture.md) | M3: Docker/SQLite server, profiles/auth, pairing, offline-first sync, backups and security. |
| 13 | [13-privacy-security-threat-model.md](13-privacy-security-threat-model.md) | Data classification, threat model, controls and privacy gates before implementation. |
| 14 | [14-performance-and-storage-budgets.md](14-performance-and-storage-budgets.md) | Measured baselines and proposed budgets for runtime, storage, sync and server. |
| 15 | [15-migration-and-rollback-strategy.md](15-migration-and-rollback-strategy.md) | Additive migrations, backup/restore, rollback and feature-flag rules. |
| 16 | [16-milestone-dependencies-and-sequence.md](16-milestone-dependencies-and-sequence.md) | Dependency graph, milestone branches/order, scope and definition of done. |
| 17 | [17-acceptance-criteria-and-verification-strategy.md](17-acceptance-criteria-and-verification-strategy.md) | Acceptance gates, tests, browser/Android/server verification and M0 results. |
| 18 | [18-risks-and-owner-decisions.md](18-risks-and-owner-decisions.md) | Risk register and the decisions requiring owner approval before M1+ implementation. |
| 19 | [19-sync-protocol-appendix.md](19-sync-protocol-appendix.md) | Normative entity identifiers, operation log, conflicts, tombstones and endpoints. |
| 19b | [M0-REVIEW-CORRECTIONS.md](M0-REVIEW-CORRECTIONS.md) | R1–R4 review corrections, owner decisions D1–D19 and updated evidence. |
| 20 | [20-synthetic-fixtures-plan.md](20-synthetic-fixtures-plan.md) | The 13 deterministic synthetic athlete fixtures required by M6 and how they extend existing fixtures. |
| 21 | [RECONCILIATION-0.42.1.md](RECONCILIATION-0.42.1.md) | Safe reconciliation when the frozen 0.42.1 PR #48 is squash-merged. |
| 22 | [M1-PERSONALISATION.md](M1-PERSONALISATION.md) | M1 implementation evidence: backgrounds, presets, density, icons, data lifecycle, verification, limitations. |

Supporting review material:

- [prototypes/README.md](prototypes/README.md) — how to open and interact with the offline prototype.
- [gallery/README.md](gallery/README.md) — gallery legend and list of comparisons.
- [verification/](verification/) — machine-readable M0 checks.
- `scripts/athlete-os-043-capture.mjs` — regenerates the real-browser captures and indexed gallery.
- `scripts/athlete-os-043-prototype-check.mjs` — reruns the 399-render layout sweep and 93 checks.

## Recommended combined direction

1. **Navigation — modified Concept A (owner-approved D1).** Preserve the existing New five-item default **Home | Train | History | Analytics | Plans**, the reversible optional four-item mode (Home | Train | Analytics | Plans plus persistent History action) and Classic (Home | Train | Progress | Plans). History remains a genuine primary destination. Add Fuel contextually through Home cards/quick actions, Analytics bands, Settings and desktop sidebar; add Coach as a Home brief/note, Analytics review entries and desktop sidebar. Do not add a sixth/seventh tab or overcrowd Home. On desktop, a persistent sidebar exposes every module directly.
2. **Visual customisation — Studio, extended.** Keep `css/tokens.css`, `js/theme/tokens.js` and Studio 3.0. Add personal photo backgrounds only as a bounded Home hero with dimming, blur, focus, contrast guard, save/cancel, metadata stripping and local-only storage. Extend existing Studio 3.0 appearance (modes, 12 accents, seasons, launcher icons) rather than creating a second theme store.
3. **Desktop/tablet — deliberate large-screen shell.** Persistent sidebar (collapsible, hidden in active-workout focus mode), 12-column dashboard, seven-day calendar, three-pane Plan → Week → Day editor, master/detail History, larger analytics and desktop food diary. All existing mobile logging stays unchanged and first in the loop.
4. **Nutrition — optional, fast, provenance-first.** Local bundle/provenance for Australian foods (AFCD under its specific licence, legal review required), optional consented online search/barcode via a configured provider/self-hosted proxy (no API keys in the client), custom foods/recipes, snapshot history, training/rest-day targets and estimates clearly separated from observations. No automatic target changes and no double-counting exercise.
5. **Coaching — deterministic local recommendations with an explicit contract.** Every suggestion states what, why, cited recorded evidence, confidence, missing information and alternatives. Accept/adjust/dismiss/undo are stored decisions; nothing rewrites programmes, completed workouts, loads or calorie targets. Optional AI presentation is a separate future decision and never a dependency.
6. **Self-hosting and sync — optional single-container server with an entity operation log.** Docker Compose + one `openhybrid` container serving the unchanged staged PWA and `/api/v1`, SQLite in WAL mode, persistent volumes, daily verified backups, WebAuthn/passkey-first auth with Argon2id fallback, one-time device pairing codes and revocable device sessions. Client sync is an offline queue of stable-ID, idempotent entity/field operations with server sequence ordering, tombstones, explicit same-field conflict resolution, resumable content-addressed blobs and protected active workouts. Never whole-state last-write-wins.
7. **Migration — additive and gated.** Activate schema v25/v26/v27 only per milestone after snapshot/validation/merge/restore/round-trip tests and validation acceptance. Keep standalone/offline complete; sync remains opt-in and disconnectable without deleting local data.

## Visual evidence at a glance

| Evidence | Where |
| --- | --- |
| 89 real Chromium prototype captures covering all 16 required concepts plus alternatives and supporting surfaces | [gallery/index.html](gallery/index.html) |
| Four comparison sheets: 0.42.1 vs proposed 0.43.0; themes; responsive dashboard; 200% text | [gallery/index.html#comparisons](gallery/index.html#comparisons) |
| Current 0.42.1 reference captures (from frozen PR #48 gallery) | Used in `comparison-current-vs-proposed.png` only; original gallery remains under `docs/design/athlete-dashboard-0.42.1/gallery/` |
| 399-render layout sweep: 21 routes × 10 widths + 200% text + Light/AMOLED, with stricter R4 clipping/truncation/SVG-text/dock-keyboard detection + regression fixtures | [verification/layout-measurements.json](verification/layout-measurements.json) — **0 failures** |
| 93 real interaction/accessibility checks (incl. R1/R2/R4 regressions) | [verification/interaction-checks.json](verification/interaction-checks.json) — **93/93 passed** |
| 16 required concepts with at least one capture each | Manifest validates `16 / 16` in [gallery/manifest.json](gallery/manifest.json) |

Captures inspected during M0: Home (dark/light/AMOLED/accent/320/768/200%), Home photo (shown, removed, picker), desktop dashboard (1024/1440/1920/2560/768/390/200%), calendar, editor (saved/draft), food diary (dark/light/AMOLED/320/200%/kJ/added food), search, scan, recipe (default/saved), nutrition analytics (desktop/mobile/200%), daily coaching (default/accepted/200%), weekly review (default/accepted), server setup (install/access/backup), sync status (pairing/regenerated code), conflicts (open/resolved), appearance (dark/light/320/200%/full page), navigation A/B/C, alternatives, background treatments and desktop food. Images were opened and visually checked, not only generated.

## Status vocabulary (no claim inflation)

| Status | Meaning in this M0 package |
| --- | --- |
| **Researched** | Public product/technical sources opened and licensing checked (2 Jan 2027); recorded in `03-competitive-research.md`. |
| **Proposed** | Architecture, schema, navigation, rules and acceptance criteria awaiting owner review. |
| **Prototyped** | Isolated interactive prototype under `prototypes/` with synthetic data. Not production code. |
| **Verified (prototype only)** | Real Chromium interaction/layout checks in `verification/`. This does **not** verify a production feature. |
| **Implemented (M1) / Physically accepted / Released** | **M1 personalisation implementation is documented in M1-PERSONALISATION.md** (production code + tests + gallery on its branch). No schema/server/sync/nutrition/coaching implementation or release occurred; physical Android acceptance remains a human gate. |

## What M0 did not do (by instruction)

- No production schema change, migration activation, server implementation, sync implementation or nutrition data import.
- No modification, merge, tag, deploy or comment on the frozen 0.42.1 PR #48 branch.
- M0 made no change to `package.json` version/`versionCode` (documentation-only). M1 production work bumps to 0.43.0 / Android 1667 per D16.
- No production README rewrite (M7 deferred until product stable).
- One narrow repository-tooling fix was required: `scripts/lib/privacy-git.mjs` now reads staged blobs in bounded batches instead of one `git cat-file --batch` process. The existing repository already carried ~255 MiB of unique blobs under a 256 MiB process buffer, so the new visual evidence could not be staged without this reliability fix. All privacy rules, findings and fail-closed errors are unchanged; a boundary test was added in `tests/privacy_failclosed.test.js`.
- No real athlete data, credentials, production server hostnames or unlicensed imagery. The home background is a procedural synthetic SVG fixture.

## Decisions needed from the owner before implementation

See [18-risks-and-owner-decisions.md](18-risks-and-owner-decisions.md) for all 18 decisions and the risk register. The highest-priority decisions are:

1. Navigation direction **A** (recommended) vs B/C.
2. Confirming the programme's scope change: optional self-hosted server/sync, nutrition, coaching, desktop/tablet and personalisation are currently parked or excluded in `PRODUCT.md`/`ROADMAP.md`/AGENTS and require an explicit owner approval recorded before implementation.
3. Food licensing/legal review, especially the FSANZ AFCD specific data licence (CC BY-SA 3.0 AU-based) and AFCD/USDA/Open Food Facts attribution/share-alike handling.
4. Whether schema v25/v26/v27 sequence and proposed module defaults (Nutrition opt-in) are accepted.
5. Self-host server stack (recommended Node.js 22 LTS + SQLite single container) and dependency approval (auth/WebAuthn/Argon2id/SQLite/barcode scanning).
6. Sync protocol decisions: field-level merge with explicit same-field conflicts, protected active workouts, device-local vs synced preferences.
7. Whether background photos may be included in explicit full backups and their storage caps.
8. Coaching rule thresholds and confidence wording; confirm no AI dependency for core coaching.

## Verification summary (M0 docs/prototype only)

| Check | Result |
| --- | --- |
| `node scripts/athlete-os-043-prototype-check.mjs` | **PASS** — 399 Chromium renders, 0 failures, 0 external requests, 0 page errors; **93/93** checks (incl. R1 History/four-item, R2 readiness separation, R4 detector fixtures); no document overflow, clipping, truncation, cut-off SVG label, obscured control or sub-44px target. |
| `node scripts/athlete-os-043-capture.mjs` | **PASS** — 89 prototype screens + 4 comparison sheets, 17.32 MiB, all 16 concept groups covered (incl. History primary destination, optional four-item mode, readiness date provenance). Screenshots inspected individually. |
| `npm run verify` | **PASSED** on final M0 working tree — 5,020 Node tests (5,012 baseline + 8 M0 tests), typecheck/version/build-id/precache/workflow/theme/evidence/privacy checks and smoke OK. Production 104-check browser suite not rerun because no shipped runtime/UI changed. |
| Privacy publication checks | Run before every commit/push via repository hooks (`npm run privacy:setup` in this worktree first); no personal paths, credentials, real athlete data or PNG text metadata. |
| Production runtime / precache / Android | Unchanged; no regeneration required because no shipped file changed. |
