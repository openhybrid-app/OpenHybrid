// @ts-check
// =============================================================================
// LOAD ROUNDING / EQUIPMENT FEASIBILITY (docs/design/advanced-programming-0.41/m1/src/progression/rounding.js)
//
// Pure canonical-kg resolution with display-unit ladders/plates/steps. Every
// load change records requested vs applied, the rule used, and whether the
// chosen target is equipment-verified. Exact ties choose the LOWER target.
// =============================================================================
import {
  computePlateBreakdown, heaviestBuildableWithin, nearestBuildableTotal,
} from '../../../../../../js/workout/plates.js';
import {
  fromCanonicalWeight, toCanonicalWeight, normalizeWeightUnit,
} from '../../../../../../js/metrics/weight-unit.js';

export const ROUNDING_DEFAULTS = Object.freeze({
  unit: 'kg',
  stepKg: 2.5,
  ladder: null,
  plateSetup: null,
  exerciseClass: 'compound',
  stepGuard: 'legacy-ratio',
  strongEvidence: false,
  bandWeights: Object.freeze({ L: 10, M: 20, H: 30 }),
});

const EPS = 1e-7;
const DISPLAY_TOLERANCE = 0.02;
const STEP_GUARDS = new Set(['legacy-ratio', 'absolute', 'total-load-ratio', 'none']);

export function round2(value) {
  return Math.round(Number(value) * 100) / 100;
}
export function round1(value) {
  return Math.round(Number(value) * 10) / 10;
}
function validNumber(value, fallback = null) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}
function validUnit(value) {
  return normalizeWeightUnit(value) === 'lbs' ? 'lbs' : 'kg';
}
function cleanLadder(raw) {
  if (!Array.isArray(raw)) return null;
  const out = [...new Set(raw.map(Number).filter((n) => Number.isFinite(n) && n >= 0))].sort((a, b) => a - b);
  return out.length ? out : null;
}

/**
 * Normalize an equipment rounding context. `ladder` and `plateSetup` are in
 * display units (matching the app's profile data), while all returned kg values
 * are canonical kilograms.
 * @param {any} raw
 */
export function normalizeEquipmentContext(raw = {}) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const unit = validUnit(source.unit);
  const stepKgRaw = validNumber(source.stepKg, 2.5);
  const stepKg = stepKgRaw != null && stepKgRaw > 0 ? round2(stepKgRaw) : 2.5;
  const plateSetup = source.plateSetup && typeof source.plateSetup === 'object'
    ? {
      bar: validNumber(source.plateSetup.bar, unit === 'lbs' ? 45 : 20),
      plates: Array.isArray(source.plateSetup.plates)
        ? source.plateSetup.plates.map(Number).filter((n) => Number.isFinite(n) && n > 0).sort((a, b) => b - a)
        : (unit === 'lbs' ? [45, 35, 25, 10, 5, 2.5] : [25, 20, 15, 10, 5, 2.5, 1.25]),
      counts: source.plateSetup.counts && typeof source.plateSetup.counts === 'object' ? { ...source.plateSetup.counts } : {},
    }
    : null;
  if (plateSetup && (!(plateSetup.bar > 0) || !plateSetup.plates.length)) {
    // An explicitly supplied but unusable plate setup is rejected by returning
    // a context without plates (step-grid rounding remains deterministic).
    return buildContext({ ...source, plateSetup: null, unit, stepKg });
  }
  return buildContext({ ...source, unit, stepKg, plateSetup });
}

function buildContext(source) {
  const unit = validUnit(source.unit);
  return {
    unit,
    stepKg: round2(validNumber(source.stepKg, 2.5)),
    ladder: cleanLadder(source.ladder),
    plateSetup: source.plateSetup || null,
    exerciseClass: source.exerciseClass === 'isolation' ? 'isolation' : 'compound',
    stepGuard: STEP_GUARDS.has(String(source.stepGuard)) ? String(source.stepGuard) : 'legacy-ratio',
    strongEvidence: source.strongEvidence === true,
    loadMode: ['weighted', 'bodyweight', 'assisted', 'banded', 'addedLoad'].includes(String(source.loadMode))
      ? String(source.loadMode) : 'weighted',
    bodyweightKg: Number.isFinite(Number(source.bodyweightKg)) && Number(source.bodyweightKg) > 0
      ? round2(Number(source.bodyweightKg)) : null,
    bandWeights: {
      L: validNumber(source.bandWeights?.L, 10),
      M: validNumber(source.bandWeights?.M, 20),
      H: validNumber(source.bandWeights?.H, 30),
    },
  };
}

