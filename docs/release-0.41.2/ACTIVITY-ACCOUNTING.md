# OpenHybrid 0.41.2 — Canonical unified activity accounting

Owner: `js/activities/accounting.js` (with shared session RPE parser in
`js/metrics/session-rpe.js`). Pure, synchronous, no DOM/storage mutation.

## One physical session, one canonical record

`buildCanonicalActivitySessions(state, {tz, index})` produces session objects
from every supported source:

| Source | Identity | Notes |
| --- | --- | --- |
| Native strength week/day | `strength:<sessionId>` or `strength:<week>:<day>` | Working-set duration/RPE; attached recording enriches physiology on the same session |
| Native/manual/imported run/walk | `run:<sessionId>` or stable day fallback | Each same-day run is independent; walks classified separately |
| Manual activity | `manual:<id>` | Duration required; RPE optional; optional subtype/class focus |
| Standalone FIT/recording activity | `activity:<recordingId>` | HIIT/F45/cycling/motocross/etc.; duration/RPE/physiology from recording |
| Recording attached/supplementary | no second session | Enriches host strength/run row with physiology/provider fields |
| Restored/merged backup | same stable ids | Sanitizers preserve ids, links, RPE, subtype and notes |

Every canonical session carries:

- `id`, `sourceKind`, `origin`, `provenance`, `localDate`
- `startTs`/`startTime` where available; `endTs` where recording supplies it
- `activityType`, `activitySubtype`, `category`
- `durationSec`, `movingSec`/`elapsedSec` where available
- `rpe` (valid 1–10 or null), `rpeSource` (`session`, `set-average`,
  `recording`, `user`), `load` (sRPE only when both RPE and duration exist)
- `physiology` (avg/max HR, HR zones, high-intensity seconds/minutes, TE,
  provider training load, calories, recovery time, VO₂ max) when supplied
- `recordedDistanceM` and `distanceM` (human-powered only; null for motorised)
- `eligibility` flags (`sRpeLoad`, `duration`, `running`, `walking`,
  `conditioning`, `endurance`, `motorised`, `strengthVolume`, `humanDistance`)
- `completeness` (`hasDuration`, `hasRpe`, `hasPhysiology`, `hasDistance`,
  `hasStartTime`, `hasRecording`, score 0–100)
- linked manual/recording identity and explicit reconciliation state

## Modality categories and units

`strength`, `running`, `walking`, `conditioning`, `endurance`, `motorised`,
`mindBody`, `other`.

Units are never summed across incompatible definitions:

- sRPE load points = RPE × minutes (only rated, timed sessions)
- strength external volume = kg from set calculation snapshots
- running/cycling human distance = km/m (motorised recorded distance separate)
- conditioning duration = minutes; provider training load/TE kept in owner units
- muscle exposure = weighted set credits (heuristic, strength sets only)
- high-intensity exposure = HR-zone 4–5 minutes where zone evidence exists,
  otherwise unavailable; hard-RPE sessions counted separately.

## Deduplication and reconciliation

1. **Dated slot index** deduplicates legacy duplicate slots by identity; undated
   slots are preserved excluded, never dated to today.
2. **Explicit manual→recording link** (`manual.linkedRecordingId`) reconciles
   onto the recording session once; manual RPE/subtype/notes fill gaps without
   overwriting recording data. Dangling links keep the manual record once.
3. **Same recording id on multiple canonical rows** keeps the richer row once
   and reports `duplicate-recording-identity`.
4. **Attached/supplementary recordings** enrich their host and never add a row.
5. **Ambiguous same-day manual + imported records** (same category, similar
   duration, optional start-time match) are reported as
   `possible-duplicate-activity` with `ambiguous:true`, `reconciled:false`,
   `action:'review'`. They are NOT auto-merged merely because they share a day.
   Explicit linking reconciles them; contribution UI and import preview warn.
6. **Legitimate multiple workouts per day** (e.g. two F45 classes, morning +
   evening) are preserved as separate sessions and never flagged as ambiguous
   when both are same source class or differ in evidence.

## Daily timeline

`aggregateActivitySessionsByDay` fills contiguous calendar days from first
session through `throughDate` (rest days are true zero rows). Legacy
`dailyLoadBreakdownTimeline` projects the exact historical shape for existing
consumers; `dailyActivityAccounting` exposes the full modality breakdown.

`js/metrics/hybrid-load.js` consumes canonical accounting directly, never
combining timeline totals with a second raw activity pass.

## Transparency

`buildActivityContributionModel(state, activity)` and
`renderActivityContributionHTML` expose:

- whether the record is included, its canonical category, duration and
  contributions by modality;
- exact sRPE calculation or “not calculated — session RPE not recorded”;
- high-intensity minimum from recorded zones or unavailable;
- provider load in separate units;
- data origin, completeness and confidence label;
- missing evidence, limitations, reconciliation and duplicate warning;
- excluded reason when a duplicate row is not counted.
