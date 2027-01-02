# openHybrid — instructions for all coding agents

*This is the single entrypoint for maintainers and coding agents working on the
public OpenHybrid repository.*

- **Canonical repository:** <https://github.com/openhybrid-app/OpenHybrid>
  (public, AGPL-3.0-only).
- **Production web:** <https://openhybrid.app> (Cloudflare Worker `openhybrid`;
  `www` redirects to the apex).
- **Current baseline:** package public release **0.42.0** (Athlete Dashboard
  public beta; production web and Android public beta), schema **v24**,
  Android `androidVersionCode` **1665**, package `app.openhybrid.android`.
  Production web at <https://openhybrid.app> runs **0.42.0** (build
  `b55954c7f0338`, service-worker cache
  `openhybrid-v122-merge-h52cfaeb4241d`). Release commit is
  `b9caeeaedeca5c16a23a85d497e6d12d7f9b4d7a` (PR #46 squash merge from approved
  head `e9284f43da01f4de58218fac1e9ee51c53fcedf4`; tree parity
  `5a2294b52073014dd0f9c1a9ddb9bc51fc25211f`); annotated tag `v0.42.0`, tag object
  `523e919252e82b0d02dac5d37405eb58b4e2532f`; production Worker version
  `0f73d73d-d425-4e69-8eae-1b2831f16662` (previous 0.41.1 Worker
  `54807a1b-26cf-46a2-b3c5-b063060bcab0` preserved for rollback). Public GitHub
  pre-release <https://github.com/openhybrid-app/OpenHybrid/releases/tag/v0.42.0>
  publishes only `OpenHybrid-0.42.0.apk` (`5,134,827` bytes; SHA-256
  `38ca64e493d11453e3c03ea116bee484a92967e4da93677638345ff8f684df4a`) and
  `SHA256SUMS.txt`; the signed AAB (`6,138,454` bytes; SHA-256
  `b84dc74881e60e82b5f58e7a33521a9e60035ac3399f5adbb1bbb673a0fe47ac`) stays
  private and unpublished. Preserved 0.41.1 is `v0.41.1`
  (`6d028032751c94b6e9bddcae2c0c2f0d348eaaee`, tag object
  `e8766091c8a206353422749c3e482e4aff26b2e7`); 0.41.2 source baseline
  (`fb284d36`) was never publicly released. Preserved 0.41.0 is `v0.41.0`
  (`024c8f0c449df41306a8402a0bd633b73227c622`, tag object
  `c70ece2965d765c111c1f33b6756cb8b65fe0e39`); preserved 0.40.0 is `v0.40.0`
  (`50ac3672e1d8507f74803e8bebcc75eed3de35cb`). Earlier 0.39.0, 0.38.0, 0.37.1,
  0.37.0 and earlier releases/assets remain preserved. Physical Pixel 8 Pro
  acceptance and live Garmin/Health Connect validation remain separate
  post-release owner manual gates. See
  [`docs/release-0.42.0/README.md`](docs/release-0.42.0/README.md).
- **0.43.0 programme:** The owner approved the consolidated **0.43.0 — The Personal Athlete OS** scope on 2 January 2027 (M1 personalisation, M2 desktop/tablet, M3 optional self-hosted sync, M4 opt-in nutrition, M5 deterministic coaching, M6 integration/quality, M7 deferred README/release prep). M0 review corrections and decisions D1–D19 are recorded in [`docs/design/athlete-os-0.43.0/M0-REVIEW-CORRECTIONS.md`](docs/design/athlete-os-0.43.0/M0-REVIEW-CORRECTIONS.md) and [`18-risks-and-owner-decisions.md`](docs/design/athlete-os-0.43.0/18-risks-and-owner-decisions.md). The frozen 0.42.1 candidate / PR #48 remains untouched until owner acceptance; do not merge/deploy/tag/publish without explicit approval. M1 personalisation is implemented on stacked draft branch `opencode/0.43.0-m1-personalisation` (package **0.43.0**, Android `versionCode` **1667**, schema **v24** unchanged) and stopped for independent review; evidence: `docs/design/athlete-os-0.43.0/M1-PERSONALISATION.md`.
- Historical repositories are private maintainer archives; never target them
  for new development. Operational, CI and release details live in
  [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).

## Read first

Read these in order before editing:

