# Studio 3.0 — Phase 4C production corrective pass (0.40.0)

**Status:** released as **OpenHybrid 0.40.0 — Studio 3.0**. PR
[#32](https://github.com/openhybrid-app/OpenHybrid/pull/32) was squash-merged on
protected `main` as `50ac3672e1d8507f74803e8bebcc75eed3de35cb` (exact tree
parity `745cff42973af0f2a545c959ddea4e7b8a3fcf6a` with approved candidate head
`d90c107459b3480692c77cff3bc1d6e515370b54`), deployed to production web as
Worker `e5536e0f-6c23-4c21-869e-b07afb117a7c` (build `bf6a12e927efd`, cache
`openhybrid-v122-merge-hd900c0c36b21`), and published as GitHub pre-release
`v0.40.0` (annotated tag on the release commit) with signed Garmin-enabled
`OpenHybrid-0.40.0.apk` (`4,672,477` bytes; SHA-256
`86096b091878c1f4077e0e5e4d51d15d378a65bbe0c72aaf484c1fe139c4af25`) and
`SHA256SUMS.txt`; the signed AAB (`5,669,270` bytes; SHA-256
`5eed739bd21c25dba4ae1f279bfdb17f6fe5d2e9bee13b3e77ffbec6d18f81fb`) is retained
privately. Version **0.40.0**, Android `versionCode` **1660**, schema **v23**;
the 0.39.0 release and all earlier assets remain preserved and the signing
identity did not change. Owner approved the public beta release; physical Pixel
8 Pro acceptance and live Garmin/Health Connect validation remain separate
post-release manual gates and are not claimed as completed.

**PR #32 corrective head:** `d90c107459b3480692c77cff3bc1d6e515370b54` (corrective
commits on top of merge `89068d07`).

## What this corrective pass changes

### 1. Home customisation and canonical layout

- Daily readiness is protected in `#homeReadiness` above Today; optional
  **Recovery details** lives in the canonically ordered module list. Hiding
  Recovery details cannot hide the readiness card or active-session recovery.
  With no check-in or health signals yet, readiness renders an honest
  “No check-in yet” prompt and check-in action instead of an empty silent box or
  fabricated score.
- The weekly calendar (`weekStrip`) is pinned directly below Today in rendering,
  `normalizeUi`, grouped controls, Customise Home handlers, reset and import
  sanitisation. It may be shown/hidden but cannot be moved or displaced by a
  neighbour.
- One canonical source exists for Home order/visibility:
  `settings.ui.home.order` / `.hidden`. Duplicate Studio 3
  `sections`/`hidden` state was removed from `settings.studio3.home` (which now
  holds readiness mode and selected metrics only). Grouped Studio 3 controls and
  the existing Customise Home sheet edit the same order/hidden arrays; the old
  contradictory write-back in `customize-sheet.js` was removed.
- Legacy Home order/hidden, explicit preview density and Progress layout
  preferences are preserved. Reset restores the documented catalogue order and
  default visibility; import sanitisation pins the week while retaining valid
  custom order/visibility and unrelated `settings.ui` data.
- Home presentation was rebuilt in the Studio 3.0 B.1 language: brand mark plus
  correct `openHybrid` wordmark, compact header, flat readiness/Today/week cards,
  flat optional module cards, quiet controls and consistent typography.

### 2. Android launcher icon switching (critical correction)

- All nine launcher entries are `activity-alias` components that target
  `.MainActivity` directly. `LauncherIconActivity` was removed; `MainActivity`
  remains enabled and keeps the WebView/task identity, active workout, rest/GPS
  session and app data across icon switches.
- `Studio3LauncherIconBridge` now discovers aliases with
  `PackageManager.MATCH_DISABLED_COMPONENTS` (otherwise the eight disabled
  aliases were invisible), separates existence / effective-enabled /
  supported / stored selection, uses API 33+
  `setComponentEnabledSettings` atomically, and falls back to sequential
  “enable replacement first, then disable others” with explicit verification.
- Every switch verifies exactly one enabled launcher alias and the target. Any
  failure (unsupported platform, invalid id, exception, verification mismatch,
  preference commit failure) rolls back to the previous working launcher entry,
  never reports success, and never persists a failed selection. Rapid calls are
  serialised; preferenced reads/writes tolerate missing/corrupt stores; launch
  repair is idempotent and avoids writes when the state is already correct;
  native/displayed preference reconciliation never changes the launcher without
  an explicit user switch.
- Web/PWA remains explicitly **preview only** with copy that states a browser
  or installed PWA cannot change its Home screen icon. Backup/restore and future
  sync cannot silently change another device’s launcher icon.

