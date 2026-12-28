# OpenHybrid 0.41.2 — Defect register

Synthetic fixtures only. Machine-readable reruns:
[`evidence/defect-reruns.json`](evidence/defect-reruns.json).

## D-001 — Manual activity double-counted and attributed to running (A1)

- **Severity:** High (athlete-visible training-load inflation; wrong modality).
- **Root cause:** `dailyLoadBreakdownTimeline` added every manual activity to
  the canonical `endurance` bucket, while `buildHybridTrainingLoad` separately
  added the same activity row to `externalPerceivedLoad` and conditioning
  minutes. Nothing separated manual conditioning/motocross from human-powered
  running in the hybrid dimensions.
- **Reproduction:** One manual functional/HIIT activity, 45 min, RPE 8.
- **Expected:** 1 session · 360 sRPE load · 45 conditioning minutes · 0 running
  minutes.
- **Previous (0.41.1):** History/timeline load 360; Hybrid cardiovascular load
  **720**; 45 min also attributed to running; same for functional, cycling and
  motocross.
- **Corrected:** Canonical session is counted once; 360 cardiovascular/hybrid
  load; 45 conditioning minutes; 0 running minutes. Two equivalent sessions
  total 720, never 1,440.
- **Affected consumers:** History, Training load detail, Hybrid load cards,
  Hybrid balance, Balance model, recovery/readiness context, weekly and
  historical load trends.
- **Historical implications:** Derived metrics recompute on read; no stored
  history is rewritten. Athletes who logged manual conditioning see lower
  duplicated hybrid cardio load; manual walking stays separate; manual
  motocross is no longer treated as endurance training in hybrid balance while
  its physiological sRPE remains in total canonical load.
- **Regression coverage:** `tests/training_integrity_accounting.test.js`
  (A1, equivalence loop), golden 10/11/15, synthetic 365/730-day simulations,
  `scripts/training-integrity-browser-check.mjs`.

## D-002 — Imported standalone activity omitted from daily timeline (A2)

- **Severity:** High (inconsistent load accounting; readiness/ATL/CTL blind to
  imported conditioning).
- **Root cause:** `dailyLoadBreakdownTimeline` read only strength slots, run
  sessions and manual activities. Standalone imported HIIT/functional/cycling
  activities live as archived recording rows not indexed as strength/run slots,
  so `buildHybridTrainingLoad` counted them while the daily timeline contributed
  zero. `loadMetricsSignature` also omitted manual and recording changes.
- **Reproduction:** Standalone imported HIIT recording, 45 min, `sessionRpe` 8.
- **Expected:** 360 sRPE in the canonical daily timeline AND 360 once in Hybrid
  Load; ATL/CTL include it; missing RPE stays 0 sRPE with 45 conditioning minutes
  and effort unknown.
- **Previous (0.41.1):** Hybrid load 360; daily timeline 0; ATL/CTL 0.
- **Corrected:** Both timelines derive from canonical accounting and report 360
  exactly once; ATL > 0 and CTL > 0 after one session; unrated import keeps 45
  conditioning minutes with no fabricated load or RPE.
- **Affected consumers:** acute load, chronic load, training stress balance,
  readiness load component, recovery baseline/evidence, fatigue/risk context,
  adaptive recommendations, weekly/historical trends, Home/Progress load
  summaries.
- **Historical implications:** Athletes with imported non-run activities now
  see those sessions in ATL/CTL/TSB and readiness context, which is more
  complete but may raise acute/chronic load versus 0.41.1. No stored activity is
  changed. Enabling/disabling or editing session RPE invalidates the load memo
  and recalculates immediately.
- **Regression coverage:** `tests/training_integrity_accounting.test.js`
  (A2, memo signature), golden 12/13/14, synthetic simulations, state signature
  test, browser check imported HIIT detail/edit.

## D-003 — Incorrect activity attribution and motorised semantics (A3)

- **Severity:** High (running duration/distance/pace contaminated; motorised
  evidence semantics).
- **Root cause:** Timeline used a generic `endurance` bucket with no modality
  category; manual/imported conditioning and motorised activities shared
  running-ish minutes and hybrid balance could treat motorised load as
  endurance. Motorised distance was never explicitly separated from
  human-powered distance in a canonical session model.
- **Reproduction:** Manual F45/cycling/functional alone; imported/manual
  motocross with recorded distance and RPE.
- **Expected:** Non-running activities produce 0 running duration/distance.
  Motocross retains duration, sRPE and recorded HR/zone/TE physiology but its
  recorded distance is never human-powered distance/pace/running metrics.
- **Previous (0.41.1):** Manual conditioning appeared in non-walk endurance/
  running minutes; motocross distance/physiology lacked an explicit canonical
  eligibility boundary.
- **Corrected:** Canonical categories (`strength`, `running`, `walking`,
  `conditioning`, `endurance`, `motorised`, `mindBody`, `other`) drive
  modality-aware consumers. Motorised sessions expose `recordedDistanceM` but
  `distanceM: null` and `eligibility.humanDistance: false`; hybrid balance
  excludes motorised, walking and mind-body from its strength/endurance split.
- **Affected consumers:** Hybrid Load dimensions, running analytics, Hybrid
  balance, Balance model, History metrics, activity detail.
