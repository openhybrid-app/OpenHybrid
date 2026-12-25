# Studio 3.0 — Phase B.1 updated delivery roadmap (M1–M7)

This roadmap supersedes only the forward-looking sequencing for Studio 3.0
personalisation/refinement work after Phase B.1 review. It does **not** change
the public product roadmap files without owner approval, and it is not a
commitment to implement during Phase B.1. Phase B.1 remains a prototype and
evidence delivery behind an owner approval gate.

**No accounts, backend, cloud sync, analytics, paid personalisation or remote
colour service are part of M1–M7.** Preferences, seasonal state and launcher
icon selection are device-local. A future optional self-hosted profile sync is
explicitly out of scope (see end).

**Entry gate (before M1):** owner approves/redirects Phase B.1 visual direction,
new Settings → Appearance & Personalisation model, 9-icon set, Android
activity-alias feasibility, seasonal flagship level, and the production
implementation scope. Physical-device/legal requirements remain human gates.

---

## M1 — Approval, design freeze and implementation contracts

**Goal:** turn accepted Phase B.1 decisions into an approved, testable
production contract without changing production yet.

- **Scope:** resolve owner decisions from DELIVERY_REPORT §10 (action ink,
  icon count, seasonal gifts/flagship, new destination IDs); freeze token
  naming, preference schema draft, accessibility acceptance, performance
  budgets, Android icon alias approach, and rollback criteria; map all 129
  production destinations to implementation batches using
  `DESTINATION_REGISTER.md`.
- **Dependencies:** Phase B.1 owner review; existing production architecture /
  schema v23 contracts; privacy and legal review of original icon/seasonal art;
  confirm no conflict with unmerged work.
- **Acceptance:** signed-off design/implementation spec; exact acceptance
  criteria and accessibility checks; owner approves whether personalisation
  ships before/in parallel with other roadmap work; no unresolved contradiction
  with `PRODUCT.md`/`DESIGN_SYSTEM.md`/`ARCHITECTURE.md`.
- **Data safety:** no data changes; freeze is documentation-only. Do not add
  new preference keys until M2 migration design is approved.
- **Storage model:** document additive preference namespace and validation
  rules; production schema remains v23.
- **Rollback:** revert doc/decision commit only; no runtime impact.

## M2 — Token engine, additive preferences and schema migration

**Goal:** port the central accessible token derivation and validated preference
storage into production, without yet shipping all UI surfaces.

- **Scope:** port `derivePalette`/theme tokens to production modules/CSS
  variables; add validated additive preferences for appearance (mode/accent/
  customHex/surfaceStyle/recent), home layout, seasonal settings and app icon
  id; migrate defaults safely (Follow system default for new installs; existing
  explicit appearance/settings preserved; legacy customisation mapped); extend
  backup/restore/import/export; Settings storage validation; schema migration
  with explicit version bump (next additive schema after v23), doc updates and
  version/Android versionCode rule per repo process.
- **Dependencies:** M1 approval; production storage/backup owners; migration
  and round-trip test framework; theme guard/contrast audits.
- **Acceptance:** all modes light/dark/AMOLED/system + neutral/tinted; 12 named
  accents + custom valid/invalid/recent/apply/cancel/reset; source token and
  rendered contrast tests meet agreed thresholds (≥4.5 text / ≥3 action-surface);
  additive schema migration validates + backs up before change; upgrade/restore
  from v23 fixture; data-preservation on failure/cancel; export/import/undo
  round-trip; no new network calls/permissions; schema/docs/tests updated
  together.
- **Data safety:** pre-migration backup; validate then migrate; preserve unknown/
  legacy fields; never wipe existing appearance or athlete data on invalid new
  prefs (fallback defaults for that key only, report honestly); tests for
  corrupt preferences, partial migration, cancel/no-write, restore of older
  backups.
- **Storage model:** additive localStorage `appState` preference fields (or
  existing settings owner; one source of truth per setting) with validated
  serialization; IndexedDB routes/photos untouched; Android atomic mirror
  continues to cover appState; no new store/backend.
