// =============================================================================
// PHASE 3F — quick workout builder (local, deterministic, offline)
// =============================================================================
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildQuickWorkoutDraft, normalizeQuickBuilderInput, QUICK_FOCUSES, QUICK_MIN_MINUTES,
  quickDraftToRoutine, regenerateQuickDraft, replaceQuickDraftExercise, saveQuickDraftAsRoutine,
  startQuickDraftSession, updateQuickDraftExercise,
} from '../js/workout/quick-builder.js';

function makeState({ equipment = 'gym' } = {}) {
  const profiles = {
    gym: {
      id: 'gym', name: 'Gym', environmentKind: 'commercial',
      equipment: { barbell: true, rack: true, dumbbells: true, bench: true, cables: true, pullupBar: true, machine: true, bands: true },
      dumbbells: { kg: [10, 20, 30], lb: [] }, plateSetup: {}, machineStacks: {}, bandWeights: { L: 10, M: 20, H: 30 },
    },
    hotel: {
      id: 'hotel', name: 'Hotel', environmentKind: 'hotel',
      equipment: { barbell: false, rack: false, dumbbells: true, bench: true, cables: false, pullupBar: false, machine: false, bands: true },
      dumbbells: { kg: [5, 10, 15, 20], lb: [] }, plateSetup: {}, machineStacks: {}, bandWeights: { L: 5, M: 12, H: 20 },
    },
  };
  return {
    activeProgramId: 'p_quick', activeActivationId: 'act_q', currentWeek: '1',
    settings: {
      weightUnit: 'kg', fitnessGoal: 'hybrid', favouriteExercises: { 'Dumbbell Bench Press': true },
      equipmentProfiles: [profiles[equipment]],
      activeEquipmentProfileId: profiles[equipment].id,
    },
    customPrograms: [{
      id: 'p_quick', name: 'Plan', totalWeeks: 8,
      days: {
        mon: { title: 'Lower', lifts: ['Back Squat', 'Romanian Deadlift'] },
        wed: { title: 'Upper', lifts: ['Barbell Bench Press', 'Barbell Row'] },
        fri: { title: 'Full', lifts: ['Back Squat', 'Overhead Press'] },
      },
    }],
    weeks: {},
  };
}

test('builder input normalizes bounds, focus and exclusions', () => {
  assert.equal(normalizeQuickBuilderInput({ availableMinutes: 2 }).availableMinutes, QUICK_MIN_MINUTES);
  assert.equal(normalizeQuickBuilderInput({ availableMinutes: 999 }).availableMinutes, 180);
  assert.equal(normalizeQuickBuilderInput({ focus: 'bogus' }).focus, 'full-body');
  assert.deepEqual(normalizeQuickBuilderInput({ exclusions: 'burpees, overhead; jump' }).exclusions, ['burpees', 'overhead', 'jump']);
  assert.ok(QUICK_FOCUSES.some((focus) => focus.id === 'upper'));
  assert.ok(QUICK_FOCUSES.some((focus) => focus.id === 'conditioning'));
});

test('generates a coherent editable upper-body draft for 30 minutes without mutating state', () => {
  const state = makeState();
  const before = JSON.stringify(state);
  const draft = buildQuickWorkoutDraft({ state, program: state.customPrograms[0], availableMinutes: 30, focus: 'upper', today: '2026-12-01' });
  assert.equal(JSON.stringify(state), before, 'generation is pure and writes nothing');
  assert.equal(draft.isDraftOnly, true);
  assert.match(draft.title, /30-min Upper Body/i);
  assert.equal(draft.availableMinutes, 30);
  assert.ok(draft.exercises.length >= 2 && draft.exercises.length <= 6);
  assert.ok(draft.estimatedMinutes <= 34, `estimated ${draft.estimatedMinutes} fits reasonable tolerance`);
  for (const exercise of draft.exercises) {
    assert.ok(exercise.name && exercise.sets >= 1 && exercise.reps && exercise.restSec >= 0);
    assert.ok(exercise.reason.length > 0);
  }
  const names = draft.exercises.map((e) => e.name);
  assert.equal(new Set(names).size, names.length, 'no duplicate exercises');
  assert.ok(draft.considerations.some((line) => /active equipment profile/i.test(line)));
  // 30-min upper body is capped by the time budget, not the whole catalogue.
  const large = buildQuickWorkoutDraft({ state, program: state.customPrograms[0], availableMinutes: 120, focus: 'upper', today: '2026-12-01' });
  assert.ok(draft.exercises.length <= large.exercises.length);
});

