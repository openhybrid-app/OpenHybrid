// =============================================================================
// PROGRESS COMPARABILITY + FINAL ANALYTICS CORRECTNESS
//
// Release-blocker coverage for Progress & Analytics 2.0:
//   • equipment setup isolation across period compare, PR index, record book,
//     pinned exercises, exercise analytics and Main exercises
//   • mixed/malformed stamps fail closed; legacy, archived and restored setups
//     never merge; loading-convention cohorts never claim a false improvement
//   • setup-specific labels disambiguate otherwise identical lift rows
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  activeSetupContext, setupBucketKey, setupLabelFor, slotComparableExerciseGroups,
} from '../js/analytics/comparability.js';
import {
  removeExerciseSetup, restoreExerciseSetup, setActiveExerciseSetup,
} from '../js/workout/exercise-setups.js';
import { stampCompletedSet } from '../js/exercises/load-model.js';
import { exercisePerformanceHistory } from '../js/workout/exercise-history.js';
import { resolveRange, previousRange } from '../js/analytics/ranges.js';
import { comparePeriodValues } from '../js/analytics/period-comparison.js';
import { buildProgressOverview } from '../js/analytics/progress-overview.js';
import { overviewHTML } from '../js/analytics/views/view-progress-overview.js';
import { buildExerciseDetailModel } from '../js/analytics/exercise-detail.js';
import { buildExerciseSummaryModel } from '../js/analytics/exercises-summary.js';
import { buildRecordIndex, collectE1rmPrEvents } from '../js/strength/pr-index.js';
import { recordsHTML } from '../js/analytics/records-sheet.js';
import { buildPeriodComparison } from '../js/analytics/period-compare.js';
import { compareResultsHTML } from '../js/analytics/compare-sheet.js';
import { drawExerciseProgressCard } from '../js/analytics/share-card.js';
import { setFavourite } from '../js/exercises/favourites.js';

const TODAY = '2026-11-29';
const DONE = (w, r = 8, extra = {}) => ({ c: true, w: String(w), r: String(r), ...extra });
const week = (date, lifts, extra = {}) => ({ dates: { mon: date }, lifts: { mon: lifts }, ...extra });

const HOME = { id: 'exs_home', name: 'Home dumbbells' };
const GYM = { id: 'exs_gym', name: 'Commercial gym' };

function setupState(weeks, options = {}) {
  const setups = options.setups || [HOME, GYM];
  const prefs = options.prefs === false
    ? undefined
    : {
      setups: setups.map((entry) => ({ ...entry })),
      ...(options.activeSetupId !== undefined ? { activeSetupId: options.activeSetupId } : { activeSetupId: HOME.id }),
    };
  return {
    settings: {
      weightUnit: options.weightUnit === 'lbs' ? 'lbs' : 'kg',
      distanceUnit: 'km',
      ...(prefs ? { exercisePrefs: { 'id:dumbbell_bench_press': prefs } } : {}),
    },
    weeks: Object.fromEntries(weeks.map((entry, index) => [String(index + 1), entry])),
  };
}

test('comparability helpers resolve archived labels, legacy buckets and mixed alias groups', () => {
  assert.equal(setupBucketKey(null), 'legacy');
  assert.equal(setupBucketKey(HOME.id), `setup:${HOME.id}`);

  const archived = { id: 'exs_old', name: 'Old rack', archived: true };
  const state = setupState([], { setups: [HOME, archived], activeSetupId: HOME.id });
  assert.equal(setupLabelFor(state, 'Dumbbell Bench Press', archived.id), 'Old rack');
  assert.equal(setupLabelFor(state, 'Dumbbell Bench Press', 'exs_gone'), 'Unrecognised setup');
  assert.equal(setupLabelFor(state, 'Dumbbell Bench Press', null), '');
  const active = activeSetupContext(state, 'Dumbbell Bench Press');
  assert.equal(active.configured, true);
  assert.equal(active.setupId, HOME.id);
  assert.equal(active.displayLabel, 'Home dumbbells');

  // No setup definitions → the legacy unstamped bucket, never a fabricated setup.
  const legacy = activeSetupContext(setupState([], { prefs: false }), 'Dumbbell Bench Press');
  assert.equal(legacy.configured, false);
  assert.equal(legacy.setupId, null);
  assert.equal(legacy.displayLabel, '');

  // Removing the active setup archives its label and leaves no active candidate.
  removeExerciseSetup(state, 'Dumbbell Bench Press', HOME.id);
  assert.equal(setupLabelFor(state, 'Dumbbell Bench Press', HOME.id), 'Home dumbbells');
  const afterRemove = activeSetupContext(state, 'Dumbbell Bench Press');
  assert.equal(afterRemove.setupId, null);
  assert.equal(afterRemove.displayLabel, 'No setup');
  assert.equal(setActiveExerciseSetup(state, 'Dumbbell Bench Press', HOME.id), false, 'archived setup cannot become active');
  assert.ok(restoreExerciseSetup(state, 'Dumbbell Bench Press', HOME.id));
  assert.equal(activeSetupContext(state, 'Dumbbell Bench Press').setupId, HOME.id);

  // Aliases within one session join before setup uniformity is checked.
  const mixed = slotComparableExerciseGroups({
    lifts: {
      'DB Bench Press': [DONE(20, 8, { setupId: HOME.id })],
      'Dumbbell Bench Press': [DONE(20, 8, { setupId: GYM.id })],
    },
  });
  assert.equal(mixed.length, 1);
  assert.equal(mixed[0].identity, 'dumbbell_bench_press');
  assert.equal(mixed[0].setup.ok, false, 'mixed setup aliases fail closed');
  assert.equal(mixed[0].workingSets.length, 2);

  const warmupsOnly = slotComparableExerciseGroups({
    lifts: { 'Dumbbell Bench Press': [{ c: true, w: '10', r: '10', type: 'W' }] },
  });
  assert.equal(warmupsOnly.length, 0, 'warm-ups never create comparable strength evidence');
});

