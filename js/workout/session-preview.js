// @ts-check
// =============================================================================
// SESSION PREVIEW (js/workout/session-preview.js)
//
// One resolver for "what is in today's session?" used by the Train landing and
// Home's Today card. It reads the SAME liftTarget the cockpit uses and the SAME
// dated exercise history the logger reads, so the preview cannot promise a
// prescription or a last-time number the workout screen will not honour.
// =============================================================================

import { getWeekModifier } from '../schema.js';
import { dayBlueprintForWeek } from '../programs/week-overrides.js';
import { computeDiagnosticForLift, liftTarget, repGoalFromTarget } from '../engine.js';
import { getExerciseNote } from './exercise-config.js';
import { latestExercisePerformance } from './exercise-history.js';
import { fromCanonicalWeight } from '../metrics/weight-unit.js';
import { formatEffortTarget } from './adaptive-progression.js';
import { returnWeightReductionPct, applyReturnWeightReduction } from './return-to-training.js';
import { hasCanonicalPlan } from '../progression/canonical-plan.js';
import {
  recommendationForLift, recommendationTargetText, recommendationActionLabel,
  recommendationExplanationText,
} from '../progression/service.js';

/**
 * @typedef {{
 *   name: string,
 *   sets: number,
 *   reps: string,
 *   weight: number|null,
 *   effort: string,
 *   restSec: number|null,
 *   note: string,
 *   last: { weight: number, reps: number, date: string }|null,
 * }} SessionExercise
 */

/**
 * @param {any} state
 * @param {any} program
 * @param {string} day
 * @param {string|number|null} [weekNumber]
 * @returns {SessionExercise[]}
 */
