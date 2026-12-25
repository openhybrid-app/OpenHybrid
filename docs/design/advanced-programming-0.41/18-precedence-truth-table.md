# 18 — Complete precedence truth tables (normative)

Status: NORMATIVE. These tables are the exhaustive decision contract for [`07`](07-progression-calculation-specification.md). The M1 regression suite enumerates every row below and asserts the deterministic result.

## A. Input / evidence gates (before guard table)

| Order | Condition | Result |
|---|---|---|
| G0 | Invalid input, unresolved training max/load reference, malformed target | `unavailable`/`needs-input`; `insufficient-evidence`; reason `invalid-input` / `needs-training-max` / `needs-load-reference` |
| G1 | No comparable evidence | `insufficient-evidence`; reason `baseline`; no suggested load |
| G2 | Latest comparable occurrence unfinished/partial/incomplete | `maintain`/`insufficient-evidence` held; reason `incomplete-latest`; no older substitution |
| G3 | Evidence/context available | Enter guard table below |

## B. Automatic adjustment guard combinations (96 rows)

Guard priority is `Deload > Return > Stall > Recovery > Hard > Base`. Lower triggered conditions are still recorded as `observed:true, applied:false, deferredBy:<winner>`; none are silently dropped.

| Deload | Return | Stall | Recovery | Hard | Base candidate | Winning automatic result |
|---|---|---|---|---|---|---|
| N | normal | N | N | N | increase | base (increase) |
| N | normal | N | N | N | non-increase | base (non-increase) |
| N | normal | N | N | Y | increase | maintain (hard-effort hold) |
| N | normal | N | N | Y | non-increase | maintain (hard-effort hold) |
| N | normal | N | Y | N | increase | maintain (recovery-hold) |
| N | normal | N | Y | N | non-increase | base non-increase (recovery observed) |
| N | normal | N | Y | Y | increase | maintain (recovery-hold) |
| N | normal | N | Y | Y | non-increase | base non-increase (recovery observed) |
| N | normal | Y | N | N | increase | reduce-volume (set count -1) |
| N | normal | Y | N | N | non-increase | reduce-volume (set count -1) |
| N | normal | Y | N | Y | increase | reduce-weight (fallback reduce-volume; hard/recovery mode) |
| N | normal | Y | N | Y | non-increase | reduce-weight (fallback reduce-volume; hard/recovery mode) |
| N | normal | Y | Y | N | increase | reduce-weight (fallback reduce-volume; hard/recovery mode) |
| N | normal | Y | Y | N | non-increase | reduce-weight (fallback reduce-volume; hard/recovery mode) |
| N | normal | Y | Y | Y | increase | reduce-weight (fallback reduce-volume; hard/recovery mode) |
| N | normal | Y | Y | Y | non-increase | reduce-weight (fallback reduce-volume; hard/recovery mode) |
| N | ease-back | N | N | N | increase | resume / ease-back (hold + rebuild reps) |
| N | ease-back | N | N | N | non-increase | resume / ease-back (hold + rebuild reps) |
| N | ease-back | N | N | Y | increase | resume / ease-back (hold + rebuild reps) |
| N | ease-back | N | N | Y | non-increase | resume / ease-back (hold + rebuild reps) |
| N | ease-back | N | Y | N | increase | resume / ease-back (hold + rebuild reps) |
| N | ease-back | N | Y | N | non-increase | resume / ease-back (hold + rebuild reps) |
| N | ease-back | N | Y | Y | increase | resume / ease-back (hold + rebuild reps) |
| N | ease-back | N | Y | Y | non-increase | resume / ease-back (hold + rebuild reps) |
| N | ease-back | Y | N | N | increase | resume / ease-back (hold + rebuild reps) |
| N | ease-back | Y | N | N | non-increase | resume / ease-back (hold + rebuild reps) |
| N | ease-back | Y | N | Y | increase | resume / ease-back (hold + rebuild reps) |
| N | ease-back | Y | N | Y | non-increase | resume / ease-back (hold + rebuild reps) |
| N | ease-back | Y | Y | N | increase | resume / ease-back (hold + rebuild reps) |
| N | ease-back | Y | Y | N | non-increase | resume / ease-back (hold + rebuild reps) |
| N | ease-back | Y | Y | Y | increase | resume / ease-back (hold + rebuild reps) |
| N | ease-back | Y | Y | Y | non-increase | resume / ease-back (hold + rebuild reps) |
| N | restart | N | N | N | increase | resume / restart (needs starting load) |
| N | restart | N | N | N | non-increase | resume / restart (needs starting load) |
| N | restart | N | N | Y | increase | resume / restart (needs starting load) |
| N | restart | N | N | Y | non-increase | resume / restart (needs starting load) |
| N | restart | N | Y | N | increase | resume / restart (needs starting load) |
| N | restart | N | Y | N | non-increase | resume / restart (needs starting load) |
| N | restart | N | Y | Y | increase | resume / restart (needs starting load) |
| N | restart | N | Y | Y | non-increase | resume / restart (needs starting load) |
| N | restart | Y | N | N | increase | resume / restart (needs starting load) |
| N | restart | Y | N | N | non-increase | resume / restart (needs starting load) |
| N | restart | Y | N | Y | increase | resume / restart (needs starting load) |
| N | restart | Y | N | Y | non-increase | resume / restart (needs starting load) |
| N | restart | Y | Y | N | increase | resume / restart (needs starting load) |
| N | restart | Y | Y | N | non-increase | resume / restart (needs starting load) |
| N | restart | Y | Y | Y | increase | resume / restart (needs starting load) |
| N | restart | Y | Y | Y | non-increase | resume / restart (needs starting load) |
| Y | normal | N | N | N | increase | deload (held; deload target) |
| Y | normal | N | N | N | non-increase | deload (held; deload target) |
| Y | normal | N | N | Y | increase | deload (held; deload target) |
| Y | normal | N | N | Y | non-increase | deload (held; deload target) |
| Y | normal | N | Y | N | increase | deload (held; deload target) |
| Y | normal | N | Y | N | non-increase | deload (held; deload target) |
| Y | normal | N | Y | Y | increase | deload (held; deload target) |
| Y | normal | N | Y | Y | non-increase | deload (held; deload target) |
| Y | normal | Y | N | N | increase | deload (held; deload target) |
| Y | normal | Y | N | N | non-increase | deload (held; deload target) |
| Y | normal | Y | N | Y | increase | deload (held; deload target) |
| Y | normal | Y | N | Y | non-increase | deload (held; deload target) |
| Y | normal | Y | Y | N | increase | deload (held; deload target) |
| Y | normal | Y | Y | N | non-increase | deload (held; deload target) |
| Y | normal | Y | Y | Y | increase | deload (held; deload target) |
| Y | normal | Y | Y | Y | non-increase | deload (held; deload target) |
| Y | ease-back | N | N | N | increase | deload (held; deload target) |
| Y | ease-back | N | N | N | non-increase | deload (held; deload target) |
| Y | ease-back | N | N | Y | increase | deload (held; deload target) |
| Y | ease-back | N | N | Y | non-increase | deload (held; deload target) |
| Y | ease-back | N | Y | N | increase | deload (held; deload target) |
| Y | ease-back | N | Y | N | non-increase | deload (held; deload target) |
| Y | ease-back | N | Y | Y | increase | deload (held; deload target) |
| Y | ease-back | N | Y | Y | non-increase | deload (held; deload target) |
| Y | ease-back | Y | N | N | increase | deload (held; deload target) |
| Y | ease-back | Y | N | N | non-increase | deload (held; deload target) |
| Y | ease-back | Y | N | Y | increase | deload (held; deload target) |
| Y | ease-back | Y | N | Y | non-increase | deload (held; deload target) |
| Y | ease-back | Y | Y | N | increase | deload (held; deload target) |
| Y | ease-back | Y | Y | N | non-increase | deload (held; deload target) |
| Y | ease-back | Y | Y | Y | increase | deload (held; deload target) |
| Y | ease-back | Y | Y | Y | non-increase | deload (held; deload target) |
| Y | restart | N | N | N | increase | deload (held; deload target) |
| Y | restart | N | N | N | non-increase | deload (held; deload target) |
| Y | restart | N | N | Y | increase | deload (held; deload target) |
| Y | restart | N | N | Y | non-increase | deload (held; deload target) |
| Y | restart | N | Y | N | increase | deload (held; deload target) |
| Y | restart | N | Y | N | non-increase | deload (held; deload target) |
| Y | restart | N | Y | Y | increase | deload (held; deload target) |
| Y | restart | N | Y | Y | non-increase | deload (held; deload target) |
| Y | restart | Y | N | N | increase | deload (held; deload target) |
| Y | restart | Y | N | N | non-increase | deload (held; deload target) |
| Y | restart | Y | N | Y | increase | deload (held; deload target) |
| Y | restart | Y | N | Y | non-increase | deload (held; deload target) |
| Y | restart | Y | Y | N | increase | deload (held; deload target) |
| Y | restart | Y | Y | N | non-increase | deload (held; deload target) |
| Y | restart | Y | Y | Y | increase | deload (held; deload target) |
| Y | restart | Y | Y | Y | non-increase | deload (held; deload target) |