test('exercise analytics compares only the active setup bucket and excludes mixed/legacy sessions', () => {
  const state = setupState([
    week('2026-11-04', { 'Dumbbell Bench Press': [DONE(20, 8, { setupId: HOME.id })] }),
    week('2026-11-11', { 'Dumbbell Bench Press': [DONE(22.5, 8, { setupId: HOME.id })] }),
    week('2026-11-18', { 'Dumbbell Bench Press': [DONE(30, 8, { setupId: GYM.id })] }),
    week('2026-11-20', { 'Dumbbell Bench Press': [
      DONE(25, 8, { setupId: HOME.id }), DONE(20, 8, { setupId: GYM.id }),
    ] }),
    week('2026-11-22', { 'Dumbbell Bench Press': [DONE(35, 8)] }),
    week('2026-11-25', { 'DB Bench Press': [DONE(22.5, 8, { setupId: HOME.id })] }),
  ]);
  const now = new Date(`${TODAY}T12:00:00`);
  const home = buildExerciseDetailModel(state, 'Dumbbell Bench Press', { range: '30d', now });
  assert.deepEqual(home.sessions.map((row) => row.date).sort(), ['2026-11-04', '2026-11-11', '2026-11-25']);
  assert.equal(home.latest.top.text, '22.5kg × 8');
  assert.equal(home.change.direction, 'same', 'ties do not claim an improvement');
  assert.equal(home.prCount, 1, 'only the 11 Nov home session beat the home baseline');
  assert.equal(home.setupContext.configured, true);
  assert.equal(home.setupContext.label, 'Home dumbbells');
  assert.equal(Math.max(...home.setRecords.repTargets.map((row) => row.weight)), 22.5,
    'gym, legacy and mixed heavier sets never enter home set records');

  // Switching the active setup switches the whole comparable history.
  setActiveExerciseSetup(state, 'Dumbbell Bench Press', GYM.id);
  const gym = buildExerciseDetailModel(state, 'Dumbbell Bench Press', { range: '30d', now });
  assert.deepEqual(gym.sessions.map((row) => row.date), ['2026-11-18']);
  assert.equal(gym.latest.top.text, '30kg × 8');
  assert.equal(gym.change, null, 'a single session makes no change claim');
  assert.equal(gym.comparison, null, 'no previous-period comparison is invented');
  assert.equal(gym.prCount, 0, 'the first gym session is a baseline, not a PR');
  assert.equal(gym.setupContext.label, 'Commercial gym');

  // The legacy unstamped bucket is separate from explicit stamped setups.
  setActiveExerciseSetup(state, 'Dumbbell Bench Press', null);
  const legacy = buildExerciseDetailModel(state, 'Dumbbell Bench Press', { range: '30d', now });
  assert.deepEqual(legacy.sessions.map((row) => row.date), ['2026-11-22']);
  assert.equal(legacy.latest.top.text, '35kg × 8');
  assert.equal(legacy.setupContext.displayLabel, 'No setup');

  // Archiving keeps labelled history without letting the removed setup be
  // selected; restoring recovers the same bucket and id.
  removeExerciseSetup(state, 'Dumbbell Bench Press', GYM.id);
  assert.equal(setupLabelFor(state, 'Dumbbell Bench Press', GYM.id), 'Commercial gym');
  assert.equal(exercisePerformanceHistory(state, 'Dumbbell Bench Press', { setupId: GYM.id }).length, 1,
    'archived setup history stays addressable under its original id');
  assert.equal(setActiveExerciseSetup(state, 'Dumbbell Bench Press', GYM.id), false);
  assert.ok(restoreExerciseSetup(state, 'Dumbbell Bench Press', GYM.id));
  setActiveExerciseSetup(state, 'Dumbbell Bench Press', GYM.id);
  assert.equal(buildExerciseDetailModel(state, 'Dumbbell Bench Press', { range: '30d', now }).setupContext.label, 'Commercial gym');
});

