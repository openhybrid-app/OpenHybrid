// @ts-check
// =============================================================================
// TARGET "WHY" (js/workout/target-why.js)
//
// G10: every progression target states in one line why today's number is
// today's number. The engine already knows the reason (a documented stall, a
// fatigue hold, or the progression rationale behind the suggested load); this
// helper turns it into one sentence and never invents a reason.
// =============================================================================
import { displayWeightString } from '../metrics/weight-unit.js';

function programWeekNumber(week) {
  if (typeof week === 'number') return Number.isInteger(week) && week > 0 ? week : null;
  const text = String(week ?? '').trim();
  if (!/^[1-9]\d*$/.test(text)) return null;
  return Number(text);
}

/**
 * @param {{ message?: string, isStalled?: boolean, isFatigueOverload?: boolean, suggestedWeight?: string|number, progression?: { rationale?: string }|null }|null|undefined} diagnostic
 * @param {{ week?: string|number, sets?: number, reps?: string|number, hasVisibleHistory?: boolean }} [target]
 * @returns {string}
 */
export function explainTarget(diagnostic, { week, sets, reps, hasVisibleHistory = false } = {}) {
  const message = String(diagnostic?.message || '').trim();
  if (message) return message;
  const rationale = String(diagnostic?.progression?.rationale || '').trim();
  if (rationale) return rationale;
  const hasHistory = !!(diagnostic?.suggestedWeight || diagnostic?.progression);
  // A visible "Last performed" panel is history even when it is archived and
  // therefore outside this activation's progression scope; never claim first time.
  if (!hasHistory && !hasVisibleHistory) return 'First time logging this — today sets your baseline.';
  if (sets && reps) {
    const weekNumber = programWeekNumber(week);
    // One-off/routine/resumed sessions use non-numeric storage keys such as
    // "session:..." or "ses_..."; never leak those internal identifiers into
    // the athlete-facing explanation.
    return weekNumber != null
      ? `Program prescription for week ${weekNumber} — ${sets} × ${reps}.`
      : `Program prescription — ${sets} × ${reps}.`;
  }
  return '';
}

/**
 * The performed numbers that supported a progression decision, for the
 * previous-session disclosure's "Source:" line. Weighted rep work keeps
 * `weight unit × reps`; bodyweight, band/assistance, timed and distance work
 * summarises the actual values instead of inventing a `0 kg` load.
 *
 * @param {{
 *   progression?: any,
 *   performance?: any,
 *   unit?: 'kg'|'lbs'|string,
 * }} [input]
 * @returns {string}
 */
export function formatProgressionSource(input = {}) {
  const progression = input.progression || null;
  const performance = input.performance || null;
  const unit = input.unit === 'lbs' ? 'lbs' : 'kg';
  const evidence = progression?.evidence || {};
  const sets = Array.isArray(performance?.workingSets) ? performance.workingSets : [];
  if (!progression || !sets.length) return '';

  const gather = (getter) => {
    const values = [];
    for (const set of sets) {
      if (!set || typeof set !== 'object') continue;
      const value = Number(getter(set));
      if (Number.isFinite(value) && value > 0) values.push(value);
    }
    return values;
  };
  let shape = ['reps', 'time', 'distance'].includes(progression?.mode) ? progression.mode : null;
  if (!shape) {
    const modes = sets.map((set) => {
      const declared = String(set?.mode || '');
      if (declared === 'time' || declared === 'distance') return declared;
      if (Number(set?.sec) > 0) return 'time';
      if (Number(set?.dist) > 0) return 'distance';
      return 'reps';
    });
    shape = modes.every((mode) => mode === 'time') ? 'time'
      : modes.every((mode) => mode === 'distance') ? 'distance'
        : 'reps';
  }

  let values;
  if (shape === 'time') values = gather((set) => set.sec);
  else if (shape === 'distance') values = gather((set) => set.dist);
  else if (Array.isArray(evidence.reps) && evidence.reps.length) {
    values = evidence.reps.map(Number).filter((value) => Number.isFinite(value) && value > 0);
  } else values = gather((set) => set.r);
  if (!values.length) return '';

  const unitLabel = shape === 'time' ? 'sec' : shape === 'distance' ? 'm' : 'reps';
  let loadMode = progression?.loadMode;
  if (!['weighted', 'bodyweight', 'assisted', 'banded'].includes(loadMode)) {
    const modes = sets.map((set) => {
      const explicit = set?.calc?.loadMode || set?.loadMode;
      if (['weighted', 'bodyweight', 'assisted', 'banded'].includes(explicit)) return explicit;
      if (set?.bw) return 'bodyweight';
      if (set?.band) return set?.assistKg != null && set?.assistKg !== '' ? 'assisted' : 'banded';
      return 'weighted';
    });
    loadMode = modes.every((mode) => mode === modes[0]) ? modes[0] : 'weighted';
  }
  const rawValues = values.join(', ');
  const valueList = shape === 'reps' ? rawValues : `${rawValues} ${unitLabel}`;
  const valueWithUnit = shape === 'reps' ? `${rawValues} reps` : `${rawValues} ${unitLabel}`;

  if (loadMode === 'weighted') {
    const evidenceWeight = Number(evidence.weight ?? evidence.topWeight);
    const performanceWeight = Number(performance?.weight);
    const weightKg = Number.isFinite(evidenceWeight) && evidenceWeight > 0
      ? evidenceWeight
      : (Number.isFinite(performanceWeight) && performanceWeight > 0 ? performanceWeight : 0);
    if (weightKg > 0) return `${displayWeightString(weightKg, unit)} ${unit} × ${valueList}`;
    return valueWithUnit;
  }
  if (loadMode === 'assisted') {
    const assistValues = gather((set) => set.assistKg);
    const uniqueAssists = [...new Set(assistValues.map((value) => Math.round(value * 100) / 100))];
    const evidenceAssist = Number(evidence.assistKg);
    const assistKg = Number.isFinite(evidenceAssist) && evidenceAssist > 0
      ? evidenceAssist
      : (uniqueAssists.length === 1 ? uniqueAssists[0] : 0);
    const bands = [...new Set(sets.map((set) => String(set?.band || '')).filter(Boolean))];
    if (assistKg > 0) return `Assist ${displayWeightString(assistKg, unit)} ${unit} × ${valueList}`;
    if (bands.length === 1) return `${bands[0]} band assist × ${valueList}`;
    return valueWithUnit;
  }
  const bands = [...new Set(sets.map((set) => String(set?.band || '')).filter(Boolean))];
  if (loadMode === 'banded' && bands.length === 1) return `${valueWithUnit} (${bands[0]} band)`;
  return valueWithUnit;
}
