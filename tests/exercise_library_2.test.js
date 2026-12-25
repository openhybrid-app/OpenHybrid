// =============================================================================
// EXERCISE LIBRARY 2.0 — catalogue quality, search/filter, anatomy, technique,
// explainable alternatives, equipment availability and custom exercise safety.
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  CORE_EXERCISES, EQUIPMENT, EXERCISES, MOVEMENT_PATTERNS,
  filterExercises, normaliseExerciseName, resolveExercise, searchExercises,
} from '../js/exercises/catalog.js';
import {
  buildLibraryModel, customExerciseNames, recentlyPerformedExercises,
} from '../js/exercises/library-model.js';
import {
  ANATOMY_BROWSER_REGIONS, countExercisesByMuscle, exerciseAnatomySummary,
  exerciseMuscleBreakdown,
} from '../js/exercises/anatomy-model.js';
import { anatomyFigureHTML } from '../js/exercises/anatomy-visual.js';
import {
  getExerciseTechnique, techniqueCoverageReport,
} from '../js/exercises/technique.js';
import { getAlternativeSuggestions, getSubstitutions } from '../js/workout/substitutions.js';
import {
  getActiveEquipmentProfile, readAvailableEquipment, ensureEquipmentProfiles,
  setActiveEquipmentKey, EQUIPMENT_KEYS,
} from '../js/equipment-profiles.js';
import {
  isCustomExerciseArchived, normalizeCustomProfile, readCustomExerciseProfile,
  renameCustomExercise, setCustomExerciseArchived, updateCustomExerciseProfile,
} from '../js/exercises/custom-exercises.js';
import { similarCustomExerciseNames, planCustomExercise } from '../js/exercises/custom.js';
import { exercisePerformanceHistory } from '../js/workout/exercise-history.js';
import { libraryScreenHTML, emptyLibraryFilters, filterSheetBodyHTML } from '../js/exercises/view-library.js';
import { libraryDetailHTML } from '../js/exercises/view-library-detail.js';
import { buildLibraryDetailModel } from '../js/exercises/library-detail-model.js';
import { validateImport } from '../js/state/import-validate.js';

const set = (w, r, extra = {}) => ({ w: String(w), r: String(r), c: true, ...extra });

test('common abbreviations and plural spellings rank the expected exercise first', () => {
  assert.equal(searchExercises('RDL', 5)[0].name, 'Romanian Deadlift');
  assert.equal(searchExercises('BSS', 5)[0].name, 'Bulgarian Split Squat');
  assert.equal(searchExercises('OHP', 5)[0].name, 'Barbell Overhead Press');
  assert.equal(searchExercises('DB bench', 5)[0].name, 'Dumbbell Bench Press');
  assert.equal(searchExercises('Chinups', 5)[0].name, 'Chin-Up');
  assert.equal(searchExercises('pushdown', 5)[0].name, 'Cable Triceps Pushdown');
  assert.ok(searchExercises('pushdown', 10).some((item) => /Band Triceps Pushdown/.test(item.name)));
  // Short abbreviations match word starts, never random substrings.
  assert.ok(searchExercises('RDL', 10).every((item) => /rdl/i.test(item.name) || /romanian deadlift/i.test(item.name)));
});

test('promoted imported entries keep canonical ids and old display names as aliases', () => {
  const smith = resolveExercise('Smith Bench Press');
  assert.equal(smith.id, 'og_0748');
  assert.equal(smith.name, 'Smith Machine Bench Press');
  assert.ok(smith.equipment.includes('smith'));
  assert.ok(smith.instructions.length >= 2);
  assert.equal(resolveExercise('Lever Chest Press V. 2').name, 'Machine Chest Press');
  assert.equal(resolveExercise('Assisted Standing Triceps Dip').name, 'Assisted Dip');
  assert.equal(resolveExercise('Assisted Pull-Up').id, 'og_0017');
  assert.equal(resolveExercise('Weighted Pull-Up').id, 'og_0841');
  assert.equal(resolveExercise('Barbell High Bar Squat').id, 'og_1436');
  assert.equal(resolveExercise('High-Bar Back Squat').id, 'og_1436');
  assert.equal(resolveExercise('Low-Bar Back Squat').id, 'og_1435');
  assert.equal(resolveExercise('TRX Row').name, 'Suspension Row');
  assert.equal(resolveExercise('Hack Squat').id, 'og_0743');
  // Wrist/forearm and grip classifications are corrected.
  assert.equal(resolveExercise('Reverse Wrist Curl').movement, 'grip');
  assert.deepEqual({ ...resolveExercise('Reverse Wrist Curl').muscles }, { forearms: 1 });
  assert.equal(resolveExercise('Plate Pinch').movement, 'grip');
  assert.ok(resolveExercise('Plate Pinch').equipment.includes('plates'));
  // Cable pull-through is a hip hinge, not a squat.
  assert.equal(resolveExercise('Cable Pull-Through').movement, 'hinge');
  assert.equal(resolveExercise('Suspension Row').bodyweight, true);
});

