# Phase 3 — Adaptive Planning & Workout Flexibility (0.38.0 / 1656)

*Released 24 December 2026 as the OpenHybrid 0.38.0 public beta. Merged on
`main` as `e4b2689ababd048aa3fd688b799a137d19ff9bb8` (PR #22 squash; tree parity
`c3717de5a8d2127e4229667096dc3a03aab3fc91` with approved head
`8f7b2ee41493634cb68e0bdccf2c5d8c8cac21ef`); annotated tag `v0.38.0`;
production web Worker `fca03915-08a9-426c-b266-e59e94c6bcf2`; GitHub pre-release
`v0.38.0`. Sections 1–9 preserve the candidate evidence; §10 records production
acceptance and release closeout.*

## 1. Executive summary

Phase 3 consolidates adaptive scheduling, multiple training environments,
exercise substitutions, time-aware workout reduction, retention of useful
workout changes, a local quick builder and return-after-a-break guidance into
one local-first, deterministic, offline milestone. No account, backend, cloud
sync, external AI service, new wearable platform or network dependency was
added. Storage remains additive on schema **v23** (no migration).

All core decisions live in shared pure models consumed by both UI and tests:

| Area | Owner |
| --- | --- |
| Adaptive scheduling, missed-session previews, undo | `js/schedule/adaptive.js` |
| Training environments, session equipment stamping | `js/equipment-profiles.js`, `js/equipment/environments.js` |
| Substitution ranking, preferences, own-history load guidance | `js/workout/substitution-engine.js` |
| Time-aware workout estimate and adaptation | `js/workout/time-adaptation.js` |
| Keep useful workout changes and scoped retention | `js/workout/change-retention.js` |
| Quick workout builder | `js/workout/quick-builder.js` |
| Return after a break | `js/workout/return-to-training.js` |
| Contextual Studio sheets | `js/schedule/adaptive-sheet.js`, `js/equipment/environment-sheet.js`, `js/workout/time-adaptation-sheet.js`, `js/workout/quick-builder-sheet.js`, `js/workout/return-sheet.js`, `js/workout/finish-retention-ui.js` |

The default training workflow is unchanged: Home/Train/Progress/Plans remain
the four destinations, starting today's planned workout is one tap, ordinary
set logging has no new steps, and finishing an unchanged workout shows no
mandatory retention step. New tooling is contextual: Train's collapsed
"More ways to train", the cockpit's compact `Gym` / `Fit` / `Fit to time`
controls, the swap sheet, and the optional section inside the existing finish
review.

## 2. Requirements traceability