- **Rollback:** feature flag/version gate read-only for new keys; if migration
  fails restore pre-migration backup and keep old runtime; previous app version
  ignores additive keys and preserves data; document downgrade safety.

## M3 — Personalisation UI: Appearance, Home customisation, Seasonal themes

**Goal:** ship the new Settings → Appearance & Personalisation screens and
seasonal layer on top of M2.

- **Scope:** Settings row + new destination routes/back/parent entries in
  `js/navigation/destinations.js` with tests; Appearance live preview/custom
  colour sheet; Customise Home (readiness mode, preferred metrics, reorder/hide,
  restore, protected actions); Home consumption of layout preferences; Seasonal
  screen and automatic window calculation (Christmas, Halloween, New Year,
  Easter computus, optional Birthday with stored DOB), preview/override/
  intensity/animations/show-during-workouts/restore; reduced-motion and offline
  local SVG art; About/licences updates.
- **Dependencies:** M2 token/prefs + migration; navigation destination registry
  tests; Home owner; art/legal provenance; accessibility review.
- **Acceptance:** all new routes registered with parent/back, focus return,
  keyboard paths, 44px targets, 200% text reflow on covered screens, TalkBack
  labels, Light/Dark/AMOLED and extreme custom colours visually inspected; Home
  compact/expanded/auto and reorder/hide work; protected Today/active recovery
  cannot be hidden; seasonal off by default, boundaries/rollover/Easter/leap
  dates/timezone and preview isolation tested; no icon automation; no seasonal
  assets rendered while off; no layout shift; no backend/network; rollback flag
  works; docs/gallery updated.
- **Data safety:** writes only validated prefs through M2 owner; reset/restore
  defaults explicit; invalid custom colour never persists; backup/restore
  preserves seasonal/home prefs; no effect on workout data.
- **Storage model:** M2 preference namespace only; no new storage engine;
  seasonal assets bundled local (no remote cache); launcher icon intentionally
  not affected.
- **Rollback:** hide Settings entry/disable layer via app config flag while
  keeping stored keys harmless to older code; separate seasonal disable;
  rollback restores prior UI but preserves athlete data and preferences.

## M4 — Home and Active logger production hardening

**Goal:** carry B.1 usability into production logger/Home with real session
durability (mandatory production requirements, not prototype-only).

- **Scope:** Home hierarchy + compact readiness/active-session recovery card
  wired to real production data/models (no synthetic estimates); Active logger
  short-screen/keyboard-safe layout; decimal weight; immediate Undo; edit set;
  repeat previous; RIR 0/optional effort; independent unilateral logging;
  double-log protection; warm-ups/supersets/drop sets/AMRAP/bodyweight added/
  assisted/timed/tempo/plate calculator/substitution/exercise+session notes/
  pause-resume/leave draft/finish confirm/post-save Undo; real autosave +
  process-death/relaunch session recovery; session draft versioning; native
  Android Back/keyboard/IME/lifecycle integration; background rest reliability
  and notifications review.
- **Dependencies:** M2 preferences (not strictly required for logger, but shared
  release train); production workout/data owners; Android WebView integration;
  recovery/readiness data model contracts; QA physical test plan.
- **Acceptance:** all logger refinements on real data; no fabricated readiness/
  data; autosave/resume/Undo/recovery tested across reload, process death,
  background/foreground, native Back, screen rotation, interrupted finish;
  double-submit/idempotency tests; decimal keyboard entry on Android; Start/
  Resume visible at required viewports; no data loss on crash/cancel; existing
  workout calculations and history semantics unchanged except approved
  refactors; full regression + browser/Android tests; accessibility checks.
- **Data safety:** backup-before-migration for any draft format; atomic draft
  writes (Android mirror + browser storage); schema migration for drafts with
  validation and restore; undo snapshots never cross-session without clear
  scope; conflict policy for restored drafts; no partial saves on failure.
- **Storage model:** existing `appState` + IndexedDB/Android atomic mirror;
  draft storage ownership and versioning explicitly defined; no backend; local
  only.
