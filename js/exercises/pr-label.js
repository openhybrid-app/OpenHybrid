// @ts-check
// =============================================================================
// EXERCISE PR LABEL (js/exercises/pr-label.js)
//
// The one display owner for the "220.5lbs PR" badge on an exercise row. Both
// the standalone library and the in-workout picker read the same `exerciseStats`
// aggregate, so they must also convert it the same way. `allTimeMax` and
// `legacyMax` are canonical kilograms (ST6); appending `weightUnitLabel` to the
// raw number labelled a kilogram maximum as pounds for a pound athlete.
// =============================================================================
import { exerciseStatForName } from './catalog.js';
import { isE1rmExercise } from '../strength/e1rm.js';
import { displayWeight, weightUnitLabel } from '../workout/units.js';

/**
 * The PR badge text for a lift, or '' when it has no e1RM record to show.
 * @param {any} state
 * @param {string} name
 */
export function bestE1rmLabel(state, name) {
  if (!isE1rmExercise(name)) return '';
  const stat = exerciseStatForName(state?.exerciseStats, name);
  const best = Math.max(Number(stat?.allTimeMax) || 0, Number(stat?.legacyMax) || 0);
  if (!(best > 0)) return '';
  return `${displayWeight(state, best, { decimals: 0 })}${weightUnitLabel(state)} PR`;
}