| Requirement | Implementation | Automated evidence | Visual/demo evidence |
| --- | --- | --- | --- |
| **3A Adaptive scheduling** — fixed, flexible/rotating, hybrid, preferred/unavailable days, fixed commitments, optional recovery days; missed-session options (complete today, move, shift, skip, continue); preview with reasons, individual edits, Undo; no silent reschedule; progression/deload/identity preserved; week/month/multi-week; six required scenarios | `js/schedule/adaptive.js`, `js/schedule/adaptive-sheet.js`, existing `weekSchedule` owners, Train landing row | `tests/adaptive_schedule.test.js` (fixed/rotating/hybrid, 4-in-3 squeeze, missed lower before long run, fixed weekend race, several missed, cross-week move, unfinished carry-over, skip + Undo) | `after-schedule-dark/light-390.png`, `after-schedule-dark-320-200pct.png`, `after-schedule-missed-dark-390.png` |
| **3B Multiple gyms/environments** — distinct maintained environments, equipment/plates/dumbbells/stacks/increments, machine identity + bench/seat/setup notes, preferred substitutions; quick switch before/during workout, temporary vs persistent; original equipment retained on completed sets; no GPS/location | `js/equipment-profiles.js` additive profile fields, `js/equipment/environments.js`, `js/equipment/environment-sheet.js`, cockpit `Gym`, `stampCompletedSet` additive `equipmentProfileId` | `tests/equipment_environments.test.js`, `tests/equipment_profiles.test.js`, existing `equipment-profiles-browser-check.mjs`, `phase3-adaptive-browser-check.mjs` temporary switch/stamp/restore | `after-environment-dark/light-390.png`, demo has three synthetic gyms |
| **3C Intelligent substitutions** — primary/secondary muscles, pattern, equipment availability, objective, familiarity, preferences, programme usage, accepted substitutions, exclusions/restrictions; ranked reasons; honest differences; no automatic weight transfer; own history or starting weight; session/remaining/restore; completed sets preserved | `js/workout/substitutions.js` base catalogue model + `js/workout/substitution-engine.js`; swap sheet rendering and preference actions in `js/workout/exercise-picker.js` | `tests/substitution_engine.test.js`, existing substitution/c1 performed-identity tests, `phase3-adaptive-browser-check.mjs` save preferred + alternative + completed-set identity | `after-swap-substitution-dark-390.png` |
| **3D Time-aware adaptation** — Adjust/Fit to time; 15/20/30/45/60/custom; estimate prescribed sets, warm-up, rest, type, history, transitions, unilateral, completed work, supersets; priorities and pins; accessories/sets/order/supersets; safe guardrails; honest impossible time; before/after preview Apply/Edit/Cancel; restore; completed work unchanged; intensity not increased; fair adherence/progression; adapted-session distinction | `js/workout/time-adaptation.js`, `js/workout/time-adaptation-sheet.js`, cockpit notice/Fit controls, `completion-policy.js` + `session-status.js` + `exercise-history.js` adapted metadata | `tests/time_adaptation.test.js`, `tests/finish_review`/completion tests, `phase3-adaptive-browser-check.mjs` preview/apply/restore + adapted notice | `after-fit-time-dark/light-390.png`, `after-cockpit-dark-390.png` |
| **3E Keep useful changes** — compare planned/completed, optional finish review, individual selection, scopes Today only / This routine / Future occurrences / Remaining programme weeks; exclude temporary weights/failures/recovery/one-off volume/time/temp equipment; never rewrite history or completed weeks; undo/recovery | `js/workout/change-retention.js`, `js/workout/finish-retention-ui.js`, finish modal mount | `tests/change_retention.test.js` (all change types, temporary/recovery exclusions, routine scope + Undo, built-in fork + activation preservation, remaining-weeks overrides) and `phase3-adaptive-browser-check.mjs` apply + Undo | `after-finish-keep-changes-dark-390.png` |
| **3F Quick builder** — available time, focus, equipment, preferred type, exclusions, intensity; considers recent training, upcoming programme, history, equipment, preferences; preview/regenerate/replace/lock/adjust/start/save routine; no duplicates; local/offline; secondary to structured programme | `js/workout/quick-builder.js`, `js/workout/quick-builder-sheet.js`, Train landing "Build a workout" | `tests/quick_builder.test.js`, `phase3-adaptive-browser-check.mjs` regenerate purity + one-session start, demo quick-builder smoke | `after-quick-builder-dark/light-390.png` |
| **3G Return after a break** — extended inactivity; resume unchanged, reduce weights, reduce sets, lighter return session, repeat current week, manual adjust; duration/consistency/history/sets/position/deload/feedback; distinguish imports/restores/new exercise/equipment; no medical claims; optional/declinable; no automatic rewrite | `js/workout/return-to-training.js`, `js/workout/return-sheet.js`, Train landing contextual row, return plan applied to next unstarted session suggestions/sets | `tests/return_to_training.test.js`, `phase3-adaptive-browser-check.mjs` evidence/choices/choice stored/plan template unchanged | `after-return-break-dark-390.png` |
| **3H UX & design** — Studio tokens, contextual surfaces, existing navigation, default workflow protected, Studio/Light, 320/390/412 + desktop + 200% text, visual refinement passes, accessibility | `css/adaptive.css`, existing Studio tokens, `js/ui/feature-sheet.js` managed-modal focus/Back/Escape contract, touch targets | `phase3-adaptive-browser-check.mjs` 320/200% geometry + focus/close, `phase3-release-rehearsal.mjs` 320/200% planned/routine/empty sticky controls, full browser suite | Before/after gallery: `docs/screenshots/phase3-adaptive/` |
| **3I Intelligence/calculation integrity** — shared logic, documented inputs/priorities, evidence vs heuristics, validate progression/history/volume/adherence/PRs/recovery/load/snapshots/modified completion; shortened session not full original prescription; substitution history not corrupted; missed session generates no data | Pure models above; `completion-policy.js`, `session-status.js`, `exercise-history.js` carry `adapted`/`adaptationKind`; unit tests assert no history/weight transfer | `tests/time_adaptation.test.js` adapted completion/summary distinction, `tests/equipment_environments.test.js` environment comparability, `tests/change_retention.test.js` no history rewrite, existing calculation suites | Model rules documented in §4 |
| **3J Demo & data compatibility** — demo scenarios for gyms/substitution/shortening/moving/building; demo isolation; 0.37.1 upgrades, programmes/routines, active workout recovery, backup restore, custom equipment, presets/layout/health prefs, history, offline; additive storage (no migration) | `js/demo/dataset.js` (3 environments, setup notes, schedule prefs, substitution prefs), `js/demo/ui.js`, additive settings/boot normalization in `state.js` + `import-validate.js` + registry | `tests/demo_mode.test.js`, `phase3-adaptive-browser-check.mjs` demo isolation, `phase3-release-rehearsal.mjs` 0.37.1-shaped upgrade digest/schema v23/offline SW, existing backup/migration suites | Demo route `/demo` |
| **3K Release quality** — production-equivalent staging/headers/redirects/SW/offline/upgrade/demo/planned-routine-empty/long names/views/narrow+text/touch/sticky/adaptive geometry; visual review; checks before release | `scripts/phase3-release-rehearsal.mjs` (`npm run phase3:rehearsal`), full browser inventory + new `scripts/phase3-adaptive-browser-check.mjs`, screenshots/visual review | `npm run verify`, `npm run browser:verify` (91 checks), `npm run phase3:rehearsal`, `npm run contrast:audit`, Android unit/lint/release verification | Gallery + manifest in `docs/screenshots/phase3-adaptive/README.md` |

