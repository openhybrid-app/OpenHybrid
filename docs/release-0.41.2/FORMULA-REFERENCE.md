# OpenHybrid 0.41.2 — Formula reference

## Activity accounting and load

### Session-RPE load (Foster)

`load = RPE × duration_minutes`, only when valid RPE (1–10) and duration > 0
exist. Missing RPE → `rpe: null`, `load: 0` with eligibility
`sRpeLoad: false`; it is never treated as zero effort or replaced with a default.

Canonical daily total = sum of every canonical physical session's valid sRPE,
counted once. Strength session RPE: explicit `gymRpe` else mean of working-set
effort (RPE or `10 − RIR`; unrated failed set = RPE 10). Strength minutes use
`parseStrengthDurationSeconds` (bare minutes, M:SS, H:MM:SS).

Legacy compatibility: `dailyLoadBreakdownTimeline` keeps
`{date,strength,endurance,total,strengthMin,enduranceMin,walkLoad,walkMin,unratedStrengthMin,unratedEnduranceMin}`.
`endurance` includes every non-strength session; modality-aware consumers use
`dailyActivityAccounting().categories`.

### Hybrid dimensions

- Resistance load = strength session sRPE; resistance minutes = strength duration.
- Cardiovascular/conditioning rated load = running + conditioning + human
  endurance session sRPE (walks, motorised, mind-body excluded).
- Conditioning minutes = conditioning sessions (F45/HIIT/functional/cardio/
  circuit/cross-training/elliptical) duration.
- Walking minutes/load separate; never interval/endurance equivalence.
- Motorised load/minutes = motocross/enduro/motorcycling session sRPE/duration;
  physiological evidence retained; human distance/pace/running = 0.
- High-intensity exposure = HR-zone 4–5 recorded seconds / 60 where zones exist;
  otherwise `null` (unavailable), never 0. Hard-RPE sessions counted separately.
- Effort coverage = rated non-walk timed minutes / all non-walk timed minutes.
- Provider training load = sum of provider values in separate units, never added
  to sRPE.

### EWMA ATL / CTL / TSB / ACWR

For each contiguous calendar day d with load L_d:

- ATL (7-day EWMA): `ATL_d = L_d × (2/8) + ATL_{d−1} × (1 − 2/8)` (λ = 0.25)
- CTL (28-day EWMA): `CTL_d = L_d × (2/29) + CTL_{d−1} × (1 − 2/29)` (λ ≈ 0.06897)
- TSB (training stress balance / form) = `CTL − ATL`
- ACWR / load ratio = `ATL / CTL` when CTL > 0

Assumptions/limits: missing days are 0-load days for decay; model is load-only
and deliberately ignores intensity/HR; EWMA needs ~28 days to stabilise, which
is why readiness/risk use baseline evidence gates before interpreting ratios.
Ratio bands are descriptive context, not injury prediction.

### Load baseline evidence gates (heuristic)

- `minObservedDays = 28` from first loaded day to today
- `minLoadedDays = 8` days with total load > 0
- `returnGapDays = 21` days since last loaded day → `returning`

Statuses: `no-history`, `first-session`, `returning`, `early-weeks`,
`sparse-history`, `established` (only established is sufficient for the
readiness load component and risk interpretation).

### Monotony / strain / consistency

- Foster monotony = mean daily load / population SD of the 7 daily loads in one
  calendar week (including rest 0 days); null if <2 training days or SD=0.
- Strain = weekly total load × monotony (null when monotony undefined).
- Consistency = % of last N weeks with load > 0.

## Strength calculations

### Set conventions (frozen snapshot aware)

- External load per rep = entered weight × implement factor
  (`weightEntry === 'per-implement'` × implements moved per rep; otherwise 1).
- Volume = load per rep × reps (×2 for paired unilateral per-side reps, or both
  independent completed sides summed once each).
- Structured sets (drop, rest-pause, myo-rep, cluster): parent counts as one
  working-set equivalent when ≥1 segment complete; each segment volume = segment
  load × segment reps × implementation/rep multipliers; segment work summed once.
- Warm-ups excluded from working volume/PR; partial independent-side work kept
  separate; bodyweight/assisted produce 0 external tonnage; bands reported
  separately as band volume; holds/carries are time/distance work, never fake
  rep volume.
- Legacy rows without snapshots keep historical convention (`basis:'each'`
  doubled, etc.).

### Estimated 1RM (Epley)

`e1RM = load × (1 + reps / 30)` for 1 ≤ reps ≤ 12 dimensional eligibility,
external weighted sets only; **reps = 1 returns load exactly** (no +3.3%).
Bodyweight, assisted, banded, warm-up, partial and conditioning-estimate sets are
excluded. e1RM is a directional estimate, never a tested max.

### Muscle exposure (heuristic)

Credit per logged working set per muscle from the shared catalogue credits
(primary movers weighted higher than secondary); totals are set credits, not
measured hypertrophy or damage. Never inferred from HR or class type.

### Progression

