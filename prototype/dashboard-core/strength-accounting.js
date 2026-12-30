// @ts-check
// =============================================================================
// Athlete Dashboard 0.42 Phase A.3 — canonical strength totals in the preview
// -----------------------------------------------------------------------------
// Thin view aggregation over the single strength accounting owner
// (`js/workout/volume-accounting.js`) and canonical repetition helper
// (`setCompletedReps`). Preview totals must keep the owner's full kg precision:
// production range-summary rounds to whole kg for its own display, but applying
// that rounded number to another aggregate would turn 2,502.5 kg into 2,503 kg.
// No weight × reps arithmetic lives here.
// =============================================================================
import { accountStrengthSet, accountStrengthSets } from '../../js/workout/volume-accounting.js';
import { setCompletedReps } from '../../js/set-utils.js';

/**
 * Canonical totals for one array of stored strength sets.
 * @param {any[]} sets
 */
export function strengthSetsTotals(sets) {
  const list = Array.isArray(sets) ? sets : [];
  const totals = accountStrengthSets(list);
  let reps = 0;
  let workingSetCount = 0;
  for (const set of list) {
    const accounted = accountStrengthSet(set);
    if (!accounted.working) continue;
    workingSetCount += accounted.workingSet;
    reps += setCompletedReps(set);
  }
  return {
    workingSets: workingSetCount,
    partialSets: totals.partialSets,
    volumeKg: totals.workingVolumeKg,
    reps,
    workSeconds: totals.workSeconds,
    distanceM: totals.distanceM,
  };
}

/** Canonical totals for every lift/set stored in one dated slot. */
export function slotStrengthTotals(slot) {
  const sets = [];
  for (const liftSets of Object.values(slot?.lifts || {})) {
    if (!Array.isArray(liftSets)) continue;
    for (const set of liftSets) sets.push(set);
  }
  return strengthSetsTotals(sets);
}

/**
 * Canonical strength sums across the same dated slots/range used by the
 * canonical range-summary view. Full precision, never rounded.
 * @param {{ allByDate?: Map<string, any[]> }} index
 * @param {{ startISO?: string|null, endISO?: string|null }} range
 */
export function strengthRangeTotals(index, range) {
  const out = { volumeKg: 0, workingSets: 0, reps: 0, partialSets: 0 };
  if (!index?.allByDate || !range) return out;
  for (const [date, slots] of index.allByDate) {
    if (range.startISO && date < range.startISO) continue;
    if (range.endISO && date > range.endISO) continue;
    for (const slot of slots || []) {
      const totals = slotStrengthTotals(slot);
      out.volumeKg += totals.volumeKg;
      out.workingSets += totals.workingSets;
      out.reps += totals.reps;
      out.partialSets += totals.partialSets;
    }
  }
  return out;
}
