// @ts-check
// =============================================================================
// EQUIPMENT-AWARE WEIGHT CHOICES (js/workout/weight-choices.js)
//
// Pure helper behind the Set options "Suggested weights" chips. It reads the
// athlete's ACTIVE equipment profile — the same plate setup, dumbbell ladder and
// machine stack the plate calculator and load engine already use — so a choice
// can never suggest a weight the current gym does not support.
//
// Returns display-unit values (the weight input's own unit). Applying a choice
// goes through the row's existing input/change handlers, which convert once to
// canonical kilograms and persist through the normal logger owner.
// =============================================================================
import {
  getActiveDumbbells, getActiveMachineStack, getActivePlateSetup, readAvailableEquipment,
} from '../equipment-profiles.js';
import { resolveExercise } from '../exercises/catalog.js';
import { fromCanonicalWeight, normalizeWeightUnit } from '../metrics/weight-unit.js';
import { platePairCap, resolvePlateSetup } from './plates.js';

const UNITS_PER_WEIGHT = 100;

/** @param {number} value */
function formatWeight(value) {
  const rounded = Math.round(Number(value) * 100) / 100;
  return Number.isFinite(rounded) ? String(rounded) : '';
}

/** @param {number} value */
function toUnits(value) {
  return Math.round(Number(value) * UNITS_PER_WEIGHT);
}

/**
 * Pick up to four nearby numbers from a sorted ascending ladder. With a target,
 * returns values bracketing it (two at/below and two above); without a target,
 * the first four entries.
 * @param {number[]} values
 * @param {number|null} target
 */
function nearby(values, target) {
  const sorted = [...new Set(values.map(Number).filter((value) => Number.isFinite(value) && value > 0))]
    .sort((a, b) => a - b);
  if (!sorted.length) return [];
  if (target == null || !Number.isFinite(target) || target <= 0) return sorted.slice(0, 4);
  const exact = sorted.indexOf(target);
  if (exact >= 0) {
    const start = Math.max(0, Math.min(sorted.length - 4, exact - 1));
    return sorted.slice(start, start + 4);
  }
  let insertAt = 0;
  while (insertAt < sorted.length && sorted[insertAt] < target) insertAt += 1;
  const combined = [
    ...sorted.slice(Math.max(0, insertAt - 2), insertAt),
    ...sorted.slice(insertAt, insertAt + 2),
  ];
  if (combined.length < 4) {
    for (let i = insertAt - 3; i >= 0 && combined.length < 4; i -= 1) {
      if (!combined.includes(sorted[i])) combined.unshift(sorted[i]);
    }
    for (let i = insertAt + 2; i < sorted.length && combined.length < 4; i += 1) {
      if (!combined.includes(sorted[i])) combined.push(sorted[i]);
    }
  }
  return combined.sort((a, b) => a - b);
}

/**
 * Reachable barbell totals (bar + both sides) near the target, restricted to
 * the active profile's owned plates and pair counts.
 * @param {{ bar: number, plates: number[], counts: Record<string, number>|null }} setup
 * @param {number|null} target
 */
function plateChoices(setup, target) {
  const resolved = resolvePlateSetup(setup);
  const bar = resolved.bar;
  const anchor = target != null && target > bar ? target : bar + Math.max(2.5, (resolved.plates.at(-1) || 2.5) * 2);
  // Bound the solver to a generous window around the target: enough to find
  // both neighbouring buildable totals without turning a huge target into a
  // pathological bitset.
  const maxPerSide = Math.max(0, Math.min(40_000, Math.ceil(((Math.max(anchor, bar) * 1.35 + 40 - bar) / 2) * UNITS_PER_WEIGHT)));
  /** @type {Array<{ units: number, cap: number }>} */
  const coins = [];
  const seen = new Set();
  for (const raw of resolved.plates) {
    const plate = Number(raw);
    if (!Number.isFinite(plate) || plate <= 0) continue;
    const units = toUnits(plate);
    if (units <= 0 || seen.has(units)) continue;
    seen.add(units);
    coins.push({ units, cap: platePairCap(resolved.counts, plate) });
  }
  coins.sort((a, b) => a.units - b.units);
  let bits = 1n;
  for (const coin of coins) {
    if (coin.units > maxPerSide) continue;
    const maxCount = Math.min(coin.cap, Math.floor(maxPerSide / coin.units));
    if (!Number.isFinite(maxCount) || maxCount <= 0) continue;
    let next = bits;
    for (let count = 1; count <= maxCount; count += 1) next |= bits << BigInt(count * coin.units);
    bits = next;
  }
  const reachable = [];
  for (let units = 0; units <= maxPerSide; units += 1) {
    if (((bits >> BigInt(units)) & 1n) !== 1n) continue;
    const total = Math.round((bar + (units / UNITS_PER_WEIGHT) * 2) * 100) / 100;
    if (total > 0) reachable.push(total);
  }
  return nearby(reachable, target);
}