test('pinned exercise trends and overview copy name the active setup', () => {
  const state = setupState([
    week('2026-11-04', { 'Dumbbell Bench Press': [DONE(20, 8, { setupId: HOME.id })] }),
    week('2026-11-11', { 'Dumbbell Bench Press': [DONE(22.5, 8, { setupId: HOME.id })] }),
    week('2026-11-18', { 'Dumbbell Bench Press': [DONE(30, 8, { setupId: GYM.id })] }),
  ]);
  setFavourite(state, 'Dumbbell Bench Press', true);
  const range = resolveRange('30d', TODAY);
  const story = buildProgressOverview(state, { range, previous: previousRange(range), todayISO: TODAY });
  assert.equal(story.pinned.length, 1);
  assert.equal(story.pinned[0].setupLabel, 'Home dumbbells');
  assert.equal(story.pinned[0].sessions, 2);
  assert.equal(story.pinned[0].latestText, '22.5kg × 8');
  assert.match(story.pinned[0].changeText, /e1RM/);
  const html = overviewHTML(story, { unit: 'kg' });
  assert.match(html, /Dumbbell Bench Press · Home dumbbells/);
  assert.match(html, /Open exercise analytics/);

  setActiveExerciseSetup(state, 'Dumbbell Bench Press', GYM.id);
  const gymStory = buildProgressOverview(state, { range, previous: previousRange(range), todayISO: TODAY });
  assert.equal(gymStory.pinned[0].setupLabel, 'Commercial gym');
  assert.equal(gymStory.pinned[0].sessions, 1);
  assert.equal(gymStory.pinned[0].latestText, '30kg × 8');
});

test('PR index, record book and PR feed isolate setups and loading-convention cohorts', () => {
  const state = setupState([
    week('2026-11-04', { 'Dumbbell Bench Press': [DONE(20, 8, { setupId: HOME.id })] }),
    week('2026-11-06', { 'Dumbbell Bench Press': [DONE(40, 8, { setupId: GYM.id })] }),
    week('2026-11-08', { 'Dumbbell Bench Press': [
      DONE(25, 8, { setupId: HOME.id }), DONE(30, 8, { setupId: GYM.id }),
    ] }),
    week('2026-11-11', { 'Dumbbell Bench Press': [DONE(22.5, 8, { setupId: HOME.id })] }),
    week('2026-11-13', { 'Dumbbell Bench Press': [DONE(50, 8)] }),
  ]);
  const model = buildRecordIndex(state);
  assert.equal(model.allEvents.length, 1, 'only the home improvement beats an earlier comparably issued session');
  const homeEvent = model.allEvents[0];
  assert.equal(homeEvent.date, '2026-11-11');
  assert.equal(homeEvent.setupId, HOME.id);
  assert.equal(homeEvent.setupLabel, 'Home dumbbells');
  assert.ok(Math.abs(homeEvent.previousBest - 25.3) < 0.2);
  assert.deepEqual(model.feed, model.allEvents);
  const homeRow = model.rows.find((row) => row.setupLabel === 'Home dumbbells');
  const gymRow = model.rows.find((row) => row.setupLabel === 'Commercial gym');
  const legacyRow = model.rows.find((row) => row.lift === 'Dumbbell Bench Press' && !row.setupId);
  assert.equal(homeRow.prCount, 1);
  assert.equal(gymRow.prCount, 0, 'a heavier gym session is a baseline in its own setup, not a PR over home');
  assert.equal(legacyRow.prCount, 0, 'an unstamped legacy baseline does not inherit a setup PR');
  assert.ok(legacyRow.bestE1rm > gymRow.bestE1rm);

  const html = recordsHTML(model, 'kg');
  assert.match(html, /Dumbbell Bench Press · Home dumbbells/);
  assert.match(html, /Dumbbell Bench Press · Commercial gym/);
  assert.match(html, /equipment setup and calculation convention/);

  // Frozen v2 snapshots form their own convention cohort; a heavier stamped
  // session cannot steal a PR from an earlier legacy home baseline, and only a
  // later same-cohort improvement earns an event.
  const stamped = setupState([
    week('2026-11-04', { 'Dumbbell Bench Press': [DONE(20, 8, { setupId: HOME.id })] }),
    week('2026-11-11', { 'Dumbbell Bench Press': [DONE(22.5, 8, { setupId: HOME.id })] }),
  ]);
  const modern = (w, r, date) => {
    const base = DONE(w, r, { setupId: HOME.id });
    const frozen = stampCompletedSet(base, 'Dumbbell Bench Press', stamped);
    assert.ok(frozen.calc, 'test fixture stamps a valid v2 snapshot');
    stamped.weeks[date] = week(date, { 'Dumbbell Bench Press': [frozen] });
  };
  modern(27, 8, '2026-11-18');
  const second = buildRecordIndex(stamped);
  assert.equal(second.allEvents.some((event) => event.date === '2026-11-18'), false,
    'the first v2 session is a baseline, not a PR over legacy history');
  assert.equal(second.allEvents.filter((event) => event.date === '2026-11-11').length, 1,
    'the legacy home improvement remains its own dated event');
  modern(28, 8, '2026-11-20');
  const third = buildRecordIndex(stamped);
  const v2Events = third.allEvents.filter((event) => event.date === '2026-11-20');
  assert.equal(v2Events.length, 1);
  assert.equal(v2Events[0].setupId, HOME.id);
  assert.ok(Math.abs(v2Events[0].previousBest - 68.4) < 0.3,
    `previous best comes from the same v2 convention cohort (${v2Events[0].previousBest})`);
});

