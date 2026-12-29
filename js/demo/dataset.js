// @ts-check
// =============================================================================
// DEMO ATHLETE DATASET (js/demo/dataset.js)
//
// Deterministic, entirely fictional hybrid athlete history used by the
// isolated `/demo` experience. Everything is generated from a seeded PRNG and
// calendar dates relative to the visitor's local today, so the demo always
// looks current while remaining reproducible.
//
// No real training, health, location, credential or profile data is read or
// copied. The generator emits the application's canonical persisted shapes and
// lets the real calculation engines derive every metric.
// =============================================================================
import {
  addDaysISO, calendarWeekStart, localDayKey, startOfProgramWeek, todayKey,
} from '../dates.js';

export const DEMO_PROGRAM_ID = 'demo_hybrid_build';
export const DEMO_PREVIOUS_PROGRAM_ID = 'demo_hybrid_foundation';
export const DEMO_ACTIVATION_ID = 'act_demo_hybrid_build';
export const DEMO_PREVIOUS_ACTIVATION_ID = 'act_demo_hybrid_foundation';
export const DEMO_ATHLETE_NAME = 'Maya Chen';
export const DEMO_CLOCK_SEED = 0x4f48d3a1;

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const DAY_OFFSET = { mon: 0, tue: 1, wed: 2, thu: 3, fri: 4, sat: 5, sun: 6 };
const COMPLETED_WEEKS = 12;
const CURRENT_WEEK = 13;
const TOTAL_WEEKS = 16;
const PREVIOUS_WEEKS = 3;

const UPPER_A = ['Barbell Bench Press', 'Barbell Row', 'Overhead Press', 'Dumbbell Lateral Raise'];
const LOWER_A = ['Back Squat', 'Romanian Deadlift', 'Walking Lunge', 'Standing Calf Raise'];
const CORE_A = ['Plank', 'Hanging Leg Raise'];
const UPPER_B = ['Incline Dumbbell Press', 'One-Arm Dumbbell Row', 'Pull-Up', 'Face Pull'];
const LOWER_B = ['Conventional Deadlift', 'Bulgarian Split Squat', 'Barbell Hip Thrust', 'Ab Wheel Rollout'];
const CONDITIONING = ['Kettlebell Swing', 'Farmer Carry', 'Bird Dog'];
const PREVIOUS_UPPER = ['Barbell Bench Press', 'Barbell Row', 'Overhead Press'];
const PREVIOUS_LOWER = ['Back Squat', 'Romanian Deadlift', 'Walking Lunge'];

const LIFT_PRESCRIPTION = Object.freeze({
  'Barbell Bench Press': { sets: 4, reps: 6, restSec: 180, base: 60, step: 2.5, unit: 'kg' },
  'Barbell Row': { sets: 4, reps: 8, restSec: 120, base: 55, step: 2.5, unit: 'kg' },
  'Overhead Press': { sets: 3, reps: 6, restSec: 150, base: 32.5, step: 1.25, unit: 'kg' },
  'Dumbbell Lateral Raise': { sets: 3, reps: 14, restSec: 60, base: 8, step: 0.5, unit: 'kg' },
  'Back Squat': { sets: 4, reps: 5, restSec: 210, base: 82.5, step: 2.5, unit: 'kg' },
  'Romanian Deadlift': { sets: 3, reps: 8, restSec: 150, base: 65, step: 2.5, unit: 'kg' },
  'Walking Lunge': { sets: 3, reps: 10, restSec: 90, base: 18, step: 1, unit: 'kg' },
  'Standing Calf Raise': { sets: 3, reps: 14, restSec: 60, base: 40, step: 2.5, unit: 'kg' },
  'Incline Dumbbell Press': { sets: 4, reps: 8, restSec: 120, base: 22, step: 1, unit: 'kg' },
  'One-Arm Dumbbell Row': { sets: 4, reps: 10, restSec: 90, base: 24, step: 1, unit: 'kg' },
  'Pull-Up': { sets: 3, reps: 8, restSec: 120, base: 0, step: 0, unit: 'kg', bodyweight: true },
  'Face Pull': { sets: 3, reps: 15, restSec: 60, base: 18.75, step: 1.25, unit: 'kg' },
  'Conventional Deadlift': { sets: 4, reps: 4, restSec: 240, base: 100, step: 2.5, unit: 'kg' },
  'Bulgarian Split Squat': { sets: 3, reps: 8, restSec: 90, base: 16, step: 1, unit: 'kg' },
  'Barbell Hip Thrust': { sets: 3, reps: 8, restSec: 120, base: 90, step: 5, unit: 'kg' },
  'Ab Wheel Rollout': { sets: 3, reps: 10, restSec: 60, base: 0, step: 0, unit: 'kg', bodyweight: true },
  Plank: { sets: 3, reps: 45, restSec: 60, base: 0, step: 0, unit: 'sec', time: true },
  'Hanging Leg Raise': { sets: 3, reps: 10, restSec: 60, base: 0, step: 0, unit: 'kg', bodyweight: true },
  'Kettlebell Swing': { sets: 3, reps: 16, restSec: 75, base: 16, step: 2, unit: 'kg' },
  'Farmer Carry': { sets: 3, reps: 40, restSec: 75, base: 24, step: 1, unit: 'kg', distance: true },
  'Bird Dog': { sets: 3, reps: 10, restSec: 45, base: 0, step: 0, unit: 'kg', bodyweight: true },
});

const RUN_TITLES = Object.freeze({
  wed: 'Riverside Easy Run',
  sat: 'Weekend Long Run',
});

function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function roundLoad(value, step) {
  if (!step) return 0;
  return Math.round(value / step) * step;
}

function formatNumber(value, digits = 1) {
  const factor = 10 ** digits;
  return String(Math.round(value * factor) / factor);
}