- **Rollback:** preserve draft data on feature rollback; migration reversible/
  additive with backup; if new logger layout fails, flag returns old UI while
  keeping logged sets; disable autosave only with honest user warning.

## M5 — Progress and Plans/programme editor production parity

**Goal:** implement refined Progress and Plans/editor hierarchies without
changing analytics semantics or losing production capabilities.

- **Scope:** Progress compact head, exact period labels (`7D/30D/3M/1Y/All/
  Custom`) backed by existing production calculations/ranges; headline metric
  selectable as view state; immediate chart, plain interpretation derived from
  real model, supporting metrics, records/drilldowns, muscle/endurance/tools/
  history; verify every production analytics destination in
  DESTINATION_REGISTER is still reachable. Plans: programme identity, timeline
  (all blocks/weeks/phases, deloads, long programme scroll controls), calendar
  week/month, selected-day actions, adherence/milestones. Editor: full
  exercise-level editing (order, sets/reps, RIR/RPE/rest/superset/tempo/
  substitution, description, phases, schedule, progression, deloads, duplicate
  reusable routines) wired to production persistence; save/discard
  confirmation; existing capabilities (programme switching, creation, folders,
  filters, etc.) retained.
- **Dependencies:** M1 accepted design; production analytics/programme owners;
  any schema changes for programme metadata planned additive; M2 prefs for
  preferred metric if cloud-synced later (not required); tests for analytics
  parity.
- **Acceptance:** every existing production Progress/Plans capability retained
  (see register); calculations verified unchanged against fixtures; range
  semantics/labels exact; charts accessible/keyboard and honest empty/estimate
  states; timeline no clipping/scrolls with explicit controls; editor
  add/edit/reorder/duplicate/remove/save/discard/save validation tested with
  persistence + reload; long names/10+ exercises tested; navigation registry
  counts/tests updated; no silent route removal; desktop/tablet/mobile and 200%
  text checks.
- **Data safety:** programme edits write validated copies through existing
  persistence with backup-before-migration if metadata schema changes; discard
  leaves saved programme untouched; save failure never partially writes; Undo/
  restore for delete/discard; history/workout data untouched; import/export
  round-trip programmes.
- **Storage model:** existing programme storage owner (local appState/IndexedDB
  as currently defined); no new remote; additive fields validated and
  versioned; draft editor persistence optional and scoped.
- **Rollback:** keep previous programme format readers/tests; additive fields
  ignored by old code; flag old Progress/Plans UI if needed while preserving all
  data and destination routes; document rollback migration.

## M6 — Android launcher icon picker and platform polish

**Goal:** implement the 9-icon picker on Android with device-local alias
switching and honest launcher behaviour.

- **Scope:** nine adaptive icon asset sets (foreground/background/monochrome +
  legacy/round fallback); activity-alias components; component switch manager
  (enable new before disable old; DONT_KILL_APP; persistence after; repair on
  launch); upgrade path preserving existing launcher identity; block/queue switch
  during active workout/draft/rest/GPS/foreground service; shortcut/pinned icon
  expectations; notification and deep-link regression checks; settings UI/
  confirm/cancel/restore; monochrome preview; web shows device-local explanation.
- **Dependencies:** M1 approval + legal/original asset sign-off; M2 prefs (icon
  id) or its own validated key; Android build/signing owner; physical devices
  (Pixel 8 Pro and at least one OEM/older Android); existing release/version
  process; no manifest changes before this approved milestone.
- **Acceptance:** complete [PHYSICAL_ACCEPTANCE.md](PHYSICAL_ACCEPTANCE.md)
  checklist on real devices: fresh install Original; all 9 switch; reboot/cold/
  warm start; upgrade from released versionCode keeps launcher identity; exactly
  one enabled launcher component; repair after killed switch; no duplicate
  entries; deep links; static/pinned shortcuts documented; notifications;
  active GPS/workout blocked; storage clear resets; monochrome themed icon;
  TalkBack/large font; launcher refresh copy honest; no new permissions; no
  unapproved manifest change; release size impact measured.
