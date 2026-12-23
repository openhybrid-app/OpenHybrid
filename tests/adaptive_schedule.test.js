// =============================================================================
// PHASE 3A — adaptive scheduling model regression matrix
// =============================================================================
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  applySchedulePlan, buildAdaptiveWeekPlan, buildMissedOptions, effectiveDateForSlot,
  findMissedSessions, normalizeSchedulePreferences, previewSchedulePlan, restoreAdaptiveScheduleSnapshot,
  rotatedSlotDates, suggestMissedPlan, validateSchedulePreferences, writeSchedulePreferences,
} from '../js/schedule/adaptive.js';

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

function program(overrides = {}) {
  return {
    id: 'p_adaptive', name: 'Adaptive Plan', totalWeeks: 8,
    days: {
      mon: { title: 'Upper A', desc: 'Bench Press 4x6', lifts: ['Bench Press'], runs: 'Rest' },
      tue: { title: 'Easy Run', desc: '', lifts: [], runs: 'Easy 5k' },
      wed: { title: 'Lower A', desc: 'Back Squat 4x5', lifts: ['Back Squat'], runs: 'Rest' },
      thu: { title: 'Upper B', desc: 'Barbell Row 4x8', lifts: ['Barbell Row'], runs: 'Rest' },
      fri: { title: 'Lower B', desc: 'Deadlift 3x5', lifts: ['Deadlift'], runs: 'Rest' },
      sat: { title: 'Long Run', desc: '', lifts: [], runs: 'Long 10k' },
      sun: { title: 'Rest', desc: '', lifts: [], runs: 'Rest' },
    },
    weeklyVolModifiers: Object.fromEntries(Array.from({ length: 8 }, (_, i) => [String(i + 1), { sets: 4, reps: '6' }])),
    ...overrides,
  };
}

function stateFor({ week = '1', weekStartedAt = '2026-11-23', prefs = {}, weeks = {}, extra = {} } = {}) {
  const baseWeek = {
    activationId: 'act_p3', programId: 'p_adaptive',
    lifts: {}, liftMeta: {}, sessionStatus: {}, sessionSummary: {}, dates: {},
  };
  return {
    currentWeek: week,
    activeProgramId: 'p_adaptive',
    activeActivationId: 'act_p3',
    weekStartedAt,
    settings: { schedulePreferences: prefs },
    weeks: {
      ...weeks,
      [week]: { ...baseWeek, ...(weeks[week] || {}) },
    },
    ...extra,
  };
}

function loggedSet(w = 40, r = 8) {
  return { w: String(w), r: String(r), c: true };
}

test('schedule preferences normalize bounded days and commitments and validate conflicts', () => {
  const prefs = normalizeSchedulePreferences({
    scheduleType: 'rotating',
    preferredDays: ['mon', 'mon', 'bogus', 'wed'],
    unavailableDays: ['sun', 'nope'],
    recoveryDays: ['sat', 'sat'],
    rotatingOffset: 10,
    fixedCommitments: [
      { id: 'race', day: 'sat', label: '  Weekend race  ' },
      { id: 'bad', day: 'funday', label: 'Nope' },
      { id: 'empty', day: 'mon', label: '   ' },
    ],
  });
  assert.deepEqual(prefs.preferredDays, ['mon', 'wed']);
  assert.deepEqual(prefs.unavailableDays, ['sun']);
  assert.deepEqual(prefs.recoveryDays, ['sat']);
  assert.equal(prefs.rotatingOffset, 3);
  assert.deepEqual(prefs.fixedCommitments, [{ id: 'race', day: 'sat', label: 'Weekend race' }]);

  const invalid = validateSchedulePreferences({ preferredDays: ['sun'], unavailableDays: ['sun'] });
  assert.equal(invalid.ok, false);
  assert.match(invalid.errors.join(' '), /Every preferred training day is marked unavailable/);
});

test('4 lifting sessions squeezed into 3 available days surfaces a conflict and respects fixed runs', () => {
  const prog = program();
  const state = stateFor({
    prefs: {
      scheduleType: 'hybrid',
      preferredDays: ['mon', 'wed', 'fri'],
      unavailableDays: ['tue', 'thu', 'sat', 'sun'],
      recoveryDays: ['sun'],
    },
  });
  const plan = buildAdaptiveWeekPlan({ state, program: prog, weekNumber: 1, today: '2026-11-23' });
  const byDay = Object.fromEntries(plan.slots.map((slot) => [slot.day, slot]));
  assert.equal(byDay.tue.fixed, true, 'programmed run is fixed');
  assert.equal(byDay.sat.fixed, true, 'long run is fixed');
  assert.equal(byDay.mon.fixed, false, 'lifting day is flexible');
  assert.equal(byDay.thu.unavailable, true);
  assert.ok(plan.conflicts.some((conflict) => conflict.code === 'squeezed'), '4 flexible lifts in 3 available days flagged');
  assert.ok(plan.conflicts.some((conflict) => conflict.code === 'unavailable-day'));
});