### 3. Active workout reliability

- The in-flight completion guard is now a persistent identity keyed by session,
  week, day, lift and set index (plus side for independent L/R), not a WeakSet
  of DOM nodes. A replaced/re-rendered checkbox cannot permit a second
  completion; manual tick, one-tap, RIR auto-completion and both sides share the
  guard.
- Typed drafts debounce for 800 ms, flush immediately on `visibilitychange`
  (hidden) and `pagehide`, and store the captured session context. A debounced
  save cannot write into a different selected day/session after the context
  changes.
- Discard/reset cancels pending autosave, blurs a focused cockpit field before
  rerender (preventing a synchronous focusout from re-committing the discarded
  draft) and leaves no stale value after the timer window. Finish cancels a
  pending debounce, switches to Home with `skipWorkoutCommit` and cannot let a
  stale draft write into a finished session. Double-finish is guarded to one
  transition/summary/event.
- Untick/re-complete keeps one set entry at the original set count; one-tap
  double-tap logs exactly once. Existing logging, progression, history, rest,
  timer, Garmin/Health Connect and GPS owners were not changed.

### 4. Terminology and branding

- Production UI strings, navigation, settings, coaching, dialogs, accessibility
  labels and current user-facing docs use **Program / Programs** consistently in
  English. Persisted identifiers, schema fields, import keys, API contracts,
  coded identifiers and historical content were preserved (for example
  `buildProgrammeRequestPrompt`, `programme-exchange.js`, catalogue id
  `dumbbell_home_programme` and `remaining-programme-weeks`).
- The current `openHybrid` brand mark is used in the Home header and desktop
  sidebar/settings rail; the stale “Studio 2.0” visible chrome label was
  replaced with “Studio 3.0”. Existing canonical `openHybrid` meta/title branding
  is preserved; prose brand references remain consistent with repository
  conventions and tests.

### 5. Visual fidelity, responsive layout and evidence

- A new B.1 production fidelity layer in `css/studio3.css` replaces legacy
  gradients, heavy outlines and oversized headings with flat tone-separated
  surfaces, compact sentence-case hierarchy, one teal primary action, quiet
  secondary controls, 44px targets and readable charts/ledgers across all live
  destinations that inherit the Studio 3.0 shell.
- Core screens were re-presented in place without changing calculations,
  training behaviour or navigation:
  - **Home:** protected readiness, Today card, pinned week strip, flat modules,
    compact responsive dashboard and desktop two-column lane.
  - **Train:** compact head, flat session card, quiet preparation/more-ways
    rows, flat quick tiles and library/recent rows.
  - **Active workout:** opaque bordered sticky chrome, flat exercise/suggestion
    cards, larger input fields, tinted next-set row and readable ledger while
    preserving the production interaction model and all controls.
  - **Progress:** compact head, 44px pill range/focus controls, flat hero card
    without glow, summary tiles, pinned rail and full-width records/map. Fixed a
    desktop defect where three equal columns squeezed pinned/record cards into
    vertical letter stacks.
  - **Plans:** compact head/tabs, flat active-plan card with compact elapsed
    pill, schedule tiles, progress rail and flat overview/editor surfaces.
  - **Settings/Appearance/Home customisation/App icons/Seasonal themes:**
    flat cards, consistent controls, desktop multi-column arrangements,
    preview-only vs native clarity and honest states.
  - **History, Library, Recovery, Running, Onboarding and shared
    sheets/dialogs/controls:** inherit the shared B.1 token/surface/control
    layer; detailed destination interiors remain production-owned and any
    remaining differences are recorded in
    [`VISUAL_ACCEPTANCE_MATRIX.md`](VISUAL_ACCEPTANCE_MATRIX.md).
- Exhaustive fresh evidence was generated **outside Git** under
  `~/Library/Application Support/OpenHybrid/studio3-evidence-archive/phase-4c-corrective-2026-12-25_03-42-59` (`index.html` + `manifest.json` + full-resolution PNGs):
  three-way comparisons (0.39.0 baseline / approved Phase B.1 prototype /
  corrected 0.40.0 candidate), mobile/tablet/desktop destinations in dark and
  light, 12-viewport responsive + landscape matrix of Home/Train/Active/Progress/
  Plans, appearance/personalisation pages, interaction states and onboarding.
  Contents: 168 PNG images / 14,515,785 bytes (13.84 MiB) — candidate 123, approved prototype 30, 0.39.0 baseline 15; 0 capture issues. Committed evidence remains **24 images /
  8,405,747 bytes (8.02 MiB)** under the 10 MiB budget.