test('reviewed catalogue expands key equipment and variant families without duplicate identity', () => {
  for (const name of [
    'Seated Barbell Shoulder Press', 'Weighted Push-Up', 'Weighted Dip', 'Wall Sit',
    'Preacher Curl', 'Cable Overhead Triceps Extension', 'Smith Machine Bench Press',
    'Smith Machine Squat', 'Machine Chest Press', 'Machine Shoulder Press',
    'Machine Seated Row', 'Assisted Pull-Up', 'Weighted Pull-Up', 'Assisted Dip',
    'Weighted Dip', 'High-Bar Back Squat', 'Low-Bar Back Squat', 'Incline Push-Up',
    'Cable Lateral Raise', 'Suspension Row', 'Suspension Chest Press', 'Hack Squat',
    'Cable Pallof Press', 'Wrist Curl', 'Reverse Wrist Curl', 'Plate Pinch',
    'Cable Pull-Through', 'Preacher Curl',
  ]) {
    const item = resolveExercise(name);
    assert.ok(item, `${name} resolves`);
    assert.ok(item.instructions.length >= 2, `${name} has reviewed steps`);
    assert.ok(item.safetyNotes.length >= 1, `${name} has safety notes`);
  }
  for (const key of ['smith', 'suspension', 'abWheel', 'plates']) assert.ok(EQUIPMENT.includes(key), `${key} is an equipment key`);
  for (const movement of ['isometric', 'grip']) assert.ok(MOVEMENT_PATTERNS.includes(movement));
  assert.equal(CORE_EXERCISES.length, 163);
  assert.equal(EXERCISES.filter((item) => item.instructions.length > 0).length, 185);
});

test('filters compose movement, type, exact muscle and available equipment honestly', () => {
  const homeKit = { barbell: true, rack: true, bench: true, dumbbells: true, ezBar: true, bands: true, pullupBar: true, abWheel: true, plates: true };
  const chest = filterExercises({ muscle: 'chest', movement: 'horizontal_push', availableEquipment: homeKit });
  assert.ok(chest.length > 0);
  for (const item of chest) {
    assert.ok(Number(item.muscles.chest) > 0);
    assert.equal(item.movement, 'horizontal_push');
    assert.ok(!item.equipment.includes('machine') || item.equipment.includes('machine') === false);
  }
  assert.ok(chest.some((item) => item.name === 'Barbell Bench Press'));
  assert.ok(!chest.some((item) => item.name === 'Machine Chest Press'));
  const bodyweightOnly = filterExercises({ type: 'bodyweight', query: 'push' });
  assert.ok(bodyweightOnly.some((item) => item.name === 'Push-Up'));
  for (const item of bodyweightOnly) {
    assert.ok(item.bodyweight || item.equipment.includes('bodyweight'));
  }
  const timed = filterExercises({ type: 'isometric' });
  assert.ok(timed.some((item) => item.id === 'wall_sit'));
  assert.ok(timed.some((item) => item.id === 'plank'));
  assert.ok(!filterExercises({ muscle: 'not_a_muscle' }).length);
});

test('library model combines aliases, filters, availability, favourites, sorting and recents', () => {
  const state = {
    customExercises: ['Home Sled Drag', 'Band Thing'],
    settings: {
      favouriteExercises: { barbell_bench_press: true, 'Home Sled Drag': true },
      equipmentProfiles: [{
        id: 'eq_home', name: 'Home gym',
        equipment: { barbell: true, rack: true, bench: true, dumbbells: true, ezBar: true, bands: true, pullupBar: true, abWheel: true, plates: true, machine: false, cables: false },
      }],
      activeEquipmentProfileId: 'eq_home',
    },
    exerciseStats: {},
    weeks: {
      '1': { dates: { mon: '2026-11-20' }, lifts: { mon: { 'DB Bench Press': [set(25, 10)] } } },
      '2': { dates: { wed: '2026-11-25' }, lifts: { wed: { 'Back Squat': [set(100, 5)] } } },
    },
  };
  const filtered = buildLibraryModel(state, { movement: 'horizontal_push', availableOnly: true });
  assert.ok(filtered.total > 0);
  assert.ok(filtered.items.every((item) => item.movement === 'horizontal_push'));
  assert.ok(filtered.items.every((item) => !item.equipment.includes('machine')));
  assert.equal(filtered.custom.length, 0, 'facet filter excludes unclassified custom rows');
  assert.ok(filtered.activeFilters.some((chip) => chip.key === 'movement'));
  assert.ok(filtered.activeFilters.some((chip) => chip.key === 'availableOnly'));

  const favourites = buildLibraryModel(state, { favouritesOnly: true });
  assert.equal(favourites.total, 1);
  assert.equal(favourites.custom.length, 1);
  assert.equal(favourites.items[0].name, 'Barbell Bench Press');
  assert.ok(favourites.custom.includes('Home Sled Drag'));

  const names = buildLibraryModel(state, { sort: 'name', pageSize: 100 });
  assert.ok(names.items.length <= 100);

  const recent = recentlyPerformedExercises(state, 5);
  assert.deepEqual(recent.slice(0, 2), ['Back Squat', 'Dumbbell Bench Press']);
  const unfiltered = buildLibraryModel(state, {});
  assert.deepEqual(unfiltered.recentlyPerformed.slice(0, 2), ['Back Squat', 'Dumbbell Bench Press']);
  assert.deepEqual(unfiltered.recentlyAdded.slice(0, 1), ['Band Thing']);
  const sortedRecent = buildLibraryModel(state, { sort: 'recent', query: '' });
  assert.equal(sortedRecent.items[0].name, 'Back Squat');
});