test('a missed lower-body workout before a fixed long run keeps the run anchored', () => {
  const prog = program();
  const state = stateFor({ prefs: { scheduleType: 'hybrid', recoveryDays: ['sun'] } });
  const missed = findMissedSessions({ state, program: prog, today: '2026-11-26' }); // Thursday
  const lower = missed.sessions.find((session) => session.day === 'wed');
  assert.ok(lower, 'Wednesday lower-body session is missed');
  assert.equal(lower.date, '2026-11-25');
  const options = buildMissedOptions({ state, program: prog, session: lower, today: '2026-11-26' });
  const shift = options.find((option) => option.id === 'shift-remaining');
  assert.equal(shift.available, true);
  assert.ok(shift.preview.changes.length > 0);
  const runUntouched = shift.preview.changes.every((change) => change.day !== 'sat');
  assert.equal(runUntouched, true, 'fixed Saturday long run is never moved');
  assert.ok(shift.preview.notes.some((note) => /Long Run stays fixed on 2026-11-28/.test(note)));
  const skip = options.find((option) => option.id === 'skip');
  assert.match(skip.preview.summary, /progression will not advance/);
});

test('a fixed weekend race is a fixed commitment: missed session offers keep-only and cannot move', () => {
  const prog = program({
    days: {
      ...program().days,
      sat: { title: 'Saturday Lift', desc: 'Squat 3x5', lifts: ['Back Squat'], runs: 'Rest' },
    },
  });
  const state = stateFor({
    prefs: { fixedCommitments: [{ id: 'race', day: 'sat', label: 'Weekend 10K race' }] },
  });
  // Saturday is after Thursday; make the missed session Saturday in the past:
  // pretend today is Sunday 2026-11-29.
  const missed = findMissedSessions({ state, program: prog, today: '2026-11-29' });
  const sat = missed.sessions.find((session) => session.day === 'sat');
  assert.ok(sat, 'Saturday commitment missed');
  assert.equal(sat.fixed, true);
  assert.equal(sat.fixedReason, 'Fixed commitment: Weekend 10K race');
  const options = buildMissedOptions({ state, program: prog, session: sat, today: '2026-11-29' });
  assert.equal(options.length, 1);
  assert.equal(options[0].id, 'continue');
  assert.match(options[0].preview.summary, /Fixed activities are not silently moved/);
});

test('several missed sessions each get options; shifting preserves sequence and logged history', () => {
  // Four-day plan with open slack days so shifting can actually fit.
  const prog = program({
    days: {
      ...program().days,
      tue: { title: 'Rest', desc: '', lifts: [], runs: 'Rest' },
      thu: { title: 'Rest', desc: '', lifts: [], runs: 'Rest' },
    },
  });
  const state = stateFor({
    prefs: { scheduleType: 'flexible', unavailableDays: [] },
    weeks: {
      '1': {
        lifts: { mon: { 'Bench Press': [loggedSet(60, 6)] } },
        liftMeta: { mon: {} },
        sessionStatus: { mon: 'finished' },
      },
    },
  });
  const found = findMissedSessions({ state, program: prog, today: '2026-11-28' }); // Saturday
  assert.ok(found.sessions.length >= 2, `expected several missed, got ${found.sessions.length}`);
  const wed = found.sessions.find((session) => session.day === 'wed');
  const opts = buildMissedOptions({ state, program: prog, session: wed, today: '2026-11-28' });
  const shift = opts.find((option) => option.id === 'shift-remaining');
  assert.equal(shift.available, true);
  const result = applySchedulePlan(state, prog, { adjustments: shift.adjustments, today: '2026-11-28' });
  assert.equal(result.ok, true, result.reason);
  // Logged Monday workout stays untouched under its original date/key.
  assert.equal(state.weeks['1'].lifts.mon['Bench Press'][0].w, '60');
  assert.equal(state.weeks['1'].sessionStatus.mon, 'finished');
  assert.equal(state.weeks['1'].dates.mon, undefined, 'no date was invented/rewritten on logged work');
  // Undo restores the exact schedule metadata.
  restoreAdaptiveScheduleSnapshot(state, result.snapshot);
  assert.deepEqual(state.weekSchedule, {});
  assert.deepEqual(state.weekScheduleMeta, {});
});

