// @ts-check
// =============================================================================
// STALL LIST (A1)
//
// The cockpit already explains a PROGRESS CHECK. This is the analytics list of
// the same fact, for the ACTIVE program only, because `computeDiagnosticForLift`
// is deliberately scoped to one activation + workout day. Nothing is re-derived:
// the engine owns the stall decision and its evidence sentence.
// =============================================================================
import { computeDiagnosticForLift, liftTarget, repGoalFromTarget } from '../engine.js';
import { getWeekModifier } from '../schema.js';
import { resolveExercise } from '../exercises/catalog.js';
import { recoverySignalForState } from '../workout/recovery-context.js';
import { resolveProgramPhase } from '../programs/phase.js';
import { recommendationForLift, recommendationStallSummary } from '../progression/service.js';
import { hasCanonicalPlan } from '../progression/canonical-plan.js';

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

/**
 * @param {any} state
 * @param {any} program
 * @returns {Array<{ lift: string, liftId: string, day: string, target: string, message: string }>}
 */
export function buildStallList(state, program) {
  if (!state || !program?.days) return [];
  const week = state.currentWeek;
  const modifier = getWeekModifier(program, week);
  // Canonical phase owner: planned/flagged/applied/custom deload weeks never
  // produce progress-check advice.
  if (resolveProgramPhase(program, week, state).isDeload) return [];
  const recoverySignal = recoverySignalForState(state, { program });
  /** @type {Array<any>} */
  const out = [];
  for (const day of DAYS) {
    const lifts = program.days?.[day]?.lifts;
    if (!Array.isArray(lifts)) continue;
    for (const lift of lifts) {
      if (!lift) continue;
      try {
        const destinationDate = state.weeks?.[String(week)]?.dates?.[day] || undefined;
        const target = liftTarget(program.days?.[day]?.desc, lift, modifier, {
          program, week, dayKey: day, state,
        });
        const targetText = `${target?.sets || 0} × ${target?.reps == null ? '' : target.reps}`;
        if (hasCanonicalPlan(program)) {
          const recResult = recommendationForLift(state, program, {
            weekKey: week, dayKey: day, liftName: lift,
            sessionDate: destinationDate, unit: state.settings?.weightUnit === 'lbs' ? 'lbs' : 'kg',
            recoverySignal,
          });
          if (recResult.ok && recResult.recommendation) {
            const miss = recommendationStallSummary(recResult.recommendation, target, lift, { surface: 'progress' });
            if (miss) {
              out.push({
                lift,
                liftId: resolveExercise(lift)?.id || lift,
                day,
                target: targetText,
                message: `${miss.message.replace(/\.$/, '')} — ${recResult.recommendation.fallback || 'review the load and recovery.'}`,
              });
            }
            continue;
          }
        }
        // Specialised authored models (J&T/Shed) keep their existing diagnostic.
        const diagnostic = computeDiagnosticForLift(
          week, day, lift, Number(repGoalFromTarget(target?.reps)) || 0,
          {
            program,
            target,
            date: destinationDate,
            recoverySignal,
          },
        );
        if (!diagnostic?.isStalled) continue;
        out.push({
          lift,
          liftId: resolveExercise(lift)?.id || lift,
          day,
          target: targetText,
          message: diagnostic.message || `${lift} has not improved — hold the load and review recovery.`,
        });
      } catch {
        // A diagnostic is advisory: one bad lift must not empty the list.
      }
    }
  }
  return out;
}
