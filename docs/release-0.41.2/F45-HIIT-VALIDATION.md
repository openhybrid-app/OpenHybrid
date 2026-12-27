# OpenHybrid 0.41.2 — F45, HIIT and conditioning validation

## Classification

`js/activities/classification.js` recognises and preserves canonical types:
`functional`, `hiit`, `circuit`, `cross_training`, `cardio`, `elliptical`,
`indoor_cycling`, `rowing`, `walking`, `hiking`, `swimming`, `cycling`,
`mobility`, `yoga`, `pilates`, `motocross`, `motorcycling`, `enduro`, `other`,
plus existing run/treadmill/trail variants and strength.

Aliases verified/added: `f45`, `functional_training`, `functional_strength`,
`metcon`, `boot_camp`/`bootcamp` → `functional`; `amrap`, `emom`, `tabata`,
`hiit`, interval aliases → `hiit`; `crossfit` → `cross_training`;
`outdoor_cycling` → `cycling`. FIT sport/sub-sport classification maps F45
functional recordings and preserves original recorded sport separately for user
correction.

## Optional F45 class focus

`activitySubtype` is optional (`cardio`, `resistance`, `hybrid`, `other`) on:

- manual activities (`normalizeManualActivity`, sheet, sanitizer)
- imported/standalone recordings (`setRecordingUserFields`, sanitizer, merge
  protection, detail header)
- quick-start conditioning recorder

An F45 resistance class contributes overall conditioning duration/fatigue and
rated sRPE only; it creates **zero** strength sets, tonnage, e1RM, muscle
credits or fake exercises. Missing RPE leaves effort unknown.

## Imported activity detail

`js/activities/activity-detail.js` now includes:

- editable title/type via existing History rename/type flows
- in-place **Edit RPE, notes & focus** (`edit-recording-details` action →
  `js/activities/recording-metadata-sheet.js`) that updates the existing
  recording without creating a duplicate activity/recording; Cancel writes
  nothing and failed persist rolls back
- start/date, duration, moving/elapsed, average/max HR, HR chart and zones,
  calories, aerobic/anaerobic TE, provider training load (separate units)
- high-intensity minutes from recorded HR zones (Z4–5) or unavailable
- session RPE tile when present, notes section, class focus in header
- **How was this calculated?** contribution breakdown with modality minutes,
  sRPE once/unavailable, evidence confidence, missing evidence, duplicate
  warning/reconciliation and limitations
- motorised note: recorded distance retained but never human-powered distance,
  pace or running metrics.

## Timed conditioning quick start

New `js/activities/conditioning-timer.js`, launched from Train’s Log an
activity row and the global quick-start sheet via `open-conditioning-timer`:

- activity type (functional/HIIT/circuit/cross-training/cardio/elliptical/
  indoor cycling/rowing/mobility/yoga), optional class focus, optional name,
  session RPE, notes
- Start → Pause → Resume → Finish & save; shows active time and elapsed time;
  pauses excluded from active `durationSec`; elapsed pause context recorded in
  notes when significant
- saves one ordinary manual activity through the existing validated
  `upsertManualActivity` + state save path (rollback on failed persist);
  Cancel discards with no writes
- no GPS, sensors, permissions, new store or schema field; fully offline.

## Verification evidence

- `tests/training_integrity_accounting.test.js`: A1/A2/A3, F45 zero running,
  subtype normalization/sanitize, unrated effort unknown, metadata edit
  rollback/no duplicate, high-intensity 15 min, contribution HTML.
- `tests/training_integrity_golden.test.js`: golden 10–15.
- `scripts/training-integrity-browser-check.mjs`: real Chromium History F45
  detail, imported HIIT detail/edit, timer pause/resume active-time save,
  44px controls and no 390px overflow.
- Existing FIT fixture tests (`tests/fit_activity_engine.test.js`,
  `tests/activity_detail_share.test.js`, `tests/activity_import_flow.test.js`)
  continue to pass; additional-statistics disclosure count updated for the new
  high-intensity tile.
