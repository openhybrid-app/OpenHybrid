# Changelog

## 0.41.2 — Training Intelligence, Calculation Integrity & Unified Activity Accounting

- **Canonical activity accounting.** One authoritative path for native strength, runs, manual activities, standalone FIT imports, Garmin/Health Connect recordings, restored/merged backups, edited/reclassified activities and supplementary recordings. Each physical session has stable identity, provenance, local date, classification/subtype, duration, RPE, physiology/provider evidence, eligibility, completeness and links. Explicit links and identical recording identities reconcile once; ambiguous same-day duplicates are flagged for review, never auto-merged; multiple workouts per day are preserved.
- **Corrected load attribution.** Manual F45/HIIT/functional/cycling/motocross 45 min RPE 8 now counts 360 sRPE once (never 720), with 45 conditioning minutes and zero running minutes. Standalone imported HIIT now feeds the daily timeline, ATL/CTL/TSB, readiness/recovery context and trends consistently. Motorised sport retains physiology/sRPE while recorded distance stays out of human-powered running/cycling metrics. Load-metric memo invalidates for manual/imported edits; legacy weekly running average HR is duration-weighted.
- **F45/HIIT and conditioning.** Optional class focus (Cardio/Resistance/Hybrid/Other), high-intensity minutes from zones, imported detail RPE/notes/focus editing in place without duplicate recordings, editable title/type, contribution transparency, no fabricated strength volume from HR/class type, and a GPS-free timed conditioning recorder from Train/quick start (start, pause, resume, finish, active/elapsed time, RPE, notes).
- **Assurance and dashboard foundation.** Independent 17-case golden calculations, mixed-week golden (1,455 sRPE / 315 min), 365-day and 730-day deterministic synthetic athlete simulations, permanent regression tests, machine-readable evidence and a new real-Chromium check. Isolated 0.42 Athlete Dashboard architecture and three interactive Studio 3.0 concepts under `docs/design/athlete-dashboard-0.42/` (not shipped in runtime/precache). Schema remains v24; version 0.41.2 / versionCode 1664. See [release notes](docs/release-notes/0.41.2.md) and [release record](docs/release-0.41.2/README.md).

## 0.41.1 — Smarter Workout Logging & Interactive Maps

- **Structured volume & logger accuracy.** Structured parents count one working-set equivalent and segments once under stored conventions; conventions stay readable (`20kg each × 10`, `20kg × 10/leg`); live summaries/cards refresh immediately; independent set numbering, equipment-disambiguated rail names, canonical renamed workout names, activation-start guards, first-ever previous-best honesty and equipment-aware rounded drop-set percentages with honest actual percentage.
- **Interactive maps with explicit consent.** Offline SVG/Route-only default, Hidden mode, one-time OpenStreetMap tile consent with revoke in Settings, shared preferences across live/recap/activity maps, pace/HR/elevation/speed overlays and legends, markers, direction cues, laps, full-screen/reset and chart sync, with route-model gap/pause/outlier protection.
- **Chart geometry, cadence & grammar.** Zero readings inside plot domains, missing values as breaks, clips/clamps for plotted SVG; semantics-aware running stride→steps-per-minute normalisation retaining raw source and preserving cycling/walking/already-normalised values; count-aware UI copy.
- **Logger UX.** Multi-select picker staging/order/count/add-in-one-save with focus preservation; card working/previous volume and progress; previous-tap fill for untouched sets; interactive per-exercise volume breakdown; rest-dock accessibility/next-set advancement; purpose-built empty workout state.
- **Verification:** schema remains v24; version 0.41.1 / versionCode 1663 was merged through protected PR #41 (`6d028032`), tagged `v0.41.1` (`e8766091`), deployed to production web (Worker `54807a1b`) and published as a GitHub pre-release APK with 98 real-Chromium checks, 4,811 Node tests, Android verification and independent post-publication checksum/signature verification; physical-device and live-integration gates remain manual. See [release notes](docs/release-notes/0.41.1.md).

## 0.41.0 — Advanced Programming & Progression

