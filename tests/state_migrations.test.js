// ==========================================
// STATE MIGRATION TESTS (tests/state_migrations.test.js)
// Covers the versioned appState migration runner: legacy-week cleanup,
// version stamping, idempotency, transactional rollback, and safe retry.
// Run with `node --test`.
// ==========================================
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  migrateState,
  CURRENT_SCHEMA_VERSION,
  StateMigrationError,
} from '../js/state/migrations.js';

function fixtureAtVersion(version) {
  const commonWeek = {
    lifts: { mon: { 'Back Squat': [{ w: '100', r: '5', c: true }] } },
    runs: { mon: { dist: '5', time: '25:00', rpe: '6' } },
    dates: { mon: '2026-06-01' },
  };
  if (version === 0) {
    return {
      schemaVersion: 0,
      weeks: {
        corrupt: { lifts: { mon: [{ w: '80', r: '5' }] } },
        '1': commonWeek,
      },
    };
  }
  if (version === 1) {
    return {
      schemaVersion: 1,
      liftNames: { lift_ab12: 'Back Squat' },
      weeks: {
        '1': {
          ...commonWeek,
          lifts: { mon: { lift_ab12: [{ w: '100', r: '5', c: true }] } },
        },
      },
    };
  }
  if (version === 2) return { schemaVersion: 2, weeks: { '1': commonWeek } };
  const activated = {
    schemaVersion: 3,
    activeActivationId: 'act_existing',
    activations: [{ id: 'act_existing' }],
    weeks: { '1': { ...commonWeek, activationId: 'act_existing' } },
  };
  if (version === 3) return activated;
  migrateState(activated);
  return { ...activated, schemaVersion: version };
}

test('legacy (unstamped) state is migrated and stamped to current version', () => {
  const state = {
    weeks: {
      // legacy: a day stores lifts as a bare array → corrupt, should be dropped
      '1': { lifts: { mon: [{ w: '100', r: '5' }] } },
      // valid: day stores a { liftKey: sets[] } map → kept
      '2': { lifts: { mon: { 'Back Squat': [{ w: '100', r: '5', c: true }] } } },
    },
  };
  migrateState(state);
  assert.equal(state.schemaVersion, CURRENT_SCHEMA_VERSION);
  assert.equal(state.weeks['1'], undefined);          // legacy week removed
  assert.ok(state.weeks['2']);                          // valid week preserved
});

test('v7 seeds optional equipment inventory without changing the active kit', () => {
  const state = {
    schemaVersion: 6,
    settings: {
      equipmentProfiles: [{
        id: 'eqp_default', name: 'Gym',
        equipment: { barbell: true, rack: true, dumbbells: true, cables: false, pullupBar: true },
        bandWeights: { L: 10, M: 20, H: 30 },
        plateSetup: {
          kg: { bar: 20, plates: [25, 15] },
          lb: { bar: 45, plates: [45, 25] },
        },
      }],
      activeEquipmentProfileId: 'eqp_default',
    },
  };
  migrateState(state);
  const profile = state.settings.equipmentProfiles[0];
  assert.equal(state.schemaVersion, CURRENT_SCHEMA_VERSION);
  assert.deepEqual(profile.dumbbells, { kg: [], lb: [] });
  assert.deepEqual(profile.machineStacks, {});
  assert.deepEqual(profile.plateSetup.kg.counts, {});
  assert.deepEqual(profile.plateSetup.lb.counts, {});
  // The existing bar/plates are untouched: absent counts mean unlimited.
  assert.equal(profile.plateSetup.kg.bar, 20);
  assert.deepEqual(profile.plateSetup.kg.plates, [25, 15]);
});

test('v8 seeds the optional bodyweight goal and rate corridor', () => {
  const state = { schemaVersion: 7, settings: {} };
  migrateState(state);
  assert.equal(state.schemaVersion, CURRENT_SCHEMA_VERSION);
  assert.equal(state.settings.targetWeight, null);
  assert.equal(state.settings.rateGoal, null);
});

test('v9 seeds the opt-in warm-up ramp setting off', () => {
  const state = { schemaVersion: 8, settings: {} };
  migrateState(state);
  assert.equal(state.schemaVersion, CURRENT_SCHEMA_VERSION);
  assert.equal(state.settings.autoWarmupRamp, false);
});

test('v10 seeds the Midnight palette without changing the theme mode', () => {
  const state = { schemaVersion: 9, settings: { theme: 'light' } };
  migrateState(state);
  assert.equal(state.schemaVersion, CURRENT_SCHEMA_VERSION);
  assert.equal(state.settings.palette, 'midnight');
  assert.equal(state.settings.theme, 'light');
});

test('v11 normalises a mid-week anchor to that week\'s Monday', () => {
  const state = { schemaVersion: 10, weekStartedAt: '2026-11-20', settings: {} };
  migrateState(state);
  assert.equal(state.schemaVersion, CURRENT_SCHEMA_VERSION);
  assert.equal(state.weekStartedAt, '2026-11-16');

  const monday = { schemaVersion: 10, weekStartedAt: '2026-11-16', settings: {} };
  migrateState(monday);
  assert.equal(monday.weekStartedAt, '2026-11-16');
});