test('period comparison never matches across setups, conventions, mixed entries or unrelated lifts', () => {
  const A = { id: 'a', kind: 'range', startISO: '2026-11-02', endISO: '2026-11-08' };
  const B = { id: 'b', kind: 'range', startISO: '2026-11-16', endISO: '2026-11-22' };
  const compare = (state) => buildPeriodComparison(state, { todayISO: TODAY, a: A, b: B });

  // Different setups in A and B: no strength change claimed.
  const acrossSetups = setupState([
    week('2026-11-02', { 'Dumbbell Bench Press': [DONE(20, 8, { setupId: HOME.id })] }),
    week('2026-11-05', { 'Dumbbell Bench Press': [DONE(22.5, 8, { setupId: HOME.id })] }),
    week('2026-11-16', { 'Dumbbell Bench Press': [DONE(35, 8, { setupId: GYM.id })] }),
    week('2026-11-19', { 'Dumbbell Bench Press': [DONE(40, 8, { setupId: GYM.id })] }),
  ]);
  const noMatch = compare(acrossSetups);
  assert.equal(noMatch.strengthComparisons.length, 0, 'heavier gym sessions never claim progress over home sessions');
  assert.ok(noMatch.unmatched.a.some((name) => /Home dumbbells/.test(name)));
  assert.ok(noMatch.unmatched.b.some((name) => /Commercial gym/.test(name)));
  assert.match(compareResultsHTML(noMatch, 'kg'), /No exercise has at least two dated e1RM sessions/);

  // Same setup with >=2 dated sessions each: match, labelled with setup.
  const sameSetup = setupState([
    week('2026-11-02', { 'Dumbbell Bench Press': [DONE(20, 8, { setupId: HOME.id })] }),
    week('2026-11-05', { 'Dumbbell Bench Press': [DONE(22.5, 8, { setupId: HOME.id })] }),
    week('2026-11-16', { 'Dumbbell Bench Press': [DONE(25, 8, { setupId: HOME.id })] }),
    week('2026-11-19', { 'Dumbbell Bench Press': [DONE(27.5, 8, { setupId: HOME.id })] }),
    week('2026-11-17', { 'Dumbbell Bench Press': [DONE(35, 8, { setupId: GYM.id })] }),
    week('2026-11-20', { 'Dumbbell Bench Press': [DONE(40, 8, { setupId: GYM.id })] }),
  ]);
  const matched = compare(sameSetup);
  assert.equal(matched.strengthComparisons.length, 1);
  const row = matched.strengthComparisons[0];
  assert.equal(row.setupId, HOME.id);
  assert.equal(row.setupLabel, 'Home dumbbells');
  assert.equal(row.displayName, 'Dumbbell Bench Press · Home dumbbells');
  assert.ok(row.deltaPct > 0);
  assert.match(compareResultsHTML(matched, 'kg'), /Dumbbell Bench Press · Home dumbbells/);
  assert.ok(matched.unmatched.b.some((name) => /Commercial gym/.test(name)));

  // Both setups present in both periods yield two disambiguated rows.
  const both = setupState([
    week('2026-11-02', { 'Dumbbell Bench Press': [DONE(20, 8, { setupId: HOME.id })] }),
    week('2026-11-05', { 'Dumbbell Bench Press': [DONE(22.5, 8, { setupId: HOME.id })] }),
    week('2026-11-03', { 'Dumbbell Bench Press': [DONE(30, 8, { setupId: GYM.id })] }),
    week('2026-11-06', { 'Dumbbell Bench Press': [DONE(32.5, 8, { setupId: GYM.id })] }),
    week('2026-11-16', { 'Dumbbell Bench Press': [DONE(25, 8, { setupId: HOME.id })] }),
    week('2026-11-19', { 'Dumbbell Bench Press': [DONE(27.5, 8, { setupId: HOME.id })] }),
    week('2026-11-17', { 'Dumbbell Bench Press': [DONE(35, 8, { setupId: GYM.id })] }),
    week('2026-11-20', { 'Dumbbell Bench Press': [DONE(37.5, 8, { setupId: GYM.id })] }),
  ]);
  const twoRows = compare(both);
  assert.equal(twoRows.strengthComparisons.length, 2);
  assert.deepEqual(new Set(twoRows.strengthComparisons.map((entry) => entry.displayName)), new Set([
    'Dumbbell Bench Press · Home dumbbells',
    'Dumbbell Bench Press · Commercial gym',
  ]));

  // Mixed setup within a session is excluded from comparable strength and
  // surfaced in the note; general training totals still include its sets.
  const mixedState = setupState([
    week('2026-11-02', { 'Dumbbell Bench Press': [DONE(20, 8, { setupId: HOME.id })] }),
    week('2026-11-05', { 'Dumbbell Bench Press': [DONE(22.5, 8, { setupId: HOME.id })] }),
    week('2026-11-16', { 'Dumbbell Bench Press': [DONE(25, 8, { setupId: HOME.id })] }),
    week('2026-11-19', { 'Dumbbell Bench Press': [DONE(27.5, 8, { setupId: HOME.id })] }),
    week('2026-11-21', { 'Dumbbell Bench Press': [
      DONE(60, 8, { setupId: HOME.id }), DONE(60, 8, { setupId: GYM.id }),
    ] }),
  ]);
  const mixedModel = compare(mixedState);
  assert.equal(mixedModel.mixedSetupExcluded, 1);
  assert.equal(mixedModel.b.exercises.filter((entry) => entry.setupId === HOME.id).length, 1);
  assert.equal(mixedModel.strengthComparisons.length, 1);
  assert.ok(mixedModel.strengthComparisons[0].b.best < 40, 'the mixed 60 kg entry is not strength evidence');
  assert.equal(mixedModel.b.totals.workingSets, 4, 'training totals still count every working set');
  assert.match(compareResultsHTML(mixedModel, 'kg'), /lift entry with mixed or malformed equipment setup/);
  assert.match(compareResultsHTML(mixedModel, 'kg'), /current schedule projected/);

  // Legacy unstamped vs stamped: separate labels and no comparison.
  const legacyVsStamped = setupState([
    week('2026-11-02', { 'Dumbbell Bench Press': [DONE(20, 8)] }),
    week('2026-11-05', { 'Dumbbell Bench Press': [DONE(22.5, 8)] }),
    week('2026-11-16', { 'Dumbbell Bench Press': [DONE(25, 8, { setupId: HOME.id })] }),
    week('2026-11-19', { 'Dumbbell Bench Press': [DONE(27.5, 8, { setupId: HOME.id })] }),
  ]);
  const legacyModel = compare(legacyVsStamped);
  assert.equal(legacyModel.strengthComparisons.length, 0);
  assert.ok(legacyModel.unmatched.a.includes('Dumbbell Bench Press · No setup'));
  assert.ok(legacyModel.unmatched.b.includes('Dumbbell Bench Press · Home dumbbells'));

  // Same setup, different calculation conventions: kept apart and labelled.
  const convention = setupState([
    week('2026-11-02', { 'Dumbbell Bench Press': [DONE(20, 8, { setupId: HOME.id })] }),
    week('2026-11-05', { 'Dumbbell Bench Press': [DONE(22.5, 8, { setupId: HOME.id })] }),
  ]);
  const addStamped = (date, w) => {
    const frozen = stampCompletedSet(DONE(w, 8, { setupId: HOME.id }), 'Dumbbell Bench Press', convention);
    convention.weeks[date] = week(date, { 'Dumbbell Bench Press': [frozen] });
  };
  addStamped('2026-11-16', 25);
  addStamped('2026-11-19', 27.5);
  const conventionModel = compare(convention);
  assert.equal(conventionModel.strengthComparisons.length, 0);
  assert.ok(conventionModel.unmatched.a.some((name) => /legacy convention/.test(name)));
  assert.ok(conventionModel.unmatched.b.some((name) => /current convention/.test(name)));

  // Archived/restored and unrecognised setup labels remain honest and isolated.
  const archived = setupState([
    week('2026-11-02', { 'Dumbbell Bench Press': [DONE(20, 8, { setupId: HOME.id })] }),
    week('2026-11-05', { 'Dumbbell Bench Press': [DONE(22.5, 8, { setupId: HOME.id })] }),
    week('2026-11-16', { 'Dumbbell Bench Press': [DONE(25, 8, { setupId: HOME.id })] }),
    week('2026-11-19', { 'Dumbbell Bench Press': [DONE(27.5, 8, { setupId: HOME.id })] }),
    week('2026-11-17', { 'Dumbbell Bench Press': [DONE(30, 8, { setupId: 'exs_gone' })] }),
    week('2026-11-20', { 'Dumbbell Bench Press': [DONE(32.5, 8, { setupId: 'exs_gone' })] }),
  ]);
  removeExerciseSetup(archived, 'Dumbbell Bench Press', HOME.id);
  const archivedModel = compare(archived);
  assert.equal(archivedModel.strengthComparisons.length, 1);
  assert.equal(archivedModel.strengthComparisons[0].setupLabel, 'Home dumbbells');
  assert.ok(archivedModel.unmatched.b.includes('Dumbbell Bench Press · Unrecognised setup'));
  restoreExerciseSetup(archived, 'Dumbbell Bench Press', HOME.id);
  assert.equal(compare(archived).strengthComparisons[0].setupLabel, 'Home dumbbells');

  // Insufficient evidence (<2 dated sessions each) is never compared.
  const thin = setupState([
    week('2026-11-02', { 'Dumbbell Bench Press': [DONE(20, 8, { setupId: HOME.id })] }),
    week('2026-11-16', { 'Dumbbell Bench Press': [DONE(25, 8, { setupId: HOME.id })] }),
    week('2026-11-19', { 'Dumbbell Bench Press': [DONE(27.5, 8, { setupId: HOME.id })] }),
  ]);
  const thinModel = compare(thin);
  assert.equal(thinModel.strengthComparisons.length, 0);
  assert.ok(thinModel.unmatched.a.some((name) => /Home dumbbells/.test(name)));
  assert.ok(thinModel.unmatched.b.some((name) => /Home dumbbells/.test(name)));

  // Explicit catalogue aliases collapse; a different exercise never substitutes.
  const aliases = setupState([
    week('2026-11-02', { 'DB Bench': [DONE(20, 8)] }),
    week('2026-11-05', { 'DB Bench Press': [DONE(22.5, 8)] }),
    week('2026-11-16', { 'Dumbbell Bench Press': [DONE(25, 8)] }),
    week('2026-11-19', { 'Dumbbell Bench Press': [DONE(27.5, 8)] }),
  ]);
  const aliasModel = compare(aliases);
  assert.equal(aliasModel.strengthComparisons.length, 1);
  assert.equal(aliasModel.strengthComparisons[0].name, 'Dumbbell Bench Press');
  const substitution = setupState([
    week('2026-11-02', { 'Dumbbell Bench Press': [DONE(20, 8)] }),
    week('2026-11-05', { 'Dumbbell Bench Press': [DONE(22.5, 8)] }),
    week('2026-11-16', { 'Incline Dumbbell Press': [DONE(25, 8)] }),
    week('2026-11-19', { 'Incline Dumbbell Press': [DONE(27.5, 8)] }),
  ]);
  assert.equal(compare(substitution).strengthComparisons.length, 0);

  // Zero/bodyweight sessions never yield NaN, Infinity or a strength claim.
  const bodyweight = setupState([
    week('2026-11-02', { 'Pull Up': [{ c: true, r: '8', w: '', bw: true }] }),
    week('2026-11-05', { 'Pull Up': [{ c: true, r: '9', w: '', bw: true }] }),
    week('2026-11-16', { 'Pull Up': [{ c: true, r: '10', w: '', bw: true }] }),
    week('2026-11-19', { 'Pull Up': [{ c: true, r: '11', w: '', bw: true }] }),
  ]);
  const bodyweightModel = compare(bodyweight);
  assert.equal(bodyweightModel.strengthComparisons.length, 0);
  assert.doesNotMatch(JSON.stringify(bodyweightModel.strengthComparisons), /NaN|Infinity|null%|undefined%/);
  const againstZero = comparePeriodValues({ currentValue: 4, previousValue: 0, isCurrentWeek: false });
  assert.equal(againstZero.isComparable, false);
  assert.equal(againstZero.percentageChange, null);
});

