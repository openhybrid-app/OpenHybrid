// Deterministic, entirely fictional state fixtures for the v1 readiness review.
// Extends the repository's synthetic athlete (scripts/lib/synthetic-athlete.mjs)
// with the seven populated history profiles A–G from tests/user_profiles.test.js.
// No real athlete, health, route, photo or FIT data is read or written.
import { buildSyntheticAthleteState, SYNTHETIC_CLOCK_MS } from '../../../../scripts/lib/synthetic-athlete.mjs';

export const STORAGE_KEY = 'hybrid_engine_v2_state';
export const TIMEZONE = 'Australia/Sydney';
export const BASE_CLOCK_MS = SYNTHETIC_CLOCK_MS; // Monday 30 Nov 2026, 09:00 Sydney

const PROFILE_G_CLOCK_MS = Date.parse('2026-12-06T09:00:00+11:00'); // Sunday
const PROFILE_F_CLOCK_MS = Date.parse('2026-11-25T09:00:00+11:00'); // Wednesday

export function addDays(iso, days) {
  const date = new Date(`${iso}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function weekDates(mondayISO) {
  return Object.fromEntries(
    ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((day, index) => [day, addDays(mondayISO, index)]),
  );
}

function completedSet(weight, reps, rpe = 8) {
  return { w: String(weight), r: String(reps), c: true, tr: String(reps), rpe: String(rpe) };
}

function completedSets(weight, reps, count = 3, rpe = 8) {
  return Array.from({ length: count }, () => completedSet(weight, reps, rpe));
}

function emptyWeek(mondayISO, base, overrides = {}) {
  return {
    activationId: base.activeActivationId,
    programId: base.activeProgramId,
    weekStart: mondayISO,
    dates: {},
    lifts: {},
    liftOrder: {},
    liftMeta: {},
    runs: {},
    runSessions: {},
    notes: {},
    gymRpe: {},
    gymStats: {},
    bodyWeight: {},
    sessionStatus: {},
    sessionSummary: {},
    ...overrides,
  };
}

function completedWeek(mondayISO, base, sessions, { rpe = 8, minutes = '55:00' } = {}) {
  const dates = weekDates(mondayISO);
  const week = emptyWeek(mondayISO, base, { dates });
  for (const [day, entry] of Object.entries(sessions)) {
    const lifts = structuredClone(entry.lifts);
    const order = Object.keys(lifts);
    const count = order.reduce((sum, lift) => sum + lifts[lift].length, 0);
    week.lifts[day] = lifts;
    week.liftOrder[day] = order;
    week.liftMeta[day] = {};
    week.sessionStatus[day] = 'finished';
    week.sessionSummary[day] = {
      plannedSets: count,
      completedSets: count,
      skippedSets: 0,
      plannedRun: false,
      runLogged: false,
      adherencePct: 100,
      modified: false,
      finishedAt: `${dates[day]}T09:00:00+11:00`,
    };
    week.gymStats[day] = { time: minutes, avgHR: '124', maxHR: '154', cals: '420' };
    week.gymRpe[day] = String(rpe);
  }
  return week;
}

/** Profile A: consistent strength trainee — 12 weeks, stable gradual progress. */
function profileA(base) {
  const state = structuredClone(base);
  const program = structuredClone(base.customPrograms[0]);
  program.totalWeeks = 12;
  program.days = {
    mon: { title: 'Full Body A', desc: 'Bench and row.', runs: 'Rest', lifts: ['Barbell Bench Press', 'Barbell Row'] },
    tue: { title: 'Lower Strength', desc: 'Squat and hinge.', runs: 'Rest', lifts: ['Back Squat', 'Romanian Deadlift'] },
    wed: { title: 'Rest', desc: '', runs: 'Rest', lifts: [] },
    thu: { title: 'Full Body B', desc: 'Press and dumbbells.', runs: 'Rest', lifts: ['Overhead Press', 'Incline Dumbbell Press'] },
    fri: { title: 'Rest', desc: '', runs: 'Rest', lifts: [] },
    sat: { title: 'Rest', desc: '', runs: 'Rest', lifts: [] },
    sun: { title: 'Rest', desc: '', runs: 'Rest', lifts: [] },
  };
  program.prescriptions = {};
  for (const day of ['mon', 'tue', 'thu']) {
    program.prescriptions[day] = Object.fromEntries(program.days[day].lifts.map((lift) => [
      lift, { sets: 3, reps: 5, restSec: 120 },
    ]));
  }
  for (let week = 1; week <= 12; week++) {
    program.weeklyVolModifiers[week] = { sets: 3, reps: 5, intensityLabel: 'Build' };
  }
  state.customPrograms = [program];
  state.currentWeek = '12';
  state.activations = [{
    id: state.activeActivationId,
    programId: state.activeProgramId,
    startWeek: 1,
    status: 'active',
    startedAt: '2026-09-14T08:00:00+11:00',
  }];
  state.settings.fitnessGoal = 'strength';
  state.settings.modules = { running: false, fasting: true, health: true, recovery: true };
  const weeks = {};
  const firstMonday = addDays('2026-11-30', -11 * 7);
  const dayLifts = (load, lifts) => Object.fromEntries(lifts.map((lift) => {
    const offset = lift === 'Back Squat' ? 25 : lift === 'Romanian Deadlift' ? -5
      : lift === 'Barbell Row' ? -10 : lift === 'Overhead Press' ? -25
        : lift === 'Incline Dumbbell Press' ? -30 : 0;
    return [lift, completedSets(load + offset, 5, 3, 7.5)];
  }));
  for (let week = 1; week <= 11; week++) {
    const monday = addDays(firstMonday, (week - 1) * 7);
    const load = 72.5 + Math.floor((week - 1) / 2) * 1.25; // gentle month-over-month progression
    weeks[String(week)] = completedWeek(monday, state, {
      mon: { lifts: dayLifts(load, ['Barbell Bench Press', 'Barbell Row']) },
      tue: { lifts: dayLifts(load, ['Back Squat', 'Romanian Deadlift']) },
      thu: { lifts: dayLifts(load, ['Overhead Press', 'Incline Dumbbell Press']) },
    }, { rpe: 7.5 });
  }
  const currentMonday = '2026-11-30';
  const current = emptyWeek(currentMonday, state);
  for (const day of ['mon', 'tue', 'thu']) {
    current.lifts[day] = Object.fromEntries(program.days[day].lifts.map((lift) => [
      lift, Array.from({ length: 3 }, () => ({ r: '' })),
    ]));
    current.liftOrder[day] = [...program.days[day].lifts];
    current.liftMeta[day] = {};
  }
  weeks['12'] = current;
  state.weeks = weeks;
  return state;
}

/** Profile C: rapid load spike — 4 modest weeks then 4 heavy sessions. */
function profileC(base) {
  const state = structuredClone(base);
  state.currentWeek = '5';
  for (const key of ['1', '2', '3', '4']) {
    const week = state.weeks[key];
    week.gymRpe = { mon: '6', tue: '6', thu: '6' };
    for (const day of ['mon', 'tue', 'thu']) {
      if (week.gymStats?.[day]) week.gymStats[day].time = '35:00';
    }
    for (const day of ['thu', 'sat']) {
      for (const run of week.runSessions?.[day] || []) run.rpe = '5';
    }
  }
  const heavy = structuredClone(base.weeks['5']);
  heavy.dates = {
    mon: '2026-11-30', tue: '2026-12-01', thu: '2026-12-03', sat: '2026-12-05',
  };
  heavy.lifts = {
    mon: structuredClone(base.weeks['4'].lifts.mon),
    tue: structuredClone(base.weeks['4'].lifts.tue),
    thu: structuredClone(base.weeks['4'].lifts.thu),
  };
  heavy.liftOrder = structuredClone(base.weeks['4'].liftOrder);
  heavy.liftMeta = {};
  heavy.gymStats = {
    mon: { time: '120:00' }, tue: { time: '120:00' }, thu: { time: '120:00' }, sat: { time: '120:00' },
  };
  heavy.gymRpe = { mon: '10', tue: '10', thu: '10', sat: '10' };
  heavy.runSessions = {
    sat: [{ sessionId: 'profile-c-run', source: 'gps', type: 'run', localDate: '2026-12-05', dist: '10', time: '120:00', rpe: '10' }],
  };
  heavy.sessionStatus = { mon: 'finished', tue: 'finished', thu: 'finished', sat: 'finished' };
  heavy.sessionSummary = {};
  state.weeks['5'] = heavy;
  return state;
}

/** Profile D: sparse recovery data — load + two sleep readings only. */
function profileD(base) {
  const state = structuredClone(base);
  state.healthConnect = {
    connected: true,
    lastSync: '2026-11-30T07:00:00+11:00',
    sleep: [
      { date: '2026-11-29', totalHours: 6.0 },
      { date: '2026-11-27', totalHours: 6.4 },
    ],
    hrv: [],
    restingHR: [],
    steps: [],
    syncFields: { steps: true, restingHR: true, hrv: true, sleep: true },
    fieldStatus: {},
  };
  return state;
}

/** Profile E: returning user — 25-day gap, no recent crash or spike. */
function profileE(base) {
  const state = structuredClone(base);
  delete state.weeks['2'];
  delete state.weeks['3'];
  delete state.weeks['4'];
  return state;
}

/** Profile F: beginner — one completed week-1 session, no established trend. */
function profileF(base) {
  const state = structuredClone(base);
  const program = structuredClone(base.customPrograms[0]);
  program.totalWeeks = 12;
  state.customPrograms = [program];
  state.currentWeek = '1';
  state.activations = [{
    id: state.activeActivationId,
    programId: state.activeProgramId,
    startWeek: 1,
    status: 'active',
    startedAt: '2026-11-23T08:00:00+11:00',
  }];
  const week = structuredClone(base.weeks['4']);
  const monday = '2026-11-23';
  week.weekStart = monday;
  week.dates = { mon: '2026-11-23' };
  week.lifts = {
    mon: {
      'Barbell Bench Press': completedSets(60, 5, 2, 7),
      'Barbell Row': completedSets(45, 8, 2, 7),
    },
  };
  week.liftOrder = { mon: ['Barbell Bench Press', 'Barbell Row'] };
  week.liftMeta = { mon: {} };
  week.sessionStatus = { mon: 'finished' };
  week.sessionSummary = {
    mon: {
      plannedSets: 4, completedSets: 4, skippedSets: 0, plannedRun: false, runLogged: false,
      adherencePct: 100, modified: false, finishedAt: '2026-11-23T09:00:00+11:00',
    },
  };
  week.gymStats = { mon: { time: '38:00', avgHR: '122', maxHR: '148', cals: '280' } };
  week.gymRpe = { mon: '7' };
  week.notes = {};
  week.runSessions = {};
  week.runs = {};
  state.weeks = { '1': week };
  return state;
}

/** Profile G: missed programme week — planned work ≠ logged activity. */
function profileG(base) {
  const state = structuredClone(base);
  state.currentWeek = '5';
  const program = structuredClone(base.customPrograms[0]);
  program.days = {
    mon: { title: 'Push', desc: '', runs: 'Rest', lifts: ['Barbell Bench Press'] },
    tue: { title: 'Pull', desc: '', runs: 'Rest', lifts: ['Barbell Row'] },
    wed: { title: 'Legs', desc: '', runs: 'Rest', lifts: ['Back Squat'] },
    thu: { title: 'Rest', desc: '', runs: 'Rest', lifts: [] },
    fri: { title: 'Full Body', desc: '', runs: 'Rest', lifts: ['Overhead Press'] },
    sat: { title: 'Rest', desc: '', runs: 'Rest', lifts: [] },
    sun: { title: 'Rest', desc: '', runs: 'Rest', lifts: [] },
  };
  state.customPrograms = [program];
  const monday = '2026-11-30';
  const week = structuredClone(base.weeks['5']);
  week.activationId = state.activeActivationId;
  week.programId = state.activeProgramId;
  week.weekStart = monday;
  week.dates = weekDates(monday);
  week.lifts = {
    mon: { 'Barbell Bench Press': [completedSet(90, 5, 8), completedSet(90, 5, 8)] },
    tue: { 'Barbell Row': [completedSet(65, 8, 8), { w: '65', r: '8', c: false }] },
    sat: { 'Barbell Curl': [completedSet(30, 10, 7), completedSet(30, 10, 7)] },
  };
  week.liftOrder = { mon: ['Barbell Bench Press'], tue: ['Barbell Row'], sat: ['Barbell Curl'] };
  week.liftMeta = { mon: {}, tue: {}, sat: {} };
  week.sessionStatus = { mon: 'finished', tue: 'finished', sat: 'finished' };
  week.sessionSummary = {
    mon: {
      plannedSets: 3, completedSets: 2, skippedSets: 1, plannedRun: false, runLogged: false,
      adherencePct: 67, modified: true, finishedAt: '2026-11-30T09:00:00+11:00',
    },
    tue: {
      plannedSets: 3, completedSets: 1, skippedSets: 2, plannedRun: false, runLogged: false,
      adherencePct: 33, modified: true, finishedAt: '2026-12-01T09:00:00+11:00',
    },
    sat: {
      plannedSets: 0, completedSets: 2, skippedSets: 0, plannedRun: false, runLogged: false,
      adherencePct: null, modified: true, finishedAt: '2026-12-05T09:00:00+11:00',
    },
  };
  week.gymStats = { mon: { time: '25:00' }, tue: { time: '18:00' }, sat: { time: '20:00' } };
  week.gymRpe = { mon: '8', tue: '8', sat: '7' };
  week.notes = {};
  week.runSessions = {};
  week.runs = {};
  state.weeks['5'] = week;
  return state;
}

export function buildProfileState(profile, { theme = 'dark', weightUnit = 'kg', distanceUnit = 'km' } = {}) {
  const base = buildSyntheticAthleteState({ theme, weightUnit, distanceUnit });
  switch (profile) {
    case 'A': return profileA(base);
    case 'B': return base;
    case 'C': return profileC(base);
    case 'D': return profileD(base);
    case 'E': return profileE(base);
    case 'F': return profileF(base);
    case 'G': return profileG(base);
    default: throw new Error(`Unknown profile ${profile}`);
  }
}

export function profileClockMs(profile) {
  if (profile === 'C' || profile === 'G') return PROFILE_G_CLOCK_MS;
  if (profile === 'F') return PROFILE_F_CLOCK_MS;
  return BASE_CLOCK_MS;
}

export function baseState(options = {}) {
  return buildSyntheticAthleteState(options);
}