- **Historical implications:** Motorised recorded distance remains available as
  evidence but never inflates running/cycling distance/pace. Athletes using
  motocross see it in External sport and total perceived effort, not as
  endurance training.
- **Regression coverage:** `tests/training_integrity_accounting.test.js` (A3,
  motorised, hybrid balance), `tests/metrics_running.test.js`, browser check.

## D-004 — Load metrics memo stale after manual/imported activity edits

- **Severity:** Medium (ATL/CTL/readiness could stay cached until an unrelated
  strength/run change).
- **Root cause:** `loadMetricsSignature` in `js/state.js` included strength/run
  slots only. Logging/editing/deleting manual or imported recording activities
  (including session RPE / classification) did not change the signature.
- **Previous:** `memoizedLoadMetrics` returned the previous ATL/CTL.
- **Corrected:** Signature now includes manual activity fields (id, date, type,
  duration, RPE, linked recording, subtype) and recording fields (type, date,
  duration, RPE, attachment kind, subtype).
- **Affected consumers:** persisted `appState.loadMetrics`, Home readiness,
  TSB/ACWR cards, recommendations, Recovery.
- **Regression coverage:** `tests/training_integrity_accounting.test.js`
  (`loadMetricsSignature` test), `tests/load_metrics_signature.test.js`.

## D-005 — Explicitly linked manual activity could still duplicate in History

- **Severity:** Medium (double History row / double accounting when a manual
  record links to a recording).
- **Root cause:** `manualActivityRow` exposed `recordingId` but not
  `linkedRecordingId`, while `buildActivityHistory` skips manual rows using
  `row.linkedRecordingId`. The skip rule never fired.
- **Corrected:** Row exposes `linkedRecordingId`; accounting reconciles an
  explicitly linked manual record onto the recording session exactly once,
  carries manual RPE/subtype/notes fallback, and keeps a dangling-link manual
  record counted once rather than silently losing it.
- **Regression coverage:** `tests/training_integrity_accounting.test.js` linked
  manual reconciliation test.

## D-006 — Legacy weekly average heart rate was not duration-weighted

- **Severity:** Low/Medium (legacy program-week running analysis could let a
  short run equal a long run; visible rolling metric already duration-weighted).
- **Root cause:** `weeklyHrSeries` averaged per-run average HR equally.
- **Corrected:** Duration-weighted average with simple-mean fallback only when
  durations are absent; updated pinned test to independent expected calculation.
- **Affected consumers:** legacy program-week running analytics/insights; rolling
  running metric already weighted by duration.
- **Regression coverage:** `tests/metrics_running.test.js`,
  `tests/training_integrity_accounting.test.js`.

## D-007 — Import preview did not warn about potential manual duplicates

- **Severity:** Medium (manual activity could be silently duplicated by FIT
  import).
- **Root cause:** `findImportMatches` scans stored weeks but not
  `manualActivities`.
- **Corrected:** FIT preview now calls `findPotentialManualDuplicates` and adds a
  warning for same-day compatible duration/start-time manual records; nothing is
  auto-merged. At accounting time the pair is flagged as an ambiguous duplicate
  candidate until explicitly linked.
- **Regression coverage:** `tests/training_integrity_accounting.test.js`
  ambiguous duplicate + link tests, browser check; import preview warning path.

## Independent review corrections (0.41.2, same schema)

- **R1** — Editing a restored manual activity previously discarded its
  recording link. Preserve the existing link through ordinary edits, keep
  recorded duration and RPE authoritative, and retain a visible manual row
  when the linked recording is absent. Regression: F45 360 sRPE once, then
  315 sRPE with manual fallback RPE 7.
- **R2** — A shared week attachment was incorrectly applied to every day.
  Require exact day/session scope for supplementary physiology and pending
  Garmin resolution; retain the older slot-key alias only when both explicit
  slot fields agree. Regression: two workouts remain 115 min and 920 sRPE,
  with only 10 minutes of high-intensity physiology, even after cloning state.
- **R3/R4** — Walking does not count as a run session. Custom recording
  titles survive canonical projection and appear in contribution evidence.
- **R5** — Timed conditioning now persists a recovery journal on this device.
  Reload and Escape retain active/pause state, start date, RPE and notes;
  finishing freezes the active duration and uses a stable activity ID.
  Confirmed discard and full device reset clear the draft. The journal is
  not portable backup data. Failed writes leave the draft recoverable.
  Cross-tab compare-before-write detects stale journal contents; this is
  not an atomic distributed lock, and physical-device process-death testing
  remains an acceptance gate.
- **R6** — Reuse the dated slot index on Home, index duplicate candidates
  by date and category, and invalidate load memo on attachment/identity/date
  changes. Historical readiness uses the same EWMA coefficients as current
  load. Baseline evidence uses distinct positive-load canonical dates instead
  of allocating calendar/category totals; the readiness trend reuses its
  existing daily evidence. Program-week projections remain distinct from
  calendar timelines.
- **R7** — Generated golden and mixed-week evidence now compares all declared
  expected fields, exits nonzero on mismatch, and distinguishes rated and
  unrated sessions. No weakened thresholds.
- **R8** — Record the approved Today/Week/Progress dashboard reference for
  the subsequent 0.42 review. No dashboard runtime changes.
