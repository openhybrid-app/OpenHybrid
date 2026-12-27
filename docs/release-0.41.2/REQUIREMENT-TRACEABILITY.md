# OpenHybrid 0.41.2 — Requirement traceability

| Requirement | Implementation / evidence | Status |
| --- | --- | --- |
| **A1** Manual activity double-counting | Canonical accounting + hybrid-load rewrite; `tests/training_integrity_accounting.test.js` A1; golden 10/11/15; browser F45 360 once; `evidence/defect-reruns.json` | Done |
| **A1** Manual conditioning attributed to running | Modality categories; running minutes/distance zero for non-runs; browser check | Done |
| **A2** Imported activity hybrid/timeline inconsistency | Canonical accounting includes standalone recordings in daily timeline; ATL/CTL/readiness tests; defect rerun | Done |
| **A2** Implications for ATL/CTL/TSB/readiness/recovery/fatigue/recommendations/trends | All consume canonical timeline/loadMetrics; memo signature fixed; formula/impact documented | Done |
| **A3** Non-running activities never inflate running | Category checks; running analytics/tests; browser check | Done |
| **A3** Motorised retains physiology without human distance/pace | `distanceM` null, `recordedDistanceM` preserved; motorised dimension; test | Done |
| **Regression tests before/with fixes** | Permanent test files + browser check added | Done |
| **B** Canonical unified activity accounting | `js/activities/accounting.js`; `ACTIVITY-ACCOUNTING.md` | Done |
| **B** Stable identity/source/date/timestamps/classification/duration/RPE/HR/provider/eligibility/completeness/links | Canonical session fields + contribution model | Done |
| **B** Support native strength/runs/manual/Garmin/FIT/Health Connect/restored/merged/historical/supplementary/edited/reclassified | Accounting covers all; restored merge sanitizers; tests | Done (Health Connect ingest maps to same activity/recording records) |
| **B** Duplicate detection/reconciliation, no ambiguous auto-merge, multiple/day preserved | Explicit links/recording dedupe; ambiguous review report; tests; import preview warning | Done |
| **B** Distinguish all duration/load/volume/exposure units; never sum incompatible | Modality categories; hybrid dimensions; documented | Done |
| **C** First-class F45/HIIT/functional/circuit/cross-training/bootcamp/cardio/AMRAP/EMOM/Tabata/cycling/walking/hiking/swimming/rowing/treadmill/mobility/yoga/motocross/enduro/other | Classification catalogue/aliases; tests; UI selectors | Done |
| **C** Preserve Garmin/FIT classifications and user correction | Existing classification overrides preserved; `setRecordingActivityType`; subtype edit | Done |
| **C** Imported activity detail: type/title/start/duration/HR/chart/zones/calories/TE/provider load/high-intensity/RPE/notes/contribution/recovery limits/source | `activity-detail.js`, contribution view, metadata sheet; tests + browser check | Done |
| **C** Edit RPE/notes without duplicate | `setRecordingUserFields` + metadata sheet; no new recording; browser check | Done |
| **C** Rename Garmin HIIT to F45 / classify | Existing rename + type + optional subtype; tests | Done |
| **C** Optional F45 subtype Cardio/Resistance/Hybrid/Other | `activitySubtype` normalized/sanitized/displayed | Done |
| **C** No fabricated exercises/sets/reps/muscle volume/weight from HR | F45 resistance contributes 0 resistance volume; test | Done |
| **C** Unrated retains duration/physiology; missing RPE not zero/default | Canonical model, hybrid load, contribution tests | Done |
| **C** Lightweight timed HIIT/conditioning flow | `conditioning-timer.js` from Train/quick start; start/pause/resume/finish/active/elapsed/type/RPE/notes; no GPS; browser check | Done |
| **D** Complete strength calculation audit (D1–D4) | Calculation inventory; golden 1–7; existing 5,718 catalogue/progression tests rerun and passed; no further strength defect found | Audited; corrections not needed beyond golden verification |
| **E** Endurance/physiology audit, cadence preserved, missing/zero/bounds/time-weighting/provider meaning | Golden 8/16/17; cadence tests; fixed weekly HR weighting; formula/evidence doc | Done |
| **F** Training load/recovery/readiness review; missing vs zero, rest, sparse, new athlete, DST/travel, future, illness/holiday, unrated; formulas/limitations; before/after | Canonical timeline; load baseline; DST/future/new athlete tests; synthetic holiday/illness; formulas/impact docs | Done |
| **G** Body composition/goal audit | Existing verified bodyweight models/tests; no fat/muscle inference; target projection explicitly not implemented; docs | Done |
| **H** Independent golden suite (17 examples + mixed week + combinations + 365-day/multi-year simulations) | `training_integrity_golden.test.js`, `training_integrity_accounting.test.js`, `training_integrity_synthetic.test.js`, `evidence/*.json` | Done |
| **I** Transparency/explanation across user surfaces | Contribution disclosure in activity/manual/hybrid load views, duplicate warning, last updated, measured/estimated/user-entered confidence | Done for affected surfaces; broader dashboard extension is 0.42 foundation |
| **J** Athlete Dashboard 0.42 foundation, 3 interactive Studio concepts, architecture, isolation | `docs/design/athlete-dashboard-0.42/` docs + 3 concepts + gallery; verified isolated/no overflow/no errors via Chromium screenshot inspection | Done (design only; production dashboard not implemented) |
| **K** Preserve local-first/offline/history/programmes/backups/Garmin/Health Connect/Android/map privacy/signing/artifacts; schema v24; version 0.41.2/1664; full verification/audits/tests; no weakening | Version mirrors, schema unchanged, static/Node/browser/audits recorded in `RELEASE-VERIFICATION.md`; local Android Gradle blocked by installed JDK/toolchain, signing unavailable; physical/live gates manual | Verified where environment allows; outstanding Android/device gates recorded honestly |
| **L** `docs/release-0.41.2/` 12 docs + machine-readable evidence + separate dashboard docs/concepts + draft PR/commit/limitations | Present; commit/PR prepared after final verification | Done/draft PR pending |