export function sessionExercisePreview(state, program, day, weekNumber = null, options = {}) {
  const week = String(weekNumber ?? (state?.currentWeek || '1'));
  // Week-specific retained changes override the repeating template (same
  // owner the cockpit/engine use), so Home/Train preview the real session.
  const blueprint = dayBlueprintForWeek(program, week, day) || program?.days?.[day] || {};
  const lifts = Array.isArray(blueprint?.lifts) ? blueprint.lifts : [];
  if (!lifts.length) return [];
  const modifier = getWeekModifier(program, week);
  const unit = state?.settings?.weightUnit;
  // A PREVIEW is display-only: the starting load and last performance leave here
  // in the athlete's unit, stored history stays canonical.
  const show = (stored) => {
    const value = fromCanonicalWeight(stored, unit);
    return value == null ? null : Math.round(value * 10) / 10;
  };
  return lifts.map((name) => {
    const target = liftTarget(blueprint?.desc, name, modifier, { program, week, dayKey: day });
    const last = latestExercisePerformance(state, String(name));
    const effort = formatEffortTarget(target);
    // Suggested next load/target comes from the same engine diagnostic the
    // cockpit uses. When the engine cannot give a grounded target, we show no
    // suggestion rather than inventing one.
    let suggestion = null;
    let focusNote = '';
    let recommendation = null;
    let recommendationDetail = null;
    const unified = hasCanonicalPlan(program);
    if (unified) {
      try {
        const recResult = recommendationForLift(state, program, {
          weekKey: week, dayKey: day, liftName: String(name),
          sessionDate: state?.weeks?.[String(week)]?.dates?.[day] || options?.todayISO || undefined,
          unit: state?.settings?.weightUnit === 'lbs' ? 'lbs' : 'kg',
        });
        if (recResult.ok && recResult.recommendation) {
          recommendation = recResult.recommendation;
          recommendationDetail = recResult;
          const rec = recommendation;
          const targetInfo = (rec.targets || []).find((item) => item.isAnchor) || rec.targets?.[0] || null;
          const suggestedLoadDisplay = targetInfo?.loadKg != null
            ? Number(fromCanonicalWeight(targetInfo.loadKg, state?.settings?.weightUnit))
            : null;
          const displayAssist = targetInfo?.assistKg != null
            ? Number(fromCanonicalWeight(targetInfo.assistKg, state?.settings?.weightUnit))
            : null;
          if (rec.status === 'actionable') {
            const weightDisplay = rec.status === 'actionable'
              ? (suggestedLoadDisplay != null && Number.isFinite(suggestedLoadDisplay) && suggestedLoadDisplay > 0 ? Math.round(suggestedLoadDisplay * 10) / 10 : null)
              : null;
            suggestion = {
              action: rec.legacy?.progression?.action || 'hold',
              weight: weightDisplay,
              reps: targetInfo?.reps != null ? Number(targetInfo.reps) : (targetInfo?.durationSec != null ? Number(targetInfo.durationSec) : 0),
              rationale: recommendationExplanationText(rec),
              label: recommendationTargetText(rec, { unit: state?.settings?.weightUnit }),
              actionLabel: recommendationActionLabel(rec),
              status: rec.status,
              recommendationId: rec.recommendationId || null,
            };
            if (suggestion.weight == null && !suggestion.reps && targetInfo?.assistKg != null) suggestion.weight = null;
          }
          focusNote = hasCanonicalPlan(program) && (rec.status === 'held' || rec.status === 'needs-input')
            ? recommendationExplanationText(rec)
            : '';
        }
      } catch (error) { console.warn('Preview recommendation failed:', error); }
    }
    if (!unified) {
      try {
        const diagnostic = computeDiagnosticForLift(week, day, String(name), repGoalFromTarget(target?.reps) || 0, { program, target });
        const prog = diagnostic?.progression;
        const returnPct = returnWeightReductionPct(state, week, day);
        if (prog && Number.isFinite(Number(prog.weight)) && Number(prog.weight) > 0) {
          const suggestionWeight = returnPct > 0
            ? applyReturnWeightReduction(state, week, day, Number(prog.weight))
            : Number(prog.weight);
          suggestion = {
            action: String(prog.action || ''),
            weight: suggestionWeight,
            reps: Number(prog.reps) || 0,
            rationale: returnPct > 0 ? `${String(prog.rationale || '').trim()} Return adjustment −${returnPct}%.`.trim() : String(prog.rationale || ''),
          };
        } else if (prog && prog.action === 'rep-up' && Number.isFinite(Number(prog.reps))) {
          suggestion = {
            action: 'rep-up',
            weight: null,
            reps: Number(prog.reps),
            rationale: String(prog.rationale || ''),
          };
        }
        focusNote = String(diagnostic?.focusNote || '');
      } catch { /* suggestion is optional preparation context */ }
    }
    const item = {
      name: String(name),
      sets: Number(target?.sets) || 0,
      reps: target?.reps == null ? '' : String(target.reps),
      weight: Number.isFinite(Number(target?.weight)) && Number(target.weight) > 0
        ? show(Number(target.weight))
        : null,
      effort,
      restSec: Number(target?.restSec) > 0 ? Number(target.restSec) : null,
      note: getExerciseNote(state, name),
      suggestion,
      focusNote,
      // The heaviest/e1RM-best set from the most recent dated session. Holds and
      // carries have no comparable weight×rep line, so they stay out of the
      // compact preview rather than inventing a number.
      last: last && Number(last.weight) > 0 && Number(last.reps) > 0
        ? { weight: show(Number(last.weight)), reps: Number(last.reps), date: last.date }
        : null,
    };
    // Canonical recommendation context stays non-enumerable so existing pure
    // preview consumers keep the same documented item shape.
    if (recommendation) {
      Object.defineProperty(item, 'recommendation', { value: recommendation, enumerable: false });
      Object.defineProperty(item, 'recommendationStatus', { value: recommendation.status || null, enumerable: false });
      Object.defineProperty(item, 'recommendationAction', { value: recommendation.action || null, enumerable: false });
      Object.defineProperty(item, 'recommendationBlockId', { value: recommendation.targets?.[0]?.blockId || null, enumerable: false });
    }
    return item;
  });
}