test('complete today moves a missed session to today with preview, reason and undo', () => {
  const prog = program();
  const state = stateFor();
  // Today is Friday (free); Wednesday lower session missed.
  const missed = findMissedSessions({ state, program: prog, today: '2026-11-27' });
  const wed = missed.sessions.find((session) => session.day === 'wed');
  const options = buildMissedOptions({ state, program: prog, session: wed, today: '2026-11-27' });
  // Friday already has a planned session, so complete today is unavailable and explains why.
  const todayOption = options.find((option) => option.id === 'complete-today');
  assert.equal(todayOption.available, false);
  assert.match(todayOption.disabledReason, /already has a scheduled or logged session/i);

  // A free today (Thursday, but move the Thursday plan away first) allows it.
  const state2 = stateFor();
  const prog2 = program({ days: { ...program().days, thu: { title: 'Rest', lifts: [], runs: 'Rest' } } });
  const found2 = findMissedSessions({ state: state2, program: prog2, today: '2026-11-26' });
  const wed2 = found2.sessions.find((session) => session.day === 'wed');
  const opts2 = buildMissedOptions({ state: state2, program: prog2, session: wed2, today: '2026-11-26' });
  const completeToday = opts2.find((option) => option.id === 'complete-today');
  assert.equal(completeToday.available, true);
  assert.equal(completeToday.adjustments[0].date, '2026-11-26');
  const applied = applySchedulePlan(state2, prog2, { adjustments: completeToday.adjustments, today: '2026-11-26' });
  assert.equal(applied.ok, true, applied.reason);
  assert.equal(state2.weekSchedule['2026-11-23'].wed, '2026-11-26');
  assert.equal(effectiveDateForSlot(state2, prog2, 1, 'wed'), '2026-11-26');
});

test('a workout can move across program week boundaries without overwriting next week', () => {
  const prog = program();
  const state = stateFor({ weekStartedAt: '2026-11-23' });
  // Today is Monday of next week; but currentWeek still 1 until advance. Use
  // Friday of week 1 as the missed session and next Sunday as the only free date.
  const prefs = {
    scheduleType: 'flexible',
    unavailableDays: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'],
    recoveryDays: [],
  };
  writeSchedulePreferences(state, prefs);
  const missed = findMissedSessions({ state, program: prog, today: '2026-11-30' });
  const fri = missed.sessions.find((session) => session.day === 'fri');
  assert.ok(fri);
  const options = buildMissedOptions({ state, program: prog, session: fri, today: '2026-11-30' });
  const move = options.find((option) => option.id === 'move-date');
  assert.equal(move.available, true);
  const target = move.targets.find((entry) => entry.date >= '2026-11-30');
  assert.ok(target, 'a target in the following programme/calendar week is offered');
  const adjustment = [{ day: 'fri', weekKey: '1', weekStart: '2026-11-23', action: 'move', date: target.date, from: '2026-11-27', reason: 'Cross-week move' }];
  const preview = previewSchedulePlan({ state, program: prog, adjustments: adjustment, today: '2026-11-30' });
  assert.equal(preview.ok, true);
  assert.match(preview.summary, /2026-11-27 →/);
  const applied = applySchedulePlan(state, prog, { adjustments: adjustment, today: '2026-11-30' });
  assert.equal(applied.ok, true, applied.reason);
  assert.equal(state.weekSchedule['2026-11-23'].fri, target.date);
  // Next week's own session slots are untouched.
  assert.deepEqual(state.weekSchedule['2026-11-30'] || {}, {});
});

test('unfinished session carried into following day offers resume without duplicate record', () => {
  const prog = program();
  const state = stateFor({
    weeks: {
      '1': {
        dates: { wed: '2026-11-25' },
        lifts: { wed: { 'Back Squat': [{ w: '80', r: '5', c: true }, { w: '', r: '', c: false }] } },
        liftMeta: { wed: {} },
        sessionStatus: { wed: 'in_progress' },
      },
    },
  });
  const found = findMissedSessions({ state, program: prog, today: '2026-11-26' });
  const unfinished = found.unfinished.find((session) => session.day === 'wed');
  assert.ok(unfinished, 'unfinished Wednesday workout is carried forward');
  assert.equal(unfinished.carried, true);
  const options = buildMissedOptions({ state, program: prog, session: unfinished, today: '2026-11-26' });
  assert.equal(options[0].id, 'resume');
  assert.match(options[0].preview.summary, /same workout record/);
  assert.match(options[0].preview.summary, /no duplicate session is created/);
  assert.equal(options[0].adjustments.length, 0);
  // Applying resume is not a destructive schedule mutation.
  const result = applySchedulePlan(state, prog, { adjustments: options[0].adjustments, today: '2026-11-26' });
  assert.equal(result.ok, true);
  assert.equal(state.weeks['1'].lifts.wed['Back Squat'][0].w, '80');
});

