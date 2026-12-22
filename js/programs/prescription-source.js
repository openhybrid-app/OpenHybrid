// @ts-check
// =============================================================================
// EFFECTIVE PRESCRIPTION EXPLANATION (js/programs/prescription-source.js)
//
// Pure presentation helper over the ONE progression engine (liftTarget). It
// does not calculate a competing target: it calls liftTarget, then names where
// the effective prescription came from so the builder/planner can explain
// inheritance vs override:
//   per-lift week override > per-lift plan target > program model > inline
//   description > week modifier, with deload applied once at read time; the
//   coach progression style is resolved separately by progression-style.js.
// =============================================================================
import { liftTarget } from '../engine.js';
import { getWeekModifier, isDeloadModifier } from '../schema.js';
import { weekTargetFor, targetFor, effortTargetText } from './editor/prescriptions.js';
import { dayBlueprintForWeek } from './week-overrides.js';
import { resolveExerciseProgressionStrategy } from '../workout/exercise-progression.js';
import { isJtShedProgram } from './jt-shed-model.js';
import { isShedPplulProgram } from './shed-pplul-model.js';

/**
 * @param {any} state
 * @param {any} program
 * @param {string} dayKey
 * @param {string} liftName
 * @param {string|number} weekKey
 */
export function explainLiftPrescription(state, program, dayKey, liftName, weekKey = '1') {
  if (!program || !dayKey || !liftName) return null;
  const modifier = getWeekModifier(program, weekKey);
  const blueprint = dayBlueprintForWeek(program, weekKey, dayKey);
  const target = liftTarget(blueprint?.desc, liftName, modifier, {
    program, week: weekKey, dayKey,
  });
  const weekTarget = weekTargetFor(program, weekKey, dayKey, liftName);
  const baseTarget = targetFor(program, dayKey, liftName);
  let source = 'week-modifier';
  let sourceLabel = `Week ${weekKey} target`;
  let inherited = true;
  if (weekTarget) {
    source = 'week-override';
    sourceLabel = `Week ${weekKey} override`;
    inherited = false;
  } else if (baseTarget) {
    source = 'exercise-target';
    sourceLabel = 'Exercise target';
    inherited = false;
  } else if (isJtShedProgram(program) || isShedPplulProgram(program)) {
    source = 'program-model';
    sourceLabel = 'Programme model';
  } else if (target?.reps !== undefined && !String(blueprint?.desc || '').trim()) {
    source = 'week-modifier';
    sourceLabel = `Week ${weekKey} target`;
  // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- liftName is regex-escaped inline; only the fixed labelled-prescription pattern is dynamic.
  } else if (String(blueprint?.desc || '').match(new RegExp(`${liftName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\(`))) {
    source = 'inline-description';
    sourceLabel = 'Plan description';
  }
  const styleResolution = resolveExerciseProgressionStrategy(state, liftName, {
    override: (weekTarget || baseTarget)?.progressionStyle || undefined,
    workoutStyle: blueprint?.progressionStyle,
    programStyle: program.progressionStyle,
    globalStyle: state?.settings?.progressionStrategy,
  });
  const styleSource = { value: styleResolution.style, source: styleResolution.source };
  const deload = isDeloadModifier(modifier);
  return {
    sets: target?.sets,
    reps: target?.reps,
    restSec: target?.restSec ?? null,
    weight: target?.weight ?? null,
    effortText: effortTargetText(target),
    effort: target?.targetRirMin != null ? { rirMin: target.targetRirMin, rirMax: target.targetRirMax } : null,
    tempo: target?.tempo || null,
    notes: target?.notes || null,
    alternatives: target?.alternatives || [],
    mode: target?.mode || 'reps',
    source,
    sourceLabel,
    inherited,
    deloadApplied: deload,
    weekLabel: String(modifier?.intensityLabel || '').trim(),
    progressionStyle: styleSource.value,
    progressionSource: styleSource.source === 'override' ? 'lift prescription'
      : styleSource.source === 'workout' ? 'workout override'
        : styleSource.source === 'program' ? 'programme style'
          : styleSource.source === 'exercise' ? 'exercise preference'
            : styleSource.source === 'global' ? 'app default' : 'built-in default',
    progressionInherited: styleSource.source !== 'override' && styleSource.source !== 'workout',
    summary: `${target?.sets} × ${target?.reps} · ${sourceLabel}${deload ? ' · deload applied' : ''}`,
  };
}
