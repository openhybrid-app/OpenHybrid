# openHybrid — architecture and engineering map

*Reconciled 2026-12-30. This is a map of the actual repository, not a target
architecture. The detailed implementation contracts from the old agent brief
are preserved in [docs/ENGINEERING_CONTRACTS.md](docs/ENGINEERING_CONTRACTS.md);
read the affected topic before changing it.*

## System context and boundaries

```mermaid
flowchart LR
  U[Phone or browser] --> W[Static PWA: index.html + ES modules + CSS]
  A[Android Kotlin host] --> W
  W --> S[(localStorage: appState)]
  W --> D[(IndexedDB: routes / photos)]
  W --> SW[Service worker: assets and offline]
  W --> F[Deliberate file import / export]
  A --> M[(Atomic app-private state mirror)]
  A --> N[GPS foreground service / journal]
  A --> H[Read-only Health Connect]
  A --> R[Notifications / reminders / file providers]
  C[Cloudflare Workers static asset host] --> W
```

There is no app server, login, cloud sync, user API, remote execution, npm
runtime bundle or framework. Web assets are served as-is, and Android loads
the same staged assets through `WebViewAssetLoader`. The product is offline
first and local to an **origin/device**: a PWA install, a different domain and
Android storage are not one shared database. Transfer explicitly through
backup, export and restore. An optional map uses approved map tile origins;
there is no server authority for training. Native bridges are available only on
the trusted bundled origin, not as a browser fallback.

## Repo and runtime entrypoints

| Path | Actual responsibility |
| --- | --- |
| `index.html` | Static application shell, four main views and overlay roots, CSP, branding, stylesheet links. Stable IDs and action attributes are test contracts. |
| `js/app.js` | Bootstrap, initial hydration, view/tab orchestration, delegated `data-action` routing, wiring leaf screens, event listeners and Back. Do not add all feature calculations here. |
| `js/state.js` | Live exported `appState`, persistence scheduler/flush, import commit, program activation/reseed, week schema reconciliation, shared state access. |
| `js/types.d.ts`, `js/schema.js` | JSDoc core state/types and existing program-shape helper. JS checked by `jsconfig.json`, not TypeScript runtime. |
| `js/constants.js`, `js/engine.js`, `js/set-utils.js`, `js/dates.js` | Built-in plan/template constants, prescription/progression logic, set-shape/validity/volume/display and local dates. Read matching helper rather than re-deriving. |
| `css/` | Plain feature CSS plus semantic tokens and Studio layer (see [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md)). |
| `js/ui/` | Icons, modal stack, confirm/action/Undo, customization, escaping/render helpers, motion/text size/viewport and on-demand map loader. |
| `manifest.json`, `sw.js`, `js/sw-reload.js` | Installability, generated offline cache list and controlled update/reload. |
| `android/` | Kotlin wrapper, WebView origin/security, native capabilities and JVM tests. |
| `scripts/`, `tests/` | Verification, staged-root/component graph generation, real-browser scripts, pure model/state/contract tests. |
| `docs/`, root Markdown | Agent instructions, design, architecture, evidence, release/device checklists; never shipped as the web root (except the runtime-approved licensing notice). |

### Typical change flow

1. A control renders from a pure model (or the existing state slice); its
   `data-action` is handled by the owning router/delegation; navigation intents
   and destinations are declared in `js/navigation/destinations.js`.
2. The existing mutation owner validates inputs and updates the **one** state,
   or keeps a draft until explicit commit. Call the established persistence
   path; emit training/settings change events where that domain already does.
3. Views rerender from the same data and derived models. A leaf model should
   not read DOM/localStorage or own a duplicate global truth; pass the actual
   state snapshot and context. `app.js` orchestrates; it does not replace every
   domain owner.
4. Verify with pure unit tests, browser integration against synthetic data
   and the required inventory. Keep navigation/back, storage and render graph
   gates aligned with the implementation.

## State, dates and persistence

`js/state.js` exports one mutable `appState`. Browser state key is
`hybrid_engine_v2_state`; its `_saved_at` companion tells the native mirror
which copy is newer. Do not write localStorage directly from feature code or
create another storage key for a metric/preference without architectural review.
The existing `scheduleLocalSave`, `flushLocalSave`,
`saveStateToLocalStorage`, `commitImportedState` and hydration path coordinate
the current state. Android mirror is a durability layer, not a separate app state.

