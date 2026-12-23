# Changelog

All notable changes to OpenHybrid are recorded here. Versions follow semantic
versioning; Android `versionCode` is explicit and monotonic in `package.json`.

## 0.38.0 — Adaptive Planning & Workout Flexibility (unreleased candidate)

*Candidate on `opencode/phase3-adaptive-planning`; not merged, tagged,
deployed or published. Public web and Android beta remain 0.37.1 / 1655.
Schema remains v23 with additive settings/session metadata only.*

- **Adaptive scheduling.** Schedule & missed sessions previews the current
  week from the existing schedule owner for fixed, flexible/rotating, hybrid,
  unavailable-day, fixed-commitment and optional recovery-day patterns.
  Sessions needing attention offer complete today, move, shift, skip or keep
  unchanged with reason previews and snapshot Undo; no silent rescheduling,
  progression advance or completed-week rewrite.
- **Training environments.** Equipment profiles gain environment kind, notes,
  resistance increments, per-exercise machine/bench/seat setup notes and
  preferred substitutions. Switch gym before/during a workout as temporary or
  persistent; completed sets stamp `equipmentProfileId` when profiles exist so
  performance history separates explicit environments while keeping legacy
  unstamped rows compatible. No GPS/location tracking.
- **Intelligent substitutions.** Ranked alternatives by pattern, muscles,
  available equipment, goal, familiarity/history, preferences and exclusions
  with honest differences and own-history/starting-weight guidance; never
  auto-transfers source load. Session/remaining/restore, save preferred and
  exclude; completed sets keep exercise identity.
- **Time-aware adaptation.** Fit to 15/20/30/45/60/custom minutes with a
  deterministic before/after preview that protects pins/compounds/early order,
  trims accessories/sets without increasing intensity, preserves completed
  work and refuses impossible windows honestly. Apply/Edit/Cancel/restore and
  Undo; shortened sessions are marked `adapted` through completion, status and
  history.
- **Keep useful changes.** Optional finish-review retention for planned vs
  completed differences with today-only, this-routine, future-occurrences
  (built-in programmes fork to a personal copy) and remaining-programme-week
  scopes; excludes temporary/failed/recovery/one-off noise, never rewrites
  history and supports Undo.
- **Quick builder.** Deterministic local draft from time, focus, equipment,
  preferred type, exclusions and intensity, accounting for recent training,
  upcoming programme, history and preferences; regenerate without writing
  logged data, edit/lock, start exactly one independent session or save a
  routine.
- **Return after a break.** Dated-app-origin evidence (not imports alone) with
  optional resume, reduce loads/sets, lighter session, repeat current week or
  manual adjust; reuses shared return thresholds, respects consistency and
  deload state, never changes programme templates/history or makes medical
  claims.
- **Compatibility and surfaces.** Additive settings (`schedulePreferences`,
  `substitutions`), sanitized on import/boot; demo includes three synthetic
  environments and preferences; Studio-token sheets accessible at 320px and
  200% text; build `bc14e7c4b9ac0`, cache
  `openhybrid-v122-merge-h2cf91fa01dd3`, 91-check browser inventory and 524
  navigation intents. Release notes:
  [`docs/release-notes/0.38.0.md`](docs/release-notes/0.38.0.md); evidence:
  [`docs/design/phase3-adaptive-planning.md`](docs/design/phase3-adaptive-planning.md).

## 0.37.1 — Personalisation & Workout Views hotfix

- **Standard workout header containment:** long target diagnostics on a
  routine-started one-off session (which can include a long session
  identifier) now shrink and wrap inside the exercise card header. The 44px
  superset and exercise-settings controls stay visible inside the card at
  320px, 390px and 412px widths and at 200% text scaling. Added real-Chromium
  regression coverage across those widths.
- No change to workouts, calculations, stored schema, presets, Custom layouts,
  health integrations, background schedules or backup formats. Version 0.37.1
  / Android versionCode 1655; 0.37.0 remains preserved on tag `v0.37.0`.
- **Published:** production web deployed to <https://openhybrid.app> at 0.37.1
  (Worker `4cc86a31-d65e-4b9f-9960-9e56b6dcad72`, build `ba2bbe8b8eaf8`, cache
  `openhybrid-v122-merge-hf5c6c8f11e35`);
  annotated tag `v0.37.1` on `main`; GitHub pre-release **OpenHybrid 0.37.1 —
  Personalisation & Workout Views (0.37.0 hotfix)** with signed Garmin-enabled
  `OpenHybrid-0.37.1.apk` (`4,461,352` bytes; SHA-256
  `7f32b3c3555a0fb7dc0fb1242dcdb7fe8a50ebed116ce884f4b31dad1b161861`) and
  `SHA256SUMS.txt`; AAB retained privately. Release notes:
  [`docs/release-notes/0.37.1.md`](docs/release-notes/0.37.1.md).