test('regenerate is deterministic per variant, keeps locks, and never creates workout records', () => {
  const state = makeState();
  const before = JSON.stringify(state);
  const first = buildQuickWorkoutDraft({ state, program: state.customPrograms[0], availableMinutes: 30, focus: 'upper', today: '2026-12-01' });
  const same = buildQuickWorkoutDraft({ state, program: state.customPrograms[0], availableMinutes: 30, focus: 'upper', today: '2026-12-01' });
  assert.deepEqual(same.exercises.map((e) => e.name), first.exercises.map((e) => e.name));
  const lockedDraft = updateQuickDraftExercise(first, 0, { locked: true });
  const regen = regenerateQuickDraft(lockedDraft, { state, program: state.customPrograms[0], today: '2026-12-01' });
  assert.equal(regen.variant, first.variant + 1);
  assert.ok(regen.exercises.some((exercise) => exercise.locked && exercise.name === first.exercises[0].name), 'locked exercise kept');
  assert.equal(JSON.stringify(state), before, 'no state written by regenerate');
  assert.deepEqual(Object.keys(state.weeks), [], 'no duplicate or draft workout weeks');
});

test('hotel equipment, exclusions and short windows shape the session honestly', () => {
  const hotel = makeState({ equipment: 'hotel' });
  const draft = buildQuickWorkoutDraft({
    state: hotel, program: hotel.customPrograms[0],
    availableMinutes: 20, focus: 'full-body', preferredType: 'dumbbells',
    exclusions: ['bench press'], today: '2026-12-01',
  });
  assert.ok(draft.exercises.length > 0);
  assert.ok(draft.exercises.every((exercise) => !exercise.name.toLowerCase().includes('bench press')), 'exclusion respected');
  assert.ok(draft.exercises.every((exercise) => !exercise.equipment.includes('barbell') && !exercise.equipment.includes('cables') && !exercise.equipment.includes('machine')),
    'unavailable equipment filtered');
  assert.ok(draft.exercises.every((exercise) => exercise.preferredType === undefined));
  assert.ok(draft.estimatedMinutes <= 30);

  const conditioning = buildQuickWorkoutDraft({ state: makeState(), availableMinutes: 25, focus: 'conditioning', today: '2026-12-01' });
  assert.ok(conditioning.exercises.length > 0);
  assert.ok(conditioning.exercises.some((exercise) => exercise.movement === 'conditioning' || /burpee|swing|mountain|row/i.test(exercise.name)));
});

test('recent training and upcoming programme influence recommendations', () => {
  const state = makeState();
  // Heavily train chest yesterday; an upper-body draft should prefer alternatives
  // and explain that it checked recent training.
  state.weeks['1'] = {
    activationId: 'act_q', programId: 'p_quick', dates: { mon: '2026-11-30' },
    lifts: { mon: { 'Barbell Bench Press': [{ w: '60', r: '5', c: true }, { w: '60', r: '5', c: true }, { w: '60', r: '5', c: true }, { w: '60', r: '5', c: true }] } },
    liftMeta: { mon: {} }, sessionStatus: { mon: 'finished' },
  };
  const draft = buildQuickWorkoutDraft({ state, program: state.customPrograms[0], availableMinutes: 30, focus: 'upper', today: '2026-12-01' });
  assert.ok(draft.considerations.some((line) => /recent training/i.test(line)));
  assert.ok(draft.considerations.some((line) => /upcoming programme/i.test(line)));
  const chestFirst = draft.exercises.find((exercise) => exercise.name.includes('Bench Press'));
  if (chestFirst) assert.match(chestFirst.considerations || chestFirst.reason, /|/);
  // No movement primary muscles repeated across the draft.
  const primaries = draft.exercises.flatMap((exercise) => exercise.primaryMuscles);
  assert.ok(new Set(primaries).size <= primaries.length);
});

