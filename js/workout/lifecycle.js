// @ts-check
// =============================================================================
// WORKOUT RESTART / FLUSH LIFECYCLE (js/workout/lifecycle.js)
//
// One pure read model for whether replacing or reloading the running app is
// unsafe while a strength workout, rest timer or local write is unresolved.
// The V8 cockpit exposes this guard and its flush path to later guarded PWA
// activation (V15b); no worker or update action is performed here.
// =============================================================================
import { activeOneOffSession, activeWorkoutDay, activeWorkoutWeekKey } from './one-off-session.js';
import { hasDayWorkoutDraft } from './delete-day.js';
import { explicitSessionStatus, SESSION_STATUS } from './session-status.js';
import { workoutSessionKey } from './session-identity.js';

/** Human-readable reason for a blocked restart or flush result. */
export const RESTART_BLOCKER_TEXT = Object.freeze({
  'active-timer': 'A workout timer is running.',
  'rest-timer': 'A rest timer is running.',
  'workout-draft': 'A workout draft has unsaved or unfinished values.',
  'workout-in-progress': 'A workout is in progress.',
  'pending-save': 'A local save is still pending.',
});

/**
 * Read-only guard over the existing workout/draft/persistence owners.
 * `blocked` is true when a restart could interrupt active training work.
 *
 * @param {{ state?:any, selectedDay?:string|null, timerActive?:boolean,
 *   restActive?:boolean, pendingSave?:boolean }} [input]
 */
export function buildWorkoutRestartGuard({
  state = null, selectedDay = null, timerActive = false, restActive = false, pendingSave = false,
} = {}) {
  const weekKey = activeWorkoutWeekKey(state);
  const day = activeWorkoutDay(state, selectedDay) || null;
  const week = state?.weeks?.[weekKey] || null;
  const hasDraft = !!(day && hasDayWorkoutDraft(week, day));
  const inProgress = !!(day && explicitSessionStatus(week, day) === SESSION_STATUS.IN_PROGRESS);
  const oneOff = activeOneOffSession(state);
  const reasons = [];
  if (timerActive) reasons.push('active-timer');
  if (restActive) reasons.push('rest-timer');
  if (hasDraft) reasons.push('workout-draft');
  if (inProgress) reasons.push('workout-in-progress');
  if (pendingSave) reasons.push('pending-save');
  const active = Boolean(timerActive || restActive || hasDraft || inProgress || oneOff);
  const blocked = Boolean(active || pendingSave);
  const firstReason = reasons[0] || '';
  return {
    blocked,
    restartSafe: !blocked,
    active,
    hasDraft,
    inProgress,
    timerActive: Boolean(timerActive),
    restActive: Boolean(restActive),
    pendingSave: Boolean(pendingSave),
    week: weekKey,
    day,
    sessionKey: day ? workoutSessionKey(state, weekKey, day) : null,
    reasons,
    reason: firstReason,
    message: firstReason ? (RESTART_BLOCKER_TEXT[/** @type {keyof typeof RESTART_BLOCKER_TEXT} */ (firstReason)] || firstReason) : '',
  };
}