`js/state/migrations.js` is the ordered migration owner (`CURRENT_SCHEMA_VERSION`
is `MIGRATIONS.length`, currently 24). Migration uses snapshot/repair and recovery
gates; `corrupt-state.js`, `migration-recovery-ui.js`, `recovery-gate.js`,
`import-validate.js`, `import-merge.js` and `import-export.js` in the same
directory are the established safe paths. Never silently drop malformed but
recoverable records, overwrite a corrupt copy or invent a new version without
an additive migration and export/import/restore tests. On write failure, report
the real outcome, don't declare saved or clear the previous backup.

### Key state shapes (illustrative, not a complete schema)

| Shape | Owner and invariant |
| --- | --- |
| `currentWeek`, `activeProgramId`, `activeActivationId`, `activations`, `weeks` | A run of a program has a stable activation id. Numeric week slots are **only** active program; archived `arch:<id>:<n>` stay inside `weeks` and are read by all dated/history/PR analytics. Program switch/restart archives old logged/metadata history (notes/RPE/status count) rather than reusing slots. |
| `week.programId`, `week.activationId`, `week.dates[day]`, `week.lifts[day][name]`, `liftOrder`, `sessionStatus`, `sessionSummary`, `gymStats`, `gymRpe`, `notes` | Actual sets/duration/notes belong to the stored date/day, not necessarily today's active plan. Preserve the original performed order and explicit lifecycle. `in_progress`/`finished` separate from adherence; completed sets do not auto-finish the session. |
| Set `{w,r,c,…}` or `{mode:'time',sec,…}` / `{mode:'distance',dist,…}` | `js/set-utils.js` owns working-set validity, shape, units and volume; canonical rows add `setId/blockId/class/progressionRole` and `target*` metadata, with structured parent sets (`drop`, `restPause`, `myoRep`, `cluster`) carrying `segments`. Warm-ups count as logged review but not working volume/PR. Structured parents count one working-set equivalent, completed segment volume is counted once, and PR/e1RM use only the primary/best contiguous segment (`js/workout/canonical-set-view.js`, `js/workout/canonical-volume.js`). Holds and carries never fake reps/e1RM. |
| `state.trainingMaxes` (schema v24) | Append-only dated training-max records normalized/bounded at boot, migration and import/merge (`js/progression/training-max-store.js`). Exact exercise/setup/environment/program scope and effective date; editing supersedes by appending; missing/mismatched TM resolves as needs-input, never 0 kg. Personal data travels in backups only; portable plan JSON strips TM values/references. |
| `week.sessions`, `week.sessionSnapshots`, `week.sessionOverrides`, `week.sessionContexts` (schema v24) | Occurrence-keyed canonical session lifecycle (`js/workout/session-runtime.js`): ordered blocks/sets with immutable performed identities; deep-frozen resolved prescription snapshot keyed by `sessionOccurrenceId`; session-scoped overrides that expire on finish/discard/restart; optional explicit reduced/adapted/deload markers. Editable `week.lifts[day]` rows stay a synced projection; history/archived/one-off weeks without these maps remain readable. |
| `customPrograms[].prescriptionPlan` (schema v24) | Canonical v2 plan owned by `js/progression/canonical-plan.js` / `js/prescription/*`. Programs stay legacy until an explicit target/policy edit converts transactionally; commit validates, syncs day lift names, removes redundant legacy prescription maps and keeps historical weeks untouched. |
| `week.runSessions[day]` and legacy `runs` | `js/state/run-sessions.js` owns stable individual `sessionId` and exact dates plus a day summary for totals. Two runs on a date are two History rows. A walk is not a planned run; a strength record never borrows a missing run or vice versa. |
| One-off/import shapes | `session:` weeks for independent sessions; imported CSV/FIT history uses archived keys (e.g. `arch:import:<id>`, standalone FIT `arch:fit:fit_<hash>`) with stable identity, never reseeds or activates the plan. `source`, `sessionTitle`, `sessionId`, `sourceRoutineId` preserve provenance. FIT week links (`recordingId` standalone, `attachedRecordingId` attached/enriched) never create a second History row. |
| `activityTitles`, `activityRecordings`, `activityTypeOverrides` (schema v21) | Additive activity-history maps: custom per-workout names keyed by stable activity ID (`js/activities/titles.js`, reset removes only the override), compact FIT recording summaries/links (no sample arrays; streams live only in IndexedDB `HybridTrainingDB.activityStreams`, DB v4), and bounds sanitized at import/merge boundaries. `js/activities/recordings.js`, `recording-reconcile.js` and `js/portability/import-fit.js` own links/imports/reimport reconciliation/classification projection; `js/activities/activity-detail.js` / `activity-share.js` read summaries + streams for adaptive editorial detail/share privacy; `scripts/diagnose-fit.mjs` + `scripts/lib/fit-diagnostic.mjs` provide the local-only privacy-safe real-FIT diagnostic. |
| `customPrograms`, `programLibrary` | Personal/saved plans, bookmarks, completions and ratings. Catalog/built-ins resolved by `js/programs/resolve.js`. Archive used plan rather than deleting it, to preserve history title lookup. |
| `routines`, `libraryFolders` | `js/routines/store.js` owns `rtn_`/`fld_`; routine `kind:'routine'`/source and prescriptions are a reusable **session template**, not a program. `routine.folderId` is only membership, deleting folder unfiles routines; start copies into one-off session. |
| `settings`, `bodyWeightLog`, `bodyMeasurements` | Registry `js/settings/registry.js` covers stored preference paths, `store.js` validated set/setMany/reset/subscriptions; some domain writes remain existing hand-written paths. `settings.sex` is required (`male`/`female` only; `null` is temporary unresolved onboarding/migration state resolved by `js/profile/sex.js`/`sex-gate.js` and schema v19); no Other/Prefer option, clear/reset, or auto-assignment. Weigh-ins canonical kg, tape canonical cm; body-fat optional entered %, not estimated. No duplicate setting owner. |
| `healthConnect`, `wellnessLog`, `fastingSession`, `streakData` etc. | Existing domain state/derived readers. Health data stays local, supported field permission/error/status distinct; no ingestion for legacy VO₂ max. Use respective pure metric/owner, not guessed defaults. |