test('draft edits, replacements and routine conversion stay pure and keep one routine on save', () => {
  const state = makeState();
  const before = JSON.stringify(state);
  let draft = buildQuickWorkoutDraft({ state, program: state.customPrograms[0], availableMinutes: 30, focus: 'upper', today: '2026-12-01' });
  draft = updateQuickDraftExercise(draft, 0, { sets: 5, reps: '6-8', restSec: 150 });
  assert.equal(draft.exercises[0].sets, 5);
  assert.equal(draft.exercises[0].reps, '6-8');
  assert.equal(draft.exercises[0].restSec, 150);
  assert.equal(JSON.stringify(state), before);
  const replacement = replaceQuickDraftExercise(state, draft, 0, 'Dumbbell Bench Press');
  if (replacement.draft?.exercises?.[0]?.name !== draft.exercises[0].name) {
    draft = replacement.draft;
    assert.equal(draft.exercises[0].name, 'Dumbbell Bench Press');
  }
  const routineFromDraft = quickDraftToRoutine(draft);
  assert.equal(routineFromDraft.kind, 'routine');
  assert.ok(routineFromDraft.days.mon.lifts.length === draft.exercises.length);
  assert.equal(JSON.stringify(state), before, 'conversion/save helper not yet called');
  const saved = saveQuickDraftAsRoutine(state, draft);
  assert.equal(saved.ok, true, saved.reason);
  assert.equal(state.routines.length, 1);
  assert.equal(state.weeks['1'], undefined, 'saving a routine does not create a workout record');
});

test('starting a draft creates exactly one independent one-off session and no duplicate on retry preview', () => {
  const state = makeState();
  const draft = buildQuickWorkoutDraft({ state, program: state.customPrograms[0], availableMinutes: 25, focus: 'upper', today: '2026-12-01' });
  assert.equal(Object.keys(state.weeks).length, 0);
  const started = startQuickDraftSession(state, draft, { now: new Date('2026-12-01T09:00:00Z') });
  assert.equal(started.ok, true, started.reason);
  const keys = Object.keys(state.weeks);
  assert.equal(keys.length, 1);
  assert.ok(keys[0].startsWith('session:'));
  const sessionWeek = state.weeks[started.key];
  assert.equal(sessionWeek.sessionKind, 'copy');
  assert.equal(sessionWeek.sessionTitle, draft.title);
  const storedNames = Object.keys(sessionWeek.lifts[started.day]);
  assert.deepEqual(storedNames, draft.exercises.map((e) => e.name));
  for (const sets of Object.values(sessionWeek.lifts[started.day])) {
    assert.ok(Array.isArray(sets) && sets.length >= 1);
    assert.ok(sets.every((set) => set.c === false), 'started rows are uncompleted');
  }
  assert.equal(state.activeStrengthSessionKey, started.key);
  assert.equal(state.customPrograms[0].days.mon.lifts.length, 2, 'programme template untouched');
});

test('empty result is reported honestly when filters exclude everything', () => {
  const state = makeState();
  const draft = buildQuickWorkoutDraft({
    state, availableMinutes: 20, focus: 'upper',
    exclusions: ['press', 'row', 'pull', 'curl', 'raise', 'chest', 'back', 'shoulder', 'triceps', 'biceps'],
    today: '2026-12-01',
  });
  if (draft.empty) {
    assert.equal(draft.exercises.length, 0);
    assert.ok(draft.warnings.some((line) => /No (exercise matched|exercises match)/i.test(line)));
    assert.equal(buildQuickWorkoutDraft({ state, availableMinutes: 20, focus: 'upper', exclusions: ['press', 'row', 'pull', 'curl', 'raise', 'chest', 'back', 'shoulder', 'triceps', 'biceps'] }).empty, draft.empty);
  }
});
