# OpenHybrid 0.41.2 — Golden test results

Independent expected values are authored by hand in
`tests/training_integrity_golden.test.js`,
`tests/training_integrity_accounting.test.js` and
`scripts/release-0412-evidence.mjs`; production functions supply actuals.
Machine-readable output: [`evidence/golden-results.json`](evidence/golden-results.json)
and [`evidence/mixed-week.json`](evidence/mixed-week.json) — **17/17 golden
cases pass, mixed week passes**.

| # | Golden example | Expected | Actual | Pass |
| --- | --- | --- | --- | --- |
| 1 | Barbell bench 105 kg × 5 | 525 kg | 525 kg | ✅ |
| 2 | Two dumbbells 30 kg each × 10 | 600 kg | 600 kg | ✅ |
| 3 | One 20 kg dumbbell × 10 per side | 400 kg | 400 kg | ✅ |
| 4 | Structured unilateral drop 20×10/leg + 15×8/leg | 640 kg | 640 kg | ✅ |
| 5 | Released golden structured workout | 2,502.5 kg · 60 reps · 5 working-set equivalents | 2,502.5 · 60 · 5 | ✅ |
| 6 | Epley bench 105 kg × 5 | 122.5 kg | 122.5 kg (floating-point, rounded for display) | ✅ |
| 7 | Actual single 120 kg | 120 kg | 120 kg | ✅ |
| 8 | 3.41 km in 30:23 | ≈ 8:55 /km | 8:55 /km | ✅ |
| 9 | Strength 60 min RPE 8 | 480 | 480 | ✅ |
| 10 | F45 45 min RPE 8 | 360 | 360 | ✅ |
| 11 | Two F45 sessions | 720 (never 1,440) | 720 | ✅ |
| 12 | Imported HIIT no RPE | 45 conditioning min · effort unknown | 45 min · 0 rated sessions · 0 load | ✅ |
| 13 | Imported HIIT RPE 8 | 360 exactly once in timeline + hybrid load | 360 / 360 | ✅ |
| 14 | HIIT 10 min in zone 4 | 10 high-intensity minutes | 10 min | ✅ |
| 15 | F45 alone | 0 running minutes/distance | 0 running minutes | ✅ |
| 16 | FIT running cadence 84 strides/min | 168 steps/min | 168 steps/min | ✅ |
| 17 | Steps/min [110,130,131,149] | unchanged | unchanged | ✅ |

## Mixed training week

Fixture: Mon upper strength 60 min RPE 8 · Tue F45 45 min RPE 8 · Wed recovery
walk 30 min (unrated) · Thu lower strength 55 min RPE 8 · Fri run 35 min RPE 5 ·
Sat enduro 90 min (unrated motorised) · Sun rest.

| Measure | Expected | Actual | Pass |
| --- | --- | --- | --- |
| Rated load (4 rated sessions) | 480 + 360 + 440 + 175 = 1,455 | 1,455 | ✅ |
| Resistance load | 920 | 920 | ✅ |
| Cardio/conditioning load | 535 | 535 | ✅ |
| Strength minutes | 115 | 115 | ✅ |
| Conditioning minutes | 45 | 45 | ✅ |
| Running minutes | 35 | 35 | ✅ |
| Walking minutes | 30 | 30 | ✅ |
| Motorised minutes | 90 | 90 | ✅ |
| Total recorded activity | 315 | 315 | ✅ |
| Sessions (no duplicates) | 6 | 6 | ✅ |
| Rated sessions | 4 | 4 | ✅ |
| Unrated sessions (no fabricated effort) | 2 (walk, enduro) | 2 | ✅ |
| Canonical timeline load | 1,455 | 1,455 | ✅ |

Additional accounting combinations tested: manual + native + imported +
restored/merged + reclassified + supplementary attached recording, linked manual
to recording, two same-day manual sessions, two same-day imported sessions,
ambiguous same-day manual+imported pair flagged not merged, explicit link
reconciles once, metadata edit no duplicate, load-metrics memo invalidation,
cadence semantics, motorised non-human distance.

## Source-chain verification

- `node --test tests/training_integrity_accounting.test.js` — 22/22 pass
- `node --test tests/training_integrity_golden.test.js` — 7/7 pass
- `node scripts/release-0412-evidence.mjs` — 17/17 golden, mixed week pass,
  3/3 defect reruns pass
- `scripts/training-integrity-browser-check.mjs` — real Chromium pass