## 3. Design and architecture decisions

- **Additive storage only.** New preferences live on registered settings keys
  (`settings.schedulePreferences`, `settings.substitutions`) and additive
  environment-profile fields (`environmentKind`, `notes`,
  `resistanceIncrementKg`, `exerciseSetups`, `preferredSubstitutions`).
  Session metadata lives beside the existing week data
  (`week.equipmentByDay`, `week.equipmentTemporary`,
  `week.sessionAdaptations`, `week.returnAdjustments`) plus root
  `returnPlan` / `weekRepeats`. Schema stays **v23**; boot/import normalize
  missing fields to safe defaults.
- **One owner per calculation.** Scheduling reuses `schedule/week.js` stamping;
  time adaptation reuses `set-plan.js` (`plannedSets`), `rest-duration.js` and
  `workout-order.js`; substitutions reuse `substitutions.js` and
  `exercise-history.js`; completion metadata reuses `completion-policy.js` and
  `session-status.js`; retention reuses `programs/editor/prescriptions.js` and
  `programs/week-overrides.js`.
- **No silent automation.** Schedule changes, time reductions, substitutions,
  retained edits and return adjustments are previewed and explicitly applied,
  with snapshot Undo. Missed sessions never advance progression.
- **Equipment identity.** Completed sets gain an additive
  `equipmentProfileId` when profiles exist. Previous-performance lookups in the
  logger filter out stamps from a different gym while keeping legacy unstamped
  rows compatible. Machine/setup notes are profile-scoped and do not copy to a
  new environment.
- **Honest adapted sessions.** Shortened or return-adjusted sessions carry
  `adapted`, `adaptationKind`, `originalPlannedSets` and `adaptedPlannedSets`
  metadata. Completion and History distinguish adapted work from the full
  original prescription; existing progression evaluators treat non-matching
  reduced set counts as uncomparable/hold rather than a missed target.
