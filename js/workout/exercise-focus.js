// @ts-check
// =============================================================================
// EXERCISE FOCUS (js/workout/exercise-focus.js)
//
// The one presentation model behind the active card's load decision. It reads
// the ENGINE's progression suggestion, the current plan's starting load and the
// athlete's previous performance — it never calculates a load of its own.
//
// Precedence is deliberate and honest:
//   1. a current-activation engine suggestion (the programme supports one);
//   2. the current plan's explicit starting load;
//   3. historical performance, as an explicit copy-only fallback.
//
// The action names are the existing workout actions. `apply-suggested-load`
// writes the offered load into eligible blank rows WITHOUT completing them;
// `use-previous-values` remains the explicit copy path.
// =============================================================================

import { displayWeightString, normalizeWeightUnit } from '../metrics/weight-unit.js';

/**
 * @typedef {Object} ExerciseFocus
 * @property {'suggestion'|'previous'|'target'} kind
 * @property {string} kicker
 * @property {string} value
 * @property {string} why
 * @property {string} action
 * @property {string} actionLabel
 * @property {number|null} weight display units, for `apply-suggested-load`
 * @property {number|null} reps
 */

/**
 * @param {{
 *   progression?: { weight?: number|string, reps?: number|string, rationale?: string, summary?: string, valueLabel?: string, assistKg?: number|null, durationSec?: number|null, distanceM?: number|null, action?: string, mode?: string, loadMode?: string }|null,
 *   previous?: { weight?: number|string, reps?: number|string, sets?: number }|null,
 *   target?: { weight?: number|string, reps?: number|string }|null,
 *   note?: string,
 *   unit?: string,
 * }} input
 * @returns {ExerciseFocus|null}
 */
export function buildExerciseFocus(input = {}) {
  const unit = normalizeWeightUnit(input.unit);
  const progression = input.progression || null;
  const previous = input.previous || null;
  const target = input.target || null;
  const note = String(input.note || '').trim();

  // The engine's suggestion already speaks DISPLAY units (the cockpit puts it
  // straight in the field), so it is not converted here. "Suggested load" is
  // exercise-wide; the row's own ghost remains the next-set truth.
  const progressionWeight = Number(progression?.weight);
  if (Number.isFinite(progressionWeight) && progressionWeight > 0) {
    const reps = Number(progression?.reps) || 0;
    return {
      kind: 'suggestion',
      kicker: 'Suggested next set',
      value: progression?.summary
        ? String(progression.summary)
        : `${progressionWeight} ${unit}${reps > 0 ? ` × ${reps}` : ''}`,
      why: String(progression?.rationale || note).trim(),
      action: 'apply-suggested-load',
      actionLabel: `Use ${progressionWeight} ${unit}`,
      weight: progressionWeight,
      reps: reps > 0 ? reps : null,
    };
  }
  // Non-weighted suggestions (bodyweight/band/assisted reps, timed holds,
  // distance, reduced assistance) carry their own display label. A pure rep
  // increase can fill eligible rep rows without touching load identity — the
  // existing row policy already allows reps-only for those modes — while
  // timed/distance and assistance changes stay display-only (no fake load
  // action the row cannot apply).
  if (progression && (progression.valueLabel || progression.summary || progression.assistKg != null
    || progression.durationSec != null || progression.distanceM != null)) {
    const progressionReps = Number(progression.reps);
    const repAction = progression.action === 'rep-up'
      && (progression.mode == null || progression.mode === 'reps')
      && Number.isFinite(progressionReps) && progressionReps > 0;
    return {
      kind: 'suggestion',
      kicker: 'Suggested next set',
      value: String(progression.valueLabel || progression.summary || ''),
      why: String(progression.rationale || note).trim(),
      action: repAction ? 'apply-suggested-load' : '',
      actionLabel: repAction ? `Use ${progressionReps} reps` : '',
      weight: null,
      reps: Number.isFinite(progressionReps) && progressionReps > 0 ? progressionReps : null,
    };
  }

  // A prescribed starting load is an explicit plan decision. It outranks
  // historical performance, which is evidence, not today's instruction.
  const targetWeight = Number(target?.weight);
  if (Number.isFinite(targetWeight) && targetWeight > 0) {
    const display = displayWeightString(targetWeight, unit);
    const reps = Number(target?.reps) || 0;
    return {
      kind: 'target',
      kicker: 'Plan target',
      value: `${display} ${unit}${reps > 0 ? ` × ${reps}` : ''}`,
      why: note || 'Starting load from the plan.',
      action: 'apply-suggested-load',
      actionLabel: `Use ${display} ${unit}`,
      weight: Number(display),
      reps: reps > 0 ? reps : null,
    };
  }

  // No current-plan instruction: history is still useful, but copying it is an
  // explicit choice. The previous-session disclosure never auto-imports.
  if (previous) {
    const previousWeight = Number(previous.weight) > 0 ? displayWeightString(previous.weight, unit) : '';
    const reps = parseInt(String(previous.reps ?? ''), 10) || 0;
    if (previousWeight && reps > 0) {
      return {
        kind: 'previous',
        kicker: 'Last time',
        value: `${previousWeight} ${unit} × ${reps}${previous.sets > 1 ? ` · ${previous.sets} sets` : ''}`,
        why: note || 'Copy these loads only if they still fit today.',
        action: 'use-previous-values',
        actionLabel: 'Use last weights',
        weight: null,
        reps: null,
      };
    }
  }

  return null;
}

/**
 * Whether an exercise-wide suggestion may be written into ONE row.
 *
 * An exercise-wide load is not a prescription for every set. Warm-ups, drop
 * sets, AMRAP/failure rows, role-specific top/back-off/MRS rows and holds or
 * carries keep their own targets. A non-weighted row keeps its load identity;
 * only its rep target may be offered.
 *
 * Pure so the UI and the tests share exactly one policy.
 *
 * @param {{
 *   type?: string, role?: string, mode?: string, loadMode?: string,
 *   failure?: boolean, completed?: boolean,
 * }} row
 * @returns {{ weight: boolean, reps: boolean }}
 */
export function suggestionRowPolicy(row = {}) {
  const type = String(row.type || '');
  const mode = String(row.mode || 'reps');
  const loadMode = String(row.loadMode || 'weighted');
  if (row.completed || row.failure) return { weight: false, reps: false };
  if (type === 'W' || type === 'D' || type === 'F') return { weight: false, reps: false };
  if (row.role) return { weight: false, reps: false };
  if (mode !== 'reps') return { weight: false, reps: false };
  return { weight: loadMode === 'weighted', reps: true };
}