function displayFor(kg, unit) {
  return round2(fromCanonicalWeight(kg, unit) || 0);
}
function kgFor(display, unit) {
  return round2(toCanonicalWeight(display, unit) || 0);
}
function stepDisplayFor(ctx) {
  return round2(fromCanonicalWeight(ctx.stepKg, ctx.unit) || 0);
}

/** Nearest multiple on a step grid; exact midpoint selects the lower value. */
export function snapDisplayToStep(value, step) {
  if (!(step > 0)) return value;
  const ratio = value / step;
  const lower = Math.floor(ratio + EPS) * step;
  const upper = lower + step;
  return (value - lower) <= (upper - value) + EPS ? lower : upper;
}

function ladderValue(ctx, currentDisplay, mode, requestedDisplay = null) {
  const ladder = ctx.ladder;
  if (!ladder || !ladder.length) return null;
  if (mode === 'increase') {
    return ladder.find((value) => value > currentDisplay + DISPLAY_TOLERANCE) ?? null;
  }
  if (mode === 'decrease') {
    const below = ladder.filter((value) => value < currentDisplay - DISPLAY_TOLERANCE);
    return below.length ? below[below.length - 1] : null;
  }
  const target = requestedDisplay == null ? currentDisplay : requestedDisplay;
  let best = null;
  for (const value of ladder) {
    const diff = Math.abs(value - target);
    if (best == null || diff < Math.abs(best - target) - EPS
      || (Math.abs(diff - Math.abs(best - target)) <= EPS && value < best)) {
      best = value;
    }
  }
  return best;
}

function guardAssessment({ ctx, currentKg, nextKg }) {
  if (!(currentKg > 0) || !(nextKg > currentKg)) {
    return { allowed: true, relativePct: 0, referencePct: 0, maxPct: 100, basis: 'load' };
  }
  if (ctx.stepGuard === 'absolute' || ctx.stepGuard === 'none') {
    return { allowed: true, relativePct: round2(((nextKg - currentKg) / currentKg) * 100), referencePct: null, maxPct: null, basis: 'load' };
  }
  const total = ctx.stepGuard === 'total-load-ratio' && ctx.bodyweightKg != null;
  const base = total ? ctx.bodyweightKg + currentKg : currentKg;
  const next = total ? ctx.bodyweightKg + nextKg : nextKg;
  const relativeRaw = ((next - base) / base) * 100;
  const relativePct = Math.round(relativeRaw * 10) / 10;
  const ref = ctx.exerciseClass === 'isolation' ? 5 : 10;
  const max = ctx.exerciseClass === 'isolation' ? 10 : 20;
  const aboveRef = relativeRaw > ref + 1e-9;
  const aboveMax = relativeRaw > max + 1e-9;
  const allowed = !aboveMax && (!aboveRef || ctx.strongEvidence === true);
  return {
    allowed, relativePct, referencePct: ref, maxPct: max,
    basis: total ? 'total-load' : 'load',
    aboveReference: aboveRef, aboveMax,
  };
}

function blockedResult(ctx, reason, detail = {}) {
  return {
    ok: false,
    blockedReason: reason,
    equipmentVerified: true,
    requestedKg: detail.requestedKg ?? null,
    appliedKg: detail.appliedKg ?? null,
    requestedDisplay: detail.requestedDisplay ?? null,
    appliedDisplay: detail.appliedDisplay ?? null,
    rule: detail.rule ?? 'none',
    tiedLower: false,
    ...(detail.guard ? { guard: detail.guard } : {}),
  };
}

/**
 * Resolve an automatic increase (or decrease/nearest) from canonical current /
 * requested load. For increase: next owned rung, else heaviest buildable plate
 * total within one step, else next step-grid value; then apply the configured
 * step guard.
 * @param {{ action: 'increase'|'decrease'|'nearest', currentKg?: number|null, requestedKg?: number|null, equipment?: any }} input
 */
