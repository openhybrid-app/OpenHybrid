// @ts-check
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyseProgramDraft, hasConditioning, isDraftProgram, isImportedProgram,
  programEquipmentRequirement, programMuscleSummary, programNextMilestone,
  programWeeklyPattern, projectedMuscleMap,
} from '../js/programs/studio-model.js';
import {
  applyRoutineToProgramDay, freeProgramDays, moveProgramDay,
} from '../js/programs/editor-model.js';
import { buildComparison } from '../js/programs/compare.js';
import { PROGRAM_CATALOG } from '../js/programs/catalog.js';
import {
  browsePlans, defaultBrowseFilters, matchesFilters, programFacts,
  BROWSE_DURATIONS, BROWSE_EMPHASES, BROWSE_FEATURES, BROWSE_SPLITS, DISCOVER_COLLECTIONS,
} from '../js/programs/browse-model.js';
import { planKindLabel, planLibraryGroups } from '../js/programs/plans-home-model.js';

function makeProgram() {
  return {
    id: 'p2', name: 'Test Plan', totalWeeks: 8,
    days: {
      mon: { title: 'Upper', lifts: ['Barbell Bench Press', 'Barbell Row'], runs: 'Rest', desc: '' },
      tue: { title: 'Lower', lifts: ['Back Squat'], runs: 'Rest', desc: '' },
      wed: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
      thu: { title: 'Conditioning', lifts: [], runs: 'Easy 5 km', desc: '' },
      fri: { title: 'Push', lifts: ['Barbell Bench Press'], runs: 'Rest', desc: '' },
      sat: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
      sun: { title: 'Rest', lifts: [], runs: 'Rest', desc: '' },
    },
    weeklyVolModifiers: {
      '1': { sets: 3, reps: 8, intensityLabel: 'Build' },
      '2': { sets: 3, reps: 8, intensityLabel: 'Build' },
      '3': { sets: 2, reps: 8, intensityLabel: 'Deload week' },
      '4': { sets: 4, reps: 6, intensityLabel: 'Peak' },
      '5': { sets: 4, reps: 6, intensityLabel: 'Peak' },
      '6': { sets: 4, reps: 6, intensityLabel: 'Peak' },
      '7': { sets: 4, reps: 6, intensityLabel: 'Peak' },
      '8': { sets: 4, reps: 6, intensityLabel: 'Peak' },
    },
    prescriptions: {
      mon: {
        'Barbell Bench Press': { sets: 4, reps: 8, restSec: 120 },
        'Barbell Row': { sets: 3, reps: 8, restSec: 90 },
      },
      tue: { 'Back Squat': { sets: 4, reps: 8, restSec: 150 } },
      fri: { 'Barbell Bench Press': { sets: 3, reps: 8, restSec: 120 } },
    },
  };
}

test('draft, imported, conditioning and weekly pattern come from authored plan shape only', () => {
  const empty = {
    id: 'draft', name: 'Draft', totalWeeks: 4,
    days: Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d) => [d, { title: 'Rest', lifts: [], runs: 'Rest' }])),
  };
  assert.equal(isDraftProgram(empty), true);
  assert.equal(isDraftProgram(makeProgram()), false);
  assert.equal(isDraftProgram(null), true);
  assert.equal(isImportedProgram({ id: 'i', importedAt: '2026-01-01' }), true);
  assert.equal(isImportedProgram({ id: 'i', source: 'imported' }), true);
  assert.equal(isImportedProgram(makeProgram()), false);

  const program = makeProgram();
  assert.equal(hasConditioning(program), true);
  assert.equal(hasConditioning(empty), false);

  const pattern = programWeeklyPattern(program, '1');
  assert.equal(pattern.length, 7);
  assert.deepEqual(pattern.map((day) => day.short), ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
  assert.deepEqual(pattern.map((day) => day.type), ['strength', 'strength', 'rest', 'running', 'strength', 'rest', 'rest']);
  assert.equal(pattern[0].title, 'Upper');
  assert.equal(pattern[0].sets, 7);
  assert.deepEqual(pattern[0].lifts.map((l) => l.name), ['Barbell Bench Press', 'Barbell Row']);
  assert.equal(pattern[3].run, 'Easy 5 km');
});