function formatRunTime(totalSeconds) {
  const secs = Math.max(0, Math.round(totalSeconds));
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  return h > 0
    ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${m}:${String(s).padStart(2, '0')}`;
}

function isoAt(dateISO, hour = 7, minute = 30) {
  return `${dateISO}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00Z`;
}

function dateWeekdayIndex(dateISO) {
  const [y, m, d] = dateISO.split('-').map(Number);
  const idx = new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay(); // 0 Sun
  return idx === 0 ? 6 : idx - 1; // Mon 0 … Sun 6
}

/** Weight load for a lift in a program week (1-indexed). */
function loadFor(lift, weekNumber, rng) {
  const meta = LIFT_PRESCRIPTION[lift];
  if (!meta || !meta.base) return 0;
  if (weekNumber <= 0) return meta.base;
  const effectiveWeek = Math.min(weekNumber, CURRENT_WEEK);
  const deload = effectiveWeek % 4 === 0;
  const progression = meta.base + meta.step * (effectiveWeek - 1);
  const jitter = rng() < 0.18 ? -meta.step * 0.5 : 0;
  return roundLoad(deload ? progression * 0.62 : progression + jitter, Math.max(meta.step, 1.25));
}

/**
 * Build the completed/planned sets for one lift in one week.
 * @param {string} lift
 * @param {number} weekNumber 1..16
 * @param {boolean} completed
 * @param {() => number} rng
 * @param {{ variation?: boolean }} [options]
 */
function setsFor(lift, weekNumber, completed, rng, options = {}) {
  const meta = LIFT_PRESCRIPTION[lift] || { sets: 3, reps: 10, restSec: 90, base: 20, step: 2.5, unit: 'kg' };
  const deload = weekNumber % 4 === 0;
  const plannedSets = deload ? Math.max(2, meta.sets - 1) : meta.sets;
  const targetReps = meta.reps;
  const load = loadFor(lift, weekNumber, rng);
  const sets = [];
  for (let index = 0; index < plannedSets; index += 1) {
    if (!completed) {
      sets.push({ w: '', r: '', c: false });
      continue;
    }
    const isLast = index === plannedSets - 1;
    const hard = isLast && !deload;
    // Realistic missed reps: occasional incomplete final set, never fabricated
    // extra volume. Deloads stay clean.
    const missed = hard && rng() < 0.16 ? 1 : 0;
    const reps = Math.max(1, targetReps - missed);
    const rir = deload ? 3 : (hard ? 1 : 2);
    const set = {
      w: '',
      r: '',
      c: true,
      tr: String(targetReps),
      rir: rng() < 0.08 ? 2.5 : rir,
    };
    if (meta.time) {
      set.mode = 'time';
      set.sec = String(Math.max(20, (targetReps - missed * 5) + (weekNumber * 2)));
      set.r = '';
      set.w = '';
    } else if (meta.distance) {
      set.mode = 'distance';
      set.dist = String(targetReps - missed * 5);
      set.r = '';
      set.w = formatNumber(load, 2);
    } else if (meta.bodyweight) {
      set.r = String(reps + (lift === 'Pull-Up' ? Math.min(4, Math.floor(weekNumber / 3)) : 0));
      set.bw = true;
      set.loadMode = 'bodyweight';
      set.w = '';
    } else {
      set.r = String(reps);
      set.w = formatNumber(load, 2);
    }
    if (hard && rng() < 0.14 && !meta.bodyweight && !meta.time && !meta.distance) {
      set.failure = true;
    }
    sets.push(set);
  }
  return sets;
}

/** Warm-up ramp sets for the main compound lifts (not counted as working volume). */
function warmupSetsFor(lift, weekNumber) {
  if (!['Barbell Bench Press', 'Back Squat', 'Conventional Deadlift', 'Overhead Press'].includes(lift)) return [];
  const load = loadFor(lift, weekNumber, () => 1);
  return [
    { w: formatNumber(load * 0.5, 2), r: '10', c: true, type: 'W' },
    { w: formatNumber(load * 0.8, 2), r: '5', c: true, type: 'W' },
  ];
}

function programDays() {
  return {
    mon: { title: 'Upper Strength A', badge: 'Upper', color: 'var(--data-1)', desc: 'Bench, row and press with a deliberate pause.', runs: 'Rest', lifts: [...UPPER_A] },
    tue: { title: 'Lower Strength A', badge: 'Lower', color: 'var(--data-5)', desc: 'Squat, hinge and single-leg strength.', runs: 'Rest', lifts: [...LOWER_A] },
    wed: { title: 'Easy Run + Core', badge: 'Aerobic', color: 'var(--data-2)', desc: 'Conversational pace run followed by short core work.', runs: 'Easy run · 5–6 km', lifts: [...CORE_A] },
    thu: { title: 'Upper Strength B', badge: 'Upper', color: 'var(--data-3)', desc: 'Incline press, row and pull strength.', runs: 'Rest', lifts: [...UPPER_B] },
    fri: { title: 'Lower Strength B', badge: 'Lower', color: 'var(--data-5)', desc: 'Deadlift, split squat and posterior chain.', runs: 'Rest', lifts: [...LOWER_B] },
    sat: { title: 'Long Run', badge: 'Endurance', color: 'var(--data-6)', desc: 'Aerobic base building at an easy, controlled effort.', runs: 'Long run · 10–14 km', lifts: [] },
    sun: { title: 'Conditioning & Mobility', badge: 'Conditioning', color: 'var(--data-7)', desc: 'Short kettlebell conditioning, carries and mobility.', runs: 'Rest', lifts: [...CONDITIONING] },
  };
}

function buildProgram() {
  const days = programDays();
  const prescriptions = {};
  for (const day of DAYS) {
    prescriptions[day] = {};
    for (const lift of days[day].lifts) {
      const meta = LIFT_PRESCRIPTION[lift];
      const item = {
        sets: meta.sets,
        reps: meta.reps,
        restSec: meta.restSec,
      };
      if (meta.time) { item.mode = 'time'; item.sec = 45; }
      if (meta.distance) { item.mode = 'distance'; item.dist = 40; }
      if (meta.bodyweight) { item.bw = true; item.loadMode = 'bodyweight'; }
      prescriptions[day][lift] = item;
    }
  }
  const weeklyVolModifiers = {};
  for (let week = 1; week <= TOTAL_WEEKS; week += 1) {
    const deload = week % 4 === 0;
    weeklyVolModifiers[String(week)] = {
      sets: deload ? 2 : 4,
      reps: deload ? 8 : 5,
      intensityLabel: deload ? 'Deload' : week <= 4 ? 'Foundation' : week <= 8 ? 'Build' : week <= 12 ? 'Strength' : 'Peak',
      ...(deload ? { deload: true } : {}),
    };
  }
  return {
    id: DEMO_PROGRAM_ID,
    name: 'Hybrid Build · Strength & 5K',
    totalWeeks: TOTAL_WEEKS,
    isPrimaryCustomization: true,
    sourceProgramId: 'hybrid_engine',
    progressionStyle: 'double',
    dossier: {
      creator: 'openHybrid demo',
      focus: 'Hybrid strength and running',
      philosophy: 'Four strength sessions, two easy aerobic runs and one optional conditioning day, progressed conservatively with a deload every fourth week.',
    },
    days,
    weeklyVolModifiers,
    prescriptions,
  };
}

function buildPreviousProgram() {
  const days = {
    mon: { title: 'Foundation Upper', badge: 'Upper', color: 'var(--data-1)', desc: 'Bench, row and press.', runs: 'Rest', lifts: [...PREVIOUS_UPPER] },
    tue: { title: 'Foundation Lower', badge: 'Lower', color: 'var(--data-5)', desc: 'Squat and hinge.', runs: 'Rest', lifts: [...PREVIOUS_LOWER] },
    wed: { title: 'Easy Aerobic Run', badge: 'Aerobic', color: 'var(--data-2)', desc: 'Conversational pace.', runs: 'Easy run · 4–5 km', lifts: [] },
    thu: { title: 'Foundation Upper B', badge: 'Upper', color: 'var(--data-3)', desc: 'Press and pull strength.', runs: 'Rest', lifts: [...PREVIOUS_UPPER] },
    fri: { title: 'Rest', badge: 'Recovery', color: 'var(--text-muted)', desc: 'Rest and mobility.', runs: 'Rest', lifts: [] },
    sat: { title: 'Long Run', badge: 'Endurance', color: 'var(--data-6)', desc: 'Easy aerobic run.', runs: 'Long run · 8–9 km', lifts: [] },
    sun: { title: 'Rest', badge: 'Recovery', color: 'var(--text-muted)', desc: 'Rest.', runs: 'Rest', lifts: [] },
  };
  const prescriptions = {};
  for (const day of DAYS) {
    prescriptions[day] = {};
    for (const lift of days[day].lifts) {
      const meta = LIFT_PRESCRIPTION[lift];
      prescriptions[day][lift] = { sets: meta.sets, reps: meta.reps, restSec: meta.restSec };
    }
  }
  return {
    id: DEMO_PREVIOUS_PROGRAM_ID,
    name: 'Hybrid Foundation · 4 Week Base',
    totalWeeks: 4,
    archived: true,
    archivedAt: '2026-01-01T00:00:00Z',
    progressionStyle: 'double',
    dossier: { creator: 'openHybrid demo', focus: 'General base', philosophy: 'A four-week base block before starting the 16-week Hybrid Build.' },
    days,
    weeklyVolModifiers: {
      1: { sets: 3, reps: 8, intensityLabel: 'Base' },
      2: { sets: 3, reps: 8, intensityLabel: 'Base' },
      3: { sets: 3, reps: 6, intensityLabel: 'Build' },
      4: { sets: 2, reps: 8, intensityLabel: 'Deload', deload: true },
    },
    prescriptions,
  };
}

function dayHasRun(day) {
  return day === 'wed' || day === 'sat';
}

/** Deterministic synthetic route around a fictional park loop. */
export function syntheticRouteForRun(distanceKm, seed, pointCount = null) {
  const rng = mulberry32(seed);
  const centerLat = 51.5074;
  const centerLng = -0.1278;
  const count = pointCount || Math.max(24, Math.round(distanceKm * 14));
  const latRadius = Math.max(0.004, distanceKm / (2 * Math.PI * 111) * 1.35);
  const lngRadius = latRadius * 1.55;
  const phase = rng() * Math.PI * 2;
  const coords = [];
  for (let i = 0; i < count; i += 1) {
    const t = (i / (count - 1)) * Math.PI * 2;
    const wobble = 1 + Math.sin(t * 3 + phase) * 0.08 + (rng() - 0.5) * 0.015;
    const lat = centerLat + Math.sin(t + phase * 0.2) * latRadius * wobble;
    const lng = centerLng + Math.cos(t + phase * 0.2) * lngRadius * wobble;
    coords.push([Number(lat.toFixed(6)), Number(lng.toFixed(6))]);
  }
  return coords;
}

function buildRunSession({ weekNumber, day, date, distanceKm, paceSeconds, avgHR, maxHR, seed, source = 'gps' }) {
  const durationSec = Math.round(distanceKm * paceSeconds);
  const time = formatRunTime(durationSec);
  const sessionId = `demo_run_${weekNumber}_${day}`;
  const startTs = Date.parse(isoAt(date, 6, 45));
  const run = {
    sessionId,
    source,
    type: 'run',
    localDate: date,
    startTs,
    updatedTs: startTs + durationSec * 1000,
    dist: distanceKm.toFixed(2),
    time,
    pace: String(Math.round(paceSeconds)),
    rpe: weekNumber % 4 === 0 ? '6' : day === 'sat' ? '6.5' : '7',
    avgHR: String(Math.round(avgHR)),
    maxHR: String(Math.round(maxHR)),
    cals: String(Math.round(distanceKm * 62 + 40)),
    notes: day === 'sat' ? 'Steady aerobic effort, kept the pace conversational throughout.' : 'Easy run with relaxed cadence and even breathing.',
    splits: Array.from({ length: Math.max(1, Math.floor(distanceKm)) }, (_, index) => ({
      lap: index + 1,
      dist: '1.00',
      time: formatRunTime(paceSeconds + ((index % 3) - 1) * 4),
      avgHR: Math.round(avgHR + ((index % 4) - 1) * 2),
    })),
  };
  return { run, durationSec, startTs };
}

/**
 * Build the complete deterministic demo appState.
 *
 * @param {{ now?: Date|string, tz?: string, photos?: Array<{date:string,note:string,width:number,height:number,bytes:number,updatedAt:number}> }} [options]
 */
export function buildDemoState(options = {}) {
  const tz = options.tz;
  const now = options.now == null ? new Date() : (options.now instanceof Date ? options.now : new Date(options.now));
  const today = localDayKey(now, tz) || todayKey(tz, now);
  const currentMonday = startOfProgramWeek(today, tz) || calendarWeekStart(today, 'mon', tz) || today;
  const rng = mulberry32(DEMO_CLOCK_SEED ^ (Number(today.replaceAll('-', '')) & 0xffff));
  const currentActivationStartMonday = addDaysISO(currentMonday, -7 * COMPLETED_WEEKS);
  const previousMonday = addDaysISO(currentActivationStartMonday, -7 * PREVIOUS_WEEKS);
  const todayIndex = dateWeekdayIndex(today);
  const todayISO = today;

  const program = buildProgram();
  const previousProgram = buildPreviousProgram();
  const weeks = {};
  /** @type {Array<{week:number, day:string, date:string, sessionId:string, distanceKm:number, weekKey:string}>} */
  const runHints = [];

  // ── Previous activation (archived) ───────────────────────────────────────
  for (let week = 1; week <= PREVIOUS_WEEKS; week += 1) {
    const weekStart = addDaysISO(previousMonday, 7 * (week - 1));
    const weekKey = `arch:${DEMO_PREVIOUS_ACTIVATION_ID}:${week}`;
    const lifts = {};
    const liftOrder = {};
    const dates = {};
    const sessionStatus = {};
    const sessionSummary = {};
    const gymStats = {};
    const gymRpe = {};
    const notes = {};
    const runSessions = {};
    const runs = {};
    for (const day of DAYS) {
      const date = addDaysISO(weekStart, DAY_OFFSET[day]);
      dates[day] = date;
      const blueprint = previousProgram.days[day];
      if (blueprint.lifts.length) {
        const dayLifts = {};
        const name = blueprint.title.includes('Upper B') ? 'Incline Dumbbell Press' : blueprint.lifts[0];
        for (const lift of blueprint.lifts) {
          dayLifts[lift] = setsFor(lift, week, true, rng);
        }
        lifts[day] = dayLifts;
        liftOrder[day] = [...blueprint.lifts];
        const planned = blueprint.lifts.reduce((sum, lift) => sum + LIFT_PRESCRIPTION[lift].sets, 0);
        sessionStatus[day] = 'finished';
        sessionSummary[day] = { plannedSets: planned, completedSets: planned, skippedSets: 0, plannedRun: false, runLogged: false, adherencePct: 100, modified: false, finishedAt: isoAt(date, 7, 45) };
        gymStats[day] = { time: '52:00', avgHR: '118', maxHR: '148', cals: '410' };
        gymRpe[day] = '7.5';
        notes[day] = `Foundation week ${week} — ${name} felt controlled.`;
      }
      if (dayHasRun(day) && !(week === PREVIOUS_WEEKS && day === 'wed' && false)) {
        const distanceKm = day === 'wed' ? 4.6 + week * 0.18 : 8.4 + week * 0.35;
        const run = buildRunSession({
          weekNumber: -(PREVIOUS_WEEKS - week + 1), day, date, distanceKm,
          paceSeconds: day === 'wed' ? 355 - week * 2 : 375 - week * 2,
          avgHR: day === 'wed' ? 139 : 146, maxHR: day === 'wed' ? 156 : 163,
          seed: DEMO_CLOCK_SEED + week * 17 + (day === 'sat' ? 5 : 2),
        });
        runSessions[day] = [run.run];
        runs[day] = { dist: run.run.dist, time: run.run.time, rpe: run.run.rpe };
        runHints.push({ week, day, date, sessionId: run.run.sessionId, distanceKm, weekKey });
        if (!sessionStatus[day]) {
          sessionStatus[day] = 'finished';
          sessionSummary[day] = { plannedSets: 0, completedSets: 0, skippedSets: 0, plannedRun: true, runLogged: true, adherencePct: 100, modified: false, finishedAt: isoAt(date, 8, 20) };
          gymStats[day] = { time: '', avgHR: '', maxHR: '', cals: '' };
        }
      }
    }
    weeks[weekKey] = {
      activationId: DEMO_PREVIOUS_ACTIVATION_ID,
      programId: DEMO_PREVIOUS_PROGRAM_ID,
      weekStart,
      dates,
      lifts,
      liftOrder,
      liftMeta: {},
      runs,
      runSessions,
      notes,
      gymRpe,
      gymStats,
      bodyWeight: {},
      sessionStatus,
      sessionSummary,
    };
  }

  // ── Current activation: weeks 1–12 completed, week 13 in progress ────────
  for (let week = 1; week <= COMPLETED_WEEKS; week += 1) {
    const weekStart = addDaysISO(currentActivationStartMonday, 7 * (week - 1));
    const weekKey = String(week);
    const lifts = {};
    const liftOrder = {};
    const dates = {};
    const sessionStatus = {};
    const sessionSummary = {};
    const gymStats = {};
    const gymRpe = {};
    const notes = {};
    const runSessions = {};
    const runs = {};
    const bodyWeight = {};
    // Occasional missed strength session (never on a deload week): schedule
    // adaptation is realistic and exercises adherence/recommendation surfaces.
    const missedDay = week === 6 ? 'thu' : week === 10 ? 'fri' : null;
    for (const day of DAYS) {
      const date = addDaysISO(weekStart, DAY_OFFSET[day]);
      dates[day] = date;
      const blueprint = program.days[day];
      if (blueprint.lifts.length) {
        if (day === missedDay) {
          sessionStatus[day] = 'skipped';
          sessionSummary[day] = { plannedSets: blueprint.lifts.reduce((sum, lift) => sum + LIFT_PRESCRIPTION[lift].sets, 0), completedSets: 0, skippedSets: blueprint.lifts.reduce((sum, lift) => sum + LIFT_PRESCRIPTION[lift].sets, 0), plannedRun: false, runLogged: false, adherencePct: 0, modified: false, finishedAt: null };
          continue;
        }
        const dayLifts = {};
        for (const lift of blueprint.lifts) {
          const warmups = day === 'mon' || day === 'tue' || day === 'thu' || day === 'fri'
            ? warmupSetsFor(lift, week)
            : [];
          const working = setsFor(lift, week, true, rng);
          dayLifts[lift] = [...warmups, ...working];
        }
        lifts[day] = dayLifts;
        liftOrder[day] = [...blueprint.lifts];
        const planned = blueprint.lifts.reduce((sum, lift) => sum + (week % 4 === 0 ? Math.max(2, LIFT_PRESCRIPTION[lift].sets - 1) : LIFT_PRESCRIPTION[lift].sets), 0);
        sessionStatus[day] = 'finished';
        sessionSummary[day] = {
          plannedSets: planned,
          completedSets: planned,
          skippedSets: 0,
          plannedRun: dayHasRun(day),
          runLogged: dayHasRun(day),
          adherencePct: 100,
          modified: false,
          finishedAt: isoAt(date, day === 'sun' ? 9 : 7, 50),
        };
        gymStats[day] = {
          time: day === 'sun' ? '32:00' : week % 4 === 0 ? '48:00' : '58:00',
          avgHR: day === 'sun' ? '126' : '118',
          maxHR: day === 'sun' ? '154' : '150',
          cals: day === 'sun' ? '290' : '440',
        };
        gymRpe[day] = day === 'sun' ? '7' : week % 4 === 0 ? '6.5' : '8';
        notes[day] = day === 'mon'
          ? `Week ${week}: bench bar path felt smooth; kept every rep paused.`
          : day === 'tue'
            ? `Week ${week}: squat depth consistent; last set moved well.`
            : day === 'sun'
              ? 'Short conditioning finisher, easy carries and mobility.'
              : `Week ${week}: ${blueprint.title} completed as planned.`;
      }
      if (dayHasRun(day)) {
        const distanceKm = day === 'wed'
          ? 5.2 + week * 0.08 + (rng() - 0.5) * 0.3
          : 10.4 + week * 0.38 + (rng() - 0.5) * 0.5;
        const paceSeconds = day === 'wed' ? 348 - week * 2.2 : 367 - week * 2.1;
        const run = buildRunSession({
          weekNumber: week, day, date, distanceKm,
          paceSeconds,
          avgHR: day === 'wed' ? 140 - Math.floor(week / 4) : 148 - Math.floor(week / 4),
          maxHR: day === 'wed' ? 157 - Math.floor(week / 4) : 166 - Math.floor(week / 4),
          seed: DEMO_CLOCK_SEED + week * 31 + (day === 'sat' ? 7 : 3),
        });
        runSessions[day] = [run.run];
        runs[day] = { dist: run.run.dist, time: run.run.time, rpe: run.run.rpe };
        runHints.push({ week, day, date, sessionId: run.run.sessionId, distanceKm, weekKey });
      }
    }
    // One weigh-in each Monday and Friday adds realistic fluctuation.
    const mondayWeight = 72.4 - week * 0.16 + (rng() - 0.5) * 0.35;
    const fridayWeight = mondayWeight - 0.25 + (rng() - 0.5) * 0.3;
    bodyWeight.mon = formatNumber(mondayWeight, 1);
    bodyWeight.fri = formatNumber(fridayWeight, 1);
    weeks[weekKey] = {
      activationId: DEMO_ACTIVATION_ID,
      programId: DEMO_PROGRAM_ID,
      weekStart,
      dates,
      lifts,
      liftOrder,
      liftMeta: {},
      runs,
      runSessions,
      notes,
      gymRpe,
      gymStats,
      bodyWeight,
      sessionStatus,
      sessionSummary,
    };
  }

  // ── Current week 13: days before today completed, today/future planned ───
  {
    const week = CURRENT_WEEK;
    const weekStart = currentMonday;
    const weekKey = String(week);
    const lifts = {};
    const liftOrder = {};
    const dates = {};
    const sessionStatus = {};
    const sessionSummary = {};
    const gymStats = {};
    const gymRpe = {};
    const notes = {};
    const runSessions = {};
    const runs = {};
    for (const day of DAYS) {
      const date = addDaysISO(weekStart, DAY_OFFSET[day]);
      dates[day] = date;
      const blueprint = program.days[day];
      const beforeToday = DAY_OFFSET[day] < todayIndex;
      const dayLifts = {};
      for (const lift of blueprint.lifts) {
        const warmups = beforeToday && (day === 'mon' || day === 'tue' || day === 'thu' || day === 'fri')
          ? warmupSetsFor(lift, week)
          : [];
        const working = setsFor(lift, week, beforeToday, rng);
        dayLifts[lift] = [...warmups, ...working];
      }
      if (blueprint.lifts.length) {
        lifts[day] = dayLifts;
        liftOrder[day] = [...blueprint.lifts];
      }
      if (beforeToday) {
        const planned = blueprint.lifts.reduce((sum, lift) => sum + LIFT_PRESCRIPTION[lift].sets, 0);
        sessionStatus[day] = 'finished';
        sessionSummary[day] = {
          plannedSets: planned,
          completedSets: planned,
          skippedSets: 0,
          plannedRun: dayHasRun(day),
          runLogged: dayHasRun(day),
          adherencePct: 100,
          modified: false,
          finishedAt: isoAt(date, 7, 55),
        };
        if (blueprint.lifts.length) {
          gymStats[day] = { time: '59:00', avgHR: '120', maxHR: '151', cals: '455' };
          gymRpe[day] = '8';
          notes[day] = blueprint.title.includes('Run')
            ? 'Core work after an easy aerobic run.'
            : `${blueprint.title} completed; felt strong and left a rep in reserve.`;
        }
        if (dayHasRun(day)) {
          const distanceKm = day === 'wed' ? 5.4 : 12.2;
          const run = buildRunSession({
            weekNumber: week, day, date, distanceKm,
            paceSeconds: day === 'wed' ? 344 : 358,
            avgHR: day === 'wed' ? 139 : 147,
            maxHR: day === 'wed' ? 156 : 164,
            seed: DEMO_CLOCK_SEED + 900 + (day === 'sat' ? 11 : 4),
          });
          runSessions[day] = [run.run];
          runs[day] = { dist: run.run.dist, time: run.run.time, rpe: run.run.rpe };
          runHints.push({ week, day, date, sessionId: run.run.sessionId, distanceKm, weekKey });
        }
      }
    }
    weeks[weekKey] = {
      activationId: DEMO_ACTIVATION_ID,
      programId: DEMO_PROGRAM_ID,
      weekStart,
      dates,
      lifts,
      liftOrder,
      liftMeta: {},
      runs,
      runSessions,
      notes,
      gymRpe,
      gymStats,
      bodyWeight: {},
      sessionStatus,
      sessionSummary,
    };
  }

  // ── Bodyweight, measurements, wellness and provider summaries ────────────
  let bodyWeightLog = [];
  for (let week = 1; week <= COMPLETED_WEEKS; week += 1) {
    const weekStart = addDaysISO(currentActivationStartMonday, 7 * (week - 1));
    bodyWeightLog.push({
      date: addDaysISO(weekStart, 0),
      weight: Number(weeks[String(week)].bodyWeight.mon),
    });
    bodyWeightLog.push({
      date: addDaysISO(weekStart, 4),
      weight: Number(weeks[String(week)].bodyWeight.fri),
    });
  }
  const lastMondayWeight = 70.5 - (rng() - 0.5) * 0.3;
  bodyWeightLog.push({ date: currentMonday, weight: Number(formatNumber(lastMondayWeight, 1)) });
  bodyWeightLog.push({ date: addDaysISO(currentMonday, 3), weight: Number(formatNumber(lastMondayWeight - 0.2, 1)) });
  bodyWeightLog = bodyWeightLog.filter((entry) => entry.date && entry.date <= today);

  const bodyMeasurements = [
    { date: addDaysISO(currentMonday, -11 * 7), waist: 78.4, chest: 94.2, arm_l: 31.2, arm_r: 31.4, thigh_l: 57.8, thigh_r: 58.0, bodyFat: 24.1 },
    { date: addDaysISO(currentMonday, -7 * 7), waist: 77.2, chest: 94.8, arm_l: 31.6, arm_r: 31.8, thigh_l: 58.2, thigh_r: 58.4, bodyFat: 23.6 },
    { date: addDaysISO(currentMonday, -4 * 7), waist: 76.3, chest: 95.1, arm_l: 31.9, arm_r: 32.1, thigh_l: 58.4, thigh_r: 58.6, bodyFat: 23.1 },
    { date: addDaysISO(currentMonday, -1 * 7), waist: 75.6, chest: 95.4, arm_l: 32.1, arm_r: 32.3, thigh_l: 58.6, thigh_r: 58.8, bodyFat: 22.7 },
    { date: addDaysISO(today, -3), waist: 75.3, chest: 95.5, arm_l: 32.2, arm_r: 32.4, thigh_l: 58.7, thigh_r: 58.9, bodyFat: 22.5 },
  ];

  const wellnessLog = [];
  const healthHrv = [];
  const healthRestingHR = [];
  const healthSleep = [];
  const healthSteps = [];
  for (let offset = 35; offset >= 0; offset -= 1) {
    const date = addDaysISO(today, -offset);
    if (!date) continue;
    const dayNum = 35 - offset;
    const deloadWindow = Math.floor(dayNum / 7) % 4 === 3;
    const sleepHours = Math.round((deloadWindow ? 8.1 : 7.25 + Math.sin(dayNum * 0.45) * 0.45) * 10) / 10;
    const hrv = Math.round(60 + Math.sin(dayNum * 0.3) * 4 + (deloadWindow ? 4 : 0) + (rng() - 0.5) * 3);
    const restingHR = Math.round(53 - Math.sin(dayNum * 0.25) * 1.5 + (rng() - 0.5) * 1.2);
    const steps = Math.round(8200 + Math.sin(dayNum * 0.5) * 1200 + (rng() - 0.5) * 900);
    healthSleep.push({ date, totalHours: sleepHours, source: 'Demo sample · simulated Health Connect' });
    healthHrv.push({ date, rmssd: hrv, source: 'Demo sample · simulated Health Connect' });
    healthRestingHR.push({ date, bpm: restingHR, source: 'Demo sample · simulated Health Connect' });
    healthSteps.push({ date, count: steps, value: steps, source: 'Demo sample · simulated Health Connect' });
    if (offset <= 28 || offset % 2 === 0) {
      wellnessLog.push({
        date,
        sleep: sleepHours,
        sleepObserved: true,
        mood: Math.min(5, Math.max(2, Math.round(3.6 + Math.sin(dayNum * 0.4) * 0.8))),
        soreness: Math.min(5, Math.max(1, Math.round(deloadWindow ? 2 : 2.8 + Math.cos(dayNum * 0.33) * 0.9))),
        energy: Math.min(5, Math.max(2, Math.round(deloadWindow ? 4 : 3.5 + Math.sin(dayNum * 0.27) * 0.7))),
        motivation: 4,
        perceivedRecovery: Math.min(5, Math.max(2, Math.round(deloadWindow ? 4 : 3.5 + Math.cos(dayNum * 0.31) * 0.6))),
      });
    }
  }

  // ── Manual conditioning / cross-training activities ───────────────────────
  const manualActivities = [];
  /** @type {Array<[number, string, string, number, number|null, number]>} */
  const manualSamples = [
    [2, 'Sunday easy cycle', 'cycling', 42, 14.2, 5],
    [5, 'Mobility reset', 'mobility', 25, null, 3],
    [9, 'Recovery walk', 'walking', 38, 3.4, 4],
    [12, 'Station bike cooldown', 'cycling', 25, 8.8, 5],
  ];
  for (const [week, title, type, durationMin, distanceKm, rpe] of manualSamples) {
    const weekStart = addDaysISO(currentActivationStartMonday, 7 * (week - 1));
    const date = addDaysISO(weekStart, 6);
    manualActivities.push({
      id: `manual_demo_${week}`,
      activityType: type,
      localDate: date,
      startTime: '16:30',
      durationSec: durationMin * 60,
      distanceM: distanceKm == null ? null : Math.round(distanceKm * 1000),
      rpe,
      intensity: 'easy',
      notes: title,
      label: title,
      plannedRef: null,
      createdAt: `${date}T16:30:00Z`,
      updatedAt: `${date}T17:15:00Z`,
      source: 'manual',
    });
  }

  // ── Routines and folders ──────────────────────────────────────────────────
  const routine = (id, name, day, title, lifts, prescriptions, category, folderId, note) => ({
    kind: 'routine',
    id,
    name,
    category,
    folderId,
    note,
    createdAt: isoAt(addDaysISO(today, -30), 9, 0),
    updatedAt: isoAt(addDaysISO(today, -4), 10, 0),
    source: { activityId: null, programId: DEMO_PROGRAM_ID, day, date: null },
    days: {
      [day]: {
        title,
        badge: 'Routine',
        color: 'var(--accent-blue)',
        desc: '',
        runs: 'Rest',
        lifts,
      },
    },
    prescriptions: { [day]: prescriptions },
    totalWeeks: 1,
    weeklyVolModifiers: { 1: { sets: 3, reps: 10, intensityLabel: '' } },
  });
  const upperRoutine = routine('rtn_demo_upper', 'Upper Strength · 45 min', 'mon', 'Upper Strength', [...UPPER_A], {
    'Barbell Bench Press': { sets: 3, reps: 6, weight: 70, restSec: 180 },
    'Barbell Row': { sets: 3, reps: 8, weight: 62.5, restSec: 120 },
    'Overhead Press': { sets: 3, reps: 6, weight: 37.5, restSec: 150 },
    'Dumbbell Lateral Raise': { sets: 3, reps: 14, weight: 9, restSec: 60 },
  }, 'gym', 'Busy-day version: start with 3 working sets on the first three lifts.');
  const lowerRoutine = routine('rtn_demo_lower', 'Lower Strength · 45 min', 'tue', 'Lower Strength', [...LOWER_A], {
    'Back Squat': { sets: 3, reps: 5, weight: 95, restSec: 210 },
    'Romanian Deadlift': { sets: 3, reps: 8, weight: 75, restSec: 150 },
    'Walking Lunge': { sets: 3, reps: 10, weight: 20, restSec: 90 },
    'Standing Calf Raise': { sets: 3, reps: 14, weight: 45, restSec: 60 },
  }, 'gym', 'Good travel-day fallback when a rack is available.');
  const homeRoutine = routine('rtn_demo_home', 'Home Core & Conditioning', 'wed', 'Home Session', ['Plank', 'Hanging Leg Raise', 'Kettlebell Swing', 'Farmer Carry'], {
    Plank: { sets: 3, reps: '', mode: 'time', sec: 45, weight: null, restSec: 60 },
    'Hanging Leg Raise': { sets: 3, reps: 10, weight: null, bw: true, loadMode: 'bodyweight', restSec: 60 },
    'Kettlebell Swing': { sets: 4, reps: 16, weight: 16, restSec: 75 },
    'Farmer Carry': { sets: 3, reps: '', mode: 'distance', dist: 40, weight: 24, restSec: 75 },
  }, 'home', 'No bench or barbell needed.');

  const progressPhotos = Array.isArray(options.photos) ? options.photos.map((photo) => ({
    id: `photo:${photo.date}`,
    date: photo.date,
    note: photo.note || '',
    width: photo.width || 0,
    height: photo.height || 0,
    bytes: photo.bytes || 0,
    updatedAt: photo.updatedAt || Date.parse(`${photo.date}T12:00:00Z`),
  })) : [];

  const loadMetrics = { atl: 0, ctl: 0 };

  return {
    schemaVersion: 24,
    unitBasis: 'kg',
    currentWeek: String(CURRENT_WEEK),
    activeProgramId: DEMO_PROGRAM_ID,
    activeActivationId: DEMO_ACTIVATION_ID,
    weekStartedAt: currentMonday,
    activations: [
      {
        id: DEMO_ACTIVATION_ID,
        programId: DEMO_PROGRAM_ID,
        startWeek: 1,
        status: 'active',
        startedAt: isoAt(currentActivationStartMonday, 8, 0),
      },
      {
        id: DEMO_PREVIOUS_ACTIVATION_ID,
        programId: DEMO_PREVIOUS_PROGRAM_ID,
        startWeek: 1,
        lastWeek: PREVIOUS_WEEKS,
        status: 'paused',
        startedAt: isoAt(previousMonday, 8, 0),
        pausedAt: isoAt(currentActivationStartMonday, 7, 30),
      },
    ],
    weeks,
    weekSchedule: {},
    weekScheduleMeta: {},
    weekScheduleExtras: {},
    planRevisions: {},
    exerciseStats: {},
    customExercises: [],
    customPrograms: [program, previousProgram],
    routines: [upperRoutine, lowerRoutine, homeRoutine],
    libraryFolders: [{
      id: 'fld_demo_gym',
      name: 'Gym sessions',
      sortOrder: 0,
      createdAt: isoAt(addDaysISO(today, -30), 9, 0),
    }],
    bodyWeightLog,
    bodyMeasurements,
    thresholdPaceSeconds: 262,
    deloadApplied: null,
    _deloadDismissedWeek: null,
    streakData: {
      current: Math.min(12, todayIndex + 1),
      longest: 12,
      lastActivityDate: today,
    },
    goalData: { milestones: [], completedCount: 0 },
    prGoals: { 'Barbell Bench Press': 85, 'Back Squat': 115, 'Conventional Deadlift': 140 },
    loadMetrics,
    healthConnect: {
      connected: false,
      lastSync: null,
      hrv: healthHrv,
      restingHR: healthRestingHR,
      sleep: healthSleep,
      steps: healthSteps,
      vo2max: [],
      stepGoal: 9000,
      syncFields: { steps: true, restingHR: true, hrv: true, sleep: true },
      fieldStatus: {},
    },
    garmin: {
      configured: false,
      connected: false,
      lastSync: null,
      lastAttemptAt: null,
      lastError: null,
      keyExpiresAt: null,
      syncHealth: true,
      syncActivities: true,
      historyFrom: null,
      daily: {},
      activities: {},
      fieldStatus: {},
      lastAutoAttemptAt: null,
      lastAutoSuccessAt: null,
      nextAutoSyncAt: null,
      consecutiveFailures: 0,
      lastAutoTrigger: null,
      pendingRecordings: [],
    },
    wellnessLog,
    fastingSession: { active: false, startTime: null, goal: 16, history: [] },
    activityTitles: {},
    activityRecordings: {},
    activityTypeOverrides: {},
    manualActivities,
    plannedActivityLinks: {},
    programLibrary: {
      bookmarks: ['hybrid_engine', 'hybrid_strength_5k'],
      completions: [],
      recentlyViewed: [{ programId: DEMO_PROGRAM_ID, viewedAt: isoAt(addDaysISO(today, -1), 18, 0) }],
      personalRatings: { [DEMO_PROGRAM_ID]: { rating: 5, review: 'Clear structure and a sensible deload rhythm.', ratedAt: isoAt(addDaysISO(today, -8), 18, 0) } },
      activeFilters: {},
    },
    lastBackupAt: isoAt(addDaysISO(today, -2), 20, 15),
    backupNudgeDismissedAt: null,
    progressPhotos,
    settings: {
      name: DEMO_ATHLETE_NAME,
      sex: 'female',
      weightUnit: 'kg',
      distanceUnit: 'km',
      measurementUnit: 'cm',
      progressionIncrement: 2.5,
      progressionStrategy: 'double',
      progressionGoal: 'strength',
      recoveryAwareProgression: true,
      defaultBodyWeight: 70.5,
      heightCm: 168,
      birthDate: null,
      trainingStartDate: addDaysISO(previousMonday, 0),
      autoAdvanceWeek: false,
      theme: 'dark',
      palette: 'midnight',
      reducedMotion: 'system',
      textSize: 'default',
      haptics: true,
      onboardingComplete: true,
      fitnessGoal: 'hybrid',
      weightGoal: 'maintain',
      fitnessLevel: 'intermediate',
      equipmentTier: 'gym',
      weekStartDay: 'mon',
      weeklyFrequency: 'high',
      sessionMinutes: 60,
      fastingDefault: 16,
      reminderTime: { hour: 7, minute: 30 },
      notificationsEnabled: false,
      notifWeeklySummary: false,
      notifStreak: false,
      streakAlertTime: { hour: 20, minute: 0 },
      notifMissedWorkout: false,
      notifFastingStage: true,
      activeWorkoutNotification: true,
      activeWorkoutSound: true,
      activeWorkoutLockScreen: 'summary',
      musclePriorities: {},
      equipment: {
        barbell: true, rack: true, dumbbells: true, bench: true, cables: true,
        pullupBar: true, bands: true, kettlebells: true, ezBar: true, treadmill: false,
        machine: true, smith: false, suspension: false, abWheel: true, sled: false,
        sandbag: false, erg: false,
      },
      bandWeights: { L: 10, M: 20, H: 30 },
      equipmentProfiles: [{
        id: 'eq_demo_gym',
        name: 'Demo community gym',
        environmentKind: 'commercial',
        notes: 'Main rack by the window; cable tower B has a 2.5 kg stack step.',
        resistanceIncrementKg: 2.5,
        exerciseSetups: {
          'Barbell Bench Press': { machineName: 'Rack 2 bench', setupNotes: 'Safety pins at chest height; bench hole 3.', benchSetting: '30° / hole 3', seatSetting: '', incrementKg: 2.5 },
          'Cable Row': { machineName: 'Cable tower B', setupNotes: 'Wide neutral handle, chest pad notch 4.', benchSetting: '', seatSetting: 'Pad 4', incrementKg: 2.5 },
        },
        preferredSubstitutions: { 'Barbell Bench Press': 'Dumbbell Bench Press' },
        equipment: {
          barbell: true, rack: true, dumbbells: true, bench: true, cables: true,
          pullupBar: true, bands: true, kettlebells: true, ezBar: true, treadmill: false,
          machine: true, smith: false, suspension: false, abWheel: true, sled: false,
          sandbag: false, erg: false,
        },
        bandWeights: { L: 10, M: 20, H: 30 },
        plateSetup: {
          kg: { bar: 20, plates: [25, 20, 15, 10, 5, 2.5, 1.25], counts: { '25': 2, '20': 2, '15': 2, '10': 2, '5': 2, '2.5': 2, '1.25': 2 } },
          lb: { bar: 45, plates: [45, 35, 25, 10, 5, 2.5], counts: {} },
        },
        dumbbells: { kg: [6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32, 36], lb: [] },
        machineStacks: { leg_press: { unit: 'kg', weights: [20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120] } },
      }, {
        id: 'eq_demo_home',
        name: 'Home garage',
        environmentKind: 'home',
        notes: 'Dumbbells to 32 kg, rack, bench and bands. No machines or cable stack.',
        resistanceIncrementKg: 1,
        exerciseSetups: {
          'Dumbbell Bench Press': { machineName: 'Flat bench', setupNotes: 'Bench flat; dumbbells from the rack.', benchSetting: 'Flat', seatSetting: '', incrementKg: 2 },
        },
        preferredSubstitutions: { 'Barbell Bench Press': 'Dumbbell Bench Press', 'Cable Row': 'One-Arm Dumbbell Row' },
        equipment: {
          barbell: true, rack: true, dumbbells: true, bench: true, cables: false,
          pullupBar: true, bands: true, kettlebells: false, ezBar: false, treadmill: false,
          machine: false, smith: false, suspension: false, abWheel: false, sled: false,
          sandbag: false, erg: false,
        },
        bandWeights: { L: 5, M: 15, H: 25 },
        plateSetup: {
          kg: { bar: 20, plates: [20, 10, 5, 2.5, 1.25], counts: {} },
          lb: { bar: 45, plates: [45, 25, 10, 5], counts: {} },
        },
        dumbbells: { kg: [4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 28, 32], lb: [] },
        machineStacks: {},
      }, {
        id: 'eq_demo_hotel',
        name: 'Hotel gym',
        environmentKind: 'hotel',
        notes: 'Dumbbells to 20 kg, one bench and resistance bands only.',
        resistanceIncrementKg: 2,
        exerciseSetups: {},
        preferredSubstitutions: { 'Barbell Bench Press': 'Dumbbell Bench Press' },
        equipment: {
          barbell: false, rack: false, dumbbells: true, bench: true, cables: false,
          pullupBar: false, bands: true, kettlebells: false, ezBar: false, treadmill: true,
          machine: false, smith: false, suspension: false, abWheel: false, sled: false,
          sandbag: false, erg: false,
        },
        bandWeights: { L: 5, M: 12, H: 20 },
        plateSetup: {
          kg: { bar: 20, plates: [25, 20, 15, 10, 5, 2.5, 1.25], counts: {} },
          lb: { bar: 45, plates: [45, 35, 25, 10, 5, 2.5], counts: {} },
        },
        dumbbells: { kg: [5, 7.5, 10, 12.5, 15, 17.5, 20], lb: [] },
        machineStacks: {},
      }],
      activeEquipmentProfileId: 'eq_demo_gym',
      schedulePreferences: {
        scheduleType: 'hybrid',
        preferredDays: ['mon', 'tue', 'thu', 'fri', 'sat'],
        unavailableDays: ['sun'],
        recoveryDays: ['sun'],
        rotatingOffset: 0,
        fixedCommitments: [{ id: 'cm_demo_race', label: 'Weekend 10K race', day: 'sat' }],
      },
      substitutions: {
        preferred: { 'Barbell Bench Press': 'Dumbbell Bench Press' },
        excluded: { 'Barbell Bench Press': ['Machine Bench Press'] },
        history: { 'Barbell Bench Press': { 'Dumbbell Bench Press': 2, 'Machine Chest Press': 1 } },
      },
      restPeriods: { warmup: 45, compound: 180, accessory: 120, isolation: 90 },
      restTimerEnabled: true,
      restAlertSound: true,
      restAlertVolume: 0.4,
      restOverrides: { 'Barbell Bench Press': 180, 'Back Squat': 210, 'Conventional Deadlift': 240 },
      exercisePrefs: {
        'Barbell Bench Press': { note: 'Pause on the chest; drive with the feet.' },
        'Back Squat': { note: 'Brace before descending; keep the bar over mid-foot.' },
      },
      favouriteExercises: {
        barbell_bench_press: true,
        back_squat: true,
        romanian_deadlift: true,
        pull_up: true,
      },
      previousValuesScope: 'all',
      effortTrackingMode: 'rir',
      workoutPresentation: 'standard',
      experiencePreset: 'hybrid',
      rateWarmupEffort: false,
      completeSetOnEffort: false,
      showPlateHints: true,
      autoWarmupRamp: false,
      keepAwake: true,
      livePR: true,
      hybridTraining: true,
      modules: { running: true, fasting: false, health: true, recovery: true },
      ui: { dashboard: { experience: 'next' } },
      targetWeight: 68,
      rateGoal: { dir: 'lose', by: 'w', lo: 0.2, hi: 0.5 },
      avatarDataUrl: null,
      healthSourcePriority: 'health-connect',
    },
    profileSections: { order: null, hidden: [] },
    dashboardTiles: { order: null, hidden: null },
    hybridScore: { history: [], xp: 0, lastRecordedDate: null },
    overtrainingAck: null,
    _overtrainingPushedDate: null,
    streakFreezes: { available: 1, used: [], earnedTier: 0 },
    // Internal metadata consumed only by the demo seed/status indicator.
    _demoMeta: {
      version: 1,
      generatedForDate: todayISO,
      athlete: DEMO_ATHLETE_NAME,
      activationId: DEMO_ACTIVATION_ID,
    },
    _demoRoutes: runHints,
  };
}

/**
 * Deterministically derive GPS route records for the demo's GPS runs.
 * @param {any} state
 */
export function buildDemoRouteRecords(state) {
  const hints = Array.isArray(state?._demoRoutes) ? state._demoRoutes : [];
  return hints.map((hint) => {
    const coords = syntheticRouteForRun(
      hint.distanceKm,
      DEMO_CLOCK_SEED + hint.week * 97 + (hint.day === 'sat' ? 13 : 6),
    );
    const startTs = Date.parse(isoAt(hint.date, 6, 45));
    const activationId = hint.weekKey.startsWith('arch:') ? DEMO_PREVIOUS_ACTIVATION_ID : DEMO_ACTIVATION_ID;
    const programId = activationId === DEMO_PREVIOUS_ACTIVATION_ID ? DEMO_PREVIOUS_PROGRAM_ID : DEMO_PROGRAM_ID;
    return {
      id: `route:${hint.sessionId}`,
      sessionId: hint.sessionId,
      activationId,
      programId,
      week: String(hint.week),
      day: hint.day,
      localDate: hint.date,
      startTs,
      updatedTs: startTs + 45 * 60 * 1000,
      version: 4,
      legacyKey: null,
      slotKey: `${activationId}|${hint.week}|${hint.day}`,
      quality: null,
      coordinates: coords,
    };
  });
}

/** Remove internal generator-only metadata before persisting canonical state. */
export function stripDemoGeneratorMeta(state) {
  if (!state || typeof state !== 'object') return state;
  delete state._demoRoutes;
  return state;
}

/** Photo dates for the demo's synthetic progress snapshots. */
export function demoPhotoDates(now = new Date(), tz) {
  const today = localDayKey(now, tz) || todayKey(tz, now);
  return [
    { date: addDaysISO(today, -42), note: 'Start of the strength block — demo snapshot' },
    { date: addDaysISO(today, -7), note: 'Week 12 check-in — demo snapshot' },
  ];
}