## 0.37.0 — Phase 2 personalisation & everyday training

- **Strength, Hybrid, Running and Custom experiences:** four training presets
  over preset-owned module switches, the Hybrid presentation flag and
  Home/Progress cards and order, selectable in Settings → Training → Modules or
  derived from onboarding focus. Presets are independent of connected Health,
  Garmin and provider state; manual module/card changes refresh the saved
  Custom snapshot and move to Custom; active Custom selection is idempotent;
  existing 0.36.1 profiles receive no forced preset; added distinct **Restore
  previous layout** action.
- **Independent connected-health controls:** Health disablement is preserved
  across presets, and native Android background scheduling/workers for Health
  Connect and Garmin are gated off and resumed by the Health module switch
  without changing credentials, permissions or history.
- **Standard, Focus and Compact workout views:** presentation-only modes over
  one live session; Focus keeps only the current exercise, next set,
  previous-performance summary and rest dock; Compact tightens chrome and rows
  while keeping inputs, completion, previous values and rest available;
  switching mid-workout preserves entries, completion, paused rest, scroll,
  and calculations across 320/390/412px and 200% text.
- **Equipment-aware weight suggestions and direct logging:** Set options
  suggests achievable weights from configured bars/plates (including EZ),
  dumbbells, cable/machine stacks and bands in display units, with separate
  Left/Right suggestions for independent sides; manual entry remains;
  select-on-focus/Enter numeric entry, independent-side draft preservation,
  completed-set corrections and immediate totals/PR refresh.
- **Backup/restore continuity:** restored profiles preserve preset, saved
  Custom snapshot, workout presentation and health preferences alongside
  existing records, equipment and measurements.
- **Production web 0.37.0 / Android beta 1654:** deployed to
  <https://openhybrid.app> with strict CSP/security headers and no Cloudflare
  Web Analytics beacon reference on `/` or `/demo`; Cloudflare Web Analytics
  injection disabled by the owner. `/demo` retains the 0.36.1 canonical
  service-worker offline-reload fix and shows the new experiences and views.
  Signed Garmin-enabled `OpenHybrid-0.37.0.apk` (`4,461,204` bytes; SHA-256
  `5c0bba3a4dc600ce92272fd8decb09ade405b862f97cfcf20a1d447dbe338964`) published
  as GitHub pre-release `v0.37.0` and preserved unchanged; private AAB retained
  and never published. Release notes are in
  [`docs/release-notes/0.37.0.md`](docs/release-notes/0.37.0.md).

## 0.36.1 — Phase 1 hotfix: production `/demo` offline shell

- **Production `/demo` service-worker fix:** Cloudflare canonicalises
  `/index.html` to `/` with a 307; the cached index alias is a redirected
  Response that Chromium refuses to replay for navigation. The `/demo` shell
  now prefers the non-redirected canonical root cached response (with a clean
  fallback), so production reloads and offline launches work. Browser check
  mirrors Cloudflare canonicalisation. Version 0.36.1 / versionCode 1653.

## 0.36.0 — Phase 1 reliability and interactive public demo

- **Public interactive demo (`/demo`):** Welcome `Try demo` and the clean
  shareable `/demo` URL boot a populated fictional athlete with no onboarding.
  All demo state is isolated in per-tab namespaced localStorage/sessionStorage
  and IndexedDB; real profiles, routes/photos and cached state stay untouched
  across tabs, reload, Reset demo, Exit demo and Get started. Real native
  bridges, connected services, live GPS, backup/import/export, data reset and
  external network writes are disabled; the persistent Demo mode indicator and
  sheet explain the sample data and offer reset/exit. Includes deterministic
  16-week hybrid history, archived activation, runs/routes, wellness/readiness,
  measurements, photos, routines, preferences and simulated-provider labels.
  Demo code is lazy-loaded only for `/demo`; the service worker serves the shell
  offline for `/demo`.
- **Dependencies:** dev-only `jsdom` upgraded to 28.1.0 (`parse5` 8.1.1),
  resolving the high-severity parse5 advisories; `npm audit` reports 0.
- **Release workflow:** signed GitHub Releases publish only the universal APK
  and `SHA256SUMS.txt`; the AAB is verified internally but remains private.
- **Production headers:** `_headers` delivers the CSP (including
  `frame-ancestors 'none'`) and security headers at the edge; the redundant
  meta `frame-ancestors` directive was removed. `_redirects` serves `/demo`.
- **Verification:** dedicated deterministic dataset tests, real-Chromium demo
  isolation/interaction/offline check, workflow failure-injection coverage and
  refreshed release documentation.

## 0.35.0 — Settings 4.0 (public beta, 23 December 2026)

