// Backup Resilience 2.0 — safe selected-category merge projection contracts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  RESTORE_MERGE_CATEGORIES, normalizeMergeCategories, projectStateForMergeCategories,
  selectionIncludesHistory, describeSelectedCategories,
} from '../js/portability/restore-categories.js';
import { mergeStates } from '../js/state/import-merge.js';

const localState = () => ({
  schemaVersion: 21, currentWeek: '1', activeProgramId: 'hybrid_engine', activeActivationId: 'act_local',
  settings: { name: 'Local Athlete', sex: 'female', weightUnit: 'kg', theme: 'dark', progressionIncrement: 2.5, exercisePrefs: { 'Back Squat': { note: 'Local note' } } },
  weeks: { 1: { activationId: 'act_local', dates: { mon: '2026-12-01' }, lifts: { mon: { 'Back Squat': [{ w: '90', r: '5', c: true }] } } } },
  bodyWeightLog: [{ date: '2026-12-01', weight: 80 }],
  bodyMeasurements: [], wellnessLog: [], progressPhotos: [],
  customPrograms: [], customExercises: [], routines: [], libraryFolders: [],
  programLibrary: { bookmarks: [], completions: [], recentlyViewed: [], personalRatings: {}, activeFilters: {} },
  fastingSession: { active: false, startTime: null, goal: 16, history: [] },
  prGoals: { 'Back Squat': 140 },
  profileSections: { order: ['a'], hidden: [] }, dashboardTiles: { order: ['home'], hidden: [] },
});

const incomingState = () => ({
  ...localState(),
  settings: { ...localState().settings, name: 'Incoming Athlete', weightUnit: 'lbs', theme: 'light', exercisePrefs: { 'Back Squat': { note: 'Incoming note' }, 'Front Squat': { note: 'New setup' } } },
  weeks: { 2: { activationId: 'act_incoming', dates: { tue: '2026-12-08' }, lifts: { tue: { 'Back Squat': [{ w: '110', r: '3', c: true }] } } } },
  bodyWeightLog: [{ date: '2026-12-01', weight: 70 }, { date: '2026-12-15', weight: 78.5 }],
  wellnessLog: [{ date: '2026-12-15', sleep: 8 }],
  customPrograms: [{ id: 'personal-2', name: 'Incoming Plan', days: { mon: { title: 'Day' } } }],
  customExercises: ['Synthetic Sled Pull'],
  routines: [{ id: 'rtn_incoming', kind: 'routine', name: 'Incoming Routine', days: { mon: { lifts: ['Synthetic Sled Pull'] } }, prescriptions: { mon: { 'Synthetic Sled Pull': { sets: 3, reps: 8, weight: 20, restSec: 60 } } } }],
  activeProgramId: 'personal-2', activeActivationId: 'act_incoming',
});

test('category normalization returns null for all/none and canonical subset order', () => {
  assert.equal(normalizeMergeCategories(null), null);
  assert.equal(normalizeMergeCategories([]), null);
  assert.equal(normalizeMergeCategories(RESTORE_MERGE_CATEGORIES.map((c) => c.id)), null);
  assert.deepEqual(normalizeMergeCategories(['preferences', 'history']), ['history', 'preferences']);
  assert.deepEqual(normalizeMergeCategories(['unknown', 'body']), ['body']);
  assert.equal(selectionIncludesHistory(null), true);
  assert.equal(selectionIncludesHistory(['body']), false);
  assert.equal(selectionIncludesHistory(['history', 'body']), true);
  assert.match(describeSelectedCategories(['body']), /Merge only: body & recovery/i);
});