test('Main exercises summary scopes to the active setup and latest calculation convention', () => {
  const state = setupState([
    week('2026-11-04', { 'Dumbbell Bench Press': [DONE(20, 8, { setupId: HOME.id })] }),
    week('2026-11-06', { 'Dumbbell Bench Press': [DONE(40, 8, { setupId: GYM.id })] }),
    week('2026-11-08', { 'Dumbbell Bench Press': [DONE(60, 8, { setupId: HOME.id }), DONE(20, 8, { setupId: GYM.id })] }),
    week('2026-11-11', { 'Dumbbell Bench Press': [DONE(22.5, 8, { setupId: HOME.id })] }),
    week('2026-11-13', { 'Dumbbell Bench Press': [DONE(60, 8)] }),
  ]);
  const range = resolveRange('30d', TODAY);
  const home = buildExerciseSummaryModel(state, { range, unit: 'kg' });
  assert.equal(home.rows.length, 1);
  assert.equal(home.rows[0].lift, 'Dumbbell Bench Press');
  assert.equal(home.rows[0].setupLabel, 'Home dumbbells');
  assert.equal(home.rows[0].sessions, 2, 'gym, mixed and legacy sessions do not enter home rows');
  assert.equal(home.rows[0].sets, 2);
  assert.equal(home.rows[0].prFlag, true);

  setActiveExerciseSetup(state, 'Dumbbell Bench Press', GYM.id);
  const gym = buildExerciseSummaryModel(state, { range, unit: 'kg' });
  assert.equal(gym.rows[0].setupLabel, 'Commercial gym');
  assert.equal(gym.rows[0].sessions, 1);
  assert.equal(gym.rows[0].prFlag, false);

  setActiveExerciseSetup(state, 'Dumbbell Bench Press', null);
  const legacy = buildExerciseSummaryModel(state, { range, unit: 'kg' });
  assert.equal(legacy.rows[0].setupLabel, 'No setup');
  assert.equal(legacy.rows[0].sessions, 1);
  assert.equal(legacy.rows[0].prFlag, false);

  // Latest convention cohort wins; older legacy rows never inflate the row or
  // its best when the current frozen convention has its own evidence.
  const mixedConventions = setupState([
    week('2026-11-04', { 'Dumbbell Bench Press': [DONE(20, 8, { setupId: HOME.id })] }),
    week('2026-11-11', { 'Dumbbell Bench Press': [DONE(30, 8, { setupId: HOME.id })] }),
  ]);
  const addModern = (date, w) => {
    const frozen = stampCompletedSet(DONE(w, 8, { setupId: HOME.id }), 'Dumbbell Bench Press', mixedConventions);
    mixedConventions.weeks[date] = week(date, { 'Dumbbell Bench Press': [frozen] });
  };
  addModern('2026-11-16', 27);
  addModern('2026-11-21', 28);
  const modern = buildExerciseSummaryModel(mixedConventions, { range, unit: 'kg' });
  assert.equal(modern.rows[0].sessions, 2);
  assert.equal(modern.rows[0].sets, 2);
  assert.ok(modern.rows[0].bestE1rm > 70.8 && modern.rows[0].bestE1rm < 71.1,
    `the v2 per-implement convention owns the row; legacy 30kg history (e1RM 38) is not merged (${modern.rows[0].bestE1rm})`);
  assert.equal(modern.rows[0].prFlag, true);

  // The exercise drilldown follows the same latest-convention rule so its
  // hero change, trend rate and previous-period comparison never cross
  // legacy vs frozen loading conventions.
  const detail = buildExerciseDetailModel(mixedConventions, 'Dumbbell Bench Press', {
    range: '30d', now: new Date(`${TODAY}T12:00:00`),
  });
  assert.deepEqual(detail.sessions.map((row) => row.date).sort(), ['2026-11-16', '2026-11-21']);
  assert.equal(detail.totals.sessions, 2);
  assert.equal(detail.latest.date, '2026-11-21');
  assert.equal(detail.latest.isPr, true, 'only the same-convention improvement is a PR');
  assert.ok(Math.abs(detail.best.e1rm - 70.9) < 0.3,
    `best follows the current v2 convention (${detail.best.e1rm})`);
  assert.ok(detail.rate && detail.rate.direction === 'up');
  assert.equal(Math.max(...detail.setRecords.repTargets.map((row) => row.weight)), 28,
    'set records use the same convention bucket, not the legacy 30kg row');
});

