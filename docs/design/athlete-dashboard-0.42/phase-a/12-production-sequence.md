# Phase A.1 — proposed production implementation sequence

*Proposal only: Phase A.1 stops at independent review of the isolated preview,
tests, visual evidence and documentation. **No step below is authorised or
started by this branch.** Each stage requires explicit maintainer approval of
the exact head before the next.*

## Stage 0 — independent review of Phase A.1 (current gate)

**Inputs:** draft PR #44 at the exact reviewed head; [`10-correction-register.md`](10-correction-register.md),
[`11-remaining-limitations.md`](11-remaining-limitations.md), Phase A docs,
32 focused preview tests, 10 browser check groups, 64 visual captures and the
[`previews/index.html`](../previews/index.html) gallery.

**Exit criteria:** owner/reviewer accepts the correction register, remaining
limitations, visual direction (including compact mobile readiness, History
access, goal semantics, unknown-load wording, configurable indicators and
analytical modules) and confirms which additive persistence proposals (§2 of
`11-remaining-limitations.md`) enter Phase B.

**Explicit stop:** do not merge production code, change schema, bump version,
deploy, tag or publish from this branch.

## Stage 1 — approved contracts and additive persistence design

1. Confirm production schema/settings changes separately: additive
   `state.strengthGoals` and device-local indicator preferences, or choose to
   ship read-only defaults first.
2. Update `ENGINEERING_CONTRACTS.md`, metric inventory and schema/versioning
   docs for any approved additive fields (do not reuse preview-only
   `settings.dashboardPerformance` implicitly).
3. Define migration/validation/backup/import/merge/restore/Undo tests before
   implementation; preserve legacy numeric `prGoals` semantic compatibility.
4. Resolve owner observations listed in `11-remaining-limitations.md` §4 where
   they affect production display (completeness denominator, e1RM rounding,
   legacy Home inline reads, real-clock week/form checks, modality-specific
   highest intensity attribution).
5. Destinations/action-intent plan: declare any new production actions/routes
   in `js/navigation/destinations.js` and update the intent register/tests.

**Gate:** approved data contract, schema migration plan (if any), privacy and
security review, and updated tests plan.

## Stage 2 — promote pure view-model composition

1. Move pure composition into an approved production module (e.g.
   `js/dashboard/athlete-dashboard-model.js`) with no DOM/storage reads:
   calendar semantics, load coverage helpers, strength goal evaluator over
   canonical owners, configurable indicator catalogue/chart series, planned vs
   recorded day resolution, and the nine analytical module builders.
2. Keep all canonical owners authoritative; add integration tests against
   synthetic fixtures and existing 0.41.2/0.41.2+ owners.
3. Add performance bounds/caching keyed by existing state revision/signature;
   profile low-end Android and multi-year history.
4. Keep preview and production fixtures synthetic; never import real athlete
   data.

**Gate:** pure-model tests, typecheck, performance bounds, no production UI
changes yet.

## Stage 3 — Studio 3.0 shared components and styles

1. Promote reusable presentational components/CSS into the Studio 3.0 token
   system: compact readiness, history action, dynamic indicator cards, goal
   rows with actual/estimated chips, accessible accordion modules, load
   coverage copy, light/dark/AMOLED/12 accents/custom.
2. Preserve mountain hero artwork and existing `css/tokens.css` /
   `tokens.studio3.js`; no competing palette or framework.
3. Add contrast, 320/390/412/768/1440, 200% text, reduced-motion, focus-return
   and touch-target checks to the production browser suite.

**Gate:** visual/accessibility review against the approved mockup and Phase A.1
evidence; `npm run contrast:audit` / `npm run tap:map` as applicable.

## Stage 4 — production Home/Today

1. Wire the model/rendering into Home behind a reviewable change set; retain
   the existing Today decision owner, single primary action and Settings gear.
2. Add configurable indicators with approved persistence (or read-only default
   set if persistence is deferred); keep feature-flag/rollback path.
3. Keep preserved Train routes/logger untouched; Today CTA routes to existing
   intents.

**Gate:** focused unit/browser tests, Today visual captures, offline/install
checks and owner acceptance.

## Stage 5 — History/Week production integration

1. Integrate Week/History view with the existing exact-record overlay
   (`history/activities`, day/detail/edit sheets); preserve edit, delete+Undo,
   repeat, share, rename, duplicate flags and search/filter.
2. Surface planned vs recorded states from `EffectiveDay` alongside canonical
   accounting sessions; ensure unrelated activities never hide outstanding
   planned sessions; moved/skipped/missed/substituted remain distinct.
3. Keep History prominently reachable from Home/Progress header and existing
   routes; do not add a fifth bottom tab.

**Gate:** Week/History browser tests including mixed planned/recorded day,
edit/delete+Undo regression and offline checks.

## Stage 6 — Progress and analytical modules

1. Promote dynamic chart metric switches (no fixed bench/5K), goal semantics,
   unknown-load coverage, equal-length comparisons and the nine expandable
   modules with full disclosures.
2. Link module cards/drilldowns to existing production owners/screens
   (Strength, Running, Recovery, Body, Muscles, Plans, Records) without
   duplicating formulas; keep race estimates in Running and edits in owners.
3. Confirm partial-period wording, range mapping disclosures and missing-data
   states on production data shapes.

**Gate:** Progress browser tests, data-quality/missing-state regression tests,
visual comparison update and performance check.

## Stage 7 — full production verification and release preparation

1. Run full `npm run preflight` (verify + 99-check Chromium suite), exact-head
   CI checks (Required verification, Analyze JavaScript/CodeQL, Semgrep,
   dependency-review), Android verification/Gradle/instrumentation and release
   rehearsal as required.
2. Complete physical-Android/biometric/keyboard/back-button checks and explicit
   maintainer manual gates for real sensors/providers; live Garmin/Health
   Connect validation is not simulated in CI.
3. Regenerate `js/build-info.js` and `sw.js` (`build-id:gen`, `precache:gen`)
   only when shipped assets change; update version mirrors per
   `docs/versioning.md`; review privacy/legal/licence documentation.
4. Stage a clean verified `main` checkout for manual production deployment;
   Android beta publication follows separate owner approval and established
   procedure.

**Gate:** green exact-head production CI, physical-device acceptance, owner
approval of exact commit, privacy/licence sign-off.

## Stage 8 — post-release monitoring and follow-up

- No network analytics/telemetry; gather feedback through approved manual
  review channels only.
- Track owner observations and any additive schema/settings follow-ups through
  normal reviewed PRs; do not create parallel progress/audit trackers.
- Keep Phase A.1 evidence as historical review attachment only; production
  docs become canonical after promotion.
