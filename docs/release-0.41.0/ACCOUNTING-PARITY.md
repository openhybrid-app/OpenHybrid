# Consolidated accounting parity — production foundation vs M1/M2

**Scope:** before M3, the corrected production calculation/volume foundation and
the isolated Advanced Programming M1 set-accounting contract are reconciled to
one shared normative arithmetic. This record documents the cross-implementation
golden tests in `tests/release_041_accounting_parity.test.js` and the intentional
differences between legacy production storage and advanced structured rows.

## One normative contract

1. **Load arithmetic:** external-load volume is `loadKg × reps × convention
   multiplier` where the multiplier is the frozen explicit convention
   (`weightEntry === 'per-implement'` uses `implementsMovedPerRep`, combined
   entries use `1`, never blindly doubling). Legacy `basis:'each'` rows keep
   their historical ×2 formula; `weighted-bodyweight` counts added load only
   when `optionalAddedResistance` is true; bodyweight/assisted/banded/time/
   distance contribute zero external tonnage; band resistance stays separate.
2. **Per-side reps:** a unilateral/alternating paired set with reps entered per
   side is counted on both sides for volume (`totalReps`) and its e1RM/rep
   record eligibility is evaluated per side, never on the doubled total.
3. **Working sets:** warm-ups are excluded from working sets/volume; completed
   ordinary/top/back-off/AMAP/failure sets are one working set; completed
   independent-side sets are one working set only when both sides have
   completed work; partial side work is preserved separately and never
   inflates working volume/sets; structured parent sets are one set-equivalent
   when any segment completed, with every completed segment's work summed once.
4. **Records/e1RM:** only external-load/weighted eligible sets can produce an
   e1RM; `e1rmPolicy: 'suppress'` remains record-eligible as reps where the
   production record owner says so but never e1RM; bodyweight/assisted/weighted
   added-load conventions never produce an external e1RM; holds/carries remain
   hold/carry records.
5. **Rounding/precision:** internal kilograms retain full precision; aggregate
   totals and displayed presentation round only at the boundary. Both
   implementations compare rounded aggregate volume parity in tests.

## Cross-implementation golden coverage

`tests/release_041_accounting_parity.test.js` compares production
`accountStrengthSet`/`accountStrengthSets`/`calculateSet` with M1
`accountPerformedSet`/`accountPerformedSets` (mapping equivalent performed
inputs) for:

- Barbell bench, EZ-bar curl, paired dumbbells, combined/goblet/single dumbbell,
  alternating curls, walking lunges, unilateral split squats, kettlebell single
  and double, cable single-arm and plate-loaded machines.
- Warm-ups, bodyweight, added-load weighted pull-up, assisted, banded, timed
  holds and distance carries.
- Independent sides both complete, partial one-side and unequal-side work.
- User convention overrides, setup overrides and frozen calculation snapshots
  after preference changes.
- Structured drop/rest-pause segments (volume, segment count, time shape) and
  legacy straight/type-D rows.
- PR/e1RM eligibility and record-kind parity for ordinary sets.

## Intentional differences (documented, not drift)

| Area | Production foundation | M1/M2 isolated contract | Reason |
|---|---|---|---|
| Storage shape | Frozen `calcVersion:2` snapshot on the stored row; production `calculateSet` is the runtime calculator | Pure performed-set inputs using convention metadata; M2 expansion carries `loadConvention` | Production preserves immutable historical snapshots; M1/M2 evaluates authored/draft performed data without production persistence or schema activation |
| Warm-up raw work | `accountStrengthSet` exposes raw `warmupVolumeKg` separately while `workingVolumeKg` is 0 | `accountPerformedSet` returns 0 working volume for warm-ups (raw warm-up work is not a progression contribution) | Working totals and progression anchors agree; optional warm-up display exists only on the production display path |
| Legacy rows | `calculateSet`/`volume-accounting` keep exact 0.40 legacy formulas, including type-D drop rows as one working set and existing tonnage | `accountLegacyPerformedSet` is an explicit legacy adapter retaining the same production calculation and record lookup, excluding legacy technique rows from new progression anchors | Historical rows must stay byte-for-byte compatible; advanced progression never rewrites history |
| Structured PR/e1RM | Production working-volume helper aggregates structured segment work/time/distance; existing production records remain governed by `calculateSet`/record owner for ordinary rows | M1 computes full matrix eligibility: primary/best contiguous segment only, separated reps never combined for PR/e1RM | Production structured persistence/UI is not activated in 0.41.0; M3/M7 will consume the M1 matrix through an adapter rather than inventing a second engine |
| Band resistance | Production `calculateSet` exposes separate `bandVolumeKg`; external tonnage is 0 | M1 records zero external volume and no weighted PR/e1RM for banded mode | Band work is a separate metric, never fabricated external load |
| Progression evidence fields | Production volume helper has no progression-anchor fields | M1 emits `progressionAnchorEligible`, muscle credits and effort reading counts for M3 | Progression evaluation is an M3/M1 concern; production only reads working volume/sets from its accounting helper |

No production schema v24 persistence, active recommendation behaviour or M3
integration is enabled by this parity work.
