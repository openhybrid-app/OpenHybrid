# OpenHybrid 0.41.2 — Synthetic athlete results

Deterministic, fictional histories generated in
`tests/training_integrity_synthetic.test.js` using a fixed PRNG seed. No real
athlete data. Expected values are recorded independently as sessions are
generated; production accounting must match them exactly.

## 365-day beginner/mixed athlete

- Seed `20261228`, 1 Jan–31 Dec 2026, 365 days.
- 2 strength sessions/week (progressive load, deload every 6th week, mix of
  explicit session RPE, set-level RPE fallback and unrated), 2 runs/week,
  1 recovery walk/week (unrated), 1 F45/conditioning session/week (some
  unrated, subtype Hybrid), occasional motocross/enduro with recorded distance
  and mixed rated/unrated effort.
- 14-day holiday, 5-day illness block.
- Weekly synthetic bodyweight with missing weeks and small water/noise changes.

Verified:

- One contiguous calendar row per day from first session; holiday/illness days
  are true zero load, not missing dates or fabricated training.
- Every generated day's total load, strength load/min, walk min/load match the
  independent generation ledger exactly.
- Sum by canonical category matches independent expected strength, running,
  walking, conditioning and motorised minutes.
- Total canonical session count equals generated sessions exactly (no duplicate
  or dropped sessions); all walks have 0 load; missing-RPE sessions retain
  minutes and no load.
- Last-7-day hybrid summary matches independent expected totals for resistance,
  cardio/conditioning, running, conditioning, walking, motorised, sessions.
- Hybrid load, timeline and accounting reads are idempotent and never mutate
  stored state.
- Recomputed ATL/CTL match an independent day-by-day EWMA recurrence to 1e-9.
- Adding a later session preserves every historical row unchanged.
- Bodyweight model keeps missing weeks missing, latest <= today and small
  fluctuation trend finite/not interpreted as fat or muscle change.

## 730-day multi-year advanced athlete

- Seed `424242`, 2025-01-01 + 730 days.
- 3 strength, 3 runs, 2 conditioning sessions/week, motocross twice per month,
  deload every 5th week, 21-day holiday, 7-day illness block, missing-RPE
  sessions and mixed sources.
- Same invariants verified: every row/category/monthly total matches expected,
  history immutability, idempotency, no NaN, bounded runtime (test completes in
  ~1.5 s locally including all assertions).
- ATL and CTL finite and > 0 after the simulated history.

## Gap / return context

- 180-day simulation with a 36-day holiday block: zero sessions/zero load on
  holiday days; a holiday week reports 0 sessions (honest zero, not missing);
  a 21+ day gap without training reports baseline status `returning`.

## Reproduce

```bash
node --test tests/training_integrity_synthetic.test.js
```

Result: **3/3 tests pass**.
