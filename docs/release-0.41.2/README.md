# OpenHybrid 0.41.2 — Training Intelligence, Calculation Integrity & Unified Activity Accounting

**Branch:** `opencode/training-integrity-0.41.2`  
**Base:** public `main` (0.41.1 closeout, tree `0e7d3c5d9d32382143057d7d9613a8d0ff016bdf`)  
**Version:** 0.41.2 · **Android versionCode:** 1664 · **Schema:** v24 (unchanged) · **Internal build:** `b9bd61d517e34`  
**Status:** draft implementation / independent review pending. No merge, tag,
deploy, publication or signing change is performed by this branch.

## What this release establishes

0.41.2 corrects the accounting defects reproduced in released 0.41.1 and
establishes one canonical calculation path for every physical training session,
regardless of source (native strength/runs, manual activities, standalone FIT
imports, Garmin/Health Connect recordings, restored/merged backups,
reclassified activities and supplementary sensor recordings).

Every physical session is counted exactly once across History, Training load,
Hybrid load, Recovery/Readiness, hybrid balance and analytics, with modality
categories, eligibility, completeness, provenance and honest limitations.
F45/HIIT/conditioning becomes a first-class workflow with optional class focus,
in-place imported activity RPE/notes editing, high-intensity and physiology
detail, and a GPS-free timed quick-start recorder.

## Delivered scope

- **Canonical activity accounting** — `js/activities/accounting.js` builds one
  canonical session list (stable id, source, local date, start/end where known,
  classification/subtype, duration, moving/elapsed, RPE, physiology/provider
  evidence, eligibility, completeness, linked recordings) and the daily
  modality-separated timeline. Explicit links and identical recording
  identities reconcile once; ambiguous same-day manual/imported matches are
  reported for review and never auto-merged.
- **A1 fixed** — manual HIIT/F45/functional/cycling/motocross 45 min RPE 8 now
  contributes 360 sRPE once (not 720), 45 conditioning minutes, and 0 running
  minutes.
- **A2 fixed** — standalone imported HIIT now feeds the daily training-load
  timeline, ATL/CTL, TSB, readiness/recovery/fatigue context and weekly/historical
  trends; missing RPE remains effort-unknown with 0 sRPE, not zero effort.
- **A3 fixed** — non-running activities never inflate running duration or
  distance; motorised motocross/enduro retains duration, sRPE and recorded
  physiology while recorded motorised distance stays outside human-powered
  distance/pace/running metrics.
- **Additional corrections** — load-metric memo signature includes manual and
  recording changes; linked manual records are not duplicated in History;
  weekly heart-rate aggregation is duration-weighted.
- **F45/HIIT** — optional class focus (`cardio`, `resistance`, `hybrid`, `other`),
  no fabricated sets/reps/volume from HR or class type, high-intensity minutes,
  editable title/type/RPE/notes/focus on existing recordings without creating a
  duplicate, calculation contribution transparency, and a lightweight timed
  conditioning recorder from Train/quick-start (start/pause/resume/finish,
  active vs elapsed time, RPE, notes, offline, no GPS).
- **Golden + synthetic assurance** — independent expected-vs-actual golden
  examples (17 cases), the mixed-week golden (1,455 sRPE / 315 min), 365-day and
  730-day deterministic synthetic athlete simulations, permanent regression
  tests and a new real-Chromium browser check.
- **Dashboard foundation** — proposed architecture and three isolated
  interactive Studio 3.0 concepts under
  `docs/design/athlete-dashboard-0.42/`; not wired into production runtime,
  web root or precache.

## Deliverables in this folder

| File | Purpose |
| --- | --- |
| [README.md](README.md) | Release record and scope |
| [CALCULATION-INVENTORY.md](CALCULATION-INVENTORY.md) | Every calculation reviewed with evidence-backed classification |
| [FORMULA-REFERENCE.md](FORMULA-REFERENCE.md) | Formulas, assumptions, limitations and before/after impact |
| [SCIENTIFIC-EVIDENCE.md](SCIENTIFIC-EVIDENCE.md) | Recognised references and evidence boundaries |
| [DEFECT-REGISTER.md](DEFECT-REGISTER.md) | Defects with root cause, reproduction, before/after and coverage |
| [ACTIVITY-ACCOUNTING.md](ACTIVITY-ACCOUNTING.md) | Canonical unified activity accounting contract |
| [F45-HIIT-VALIDATION.md](F45-HIIT-VALIDATION.md) | F45/HIIT/conditioning validation and UX |
| [GOLDEN-TEST-RESULTS.md](GOLDEN-TEST-RESULTS.md) | Independent expected/actual golden results |
| [SYNTHETIC-ATHLETE-RESULTS.md](SYNTHETIC-ATHLETE-RESULTS.md) | Deterministic 365-day and multi-year results |
| [HISTORICAL-COMPATIBILITY.md](HISTORICAL-COMPATIBILITY.md) | Schema v24, backups, old history and athlete impact |
| [REQUIREMENT-TRACEABILITY.md](REQUIREMENT-TRACEABILITY.md) | Part A–L requirement mapping |
| [RELEASE-VERIFICATION.md](RELEASE-VERIFICATION.md) | Exact verification commands/results and remaining gates |
| [evidence/golden-results.json](evidence/golden-results.json) | Machine-readable golden expected vs actual |
| [evidence/mixed-week.json](evidence/mixed-week.json) | Machine-readable mixed-week expected vs actual |
| [evidence/defect-reruns.json](evidence/defect-reruns.json) | Machine-readable defect before/after reruns |

## Dashboard concepts

See [`../design/athlete-dashboard-0.42/README.md`](../design/athlete-dashboard-0.42/README.md)
and open `../design/athlete-dashboard-0.42/concepts/index.html`.

## Known limitations and remaining gates

- Dashboard concepts are design-only; no production 0.42 dashboard or sync
  implementation is included.
- Android local Gradle verification was attempted but blocked by this machine's
  JDK 26 / Gradle 9.1 / AGP 8.9.1 `jlink` transform incompatibility (no JDK
  17/21 installed, no signing keystore available); see
  [RELEASE-VERIFICATION.md](RELEASE-VERIFICATION.md). CI/owner must run Android
  unit/lint/build/instrumentation and the signed 0.41.1→0.41.2 in-place upgrade.
- Live Garmin Connect/Health Connect validation and physical Pixel 8 Pro
  acceptance remain manual owner gates.
- Consumer wearable metrics remain estimates; ACWR/readiness/recovery bands are
  documented heuristics, not diagnoses. Body-fat estimation and goal ETA
  projections remain intentionally unimplemented.

## Owner decisions still required before merge/release

- Approve or revise the 0.42.0 dashboard direction (A + C recommended default,
  B as configurable overlay).
- Approve the additive optional future sync protocol separately (not
  implemented).
- Approve the 0.41.2 release after independent review, full preflight/browser
  results and any required Android physical-device/live Garmin checks.
