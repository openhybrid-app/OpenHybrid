// @ts-check
// Read-only equipment context builder shared by progression service and
// prescription materialisation. Reads the active gym profile and turns it into
// the canonical context shape consumed by M1 resolution/rounding.
import { normalizeWeightUnit } from '../metrics/weight-unit.js';
import { resolveExercise } from '../exercises/catalog.js';
import { normalizeNormalizeWeighIns } from './equipment-bodyweight.js';

const isRecord = (value) => !!value && typeof value === 'object' && !Array.isArray(value);

function normalizeWeightList(value) {
  const source = Array.isArray(value)
    ? value
    : String(value == null ? '' : value).split(/[,;\s]+/);
  const seen = new Set();
  const out = [];
  for (const part of source) {
    const n = Number(part);
    if (!Number.isFinite(n) || n <= 0 || seen.has(String(n))) continue;
    seen.add(String(n));
    out.push(n);
  }
  return out.sort((a, b) => a - b);
}

export function baseExerciseKey(name) {
  return String(name || '').replace(/\s+·\s+Block\s+\d+$/i, '').trim();
}

export function activeEquipmentProfileReadOnly(state) {
  const settings = isRecord(state?.settings) ? state.settings : {};
  const profiles = Array.isArray(settings.equipmentProfiles) ? settings.equipmentProfiles : [];
  if (profiles.length) {
    const active = profiles.find((profile) => profile?.id === settings.activeEquipmentProfileId) || profiles[0];
    if (isRecord(active)) return active;
  }
  const equipment = isRecord(settings.equipment) ? settings.equipment : {};
  return {
    id: 'eqp_legacy',
    name: 'My gym',
    equipment: {
      barbell: equipment.barbell !== false,
      rack: equipment.rack !== false,
      dumbbells: equipment.dumbbells !== false,
      cables: equipment.cables !== false,
      pullupBar: equipment.pullupBar !== false,
      bands: equipment.bands !== false,
      machine: equipment.machine === true,
    },
    bandWeights: isRecord(settings.bandWeights) ? settings.bandWeights : { L: 10, M: 20, H: 30 },
    plateSetup: null,
    dumbbells: { kg: [], lb: [] },
    machineStacks: {},
  };
}

export function latestBodyweightKg(state) {
  return normalizeNormalizeWeighIns(state);
}

/**
 * Build the M1 equipment context from active profile + optional setup.
 * @param {any} state
 * @param {string} exerciseName
 * @param {{ setup?: any, setupId?: string|null, unit?: 'kg'|'lbs', profileId?: string|null }} [options]
 */
export function buildEquipmentContext(state, exerciseName, options = {}) {
  const unit = normalizeWeightUnit(options.unit || state?.settings?.weightUnit || 'kg');
  const key = unit === 'lbs' ? 'lb' : 'kg';
  const profile = activeEquipmentProfileReadOnly(state);
  const exercise = resolveExercise(baseExerciseKey(exerciseName));
  const exerciseId = exercise?.id || null;
  const equipment = exercise?.equipment || [];
  const setup = options.setup ?? null;
  const dumbbells = normalizeWeightList(profile?.dumbbells?.[key]);
  const setupLadder = setup?.ladder && Array.isArray(setup.ladder[key])
    ? normalizeWeightList(setup.ladder[key]) : [];
  const stack = exerciseId && profile?.machineStacks?.[exerciseId]?.unit === key
    ? normalizeWeightList(profile.machineStacks[exerciseId].weights) : [];
  const ladder = setupLadder.length ? setupLadder
    : equipment.includes('dumbbells') ? dumbbells
      : stack.length ? stack : [];
  const profileStep = Number(profile?.resistanceIncrementKg);
  const globalStep = Number(state?.settings?.progressionIncrement);
  const setupStep = Number(setup?.incrementKg);
  const stepKg = Number.isFinite(setupStep) && setupStep > 0 ? setupStep
    : Number.isFinite(profileStep) && profileStep > 0 ? profileStep
      : Number.isFinite(globalStep) && globalStep > 0 ? globalStep : 2.5;
  const plateRaw = profile?.plateSetup?.[key];
  const plateSetup = isRecord(plateRaw) && Number(plateRaw.bar) > 0 && Array.isArray(plateRaw.plates) && plateRaw.plates.length
    ? { bar: Number(plateRaw.bar), plates: plateRaw.plates.map(Number).filter((n) => Number.isFinite(n) && n > 0), counts: isRecord(plateRaw.counts) ? { ...plateRaw.counts } : {} }
    : null;
  return {
    unit,
    stepKg,
    ladder,
    plateSetup,
    exerciseClass: exercise?.compound === true ? 'compound' : 'isolation',
    stepGuard: 'absolute',
    loadMode: 'weighted',
    bodyweightKg: latestBodyweightKg(state),
    bandWeights: {
      L: Number(profile?.bandWeights?.L ?? state?.settings?.bandWeights?.L ?? 10),
      M: Number(profile?.bandWeights?.M ?? state?.settings?.bandWeights?.M ?? 20),
      H: Number(profile?.bandWeights?.H ?? state?.settings?.bandWeights?.H ?? 30),
    },
    profileId: profile?.id || null,
  };
}

export { normalizeWeightList };
