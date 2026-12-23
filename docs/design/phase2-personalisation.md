# Phase 2 — Personalisation & everyday training (0.37.0 / 0.37.1)

*Baseline: public `main` `cfa3f8ad16cc767c75b4a8d180099931c688b4c3` / runtime
`4096fbd7998133cac29f94d203c98bf00645994f` (0.36.1, schema v23).*
*Released 0.37.0 feature commit `5a3c17b83ac2ce7e716390b79b8581d07f9b892c`
(PR #19; annotated tag `v0.37.0`; tree parity with `bd6e822d`); released
0.37.1 layout hotfix commit `5ee1097db638eae914f01b707a54bd48fbb79a94`
(PR #20; annotated tag `v0.37.1`; tree parity with `ced3dd2a`). Current
production web is 0.37.1 from Worker `4cc86a31-d65e-4b9f-9960-9e56b6dcad72`;
public GitHub pre-releases `v0.37.0` and `v0.37.1` are published with APK +
checksums and private AABs. Sections 1–6 preserve the candidate audit and
verification evidence; §7 records publication and remaining gates.*

## 1. Product and UX audit

### What the baseline already did well (verified, retained)
- Fast ordinary logging: one five-column set row, tick/rest dock, rapid
  quick-log and log-all, previous-performance disclosure, plate hints, set
  options (type/mode/load/basis/side/tempo/rest/note/duplicate/insert/remove),
  unilateral + independent L/R logging, finish review, saved receipt, History
  and Progress all share one canonical state.
- Settings 4.0 already groups advanced controls into focused leaf pages,
  validates direct keyboard fields, converts units once and preserves scroll/
  focus; Home/Progress Customize already supports hiding and reordering every
  optional card/section.
- Home already suppresses the duplicate coaching insight when a recovery
  recommendation owns the decision; hybrid balance/endurance surfaces respect
  the hybrid presentation preference; fasting already gates nudges and the
  Progress band by module.
- Share Studio is optional and entered only from a saved workout/activity; the
  exercise catalogue is searchable with aliases, filters, favourites and lazy
  library loading.

### Findings addressed in this refinement pass
1. **Training presets had leaked into health integrations.** Strength switched
   the Health module off while Hybrid/Running switched it on; a profile that
   explicitly disabled Health was silently re-enabled by choosing a preset.
   Presets and the Custom snapshot now own only `running`, `fasting`, `recovery`
   and `hybridTraining`/layout; `settings.modules.health`, provider
   connections/credentials/permissions/history and native work are untouched.
   The explicit Health switch gates both JS sync and Android WorkManager
   (`HealthBackgroundGate`), cancelling queued Health/Garmin work when off and
   resuming normal scheduling when explicitly re-enabled.
2. **Custom snapshot lifecycle.** Manual module/card edits now refresh the
   saved Custom snapshot, active Custom selection is a true no-op, a distinct
   **Restore previous layout** action restores a saved Custom layout while a
   preset is active, and Custom restore never writes health or stale layout.
   Independently, prescription reconciliation now counts independent-side
   drafts/choices as user data so navigating away and back cannot resize side
   rows away.
3. **Workout presentation differentiation.** Focus previously hid previous
   performance. Focus now keeps only the current exercise/rail with a
   prominent suggestion, highlighted next set, previous-performance summary
   above the rows and the rest dock; Compact folds secondary detail and tightens
   sticky chrome/headers/rows so four working sets plus add-set controls fit at
   390px with more exercise headers in view. Switching is CSS-only and preserves
   entries, completion, paused rest state, scroll position and calculations.
4. **Equipment-aware weight choices were incomplete.** The solver now covers
   configured bar weights (Olympic/other barbell and EZ bar) with owned plate
   caps, fixed/adjustable dumbbell ladders, enabled machine/cable stacks,
   configured band weights (canonical kg → display unit), independent L/R side
   rows with separate Left/Right suggestion groups, and bodyweight/assisted rows
   with no invented external-load chips. Manual entry remains, and switching
   equipment profiles changes future suggestions without touching history.
5. **The ~4.1 s workflow timings were measurement noise, not product work.**
   The synthetic daily score triggered a first-paint milestone celebration
   overlay whose 3.6 s auto-dismiss intercepted Playwright's next trusted
   click. Dismissing/timing the overlay explicitly, removing the fixed 80 ms
   wait from the 0.36.1 fallback and repeating each journey shows 0.1–0.25 s
   interactions, zero explicit sleeps, ~0.55–0.59 s app startup, ~1.28 s fresh
   onboarding startup and ~0.53 s offline heavy-history Progress (all matching
   baseline within variance). Details in §5 and
   `docs/design/phase2-workflow-metrics.json`.
6. **Compatibility and evidence.** `performance-baseline.mjs` now resolves a
   full Chromium executable (never a CDP-identity-less headless shell) for its
   `Page.getAppId` assertion, without weakening it; `browser-runtime.mjs`
   discovers installed full Chromium builds. The browser suite runs on a
   compatible Chromium; Android instrumentation, populated signed upgrade from
   public 0.36.1 and demo isolation are recorded in §6.

### Preset justification — all four kept
| Preset | Distinct job | Configuration (existing switches only) |
| --- | --- | --- |
| **Strength** | Dedicated strength app | Running/Fasting hidden, Recovery on, hybrid off; strength-first Home order; Progress hides module-gated domains. **Health is never changed**: Strength works with connected health/recovery exactly as configured. |
| **Hybrid** | Connected strength + endurance | Running/Recovery on, optional Fasting off, hybrid on; default Home/Progress order; Health stays as configured. |
| **Running** | Endurance-first while retaining strength logging | Running/Recovery on, Fasting off, hybrid on for endurance Home summary; Home order puts endurance second and hides hybrid balance; Progress hides balance; Health stays as configured. |
| **Custom** | Individual control and restoration | No blueprint; stores/restores the athlete's exact previous preset-owned modules, hybrid flag and Home/Progress hidden/order layout. Snapshot refreshes on manual edits; active Custom is idempotent. |

Existing 0.36.1 profiles are never rewritten on upgrade: without a stored
preset they keep every setting, see **Current · Custom**, and only change when
they explicitly choose a preset or a module/card (which moves an active preset
to Custom). Presets never delete records; History and export remain available
with modules hidden. The connected-provider state (`garmin`, `healthConnect`)
is never rewritten by preset application/restoration.

### Complexity consolidation decisions
- Experience presets replace repetitive manual module/layout configuration;
  onboarding focus maps to a preset inside the existing 5 steps (no new step).
- Optional fasting is off in every preset blueprint (Strength/Hybrid/Running)
  and remains individually available under Modules; the existing default
  profile is preserved for upgraded users.
- Connected health is deliberately separate from training presets: there is no
  preset blueprint field for `modules.health`, no preset mutation of provider
  state, and the native gate shares the existing Health module switch rather
  than adding another setting. A distinct **Restore previous layout** button
  makes restoration explicit instead of overloading Custom selection.
- Recovery owns the Home recommendation when it has a decision; no second
  coaching line is added. Readiness copy remains evidence-labelled.
- Share Studio and advanced Settings remain on their existing focused leaves;
  no new tab or card stack was added.
- Exercise *duplication* was deliberately not added: the canonical workout
  keys lifts by exercise name and a second same-name lift in one session would
  duplicate volume/PR attribution. Set duplication already exists in Set
  options and was retained/verified.

## 2. Implementation summary
- **Presets / snapshot / health separation** — `js/experience-presets.js`
  (preset-owned module ids only, inference-free upgrade read, transactional
  apply, refreshed/idempotent Custom snapshot, restore action, onboarding
  mapping); `js/ui/customize-sheet.js` rolls back the snapshot too; Settings →
  Training → Modules experience cards, explicit **Restore previous layout**
  action and health-preserving copy; registry keys `experiencePreset`/
  `experienceCustom`; onboarding focus derives Strength/Running/Hybrid with no
  extra step. Manual edits never change `settings.modules.health`.
- **Native background gate** — `js/health/health-bridge.js`
  `syncNativeHealthBackground()` is called by `applyModuleVisibility()` on boot
  and every change; Android `HybridHealthBridge.setBackgroundSyncEnabled()`
  persists the gate in `HealthBackgroundGate`, cancels Health Connect/Garmin
  unique WorkManager work when off, re-checks the gate in both workers and
  reschedules when on; MainActivity reconciles on create/resume.
- **Workout presentation** — `js/workout/presentation.js`, registry key
  `workoutPresentation` (Standard/Focus/Compact), Workout settings + Settings →
  Workout controls, CSS presentation-only rules in `css/styles.css`. Focus
  shows previous performance above rows and highlights the next set; Compact
  increases row/header density and hides secondary disclosure; switching never
  re-renders, duplicates sets, resets or unpauses rest, changes scroll or
  calculations.
- **Direct entry, corrections and side drafts** — numeric set/side focus
  selects existing values; Enter advances weight → value → next set and
  independent-side weight → value → side/next row; `reconcilePrescribedSets`
  preserves independent-side drafts/choices; completed-set corrections
  revalidate and refresh live totals/PR stamps immediately.
- **Equipment-aware weight choices** — `js/workout/weight-choices.js` reads
  active profile availability and exact reachable plate totals within owned
  pair caps (configured bar), dumbbell ladders, enabled machine/cable stacks,
  or configured band weights converted from canonical kilograms; returns none
  for unavailable kit. Set options renders up to four 44px chips per target;
  independent L/R rows show separate Left/Right chip groups; tapping a chip
  writes through that row input's canonical input/change path, and manual entry
  remains. History/progression are untouched across profile switches.
- **Reliability** — Garmin auto-sync/background scheduling and stage drain skip
  when the Health module is off; fasting ticker/detail/nudge respect the
  Fasting module; `writeLocalNow` retries a quota-failed non-split write once
  without rebuildable `exerciseStats`/`loadMetrics` caches only.
- **Demo** — seed uses the Hybrid preset (Fasting hidden, Health configured with
  simulated data) and Standard view; demo sheet advertises presets/views;
  preference changes, refresh, reset, exit, workout completion,
  service-worker update and offline reload stay isolated while health state
  remains intact.
- **Tooling** — compatible full-Chromium resolution for
  `performance-baseline.mjs`; separate-stage repeated workflow metrics;
  expanded Phase 2 browser check (health-preserving presets, restore action,
  idempotent Custom, independent side chips, 320/390/412px @200% for all modes,
  backup restore with preset preferences); native gate instrumentation test.
- **Docs** — reconciled roadmap versions/declared intent count (517), current
  0.36.1/0.37.0 versioning, Android downgrade/backup recovery guidance,
  demo-mode notes, engineering contracts, screenshot notes and this evidence.

## 3. Roadmap traceability
| Outcome / requirement | Status | Evidence |
| --- | --- | --- |
| Optional Strength/Hybrid/Running/Custom presets; Settings + onboarding; existing users unchanged; switch back restores Custom; health separation; hidden data preserved; no background work inactive; no extra tabs | Delivered | `tests/experience_presets.test.js`; `tests/health_bridge.test.js`; `scripts/phase2-experience-browser-check.mjs`; `HealthBackgroundGateInstrumentedTest`; screenshots |
| Complete Custom snapshot lifecycle (Custom↔presets, manual module/card changes, restart/backup, unlabelled upgrade, repeated selection) | Delivered | `tests/experience_presets.test.js`; browser restore/idempotency assertions; archive restore section in `scripts/phase2-experience-browser-check.mjs` |
| Workout Standard/Focus/Compact distinct and sharing one canonical session; preserve inputs/completion/rest/pause/scroll/calculations; 320/390/412px + 200% | Delivered | `tests/workout_presentation.test.js`; `scripts/phase2-experience-browser-check.mjs`; screenshots |
| Equipment-aware weight selection for bars/plates, dumbbells, machine stacks, bands, independent sides, bodyweight/assisted, metric/imperial; manual entry; history stable across profile switches | Delivered | `tests/workout_presentation.test.js`; browser independent-side + profile-switch checks; set options screenshots |
| Diagnose ~4 s workflow timings; repeat runs, median/slower percentile; optimise confirmed bottlenecks only | Delivered | `scripts/phase2-workflow-metrics.mjs`; `docs/design/phase2-workflow-metrics.json`; §5 |
| Demo integration and isolation across tabs/refresh/reset/exit/preferences/completion/SW update/offline | Delivered | `scripts/demo-mode-browser-check.mjs` (extended health assertions) |
| Browser compatibility for performance baseline without weakening assertions; complete compatible browser inventory | Delivered | `scripts/browser-runtime.mjs`; `scripts/performance-baseline.mjs`; §6 |
| Android instrumentation; populated signed upgrade from public 0.36.1; backup restore; beacon absence | Delivered | §6; private signed upgrade evidence; production response check |
| Version 0.37.0 / code 1654; signed Garmin APK + private AAB | Delivered privately | `package.json`, `js/constants.js`, `js/build-info.js`, `sw.js`; private candidate artifacts in §6 |
| Public beta status, no stable 1.0 claim | Preserved | Roadmap/versioning/handoff wording; no merge/deploy/tag |

## 4. Screenshots
Rendered and inspected before/after gallery:
[`docs/screenshots/phase2-personalisation/README.md`](../screenshots/phase2-personalisation/README.md).
Updated captures show the health-preserving Strength panel with **Restore
previous layout** (390 dark/light and 320/200%), Focus with previous
performance above rows (390 dark/light and 320/200%), and denser Compact rows
fitting four working sets plus add-set controls. Geometry for 320/390/412px at
200% across all three modes is asserted in `scripts/phase2-experience-browser-check.mjs`.

## 5. Workflow efficiency measurements (0.36.1 → 0.37.0)
Machine-readable full repeated-run evidence:
[`docs/design/phase2-workflow-metrics.json`](phase2-workflow-metrics.json).
Real Chromium, same machine, pinned synthetic athlete, trusted event counts;
7 runs per journey (3 for the heavy offline fixture). Each row is median / p90
wall time for the measured workflow, with app startup separately reported.
`fixtureMs` (~30–40 ms context/seed), `startupOverlayMs` (~18 ms first-paint
milestone dismissal), `interactionMs`, `destinationMs`, `overlayMs` and
`fixedWaitMs` (0 in every measured journey) are in the JSON samples.

| Workflow | 0.36.1 median / p90 | 0.37.0 median / p90 | 0.37.0 breakdown | Result |
| --- | --- | --- | --- | --- |
| New strength athlete onboarding → first set → finish | 884 / 1,016 ms (12 clicks, 0 keys) | 952 / 1,009 ms (12 clicks, 0 keys) | startup 1,282 ms; interaction 627; destination 325; overlay 8; fixed 0 | Same steps/clicks; p90 equivalent |
| Existing athlete starts today's planned session | 188 / 192 ms | 187 / 191 ms | startup 587; interaction 178; destination 9 | Equivalent (~0.19 s) |
| Experienced lifter logs three sets with keyboard flow | 178 / 179 ms | 178 / 180 ms | startup 548; interaction 173 | Equivalent (~0.18 s) |
| Hybrid athlete reviews today + recovery Progress | 134 / 143 ms | 141 / 143 ms | startup 550; interaction 130; destination 9 | Equivalent (~0.14 s) |
| Athlete changes gym equipment profile | 198 / 206 ms | 205 / 209 ms | startup 585; interaction 176; destination 17 | Equivalent (~0.21 s) |
| Return after interrupted workout → resume | 94 / 113 ms | 98 / 118 ms | startup 550; interaction 85; destination 10 | Equivalent (~0.10 s) |
| Review previous exercise performance | 128 / 128 ms | 126 / 129 ms | startup 551; interaction 121; destination 3 | Equivalent (~0.13 s) |
| Change to a strength-focused experience | 362 / 374 ms (11 clicks, 4 changes) | **229 / 231 ms (4 clicks, 0 changes)** | startup 548; interaction 184; destination 42 | **-64% clicks, -37% median time** |
| Offline heavy-history Progress load (180 archived weeks) | 528 / 530 ms | 537 / 537 ms | startup 452; interaction 532; destination 4 | No regression (+~2%) |

**~4 s diagnosis and optimisation decision.** The previous single-run table
showed ~4.1 s for start-session, hybrid review, gym change and experience change
because Playwright's first click waited for the 3.6 s auto-dismiss of a
synthetic first-paint milestone celebration overlay (the overlay intercepted
pointer events; the click was not delayed by app logging or rendering).
`scripts/phase2-workflow-metrics.mjs` now times the overlay handling separately
and dismisses it deterministically, uses state waits rather than the old 80 ms
fallback sleep, and reports fixture/browser init, app startup, interaction,
destination readiness, overlay handling and fixed waits independently across
repeated runs. No confirmed product bottleneck remains in these journeys or
offline Progress, so no product code was changed on timing evidence alone.

## 6. Verification
- Static + unit: `npm run verify` (typecheck, `version:check` 0.37.0/1654,
  `build-id:check` **`b51ddcb2630a9`**, `precache:check` cache
  **`openhybrid-v122-merge-h1177d4ed668e`**, workflow/theme guards, Node tests
  and smoke) passed with **4,432 Node tests (0 fail, 0 skip)**, including new
  preset/health/snapshot/gate/weight-choice/side-draft coverage.
- Browser compatibility + inventory: `scripts/performance-baseline.mjs`
  passed standalone with `PLAYWRIGHT_CHROMIUM_PATH` pointing at
  chrome-headless-shell by automatically resolving installed full Chromium
  for the intact `Page.getAppId` assertion (`Performance baseline passed`,
  30/30 repeated offline launches, bounded DOM). The complete local inventory
  (`scripts/run-browser-checks.mjs` against full Chrome for Testing 1260,
  concurrency 2) passed **90/90 checks in 1,255.7 s with no failures,
  including** `performance-baseline.mjs`, the expanded
  `phase2-experience-browser-check.mjs` and extended
  `demo-mode-browser-check.mjs`. A prior concurrency-3 pass hit one
  host-contention timeout on `theme-visibility-browser-check.mjs` (passed
  standalone) and was superseded by the clean 90/90 concurrency-2 run.
- Android build/lint/unit/release: local Gradle (`testDebugUnitTest lintDebug
  assembleDebug assembleDebugAndroidTest assembleRelease bundleRelease
  -Popenhybrid.garminPersonal=true`, JDK 21 / Gradle 9.1.0) succeeded
  (`BUILD SUCCESSFUL`). `scripts/verify-android-release.mjs --require-garmin-personal`
  passed: `app.openhybrid.android 0.37.0 (1654)`, certificate
  `48f2f16183534b4011c55aca641b557fd9aba3d535278d6ac62af87dbb9e0bc7`,
  compiled Garmin markers present.
- Android instrumentation: `connectedDebugAndroidTest
  -Popenhybrid.garminPersonal=true` on the `openhybrid_sex` emulator ran **21
  tests (24 reported incl. 3 phase-skipped seed/verify phases), 0 failed**,
  including the new `HealthBackgroundGateInstrumentedTest` (disabled gate
  persists, blocks Garmin scheduling, leaves no runnable WorkManager work;
  re-enable resumes scheduling). `scripts/android-personal-upgrade-check.sh`
  (base 0.36.1 debug APK → 0.37.0 debug APK, `--keep`) passed AndroidKeyStore
  credential tests (7), staged-sync tests (4), in-place upgrade seed/verify,
  process-restart seed/verify and existing app-data preservation.
- Populated signed upgrade from public 0.36.1: built a baseline 0.36.1 debug
  runtime from `cfa3f8ad`, seeded it through WebView DevTools with a populated
  synthetic profile (programme/history weeks 1–5, notes, custom profile
  `Upgrade Home Gym` with 15 kg bar/plates, dumbbell ladder, band weights,
  custom Home/Progress layout, Garmin config, Health Connect fixtures), copied
  the 0.36.1 app data into the installed public signed `openhybrid-0.36.1-build1653.apk`
  (verified 1653/0.36.1), added native marker files/prefs, and upgraded
  in-place with `adb install -r` to the final signed
  `openhybrid-0.37.0-build1654.apk` (verified 1654/0.37.0). Post-upgrade state
  mirror verification confirmed programme/customPrograms, weeks/history/notes,
  completed sets, core settings/modules, custom Home/Progress UI layout,
  active equipment profile/custom plates/dumbbells/bands, Health Connect
  history, Garmin config/sync flags/lastSync, absence of a forced preset key on
  an unlabelled 0.36.1 profile, and both native marker files preserved byte-for-byte.
- Demo isolation: `scripts/demo-mode-browser-check.mjs` passed with real+demo
  tabs, named/enumerated localStorage and IndexedDB isolation, preference
  changes (Hybrid→Running preset + Focus view, health module/data intact),
  refresh/reset/exit, workout completion, service-worker update, offline boot,
  Back/Forward and fail-closed initialisation; real data remained byte-for-byte
  unchanged.
- Backup restore: `scripts/phase2-experience-browser-check.mjs` imports a real
  `.ohb` archive through Settings → Data → Import/Replace, verifies the active
  preset (`hybrid`), Health disablement, Focus view, saved Custom snapshot and
  history survive restore + reload, and Custom restoration keeps health off.
- Production Cloudflare Web Analytics check: `https://openhybrid.app/` response
  HTML contains no `static.cloudflareinsights.com/beacon.min.js` /
  `cloudflareinsights` / `data-cf-beacon` reference (checked 23 Dec 2026) and
  CSP remains `script-src 'self'`; no tracking was added or CSP weakened.
- Artifacts (private, outside repo; candidate directory `candidate-0.37.0-1654/`):
  - `openhybrid-0.37.0-build1654.apk` — `4,461,204` bytes; SHA-256
    `5c0bba3a4dc600ce92272fd8decb09ade405b862f97cfcf20a1d447dbe338964`
  - `openhybrid-0.37.0-build1654.aab` (private) — `5,450,914` bytes; SHA-256
    `93519913532ba436035083d45e0d72a2cd17887b354d0a6fef42c8283fdac8aa`

## 7. Publication outcome and remaining gates

0.37.0 was approved by the owner and released through the protected workflow:
PR #19 merged on `main` as `5a3c17b83ac2ce7e716390b79b8581d07f9b892c`, production
web deployed as Worker `ed80a36b-69c0-43a6-b21d-cea1549514f6`, annotated tag
`v0.37.0` created and pre-release **OpenHybrid 0.37.0 — Personalisation &
Workout Views** published with `OpenHybrid-0.37.0.apk` (`4,461,204` bytes;
SHA-256 `5c0bba3a4dc600ce92272fd8decb09ade405b862f97cfcf20a1d447dbe338964`)
and `SHA256SUMS.txt`.

During final production capture/acceptance for 0.37.0 a genuine Standard-view
layout defect was found for routine-started one-off sessions: a long target
diagnostic/session key pushed the 44px superset and exercise-settings controls
outside the card at narrow widths (at 320px the settings control was clipped).
It was resolved through the protected release process as **0.37.1 / Android
versionCode 1655** (PR #20, commit
`5ee1097db638eae914f01b707a54bd48fbb79a94`, build `ba2bbe8b8eaf8`, cache
`openhybrid-v122-merge-hf5c6c8f11e35`): header text/click-zone wrapping plus
real-Chromium regression coverage at 320/390/412px and 200% text. Production
deployed 0.37.1 as Worker `4cc86a31-d65e-4b9f-9960-9e56b6dcad72` and published
pre-release **OpenHybrid 0.37.1 — Personalisation & Workout Views (0.37.0
hotfix)** with `OpenHybrid-0.37.1.apk` (`4,461,352` bytes; SHA-256
`7f32b3c3555a0fb7dc0fb1242dcdb7fe8a50ebed116ce884f4b31dad1b161861`) and
`SHA256SUMS.txt`. The 0.37.0 tag, release and assets were preserved unchanged;
the private 0.37.1 AAB (`5,451,034` bytes) is never published.

Verification after publication: exact-head GitHub required checks passed for
PR #19 and PR #20; clean `npm run verify` passed 4,432 Node tests; local full
browser inventory 90/90 passed in 1,480.7 s; production acceptance passed
route/header/CSP/beacon/parity checks, 134 Phase 2 feature assertions, 81 demo
assertions, 5/5 routine-header layout checks at 320/390/412px and 200% text,
PWA upgrades preserving existing profiles and no forced presets, and Android
build/instrumentation plus a signed 0.37.0→0.37.1 in-place upgrade with
preserved app data/markers and clean cold launch.

Remaining human gates: physical Pixel 8 Pro acceptance (install/upgrade with
real data, new Experience controls, Focus/Compact logging, equipment weight
chips, keyboard/IME, rest notification, Back/insets, offline launch/update,
export/restore and downgrade drill); live Garmin/Health Connect account checks;
and legal/privacy review. Keep Cloudflare Web Analytics disabled (verified
absent from `/` and `/demo`; strict CSP remains). No public AAB or Play Store
listing is authorised.