test('custom aliases are searchable and archived custom exercises disappear from active lists', () => {
  const state = {
    customExercises: ['Home Sled Drag'],
    settings: { exercisePrefs: {} },
  };
  updateCustomExerciseProfile(state, 'Home Sled Drag', { aliases: ['Garden Push'], archived: true });
  assert.equal(isCustomExerciseArchived(state, 'Home Sled Drag'), true);
  assert.deepEqual(customExerciseNames(state), []);
  const hidden = buildLibraryModel(state, { query: 'garden push' });
  assert.equal(hidden.all, 0);
  setCustomExerciseArchived(state, 'Home Sled Drag', false);
  const found = buildLibraryModel(state, { query: 'garden push' });
  assert.equal(found.all, 1);
  assert.deepEqual(found.custom, ['Home Sled Drag']);
});

test('anatomy model uses qualitative credits and covers all canonical muscles', () => {
  const regions = new Set(ANATOMY_BROWSER_REGIONS.map((region) => region.key));
  for (const muscle of ['chest', 'upper_chest', 'front_delts', 'side_delts', 'rear_delts', 'biceps', 'triceps', 'forearms', 'lats', 'upper_back', 'traps', 'erectors', 'core', 'glutes', 'quads', 'hamstrings', 'calves', 'adductors', 'brachialis']) {
    assert.ok(regions.has(muscle), `${muscle} has an anatomy region`);
  }
  const bench = exerciseMuscleBreakdown('Barbell Bench Press');
  assert.deepEqual(bench.primary, ['chest']);
  assert.ok(bench.secondary.includes('triceps'));
  assert.ok(bench.supporting.includes('front_delts'));
  assert.match(bench.note, /not measured activation percentages/i);
  assert.match(exerciseAnatomySummary('Barbell Bench Press'), /Primary: Chest/);

  const counts = countExercisesByMuscle(EXERCISES);
  assert.ok(counts.chest.primary > 0);
  assert.ok(counts.glutes.total >= counts.glutes.primary);
  const front = anatomyFigureHTML({
    view: 'front', selected: 'chest', interactive: true, primary: ['chest'],
    labels: { chest: 'Chest' }, valueText: { chest: '12 primary · 3 assisting' },
  });
  const back = anatomyFigureHTML({ view: 'back', interactive: true });
  assert.match(front, /data-pg-anatomy-muscle="chest"/);
  assert.match(front, /class="anv-muscle[^"]*is-primary[^"]*is-selected"|class="anv-muscle[^"]*is-selected[^"]*is-primary"/);
  assert.match(front, /aria-label="Front anatomical muscle map/);
  const combined = front + back;
  for (const muscle of ['chest', 'upper_chest', 'front_delts', 'side_delts', 'rear_delts', 'biceps', 'triceps', 'brachialis', 'forearms', 'lats', 'upper_back', 'traps', 'erectors', 'core', 'glutes', 'quads', 'hamstrings', 'calves', 'adductors']) {
    assert.match(combined, new RegExp(`data-muscle="${muscle}"`), `${muscle} has an original anatomical shape`);
  }
});

test('technique content model reports complete, reviewed and unavailable coverage honestly', () => {
  const bench = getExerciseTechnique('Barbell Bench Press');
  assert.equal(bench.coverage, 'complete');
  assert.ok(bench.setup && bench.start && bench.execution.length >= 2 && bench.return && bench.breathing);
  assert.ok(bench.cues.length >= 2 && bench.mistakes.length >= 2 && bench.safety.length >= 1);
  const imported = getExerciseTechnique('EZ-Bar Romanian Deadlift');
  assert.equal(imported.coverage, 'complete');
  assert.ok(imported.execution.length >= 2 && imported.cues.length >= 2 && imported.safety.length >= 1);
  const promoted = getExerciseTechnique('Cable Front Seated Row');
  assert.equal(promoted.coverage, 'complete');
  assert.ok(promoted.safety.length >= 1, 'promoted imported guides carry authored safety notes');
  const missing = getExerciseTechnique('Band Alternate Biceps Curl');
  assert.equal(missing.coverage, 'unavailable');
  assert.deepEqual(missing.execution, []);
  assert.deepEqual(missing.cues, []);

  const report = techniqueCoverageReport(EXERCISES);
  assert.equal(report.total, EXERCISES.length);
  assert.ok(report.complete >= 300, `expected at least 300 complete guides, got ${report.complete}`);
  assert.equal(report.partial, 0, 'all reviewed catalogue entries have complete structured guides');
  assert.ok(report.unavailable > 0);
  assert.equal(report.complete + report.partial + report.unavailable, report.total);
  const reviewed = EXERCISES.filter((item) => item.instructions.length > 0);
  assert.ok(reviewed.every((item) => getExerciseTechnique(item.id).coverage === 'complete'));
});

test('intelligent alternatives are explainable, tiered, equipment-aware and never transfer records', () => {
  const home = { barbell: false, rack: false, bench: true, dumbbells: true, plates: true, bands: true, pullupBar: true };
  const options = getAlternativeSuggestions('Barbell Bench Press', { available: home, limit: 8 });
  assert.ok(options.length >= 3);
  assert.ok(options.every((item) => item.name !== 'Barbell Bench Press'));
  assert.ok(options.every((item) => item.recordsTransfer === false));
  assert.ok(options.every((item) => item.reasons.length >= 1));
  assert.ok(options.every((item) => !item.equipment.includes('barbell') && !item.equipment.includes('machine')));
  const names = options.map((item) => item.name);
  assert.ok(names.includes('Dumbbell Bench Press'), `expected Dumbbell Bench Press in ${names.join(', ')}`);
  assert.ok(names.includes('Push-Up'));
  const dumbbell = options.find((item) => item.name === 'Dumbbell Bench Press');
  assert.equal(dumbbell.tier, 'close');
  assert.ok(dumbbell.reasons.some((reason) => /horizontal pressing/i.test(reason)));
  assert.ok(dumbbell.reasons.some((reason) => /Chest/i.test(reason)));
  assert.ok(dumbbell.reasons.some((reason) => /Dumbbells/.test(reason)));

  const all = getAlternativeSuggestions('Barbell Bench Press', { available: {}, limit: 20 });
  assert.ok(all.some((item) => item.name === 'Machine Chest Press'));
  const squatAlternatives = getAlternativeSuggestions('Back Squat', { available: {}, limit: 20 });
  assert.ok(squatAlternatives.some((item) => item.tier === 'close'));
  assert.ok(squatAlternatives.some((item) => item.tier === 'broader'));

  // Favourites/familiarity only refine order, not safety.
  const familiar = getAlternativeSuggestions('Barbell Bench Press', {
    available: home, familiarity: { 'Push-Up': 400 },
  });
  assert.equal(familiar[0].name, 'Push-Up');
  const baseline = getAlternativeSuggestions('Barbell Bench Press', { available: home });
  assert.notEqual(baseline[0].name, 'Push-Up');
  assert.equal(familiar[0].name, 'Push-Up');

  // The original lightweight substitution API remains compatible.
  const subs = getSubstitutions('Back Squat', { dumbbells: false });
  assert.ok(subs.some((item) => item.name === 'Bodyweight Squat'));
  assert.ok(!subs.some((item) => item.name === 'Front Squat'));
});

test('equipment profiles expose optional library kit without changing existing defaults', () => {
  for (const key of ['bench', 'machine', 'smith', 'suspension', 'abWheel', 'sled', 'sandbag', 'erg']) {
    assert.ok(EQUIPMENT_KEYS.includes(key), `${key} is profile-configurable`);
  }
  const state = {
    settings: {
      equipment: { barbell: true, rack: true, dumbbells: true, cables: true, pullupBar: true },
      bandWeights: { L: 10, M: 20, H: 30 },
    },
  };
  ensureEquipmentProfiles(state);
  const defaultProfile = getActiveEquipmentProfile(state);
  assert.equal(defaultProfile.equipment.machine, false);
  assert.equal(defaultProfile.equipment.smith, false);
  const available = readAvailableEquipment(state);
  assert.equal(available.plates, true, 'a barbell profile implies plates');
  assert.equal(available.machine, false);
  assert.equal(setActiveEquipmentKey(state, 'machine', true), true);
  assert.equal(readAvailableEquipment(state).machine, true);
});

test('custom exercise metadata validates, preserves rename history and archives safely', () => {
  const state = {
    customExercises: ['Home Sled Drag'],
    settings: { favouriteExercises: { 'Home Sled Drag': true }, exercisePrefs: {} },
    weeks: {
      '1': { dates: { mon: '2026-11-20' }, lifts: { mon: { 'Home Sled Drag': [set(40, 10)] } } },
    },
  };
  const saved = updateCustomExerciseProfile(state, 'Home Sled Drag', {
    aliases: ['Garden Drag', '<script>'],
    equipment: ['sled', 'not-real'],
    muscles: { quads: 1, chest: 0.5, nope: 1 },
    movement: 'hinge',
    loadType: 'external-load',
    recordingType: 'reps',
    unilateral: false,
    notes: ' Keep   the chest tall. ',
    setupNotes: 'Lane is 20 m.',
  });
  assert.deepEqual(saved.aliases, ['Garden Drag', 'script']);
  assert.deepEqual(saved.equipment, ['sled']);
  assert.deepEqual(saved.muscles, { quads: 1, chest: 0.5 });
  assert.equal(saved.notes, 'Keep the chest tall.');
  assert.equal(readCustomExerciseProfile(state, 'Home Sled Drag').movement, 'hinge');

  const renamed = renameCustomExercise(state, 'Home Sled Drag', 'Garden Sled Drag');
  assert.equal(renamed.ok, true);
  assert.deepEqual(state.customExercises, ['Garden Sled Drag']);
  assert.equal(state.settings.favouriteExercises['Home Sled Drag'], undefined);
  assert.equal(state.settings.favouriteExercises['Garden Sled Drag'], true);
  const profile = readCustomExerciseProfile(state, 'Garden Sled Drag');
  assert.ok(profile.previousNames.includes('Home Sled Drag'));
  // Stored workout keys are untouched; history resolves through the old name.
  assert.ok(state.weeks['1'].lifts.mon['Home Sled Drag']);
  const history = exercisePerformanceHistory(state, 'Garden Sled Drag');
  assert.equal(history.length, 1);
  assert.equal(history[0].weight, 40);

  setCustomExerciseArchived(state, 'Garden Sled Drag', true);
  assert.equal(isCustomExerciseArchived(state, 'Garden Sled Drag'), true);
  assert.ok(state.weeks['1'].lifts.mon['Home Sled Drag'], 'archiving never deletes history');

  // Invalid rename targets are refused.
  updateCustomExerciseProfile(state, 'Garden Sled Drag', { archived: false });
  assert.equal(renameCustomExercise(state, 'Garden Sled Drag', 'Bench Press').reason, 'catalogue');
  state.customExercises.push('Other Lift');
  assert.equal(renameCustomExercise(state, 'Garden Sled Drag', 'other lift').reason, 'duplicate');
});

test('custom creation suggests near duplicates and normalizes hostile import metadata', () => {
  assert.equal(planCustomExercise('Home Sled Drag', ['Home Sled Drag']).reason, 'duplicate');
  const suggestions = similarCustomExerciseNames('Home Sled Drag', ['Home Sled Drags']);
  assert.ok(suggestions.some((item) => item.name === 'Home Sled Drags'));
  const benchSuggestions = similarCustomExerciseNames('Bench Pres', []);
  assert.ok(benchSuggestions.some((item) => /Bench Press/.test(item.name)));

  const normalized = normalizeCustomProfile({
    aliases: ['<img src=x>', 'Alias'],
    equipment: ['dumbbells', 'dumbbells', 'bogus'],
    muscles: { quads: 1, rogues: 1 },
    previousNames: ['Old'],
    notes: 'x'.repeat(1000),
    archived: true,
  });
  assert.ok(!normalized.aliases.some((alias) => /[<>]/.test(alias)));
  assert.deepEqual(normalized.equipment, ['dumbbells']);
  assert.deepEqual(normalized.muscles, { quads: 1 });
  assert.equal(normalized.notes.length, 600);
  assert.equal(normalized.archived, true);

  const imported = validateImport({
    currentWeek: '1',
    schemaVersion: 21,
    weeks: {},
    customExercises: ['Home Sled Drag'],
    settings: {
      exercisePrefs: {
        'name:home sled drag': {
          custom: { notes: '<b>hello</b>', equipment: ['sled', 'bogus'], archived: false },
        },
      },
    },
  });
  assert.equal(imported.ok, true);
  const entry = imported.state.settings.exercisePrefs['name:home sled drag'].custom;
  assert.deepEqual(entry.equipment, ['sled']);
  assert.equal(entry.notes, '<b>hello</b>');
  assert.equal(entry.archived, false);
});

test('detail model adds anatomy, technique, alternatives, performance and settings from canonical owners', () => {
  const state = {
    settings: {
      weightUnit: 'kg',
      effortTrackingMode: 'rir',
      favouriteExercises: { barbell_bench_press: true },
      exercisePrefs: {
        'id:barbell_bench_press': {
          note: 'Keep the shoulder blades set.',
          progressionStyle: 'double',
          targetRirMin: 1, targetRirMax: 2,
        },
      },
    },
    weeks: {
      '1': {
        dates: { mon: '2026-11-20' },
        lifts: { mon: { 'Bench Press': [set(80, 5, { rir: 2 }), set(75, 8, { rir: 1 })] } },
      },
      '2': {
        dates: { mon: '2026-11-27' },
        lifts: { mon: { 'Bench Press': [set(85, 5, { rir: 1 })] } },
      },
    },
    exerciseStats: {},
  };
  const model = buildLibraryDetailModel(state, 'Barbell Bench Press', { now: new Date('2026-12-01T12:00:00') });
  assert.equal(model.anatomy.primary[0], 'chest');
  assert.ok(model.technique.coverage === 'complete');
  assert.ok(model.alternatives.some((item) => item.name === 'Dumbbell Bench Press'));
  assert.equal(model.favourite, true);
  assert.equal(model.performance.allTime.sessions, 2);
  assert.equal(model.performance.allTime.bestText, '85kg × 5');
  assert.ok(model.performance.recentSets.length === 1);
  assert.equal(model.performance.recentSets[0].text, '85kg × 5');
  assert.equal(model.performance.chart.points.length, 2);
  assert.match(model.prefs.note, /shoulder blades/);
  assert.equal(model.prefs.progressionStyle, 'Double progression');
  assert.equal(model.prefs.effortTarget, 'RIR 1–2');

  // Bodyweight and bands never fabricate e1RM or weight summaries.
  const bwState = {
    settings: { weightUnit: 'kg' },
    weeks: { '1': { dates: { mon: '2026-11-20' }, lifts: { mon: { 'Weighted Push-Up': [set(10, 8)] } } } },
  };
  const bw = buildLibraryDetailModel(bwState, 'Weighted Push-Up', { now: new Date('2026-12-01T12:00:00') });
  assert.equal(bw.performance.allTime.estimated1RMValid, false);
  assert.equal(bw.performance.allTime.estimated1RM, '');
  assert.equal(bw.characteristics.bodyweight, true);

  // Setup comparability explains excluded setup sessions instead of merging them.
  const setupState = {
    settings: {
      weightUnit: 'kg',
      exercisePrefs: {
        'id:barbell_bench_press': {
          setups: [{ id: 'exs_home_1', name: 'Home bench', archived: false }],
          activeSetupId: 'exs_home_1',
        },
      },
    },
    weeks: {
      '1': { dates: { mon: '2026-11-20' }, lifts: { mon: { 'Bench Press': [set(80, 5, { setupId: 'exs_home_1' })] } } },
      '2': { dates: { mon: '2026-11-27' }, lifts: { mon: { 'Bench Press': [set(100, 5, { setupId: 'exs_gym_2' })] } } },
    },
  };
  const setupModel = buildLibraryDetailModel(setupState, 'Barbell Bench Press', { now: new Date('2026-12-01T12:00:00') });
  assert.equal(setupModel.performance.allTime.sessions, 1, 'only the active setup bucket is compared');
  assert.ok(setupModel.performance.setupRows.length >= 1);
  assert.ok(setupModel.performance.comparability.excludedAny);
  assert.ok(setupModel.performance.comparability.otherSetupCount >= 1);
});

test('library and detail views render new controls safely with Studio hooks', () => {
  const state = {
    customExercises: ['<img src=x onerror=alert(1)>'],
    settings: { exercisePrefs: {} },
    weeks: { '1': { dates: { mon: '2026-11-20' }, lifts: { mon: { 'Back Squat': [set(100, 5)] } } } },
    exerciseStats: {},
  };
  const library = libraryScreenHTML(state, emptyLibraryFilters());
  assert.match(library, /id="exLibSearch"/);
  assert.match(library, /class="lib-tabs"/);
  assert.match(library, /data-action="ex-lib-scope"[^>]*>All|data-scope=""[^>]*>All/);
  assert.match(library, /data-action="ex-lib-open-filters"/);
  assert.match(library, /id="exLibFilterCount"/);
  assert.match(library, /id="exLibAnatomy"/);
  assert.match(library, /data-pg-anatomy-muscle=/);
  assert.match(library, /id="exLibRegion"/);
  assert.doesNotMatch(library, /id="exLibMovement"/, 'advanced filters live in the bottom sheet, not a permanent grid');
  assert.doesNotMatch(library, /<img src=x/i);

  const sheet = filterSheetBodyHTML(state, emptyLibraryFilters());
  for (const id of ['exLibAvailable', 'exLibMuscle', 'exLibEquipment', 'exLibCategory', 'exLibMovement', 'exLibType', 'exLibCatalogue', 'exLibSort']) {
    assert.match(sheet, new RegExp(`id="${id}"`), `${id} lives in the filter sheet`);
  }

  const busy = buildLibraryModel({ customExercises: [], settings: {}, weeks: {} }, { movement: 'squat', availableOnly: true });
  const filteredHtml = libraryScreenHTML({ customExercises: [], settings: {}, weeks: {} }, {
    ...emptyLibraryFilters(), query: 'zzz', movement: 'squat', availableOnly: true, page: 1,
  });
  assert.match(filteredHtml, /data-action="ex-lib-clear-filters"/);
  assert.ok(busy.activeFilters.length >= 1);
  assert.equal(busy.activeFilterCount, 2);

  const detail = libraryDetailHTML(state, 'Back Squat', { tab: 'overview' });
  assert.match(detail, /data-action="ex-lib-detail-tab"/);
  assert.match(detail, /data-ex-panel="overview"/);
  assert.match(detail, /data-exercise-best/);
  assert.match(detail, /data-exercise-last/);
  const overview = detail.slice(detail.indexOf('data-ex-panel="overview"'), detail.indexOf('data-ex-panel="performance"'));
  assert.doesNotMatch(overview, /class="ex-stats"/, 'overview does not duplicate all-time stats');
  assert.doesNotMatch(overview, /an-ex-chart/, 'overview does not duplicate the performance chart');
  assert.match(overview, /Alternatives/);
  assert.match(overview, /View all alternatives/);
  assert.match(overview, /anv-svg/);
  assert.match(detail, /data-action="ex-lib-range"/);
  assert.match(detail, /data-ex-panel="performance"/);
  assert.match(detail, /data-ex-panel="technique"/);
  assert.match(detail, /ex-detail-tabs/);
  assert.match(detail, /recent working sets|Recent working sets/i);

  const legacyDetail = libraryDetailHTML({
    ...state,
    weeks: {
      '1': { dates: { mon: '2026-11-20' }, lifts: { mon: { 'Back Squat': [{ w: '100', r: '5', p: true }] } } },
      '2': { dates: { mon: '2026-11-27' }, lifts: { mon: { 'Back Squat': [set(105, 5)] } } },
    },
  }, 'Back Squat', { tab: 'performance' });
  assert.doesNotMatch(legacyDetail, /Comparing like with like — Convention:/);
  assert.match(legacyDetail, /How this comparison works/);

  const customDetail = libraryDetailHTML(state, '<img src=x onerror=alert(1)>');
  assert.match(customDetail, /ex-custom-editor/);
  assert.doesNotMatch(customDetail, /<img src=x/i);
  assert.match(customDetail, /&lt;img src=x onerror=alert\(1\)&gt;/);
});

test('library 2.1 scopes prioritise guided/common discovery while keeping the extended catalogue reachable', () => {
  const state = {
    customExercises: ['Home Sled Drag'],
    settings: {
      favouriteExercises: { barbell_bench_press: true },
      exercisePrefs: { 'name:home sled drag': { custom: { archived: false } } },
    },
    weeks: {
      '1': { dates: { mon: '2026-11-20' } , lifts: { mon: { 'Back Squat': [set(100, 5)], 'Home Sled Drag': [set(40, 10)] } } },
      '2': { dates: { mon: '2026-11-27' }, lifts: { mon: { 'Band Alternate Biceps Curl': [set(10, 12)] } } },
    },
    exerciseStats: {},
  };
  const all = buildLibraryModel(state, {});
  assert.equal(all.reviewedCount, 300);
  assert.equal(all.libraryCount, EXERCISES.length);
  assert.ok(all.items.slice(0, 10).every((item) => getExerciseTechnique(item.id).coverage === 'complete' || item.name === 'Band Alternate Biceps Curl'));
  assert.doesNotMatch(libraryScreenHTML(state, emptyLibraryFilters()), /lib-jumps/, 'recent quick-jump strip is gone in 2.1');
  assert.ok(all.items.some((item) => item.name === 'Band Alternate Biceps Curl'), 'an owner-used imported exercise is not hidden');
  assert.ok(all.items.some((item) => item.name === 'Barbell Bench Press'));

  const extended = buildLibraryModel(state, { catalogue: 'extended', pageSize: 100 });
  assert.equal(extended.all, EXERCISES.length - 300);
  assert.ok(extended.items.every((item) => getExerciseTechnique(item.id).coverage !== 'complete'));
  assert.equal(extended.filters.catalogue, 'extended');

  const favourites = buildLibraryModel(state, { scope: 'favourites' });
  assert.deepEqual(favourites.items.map((item) => item.name), ['Barbell Bench Press']);
  const recent = buildLibraryModel(state, { scope: 'recent' });
  assert.equal(recent.items[0].name, 'Band Alternate Biceps Curl');
  assert.deepEqual(recent.custom, ['Home Sled Drag']);
  const custom = buildLibraryModel(state, { scope: 'custom' });
  assert.equal(custom.items.length, 0);
  assert.deepEqual(custom.custom, ['Home Sled Drag']);
  const structured = buildLibraryModel({ customExercises: [], settings: {}, weeks: {} }, { movement: 'squat', availableOnly: true, catalogue: 'extended' });
  assert.equal(structured.activeFilterCount, 3, 'catalogue focus participates in the compact filter count');
});

test('library 2.1 load metadata covers reviewed/promoted exercises without guessing unresolved entries', async () => {
  const { catalogueLoadModel, previewSetCalculation } = await import('../js/exercises/load-model.js');
  const { TECHNIQUE_IMPORTED } = await import('../js/exercises/technique-imported.js');
  const { buildLoadAudit, classifyLoadModel } = await import('../scripts/exercise-load-audit.mjs');

  const cable = catalogueLoadModel('og_0163');
  assert.equal(cable.modelSource, 'reviewed-override');
  assert.equal(cable.requiresConfirmation, false);
  assert.ok(previewSetCalculation({ w: 20, r: 10, c: true }, 'og_0163').externalVolumeKg > 0);
  assert.equal(classifyLoadModel(cable), 'confirmed-external-combined');

  const lunge = catalogueLoadModel('og_0612');
  assert.equal(lunge.loadClass, 'bodyweight-only');
  assert.equal(lunge.laterality, 'alternating');
  assert.equal(lunge.e1rmPolicy, 'suppress');
  const ropePull = catalogueLoadModel('og_11714');
  assert.equal(ropePull.loadClass, 'weighted-bodyweight');
  assert.equal(ropePull.supportsAssistance, true);
  const carry = catalogueLoadModel('og_2910');
  assert.equal(carry.defaultShape, 'distance');
  assert.equal(carry.e1rmPolicy, 'suppress');
  const alternatingCurl = catalogueLoadModel('og_1032');
  assert.equal(alternatingCurl.laterality, 'alternating');
  assert.equal(alternatingCurl.repEntryDefault, 'per-side');
  const pair = catalogueLoadModel('og_1557');
  assert.equal(pair.weightEntryDefault, 'per-implement');
  assert.equal(pair.implementsMovedPerRep, 2);

  // A metadata-only imported band entry is classified deterministically and
  // defaults to banded resistance (no fabricated external tonnage, no zero bug).
  const banded = catalogueLoadModel('Band Alternate Biceps Curl');
  assert.equal(banded.modelSource, 'catalogue-rule');
  assert.equal(banded.requiresConfirmation, false);
  assert.equal(banded.defaultLoadMode, 'banded');

  const audit = buildLoadAudit(EXERCISES);
  assert.equal(audit.rows.length, EXERCISES.length);
  assert.equal(audit.summary.load.confirmedExternalZeroVolume, 0);
  assert.equal(audit.summary.load.unresolvedExternalZeroVolume, 0);
  assert.equal(audit.summary.load.legitimateWeightedRepZeroVolume, 0);
  for (const id of Object.keys(TECHNIQUE_IMPORTED)) {
    const row = audit.rows.find((entry) => entry.id === id);
    assert.equal(row.modelSource, 'reviewed-override', `${id} has reviewed load metadata`);
    assert.equal(row.requiresConfirmation, false, `${id} does not require confirmation`);
    assert.equal(row.zeroVolume, false, `${id} records volume when external resistance is valid`);
  }
});

test('alternatives rank common, relevant options with a one-line reason and no Olympic noise', () => {
  const squat = getAlternativeSuggestions('Back Squat', { limit: 15 });
  assert.ok(squat.length >= 4);
  assert.ok(squat.every((item) => typeof item.reason === 'string' && item.reason.length > 0));
  assert.ok(!squat.some((item) => /Barbell Clean Pull|Barbell Snatch|Kettlebell Swing/i.test(item.name)));
  assert.ok(squat.slice(0, 5).some((item) => /Front Squat|Paused Squat|Goblet Squat/.test(item.name)));
  assert.ok(squat.every((item) => Number.isFinite(item.programmeCount)));
});