test('projected volume, muscle distribution, frequency and equipment carry honest provenance', () => {
  const program = makeProgram();
  const summary = programMuscleSummary(program, '1');
  assert.equal(summary.workingSets, 14);
  assert.equal(summary.exercises, 3);
  assert.equal(summary.deload, false);
  assert.equal(summary.muscles.hasData, true);
  assert.deepEqual(summary.topMuscles.slice(0, 2).map((row) => row.label), ['Chest', 'Quads']);
  assert.ok(summary.directCredits > 0 && summary.indirectCredits > 0);
  assert.equal(projectedMuscleMap(program, '1').muscles.some((m) => m.id === 'chest'), true);

  const inferred = programEquipmentRequirement(program);
  assert.equal(inferred.source, 'inferred');
  assert.deepEqual(inferred.items, ['barbell', 'bench', 'rack']);
  const declared = programEquipmentRequirement({ ...program, equipment: ['dumbbells'] });
  assert.equal(declared.source, 'declared');
  assert.deepEqual(declared.items, ['dumbbells']);
  const none = programEquipmentRequirement({ days: { mon: { lifts: ['Totally Unknown Lift'] } } });
  assert.equal(none.source, 'none');
  assert.deepEqual(none.unknownExercises, ['Totally Unknown Lift']);

  const analysis = analyseProgramDraft(program, { weekKey: '1' });
  assert.equal(analysis.trainingDayCount, 4);
  assert.equal(analysis.restDayCount, 3);
  assert.equal(analysis.totalWorkingSets, 14);
  assert.equal(analysis.repeated.length, 1);
  assert.equal(analysis.repeated[0].name, 'Barbell Bench Press');
  assert.equal(analysis.repeated[0].count, 2);
  assert.equal(analysis.equipment.source, 'inferred');
  assert.ok(analysis.averageMinutes > 0 && analysis.averageMinutes % 5 === 0);
  assert.equal(Array.isArray(analysis.errors), true);
  assert.equal(analysis.weekSummaries.length, 8);
  assert.equal(analysis.weekSummaries[2].label, 'Deload week');
  assert.ok(analysis.weekSummaries[3].totalPrescribedSets > 0);
  const deload = analyseProgramDraft(program, { weekKey: '3' });
  assert.equal(deload.muscle.deload, true);
});

test('draft analysis refuses empty plans; milestones name authored deloads, phases and the final week', () => {
  const empty = {
    id: 'draft', name: 'Draft', totalWeeks: 4,
    days: Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d) => [d, { title: 'Rest', lifts: [], runs: 'Rest' }])),
  };
  const emptyAnalysis = analyseProgramDraft(empty);
  assert.equal(emptyAnalysis.trainingDayCount, 0);
  assert.equal(emptyAnalysis.errors.some((issue) => /at least one training day/i.test(issue.message)), true);

  const program = makeProgram();
  assert.deepEqual(programNextMilestone(program, 1), { label: 'Deload in 2 weeks · Week 3', week: 3, kind: 'deload' });
  assert.equal(programNextMilestone(program, 8).kind, 'final');
  const phaseOnly = makeProgram();
  delete phaseOnly.weeklyVolModifiers['3'].intensityLabel;
  phaseOnly.weeklyVolModifiers['1'] = { sets: 3, reps: 8, intensityLabel: 'Build' };
  phaseOnly.weeklyVolModifiers['2'] = { sets: 4, reps: 6, intensityLabel: 'Peak' };
  assert.equal(programNextMilestone({ ...phaseOnly, days: { mon: { lifts: ['Barbell Bench Press'] } } }, 1).kind, 'phase');
  assert.equal(programNextMilestone(program, 5).kind, 'end');
});

test('editor day move/swap/duplicate helpers preserve prescriptions and rest slots', () => {
  const program = makeProgram();
  assert.deepEqual(freeProgramDays(program), ['wed', 'sat', 'sun']);
  // Move Upper into a rest day: the target takes the session and its targets.
  assert.equal(moveProgramDay(program, 'mon', 'wed'), true);
  assert.equal(program.days.wed.title, 'Upper');
  assert.deepEqual(program.days.wed.lifts, ['Barbell Bench Press', 'Barbell Row']);
  assert.equal(program.prescriptions.wed['Barbell Bench Press'].sets, 4);
  assert.equal(program.days.mon.lifts.length, 0);
  assert.equal(program.days.mon.title, 'Rest');
  assert.equal(program.prescriptions.mon, undefined);
  // Swapping two training days swaps whole sessions and targets.
  assert.equal(moveProgramDay(program, 'tue', 'fri'), true);
  assert.equal(program.days.tue.title, 'Push');
  assert.equal(program.days.fri.title, 'Lower');
  assert.equal(program.prescriptions.tue['Barbell Bench Press'].sets, 3);
  assert.equal(program.prescriptions.fri['Back Squat'].sets, 4);
  assert.equal(moveProgramDay(program, 'tue', 'tue'), false);
  assert.equal(moveProgramDay(program, 'wed', 'bad-day'), false);

  const routine = {
    id: 'rtn_1', name: 'Express', days: { mon: { title: 'Express', lifts: ['Push-Up', 'Goblet Squat'] } },
    prescriptions: { mon: { 'Push-Up': { sets: 3, reps: 10 } } },
  };
  assert.equal(applyRoutineToProgramDay(program, routine, 'sat'), true);
  assert.equal(program.days.sat.title, 'Express');
  assert.deepEqual(program.days.sat.lifts, ['Push-Up', 'Goblet Squat']);
  assert.equal(program.prescriptions.sat['Push-Up'].sets, 3);
  assert.equal(applyRoutineToProgramDay(program, { id: 'empty', days: { mon: { lifts: [] } } }, 'sun'), false);
});