Date keys are local `YYYY-MM-DD` (see `js/dates.js`,
`js/analytics/weekly-aggregate.js`). Program week counter is not a calendar week;
calendar views index all dated slots including archived/imported, deduplicate
by identity, and respect actual Monday/Sunday week-start preference. Do not
derive an old session's day from wall clock or `activeProgramId`. The schedule
owns moved day mapping in `js/schedule/week.js`. Canonical kg/km/cm and seconds/
metres are converted at display/input boundaries (`js/metrics/weight-unit.js`,
`js/workout/run-units.js` and measurement helpers). Never persist a rounded
display-unit change as different training. `js/strength/duration.js` reads
legacy bare minutes and modern duration formats.

### IndexedDB and native durability

- DB `HybridTrainingDB`, version 3, owned by `js/db.js`: legacy `runMaps`, rich
  `routes` (`id`, slot index) and `photos` (blobs). State carries photo metadata,
  not binary images. Route identity/portability use `js/state/route-identity.js`
  and `route-portability.js`; do not store one map per weekday ignoring session/
  activation. Deleting/editing a record and its route/photo must preserve the
  correct association; handle migration and failures explicitly.
- Android's `HybridStateMirrorBridge` wraps `StateMirrorBridge.kt`,
  `StateMirrorSafe.kt` and `js/state/mirror.js` for app-private atomic copies,
  timestamp comparison, restore and reported failures. `HybridAutoBackupBridge`
  is optional chosen-folder backup (`js/portability/auto-backup.js`), not cloud
  sync or Android OS backup. Web-only install does not promise native auto-backup.
- Existing portability: JSON full backup via state/export service and validated
  merge/replace with recovery snapshot; CSV for workout/bodyweight/measurements;
  FIT via `js/portability/import-fit.js`/`js/garmin.js`; plan JSON via
  `js/programs/program-json.js` and OpenGym plan reader. External workout rows
  are imported as actual archived sessions, idempotent; holds/carries stay real
  rep-less work. FIT strength files have time/HR only, not invented exercises.
  `js/portability/training-context.js` produces compact, privacy-filtered,
  user-selected context (not a backup). No data leaves the device automatically.

