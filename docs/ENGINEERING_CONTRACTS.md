# openHybrid — Detailed engineering contracts

*Preserved from the working brief and reconciled for the agent handoff, 2026-12-05.*

openHybrid is a hybrid strength + running PWA (JS ES modules, vendored
libraries, CSS and a service worker). This is the detailed index of
implementation invariants, not the agent entrypoint. Start with `AGENTS.md` and
`ARCHITECTURE.md`. For a task, find the relevant bold/topic bullets below and
read all adjacent contracts before changing that area. Verify against source
and tests; if a contract changes, update it with the regression evidence.

Licence, testing commands, agent responsibilities and session rules now have
one owner in `AGENTS.md` and `ACCEPTANCE_CRITERIA.md`.

## Consolidated 0.30.0 — linked strength presentation contract (21 December 2026)

The 0.33.0 public baseline integrates the frozen
development heads without changing calculation, matching, storage or progression
semantics. For linked Garmin strength activities the History detail renderer
(`js/activities/activity-detail.js`) consumes the existing
`buildActivityPhysiologyModel` output and presents one compact table per
exercise with `Set | Weight | Reps | RIR | Time | ♥ BPM`, authoritative
OpenHybrid exercise names and working/warm-up grouping. Exact set-completion
times, set types, sample offsets, recording source and matching limitations
live in one progressive disclosure (`details`), not in repeated row labels.
Garmin durations appear only where a set is confidently matched; raw numeric
Garmin category values are never rendered; bodyweight, assisted, added
resistance and per-hand conventions use the existing formatter. The table
falls back to a labelled grid under `200%` text or narrow containers so no cell
clips at 320–430px in Light or Studio dark. Verification:
`tests/compact_linked_sets.test.js`, `tests/garmin_set_matching.test.js`,
`scripts/compact-table-responsive-audit.mjs`, the targeted
`activity-history-browser-check` and the consolidated screenshot gallery.

## Architecture facts (verify before relying on them)
- State: one canonical `appState` object; in the browser its compact snapshot
  persists in localStorage while archived weeks (`arch:*`) and
  `activityRecordings` live in the separate `HybridStateSlicesDB` token slice
  store (`js/state/split-storage.js`) hydrated at boot (legacy full-state
  localStorage migrates transactionally). The Android shell also writes an
  app-private atomic mirror of the **full** state via
  `StateMirrorBridge`/`StateMirrorSafe` + `js/state/mirror.js`. There is **no
  account system, backend or cloud sync**: local data, OHB v1 backup archive
  (legacy JSON still readable), CSV export and Android automatic OHB backups
  are the whole persistence story. Do not reintroduce a server client without
  a new product decision.
- History import: `js/portability/import-workout-csv.js` is a clean-room reader
  for OpenGym/Strong/Hevy one-row-per-set CSV (no OpenGym code copied). It writes
  archived `arch:import:<id>` weeks with a stable `sessionId`, leaves the active
  program alone, imports strength sets and turns cardio rows into archived runs.
  It accepts comma/semicolon/tab files and UTF-16 Excel exports. Timed holds
  (`mode:'time'`, `sec`) and loaded carries (`mode:'distance'`, `dist` in
  metres) are imported as real rep-less sets and are never guessed into runs;
  a carry name that contains “walk” stays a carry. `import-body-csv.js`
  reads the `date,weight_kg` body export into `bodyWeightLog`, skipping existing
  dates. `handleExternalCsvFile` auto-detects the file type, previews it and
  applies it; re-importing the same file is idempotent. Batch FIT imports live in
  `js/portability/import-fit.js`, parsed lazily by `parseFitBuffer` in
  `js/garmin.js`; runs keep date/distance/pace/HR/GPS, strength FIT files keep
  time/HR only because FIT has no exercise names.
- Training context export: `js/portability/training-context.js` builds the
  compact `openhybrid-training-context` JSON from Settings → Data. It includes
  goals/settings, the active plan at the current week through `liftTarget`, the
  last eight weeks of weekly totals and up to 24 dated training days with exact
  completed sets/runs. It deliberately excludes name, notes, links, GPS routes,
  photos, tape/body-fat and Health Connect; it is not a backup. The return path
  is Plans → Import plan (.json). No account, OAuth, connector or network call.
- Program-run isolation: every program run has a stable `state.activeActivationId`
  (`js/state/activation-identity.js`) and each week is stamped `week.activationId`. A
  switch/restart calls `startProgramActivation` (state.js) → `beginActivation` +
  `archiveForeignWeeks`: the previous run's numeric weeks move to `arch:<oldId>:<n>` keys
  **inside `state.weeks`** (logged history kept — every date-/all-time analytics + PR
  reader iterates all entries and attributes by stamped date, so archived data still
  counts; numeric week-nav `1..totalWeeks` and program-week-indexed series only touch
  numeric keys, so a past run never appears in the active workout). This is what stops a
  previous program's completed lifts leaking into a new program's day — do NOT reintroduce
  same-slot reuse across programs. v3 migration adopts legacy weeks into one activation.
  A week whose only content is a workout note, session RPE, day bodyweight, session
  status or gym HR/calories is history: `weekHasLoggedData` archives it, never drops it.
- Modules: `js/modules.js` owns the Running, Fasting, Health and Recovery
  switches in `settings.modules` (default on). `applyModuleVisibility` publishes
  `<html data-module-*="on|off">`; CSS hides `[data-module="…"]` entry points.
  Train quick starts/recent runs, Progress domains and Home insight/running cards
  filter through `moduleEnabled`; analytics sections carry `data-module` hooks so a
  deep link cannot reopen a hidden module. Settings must reflect the switches. Data is
  never deleted, and stored history remains readable. Fasting stage nudges are
  gated by `moduleEnabled(state,'fasting')` AND the athlete's
  `settings.notifFastingStage` (default on), so a hidden module can never notify;
  there is no separate `settings.fastingEnabled` flag. The quick-start sheet's
  Run/Walk/Fast carry the same `data-module` hooks, so a disabled module cannot
  offer a start.
- Hybrid training: `settings.hybridTraining` (default on, v14→v15 seeds it) is a
  PRESENTATION preference, **not a fifth module**. `hybridTrainingEnabled` /
  `setHybridTraining` live in `js/modules.js` and `applyModuleVisibility` publishes
  `<html data-hybrid="on|off">`; CSS hides only `[data-hybrid]` surfaces (the Home
  balance and endurance cards). Turning it off gives a strength-only dashboard and
  NEVER rewrites the four module switches, so Running/Recovery/Health/Fasting stay
  the athlete's own choices. It is deliberately separate from
  `settings.fitnessGoal`, which drives recommendations and Hybrid Score weights.
- Settings navigation (V3 directory and search; Settings 4.0 profile/progression
  and direct numeric entry): `js/settings/categories.js` is the pure
  seven-category presentation map — Profile/athlete, Training, Connected apps,
  Notifications, Appearance/personalisation, Data & privacy/data-storage and
  About/app-support — with every `SETTINGS_PAGES` leaf (13 including the focused
  `training.progression` split) plus Profile assigned exactly once. The landing
  renders the Profile summary card above search, directory rows for the
  multi-leaf categories plus direct single-leaf rows for Notifications, Data &
  privacy and About (their compatibility category hashes still render), and the
  quiet data panel; `#/settings/athlete` remains for deep links.
  `training.progression` owns Progression step, strategy, resistance focus and
  recovery-aware progression and is removed from `training.workout`. Direct
  numeric entry is owned by `js/settings/numeric.js` (`parseNumericInput`,
  `parseHeightInput`, `parseGroupedInteger`, `parseRestInput`, `parseClockTime`
  and formatters) and `numberControl`/`dateControl`/`durationControl`/
  `timeControl` in `components.js`: decimal/numeric inputmode, target-visible
  unit label, inline `role="alert"` error, Enter/blur commit, Escape revert
  (without closing Settings), empty/incomplete drafts never write zero, and
  canonical weight (kg) / height (cm) conversion happens once at the existing
  `_applySettingControl` boundary. Imperial height accepts plain inches or
  feet/inches. Rest alert volume displays percent but stores its fraction;
  rest tiers validate `m:ss` with focus restoration; native reminder times
  reject empty/invalid drafts; Health Connect step goal groups integer digits
  and validates its range; equipment bands display in the chosen unit over
  canonical kg and plates/dumbbells/stacks/pair counts validate without erasing
  stored setup. Connected provider pages state Android-only availability when
  their native bridges are absent and never render dead Connect controls.
  Notifications group the permission prompt and request permission when the
  master switch is turned on. `js/settings/search.js`
  is the pure local search over leaves, provider detail pages and visible
  registered settings; literal label matches outrank page keyword matches and
  duplicate Profile paths collapse; it
  scores one field/word at a time (so `thm` still finds Theme without `backup`
  matching Equipment), includes category paths, and skips module-hidden leaves
  and settings (`settingVisible` plus the leaf `module` gate). `js/settings.js`
  renders the live query with focus preserved, opens the exact leaf or setting
  row, and restores the query and focused result/row on Back; `settings.js`
  never rewrites a stored key. The seven category routes remain compatible presentation routes
  over the leaf routes (`#/settings/athlete`, `training`, `connected-apps`,
  `personalisation`, `notifications`, `data-storage`, `app-support`); leaf
  routes, aliases, `SETTINGS_PAGES` IDs and `settings/store.js` paths are
  unchanged. The old `js/settings/nav.js` filter model remains as a legacy
  helper pinned by its unit tests and is not rendered by the Settings UI.
  `settings.reducedMotion` is system|reduce|full; `ui/motion.js` publishes
  `data-reduced-motion` on `<html>` for the CSS hook. A control change keeps the
  panel's scroll position and returns focus to the row it was pressed in, and a
  deep-link anchor is resolved through `settingsEntryByAnchor` to the registry
  key before the row is found. The closed route is `inert` as well as hidden.
  `.settings-switch` is a 44px hit area around the unchanged 42×24 track, every
  switch has an accessible name, `.hc-data-toggle` is a 44px row, and
  `.settings-body` pads with `--safe-bottom` after the env() fallback.
  `.settings-body` is the ONE scroller for the panel: `.s-page__body` grows with
  its content and must NOT declare its own `overflow-y` — a nested scroll
  container with `overscroll-behavior: contain` swallowed every wheel/touch
  gesture and froze all detail pages while programmatic `scrollTop` still
  worked. `scripts/settings-scroll-browser-check.mjs` drives a REAL wheel at
  390/320 to keep it that way. Threshold pace accepts strict `mm:ss` (60–3600 s)
  or legacy seconds and leaves the stored value untouched on invalid input.
  `tests/settings_wiring.test.js` ratchets the STATIC settings
  input/select/textarea ids to a handler (not buttons or JS-rendered controls);
  add a real handler rather than a sixth tab.
  `settings.notificationsEnabled` is the persisted master reminder preference:
  a granted OS permission alone never arms a reminder, and switching it off
  cancels the native alarm (S-F5).
  `js/settings/registry.js` is the declarative descriptor list for every stored
  setting — key/path, section/page in the 13-row IA, label, type, default,
  validator, keywords, visible/enabled rules and summary formatter. It covers every stored
  `settings.*` key, the settings-like root paths and deprecated legacy
  stores. `js/settings/store.js` is the validated write path: `set`/`setMany`
  (atomic), selector `subscribe` by key/page/section, `describe`, `resetPage`
  with an undo snapshot, and cross-tab sync that copies registered settings only
  (never training history). Writes persist through the existing
  `saveStateToLocalStorage`; screens are still hand-written and write directly
  until Phase 4, so the registry is not yet the renderer.
  `tests/settings_registry.test.js` fails when a stored key is outside the
  registry or a default fails its validator; `tests/settings_store.test.js`
  pins validation-before-mutation, atomic batches and cross-tab isolation.
  A partial cross-tab payload never resets an absent key (absence means
  unchanged), and `applySyncedSettings` repaints theme/palette/text-size/motion
  when another tab changed them.
  Share Studio design preferences use one registered `settings.shareStudio`
  object: `js/share/studio-prefs.js` owns canonical normalization, strict
  allowed values, bounded transforms and named preset snapshots. Boot and
  imports normalize the same contract; the settings store accepts canonical
  values only. Backup merge retains local design unless untouched, deduplicates
  identical named designs, reassigns colliding device-local IDs and reports
  omitted presets when the bounded library is full. Photo image bytes, URLs
  and paths are never persisted inside this object. Tests:
  `tests/share_studio_prefs.test.js`.
- Doc ratchets: `tests/doc_facts.test.js` derives the browser-check count,
  tap-intent count, reviewed-core count and catalogue total from their owners and
  fails when the authoritative `AGENTS.md`/`README.md`/the roadmap disagree;
  `tests/doc_links.test.js` resolves every path the entry docs name, with an
  explicit `DELIBERATE` map for files that are deliberately gone (removed
  modules and historical references). Never add a count to a doc that has no
  generator — point at `npm test` / the runner instead.
- Navigation ownership (roadmap §24 / N0a): `js/navigation/destinations.js` is the
  ONE declaration of every screen and overlay (id, label, owning module, Back
  parent, module gate, alias, root/flow) and of every tap intent by category —
  navigate / sheet / dismiss / destructive / external / mutate.
  `tests/destination_registry.test.js` reads shipped source in both directions, so
  an undeclared `data-action` fails, as does a stale
  declaration, an unresolvable `data-context`/`data-target`/`data-page`, a missing
  owner file, a parent that is not a declared destination, or a destination no
  control reaches. Unreachable screens are pinned in `DECLARED_ORPHANS` (11) and
  that list may only shrink; a screen linking to itself is not an entry. A new
  screen declares its destination; a new control declares its intent.
  `SHEET_ROOTS` observes the actual managed overlay identity. The bounded
  `scripts/navigation-origins-browser-check.mjs` gate opens every live face
  and screen; the longer `npm run tap:map` audit reports actual probes, disabled
  controls, unclickable controls and origin failures separately. Never claim
  an unprobed control succeeded. `tests/runtime_graph_hygiene.test.js` compares
  first-party JS with the precache's reachable module graph and explicitly
  classified build/test metadata, so retired renderers cannot linger unseen.
- Exercise library (roadmap §25 / EX1): `js/exercises/library-model.js` is the pure
  browse model (count, page, near-miss suggestions) and `js/exercises/view-library.js`
  renders `#trainLibraryScreen`, a pushed face of Train reached from the Train
  landing row and the in-picker "Browse the whole library" handoff. The screen is
  **loaded on demand** (`import()` inside `app.js`), so it is not on the boot path;
  `scripts/module-graph.mjs` follows dynamic imports, so the precache still ships
  it. The count, the rows and "Show more" all read `filterExercises` through
  `countExercises` / `browseExercises`, so a page can never be presented as the
  size of the catalogue (see the ratcheted counts in `AGENTS.md`). The
  **40-row page is a row budget**: the athlete's custom exercises lead it and take
  slots, so page one is never 41 rows; "Show more" names the rows it actually adds
  and disappears on the last page. Search and filters repaint only the count/rows
  (`updateLibrary`), so the focused search field keeps its caret and keyboard;
  near misses use word COVERAGE, not any-word matching, so "flat barbell benchh"
  does not surface every barbell lift. Favourites are the one
  `settings.favouriteExercises` owner: the library's star carries
  `ex-lib-favourite` and updates in place, while the picker reorders and repaints.
  "Create your own" goes through `js/exercises/custom.js` `planCustomExercise`
  (sanitise → refuse a catalogue name → refuse a duplicate), and an import merges
  custom names as names (never `mergeById`). The picker keeps add/swap; the
  library answers "what can I do?", Progress's Main exercises answers "how is my
  lift going?". Never add a second search index or a second count.
  A row opens the pushed detail `#trainExerciseScreen` (`train/exercise`, parent
  `train/library`) through `open-exercise-detail`: the best working set and the
  last performed session come from `buildExerciseDetailModel(..., {range:'all'})`,
  a rescued `exerciseStatForName` maximum is labelled estimated 1RM without a
  fake last-performed date, and "Open in Progress" enters the existing Progress
  drilldown. `js/exercises/library-detail-model.js` is pure; `pr-label.js` is
  the one PR badge (canonical kilograms converted before the unit is named).
- Settings components (§14.12, Phase 3 + V3): `js/settings/components.js` is
  the ONE builder set for pages/groups/rows and every control (toggle,
  segmented, stepper, slider, time, text, select list, picker, danger). Rows
  are at least 64px with a 36px icon tile and inset dividers; controls are
  44/48px; `settingsGroup({ plain: true })` renders the unlabelled card used by
  the V3 directory/category rows. `css/settings.css` owns the Studio Settings
  geometry and uses existing semantic tokens only (in the precache CORE list);
  `css/brand-consistency.css` keeps the shared Studio overrides. Pages must
  compose these builders. The V3 visual specification is
  docs/design/cycle-3/settings-v3-visual-spec.md.
- Settings routing (§14.10 + V3): the Home header's 48px **gear** opens a
  full-screen Settings route; the avatar is gone. The route token is
  `#/settings` (the `/settings` path cannot be refreshed on a static host or the
  Android WebViewAssetLoader origin without a server rewrite), with
  `#/settings/<category>` for the six V3 category presentation pages,
  `#/settings/<leaf>` for the 13 existing leaves and `#/settings/profile` for
  Profile. The single Profile entry sits on the Athlete category; the old
  `open-profile` action and `#profile` hash still redirect there. The bottom
  tab bar is hidden inside the route and restored on Home; the named Back
  control, browser Back and Android Back pop one level (leaf → category →
  Settings root, or Profile → Athlete → Settings) and restore the prior
  row/control focus and scroll; Home's scroll position is restored on close.
  The Home sliders button remains **Customize Home**, not Settings. Profile is
  reached only from its single category entry; it is editable (name, weigh-in,
  height/DOB/Sex, goals) and schema v17 seeds those optional fields null.
- Mandatory Sex selection (schema v19, `js/profile/sex.js`): **Sex** is a
  required profile field with exactly two selectable/canonical stored values,
  `male` and `female` (options **Male** and **Female**; no Other, Prefer not to
  say, Skip or bypass). New profiles must explicitly choose in onboarding step
  1 before continuing; existing/legacy/missing/invalid values are normalized by
  v18→v19 and boot/import sanitization to temporary unresolved `null` and get
  the non-dismissible Studio prompt (`#sexGate`, `data-modal-root`
  `data-modal-dismissible="false"`) before the app is usable; existing valid
  profiles are not prompted. Profile can change between Male and Female through
  the validated settings store but can never clear or reset Sex. Never
  auto-assign a value. Browser Back, Android Back, Escape, direct hash routes
  and reloads cannot bypass the onboarding/gate; `js/profile/sex-gate.js` owns
  the prompt and `js/onboarding.js` the required step. `#sexGate` is the
  exclusive modal (`data-modal-exclusive="true"`): `js/ui/modal-stack.js`
  opens other simultaneously-declared dialogs first and refuses to stack a new
  dialog above an exclusive gate, so a due week-advance prompt cannot leave the
  visible gate inert and unresponsive. Regression:
  `scripts/mandatory-sex-browser-check.mjs` covers a legacy profile upgraded
  with a due week prompt. Legacy backups remain
  importable: `sanitizeImportedStateDetailed` normalizes sex to canonical/null,
  Merge preserves a valid local choice or fills unresolved from a valid import
  (never imports legacy/invalid values), Replace with unresolved lands on the
  prompt before continuing, and exports store canonical values. Keep every
  sex-dependent calculation on the validated canonical value; no calculation
  currently fabricates one from a missing value.
  The landing renders the approved six-category directory (`js/settings/render.js`
  + `categories.js`), one local search and one quiet `Your data` panel using
  `describeLastBackup`; each category lists its leaves through shared
  `settingsRow` builders. The legacy static cards are gone. Search opens the
  exact leaf or setting, setting anchors survive refresh, and the active
  workout's gear opens a settings sheet that returns with the session intact.
  The bottom tab bar stays hidden throughout. Settings history is scoped to the
  current document: its Back label names the actual prior in-app screen/page
  (long labels collapse to a chevron visually at narrow widths), a refreshed
  deep link falls back to the Settings root, and Android/keyboard Back use the
  same one-level action.
- Saved activity editing: `js/workout/edit-saved.js` edits a finished strength
  workout through a lossless DRAFT (weights, reps, holds, carries, notes) or a
  run's distance/time/HR/notes. Cancel never touches stored state. Strength can
  add an exercise (catalogue search or custom name), add/remove a set and remove
  an exercise; Save commits them together, preserves the session id/date/route,
  stamps filled new sets completed and refreshes the finished summary's set
  count. Program scaffolding that landed on the same day later is preserved
  but is not presented as part of the historical session.
- Note scopes and private links: `week.notes[day]` is the WORKOUT note — shown
  by the cockpit, finish recap and History and exported as the CSV `Notes`
  column. It is strength-only: `buildSessionRecap` gates it on
  `activityKind !== 'run'` (plus real strength work), so a run detail on a
  mixed date never borrows it; run notes stay on the run session
  (`runs[].notes`). Exercise notes and reference links live in
  `settings.exercisePrefs`, keyed by `exerciseConfigKey` (canonical id; aliases
  share one entry): `note` (140 chars) and `link` (only via
  `safeExternalHttpUrl` — http(s), no credentials/control chars), plus the
  optional progression style/preferred RIR range and setup profiles described
  under logger progression below. Notes/links are shown in the cockpit, the
  program-builder row (which opens the exercise options sheet) and the
  Train/plan previews read-only; they never enter History, share cards or CSV.
  A routine note is `routine.note` (≤500, absent when empty). Starting a
  routine stores only `week.sourceRoutineId`; the cockpit banner calls
  `routineNoteForSession` → `findRoutine` on every render, so edits are live
  and deleting the routine removes it. Import clones `exercisePrefs` on a null
  prototype, repairs links, progression/effort/setup fields and setup stamps
  with honest reports, merges preference fields additively (existing local
  choices win), and truncates routine notes instead of dropping them.
- History (formerly Activities): `js/activities.js` + `js/activities/model.js` +
  `js/activities/calendar.js` own the record/action destination — Calendar | List,
  search, month headers, provenance, source filter (Logged in app / Imported),
  exact detail, edit/delete with Undo. The
  calendar is built from the same `buildActivityHistory` rows the list renders, so
  imported/archived and same-day sessions cannot disagree with the list. Tapping a
  calendar day opens a managed day sheet with that day's sessions; "View full day"
  switches to the filtered list. Programmed
  titles resolve through `getProgramById(activation.programId)`; imported titles
  keep `sessionTitle` and a source badge. Deleting strength clears and restores
  `sessionStatus`/`sessionSummary` with the set snapshot. A strength detail has
  **Repeat** in its quiet Repeat · Share · Edit row under the date; it
  force-closes History and clones the source sets into a fresh one-off session
  (values kept, completion cleared) via `createOneOffStrengthSession`. The `•••`
  menu keeps Save as routine and Delete, the sticky bar names History with a
  44px chevron, and the session title is the first content heading. The body map
  folds under completed lifts in History and the Studio finish receipt. A
  strength-only record of a hybrid day never claims its unlogged run
  (`strengthSessionTitle` drops only run-shaped title segments); Home's Today
  card and completed-day recap use the same title rule in both directions (a
  run-only hybrid half never claims the lift). Train and
  Progress link here; they do not keep a competing calendar. The old
  `js/home/activity-calendar.js` was removed.
- Routines: `js/routines/store.js` owns the root `state.routines` /
  `state.libraryFolders` arrays (v13→v14 seeds them) and mints `rtn_`/`fld_` ids;
  `js/routines/model.js` builds a routine from a finished History session
  (`buildRoutineFromSession`) and returns a copyable week for
  `createOneOffStrengthSession` (`routineSourceWeek`). A routine is a reusable
  SESSION TEMPLATE, never a program: it must never enter `customPrograms`, resolve
  through `getProgramById`/`resolveProgramForState`, render as a plan row, or
  call `startProgramActivation`/`reseedActiveProgramIntoWeek`; it writes no
  `state.weeks`, `currentWeek` or `activeProgramId`. `prescriptions` is
  authoritative for sets/reps/load/rest while `days[].lifts` stays bare strings.
  Only completed working sets are saved — never completion flags, PR badges,
  warm-ups, role stamps, effort, notes or gym stats. Load IDENTITY is preserved
  (`bw`/`band`/`loadMode`): a bodyweight or assisted set stores no derived
  weight, so the next session uses today's bodyweight, and a legacy dumbbell set
  records `basis:'total'` so the pair is not re-read as one bell. Records carry
  `kind:'routine'`; `js/state/import-validate.js` bounds and repairs the library
  on import. History's action menu owns "Save as routine"; Plans → My Plans leads
  with the routine list (`routine-card`, never `.plan-row`), where Start copies
  `routineSourceWeek` into a one-off `session:` week and Rename/Move/Delete
  (+Undo) live in the `•••` menu. Start is a real start: `startRoutine` marks the
  one-off `in_progress`, binds the session clock and opens the active cockpit
  through `beginActiveWorkoutSession`, the same sequence the cockpit Start button
  uses; while another workout is open it refuses and offers Resume instead of
  replacing or orphaning that session. `libraryFolders`
  (`{id,name,sortOrder,createdAt}`) group routines with ONE-WAY membership on
  `routine.folderId`; a folder never stores a member list, deleting one moves its
  routines to Unfiled and never deletes a routine (Undo restores the folder at its
  display index and the membership). Folder order is display-based (`sortOrder`,
  then name) and renormalised on every create/delete/restore/move; a routine has no
  ordering field of its own. `js/app.js` owns those actions; they never activate
  or reseed a program. A routine also has an OPTIONAL `category` from the fixed
  `ROUTINE_CATEGORIES` vocabulary (`push/pull/legs/upper/lower/full_body/
  conditioning/mobility/other`; absent = uncategorised). The `•••` Category sheet
  and the library's 44px filter select are metadata only; an unknown imported
  category is stripped without dropping the routine, and filtering never rewrites
  folders, the program, the week or logged training.
- Plans has ONE plan page (`js/programs/detail.js`, roadmap §22/PL4) and ONE
  week control. Its identity is TYPOGRAPHIC (roadmap §22.2 decision 6): a
  category · level eyebrow, the title, the focus/tagline and a facts line — no
  gradient/glyph cover art anywhere. Recommendations and similar plans are
  `.rec-row` text rows (`js/programs/plan-link-row.js`) with weeks · days/week ·
  level; a per-row why appears only when reasons differ, otherwise one
  `.rec-shared-why` line. It renders one primary action (the same
  `buildActivePlanBanner` model the home uses) → the week, each day expanding
  inline via `[data-action="toggle-plan-day"]` to every lift's target →
  progression → fit/equipment → goals/notes → past runs → similar plans.
  `renderDayTargets` resolves each lift through `liftTarget` **with**
  `{ program, week, dayKey }`, so prescriptions/J&T/shed-pplul match the cockpit.
  The `Overview | Structure | Plan` tabs, `#progActivePlanView`, the
  `THIS WEEK | SCHEDULE` view and the day-preview bottom sheet are gone; do not
  reintroduce a second week surface. Plan-page secondary actions live in the
  `⋯` menu (save/rate/copy/export/compare/finish).