- **No location/tracking.** Environment switching is a manual profile choice;
  no GPS permission, location API or network call is used.

## 4. Recommendation inputs, priorities and evidence boundaries

These rules are deterministic product heuristics, not medical advice:

- **Time adaptation priority:** (1) completed work is immutable; (2) user pins;
  (3) compound/primary movements and earlier session order; (4) accessory sets
  trimmed before whole accessories are removed; (5) warm-ups, prescribed rest
  and safe execution are retained; (6) intensity is never increased to
  compensate; (7) if a minimal safe session cannot fit, the preview refuses
  honestly with a minimum time estimate. Estimates use prescribed sets, rest
  (per-set/plan/override/tier), warm-up allowance, setup, transitions and
  exercise type (compound/unilateral/time/distance). Historical duration is
  surfaced as context only, never blindly copied.
- **Substitution ranking:** movement-pattern match, primary/secondary muscle
  overlap, equipment availability, compound/isolation and unilateral fit,
  training goal (strength/hypertrophy/endurance), favourites, familiarity,
  accepted-substitution history, saved environment/global preferences and
  exclusions. No candidate is labelled equivalent; differences and own-history
  starting-load guidance are always shown, and source loads are never copied.
- **Quick builder:** deterministic focus-pattern selection with recent
  muscle-load deprioritisation (last 3 days), upcoming programme muscle
  awareness, favourites/familiarity, equipment availability, exclusions and
  time-fit trimming. Regeneration changes only the in-memory draft until Start
  or Save routine.
- **Return after a break:** uses the shared `PROGRESSION_RETURN` thresholds
  (15–41 days ease-back, >41 days restart) and dated app-origin history only;
  imported-only history is not proof of inactivity. Consistent recent trainers
  receive gentler suggestions; a planned deload week is not doubled. New
  exercises and changed equipment profiles start their own baseline. Feedback
  is a bounded nudge; no illness/injury inference or medical language.
- **Training literature alignment (evidence-based principle vs product
  heuristic):** progression overload, specificity/movement pattern similarity,
  fatigue management/recovery and RIR/RPE-guided effort are established
  training principles; the concrete percentage ranges (e.g. 5–20% return
  reduction), duration allowances (40–45 s/set, 3 min setup, 45 s transition)
  and priority scoring weights are conservative product heuristics, documented
  here and kept in pure modules so they can be tuned and tested. Existing
  equipment-step guidance references ACSM 2009/NASM 2–10% bands in
  `js/workout/adaptive-progression.js`.

## 5. Representative adaptation examples

- **Missed lower-body before a fixed long run:** Thursday, missed Wednesday
  Lower A, Saturday Long Run fixed. Options list Complete today (disabled with
  reason when today is occupied), Move to another day, Shift remaining (fixed
  long run stays on 2026-11-28 and is named in the preview
  `Long Run stays fixed on 2026-11-28`), Skip occurrence (no progression
  advance), Keep schedule. Logged Monday sets remain byte-identical; Undo
  restores empty schedule metadata.
- **Fit 72-minute-prescription style session to 20 minutes:** synthetic Upper
  Strength estimated `~42 min (40–45 min)` before; selecting 20 minutes
  produced `~17 min (about 17–20 min)` with Bench Press `4 → 2` sets and Row/OHP
  `3 → 1` each, 6 sets trimmed, retained compounds, intent "mostly retained",
  no completed sets touched; restoring original remaining returned the original
  scaffold and kept any post-adaptation completed work.
- **Substitution without load transfer:** swapping Bench Press offers
  Dumbbell Bench Press / Dip / Push-Up with "Close match", difference line
  "Different equipment — set up the movement fresh · Bodyweight/resistance
  type differs", and "No reliable history … Enter a conservative starting
  weight — the original exercise's load is not transferred." When own history
  exists (e.g. 22.5 kg × 10) it is used instead.
- **Return after 22 days:** recommendation around 10% lighter suggested loads
  and one fewer working set (gentler when recent consistency is high; 0% if
  Week 4 is already a deload); choosing "Reduce working sets" trims only the
  next unstarted session and stores an optional `returnPlan`; programme
  template and completed history are unchanged.