- Visual acceptance was inspected manually on the generated captures; no pixel
  parity is claimed where the matrix lists remaining differences (for example
  the prototype’s separate Progress headline-tile strip, Plans 8-week node
  timeline, and the prototype single-set focused logger versus production’s
  multi-row logger).

## Verification

All checks below were run against the corrective candidate with synthetic
fixtures on isolated browser profiles, emulator instrumentation where noted, and
no real athlete data:

| Check | Result |
|---|---|
| `npm run verify` (privacy, typecheck, version, build-id, precache, workflow, theme guard, Studio 3 evidence check, Node tests, smoke) | Passed — privacy clean, typecheck clean, version 0.40.0/1660, build-id/precache/workflow/theme guards, Studio 3 evidence check, Node tests and smoke all green |
| Node tests | 4,592/4,592 passing, 0 failures (includes the new corrective tests) |
| Full real-Chromium product suite (`npm run browser:verify`, 94 checks in `scripts/lib/browser-check-inventory.mjs`) | Passed — 94/94 checks green locally (1143.2s, concurrency 3, 1 bounded timeout retry, 0 failures); after the final 320px compactness adjustment the affected progress-hub and ux-active-workout checks passed again; final exact-head CI browser shards green |
| Studio 3 + corrective browser checks (`studio3-browser-check`, `studio3-home-browser-check`, `active-reliability-browser-check`, customize, plans, progress, ux-active-workout) | All targeted checks passing, including studio3-browser-check 70/70, studio3-home-browser-check 37/37, active-reliability-browser-check 36/36, home-today, v7-home-train, customize, plans-active-banner, plans-3, plans-studio, progress-hub, ux-active-workout, wlc05-effort, settings-components, settings-interaction, phase2-experience, settings-nav and program-editor |
| Android unit/lint/build + instrumented (`testDebugUnitTest`, `lintDebug`, `connectedDebugAndroidTest` on API 36 emulator) | Passed — 99/99 debug unit tests; lintDebug clean; connectedDebugAndroidTest on API 36 emulator: 28 tests reported, 25 passed, 3 Garmin manual credential/upgrade seed tests skipped by design, 0 failures, including 7/7 Studio3LauncherIconInstrumentedTest; assembleRelease succeeded |
| GitHub exact-head checks (3 browser shards, Android verification, Web static, Privacy audit, Analyze JavaScript/CodeQL, Semgrep, dependency-review, Required verification) | Exact-head required checks verified green on the corrective PR #32 head before handoff (3 browser shards, Android verification, Web static verification, Privacy audit, Analyze JavaScript/CodeQL, Semgrep security scan, dependency-review and Required verification) |

New regression coverage added in this pass:

- `scripts/studio3-home-browser-check.mjs` (37 assertions): readiness above
  Today, pinned week ordering/enforcement, hide/restore every grouped section,
  arbitrary reorder, reset, legacy migration, reload, backup sanitisation and
  restore — asserting rendered DOM order/visibility as well as stored state.
- `scripts/active-reliability-browser-check.mjs` (36 assertions): debounce +
  `visibilitychange`/`pagehide` flush, navigation during pending save + reload
  resume, stale-session suppression, discard/finish cancellation, exactly-once
  double finish, untick/re-complete, re-rendered checkbox guard and rapid
  one-tap race.
- `tests/studio3_home_corrective.test.js` (5 tests): canonical `normalizeUi`
  pin/legacy upgrade, grouped helpers, reset preserves Progress, import
  sanitisation pins week/keeps unrelated ui state, Studio 3 prefs contain no
  duplicate section arrays.
- `android/app/src/androidTest/java/app/openhybrid/android/Studio3LauncherIconInstrumentedTest.kt`
  (7 instrumented tests on API 36 emulator): disabled-alias discovery, every
  icon switch with exactly one launcher entry, repair/idempotence/corrupt and
  missing preferences, preference-commit failure rollback, unsupported/invalid
  id handling, restart-like reconciliation, and MainActivity enabled/direct
  alias target.
- Hardened existing checks where the approved B.1 contract changed (pinned week
  in Customise Home, default Home reading order, card surfaces/type scale,
  Program terminology, cross-tab hydration wait) without removing assertions or
  increasing unbounded waits.