- Plans home (`#plansHome`, roadmap §22) — active plan card → recommendations
  → your plans as rows with a `•••` (Edit/Duplicate/Delete/Make active) → routines
  → "Browse all plans". The old `Discover | My Plans` tabs, utility row and
  landing search are gone. Browse (`#plansBrowseScreen`) is pushed: one search
  over catalogue + your plans + routines, a Filters sheet (goal/level/days/length/
  equipment), a plan/workout switch and four sorts. The equipment facet is
  opt-in: browse lists everything by default and states the facet when applied.
  Filters are ephemeral and reset on entry; Back from a plan returns to the
  Browse the athlete left. A plan with any activation or completion is never
  deleted: the row offers **Archive (keeps history)**, `deleteCustomProgram`
  refuses it, and an Archived list restores it — the record must stay resolvable
  because History and previous runs name sessions by `programId`. Pure models:
  `js/programs/plans-home-model.js` (distinct counts, one row per plan) and
  `js/programs/browse-model.js`. The Plans→Equipment settings link (ST4) lives
  on the home header and in the Browse equipment facet.
- Plan editor navigation: the editor is **Plan → Week → Day** (roadmap §22/PL6).
  It opens on the plan — identity, seven day rows, Progression/Checks as
  `<details>` disclosures kept open across re-renders (`_openFolds`) — and
  `[data-action="b-select-day"]` pushes the day editor (`b-close-day` returns).
  `b-section` is a section ANCHOR, not a tab. "New plan" opens
  `js/programs/create-sheet.js`: blank / template (forked recommendation) / copy
  mine / import — never a name form first. The plan page's day panel offers
  **Save this day as a routine** (`buildRoutineFromPlanDay`), which copies the
  day, its order and its targets into `state.routines`.
- Plan editor targets: `js/programs/editor/prescriptions.js` owns
  `program.prescriptions[day][lift]` ({sets, reps, restSec?, weight?}), which
  `liftTarget` reads FIRST. The editor row is name · target · `•••`
  (`js/programs/exercise-row.js`); the target sheet writes through
  `setLiftTarget`, and every structural edit keeps the sidecar in sync
  (`replaceProgramExercise` renames the key, `removeProgramExercise` deletes it,
  `makeProgramDayRest` clears the day, `copyProgramDay` copies it,
  `prunePrescriptions` drops orphans). A deload halves the sets of BOTH a
  prescribed lift and an inline `5×5` string (`max(2, round(sets/2))`) at read
  time — never stored. J&T/Shed models own their periodisation and are not
  re-halved. `program-json` carries
  the sidecar as an optional bounded field. The weekly grid applies only to lifts
  without their own target, and the tab says so.
  `js/programs/program-json.js` exports/imports `openhybrid-plan` JSON; imported
  plans become fresh custom programs and never overwrite a catalog plan.
  `js/programs/opengym-plan.js` imports openGym plan files: weekdays map to days,
  exercise ids resolve through `OPENGYM_ID_NAMES`, and per-exercise sets/reps/
  starting load/rest live in the program's `prescriptions` sidecar. `liftTarget`
  reads that sidecar, the cockpit ghosts the starting weight and the rest timer
  honours the prescribed rest; `day.lifts` stays bare strings.
- Surface customization: `js/ui/customize.js` normalizes `settings.ui.home` /
  `settings.ui.progress`; hidden ids never hide pinned safety/Today/navigation
  surfaces and never block a deep link. v11→v12 seeds the empty preference.
  Progress hides its domain/secondary cards; Home applies the class on
  `[data-home-card]` during `renderHome`.
- Bodyweight: `js/metrics/bodyweight.js` is the pure trend model behind the
  Progress graph (weekly means, 21-day least-squares rate, goal/corridor status).
  `settings.targetWeight` and `settings.rateGoal` are optional; v7→v8 seeds them.
  The view lives in `js/analytics/views/view-bodyweight.js`, the SVG chart in
  `js/analytics/charts.js`, and the weigh-in sheet (steppers, date, recent
  edit/delete) in `js/bodyweight-sheet.js`. A new date starts BLANK; an existing
  date opens its own value with **Save changes**; **Last recorded** and **Goal**
  are separate read-only context and neither prefills the field. **Use last
  value** is an explicit action and stays editable. A date change, a recent-row
  **Edit** and reopening an already-active sheet all use the same draft-safe
  transition: the typed value is kept under its own date and restored exactly
  when returning. An invalid/future date reverts instead of becoming today.
  Canonical kilograms are
  the storage unit. A failed local write keeps the sheet and draft open and is
  reported, never shown as saved. Home and Progress draw the SAME chart through
  `bodyWeightChartSVG` (the Home card passes compact geometry and keeps the
  summary row above it); `renderBodyWeightWithMA` delegates to it, so there is
  never a second sparkline implementation. The sheet focuses its CLOSE BUTTON,
  not the number field — autofocusing `#bwSheetWeight` raised the mobile
  keyboard over the steppers.
- Hybrid week on Home: `js/analytics/hybrid-balance.js` buckets
  `dailyLoadBreakdownTimeline` (the one dated reader in
  `js/metrics/training-load.js`) into Monday-based calendar weeks and classifies
  the strength/endurance share (balanced 40–60%, `status` + `trend`). The
  currency is sRPE only when every timed non-walk session in the comparison
  window (five weeks by default) has RPE; if any is unrated, the whole window
  uses TRAINING MINUTES so the split cannot silently drop a session. `basis` is
  `'srpe' | 'minutes' | 'none'` and the card says "Split by
  training time" for the fallback; minutes are measured (`gymStats.time` + run
  durations), never invented effort. Working sets with neither RPE nor a
  duration return `unmeasured-strength`, never `no-data`. The trend is
  pace-matched: an in-progress week is compared with the SAME weekdays in prior
  weeks. `js/home/hybrid-dashboard.js` renders the three Home cards from it plus
  `buildCalendarWeekStrength`, `calendarStrengthSummary` and
  `collectCalendarWeek` — no metric is re-derived. Endurance merges same-day runs
  through `runDaySummary`, shows an aerobic-fitness estimate from
  `effectiveVdot` ALWAYS labelled `(est.)` (the app has no measured VO₂ max
  source), and the card disappears when the Running module is off.
- Body measurements: `js/metrics/measurements.js` is the pure model behind the
  Measurements card beside the bodyweight trend — 14 canonical length sites
  (neck, shoulders, chest, waist, hips, glutes, arm_l/r, forearm_l/r,
  thigh_l/r, calf_l/r), stored canonically in CENTIMETRES with one record per
  date and any site optional (`bodyMeasurements: [{ date, neck?, … }]`). A unit
  toggle reads cm/in without rewriting stored values; `settings.measurementUnit`
  is seeded by v12→v13 from the existing weight unit. The sheet
  (`js/measurements-sheet.js`) shows six primary fields and puts the eight
  bilateral fields behind “Arms, thighs and calves”. It prefills an existing
  date exactly and leaves a new date blank (each placeholder is that site's
  latest reading ON OR BEFORE the chosen date, tape and body fat alike) —
  changing the date must reload the fields. Editing a date with bilateral
  readings opens the disclosure and echoes the count; a new or legacy-only date
  keeps it closed. The pre-14-site single `arm`/`thigh` readings are
  `LEGACY_MEASUREMENT_SITES` (“Arm (old)”/“Thigh (old)”): readable, shown on the
  card and exported, never an input, and `preserveLegacySites` carries them
  across an edit so adding a waist cannot drop them. A wrong old reading can
  only be removed by deleting the whole date; the sheet hint says so. Every
  measured cell is a 44px button: `showMeasurementTrend` opens one site at a time
  in `#bwMsTrend` from the last rendered model (a second tap collapses it) and
  `siteTrendHTML` (a pure string builder; `renderSiteTrend` is its DOM wrapper)
  draws a dependency-free SVG line oldest → newest, min/mid/max and date labels,
  body fat on a percentage scale, and a note rather than a line under two
  readings. The view converts stored centimetres to the display unit before
  calling the chart (site points and deltas); the chart never converts, and its
  `role="img"` label carries the unit, first/latest readings, dates and change.
  A cm/in toggle repaints the open trend in the new unit. Light mode overrides
  the line/dot to `#155e75` (5.76:1 measured).
  `buildMeasurementsCsv` exports the raw centimetres (14 canonical columns, then
  Arm/Thigh, then body fat) from Settings → Data, and
  `js/portability/import-measurements-csv.js` reads that shape back
  (`date,waist_cm,…`, `_in` columns converted): all 14 canonical keys and the
  legacy arm/thigh import, old six-site files still work, rows for the same date
  merge site by site, implausible readings are skipped, and an existing date is
  never overwritten. Body fat is an ENTERED reading (scale,
  calipers, DEXA), never estimated — Profile holds height/DOB/Sex, but no
  body-fat estimation formula is used, so a derived estimate would fabricate
  data. It is an additive `bodyFat` percentage on the
  same records (2–70, one decimal, `bodyFatPercent`), deliberately NOT a
  `MEASUREMENT_SITES` entry (that set is cm-validated) and never changed by the
  cm/in toggle; `bodyFatTrend` reports percentage-point deltas and the card
  renders it only when measured (a body-fat-only record still counts as an
  entry). The sheet's full-width `msSheet_bodyFat` field replaces the record, so
  editing another site cannot drop the stored percentage. The measurements CSV
  has a `Body fat (%)` column, and imports accept `body_fat`, `bodyfat`,
  `body_fat_pct` or `body_fat_percent` as a percentage (never cm/in; semicolon
  files accept a decimal comma). Its dark cyan accent has a light-mode override
  (`#155e75`) measured in the bodyweight browser check. Known limitation: a
  combined weigh-in + body-fat CSV belongs to the bodyweight reader, so body fat
  from that file is not imported; the weigh-in confirm now names that omission.
- Measures (the Hevy-style dated entry): `js/metrics/measures.js` composes ONE
  record per date from the three stores that already own the pieces —
  `bodyWeightLog`, `bodyMeasurements` (sites + `bodyFat`) and `progressPhotos` —
  into `{ date, weight, bodyFat, sites, photo, hasAnything }`, newest first.
  Every field is optional; a photo-only entry and a weigh-in with no tape are
  both real, and nothing is re-derived. `saveMeasureEntry` upserts all three
  coherently: an absent field REMOVES that part of the date, an implausible
  value changes NOTHING (the whole call is rejected, so a typo in `waist` cannot
  half-save a weight), and legacy Arm/Thigh readings are carried across an edit.
  It writes/removes EVERY row for a date, because the readers keep the LAST of a
  duplicate (`normalizeWeighIns`/`normalizeMeasurements`) and a JSON restore can
  create one — writing only the first silently discarded the correction.
  **Saving never touches photo bytes** — the sheet stages the picture and writes
  it on Save, so Cancel cannot orphan a blob — and `deleteMeasureEntry` deletes
  the blob through an INJECTED remover, BYTES FIRST, so a failed delete throws
  with nothing mutated rather than half-deleting an entry (`removePhoto` throws
  for the same reason: `deletePhotoBlob` resolves false and never rejects).
  Every photo IndexedDB transaction settles on `abort` as well as `error`: an
  aborted put otherwise left Save waiting behind an open sheet forever (the
  post-merge photo-browser-check hang).
  The screen is `js/analytics/views/view-measures.js`: `+`, See All ⇄ Entries,
  entry rows, a photo library, and a **Trends** block above the list. It is the
  RECORD and, since PG9, the Body band no longer duplicates it: the band carries
  the weight chart, the entered body fat and a **Measurements (N) →** action, so
  there is no second capture path that skips the numbers.
  `js/analytics/measurement-explorer.js` is the pure read model behind Trends:
  choose ONE measured site (or body fat), filter its points through the shared
  `ranges.js` vocabulary, and keep the headline's "since previous reading"
  baseline even when the chart is narrowed. Its range is LEAF-LOCAL
  (`data-ms-range`, default `all`), never the hub's `_progressRangeId`, and it
  resets on entry. `saveMeasureEntry` accepts `unchangedSites`
  (canonical cm for fields the sheet prefilled but the athlete did not edit):
  without it, 76.0 cm shown as 29.9 in saved back as 75.9 cm on every edit
  (audit AUD-R6-1).
  It needs a route that does NOT depend on body data existing: the Body band is
  range-scoped and only renders with something to say, so Measures is also
  reached from the Progress Customize sheet and the page footer — a fresh
  athlete must be able to log a first entry.
  `js/ui/photo-viewer.js` is the one viewer for both: compare two photos side
  by side, replace, edit the entry, delete (confirmed; a photo has no Undo).
  Replace = same id, new bytes (one photo per date). The visible control is
  always a BUTTON and the file input is `hidden` — a 1×1 `sr-only` input is measured as a
  1×1 unreachable control — and Delete must NOT close the viewer before the
  confirm opens: closing pops a history marker while the confirm pushes one, and
  the later pops land past the app entry and blank the page (a real bug). Edit
  entry must HAND OVER with `replaceManagedModal` for the same reason. **Export
  and Import live beside the photo library** (one owner), not on a band that can
  be absent: the zip is the only backup path for bytes, and an export nobody can
  restore is not a backup. `listPhotos` and the JSON import reject a record
  whose id disagrees with its date; the `bodyPhotos` privacy switch is honoured
  here too.
  `scripts/measures-browser-check.mjs` and `scripts/photo-browser-check.mjs`
  drive the real file chooser and the real confirm at 390/320 with the clock
  pinned.
- Warm-up ramp: `js/workout/warmup-ramp.js` builds editable warm-up rows above
  the working weight. Barbells ramp 40/60/80% above the bar, rounded to the
  active profile's plates and pair counts; dumbbells have no bar, so each rung
  snaps DOWN to the heaviest bell the profile's ladder owns (a `total`/Both
  entry ramps in pair space, `each`/`per-side` per bell) and an unconfigured
  ladder yields no ramp instead of inventing weights. `rampSetsFor` gives
  compound lifts the three-rung ladder and single-joint work two rungs (50/75%);
  bodyweight-only movements never ramp. `settings.autoWarmupRamp` is opt-in
  (v8→v9 seeds false); the first working weight triggers it once and
  `liftMeta[day][lift].autoRamp` prevents resurrection.
- Muscle load: `js/analytics/muscle-load.js` reuses the Volume Guide's per-muscle
  weekly credits and adds last-trained recovery labels; the view is
  `js/analytics/views/view-muscle-load.js`, reached from Progress.
- Progress overview: `js/analytics/progress-landing.js` keeps only the pieces
  still used — `plannedTrainingDays` (Week in Review), `buildRecentWeekSeries`
  (training-context export) and `buildProgressLanding` → `{ allEmpty }` for the
  hub's single empty lead. The retired four-domain model (and its duplicate
  sessions-vs-planned-days adherence) is deleted. `buildRecentWeekSeries` and
  `buildCalendarTrainingWeeks` (`js/analytics/training-calendar.js`) are
  date-strict, so imported/archived sessions appear in the real week. An
  untrained selected week renders an honest `0 sessions · <range>` hero rather
  than vanishing, and a historical week is never scored against the active plan —
  "of N planned" and the adherence bar appear only for the live week. Review
  Stats leads with the seasonal **Year in Review** (`js/brain/year-review.js` +
  `views/view-year-review.js`): December recaps the current partial year, January
  the year just ended, and the section is absent in every other month. The
  heading lives inside `#yearReviewContainer` because `.section-header` is
  `display:flex !important`, so only hiding the container hides both. It counts
  distinct sessions by stamped date (one strength session + each run), and
  reports totals, best month, the in-year consecutive-day run, per-DATE annual
  e1RM PR events and top exercises, and offers a **Share year** PNG card from the
  same model. Week in Review offers the same one-canvas PNG from BOTH its
  Overview and Stats tabs, built from `weeklyReviewShareRows` — the rows are the
  week's own numbers, and a historical week omits adherence and focus. Volume
  goes through the shared
  `formatVolume` (`js/analytics/utils.js`), which CONVERTS canonical kilograms
  into the athlete's display unit — kg keeps its `t` compaction, lbs stays
  whole pounds.
  Bodyweight is deliberately omitted because a weigh-in reads in whichever
  unit it was entered under history, and the review is about training. Review
  Stats' Training Calendar and Consistency Log use the same calendar weeks (no
  `W1..Wn` program grid).
  `loggedSessionsByDate` counts sessions inside a slot — strength plus every
  run — not slots, so a strength+run day is two sessions. The Training Report
  (`js/brain/monthly-report.js`) uses the same rule through
  `forEachLoggedDay().sessionCount`: the current calendar month compared with the
  same elapsed part of the prior month, or a trailing 12-month window compared
  with its own prior window. `reportToText` names the real span, and the Share
  action exports the same figures as a PNG card. Projections use the
  same dated calendar series for strength and running, with a program-week
  fallback only for legacy undated states. Recovery/Strength current load
  (ATL/CTL/ACWR, monotony, strain, consistency) uses the same dated timeline;
  program-week series remain for the chart trends.
- Exercise drilldown: `js/analytics/exercise-detail.js` is the pure model behind
  `renderExerciseDetail` (`js/analytics/views/view-strength-entity.js`). It
  reads same-exercise history across programs and aliases, keeps each set's
  shape (rep / hold / carry), reports the all-time best set, and marks a PR only
  when a session beats EVERY earlier one — the visible range filters the chart
  and evidence list, never the PR baseline. The view leads with the latest set
  and its change, then summary cards, an SVG trend and exact session evidence.
- Progression styles and preferences: `js/programs/progression-style.js` defines
  `double` (default), `linear`, `rep-first` and `autoregulated`, plus the
  source-aware precedence owner `resolveProgressionStrategySource`.
  `js/workout/exercise-progression.js` resolves the athlete's per-exercise
  `settings.exercisePrefs[key].progressionStyle` and preferred effort range
  (stored canonically as `targetRirMin`/`targetRirMax`, independent of style);
  `resolveExerciseEffortTarget` gives an explicit plan prescription priority
  without mutating stored targets. Precedence is specialised authored J&T/Shed
  model → explicit prescription/call override → explicit
  `program.progressionStyle` → exercise preference → global
  `settings.progressionStrategy` → Double. `computeDiagnosticForLift(...,
  { progressionStyle })` still forwards an explicit override; resolved slots
  carry `styleSource`/`styleResolved`. The Program Editor Progression tab
  exposes the plan choice with scope copy and `Use app default instead` reset
  (`b-prog-style-reset`); the exercise sheet offers `Inherit default` plus the
  four styles, effective source copy and reset. Extra Rep-first (+2) and focus
  bonus reps apply only to fixed rep targets; explicit ranges cap at their
  prescribed top. RPE/fatigue/cut/stall holds still take precedence in every
  style, and the adaptive/TI1 evaluators also return source-labelled evidence
  (`effortSource`, `targetEffort`) with only validated output.
  `settings.recoveryAwareProgression` (default `true`; non-boolean imports
  repaired) is the simple opt-out for recovery-informed progression holds
  while ordinary Home readiness/risk information remains; see the logger
  progression contract below.
- Chrome iconography: `js/ui/icons.js` is the ONE stroke set; chrome surfaces
  (History rows, Home quick actions, quick start, onboarding choices, plan week
  days, the run card) use `icon()`/`data-icon` and never emoji. Program cover
  art, equipment labels and celebrations are editorial content. `.s-switch` is
  the ONE switch, including the Customize sheets; a gear always opens Settings,
  and the Progress Units shortcut is a scale icon. Program day types use
  dumbbell/run/shuffle/moon; `stripLeadingEmoji` removes a decorative prefix
  from authored run copy.
- Settings honesty: dead "Not available yet" rows are removed or given the real
  action (the Watches page carries the FIT import). Health Connect data toggles
  are disabled with "Connect Health Connect first" until connected, and re-enable
  in place. A blocked notification permission renders a warning row with an
  Allow action. Page resets are neutral because they are undoable; red is only
  delete-all. The step goal is grouped (`10,000`).
- Type scale: body text is the browser 16px. `--text-xxs` and `--text-xs` are
  12px, `--text-sm` 13px; the named reading surfaces (Home greeting/rail/Today,
  Progress band/range/legend/summary, Settings groups/values/footnotes, History
  rows/metrics/dates, cockpit target/status/column headers) sit at that floor.
  Badges, chart ticks and icon glyphs may stay 10px. The four bottom-nav labels
  are fixed at 12px so a 4-up bar cannot collide at 200% text. At large text the
  Home rail becomes an `em` container-query horizontal scroller, `ResizeObserver`
  re-centres today, and the range/counts stack. `tests/type_scale.test.js` pins
  the named selectors and `home-today-browser-check` drives the real 200% Home.
- Themes: `js/theme.js` owns the palette id; CSS owns the colours.
  `css/tokens.css` is the three-layer colour system (primitives → semantic →
  personality) and `js/theme/tokens.js` is the resolved read path for
  charts/canvas (`useThemeTokens` subscribes to `theme:changed`). Components
  consume semantic tokens (`bg`, `surface-1..3`, `text`, `accent`, `data-*`,
  `tile-*`), never literals; the literal ratchet in `npm run verify` keeps the
  remaining ones from growing. Studio is the warm charcoal/mint default for
  dark/system profiles (the stored id remains `midnight`, seeded by schema
  v10), with Slate/Forest/Ember
  alternatives. Every palette is a full semantic block in `css/tokens.css`
  plus an identical JS map (`PALETTE_TOKENS`). Status and data retain
  semantic roles independent of the UI accent. Light is warm paper/teal and
  ignores the choice (the palette is remembered for dark mode). Settings →
  Look & Home persists `settings.palette`. The last loaded stylesheet,
  `css/brand-consistency.css`, owns the shared Studio typography, quiet
  dividers, flat navigation and action appearance. Legacy brand aliases resolve
  to semantic tokens; the legacy gradient alias is a solid accent.
  **Contrast is measured, not assumed.** `npm run contrast:audit`
  (`scripts/contrast-audit.mjs`, maths in `scripts/lib/contrast.mjs`) boots the
  real app, walks text nodes and measures each run against the backdrop actually
  painted behind it — compositing alpha text and treating a gradient as a set of
  candidate stops (worst wins). `--pixels` re-shoots with glyphs transparent and
  samples real pixels, which can only CLEAR an over-estimate. It runs in
  `browser:verify` against `docs/audit/contrast-baseline.json`, so a new or
  worse row fails and a fix needs no bookkeeping. The old visibility check's
  1.8:1 floor and its "skip anything under a gradient" rule were why
  unreadable-on-a-card text shipped: read docs/audit/ui-contrast-audit.md
  before touching colour. Rules that came out of it: **a status hue is never the
  text colour on its own tint** (use `--warning-text` / `--success-text` /
  `--danger-text` / `--info-text`); **a filled accent's ink is `--on-accent`**
  (`--text-white` flips dark in light mode); **never dim a label with
  `opacity`** — dim the dot/icon/swatch and keep the text on a text token;
  placeholders are text, not chrome. Primary actions use the paired
  `--action-fill` / `--action-ink` tokens.
  `tests/theme_contrast.test.js` checks
  every text token against `bg`/`surface-1..3` in all five palettes and the
  primary action pair. Flat editorial sections use dividers, while grouped
  controls and safety/feedback use distinct semantic surfaces.
  `tests/light_override_guard.test.js` ratchets raw colours inside
  `html[data-theme="light"]` rules — that shape caused every light-mode defect.
- Exercise catalogue: the reviewed core is `CORE_EXERCISES`; `js/exercises/opengym-catalogue.js`
  adds openGym catalogue **metadata** entries (see `AGENTS.md` for derived counts;
  names/ids/muscles/equipment, with no imported instructions,
  descriptions or media) imported by `scripts/import-opengym-catalogue.mjs`. `OPENGYM_ID_NAMES` resolves plan-file ids.
  Never include Gym-visual media; see NOTICE.md and docs/EXERCISE_LIBRARY.md.
  The former Free Exercise DB photographs and crossfade renderer were retired
  in UX3. No exercise demonstration media ships until a rights-cleared source
  is chosen. Reviewed instructions and safety remain in `js/exercises/detail.js`
  and a quiet Technique & safety link below the logger's set table.
- Equipment profiles: `js/equipment-profiles.js` owns
  `settings.equipmentProfiles` (array of
  `{ id, name, equipment, bandWeights, plateSetup }`) plus
  `activeEquipmentProfileId`. `settings.equipment` / `settings.bandWeights` are
  the active profile's projection and remain the fields every other caller
  reads; always update through the helpers rather than writing them directly.
  Onboarding's equipment answer goes through `applyActiveEquipment`, because
  writing only the projection is reverted by boot's `projectActiveEquipmentProfile`
  (S-F1).
  `plateSetup` stores `{ kg: { bar, plates[], counts{} }, lb: { … } }` per
  profile. `counts` is optional pairs per size; absent means unlimited.
  `getActivePlateSetup(state, unit)` feeds `plateHint(total, unit, setup)`, which
  reports a shortfall instead of inventing plates. `dumbbells` is a per-unit
  ladder and `machineStacks` a per-exercise ladder; `computeDiagnosticForLift`
  snaps suggested loads to them when configured. The logger answers a typed
  total AT the weight field with its per-side build (and answers a ghost target
  on focus); `settings.showPlateHints` (default off) keeps that same one line on
  every set, ghost targets included. Plate math is barbell + weighted only, so a
  bodyweight/band load never borrows a bar. Settings →
  Equipment switches, adds, renames and deletes profiles (the last cannot be
  deleted). v6→v7 seeds the optional inventory shape; v5→v6 seeded the first
  profile from the legacy kit.