## Athlete Dashboard owner map (0.42.0)

- `js/dashboard/period.js`, `strength-accounting.js`, `strength-metrics.js`,
  `strength-model.js`, `dashboard-model.js`, `analytics-model.js` and
  `athlete-model.js` own the pure Today, seven-day-strip, nine-area Analytics,
  muscle-map and actual-vs-estimated strength goal projections. They consume
  canonical activity accounting, strength/PR, readiness, plan, running, body and
  provider owners; they do not write state or introduce a parallel calculation
  store.
- `js/dashboard/view.js` renders the dashboard/analytics surfaces;
  `js/dashboard/persistence-contract.js` and `layout-transfer.js` own additive
  fail-closed validation, portable goals/layout transfer and rollback.
  `js/dashboard/cache-keys.js` owns the revision/dependency cache identity.
- `settings.ui.dashboard` is device-local presentation/navigation/experience
  configuration (excluding map consent and general backup transfer except
  explicit portable layout opt-in); root `state.strengthGoals` adds actual and
  estimated goals. Both remain schema **v24** without a destructive migration;
  legacy numeric `prGoals` stays read-only estimated 1RM. Malformed goal values
  fail closed before conversion across replace/merge/transfer/archive/mirror/
  split/rollback. Fresh installs default to New; existing installs stay Classic
  until a dismissible once-only explicit choice; switching is lossless.
- The five-item experience (`Home · Train · History · Analytics · Plans`) keeps
  the existing exact-record History overlay and preserves Progress IDs, deep
  links, notifications, active-workout resume/Back and the four-tab alternative.
  Tests and evidence: `tests/athlete_dashboard*`, `docs/design/athlete-dashboard-0.42/`
  and `docs/release-0.42.0/README.md`.

## Advanced programming owner map (0.41.0)

- `js/prescription/*`: canonical model, identities, legacy read adapter, effective-prescription resolution, immutable snapshot.
- `js/set-plan/*`: immutable set-plan authoring operations, expansion/materialisation and field helpers.
- `js/progression/*`: policy/deload rules, effort, rounding, training-max store/UI, evidence, unified evaluator/recommendation/service, explanation/override/policy/TM UI and canonical-plan facade.
- `js/workout/session-runtime.js`: occurrence-keyed session/snapshot/override/context lifecycle and editable-row synchronisation; `volume-accounting.js`/`canonical-volume.js`/`canonical-set-view.js` own structured accounting and record projection.
- `js/state/migrations.js`, `import-validate.js`, `import-merge.js`, `split-storage.js`, `js/portability/restore-categories.js` and `backup-coverage.js`: schema v24 upgrade, validation, merge and portability.

## Domain owners — start here for a task

