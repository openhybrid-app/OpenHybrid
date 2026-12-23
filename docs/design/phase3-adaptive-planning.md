# Phase 3 — Adaptive Planning & Workout Flexibility (0.38.0 / 1656)

*Unreleased candidate on `opencode/phase3-adaptive-planning`. Production web
and the public Android beta remain on 0.37.1 / 1655 throughout development.*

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
  requires explicit owner approval. No merge/deploy/tag has been performed.

## 8. Final verification and artifact ledger

(Updated after final full verification, browser suite, Android and signed build.)