- **Structured set programming.** Canonical v2 plans, per-set targets/roles/rest/tempo/effort/notes, structured drop/rest-pause/myo-rep/cluster segments, repeated block identities and percentage/training-max/relative load targets. Set plan builder, program target/policy/deload sheets, preview and analysis checks use the existing Studio 3.0 language with zero-write Cancel and Undo.
- **Unified progression engine.** One deterministic recommendation owner behind cockpit, previews, explanations, overrides, receipts, stalls and analytics adapters; policy inheritance, dated append-only training maxes, deload rules, equipment rounding/feasibility, recovery/return/deload/stall/hard-effort guards and honest held/baseline/needs-TM outcomes.
- **Occurrence sessions and snapshots.** Starting a workout mints an occurrence key and immutable prescription snapshot before logging; structured segment logging syncs performed identities; finish/discard/delete/Undo keep session collections coherent; session-scoped overrides expire on finish; optional explicit reduced-training context markers are labelled and excluded from progression evidence.
- **Truthful history and analytics.** Structured sets count one working-set equivalent with segment volume counted once, primary-segment PR/e1RM eligibility, canonical exercise identity for repeated blocks, additive CSV structured columns and a factual progression-history timeline. Legacy rows and specialised authored plans remain compatible.
- **Schema v24 and portability.** Additive migration/storage validating training maxes and canonical plans while preserving historical weeks; import/merge/restore validation, split-storage support, plan JSON structured round-trip without personal TM data, and automatic backup coverage.
- **Verification:** 96 real-Chromium product checks, full Node/static verification, Android signed build/verification and production deployment record; physical Pixel 8 Pro and live Garmin/Health Connect validation remain separate post-release manual gates. See [release notes](docs/release-notes/0.41.0.md).


## 0.40.0 — Studio 3.0

- **Studio 3.0 visual and interaction refresh.** A refactored B.1 presentation
  layer in `css/studio3.css` replaces legacy gradients, heavy outlines and
  oversized headings with flat tone-separated surfaces, compact sentence-case
  hierarchy, one teal primary action, quiet secondary controls and readable
  charts/ledgers across Home, Train, the active workout logger, Progress,
  Plans, History, Exercise Library, Recovery, Settings, onboarding and shared
  sheets/dialogs. No new runtime framework, font, remote resource, backend or
  network dependency was added.
- **Appearance & Personalisation.** Settings gains live preview, Follow
  system/Light/Dark/true-black AMOLED, neutral or tinted surfaces, twelve
  curated accent colours plus custom colour (picker, HEX validation, recent
  colours, apply/cancel and reset), Customise Home, App icon and Seasonal
  themes routes. Preferences stay device-local, work offline, adapt semantic
  colours for contrast and survive backup/import round-trips.
- **Nine original Android launcher icons.** Original, Studio, Midnight,
  Arctic, Signature Teal, Performance Blue, Stealth, Christmas and Halloween
  are available as selectable Android launcher icons. Every entry is an `activity-alias` targeting `MainActivity`
  directly; the bridge discovers disabled aliases, uses API 33+ atomic
  switching where available, verifies exactly one enabled alias, serialises
  calls and rolls back on failure. Web/PWA is explicitly preview-only.
- **Optional seasonal themes.** Off by default; optional Christmas, New Year,
  Halloween or Easter accents and restrained decoration with preview,
  subtle/festive intensity, motion controls, active-workout/GPS suppression
  and restore. Seasonal themes never change the launcher icon automatically.
- **Home readiness, pinned week and unified customisation.** Daily readiness is
  protected above Today with honest no-check-in/limited-signal states; the
  weekly calendar is pinned directly below Today; grouped Studio 3.0 controls
  and Customise Home edit one canonical `settings.ui.home.order`/`.hidden`
  source, with restore defaults and preserved Progress layout preferences.
  Removed duplicate contradictory Studio 3 Home order/hidden state.