test('v12 seeds Home/Progress card preferences without hiding anything', () => {
  const state = { schemaVersion: 11, settings: {}, weekStartedAt: '2026-11-16' };
  migrateState(state);
  assert.equal(state.schemaVersion, CURRENT_SCHEMA_VERSION);
  // `order` is additive and defaulted: the migration seeds the catalogue order
  // without hiding anything, and a band added later is appended by normalizeUi.
  assert.deepEqual(state.settings.ui.home.hidden, []);
  assert.equal(new Set(state.settings.ui.home.order).size, state.settings.ui.home.order.length);
  assert.equal(state.settings.ui.home.order.length, 11);
  assert.deepEqual(state.settings.ui.progress.hidden, []);
  assert.equal(new Set(state.settings.ui.progress.order).size, state.settings.ui.progress.order.length);
});

test('v17 seeds optional profile fields without inventing values', () => {
  const state = { schemaVersion: 16, settings: { name: 'Alex' }, weekStartedAt: '2026-11-16' };
  migrateState(state);
  assert.equal(state.schemaVersion, CURRENT_SCHEMA_VERSION);
  assert.equal(state.settings.heightCm, null);
  assert.equal(state.settings.birthDate, null);
  assert.equal(state.settings.sex, null);
  assert.equal(state.settings.trainingStartDate, null);
  assert.equal(state.settings.name, 'Alex');
});

test('v18→v19 keeps canonical sex and turns missing/legacy/invalid values into unresolved null', () => {
  for (const [input, expected] of [
    ['male', 'male'],
    ['female', 'female'],
    [' Male ', 'male'],
    ['other', null],
    ['prefer_not_to_say', null],
    ['', null],
    [null, null],
    [undefined, null],
    ['M', null],
    [42, null],
  ]) {
    const settings = { name: 'Legacy Athlete', onboardingComplete: true };
    if (input !== undefined) settings.sex = input;
    const state = { schemaVersion: 18, settings, weeks: { '1': { lifts: {} } }, bodyWeightLog: [{ date: '2026-11-16', weight: 80 }] };
    const history = JSON.stringify(state.weeks);
    migrateState(state);
    assert.equal(state.schemaVersion, CURRENT_SCHEMA_VERSION);
    assert.equal(state.settings.sex, expected, `input ${JSON.stringify(input)}`);
    assert.equal(state.settings.name, 'Legacy Athlete');
    assert.equal(state.settings.onboardingComplete, true);
    assert.equal(JSON.stringify(state.weeks), history, 'training history is untouched');
    assert.deepEqual(state.bodyWeightLog, [{ date: '2026-11-16', weight: 80 }], 'metrics are untouched');

    // Re-running is idempotent.
    const once = JSON.stringify(state);
    migrateState(state);
    assert.equal(JSON.stringify(state), once);
  }
});

test('v13 seeds an empty measurement log and a unit from the weight choice', () => {
  const pounds = { schemaVersion: 12, settings: { weightUnit: 'lbs' }, weekStartedAt: '2026-11-16' };
  migrateState(pounds);
  assert.equal(pounds.schemaVersion, CURRENT_SCHEMA_VERSION);
  assert.deepEqual(pounds.bodyMeasurements, []);
  assert.equal(pounds.settings.measurementUnit, 'in');

  const kilos = { schemaVersion: 12, settings: { weightUnit: 'kg' }, weekStartedAt: '2026-11-16' };
  migrateState(kilos);
  assert.equal(kilos.settings.measurementUnit, 'cm');

  // A chosen unit and existing records survive a re-run untouched.
  const chosen = {
    schemaVersion: 12,
    settings: { weightUnit: 'kg', measurementUnit: 'in' },
    bodyMeasurements: [{ date: '2026-11-01', waist: 84 }],
  };
  migrateState(chosen);
  assert.equal(chosen.settings.measurementUnit, 'in');
  assert.deepEqual(chosen.bodyMeasurements, [{ date: '2026-11-01', waist: 84 }]);
});

test('v13→v14 seeds the routine library and folder arrays without touching programs', () => {
  const state = {
    schemaVersion: 13,
    settings: {},
    routines: { corrupt: true },
    libraryFolders: 'corrupt',
    customPrograms: [{ id: 'prog_user', name: 'Custom', days: {}, totalWeeks: 1 }],
  };
  const programsBefore = JSON.stringify(state.customPrograms);
  migrateState(state);
  assert.equal(state.schemaVersion, CURRENT_SCHEMA_VERSION);
  assert.deepEqual(state.routines, [], 'a non-array routine library is repaired, not trusted');
  assert.deepEqual(state.libraryFolders, []);
  assert.equal(JSON.stringify(state.customPrograms), programsBefore, 'programs are untouched');
});

