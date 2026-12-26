// @ts-check
// Canonical bodyweight conversion for progression context. Bodyweight history
// entries are stored in the display units of their time; only a canonical kg
// value is used for total-load ratio guards.
import { latestWeighIn, normalizeWeighIns } from '../metrics/bodyweight.js';
import { toCanonicalWeight } from '../metrics/weight-unit.js';

/** @param {any} state */
export function normalizeNormalizeWeighIns(state) {
  const unit = state?.settings?.weightUnit === 'lbs' ? 'lbs' : 'kg';
  const latest = latestWeighIn(state?.bodyWeightLog || []);
  if (latest && Number.isFinite(Number(latest.weight)) && Number(latest.weight) > 0) {
    const kg = unit === 'lbs' ? toCanonicalWeight(Number(latest.weight), 'lbs') : Number(latest.weight);
    if (Number.isFinite(kg) && kg > 0) return Math.round(kg * 100) / 100;
  }
  const fallback = Number(state?.settings?.defaultBodyWeight);
  return Number.isFinite(fallback) && fallback > 0 ? Math.round(fallback * 100) / 100 : null;
}

export { normalizeWeighIns };