| Domain / entry | Pure model or mutation source | Presentation / integration |
| --- | --- | --- |
| Home, Today, week's calendar | `js/home/dashboard-model.js`, `today-card.js`, `week-strip.js`, `week-view.js`, `js/analytics/plan-progress.js`, `js/schedule/week.js` | `js/home.js`, hybrid dashboard, bodyweight card. Existing Today decision and same plan progress; no derived counts in CSS/DOM. |
| Train landing and active context | `js/train/train-landing.js`, `js/workout/context.js`, `js/workout/completion-policy.js`, `js/workout/session-status.js` | `js/train/view-train-landing.js`, `js/workout.js`; managed cockpit, start/resume, explicit finish. |
| Set/load/progression | `js/set-utils.js`, `js/engine.js` (`liftTarget` and `suggestProgression`), `js/workout/set-entry.js`, `set-mutations.js`, `exercise-focus.js`, `set-plan.js`, `load-mode.js`, `load-basis.js`, `effort.js`, `effort-cell.js`, `effort-picker.js`, `plates.js`, `rest-duration.js`, `superset.js` | `js/templates.js`, `js/workout.js`, set/plate sheet, effort picker and `js/timers.js`. Never auto-complete a suggestion, duplicate current rest or count invalid/warm rows. |
| Programs and schedule | `js/programs/resolve.js`, `catalog.js`, `activation.js`, `browse-model.js`, `recommendations.js`, `active-plan-banner.js`, `plans-overview.js`, `plan-calendar.js`, `plan-analytics.js`, `plan-dates.js`, `hybrid-plan.js`, `prescription-source.js`, `js/programs/editor/prescriptions.js` | `js/programs/detail.js`, `calendar.js`, `js/program_builder.js`, existing plan/home/browse renderers. Plan → Week → Day, one prescription sidecar/source; calendar moves are scheduled through `js/schedule/week.js`; hybrid `day.activity` and plan analytics reuse the canonical dated activity index. |
| Routines and exercise library | `js/routines/store.js`, `model.js`, `js/exercises/catalog.js`, `library-model.js`, `library-detail-model.js`, `custom.js` | `js/exercises/view-library.js` lazy from Train, `view-library-detail.js`, workout picker, written `detail.js`. Shared catalogue/favourites; no independent media or count. |
| History and finish | `js/activities/model.js`, `calendar.js`, `js/workout/edit-saved.js`, `session-comparison.js`, `js/session-recap.js` (`buildSessionRecap`) | `js/activities.js` exact rows+edit, Studio receipt same factual model, individual run/strength and date-list for combined receipt. Do not conflate plans, saved activities or draft state. |
| Strength metrics/PR/history | `js/strength/e1rm.js`, `records.js`, `pr-index.js`, `js/workout/exercise-history.js`, `js/metrics/metrics-strength.js`, `js/home/session-muscles.js` | `js/analytics/strength-detail.js`, `exercises-summary.js`, `muscle-load.js`, `volume-guide.js`, exercise detail/recap/PR display. First-ever baseline; per-kind comparable records; one muscle-credit owner. |
| Progress / reviews | `js/analytics/ranges.js`, `weekly-aggregate.js`, `period-totals.js`, `comparison.js`, `block-review.js`, `progress-dashboard.js`, `js/metrics/training-load.js` | `js/analytics.js`, `js/analytics/views/`, `progress-landing.js`, `charts.js`; one range/navigation owner, not a parallel chart series in every screen. |
| Running and route | `js/state/run-sessions.js`, `js/workout/run-logging.js`, `js/gps/route-quality.js`, `js/metrics/metrics-running.js`, `js/analytics/best-efforts.js` | `js/gps-tracker.js`, `js/run-logger.js`, `js/workout-map.js`, existing running details; native bridge/journal when available. Running expansion deferred. |
| Recovery, load, hybrid and health | `js/metrics/training-load.js`, `js/analytics/hybrid-balance.js`, `readiness.js`, `js/health/health-fields.js`, `js/modules.js` | Home and Progress cards, `js/health/health-bridge.js`, field-by-field status. Hybrid balance compares matched periods using sRPE only when all timed non-walk sessions have RPE; fallback to measured minutes, never invented time/effort. |
| Body, measures and photos | `js/metrics/bodyweight.js`, `measurements.js`, `js/db.js` | `js/bodyweight-sheet.js`, `js/measurements-sheet.js`, `js/analytics/charts.js`, `js/photos/`, `js/ui/photo-viewer.js`; same chart/model, exact date/edit/unit. |
| Settings, profile, module visibility | `js/settings/registry.js`, `store.js`, `numeric.js`, `route.js`, `nav.js`, `categories.js`, `search.js`, `js/equipment-profiles.js`, `js/modules.js`, `js/ui/customize.js` | `js/settings.js`, `js/settings/render.js`, `components.js`, profile/appearance. Settings 4.0 keeps the seven category routes as compatibility presentation routes over the 13 canonical leaves plus Profile: the landing shows a Profile summary card above search, Training / Connected apps / Appearance directory rows plus direct single-leaf rows for Notifications (Reminders), Data & privacy (Data & backup) and About, and a quiet data panel; Profile is a dedicated editor with About carrying the installed version/build. `numeric.js` + `numberControl`/`dateControl`/`durationControl`/`timeControl` own direct keyboard numeric, date/duration/time entry, unit conversion, inline validation and Escape/Enter reach; equipment uses a compact selectable grid with full-width validated fields; connected provider pages state Android-only availability honestly; search ranks literal labels above page keywords and exposes provider detail pages; workouts/progression split `training.progression` out as its own leaf. Modules gate routes/quick starts, not stored history; hybrid is a separate presentation preference. |
| Navigation/sheets | `js/navigation/destinations.js` (screen and overlay ids, Back parent, gate, intents), `js/navigation/history.js` (document-local browser entries), `js/ui/modal-stack.js`, `js/analytics/navigation.js`, `js/settings/route.js` | `js/app.js` dispatch, existing Back/keyboard/Android behaviour, focus and scroll. Never create an orphan destination or bypass module guard. |

