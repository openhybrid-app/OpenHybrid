// @ts-check
// =============================================================================
// EXERCISE PROGRESSION PREFERENCES (js/workout/exercise-progression.js)
//
// The single pure resolver for the athlete's per-exercise progression choices
// and the independent effort range. Precedence (highest first):
//   1. specialised authored progression models (handled by the engine's
//      J&T/Shed routes, which never enter this generic resolver);
//   2. explicit programme/exercise prescriptions (an explicit call override or
//      the plan's own target/prescription);
//   3. explicit programme-wide style (`program.progressionStyle`);
//   4. individual exercise preference (`exercisePrefs[key].progressionStyle`);
//   5. global preference (`settings.progressionStrategy`);
//   6. conservative built-in default (`double`).
//
// Style and effort resolve independently: a plan style does not erase an
// exercise's preferred effort range, and a plan effort range always outranks
// the preferred range without copying either value into stored prescriptions.
// =============================================================================
import { getExercisePrefs } from './exercise-prefs.js';
import { normalizeEffortTarget } from './adaptive-progression.js';
import {
  isProgressionStyle, normalizeProgressionStyle, progressionStyleLabel,
  resolveProgressionStrategy, resolveProgressionStrategySource,
} from '../programs/progression-style.js';

/** @param {any} state @param {string} name */
export function exerciseProgressionPreference(state, name) {
  const prefs = getExercisePrefs(state, name);
  return {
    progressionStyle: isProgressionStyle(prefs.progressionStyle) ? String(prefs.progressionStyle) : null,
    effortTarget: normalizeEffortTarget(prefs),
  };
}

/**
 * Resolve style plus its source. `prescriptionStyle` maps to the explicit
 * prescription override (`override`) so callers can keep the existing
 * `resolveProgressionStrategy({ override })` contract.
 * @param {any} state
 * @param {string} exerciseName
 * @param {{ override?: unknown, workoutStyle?: unknown, programStyle?: unknown, globalStyle?: unknown }} [input]
 */
export function resolveExerciseProgressionStrategy(state, exerciseName, input = {}) {
  const preference = exerciseProgressionPreference(state, exerciseName);
  const resolved = resolveProgressionStrategySource({
    override: input.override,
    workoutStyle: input.workoutStyle,
    programStyle: input.programStyle,
    exerciseStyle: preference.progressionStyle,
    globalStyle: input.globalStyle !== undefined ? input.globalStyle : state?.settings?.progressionStrategy,
  });
  return {
    style: normalizeProgressionStyle(resolved.value),
    source: resolved.source,
    label: progressionStyleLabel(resolved.value),
    exercisePreference: preference.progressionStyle,
  };
}

/** @param {any} state @param {string} exerciseName @param {any} [input] */
export function resolveExerciseProgressionStyle(state, exerciseName, input = {}) {
  return resolveExerciseProgressionStrategy(state, exerciseName, input).style;
}

/**
 * Resolve the effective effort range independently from style.
 * An explicit plan/prescription range wins; otherwise an exercise's preferred
 * range applies; otherwise null means "no prescribed range".
 * @param {any} state
 * @param {string} exerciseName
 * @param {any} [prescribedTarget]
 * @returns {{ target: {rirMin:number,rirMax:number,rpeMin:number,rpeMax:number}|null, source: 'plan'|'exercise'|null }}
 */
export function resolveExerciseEffortTarget(state, exerciseName, prescribedTarget = null) {
  const plan = normalizeEffortTarget(prescribedTarget);
  if (plan) return { target: plan, source: 'plan' };
  const preference = normalizeEffortTarget(getExercisePrefs(state, exerciseName));
  if (preference) return { target: preference, source: 'exercise' };
  return { target: null, source: null };
}

/**
 * Return an ephemeral evaluator target with the resolved effort range merged
 * in. Never mutates or persists the caller's stored prescription.
 * @param {any} state
 * @param {string} exerciseName
 * @param {any} target
 */
export function effectiveEffortTargetForEvaluation(state, exerciseName, target) {
  const resolved = resolveExerciseEffortTarget(state, exerciseName, target);
  if (!resolved.target) return target;
  return {
    ...(target && typeof target === 'object' ? target : {}),
    targetRirMin: resolved.target.rirMin,
    targetRirMax: resolved.target.rirMax,
  };
}

export { resolveProgressionStrategy };
