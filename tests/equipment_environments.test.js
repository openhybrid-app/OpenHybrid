// =============================================================================
// PHASE 3B — multiple gyms & training environments
// =============================================================================
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  ENVIRONMENT_KINDS, addEquipmentProfile, ensureEquipmentProfiles, getActiveEquipmentProfile,
  getActiveExerciseEnvironment, getActivePreferredSubstitution, getActiveResistanceIncrementKg,
  getEquipmentProfileById, normalizeEnvironmentKind, normalizePreferredSubstitutions,
  normalizeProfileExerciseSetups, setActiveEnvironmentDetails, setActiveExerciseEnvironment,
  setActivePreferredSubstitution, setActivePlateSetup, switchEquipmentProfile,
} from '../js/equipment-profiles.js';
import {
  endSessionEquipmentTemporary, filterHistoryForEnvironment, sameEquipmentEnvironment,
  sessionEquipmentIsTemporary, sessionEquipmentProfileId, stampSetEquipmentProfile,
  switchSessionEquipmentProfile,
} from '../js/equipment/environments.js';
import { stampCompletedSet } from '../js/exercises/load-model.js';
import { calculateSet } from '../js/workout/set-calculator.js';
import { exercisePerformanceHistory } from '../js/workout/exercise-history.js';

function baseState() {
  const state = {
    settings: {
      weightUnit: 'kg', progressionIncrement: 2.5, activeEquipmentProfileId: 'eqp_default',
      equipmentProfiles: [{
        id: 'eqp_default', name: 'Commercial gym', environmentKind: 'commercial',
        equipment: { barbell: true, rack: true, dumbbells: true, bench: true, cables: true, pullupBar: true },
        bandWeights: { L: 10, M: 20, H: 30 },
        plateSetup: { kg: { bar: 20, plates: [25, 20, 10, 5, 2.5], counts: {} }, lb: { bar: 45, plates: [45, 25, 10], counts: {} } },
        dumbbells: { kg: [10, 15, 20, 25], lb: [] },
        machineStacks: {},
        notes: 'Rack by the window', resistanceIncrementKg: 2.5,
        exerciseSetups: { 'Cable Row': { machineName: 'Tower B', setupNotes: 'Pad 4', benchSetting: '', seatSetting: 'Seat 3', incrementKg: 2.5 } },
        preferredSubstitutions: { 'Cable Row': 'One-Arm Dumbbell Row' },
      }, {
        id: 'eqp_home', name: 'Home', environmentKind: 'home',
        equipment: { barbell: false, rack: false, dumbbells: true, bench: true, cables: false, pullupBar: false },
        bandWeights: { L: 5, M: 15, H: 25 },
        plateSetup: { kg: { bar: 20, plates: [20, 10, 5], counts: {} }, lb: { bar: 45, plates: [45, 25, 10], counts: {} } },
        dumbbells: { kg: [4, 6, 8, 10, 12, 16, 20], lb: [] },
        machineStacks: {},
      }],
    },
    weeks: {
      '1': { activationId: 'a', programId: 'p', dates: { mon: '2026-12-01' }, lifts: {}, liftMeta: {}, sessionStatus: {} },
    },
  };
  ensureEquipmentProfiles(state);
  return state;
}

test('environment profiles normalize environment kind, setup notes and bounded maps', () => {
  assert.deepEqual(ENVIRONMENT_KINDS, ['home', 'commercial', 'hotel', 'minimal', 'custom']);
  assert.equal(normalizeEnvironmentKind('Hotel'), 'hotel');
  assert.equal(normalizeEnvironmentKind('spaceship'), 'custom');
  const setups = normalizeProfileExerciseSetups({
    'Leg Press': { machineName: ' A'.repeat(100), setupNotes: 'Note\u0000here', benchSetting: '4', seatSetting: '2', incrementKg: 999 },
    'empty': { machineName: '', setupNotes: '' },
  });
  assert.equal(Object.keys(setups).length, 1);
  assert.ok(setups['Leg Press'].machineName.length <= 120);
  assert.ok(!setups['Leg Press'].setupNotes.includes('\u0000'));
  assert.equal(setups['Leg Press'].incrementKg, null, 'out-of-range increment rejected');
  const prefs = normalizePreferredSubstitutions({ 'Bench Press': 'Dumbbell Bench Press', same: 'SAME', bad: '' });
  assert.deepEqual(prefs, { 'Bench Press': 'Dumbbell Bench Press' });
});

