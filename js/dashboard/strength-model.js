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
import { betterObservation, extractStrengthObservations } from './strength-metrics.js';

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

function sessionCohortOf(row) {
  const cohorts = new Set((Array.isArray(row?.workingSets) ? row.workingSets : []).map((set) => setCalculationCohort(set)));
  return cohorts.size === 1 ? [...cohorts][0] : null;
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
      const rawRows = exercisePerformanceHistory(state, canonicalName, {
        setupId: setup.setupId, beforeDate: throughISO,
      });
      const latestRow = rawRows.find((row) => sessionCohortOf(row) != null);
      const latestCohort = latestRow ? sessionCohortOf(latestRow) : null;
      const comparableRows = latestCohort == null
        ? []
        : rawRows.filter((row) => sessionCohortOf(row) === latestCohort);
      const sessions = comparableRows.map((row) => ({
        date: row.date, activityId: row.activityId, rawRow: row,
      }));
      const observations = extractStrengthObservations(sessions, canonicalName);
      historyByLift.set(identity, observations);
    }
    const observations = historyByLift.get(identity);
    const valueOfActual = (entry) => Number(entry.weightKg) || 0;
    const valueOfEstimate = (entry) => Number(entry.estimateKg) || 0;
    const candidates = actual
      ? observations.filter((entry) => entry.shape === 'reps' && Number.isFinite(entry.weightKg) && entry.weightKg > 0 && Number.isInteger(entry.reps) && entry.reps >= reps)
      : observations.filter((entry) => Number.isFinite(entry.estimateKg) && entry.estimateKg > 0);
    const field = actual ? 'weightKg' : 'estimateKg';
    const fieldValue = actual ? valueOfActual : valueOfEstimate;
    const best = (list) => list.reduce((winner, entry) => betterObservation(winner, entry, fieldValue), null);
    const record = best(candidates);
    const estimate = best(observations);
    const before = startISO ? best(candidates.filter((entry) => entry.date < startISO)) : null;
    const inRange = startISO ? best(candidates.filter((entry) => entry.date >= startISO)) : null;
    const currentKg = record ? fieldValue(record) : null;
    const achieved = currentKg != null && currentKg >= targetKg;
    const pct = currentKg == null ? null : (achieved ? 100 : Math.min(99.9, Math.round(1000 * (currentKg / targetKg)) / 10));
    const targetWeight = display(targetKg);
    const currentE1rm = display(estimate?.estimateKg);
    const currentActual = actual && record ? { date: record.date, weight: display(record.weightKg), reps: record.reps, weightKg: record.weightKg, perSide: record.perSide === true, side: record.side || null } : null;
    const name = String(descriptor.label || '').trim() || canonicalName;
    const targetText = actual ? `${targetWeight} ${unit} × ${reps}` : `${targetWeight} ${unit} estimated 1RM`;
    const actualNote = !actual ? '' : record
      ? `${record.reps > reps ? `Best observed at ${reps}+ reps` : 'Observed'}: ${display(record.weightKg)} ${unit} × ${record.reps} on ${record.date}`
      : `No observed ${reps}-rep working set yet`;
    const priorValue = before ? fieldValue(before) : null;
    const inRangeValue = inRange ? fieldValue(inRange) : null;
    const periodNote = !startISO ? '' : !inRange ? 'No qualifying sets in period'
      : !before ? 'First qualifying evidence in period'
      : inRangeValue > priorValue ? `Improved by ${display(inRangeValue - priorValue)} ${unit} in period` : 'No new best in period';
    goals.push({
      id: String(descriptor.id || `goal-${goalType}-${identity}-${index}`),
      lift: name, canonicalLift: canonicalName, rawLift, identity, goalType, type: goalType, legacy,
      label: `${name} ${targetText}`, targetWeight, targetReps: reps, targetE1rm: actual ? null : targetWeight,
      targetKg, targetText, unit, currentE1rm, currentE1rmKg: estimate?.estimateKg ?? null,
      bestDate: record?.date || null, hasData: !!record,
      currentActual, currentActualKg: record?.weightKg ?? null, achievedEvidence: achieved ? currentActual : null,
      achieved, pct, throughISO, periodNote,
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