- **Active-workout reliability corrections.** Completion uses a persistent
  identity guard (session/week/day/lift/set/side) across manual tick, one-tap
  and RIR auto-completion so re-rendered rows cannot complete twice. Typed
  drafts debounce 800 ms, flush immediately on hidden/pagehide and remain
  scoped to the captured session context; Discard cancels pending saves, blurs
  before rerender and cannot resurrect cleared drafts; Finish is guarded to
  one transition and stale drafts cannot write into another or finished
  session.
- **Terminology and branding.** English UI, navigation, settings, coaching,
  dialogs, accessibility labels and current docs use **Program / Programs**
  while preserving persisted identifiers/import keys/API contracts. The
  Home header and desktop sidebar/settings rail use the current `openHybrid`
  brand mark and wordmark; stale Studio 2.0 chrome labels are replaced.
- **Schema and data safety.** Schema remains **v23** with no migration or new
  persisted field. Existing profiles, programs, routines, equipment, history,
  backups, connected-health preferences and layout choices remain compatible;
  malformed imported Studio 3 preferences are sanitised and device-local
  launcher state is never propagated by backup.
- **Published:** PR #32 squash-merged on protected `main` as
  `50ac3672e1d8507f74803e8bebcc75eed3de35cb` (tree parity
  `745cff42973af0f2a545c959ddea4e7b8a3fcf6a` with approved candidate head
  `d90c107459b3480692c77cff3bc1d6e515370b54`); annotated tag `v0.40.0`
  (tag object `f9e3305b05be57dadd62a2a00556f440abc2934a`) targets that release
  commit. Production web at <https://openhybrid.app> deployed 25 December 2026
  as Cloudflare Worker `e5536e0f-6c23-4c21-869e-b07afb117a7c` (message/tag
  `repo-50ac3672`; previous `006386f0-1587-456f-b5a5-b0ecc0a6522b` preserved
  for rollback), runtime build `bf6a12e927efd`, service-worker cache
  `openhybrid-v122-merge-hd900c0c36b21`. GitHub pre-release **OpenHybrid
  0.40.0 — Studio 3.0** publishes `OpenHybrid-0.40.0.apk` (`4,672,477` bytes;
  SHA-256
  `86096b091878c1f4077e0e5e4d51d15d378a65bbe0c72aaf484c1fe139c4af25`) and
  `SHA256SUMS.txt`; private AAB (`5,669,270` bytes; SHA-256
  `5eed739bd21c25dba4ae1f279bfdb17f6fe5d2e9bee13b3e77ffbec6d18f81fb`)
  retained privately, never published.
- **Verification:** clean release-worktree `npm run verify` passed privacy,
  typecheck, version `0.40.0`/1660, build-id, precache, workflow, theme and
  Studio 3 evidence guards, **4,592 Node tests** and smoke; local real-Chromium
  product suite passed **94/94** checks. Exact-head GitHub checks on the
  approved PR head (three browser shards, Android verification, Web static,
  Privacy audit, CodeQL/Analyze JavaScript, Semgrep, dependency-review and
  Required verification) passed; post-merge `main` Security scanning passed;
  tag-triggered release workflow failed closed at the disabled-publication
  guard as expected. Gradle clean `testReleaseUnitTest`, `lintRelease`,
  `assembleRelease` and `bundleRelease -Popenhybrid.garminPersonal=true`
  passed; `verify-android-release.mjs --require-garmin-personal` verified
  `app.openhybrid.android` 0.40.0/1660, targetSdk 36, non-debuggable, compiled
  Garmin Personal API/Health Connect/GPS markers, certificate
  `48f2f16183534b4011c55aca641b557fd9aba3d535278d6ac62af87dbb9e0bc7` and
  embedded runtime. Connected API 36 emulator tests recorded 25 passed,
  3 design-skipped and 0 failures; signed public 0.39.0 → 0.40.0 in-place
  emulator install and same-version private acceptance compatibility passed.
  Production deployment/live verification confirmed 0.40.0 build/cache
  identity, strict CSP/security headers, canonical redirects, `/demo`, seeded
  profile reload/offline reload, no external requests or page errors and
  phone/tablet/desktop responsive layouts. See
  [`docs/release-notes/0.40.0.md`](docs/release-notes/0.40.0.md).

