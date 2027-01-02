# openHybrid — maintainer handoff

*Current baseline snapshot: 30 December 2026.*

## 0.43.0 — The Personal Athlete OS (owner-approved; M0 corrected + M1 implemented on draft branch)

Owner approval of the consolidated 0.43.0 scope was given after independent M0 review (2 January 2027); M0 review corrections R1–R4 and decisions D1–D19 are recorded in `docs/design/athlete-os-0.43.0/M0-REVIEW-CORRECTIONS.md` and `18-risks-and-owner-decisions.md`. The M0 package (research, architecture, isolated interactive prototype, real-browser gallery and verification) lives in `docs/design/athlete-os-0.43.0/`. Integration branch `opencode/0.43.0-athlete-os` (draft PR #49) remains stacked on the frozen 0.42.1 candidate branch until PR #48 is squash-merged; reconciliation is documented in `docs/design/athlete-os-0.43.0/RECONCILIATION-0.42.1.md`. M1 personalisation is implemented on `opencode/0.43.0-m1-personalisation` (branch stacked from the corrected M0 head `59c4ec36`): personal local backgrounds (`HybridAppearanceDB`), dashboard presets/undo/card size/greeting/quick actions, compact density, 12 Android icons with opt-in seasonal automatic switching, settings search/rows and additive v24 validation (no schema bump). Package version is **0.43.0** / Android `versionCode` **1667** (D16). Evidence is in `docs/design/athlete-os-0.43.0/M1-PERSONALISATION.md` and `docs/design/athlete-os-0.43.0/m1/gallery/index.html`. M1 is stopped for independent review; M2–M7 are not started. The frozen 0.42.1 candidate below is unchanged and not merged, deployed, tagged or released.

## Draft candidate · 0.42.1 Critical UX remediation, notification reliability and workout audit (not merged)

Branch `opencode/remediation-0.42.1` from public `main`
`f2dc9a42da3a3fd538859f6a95a479787df5ae84` (draft PR #48). Version **0.42.1**,
Android `versionCode` **1666**, schema **v24 unchanged**. Final code commit
`84afdfd732ea5ec4b84f174f119e85af20f1c57e` builds on the reviewed R1–R3
baseline `6420af27077e4208af3f727d27d95c9cbb9bd044` and adds the Android
notification-return fixes D22–D26 (WorkoutReturnGate integration, History/
Settings close and scroll restoration, stale finish/discard landing, cold-start
bootstrap queue, duplicate render/state-write removal). Local verification:
`npm run verify` (5,012 tests), 104/104 Chromium inventory, contrast/performance/
tap-map audits, Android 109 unit tests / lint 0 errors / 29 instrumentation
tests, signed release identity verification, signed in-place public 0.42.0→
0.42.1 upgrade preserving a 513,209-byte byte-identical synthetic athlete
mirror, 37-check real Android WebView notification/workout audit and refreshed
28-capture Android WebView gallery. Private candidate directory
`OpenHybrid-Private-Migration/candidate-0.42.1-1666-workout-return/` (APK
`5,154,421` bytes SHA-256
`5e7a3737c955db990bb2b13445938d05e9349e811e308a87d731945818dbfe48`; AAB
`6,158,727` bytes SHA-256
`0f686ea2e9217087899349227c3c296b2af9afbc5ea35dce5a7406504a05c77d`; build
`b2f1389d60cd6`, precache `openhybrid-v122-merge-h9551a30cf0dc`). Full audit,
defect register, feature parity, navigation/layout measurements, restored
Analytics reports, indexed gallery, journey/calculation/Android audit evidence
and deferred manual gates are in
[`docs/design/athlete-dashboard-0.42.1/`](docs/design/athlete-dashboard-0.42.1/README.md).
This is a draft PR only — do not merge, deploy, tag or publish without owner
review. Physical Pixel 8 Pro acceptance remains an outstanding owner gate.
## Current baseline · 0.42.0 (versionCode 1665, schema v24) · 30 December 2026

**Released, deployed, tagged and publicly published.** Release title
**OpenHybrid 0.42.0 — Athlete Dashboard**; protected PR #46 squash merge to
`main` at `b9caeeaedeca5c16a23a85d497e6d12d7f9b4d7a` (approved head
`e9284f43da01f4de58218fac1e9ee51c53fcedf4`; resulting tree
`5a2294b52073014dd0f9c1a9ddb9bc51fc25211f` matches the approved head tree);
annotated tag `v0.42.0` (tag object `523e919252e82b0d02dac5d37405eb58b4e2532f`). Public version **0.42.0**,
Android `versionCode` **1665**, schema **v24 unchanged**, internal build
**`b55954c7f0338`**, service-worker cache
**`openhybrid-v122-merge-h52cfaeb4241d`**.

- **Delivered — Athlete Dashboard.** Personalised Today with Training Brief,
  Why and readiness against a 28-day baseline; seven-day activity strip with
  explicit state/icon/duration/multi-session detail; configurable performance
  indicators/cards; five-item navigation (`Home · Train · History · Analytics ·
  Plans`) with exact-record History, four-tab alternative and preserved
  Progress IDs/links/notifications/active resume/Back; nine-area Analytics
  (Overview, Strength, Load, F45 & Conditioning, Running, Recovery, Body,
  Motorsport, Consistency) with range presets/custom dates/previous-next-latest,
  selectable series, aligned previous-period comparisons, readable measured
  charts, tables/method notes, point drilldown and focus/Back restoration;
  interactive front/back muscle map with direct/indirect credits and
  contributing exercises; actual rep goals evaluated from qualifying observed
  working sets with estimated 1RM separate and legacy numeric `prGoals`
  read-only; fresh-install New default, existing-install Classic with
  dismissible once-only introduction, immediate reversible switching and
  `/demo` New by default; portable goals/layout transfer with explicit opt-in
  layout restore and reset preserving training/goals; strict fail-closed
  strength-goal validation (R16–R18) rejecting booleans/arrays/objects/blanks/
  malformed numeric strings across replace, merge, portable transfer, archive/
  snapshot, Android mirror/bridge, split storage, rollback and boot while
  preserving valid numeric strings and missing-optional semantics. Schema
  remains v24; no backend/account/cloud/telemetry/remote font/media or new
  runtime dependency.
- **Preserved accounting/training contracts.** 2,502.5 kg / 60 reps / 5
  structured working-set equivalents (or 6 ordinary sets), 400 kg
  independent-side example, 640 kg structured drop example, actual vs estimated
  goal separation, F45 45 min RPE 8 = 360 sRPE once, mixed-week golden 1,455
  sRPE / 315 minutes / 6 sessions, unknown effort stays unknown, motorsport
  distance excluded from human-powered totals, FIT cadence semantics and chart
  clipping, backup/restore/merge and device-local preference/map-consent
  boundaries.
- **Release artifacts.** Public GitHub pre-release
  <https://github.com/openhybrid-app/OpenHybrid/releases/tag/v0.42.0> publishes
  only `OpenHybrid-0.42.0.apk` (`5,134,827` bytes; SHA-256
  `38ca64e493d11453e3c03ea116bee484a92967e4da93677638345ff8f684df4a`) and
  `SHA256SUMS.txt`; the signed AAB (`6,138,454` bytes; SHA-256
  `b84dc74881e60e82b5f58e7a33521a9e60035ac3399f5adbb1bbb673a0fe47ac`) remains
  private and is never published. Certificate SHA-256
  `48f2f16183534b4011c55aca641b557fd9aba3d535278d6ac62af87dbb9e0bc7`;
  package `app.openhybrid.android`, 0.42.0/1665, minSdk 26, targetSdk 36,
  non-debuggable release, Garmin Personal API bridge compiled in. Independent
  fresh download confirmed checksum agreement, size, signature and
  release-artifact verification.
- **Production web.** Cloudflare Worker `openhybrid` version
  `0f73d73d-d425-4e69-8eae-1b2831f16662` deployed from
  `openhybrid-app/OpenHybrid@b9caeeaedeca5c16a23a85d497e6d12d7f9b4d7a`
  (`repo-b9caeeae`); previous 0.41.1 Worker
  `54807a1b-26cf-46a2-b3c5-b063060bcab0` preserved for rollback. Live production
  checks confirmed version/build/cache, exact CSP/security headers, canonical
  redirects, manifest/icons, all 611 required precached assets matching the
  clean release staged bytes (6 optional assets 200), fresh install/offline
  reload, in-place PWA 0.41.1→0.42.0 upgrade preserving synthetic history/active
  program/preferences/goals/notes/schema and introducing Classic safely,
  fresh-install New default/existing intro/Classic reversibility/demo New,
  dashboard/analytics/personalisation/states, training-integrity goldens,
  actual-vs-estimated goals, F45/unknown/motorsport/cadence, R16 rejection and
  backup merge boundaries, active resume/notification return and map consent/
  cancel/attribution/revocation/offline fallback with zero external requests
  before consent and only exact standard OSM tile URLs after consent.
- **Verification.** Exact-head PR #46 checks on `e9284f43` passed Required
  verification, Privacy audit, Web static verification, Android verification,
  Browser shards 1/2/3, CodeQL/Analyze JavaScript, Semgrep and dependency
  review (run `52631189733`). Clean release worktree `npm ci` + `npm run
  verify` passed (5,000 Node tests, schema v24, build/cache checks, guards and
  smoke). Local real-Chromium inventory **103/103** (0.42.0 baseline; 0.42.1 candidate inventory is **104** — see the candidate section below). Android candidate
  verification: unit 99/99, lint 0 errors/88 warnings, instrumentation 29 tests
  0 failed with 3 manual seed/restart gates then 5/5 PASS, signed in-place
  upgrades public 0.41.1/1663 and private 0.41.2/1664 → 0.42.0/1665, debug
  upgrade, WebView dashboard/nav/History/Resume/Back and release artifact
  verification PASS. Tag-triggered release workflow run `52663553149` failed
  closed at the disabled publication guard as designed; publication used the
  owner-authorised local pre-verified signed artifact path. PR #44/#45 closed as
  superseded preserving branches/history; PR #46 merged. Release record:
  [`docs/release-0.42.0/README.md`](docs/release-0.42.0/README.md) and
  [`docs/release-notes/0.42.0.md`](docs/release-notes/0.42.0.md).
- **Post-release owner manual gates (not claimed complete):** physical Pixel 8
  Pro acceptance (hardware sensors/permissions/alarms, launcher timing/
  shortcuts, background GPS/Health Connect/notification behaviour), live
  Garmin Connect Personal API/Health Connect validation, and privacy/terms
  review before any store submission. Emulator/browser checks prove software
  contracts, not physical-device behaviour. R0 external reference archive
  remains missing/HTTP 401; no parity claim.
- **Provisional future directions (not implemented in 0.42.0):** 0.42.1
  personalised visual experience; season planning and long-term athletic goals;
  connected health data centre; nutrition and body composition; optional
  self-hosting and cross-device synchronisation; explainable personalised
  coaching. Await owner feedback before commencing 0.42.1.

## Historical · 0.41.2 source baseline (merged to main, never publicly released)


Branch `opencode/training-integrity-0.41.2` starts from the 0.41.1 public
baseline without merging, tagging, deploying or publishing. It delivers the
Training Intelligence, Calculation Integrity & Unified Activity Accounting
corrections: canonical activity accounting, A1/A2/A3 defect fixes,
F45/HIIT/conditioning support and timed quick start, independent golden and
synthetic assurance, a new real-Chromium check, and the isolated 0.42 Athlete
Dashboard architecture/design concepts. Version mirrors are 0.41.2 / Android
versionCode 1664; schema remains v24. Release record and verification evidence
are in [`docs/release-0.41.2/`](docs/release-0.41.2/README.md); design concepts
are in [`docs/design/athlete-dashboard-0.42/`](docs/design/athlete-dashboard-0.42/README.md).
The published baseline remains 0.41.1 (1663) below until owner review/merge.

## Historical baseline · 0.41.1 (versionCode 1663, schema v24) · 27 December 2026

**Merged, deployed, tagged and publicly released.** Release commit
`6d028032751c94b6e9bddcae2c0c2f0d348eaaee` (protected PR #41 squash merge from
approved head `7ba34dae16fb3a70d0971f2284c8ff382e2bf674`; tree parity
`707bf922bf3ca7cf1c4935308ad4261ab1bd3a59`); annotated tag `v0.41.1` (tag object
`e8766091c8a206353422749c3e482e4aff26b2e7`). Public version **0.41.1**, Android
`versionCode` **1663**, schema **v24**, internal build **`bfc85cd3787b0`**,
service-worker cache **`openhybrid-v122-merge-he5aedd9fc4f7`**.

- **Smarter Workout Logging & Interactive Maps.** Delivered honest structured
  working-volume accounting (structured parents count as one working-set
  equivalent and completed segments count once under stored conventions;
  warm-ups/assistance/bodyweight/partial sides stay separate), readable
  convention-preserving summaries and count-aware copy, immediate live card and
  total refresh with per-card working volume/previous volume/progress,
  independent warm-up/working set numbering, equipment-disambiguated exercise
  rail names, equipment-aware honest drop-set rounding, first-ever previous-best
  honesty, renamed-identity retention and activation-start guards. Logger UX:
  multi-select picker staging/reorder/remove/clear with one-save add,
  previous-cell fill for untouched sets, interactive per-exercise volume
  breakdown with jump-to-card plus Finish/History/historical explanations,
  independent warm-up/working rest tiers, configurable final-set rest
  suppression, accessible rest-dock context, structured-segment rehydration and
  purpose-built empty-workout actions.
- **Consent-gated interactive maps.** Offline SVG/Route-only default and Hidden
  mode; one-time, device-local OpenStreetMap tile consent explaining the
  provider/data boundary (never exported/imported across devices); revocation in
  Settings → Data & backup → Maps & route privacy; exact
  `https://tile.openstreetmap.org` host only with standard attribution and no
  legacy subdomains or Carto CDN; pace/HR/elevation/speed overlays and legends,
  start/finish/distance markers, direction cues, lap highlighting, full-screen
  and reset controls, light/dark tile presentation and chart-selection sync;
  gaps, pauses and outliers break the route line honestly. CSP and production
  edge CSP narrowed to the exact tile host; zero external requests before map
  consent.
- **Charts, cadence and quality.** Chart zero/break/clipping geometry fixes;
  source/semantics-aware running stride-rate cadence normalisation (84 → 168
  steps/min once, fractional values included; walking, cycling and
  already-normalised cadence untouched; raw values retained; reload/restore/
  re-import idempotent); 5,718-exercise catalogue revalidation (0 external
  zero-volume risk; 278 imported ambiguous entries remain conservatively
  confirmation-flagged; 185 reviewed instruction sets). Schema remains v24 with
  full backup/import/merge/restore compatibility.
- **Release artifacts.** Public GitHub pre-release
  **OpenHybrid 0.41.1 — Smarter Workout Logging & Interactive Maps**
  (<https://github.com/openhybrid-app/OpenHybrid/releases/tag/v0.41.1>)
  publishes signed Garmin-enabled universal `OpenHybrid-0.41.1.apk`
  (`4,948,913` bytes; SHA-256
  `6e138f2482c23da71577237c7fc6398a18c59b0f0b6ae3a2f9dd7a4b3e0a1811`) and
  `SHA256SUMS.txt`; the signed AAB (`5,950,465` bytes; SHA-256
  `c5ab6d0ea6256a854c92bc89a000fbe166103afa016dc05d522e19fb82bca5b5`) remains
  private and is never published. Signing certificate SHA-256
  `48f2f16183534b4011c55aca641b557fd9aba3d535278d6ac62af87dbb9e0bc7`.
  Package `app.openhybrid.android`, versionName 0.41.1, versionCode 1663,
  targetSdk 36, non-debuggable, compiled Garmin bridge; signed in-place upgrade
  from public 0.41.0/1662 verified. Previous 0.41.0/1662 and all earlier
  releases and assets remain preserved.
- **Verification.** Exact-head PR #41 required checks passed before protected
  squash merge: Privacy audit, Web static verification, three real-Chromium
  browser shards (98/98 inventory checks including new logger-release and
  map-route checks), Android verification, Analyze JavaScript/CodeQL, Semgrep
  security scan, dependency-review and Required verification. Clean release
  worktree `npm ci` + `npm run verify` passed after merge (privacy, typecheck,
  version 0.41.1/1663, build-id/precache, workflow/theme/evidence guards,
  **4,811 Node tests**, smoke). Android Gradle unit/lint/debug/release builds,
  29/29 instrumentation tests, signed in-place upgrade 0.41.0/1662 → 0.41.1/1663
  preserving synthetic history/settings, artifact certificate/identity/Garmin
  verification and debug WebView logger + real OSM tile check (after consent)
  passed; release WebView debugging remains disabled by design. Live production
  verification passed 72/72 checks: version/build/cache, exact CSP and security
  headers, all 595 precached assets, fresh install/offline reload, in-place PWA
  upgrade from 0.41.0 preserving synthetic state, logger/picker/volume/history,
  map consent/cancel/revocation with real OSM tiles only after consent and no
  other external requests, cadence chart, demo flows and zero external requests
  before consent. Independent post-publication download of both assets confirmed
  SHA256SUMS, size, signature certificate/package/versionCode/Garmin bridge and
  release inventory only APK + `SHA256SUMS.txt`.
- **Production web.** Cloudflare Worker `openhybrid` version
  `54807a1b-26cf-46a2-b3c5-b063060bcab0` deployed 27 Dec 2026 from
  `main@6d028032751c94b6e9bddcae2c0c2f0d348eaaee` (message/tag
  `repo-6d028032`); previous 0.41.0 Worker `60dc2325-9310-49b7-9108-3f135f06cf46`
  retained for rollback. Tag-triggered release workflow run `52014360064` failed
  closed at the disabled-publication guard as designed; publication used the
  established owner-authorised local pre-verified signed artifact path.
- **Post-release manual gates (not claimed complete):** physical Pixel 8 Pro
  acceptance (hardware sensors/permissions/alarms, launcher timing/shortcuts,
  background GPS/Health Connect/notification behaviour), live Garmin Connect
  Personal API/Health Connect validation, and privacy/terms review before any
  store submission. Emulator/browser checks prove software contracts, not
  physical-device behaviour.

## Previous baseline · 0.41.0 (versionCode 1662, schema v24) · 26 December 2026

**Merged, deployed, tagged and publicly released.** Release commit `024c8f0c449df41306a8402a0bd633b73227c622`
(protected PR #38 squash merge to `main`); annotated tag `v0.41.0` (tag object
`c70ece2965d765c111c1f33b6756cb8b65fe0e39`). Public version **0.41.0**, Android
`versionCode` **1662**, schema **v24**, internal build **`b449bda4de0a7`**,
service-worker cache **`openhybrid-v122-merge-hcb9e0524641e`**.

- **Advanced Programming & Progression (M4–M8).** Completed the approved
  author → execute → next-target → explain/override loop on top of the
  consolidated M1/M2/M3 foundation: Studio 3.0 target/set-plan/policy/
  training-max sheets and Settings Training → Progression rows; dated
  append-only training-max manager and deload defaults/rules; canonical v2
  structured plans with per-set targets/roles/rest/tempo/effort/notes,
  structured drop/rest-pause/myo-rep/cluster segments, repeated block
  identities and percentage/training-max/relative load targets; weekly
  preview and Analysis checks for missing TM/unsupported reps/equipment;
  occurrence-keyed sessions and immutable resolved snapshots captured before
  logging; unified deterministic recommendation/explanation owner with
  structured evidence, equipment rounding, recovery/return/deload/stall/hard
  guards, Why this target sheet and session-scoped overrides that expire on
  finish/discard/restart; explicit reduced-training context markers; truthful
  one-set-equivalent/segment-once accounting and primary-segment PR/e1RM for
  recap/history/analytics with additive CSV structured columns and progression
  history timeline.
- **Schema v24 data safety.** Additive v23→v24 migration validates canonical
  plans and normalizes the training-max store with a report while preserving
  all historical/archived/one-off weeks and legacy programmes. Import/validation/
  merge/restore-category/split-storage/Android-mirror paths cover training maxes
  and occurrence-keyed sessions, snapshots, overrides and contexts with local-
  wins security rules. Plan JSON preserves canonical structured plans without
  personal TM values/references. Old backups remain readable.
- **Release artifacts.** Public GitHub pre-release
  **OpenHybrid 0.41.0 — Advanced Programming & Progression**
  (<https://github.com/openhybrid-app/OpenHybrid/releases/tag/v0.41.0>)
  publishes signed Garmin-enabled universal `OpenHybrid-0.41.0.apk`
  (`4,902,677` bytes; SHA-256
  `27c4319b62bc5794763ccfd40e7fc0ce45b8042da355bf545f725f71c6830b83`) and
  `SHA256SUMS.txt`; the signed AAB (`5,903,458` bytes; SHA-256
  `dcb4d2c8f74979bfe38d7e831a0d52ccb6b45b4c927f2135f743de12ada80029`) remains
  private.
  Signing certificate SHA-256
  `48f2f16183534b4011c55aca641b557fd9aba3d535278d6ac62af87dbb9e0bc7`.
  Previous public 0.40.0/1660 and earlier releases/assets remain preserved;
  private 1661/earlier foundation artifacts are untouched.
- **Verification.** `npm run verify` passed privacy, typecheck, version
  validation, build-id/precache, workflow/theme/evidence guards, **4,774
  Node tests** and smoke. Real-Chromium inventory passed **96/96** checks
  including `advanced-programming-browser-check.mjs` (editor conversion/cancel,
  set-plan builder, policy/TM manager/settings, preview/deload, frozen snapshot,
  segment/override/context lifecycle, receipt, responsive/theme variants).
  Android Gradle unit/lint/release build, `verify-android-release.mjs` signed
  identity/targetSdk 36/non-debuggable/compiled Garmin marker checks and emulator
  upgrade verification passed. Production Cloudflare Worker `openhybrid` version `60dc2325-9310-49b7-9108-3f135f06cf46` (message
  `repo-024c8f0`) serves the verified `main` tree with strict CSP/headers, `/demo` and offline reload.
- **Post-release manual gates (not claimed complete):** physical Pixel 8 Pro
  acceptance (hardware sensors/permissions/alarms, launcher timing/shortcuts,
  background GPS/Health Connect/notification behaviour), live Garmin Connect
  Personal API/Health Connect validation, and privacy/terms review before any
  store submission. Emulator/browser checks prove software contracts, not
  physical-device behaviour.

## Previous baseline · 0.40.0 (versionCode 1660) · 25 December 2026


**Merged, deployed, tagged and publicly released.** Public release commit
`50ac3672e1d8507f74803e8bebcc75eed3de35cb` (PR #32 squash merge; exact tree
parity with approved candidate head
`d90c107459b3480692c77cff3bc1d6e515370b54`, tree
`745cff42973af0f2a545c959ddea4e7b8a3fcf6a`; annotated tag `v0.40.0`, tag
object `f9e3305b05be57dadd62a2a00556f440abc2934a`). Public version **0.40.0**,
Android `versionCode` **1660**, schema **v23** unchanged, internal build
**`bf6a12e927efd`**, service-worker cache
**`openhybrid-v122-merge-hd900c0c36b21`**.

- **Studio 3.0 production layer.** `css/studio3.css` applies the approved B.1
  presentation to live destinations: flat tone-separated surfaces, compact
  sentence-case hierarchy, one teal primary action, quiet controls, readable
  charts/ledgers, 44px targets and responsive phone/tablet/desktop layouts.
  Traditional legacy gradients/heavy outlines are replaced across Home, Train,
  active workout, Progress, Plans, History, Exercise Library, Recovery,
  Settings, onboarding and shared sheets/dialogs without new framework, font,
  remote resource, backend or network dependency.
- **Appearance & Personalisation.** Settings adds live preview, Follow
  system/Light/Dark/true-black AMOLED, surface style, twelve curated accents
  plus custom colour (picker/HEX validation/recent/apply/reset), Customise Home,
  App icon and Seasonal themes. Preferences stay device-local, work offline and
  survive validated backup/import round-trips; malformed entries are sanitised
  and device-local launcher selection is never propagated.
- **Nine original Android launcher icons.** All nine entries are
  `activity-alias` components targeting `MainActivity` directly.
  `Studio3LauncherIconBridge` discovers disabled aliases with
  `MATCH_DISABLED_COMPONENTS`, uses atomic API 33+ switching, serialises rapid
  calls, verifies exactly one effective alias, rolls back on failure, performs
  idempotent launch repair and never changes icons implicitly. Web/PWA is
  explicitly preview-only. Physical Pixel 8 Pro launcher timing/visibility
  remains an open manual gate.
- **Optional seasonal themes.** Off by default; optional Christmas, New Year,
  Halloween or Easter accents/restrained decoration with preview,
  subtle/festive intensity, motion controls, active-workout/GPS suppression and
  restore; never changes the launcher icon automatically.
- **Home readiness, pinned week and unified customisation.** Daily readiness is
  protected above Today with honest no-check-in/limited-signal states; the
  weekly calendar is pinned directly below Today. Grouped Studio 3 controls and
  Customise Home share one canonical `settings.ui.home.order`/`.hidden` source;
  duplicate Studio 3 order/hidden state and contradictory write-back were
  removed. Progress layout preferences and legacy choices are preserved;
  restore defaults restores the documented catalogue order while respecting the
  pin.
- **Active-workout reliability corrections.** Persistent completion identity
  (session/week/day/lift/set/side) gives exactly-once logging across manual
  tick, one-tap, RIR auto-completion and independent L/R sides even after
  rerenders. Typed drafts debounce 800 ms, flush on `visibilitychange` hidden
  and `pagehide`, stay scoped to the captured session context; Discard cancels
  pending saves, blurs before rerender and cannot resurrect cleared drafts;
  Finish is guarded to one transition and stale drafts cannot write into another
  or finished session.
- **Terminology and branding.** English UI, navigation, settings, coaching,
  dialogs, accessibility labels and current docs use **Program / Programs**;
  persisted identifiers/import keys/API contracts and historical content remain
  unchanged. Home header and desktop sidebar/settings rail use the current
  `openHybrid` brand mark and wordmark; stale Studio 2.0 chrome labels are gone.
- **Protected merge and checks.** PR #32 passed exact-head Privacy audit, Web
  static verification, Android verification, three real-Chromium browser shards
  (95 checks), CodeQL/Analyze JavaScript, Semgrep, dependency-review and
  Required verification before squash merge at `50ac3672`. Post-merge `main`
  Security scanning run `51724383065` passed. Tag-triggered release workflow
  failed closed at the disabled-publication guard as expected (run
  `51726825225`); publication used the owner-authorised local signed path.
- **Local verification.** Clean release-worktree `npm ci` + `npm run verify`
  passed privacy, typecheck, version `0.40.0`/1660, build-id, precache,
  workflow/theme/Studio 3 evidence guards, **4,592 Node tests (0 fail, 0 skip)**
  and smoke. Local full real-Chromium suite passed **95/95 checks**. Metadata,
  copy and real-browser captures refreshed in the post-release docs closeout.
- **Production web.** Cloudflare Worker version
  `e5536e0f-6c23-4c21-869e-b07afb117a7c` deployed 25 Dec 2026 from
  `main@50ac3672e1d8507f74803e8bebcc75eed3de35cb` (message/tag
  `repo-50ac3672`); previous Worker `006386f0-1587-456f-b5a5-b0ecc0a6522b`
  (0.39.0) and earlier versions remain for rollback. Staged root: 565 files with
  no forbidden repository paths; Wrangler dry-run clean. Live checks confirmed
  version/build/cache identity, strict CSP and security headers, no analytics
  beacon, canonical redirects (`www` 301 → apex, `/index.html` 307 → `/`,
  `/demo/` 301 → `/demo`), `/demo` 200, manifest/icons, active service worker,
  seeded existing synthetic profile survival across reload and offline reload,
  no external requests or page errors, and phone/tablet/desktop layouts
  (tablet 88px rail intended).
- **Android verification and release.** Gradle clean `testReleaseUnitTest`,
  `lintRelease`, `assembleRelease` and `bundleRelease
  -Popenhybrid.garminPersonal=true` passed with JDK 21 and the existing release
  keystore offline. `verify-android-release.mjs --require-garmin-personal`
  verified `app.openhybrid.android` 0.40.0/1660, targetSdk 36, non-debuggable
  packaging, bundled web runtime, compiled Garmin Personal API markers,
  Health Connect + GPS retention and signing certificate
  `48f2f16183534b4011c55aca641b557fd9aba3d535278d6ac62af87dbb9e0bc7`.
  Connected API 36 emulator instrumentation (phase record): 28 tests reported,
  25 passed, 3 Garmin manual credential/seed tests skipped by design, 0
  failures, including 7/7 Studio3LauncherIconInstrumentedTest. Signed public
  0.39.0 → 0.40.0 in-place emulator install succeeded and the public build is
  same-package/same-certificate/same-versionCode compatible with the private
  0.40.0 acceptance APK. Current GitHub pre-release
  **OpenHybrid 0.40.0 — Studio 3.0**
  (<https://github.com/openhybrid-app/OpenHybrid/releases/tag/v0.40.0>)
  publishes only `OpenHybrid-0.40.0.apk` (`4,672,477` bytes; SHA-256
  `86096b091878c1f4077e0e5e4d51d15d378a65bbe0c72aaf484c1fe139c4af25`) and
  `SHA256SUMS.txt`; private AAB (`5,669,270` bytes; SHA-256
  `5eed739bd21c25dba4ae1f279bfdb17f6fe5d2e9bee13b3e77ffbec6d18f81fb`) is
  retained privately and never published. Anonymous download was verified with
  `shasum -a 256 -c`, `apksigner verify --print-certs`, `aapt2 dump badging` and
  DEX marker inspection. Annotated tag `v0.40.0` on `main` at
  `50ac3672e1d8507f74803e8bebcc75eed3de35cb` (tag object
  `f9e3305b05be57dadd62a2a00556f440abc2934a`, tagger OpenHybrid).
- **Preserved public releases:** `v0.39.0` (`OpenHybrid-0.39.0.apk`, checksum
  `d4ced325…`), `v0.38.0` (`9af5c85b…`), `v0.37.1` (`7f32b3c3…`), `v0.37.0`
  (`5c0bba3a…`), `v0.36.1`, `v0.36.0`, `v0.35.0` and `v0.34.0` tags, release
  notes, APKs and checksums remain unchanged. The 0.38.1 privacy remediation
  (1657) was a platform/CI release with no app-version bump; no intermediate
  0.38.2 release was published.
- **Release documentation:** `README.md`, `CHANGELOG.md`,
  `docs/release-notes/0.40.0.md`, deployment/handoff/roadmap/versioning/ledger
  docs and the refreshed public 0.40.0 Studio 3.0 screenshot gallery were
  updated in the post-release docs closeout PR. Visual acceptance matrix and
  Phase 4C production report record both the shipped state and remaining
  non-parity differences.
- **Open owner/device gates:** physical Pixel 8 Pro acceptance for 0.40.0
  (launcher refresh/pinned shortcuts/reboot/force-stop, active workout/rest/GPS
  continuity during launcher switching, Garmin/Health Connect sensors and
  permissions), live Garmin/Health Connect validation, and legal/privacy review
  before any store submission. Owner approved the 0.40.0 public beta release
  with these manual post-release gates tracked; they are not represented as
  completed. Cloudflare Web Analytics remains disabled and production `/` and
  `/demo` responses verified no beacon reference on 25 Dec 2026; keep it
  disabled.

## Canonical source and production

- **Repository:** <https://github.com/openhybrid-app/OpenHybrid> (public,
  AGPL-3.0-only) is the sole authoritative development source.
- **Production web app:** <https://openhybrid.app> (Cloudflare Worker
  `openhybrid` custom domain; `www` redirects to the apex). Current snapshot:
  **0.40.0**, schema **v23**, build **`bf6a12e927efd`**, service-worker cache
  **`openhybrid-v122-merge-hd900c0c36b21`**, Worker version
  `e5536e0f-6c23-4c21-869e-b07afb117a7c` (deployed 25 Dec 2026 from
  `main@50ac3672e1d8507f74803e8bebcc75eed3de35cb`, tag `repo-50ac3672`).
- **Current source baseline:** `package.json` version **0.40.0**, explicit
  Android `androidVersionCode` **1660** (migration floor **1646**; never
  decrease). Release commit `50ac3672…` carries annotated tag `v0.40.0`;
  preserved release commits `3b16fe76…` (`v0.39.0`), `e4b2689a…` (`v0.38.0`),
  `5ee1097d…` (`v0.37.1`), `5a3c17b8…` (`v0.37.0`) and earlier
  `v0.36.1`, `v0.36.0`, `v0.35.0` and `v0.34.0` tags remain unchanged.
  Schema is **v23**.
- **Android identity:** `app.openhybrid.android`, project signing certificate
  SHA-256 `48f2f16183534b4011c55aca641b557fd9aba3d535278d6ac62af87dbb9e0bc7`.
  Keystore/passwords and recovery archives are held privately outside the
  repository; never commit or upload them.
- **Historical archive:** the pre-migration repository and recovery copies are
  preserved privately as read-only history and are not active development
  targets. Do not delete or rewrite them.

## Current product and stable surfaces

- **Released 0.40.0 (public beta):** Studio 3.0 on top of preserved 0.39.0
  Daily Coaching Correctness (Phase 4B) + Studio 2.0, 0.38.0 Phase 3 Adaptive
  Planning & Workout Flexibility, 0.37.x Phase 2 Personalisation & Everyday
  Training and 0.37.1 layout hotfix. Existing local-first surfaces remain:
  Settings 4.0, Workout Experience 3.0, Plans 3.0, native GPS/FIT/Health
  Connect, optional Android Garmin Connect Personal API build flag, local
  backup/restore and optional encrypted WebDAV backup.
- Public surfaces include 96 real-Chromium product checks, 538 declared
  navigation intents, 58 built-in programs, 5,718 exercises (163 reviewed core
  + 5,555 imported, 185 reviewed instruction sets) and schema v23 additive
  migration/backup coverage.
- Settings → About retains help/support channels, optional Support OpenHybrid
  link and licence/version/build information.

## CI, security and deployment

- Public repository with protected `main`; required checks: `Required
  verification`, `Analyze JavaScript`/`CodeQL`, `Semgrep security scan`,
  `dependency-review`. Exact-head checks must be green; linear history, no
  force pushes/deletions or admin bypass. Public merges are squash-only.
- Also enabled: Dependabot alerts/security updates, secret scanning and push
  protection, private vulnerability reporting; workflow permissions are
  read-only and no signing secrets are stored in GitHub Actions.
- Local gates: `npm run verify` (static, Node tests, smoke), `npm run
  browser:verify` (95 checks), `npm run preflight`, Android Gradle
  tests/lint/assemble and emulator instrumentation. Privacy gates run in
  `npm run verify` and exact-head CI; never bypass pre-commit/commit-msg/pre-push
  hooks.
- **Production web deployment is manual**, from a clean checkout of a verified
  `main` commit using authenticated `wrangler deploy --name openhybrid` with a
  source message/tag. Pushing/merging does not auto-deploy Cloudflare. Preserve
  the custom domain, manifest identity, service-worker scope and storage
  origin. Keep the previous Worker version for rollback. Full procedures,
  rollback and security gates are in [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)
  and [`docs/versioning.md`](docs/versioning.md).
- **Public Android beta published:** current GitHub pre-release `v0.40.0`
  ships signed Garmin-enabled `OpenHybrid-0.40.0.apk` and `SHA256SUMS.txt`;
  private AAB retained. `v0.39.0`, `v0.38.0`, `v0.37.1`, `v0.37.0` and earlier
  `v0.36.1`–`v0.34.0` releases/assets remain preserved unchanged with their
  release notes. No Play Store listing exists. Publication used locally built,
  independently verified signed artifacts; no signing secrets are stored in
  Actions and tag-triggered publication remains fail-closed unless explicitly
  enabled with secrets. Release notes:
  [`docs/release-notes/0.40.0.md`](docs/release-notes/0.40.0.md),
  [`docs/release-notes/0.39.0.md`](docs/release-notes/0.39.0.md),
  [`docs/release-notes/0.38.0.md`](docs/release-notes/0.38.0.md),
  [`docs/release-notes/0.37.1.md`](docs/release-notes/0.37.1.md) and
  [`docs/release-notes/0.37.0.md`](docs/release-notes/0.37.0.md).

## Data, privacy and backup boundaries

- Local-first on device; no account/backend/cloud sync, advertising SDK,
  crash reporter or analytics. Android adds an app-private atomic state mirror;
  Android Keystore stores device-bound credentials; backups exclude secrets.
- Garmin Connect Personal API support is an optional Android build-flag
  integration using each user's own key; it is not affiliated with or endorsed
  by Garmin and carries no Garmin endorsement or completed legal review.
- User data is exportable via validated JSON/CSV/FIT and encrypted backups;
  project recovery archives, signing material and private migration evidence
  remain outside the public repository.
- Historical privacy exposure in old public GitHub objects/legacy metadata
  remains tracked privately; `main` history was not rewritten during this
  release and no GitHub Support contact was made.

## Remaining human gates

- **Post-release physical Android/Pixel acceptance (deferred, not yet
  completed):** for the published 0.40.0 APK, Studio 3.0 appearance controls,
  all nine launcher icons with refresh/pinned-shortcut/reboot/force-stop and
  active workout/rest/GPS continuity, cutout/keyboard/accessibility, native
  Back/focus, notification/lock-screen/OEM behaviour, pause/force-stop
  continuity, Live Updates chip/fallback, background GPS, Health Connect
  permission matrix, export/import and automatic backup folders.
- **Post-release live Garmin/Health Connect validation** with owner-provided
  key and accounts; no Garmin endorsement or completed legal review is implied.
- Legal/policy review of `docs/legal/` drafts before any store listing.
- Keep Cloudflare automatic Web Analytics injection disabled for
  `openhybrid.app`; owner disabled it and production `/` and `/demo` responses
  verified no beacon reference on 25 Dec 2026. Strict CSP (`script-src 'self'`)
  continues to block external beacon scripts if re-enabled.
- Review Android/Play distribution policy for the optional external Ko-fi link
  before any Play Store or store-distributed build; verify the external link,
  mailto and copy fallback on the physical Pixel.
- Store publication remains paused; future store distribution, signing-secret
  automation and release workflow enablement require separate owner approval.
  Do not start self-hosting or the next development milestone without explicit
  maintainer scope. See `ACCEPTANCE_CRITERIA.md`, `docs/DEPLOYMENT.md` and
  `docs/android-*` checklists.
