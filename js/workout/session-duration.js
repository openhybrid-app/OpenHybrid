// @ts-check
// =============================================================================
// SESSION DURATION ESTIMATE (js/workout/session-duration.js)
//
// One honest, conservative estimate shared by Home and Train. It is a
// presentation aid, never a prescription or a logged duration:
//   • a catalogue programme's authored session window (min–max) is preferred;
//   • otherwise the estimate sums each lift's prescribed sets, its effective
//     rest (lift target → exercise override → 90 s default) and a small
//     per-set work allowance, plus setup/warm-up time;
//   • a day with no strength lifts (rest or run-only) returns null unless it has
//     an authored duration — we do not invent a number for a 5 km run.
// Callers label the result as an estimate.
// =============================================================================
import { getWeekModifier } from '../schema.js';
import { dayBlueprintForWeek } from '../programs/week-overrides.js';
import { liftTarget } from '../engine.js';
import { getExerciseRestOverride } from './exercise-config.js';

const SETUP_SECONDS = 6 * 60;
const WORK_SECONDS_PER_SET = 40;
const DEFAULT_REST_SECONDS = 90;

/**
 * @param {any} state
 * @param {any} program
 * @param {string} day
 * @returns {{ minutes:number, range:{min:number,max:number}|null, source:'program'|'prescription' }|null}
 */
export function estimateSessionDuration(state, program, day, weekNumber = null) {
  if (!state || !program || !day) return null;
  const weekKey = String(weekNumber ?? (state?.currentWeek || '1'));
  const blueprint = dayBlueprintForWeek(program, weekKey, day) || program?.days?.[day];
  const lifts = Array.isArray(blueprint?.lifts)
    ? blueprint.lifts.filter((name) => typeof name === 'string' && name.trim())
    : [];

  const authored = program?.sessionDurationMinutes;
  if (lifts.length && authored && typeof authored === 'object') {
    const min = Math.round(Number(authored.min) || 0);
    const max = Math.round(Number(authored.max) || 0);
    if (min > 0 || max > 0) {
      const lo = min > 0 ? min : max;
      const hi = max > 0 ? max : min;
      return {
        minutes: Math.round(((lo + hi) / 2) / 5) * 5,
        range: { min: lo, max: hi },
        source: 'program',
      };
    }
  }
  if (!lifts.length) return null;

  const week = weekKey;
  const modifier = getWeekModifier(program, week);
  let seconds = SETUP_SECONDS;
  for (const name of lifts) {
    const target = liftTarget(blueprint?.desc, name, modifier, { program, week, dayKey: day });
    const sets = Math.max(1, Math.min(20, Math.round(Number(target?.sets) || 3)));
    const explicitRest = Number(target?.restSec);
    const override = getExerciseRestOverride(state, name);
    const rest = explicitRest > 0
      ? Math.min(600, explicitRest)
      : (override != null ? Math.max(0, Math.min(600, Number(override))) : DEFAULT_REST_SECONDS);
    seconds += sets * (WORK_SECONDS_PER_SET + rest);
  }
  const minutes = Math.max(10, Math.round((seconds / 60) / 5) * 5);
  return { minutes, range: null, source: 'prescription' };
}

/** Human label: "~52 min est." or "50–70 min est." when authored. */
export function durationEstimateLabel(estimate) {
  if (!estimate || !(estimate.minutes > 0)) return '';
  if (estimate.range && estimate.range.min && estimate.range.max && estimate.range.min !== estimate.range.max) {
    return `${estimate.range.min}–${estimate.range.max} min est.`;
  }
  return `~${estimate.minutes} min est.`;
}