## 0.39.0 — Daily Coaching Correctness & Studio 2.0

- **One effective day and one shared decision (Phase 4B).** A pure, read-only
  `js/coaching/effective-day.js` resolves the real calendar date across
  programme week, phase/deload, week overrides, moved/skipped/rotated sessions,
  one-offs, carryover, hybrid components, adapted/return metadata and completed
  work. `js/brain/day-verdict.js` composes the shared disposition consumed by
  Home, Today card, morning briefing, notifications, coach Q&A, Train
  landing/cockpit, weekly review, strength insights and the Home week strip.
- **Honest baseline, rest, deload and recovery guidance.** Insufficient load
  baseline can no longer be bypassed by recent RPE entries; readiness copy
  describes recovery evidence only. Deload, rest, skipped, moved, done,
  in-progress, one-off, ease-back and recover states never emit push/primed/PR/
  high-intensity commands. `resolveProgramPhase` is the single deload truth
  shared by progression, diagnostics, adaptive evaluation, stall list, insights,
  Hybrid Score and risk copy; prescribed deload workouts still train.
- **Weekly review and flexible sessions stay truthful.** Planned-day adherence
  resolves each date through the effective day (skips excluded, moved-in
  counted, overrides respected, hybrid components separate). Adapted and
  return-after-break context is carried without stacked contradictory
  reductions. Schema remains **v23** with no new persisted fields, migrations,
  network calls or dependencies.
- **Studio 2.0 design system and icons.** Canonical typography, spacing, shape,
  flat surfaces, focus rings, reduced-motion and semantic token layer
  (`css/studio-2.css`); one inline SVG icon family replaces emoji controls. No
  new runtime framework, font or network resource.
- **Responsive shell and screens.** Mobile bottom nav → tablet rail → desktop
  persistent collapsible sidebar with OpenHybrid branding and Settings category
  rail; Home dashboard hierarchy; Train landing; active workout exercise rail/
  logging/wide-screen Session Overview; rest/pause/finish review; Progress
  analytics/recovery/running/review; Plans home/detail/calendar/editor; History
  and Exercise Library desktop master-detail; onboarding, mandatory sex gate,
  fasting, demo, share studio and shared sheets/dialogs.
- **Accessibility and rendering.** ≥44×44 targets (48px preferred), visible
  focus, keyboard/Escape/Back paths, state text alongside colour, 320px–3440px
  reflow, 125–200% zoom and 200% text with no page-level horizontal overflow;
  anatomy SVG graphic hit regions documented with the adjacent ≥44px button
  alternative.
- **Final-review fixes.** Recovery Trends now labels and returns to All
  recovery metrics (its declared parent), Share Studio observation covers both
  the session sheet and Activity share dialog, and backup-import browser
  verification waits for the scheduled reload rather than racing a fixed
  timeout (restore data-safety verified; no defect found). Tap map is clean:
  61/61 origins, 431 controls probed, 0 defects.