Within a domain, use `rg` to find its callers/tests and matching detailed
contracts; large files above have established leaf seams. Domain models return
plain data; keep UI renderers small and dispatch existing actions. New
`data-action` requires a registry entry and actual probe; deleted renderer must
leave no live/dynamic import, precache or compatibility/test dependency.

## Build, deployment and security

- `scripts/module-graph.mjs` follows static and dynamic imports;
  `scripts/gen-precache.mjs` produces the content-hashed required cache list
  in `sw.js`. Do not manually edit the generated list. Service worker installs
  complete required assets before deleting older caches, handles cache/network
  paths; JS updates and offline fallbacks are established behavior. The manifest
  starts at `./`, retains `/index.html` as app ID; direct-host unchanged and
  canonical Cloudflare legacy redirect repaired in worker. Test both URLs and
  upgrades before touching PWA routing/cache.
- `scripts/stage-web-root.mjs` ships the allowlisted graph/resources to `_site`
  per `wrangler.json` for the Cloudflare Worker `openhybrid` custom domain and
  Android assets. Root `https://openhybrid.app/`; `www` redirects; crawler
  metadata from `js/site.js` and literal `index.html` ratchet. Old GitHub Pages
  retired. Canonical public source is
  `https://github.com/openhybrid-app/OpenHybrid`; production deployment is a
  manual maintainer step from verified `main` documented in
  `docs/DEPLOYMENT.md` (no automatic branch deploy; `workers_dev` disabled).
  Keep URLs relative, app hash routes reloadable, internal docs/dev files
  excluded.
- Web script CSP `script-src 'self'`, no inline/remote JS; vendored dependencies
  and system fonts. Avoid arbitrary HTML, unsafe URLs, untrusted runtime code,
  raw secrets or personal data. Native `TrustedOrigin.kt` permits exact asset
  origin `https://appassets.androidplatform.net`; external links leave the
  privileged WebView. See `docs/ARCHITECTURE_DECISIONS.md` and
  `docs/security/webview-threat-model.md`; do not relax them.
- Android `MainActivity.kt` registers `HybridHealthBridge`, `HybridGpsBridge`,
  `HybridNotifyBridge`, `HybridFileExportBridge`, `HybridAutoBackupBridge`,
  `HybridStateMirrorBridge`. Native `GpsTrackingService.kt` and
  `GpsSessionJournal.kt` own foreground/journal recovery, Health Connect worker
 /field contract read only, reminder scheduler/Notify bridge own OS capability.
  Non-Android fallbacks must remain safe. No bridge exposed on external hosts.
  Workout continuity for guarded updates is a pure read guard in
  `js/workout/lifecycle.js` over the existing session/draft/timer/rest/save
  owners; the cockpit exposes its guard and verified flush to a later V15b
  activation protocol without adding a second session or update control.
  Android `minSdk 26`, `targetSdk 36`; CI Gradle 8.13/JDK17; public versioning
  (`package.json` as the single pre-1.0 `MAJOR.MINOR.PATCH`/`-rc.N` source,
  checked mirrors in `js/constants.js`/`package-lock.json`/Android, release tag
  equality, monotonic versionCode, PR production bump gate), content-derived
  internal build id in `js/build-info.js` shown with the running version in
  Settings → App & support, and local build details are in `docs/versioning.md`
  and `docs/RELEASES.md`. OpenHybrid stays 0.x pre-1.0 until the approved roadmap
  and readiness gates; `v1.0.0` is reserved for the first stable public GitHub
  release. Real hardware is a separate gate.