- **Quick builder:** 30-minute upper-body request returned Bench Press, Row and
  Overhead Press with 3 sets each and ~25–27 min estimated; regeneration wrote
  no workout week; Start created exactly one `session:str_*` week.

## 6. Automated verification and data integrity

See §8 for final run results after the release build. Pure tests cover:
requirements scenario matrix, equipment stamp comparability, substitution
honesty, time-adaptation feasibility/restore/completion metadata, change
retention scopes/undo, quick-builder purity/single-record start, return
distinctions/undo, and data import/export normalization. Browser checks add
real-Chromium coverage of the new sheets, focus/Back/Undo behavior, 320px/200%
geometry, demo isolation and production-equivalent staging/headers/offline
upgrade behavior.

## 7. Outstanding limitations and human maintainer gates

- Physical Android device acceptance (Pixel-class hardware), real Android
  sensors/permissions/alarms, Garmin Personal API live validation and Health
  Connect live validation remain human/physical gates and are not represented
  as completed here.
- Play Store publication, AAB public distribution, new running/platform scope
  and external network services remain out of scope/approval-gated.
- The return and time heuristics are deliberately conservative estimates;
  actual pace and response vary by athlete and device.
- Release publication (merge, tag, Cloudflare deploy, GitHub pre-release)
  required explicit owner approval; that approval was granted and the 0.38.0
  release was completed on 24 December 2026 (§10). Future releases still
  require explicit owner approval.

## 8. Final verification and artifact ledger