/**
 * @param {{
 *   state: any,
 *   liftName: string,
 *   target?: number|null,
 *   unit?: 'kg'|'lbs'|'kg'|'lb',
 * }} input
 * @returns {{
 *   source: 'plates'|'dumbbells'|'machine'|'bands'|null,
 *   sourceLabel: string,
 *   unit: 'kg'|'lbs',
 *   target: number|null,
 *   choices: Array<{ value: number, label: string, display: string }>,
 * }}
 */
export function weightChoicesForSet({ state, liftName, target = null, unit }) {
  const displayUnit = normalizeWeightUnit(unit || state?.settings?.weightUnit || 'kg');
  const profileUnit = displayUnit === 'lbs' ? 'lb' : 'kg';
  const numericTarget = target != null && Number.isFinite(Number(target)) && Number(target) > 0
    ? Number(target) : null;
  const exercise = resolveExercise(liftName);
  const equipment = Array.isArray(exercise?.equipment) ? exercise.equipment : [];
  /** @type {'plates'|'dumbbells'|'machine'|'bands'|null} */
  let source = null;
  /** @type {number[]} */
  let raw = [];
  let sourceLabel = '';
  const profile = state?.settings ? state : null;
  const available = profile ? readAvailableEquipment(profile) : null;
  const allows = (/** @type {string} */ key) => !available || available[key] === true;

  const plateLoaded = equipment.includes('barbell') || equipment.includes('ezBar');
  const plateKit = equipment.includes('ezBar') && !equipment.includes('barbell')
    ? allows('ezBar')
    : allows('barbell');
  const machineKit = ((equipment.includes('cables') && allows('cables'))
    || ((equipment.includes('machine') || equipment.includes('smith'))
      && (allows('machine') || allows('smith'))));

  if (plateLoaded && plateKit) {
    const setup = profile ? getActivePlateSetup(profile, profileUnit) : null;
    raw = plateChoices(setup || { bar: profileUnit === 'lb' ? 45 : 20, plates: [], counts: {} }, numericTarget);
    source = 'plates';
    sourceLabel = 'From your plate setup';
  } else if (equipment.includes('dumbbells') && allows('dumbbells')) {
    const ladder = profile ? getActiveDumbbells(profile, profileUnit) : [];
    if (ladder.length) {
      raw = nearby(ladder, numericTarget);
      source = 'dumbbells';
      sourceLabel = 'From your dumbbell ladder';
    }
  } else if (equipment.includes('bands') && allows('bands')) {
    // Band weights are stored canonically in kilograms; present them in the
    // active display unit just like the weight field.
    const profileState = profile ? state : null;
    let bandWeights = { L: 10, M: 20, H: 30 };
    if (profileState) {
      const profiles = Array.isArray(profileState.settings?.equipmentProfiles) ? profileState.settings.equipmentProfiles : [];
      const activeId = profileState.settings?.activeEquipmentProfileId;
      const active = profiles.find((entry) => entry && entry.id === activeId) || profiles[0] || null;
      if (active?.bandWeights && typeof active.bandWeights === 'object') {
        bandWeights = {
          L: Number(active.bandWeights.L) > 0 ? Number(active.bandWeights.L) : 10,
          M: Number(active.bandWeights.M) > 0 ? Number(active.bandWeights.M) : 20,
          H: Number(active.bandWeights.H) > 0 ? Number(active.bandWeights.H) : 30,
        };
      }
    }
    const displayed = ['L', 'M', 'H'].map((tier) => {
      const value = fromCanonicalWeight(bandWeights[/** @type {'L'|'M'|'H'} */ (tier)], displayUnit);
      return Number.isFinite(Number(value)) ? Math.round(Number(value) * 100) / 100 : 0;
    });
    raw = nearby(displayed, numericTarget);
    if (raw.length) {
      source = 'bands';
      sourceLabel = 'From your band weights';
    }
  } else if (machineKit) {
    const exerciseId = exercise?.id ? String(exercise.id) : '';
    if (exerciseId && profile) {
      const stack = getActiveMachineStack(profile, exerciseId, profileUnit);
      if (stack.length) {
        raw = nearby(stack, numericTarget);
        source = 'machine';
        sourceLabel = 'From your machine stack';
      }
    }
  }

  return {
    source,
    sourceLabel,
    unit: displayUnit,
    target: numericTarget,
    choices: raw.map((value) => ({
      value,
      display: formatWeight(value),
      label: `${formatWeight(value)} ${displayUnit}`,
    })),
  };
}