## Tests as architectural contracts

`npm run verify` checks TypeScript/JSDoc, deterministic precache, workflow and
theme guards, Node tests and jsdom smoke. `npm run browser:verify` runs the one
inventory with real Chromium; no new manual-only test in place of a required
one. `scripts/lib/synthetic-athlete.mjs` seeds deterministic archived/current
training, PRs, bodyweight, hybrid days in isolated contexts. `tests/` contain
pure data/model/contract tests, including destination, doc facts, module graph,
settings registry/store, migrations/isolation, unit conversion, recovery and
portability. `scripts/performance-baseline.mjs` stages the actual web root and tests real
offline and legacy install launch. Public CI uses three browser shards and
validates all reports with `scripts/verify-browser-shard-reports.mjs`; static,
Android, CodeQL, Semgrep security scan and dependency review must remain green.
Branch protection and deployment operations are documented in
`docs/DEPLOYMENT.md`.

The exact command and evidence requirements are in [ACCEPTANCE_CRITERIA.md](ACCEPTANCE_CRITERIA.md).
Do not prefer a doc claim over a failing code/test contract; inspect why they
differ, record the decision and preserve an updated test.

## Home 2.0, Train 2.0 and Plans Studio module map (20 December 2026)

- **Home compact brief** — pure adapters: `js/home/home-model.js`
  (`buildHomeTodayDetails`, `buildHomeWeekOverview`,
  `buildHomePerformanceMetrics`, `buildHomeProgramMilestone`,
  `buildHomeFallbackInsight`, `buildHomeRecentPrs`,
  `buildHomeRecentActivities`, `buildHomeMuscleMap`, `formatHomeTrainingTime`)
  and `js/workout/session-duration.js` (`estimateSessionDuration` /
  `durationEstimateLabel`). Weekly performance metrics derive only from
  `buildCalendarWeekStrength`, `buildActivityHistory` and canonical duration
  parsing; partial weeks compare against the same elapsed days of last week and
  sparklines use the last eight real calendar weeks (no synthetic trend).
  `buildHomePerformanceMetrics` names its session metric **Recorded sessions**
  (each dated activity-history row counts; extra text states the distinct days
  it spanned) while `weekProgressLabels` names `N of M planned days
  finished/logged` so planned-day completion and total recorded sessions never
  contradict each other.
  Presentation shells: `js/home/view-home.js` (`homeTodayCardHTML`,
  `homeWeekOverviewHTML`, `homePerformanceMetricsHTML`, module/recovery/record
  shells) and `js/home.js` coordinator. Home Today consumes the canonical
  `buildTodayCardModel`, briefing/readiness/risk, hybrid, bodyweight, record
  index, activity history and session-muscle owners; it adds no parallel
  calculation. The protected heatmap files remain the only body-map artwork.
  `js/home/today-card.js` readiness renders a low-confidence single-signal read
  without a precise score; `js/home.js` wires the compact Today contextual menu
  and single History entry; `index.html` no longer has `homeQuickActions`.
- **Home customisation** — `js/ui/customize.js` `HOME_CARDS` defines the
  ordered module catalogue (`weekStrip`, `strengthWeek` presented as **Weekly
  performance** while retaining its existing preference slot, `insight`,
  `recentActivity`, `recentPRs`, `recovery`, `muscleMap`, `bodyweight`,
  `enduranceWeek`, `hybridBalance`, `volumeGuide`); `orderedCards`, `moveCard`
  and `resetSurface` work for both Home and Progress. Stored legacy
  `previewDensity` values are preserved on edits and dropped on Reset.
  `js/ui/customize-sheet.js` renders 44px up/down reorder buttons + hide
  switches, rolls back + toasts on failed save.