test('profile environment mutators persist kind, notes, increment, machine setup and preferred alternative', () => {
  const state = baseState();
  const profile = getActiveEquipmentProfile(state);
  assert.equal(profile.environmentKind, 'commercial');
  assert.equal(profile.notes, 'Rack by the window');
  assert.equal(getActiveResistanceIncrementKg(state), 2.5);
  setActiveEnvironmentDetails(state, { environmentKind: 'hotel', notes: 'Small dumbbell rack', resistanceIncrementKg: 5 });
  assert.equal(getActiveEquipmentProfile(state).environmentKind, 'hotel');
  assert.equal(getActiveEquipmentProfile(state).notes, 'Small dumbbell rack');
  assert.equal(getActiveResistanceIncrementKg(state), 5);

  setActiveExerciseEnvironment(state, 'Dumbbell Bench Press', {
    machineName: 'Flat bench 2', benchSetting: 'Flat', setupNotes: 'Use 30 kg pair max', incrementKg: 4,
  });
  assert.deepEqual(getActiveExerciseEnvironment(state, 'Dumbbell Bench Press'), {
    machineName: 'Flat bench 2', setupNotes: 'Use 30 kg pair max', benchSetting: 'Flat', seatSetting: '', incrementKg: 4,
  });
  setActiveExerciseEnvironment(state, 'Dumbbell Bench Press', { machineName: '', benchSetting: '', setupNotes: '', incrementKg: null });
  assert.equal(getActiveEquipmentProfile(state).exerciseSetups['Dumbbell Bench Press'], undefined, 'empty setup record removed');

  setActivePreferredSubstitution(state, 'Cable Row', 'Dumbbell Row');
  assert.equal(getActivePreferredSubstitution(state, 'Cable Row'), 'Dumbbell Row');
  setActivePreferredSubstitution(state, 'Cable Row', 'Cable Row');
  assert.equal(getActivePreferredSubstitution(state, 'Cable Row'), '', 'self preference clears instead of looping');

  addEquipmentProfile(state, 'Hotel copy');
  const added = getActiveEquipmentProfile(state);
  assert.equal(added.name, 'Hotel copy');
  assert.equal(added.environmentKind, 'custom', 'new location starts with its own identity');
  assert.deepEqual(added.exerciseSetups, {}, 'machine notes never carry to another gym');
  assert.equal(added.resistanceIncrementKg, 5);
});

test('temporary session switch restores the default and stamps completed work with the used gym', () => {
  const state = baseState();
  const week = state.weeks['1'];
  // The gym stays active globally while a temp switch applies to this session.
  const homeSwitch = switchSessionEquipmentProfile(state, 'eqp_home', { weekKey: '1', day: 'mon', temporary: true });
  assert.equal(homeSwitch.ok, true);
  assert.equal(homeSwitch.temporary, true);
  assert.equal(getActiveEquipmentProfile(state).id, 'eqp_home', 'engine reads the session gym while it is temporary');
  assert.equal(sessionEquipmentProfileId(state, '1', 'mon'), 'eqp_home');
  assert.equal(sessionEquipmentIsTemporary(state, '1', 'mon'), true);

  // Complete a set in the home environment.
  const homeSet = stampSetEquipmentProfile(stampCompletedSet({ w: '20', r: '10', c: true }, 'Dumbbell Bench Press', state), state, { weekKey: '1', day: 'mon' });
  assert.equal(homeSet.equipmentProfileId, 'eqp_home');

  // Switch mid-session to the commercial gym; the earlier set keeps the home stamp.
  switchSessionEquipmentProfile(state, 'eqp_default', { weekKey: '1', day: 'mon', temporary: true });
  const gymSet = stampSetEquipmentProfile(stampCompletedSet({ w: '60', r: '8', c: true }, 'Barbell Bench Press', state), state, { weekKey: '1', day: 'mon' });
  assert.equal(gymSet.equipmentProfileId, 'eqp_default');
  assert.equal(homeSet.equipmentProfileId, 'eqp_home');

  endSessionEquipmentTemporary(state, '1', 'mon');
  assert.equal(getActiveEquipmentProfile(state).id, 'eqp_default', 'temporary switch restored after finishing');
  assert.equal(sessionEquipmentIsTemporary(state, '1', 'mon'), false);
  assert.equal(week.equipmentByDay.mon, 'eqp_default', 'used gym stays recorded for the session');
  assert.equal(homeSet.equipmentProfileId, 'eqp_home', 'completed set history is immutable');
  assert.equal(homeSet.calcVersion, 2);
  assert.equal(calculateSet(homeSet).volumeKg, 400);
});