test('exercise share card paints display-unit volume once and includes setup context', () => {
  const calls = [];
  const ctx = {
    set fillStyle(value) { calls.push(['fillStyle', value]); },
    set font(value) { calls.push(['font', value]); },
    set strokeStyle(value) { calls.push(['strokeStyle', value]); },
    set lineWidth(value) { calls.push(['lineWidth', value]); },
    fillRect: (...args) => calls.push(['fillRect', ...args]),
    fillText: (text, x, y) => calls.push(['fillText', text, x, y]),
    measureText: (text) => ({ width: String(text).length * 10 }),
    beginPath: () => {}, moveTo: () => {}, lineTo: () => {}, stroke: () => {},
    arc: () => {}, fill: () => {},
  };
  const canvas = { width: 0, height: 0, getContext: () => ctx };
  const previousDocument = globalThis.document;
  globalThis.document = { createElement: () => canvas };
  try {
    const state = setupState([
      week('2026-11-04', { 'Dumbbell Bench Press': [DONE(20, 8, { setupId: HOME.id })] }),
      week('2026-11-11', { 'Dumbbell Bench Press': [DONE(22.5, 8, { setupId: HOME.id })] }),
    ], { weightUnit: 'lbs' });
    const model = buildExerciseDetailModel(state, 'Dumbbell Bench Press', { range: '30d', now: new Date(`${TODAY}T12:00:00`) });
    // 20 kg × 8 = 352.74 lb → 353; 22.5 kg × 8 = 396.83 lb → 397; total 750 lb.
    assert.equal(model.totals.volume, 750);
    assert.ok(Math.abs(model.setRecords.repTargets.find((row) => row.target === 8).weight - 49.6) < 0.01,
      'set-record weight is rounded through the display formatter instead of leaking a float tail');
    drawExerciseProgressCard(model, { name: 'Dumbbell Bench Press', rangeLabel: '1–29 Nov', setupLabel: 'Home dumbbells' });
    const texts = calls.filter((call) => call[0] === 'fillText').map((call) => String(call[1]));
    assert.ok(texts.includes('Dumbbell Bench Press'));
    assert.ok(texts.includes('1–29 Nov · Setup · Home dumbbells'));
    assert.ok(texts.some((text) => /49\.6lbs × 8/.test(text)));
    assert.ok(texts.includes('750 lbs'), 'volume is already display unit and is not converted twice');
    assert.equal(texts.some((text) => /2,?52\d\d lbs/.test(text)), false);
  } finally {
    globalThis.document = previousDocument;
  }
});