test('rotating schedule rotates only flexible days and leaves fixed runs anchored', () => {
  const prog = program();
  const prefs = { scheduleType: 'rotating', preferredDays: ['mon', 'wed', 'thu', 'fri'], rotatingOffset: 0 };
  const state = stateFor({ prefs });
  const week1 = rotatedSlotDates({ state, program: prog, weekNumber: 1 });
  const week2 = rotatedSlotDates({ state, program: prog, weekNumber: 2 });
  assert.equal(week1.assignments.tue.fixed, true);
  assert.equal(week1.assignments.tue.date, '2026-11-24', 'fixed Tuesday run stays on Tuesday');
  assert.equal(week2.assignments.tue.date, '2026-12-01', 'week 2 fixed run still Tuesday');
  const flexibleDays = ['mon', 'wed', 'thu', 'fri'];
  const w1Dates = flexibleDays.map((day) => week1.assignments[day].date);
  const w2Dates = flexibleDays.map((day) => week2.assignments[day].date);
  assert.notDeepEqual(w1Dates, w2Dates, 'flexible placeholder days rotate in week 2');
  assert.equal(new Set(w1Dates).size, 4, 'no collisions in week 1');
  assert.equal(new Set(w2Dates).size, 4, 'no collisions in week 2');
});

test('skip occurrence never deletes logged sets and suggestion prefers a safe option', () => {
  const prog = program();
  const state = stateFor({
    weeks: { '1': { lifts: { mon: { 'Bench Press': [loggedSet(50, 8)] } }, liftMeta: { mon: {} }, sessionStatus: { mon: 'finished' } } },
    prefs: { scheduleType: 'hybrid', recoveryDays: ['sun'] },
  });
  const missed = findMissedSessions({ state, program: prog, today: '2026-11-26' });
  const wed = missed.sessions.find((session) => session.day === 'wed');
  const suggestion = suggestMissedPlan({ state, program: prog, session: wed, today: '2026-11-26' });
  assert.ok(suggestion && suggestion.optionId);
  const skip = buildMissedOptions({ state, program: prog, session: wed, today: '2026-11-26' }).find((o) => o.id === 'skip');
  const result = applySchedulePlan(state, prog, { adjustments: skip.adjustments, today: '2026-11-26' });
  assert.equal(result.ok, true, result.reason);
  assert.equal(state.weekScheduleMeta['2026-11-23'].wed.status, 'skipped');
  assert.equal(state.weeks['1'].lifts.mon['Bench Press'][0].w, '50', 'logged history preserved');
  const after = findMissedSessions({ state, program: prog, today: '2026-11-26' });
  assert.equal(after.sessions.some((session) => session.day === 'wed'), false, 'skipped session is not reported missed');
});

test('preview rejects moving a fixed activity and past dates (no writes)', () => {
  const prog = program();
  const state = stateFor();
  const badFixed = previewSchedulePlan({
    state, program: prog, today: '2026-11-25',
    adjustments: [{ day: 'tue', weekKey: '1', action: 'move', date: '2026-11-27' }],
  });
  assert.equal(badFixed.ok, false);
  assert.match(badFixed.warnings.join(' '), /fixed activity/);
  const badPast = previewSchedulePlan({
    state, program: prog, today: '2026-11-25',
    adjustments: [{ day: 'wed', weekKey: '1', action: 'move', date: '2026-11-20' }],
  });
  assert.equal(badPast.ok, false);
  assert.match(badPast.warnings.join(' '), /past/);
  assert.deepEqual(state.weekSchedule || {}, {});
});

test('fixed weekly preference keeps authored weekdays', () => {
  const prog = program();
  const state = stateFor({ prefs: { scheduleType: 'fixed', preferredDays: ['mon', 'wed'] } });
  const plan = buildAdaptiveWeekPlan({ state, program: prog, today: '2026-11-23' });
  const wed = plan.slots.find((slot) => slot.day === 'wed');
  assert.equal(wed.date, '2026-11-25');
  assert.ok(wed.reasons.includes('Fixed weekly schedule'));
  assert.ok(DAYS.includes(wed.day));
});
