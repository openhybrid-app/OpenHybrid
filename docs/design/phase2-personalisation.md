# Phase 2 — Personalisation & everyday training (0.37.0 candidate)

*Baseline: public `main` `cfa3f8ad16cc767c75b4a8d180099931c688b4c3` / runtime release
`4096fbd7998133cac29f94d203c98bf00645994f` (0.36.1, schema v23, public beta).*
*Branch: `opencode/phase2-personalisation` (draft PR
[#19](https://github.com/openhybrid-app/OpenHybrid/pull/19)). Target: 0.37.0 / Android
`versionCode 1654`. **Unreleased candidate:** not merged, deployed, tagged or
published; no stable 1.0 acceptance is claimed.*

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
  recommendation owns the decision; hybrid balance/endurance surfaces already
  respect the hybrid presentation preference; fasting already gates nudges and
  the Progress band by module.
- Share Studio is already optional and entered only from a saved workout/activity;
  the exercise catalogue is already searchable with aliases, filters, favourites
  and lazy library loading.

### Findings that needed work
1. **No experience layer.** Running-focused or strength-only athletes had to
   manage up to four module switches, hybrid presentation and separate Home/
   Progress layouts by hand. Novices saw every optional module; switching
   experiences was slow and there was no way back to the previous layout.
2. **Workout presentation.** The cockpit had one dense view. Athletes wanting
   only the current exercise or tighter rows had no option, even though the
   compact/focus information already existed in the same DOM.
3. **Weight selection.** Plate hints/calculator and equipment profiles existed,
   but choosing a loadable barbell/dumbbell/machine weight from the set menu was
   manual; there was no equipment-aware suggestion list.
4. **Direct entry & corrections.** Enter advanced weight → reps → next set, but
   focusing a numeric field did not select an existing value, and correcting a
   completed set's weight/reps persisted state without refreshing the live
   volume/set totals until another tick.
5. **Demo discoverability.** The synthetic demo did not advertise the optional
   experience options or logging views.
6. **Reliability.** Inactive Health module did not stop Garmin automatic sync;
   a non-split localStorage quota failure rejected a valid save even when only
   rebuildable derived caches pushed it over the quota. Offline Progress was
   measured as an outlier candidate (536 ms baseline on the heavy fixture in
   local measurement — no regression found in 0.37.0; see §5).
7. **Documentation drift.** Roadmap tables still used 1.1.0/1.4.0 placeholders
   from the 0.33.1 baseline; versioning still described 0.35.0 as current; the
   Android downgrade restriction and safe backup/recovery procedure were not
   documented.

### Preset justification — all four kept
| Preset | Distinct job | Configuration (existing switches only) |
| --- | --- | --- |
| **Strength** | Dedicated strength app | Running/Fasting/Health off, Recovery on, hybrid off; strength-first Home order; Progress hides module-gated domains. |
| **Hybrid** | Connected strength + endurance | Running/Health/Recovery on, optional Fasting off, hybrid on; default Home/Progress order. |
| **Running** | Endurance-first while retaining strength logging | Running/Health/Recovery on, Fasting off, hybrid on for endurance Home summary; Home order puts endurance second and hides hybrid balance; Progress hides balance. |
| **Custom** | Individual control and restoration | No blueprint; stores/restores the athlete's exact previous modules, hybrid flag and Home/Progress hidden/order layout. |

Existing 0.36.1 profiles are never rewritten on upgrade: without a stored
preset they keep every setting, see **Current · Custom**, and only change when
they explicitly choose a preset or a module/card (which moves an active preset
to Custom). Presets never delete records; History and export remain available
with modules hidden.

### Complexity consolidation decisions
- Experience presets replace repetitive manual module/layout configuration;
  onboarding focus maps to a preset inside the existing 5 steps (no new step).
- Optional fasting is off in every preset blueprint (Strength/Hybrid/Running)
  and remains individually available under Modules; the existing default
  profile is preserved for upgraded users.
- Recovery owns the Home recommendation when it has a decision; no second
  coaching line is added. Readiness copy remains evidence-labelled.
- Share Studio and advanced Settings remain on their existing focused leaves;
  no new tab or card stack was added.
- Exercise *duplication* was deliberately not added: the canonical workout
  keys lifts by exercise name and a second same-name lift in one session would
  duplicate volume/PR attribution. Set duplication already exists in Set
  options and was retained/verified.

## 2. Implementation summary
- **Presets** — `js/experience-presets.js` (pure blueprints, inference-free
  upgrade read, transactional apply, saved Custom snapshot, manual-change
  marker, onboarding mapping); Settings → Training → Modules experience cards
  and summaries; registry keys `experiencePreset`/`experienceCustom`;
  onboarding focus derives Strength/Running/Hybrid with no extra step.
- **Workout presentation** — `js/workout/presentation.js`, registry key
  `workoutPresentation` (Standard/Focus/Compact), Workout settings + Settings →
  Workout controls, CSS presentation-only rules in `css/styles.css`. Switching
  never re-renders, duplicates sets, resets rest or changes calculations.
- **Direct entry & weight choices** — numeric set/side focus selects existing
  values; Enter advances independent-side weight → value → side/next row;
  `js/workout/weight-choices.js` derives exact plate-buildable totals from owned
  pair caps, dumbbell ladders and per-exercise machine stacks; Set options
  renders 44px chips that write through the row's existing input/change path.
- **Corrections** — valid edits to a completed set immediately refresh live
  active-session volume/set totals (and invalid edits keep honest unticking).
- **Reliability** — Garmin auto-sync/background scheduling and stage drain skip
  when the Health module is off; fasting ticker/detail/nudge respect the
  Fasting module; `writeLocalNow` retries a quota-failed non-split write once
  without rebuildable `exerciseStats`/`loadMetrics` caches only, preserving all
  records.
- **Demo** — seed uses the Hybrid preset (Fasting hidden) and Standard view;
  demo sheet advertises presets/views; preference changes, refresh, reset, exit,
  workout completion, service-worker update and offline reload stay isolated.
- **Docs** — reconciled roadmap versions, current 0.36.1/0.37.0 versioning,
  Android downgrade/backup recovery guidance, demo-mode notes, engineering
  contracts and screenshots.

## 3. Roadmap traceability
| Outcome / requirement | Status | Evidence |
| --- | --- | --- |
| Optional Strength/Hybrid/Running/Custom presets; Settings + onboarding; existing users unchanged; switch back restores Custom; hidden data preserved; no background work inactive; no extra tabs | Delivered | `tests/experience_presets.test.js`; `scripts/phase2-experience-browser-check.mjs`; screenshots; preset module integration |
| Choose/reorder Home shortcuts and Progress sections | Retained + preset-driven | Existing Customize sheet/`ui` layout; browser preset restoration assertions; `customize-browser-check` |
| Workout Standard/Focus/Compact sharing one canonical session; preserve edits/rest/calculations | Delivered | `tests/workout_presentation.test.js`; `scripts/phase2-experience-browser-check.mjs`; screenshots |
| Equipment-aware weight selection; rapid keyboard entry; efficient correction; previous context; notes; rest interactions; unilateral; substitutions; duplicate sets | Delivered/retained | `tests/workout_presentation.test.js`; phase2 browser check; existing set-row/rest-timer/ux-active-workout/independent-side checks |
| Simplify coaching/recovery/hybrid/fasting/Share/catalogue/advanced Settings | Reviewed, targeted consolidation | Presets hide optional modules/cards; existing suppression/grouping verified; audit §1 |
| Demo integration and isolation across tabs/refresh/reset/exit/preferences/completion/SW update/offline | Delivered | `scripts/demo-mode-browser-check.mjs` (extended) |
| Reliability follow-up: quota recovery, inactive-module background, offline Progress, accessibility, downgrade docs | Delivered/measured | `tests/phase2_reliability.test.js`; metrics JSON; browser reflow checks; `docs/DEPLOYMENT.md` |
| Version 0.37.0 / code 1654; signed Garmin APK + private AAB | Delivered privately | `package.json`, `js/constants.js`, `js/build-info.js`, `sw.js`; candidate artifact directory |
| Public beta status, no stable 1.0 claim | Preserved | Roadmap/versioning/handoff wording; no merge/deploy/tag |

## 4. Screenshots
Rendered and inspected before/after gallery:
[`docs/screenshots/phase2-personalisation/README.md`](../screenshots/phase2-personalisation/README.md).
Covers 390px Light/Studio dark, 320px/200% Modules and Focus, Home/Progress
Strength vs baseline, Standard/Focus/Compact cockpit and Set options weight
choices.

## 5. Workflow efficiency measurements (0.36.1 → 0.37.0)
Machine-readable: [`docs/design/phase2-workflow-metrics.json`](phase2-workflow-metrics.json).
Real Chromium, same machine, pinned synthetic athlete, trusted event counts.

| Workflow | 0.36.1 clicks / keys / time | 0.37.0 clicks / keys / time | Result |
| --- | --- | --- | --- |
| New strength athlete onboarding → first set → finish | 12 / 0 / 6,392 ms | 12 / 0 / 6,356 ms | No extra step/click; equivalent |
| Existing athlete starts today's planned session | 1 / 0 / 4,136 ms | 1 / 0 / 4,135 ms | Equivalent |
| Experienced lifter logs three sets with keyboard flow | 3 / 21 / 218 ms | 3 / 21 / 201 ms | Equivalent (faster sample) |
| Hybrid athlete reviews today + recovery Progress | 1 / 0 / 4,097 ms | 1 / 0 / 4,087 ms | Equivalent |
| Athlete changes gym equipment profile | 3 / 0 / 4,132 ms | 3 / 0 / 4,158 ms | Equivalent |
| Return after interrupted workout → resume | 1 / 0 / 93 ms | 1 / 0 / 95 ms | Equivalent |
| Review previous exercise performance | 1 / 0 / 115 ms | 1 / 0 / 117 ms | Equivalent |
| Change to a strength-focused experience | 11 clicks / 4 changes / 4,611 ms | **4 clicks / 0 changes / 4,140 ms** | **-64% clicks, -10% time** |
| Offline heavy-history Progress load (180 archived weeks) | 0 / 0 / 536 ms | 0 / 0 / 540 ms | No offline outlier/regression |

## 6. Verification
- Static + unit: `npm run verify` passed typecheck, `version:check` (0.37.0 /
  1654), `build-id:check` (`b0a6c279e83c2`), `precache:check` (cache
  `openhybrid-v122-merge-h3ae15cfa7d52`), workflow/theme guards, **4,423 Node
  tests (0 fail, 0 skip)** and smoke.
- Real browser: complete local inventory run with the lightweight installed
  `chrome-headless-shell` completed **90/90 checks executed; 89 passed** in
  1,091.1 s at concurrency 3 (no retries in the final run), including the new
  `scripts/phase2-experience-browser-check.mjs` and the extended
  `scripts/demo-mode-browser-check.mjs`. The single failure was
  `scripts/performance-baseline.mjs` returning `installed identity changed
  (undefined)`: `chrome-headless-shell` does not expose Chromium's CDP
  `Page.getAppId`; all 30 repeated offline launches, installed-upgrade, offline
  and DOM checks in that script passed before that assertion. The same
  `node scripts/performance-baseline.mjs --required` then passed completely
  with full Chromium 1260 (`Performance baseline passed`, 30/30 offline
  launches, bounded DOM 372 → 65 nodes, offline render 65 nodes). No product
  failure remains; exact-head GitHub CI uses the project's standard Playwright
  Chromium.
- Verification corrections found and fixed during the run: (1) a newly added
  doc contained a private absolute path (removed); (2) Workout view was moved
  inside the existing first Workout logging group after `wlc05` caught the
  ordering contract; (3) Set options received a fixed-footer Remove control
  after `tap-audit` caught the added weight-choice block pushing Remove below
  the sheet viewport. Earlier full-Chrome local attempts hit host-contention
  timeouts (contrast/customize/home-today retried and passed; session-outline
  retried and passed), so the final clean run used the lightweight headless
  shell, with full Chrome used for the CDP-identity-dependent performance check.
- Android: local Gradle `testDebugUnitTest lintDebug assembleRelease
  bundleRelease -Popenhybrid.garminPersonal=true` succeeded with JDK 21 /
  Gradle 9.1.0 (`BUILD SUCCESSFUL`). `scripts/verify-android-release.mjs
  --require-garmin-personal` passed with bundletool:
  `app.openhybrid.android 0.37.0 (1654)`, certificate
  `48f2f16183534b4011c55aca641b557fd9aba3d535278d6ac62af87dbb9e0bc7`,
  compiled Garmin markers present.
- Artifacts (private, outside repo; candidate directory `candidate-0.37.0-1654/`):
  - `openhybrid-0.37.0-build1654.apk` — `4,457,320` bytes; SHA-256
    `2d39c1426c215cdb5bcb259f36a6bdbb3978785660c767b202776c52bf724dcb`
  - `openhybrid-0.37.0-build1654.aab` (private) — `5,446,206` bytes; SHA-256
    `005b377f0d9cd412c0ad9ba93757651ec05ddd01e6c50f496a8307312d7ded32`
- Demo isolation verified in Chromium across real+demo tabs, refresh, reset,
  exit, preference changes, workout completion, service-worker update and
  offline reload.

## 7. Release readiness and outstanding gates
The candidate is ready for owner review. It is **not** merged, deployed, tagged
or published; the existing 0.36.1 public beta remains production. Before any
public 0.37.0 release:
- owner approval of the exact branch head + green exact-head GitHub CI;
- owner review of draft PR [#19](https://github.com/openhybrid-app/OpenHybrid/pull/19) and green exact-head GitHub CI;
- physical Pixel 8 Pro acceptance of the built APK: install/upgrade over
  0.36.1 with real data, new Experience controls, Focus/Compact logging,
  equipment weight chips, keyboard/IME, rest notification, Back/insets,
  offline launch/update, export/restore and downgrade documentation drill;
- live Garmin/Health Connect account checks and legal/privacy review remain
  open human gates; no AAB publication or Play Store listing is authorised.
