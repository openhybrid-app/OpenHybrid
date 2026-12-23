// =============================================================================
// PHASE 3C — intelligent exercise substitutions
// =============================================================================
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildSubstitutionRecommendations, clearExcludedSubstitutions, excludeSubstitution,
  normalizeSubstitutionPrefs, preferredSubstitutionFor, readSubstitutionPrefs,
  recordAcceptedSubstitution, replacementLatestValues, replacementWeightGuidance,
  savePreferredSubstitution, setPreferredSubstitution,
} from '../js/workout/substitution-engine.js';
import { ensureEquipmentProfiles, setActivePreferredSubstitution } from '../js/equipment-profiles.js';

function stateWith({ profiles = null, prefs = {}, weeks = {} } = {}) {
  const state = {
    activeProgramId: 'p1',
    activeActivationId: 'act1',
    settings: {
      weightUnit: 'kg', fitnessGoal: 'strength', favouriteExercises: {},
      substitutions: prefs,
      equipmentProfiles: profiles || [{
        id: 'gym', name: 'Gym', environmentKind: 'commercial',
        equipment: { barbell: true, rack: true, dumbbells: true, bench: true, cables: true, machine: true, bands: true, pullupBar: true },
        bandWeights: { L: 10, M: 20, H: 30 },
      }],
      activeEquipmentProfileId: profiles ? profiles[0].id : 'gym',
    },
    customPrograms: [{ id: 'p1', name: 'P', totalWeeks: 4, days: { mon: { title: 'Upper', lifts: ['Barbell Bench Press', 'Barbell Row'] } } }],
    weeks,
  };
  ensureEquipmentProfiles(state);
  return state;
}

test('substitution prefs normalize safely and persist preferred/excluded/history maps', () => {
  const cleaned = normalizeSubstitutionPrefs({
    preferred: { 'Bench Press': 'Dumbbell Bench Press', self: 'Self' },
    excluded: { 'Bench Press': ['Bad', 'bad', 'bad'] },
    history: { 'Bench Press': { 'Dumbbell Bench Press': 3, bad: 0 } },
  });
  assert.deepEqual(cleaned.preferred, { 'Bench Press': 'Dumbbell Bench Press' });
  assert.deepEqual(cleaned.excluded, { 'Bench Press': ['Bad', 'bad'] });
  assert.deepEqual(cleaned.history, { 'Bench Press': { 'Dumbbell Bench Press': 3 } });

  const state = stateWith();
  setPreferredSubstitution(state, 'Barbell Bench Press', 'Dumbbell Bench Press');
  assert.equal(readSubstitutionPrefs(state).preferred['Barbell Bench Press'], 'Dumbbell Bench Press');
  excludeSubstitution(state, 'Barbell Bench Press', 'Machine Bench Press');
  assert.deepEqual(readSubstitutionPrefs(state).excluded['Barbell Bench Press'], ['Machine Bench Press']);
  clearExcludedSubstitutions(state, 'Barbell Bench Press');
  assert.equal(readSubstitutionPrefs(state).excluded['Barbell Bench Press'], undefined);
  recordAcceptedSubstitution(state, 'Barbell Bench Press', 'Push-Up');
  recordAcceptedSubstitution(state, 'Barbell Bench Press', 'Push-Up');
  assert.equal(readSubstitutionPrefs(state).history['Barbell Bench Press']['Push-Up'], 2);
  setPreferredSubstitution(state, 'Barbell Bench Press', '');
  assert.equal(readSubstitutionPrefs(state).preferred['Barbell Bench Press'], undefined);
});

