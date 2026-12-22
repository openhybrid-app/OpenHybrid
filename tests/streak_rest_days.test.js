// ==========================================
// STREAK REST DAYS + PENDING TODAY
//
// A program's planned rest day must be NEUTRAL: following the plan can never
// break a streak. Today is pending until it is logged, so the streak runs
// through yesterday instead of collapsing to 0 every morning. Unknown history
// is not rest, so missing data can never invent a streak.
// ==========================================
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { computeStreak } from '../js/home/dashboard-model.js';
import { reconcileStreakFreezes, streakRiskLine } from '../js/brain/streak.js';
import { isPlannedRestDay } from '../js/metrics/streak-calendar.js';
import { weekdayKeyOf } from '../js/analytics/weekly-aggregate.js';
import { startOfProgramWeek } from '../js/dates.js';

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

// 2026-06-29 is a Monday.
const MON = '2026-06-29';
const TUE = '2026-06-30';
const WED = '2026-07-01';
const THU = '2026-07-02';
const FRI = '2026-07-03';
const SAT = '2026-07-04';
const SUN = '2026-07-05';

function makeProgram(trainingDays) {
  const days = {};
  for (const day of DAYS) {
    days[day] = trainingDays.includes(day)
      ? { title: `${day} session`, lifts: ['Back Squat'] }
      : { title: 'Rest', lifts: [], runs: 'Rest' };
  }
  return { id: 'prog_test', name: 'Test Program', totalWeeks: 12, days };
}

function makeState({ program = null, logged = [], startedAt = '2026-06-01T00:00:00.000Z' } = {}) {
  const weeks = {};
  logged.forEach((date, index) => {
    const day = weekdayKeyOf(date);
    weeks[String(index + 1)] = {
      lifts: { [day]: { 'Back Squat': [{ w: 100, r: 5, c: true }] } },
      runs: {},
      dates: { [day]: date },
    };
  });
  return {
    currentWeek: '1',
    activeProgramId: program?.id || null,
    customPrograms: program ? [program] : [],
    activations: program ? [{ id: 'act_test', programId: program.id, startedAt, status: 'active' }] : [],
    weeks,
    streakFreezes: { available: 1, used: [], earnedTier: 0 },
  };
}

function streak(state, todayISO) {
  return computeStreak(state.weeks, DAYS, state, todayISO);
}

test('a planned rest day between sessions is neutral (not counted, not breaking)', () => {
  const program = makeProgram(['mon', 'fri']);
  const state = makeState({ program, logged: [MON, FRI] });
  const result = streak(state, SAT);
  assert.equal(result.current, 2, 'Mon + Fri survive Tue/Wed/Thu rest and Sat rest today');
  assert.equal(result.longest, 2);
});

test('three sessions separated by planned rest count as a three-session streak', () => {
  const program = makeProgram(['mon', 'wed', 'fri']);
  const state = makeState({ program, logged: [MON, WED, FRI] });
  const result = streak(state, SUN);
  assert.equal(result.current, 3);
  assert.equal(result.longest, 3);
});

test('today unlogged is pending: the streak runs through yesterday', () => {
  const program = makeProgram(['mon', 'fri']);
  const state = makeState({ program, logged: [MON] });
  // Friday is a planned training day that has not been logged yet. The old rule
  // returned 0 here; the streak should still show Monday's session.
  assert.equal(streak(state, FRI).current, 1);
});

test('a missed planned training day breaks the streak', () => {
  const program = makeProgram(['mon', 'fri']);
  const state = makeState({ program, logged: [MON] });
  // Saturday is rest, so Friday is a completed planned day that was missed.
  assert.equal(streak(state, SAT).current, 0);
  assert.equal(streak(state, SAT).longest, 1);
});

test('a missed planned day also breaks the longest run', () => {
  const program = makeProgram(['mon', 'wed', 'fri']);
  const state = makeState({ program, logged: [MON, FRI] });
  // Wednesday was planned and missed, so Mon and Fri are two separate runs.
  assert.equal(streak(state, SUN).longest, 1);
});

test('a session moved away makes the source weekday rest', () => {
  const program = makeProgram(['mon', 'wed']);
  const state = makeState({ program, logged: [MON] });
  state.weekSchedule = { [startOfProgramWeek(WED)]: { wed: SAT } };

  assert.equal(isPlannedRestDay(state, WED), true, 'the moved-away weekday is rest');
  assert.equal(isPlannedRestDay(state, SAT), false, 'the target date owns the session');
});

