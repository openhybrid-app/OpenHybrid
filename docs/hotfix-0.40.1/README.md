> **Review evidence preserved — superseded by the consolidated 0.41.0 candidate.**
> Following independent review, 0.40.1 is **not released**. This directory is
> retained as the historical hotfix review evidence (original PR #37 work);
> the same data/UI/Android corrections continue on the 0.41.0 foundation with
> further classification and recovery-integrity remediation. The privately
> signed 1661 build remains preserved outside the repository and is not
> published.

# OpenHybrid 0.40.1 hotfix — candidate record

**Status:** **Unreleased draft PR candidate** on `opencode/hotfix-0.40.1`, branched
from production `main` (`8bbcd2423df834efc8ce82a392d085e57501f261`). Version
`0.40.1`, Android `versionCode` **1661**, schema remains **v23**. No merge,
production web deploy, tag, public release or store publication is performed by
this candidate.

## 1. Catalogue-wide workout volume defects

### Root cause

Imported metadata-only exercises (not in reviewed overrides) were generated with
`requiresConfirmation: true`; `calculationSnapshotFor()` stamped those rows with
`implementsMovedPerRep: 0`. Any completed weighted repetition set on those
entries therefore calculated `0 kg` volume and, for paired dumbbells, could not
distinguish per-hand from combined entries. The UI convention label was also
derived from that zeroed snapshot.

### Fix

- `js/exercises/load-classification.js` deterministically classifies every
  catalogue entry from equipment, name and movement patterns using reviewed
  rules (barbell/EZ combined, paired dumbbells per implement, single/unilateral/
  alternating dumbbells, kettlebell, cable/machine stack, plate-loaded,
  bodyweight, added-weight bodyweight, assisted, banded, timed holds and loaded
  carries).
- `js/exercises/load-model.js` no longer stamps `implementsMovedPerRep: 0` for
  legitimate weighted exercises. `requiresConfirmation` is a review prompt for
  genuinely ambiguous entries, never a zero-volume switch. Band-only entries
  default to `loadMode: 'banded'` (separate band work, no fabricated external
  tonnage). Custom/unknown exercises use a conservative one-implement combined
  fallback, editable through the existing convention selector.
- Every ambiguous entry keeps the accessible convention selector in the
  exercise/session UI; explicit user, setup and per-set overrides remain
  authoritative for newly stamped snapshots.

### Classification results (generated)

See `LOAD-CLASSIFICATION.md` and `exercise-load-classification.json`:

- 5,718 catalogue entries classified (163 reviewed core + 5,555 imported).
- 3,025 legacy external repetition entries with the old zero-snapshot path
  identified; 3,037 rule-derived external entries; 2,929 rule-derived
  repetition entries.
- 2,766 legitimate weighted repetition defaults, 403 resistance-band defaults
  (banded), 447 explicitly prompted ambiguous entries.
- **0 legitimate weighted repetition defaults remain zero.**

## 2. One authoritative volume contract

`js/workout/volume-accounting.js` is the single policy consumed by active
workout totals, set/exercise totals, finish review, session recap, History,
Home/Progress analytics, session comparison, Share Studio and saved-workout
editing.

- Working volume uses canonical kilograms at full internal precision; surfaces
  convert/round only when presenting.
- Completed bilateral and fully completed independent-side sets count one
  working set and their work once.
- Partial independent-side work (one side completed) is preserved separately in
  `partialVolumeKg` / `partialTonnage`, shown as partial work, and never counts
  as a working set or inflates working volume or set counts.
- Warm-ups are excluded from working volume/sets.
- Assistance, bodyweight, band resistance, time and distance never fabricate
  external tonnage.
- Legacy rows without a v2 calculation snapshot retain their exact historical
  formula (including legacy basis/per-side behaviour).

Regression coverage includes the reported examples: 480/300/720/600 kg workout
sum, 4,680 → 6,300 kg recovery arithmetic, 105 × (5+5+4+4) = 1,890 kg, 30 kg
dumbbell pair = 600 kg for 10 reps, partial/full independent sides, warm-ups,
drop chains, assistance/bodyweight/bands/time/carry and legacy rows.

## 3. Historical volume recovery

`js/workout/volume-recovery.js` + `js/workout/volume-recovery-ui.js`:

- Targets only completed historical v2 snapshots matching the exact old defect
  signature (external-load, weighted repetitions, `implementsMovedPerRep: 0`,
  combined/standard fallback), skipping active/in-progress drafts, invalid
  snapshots and unaffected rows.
- `previewVolumeRecovery` is read-only and reports before/after totals per
  workout. Known-safe catalogue/user/setup conventions resolve automatically;
  ambiguous/unknown rows require an explicit choice and fail closed until every
  ambiguity is confirmed.
- Logged weights, reps, dates, names, notes, PR flags and frozen e1rm/PR policy
  are preserved; only affected frozen snapshot fields change. PR/e1RM records
  and historical logged values are never silently rewritten.
- `applyVolumeRecovery` is idempotent, saves compact exact before/after
  snapshots for rollback, and refuses to run without explicit confirmation.
  `rollbackVolumeRecovery` restores exact prior snapshots and skips rows that
  changed after recovery.
- UI: Settings → Data & privacy → Data & backup → **Check workout volume**
  (preview, ambiguous selects, apply, download/rollback backup) at 320/390 px,
  Light/Studio dark, 200% text and safe areas. Nothing runs automatically.

## 4. Android notification return experience

- `WorkoutLiveNotification` and `RestAlertScheduler` share one explicit
  `ACTION_OPEN_WORKOUT` pending intent targeting the active workout.
- `MainActivity` consumes the intent from cold start/`onNewIntent`, waits for
  the page to be ready and the activity resumed, reapplies safe-area insets on
  resume, and dispatches `hybrid:open-workout` only once.
- `js/app.js` returns to the active cockpit without rebuilding it when already
  visible at the preserved DOM/scroll position; from another surface it locates
  the single active session, restores the remembered cockpit scroll, closes
  overlays, and keeps unfinished inputs, active/expanded exercise, rest
  countdown and elapsed timer intact. Repeated taps no-op. Stale notifications
  without an active session/timer never open a cockpit and never resurrect
  completed or discarded sessions.

## 5. Finish review hierarchy

- `index.html`/`js/workout.js`: static "Workout review" eyebrow, copy inside the
  scrollable body (clear of the header), visible totals strip
  (Volume / Working sets / Exercises, using the canonical working-volume
  accounting) plus a separate partial-work note.
- One primary filled **Finish Workout**, secondary outlined **Resume Workout**,
  and separated destructive **Discard workout** requiring the existing
  confirmation dialog.
- `css/styles.css` + `css/studio3.css` style overrides are scoped to the finish
  review and volume-recovery surfaces so shared Studio action tokens (including
  Settings danger actions) remain unchanged. Verified 320/390/412 px, Light and
  Studio dark, 200% text, 44 px controls and no horizontal overflow.

## 6. Visual evidence

Before/after real-Chromium captures and sanitized geometry are under
`docs/hotfix-0.40.1/screenshots/`:

- `notification-return-750.png`: scroll position 750 preserved after return
  (before: reset to 0; after: 750).
- `finish-screen-{dark-390,light-390,320-200}.png`: before all three actions
  shared the teal fill; after primary is filled, secondary outlined neutral,
  destructive red-outline; totals/copy visible and header clearance verified.

## 7. Verification recorded for this candidate

- `npm test`, `npm run typecheck`, `npm run verify` (version/build-id/precache/
  workflow/theme/Studio 3 guards, 4,607 Node tests, smoke).
- Full real-Chromium inventory: 95 checks. Initial full run 94/95
  (`settings-components-browser-check.mjs` caught an over-broad Studio danger
  button override); the override was scoped, and the failed check plus affected
  finish-review, volume-recovery and active-workout notification checks were
  rerun green. Exact-head PR CI remains the merge gate.
- Android (Temurin 17 + Gradle 8.13): `testDebugUnitTest lintDebug assembleDebug`
  green; targeted instrumentation
  `WorkoutLiveNotificationInstrumentedTest` + `MainActivityInsetsInstrumentedTest`
  7/7 passed on the emulator.
- Private signed Garmin-enabled release-equivalent APK/AAB built with the
  existing signing identity and verified with
  `scripts/verify-android-release.mjs --version-code 1661 --version-name 0.40.1
  --require-garmin-personal` (package `app.openhybrid.android`, targetSdk 36,
  certificate fingerprint unchanged). Emulator upgrade from the public 0.40.0
  APK via `adb install -r` succeeded, with `versionCode=1661` and
  `versionName=0.40.1` confirmed; private artifacts remain outside the public
  repository.

## 8. Explicitly not done

No production merge/deploy, no public release/tag, no store publication, no
schema v24 activation, no production data migration, no owner-data modification
and no Advanced Programming production integration.