Notes:

- `Base candidate` is the stage C result before stage D. Recovery only changes an increasing base candidate; a non-increasing base passes through while recovery remains observed.
- Stall with hard/recovery evidence requests one lighter feasible load; if no lighter rung/plate exists or the load mode is non-weighted, it falls back to `reduce-volume` (set count `max(1, current-1)`). Stall without hard/recovery is `reduce-volume` at current load.
- `deload` wins over return/stall/recovery/hard. Restart/ease-back win over stall/recovery/hard. Hard alone holds; it never reduces load.
- All table rows then pass through stage E feasibility and stage F override; see below.

## C. Equipment feasibility and explicit override combinations (stage E → stage F)

Stage E applies to automatic load changes before stage F. `increase feasible` means the owned rung/plate/step resolved an applied target; `increase infeasible` means equipment cap/guard/step failed and the automatic result became held `maintain` with requested/applied and an equipment warning. Stage F then applies any valid session override, always preserving the complete pre-override recommendation (`original`) and all warnings.

| Automatic after E | Override | Final action/status | `equipmentVerified` | Original / warnings |
|---|---|---|---|---|
| increase feasible | none | automatic action / actionable | true | original not duplicated; automatic warnings kept |
| increase feasible | valid + feasible | manual-selection / actionable | true (computed for override) | original complete recommendation preserved; warnings + override explanation retained |
| increase feasible | valid + infeasible | manual-selection / actionable (athlete choice still offered) | false | original preserved; `manual-target-not-equipment-verified` added, existing warnings retained |
| increase feasible | invalid / expired / wrong session | automatic result unchanged (invalid override ignored) | as automatic | original preserved; `invalid-override-ignored` warning added; automatic warnings retained |
| increase infeasible → hold | none | maintain / held | true for applied hold; requested retained | equipment warning retained |
| increase infeasible → hold | valid + feasible | manual-selection / actionable | true (computed for override) | original complete recommendation preserved; warnings + override explanation retained |
| increase infeasible → hold | valid + infeasible | manual-selection / actionable (athlete choice still offered) | false | original preserved; `manual-target-not-equipment-verified` added, existing warnings retained |
| increase infeasible → hold | invalid / expired / wrong session | automatic result unchanged (invalid override ignored) | as automatic | original preserved; `invalid-override-ignored` warning added; automatic warnings retained |
| hold / maintain | none | maintain / held | true | auto warnings kept |
| hold / maintain | valid + feasible | manual-selection / actionable | true (computed for override) | original complete recommendation preserved; warnings + override explanation retained |
| hold / maintain | valid + infeasible | manual-selection / actionable (athlete choice still offered) | false | original preserved; `manual-target-not-equipment-verified` added, existing warnings retained |
| hold / maintain | invalid / expired / wrong session | automatic result unchanged (invalid override ignored) | as automatic | original preserved; `invalid-override-ignored` warning added; automatic warnings retained |
| decrease feasible | none | reduce-* / actionable | true | auto warnings kept |
| decrease feasible | valid + feasible | manual-selection / actionable | true (computed for override) | original complete recommendation preserved; warnings + override explanation retained |
| decrease feasible | valid + infeasible | manual-selection / actionable (athlete choice still offered) | false | original preserved; `manual-target-not-equipment-verified` added, existing warnings retained |
| decrease feasible | invalid / expired / wrong session | automatic result unchanged (invalid override ignored) | as automatic | original preserved; `invalid-override-ignored` warning added; automatic warnings retained |
| needs-input / baseline | none | insufficient-evidence / needs-input | false | reason retained |
| needs-input / baseline | valid + feasible | manual-selection / actionable | true (computed for override) | original complete recommendation preserved; warnings + override explanation retained |
| needs-input / baseline | valid + infeasible | manual-selection / actionable (athlete choice still offered) | false | original preserved; `manual-target-not-equipment-verified` added, existing warnings retained |
| needs-input / baseline | invalid / expired / wrong session | automatic result unchanged (invalid override ignored) | as automatic | original preserved; `invalid-override-ignored` warning added; automatic warnings retained |

## D. Override application rules by scope and expiry

| Override state | Applies? | Result |
|---|---|---|
| `sessionOccurrenceId` matches, target valid, not expired | Yes | Stage F selection; original preserved; feasibility independently reported |
| Different session occurrence / repeated workout / restarted session | No | Override does not carry over; automatic recommendation; invalid mismatch reported |
| Finish/discard/restart clears session override, or `expiresAt <= destinationDate` | No | Expired override ignored with warning; automatic recommendation |
| Override changes load only | Yes | Load selected as entered; reps/policy from automatic target unless also overridden; feasibility checked for chosen load |
| Override changes reps/sets/duration/distance only | Yes | Target field selected; unchanged load retains its feasibility; no silent policy/prescription write |
| Override saved as exercise default or edit prescription | Separate confirmed write | Never treated as a session override; normal program/preferences owner with Undo; history/snapshot untouched |

## E. Regression fixture obligation

M1 tests enumerate all 96 rows of §B and all 20 cells of §C, plus override scope/expiry cases in §D, with fixed synthetic dates and deterministic policy/equipment inputs. Changing any rule requires updating this table, `07`, and the tests in the same reviewed change.