test('projection keeps references coherent: history keeps activity links and plans/setup keep custom exercises', () => {
  const incoming = incomingState();
  const bodyOnly = projectStateForMergeCategories(incoming, ['body']);
  assert.equal('weeks' in bodyOnly, false);
  assert.equal('customPrograms' in bodyOnly, false);
  assert.equal('settings' in bodyOnly, false);
  assert.equal(bodyOnly.bodyWeightLog.length, 2);
  assert.equal(bodyOnly.wellnessLog.length, 1);

  const plansOnly = projectStateForMergeCategories(incoming, ['plans']);
  assert.deepEqual(plansOnly.customExercises, ['Synthetic Sled Pull']);
  assert.equal(plansOnly.customPrograms.length, 1);
  assert.equal(plansOnly.routines.length, 1);
  assert.equal(plansOnly.activeProgramId, 'personal-2');
  assert.equal('weeks' in plansOnly, false);
  assert.equal('bodyWeightLog' in plansOnly, false);

  const setupOnly = projectStateForMergeCategories(incoming, ['setup']);
  assert.deepEqual(setupOnly.customExercises, ['Synthetic Sled Pull']);
  assert.equal(setupOnly.settings.exercisePrefs['Front Squat'].note, 'New setup');
  assert.equal('name' in setupOnly.settings, false, 'setup selection does not overwrite unrelated profile preferences');

  const preferencesOnly = projectStateForMergeCategories(incoming, ['preferences']);
  assert.equal(preferencesOnly.settings.name, 'Incoming Athlete');
  assert.equal(preferencesOnly.profileSections.order[0], 'a');
  assert.equal('customPrograms' in preferencesOnly, false);

  const historyOnly = projectStateForMergeCategories(incoming, ['history']);
  assert.equal(historyOnly.weeks[2].lifts.tue['Back Squat'][0].w, '110');
  assert.equal('bodyWeightLog' in historyOnly, false);
  assert.equal('settings' in historyOnly, false);
});

test('selected-category merge leaves unselected domains untouched while adding selected coherent data', () => {
  const current = localState();
  const incoming = incomingState();

  const bodyMerged = mergeStates(current, projectStateForMergeCategories(incoming, ['body']));
  assert.equal(bodyMerged.state.bodyWeightLog.length, 2);
  assert.equal(bodyMerged.state.bodyWeightLog.find((entry) => entry.date === '2026-12-15').weight, 78.5);
  assert.equal(bodyMerged.state.settings.name, 'Local Athlete');
  assert.equal(bodyMerged.state.customPrograms.length, 0);
  assert.equal(bodyMerged.state.weeks['2'], undefined);
  assert.equal(bodyMerged.state.weeks['1'].lifts.mon['Back Squat'][0].w, '90');
  assert.equal(bodyMerged.report.totals.added > 0, true);

  const plansMerged = mergeStates(current, projectStateForMergeCategories(incoming, ['plans']));
  assert.equal(plansMerged.state.customPrograms.length, 1);
  assert.deepEqual(plansMerged.state.customExercises, ['Synthetic Sled Pull']);
  assert.equal(plansMerged.state.routines.length, 1);
  // The custom exercise referenced by the routine is present in the same merge.
  assert.ok(plansMerged.state.customExercises.includes(plansMerged.state.routines[0].days.mon.lifts[0]));
  assert.equal(plansMerged.state.bodyWeightLog.length, 1);
  assert.equal(plansMerged.state.settings.name, 'Local Athlete');
  assert.equal(plansMerged.state.activeProgramId, 'hybrid_engine', 'merge never moves the active program');

  const setupMerged = mergeStates(current, projectStateForMergeCategories(incoming, ['setup']));
  assert.equal(setupMerged.state.settings.name, 'Local Athlete');
  assert.equal(setupMerged.state.settings.weightUnit, 'kg');
  assert.equal(setupMerged.state.settings.exercisePrefs['Front Squat'].note, 'New setup');
  assert.equal(setupMerged.state.settings.exercisePrefs['Back Squat'].note, 'Local note');
  assert.deepEqual(setupMerged.state.customExercises, ['Synthetic Sled Pull']);

  const fullMerged = mergeStates(current, incoming);
  assert.equal(fullMerged.state.settings.name, 'Local Athlete', 'merge keeps explicit local preference choices even in a full merge');
  assert.equal(fullMerged.state.customPrograms.length, 1);
  const archivedKey = Object.keys(fullMerged.state.weeks).find((key) => key.startsWith('arch:merge:'));
  assert.ok(archivedKey, 'a numeric week from another activation is archived, never reused');
  assert.equal(fullMerged.state.weeks[archivedKey].lifts.tue['Back Squat'][0].w, '110');
});
