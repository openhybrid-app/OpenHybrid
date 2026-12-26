// @ts-check
// =============================================================================
// DROP-SET SEEDING (js/workout/drop-set.js)
//
// Pure equipment-aware load seeding for the logger's + Drop shortcut. The
// requested drop is a convenience target, never a claim about the exact
// rounded load: the result reports the actual rounded reduction so the UI can
// show it honestly and the athlete can edit the row directly.
// =============================================================================
import { buildEquipmentContext } from '../progression/equipment-context.js';
import { resolveLoadNearest } from '../progression/rounding.js';
import { fromCanonicalWeight } from '../metrics/weight-unit.js';

const round1 = (value) => Math.round(Number(value) * 10) / 10;
const round2 = (value) => Math.round(Number(value) * 100) / 100;
const clean = (value) => {
  const n = Number(value);
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100);
};

/**
 * Resolve the default drop-set load from the last working set.
 * @param {number} weightKg canonical source load
 * @param {string} exerciseName
 * @param {any} state
 * @param {{ percent?: number }} [options]
 */
export function dropSetSeed(weightKg, exerciseName, state, options = {}) {
  const sourceKg = Number(weightKg);
  const requestedPercent = Number.isFinite(Number(options.percent)) && Number(options.percent) > 0
    ? Number(options.percent) : 20;
  const unit = state?.settings?.weightUnit === 'lbs' ? 'lb' : 'kg';
  if (!(sourceKg > 0)) {
    return {
      ok: false, reason: 'missing-source-load', sourceKg: 0, targetKg: 0, appliedKg: 0,
      targetDisplay: 0, appliedDisplay: 0, unit, requestedPercent,
      actualPercent: null, exact: false, message: 'Enter a working load before adding a drop set.',
    };
  }
  const sourceDisplay = fromCanonicalWeight(sourceKg, unit) || 0;
  const targetKg = round2(sourceKg * (1 - requestedPercent / 100));
  const targetDisplay = fromCanonicalWeight(targetKg, unit) || 0;
  let equipment = null;
  try {
    equipment = buildEquipmentContext(state, exerciseName, {
      unit: unit === 'lb' ? 'lbs' : 'kg',
    });
  } catch { equipment = null; }
  const resolved = equipment
    ? resolveLoadNearest(targetKg, equipment)
    : { ok: false };
  let appliedKg = resolved?.ok ? Number(resolved.appliedKg) : 0;
  // A drop must be lighter than its source and positive. If the available kit
  // has no lighter feasible load, keep the source load rather than invent one.
  if (!(appliedKg > 0) || !(appliedKg < sourceKg)) {
    return {
      ok: false, reason: 'no-lighter-load', sourceKg, targetKg, appliedKg: sourceKg,
      targetDisplay: round2(targetDisplay), appliedDisplay: round2(sourceDisplay), unit,
      requestedPercent, actualPercent: 0, exact: false,
      message: `No lighter loadable step is available from ${clean(sourceDisplay)} ${unit}; kept the source load.`,
    };
  }
  appliedKg = round2(appliedKg);
  const appliedDisplay = fromCanonicalWeight(appliedKg, unit) || 0;
  const exactDiff = Math.abs(appliedDisplay - targetDisplay);
  const exact = exactDiff <= 0.02;
  const actualPercent = round1((1 - appliedKg / sourceKg) * 100);
  const targetPct = Math.round(requestedPercent);
  const message = exact
    ? `Drop set seeded at ${clean(appliedDisplay)} ${unit} (${actualPercent}% lighter).`
    : `Drop set seeded at ${clean(appliedDisplay)} ${unit} — ${actualPercent}% lighter (rounded from ${clean(targetDisplay)} ${unit}, the ${targetPct}% target). You can edit it.`;
  return {
    ok: true, reason: null, sourceKg, targetKg,
    appliedKg, targetDisplay: round2(targetDisplay), appliedDisplay: round2(appliedDisplay),
    unit, requestedPercent, actualPercent, exact, message,
    rule: resolved?.rule || 'step',
  };
}