test('v14→v15 seeds hybrid training on and leaves every module choice untouched', () => {
  const legacy = {
    schemaVersion: 14,
    settings: { modules: { running: false, health: true } },
    weekStartedAt: '2026-11-16',
  };
  migrateState(legacy);
  assert.equal(legacy.schemaVersion, CURRENT_SCHEMA_VERSION);
  assert.equal(legacy.settings.hybridTraining, true);
  assert.deepEqual(legacy.settings.modules, { running: false, health: true });

  // An athlete who already turned it off keeps that choice.
  const chosen = { schemaVersion: 14, settings: { hybridTraining: false }, weekStartedAt: '2026-11-16' };
  migrateState(chosen);
  assert.equal(chosen.settings.hybridTraining, false);
});

test('migrateState is idempotent — already-current state is untouched', () => {
  const state = {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    weeks: { '1': { lifts: { mon: [{ w: '100' }] } } }, // would be "legacy" but version says current
  };
  migrateState(state);
  assert.equal(state.schemaVersion, CURRENT_SCHEMA_VERSION);
  assert.ok(state.weeks['1'], 'no migration runs when already at current version');
});

test('migrateState stamps an empty/new state without error', () => {
  const state = {};
  migrateState(state);
  assert.equal(state.schemaVersion, CURRENT_SCHEMA_VERSION);
});

test('v5 canonicalises retired resistance-band settings without changing history', () => {
  const state = fixtureAtVersion(4);
  state.settings = {
    name: 'Alex',
    bandWeights: { L: 5, M: 15, H: 25 },
  };
  const history = JSON.stringify(state.weeks);

  migrateState(state);

  assert.deepEqual(state.settings.bandWeights, { L: 10, M: 20, H: 30 });
  assert.equal(state.settings.name, 'Alex');
  assert.equal(JSON.stringify(state.weeks), history);
});

test('migrateState tolerates non-object input', () => {
  assert.equal(migrateState(null), null);
  assert.equal(migrateState(undefined), undefined);
});

test('every migration step rolls back partial mutations and remains retryable', () => {
  for (let version = 0; version < CURRENT_SCHEMA_VERSION; version++) {
    const state = fixtureAtVersion(version);
    const originalBytes = JSON.stringify(state);

    assert.throws(
      () => migrateState(state, {
        afterStep: ({ fromVersion, state: candidate }) => {
          assert.equal(fromVersion, version);
          candidate.faultInjected = true;
          throw new Error(`fault at v${version}`);
        },
      }),
      (error) => error instanceof StateMigrationError &&
        error.fromVersion === version && error.toVersion === version + 1,
    );

    assert.equal(JSON.stringify(state), originalBytes, `v${version} input must remain byte-for-byte recoverable`);
    assert.equal(state.schemaVersion, version, `v${version} must not be stamped after failure`);

    assert.doesNotThrow(() => migrateState(state), `v${version} should succeed on retry`);
    assert.equal(state.schemaVersion, CURRENT_SCHEMA_VERSION);
  }
});

test('validation failure cannot commit a completed step or current version', () => {
  const state = fixtureAtVersion(3);
  const originalBytes = JSON.stringify(state);

  assert.throws(() => migrateState(state, {
    afterStep: ({ state: candidate }) => {
      candidate.weeks['1'].runSessions.mon = {};
    },
  }), StateMigrationError);

  assert.equal(JSON.stringify(state), originalBytes);
  assert.equal(state.schemaVersion, 3);
});

test('legacy fixture corpus reaches current schema and is idempotent', () => {
  for (let version = 0; version < CURRENT_SCHEMA_VERSION; version++) {
    const state = fixtureAtVersion(version);
    migrateState(state);
    assert.equal(state.schemaVersion, CURRENT_SCHEMA_VERSION, `fixture v${version}`);
    const migratedBytes = JSON.stringify(state);
    migrateState(state);
    assert.equal(JSON.stringify(state), migratedBytes, `fixture v${version} must be idempotent`);
  }
});

test('future schema is never downgraded or overwritten', () => {
  const state = { schemaVersion: CURRENT_SCHEMA_VERSION + 1, futureField: { keep: true } };
  const originalBytes = JSON.stringify(state);
  assert.throws(() => migrateState(state), StateMigrationError);
  assert.equal(JSON.stringify(state), originalBytes);
});

test('current-schema migration validates Home previewDensity and keeps legacy records absent', () => {
  const valid = {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    settings: { ui: { home: { hidden: ['bodyweight'], previewDensity: 'compact' }, progress: { hidden: [], order: [] } } },
  };
  migrateState(valid);
  assert.equal(valid.settings.ui.home.previewDensity, 'compact');
  assert.deepEqual(valid.settings.ui.home.hidden, ['bodyweight']);

  const invalid = {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    settings: { ui: { home: { hidden: [], previewDensity: 'extra-large', sibling: true }, progress: { hidden: [], order: ['bodyweight'], sibling: true } } },
  };
  migrateState(invalid);
  assert.deepEqual(invalid.settings.ui, { home: { hidden: [], sibling: true }, progress: { hidden: [], order: ['bodyweight'], sibling: true } });

  const legacy = { schemaVersion: CURRENT_SCHEMA_VERSION, settings: { ui: { home: { hidden: [] }, progress: { hidden: [], order: [] } } } };
  migrateState(legacy);
  assert.equal('previewDensity' in legacy.settings.ui.home, false);
});