- Home quiet actions and V7 decision surface: Home and Train share one
  decision-first session sheet (`js/home/today-card.js`, built from the same
  `buildTodayCardModel` and `workout/session-preview.js` owners) and one
  seven-day panel (`js/home/week-panel.js` with `week-strip.js`/`week-view.js`).
  DOM order is the mobile reading order and the desktop Tab order: header
  wordmark/actions and local weekday/date with optional first name → safety
  notice/active fast → session sheet (kicker with relevant icon, name, plan/week/
  phase/counts meta and Train-only equipment context, primary action, ordered
  prescription, one disclosure, secondary/Workout options) → This week with its
  inline dated detail → Recovery & wellness → Coaching → quiet quick actions →
  optional Home sections. At ≥992 px (and only when both lanes contain their
  content) `.v7-layout` uses `minmax(0,1fr) minmax(320px,.64fr)` with a 32 px
  gap inside the 1256 px wrapper and V2's 144 px rail: session + quick actions/
  summaries left, week + recovery/coaching right. Between 864–991 px and at
  200% root text it stays one content lane. Session title is 40 px at 390,
  34 px at ≤365, 52 px at rail widths and 56 px in the split pane; the single
  filled primary is 51 px (capped at 276 px on desktop) and the whole card uses
  one `--surface-1` grouping with a 1 px `--divider` border and 14 px radius.
  - **Exact action identity.** Ready strength on Home or Train is one tap via
    `start-today-workout` → `startHomeWorkout` (existing durable date/session
    guards; frozen/foreign slots and run-only days keep the preview path).
    Active program work resumes with `select-program-workout`; active or
    earlier one-off/routine work keeps its title/date/progress and
    `start-today-workout`. Completed strength uses `open-today-summary` (Review
    workout); archived/imported work uses `home-open-day-activity` (Review
    activity). A separate same-date run/walk stays a distinct exact record:
    the strength title and figures exclude it and a quiet `View the separate
    run` link opens the exact activity (or the same-date list when ambiguous).
    Rest/moved days show the real next planned session once, offer Log/Review
    wellness check-in when Recovery is on (otherwise Choose a workout) and
    invent no work; the week next-date line is suppressed when the same fact
    is on the rest card, including when no planned session remains. Run-only keeps `Open run session` without starting
    GPS/strength tracking and falls back to the honest no-strength state when
    Running is off. No plan keeps Home's Choose a plan + quiet Empty workout
    and Train's Choose a workout picker routes.
  - **Prescription and density.** One ordered DOM list holds every prescribed
    exercise in plan order; `Show all N exercises` / `Show fewer exercises` is
    the single `aria-expanded`/`aria-controls` disclosure (present only while
    rows are hidden; no clickable title/cell override), keeps focus on collapse
    and reveals itself if it would leave the viewport. `Standard` starts at
    three rows on Home, `Compact` at two; Train always starts at three. Targets
    come from `liftTarget`/`session-preview` (sets × reps ranges, holds/carries,
    per-side text, authored starting `Plan load {value} {unit}` only when
    present; an empty target renders sets or authored text, never `0 ×`). Dated
    `Last logged … · date` evidence appears only in the expanded Home list or
    on Train's visible rows, never as today's target or for a first-ever
    baseline; TI1's suggestion/Use action stays in the cockpit. Prescription
    expansion is presentation-only per current dated session and resets on a
    new day/fresh launch (re-expansion after reload works from the DOM list).
  - **Week panel.** Same panel on Home and Train with the athlete's week-start
    preference, local dates, date/title/exact-state accessible names, accent
    today disc + `aria-current="date"` and independent selection
    (`aria-pressed`/`--surface-2`). Marks: check finished, filled pip
    logged/incomplete, outlined pip planned, dashed ring missed, dash rest.
    Selecting a date never starts, replaces or commits a workout: Today's
    session stays stable and the dated evidence renders inline (recap with
    strength/run separation, muscle map/text alternative and Open full
    activity; planned-day preview with contextual Move to… on Home only, or
    Train's explicit Open scheduled session on an eligible current or future
    date). Selecting Today can show the full recap. Same-day records retain
    exact row identities in date-filtered History. A planned session earns
    credit only for work matching its slot, activation when known, and
    modality. Independent records and other work still mark the date as logged.
    An untouched dated preview and its Back transition leave training storage
    alone. The four previous weeks show the historical summary, exact History
    and observational absence.
    Move is a current-week action only; Undo restores the exact schedule and
    plan/activity identities, and focus/scroll/selected date return after
    History and docking sheets. At 320/200% only the week row scrolls locally,
    today starts in view, and the rest of the page scrolls vertically.
  - **Workout options and return.** A ready Home session folds Choose another
    workout and eligible Move this workout… into the existing managed
    action-menu (`workout-options`). Other states keep the quiet Choose another
    workout; Train renders it directly below the session sheet. Modals/sheets
    keep V2's managed Back order, and controls restore the invoking surface
    heading when their exact trigger is unavailable.
  - **Recovery, wellness, coaching and safety.** Readiness is the
    confidence-first row inside Recovery & wellness (`Limited signal`/etc.
    before the score; links to `recovery-score` only while Recovery is on; a
    high score with limited confidence never implies clearance or blocks
    Start). The daily check-in (`#qaCheckin`) is the group row; on a rest day
    where it is the primary action the duplicate row is hidden, and a group
    with neither readiness nor a visible check-in row is hidden instead of
    leaving an empty heading; module-off hides the entry point. Coaching keeps
    one evidence-backed line (`#homeInsightLine`)
    with the existing TI2 precedence/duplicate-route suppression and the two
    non-blocking ask-the-coach chips (`#coachAnswer` aria-live), hidden for a
    past week or selected date other than Today. Safety warnings stay adjacent to the session with
    their existing evidence/dismiss and never block valid Start/Resume. A live
    rest (`#homeRestPill`, read from the ONE cockpit timer) is the single cue
    beside Resume, retains its accessible timer status and adds no second
    Resume action. The quiet quick actions are **Empty workout · History**.
    A live fast shows its existing status pill. Hiding optional cards,
    This week or Coaching never hides the workout, a warning or pinned actions.
  - **Preview preference (V7).** `settings.ui.home.previewDensity` is the only
    new optional field, inside the existing Home/UI preference owner
    (`normalizeUi` in `js/ui/customize.js`), accepting only `standard` or
    `compact`; absent/invalid resolves to Standard and stays absent for legacy/
    default records until explicitly chosen. Customize Home places a labelled
    `Home preview` choice (`Standard · 3 exercises`, `Compact · 2 exercises`)
    above the card switches, stacks its label and control at narrow widths and
    200% text without clipped option text, saves through the existing local
    adapter on selection, keeps the selected control/focus while Home
    re-renders behind it, and surfaces a failed save (`Couldn’t save Home preview.` + toast) while
    reverting to the prior saved choice. Reset to default restores Standard and
    clears the field. Startup and import validate just the optional density
    on the current schema, preserving sibling preferences byte-for-byte.
    A failed local write restores the prior UI object and leaves the Android
    mirror on the previously committed state. Merge preserves an explicit local
    choice and fills an unset density from a valid imported one. Replace and
    Restore previous import backup recover the saved choice through the
    existing backup flow.
  - Preserved Home surfaces: the optional seven-day rail can be hidden in
    Customize (never Today); the hybrid pair (Strength + Endurance week cards,
    Training balance with `data-hybrid`/Running gates), bodyweight card, coach
    insight, and muscle volume stay hidden/visible per the existing catalogue
    and module gates. A true first run (`showHomeFirstRun`: no training, no
    weigh-in, no saved customization) hides the hybrid pair/bodyweight behind
    `#homeFirstRun`; real data restores them. The bodyweight card keeps its
    prefilled one-tap logging and corridor verdict. Completed strength adds
    `sessionSummaryHTML` and the anatomical heat map (Apache-2.0 Body Muscles,
    attributed in `NOTICE.md`/Settings → About); summaries exclude a separate
    run. The browser/PWA backup nudge remains gated on the native
    `HybridAutoBackupBridge`, dismissible for 30 days and cleared on export.
- Train landing: `js/train/train-landing.js` + `view-train-landing.js` reuse the
  V7 session-sheet and week-panel renderers, session preview and Today model.
  Order: title + local date → session sheet with equipment-profile context →
  Choose another workout directly below → This week and selected scheduled
  date (explicit Open scheduled session; selecting a date never starts/replaces
  it) → Run/Walk/Fast quick starts only when their modules are on → Exercise
  library → existing recent activities (existing limit, each row opened by its
  exact activity ID) and History. At wide widths the week/quick starts sit in
  the right column. Start opens the cockpit directly for an eligible ready
  strength session; an active session is Resume. No Workout quick start.
- Body map ownership (PG12): `js/home/session-muscles.js` is the ONE muscle-credit
  reducer. It counts completed WORKING sets only — `isValidWorkingSet` excludes
  warm-ups and invalid completed rows (0 reps, a blank hold) — so the map, the
  recap bar list and analytics cannot disagree. `js/session-recap.js` no longer
  keeps a second credit loop: it consumes `buildSessionMuscles`, and the finish
  recap / History detail Summary tab folds the map while Breakdown keeps the
  bar list as the exact text alternative. Intensity is RELATIVE to the
  hardest-trained muscle in that session/week/period (not absolute effort), so
  the copy must say which reference it uses: every site passes a caption
  (“Share of this session’s work” / “this week’s work” / the period’s credited
  sets) and the legend reads **Less · Some · More · Most**, never
  light/heavy. Regions carry a `<title>` naming the strongest muscle; the two
  inner SVGs are `aria-hidden` and the group label names the top six (one
  announcement, not three). The heat ramp is `--heat-0..4` in `css/tokens.css`
  (canvas falls back to `BODY_HEAT_FALLBACK` in `js/theme/tokens.js`), and the
  workout share card draws the same front/back map. Sites today: Home day
  summary, Home week recap, Progress Pulse, Muscle load detail, finish/History
  recap, workout share image. The geometry and labels live in
  `js/home/body-heatmap.js`; attribution is in `NOTICE.md` and Settings → About →
  Licences, and no card carries a credit line.
- Train landing: `js/train/train-landing.js` + `view-train-landing.js` render a
  SESSION PREVIEW, not a second Home: week rail, today's card with the day's
  `liftTarget` prescriptions, one Start/Resume, Quick start limited to
  Run/Walk/Fast, and one recent row. Do not add a "Workout" quick start — it
  duplicates Start; a different or empty workout belongs to "Choose another
  workout". Start opens the cockpit directly; an active session is Resume.
- Active cockpit: once a session is running, `view-workout.cockpit-session-active`
  keeps a sticky compact block (Back, volume/sets, Finish, session clock and a
  numbered exercise rail) and hides the full header, day selector, "Exercises"
  heading and vertical outline. The active card is scrolled into view with
  enough offset that its first set stays under the sticky block. The rail and
  stats refresh after a set is ticked without re-rendering the cockpit.
- Workout keeps the screen awake through `js/workout/keep-awake.js`: the Screen
  Wake Lock is requested only while the WORKOUT TAB is visible and the session
  is running, released on tab switch/finish/discard and by the
  `settings.keepAwake` switch (default on). A denied/unsupported request is a
  silent no-op; GPS keeps its own lock for its own lifecycle.
  `settings.livePR` (default on) silences only the live-PR **banner/haptic**:
  `detectSetPR` still marks the badge and persists `isPR`/`prKind`, so a hidden
  banner never changes history. `tests/keep_awake.test.js` and
  `tests/pr_surfaces.test.js` pin both.
- Week start (ST7): `settings.weekStartDay` (`mon`|`sun`) governs every CALENDAR
  week through ONE rule — `calendarWeekStart(date, weekStartDay)` in `js/dates.js`,
  reached through `weekStartOf`/`weekKeyOf` in `js/analytics/weekly-aggregate.js`.
  The app projects the setting on every `app:storage-loaded`
  (`setCalendarWeekStart`), so boot, import/restore and the Settings change all use
  one model, and choosing Sunday repaints the visible surface immediately.
  **Program weeks are Monday plan indices** (`startOfProgramWeek`, the
  `weekSchedule` move keys) and never move with the preference — "Week 2 of 8"
  cannot depend on a display choice. Calendar-week records are keyed by POSITION
  in the athlete's week, so a weekday NAME must come from the date
  (`weekdayKeyOf`), never from the key. No migration: stored dates are already
  real calendar days, so the setting only changes bucketing and switching back
  restores the Monday view exactly. The weekly-summary notification fires at
  18:00 on the LAST day of the athlete's week.
- Canonical weight storage (ST6): **every weight in `state` is KILOGRAMS**;
  `settings.weightUnit` is a DISPLAY preference. `js/metrics/weight-unit.js`
  owns both boundaries (`toCanonicalWeight` / `canonicalWeightString` going in,
  `fromCanonicalWeight` / `displayWeightString` coming out), and
  `js/workout/units.js` is the cockpit's boundary. The v17→v18 migration
  converts an existing lbs state exactly once (`convertStoredWeights(..., {exact:true})`)
  and stamps `state.unitBasis='kg'`, which makes it idempotent. Changing the
  unit therefore rewrites NOTHING (`setWeightUnit` is display-only: no confirm,
  no recovery copy). Models stay canonical (kg) — `buildBodyweightModel`, the
  engine's `suggestProgression`, `buildSessionRecap` — and VIEWS convert once;
  a view must never call `fromCanonicalWeight` on a value it already converted.
  The engine's `progression.weight`/`suggestedWeight` are the exception: they
  leave as DISPLAY values because the cockpit puts them straight in the weight
  field. `progressionIncrement` and a weight-based `rateGoal` are canonical too.
  A weight input still showing the value it was rendered from is never re-parsed
  (`shouldCommitEnteredWeight`), so an untouched tick or a notes-only edit
  cannot rewrite 100 kg as 100.02 kg.
  Escapes the rule on purpose: plate setups, dumbbell ladders, machine stacks
  and band weights are per-unit UI data; distance stays km and tape stays cm.
  Exports are unambiguous: the training CSV writes `WeightKg`/`BodyWeightKg`
  plus `SetMode`/`HoldSec`/`CarryDist`/`SetType`/`RIR`/`SetNote`/`SetBasis`/`Failed`
  (a hold or carry is exported as itself, never as invented reps), the bodyweight
  CSV writes `Date,WeightKg`, and the importers accept both spellings and convert
  into kilograms. `scripts/weight-unit-browser-check.mjs`
  proves a typed 225 lb persists as 102.06 kg while a stored 90.72 kg reads as
  200 lb.
