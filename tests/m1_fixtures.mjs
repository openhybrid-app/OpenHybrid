// Synthetic M1 test fixtures only — no real athlete data.
export const PLATES = Object.freeze({ bar: 20, plates: [25, 20, 15, 10, 5, 2.5, 1.25], counts: {} });
export const EQUIPMENT = Object.freeze({ unit: 'kg', stepKg: 2.5, plateSetup: PLATES, stepGuard: 'absolute' });

export const DEST_BASE = Object.freeze({
  activationId: 'act_1',
  programId: 'prog_1',
  exerciseId: 'barbell_bench_press',
  setupId: null,
  equipmentProfileId: 'gym_a',
  targetSignature: 'bench-4x5',
  conventionKey: 'weighted|standard|weighted',
  daySlot: 'mon',
});

export function makeSet(overrides = {}) {
  return {
    blockId: 'pxb_bench', setId: 'pxs_1', exerciseId: 'barbell_bench_press',
    class: 'working', shape: 'reps', reps: { kind: 'fixed', reps: 5 },
    loadMode: 'weighted', loadKg: 105, ...overrides,
  };
}

export function makeOccurrence(options = {}) {
  const {
    id = 'ses_prev', date = '2026-12-18', reps = [5, 5, 4, 4], load = 105,
    sets = null, overrides = {}, dest = {}, ...top
  } = options;
  const builtSets = sets || reps.map((r, i) => ({
    setId: `pxs_${i + 1}`, class: 'working', reps: r, loadKg: load,
    completed: true, ...(overrides.setOverrides || {}),
  }));
  return {
    sessionOccurrenceId: id,
    sessionDate: date,
    activationId: dest.activationId || DEST_BASE.activationId,
    programId: dest.programId || DEST_BASE.programId,
    exerciseId: dest.exerciseId || DEST_BASE.exerciseId,
    setupId: dest.setupId ?? DEST_BASE.setupId,
    equipmentProfileId: dest.equipmentProfileId ?? DEST_BASE.equipmentProfileId,
    targetSignature: dest.targetSignature || DEST_BASE.targetSignature,
    conventionKey: dest.conventionKey || DEST_BASE.conventionKey,
    daySlot: dest.daySlot || 'mon',
    status: 'finished',
    complete: true,
    sets: builtSets,
    ...overrides,
    ...top,
  };
}

export function destSets(overridesArray = [{}, {}, {}, {}]) {
  return overridesArray.map((overrides, index) => makeSet({
    setId: `pxs_${index + 1}`, order: index, ...overrides,
  }));
}

export function evaluateInput({
  sets = destSets(),
  history = [makeOccurrence()],
  policy = { preset: 'double' },
  context = {},
  equipment = EQUIPMENT,
  destOverrides = {},
  destinationDate = '2026-12-20',
  sessionOccurrenceId = 'ses_next',
  unit = 'kg',
} = {}) {
  return {
    sessionOccurrenceId,
    destinationDate,
    destination: {
      ...DEST_BASE,
      activationId: 'act_1', programId: 'prog_1',
      sets,
      policy,
      ...destOverrides,
    },
    history,
    context,
    equipment: { unit, ...equipment },
  };
}