- Rebuilt Settings around a Profile summary card at the top of the landing, a
  local search over the 13-page information architecture, six category rows
  with live summaries (Training, Connected apps, Notifications, Appearance,
  Data & privacy, About) and a quiet Your data panel linking to Data & backup.
- Rebuilt Profile as a dedicated editor: hero summary, compact Current Program
  card, Identity, Body, Training goal and History & measures groups, with the
  existing local avatar/weigh-in/measure and lift-target destinations.
- Added a direct keyboard numeric input system (`js/settings/numeric.js`,
  `numberControl`/`dateControl`): text fields with decimal/numeric inputmode,
  visible unit labels, Enter/blur commit, Escape cancel/revert, inline
  `role="alert"` validation, and no silent zero for empty/incomplete drafts.
  Covers height, body/target weight, weight-rate goal, progression step, rest
  alert volume, Health Connect step goal, equipment bar/band weights and native
  date inputs; metric/imperial display and feet/inches height conversion still
  store canonical centimetres/kilograms once at the existing boundary.
- Split Progression out of Workout into its own focused Training page
  (`training.progression`) while preserving legacy routes, stored keys and
  backup/restore continuity.
- Retained Studio tokens/components and the existing offline, privacy,
  validation and Android asset contracts; added numeric, component, regression
  and real-browser coverage plus before/after screenshots.
- Second independent refinement pass: single-leaf categories (Notifications,
  Data & privacy, About) open directly from the landing while compatibility
  category hashes still render; the installed-version panel moved into About.
  Session length and default fast are direct numeric fields; rest tiers use
  validated `m:ss` entry with Enter/Escape/focus restore; native reminder times,
  threshold pace, band weights, plates, dumbbells, stacks and pair counts
  reject invalid drafts without overwriting stored data and expose units.
- Equipment now uses a compact two-column selectable grid (one column narrow)
  with full-width long-value fields and odd-row spanning; connected services
  give platform-aware availability with no dead Connect controls, show provider
  errors once, omit Delete at zero readings and remove duplicated empty-state
  copy. Notifications group permission/status and request permission from the
  master switch; Data & backup hides previous-import actions until a copy
  exists and trims dense notes while preserving archive/photo-ZIP wording.
- Search now ranks literal setting labels above page keyword matches, removes
  duplicated Profile paths and surfaces Garmin Connect, Health Connect and
  Activity matching as module-gated provider results. Exercise options/favourites
  open the Exercise Library, muscle priorities opens the Volume Guide, and
  leaving Settings closes the overlay before History/library/analytics opens.
- Expanded numeric/component/regression/browser coverage for these behaviors
  and refreshed the before/after/final screenshot set and standalone gallery.
- **Published:** owner-approved Settings 4.0 public beta on 23 December 2026
  — production web deployed to `https://openhybrid.app` at 0.35.0 (build
  `b71e4d69ab116`, cache `openhybrid-v122-merge-h2f7d9bc8ffea`); annotated tag
  `v0.35.0` on `main`; GitHub pre-release **OpenHybrid 0.35.0 — Settings 4.0
  Public Beta** with signed Garmin-enabled `OpenHybrid-0.35.0.apk`
  (`4,418,662` bytes; SHA-256
  `2544a9876b01ef7d39a772a1f9f4c88d02d0632a7f3ec0cd475b54badbc3aee1`) and
  `SHA256SUMS.txt`; the signed AAB remains private. Release notes and known
  beta limitations are in [`docs/release-notes/0.35.0.md`](docs/release-notes/0.35.0.md).

## 0.34.0 — Onboarding 2.0 and complete backup restoration continuity

- Rebuilt first-run onboarding on the Studio surface: canonical H-mark welcome,
  about-60-second five-step journey, explicit multi-interest focus mapped to
  existing goals, training/equipment/body-goal personalisation, starter plan
  recommendation, optional units/weigh-in and optional morning briefing, plus
  a quick-start path that still requires the explicit profile and Sex choice.
- Answers persist in a bounded local draft across interruption/reload; Back
  preserves inputs and returns focus to the step heading; finishing clears the
  draft and lands on an honest first-run Home. No schema change, account,
  network, analytics or new dependency.
- Welcome restore now previews the complete backup before commit: creation
  date/version, counts, active program/current week/next session, custom and
  archived programs, scheduling changes, photo archive requirement and
  device-bound reconnections. Full restore is the explicit action; invalid or
  cancelled restores touch nothing.
- Complete restore preserves active program/activation identity, current week,
  schedules, partial/modified/substituted/rescheduled sessions, personal and
  archived programs, routines, custom exercises, setup/progression/equipment
  preferences, deload state, records and history; marks onboarding complete,
  offers to resume an unfinished workout, does not activate a default plan for
  no-active-plan backups, and never advances a week merely because time passed.
- No-active-plan backups stay no-active-plan; Health Connect/Garmin history
  restores without claiming device connections or credentials; history-only
  merge never replaces the active program or current week.