1. [`PRODUCT.md`](PRODUCT.md) — product purpose, priorities and explicit non-goals.
2. [`DESIGN_SYSTEM.md`](DESIGN_SYSTEM.md) — Studio is the approved visual language; reuse its tokens and components.
3. [`ARCHITECTURE.md`](ARCHITECTURE.md) — module ownership, state, data boundaries and where to make changes.
4. [`ROADMAP.md`](ROADMAP.md) and [`docs/IMPROVEMENT_ROADMAP.md`](docs/IMPROVEMENT_ROADMAP.md) — public roadmap and canonical delivery view.
5. [`HANDOFF.md`](HANDOFF.md) — current baseline and maintenance status.
6. [`ACCEPTANCE_CRITERIA.md`](ACCEPTANCE_CRITERIA.md) — mandatory quality, data-safety and task-spec gates.

For the affected subsystem, read [`docs/ENGINEERING_CONTRACTS.md`](docs/ENGINEERING_CONTRACTS.md),
[`docs/ARCHITECTURE_DECISIONS.md`](docs/ARCHITECTURE_DECISIONS.md), the actual
source/tests and the relevant legal/privacy notes. Flag a contradiction instead
of silently choosing a new architecture or changing product direction.

## Division of responsibilities

Active goal: experience-first, strength-first Studio refinement and reliable daily training, delivered through the owner-approved 0.43.0 Personal Athlete OS gated milestones. New running/platform scope remains parked; public beta release steps follow owner approval and the protected release process. Do not create parallel progress, audit, or checklist trackers.

| Role | Owns | Does not do unilaterally |
|---|---|---|
| Maintainers | Product priorities, architecture, release approval, legal/licensing and merge decisions | Hand over real health data or credentials to solve a test |
| Contributors | Focused implementation, tests, documentation and bug fixes | Redesign screens, invent product scope, change persistence/metric ownership, bypass checks or merge without review |

- Verification is risk-proportionate. Never conceal a flaky test, weaken a gate
  or claim a check that was not run. All required checks must be green before
  merge; approval applies to one exact commit.
- Use the same contracts. Ask maintainers when acceptance criteria, design,
  stored-data meaning or scope materially conflict.

## Engineering and product rules

- Vanilla JavaScript ES modules + plain CSS, no bundler/framework in runtime.
  Standalone PWA/Android need no backend/account/cloud sync; optional 0.43.0
  self-hosted sync/nutrition lookup/desktop features require their approved
  gates, privacy/security review and explicit opt-in (no central backend or
  compulsory account). The PWA and Android WebView are the same app. A new
  dependency, remote service, permission or storage model needs product and
  security review.
- Data stays on the device. One `appState` in `js/state.js`; localStorage is the
  browser source, IndexedDB holds routes/photos/streams, and Android adds an
  atomic app-private mirror. Validate/backup before migration, import or
  restore; preserve data and report failures honestly.
- Sex is a required profile field with canonical stored values `male` and
  `female` only. New profiles choose explicitly; legacy/missing values prompt
  on launch and imports normalize to temporary unresolved `null`. Never
  auto-assign or add a bypass.
- One source of truth per setting, metric, target, route and catalogue. Put
  calculations in pure models; renderers consume them. Additive schema
  migrations require validation, backup, merge/restore and round-trip tests.
- Use `js/navigation/destinations.js` for routes and tap intents. Declare new
  destinations, parent/back and module gates there.
- Preserve offline install/launch/update. The staged production root is an
  allowlist; regenerate `sw.js` with `npm run precache:gen`, never hand-edit
  generated precache lists. Keep runtime resources relative, local and
  CSP-compatible.
- Before any push to a public remote, run `npm run privacy:setup` once per worktree
  and never bypass the local pre-commit/commit-msg/pre-push hooks; see
  `docs/PRIVACY_PUBLICATION.md`. Privacy checks cover staged content, commit
  metadata/messages, every intermediate commit tree, tag metadata/messages,
  generated evidence, screenshots, release notes and publication artifacts.
- Sanitise imported text/URLs and escape HTML. No network analytics, remote
  exercise media, fabricated secrets, real credentials or real athlete data.
  Keep `NOTICE.md`, `LICENSES/` and Settings → About → licences accurate.
- Versioning follows [`docs/versioning.md`](docs/versioning.md): `package.json`
  `version` is the authoritative public semantic version and
  `androidVersionCode` is the explicit deterministic Android versionCode
  (independent of git commit count, never reset or reused). Update both for
  production changes; never commit signing keys, credentials, personal paths or
  private migration evidence. The project signing certificate is recorded in
  `docs/DEPLOYMENT.md`; the private keystore lives outside the repository.