test('compare adds weekly pattern, exercise selection, muscle volume and progression, and admits unknowns', () => {
  const cmp = buildComparison(PROGRAM_CATALOG[0], PROGRAM_CATALOG[1]);
  assert.deepEqual(cmp.rows.map((row) => row.label), [
    'Length', 'Frequency', 'Session', 'Time cost', 'Set volume', 'Level', 'Equipment',
    'Weekly pattern', 'Exercise selection', 'Weekly muscle volume', 'Progression',
  ]);
  assert.match(cmp.rows.find((row) => row.label === 'Weekly pattern').a, /Mon |—/);
  assert.match(cmp.rows.find((row) => row.label === 'Exercise selection').b, /Bench Press|No lifts specified/);
  assert.match(cmp.rows.find((row) => row.label === 'Weekly muscle volume').a, /Biceps|Triceps|Not mapped/);
  assert.match(cmp.rows.find((row) => row.label === 'Progression').a, /progression|Not specified/i);
  assert.equal(cmp.rows.find((row) => row.label === 'Weekly pattern').wide, true);

  const blank = buildComparison({ name: 'A', days: {} }, { name: 'B', days: {} });
  assert.equal(blank.rows.find((row) => row.label === 'Length').a, '—');
  assert.equal(blank.rows.find((row) => row.label === 'Weekly muscle volume').a, 'Not mapped');
  assert.equal(blank.rows.find((row) => row.label === 'Progression').b, 'Not specified');
  assert.equal(blank.metrics.length, 0);
});

test('Discover facets, collections and row facts classify honestly', () => {
  const homePlan = {
    id: 'home_full', name: 'Beginner Full Body Home', category: 'hypertrophy', difficulty: 'beginner',
    durationWeeks: 4, sessionsPerWeek: 3, equipment: ['dumbbells'],
    sessionDurationMinutes: { min: 25, max: 35 },
    days: {
      mon: { title: 'Full body', lifts: ['Goblet Squat'], runs: 'Rest' },
      wed: { title: 'Full body', lifts: ['Dumbbell Bench Press'], runs: 'Rest' },
      fri: { title: 'Full body', lifts: ['Dumbbell Row'], runs: 'Rest' },
    },
  };
  const facts = programFacts(homePlan);
  assert.equal(facts.weeks, 4);
  assert.equal(facts.daysPerWeek, 3);
  assert.equal(facts.split, 'full_body');
  assert.equal(facts.splitLabel, 'Full body');
  assert.equal(facts.emphasis, 'hypertrophy');
  assert.equal(facts.sessionMinutes, 30);
  assert.equal(facts.homeFriendly, true);
  assert.equal(facts.timeEfficient, true);
  assert.equal(BROWSE_SPLITS.some((item) => item.id === 'full_body'), true);
  assert.equal(BROWSE_EMPHASES.some((item) => item.id === 'hypertrophy'), true);
  assert.equal(BROWSE_DURATIONS.find((item) => item.id === 'short').matches(30), true);
  assert.equal(BROWSE_FEATURES.find((item) => item.id === 'home').test(homePlan, facts), true);

  const state = { settings: {}, customPrograms: [], routines: [], programLibrary: { bookmarks: [], completions: [], recentlyViewed: [] } };
  const base = defaultBrowseFilters(state);
  for (const [key, value] of [['split', 'full_body'], ['emphasis', 'hypertrophy'], ['duration', 'short'], ['feature', 'time_efficient'], ['feature', 'home'], ['collection', 'home']]) {
    assert.equal(matchesFilters(state, homePlan, { ...base, [key]: value }), true, `${key}=${value} should match`);
  }
  assert.equal(matchesFilters(state, homePlan, { ...base, split: 'ppl' }), false);
  assert.equal(matchesFilters(state, homePlan, { ...base, duration: 'long' }), false);
  const result = browsePlans(state, { ...base, collection: 'home' }, { catalog: [homePlan], sort: 'az' });
  assert.deepEqual(result.library.map((p) => p.id), ['home_full']);
  assert.equal(DISCOVER_COLLECTIONS.some((c) => c.id === 'time_efficient' && c.test(homePlan, facts)), true);
});

test('Plans home flags drafts, imported and favourite plans without merging them', () => {
  const draft = { id: 'd', name: 'Draft', totalWeeks: 4, days: {} };
  const imported = { id: 'i', name: 'Imported', totalWeeks: 4, days: { mon: { lifts: ['Bench Press'] } }, importedAt: '2026-01-01' };
  const state = {
    activeProgramId: null,
    customPrograms: [draft, imported],
    routines: [],
    programLibrary: { bookmarks: [PROGRAM_CATALOG[0].id], completions: [], recentlyViewed: [] },
  };
  const groups = planLibraryGroups(state);
  const draftRow = groups.rows.find((row) => row.program.id === 'd');
  const importedRow = groups.rows.find((row) => row.program.id === 'i');
  const savedRow = groups.rows.find((row) => row.program.id === PROGRAM_CATALOG[0].id);
  assert.equal(draftRow.draft, true);
  assert.equal(planKindLabel(draftRow), 'Draft');
  assert.equal(importedRow.imported, true);
  assert.equal(planKindLabel(importedRow), 'Imported');
  assert.equal(savedRow.saved, true);
  assert.equal(savedRow.favourite, true);
  assert.equal(planKindLabel(savedRow), 'Saved');
});
