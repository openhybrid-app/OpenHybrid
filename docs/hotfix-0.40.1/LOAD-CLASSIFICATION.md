# Exercise load classification — 0.40.1 catalogue audit

Generated deterministically by `scripts/generate-load-classification.mjs` from all **5718** catalogue entries (163 reviewed core + 5555 imported). Synthetic/public catalogue metadata only; no athlete data.

## Primary convention categories

| Category | Count |
|---|---:|
| Bodyweight (`bodyweight`) | 2139 |
| Cable / machine stack (`cable-machine-stack`) | 770 |
| Barbell / EZ bar combined load (`barbell-ezbar-combined`) | 520 |
| Paired dumbbells entered per implement (`paired-dumbbells-per-implement`) | 495 |
| Other supported equipment / measurement type (`other-supported-equipment`) | 433 |
| Resistance bands (`resistance-bands`) | 386 |
| Timed hold (`timed-hold`) | 212 |
| Kettlebell (`kettlebell`) | 182 |
| Unilateral dumbbell (`unilateral-dumbbell`) | 149 |
| Bodyweight + added load (`added-weight-bodyweight`) | 102 |
| Assisted bodyweight (`assisted-exercise`) | 90 |
| Combined-weight entry (`combined-weight-entry`) | 74 |
| Alternating repetitions (`alternating-repetitions`) | 64 |
| Plate-loaded machine (`plate-loaded-machine`) | 43 |
| Single dumbbell (combined load) (`single-dumbbell`) | 36 |
| Loaded carry (`loaded-carry`) | 23 |

## Model and safety counts

| Fact | Count |
|---|---:|
| Reviewed core (`core-reviewed`) | 163 |
| Hand-reviewed imported overrides (`reviewed-override`) | 176 |
| Deterministic catalogue rules (`catalogue-rule`) | 5379 |
| Explicitly prompted ambiguous entries (`requiresConfirmation`) | 447 |
| Legitimate weighted repetition defaults | 2766 |
| Resistance-band defaults (banded, never fabricated external tonnage) | 403 |
| Bodyweight-only | 2288 |
| Bodyweight + added load | 103 |
| Assisted bodyweight | 92 |
| Timed holds | 212 |
| Loaded carries | 23 |
| Independent L/R capable | 509 |
| Paired dumbbells per implement | 495 |
| Single dumbbell | 36 |
| Unilateral dumbbell | 149 |
| Alternating repetitions | 64 |
| Rule-derived external entries repaired from the old zero-snapshot path | 3000 |
| Legacy zero-snapshot external repetition entries (old requiresConfirmation path) | 3025 |
| Rule-derived external repetition entries repaired | 2929 |

## Remediation

Before 0.40.1, metadata-only external entries with `requiresConfirmation: true` were stamped with `implementsMovedPerRep: 0`, silently zeroing legitimate weighted work. 0.40.1 replaces that fallback with deterministic reviewed/rule conventions, calculates the conservative convention immediately where metadata is enough, defaults resistance-band-only entries to banded mode (separate band work, no fabricated external tonnage), and still exposes the accessible exercise settings convention selector for any override or ambiguous entry. Every row above records its category, tags and resolved metadata in the companion JSON.
