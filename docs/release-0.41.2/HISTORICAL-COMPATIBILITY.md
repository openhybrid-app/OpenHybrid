# OpenHybrid 0.41.2 — Historical compatibility and athlete impact

## Schema and storage

- **Schema remains v24.** No migration, new persisted store or schema bump.
- Optional fields added to existing bounded records:
  - manual activity `activitySubtype` (`cardio|resistance|hybrid|other`) —
    absent/null for existing records
  - recording `sessionRpe`, `activitySubtype` — sanitized at import/restore
    boundaries, preserved through merge/re-import/update (user metadata wins)
- Existing `manualActivities`, `activityRecordings`, `activityTitles`,
  `activityTypeOverrides`, archived/one-off weeks, runs, strength sets,
  calculation snapshots, training maxes, plans, routines, Garmin/Health Connect,
  Android mirror, backup/restore and map privacy/consent fields are untouched.
- Old backups remain readable: sanitizers accept missing fields, normalize
  unknown subtype/RPE safely, preserve valid records and report drops per
  existing contract.
- No existing strength set, calculation snapshot, PR flag, programme or workout
  is rewritten. F45/HIIT reclassification only updates the existing recording
  metadata/week type as before.

## Derived metric impact (recomputed on read)

| Scenario | Before 0.41.2 | After 0.41.2 |
| --- | --- | --- |
| Manual F45/HIIT/functional/cycling 45 min RPE 8 | Timeline 360; hybrid cardio 720; 45 running min | Timeline 360; hybrid cardio 360; 0 running min |
| Imported standalone HIIT 45 min RPE 8 | Timeline/ATL/CTL 0; hybrid load 360 | Timeline + hybrid 360 once; ATL/CTL/readiness include it |
| Imported HIIT no RPE | Timeline 0; hybrid conditioning 45 | Timeline load 0 (effort unknown); conditioning 45; coverage unrated |
| Manual/imported motocross | Could enter generic endurance/running time | Motorised duration/sRPE/physiology preserved; never running/endurance human metrics; recorded distance separate |
| Manual activity linked to recording | Could appear twice in History/accounting | Reconciled once on recording session with manual RPE/notes/subtype fallback |
| Manual or imported activity edited | Memo could keep stale ATL/CTL | Signature includes manual/recordings; recalculates on save |
| Legacy weekly running average HR | Equal-weight across runs | Duration-weighted (rolling running metric already weighted) |

No historical record is deleted or reclassified by the release itself. An
athlete may see lower “cardio & conditioning load” where manual activities were
double-counted, higher ATL/CTL if they had imported conditioning, and zero
running attribution for non-running activities. Readiness/risk/recommendations
consume the corrected timeline only when the dated baseline evidence is
sufficient.

## Backups, merge, restore, re-import

- `sanitizeManualActivities` preserves valid subtype and fields.
- `sanitizeActivityRecordings` preserves session RPE and subtype.
- `mergeRecordingMetadata` protects user-owned title/notes/RPE/subtype from
  re-import/merge; replace mode replaces sensor data only, never user metadata.
- Manual import/merge deduplicates by stable ID as before.
- Explicit manual→recording links and ambiguous duplicate reporting work on
  restored state without special migration.
- Deleting/restoring manual or recording still uses existing snapshot/Undo path.

## Release/provenance preservation

Version mirrors synchronized to **0.41.2 / Android versionCode 1664**;
signing certificate, package id `app.openhybrid.android`, production origin,
existing release tags/assets, maps consent and Garmin/Health Connect boundaries
unchanged. No merge/deploy/tag/publish performed on this branch.