- **Train 2.0** — `js/train/train-landing.js` keeps building the landing model
  from shared Today/week/activity owners and adds `prep` (duration estimate,
  equipment profile, catalogue muscle target credits, prior performances,
  counts), setup-window data, `lastWorkoutId` and up to two routine summaries.
  `js/workout/session-preview.js` enriches rows with the canonical engine
  suggestion (`suggestion`, `focusNote`) beside the plan and previous
  performance, without storing new data. `js/train/view-train-landing.js`
  renders the detailed prescription card, dedicated setup line,
  closed-by-default `Preparation & targets` disclosure, `More ways to train`
  before the week rail, quick activities, library and recent;
  `js/home/week-panel.js` only suppresses Today detail on initial default
  selection. `js/app.js` owns `guardOpenWorkoutBeforeNewStart()` for empty, copy
  and backdated starts; `showCopyWorkouts()` opens the existing picker sheet
  when invoked alone from Train.
- **Plans Studio models** — `js/programs/studio-model.js` owns draft/imported
  detection, conditioning and weekly-pattern projection, protected-map input,
  muscle/frequency/equipment/provenance helpers, authored next milestone and
  live builder analysis, all reusing `previewProgramWeek` / `liftTarget` /
  volume-guide owners. `js/programs/browse-model.js` owns the expanded Discover
  facet vocabulary, collections and `filterChips` selection summaries;
  `js/programs/active-plan-banner.js` owns active-plan state plus the seven-slot
  schedule model (title/short label/rest/today/completion). `js/programs/compare.js`
  / `compare-ui.js` own the decision comparison with wide rows, labelled focus
  bars and the standalone Discover A/B picker; `js/programs/plan-link-row.js`
  adds restrained category glyphs; `js/programs/plans-home-model.js` adds
  favourite/draft/imported flags to one-row-per-plan grouping;
  `js/programs/editor-model.js` adds `moveProgramDay`, `applyRoutineToProgramDay`
  and `freeProgramDays`; `js/programs/progression.js` adds pure bulk previews
  (`previewWeekWrite`, `previewCopyForward`, `applyCopyForward`,
  `previewProgressionShape`) that list changed weeks and skip completed active
  weeks; `js/programs/activation.js` adds draft refusal and preflight schedule/
  equipment/preferences lines.
- **Plans Studio presentation** — `js/programs/library.js` renders My plans /
  Discover / Routines tabs over the existing library screen (tabs are
  presentation state, not new routes/destinations), active hero with
  seven-column schedule (container-query stacked large-text alternative;
  equipment owned by detail), distinct saved-row states, archive/exchange,
  header Compare picker, filter sheet, collection icon shelf, removable active
  selection chips, result detail/kit lines and routine library.
  `js/programs/detail.js` adds program overview, projected weekly workload
  preview, draft guard/no secondary duplicate; `js/program_builder.js` renders
  a compact header with persisted Focus & length disclosure, Schedule /
  Progression / Analysis tabs, vertical weekly rows with natural-case weekday
  labels + crisp SVG drag grip + accessible `•••` day menu + quiet rest Add
  rows, multi-select/filter picker chips,
  preview/confirm bulk progression + copy-forward preserving completed weeks,
  visible save-failure banner + Retry + close/bottom-nav guard with snapshot
  recovery, and the compact history-safe logger preview in Analysis.
  `js/programs/create-sheet.js` adds start from a saved routine.
  `js/programs/progression.js` and `js/programs/editor-model.js` remain the
  pure owners; no new store, schema, network or dependency was added.
  `css/home-train.css` and `css/plans-studio.css` are additive Studio layers
  backed by existing tokens.
- **Browser contracts/evidence** — `scripts/plans-studio-browser-check.mjs`
  (82nd inventory check) covers Home/Train/Plans journeys;
  `scripts/program-editor-browser-check.mjs`,
  `plans-active-banner-browser-check.mjs` and the other Plans checks were
  tightened for the design-review layouts; `scripts/design-review-evidence.mjs`
  captures the owner design-review before/after set with realistic synthetic
  names (not a gate) and a `--matrix` acceptance mode that renders the nine
  named screens at 320/390/412px in Light/Studio dark, regular and 200% text;
  `docs/design/home-train-plans-2/evidence/phase2-refinement/` holds the Phase 2
  before/after gallery (29 pairs) and 108-capture acceptance matrix;
  `scripts/home-train-plans-evidence.mjs` remains the original Phase 8 capture
  helper. `scripts/performance-baseline.mjs` records
  module-graph/navigation diagnostics on failed offline legacy launches.