/** @param {any} input @returns {any} */
export function resolveLoadChange(input) {
  const action = input?.action;
  const ctx = normalizeEquipmentContext(input?.equipment || {});
  const unit = ctx.unit;
  if (ctx.loadMode === 'bodyweight' || ctx.loadMode === 'assisted' || ctx.loadMode === 'banded') {
    return blockedResult(ctx, 'not-external-load', { rule: 'not-applicable' });
  }
  const currentKg = input?.currentKg == null ? null : round2(Number(input.currentKg));
  const requestedKg = input?.requestedKg == null ? null : round2(Number(input.requestedKg));
  const currentDisplayRaw = currentKg == null ? null : displayFor(currentKg, unit);
  const stepDisplay = stepDisplayFor(ctx);
  let appliedDisplay = null;
  let rule = 'step';
  let tiedLower = false;

  if ('increase' === action) {
    if (!(currentKg > 0)) return blockedResult(ctx, 'missing-current-load', { appliedKg: currentKg, rule: 'none' });
    if (currentDisplayRaw == null) return blockedResult(ctx, 'missing-current-load');
    if (ctx.ladder) {
      const found = ladderValue(ctx, currentDisplayRaw, 'increase');
      if (found == null) {
        const requestedDisplay = round2(currentDisplayRaw + stepDisplay);
        return blockedResult(ctx, 'equipment-cap', {
          requestedKg: kgFor(requestedDisplay, unit), appliedKg: currentKg,
          requestedDisplay, appliedDisplay: currentDisplayRaw, rule: 'owned-ladder',
        });
      }
      appliedDisplay = found;
      rule = 'owned-ladder';
    } else if (ctx.plateSetup) {
      const upper = currentDisplayRaw + stepDisplay + DISPLAY_TOLERANCE;
      let found = heaviestBuildableWithin(Math.max(0, currentDisplayRaw - DISPLAY_TOLERANCE), upper, ctx.plateSetup);
      if (found != null && kgFor(found, unit) <= currentKg + 1e-7) {
        found = heaviestBuildableWithin(found, upper, ctx.plateSetup);
      }
      if (found == null) return blockedResult(ctx, 'equipment-step', {
        requestedKg: round2(toCanonicalWeight(currentDisplayRaw + stepDisplay, unit) || 0),
        appliedKg: currentKg,
        requestedDisplay: round2(currentDisplayRaw + stepDisplay),
        appliedDisplay: currentDisplayRaw,
        rule: 'plate',
      });
      appliedDisplay = found;
      rule = 'plate';
    } else {
      if (!(stepDisplay > 0)) return blockedResult(ctx, 'invalid-step');
      let candidate = snapDisplayToStep(currentDisplayRaw + stepDisplay, stepDisplay);
      if (!(candidate > currentDisplayRaw + EPS)) candidate = currentDisplayRaw + stepDisplay;
      appliedDisplay = round2(candidate);
      rule = 'step';
    }
    const nextKg = kgFor(appliedDisplay, unit);
    if (!(nextKg > currentKg)) return blockedResult(ctx, 'no-increment', { requestedKg: nextKg, appliedKg: currentKg, appliedDisplay: currentDisplayRaw, rule });
    const guard = guardAssessment({ ctx, currentKg, nextKg });
    if (!guard.allowed) {
      return blockedResult(ctx, 'equipment-step-guard', {
        requestedKg: nextKg, appliedKg: currentKg,
        requestedDisplay: appliedDisplay, appliedDisplay: currentDisplayRaw,
        rule, guard,
      });
    }
    return {
      ok: true, rule, requestedKg: nextKg, appliedKg: nextKg,
      requestedDisplay: appliedDisplay, appliedDisplay, tiedLower: false,
      equipmentVerified: true, guard,
    };
  }

  if ('decrease' === action) {
    if (!(currentKg > 0) || currentDisplayRaw == null) return blockedResult(ctx, 'missing-current-load', { appliedKg: currentKg });
    let below = null;
    if (ctx.ladder) {
      below = ladderValue(ctx, currentDisplayRaw, 'decrease');
      rule = 'owned-ladder';
      if (below == null) return blockedResult(ctx, 'no-lower-load', {
        requestedKg: null, appliedKg: currentKg, requestedDisplay: null, appliedDisplay: currentDisplayRaw, rule,
      });
    } else if (ctx.plateSetup) {
      below = heaviestBuildableWithin(0, Math.max(0, currentDisplayRaw - DISPLAY_TOLERANCE), ctx.plateSetup);
      rule = 'plate';
      // A bar-only setup (no plate) still has the bar as its lowest buildable
      // load; heaviestBuildableWithin returns null for <=bar.
      if (below == null && currentDisplayRaw > ctx.plateSetup.bar + EPS) below = ctx.plateSetup.bar;
      if (below == null) return blockedResult(ctx, 'no-lower-load', {
        requestedKg: null, appliedKg: currentKg, requestedDisplay: null, appliedDisplay: currentDisplayRaw, rule,
      });
    } else {
      if (!(stepDisplay > 0)) return blockedResult(ctx, 'invalid-step');
      const candidate = snapDisplayToStep(currentDisplayRaw - stepDisplay, stepDisplay);
      below = candidate > EPS ? round2(candidate) : null;
      if (below == null || below >= currentDisplayRaw - EPS) {
        return blockedResult(ctx, 'no-lower-load', {
          requestedKg: null, appliedKg: currentKg, requestedDisplay: null, appliedDisplay: currentDisplayRaw, rule: 'step',
        });
      }
      rule = 'step';
    }
    appliedDisplay = below;
    const appliedKg = kgFor(appliedDisplay, unit);
    if (!(appliedKg > 0) || !(appliedKg < currentKg)) return blockedResult(ctx, 'no-lower-load', {
      requestedKg: appliedKg, appliedKg: currentKg, requestedDisplay: appliedDisplay, appliedDisplay: currentDisplayRaw, rule,
    });
    return {
      ok: true, rule, requestedKg: appliedKg, appliedKg,
      requestedDisplay: appliedDisplay, appliedDisplay, tiedLower: false,
      equipmentVerified: true,
    };
  }

  if ('nearest' === action) {
    const targetKg = requestedKg ?? currentKg;
    if (!(targetKg > 0)) return blockedResult(ctx, 'invalid-requested-load', { requestedKg: targetKg, rule: 'none' });
    const targetDisplay = displayFor(targetKg, unit);
    if (ctx.ladder) {
      const found = ladderValue(ctx, targetDisplay, 'nearest', targetDisplay);
      if (found == null) return blockedResult(ctx, 'no-feasible-load', { requestedKg: targetKg, requestedDisplay: targetDisplay, rule: 'owned-ladder' });
      appliedDisplay = found;
      const lowerDiff = Math.abs(found - targetDisplay);
      tiedLower = ctx.ladder.some((value) => Math.abs(value - found) > EPS
        && Math.abs(Math.abs(value - targetDisplay) - lowerDiff) <= DISPLAY_TOLERANCE);
      rule = 'owned-ladder';
    } else if (ctx.plateSetup) {
      const exact = computePlateBreakdown(targetDisplay, ctx.plateSetup.bar, ctx.plateSetup.plates, ctx.plateSetup.counts);
      if (exact.exact) {
        appliedDisplay = targetDisplay;
        rule = 'plate';
      } else if (targetDisplay < ctx.plateSetup.bar) {
        return blockedResult(ctx, 'below-bar', { requestedKg: targetKg, requestedDisplay: targetDisplay, rule: 'plate' });
      } else {
        const nearest = nearestBuildableTotal(targetDisplay, ctx.plateSetup);
        const lowerRaw = heaviestBuildableWithin(0, targetDisplay, ctx.plateSetup);
        const lower = lowerRaw != null ? lowerRaw : (targetDisplay >= ctx.plateSetup.bar ? ctx.plateSetup.bar : null);
        if (nearest == null && lower == null) {
          return blockedResult(ctx, 'no-feasible-load', { requestedKg: targetKg, requestedDisplay: targetDisplay, rule: 'plate' });
        }
        if (nearest == null) appliedDisplay = lower;
        else if (nearest <= targetDisplay + EPS) appliedDisplay = Math.max(lower ?? nearest, nearest);
        else if (lower != null && Math.abs(lower - targetDisplay) <= Math.abs(nearest - targetDisplay) + EPS) {
          appliedDisplay = lower;
          tiedLower = Math.abs(Math.abs(lower - targetDisplay) - Math.abs(nearest - targetDisplay)) <= EPS;
        } else appliedDisplay = nearest;
        rule = 'plate';
      }
    } else {
      if (!(stepDisplay > 0)) return blockedResult(ctx, 'invalid-step');
      const raw = targetDisplay / stepDisplay;
      const lower = Math.floor(raw + EPS) * stepDisplay;
      const upper = lower + stepDisplay;
      const rounded = (targetDisplay - lower) <= (upper - targetDisplay) + EPS ? lower : upper;
      tiedLower = Math.abs((targetDisplay - lower) - (upper - targetDisplay)) <= EPS;
      appliedDisplay = round2(Math.max(0, rounded));
      rule = 'step';
    }
    const appliedKg = kgFor(appliedDisplay, unit);
    return {
      ok: true, rule, requestedKg: round2(targetKg), appliedKg,
      requestedDisplay: targetDisplay, appliedDisplay, tiedLower,
      equipmentVerified: true,
    };
  }

  return blockedResult(ctx, 'invalid-action');
}