- Updated web manifest/Android chrome colours to Studio dark and kept the
  canonical icon artwork background; onboarding welcome/celebration use the
  canonical H mark instead of the retired bolt/emoji chrome.
- Published **OpenHybrid 0.34.0 — Public Beta**: signed Garmin-enabled Android
  APK (`versionCode 1650`) and `SHA256SUMS.txt` attached to GitHub pre-release
  `v0.34.0`, with the signed AAB retained privately; production web app
  deployed to `https://openhybrid.app` at 0.34.0. Release notes and known beta
  limitations are in [`docs/release-notes/0.34.0.md`](docs/release-notes/0.34.0.md).
  Physical Pixel acceptance and live Garmin/Health Connect checks are deferred
  to post-release testing; no Play Store listing exists.

## 0.33.2 — optional support, contact channels and documentation accuracy

- Added a single support configuration source in `js/support.js` for the
  owner-approved public channels: documentation, GitHub bug/feature reports,
  support@openhybrid.app, security@openhybrid.app, source code and the verified
  optional Ko-fi page `https://ko-fi.com/openhybrid`.
- Settings → About now groups App build info, **Help & support**, **Support
  OpenHybrid** and Diagnostics using existing Studio components. External rows
  carry an external indicator; email rows offer Email and Copy actions; Android
  opens mailto links in an email app and copies the address as a fallback when
  none is available. No widgets, scripts, tracking, payment processing, new
  permissions, stored state, prompts, reminders, tiers or personal identifiers
  were added.
- Added `.github/FUNDING.yml` for GitHub's native Ko-fi funding button, a local
  SVG README support link, [SUPPORT.md](SUPPORT.md), official contact channels
  in README/SECURITY/CONTRIBUTING/privacy documents and issue chooser, and
  matching organisation-profile support.
- Corrected the public written-guide count to 185 and removed a stale Supabase
  reference from the Android manifest comment. No schema, workout, persistence
  or network behaviour changed.
- Private Garmin-enabled 0.33.2/1649 acceptance candidate built locally for
  physical testing only; public Android distribution remains paused.

## 0.33.1 — security hardening

- Hardened trusted snapshot restore and settings path traversal against
  prototype-setting keys; added regression tests.
- Replaced dynamic console format strings with literal, argument-separated logs.
- Bounded Android vault envelope decoding and pinned GCM IV length; retained
  provider-generated random IVs and stored-per-envelope IVs.
- Added narrowly scoped, rule-specific Semgrep justifications for reviewed
  escaped-regex, launcher/permission-protected activity and GCM patterns.
- No schema, feature or product-direction changes. Production web deployment
  updated to 0.33.1 (build `b66b9efbf6ee6`); Android versionCode is 1648 and
  public Android distribution remains paused.

## 0.33.0 — migration baseline

### Workout Experience 3.0
- Focused active-workout cockpit with current/next set, previous results,
  suggested load, rest controls and fast set logging.
- Pause/resume across active timer, rest countdown and logging controls, with
  persisted paused state, active vs paused time accounting and native Android
  Pause/Resume notification actions.
- Canonical workout finish review and History detail; inline RIR/RPE including
  RIR 0, independent left/right sides, invalid-effort refusal and set editing.
- Native Android workout/rest notifications, rest alerts, system chronometers,
  Add 30/Skip/Return actions, privacy visibility and Android 16 Live Updates
  promotion with fallback.

### Settings 3.0
- Seven clear categories, local search with anchors/previews, clearer
  notification preferences, preserved stored preferences and retired-route
  redirects.

### Plans 3.0
- Weekly training calendar with move, skip, postpone, copy and Undo.
- Executable workout copies with independent snapshot targets, edit-copy and
  start/finish flow.
- Independent per-week day layouts with week-scoped editing, reset to template,
  duplicate layout and apply to later weeks.
- Configurable progression precedence: prescription > workout/day > programme >
  exercise > global > built-in Double, using the same explainable engine.
- Lightweight manual hybrid activity logging, History lifecycle, training-load
  and plan analytics, explicit imported-activity matching and schema v23.
- Complete plan analytics including copies, manual conditioning actuals,
  exercise frequency, estimated vs logged outcomes and block summaries.

### Data, integrations and privacy
- Additive schema v23 migration preserving existing data; validated import,
  merge, encrypted backup/restore and Undo.
- Native GPS run recording, FIT activity import/detail, Health Connect read-only
  support for selected fields, recovery intelligence and hybrid training load.
- Optional Garmin Connect Personal API bridge in Android builds, using each
  user's own key with Android Keystore encryption and no OpenHybrid backend.
- Fresh repository identity: `app.openhybrid.android`, privacy-neutral signing,
  explicit deterministic versionCode and sanitized public project metadata.