**CI note:** after PR #29 merged and PR #32 was retargeted to `main`, the exact
merge commit `89068d07` triggered main-targeted CodeQL/Semgrep/dependency-review
and all passed; Browser checks (3/3) failed only in
`settings-interaction-browser-check.mjs` on a cross-tab theme sync race (the same
check passed locally on the merged tree). The check was hardened to wait for
second-tab hydration and bounded theme propagation. Final exact-head results are
recorded above and in the PR #32 checks.

## Compatibility, data safety and rollback

- `appState` schema remains **v23**; no destructive migration.
  `settings.studio3` stays additive and validated; absent prefs derive from
  legacy `theme`/`palette`; legacy `ui.home` choices are preserved and
  normalised safely when malformed.
- Backups/imports validate and sanitise Studio 3 prefs and canonical Home
  layout; malformed entries are dropped/repaired and reported; no secrets or
  device-local launcher selection are propagated across devices.
- Android package identity remains `app.openhybrid.android`, versionName
  `0.40.0`, versionCode `1660` (upgrade-compatible over published `0.39.0/1659`),
  signed with the existing release identity (public certificate SHA-256
  `48f2f16183534b4011c55aca641b557fd9aba3d535278d6ac62af87dbb9e0bc7`); no key,
  secret or certificate content is committed.
- Rollback: data, destinations, legacy preferences and history remain readable.
  Do not rewrite published history or move `v0.40.0` (it targets merged
  `50ac3672e1d8507f74803e8bebcc75eed3de35cb`). Production web rollback uses the
  preserved previous Worker version `006386f0-1587-456f-b5a5-b0ecc0a6522b`
  (0.39.0); Android rejects an in-place versionCode downgrade, so rollback
  requires a backup, uninstall/reinstall and restore.

## Local private release-equivalent APK

- APK: `~/Downloads/OpenHybrid-0.40.0-1660-private-test-2026-12-25/OpenHybrid-0.40.0-1660-private-pixel8pro.apk`
- Package / version: `app.openhybrid.android`, versionName **0.40.0**,
  versionCode **1660**, release build (not debug), Garmin Personal API bridge
  compiled in (`GARMIN_PERSONAL_API=true`), Health Connect + GPS retained.
- SHA-256: `63aa9423b52ac672e9b396c12d73883edd6adbc1054c934ae64262e9d48e651a`
- Signature verification: package `app.openhybrid.android`, versionName 0.40.0, versionCode 1660; APK Signature Scheme v2 verified; signer certificate DN `CN=OpenHybrid Release Signing, OU=Release Engineering, O=OpenHybrid Project, C=AU`; certificate SHA-256 `48f2f16183534b4011c55aca641b557fd9aba3d535278d6ac62af87dbb9e0bc7`; debuggable=false; GARMIN_PERSONAL_API=true (BuildConfig verified). Note: 01-01-1981 zip timestamps are Gradle reproducible-build normalisation.
- This is a **private local test artefact** for physical Pixel 8 Pro review; it
  was not uploaded or published. The local acceptance checklist lives beside the
  APK. Physical acceptance has **not** been performed or simulated.

## Remaining limitations and owner gates

1. **Physical Pixel 8 Pro acceptance is outstanding:** launcher refresh, pinned
   shortcuts, reboot/force-stop, upgrade from 0.39.0, active workout/rest/GPS
   continuity during launcher switching, actual Android/Garmin/Health Connect
   permissions and sensor paths remain human/device gates. Emulator tests prove
   the component-state contract, not launcher/OEM visual timing.
2. **Visual fidelity is not pixel parity:** core screens follow B.1 hierarchy,
   surfaces and controls, but several prototype-specific compositions remain
   different and are itemised per destination in the visual acceptance matrix
   (notably Progress headline metric tiles, Plans node timeline, focused active
   logger, and legacy inner layouts of some secondary destinations).
3. **PWA launcher icon:** web/PWA app icon selection is preview-only by design;
   only the Android app can switch launcher aliases.
4. **Release state and remaining separate owner decisions:** PR #32 is merged,
   the 0.40.0 production web is deployed, `v0.40.0` is tagged and the GitHub
   pre-release is published with only the signed APK and checksums. Play Store
   publication remains paused, the AAB stays private, signing secrets were not
   uploaded to Actions, automated release enablement remains closed and
   privacy/terms drafts still require review before any store submission.
   Physical Pixel 8 Pro acceptance and live Garmin/Health Connect validation
   remain open post-release manual gates.

## Recommendation

The owner approved the 0.40.0 public beta release with the remaining visual
differences recorded in the acceptance matrix. The corrective pass is merged,
deployed, tagged and published; complete the separate post-release physical
Pixel 8 Pro checklist and live provider validation before any store-oriented
claim or further publication decision.