- **Published:** PR #26 rebase-merged on protected `main` as
  `3b16fe763897f6e899492e2533acfb58cc3ad2e6` (tree parity
  `1ebf4280d5e9f25a9d9a6d9dd8d4a46922c7fcf9` with candidate head `1e6400f0`;
  Phase 4B PR #25 merged at `ce839593`); annotated tag `v0.39.0`. Production
  web at <https://openhybrid.app> deployed 24 December 2026 as Cloudflare
  Worker `006386f0-1587-456f-b5a5-b0ecc0a6522b` (message/tag
  `repo-3b16fe76`; previous `fca03915-08a9-426c-b266-e59e94c6bcf2` preserved
  for rollback). GitHub pre-release **OpenHybrid 0.39.0 — Daily Coaching
  Correctness & Studio 2.0** publishes `OpenHybrid-0.39.0.apk` (`4,607,222`
  bytes; SHA-256
  `d4ced325a3faa1dbf0166a7794a35feacd7df673b869062dbfbd0ecaf54a73c1`) and
  `SHA256SUMS.txt`; private AAB retained. Production verification passed 29
  web assertions, 12 installed-PWA upgrade assertions, 27 release acceptance
  assertions, 81 demo assertions and 60 Phase 3 assertions.
- **Verification:** `npm run verify` passed with **4,574 Node tests**,
  build `bc550779f037b`, cache `openhybrid-v122-merge-h96727c5454dc`; Android
  Gradle tests/lint/release build passed with Garmin Personal API and project
  certificate `48f2f16183534b4011c55aca641b557fd9aba3d535278d6ac62af87dbb9e0bc7`
  (0.39.0 / versionCode `1659`, targetSdk 36, non-debuggable); connected
  instrumentation passed 21 executed tests with 0 failures (3 design-skipped
  seed/restart phases), and a signed public 0.38.0 → 0.39.0 in-place emulator
  upgrade preserved app-private/SharedPreferences markers with 0 fatal logcat
  exceptions. Signed candidate APK `4,607,222` bytes (SHA-256
  `d4ced325a3faa1dbf0166a7794a35feacd7df673b869062dbfbd0ecaf54a73c1`);
  private AAB retained, never published. See
  [`docs/release-notes/0.39.0.md`](docs/release-notes/0.39.0.md).

## 0.38.2 — Daily coaching correctness (merged into 0.39.0; no separate release)

- **One effective day / one coherent decision.** New pure, read-only
  `js/coaching/effective-day.js` resolves the real calendar day (programme week
  anchor, phase/deload, week overrides, moved/skipped/rotated slots, one-offs,
  carryover, hybrid component state, adapted/return metadata, completion) and
  `js/brain/day-verdict.js` computes the shared `DayDisposition`. Home,
  recommendation, Today card, morning briefing/notifications, coach Q&A, Train
  landing/cockpit status, weekly review, strength insights and the Home week
  strip consume the same decision instead of re-deriving precedence.
- **Baseline honesty.** Insufficient dated load baseline can no longer be
  bypassed by recent RPE entries; unknown load is never interpreted as zero
  ACWR. The building-baseline guard is neutral copy with no detraining/ramp-up
  advice.
- **No push copy on recovery/deload contexts.** Readiness-score text is
  physiology/evidence only. Deload, rest, skipped, moved-away, done, in-progress,
  one-off, ease-back and recover modes never emit push/primed/PR/high-intensity
  commands in recommendation, briefing mission, card guidance or coach answers.
- **Deload one truth.** `resolveProgramPhase` is authoritative (label, explicit
  flag, applied deload, custom classifier); conditional "Deload if…" rules never
  trigger. Progression/next-slot diagnostics, adaptive evaluator `plannedDeload`,
  stall list, strength insight, Hybrid Score and risk copy agree; prescribed
  deload workouts still train.
- **Phase 3 schedule/flexibility surfaces.** Moved-away/moved-in (including
  cross-week targets), skipped and retained per-week override states agree
  across Home/card/briefing/QA/Train/reminders/weekly review; hybrid days keep
  completed and remaining components separate; return/adaptation context is
  surfaced without stacked reductions. Weekly-review planned-day adherence uses
  effective days. No storage/schema change (schema remains v23); dismissal
  remains a pure post-computation presentation filter, not persisted.
- **Version/candidate:** `0.38.2`, Android `versionCode` **1658**, schema **v23**.
  Prepared on `opencode/phase4b-daily-coaching-correctness` and merged into
  public `main` as part of the 0.39.0 sequence; no intermediate 0.38.2 release
  was published. Physical-device acceptance remains deferred.

All notable changes to OpenHybrid are recorded here. Versions follow semantic
versioning; Android `versionCode` is explicit and monotonic in `package.json`.

## 0.38.0 — Adaptive Planning & Workout Flexibility

- **Adaptive scheduling and missed sessions.** Train → More ways to train →
  Schedule & missed sessions previews the current week from the existing
  schedule owner for fixed, flexible/rotating, hybrid, unavailable-day,
  fixed-commitment and optional recovery-day patterns. Sessions needing
  attention can be completed today, moved, shifted, skipped or kept unchanged
  with reason previews, individual edits and snapshot Undo; completed weeks
  and history are never rewritten and missed sessions never advance
  progression.
- **Training environments (gyms).** Equipment profiles gain environment kind,
  notes, resistance increments, per-exercise machine/bench/seat setup notes and
  preferred substitutions. Switch gym before or during a workout as a
  temporary this-session or persistent choice; completed sets stamp
  `equipmentProfileId` when profiles exist so explicit environments keep
  separate performance context while legacy unstamped rows remain compatible.
  No GPS or location tracking.
- **Intelligent exercise substitutions.** Ranked alternatives by pattern,
  muscles, available equipment, goal, familiarity/history, preferences,
  accepted substitutions and exclusions, with honest differences and
  own-history or conservative starting-weight guidance. Source loads are never
  automatically transferred. Session/remaining/restore, save preferred and
  exclude are supported; completed sets keep their exercise identity.
- **Time-aware adaptation.** Fit to 15/20/30/45/60/custom minutes with a
  deterministic before/after preview that protects pins, compounds and early
  order, trims accessory sets/exercises without increasing intensity, keeps
  completed work and refuses impossible windows honestly. Apply/Edit/Cancel/
  restore and Undo are included; shortened sessions are marked `adapted`
  through completion, session status and history.
- **Keep useful changes.** Optional finish-review retention for durable
  planned-vs-completed differences with today-only, this-routine,
  future-occurrences (built-in programmes fork to a personal copy) and
  remaining-programme-week scopes; excludes temporary weights, failed reps,
  recovery/health adjustments and one-off noise, never rewrites history and
  supports Undo.
- **Quick workout builder.** Deterministic local draft from time, focus,
  equipment, preferred type, exclusions and intensity, considering recent
  training, upcoming programme work, favourites and history. Regenerate without
  writing logged data, adjust/lock exercises, start exactly one independent
  session or save a routine.
- **Return after a break.** Dated app-origin evidence (imports alone are not
  proof of inactivity) with optional resume unchanged, reduce weights, reduce
  sets, lighter return session, repeat current week or manual adjust; reuses
  shared return thresholds, respects consistency and planned deloads, never
  changes programme templates/history and makes no medical claims.
- **Compatibility and surfaces.** Schema remains **v23** with additive
  `settings.schedulePreferences`, `settings.substitutions`, profile fields and
  optional session metadata, sanitized on boot/import with no migration. Demo
  includes three synthetic gyms and preferences; Studio-token sheets work at
  320px and 200% text; build `bc14e7c4b9ac0`, cache
  `openhybrid-v122-merge-h2cf91fa01dd3`, 91-check browser inventory and 524
  declared navigation intents.
- **Published:** PR #22 merged on `main` as
  `e4b2689ababd048aa3fd688b799a137d19ff9bb8` (squash; tree parity
  `c3717de5a8d2127e4229667096dc3a03aab3fc91` with approved head
  `8f7b2ee41493634cb68e0bdccf2c5d8c8cac21ef`); annotated tag `v0.38.0`.
  Production web at <https://openhybrid.app> deployed 24 December 2026 from
  `main@e4b2689a` as Cloudflare Worker version
  `fca03915-08a9-426c-b266-e59e94c6bcf2` (tag `repo-e4b2689a`; previous 0.37.1
  Worker `4cc86a31-d65e-4b9f-9960-9e56b6dcad72` preserved for rollback).
  GitHub pre-release **OpenHybrid 0.38.0 — Adaptive Planning & Workout
  Flexibility** publishes `OpenHybrid-0.38.0.apk` (`4,555,480` bytes; SHA-256
  `9af5c85b0ff8fa1a842d6f6c7dc0053a6e7941e0bd5db13a93910794d9d1d984`) and
  `SHA256SUMS.txt`; the AAB (`5,546,703` bytes; SHA-256
  `a5fd7a10dda38ced484e8acf32c1b20266789b9d5d14387403bf52b33d381c3a`) is
  retained privately and never published. Release notes:
  [`docs/release-notes/0.38.0.md`](docs/release-notes/0.38.0.md); design and
  verification evidence:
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