test('a moved session keeps a streak alive across its original weekday', () => {
  const program = makeProgram(['mon', 'wed']);
  const base = makeState({ program, logged: [MON, SAT] });

  // Without the move, Wednesday is a planned-but-missed day between Mon and Sat.
  assert.equal(streak(base, SUN).longest, 1);

  const moved = makeState({ program, logged: [MON, SAT] });
  moved.weekSchedule = { [startOfProgramWeek(WED)]: { wed: SAT } };
  const result = streak(moved, SUN);
  assert.equal(result.current, 2);
  assert.equal(result.longest, 2);
});

test('unknown activation history is conservative, never treated as rest', () => {
  const program = makeProgram(['mon', 'fri']);
  const withActivation = makeState({ program, logged: [MON, FRI] });
  assert.equal(streak(withActivation, SAT).longest, 2);

  const noActivation = makeState({ program, logged: [MON, FRI] });
  noActivation.activations = [];
  assert.equal(streak(noActivation, SAT).longest, 1, 'a gap without proof of rest still breaks');
});

test('a run-only planned day is training, not rest', () => {
  const program = {
    id: 'prog_run',
    name: 'Run Program',
    totalWeeks: 12,
    days: {
      mon: { title: 'Rest', lifts: [], runs: 'Rest' },
      tue: { title: 'Rest', lifts: [], runs: 'Rest' },
      wed: { title: 'Easy 5k', lifts: [], runs: '5k easy' },
      thu: { title: 'Rest', lifts: [], runs: 'Rest' },
      fri: { title: 'Rest', lifts: [], runs: 'Rest' },
      sat: { title: 'Rest', lifts: [], runs: 'Rest' },
      sun: { title: 'Rest', lifts: [], runs: 'Rest' },
    },
  };
  const state = makeState({ program });
  assert.equal(isPlannedRestDay(state, WED), false);
  assert.equal(isPlannedRestDay(state, TUE), true);
});

test('a freeze is never spent on a planned rest day', () => {
  const program = makeProgram(['mon', 'fri']);
  const state = makeState({ program, logged: [MON] });
  // Today is Wednesday; yesterday (Tuesday) is a planned rest day.
  const result = reconcileStreakFreezes(state, DAYS, WED);
  assert.equal(result.froze, false);
  assert.equal(state.streakFreezes.available, 1);
  assert.deepEqual(state.streakFreezes.used, []);
});

test('a freeze still covers a missed planned day', () => {
  const program = makeProgram(['mon', 'tue', 'fri']);
  const state = makeState({ program, logged: [MON] });
  // Today is Wednesday; yesterday (Tuesday) was planned and missed.
  const result = reconcileStreakFreezes(state, DAYS, WED);
  assert.equal(result.froze, true);
  assert.equal(result.frozeDate, TUE);
  assert.equal(state.streakFreezes.available, 0);
  assert.deepEqual(state.streakFreezes.used, [TUE]);
});

test('the freeze earn tier reads the same rest-aware streak', () => {
  const program = makeProgram(['mon', 'wed', 'fri', 'sun']);
  // Four sessions across two weeks is not a 7-session tier; the old calendar
  // loop could have counted differently.
  const state = makeState({ program, logged: ['2026-06-22', '2026-06-24', '2026-06-26', '2026-06-28'] });
  const result = reconcileStreakFreezes(state, DAYS, '2026-06-28');
  assert.equal(result.earned, false);
  assert.equal(streak(state, '2026-06-28').current, 4);
});

test('streakRiskLine stays silent on a planned rest day and speaks on a training day', () => {
  const restProgram = makeProgram(['mon', 'fri']);
  const restState = makeState({ program: restProgram, logged: [MON] });
  assert.equal(streakRiskLine(restState, { streak: { current: 5 } }, WED), null);

  const trainProgram = makeProgram(['mon', 'wed', 'fri']);
  const trainState = makeState({ program: trainProgram, logged: [MON] });
  const line = streakRiskLine(trainState, { streak: { current: 5 } }, WED);
  assert.ok(line && /5-day streak/.test(line.text));
});

test('computeStreak does not mutate the caller\'s active-date set', () => {
  const program = makeProgram(['mon', 'fri']);
  const state = makeState({ program, logged: [MON, FRI] });
  state.streakFreezes.used = ['2026-06-28']; // a freeze date
  const passed = new Set([MON, FRI]);
  computeStreak(state.weeks, DAYS, state, SAT, passed);
  assert.equal(passed.size, 2);
  assert.equal(passed.has('2026-06-28'), false);
});
