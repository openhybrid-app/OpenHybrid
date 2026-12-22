// @ts-check
// =============================================================================
// STREAK CALENDAR — was this calendar date a PLANNED rest day?
//
// A training streak must not punish the athlete for following their own plan.
// The streak model therefore needs one fact per date: does the program that was
// active on that date prescribe a session? Reading `state.activeProgramId`
// alone would apply the CURRENT program to historical dates, and the weekday
// alone would ignore a moved session (`state.weekSchedule`).
//
// This module answers that with the activation timeline (which program run
// owned the date) plus `scheduledDayForDate` (the one moved-day resolver).
// Unknown history is deliberately NOT called rest: a gap then breaks the
// streak exactly as it did before this module existed, so no streak is ever
// invented from missing data.
//
// Pure: no DOM, no storage. Used by `computeStreak`, the freeze reconciler and
// the streak-risk line.
// =============================================================================
import { localDayKey } from '../dates.js';
import { scheduledDayForDate } from '../schedule/week.js';
import { resolveProgramForState } from '../programs/resolve.js';

/**
 * The program activation that owned a calendar date, if the timeline proves it.
 *
 * An activation covers the days from its start through its pause date; the
 * ACTIVE activation has no pause date and therefore covers today. When runs
 * overlap on the switch day, the latest start wins (a record appended later in
 * `state.activations` also wins a tie).
 *
 * @param {any} state
 * @param {string} dateISO
 * @returns {any|null}
 */
export function activationForDate(state, dateISO) {
  const day = localDayKey(dateISO);
  if (!day) return null;
  const activations = Array.isArray(state?.activations) ? state.activations : [];
  let best = null;
  let bestStart = '';
  for (const activation of activations) {
    if (!activation || !activation.programId) continue;
    const start = localDayKey(activation.startedAt);
    if (!start || start > day) continue;
    const paused = activation.pausedAt ? localDayKey(activation.pausedAt) : null;
    if (paused && paused < day) continue;
    if (start >= bestStart) {
      best = activation;
      bestStart = start;
    }
  }
  return best;
}

/**
 * A memoized `isRestDay(dateISO)` predicate for one computation.
 *
 * @param {any} state
 * @param {{ resolveProgram?: (id: string) => any }} [options]
 * @returns {(dateISO: string) => boolean}
 */
export function createRestDayLookup(state, options = {}) {
  const resolveProgram = typeof options.resolveProgram === 'function'
    ? options.resolveProgram
    : (id) => resolveProgramForState(state, id);
  /** @type {Map<string, any>} */
  const programs = new Map();
  /** @type {Map<string, boolean>} */
  const rest = new Map();

  return function isRestDay(dateISO) {
    const day = localDayKey(dateISO);
    if (!day) return false;
    if (rest.has(day)) return rest.get(day);
    let result = false;
    const activation = activationForDate(state, day);
    if (activation?.programId) {
      let program;
      if (programs.has(activation.programId)) {
        program = programs.get(activation.programId);
      } else {
        try {
          program = resolveProgram(activation.programId) || null;
        } catch {
          program = null;
        }
        programs.set(activation.programId, program);
      }
      // A program that cannot be resolved is UNKNOWN, not rest.
      if (program) result = !scheduledDayForDate(state, program, day);
    }
    rest.set(day, result);
    return result;
  };
}

/**
 * One-off convenience for callers that need a single date.
 *
 * @param {any} state
 * @param {string} dateISO
 * @param {{ resolveProgram?: (id: string) => any }} [options]
 * @returns {boolean}
 */
export function isPlannedRestDay(state, dateISO, options = {}) {
  return createRestDayLookup(state, options)(dateISO);
}
