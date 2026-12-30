// @ts-check
// =============================================================================
// ATHLETE DASHBOARD 0.42 Phase B.1 — observed strength performance collector
// -----------------------------------------------------------------------------
// One read-only projection of completed comparable working sets for strength
// progression. It uses the canonical working-set accounting and calculation
// snapshot owners: warm-ups, partial sides, incomplete rows and structured
// parents are never double counted; structured drop/rest-pause sets contribute
// only their primary contiguous piece to a performance observation; paired
// per-side sets report the per-side repetition count; independent sides report
// each completed side (or a combined equal-side observation).
// =============================================================================
import { accountStrengthSet } from '../workout/volume-accounting.js';
import { canonicalRecordView } from '../workout/canonical-set-view.js';
import { calculateSet, hasSetCalculation } from '../workout/set-calculator.js';
import { estimatedE1rmForSet } from '../strength/e1rm.js';
import { setModeOf } from '../set-utils.js';

function parsePositiveNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}
function parseReps(value) {
  if (typeof value === 'number') return Number.isInteger(value) && value > 0 ? value : null;
  const text = String(value ?? '').trim();
  if (!/^\d+$/.test(text)) return null;
  const n = Number(text);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

/**
 * Extract comparable working-set observations from dated, already setup- and
 * cohort-filtered session rows. Session rows may be `{ date, activityId, rawRow }`
 * where `rawRow.workingSets` holds the stored sets.
 * @param {Array<any>} sessions
 * @param {string} exerciseName
 */
export function extractStrengthObservations(sessions, exerciseName) {
  const out = [];
  for (const session of Array.isArray(sessions) ? sessions : []) {
    const rawSets = session?.rawRow?.workingSets || session?.workingSets || [];
    if (!Array.isArray(rawSets)) continue;
    rawSets.forEach((rawSet, setIndex) => {
      const accounted = accountStrengthSet(rawSet);
      if (!accounted.working) return;
      const shape = accounted.shape || setModeOf(rawSet) || 'reps';
      const base = {
        date: session.date || session.rawRow?.date || null,
        activityId: session.activityId || session.rawRow?.activityId || null,
        setIndex,
        shape,
      };
      if (shape === 'time' || shape === 'distance') {
        const view = canonicalRecordView(rawSet);
        const weightKg = parsePositiveNumber(view?.w) || 0;
        const value = shape === 'time'
          ? (parsePositiveNumber(accounted.workSeconds) || parsePositiveNumber(view?.sec) || 0)
          : (parsePositiveNumber(accounted.distanceM) || parsePositiveNumber(view?.dist) || 0);
        if (value > 0) out.push({ ...base, weightKg, value, sec: shape === 'time' ? value : 0, dist: shape === 'distance' ? value : 0, reps: null, estimateKg: 0, side: null, perSide: false, structured: accounted.structured === true });
        return;
      }
      const calc = hasSetCalculation(rawSet) ? calculateSet(rawSet) : null;
      // Completed independent sides are logged separately in the canonical
      // calculation snapshot. Equal sides are one comparable bilateral record;
      // unequal sides remain explicitly side-tagged rather than averaged.
      if (calc && calc.model?.sideLogging === 'independent') {
        const sides = ['left', 'right'].map((sideKey) => ({ sideKey, work: calc.sides?.[sideKey] }))
          .filter((entry) => entry.work?.completed && parsePositiveNumber(entry.work.weightEnteredKg) && parseReps(entry.work.reps));
        if (!sides.length) return;
        const estimateKg = estimatedE1rmForSet(exerciseName, rawSet) || 0;
        if (sides.length === 2
          && Number(sides[0].work.weightEnteredKg) === Number(sides[1].work.weightEnteredKg)
          && Number(sides[0].work.reps) === Number(sides[1].work.reps)) {
          out.push({
            ...base,
            weightKg: Number(sides[0].work.weightEnteredKg),
            reps: Number(sides[0].work.reps),
            estimateKg,
            side: 'both',
            perSide: true,
            structured: accounted.structured === true,
          });
        } else {
          for (const entry of sides) {
            out.push({
              ...base,
              weightKg: Number(entry.work.weightEnteredKg),
              reps: Number(entry.work.reps),
              estimateKg,
              side: entry.sideKey,
              perSide: true,
              structured: accounted.structured === true,
            });
          }
        }
        return;
      }
      const view = canonicalRecordView(rawSet);
      // Observed performance is presented in the athlete's entered load unit
      // (for example a 20 kg dumbbell in each hand is 20 kg × reps, while the
      // canonical volume/e1RM owners account for the two implements moved).
      let weightKg = parsePositiveNumber(view?.w) || 0;
      let reps = parseReps(view?.r);
      let perSide = false;
      if (calc) {
        // Per-side/paired reps measure the repetition target per side; when a
        // frozen calculation provides the basis prefer it over untranslated row
        // text, but keep the entered load for observed display/comparison.
        reps = parseReps(calc.e1rm?.repsBasis) || parseReps(calc.perSideReps) || reps || parseReps(calc.totalReps);
        perSide = calc.model?.laterality !== 'bilateral' && calc.model?.sideStructure === 'paired';
        if (!(weightKg > 0) && calc.model?.loadMode === 'weighted' && calc.model?.loadClass === 'external-load') {
          weightKg = parsePositiveNumber(calc.e1rm?.loadBasis) || parsePositiveNumber(calc.externalLoadKgPerRep) || 0;
        }
      }
      if (!reps) return;
      const estimateKg = estimatedE1rmForSet(exerciseName, rawSet) || 0;
      out.push({
        ...base,
        weightKg,
        reps,
        estimateKg,
        side: null,
        perSide,
        structured: accounted.structured === true,
      });
    });
  }
  return out;
}

/** Earliest date wins deterministic ties (record was set then, not on repeat). */
export function betterObservation(a, b, valueOf) {
  if (!a) return b || null;
  if (!b) return a;
  const av = valueOf(a);
  const bv = valueOf(b);
  if (av !== bv) return bv > av ? b : a;
  if ((b.reps || 0) !== (a.reps || 0)) return (b.reps || 0) > (a.reps || 0) ? b : a;
  if ((a.date || '9999-99-99') !== (b.date || '9999-99-99')) return (b.date || '9999-99-99') < (a.date || '9999-99-99') ? b : a;
  return a;
}