/** Convenience wrappers. */
export function resolveLoadIncrease(currentKg, equipment) {
  return resolveLoadChange({ action: 'increase', currentKg, equipment });
}
export function resolveLoadDecrease(currentKg, equipment) {
  return resolveLoadChange({ action: 'decrease', currentKg, equipment });
}
export function resolveLoadNearest(requestedKg, equipment) {
  return resolveLoadChange({ action: 'nearest', requestedKg, equipment });
}

/**
 * Verify whether an explicit/absolute load is equipment-feasible without
 * rounding it. Exact owned rung or exact plate buildable; with no ladder/plate,
 * the display value must align to the step grid (or any positive finite value
 * when no equipment context is supplied at all).
 */
export function verifyLoadFeasible(kg, equipment = null) {
  const value = Number(kg);
  if (!Number.isFinite(value) || value <= 0) {
    return { feasible: false, reason: 'invalid-load', requestedKg: value, appliedKg: null, equipmentVerified: false };
  }
  if (!equipment || (equipment.ladder == null && equipment.plateSetup == null && equipment.stepKg == null)) {
    return { feasible: true, reason: null, requestedKg: round2(value), appliedKg: round2(value), equipmentVerified: true, rule: 'unconstrained' };
  }
  const ctx = normalizeEquipmentContext(equipment);
  if (ctx.loadMode === 'bodyweight' || ctx.loadMode === 'assisted' || ctx.loadMode === 'banded') {
    return { feasible: false, reason: 'not-external-load', requestedKg: round2(value), appliedKg: null, equipmentVerified: false };
  }
  const display = displayFor(round2(value), ctx.unit);
  if (ctx.ladder) {
    const present = ctx.ladder.some((rung) => Math.abs(rung - display) <= 1e-6);
    return {
      feasible: present, reason: present ? null : 'not-owned-rung',
      requestedKg: round2(value), appliedKg: round2(value), equipmentVerified: present, rule: 'owned-ladder',
    };
  }
  if (ctx.plateSetup) {
    const setup = ctx.plateSetup;
    const breakdown = computePlateBreakdown(display, setup.bar, setup.plates, setup.counts);
    const present = breakdown.exact;
    return {
      feasible: present, reason: present ? null : (display < setup.bar ? 'below-bar' : 'not-plate-buildable'),
      requestedKg: round2(value), appliedKg: round2(value), equipmentVerified: present, rule: 'plate',
    };
  }
  const stepDisplay = stepDisplayFor(ctx);
  const ratio = display / stepDisplay;
  const aligned = stepDisplay > 0 && Math.abs(ratio - Math.round(ratio)) <= 1e-6;
  return {
    feasible: aligned, reason: aligned ? null : 'not-step-aligned',
    requestedKg: round2(value), appliedKg: round2(value), equipmentVerified: aligned, rule: 'step',
  };
}

/** Next lower band assistance (`H→M→L→none`) or null when already none. */
export function reduceBandAssistance(band) {
  if (band === 'H') return 'M';
  if (band === 'M') return 'L';
  return null;
}

/** Apply a canonical load reduction percentage and round via stage E. */
export function applyLoadReduction(currentKg, loadPercent, equipment) {
  const current = round2(Number(currentKg));
  const pct = Number(loadPercent);
  if (!(current > 0) || !(pct > 0 && pct <= 50)) {
    return { ok: false, blockedReason: 'invalid-reduction', appliedKg: current };
  }
  const requestedKg = round2(current * (1 - pct / 100));
  return resolveLoadChange({ action: 'nearest', requestedKg, equipment });
}