**Candidate identity (approved and released):** branch
`opencode/phase3-adaptive-planning` (PR #22, based on public `main@4f40c871`);
version **0.38.0** / Android versionCode **1656**; schema **v23**; internal build
**`bc14e7c4b9ac0`**; service-worker cache
**`openhybrid-v122-merge-h2cf91fa01dd3`**. Merged, tagged, deployed and
published 24 December 2026 (§10).

| Gate | Result |
| --- | --- |
| `npm run verify` | PASS — typecheck, version/build-id/precache/workflow/theme guards, **4,495 Node tests (4,495 pass, 0 fail, 0 skip)** and smoke. Note: an earlier run overlapping the full browser suite hit one timing-sensitive `perf_home` assertion (`computeDashboardModel` 82.74 ms/call under CPU contention); the isolated rerun above is clean and all 4,495 tests pass |
| `npm run browser:verify` (91 real-Chromium checks) | PASS — **91/91 real-Chromium checks passed in 1,135.3 s** (concurrency 3, one automatic timeout retry: `contrast-audit.mjs` exceeded its 300 s timeout during the full run and passed on retry in 353.6 s); zero failed checks |
| `npm run phase3:rehearsal` | PASS — staged allowlist root, strict CSP/security headers, `/index.html` → `/`, `/demo` rewrite and `/demo/` → `/demo`, adaptive stylesheet precached, active worker with content-derived cache, offline reload and offline `/demo`, populated 0.37.1 upgrade preserving weeks/completed sets/progression inputs/schema v23/theme/Focus presentation with zero page errors, and planned/routine/empty workouts at 320px / 200% text with visible 44px sticky controls and no horizontal overflow (40 assertions) |
| `npm run contrast:audit` | PASS — 1,562 text runs measured across 390px Light/Midnight/Slate/Forest/Ember; 0 P0, 0 P1, 0 P2, 0 skipped |
| `npm run perf:baseline` | PASS — first paint 76 ms online / 112 ms offline (budget 3,000 ms); active-view DOM bounded as history grows (0.17×, 372 → 65 nodes on offline heavy history; budget 2.0×); offline start renders (65 active-view nodes); same-machine wall-clock reported for comparison |
| `npm run tap:map` | 61/61 origins reached, 433 probed, 126 declared, 0 new defects; the same 2 pre-existing D3 rows in committed `docs/audit/tap-map.json` (`progress/recovery-performance` → `progress/recovery-metrics`, `history/detail` Share → `sheet/unidentified`) remain unchanged and are unrelated to Phase 3 |
| Android unit/lint | PASS — Gradle 9.1.0 / JDK 21 `testDebugUnitTest lintDebug` (BUILD SUCCESSFUL) |
| Android instrumentation | PASS — `connectedDebugAndroidTest` on API 36 emulator: 21 cases, **18 passed, 3 design-skipped seed/restart phases, 0 failed, 0 errors** |
| Signed Android release | PASS — `assembleRelease bundleRelease` with Garmin Personal API bridge; `verify-android-release.mjs --require-garmin-personal` verified identity `app.openhybrid.android` 0.38.0 (1656), non-debuggable, targetSdk 36 and certificate `48f2f16183534b4011c55aca641b557fd9aba3d535278d6ac62af87dbb9e0bc7` |
| Signed in-place upgrade | PASS — public 0.37.1 signed APK → candidate 0.38.0 APK on API 36 emulator; versionCode 1655→1656, versionName 0.37.1→0.38.0, app-private file and SharedPreferences markers byte-identical after `adb install -r`, cold launch alive, 0 fatal exceptions in logcat |
| Browser-check inventory | 91 checks (`scripts/lib/browser-check-inventory.mjs`), 524 declared navigation intents; `tests/doc_facts.test.js` passes |

**Candidate artifacts (retained privately outside the repository; never
committed and not published):**

- Published APK: `OpenHybrid-0.38.0.apk` (private pre-release copy
  `openhybrid-0.38.0-build1656.apk`) — `4,555,480` bytes; SHA-256
  `9af5c85b0ff8fa1a842d6f6c7dc0053a6e7941e0bd5db13a93910794d9d1d984`; GitHub
  asset also publishes `SHA256SUMS.txt`.
- Private AAB (never published): `openhybrid-0.38.0-build1656.aab` —
  `5,546,703` bytes; SHA-256
  `a5fd7a10dda38ced484e8acf32c1b20266789b9d5d14387403bf52b33d381c3a`.
- Private evidence directory: owner-controlled candidate directory
  `candidate-0.38.0-1656/` outside the public repository (artifact files,
  `README.md`, `evidence/` logs). Signing material remains in the separate
  private signing directory and is not copied into the repository.

**Visual review:** the rendered before/after gallery was opened and inspected
across Light/Studio dark, 320/390/412/desktop and 200% text. Findings were
fixed and recaptured: Light-mode secondary button/tag/chip contrast now uses
Studio tokens; substitution guidance uses natural casing and readable contrast;
the fit-to-time after-range is finite and consistent; the new cockpit Fit
control is 44px wide and stays on the single header row (`flex: 1 1 0` stats)
so the first working set stays above the pre-Phase-3 vertical baseline. The
final gallery shows no clipped/overlapping sheet controls or horizontal page
overflow, and final targeted geometry checks pass at 320px/200% text.

## 9. Workflow measurements

### 9.1 New Phase 3 adaptive workflows (5 repeated runs, 390×844 dark, synthetic state)

Measured with `scripts/phase3-workflow-metrics.mjs` (`docs/design/phase3-workflow-metrics.json`):
real headless Chromium, trusted Playwright clicks, wall time from first trusted
workflow click to usable result (fixture/browser startup and navigation before
the workflow excluded).

| Workflow | Median | p90 | Trusted clicks | Text inputs |
| --- | ---: | ---: | ---: | ---: |
| Missed session → move preview (open sheet, choose session, move-to-date, target day) | 411 ms | 435 ms | 4 | 0 |
| Temporary gym switch (open sheet → This session → stored) | 119 ms | 125 ms | 2 | 0 |
| Fit to time 20 min → Apply → adapted session stored | 148 ms | 153 ms | 3 | 0 |
| Substitution ranked swap (open swap → first alternative → modal closed) | 164 ms | 189 ms | 2 | 0 |
| Quick builder → 20 min Upper → Generate → Start | 393 ms | 549 ms | 3 | 2 |
| Return after a break → Reduce working sets → optional plan stored | 126 ms | 151 ms | 2 | 0 |

All six journeys succeeded in 5/5 runs with zero fixed automation sleeps; the
missed-session preview check verified `weekSchedule` remained empty until the
explicit Apply step (not exercised in this timing journey).

### 9.2 Ordinary daily workflow regression check (public 0.37.1 vs candidate)

`scripts/phase2-workflow-metrics.mjs` run against an isolated public
`main@4f40c871` (0.37.1) worktree and the candidate tree, same machine,
sequential runs: 5 runs per journey (3 for the offline heavy-history Progress
journey), 390×844 dark, synthetic data. Raw sanitized measurements:
`docs/design/phase3-standard-workflow-metrics.json`.

| Ordinary journey | Baseline median / p90 (0.37.1) | Candidate median / p90 (0.38.0) | App startup | Clicks (base/cand) | Inputs (base/cand) |
| --- | ---: | ---: | ---: | ---: | ---: |
| `new_strength_athlete_first_workout` | 945 / 968 ms | 936 / 975 ms | 1295 → 1325 ms | 12/12 | 3/3 |
| `existing_start_todays_session` | 203 / 220 ms | 217 / 236 ms | 533 → 651 ms | 1/1 | 0/0 |
| `experienced_lifter_logs_three_sets` | 228 / 234 ms | 274 / 277 ms | 584 → 711 ms | 3/3 | 18/18 |
| `hybrid_review_today_and_recovery` | 166 / 175 ms | 192 / 212 ms | 629 → 774 ms | 1/1 | 0/0 |
| `athlete_changes_gym_profile` | 248 / 253 ms | 269 / 288 ms | 673 → 826 ms | 3/3 | 0/0 |
| `returning_after_interrupted_workout` | 96 / 109 ms | 107 / 118 ms | 681 → 766 ms | 1/1 | 0/0 |
| `review_previous_exercise_performance` | 117 / 126 ms | 106 / 126 ms | 665 → 832 ms | 1/1 | 0/0 |
| `change_experience_preferences` | 266 / 279 ms | 295 / 314 ms | 698 → 862 ms | 4/4 | 0/0 |
| `offline_progress_heavy_history` | 588 / 598 ms | 360 / 651 ms | 518 → 641 ms | 1/1 | 0/0 |

All 9 journeys succeeded in every run (5/5, offline 3/3) with **zero fixed
automation waits** in both trees and identical click/input counts. Ordinary
daily interactions remain within ~0.1–0.95 s medians; the candidate shows
small increases of roughly 6–46 ms on most standard journey medians and
+26–130 ms in recorded app startup (650–865 ms vs 518–698 ms), consistent with
the added additive modules/stylesheet and single-machine run variance. No new
step, fixed wait or click was added to ordinary set logging; adaptive features
are contextual sheets reached only from Train/Cockpit/Fit/swap/finish actions.
The offline heavy-history Progress median improved (588 → 360 ms) while its p90
rose (598 → 651 ms), within run variance.

## 10. Production acceptance and release closeout (24 December 2026)

- **Owner approval and merge:** Owner approved candidate head
  `8f7b2ee41493634cb68e0bdccf2c5d8c8cac21ef` for merge, production deployment
  and GitHub Android public beta publication. PR #22 was marked ready and
  squash-merged through the protected workflow as
  `e4b2689ababd048aa3fd688b799a137d19ff9bb8`; merged tree
  `c3717de5a8d2127e4229667096dc3a03aab3fc91` equals the approved head tree.
  Exact-head required checks were green before merge; post-merge `main` Security
  scanning (Semgrep + Analyze JavaScript/CodeQL) completed successfully.
- **Production web deployment:** Clean worktree `npm ci` + `npm run verify`
  (4,495 tests) passed; Wrangler dry-run reviewed the allowlisted staged root
  (558 files including edge config/special files); deployed 24 December 2026
  from `main@e4b2689a` with message/tag `repo-e4b2689a` as Cloudflare Worker
  version `fca03915-08a9-426c-b266-e59e94c6bcf2`. Previous Worker 0.37.1
  `4cc86a31-d65e-4b9f-9960-9e56b6dcad72` is preserved for rollback.
- **Production verification (29 assertions):** `https://openhybrid.app` and
  `/demo` return 200 with strict CSP/security headers, no Cloudflare Web
  Analytics beacon, no external script or APK/AAB link; canonical
  `/index.html`/`/demo/` redirects and `www` apex redirect work; version 0.38.0,
  build `bc14e7c4b9ac0`, cache `openhybrid-v122-merge-h2cf91fa01dd3`, manifest
  identity preserved; 555/555 served runtime files byte-identical to the
  staged merged root (three non-served edge config/marker files excluded);
  service worker active, offline reload works, fresh boot emits zero page
  errors, zero console errors and zero external requests. Initial deploy edge
  propagation briefly returned 404 for `css/adaptive.css` immediately after
  upload; rechecking and the full rerun passed once assets propagated (no
  content change required).
- **Installed PWA upgrade (12 assertions):** A persistent real-profile copy
  holding 0.37.1 state (5 weeks of populated history, profile, settings,
  Health-off, custom layout, marker) was snapshotted before deployment and
  reopened after; it upgraded to 0.38.0/build `bc14e7c4b9ac0` with cache
  `openhybrid-v122-merge-h2cf91fa01dd3`, preserved every existing week/lift/
  set/routine/programme, body/measurement/recovery records and settings, kept
  Health-off/layout/presentation/marker, and reloaded offline cleanly with zero
  page errors.
- **Production feature acceptance (60 assertions):** Against production assets
  with isolated synthetic state: adaptive schedule missed-session detection,
  move preview, apply and Undo; temporary gym switch, stamping and machine setup
  notes; ranked substitutions with honest guidance, saved preferred alternative
  and completed-set identity; fit-to-time 20-minute preview/apply/restore and
  adapted notice; finish-review keep-changes apply and Undo; quick-builder
  preview/regenerate purity and one-session start; return-after-break evidence/
  choices without template rewrite; ordinary set logging and finish status
  (`finished`) with persisted values; 320px/200% schedule geometry; and demo
  schedule/environment/quick-builder isolation. Zero page errors.
- **Interactive demo acceptance (81 assertions):** Production `/demo` passed
  isolation, offline reload with the 0.38.0 cache, Reset/Exit/Get started,
  concurrent real/demo tabs, blocked services/GPS/backups, responsive 320px and
  1280px layouts and zero external requests/page errors. Phase 2 regression
  acceptance (134 assertions) also passed on production.
- **Production visual review:** 20 live production screenshots were captured
  (dark/light, 390px, 320px narrow mobile and 200% text; home, Train landing,
  schedule, environments, fit-to-time, quick builder, swap substitution, finish
  keep changes and return-after-break). All reported zero horizontal overflow,
  zero page errors and zero external requests; images were opened and
  inspected. The return-after-break capture uses the production origin with an
  isolated synthetic inactive-history fixture because the live demo athlete is
  recently active.
- **GitHub Android release:** Annotated tag `v0.38.0` points to
  `e4b2689ababd048aa3fd688b799a137d19ff9bb8` on `main`; GitHub pre-release
  <https://github.com/openhybrid-app/OpenHybrid/releases/tag/v0.38.0>
  publishes `OpenHybrid-0.38.0.apk` (`4,555,480` bytes; SHA-256
  `9af5c85b0ff8fa1a842d6f6c7dc0053a6e7941e0bd5db13a93910794d9d1d984`) and
  `SHA256SUMS.txt` only (no AAB). Anonymous download passed `shasum -a 256 -c`
  and `verify-android-release.mjs --require-garmin-personal` verified package
  identity, version 0.38.0/1656, certificate
  `48f2f16183534b4011c55aca641b557fd9aba3d535278d6ac62af87dbb9e0bc7` and
  compiled Garmin Personal API bridge markers. Previous releases/tags preserved
  unchanged. The tag-triggered Actions workflow failed closed at its
  disabled-publication guard as expected; local owner-authorised publication
  used the verified pre-built signed artifact.
