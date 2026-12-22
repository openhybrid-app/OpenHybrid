// @ts-check
// =============================================================================
// PLANNED-DAY PROGRESS — one rule for "did the plan happen?" on a calendar date
//
// Home, Plans and Pulse used three different rules for the same question:
//   • Home counted ANY slot on a planned date (a walk satisfied a squat day);
//   • Plans counted only an explicit Finish;
//   • Pulse counted any session on a planned day.
// The owner decision (docs/UI_REVIEW.md Slice 5) is MODALITY-AWARE:
//
//   A planned lifting day needs strength work.
//   A planned run day needs a non-walk run.
//   A hybrid day is logged when either required component is present.
//   Finished means the strength session was explicitly finished (or a run-only
//   day has its saved run); a set ticked but not Finish-ed is logged, not
//   finished.
//
// A run on a lifting-only day (or a walk on a run day) is real activity and
// stays in History/Today, but it is not the planned session. Every surface reads
// this function, so the numbers cannot disagree.
// =============================================================================
import { classifyPlannedSession, evaluateSessionCompletion, isRunWork } from '../workout/completion-policy.js';

/**
 * @param {{
 *   state:any,
 *   program:any,
 *   blueprint:any,
 *   slots?: any[],
 *   scheduledDay?: string,
 * }} input
 * @returns {{
 *   planned:boolean,
 *   kind:{ hasGym:boolean, hasRun:boolean, isRest:boolean, label:string },
 *   logged:boolean,
 *   finished:boolean,
 *   hasStrength:boolean,
 *   hasRun:boolean,
 * }}
 */
export function plannedDayProgress({ state, program, blueprint, slots = [], scheduledDay }) {
  const kind = classifyPlannedSession(blueprint);
  if (kind.isRest) {
    return { planned: false, kind, logged: false, finished: false, hasStrength: false, hasRun: false };
  }
  const dateSlots = Array.isArray(slots) ? slots : [];
  const eligible = scheduledDay ? dateSlots.filter((slot) =>
    slot?.day === scheduledDay && !slot.sessionId
    && (!program?.id || !slot.programId || slot.programId === program.id)
    && (!state?.activeActivationId || !slot.activationId || slot.activationId === state.activeActivationId)
    && (slot.activationId || /^\d+$/.test(slot.weekKey))
  ) : dateSlots;
  // Working sets in a slot only satisfy a planned lifting day when they are
  // actually completed prescribed work (or an explicitly linked substitution).
  // Unplanned-added exercises are real history/workout totals but cannot stand
  // in for missing prescribed work.
  const hasWeekFor = (slot) => !!(state?.weeks && Object.prototype.hasOwnProperty.call(state.weeks, slot.weekKey));
  const strengthSlots = eligible.filter((slot) => (slot?.stats?.workingSets || 0) > 0);
  const hasStrength = strengthSlots.length > 0;
  // Planned lifting days require genuinely completed prescribed work (or an
  // explicitly linked substitution). Unplanned added exercises are real
  // strength work (hasStrength stays true) but must not satisfy the plan.
  const hasPlannedStrength = strengthSlots.some((slot) => {
    if (!hasWeekFor(slot)) return true;
    try {
      const completion = evaluateSessionCompletion(state, program, slot.weekKey, slot.day);
      return (completion.planned?.completedSets || 0) > 0;
    } catch {
      return false;
    }
  });
  const hasRun = eligible.some((slot) =>
    (slot?.runSessions || []).some(isRunWork));
  const logged = (kind.hasGym && hasPlannedStrength) || (kind.hasRun && hasRun);

  // Only the explicit lifecycle can finish a planned strength/hybrid day. A
  // run-only day is finished by its saved run, because there is no Finish step
  // for it. The completion call also accepts a legacy complete + saved duration.
  // A run-only slot on the same date must not lend its "finished" state to the
  // lifting session, so only slots with strength work are asked.
  const strengthFinished = strengthSlots.some((slot) =>
    evaluateSessionCompletion(state, program, slot.weekKey, slot.day).finished);
  const finished = logged && (kind.hasGym ? strengthFinished : hasRun);

  return { planned: true, kind, logged, finished, hasStrength, hasRun };
}
