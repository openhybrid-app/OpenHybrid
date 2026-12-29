// @ts-check
import { toCanonicalWeight, fromCanonicalWeight } from '../../js/metrics/weight-unit.js';
import { canonicalRecordView } from '../../js/workout/canonical-set-view.js';
import { estimatedE1rmForSet } from '../../js/strength/e1rm.js';
import { setCalculationCohort } from '../../js/workout/set-calculator.js';
import { exercisePerformanceHistory } from '../../js/workout/exercise-history.js';
import { activeSetupContext } from '../../js/analytics/comparability.js';
import { resolveExercise } from '../../js/exercises/catalog.js';
import { strengthRangeTotals } from './strength-accounting.js';
import { addDaysISO } from '../../js/dates.js';

function unitLabel(state) {
  return state?.settings?.weightUnit === 'lbs' ? 'lbs' : 'kg';
}

export function canonicalLiftIdentity(name) {
  const canonical = resolveExercise(name);
  return {
    canonicalName: canonical?.name || String(name || ''),
    identity: canonical?.id || `custom:${String(name || '').trim()}`,
  };
}

// Targets are kg in storage. Compare original evidence, then convert only the
// projection. No dates of goal creation are inferred from today's target list.
export function buildStrengthGoalModel(state, throughISO, _recordIndex, startISO = null) {
  const unit = unitLabel(state);
  const display = kg => kg == null ? null : Number(fromCanonicalWeight(kg, unit).toFixed(unit === 'lbs' ? 1 : 2));
  const historyByLift = new Map();
  const goals = [];
  function add(descriptor, index, legacy = false) {
    if (!descriptor || typeof descriptor !== 'object') return;
    const rawLift = String(descriptor.exercise || descriptor.lift || '').trim();
    if (!rawLift) return;
    const { canonicalName, identity } = canonicalLiftIdentity(rawLift);
    const actual = ['actual', 'rep', 'reps'].includes(String(descriptor.type || descriptor.kind || '').toLowerCase());
    const goalType = actual ? 'actual' : 'estimated_1rm';
    const reps = actual ? Number(descriptor.reps ?? descriptor.targetReps) : null;
    if (actual && (!Number.isInteger(reps) || reps < 1)) return;
    const targetKg = descriptor.weightKg != null ? Number(descriptor.weightKg)
      : toCanonicalWeight(descriptor.weight ?? descriptor.targetWeight ?? descriptor.targetE1rm ?? descriptor.target, descriptor.unit || 'kg');
    if (!Number.isFinite(targetKg) || !(targetKg > 0)) return;
    const setup = activeSetupContext(state, canonicalName);
    if (!historyByLift.has(identity)) {
      const sessions = exercisePerformanceHistory(state, canonicalName, {
        setupId: setup.setupId, beforeDate: throughISO,
      });
      const entries = sessions.flatMap(session => session.workingSets.map(set => {
        const piece = canonicalRecordView(set);
        return { date: session.date, weight: Number(piece?.w), reps: Number(piece?.r),
          estimate: estimatedE1rmForSet(canonicalName, set), cohort: setCalculationCohort(set) };
      }));
      // As in exercise detail, never pool unlike load conventions.
      const latest = entries.reduce((a, b) => !a || b.date > a.date ? b : a, null);
      historyByLift.set(identity, entries.filter(x => x.cohort === latest?.cohort));
    }
    const evidence = historyByLift.get(identity);
    const candidates = actual ? evidence.filter(e => Number.isFinite(e.weight) && e.weight > 0 && Number.isInteger(e.reps) && e.reps >= reps) : evidence;
    const best = (list, field) => list.reduce((a, b) => b[field] > 0 && (!a || b[field] > a[field]
      || (b[field] === a[field] && b.date < a.date)) ? b : a, null);
    const field = actual ? 'weight' : 'estimate';
    const record = best(candidates, field);
    const estimate = best(evidence, 'estimate');
    const before = startISO ? best(candidates.filter(e => e.date < startISO), field) : null;
    const inRange = startISO ? best(candidates.filter(e => e.date >= startISO), field) : null;
    const currentKg = record?.[field] ?? null;
    const achieved = currentKg != null && currentKg >= targetKg;
    const pct = achieved ? 100 : Math.min(99.9, Math.round(1000 * (currentKg ?? 0) / targetKg) / 10);
    const targetWeight = display(targetKg);
    const currentE1rm = display(estimate?.estimate);
    const currentActual = actual && record ? { date: record.date, weight: display(record.weight), reps: record.reps } : null;
    const name = String(descriptor.label || '').trim() || canonicalName;
    const targetText = actual ? `${targetWeight} ${unit} × ${reps}` : `${targetWeight} ${unit} estimated 1RM`;
    const actualNote = !actual ? '' : currentActual
      ? `${achieved ? 'Observed' : 'Best observed at ' + reps + '+ reps:'} ${currentActual.weight} ${unit} × ${record.reps} on ${record.date}`
      : `No observed ${reps}-rep working set yet`;
    const periodNote = !startISO ? '' : !inRange ? 'No qualifying sets in period'
      : !before ? 'First qualifying evidence in period'
      : inRange[field] > before[field] ? `Improved by ${display(inRange[field] - before[field])} ${unit} in period` : 'No new best in period';
    goals.push({
      id: String(descriptor.id || `goal-${goalType}-${identity}-${index}`),
      lift: name, canonicalLift: canonicalName, rawLift, identity, goalType, type: goalType, legacy,
      label: `${name} ${targetText}`, targetWeight, targetReps: reps, targetE1rm: actual ? null : targetWeight,
      targetText, unit, currentE1rm, bestDate: record?.date || null, hasData: !!record,
      currentActual, achievedEvidence: achieved ? currentActual : null, achieved, pct, throughISO, periodNote,
      status: achieved ? 'achieved' : record ? 'in_progress' : 'no_evidence',
      statusLabel: achieved ? 'Achieved' : 'Not achieved', actualNote,
      e1rmNote: actual ? (estimate ? `Best est. 1RM ${currentE1rm} ${unit} (estimate only)` : '')
        : legacy ? 'Existing prGoals target: estimated 1RM.' : 'Estimated 1RM from comparable working sets.',
      setupLabel: setup.label || setup.displayLabel || '', source: actual ? 'workout/exercise-history.js' : 'strength/e1rm.js',
    });
  }
  if (Array.isArray(state?.strengthGoals)) state.strengthGoals.forEach((goal, i) => add(goal, i));
  for (const [exercise, weightKg] of Object.entries(state?.prGoals || {})) {
    add({ id: 'legacy-prgoal-' + canonicalLiftIdentity(exercise).identity, exercise, weightKg }, 0, true);
  }
  return goals;
}

// The period total covers just the selected days. Goal progress is cumulative
// through the same cutoff and uses the current setup and current targets.
export function strengthPeriod(state, index, range, todayISO) {
  const { startISO, endISO } = range;
  for (const date of [startISO, endISO, todayISO]) {
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || addDaysISO(date, 0) !== date) {
      throw new RangeError('Invalid dashboard date');
    }
  }
  if (startISO > endISO) throw new RangeError('Reversed dashboard period');
  const throughISO = endISO < todayISO ? endISO : todayISO;
  return {
    throughISO,
    totals: strengthRangeTotals(index, { startISO, endISO: throughISO }),
    goals: startISO > throughISO ? [] : buildStrengthGoalModel(state, throughISO, null, startISO),
  };
}