- Public `main` is protected: exact-head PR checks (`Required verification`,
  `Analyze JavaScript`/`CodeQL`, `Semgrep security scan`, `dependency-review`),
  squash merge, linear history, no admin bypass. Merge only an owner-approved
  exact green head. Web production deployment is a **manual** maintainer step
  from a clean verified `main` checkout (`docs/DEPLOYMENT.md`); merges do not
  auto-deploy Cloudflare. Public Android beta releases follow explicit owner
  approval and the established local publication procedure; store publication,
  automation enablement and signing-secret uploads remain paused pending
  physical-device/legal acceptance and separate explicit approval.

## Design rules

- Studio: warm paper/charcoal, teal primary action, typography-led hierarchy,
  flat/divider-separated content; reuse `css/tokens.css`, `js/theme/tokens.js`
  and feature CSS. No competing palette, framework, decorative gradients or
  card stacks. No copying competitor code or imagery.
- Preserve the existing New five-item navigation default (Home | Train | History | Analytics | Plans), the reversible optional four-item mode and Classic (Home | Train | Progress | Plans); History is the exact record destination in five-item mode with persistent navigation, and no sixth/seventh permanent tab is added for optional modules. One primary action per screen, quiet secondary actions and the existing push/sheet/back pattern. Settings is the Home gear. Fuel/Coach integrate contextually through Home, Analytics, quick actions, Settings and desktop navigation.
- Distinguish planned/logged/finished, estimates/measurements and
  no-data/zero/failed/offline. Never invent training data or label a first-ever
  lift a PR.
- Accessible names, keyboard/non-gesture paths, focus return, 44px targets,
  safe-area clearance, no horizontal overflow at 320/390/412 or 200% text.
  Affected screens work in Light and Studio dark; preserve reduced motion and
  native Back.
- Use synthetic fixtures such as `scripts/lib/synthetic-athlete.mjs`; never
  commit real athlete data or unlicensed movement media.

## Verification

| Command | Requirement |
|---|---|
| `npm test`, `npm run typecheck`, `npm run smoke` | Local checks during work; use focused tests while debugging. |
| `npm run build-id:gen` | Regenerate `js/build-info.js` after shipped HTML/CSS/JS/assets/notices changes. |
| `npm run precache:gen` | Regenerate `sw.js` after shipped changes; review generated output. |
| `npm run version:check` | Verify `package.json` version/versionCode and mirrors stay synced. |
| `npm run verify` | Required before commit: typecheck, version/build-id/precache/workflow/theme guards, Node tests and smoke. |
| `npm run browser:verify` | 105 real-Chromium product checks from `scripts/lib/browser-check-inventory.mjs` (baseline count; new milestone checks extend the inventory and this count together); bounded timeout/retry. |
| `npm run preflight` | `verify` plus the full browser suite; required for high-risk changes (storage/schema, PWA/SW, Android/release/signing, shared UI/navigation/theme, CI). |
| `npm run contrast:audit`, `npm run perf:baseline`, `npm run tap:map` | Extra audits for visual/performance/navigation changes. |

Use locked Node 20.19+ or 22.12+ tooling and `npm ci`. Never ignore timeouts: investigate,
rerun with evidence and report the cause. Public CI runs exact-head PR
verification: static verification, three browser shards, Android verification,
CodeQL, Semgrep security scan, dependency review and the fail-closed
`Required verification` aggregate. Documentation-only PRs skip browser/Android
only when the aggregate independently confirms the exact diff is docs-only; any
uncertainty runs the full suite. Branch protection and security settings are
documented in `docs/DEPLOYMENT.md`.

Current ratcheted facts (change the owning inventory/registry and docs together; 0.43.0 additions update these counts with tests):
navigation has one declared intent registry (there are 552 today); exercises are
163 reviewed core + 5,555 imported = 5,718 entries with 185 reviewed instruction
sets (163 core + 5,555 = 5,718; 22 imported entries promoted in place).

Visual validation means opening and inspecting real rendered screenshots using
isolated synthetic data, not just generating files. For data changes test
migration, reload, export/import/Undo and no writes on cancel. Real Android
sensors/permissions/alarms, physical-device acceptance, legal/media rights and
store publication remain human maintainer gates; never simulate them as done.