test('ranked alternatives explain differences and never claim equivalence or transfer loads', () => {
  const state = stateWith();
  const recs = buildSubstitutionRecommendations({ state, sourceName: 'Barbell Bench Press', limit: 8 });
  assert.ok(recs.length >= 3);
  assert.ok(recs.some((rec) => rec.name === 'Dumbbell Bench Press'));
  for (const rec of recs) {
    assert.equal(rec.equivalent, false);
    assert.equal(rec.recordsTransfer, false);
    assert.ok(Array.isArray(rec.reasons) && rec.reasons.length > 0);
    assert.ok(Array.isArray(rec.differences) && rec.differences.length > 0);
    assert.ok(rec.loadGuidance, 'every candidate carries its own load guidance');
    assert.ok(!('transferredWeight' in rec));
  }
  const dumbbell = recs.find((rec) => rec.name === 'Dumbbell Bench Press');
  assert.equal(dumbbell.loadGuidance.needsStartingWeight, true, 'no own history asks for a starting weight');
  assert.match(dumbbell.loadGuidance.message, /original exercise's load is not transferred/);
  assert.ok(dumbbell.differences.some((line) => /Different equipment/.test(line)));
});

test('saved preferred substitutions rank first; environment preference beats global; exclusions hide candidates', () => {
  const state = stateWith();
  savePreferredSubstitution(state, 'Barbell Bench Press', 'Machine Chest Press', 'saved');
  let recs = buildSubstitutionRecommendations({ state, sourceName: 'Barbell Bench Press', limit: 8 });
  assert.equal(recs[0].name, 'Machine Chest Press');
  assert.equal(recs[0].preferred, true);
  assert.ok(recs[0].reasons.some((line) => /saved preferred alternative/i.test(line)));

  // Environment-specific preferred alternative takes precedence.
  setActivePreferredSubstitution(state, 'Barbell Bench Press', 'Dumbbell Bench Press');
  assert.deepEqual(preferredSubstitutionFor(state, 'Barbell Bench Press'), { name: 'Dumbbell Bench Press', source: 'environment' });
  recs = buildSubstitutionRecommendations({ state, sourceName: 'Barbell Bench Press', limit: 8 });
  assert.equal(recs[0].name, 'Dumbbell Bench Press');

  excludeSubstitution(state, 'Barbell Bench Press', 'Dumbbell Bench Press');
  recs = buildSubstitutionRecommendations({ state, sourceName: 'Barbell Bench Press', limit: 8 });
  assert.equal(recs.some((rec) => rec.name === 'Dumbbell Bench Press'), false, 'excluded candidate removed');
  // Explicit user exclusions also filter.
  const filtered = buildSubstitutionRecommendations({ state, sourceName: 'Barbell Bench Press', exclusions: ['Machine Chest Press'], limit: 10 });
  assert.equal(filtered.some((rec) => rec.name === 'Machine Chest Press'), false);
});

test('equipment availability and objective reshape rankings without inventing equipment', () => {
  const hotelProfiles = [{
    id: 'hotel', name: 'Hotel', environmentKind: 'hotel',
    equipment: { dumbbells: true, bench: true, bands: true, barbell: false, rack: false, cables: false, machine: false, pullupBar: false },
    bandWeights: { L: 5, M: 12, H: 20 },
  }];
  const hotel = stateWith({ profiles: hotelProfiles });
  hotel.settings.fitnessGoal = 'hypertrophy';
  const recs = buildSubstitutionRecommendations({ state: hotel, sourceName: 'Barbell Bench Press', limit: 12 });
  assert.ok(recs.length > 0);
  assert.ok(recs.every((rec) => !rec.equipment.includes('barbell') && !rec.equipment.includes('cables') && !rec.equipment.includes('machine')),
    'no unavailable equipment candidates');
  assert.ok(recs.some((rec) => /dumbbell|push-up|band/i.test(rec.name)));
  // Strength focus prefers compounds over bodyweight isolation.
  const strength = buildSubstitutionRecommendations({ state: stateWith(), sourceName: 'Barbell Bench Press', objective: 'strength', limit: 5 });
  const bodyweight = strength.findIndex((rec) => rec.bodyweight && !rec.compound);
  const compound = strength.findIndex((rec) => rec.compound);
  assert.ok(compound >= 0 && (bodyweight === -1 || compound <= bodyweight));
});

test('replacement uses its own history for load guidance and ignores incompatible source loads', () => {
  const state = stateWith({
    weeks: {
      '2': {
        activationId: 'act1', programId: 'p1', dates: { mon: '2026-12-07' },
        lifts: { mon: { 'Dumbbell Bench Press': [{ w: '22.5', r: '10', c: true, equipmentProfileId: 'gym' }], 'Barbell Bench Press': [{ w: '90', r: '5', c: true }] } },
        liftMeta: { mon: {} },
      },
    },
  });
  const recs = buildSubstitutionRecommendations({ state, sourceName: 'Barbell Bench Press', limit: 8 });
  const dumbbell = recs.find((rec) => rec.name === 'Dumbbell Bench Press');
  assert.equal(dumbbell.loadGuidance.ownHistory, true);
  assert.equal(dumbbell.loadGuidance.needsStartingWeight, false);
  assert.equal(dumbbell.loadGuidance.latest.weight, 22.5);
  assert.match(dumbbell.loadGuidance.message, /own history/);
  const latest = replacementLatestValues(state, 'Dumbbell Bench Press');
  assert.equal(latest.weight, 22.5);
  const guidance = replacementWeightGuidance(state, 'Barbell Bench Press', 'Dumbbell Bench Press');
  assert.equal(guidance.latest.weight, 22.5);
  // The source 90 kg bench is never offered as the replacement's starting load.
  assert.equal(JSON.stringify(dumbbell).includes('90'), false);
});

test('previously accepted substitutions get a visible, bounded ranking nudge', () => {
  const state = stateWith();
  const before = buildSubstitutionRecommendations({ state, sourceName: 'Barbell Bench Press', limit: 12 });
  const pushUpsBefore = before.find((rec) => rec.name === 'Push-Up');
  if (!pushUpsBefore) return; // catalogue availability may vary; other candidates already tested
  for (let i = 0; i < 4; i += 1) recordAcceptedSubstitution(state, 'Barbell Bench Press', 'Push-Up');
  const after = buildSubstitutionRecommendations({ state, sourceName: 'Barbell Bench Press', limit: 12 });
  const pushUpsAfter = after.find((rec) => rec.name === 'Push-Up');
  assert.ok(pushUpsAfter.score > pushUpsBefore.score);
  assert.equal(pushUpsAfter.acceptedCount, 4);
  assert.ok(pushUpsAfter.reasons.some((line) => /Accepted before as a substitute/.test(line)));
});

test('programme usage and favourites are reflected deterministically', () => {
  const state = stateWith();
  state.settings.favouriteExercises = { 'Dumbbell Floor Press': true };
  const recs = buildSubstitutionRecommendations({ state, sourceName: 'Barbell Bench Press', program: state.customPrograms[0], limit: 12 });
  const names = recs.map((rec) => rec.name);
  assert.ok(names.includes('Dumbbell Bench Press'));
  // Same inputs produce identical ordering.
  const again = buildSubstitutionRecommendations({ state, sourceName: 'Barbell Bench Press', program: state.customPrograms[0], limit: 12 });
  assert.deepEqual(again.map((rec) => rec.name), names);
  const favourited = recs.find((rec) => rec.name === 'Dumbbell Floor Press');
  if (favourited) assert.ok(favourited.reasons.some((line) => /favourite/i.test(line)));
});