test('persistent switch updates the default profile and clears a temporary marker', () => {
  const state = baseState();
  switchSessionEquipmentProfile(state, 'eqp_home', { weekKey: '1', day: 'mon', temporary: true });
  assert.equal(sessionEquipmentIsTemporary(state, '1', 'mon'), true);
  const result = switchSessionEquipmentProfile(state, 'eqp_default', { weekKey: '1', day: 'mon', temporary: false });
  assert.equal(result.temporary, false);
  assert.equal(getActiveEquipmentProfile(state).id, 'eqp_default');
  assert.equal(sessionEquipmentIsTemporary(state, '1', 'mon'), false);
  assert.equal(state.weeks['1'].equipmentByDay.mon, 'eqp_default');
});

test('different equipment stamps are not directly comparable; legacy unstamped stays compatible', () => {
  const state = baseState();
  const done = (profileId, w) => ({ ...stampCompletedSet({ w: String(w), r: '8', c: true }, 'Dumbbell Bench Press', state), ...(profileId ? { equipmentProfileId: profileId } : {}) });
  state.weeks['1'].lifts.mon = { 'Dumbbell Bench Press': [done('eqp_home', 20)] };
  state.weeks['2'] = { activationId: 'a', programId: 'p', dates: { mon: '2026-12-08' }, lifts: { mon: { 'Dumbbell Bench Press': [done('eqp_default', 30)] } }, liftMeta: {} };
  state.weeks['3'] = { activationId: 'a', programId: 'p', dates: { mon: '2026-12-15' }, lifts: { mon: { 'Dumbbell Bench Press': [{ w: '40', r: '8', c: true }] } }, liftMeta: {} };

  assert.equal(sameEquipmentEnvironment({ equipmentProfileId: 'eqp_home' }, { equipmentProfileId: 'eqp_default' }), false);
  assert.equal(sameEquipmentEnvironment({ equipmentProfileId: 'eqp_home' }, { equipmentProfileId: 'eqp_home' }), true);
  assert.equal(sameEquipmentEnvironment({}, { equipmentProfileId: 'eqp_home' }), true, 'legacy unstamped history remains compatible');

  const gymRows = exercisePerformanceHistory(state, 'Dumbbell Bench Press', { equipmentProfileId: 'eqp_default' });
  assert.equal(gymRows.length, 2, 'matching-gym stamps plus legacy unstamped rows remain');
  assert.ok(gymRows.some((row) => row.equipmentProfileId === 'eqp_default'));
  assert.ok(gymRows.some((row) => row.equipmentProfileId == null), 'legacy row is visible');
  assert.equal(gymRows.find((row) => row.equipmentProfileId === 'eqp_default').weight, 30, 'gym history keeps its own weights');

  const homeRows = exercisePerformanceHistory(state, 'Dumbbell Bench Press', { equipmentProfileId: 'eqp_home' });
  assert.deepEqual(homeRows.map((row) => row.equipmentProfileId), [null, 'eqp_home'], 'legacy + matching home only');
  assert.equal(homeRows.find((row) => row.equipmentProfileId === 'eqp_home').weight, 20, 'home weights are not assumed comparable to gym stacks');

  const filtered = filterHistoryForEnvironment([
    { equipmentProfileId: 'eqp_home' }, { equipmentProfileId: 'eqp_default' }, {},
  ], 'eqp_default');
  assert.equal(filtered.length, 2);
  assert.equal(filtered.some((row) => row.equipmentProfileId === 'eqp_home'), false);
});

test('legacy profiles without new fields normalize safely and resolve active profile', () => {
  const state = {
    settings: { equipmentProfiles: [{ id: 'old', name: 'Old gym', equipment: { dumbbells: true } }], activeEquipmentProfileId: 'old' },
  };
  const profiles = ensureEquipmentProfiles(state);
  assert.equal(profiles[0].environmentKind, 'custom');
  assert.equal(profiles[0].notes, '');
  assert.deepEqual(profiles[0].exerciseSetups, {});
  assert.deepEqual(profiles[0].preferredSubstitutions, {});
  assert.equal(getEquipmentProfileById(state, 'missing'), null);
  switchEquipmentProfile(state, 'old');
  assert.equal(getActiveEquipmentProfile(state).id, 'old');
  setActivePlateSetup(state, 'kg', { bar: 15 });
  assert.equal(state.settings.equipmentProfiles[0].plateSetup.kg.bar, 15);
});