- **Data safety:** icon preference additive/local; invalid/corrupt/missing id
  repairs to Original without touching workout/history data; backup/restore
  imports icon id only when supported (otherwise Original/ignored, documented);
  no launcher switch during active session so no data loss.
- **Storage model:** device-local preference (appState Android mirror); icon
  selection **never** synced to any server; component state in Android
  PackageManager is derived from stored id and repaired deterministically; no
  network.
- **Rollback:** revert manifest/aliases in next approved build with migration
  keeping Original launcher component identity; preference ignored safely;
  users can restore Original; no data migration affected. Any rollback tested on
  upgrade/downgrade path.

## M7 — Release readiness, migration verification and staged rollout

**Goal:** verified, documented, low-risk production release of the combined
approved scope, or staged subsets if roadmap split.

- **Scope:** full verification (`npm run verify`, `browser:verify`, preflight as
  applicable for storage/Android/signing; contrast/perf/tap audits); schema/
  backup/restore/migration rehearsals; docs (`HANDOFF`, `ROADMAP`,
  `IMPROVEMENT_ROADMAP`, `ARCHITECTURE`, `DESIGN_SYSTEM`, `NOTICE`/licences,
  Settings About, versioning per `docs/versioning.md`); release notes and
  evidence; privacy checks and pre-commit/pre-push hooks; physical device
  checklist record; owner approval for exact commit/release; web manual deploy
  and Android beta only under separate explicit approval per AGENTS.md.
- **Dependencies:** M2–M6 complete for approved scope; all required CI checks
  green on exact head; owner release approval; real-device/legal gates passed
  where required; store publication/signing changes remain separately gated.
- **Acceptance:** all required checks green; migration from real released
  fixtures verified with backup/restore and no data loss; rollback/forward
  compatibility documented and tested; no unresolved high-risk defects; privacy
  audit clean; release size/dependency review (no new runtime dependency unless
  approved); honest residual limitations listed; owner approves release.
- **Data safety:** verified backup before migration; upgrade/downgrade tests;
  export/import and Undo semantics; no analytics/telemetry; user destruct
  actions explicit confirmations; privacy scan of staged content and release
  notes.
- **Storage model:** final documented schema version and preference ownership
  map; local-only guarantee stated in About/privacy docs; Android atomic mirror
  and browser backup verified; no backend/account.
- **Rollback:** staged release with documented rollback to previous public
  artifacts; schema additive so previous build reads preserved data; if severe
  defect, disable feature flags / hide entry, rollback web deploy via maintainer
  process and Android via approved previous release path; incident evidence and
  user communication without health-data exposure.

---

## Future optional capability (not in M1–M7; requires new owner decision)

**Optional self-hosted profile sync** is recorded only as a future possibility:
it would require a separate approved design covering user-owned endpoint,
end-to-end encryption/keys, opt-in, no OpenHybrid-operated backend/account
system, conflict resolution, data export/deletion, threat model, privacy/legal
review and Android/Web implementation. It is **not** included in this roadmap,
not prototyped, and must never be assumed by personalisation work. Launcher icon
selection remains device-local even if a future profile sync is ever approved
(launcher state is device/OS-specific and must not be synced).

## Cross-cutting gates

- **Owner approval** gates each milestone start/completion where scope changes
  architecture, visual language, storage/schema, manifest, or release.
- **Data safety** is verified at every storage-touching milestone with migration
  validation, backup before migration, cancel/no-write, backup/restore/import/
  Undo and honest failure reporting.
- **No silent capability loss:** every production destination in
  `DESTINATION_REGISTER.md` remains reachable and tested; 4 aliases and 11
  orphans stay frozen at baseline counts unless separately approved.
- **Original assets only:** icons/seasonal art are first-party/original; no
  competitor or licensed third-party artwork copied; licence provenance recorded.
- **Offline/local-first:** no network calls, fonts, analytics or accounts;
  CSP-compatible local assets; PWA/Android same app.