test('chart inspection stays static and keyboard hints hide on touch-only interfaces', () => {
  const css = readFileSync(new URL('../css/progress.css', import.meta.url), 'utf8');
  const finalBlock = css.slice(css.indexOf('unobtrusive chart inspection'));
  assert.match(finalBlock, /\.ichart__tip \{[\s\S]*?position: static;/);
  assert.match(finalBlock, /@media \(hover: none\) and \(pointer: coarse\) \{\s*\.ichart__hint-keys \{ display: none; \}/);
  assert.match(finalBlock, /\.ichart__tip-line \{ display: inline; \}/);
});

test('programme adherence uses the current schedule projected over activation dates', () => {
  const program = {
    id: 'cmp_plan', name: 'Compare Plan', totalWeeks: 3,
    days: {
      mon: { title: 'Upper', lifts: ['Bench Press'], desc: 'Bench Press 3x5' },
      tue: { title: 'Rest', lifts: [], desc: '' },
      wed: { title: 'Lower', lifts: ['Back Squat'], desc: 'Back Squat 3x5' },
      thu: { title: 'Rest', lifts: [], desc: '' },
      fri: { title: 'Rest', lifts: [], desc: '' },
      sat: { title: 'Rest', lifts: [], desc: '' },
      sun: { title: 'Rest', lifts: [], desc: '' },
    },
  };
  const state = {
    settings: { weightUnit: 'kg' },
    activeProgramId: 'cmp_plan',
    activeActivationId: 'act_cmp',
    activations: [{ id: 'act_cmp', programId: 'cmp_plan', startWeek: 1, startedAt: '2026-11-02' }],
    customPrograms: [program],
    weeks: {
      '1': {
        activationId: 'act_cmp', programId: 'cmp_plan', dates: { mon: '2026-11-02', wed: '2026-11-04' },
        lifts: { mon: { 'Bench Press': [DONE(80, 5)] }, wed: { 'Back Squat': [DONE(100, 5)] } },
      },
      '2': {
        activationId: 'act_cmp', programId: 'cmp_plan', dates: { mon: '2026-11-09' },
        lifts: { mon: { 'Bench Press': [DONE(82.5, 5)] } },
      },
    },
  };
  const a = { id: 'activation:act_cmp', kind: 'activation', activationId: 'act_cmp', programId: 'cmp_plan', startISO: '2026-11-02', endISO: '2026-11-09' };
  const b = { id: 'b', kind: 'range', startISO: '2026-11-16', endISO: '2026-11-29' };
  const before = buildPeriodComparison(state, { todayISO: TODAY, a, b });
  assert.equal(before.a.adherence.planned, 3);
  assert.equal(before.a.adherence.logged, 3);
  assert.equal(before.a.adherence.pct, 100);
  assert.match(before.a.adherence.basis, /Current schedule projected/);
  // Edit the live programme schedule: adherence reflects the schedule currently
  // stored, not a fabricated historical plan.
  program.days.wed.lifts = [];
  program.days.wed.desc = '';
  const after = buildPeriodComparison(state, { todayISO: TODAY, a, b });
  assert.equal(after.a.adherence.planned, 2);
  assert.equal(after.a.adherence.pct, 100);
  assert.match(compareResultsHTML(after, 'kg'), /current schedule projected/);
});

test('edits, deletes, warmups and long histories recalculate without stale caches', () => {
  const state = setupState([
    week('2026-11-04', { 'Back Squat': [DONE(100, 5), { c: true, w: '60', r: '10', type: 'W' }] }),
    week('2026-11-11', { 'Back Squat': [DONE(105, 5)] }),
  ]);
  const range = resolveRange('30d', TODAY);
  const storyBefore = buildProgressOverview(state, { range, previous: previousRange(range), todayISO: TODAY });
  assert.equal(storyBefore.summary.workingSets, 2, 'warm-up set is excluded');
  assert.equal(storyBefore.series.length, 5);
  const prBefore = buildRecordIndex(state);
  assert.equal(prBefore.allEvents.length, 1);
  // Delete the second session's working set: totals, PR events and records
  // recompute from current state, not a cached index.
  state.weeks['2'].lifts.mon['Back Squat'] = [];
  const storyAfter = buildProgressOverview(state, { range, previous: previousRange(range), todayISO: TODAY });
  assert.equal(storyAfter.summary.workingSets, 1);
  assert.equal(buildRecordIndex(state).allEvents.length, 0);
  assert.equal(buildExerciseDetailModel(state, 'Back Squat', { range: '30d', now: new Date(`${TODAY}T12:00:00`) }).prCount, 0);
  // Edit a set upward: the new value is reflected everywhere immediately.
  state.weeks['2'].lifts.mon['Back Squat'] = [DONE(115, 5)];
  const storyEdited = buildProgressOverview(state, { range, previous: previousRange(range), todayISO: TODAY });
  assert.ok(storyEdited.summary.volumeKg > storyBefore.summary.volumeKg);
  const editedEvents = buildRecordIndex(state).allEvents;
  assert.equal(editedEvents.length, 1);
  assert.equal(editedEvents[0].date, '2026-11-11');
});

test('all-events PR index keeps historical ranges correct beyond the feed display limit', () => {
  const weeks = [];
  let date = '2025-01-01';
  for (let i = 0; i < 65; i += 1) {
    const day = new Date(`${date}T12:00:00Z`);
    day.setUTCDate(day.getUTCDate() + 1);
    date = day.toISOString().slice(0, 10);
    weeks.push(week(date, { 'Back Squat': [DONE(60 + i, 5)] }));
  }
  const state = { settings: { weightUnit: 'kg' }, weeks: Object.fromEntries(weeks.map((entry, index) => [String(index + 1), entry])) };
  const index = buildRecordIndex(state);
  assert.equal(index.allEvents.length, 64, 'every post-baseline improvement is kept');
  assert.equal(index.feed.length, 60, 'the presentation feed stays bounded');
  const earlyRange = resolveRange('custom', '2025-01-01', { startISO: '2025-01-01', endISO: '2025-01-07' });
  const story = buildProgressOverview(state, { range: earlyRange, previous: null, todayISO: '2025-01-07' });
  assert.ok(story.series.some((point) => point.prEvents.length > 0),
    'a historical range still sees its PR markers even with >60 later events');
  const earlyComparison = buildPeriodComparison(state, {
    todayISO: '2025-01-20',
    a: { id: 'a', kind: 'range', startISO: '2025-01-01', endISO: '2025-01-10' },
    b: { id: 'b', kind: 'range', startISO: '2025-01-11', endISO: '2025-01-20' },
  });
  assert.ok(earlyComparison.a.prCount > 0, 'period comparison does not lose early PR events to the feed limit');
  assert.ok(earlyComparison.b.prCount > 0);
});
