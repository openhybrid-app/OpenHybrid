// @ts-check
// =============================================================================
// WORKOUT PRESENTATION (js/workout/presentation.js)
//
// Standard, Focus and Compact are presentation-only views over ONE live session.
// Switching changes a data attribute on the document root; it never re-renders
// the cockpit, touches stored sets, duplicates rows, resets the rest timer or
// recomputes recorded work. CSS in css/styles.css scopes every mode to
// #view-workout so the rest of the app is untouched.
// =============================================================================

export const WORKOUT_PRESENTATIONS = Object.freeze([
  Object.freeze({ id: 'standard', label: 'Standard', description: 'Full cockpit: current exercise, previous context and all controls.' }),
  Object.freeze({ id: 'focus', label: 'Focus', description: 'Current exercise only with the next set, previous performance and rest timer kept prominent.' }),
  Object.freeze({ id: 'compact', label: 'Compact', description: 'Denser rows and chrome so more sets and exercises stay visible with less scrolling.' }),
]);

const VALID = new Set(WORKOUT_PRESENTATIONS.map((entry) => entry.id));

/** @param {unknown} value @returns {'standard'|'focus'|'compact'} */
export function normalizeWorkoutPresentation(value) {
  return typeof value === 'string' && VALID.has(/** @type {'standard'|'focus'|'compact'} */ (value))
    ? /** @type {'standard'|'focus'|'compact'} */ (value)
    : 'standard';
}

/** @param {any} settings */
export function workoutPresentationOf(settings) {
  return normalizeWorkoutPresentation(settings?.workoutPresentation);
}

/** @param {'standard'|'focus'|'compact'} id */
export function workoutPresentationLabel(id) {
  return WORKOUT_PRESENTATIONS.find((entry) => entry.id === id)?.label || 'Standard';
}

/**
 * Publish the active presentation for CSS. Safe in non-browser contexts.
 * @param {any} settings
 * @param {{ dataset?: DOMStringMap }|null} [root]
 */
export function applyWorkoutPresentation(settings, root = (typeof document !== 'undefined' ? document.documentElement : null)) {
  const mode = workoutPresentationOf(settings);
  if (root?.dataset) {
    root.dataset.workoutMode = mode;
  }
  return mode;
}