- Weekly analytics attribution: `state.currentWeek` is a PROGRAM-week counter that only
  advances on an explicit step / confirmed auto-advance — it is NOT the calendar week.
  So "this week" analytics must NOT read `weeks[currentWeek]` directly (that leaked a
  frozen program week's stale training into the current week). `js/analytics/weekly-aggregate.js`
  is the canonical source: it buckets every logged day by its real stamped `.dates[day]`
  into Monday-based CALENDAR weeks (`buildCalendarWeekStrength`, `collectCalendarWeek`,
  `weekStartOf`, `localDayKey`). The Progress strength/running charts (`buildWeekChart`) + detail +
  the At-a-Glance Weekly Volume tile (`model.calendarWeek`) all consume it, so an empty
  current calendar week is a true zero and the week label is the real Mon–Sun range, never
  derived from the activity records. The strength/running **detail week navigator**
  (`js/analytics/week-nav.js`) is also CALENDAR-based (`getCalendarWeekOffset()`, ephemeral
  offset, reset on view entry) — it never reads `state.currentWeek`. `explainWeeklyMetric`
  is a dev-only attribution trace (program week is metadata; the date decides the week).
  SEVERAL stored slots can own ONE calendar date (two programmed days completed
  the same day; a one-off later that day; a tracked run plus an imported one).
  `indexSlotsByDate`'s dedup identity is therefore the strength `sessionId` when
  present and otherwise the PROGRAM DAY — matching on "no sessionId" alone made
  every programmed slot on a date one duplicate family and silently discarded the
  smaller session (17 sets shown for a 33-set day). Same program day under two
  week keys IS a duplicate (copied week / re-activation reusing week numbers) and
  still collapses to one. Downstream,
  `collectCalendarWeek` must MERGE every field, never assign: it merges `lifts`,
  concatenates `runSessions` and re-summarises them through `runDaySummary`
  (adding two summaries would break duration-weighted RPE/HR), merges `gymStats`
  via `mergeGymStats` (durations/calories add, peak HR maxes, average HR is
  duration-weighted, `time` stays storable `M:SS`), and records `sessionCounts`
  so `activityCount` is real. Assigning is the bug that showed a 5km + 10km day
  as 10km. SESSIONS and TRAINING DAYS are different counts once two workouts
  share a date: anything comparing against planned sessions (Progress →
  Consistency) must use `loggedSessionsByDate`, not a set of dates — counting
  dates reported five completed workouts as "4 of 5 planned".
  `tests/analytics_calendar_guard.test.js` keeps the calendar-core modules
  program-week-free. Program adherence, "Week N" labels, deload detection and today's
  planned session stay PROGRAM-week based; CTL/ATL/readiness stay rolling-window. The
  Strength overview's per-lift **estimated-1RM "this week" change + PR indicators** use
  `js/analytics/strength-calendar.js` (`calendarStrengthSummary`, `bestE1rmByLiftForWeek`,
  canonical `estimatedE1rm`) — calendar-week, same-exercise only. Stored keys remain bare
  strings, while `js/exercises/catalog.js` resolves explicit historical aliases to a
  canonical ID/display name at read time; unknown custom names stay exact. The Hybrid Score strength
  pillar stays program-week progression on purpose. Hybrid Score is no longer a
  Progress destination, weekly-review card or onboarding reveal; the computation
  remains for the morning briefing/notifications and for the one-release
  compatibility window before cleanup.
- Weekly progress (`js/analytics/plan-progress.js`): ONE modality-aware answer to
  "did the plan happen?" for Home's week rail, Plans, Pulse and Week in Review.
  `workout/planned-session.js` (`classifyPlannedSession`) is the one planned-day
  classifier, shared with `schedule/week.js` `hasPlan`. A planned lifting day
  needs strength work, a planned run day needs a non-walk run (`isRunWork`), a
  hybrid day needs either required component; a walk is never a run and a run
  never satisfies a lifting-only day (that activity stays real in
  History/Today). `logged` = required work exists; `finished` = explicit
  Finish (or a run-only day's saved run). `evaluateSessionCompletion` returns
  `requiredLogged` beside `anyLogged`; `home/dashboard-model.js` `planDone` uses
  it too, and Home's Today card keeps the planned session startable when only
  off-modality work is logged, naming it ("run already logged today").
  Vocabulary: Home "N of M logged" + "N of M finished", Plans "N of M sessions
  finished this week", Pulse "N of M planned days logged" (elapsed denominator),
  Week in Review "Planned days logged" (fraction and percentage share the
  elapsed denominator). A moved day is evaluated on its target date
  via `scheduledDayForDate`, never its old weekday.
- Progress tab (P1 landed): the hub opens on the **Pulse band**
  (`js/analytics/pulse.js` + `views/view-pulse.js`) — the SELECTED calendar week,
  its current weekly streak, the historical best weekly streak and its run/walk
  split, following the shared week navigator so the
  band and the navigator can never name different weeks. Sessions are counted as
  sessions (a strength + run day is two); a warm-up-only day is rest; an untrained
  current week keeps the streak alive and labels it at risk. Runs and walks never
  merge: `runKm` excludes walks, `walkKm` excludes runs. Adherence is the same
  rule everywhere: completed planned DAYS (whose required modality happened —
  see Weekly progress) against planned days elapsed — total sessions are never
  divided by planned days (Week in Review had produced "8 of 4" for a hybrid
  week). `js/analytics/ranges.js`
  is the one time-window contract (trailing windows end today, so comparisons are
  elapsed-matched by construction; labels are real dates). `views/band-kit.js`
  owns the five required states, the text-alternative table, legend and ranked
  rows for every band. `js/analytics/progress-dashboard.js` composes bands and
  keeps three answers distinct — hidden by the athlete, module off, no data yet —
  and renders a throwing band as an error instead of blanking the tab. Customize
  is the eight registered sections (`pulse, exercises, muscles, body, reviews,
  balance, endurance, fasting`); `PROGRESS_CARD_ALIASES` maps the pre-band ids so
  saved choices survive the rename, nothing is pinned, and the last visible card
  cannot be hidden. **Stylesheets are hand-listed in `scripts/gen-precache.mjs` CORE and
  are not discovered by the module graph** — `tests/precache_manifest.test.js`
  now scans `<link>` as well as `<script src>`, so a new sheet cannot ship
  uncached and render unstyled offline. Design and work order:
  docs/progress-tab-plan.md (product, display, invariants),
  docs/progress-tab-execution.md (contracts, tasks, phases), mockups in
  `docs/mockups/`.
- Progress balances (P2 landed): `js/analytics/balance.js` answers "is the mix
  right?" over the SELECTED range in the app's two-currency language — sRPE when
  the athlete rates effort, training minutes otherwise, with `basis` saying
  which. **Walks are excluded from the split**: on the minutes fallback an
  unrated walk would count like a hard session, so
  `dailyLoadBreakdownTimeline` reports `walkLoad`/`walkMin` and both Balance and
  Home's hybrid card subtract them; the excluded time is still displayed. A
  one-modality window renders an explanation, never a 100 % bar. **The toggle
  contract:** once an athlete has logged anything, EVERY enabled and visible band
  renders, and a band with nothing in the selected range says so in place
  (`No fasts`, `No runs`, `No sets`… ) instead of vanishing — a Customize switch
  must never look broken. `alwaysShow` (Pulse, Reviews) is the only rule for a
  completely empty profile, which keeps the single empty lead plus those two,
  never eight empty cards. The range
  bar (30D/3M/1Y/All) and the All/Strength/Endurance filter are ephemeral module
  state driven by one delegated listener (`data-pg-range` / `data-pg-focus`) —
  never persisted, because a remembered mode silently hides half the dashboard.
- Progress muscles (P3 landed): `js/analytics/muscles.js` answers "is the volume
  where I need it?" — credited sets per muscle over the selected range, bucketed
  `week|month|year`, with each muscle's share and its change against the
  equal-length previous window. **Credits are never re-derived**:
  `muscleCreditsForExercise` owns 1 / 0.5 / 0.25, so a compound set is one set for
  the prime mover and half for a synergist, and per-muscle shares sum to 100
  because the denominator is the sum of all credits. Warm-ups contribute nothing
  and holds/carries count as sets with zero tonnage (set-utils). The view caps the
  legend at six series plus `Other` — colour carries the six GROUP hues, never 19
  individual ones — and every bucket states its total in text. `renderMuscles`
  lives in `views/view-muscles.js`; the grouping chips are ephemeral
  `data-pg-grouping` state alongside the range and focus controls. The band has
  a native one-muscle select (`data-pg-muscle`, 44px): a selected muscle becomes
  the whole chart/headline/legend, with its rank and share of credited sets; All
  muscles restores the six-group + Other stack. The selection is ephemeral and
  resets on hub entry. **PG9:** the band is one chart + legend; the ranked rows
  and the period body map live in the `muscle-load` detail (`#muscleLoadMap`,
  range-labelled above the weekly recovery rows), so the hub never duplicates
  them. No new metric
  ids were needed: `strength.muscle-set-credits`, `strength.per-muscle-volume` and
  `strength.weekly-volume` already classify and inventory these numbers.
- Analytics honesty: every derived running metric label ends `(est.)` (VDOT,
  threshold HR, running economy, endurance score, race projections). Recovery's
  load cards are plain language ("Training stress balance", "Recent load ratio")
  with `TSB`/`ACWR` in the sub-label, and the readiness status is owned once by
  the ring's accessible label, not repeated as a headline. `formatVolume` always
  prints grouped kilograms (`14,650 kg`), never an unexplained `t`. Progress
  Muscles and Muscle load display rounded **weighted sets** and the info
  disclosure explains the 1.0/0.5/0.25 credits. The light body map uses a
  `#bfcad8` base (1.54:1 on surface-2), a solid orange ramp and a `#334155`
  seam; the dark ramp is unchanged. Guards: `theme_contrast`,
  `running_metric_detail`, `muscles_view`, `recovery-metric-browser-check` and
  the light computed-style assertion in `progress-hub-browser-check`.
- Progress exercises (P4 landed): the band keeps the stall list and the ranked
  rows; **PG9** moved its rep-range/effort mix to the Strength detail
  (`#strengthMixSection`, rendered from the same `analytics/intensity-mix.js`
  model for the Progress range). `js/analytics/exercises-summary.js` ranks the
  lifts trained most in the selected range by sessions (best e1RM, change across
  the range, PR flag) and `views/view-exercises.js` renders five rows that link
  into the drilldown via `data-entity` / `data-entity-name`. The PR flag compares
  the range's best against the **all-time** best for the same exercise, so a past
  peak is not this window's record; aliases collapse through `resolveExercise`.
  `js/strength/set-records.js` owns "heaviest working set at or above each rep
  target" (`REP_TARGETS` 1/3/5/8/10/12) with its own tie-breaks, plus the
  hold/carry/bodyweight equivalents — it is attached to the drilldown model as
  `setRecords` and must never be re-derived inside a view. Warm-ups never count.
  The drilldown prints the record definition and takes its unit from the model:
  a view may never hardcode `kg` (an existing guard test enforces this).
- Progress endurance (P5 landed): **every `running.*` metric is run-only.**
  `aggregate` and `evidenceFor` in `analytics/running-detail.js` both filter
  `type === 'walk'`, so a walk is neither counted nor offered as evidence.
  Weekly/4-week/lifetime distance, run count and longest run exclude walks; the
  metric copy says "walks are counted separately" and the labels are "Weekly Run
  Count" / "Total Runs". `js/analytics/endurance.js` builds the band from the same
  canonical `collectRunningHistory` collector, keeps run and walk distance as
  separate series (grouped bars, never stacked), reports walks as their own count
  and distance, and gives a walk no pace. FIT imports classify via
  `isWalkingSport` (`walk|hik` → `type:'walk'`). Any new running metric must keep
  the run-only filter. `splitEnduranceSessions` (`js/state/run-sessions.js`) is the
  one run/walk split used by Home's endurance card, the day recap, the week rail
  and Year in Review, so none of them can merge a walk into run distance or pace.
- Progress body (P6a landed): `js/analytics/body-metrics.js` composes
  `buildBodyweightModel` (weight + change over the selected range) and
  `buildMeasurementModel` (tape sites, body fat) — nothing re-derived, nothing
  estimated. `views/view-body.js` draws the SAME `bodyWeightChartSVG` Home uses,
  only from two points, and claims no change from a single weigh-in. Body fat is
  an entered percentage (`bodyFat.latest.value`, **not `.cm`** — the tape sites use
  `cm`, body fat uses `value`), shown with a point delta and absent rather than
  zero when unmeasured. Progress photos are not implemented: they would live in
  IndexedDB outside `appState`, Android's `allowBackup` is false, and they must
  ship together with a zip export or not at all.
- Progress fasting (P7 landed): `js/analytics/fasting-band.js` reports completed
  fasts in the selected range — average, goal adherence, current streak, longest —
  and `views/view-fasting-band.js` draws them as discrete bars against a goal line
  (fourteen points do not support a trend line). **Copy rule:** elapsed time
  against the athlete's own goal; no autophagy, fat-loss, hormone, metabolic or
  stage claim, and a test greps the rendered output for those words. A range with
  no completed fasts renders nothing, and the Fasting module switch removes the
  band entirely. All eight Progress bands are now built.
- Progress is ONE dashboard (P8a landed): the four legacy domain cards
  (Consistency/Strength/Running/Recovery) and the 12-week strip are retired. The
  hub renders `[data-band]` sections from `progress-dashboard.js` in catalogue
  order, with Pulse first.
- Progress navigation (§16, PG2/PG3/PG7): `js/analytics/progress-sections.js` is
  the ONE registry of top-level sections and their detail switches (label,
  subtitle, module gate, default order/visibility, route id, children). The
  composer, Customize sheet, band headers and
  `tests/progress_registry_guard.test.js` all read it; a destination rendered
  outside it fails the suite. There is **no “More detail” section and no footer
  list**: History is a header icon, “How this page is calculated” is a header
  info disclosure, and the recaps are ONE Reviews row (Week | Month | Year,
  legacy ids `weekly-review`/`monthly-report`/`year-review`). **PG4:** the
  Review screen itself carries those same three periods (Week = weekly story +
  streak + goal progress, Month = Training Report + consistency log, Year = Year
  in Review + the year calendar); the old Overview | Stats tabs are gone and the
  only Week tab follows the shared week navigator. A band with a
  route renders its whole header as a 44px “Details ›” control; the detail shows
  the inherited `Progress · <range>` chip and Back scrolls to the originating
  band (`data-band-origin`). Default customize order is strength-first: Pulse,
  Main exercises, Muscles, Body, Reviews, then Balance/Endurance/Fasting; child
  switches are indented, the reorder column is one fixed x, and module-off rows
  are disabled with “module off”. `reports` aliases to `reviews` in both hidden
  and order preferences, so saved choices keep their positions. The hub browser
  check covers 320/390/412, light/dark, 200% text and a hidden-section case.
  `tests/progress_no_paywall.test.js` is a ratchet: no gating/monetisation terms in
  any Progress source, no cap exported from `ranges.js`, no `.pg-*locked` or blurred
  style. Progress photos still need their own backup story. PG5 (all-lifts index),
  PG6 (Records) and PG9's overview concision are shipped; the readiness home is
  PG10 (next bullet).
- Readiness band (PG10 landed): `js/analytics/readiness.js` is the ONE readiness
  calculation (`buildReadinessSnapshot`), and a source ratchet
  (`tests/readiness_single_owner.test.js`) forbids any other production
  `computeReadiness()` call. Home’s Today row, the Progress **Readiness** band
  and Recovery Overview/Stats all read it, so they cannot disagree; stale
  sleep/HRV/resting-HR signals (older than the scoring model’s two-day window)
  are excluded rather than reused. Readiness is a designated headline metric, so
  it has a band (`readiness-band.js` + `views/view-readiness.js`): compact,
  module-gated on Recovery, **today-scoped** (it names today’s date like Pulse
  names the week and never borrows the 30D/3M range — the detail’s chip reads
  `Progress · Today`), showing the score, confidence, limiting signal and only
  the signals that actually scored. When today’s check-in is missing the band
  offers it; with the Recovery module off the band does not exist. The
  wellness-only chart on Recovery Stats is called **Check-in score trend**, never
  “readiness”, so a second score cannot be mistaken for the headline.
- Progress controls (PG11 landed): the All / Strength / Endurance filter is real —
  the other modality renders through `collapsedBandRow` as one 44px row that still
  states its headline (`collapsedSummary` in `view-progress-hub.js`), and
  `data-action="expand-band"` returns to All (handled by the Progress delegated
  listener, not the app router). Range/focus/grouping re-renders restore focus to
  the chip that was pressed and announce the change from the persistent
  `#analyticsAnnouncer` live region in `index.html` (the hub is re-rendered, so a
  region inside it would not be read). The “Nothing is logged yet” lead is gated
  on the composer’s `hasAnyData`, not on trained dates alone, so a weigh-in-only
  athlete no longer sees it above a filled Body band. Band share rows live in
  `progressShareRows`/`NO_SHARE_BANDS` (`analytics/share-card.js`) with a
  coverage test; `muscleLoadDetail` (honoured nowhere) was removed from the
  registry, and `progressSectionVisible`/`showRunning` are gone.
- Progress period totals (PG13): `js/analytics/range-summary.js` is the one
  selected-range roll-up (sessions split strength/run/walk, working sets, canonical
  tonnage, measured duration + how many sessions have one). The composer attaches
  it as `summary`; the hub renders one four-cell row under the range bar (Sessions ·
  Time · Volume · Sets). It is informational except **Volume**, which opens the
  screen that owns tonnage (`strength-volume`); a period with no data renders no
  row, and a session without a recorded time is named under the row instead of
  counted as zero. `strength-volume` is now a declared (non-toggle) destination of
  the Main exercises band so the registry guard accepts it, and the Volume
  contexts hide the inherited range chip (they own Week | Trends).
- Progress & Analytics 2.0 (0.20.0 review candidate):
  `js/analytics/progress-overview.js` is the pure landing story composer and
  `views/view-progress-overview.js` is its presentation. It composes
  `buildRangeSummary` (current + equal-length previous range),
  `collectStrengthHistory` for the bounded series (daily weekday buckets for 7D
  and short custom windows, 5 equal buckets for 30D, 6 for 3M, calendar months
  for 1Y, bounded months/years for All, max 48 buckets),
  `buildRecordIndex` for featured/supporting estimated-1RM cards with gain
  indicators, favourite-exercise summaries from the canonical
  `buildExerciseDetailModel`, and the Muscles band model for the original
  anatomical Training map. It adds no state mutation, no second e1RM/PR/muscle
  rule and no interpreted recovery score. The hub places the existing four-cell
  `.pg-summary` inside the Momentum hero (exactly once, omitting the selected
  headline metric), then Pinned exercises, Record book and Training map above the
  unchanged `[data-band]` list; the `musclesBody` hide preference suppresses the
  figure but keeps ranked muscles. Overview metric chips (`Volume|Sets|Sessions`)
  and the selected range (`7d|30d|3m|1y|all|custom`) persist additive optional
  `settings.ui.progress.storyMetric` / `settings.ui.progress.range` via
  `js/ui/customize.js` (absent on legacy data, invalid imports repaired, merge
  fills an unset/local choice wins; absent range defaults to 30D). Range presets
  are ordered `7D, 30D, 3M, 1Y, All`, with 7D resolving to today−6..today and
  custom `{id:'custom',startISO,endISO}` validated as inclusive local dates
  capped at today; both compare against the immediately preceding equal window.
  Custom and existing range interactions restore focus and announce changes;
  `[data-action]` scanners must keep their mutation/action intents declared in
  `js/navigation/destinations.js` (`story-metric`, `range`, `map-muscle`,
  `muscle-filter`, `grouping`, `focus`, `custom-range-*`, `pin-exercise`, plus
  `sheet/progress-compare`, `open/close-progress-compare`, `share-exercise-progress`;
  the brief's registry count is checked by `doc_facts`). Band detail headers
  carry explicit `data-band-origin` so origin-aware Back focus remains
  unambiguous when another control shares a context.
  `js/analytics/charts/chart-geometry.js` + `interactive-chart.js` own the
  reusable accessible chart: pointer/touch scrubbing (`touch-action: pan-y`, no
  scroll hijack), keyboard arrows/Home/End/Enter, a compact static inspection
  readout below the plot (never an absolute overlay; selected date/value/PR,
  previous/delta context and action button; expanded order plot → readout →
  hint → data table), split pointer/keyboard hint spans with keyboard-only copy
  hidden under `@media (hover:none) and (pointer:coarse)`, previous-period
  overlay, PR markers, `<details>` data table and a full-screen DOM dialog with
  Escape/focus restore; reduced-motion CSS disables dot transitions. New
  Progress surfaces show signed percentages without redundant direction arrows.
  `js/analytics/anatomy.js` is refined original inline SVG front/back artwork
  (natural silhouette/proportions, shoulder/torso/limb transitions and muscle
  contours, 19 canonical muscle keys, mirrored left-side paths,
  pointer-addressable regions with hover titles and selected state, readable
  inactive muscles on dark surfaces and accent-stroke/glow selected state; SVG
  `role="img"` with the 44px native muscle select/filter chips as the
  keyboard/screen-reader equivalent, plus decorative mode) shared by `js/home/body-heatmap.js`, the overview
  and canvas heat rendering; the earlier vendored SVG-path module is
  removed and `NOTICE.md` retains historical Apache-2.0 attribution.
  `js/analytics/muscles.js` adds direct/assisting credits, contributor exercises,
  exact workout activity ids and aligned 8-week history for the map's
  All/Direct/Assisting filter, 19-option select, direct/assist split, previous
  comparison, contributors and exact workout links (credit weights remain
  descriptive heuristics; no optimal-volume red/green claim).
  `js/analytics/comparability.js` is the shared analytics adapter over
  `setup-id.js`/`exercise-setups.js`/catalogue identity: it exposes setup
  bucket keys and historical labels (including archived/unrecognised setups),
  resolves the active setup context, combines canonical aliases within one
  session before requiring setup uniformity (mixed/malformed entries fail
  closed) and keys comparable strength buckets by `(exercise, setupId,
  calculation cohort)`. `js/strength/pr-index.js` emits PR events/rows per
  canonical lift + setup bucket + convention cohort, skips mixed/malformed
  entries, exposes the complete `allEvents` list in addition to the bounded
  `feed` presentation slice (range/period consumers must use `allEvents`), and
  preserves legacy unstamped event shape. `records-sheet.js` converts canonical
  e1RM values to the display unit (`displayWeightString`), labels all-time/feed
  sections as estimated 1RM, features the latest achievement, collapses the
  method behind `<details>` (explaining setup/convention separation), labels
  lift rows/feed with setup context, separates directly achieved set records
  (owned by exercise analytics `set-records.js`) and retains table/feed/search
  contracts. Exercise analytics (`exercise-detail.js`,
  `views/view-strength-entity.js`) scopes history/trends/PRs/set records to the
  active setup bucket (mixed entries fail closed), is chart-led with the
  `7D/30D/3M/1Y/All` + custom vocabulary, setup-context copy when configured,
  metric switcher, previous-period best line/PR markers, compact chart readout
  whose action opens the selected session, responsive 2×2 summary strip that
  keeps real values such as `102.5kg × 5` unbroken, Performance read, Direct
  set records, Pin to Progress (existing `settings.favouriteExercises` only, no
  new store) and Share chart (`drawExerciseProgressCard`; total volume is
  already display-unit and painted once, set-record weights round through the
  display formatter, subtitle includes range + setup when configured). The
  Main exercises summary scopes to active setup and latest calculation
  convention with setup labels carried into the band and All lifts sheet.
  `js/analytics/period-compare.js` + `compare-sheet.js` own the managed
  `sheet/progress-compare` bottom sheet: equal/unequal window normalisation,
  totals/per-week rates, activation adherence projected from the current
  schedule over the complete activation date span (no silent 370-day cap;
  programs longer than one year are counted fully), comparable strength only
  for the exact canonical exercise + setup bucket + calculation convention with
  ≥2 dated sessions in each period (mixed/malformed entries excluded and
  counted; archived/unrecognised setup labels retained; zero denominators never
  claimed), muscle share deltas, PRs from `allEvents` and method notes.
  `js/state/activation-identity.js` exports `effectiveWeekActivationId` /
  `slotActivationId`: stored activation ids win; legacy unstamped weeks belong
  to the active activation when their program matches (otherwise the
  historical `current` bucket). The activation list, slot filtering
  (`indexSlotsByDate` dedup now keeps legacy and another stamped activation's
  overlapping same-date sessions distinct while still collapsing legacy copies),
  adherence logged-date set and PR event attribution all use this one rule; an
  activation window counts only its own slots and PR events, and an empty
  stamped scaffold preserves its date window without manufacturing a logged
  strength session. Adherence always states it projects the current schedule
  over the activation dates and never reconstructs a historical schedule;
  `view-year-heatmap.js` adds the annual strip, active-weeks/longest-streak facts
  and quarter tabs while retaining all 12 monthly grids and day buttons;
  `js/ui/photo-viewer.js` adds Side-by-side / Split comparison with a 44px
  reveal range; Progress/Exercise share canvases reuse existing `CARD_*` colour
  constants. All new visual rules are token-only in `css/brand-consistency.css`
  and `css/progress.css` (no new theme literals). Design, requirements ledger,
  calculation matrix, evidence review, before/after gallery and acceptance
  matrix: `docs/design/progress-analytics-2/README.md`.
- Exercise drilldown (PG13): the chart has a **metric switcher** (`e1RM · Top
  load · Volume · Reps`, or `Time`/`Weight` for holds and `Distance`/`Weight` for
  carries) that only selects a field the model already holds — no second
  calculation. Top load is the heaviest working set (`maxWeight`), not the
  best-e1RM set's weight. The Main exercises row renders a decorative weekly
  sparkline **anchored to the lift's all-time best**, never its own min/max (a
  self-scaled line made +1% look like +50%); it carries `data-peak`, is
  `aria-hidden`, and the row's delta/meta stay the text evidence. Set records now
  carry `activityId`, so a record row opens the exact workout that set it.
  The Body band adds **Body fat trend** (Measures with `entity="bodyFat"`) when an
  entered reading exists.
- Comparison and consistency (PG14): Endurance and Muscles draw the equal-length
  previous period. Endurance puts a muted grey bar beside each current pair;
  Muscles puts a dashed **total** reference line behind the stack (a 19-muscle
  ghost stack would invent detail). Both `previousBuckets` are aligned by position
  from the end and named in the accessible label, and the current/previous windows
  share the same bucketing. Review → Month adds a **12-week sessions** bar chart
  above the Consistency Log; it counts sessions per calendar week — never “of N
  planned” against a historical week — and the exact table stays the source of
  truth. `consistencyChartHTML` is the pure builder.
- Recovery & Load screen (PG16): `js/analytics/views/view-recovery.js` is a
  presenter over three existing owners — `buildReadinessSnapshot`,
  `computeRecoveryAnalytics`, `computeLoadAnalytics` — and uses the `rec-*`
  components in `css/recovery.css` (semantic tokens, no inline colours). The
  Overview hero is the same readiness score Home shows; Stats reuses the snapshot
  instead of recomputing. A tone class carries BOTH the ink and the border
  (`--success-text`/`--warning-text`/`--danger-text`), never a status hue as text
  on its own tint. The wellness check-in's selected rating is `aria-pressed`
  markup (the save handler reads it; the old code parsed an inline colour), the
  sleep field is a real labelled input, and every control is 44px. The shared
  `screenTabBar` tabs now have `min-height: var(--touch-target)` for every screen
  that uses them. Wellness observation ownership lives in
  `js/metrics/wellness.js`: unanswered fields are omitted (not written as zero),
  an explicit 0 h sleep carries `sleepObserved: true`, and at least one real
  observation is required before a record is written. Sleep is validated 0–12 h
  in the form (older/imported readings up to 24 h remain readable). Readers use
  `wellnessValuePresent`, so a marked 0 is a real reading while a legacy
  unmarked `sleep: 0` (the old unanswered encoding) stays missing; mood and
  soreness 0 are outside the 1–5 scale and stay missing. Parsing is strict
  before numeric conversion: null, blank strings, booleans, arrays, objects and
  malformed/exponent/hex strings never become observations. Canonical decimal
  strings such as `"7.5"` and integer rating strings such as `"4"`/`"4.0"` are
  preserved; the rating renderer normalises them so editing another field does
  not drop an imported rating. Older records are left byte-for-byte as stored.
  Import/merge and export round-trip preserve the marker. A failed write restores
  the prior record and keeps the form draft with a truthful error.
- Progress photos (P6b landed): metadata in `appState.progressPhotos` (schema
  **v16**), JPEG bytes in the IndexedDB `photos` store (**DB v3**) — never base64 in
  state. `js/photos/library.js` owns add/replace/delete/export/import; the id IS the
  date (`photo:<YYYY-MM-DD>`), so one photo per day, replacement cannot orphan a
  blob and re-import is idempotent. `js/photos/capture.js` downscales before storage
  (longest edge 1200, JPEG q 0.82; `fitWithin` is pure and canvas-free to test).
  Export is a **hand-written store-only zip** (`js/portability/zip.js`, no
  dependency — JPEGs are already compressed); the writer and reader are one module
  and an archive without a manifest is refused rather than half-imported. The
  manifest lists only blobs that are actually in the archive, so a record whose
  bytes went missing is never promised to a restore. Deleting a
  photo deletes its blob and asks first (no Undo). This matters because Android sets
  `allowBackup="false"`: the zip is the only backup path for photo bytes.
- Progress is complete (P8b): **customization** has per-band detail switches
  (`PROGRESS_SUB_CARDS`: `bodyPhotos` = privacy, `musclesBody` = preference), which
  are sub-cards — never in the render order, never counted by the one-band minimum
  — and **keyboard reorder** (up/down buttons in the sheet, 44 px) rather than a
  drag-only gesture. **Share** (`js/analytics/share-card.js`) draws ONE canvas
  summary from the same band models the screen renders, via the existing
  `shareImageCanvas`; it deliberately does not re-implement each chart for an image.
  The roadmap session log records the whole program.
- The hub's range also carries into a Progress-origin exercise drilldown
  (`30d→4w`, `3m→12w`, `1y→1y`, `all→all`, `exerciseRangeForProgress`), so a
  one-year question opens on a year; a leaf opened from another screen keeps
  its own remembered range.
- Progress has ONE time control (the range bar). `hub` is **not** in
  `WEEK_SCOPED_CONTEXTS`: the shared week navigator is hidden on Progress because
  the surface is range-driven (30D/3M/1Y/All), and showing a week stepper beside it
  was a second, contradictory answer to "which period am I looking at" — one that
  only ever governed Pulse. Pulse is therefore always the CURRENT calendar week
  (`weekStartISO` is no longer passed from the hub); the week navigator remains on
  the screens that really are one calendar week (Strength/Running/Volume/Review
  Week). The hub browser check asserts the navigator is ABSENT there and that
  switching the range changes what the Endurance band reports.
- H6a best efforts: `js/analytics/best-efforts.js` + `views/view-best-efforts.js`
  read ONLY the splits a run already carries (`collectRunningHistory` records
  now include them by reference). Runs only — walks never produce an effort.
  A live GPS split's `dist` is km; a FIT lap's is metres, so the model scales by
  `run.source` (`fit`/`fit-import` → 1000). Efforts are contiguous and
  lap-aligned, interpolating the final partial lap; a distance appears only when
  a run covered it. Race estimates use Riegel from the shortest measured effort
  of at least 3 km, are ALWAYS labelled `(est.)`, and name their basis; with no
  such effort the block is hidden. Home is the running Overview; R2/R3/R7/R9
  remain deferred until running resumes.
- H5 block review: `js/analytics/block-review.js` + `views/view-block-review.js`
  render **Review → Month → Block Review** over the last four COMPLETED calendar
  weeks (ending the Sunday before the current week), compared with the four
  before: sessions, tonnage, per-lift best e1RM and all-time PRs, plus the
  engine's progress checks (`buildStallList`, never a re-derived stall rule).
  Status is descriptive (`insufficient | on_track | mixed | stalled`). Slice 2
  adds ONE plan-changing action, gated on `stalled` (two or more engine checks):
  **Deload week N** targets the NEXT program week (never the week in progress),
  halves its sets via `markWeekDeload`, snapshots the plan with
  `captureProgramDraft`, and shows the shared Undo bar (`showUndo`). It is
  offered ONLY for a program in `state.customPrograms` — a shared catalogue plan
  gets “Customize to deload” and opens Plans. The repaint after the write is
  `renderBlockReview` only: a full `renderAnalytics()` re-enters Review on the
  Week tab and would hide the Month review. The window is calendar-based, never
  `state.currentWeek`.
- Progress, second-audit facts: the hub's delegated handler dispatches through
  `progressControlTarget(el)` in `js/analytics.js` — **Share, Export photos and
  Delete photo are checked BEFORE the range/focus/grouping controls**, because those
  buttons carry no `data-pg-*` attribute and a control-first lookup silently disabled
  all three (that also cut the only backup path for photo bytes). `gymTimeIsSession`
  (weekly-aggregate) decides whether a saved gym duration is a session on its own: it
  is for an imported FIT gym file (no sets at all) and is NOT for a day whose only
  sets are warm-ups. The composer exposes `renderableCount` beside `visibleCount`, so
  the hub distinguishes "all cards hidden" from "nothing for this range". Capped
  charts (104 weeks / 60 months) keep the NEWEST buckets. Balance's "was this
  modality trained?" comes from the slot index, never from the split currency.
  Exercises take their unit from `state.settings.weightUnit` via the composer.
- Text size and haptics (ST8): `settings.textSize` is `default|large|xlarge`;
  `js/ui/text-size.js` publishes `html[data-text-size]` and the CSS scales the
  ROOT font (112.5% / 125%), so rem surfaces grow together. It is applied at
  boot and through `_applySettingControl`, which ALSO writes through
  `settingsStore().set` (a display-only case that forgets the store does not
  persist). `settings.haptics` (default true) gates the four set/PR haptic
  calls in workout.js with `haptics !== false`; it never touches logging, timers
  or PR detection. Sounds stay with the rest timers; demo size is not built.
- Backdated strength (G3): History's **Log past** opens a date prompt
  (`datePromptModal`), validates with `workout/backdated-session.js`
  (no future date, real date, not before 2000) and checks `dayOccupancy`. It
  then dispatches `app:backdate-session`; `startBackdatedSession` (app.js) creates
  a one-off via `createOneOffStrengthSession({ now: backdatedNoon(date) })` and
  opens the cockpit. The active program/week/activation are NEVER written, and a
  day with training offers **Keep both / Cancel** (replace is not offered for
  programmed/finished history). The one-off is labelled "Logged session".
- Backup trust (ST9): `state.lastBackupAt` is ROOT METADATA (ISO timestamp),
  not a setting and not in `NON_SETTINGS_STATE_KEYS`. `exportData()` writes it
  only after `saveTextExport` reports `saved` or `started` — a cancelled/failed
  export must not refresh it. `js/portability/backup-status.js`
  (`describeLastBackup`) owns the wording: Today / Yesterday / N days ago, a
  stale warning at `BACKUP_STALE_DAYS` (7), and "Never" when absent. Settings →
  Data shows it under Export. Automatic backup keeps its own status/time and
  photos remain device-local.
- Backup import (Section 0): an import is previewed, then MERGED or REPLACED.
  `js/state/import-merge.js` is the pure contract — `mergeStates`,
  `describeImport`, `withImportDrops`, `importPreviewLines`, `importResultLines`,
  `buildImportErrorLog` — with five rules, in order: (1) logged training is never
  lost, so an existing lift holding completed working sets is never replaced by a
  smaller copy and a `0`-set row is replaced only by one with real work; (2) a
  DATE is an identity, so an imported weigh-in, measurement, wellness entry or
  photo for an existing date is skipped exactly like the CSV importers; (3) an ID
  is an identity, newest `updatedAt`/`updatedTs` wins and **no timestamp means the
  current copy wins**, so a merge is never a route for an older file to overwrite
  today's data; (4) a DEFAULT is not a choice — `settings.*` fills only where the
  current value is empty/null/absent, so a fresh device adopts the file's real
  settings while an athlete's chosen value always wins; (5) ACTIVATIONS DO NOT
  MIX — a numeric week stamped with another `activationId` is filed as
  `arch:merge:<tag>:<key>` (deterministic, so re-import is idempotent) and never
  takes the active slot. The active program week, program and activation are
  never moved by a merge; Health Connect is a device grant and is kept as-is.
  `js/settings/import-sheet.js` is the one import UI: preview facts (file name and
  size, logged days, sets, exercises, runs, weeks, date range, export date, schema
  and app version) → Merge / Replace (Replace needs the typed word `REPLACE`) →
  a locked busy state → an outcome with added/updated/skipped/failed, a
  downloadable CSV error log (only when records were dropped) and the
  downloadable pre-import snapshot. A photo line states that a JSON backup
  carries photo DATES and notes, never the image bytes. The sheet bypasses the
  UI only for "Restore previous import backup". Settings → Data also has
  **Download previous import backup** (`downloadImportBackup`,
  `data-action="download-import-backup"`), which wraps the rolling
  `…_state_backup` key into the current envelope.
  Validation has TWO jobs, deliberately separate. It REFUSES only what cannot be
  a backup or must never be adopted: a non-object, a reserved (`__proto__`,
  `constructor`, `prototype`) key at any nesting depth, no `currentWeek`, no
  `weeks` map, a newer schema or export-envelope version, an oversized file.
  Everything else is REPAIRED record by record and reported
  (`repairImportedState`): a week that is not an object, a day that is not a lift
  map, a lift whose sets are not a list, a set that is not an object, a
  `runSessions` day that is not a list, a notes/gymStats/liftMeta map written as
  a string, a program with no days, a routine/folder/program collection written
  as an object, an undated weigh-in or measurement, `settings` as an array.
  Legacy Sex (`other`, `prefer_not_to_say`) or missing/invalid `settings.sex`
  is normalized to unresolved `null` by import sanitization and migration v19;
  it does not refuse the backup, and the mandatory prompt resolves it before
  the app is usable. Merge preserves a valid local Sex or fills an unresolved
  local profile from a valid imported choice, and never imports a legacy or
  invalid value. Each
  drop is counted as `failed`, listed in the error log, and the rest of the file
  imports — an athlete's only backup must not be refused because one row
  predates today's writer. An EMPTY `weeks` map is a valid state (a fresh
  device's export) and no longer refused as unrecognised. Route sanitization is
  also repairable: malformed route records/points are omitted with bounded
  issue details, and their weighted count appears in the preview, result and
  downloadable error log. A future export-envelope version is refused before
  the import sheet opens, with an update message.
  The picker is deliberately WIDE: `accept=".ohb,.json,
  application/vnd.openhybrid.backup,application/json,application/octet-stream,
  text/plain"` in `js/settings/render.js`, `index.html` and Android
  `FileChooserTypes.kt`, because OEM document providers report a real backup as
  octet-stream or text/plain and offering only one MIME type greyed it out — the
  file a user cannot afford to be unable to open. The parser/detector decides
  what a file is, never the MIME type.
  `MAX_IMPORT_BYTES` is 60 MB for the whole-string legacy JSON path; larger
  legacy v2–v4 JSON files use the bounded streaming scanner instead of a
  whole-file refusal (see the M1 archive/streaming contract below). The envelope carries `schemaVersion` beside its own `version`;
  `parseImport` accepts the v2 routes map, v3/v4 route records and a legacy raw
  appState (a `currentWeek` of `0` included — presence, not truthiness). Replace
  clears the GPS route DB before restoring the file's routes; merge only adds.
  Tests: `import_merge`, `import_roundtrip` (export → import → re-export stays
  identical), `import_sample_fixture`, the extended `import_validate` /
  `route_portability`, and `scripts/backup-import-browser-check.mjs` (real file
  input, merge/no-op/replace/cancel/corrupt, 44px, 320px light). The device test
  file is `tests/fixtures/openhybrid-sample-backup.json`.
- **Split-storage fail-closed and generation safety (M1 reconciliation, `0.22.0`):**
  - A compact root with any split marker field is a split envelope; invalid
    marker/token/count fields (counts must be non-negative integers for
    `archivedWeeks`/`recordings`) are rejected in protected recovery rather than
    treated as legacy state, and empty stored values are not a new account.
  - Slice reads ignore corrupt archived rows (non-record) / recording rows; the
    required marker count then mismatches and boot fails closed with root bytes
    untouched. Writes reject invalid slice payloads before opening a transaction.
  - `state.js` tracks the committed split-root signature (token + count marker).
    Before any split save (live or archived) and after async slice flushes, a
    changed root token/count causes a refused stale write, explicit "another tab —
    reload" error, no slice/root mutation and reload adoption. Cleanup keeps the
    current root token and rolling-backup token.
  - Concurrent two-tab legacy boot serializes `_finalizeSplitStorageOnBoot`
    through `navigator.locks` (`openhybrid-split-storage`). Under the lock
    `splitBootRootAction` compares the committed token (not only the late raw
    snapshot): a tab whose early legacy read predates another tab's commit
    adopts the valid newer split root instead of migrating a second time, a
    loaded split generation that was replaced adopts the newer root, and a
    loaded split root that was replaced/reset fails closed to reload recovery.
    Orphan-token cleanup awaits inside the lock and preserves the current
    root/rolling-backup tokens; import/rollback cleanup uses the same lock.
    Without Web Locks the conservative fallback skips destructive cross-token
    sweeps (complete verified tokens are never deleted by a concurrent tab; a
    failed migration deletes only its own unreferenced token; stale tabs still
    refuse conflicting saves) and leaves orphan rows for a future lock-capable
    boot. Regression coverage: `tests/split_storage.test.js`
    (`splitBootRootAction`) and `scripts/m1-split-storage-browser-check.mjs`
    (concurrent boot, committed-token adoption, content-level reload + OHB
    restore, backup retention, lock-less fallback, interrupted writes, stale
    tabs, missing/corrupt slices).
  - Rollback covers real IndexedDB transaction aborts and compact-root write
    failures after slice writes (reverse slice transaction, committed live state,
    committed slice rows, staging cleanup). Restore staging quota failure shows
    "Device storage is full — the backup could not be staged"; no staged/live
    writes survive cancellation, reload during preview, or failed commit.
  - `downloadImportBackup`/`restoreImportBackup` refuse malformed split snapshots
    instead of importing a partial live-only state.
- **OHB v1 streaming archive (M1.1, `0.22.0`):** manual and automatic backups
  write one portable `.ohb` file via `js/portability/backup-archive.js` —
  24-byte magic, bounded JSON sections (one `state`, chunked `routes` ≤100,
  chunked `activityStreams` ≤32 streams / ~2 MB batches), manifest with
  per-section offset/length/encoding/CRC32/content-CRC32/count + coverage, and a
  48-byte footer. Sections may be `gzip` when CompressionStream/
  DecompressionStream exist else `identity`; reader enforces `ARCHIVE_LIMITS`
  (size, section, expansion, count) before use. Export streams section by
  section through the browser download sink or Android chunked
  `saveFileChunked*`/automatic-backup temp-file bridge (`FileExportBridge.kt`,
  `AutoBackupBridge.kt`); never build one giant base64/JSON string. Restore
  validates header/footer/manifest, stages sanitized streams in
  `HybridTrainingDB.backupStaging` (DB v5), previews and commits through the
  existing Merge/Replace route/stream/state contracts; cancel/corrupt/abort
  clears staging with zero live writes; rolling pre-import snapshot/download is
  preserved. Legacy v2–v4 JSON remains supported: small files use the existing
  importer, >60 MB files use `js/portability/legacy-backup-stream.js` to yield
  routes/streams one element at a time and stage sanitized streams. UI Data
  copy names OHB archives and `OHB or JSON` import, never the old JSON-only claim.
- **Split slice storage (M1.2, `0.22.0`):** archived weeks (`arch:*`) and
  `activityRecordings` persist in `HybridStateSlicesDB` v1 under a
  `storageSliceToken` (`js/state/split-storage.js`) while the compact localStorage
  snapshot keeps live numeric weeks, root settings/state and marker/counts
  (`storageSplitVersion:1`, `storageSliceToken`, `storageSliceCounts`). Legacy
  full localStorage migrates by writing all token slices in one verified
  transaction before replacing the compact snapshot; crash before compact write
  keeps legacy bytes intact and next boot cleans the orphan token/retries;
  survives older cached clients that add root archive/recording extras (merged
  into the token before counts update); reset/import/replace/merge mint or clear
  tokens; dirty archive/recording keys update incrementally by generation.
  `appState` stays the synchronous canonical view; Android's mirror still
  receives full-state JSON so recovery re-splits complete history.
- **Immediate failed-write rollback (M1.3, `0.22.0`):** the state owner keeps
  the last committed compact snapshot/slice generation. A failed localStorage/
  slice write synchronously restores the previous live `appState` object (never
  leaving visible completion/PR/rest/History state ahead of stored truth),
  suppresses success toasts, dispatches `app:state-save-failed` for central DOM/
  timer/side-effect reconciliation and keeps explicit drafts (finish review,
  edited workout, effort picker) open for retry with storage-full actionable
  copy. Mutations serialize against committed snapshots so a late rollback
  cannot overwrite a newer valid change.
- **First-week load baseline evidence gate (M1.4, `0.22.0`):**
  `buildLoadBaselineEvidence`/`LOAD_BASELINE_RULES` in
  `js/metrics/training-load.js` own dated baseline status: `no-history`,
  `first-session` (≤1 loaded day), `early-weeks` (<28 observed days or <8 loaded
  days), `sparse-history`, `returning` (gap ≥21 days) and `established` (≥28
  observed + ≥8 loaded days, no return gap). Imported/archived history counts
  by real date; missing RPE/duration contributes no load evidence. Until
  established, readiness excludes the load/ATL-CTL component and shows calm
  `Building your baseline` copy (no numeric score/false warning), and risk
  suppresses load-derived signals; ACWR spike weight is 3 so spike alone is
  `watch` and corroborating signals (e.g. deep fatigue) escalate to `high`,
  preserving established profile C and D/E/G behaviour. This is an evidence
  gate, not a diagnosis; copy avoids medical overclaims.

- **M2 UX/import/History contracts (`0.21.1`):**
  - **Program target sheet** (`js/program_builder.js`, `css/programs.css`):
    the sheet is a bounded flex column (viewport minus safe-area padding) with a
    fixed header/44px close and fixed action footer; only
    `.program-editor__target-body` scrolls (reopening resets body scroll). The
    field grid auto-fits (`minmax(min(8.5rem,100%),1fr)`), stacking
    single-column at 320/390 × 200% with unclipped placeholders; title, close
    and actions stay in the viewport frame.
  - **Active-session sticky band** (`js/workout.js`, `css/styles.css`,
    `css/brand-consistency.css`): the sticky band is opaque `background-color:
    var(--bg)` with a 1px divider border and no backdrop blur;
    `syncCockpitStickyMetrics()` measures its real height via ResizeObserver
    and publishes `--cockpit-sticky-offset` for card/row scroll margins (rows
    also honour `--rest-dock-clearance`). `_revealWorkoutTargetAfterRest` snaps
    the card header cleanly above the band when minimal rest-dock clearance
    would leave it partially clipped, while keeping the target row clear.
  - **Session comparison basis** (`js/workout/session-comparison.js`,
    `js/session-recap.js`): comparisons carry `currentSets`, `previousSets`,
    `setsMatch`, `partialSide` (`current`/`previous`/`null`), `basis` and
    `volumePctSuppressed`. `volumePct` is only present when completed set counts
    match; partial comparisons still show exact volume/set deltas plus
    `Partial session · X of Y sets logged` (or previous-partial wording) and
    use neutral tone. Matched-set comparisons retain percentage/up-down copy.
  - **Program JSON preview/duplicates** (`js/programs/program-json.js`,
    `js/app.js`): `inspectPlanFile` returns the normalized plan plus
    `{ adjustments: [{ path, original, used, reason }], adjustmentCount,
    adjustmentsTruncated }` for every clamp/drop/coercion/unsupported field;
    clean v1 exports report zero adjustments; `parsePlanFile` keeps returning
    the plan for compatibility. `planFingerprint`/`findDuplicatePrograms`
    compare normalized plan content ignoring ids; the import preview modal shows
    the summary, duplicate warning and adjustment lines, with explicit
    `Import another copy` vs `Cancel`. Nothing is written before confirmation;
    state is saved storage-first with rollback on failure.
  - **History pagination** (`js/activities.js`): the list renders
    `HISTORY_PAGE_SIZE = 60` rows with a `Show N more` control, `Showing X of Y
    activities` count, scroll/focus preservation and first-new-row focus on the
    final page. Filters/search/calendar/day sheet operate on the complete
    activity rows; changing filter/search/view/date resets to the first page.
  - **Share Studio defaults** (docs/design/share-studio.md): owner-confirmed
    shipped defaults are Summary, Portrait (1080×1350), Dark, all content on,
    All exercises; docs/spec matched without changing runtime defaults or
    stored preferences (`js/share/studio-prefs.js` remains the owner).
  - **Host CSP observation** (docs/design/m2-ux-fixes/HOST_CSP_OBSERVATION.md):
    Cloudflare edge-injected beacon.min.js blocked by strict CSP was a host
    configuration observation (the owner has since disabled automatic Web
    Analytics injection and production `/` and `/demo` verified no beacon
    reference); never relax `script-src`, add telemetry or modify the
    allowlist to silence it.
- **M3 Workout Logging and Portability contracts (`0.23.0`, additive; no schema migration beyond v21):**
  - **Loading conventions and frozen snapshots (WLC-02/09; corrected in consolidated 0.41.0):**
    `js/workout/convention-summary.js` owns coherent convention view/labels/
    plain-language explanations and draft normalization;
    `exerciseLoadModelForState` merges catalogue metadata, saved
    `settings.exercisePrefs[key].loadModel` and the active setup's optional
    `loadModel` override. Metadata-only imported entries are classified by
    `js/exercises/load-classification.js` using reviewed equipment and name
    conventions separating implements moved, weight-entry convention, rep-entry
    convention, sides performed, independent-side completion, external-load
    eligibility and PR/e1RM policy; explicit reviewed overrides resolve known
    one-arm movements (e.g. Dumbbell One Arm Lunge = one combined dumbbell ×
    per-side reps × 2 sides); a legitimate weighted repetition entry ALWAYS
    calculates non-zero work with its conservative default. `requiresConfirmation`
    is only a prompt to review an ambiguous convention (custom/unknown or
    ambiguous `other` equipment), never a zero-volume switch. Band-only entries
    default to `loadMode: 'banded'` (band work tracked separately, no fabricated
    external tonnage); assistance, body mass, holds and carries never fabricate
    tonnage. Custom/unknown exercises use a conservative one-implement combined
    editable fallback. Explicit user/setup/per-set overrides win for new stamps.
    Completion calls `stampCompletedSet` (all newly completed rows, including
    bilateral and partial independent-side sets) to write `calcVersion: 2` +
    `calc`; stamped rows are never restamped by later preference/catalogue/setup
    changes. `conventionModelView`/`coherentConventionDraft` keep bilateral
    `repEntry: 'standard'` and derive valid snapshots for
    external/bodyweight/added/assisted/banded classes.
  - **One volume contract (consolidated 0.41.0):**
    `js/workout/volume-accounting.js` is the single working-volume policy for
    active workout header, exercise/set totals, finish review, recap, History,
    Home, Progress, weekly/monthly/year reports, exercise statistics, Share
    Studio, exports and coaching/load calculations. Canonical kilograms keep
    internal precision; presentation converts/rounds. Completed bilateral and
    fully completed independent-side sets count one working set and their work
    once. Partial independent-side work (one side complete) is preserved in
    `partialVolumeKg`/`partialTonnage`, visible as partial work, but is NOT a
    working set and never inflates working volume or set counts — matching the
    approved Advanced Programming accounting contract. Warm-ups are excluded
    from working volume (optional raw warm-up work stays separate). Legacy rows
    without a version-2 snapshot retain their exact historical basis/per-side
    formula. Failed/legacy edge calculations never add fabricated bodyweight,
    assistance, band, time or distance tonnage.
  - **Cross-implementation parity (consolidated 0.41.0):**
    `tests/release_041_accounting_parity.test.js` pins equivalent production
    `calculateSet`/`volume-accounting` and M1 `set-accounting` outputs across
    convention families, independent sides/partials, overrides, frozen
    snapshots, structured segments and legacy rows. Intentional legacy/warm-up/
    structured PR eligibility differences are documented in
    `docs/release-0.41.0/ACCOUNTING-PARITY.md`.
  - **Historical volume recovery (consolidated 0.41.0 corrective pass, backup v3):**
    `js/workout/volume-recovery.js` detects only completed historical snapshots
    with the exact old bug signature (`calcVersion: 2`, valid v2 snapshot,
    external-load weighted repetition, `implementsMovedPerRep: 0`, combined/
    standard fallback, not warm-up). `previewVolumeRecovery` is read-only and
    reports old/new totals per workout; known-safe catalogue/user/setup
    conventions resolve automatically, ambiguous/unknown rows require an
    explicit `volume-recovery-convention` choice and fail closed until every
    ambiguity is confirmed. Recovery preserves logged weights, reps, dates,
    names, notes, PR flags and frozen e1RM/PR policy; only the affected frozen
    snapshot fields are repaired. In-progress sessions/drafts, invalid snapshots
    and unaffected rows are skipped. Backup v3 binds dataset/profile/setup
    identity, week occurrence/date, lift ordinal/set count, lift/ordering,
    stable set identity or full-row deterministic fingerprints, explicit
    `entryCount`/per-entry `order` and a deterministic integrity digest over the
    complete ordered payload/metadata; removed/inserted/duplicated/reordered/
    modified entries and legacy v1/v2 formats are rejected explicitly while
    existing backup bytes are preserved (the unkeyed digest detects accidental
    corruption/consistency, not a deliberate attacker who recomputes it).
    Rollback reconstructs each original row without mutating state, verifies
    presence flags/version/known historical defect signature plus
    before/before-content fingerprints, and only commits after every entry
    passes. `js/workout/volume-recovery-transaction.js` provides the durable
    journal/staged-committed-backup transaction: previous backup is preserved
    until the workout state commit resolves; reload reconciles aborted,
    committed and mixed split-storage states from authoritative persisted
    state/content generation (reading split archived slices; failing closed if
    unavailable and never deciding from stale in-memory state alone);
    storage/quota/remove/restore failures are explicit; tab ownership/lease and
    exact raw checks prevent stale tabs overwriting newer journals/backups. Preview planning exposes a
    `planFingerprint`; apply rejects stale previews after workout/settings
    changes and revalidates every row before mutation. Both apply and rollback
    are all-or-nothing and idempotent; edit/deletion/replacement/reordering/
    setup/convention/snapshot conflicts leave the exact state unchanged and are
    reported without partial writes. Full design and limits:
    `docs/release-0.41.0/RECOVERY-INTEGRITY.md`. No automatic migration runs
    against owner data.
  - **Independent L/R sides (WLC-03/05/11):**
    `js/workout/independent-sides.js` gates expansion to paired
    unilateral/alternating exercises and provides pure seeding/evidence/side
    helpers. `setSetSideLogging` seeds both sides without inventing completion,
    clears/restamps the frozen snapshot transactionally and refuses collapsing
    back while side values/completion exist. `templates.js` renders the compact
    paired row by default and the expanded independent row with 44px L/R
    weight/value, side effort picker (`setSetEffort(..., {side})`,
    `toggleSetFailure(..., {side})`), independent completion checks, hidden
    swipe-delete action and convention-aware aria labels; partial rows are
    marked and never display a misleading `total reps` hint. Only completed
    sides add volume/reps/effort; a one-sided set is partial/non-working for
    automatic progression and PR/record logic while recap/History/Share keep
    completed side work (`setSummary` shows only completed sides, recap carries
    any partial-side rows and snapshots, Share formats only completed sides).
  - **Set options and rest precedence (WLC-06/08):**
    `set-sheet.js` groups type/value/load/convention/side/rest/effort/note/
    tempo/duplicate/insert-above/insert-below/custom-rest/plate/remove controls,
    hides irrelevant controls (plate calculator only weighted barbell; L/R only
    capable exercises), exposes tempo state and states the resolved effective
    rest + source while the control remains the remembered per-exercise override
    (`per-set restSec > warm-up > AMRAP > plan rest > exercise override > tier`).
    `duplicateSetRow`/`insertSetRow` use `saveSetChange` storage-first rollback;
    duplicates keep entered load/reps/type/note/tempo but clear completion,
    PR/effort/failure, setup stamp, calc snapshot and side completion. Tempo is
    validated as `d-d-d` and cleared when blank. Rapid note/tempo/rest/effort
    edits never interrupt an active rest timer.
  - **Historical corrections (WLC-12):** `edit-saved.js` keeps the draft/cancel
    zero-write contract and adds weight/reps/time/distance/RIR/RPE/set type/side
    inputs plus per-exercise convention and setup-attribution corrections.
    `previewSavedWorkoutCorrection` runs `commitSavedWorkoutDraft` +
    `applySavedWorkoutCorrections` + record restamp on a detached copy and
    reports before/after volume/sets/exercises/PRs, material and
    convention/comparability flags. Side changes are diffed from normalized
    detached before/after side snapshots, so opening an unchanged independent-
    side workout never claims a side/comparability change; partial-only sets are
    excluded from the expected working-set count and side comparability changes
    are material. `applySavedWorkoutCorrections` seals only affected performed
    rows (preserving legacy provenance fields) or clears/sets `setupId`. Failed
    saves retain the draft and rely on the M1 rollback/reconcile owner; cancel is
    byte-identical.
  - **CSV v2 exchange (WLC-13):** `csv-export.js` keeps all legacy columns in
    place and appends `LoadMode, LoadClass, ImplementsPerRep, WeightEntry,
    RepEntry, Laterality, SideStructure, SideLogging, SideUnit, AssistKg, Band,
    Tempo, SetupId, CalcVersion, CalcSnapshot, SetLoadModel, TargetRirMin/Max,
    Left*/Right*` fields before run columns; formula guard/CRLF/order preserved.
    `import-workout-csv.js` keeps legacy clean-room mappings, accepts compact
    L/R columns and legacy linked `side` rows, restores `SetNote` into set
    notes, applies convention/calc fields, stamps convention-bearing sets, exposes
    `previewWorkoutCsvImport` mapped fields/duplicates/units/skipped, and
    `settings.js` previews those counts plus explicit disclosure that CSV is a
    strength-history exchange (not a backup of settings/programs/routines/routes/
    photos/setup definitions or HR/calorie/bodyweight columns), then rolls back
    added archive keys/custom exercises/body logs if persistence fails; cancel
    writes nothing. CSV is not a backup.
  - **Plan JSON v2 and Routine JSON v1:** `program-json.js` bumps
    `PLAN_FILE_VERSION` to 2, preserves legacy v1 import, refuses newer versions,
    adds optional `notes`, structured prescription fields (`mode`, `sec`, `dist`,
    `loadMode`, `bw`, `band`, `assistKg`, `basis`, `groupId`, filtered
    `loadModel`) and bounded weekly modifiers with original→used+reason
    adjustments. `liftTarget` validates/carries those fields into blank started
    workout rows (`prescribeSetsForLift`), set-sheet/card effective models and
    `buildRoutineFromPlanDay` routine templates, so imported per-hand, per-side
    independent-side, assisted and distance conventions take effect on the
    first started workout rather than only appearing in the plan preview.
    `js/routines/routine-json.js` defines `openhybrid-routine` v1 (template
    content only, never history/folders/identity/setup definitions),
    adjustment/duplicate preview, fresh-id import and export, and its import
    preview explicitly discloses those template-only exclusions; Plans create
    menu adds routine import and paste-plan sheet
    (`plan-paste-sheet.js`) routing pasted text through the same preview/
    confirm/storage-first rollback flow (never activates/executes).
  - **Training context v2 and program exchange:** `training-context.js`
    exports `openhybrid-training-context` version 2 with compact/detailed modes,
    4/8/12/26-week or inclusive custom range (≤366 days), 13 inclusion groups,
    explicit convention/workload facts and privacy flags; defaults exclude
    name/notes/GPS/photos/health/setup ids, notes are opt-in. Compact set shape
    remains v1-readable and both compact/detailed include recorded independent
    side weight/reps/completion/effort/failure (blank weights stay null rather
    than 0); detailed mode adds calc/frozen convention fields/estimates, and
    Markdown/plan context carry structured v2 convention fields.
    `programme-exchange.js` owns instructions, deterministic prompt, JSON Schema
    draft 2020-12 (filtered `loadModel` fields/enums) and a zero-adjustment
    example built from plan v2 constants.
    `training-context-sheet.js` is a self-contained themed managed modal
    (download JSON/Markdown/schema/example, copy brief/prompt/schema/example,
    inline range validation); the existing one-click compact JSON download is
    unchanged. `training-context` v2 data remains offline-only; no network/API.

- Crash reporting: none. There is no third-party crash reporter or analytics
  SDK. `js/monitoring/report-error.js` logs handled errors to the console and
  exposes a test hook; nothing about training, health or location leaves the
  device, and the only third-party request is for map tiles.
- Mobile safe areas: `--safe-top` / `--safe-bottom` (`css/styles.css`, beside
  `--touch-target`) are the ONLY correct way to clear the system bars. They consult
  BOTH `env(safe-area-inset-*)` AND `var(--app-safe-*)`, because the Android WebView is
  edge-to-edge but only reports `env(safe-area-inset-top)` for a DISPLAY CUTOUT — on a
  notchless phone `env()` is 0px and env-only CSS silently does nothing. Every
  top-anchored surface pads from the token and keeps its pre-token declaration first as
  a fallback. `scripts/safe-area-browser-check.mjs` is the only check that publishes a
  non-zero inset; without it this defect class is invisible to a desktop-Chromium suite.
  Backdrops that render no content are deliberately NOT padded.
- Touch targets: 44px (`--touch-target`) is MEASURED in the running app by
  `scripts/touch-target-browser-check.mjs`, which walks 12 surfaces — the four nav
  destinations, the in-session cockpit and its modals, the LIVE run panel and
  onboarding (875 controls) — and sizes the EFFECTIVE hit area. Every opener is
  asserted, so a selector that stops matching fails instead of silently measuring
  nothing. A COVERED control (its own centre resolves to a different element) is
  skipped: views stay `.active` under a modal, so measuring them there reports true
  unreachability for a non-problem. Runtime-injected third-party controls count —
  Leaflet's 30×30 map zoom buttons were a real defect no static test could see. `tests/accessibility.test.js` greps `index.html` and so
  can only ever see the static shell — most controls are rendered from JS template
  literals, which is where every offender lived (a 5×5 carousel dot, a 19px metric tab).
  Two mechanisms: `min-height: var(--touch-target)` where the box can grow, and
  `.hit-target` (`css/styles.css`) where the visual size is deliberate — it grows a
  centred `::after` that takes the taps while the paint is unchanged. NEVER expand a hit
  area past half the gap to the next control: overlapping targets do not merge, the
  later element wins the overlap and the earlier one becomes UNREACHABLE (this is why
  the carousel dots stop at their 10px pitch instead of taking a nominal 44px). The
  check's `EXEMPT` list is for geometric impossibility only and is ratcheted by
  `tests/touch_target_exemptions.test.js`: at most three entries, each stating
  arithmetic rather than a preference. The check probes REACHABILITY with
  `elementFromPoint` rather than reading CSS, so it must `scrollIntoView` each
  control first — without that everything is below the fold, every probe returns
  null and the check quietly degrades to trusting the declaration. A point
  outside the viewport is UNKNOWN, not unreachable (for example a control inside
  a horizontal scroller).
- Performance: `scripts/performance-baseline.mjs` (`npm run perf:baseline`) is the
  baseline harness — three full boots, one with five years of history (260 weeks,
  ~20,800 sets). It asserts ONLY machine-independent facts: first paint is not
  render-blocked (<3s), the active-view DOM stays within 1.35× as history grows
  (measured 1.03×), and the app renders with every external host blocked.
  Wall-clock is REPORTED, never asserted — this container is ~3x slower than CI and
  neither is a phone. There is no webfont: the UI uses the platform system
  font, so first paint cannot wait on a font. The historical defect is kept in
  the harness comment — a hosted font stylesheet blocked first paint for 12.6s
  on every offline start — and is the reason a hosted font must not come back.
  Every other browser product check creates contexts through
  `createBrowserContext` (`scripts/browser-runtime.mjs`), which permits the
  local fixture server and blocks external HTTP(S) hosts. A third-party 404
  (a hosted font, a tile host) otherwise made identical CI runs fail in
  different random checks while every product assertion passed. Local missing
  assets still return real 404s and fail. The performance baseline deliberately
  uses direct contexts because it
  owns separate online and externally-blocked scenarios.
- Service-worker cache: `CACHE_NAME` carries a generated content hash
  (`scripts/gen-precache.mjs`), so editing any precached asset changes `sw.js` and the
  upgrade fires. Non-JS assets are cache-first and a browser only reinstalls a worker
  whose bytes changed, so before this a CSS-only commit never reached installed PWA
  clients. Classic `<script>` tags in `index.html` are precache ROOTS: nothing imports them, so a
  graph walk from `js/app.js` cannot see them and a miss only breaks offline.
  Never hand-edit `CACHE_NAME` or the `REQUIRED_ASSETS` block — run
  `npm run precache:gen`. Runtime (non-precache) entries are capped at 100 and a
  query-string URL is never stored; network fetches have a 4 s deadline, so a
  stalled connection falls back to cache instead of blocking boot.
  The installed manifest starts at the canonical directory root (`./`),
  but its explicit ID is `/index.html` to preserve the previous Chromium
  install identity. Production redirects `index.html` to the root; precaching
  that URL follows the redirect, so replaying its redirected response to a
  navigation request fails in Chromium. The worker explicitly redirects
  legacy index.html navigations to the root when the cached response followed
  that host redirect, even offline; direct/bundled hosts keep their path. The existing
  performance browser gate emulates the host redirect and drives both launch
  URLs online and offline without rewriting the athlete's data. A failed install
  deletes its NEW, incomplete cache before rejecting, so a later launch retries
  the same release instead of seeing a partial cache and stopping. A cache that
  was already complete is never deleted by a blocked reinstall, and a cache that
  cannot be inspected is kept: only a positively incomplete cache is deleted.
  `tests/sw_install_cache.test.js` evaluates `sw.js` in a VM for all three
  cases.
- CI supply chain: every external GitHub Action is pinned to a full commit SHA
  (`tests/supply_chain_and_cache.test.js`); explicitly listed slow browser checks
  get a measured 240–300 s ceiling via `BROWSER_CHECK_TIMEOUT_SECONDS` while the default stays
  180 s. The browser shard has a bounded 30-minute job cap including setup.
  The full suite runs ONCE per pull-request head; branch pushes do not start a
  second copy, and `concurrency` cancels a superseded PR run (release and manual
  runs never cancel). The single `Required verification` aggregate depends on
  static, browser and Android. It recomputes the documentation-only
  classification from the exact base/head diff instead of trusting the
  classifier job; browser and Android may be skipped only when the classifier
  succeeded, agreed, and static passed. Missing, failed, cancelled, stale or
  misclassified evidence therefore fails closed. Full runs validate every shard
  report's run id, attempt, checked-out head, PR head and inventory fingerprint;
  a report without a positive integer attempt is refused, while a partial rerun
  may legitimately mix attempts. Each browser check is a detached process group;
  timeouts, crashes, and SIGINT/SIGTERM signal the group, then sweep the exact
  `OPENHYBRID_BROWSER_TOKEN=<token>` assignment from the child environment
  because Playwright's Chromium leads its own session (`pgid == pid`) and the
  group signal alone cannot reach it. Matching the full assignment leaves other
  attempts and unrelated processes alone. This stops Chromium leaking into the
  retry or later runs. A timeout is retried at most once by default; a
  non-timeout assertion failure is never retried.
- Agent workflow and local gates: routine work runs `npm run verify` plus the
  browser checks covering the changed surfaces; the full `npm run preflight` is
  mandatory for high-risk changes (storage/schema/migrations, offline/PWA/
  service-worker/precache, verification or CI infrastructure, shared UI/
  navigation/theme, Android/release/signing, dependency/toolchain). The
  exact-head PR run remains the authoritative full suite. The permanent
  nine-step workflow is in `AGENTS.md`.
- CI caching: `actions/setup-node` restores the npm lockfile cache and Gradle
  setup caching is retained. Chromium installation is deliberately not cached:
  it measured ~21 s per shard, so a cache restore keyed to the lockfile adds
  comparable time and a stale-cache failure mode for no measured gain.
- Installed-upgrade harness lifecycle: `scripts/performance-baseline.mjs` must
  not fetch through the old controller while a new worker is installing or
  waiting. The 300 ms module poll kept the old worker busy and starved
  `skipWaiting` on loaded Linux runners: the new cache was complete and the new
  worker waiting while the old controller still served the old module. Observe
  the registration state and fetch only after it settles. The assertion, the
  90 s budget and offline/training-data coverage are unchanged. The production
  worker is not involved; Chromium retried the identical new script bytes after
  the failed attempt, so no byte-suppression workaround is needed.
- Semantic versioning, pre-1.0 policy and production releases: OpenHybrid
  remains in **pre-1.0 development** on the initial public semantic baseline
  `0.9.0` until the current approved roadmap is complete. `package.json`
  `version` is the single authoritative public source and accepts strict
  `MAJOR.MINOR.PATCH` or release candidates `MAJOR.MINOR.PATCH-rc.N`
  (`rc.N` orders before its stable version). Bump policy: PATCH for bug fixes,
  minor visual refinements and small improvements; MINOR for new features,
  significant redesigns and substantial improvements; MAJOR for generation/
  breaking compatibility. **`v1.0.0` is reserved for the first complete, stable
  public GitHub release** after the approved roadmap, comprehensive functional/
  visual/accessibility/performance/security verification, physical Android
  testing, data integrity/backup/restore/upgrade evidence, final documentation
  and release notes, and explicit owner authorisation; never create `v1.0.0`
  prematurely.
  Every production application update—Cloudflare PWA deployments and Android
  releases—increments the public semantic version. The PR version-bump gate
  (`scripts/check-version-bump.mjs` in static verification) compares the exact
  PR base/head and requires a newer public version whenever shipped web assets
  (`WEB_ROOT_ALLOWLIST`) or Android application sources change. Internal
  development builds, tests/tooling and documentation-only PRs do not bump the
  public version; the one-time legacy `1.0.0` placeholder → `0.9.0` transition
  is explicit in `scripts/lib/version-policy.mjs`.
  `scripts/version.mjs --check` (inside `npm run verify` and the release guard)
  keeps `js/constants.js` `APP_VERSION`, `package-lock.json` and Android's
  default `versionName` (which reads `package.json`; release builds override
  with the verified tag version) in lockstep. `scripts/build-id.mjs` generates
  and checks `js/build-info.js` (`APP_BUILD_ID`), a deterministic content digest
  of the shipped runtime assets; the same source tree produces the same build
  id in PWA and Android. **Settings → App & support** prominently shows both the
  running public version (`openHybrid v0.9.0`) and the internal build identifier
  (`Internal build b<12hex>`), with **About** repeating both; nothing fetches a
  newer release at runtime. Build-only `0.0.0-main.<versionCode>` and the
  service-worker `openhybrid-vNN-h<hash>` cache revision remain internal
  identifiers separate from both the public version and `APP_BUILD_ID`.
  Signed Android artifacts are built only for an owner-created annotated
  `v<package.json version>` tag on `main` (including future `-rc.N` tags), or a
  manual dispatch on that tag. Main merges deploy the PWA but do not sign. The
  tag must equal the public version; `versionCode` remains the repository commit
  count and is never reset/decreased: it must exceed the highest distributed
  signed build (`1607`, `docs/RELEASES.md`, pinned by
  `tests/release_version.test.js`) and the previous GitHub Release. The guard
  refuses a non-tag ref, a lightweight tag, a tag outside `main`, an existing
  release, a tag/version mismatch, a semantic downgrade/duplicate (including RC
  ordering and an RC after its stable version), a non-increasing versionCode
  and empty notes. The annotated tag message is the concise, user-facing release
  notes published with the GitHub Release; keep internal IDs/hashes out of it.
  Pre-1.0 (`0.x.y`) and `-rc.N` milestones are GitHub pre-releases; stable
  `v1.0.0` is the first full public release. The old `v0.2.0` readiness
  checklist is historical (never create a `v0.2.0` tag). Before publication the
  signed APK is checked against the fixed
  application ID, embedded version metadata and certificate; the AAB is
  independently checked for the same version metadata via **bundletool**, a
  valid JAR signature via **jarsigner** and the same certificate via keytool.
  The annotated tag object and version ordering are revalidated immediately
  before `gh release create` while holding the atomic
  `refs/openhybrid/release-lock`; a second publisher fails without cancelling
  the first. A manual `publish=false` run builds and uploads the signed APK/AAB
  and checksums without creating a release. It may target the current `main` tip
  (internal versionName `0.0.0-main.<commitCount>`) or an existing milestone
  tag. Signed workflow artifacts in this public repository are downloadable by
  anyone with repository access and are **not private distribution**. The
  release publishes the signed APK, AAB, a SHA-256 checksum file, notes and the
  exact source commit, and never overwrites an existing release. Signing
  continuity, application ID, existing installations, offline behaviour and
  user data are preserved. There is deliberately no shared concurrency group:
  GitHub can replace a pending run even when `cancel-in-progress` is false;
  duplicate protection is the guard, the publication lock and the atomic
  `gh release create`. The highest distributed versionCode is recorded in
  `docs/RELEASES.md`; every distributed build-only APK must be added there, and
  a milestone must use a later commit and higher versionCode than that ledger,
  not merely a later GitHub Release.
  Workflow artifact retention is intentionally short: successful routine CI
  reports and successful security-scan reports are retained for 1 day; failed
  browser/Semgrep diagnostics and temporary Android verification failures for
  3 days; build-only release candidate or failed-publication recovery assets
  for 7 days; published GitHub Release assets remain indefinite. Repository
  artifact/log retention defaults to 14 days, which also governs workflow-run,
  check and commit-status retention. Candidate uploads are skipped on a
  publishing tag run because the GitHub Release already carries the durable
  APK and checksums. Failed-publication recovery uploads explicitly include
  `failure() && !cancelled()` before requiring success outcomes for keystore
  decoding, signed build, trusted bundletool, signing/integrity verification,
  asset preparation and artifact privacy audit, plus a failed `publish_release`
  step on an authorised tag run; they include only the approved APK and
  checksums. Android failure diagnostics are
  path-sanitized and must pass the publication privacy audit before their
  3-day upload.
  No tag or publication occurs without
  explicit owner approval of the exact commit; `v1.0.0` additionally requires
  the full stable-release gate in [`docs/versioning.md`](versioning.md). The
  historical [v0.2.0 readiness checklist](design/v0.2.0-release-readiness.md)
  remains superseded.
- Active workout cockpit (V8): the open exercise card shows the current
  `Exercise N of M` position (and superset member position where applicable);
  the next incomplete set is the single `.is-next` cue and carries
  `aria-current="true"`, while the tick remains the only completion action. The
  compact active header uses the existing session/volume/set/clock owners and
  reflows its stats grid at narrow/enlarged text (320/200%) without hiding
  labels. `closeFinishSessionModal` is transactional: it snapshots the day's
  draft, active session key and PR stats before mutating, awaits the local save
  with `{ requireLocal: true, notifyFailure: false }`, and on failure restores
  the exact draft, keeps the finish review open with an inline recovery message
  and **Export backup** action (plus re-enabled **Finish Workout** / **Keep
  Training**), and never stops timers, switches tab or emits `session:finished`.
  Existing set-shape, performed identity, rest-dock, keyboard, review and
  receipt owners remain authoritative. `js/workout/lifecycle.js`
  (`buildWorkoutRestartGuard`) reads the existing draft/in-progress/timer/rest/
  pending-save owners; `window._hybridGetWorkoutLifecycle()` and
  `window._hybridFlushWorkoutForRestart()` expose the verified guard and draft
  flush for V15b. V15b must not offer activation while the guard is blocked and
  must still enforce its worker/multi-client protocol; this slice adds no
  reload, worker activation or update control. See
  [docs/design/cycle-3/v8-cockpit.md](design/cycle-3/v8-cockpit.md) and the
  [V8 gallery](screenshots/v8-cockpit/README.md).
- Imported activities: FIT files are dated from the activity's own start
  (`sessionStartTs`, `js/garmin.js`) — a session `timestamp` is the END of the activity,
  so the duration is subtracted. That timestamp is persisted as `startTs` and is the
  identity `findImportedRunSession` (`js/state/run-sessions.js`) matches to refuse a
  re-import; it scans archived `arch:<id>:<n>` weeks too, and is scoped to
  `source: 'fit'` so a live-tracked GPS run never blocks a file import.
- Android: custom WebView shell (NOT Capacitor/TWA) in `android/`, minSdk 26, loads
  bundled assets. Native Health Connect bridge in `js/health/health-bridge.js`
  (Android-only). Garmin-enabled Android builds (`-Popenhybrid.garminPersonal=true`;
  public default omits the bridge) store the Garmin Personal API key and cached
  bearer token only as AES-256-GCM envelopes in app-private SharedPreferences
  under a non-exportable AndroidKeyStore key. Randomized encryption stays
  required: the provider generates every IV (`Cipher.init` without a
  GCMParameterSpec, then `cipher.iv` is stored), while decryption consumes the
  stored 12-byte IV so `base64(iv).base64(ciphertext+tag)` remains compatible.
  Token cache failures are reported explicitly rather than ignored; exceptions
  collapse to fixed sanitised failure categories (never keys, tokens,
  ciphertext or raw provider messages). Genuine AndroidKeyStore instrumentation
  tests in `android/app/src/androidTest` and
  `scripts/android-personal-upgrade-check.sh` cover key generation, encrypt/
  decrypt, token expiry, replacement, secure deletion, process-restart
  persistence, existing app-data preservation and in-place APK upgrade. Android GPS uses a foreground location service plus an app-private,
  fsynced active-session journal; JS drains/replays native fixes and acknowledges the
  journal only after app-state persistence. Browser/PWA GPS still uses web geolocation
  and is foreground-only.
- Android state mirror: `js/state/mirror.js` + `StateMirrorBridge`/`StateMirrorSafe`
  keep an app-private, atomically replaced copy of the serialized app state beside
  localStorage. It is written after every local save, read on boot, and restored only
  when localStorage is missing/corrupt/older. A localStorage quota failure surfaces an
  honest toast and leaves the mirror as the durable copy; browser/PWA builds no-op.
  A JSON import is written to localStorage BEFORE it is adopted in memory
  (`commitImportedState`): a failed write leaves the live state and the saved copy
  untouched, and `__proto__`/`constructor`/`prototype` keys are refused.
- Live run surface: `js/gps-tracker.js` drives TWO surfaces from one state machine
  (cockpit + Quick Activity) via the `UI` scope map — a named ID there must exist in
  `index.html`. All live numbers go through `js/gps/active-run-display.js`: never write
  raw km to the DOM, the athlete's `settings.distanceUnit` decides, and the live figure
  must equal what `stopTracking` puts in the cockpit input. Live signal is graded from
  the LAST ACCEPTED fix (`gpsSignalPresentation`), NOT `summarizeGpsQuality` — that one
  grades a finished run; both share `GPS_ACCURACY_TIERS`. While a session is live the
  cockpit run card is in focus mode (`run-session-active`) and `renderWorkout` must not
  collapse or reparent it (`.run-collapsed` hides the whole body; moving the node
  detaches the live Leaflet map).
- Run states that are NOT the run (`js/gps/run-notices.js`): a toast is only for
  something that happened and is over — permission denial, no-fix, background-tracking
  limits, recovery and partial saves are CONDITIONS and render as persistent notices.
  `startTracking` returns `{ ok, reason }`, never a bare boolean: the Quick Activity
  scope has NO start panel, so a refused start that falls back to `showPanel('start')`
  leaves a blank full-screen view (this was a real bug). `showRunNotice` takes over the
  surface; `showInfoNotice` must NOT call `showPanel` — a recovered run is still live.
  A mid-run `onPositionError` must never tear down the session.
- No iOS project exists. iOS is OUT OF SCOPE for the current launch push.
- Exercise metadata: `instructions`/`difficulty`/`safetyNotes` are AUTHORED per
  exercise via `REVIEWED()` and land a batch at a time (163/163 core entries have
  authored guidance, and 22 imported entries were promoted in place — 185
  reviewed sets total, picked by real program usage). **The curated core is
  fixed at 163 entries** — no further promotion from the full catalogue without
  a new product decision; every core entry is
  reviewed, and any new entry still lands in a reviewed batch. `tests/exercise_catalog.test.js` guards the shape — an
  entry with instructions must have a valid difficulty and a safety note, and
  every line must read as a sentence. Safety notes are a claim shown to someone
  loading a barbell: keep batches small enough to review, never bulk-generate.
- Favourite exercises: `js/exercises/favourites.js` owns
  `settings.favouriteExercises` — an id-keyed map (canonical catalogue id, or a
  custom exercise's trimmed name) so an alias shares one star, toggling is
  idempotent and the map is bounded at `MAX_FAVOURITES` (120). The exercise
  picker (`workout/exercise-picker.js`) stars every row and leads the unfiltered
  library with ONE **Favourites** section (catalogue + custom, never duplicated);
  a filtered list sorts favourites first. The star is a 44px button with
  `aria-pressed` and an Add/Remove name; the import sanitizer keeps only
  `key: true` entries on a null-prototype object. The Settings registry entry is
  read-only (no second copy of the value).
- Exercise browsing: `MUSCLES` has 19 anatomical keys and is for volume analytics,
  NOT for pickers. Browsing uses `MUSCLE_GROUPS` (six training words, every
  anatomical key in exactly one) and `primaryMuscleGroups`, which claims a group
  only on FULL credit — any-involvement returns 21 glute exercises against the 8
  that train them. The picker's other select filters MOVEMENT (push/pull/legs/
  core/conditioning); it spent a long time mislabelled "muscle group".
- Custom exercise names are DISPLAY TEXT, not markup: `js/exercises/custom.js`
  `planCustomExercise` is the ONE decision before a typed name enters state —
  `sanitizeExerciseName` strips `<>`, the quotes and `&`, collapses whitespace and
  caps the length, then a catalogue name/alias is refused and a
  case-insensitive duplicate is refused. Do not store a raw `input.value` as an
  exercise/day key. `js/state/import-validate.js` repairs the imported list the
  same way, and `js/state/import-merge.js` merges custom exercises as NAMES (not
  `mergeById`, which silently dropped every imported name as "missing id").
  Rendered state still escapes (`escapeHtml`); the two are independent defences.
  `.github/codeql/extensions/openhybrid-js-models` models BOTH
  `sanitizeExerciseName` and `escapeHtml` as `html-injection` barriers for
  CodeQL, which otherwise follows DOM text into every `innerHTML`; adding a row
  there is a security claim, not a silencing switch, and
  `tests/codeql_model_pack.test.js` pins the pack. The eight
  `js/xss-through-dom` alerts that blocked EX1 were fixed at the five sinks and
  in the shared `statCard`/insight builders, not dismissed: `statCard` and the
  insight renderers now escape their own text, and `_esc` delegates to
  `escapeHtml` so the analyser can see it.
- Recommendations: `js/programs/recommendation-fit.js` is the fit model — score from what
  the ATHLETE told the app (`fitnessGoal`/`fitnessLevel`/`equipmentTier`/`equipment`/
  `weightGoal` + real recent training frequency), never from catalogue constants.
  Editorial signal (popularity/rating/featured/official) is a tiebreaker held OUT of the
  personal score and must NEVER surface as a reason — "Staff Pick" describes the
  program, not the fit. No true personal reason ⇒ `eligible:false` ⇒ the row does not
  render; an empty row is honest, an invented one is not.
- Programs: catalog in `js/programs/catalog/*.js`; a program = a single-week `days{}`
  template + `weeklyVolModifiers` (per-week sets/reps/`intensityLabel`, incl. deloads)
  — the cockpit resolves each lift's target via `getWeekModifier`→`liftTarget`
  (`js/schema.js`/`engine.js`), so a custom program's lifts share the week modifier.
  Program detail (`js/programs/detail.js`) leads with **Who it's for**
  (`detail-fit.js` → the SAME `programFit` the recommendations use, so the two
  surfaces cannot disagree; it additionally shows the CAUTIONS, which the
  recommendations row must never show), then commitment, then equipment FIT, then
  the week-stepped preview, progression and the week-by-week timeline
  (`timeline.js`). Level and equipment tier are stated
  ONCE each — re-adding a decorative difficulty/tier tag row is the duplication 4B
  removed. The Structure sample + day-preview modal resolve each lift's sets×reps
  via `liftTarget` (the SAME call the cockpit uses), NOT the catalog's decorative
  `workoutPreview.exercises` — keep it that way so detail can't promise a
  per-lift prescription the engine doesn't deliver. Pure helpers: `timeline.js`, `compare.js` (`programStats`/`equipmentFit`),
  `progression.js` (builder's per-week editor PLUS the Simple broad-progression
  shapes — `planProgressionShape` is pure and writes nothing; only
  `applyProgressionShape` writes, and it returns a snapshot for Undo. Shapes emit
  the SAME `weeklyVolModifiers` the grid does, so no per-lift prescription data is
  introduced and the 4C ADR gate stays shut), `onboarding/starter-programs.js`.
  Onboarding ranks starters by goal, level, equipment tier, weekly frequency and
  typical session length; a 6-day 75-minute plan cannot lead for a 3–4 day
  30-minute athlete. Working loads adapt through the cockpit's per-lift
  diagnostics, never by silently rewriting the plan; deloads and Undo stay
  explicit.
  Every plan-changing builder edit snapshots via `captureProgramDraft` and is
  undoable from one strip (`markUndoable` → `b-undo`); the snapshot is the PLAN
  only (`days` + `weeklyVolModifiers` + the per-lift `prescriptions` sidecar),
  never `state.weeks`, so an undo can never rewrite logged training. Prefer that over adding confirmation dialogs.
  "Customize" forks ANY program via `duplicateCustomProgram` (a copy — never edits
  shared catalog data). `day.lifts` are bare strings across 150+ sites — do NOT
  migrate to objects casually.
- Per-lift progressions: a week modifier is per-WEEK and shared by every day, so a
  program running two main-lift progressions at once needs a resolver. Two exist,
  each gated on the program's own `progressionModel` field and consulted by
  `liftTarget` (`js/engine.js`): `jt-shed`/`jt-shed-simplified`
  (`js/programs/jt-shed-model.js`) and `shed-pplul` (`js/programs/shed-pplul-model.js`,
  stable performance-based ranges resolved per lift, with review checkpoints but no
  automatic deload). They are deliberately NOT shared — their progression rules
  differ. Both are read-time only: nothing per-set is
  persisted, so there is no migration/sync/export surface, and the Phase 4C ADR gate on
  normalised per-lift prescription DATA is untouched. Resolvers return null for
  unauthored lifts so an exercise added mid-session falls through. A CUSTOMIZATION IS
  A FROZEN DEEP COPY, so a fork made before its source gained `progressionModel` has
  no hook and every lift collapses to the shared week modifier (a real Shed PPLUL fork
  showed 4x8 for the whole program, deadlift included, and no app update could reach
  it). `liftTarget` therefore inherits the model from `sourceProgramId` at READ time
  (`withInheritedProgressionModel`, `js/engine.js`) — nothing stored is rewritten, and
  an unauthored swapped-in lift still falls through.
- **WLC calculation conventions (schema v20).** `js/workout/set-conventions.js`
  validates explicit set and preference fields. `js/exercises/load-model.js`
  resolves catalogue metadata and alias-keyed preferences for a new row.
  `js/workout/set-calculator.js` reads the saved snapshot and returns external
  work, working-set counts, side work and normalized estimates. Untagged rows
  retain their legacy volume and record semantics. Migration keeps existing sets
  and their PR flags byte-for-byte through JSON serialization. Imported fields
  are repaired with a report when malformed. Estimate comparisons use the
  exercise identity and calculation cohort. A performed independent side is
  real history before the paired set is complete; merge, activation archiving
  and prescription reconciliation preserve it without counting it as a full
  working set. Activate a new convention when
  the logger exposes its meaning through the associated fields and controls.
- Workout modules: `js/workout.js` (~2,690 lines) is imported ONLY by `js/app.js`,
  which imports its public surface. Exercise selection lives in
  `js/workout/exercise-picker.js`, the confirm-reset flow in
  `js/workout/clear-log.js`, and cockpit run rendering/manual persistence in
  `js/workout/run-logging.js`; row addition/removal, removal Undo, set type/RIR,
  and bodyweight/band load choices live in `js/workout/set-mutations.js`; the
  per-set sheet lives in `js/workout/set-sheet.js` and owns set type / value
  shape / load / weight meaning / rest / effort / note / remove, opened by
  tapping the set number or the PREVIOUS column. The row itself is five columns
  — SET | PREVIOUS | WEIGHT | VALUE | ✓ — the tick is the ONLY completion action
  (the old wide `Log S1` button overflowed its 28px track and squeezed the
  weight/reps fields), and a completed row reads as one compact line. The value
  column says Time/Distance on a card whose sets are all holds or carries.
  `js/templates.js` wraps the header and rows in one `.set-rows` container; a
  `setRows` container query at ≤18em (320px, or any 200% text) keeps the same
  five cells but stacks SET + PREV + DONE above WEIGHT + VALUE, with the tick in
  the single right-hand DONE column. The caption is a fixed 12px legend (`PREV`,
  and `DIST` for Distance) while the inputs keep their full scale;
  `set-entry--weight`/`--value` name the two field cells. `set-row-browser-check`
  drives 320/390/412 at default and 320/390/768 at 200% text, asserting no
  caption collision, no PREVIOUS/weight clipping and the stacked/single-line
  shape. The same 200% pass keeps the rest of the cockpit inside the page:
  `.subview-back-btn` caps at 100% and wraps its label, the run header wraps its
  type badge, and a `cockpitCard` query at ≤14em lets the card header's
  name/status wrap so the link/gear stay inside the clipped card.
  Comparison against last time is `compareWithPrevious`
  (`js/workout/set-entry.js`), shared by the template and the in-place refresh
  after a tick so the glyph appears without a re-render. Done keeps focus on
  the checkbox for both a valid set and an inline validation error. The next
  unticked row retains its cue and is revealed above the rest dock. Inputs
  declare `enterkeyhint="next"`; Enter walks weight → value → the next
  unticked set and lands on Done at the end. `tap-audit-browser-check` reports
  characters typed and the next-set cue. `lg2-keyboard-browser-check` drives
  touch completion and the real key sequence. Cross-exercise advance waits on the completed card's RPE-pad
  decision. The
  weight-unit label lives in `js/workout/units.js`, and run distance/pace
  conversion lives in `js/workout/run-units.js` (pure; distance is
  STORED in km and the display value is rounded, so a UI round trip is lossy by
  design — never round-trip a stored value to "normalise" it).
  The four event ROUTERS stay in workout.js and must move LAST: they are 81 lines
  dispatching to 27 local functions, so extracting them first would need 27
  back-imports (a cycle). Move handlers out while the router stays and imports
  them. Context wrappers forward `...args` — a one-parameter `switchTab` wrapper
  silently dropped `{ skipWorkoutCommit: true }` and made discard commit the
  workout it had just discarded.
  `tests/workout_split_guard.test.js` enforces the shape: NO `js/workout/*` module
  may import `../workout.js`, `context.js` stays dependency-free, and workout.js
  must keep re-exporting every name app.js imports. A module needing to redraw
  calls `rerenderWorkout()` (registered by workout.js via `setWorkoutRenderer`)
  rather than importing `renderWorkout` back. Its six app accessors live in `js/workout/context.js`
  (`setWorkoutContext` + `getState`/`getSelectedDay`/`getDays`/`saveState`/
  `switchTab`/`scheduleSave`), so a module split out of workout.js reads them
  without importing workout.js back and creating a cycle. They are FUNCTIONS, not
  live bindings — so `if (!getState)` is always true and a readiness check must
  use `workoutContextReady()`.
- Workout cockpit: every exercise card states one line of WHY under the target
  (`workout/target-why.js`: the engine's stall/fatigue message, the progression
  rationale, a first-performance baseline, or the program prescription), never
  inventing a reason or repeating the diagnostic twice. The why line and the
  history line are deduped punctuation-insensitively, so a first-time baseline
  prints once. The header keeps the day badge, gear and Quick start in one row;
  the day strip fades only the edge with more days (`is-scroll-left/right` set
  from scroll position); `LOG` is plain status text; the ungrouped superset
  control is a chain-link icon with its full accessible name; and the move
  context plus the live score share ONE notice card. In-session **exercise
  substitution** (`js/workout/substitutions.js` + pure `applyExerciseSwap` /
  `applyExerciseAlternative` in `workout-order.js`) is bounded by performed
  work. A completed set refuses a swap (`reason:'logged-work'`); the same picker
  becomes **Add alternative** and adds fresh blank rows beside the untouched
  source, so the performed exercise keeps its exact name, date, load, reps,
  effort and equipment context. An unstarted swap keeps the set count, position,
  superset/planned-count meta and compatible rep/time/distance drafts, but never
  reuses the old load, equipment/basis, role stamps or an incompatible shape —
  a swapped-in carry gets no rep target. The replacement stamps
  `liftMeta[day][new][origin:'swap', replaces:oldSlot]`; the reload/activation
  scaffolding pass skips that slot instead of re-seeding the replaced blueprint
  lift. Alternatives stamp `origin:'alternative'` and join
  `activeSessionLiftNames` as explicit session work. The picker is bound to the
  exact week/day/session/activation and source-set fingerprint it opened from;
  `validateExerciseSubstitution` re-runs at confirmation and a changed workout
  stops with a reopen message instead of applying the same exercise name to
  another session. A typed custom exercise is registered in memory only after
  that validation, and one local write commits the library entry and the day;
  a refused pick or failed write restores both snapshots. Per-side **plate math**
  (`js/workout/plates.js`), swipe between days (`neighborDay`). The swap sheet
  lists direct substitutes and one
  **Browse all exercises** control that opens the SAME library modal the add flow
  uses, in `swap` mode (`pickExerciseFromLibrary` decides what a pick means), so
  search/filters/favourites have one owner and a custom lift (no movement
  pattern, therefore no substitutes) is never a dead end. A no-op/duplicate swap
  is refused with a message instead of a silent close, and the close→open
  hand-off uses `replaceManagedModal` — two separate managed modals raced
  `history.back()` against `pushState()` and popped the app to `about:blank`.
  The Exercises heading carries a 44px `+ Add` beside the dashed button under
  the list (both fire `open-add-exercise`); adding a lift expands and scrolls it
  through `focusExerciseCard`, and adding a lift already in the day says so
  instead of toasting "Added". Typed names are canonicalised (never a custom
  duplicate) and sanitised before storage. Tap budgets for
  log/add/swap/delete/undo are pinned in `scripts/tap-audit-browser-check.mjs`
  (LG1) — raising one is a deliberate edit.
  `+ Drop` (`appendDropSetRow`) appends a separate
  `type:'D'` row seeded from the last FILLED non-warm-up set at 80% load rounded
  to 2.5 kg / 5 lb, copying its shape/reps; it is hidden until a working set is
  logged and never discounts a bodyweight/band load. Coach: deterministic
  **ask-the-coach** Q&A (`js/brain/coach-qa.js`, chips on the briefing) + PR share
  card (`js/brain/pr-share.js`). Share workout (`js/share/workout-share.js`)
  draws the WHOLE session from the same `buildSessionRecap` model the recap and
  History detail render — never from re-derived numbers — and is reachable from
  both surfaces. `shareImageCanvas` (pr-share.js) is the single
  navigator.share → `saveBinaryExport` path for every card; the old `data:` anchor
  was blocked by the app CSP, so it now uses a blob download or the Android
  binary bridge. Run distance/pace formatting
  lives in `js/workout/run-units.js` so the recap and card cannot drift.
- Experience-first workout focus (UX1, 3 Dec 2026; corrected after owner review):
  the expanded cockpit card leads with one `js/workout/exercise-focus.js`
  presenter over the EXISTING engine progression, the current plan's starting
  load and the prior-performance reader. Precedence is deliberate: a
  current-activation engine suggestion, then an explicit plan starting load,
  then history as an explicit copy-only fallback. It shows one compact
  load+rationale row and one `Use` action; written technique remains separate
  and no photo competes with logging. `apply-suggested-load` writes only eligible blank
  rows (`suggestionRowPolicy`: warm-ups, drop sets, AMRAP/failure, role-specific
  rows, holds/carries and completed rows keep their own targets; a non-weighted
  row keeps its load identity and accepts reps only), never overwrites typed
  values, and persists the DRAFT through `commitWorkoutUIState` so an immediate
  reload restores it — WITHOUT completing a set, claiming a PR or starting rest.
  Accepting a weight-only rep-range draft persists the edited load even with
  blank reps, while untouched derived display loads are not treated as edits.
  `Use previous values` (`js/workout/previous-values.js`) is shape-aware and
  blank-only: completed, warm-up, drop, failure and role rows are ineligible;
  the prior set's shape must match; the prior row is validated by the same
  strict `validateSetEntry` owner as the tick, so malformed numbers, fractional
  or invalid repetitions, malformed times/distances and two live shape fields
  are refused without touching the historical row; a formatted hold such as
  `1:30` or `1:02:05` is stored through `parseDuration` as canonical finite
  seconds, never `Number(...)`/`NaN`; a load copies only into a weighted row
  whose weighted mode and basis still mean the same number. It
  never completes a set, starts rest or changes a stored target. If the local
  write fails, the filled values remain visible as an unsaved draft and the UI
  reports that they are not saved instead of claiming success. The tick
  completes an individual set; `Log all at target` is a separate completion
  action that uses the same set-entry verdict, counts only accepted
  sets, and never starts rest if the batch completes none. The previous-performance disclosure
  sits BELOW the set rows and is the one history surface; when the focus itself
  is the previous-only fallback it owns `Use last weights` and the disclosure
  hides its duplicate copy action. The row's own ghost is the next-set truth and
  the focus copy is exercise-wide, never “Next set”. Card and header show counts
  only (no progress bars); the old focus plate line was removed because the row
  plate line already owns that answer. `renderWorkout` chooses the ONE open
  exercise (`openLiftName`) before building any card, so jump/add/options/tick
  cannot open a second. The rail and exercise headings share the same selection
  path; tapping the open unfinished card does not collapse the whole workout.
  Never auto-write history from a suggestion; the athlete explicitly logs work.
  Deterministic browser data lives in
  `scripts/lib/synthetic-athlete.mjs` (progression, PR, bodyweight, hybrid days;
  no real storage) and the required real-browser check is
  `scripts/ux-active-workout-browser-check.mjs` (kg+lb accept → immediate reload,
  weight-only ranges, truthful bulk completion, heading/rail single-open,
  withdrawn-set truth, row eligibility, plan-target precedence, ghost copy and
  390 geometry).
- Circuits / supersets: `js/workout/superset.js` is the pure group model — any
  pair or circuit of three or more same-day lifts sharing a non-empty
  `liftMeta[day][lift].groupId`, rendered in `liftOrder`, with A…Z then AA…ZZ
  ids and stable A–F colours (the palette continues beyond F). Adding a lift to
  an existing circuit JOINS its letter instead of minting a new one; a
  cross-group merge is refused. The in-place panel adds, removes one member (a
  lone remaining tag is cleared) and unlinks all, with 44px controls. One
  **group rest** is resolved through `js/workout/rest-duration.js` (longest
  member wins; per-set rest still wins outright) and starts only after the last
  member catches up. Warm-up ticks keep the warm-up tier; drop rows never start
  a rest or advance a round. `prescriptions[day][lift].groupId` carries a
  circuit through routines and copies; a malformed imported routine tag is
  dropped rather than the routine, and copies carry only `{groupId}`. A lone tag
  is pruned on read, on last-set removal and in copied/restored sessions (Undo
  snapshots liftMeta). Values live in existing `liftMeta`/`prescriptions`
  fields — no schema migration.
- Bands do TWO opposite jobs (`js/workout/load-mode.js`): on a bodyweight movement a
  band ASSISTS (`w = bodyweight − band`, `loadMode: 'assisted'`); on anything else the
  band IS the load (`w = band`, `loadMode: 'banded'`). `bandRole()` decides from the
  exercise name — never assume assistance. Always go through `applyBandLoad` and pass
  the lift name; calling `applyBandAssistance` directly on an accessory is the bug that
  logged a 20kg-band pushdown as 60kg with triple the volume. Band kg stay canonical
  L=10/M=20/H=30 (v5 migration enforces it). Sets logged before the fix keep their
  stored `w` — history is re-READ by role, never rewritten. Body weight has NO
  default: `_currentBodyweight` returns null when unknown and the athlete is asked
  (`numberPromptModal`) rather than logging a fabricated 75kg as their load. The
  weigh-in sheet opens blank with a placeholder when there is no reading and no
  target; its steppers do nothing until a number exists.
- Logger progression and history are deliberately separate: global dated exercise
  history (`exerciseLoggerHistory`) powers the read-only **Last performed** panel
  and analytics, while `computeDiagnosticForLift` only derives a next-load
  suggestion from the same activation + workout day. A new activation starts with
  blank editable load/rep values; history enters those fields only through the
  explicit **Use previous values** action. Settings → Training → Logging owns the
  rest tiers/presets, progression step and `settings.previousValuesScope`; the
  scope limits the Last performed panel and Use previous values, never PR
  detection. `js/workout/exercise-setups.js` owns optional per-exercise setup
  profiles (`setups: [{ id, name, incrementKg?, ladder?: { kg, lb }, archived? }]`
  plus `activeSetupId`, max 8 active / 32 stored including archived, bounded
  ids/names/increments) in `settings.exercisePrefs[key]`. New setup ids are
  opaque collision-resistant `exs_<base36-time>_<random>` values from
  `newExerciseSetupId`/`secureRandomSuffix` rather than reusable sequential
  numbers, so a completed stamp cannot resolve to different equipment after
  removal or a two-device merge. Removing a setup soft-archives it (historical
  labels resolve; archived definitions do not consume active slots and stay
  restorable through `restoreExerciseSetup`/`Removed setups`, which reuses the
  exact id/tuning and makes it active again). Completed sets receive top-level
  `setupId` at completion (never overwriting an existing stamp;
  un-ticking/invalid correction/shape un-completion/copied workout rows
  withdraw or omit it; `applyExerciseSwap` clears an unstarted swapped row's
  `setupId` along with load mode/basis/role stamps); legacy sets stay unstamped
  in the `null` bucket and mixed-setup sessions fail closed.
  `exercisePerformanceHistory(..., { setupId })` filters exact buckets; the
  logger, engine, saved recap and Home history use only the resolved setup,
  while recap PR baselines remain all-time. Progress analytics use the shared
  `js/analytics/comparability.js` adapter: pinned trends, exercise analytics and
  Main exercises scope to the active setup and latest calculation convention,
  while period comparison and the PR index/record book keep setup buckets as
  separately labelled checks/rows; none
  merge setup buckets or mixed/malformed entries, resolve archived setup labels
  while keeping removed/restored ids isolated, and never compare different
  calculation conventions as an improvement claim. A setup increment overrides
  `settings.progressionIncrement`, a setup ladder overrides the equipment
  profile ladder for the display unit, owned ladders are authoritative for
  upward feasibility, and switching/returning/restoring recovers the active
  setup without transferring a load recommendation. Shared routines, plan JSON
  and training-context exports never contain personal setup definitions or
  stamps.
  **Owned-ladder proportionality:** when a weighted load-up would use an owned
  ladder rung (equipment profile or setup ladder), `assessEquipmentLoadStep` /
  `EQUIPMENT_STEP_POLICY` in `js/workout/adaptive-progression.js` evaluates the
  absolute delta and relative percentage using catalog `compound` metadata
  (unknown/custom treated as isolation): normal reference bands up to 10%
  compound / 5% isolation, bounded single-session ceilings 20% compound / 10%
  isolation. Above reference but within the ceiling needs session surplus
  evidence (every set above target top, or easier-than-prescribed effort);
  above the ceiling always holds with `outcome: 'equipment-step'`, current
  load/reps, copy naming the absolute and relative jump plus keep/consolidate
  or add-a-smaller-step alternatives, and `evidence.equipmentStep`. A
  configured step with no ladder is unchanged; assisted/bodyweight/banded and
  strict TI1 plate snapping are not subjected to the ratio. The same policy is
  applied in the legacy ladder-snapping path in `js/engine.js`. The bands are
  ACSM/NASM-anchored coaching heuristics, not universal physiological
  thresholds (see PTI ledger §3.4.1).
  `js/workout/recovery-context.js` is the read-only bridge from the existing
  `buildReadinessSnapshot` + `assessOvertrainingRisk` owners to the
  evaluator's `recoverySignal` (`high`/`watch`/`null`); logger, Home and
  Progress pass it so met targets hold under caution (`consider-recovery` on a
  high-risk miss) with the coaching note, no new score/state mutation/automatic
  plan change, and historical saved receipts remain historical. The bridge
  ignores `highRpeStreak` and `scoreSlide` (`RECOVERY_PROGRESSION_IGNORED_SIGNALS`)
  for progression caution because they are effort/composite feedback signals;
  they remain on Home's broad risk card. `recentSleepAvg`/sleep debt freshness
  excludes readings whose latest night is older than two local days (using
  optional `assessOvertrainingRisk(..., { todayISO })`, matching readiness),
  and `assessOvertrainingRisk` accepts optional `ignoreSignals` so reduced
  assessments run through the same owner thresholds. Settings → Training →
  Workout → Progression exposes `recoveryAwareProgression` (default `true`;
  non-boolean imports repaired); when false the bridge returns `null` while
  ordinary Home readiness/risk information is unchanged. Graded return stages
  (`progressionReturnStage`, ≤14 normal / 15–41 ease-back / 42+ restart)
  replace the old 21→22-day cliff and outrank recovery caution. Tick,
  quick-log and log-all share the PR +
  per-set comparison (`↑`/`=`/`↓` vs the same set index last session).
  `set.failure` is an
  independent flag — `type:'F'` stays AMRAP — and the draft/prescription
  predicates recognise it. Per-set effort is RIR 0–4 in half steps
  (`js/workout/effort.js`; the canonical idempotent `setSetEffort` and legacy
  toggle adapter `setPerSetRir` store `rir` + `rpe = 10 - rir`; `EFFORT_OPTIONS`
  owns both RIR and RPE labels/aria), the previous-workout panel and sRPE read
  through `effortForSet`, and the load-memo signature includes `failure` so
  toggling it refreshes ATL/CTL. WLC-05 adds the inline effort cell and compact
  picker (`js/workout/effort-picker.js`, `effort-cell.js`), a secondary summary
  in Set options, and the additive `effortTrackingMode` (Off/RIR/RPE default
  RIR), `rateWarmupEffort` and `completeSetOnEffort` settings under
  Settings → Training → Workout. Off preserves stored ratings and hides the
  column/rest-dock action; RPE mode only changes display/entry and shares the
  same stored `rir`/`rpe`; warm-up cells follow Rate warm-up sets; auto-complete
  delegates to the existing validated tick/rest owner once for a valid
  incomplete working set and never on edit/clear/failure. Imports repair invalid
  values to defaults with a report; schema v20 is unchanged.
  `set.basis` (`each`, `per-side`, absent/`total`)
  affects VOLUME only: `each` doubles a dumbbell pair, `per-side` and legacy
  sets count once, and e1RM stays per-implement. Blank dumbbell rows default to
  Each (Per side when unilateral); legacy completed sets read as Both and are
  never rewritten. `js/workout/load-basis.js` owns the helpers. Rest chosen in
  the SET SHEET is an EXERCISE preference: `setSetRest` writes the name-keyed
  `settings.restOverrides` entry and clears the row's own `restSec`, so every set
  of that lift — and the next session — resolves the same rest. A `restSec` that
  was already stored on another set still outranks it (legacy/explicit rows are
  never rewritten); the set sheet shows the resolved value, not "default".
  Correcting a COMPLETED set re-runs the same verdict on change/blur: zero reps,
  a blank hold/carry or a negative weight unticks it and explains the row inline,
  so the screen never shows a tick analytics would discard. Per-set `note`
  (140 chars) is shown in the logger and recap. Both are additive and recognised
  by the draft predicates. A blank row's GHOST follows the
  athlete: `ghostForRow` (set-entry) copies the nearest earlier non-warm-up
  set's entered weight/reps, and a live input sync updates the next row. The
  coach's target stays on the row as `data-prescribed` and is what `_numericPlaceholder`
  reads for true-adherence, so the ghost can never be recorded as the
  prescription. The per-set plate line
  (`js/workout/plate-hint-dom.js`) uses the entered/ghost weight and active
  profile and shows the load change since the previous row. `plateLineVisible`
  owns when it appears: a typed total answers until the set is ticked, a ghost
  target answers on focus, and `settings.showPlateHints` keeps it on for every
  set. It is one node, so the two modes never print the answer twice. Rest
  settings also own `restPeriods.warmup`
  (0 disables the warm-up timer), `restAlertSound` and `restAlertVolume`;
  `js/timers.js` receives them through `setRestTiers`/`setRestAlertConfig`.
  The rest countdown is mirrored to `localStorage` (`hybrid_restTimer_v1`) as an
  absolute end time, so a reload or a killed/backgrounded WebView resumes the
  same rest; a paused rest keeps its held remaining, and expired or stale
  (>2 h) snapshots are discarded instead of resurrecting at 0:00.
  A set has one of three SHAPES (`js/set-utils.js`): legacy reps, `mode:'time'`
  (`sec`), or `mode:'distance'` (`dist`, metres). `setVolume` returns 0 for
  holds/carries — tonnage is weight × reps and inventing reps would inflate
  every total — but `isValidWorkingSet` counts them, so they appear in session
  frequency, muscle load and History. `js/workout/set-shape.js` resolves a
  blank row from catalogue metadata (carry → distance, plank/hold → time) and
  the per-exercise override; a stored set's own shape always wins. The row
  swaps its second input for `.input-time-node` / `.input-dist-node`, and its
  `⋯` sheet cycles Reps → Time → Distance. The per-exercise settings sheet
  (`js/workout/exercise-options.js`) owns **Set shape** (Reps/Time/Distance),
  **Load default** (Weighted/Bodyweight/Assisted/Band), **Weight meaning**
  (Each/Both/Per side, dumbbells only), rest (reusing name-keyed
  `settings.restOverrides`, 0 = no timer), warm-up mode and a durable note in
  additive `settings.exercisePrefs`, keyed by canonical exercise id so aliases
  share one preference (`js/workout/exercise-config.js`). A default shapes a
  BLANK row only; completion stamps the load mode/basis actually used, and
  logged sets are never rewritten. The session recap closes each lift with
  Last time and a Next-time progression suggestion (omitted when no rep target
  exists).
- Session lifecycle: additive `weeks[key].sessionStatus[day]` (`in_progress|finished`)
  and `sessionSummary[day]` sidecars are owned by `js/workout/session-status.js`.
  Deliberate Finish marks the workout finished even below 100% plan adherence; deletion/
  discard clears both fields and blank or warm-up-only work cannot be finished as training.
- Training reminders: `js/notifications/reminder-plan.js` is the ONE decision — a
  reminder exists only for a PLANNED session that is not logged. A planned rest day
  (including a session moved away), a finished/in-progress session and no plan are
  silent; a session moved onto today is announced with its own day. It reads the
  same `buildTodayCardModel` Home renders, never the weekday alone.
  `js/notifications/budget.js` owns two device-local slots (`morning`, `evening`)
  in `hybrid_notification_budget_v1`; the morning slot is shared by the daily
  reminder and the missed-session catch-up, and the Android alarm date is merged
  in, so a duplicate can only be a bug. `checkMissedWorkout` is called ONLY from
  `initNotifications` in the app (the old second boot call is guarded by a test).
  `settings.notificationsEnabled` gates every training prompt; fasting nudges and
  the safety warning remain their own opt-ins. Android schedules one OS alarm per
  planned date (`syncTrainingReminders`, `android/.../ReminderPlan.kt`), never a
  fixed daily alarm; `noteMorningPrompt`/`lastReminderPromptDate` keep the OS and
  JS slots in sync, and finish/discard/move/restore dispatch `app:training-changed`
  (plus `session:finished`) to re-sync. A rest day is never a training prompt.
  Streaks count SESSIONS: a planned rest day is neutral and today is pending until
  logged (`computeStreak`, rest dates resolved through the activation timeline +
  `scheduledDayForDate`); `js/brain/streak.js` spends no freeze on a rest day and
  its earn tier reads the same rule. The resolver lives in `js/programs/resolve.js`
  (leaf; `state.js` re-exports it).

## Activity history, FIT import and streams (v0.21, schema v21 / IndexedDB v4)
- **One activity identity per real session; naming is separate.** Custom names
  live only in `state.activityTitles` keyed by stable activity IDs (`strength:`,
  `run:`, `activity:` from `js/activities/titles.js`). Renaming/resetting never
  rewrites program day titles, `week.sessionTitle`, imported provenance,
  logged sets, run payloads or exercise names. Unicode is NFC-normalized,
  control/whitespace collapsed, 80 code points maximum; imports/merges sanitize
  the map (local names win on Merge, missing imported names fill gaps). Every
  surface that displays an activity title (Home/Today/Week, cockpit header and
  active title, Workout settings/Finish review, History/calendar, recap,
  Progress strength/muscle/running rows, search, share, copy/routines) resolves
  the same custom title; reset returns the derived/imported original.
- **FIT import is local and comprehensive.** `js/fit/fit-engine.js` validates
  binary length/header/caps, parses native SI units, classifies recorded
  sport/sub-sport + evidence through the canonical catalog in
  `js/activities/classification.js`, and builds a compact summary plus a full
  stream. Distance never classifies cycling/swimming/motorised/functional as a
  run; unknown stays `other` with athlete override preserving recorded sport and
  identity. `scripts/vendor-fit.mjs` reproducibly patches the vendored MIT
  parser for FIT `set` 225/repeated arrays. Deterministic `fit_<16hex>` ids
  derive from source identity (serial/create time/start/end/sport/session count)
  without exposing/storing device serials; sample, lap and set counts are
  excluded so re-encoded exports keep one id, while `findAlternateRecordingMatches`
  detects alternate exports with distinct metadata as potential saved-recording
  matches (default skip; no silent duplicate or unrelated merge). No sample
  arrays, raw parser dump or developer values enter `appState`; only compact
  summaries/warnings/provenance/links do. A local-only privacy-safe diagnostic
  (`npm run fit:diagnose -- <file.fit> [--json]`, `scripts/lib/fit-diagnostic.mjs`)
  reports real-file coverage (messages, metrics, samples, charts, zones/TE,
  pauses/intervals, parse→persist→render losses) without printing paths, titles,
  serials, coordinates or values; synthetic fixtures stay distinct from physical
  Garmin/device acceptance.
- **Sensor streams belong to IndexedDB (`activityStreams`, DB v4).** All stream
  writes resolve only on transaction completion; backup stream reads reject on
  unavailable/failed storage; clear/delete/replace/prune are explicit APIs.
  Stream payloads are bounded whitelist-sanitized for backup/restore (samples,
  laps, sessions, events, pauses, sets, lengths, workouts, steps, developer
  fields, HR zones, route points, meta). Import commits run on a detached state
  copy, reconcile prior streams through `recording-reconcile.js` (timestamp/
  channel union preserving richer saved evidence; keyed lap/set/session/event/
  developer merges; explicit Replace only by user choice), write streams first,
  save state, and roll back both on failure; rollback/cleanup failures are
  reported through `rollbackFailed`/`rollbackErrors`/`cleanupErrors`, never
  hidden. Replaced/orphaned streams are cleaned after success. Standalone
  deletion is Undoable in state; stream deletion only runs in the Undo finalize
  callback.
- **Attach/enrich/detach never double count.** Standalone FIT recordings create
  one archived week (`arch:fit:fit_<hash>`). Attach/enrich sets a recording link
  on the existing day/session (run attachments link the exact session) instead
  of adding a row; logged sets/distance/time/notes are preserved; detach removes
  only the link/summary/stream. Reimporting the same deterministic id offers
  skip (default) or non-destructive update; conflicting summaries add an
  explicit destructive Replace option; alternate exports default to skip.
  Titles, notes, user type overrides, links and logged workout evidence survive
  update/replace. The editor and preview share `reconcileRecordingType`:
  correcting a standalone recording's type migrates IDs/custom titles, moves
  its History family and creates/removes the owned run-session projection so run
  totals cannot double count; attached recordings never delete logged evidence.
- **Envelope v4 carries streams with affirmative coverage.** `wrapExport` adds
  sanitized `activityStreams` + `activityStreamsCoverage`; `buildCompleteBackup`
  refuses incomplete/dropped reads. Restore Replace rewrites streams only when
  `activityStreamScope.verified` is true (otherwise local streams are preserved
  and reported); Merge keeps local streams, adds missing referenced incoming
  streams and prunes unreferenced ones. Archived FIT week route keys are valid
  route-record week tokens. Schema v20→v21 is additive; DB v3→v4 preserves
  routes/legacy maps/photos.
- **Premium editorial detail + private shares.** Imported detail uses a compact
  content header (title/date/classification/device, Share + contextual overflow
  menu for Repeat/Rename/Edit/Change activity type/Save as routine/Detach/
  Delete) and an editorial hierarchy: sport-prioritised flat 2×2 primary
  metrics, large interactive HR chart immediately following for conditioning
  (substantially visible in the 390px initial viewport), HR zones, visual
  aerobic/anaerobic TE 0–5 scales, intervals/laps, collapsible additional
  statistics and Recording information; single-option chart selectors and
  redundant timestamp labels are hidden. Running prioritises duration/
  distance/pace/HR and running form/route; cycling prioritises distance/speed/
  power and NP; strength puts recorded sets before the HR chart; motocross
  labels distance non-human and hides zero-only power/cadence charts;
  multisport keeps leg rows; attached F45/HIIT uses conditioning sensor
  hierarchy while preserving the logged strength row/workout. Dense chart
  series drop persistent per-point dots for clean lines/subtle areas with one
  focused inspection marker, metric-specific theme colours, real gap/pause
  breaks and peak-preserving min/max+endpoint downsampling; sparse Progress
  charts keep their existing dots/default styling. Timestamp x-values, average
  reference line, keyboard/pointer scrubbing, readout below the plot,
  full-screen and data table remain. Synthetic interval HR fixtures cover
  repeated peaks/recoveries/dropouts. Share defaults exclude route shape, notes,
  device serials, file names, start/finish locations and raw GPS; opt-in route
  is an unlabelled normalized shape only. Raw sample/manifest details live in
  docs/design/v0.21-activity-history/fit-support-matrix.md and
  migration-and-backup.md.

## Onboarding 2.0 and complete restore continuity (0.34.0, 22 December 2026)

- **Studio-first onboarding 2.0 (`js/onboarding.js`, `#onboardingOverlay`):**
  canonical H mark in the welcome lockup (`icon-512.png`, no legacy bolt/emoji
  chrome), one primary action and optional restore-first entry, then a five-step
  profile → focus → training → plan → ready journey (~60 seconds).
  Mandatory Sex remains explicit with no default/bypass; name and Sex are
  required before continuing. Focus is a multi-select Strength/Running choice
  mapped by `goalFromInterests` to the existing `fitnessGoal` enum
  (`strength|endurance|hybrid`); training answers map to existing
  `fitnessLevel`, `weeklyFrequency`, `sessionMinutes`, `equipmentTier`/equipment
  map, `weightGoal`, units and optional weigh-in (canonical kg). No new schema or
  data store. Quick start requires profile + Sex, then applies explicit balanced
  defaults; optional morning briefing never blocks finishing; device connections
  stay optional in Settings.
- **Restart/interruption persistence (`js/onboarding/draft.js`):** answers and
  the active step persist under the bounded local `openhybrid_onboarding_draft_v1`
  key (versioned/sanitized; never in appState, backups or the Android mirror),
  restore on reload, and clear on finish, full restore or data reset. Invalid
  or incomplete drafts return to the profile step, preserving mandatory Sex.
  Back/step transitions move focus to the visible heading, keep earlier inputs,
  and failed final saves roll back the live state and keep the draft.
- **Welcome full restore 2.0 (`js/settings.js` `restoreContext: 'onboarding'`,
  `js/settings/import-sheet.js`, `js/portability/restore-preview.js`,
  `js/portability/restore-state-summary.js`):** the welcome file input passes a
  restore context; the preview is the decision screen and offers one explicit
  **Full restore** (no default Merge, no replace word on the new empty profile)
  with creation/app version/schema, counts, active program/current week/next
  session, custom/archived programs, routines, schedule edits, unfinished workout,
  progress-photo archive requirement and device-bound reconnection summary.
  Cancel/invalid input writes nothing; full restore validates/migrates a detached
  copy, marks `onboardingComplete`, clears the draft, preserves local photo
  metadata semantics (image bytes are not fabricated; separate photo ZIP),
  resets Health Connect connection flags while preserving its history (Garmin
  connection/credentials remain device-bound), suppresses one restored-boot
  auto-week prompt, and hands an unfinished workout to the reloaded Home as an
  optional Resume offer. No-active-plan/unknown-program backups keep no active
  plan and never activate a default; `activeProgramId` empty is preserved on
  boot (schema defaults still apply to genuine fresh installs).
- **Restore merge semantics (`js/state/import-merge.js`):** history-only or
  other selected-category merges never copy `activeProgramId`/activation
  identity (`restore-categories.js` only plans may supply it), so the active
  program/current week cannot be replaced; a full merge into an unclaimed fresh
  default profile adopts the file's plan identity/week/activation and discards
  only empty scaffolding; activations merge by id. Full restore replaces the
  whole state, preserving active program/activation/currentWeek/weekStartedAt,
  weeks (completed/partial/substituted/moved/skipped/archived), custom/archived
  programs, routines, folders, custom exercises, prescriptions/progression/
  equipment/setup preferences, deload state, body/recovery/analytics source
  history and credentials exclusions.
- **Synthetic regression evidence:** deterministic fixture
  `scripts/lib/restore-continuity-fixture.mjs` (mid-program schema-18 migration,
  partial weeks, swapped lifts, moved/extra schedule, multiple/archived programs,
  routine/setup/progression/deload, Health Connect/Garmin history, photos,
  interrupted program/one-off, no-active-plan/missing-plan and long-break
  variants); unit tests `tests/onboarding_draft.test.js`,
  `tests/restore_continuity.test.js` (including OHB archive round-trip and
  full-merge/history-only guarantees); real-browser
  `scripts/onboarding-restore-browser-check.mjs` (journey/mapping, quick start,
  draft reload, 320px/200% reflow, preview/cancel/full restore, resume workout,
  no-plan honesty, long break, history-only settings merge). Branding/caching:
  manifest/Android chrome uses Studio `#151614` with canonical icon artwork
  background `#070a12`; welcome and post-onboarding celebration use the
  canonical mark; `sw.js` precache and `js/build-info.js` regenerate for offline
  launch.

## Operating policy

The current session protocol and gates are maintained in `AGENTS.md`,
`ACCEPTANCE_CRITERIA.md` and `ROADMAP.md`. The detailed delivery ledger remains
`docs/IMPROVEMENT_ROADMAP.md`. Avoid maintaining another copy of workflow rules
here.

## Home 2.0 / Train 2.0 and Plans Studio (20 December 2026)

- **Home Today is compact by contract:** `homeTodayCardHTML` never renders the
  exercise preview list, `homeTodayWorkoutList` or toggle prescription rows; it
  uses canonical Today state, adds a facts row (exercise count, working-set
  count, labelled duration estimate) plus a 44px title link to Train details
  while secondary actions live in the anchored `•••` contextual menu (not an
  inline full-width disclosure). Completed Today stays compact without a body
  map; in-progress meta owns progress without repeating another fact. Every
  ready primary is at least 48px, compact controls are at least 44px, and rest
  cards suppress the duplicate week "Next up" line. Home keeps `previewDensity`
  as a stored legacy preference only; `normalizeUi` seeds a complete Home order
  without hiding anything and preserves Progress preferences. Weekly
  performance reuses the existing `strengthWeek` customisation id/order slot,
  derives strength volume, training duration, recorded sessions (each dated
  activity-history row; extra text names the distinct days spanned) and
  conditioning only from canonical calendar/activity owners, states
  `Through <day> · vs same point last week` for partial weeks, and gives no
  synthetic trend/sparkline without real weeks. Week overview labels count
  `N of M planned days finished` / `logged` so planned-day completion is never
  conflated with total recorded sessions; meta children shrink/wrap at 200%. Low-confidence readiness never
  shows `Limited signal` beside a precise `x/100`; it states the single signal
  basis and points to recorded signals.
- **Week overview invariants:** `buildHomeWeekOverview` uses one calendar week
  and the athlete's week-start preference; the heading combines the range with
  one completion sentence (no duplicate percentages/bars); today is selected by
  default, selecting another date is observational (no writes/starts, Today
  stable), Today's secondary detail is suppressed while non-today dates show
  concise detail, moved days show rescheduled/moved at the source and planned at
  the target, missed/finished/logged/rest labels match `weekProgressLabels`, and
  320/200% week rows scroll locally with 44px cells and no page overflow. Home
  has one History entry through the Recent activity heading; the redundant
  week-History and bottom quick-action row are gone.
- **Train preparation truth:** estimates come only from
  `estimateSessionDuration` (authored window wins; otherwise sets/rest with
  5-minute rounding; no duration for run-only/rest days) and are always
  labelled `est.`. `Preparation & targets` defaults closed; equipment/time stay
  visible in the dedicated setup line, preview rows state `Last … · Next …`
  (plan load + canonical engine suggestion), and the duplicate previous block
  is removed. Previous performance keeps display-unit weight and a
  human-readable date. `More ways to train` precedes the week rail; initial
  Train week suppresses Today detail unless explicitly selected. The
  active-workout guard must run before empty, copy or backdated starts;
  declining it changes no stored session.
- **Plans Studio tab/hero contracts:** `plans-tab` is presentation state;
  My plans shows the active hero once and never repeats the active plan as a
  list row; the hero exposes View program, Edit and `•••` only — no
  Start/Resume duplicate. Hero meta states goal/frequency without the generic
  Plans subtitle; the canonical `buildProgramProgress` owner separates duration
  elapsed (`X% ELAPSED`, `Week N of M · K of M weeks finished`, role
  progressbar; Week 1 = 0%, final week = 7/8, completed = Completed · M of M),
  program adherence (`P% · L of N sessions logged`, counting required work logged across planned due sessions; excludes
  pre-activation/future/paused time, counts skipped weeks as missed and never
  fabricates 100% on completion) and this week's finished-session completion;
  the Profile current-program card uses the same duration percentage/width and
  a labelled progressbar, and paused past runs state `Week N of M`. Equipment
  moves to detail; the seven-column schedule shows aligned weekday + short
  labels and switches via container query to a stacked full-title list (with
  Completed/Today state) at large text; saved rows distinguish
  Saved/Imported/Draft/Finished/Your plan; the header wraps its actions at
  200% and Discover kind chips wrap without page overflow.
  Discover has a header Compare entry (same compare sheet as a two-step A/B
  picker), recommendations with reasons/basis/category glyph, icon-shelf
  collections with real counts, search/filter hierarchy, removable selection
  chips (including query and Clear all), and row Save/Compare tools with
  separate metadata/detail/kit lines. Compare rows include weekly pattern,
  exercise selection, projected weekly muscle volume and progression with
  honest `—`/`Not mapped`/`Not specified` values. No recommendation/insight is
  fabricated without profile evidence; no ratings/popularity/stock imagery.
- **Detail/draft/activation contracts:** program detail projected preview is
  planning-only (protected map fed by projected credits, never completed
  evidence); future-week navigation mutates nothing. Draft plans (`no trainable
  day`) are labelled Draft in rows/detail/builder, cannot activate, hide the
  duplicate edit CTA and open the editor with a draft note. Activation
  preflight refuses drafts and states start week, training days, declared or
  undeclared equipment, retained preferences and preserved history; cancel
  writes nothing.
- **Builder contracts:** the editable header is compact (`Edit plan` eyebrow,
  wrapped name field, Focus & length collapsed 44px summary showing current
  values and staying open across re-renders). Schedule / Progression / Analysis
  are real ARIA tabs; Schedule is the default and Analysis is never forced
  below it. Schedule rows are a single vertical column with a crisp 12×18 SVG
  drag grip, readable natural-case weekday names (≥4.5:1 contrast; grip ≥3:1),
  natural-case title (no inherited uppercase), exercise/set and conditioning
  lines, right-aligned 44px `•••` day menu, and quiet compact rest rows with
  `+ Add training`; mixed strength/running content, long-title wrapping at 200%
  and accessible non-drag move/swap/duplicate/rest/routine alternatives are
  required; duplicate/move/swap/rest/routine and real drag/drop preserve
  prescriptions and are undoable. `analyseProgramDraft` is descriptive only (no
  optimal volume claims) and lives at the top of Analysis above logger preview/
  checks. Progression keeps Simple/Advanced and coach style; Simple previews
  changed/open vs completed-preserved weeks; any bulk change (Apply shape or
  Copy forward) opens a confirmation preview listing each changed week
  `before → after`, states history is never changed and Undo is offered, and
  cancels with zero writes. Weeks before the active current week are never
  overwritten by bulk changes; single-week Copy previous/deload remain
  undoable; a scope note states per-date exceptions are not stored in the plan
  template. Picker multi-select adds chosen exercises once,
  favourite/recent/custom/my-equipment chips are interactive and my-equipment
  resolves legacy boolean maps and modern profiles; result controls occupy
  aligned 44px columns.
- **Save-failure recovery:** the shared storage layer rolls back committed
  live state on a failed write. The builder must keep the failed plan draft in
  memory (`saveFailed`), expose a visible `role="alert"` unsaved banner + 44px
  Retry save, restore the last successful snapshot if the athlete discards, and
  guard close/Back and bottom navigation while failed. The guard waits for an
  in-flight save to settle before deciding, states honestly that the latest edit
  exists only in the open editor (no secondary draft storage), that closing or
  reloading discards only that edit, and that another tab should be checked
  before retrying so a newer change is not overwritten. Retry must persist the
  latest edit (including its name) and clear the failure UI.
- **Routine lifecycle:** favourite is an optional routine field (star on card),
  duplicate creates a new id/name copy, New routine copies the active plan's
  first training day, Add to active program fills the first free rest day
  and preserves active identity/current week/logged history; no routine action
  rewrites logged sets or merges routines into programs.
- **Precache & docs:** new Home/Train/Plans stylesheets are explicit precache
  `CORE` roots and offline reload must render styled Home and Discover.
  82 browser checks and 449 declared tap intents are the current documented
  facts; adding an action or check requires updating the owning registry/
  inventory first.

## Program 3.0 — refinement, automatic Garmin sync, reconciliation and enriched recap (0.29.0)

*Added 21 December 2026 for the owner-authorised Connected Athlete 3.0
program; draft branches only, no merge/deploy/tag.*

- **Refinement R:** Home's default module order is Recovery directly under
  Today, then This week and weekly performance; only the exact legacy default
  order migrates, deliberate custom orders are preserved, and Recovery mounts
  once (default mount or `#homeModules`, never both). The coach module and
  grounded Ask-the-coach chips remain available when Recovery owns the daily
  recommendation (duplicate insight line suppressed). Stale Recovery readings
  stay visible with age + refresh copy; secondary metrics remain reachable via
  All metrics; metric detail uses existing `humanInterpretation`. No competing
  score/load/source owner is introduced.
- **H1 automatic sync:** triggers are connect, cold start, foreground, online/
  visibility fallback, stale health/activity surfaces (15-minute stale gate; 5m
  surface coalescing), post-workout finish with durable bounded pending
  expectations/retries, process restart cold start, manual Sync now and 12-month
  historical import; native WorkManager (network-gated one-time + 6h periodic,
  no foreground service/polling) owns closed-app retrieval. Native metadata is
  non-sensitive; staged results are bounded (4 MiB), AES-GCM encrypted with the
  AndroidKeyStore Garmin key in `noBackupFilesDir`, read/acked transactionally
  by foreground JS (ack only after successful deterministic apply). Credentials
  and raw payloads never enter JS/state/logs/preferences/backups/artifacts.
- **H2 reconciliation rules v2:** `js/activities/garmin-match.js` is the single
  deterministic explainable matcher (thresholds high 9, medium 2, margin 3).
  Same-day-only evidence without a trustworthy timestamp is review, never auto;
  ambiguous/near-tie is review; incompatible/low is separate. Explicit user
  decisions (link/separate/ignore/unlink/relink) take precedence and persist;
  `manualSeparate`/`manualUnlink` survive backup sanitizer. Unlink/relink never
  deletes authoritative history; later standalone reconciliation removes the
  superseded standalone row only on confirmed attach. Edits merge
  non-destructively; source deletion requires a complete fetched range and keeps
  history. Pagination/rate limits/offline failures never fabricate records or
  source deletion.
- **H3 physiology:** OpenHybrid stays authoritative for exercises, sets, load,
  order, RIR/RPE, progression/PRs/volume. Recording physiology is shown once
  (primary/Training effect/chart owners) plus one linked strength-performance
  section; `completedAt` is captured only for newly completed live sets and is
  validated on import (finite positive, `c === true`), never invented for
  historical workouts. HR near sets is nearest sample ±90s with sampling/lag
  disclosure; gaps are elapsed completion gaps, not rest measurements. Recap
  shows linked/waiting Garmin summary and repaints on sync; extra recording
  measurements in Share are opt-in (default off) with provider-aware copy and
  unchanged privacy defaults.
- **State/backup:** schema remains v22; additive bounded Garmin auto-sync fields
  and `pendingRecordings` are sanitized, connection-scoped on same device and
  stripped from imported backups. No new dependency, permission, backend,
  telemetry or storage model.

## Phase 2 — personalisation and everyday training contracts (0.37.0 candidate)

- **Experience presets (`js/experience-presets.js`)** are presentation-only
  views over the existing `settings.modules` switches, `hybridTraining` and
  `settings.ui` (`home`/`progress` hidden + order). Strength/Hybrid/Running are
  immutable blueprints; `settings.experienceCustom` stores the athlete's own
  previous layout plus only the preset-owned module booleans (`running`,
  `fasting`, `recovery`). `settings.modules.health` is explicitly outside the
  preset model: presets never enable, disable or reconnect Health Connect/Garmin,
  and never rewrite provider credentials, permissions or history. Existing
  profiles without `settings.experiencePreset` are never rewritten on
  load/upgrade; they report Custom unless their untouched training config
  matches a blueprint, in which case inference is read-only. Manual
  module/hybrid or Home/Progress layout edits while a preset is active set
  `experiencePreset: 'custom'` AND refresh `experienceCustom` to that actual
  manual layout, so a stale snapshot can never overwrite recent changes.
  Selecting the already-active Custom preset is idempotent; a distinct
  **Restore previous layout** action is shown while a preset has a saved Custom
  layout. Onboarding focus derives the preset through the existing five steps
  (no extra step). Hidden modules gate background work (JS Garmin auto-sync and
  fasting nudges/ticker); native Android mirrors the explicit Health module
  switch through `HealthBackgroundGate`/`HybridHealthBridge.setBackgroundSyncEnabled`,
  cancelling Health Connect and Garmin WorkManager jobs when off and resuming
  scheduling when explicitly re-enabled. Every preset/restore keeps all
  records/History/exports. The preset chooser is on the existing Settings →
  Training → Modules page; it adds no permanent navigation tab.
- **Workout presentation (`js/workout/presentation.js`, CSS
  `html[data-workout-mode]`)** — `settings.workoutPresentation` is
  `standard` (default), `focus` or `compact`. Modes are CSS/attribute-only
  presentation over the one live cockpit: no state write, re-render, row
  creation/deletion, rest reset or calculation change on switch. Focus hides
  collapsed cards/extra chrome while keeping the current exercise, highlighted
  next set, previous-performance summary above the rows, exercise rail and rest
  dock. Compact hides secondary disclosure/diagnostics, tightens sticky chrome,
  headers and rows and keeps 44px controls so more sets/exercises fit with less
  scrolling. Switching preserves inputs, completion, paused rest state, scroll
  position and calculations at 320/390/412px and 200% text. The setting is
  available in Workout settings and Settings → Workout.
- **Direct entry and corrections** — focusing a numeric set/side field selects
  its current value so typing replaces it; Enter advances weight → value → next
  set (and independent-side weight → value → side/next row). Correcting a
  completed set still revalidates through the existing set validator; a valid
  change immediately refreshes cockpit volume/set counts/PR stamps, and an
  invalid change unticks honestly. Independent-side drafts (including merely
  choosing Separate L/R) count as user data in prescription reconciliation, so
  navigation/reload cannot resize them away.
- **Equipment-aware weight choices (`js/workout/weight-choices.js`)** read the
  active equipment profile and availability in display units: exact reachable
  plate totals within owned pair caps for a configured bar (Olympic/other
  barbell and EZ bar), dumbbell ladder (fixed or adjustable), per-exercise
  machine/cable stack when that kit is enabled, or configured band weights
  converted from canonical kilograms. Unavailable kit returns no choices;
  bodyweight/assisted rows keep their manual/assist/band controls. Set options
  renders up to four 44px chips per target for weighted rows, including
  separate Left/Right suggestion groups on independent-side rows; tapping a
  chip writes through that row input's canonical input/change weight path (one
  conversion/persistence owner), never directly into state, and manual entry
  remains. Switching equipment profiles changes future suggestions without
  rewriting logged sets, history or progression.
- **Quota fallback (`js/state.js` writeLocalNow)** — if the full non-split
  localStorage write hits `QuotaExceededError`, one retry writes the same state
  without the rebuildable `exerciseStats`/`loadMetrics` caches. Logged records,
  settings and history are never omitted; load recomputes the derived caches.
- **Demo** seeds the Hybrid preset (optional Fasting hidden) and Standard view;
  demo preference changes stay inside the isolated namespace across refresh,
  reset, exit, workout completion, service-worker update and offline reload;
  simulated Health preferences/data stay intact through preset switches.

## Phase 3 — adaptive planning and workout flexibility contracts (0.38.0)

- **Adaptive scheduling (`js/schedule/adaptive.js`)** is a pure read/plan layer
  over existing week dates, prescriptions and `weekSchedule`; it supports fixed,
  flexible/rotating and hybrid schedules, preferred/unavailable days, fixed
  commitments and optional recovery days. Preview options (complete today, move
  to date, shift remaining, skip occurrence, keep unchanged) expose availability
  and reasons. Mutations write only the existing `weekSchedule` owner on
  explicit Apply, never rewrite completed weeks/history or advance progression
  for a skipped/missed session, and snapshot before/after for Undo. Cancel/
  preview writes nothing.
- **Training environments (`js/equipment/environments.js`,
  `js/equipment-profiles.js`)** keep additive profile metadata
  (`environmentKind`, `notes`, `resistanceIncrementKg`, `exerciseSetups`,
  `preferredSubstitutions`) and temporary/persistent session selection
  (`week.equipmentByDay`, `week.equipmentTemporary`). Completed sets stamp
  `equipmentProfileId` only when profiles exist; history/load lookups separate
  stamps from a different explicit profile while treating legacy unstamped rows
  as compatible. No GPS, location permission or automatic profile rewrite.
- **Substitution engine (`js/workout/substitution-engine.js`)** ranks candidates
  deterministically from movement pattern, primary/secondary muscles, available
  equipment, training goal, familiarity/history, preferences, accepted
  substitutions and exclusions. Cards state honest match/difference reasons and
  own-history or conservative starting-weight guidance; source load is never
  copied automatically. Preferences live in `settings.substitutions`; swaps
  preserve completed set identity and support session/remaining/restore.
- **Time adaptation (`js/workout/time-adaptation.js`)** estimates prescribed
  sets, rest, warm-up/setup/transition, exercise type and completed work; the
  preview protects user pins, compounds and earlier session order, trims
  accessories/sets before dropping priority work, never increases intensity and
  refuses impossible windows with a minimum estimate. Apply records
  `week.sessionAdaptations[day]` plus set-plan changes for remaining work;
  completion marks `adapted`/`adaptationKind`/original and adapted set metadata
  through `completion-policy.js`, `session-status.js` and `exercise-history.js`.
  Restore and Undo preserve completed sets; non-matching adapted prescriptions
  are uncomparable/hold rather than a false progression result.
- **Change retention (`js/workout/change-retention.js`)** compares planned vs
  completed work, excludes temporary loads/failures/recovery/one-off changes,
  and applies explicit selected changes only to today-only, this-routine,
  future-occurrences (forking built-in programs to a personal copy) or
  remaining-programme-weeks scopes with Undo snapshots. Completed weeks/history
  are never rewritten.
- **Quick builder (`js/workout/quick-builder.js`)** generates a deterministic
  in-memory draft from time, focus, equipment, preferred type, exclusions and
  intensity considering recent load, upcoming program, favourites and history.
  Regenerate is pure and writes nothing; Start creates exactly one independent
  `session:*` week; Save creates a routine. No network/AI dependency.
- **Return after a break (`js/workout/return-to-training.js`)** uses shared
  `PROGRESSION_RETURN` thresholds and dated app-origin history (imports alone
  are not proof of inactivity), distinguishes new exercises/changed equipment,
  offers optional resume/reduce weight/reduce sets/lighter session/repeat week/
  manual adjust, respects consistency and planned deloads, stores an optional
  `returnPlan`/`week.returnAdjustments` and never rewrites program templates
  or history; no medical claims.
- **Storage/demo:** Schema remains v23. New preferences/session metadata are
  additive, normalized on boot/import validation and round-trip preserved; demo
  seeds three synthetic environments plus schedule/substitution preferences
  inside the existing isolated demo namespace. No new backend, account,
  analytics, external AI or location dependency.

## Phase 4B — daily coaching correctness contracts (0.39.0; merged PR #25)

- **One effective day.** `js/coaching/effective-day.js` (`resolveEffectiveDay`)
  is pure and read-only: it resolves program week, effective blueprint,
  retained week overrides, stamped moves/skips/rotation, cross-week move
  targets, one-offs, carryover, hybrid component split, manual/activity history,
  adapted/return/deload metadata and completion for a calendar date. It never
  writes state, schedule, program or history.
- **One day decision.** `js/brain/day-verdict.js` (`resolveDayDisposition`)
  composes effective items → focus/next action → program context → coaching
  constraints → mode/advice/progression policy. Precedence is historical/future
  → active/carryover one-off/in-progress → rest/moved/skipped → deload →
  ease-back → recover → baseline-building → train/done. Home, Today card,
  dashboard model, morning briefing, coach Q&A, notification/reminder planning,
  Train landing, cockpit status, weekly review, strength insight and week strip
  consume the shared decision instead of re-deriving precedence from weekday
  templates or a single day boolean.
- **Baseline and deload truth.** Insufficient dated load history (`hasLoad`)
  cannot be bypassed by recent RPE entries; readiness copy describes recovery
  evidence only. `resolveProgramPhase`/`isDeloadLabel` is the single phase truth
  for label, explicit flag, applied `deloadApplied` and custom classifier;
  conditional "Deload if…" rules never trigger. Progression, diagnostics,
  adaptive progression (`plannedDeload`), stall list, insights, Hybrid Score
  and risk copy agree; prescribed deload workouts still train.
- **Flexible-day and review truth.** Moved-away/skipped days are rest, not
  missed workouts; moved-in days count at their destination date; retained
  overrides/rotation/hybrid components remain separate; adapted/return flags
  carry into guidance without stacked contradictory reductions. Weekly-review
  planned-day adherence resolves through EffectiveDay (skips excluded, moved-in
  counted, overrides respected). Schema remains v23 with no new persisted field.
  Dismissal remains a pure post-computation presentation filter, not storage.
- **Tests:** `effective_day`, `effective_day_phase3`, `coaching_disposition`,
  `deload_consistency`, `phase4b_regressions` plus preserved Phase 3 and data
  safety suites.

## Studio 2.0 — design system and responsive shell contracts (0.39.0; PR #26)

- **One visual layer.** `css/studio-2.css` loads after legacy Studio/adaptive
  stylesheets and is precached via `scripts/gen-precache.mjs`/`sw.js`; it uses
  semantic tokens (`var()`/`color-mix`), one inline SVG icon family
  (`js/ui/icons.js`) and existing components. No runtime framework, dependency,
  font, network resource or stored field is added; the only interactive state is
  the ephemeral sidebar-collapse class.
- **One DOM, one state.** Mobile bottom navigation becomes a tablet rail and
  desktop persistent sidebar (with Settings category rail) using the same nodes
  and routes. History and Library use desktop master-detail (list beside open
  record/detail) and collapse to list → detail on narrow viewports. Resize,
  rotation and zoom preserve typed workout inputs, cockpit session state,
  filters, selection and open sheets without writing storage.
- **Navigation registry and Back.** `js/navigation/destinations.js` remains the
  single destination/intent registry (129 destinations, 524 action intents).
  `analyticsBackDestination`/`analyticsBackLabel` define analytics Back
  targets/labels; Recovery Trends declares its actual parent
  `progress/recovery-metrics` and labels Back to All recovery metrics. Share
  Studio observation covers `#shareStudio`, `.share-studio` and
  `.actd-share-dialog`. Tap map/`tests/studio_2_inventory.test.js` guard the
  registry.
- **Accessibility and verification.** Targets ≥44×44 (48px preferred primary
  actions), visible focus, keyboard/Escape/Back paths, state text alongside
  colour, reduced motion, 320px–3440px and 200% zoom/text reflow with no
  page-level horizontal overflow; anatomy SVG muscle shapes are documented
  separately with adjacent ≥44px region buttons. Evidence:
  `docs/design/studio-2.0/` (inventory, components, interactions, responsive,
  accessibility, gallery, verification and raw logs).


## 0.41.0 — Advanced Programming & Progression contracts

- **Canonical plans.** `js/progression/canonical-plan.js` is the only production writer of `customPrograms[].prescriptionPlan` (version 2). Conversion from legacy plans is clone-only; commit validates through M1/M2 model + `prepareSetPlanForSave`, syncs legacy day lift names (repeated blocks use `Exercise · Block N`), removes redundant legacy `prescriptions`/legacy week override maps and keeps historical weeks/floors untouched. Fresh canonical rows carry stable `blockId/setId/segmentId`, target metadata and per-set rest/tempo/effort/notes; segment structures count one working-set equivalent with segment volume once and primary-segment PR/e1RM.
- **Training maxes.** `state.trainingMaxes` is append-only and bounded (2,000 records global, 200/exercise). Records require exact exercise/setup/environment/program scope and effective date; edits append superseding records; missing/mismatched TM resolves as explicit needs-input, never 0 kg. Personal TM values/references are excluded from portable plan JSON and travel only in complete backups/merges.
- **Unified recommendation owner.** `js/progression/service.js` + `recommendation.js` wrap the deterministic evaluator for cockpit/Home/Train previews, explanation sheets, recap Why, stall/insight adapters and canonical progression timeline. It never mutates state; compatibility adapters expose legacy shapes only at the boundary; suggestions never auto-write sets/history; overrides are session-scoped to `sessionOccurrenceId`, re-evaluated for feasibility, clear on finish/discard/restart and retain original suggestion/warnings.
- **Occurrence-keyed sessions and snapshots.** `js/workout/session-runtime.js` owns `week.sessions[sessionOccurrenceId]`, `sessionSnapshots`, `sessionOverrides`, `sessionContexts`; week/day is never a snapshot/override key. Begin captures a deep-frozen resolved snapshot (setup/equipment/rounding/TM/policy) before logging; sync keeps editable `week.lifts[day]` rows and performed identities/segments aligned; finish/discard/delete/Undo keep collections coherent; copied one-off workouts clear completion/PR/setup stamps but keep editable targets.
- **Schema v24 portability and recovery.** v23→v24 migration is additive, idempotent and preserves numeric/archived/one-off weeks and legacy programmes; malformed TMs/plans are repaired/dropped with report. Import validation sanitizes TM/session/snapshot/override/context/plan shapes with bounds and local-wins merge rules; split-storage archived week slices and Android mirror include new fields generically; selected-category restore carries training maxes with plans/setup; backup coverage counts TMs/snapshots/structured sets. Old backups remain readable.
- **UI and accessibility.** New Studio surfaces (target sheet set-plan/policy/TM sections, set-plan builder, policy/deload sheets, training-max manager, Why/override sheet, progression history, reduced-training context marker) use existing Studio 3.0 tokens/components, labelled controls, live status, 44px actions, focus/Escape/Back return, reduced-motion support and verified phone/tablet/desktop/200% layouts without horizontal overflow. No new runtime dependency, backend, account, telemetry, remote media or external AI was introduced.