15 policy methods (manual, linear, rep, double, triple, autoregulated,
percentage, training-max, top-set-backoff, volume-accumulation, time, distance,
bodyweight, weighted-calisthenics, assisted). Deterministic rules include
equipment rounding/increments, rep caps, percentage/training-max resolution,
deload volume/load caps, RPE/RIR targets, failed target handling, post-deload
resume policy and session-only overrides. Recovery/autoregulated guards are
product heuristics with documented evidence.

## Running and endurance

- Distance = sum of `dist` km run sessions (walks kept separate from running
  pace/records).
- Pace seconds/km = duration seconds / distance km; weighted average pace =
  Σ(duration) / Σ(distance) over eligible runs.
- Speed m/s = distance / time; display km/h or mph.
- Cadence normalisation: FIT/Garmin running stride-rate (`strides/min`) × 2 once
  → `steps/min`; explicit steps/min, cycling RPM, walking cadence unchanged;
  missing/unknown semantics unconverted; raw source values retained.
- Average HR = duration-weighted across sessions (corrected legacy weekly
  helper); missing HR excluded.
- VDOT Daniels–Gilbert: `v = distance_m / time_min`;
  `%max = 0.8 + 0.1894393·e^(−0.012778·t) + 0.2989558·e^(−0.1932605·t)`;
  `VO2 = −4.60 + 0.182258·v + 0.000104·v²`; `VDOT = VO2 / %max`, clamped 20–90.
  Modelled estimate, not lab measurement.
- Threshold pace VDOT treats entered threshold pace as an approximate 60-minute
  performance; race projections scale from T-pace using model intensity
  percentages (estimates only). Endurance score is an app composite (VDOT 50%,
  consistency 30%, average weekly distance 20%).

## Recovery and readiness

- HRV status = latest / 30-day mean ratio: elevated ≥1.10, baseline ≥0.92,
  suppressed ≥0.80, low below.
- Recovery baseline per metric: median and MAD over trailing 28 days (21 for
  subjective); sigma = MAD × 1.4826 else SD; meaningful threshold =
  max(absolute floor, % of median, sigma × multiplier). Status missing /
  insufficient / stale / conflicting / normal / meaningful / sustained.
- Readiness component weights: HRV 0.27, sleep 0.27, load 0.23, resting HR 0.10,
  wellness 0.13; weights renormalised over available signals.
  - HRV component: elevated 90, baseline 70, suppressed 45, low 20.
  - Sleep: ≥8.5h 100, ≥7.5 85, ≥7.0 70, ≥6.0 50, ≥5.0 30, else 15; 0/blank/ >16
    excluded.
  - Load component from ATL/CTL ratio: <0.5 → 75, <0.8 → 90, <1.0 → 100,
    <1.1 → 85, <1.3 → 60, <1.5 → 35, else 15 (only once baseline sufficient).
  - Resting HR vs 7-day baseline deviation: ≥10 +bpm 15, ≥6 35, ≥3 60, ≥0 80,
    below baseline 100; requires ≥2 valid readings.
  - Wellness mean of 0–100 scaled mood/energy/motivation/perceived recovery and
    inverted soreness.
- Confidence: 1 signal `low`, 2 `moderate`, ≥3 `high`; stale (>2 days biometric,
  0 days wellness), future-dated or invalid inputs excluded. Score is a product
  heuristic and never a diagnosis or training prescription.

## Body composition

- Weigh-ins canonical kg; invalid/future/ >500 kg rejected; one per date (last
  valid wins). 7-day average uses valid readings from the last 7 local dates,
  not zeros for missing days.
- Weekly mean = arithmetic mean of that calendar week's readings; delta = current
  mean − previous week's mean.
- 21-day trend: ordinary least-squares slope over weigh-ins in trailing 21 local
  days, requiring ≥6 readings and ≥10-day span; reported as kg/week and %/week.
- Goal corridor normalises directed bounds (lose <0, gain >0, hold symmetric);
  current rate classified on-pace/slow/fast/off.
- No fat/muscle inference from short-term weight change and no ETA projection.

## Before/after impact for existing athletes

| Change | Effect |
| --- | --- |
| Manual conditioning counted once (D-001) | Hybrid cardio/conditioning load drops from e.g. 720 → 360 for 45 min RPE 8; running minutes for manual non-running activities become 0. Total timeline load was already 360 for manual activities and stays 360. |
| Imported standalone activity included in timeline (D-002) | Previously contributed 0 to daily timeline/ATL/CTL/TSB/readiness/trends while showing in hybrid load; now contributes once (e.g. +360 sRPE, +90 ATL after one day, ≈+12.4 CTL). Existing athletes with imported conditioning see higher acute/chronic load and readiness load context. |
| Motorised separation (D-003) | Motorised sRPE remains in total canonical/perceived load; removes from human cardio/endurance split and never contributes running minutes/distance. |
| Manual-import link/dedupe (D-005/007) | Explicitly linked manual record counted once; ambiguous same-day manual+import flagged for review, both counted until linked. |
| Weekly HR weighting (D-006) | Legacy weekly/insight average HR reflects longer sessions more; rolling running metric unchanged (already duration-weighted). |
| State memo signature (D-004) | Editing manual/imported activities recalculates persisted ATL/CTL immediately rather than lazily. |

No stored history, snapshots, program, routine, backup structure or schema is
rewritten. Derived analytics recompute from the canonical path on read.
