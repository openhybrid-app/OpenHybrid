// @ts-check
// =============================================================================
// SYNTHETIC ATHLETE (scripts/lib/synthetic-athlete.mjs)
//
// A DETERMINISTIC, entirely fictional training history for browser checks.
// It never reads the device, a file, a network response or real athlete data:
// every value below is authored here, and the same options always produce the
// same state. That is the point — a check can assert a progression, a PR, a
// bodyweight trend and a hybrid week without depending on whoever runs it.
//
// The fixture deliberately covers the shape UX1 needs:
//   • four completed weeks of progressive strength work (with `tr` stamped on
//     every completed set, so the real engine can suggest the next load);
//   • a current week with empty planned rows, so the cockpit opens honestly;
//   • one all-time PR week, dated bodyweight readings and a target corridor;
//   • hybrid days: a lift and a run on the same real date;
//   • finished session sidecars, gym stats and a workout note.
//
// Use it in a Playwright check with `SYNTHETIC_CLOCK_ISO` pinned before the
// first navigation. Never write it over an athlete's storage in product code.
// =============================================================================

export const SYNTHETIC_STORAGE_KEY = 'hybrid_engine_v2_state';
export const SYNTHETIC_TODAY = '2026-11-30'; // a Monday
export const SYNTHETIC_CLOCK_ISO = '2026-11-30T09:00:00+11:00';
export const SYNTHETIC_TIMEZONE = 'Australia/Sydney';
export const SYNTHETIC_PROGRAM_ID = 'synthetic_hybrid_build';
export const SYNTHETIC_ACTIVATION_ID = 'act_synthetic_hybrid';
export const SYNTHETIC_SETTINGS_PROFILE_ID = 'eq_synthetic_gym';

const MONDAY_OF_WEEK = Object.freeze({
  1: '2026-11-02',
  2: '2026-11-09',
  3: '2026-11-16',
  4: '2026-11-23',
  5: SYNTHETIC_TODAY,
});

const DAY_OFFSET = Object.freeze({ mon: 0, tue: 1, wed: 2, thu: 3, fri: 4, sat: 5, sun: 6 });

const LIFT_LOADS = Object.freeze({
  'Barbell Bench Press': [72.5, 75, 77.5, 80],
  'Barbell Row': [65, 67.5, 70, 72.5],
  'Overhead Press': [40, 42.5, 45, 47.5],
  'Back Squat': [92.5, 97.5, 100, 102.5],
  'Romanian Deadlift': [75, 77.5, 80, 82.5],
  'Walking Lunge': [20, 20, 22.5, 22.5],
  'Incline Dumbbell Press': [28, 28, 30, 30],
  'Lateral Raise': [10, 10, 12, 12],
  'Cable Triceps Pushdown': [22.5, 22.5, 25, 25],
});

const LIFT_SETS = Object.freeze({
  'Barbell Bench Press': 4,
  'Barbell Row': 3,
  'Overhead Press': 3,
  'Back Squat': 4,
  'Romanian Deadlift': 3,
  'Walking Lunge': 3,
  'Incline Dumbbell Press': 3,
  'Lateral Raise': 3,
  'Cable Triceps Pushdown': 3,
});

const LIFT_REPS = Object.freeze({
  'Barbell Bench Press': 5,
  'Barbell Row': 8,
  'Overhead Press': 5,
  'Back Squat': 5,
  'Romanian Deadlift': 8,
  'Walking Lunge': 10,
  'Incline Dumbbell Press': 10,
  'Lateral Raise': 12,
  'Cable Triceps Pushdown': 12,
});

const LIFT_REST = Object.freeze({
  'Barbell Bench Press': 180,
  'Barbell Row': 120,
  'Overhead Press': 120,
  'Back Squat': 180,
  'Romanian Deadlift': 150,
  'Walking Lunge': 90,
  'Incline Dumbbell Press': 90,
  'Lateral Raise': 60,
  'Cable Triceps Pushdown': 60,
});

const UPPER = ['Barbell Bench Press', 'Barbell Row', 'Overhead Press'];
const LOWER = ['Back Squat', 'Romanian Deadlift', 'Walking Lunge'];
const PUSH = ['Incline Dumbbell Press', 'Lateral Raise', 'Cable Triceps Pushdown'];

/** @param {string} iso @param {number} days */
function addDays(iso, days) {
  const date = new Date(`${iso}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** @param {number} week @param {string} day */
function dateInWeek(week, day) {
  const monday = MONDAY_OF_WEEK[/** @type {keyof typeof MONDAY_OF_WEEK} */ (week)];
  return addDays(monday, DAY_OFFSET[/** @type {keyof typeof DAY_OFFSET} */ (day)]);
}

/**
 * One completed working set. `tr` is the prescription captured with the set;
 * without it the engine correctly refuses to infer a progression requirement.
 * @param {number} weight canonical kilograms
 * @param {number} reps
 * @param {{ target?: number, rpe?: number, basis?: 'each'|'total', note?: string }} [options]
 */
function completedSet(weight, reps, options = {}) {
  return {
    w: String(weight),
    r: String(reps),
    c: true,
    tr: String(options.target || reps),
    ...(options.rpe ? { rpe: String(options.rpe) } : {}),
    ...(options.basis ? { basis: options.basis } : {}),
    ...(options.note ? { note: options.note } : {}),
  };
}

/** @param {number} count */
function blankRows(count) {
  return Array.from({ length: count }, () => ({ r: '' }));
}

/**
 * The completed session for one lift in one historical week.
 * @param {string} lift
 * @param {number} weekIndex 0-based, weeks 1–4
 */
function historicalSets(lift, weekIndex) {
  const load = LIFT_LOADS[/** @type {keyof typeof LIFT_LOADS} */ (lift)][weekIndex];
  const target = LIFT_REPS[/** @type {keyof typeof LIFT_REPS} */ (lift)];
  const count = LIFT_SETS[/** @type {keyof typeof LIFT_SETS} */ (lift)];
  // Week 1 has one honest miss; the newest session is clean so the current
  // week has a real load-up suggestion rather than a guessed hold.
  const reps = Array.from({ length: count }, (_, index) => {
    if (weekIndex === 0 && lift === 'Barbell Bench Press' && index === count - 1) return target - 1;
    return target;
  });
  return reps.map((value, index) => completedSet(load, value, {
    target,
    rpe: 7 + Math.min(2, Math.round(index / 2)),
    basis: lift.includes('Dumbbell') || lift === 'Lateral Raise' ? 'total' : undefined,
  }));
}

/** @param {Record<string, any>} lifts @param {string[]} order */
function dayLifts(lifts, order) {
  return { lifts, liftOrder: order };
}

/** @param {number} week @param {string} day */
function completedStatus(plannedSets, completedSets, { runLogged = false, finishedAt }) {
  return {
    plannedSets,
    completedSets,
    skippedSets: Math.max(0, plannedSets - completedSets),
    plannedRun: runLogged,
    runLogged,
    adherencePct: plannedSets > 0 ? Math.min(100, Math.round((completedSets / plannedSets) * 100)) : (runLogged ? 100 : null),
    modified: false,
    finishedAt,
  };
}

/**
 * Build the fictional athlete state.
 *
 * @param {{ theme?: 'dark'|'light', palette?: string, weightUnit?: 'kg'|'lbs', distanceUnit?: 'km'|'mi' }} [options]
 * @returns {any}
 */
export function buildSyntheticAthleteState(options = {}) {
  const theme = options.theme === 'light' ? 'light' : 'dark';
  const palette = options.palette || (theme === 'light' ? 'midnight' : 'midnight');
  const weightUnit = options.weightUnit === 'lbs' ? 'lbs' : 'kg';
  const distanceUnit = options.distanceUnit === 'mi' ? 'mi' : 'km';

  const program = {
    id: SYNTHETIC_PROGRAM_ID,
    name: 'Synthetic Hybrid Build',
    totalWeeks: 8,
    isPrimaryCustomization: true,
    sourceProgramId: 'hybrid_engine',
    progressionStyle: 'double',
    dossier: { creator: 'Synthetic fixture', focus: 'Hybrid strength and running' },
    days: {
      mon: { title: 'Upper Strength', badge: 'Upper', color: '#3b82f6', desc: 'Bench, row and press.', runs: 'Rest', lifts: UPPER },
      tue: { title: 'Lower Strength', badge: 'Lower', color: '#8b5cf6', desc: 'Squat and hinge.', runs: 'Rest', lifts: LOWER },
      wed: { title: 'Recovery', badge: 'Rest', color: '#64748b', desc: 'Easy walk and mobility.', runs: 'Rest', lifts: [] },
      thu: { title: 'Push + Easy Run', badge: 'Hybrid', color: '#f97316', desc: 'Push accessories, then an easy 6 km.', runs: 'Easy run · 6 km', lifts: PUSH },
      fri: { title: 'Recovery', badge: 'Rest', color: '#64748b', desc: 'Mobility.', runs: 'Rest', lifts: [] },
      sat: { title: 'Long Run', badge: 'Run', color: '#14b8a6', desc: 'Aerobic base.', runs: 'Long run · 12 km', lifts: [] },
      sun: { title: 'Rest', badge: 'Rest', color: '#64748b', desc: 'Full rest.', runs: 'Rest', lifts: [] },
    },
    weeklyVolModifiers: {
      1: { sets: 3, reps: 5, intensityLabel: 'Base' },
      2: { sets: 3, reps: 5, intensityLabel: 'Build' },
      3: { sets: 4, reps: 5, intensityLabel: 'Build' },
      4: { sets: 4, reps: 5, intensityLabel: 'Peak' },
      5: { sets: 4, reps: 5, intensityLabel: 'Peak' },
      6: { sets: 4, reps: 5, intensityLabel: 'Peak' },
      7: { sets: 3, reps: 5, intensityLabel: 'Deload' },
      8: { sets: 3, reps: 5, intensityLabel: 'Rebuild' },
    },
    prescriptions: {},
  };

  for (const day of ['mon', 'tue', 'thu']) {
    program.prescriptions[day] = {};
    for (const lift of program.days[day].lifts) {
      program.prescriptions[day][lift] = {
        sets: LIFT_SETS[/** @type {keyof typeof LIFT_SETS} */ (lift)],
        reps: LIFT_REPS[/** @type {keyof typeof LIFT_REPS} */ (lift)],
        restSec: LIFT_REST[/** @type {keyof typeof LIFT_REST} */ (lift)],
      };
    }
  }

  const weeks = /** @type {Record<string, any>} */ ({});
  const completedDays = [
    { day: 'mon', week: 1, title: 'Upper Strength', run: null },
    { day: 'tue', week: 1, title: 'Lower Strength', run: null },
    { day: 'thu', week: 1, title: 'Push + Easy Run', run: { dist: '6.0', time: '31:20', rpe: '7' } },
    { day: 'sat', week: 1, title: 'Long Run', run: { dist: '10.0', time: '54:00', rpe: '6' } },
    { day: 'mon', week: 2, title: 'Upper Strength', run: null },
    { day: 'tue', week: 2, title: 'Lower Strength', run: null },
    { day: 'thu', week: 2, title: 'Push + Easy Run', run: { dist: '6.0', time: '30:40', rpe: '7.5' } },
    { day: 'sat', week: 2, title: 'Long Run', run: { dist: '11.0', time: '58:30', rpe: '6.5' } },
    { day: 'mon', week: 3, title: 'Upper Strength', run: null },
    { day: 'tue', week: 3, title: 'Lower Strength', run: null },
    { day: 'thu', week: 3, title: 'Push + Easy Run', run: { dist: '6.0', time: '30:10', rpe: '8' } },
    { day: 'sat', week: 3, title: 'Long Run', run: { dist: '12.0', time: '62:00', rpe: '7' } },
    { day: 'mon', week: 4, title: 'Upper Strength', run: null },
    { day: 'tue', week: 4, title: 'Lower Strength', run: null },
    { day: 'thu', week: 4, title: 'Push + Easy Run', run: { dist: '6.0', time: '29:50', rpe: '8' } },
    { day: 'sat', week: 4, title: 'Long Run', run: { dist: '12.0', time: '61:30', rpe: '7' } },
  ];

  for (let week = 1; week <= 4; week++) {
    const key = String(week);
    const weekStart = dateInWeek(week, 'mon');
    const weekIndex = week - 1;
    const lifts = /** @type {Record<string, any>} */ ({});
    const liftOrder = /** @type {Record<string, string[]>} */ ({});
    const dates = /** @type {Record<string, string>} */ ({});
    const sessionStatus = /** @type {Record<string, string>} */ ({});
    const sessionSummary = /** @type {Record<string, any>} */ ({});
    const gymStats = /** @type {Record<string, any>} */ ({});
    const gymRpe = /** @type {Record<string, string>} */ ({});
    const notes = /** @type {Record<string, string>} */ ({});
    const runSessions = /** @type {Record<string, any[]>} */ ({});

    for (const entry of completedDays.filter((row) => row.week === week)) {
      const date = dateInWeek(week, entry.day);
      dates[entry.day] = date;
      const dayLiftNames = entry.day === 'mon' ? UPPER : entry.day === 'tue' ? LOWER : entry.day === 'thu' ? PUSH : [];
      if (dayLiftNames.length) {
        lifts[entry.day] = Object.fromEntries(dayLiftNames.map((lift) => [lift, historicalSets(lift, weekIndex)]));
        liftOrder[entry.day] = [...dayLiftNames];
        const planned = dayLiftNames.reduce((sum, lift) => sum + LIFT_SETS[/** @type {keyof typeof LIFT_SETS} */ (lift)], 0);
        sessionStatus[entry.day] = 'finished';
        sessionSummary[entry.day] = completedStatus(planned, planned, {
          runLogged: !!entry.run,
          finishedAt: `${date}T${entry.day === 'thu' ? '18:10' : '08:40'}:00+11:00`,
        });
        gymStats[entry.day] = {
          time: entry.day === 'tue' ? '58:00' : '52:00',
          avgHR: entry.day === 'tue' ? '124' : '118',
          maxHR: entry.day === 'tue' ? '152' : '146',
          cals: entry.day === 'tue' ? '470' : '420',
        };
        gymRpe[entry.day] = entry.day === 'tue' ? '8.5' : '8';
        notes[entry.day] = entry.day === 'mon'
          ? 'Bench moved well. Paused every rep.'
          : entry.day === 'tue'
            ? 'Squat depth consistent; last set was hard.'
            : 'Push accessories, then an easy run.';
      }
      if (entry.run) {
        runSessions[entry.day] = [{
          sessionId: `synth-run-${week}-${entry.day}`,
          source: 'gps',
          type: 'run',
          localDate: date,
          dist: entry.run.dist,
          time: entry.run.time,
          rpe: entry.run.rpe,
        }];
        sessionStatus[entry.day] = 'finished';
        sessionSummary[entry.day] = sessionSummary[entry.day] || completedStatus(0, 0, {
          runLogged: true,
          finishedAt: `${date}T18:40:00+11:00`,
        });
        sessionSummary[entry.day].runLogged = true;
        sessionSummary[entry.day].plannedRun = true;
        if (sessionSummary[entry.day].adherencePct == null) sessionSummary[entry.day].adherencePct = 100;
      }
    }

    weeks[key] = {
      activationId: SYNTHETIC_ACTIVATION_ID,
      programId: SYNTHETIC_PROGRAM_ID,
      weekStart,
      dates,
      lifts,
      liftOrder,
      liftMeta: {},
      runs: {},
      runSessions,
      notes,
      gymRpe,
      gymStats,
      bodyWeight: {},
      sessionStatus,
      sessionSummary,
    };
  }

  // Current week: the plan is present and the rows are honestly empty. The
  // cockpit materialises the prescriptions from the same sidecar the engine
  // reads, so nothing is pre-filled with a fabricated performance.
  const currentLifts = {
    mon: Object.fromEntries(UPPER.map((lift) => [lift, blankRows(LIFT_SETS[/** @type {keyof typeof LIFT_SETS} */ (lift)])])),
    tue: Object.fromEntries(LOWER.map((lift) => [lift, blankRows(LIFT_SETS[/** @type {keyof typeof LIFT_SETS} */ (lift)])])),
    thu: Object.fromEntries(PUSH.map((lift) => [lift, blankRows(LIFT_SETS[/** @type {keyof typeof LIFT_SETS} */ (lift)])])),
  };
  weeks['5'] = {
    activationId: SYNTHETIC_ACTIVATION_ID,
    programId: SYNTHETIC_PROGRAM_ID,
    weekStart: dateInWeek(5, 'mon'),
    dates: {},
    lifts: currentLifts,
    liftOrder: { mon: [...UPPER], tue: [...LOWER], thu: [...PUSH] },
    liftMeta: { mon: {}, tue: {}, thu: {} },
    runs: {},
    runSessions: {},
    notes: {},
    gymRpe: {},
    gymStats: {},
    bodyWeight: {},
    sessionStatus: {},
    sessionSummary: {},
  };

  const bodyWeightLog = [
    { date: '2026-10-26', weight: 84.2 },
    { date: '2026-11-02', weight: 83.8 },
    { date: '2026-11-09', weight: 83.4 },
    { date: '2026-11-16', weight: 83.0 },
    { date: '2026-11-23', weight: 82.6 },
    { date: '2026-11-30', weight: 82.3 },
  ];

  return {
    schemaVersion: 18,
    unitBasis: 'kg',
    currentWeek: '5',
    activeProgramId: SYNTHETIC_PROGRAM_ID,
    activeActivationId: SYNTHETIC_ACTIVATION_ID,
    onboardingComplete: true,
    settings: { sex: 'male',
      name: 'Synthetic Athlete',
      theme,
      palette,
      weightUnit,
      distanceUnit,
      weekStartDay: 'mon',
      textSize: 'default',
      reducedMotion: 'system',
      keepAwake: true,
      livePR: true,
      haptics: true,
      showPlateHints: true,
      autoWarmupRamp: false,
      previousValuesScope: 'program',
      notificationsEnabled: false,
      fitnessGoal: 'strength',
      fitnessLevel: 'intermediate',
      trainingDays: 4,
      sessionLength: 60,
      targetWeight: 79,
      rateGoal: { dir: 'lose', by: 'w', lo: 0.2, hi: 0.5 },
      modules: { running: true, fasting: true, health: true, recovery: true },
      hybridTraining: true,
      equipment: ['barbell', 'dumbbells', 'cables', 'machines'],
      bandWeights: {},
      equipmentProfiles: [{
        id: SYNTHETIC_SETTINGS_PROFILE_ID,
        name: 'Synthetic commercial gym',
        equipment: ['barbell', 'dumbbells', 'cables', 'machines'],
        bandWeights: {},
        plateSetup: {
          kg: { bar: 20, plates: [25, 20, 15, 10, 5, 2.5, 1.25], counts: {} },
          lb: { bar: 45, plates: [45, 35, 25, 10, 5, 2.5], counts: {} },
        },
      }],
      activeEquipmentProfileId: SYNTHETIC_SETTINGS_PROFILE_ID,
      exercisePrefs: {
        'id:barbell_bench_press': { note: 'Pause on the chest; drive with the legs.' },
        'id:barbell_row': { note: 'Keep the torso still; pull to the lower ribs.' },
      },
      favouriteExercises: { 'barbell_bench_press': true },
      restOverrides: { 'Barbell Bench Press': 180 },
    },
    customPrograms: [program],
    activations: [{
      id: SYNTHETIC_ACTIVATION_ID,
      programId: SYNTHETIC_PROGRAM_ID,
      startWeek: 1,
      status: 'active',
      startedAt: '2026-11-02T08:00:00+11:00',
    }],
    weeks,
    weekSchedule: {},
    bodyWeightLog,
    bodyMeasurements: [
      { date: '2026-11-02', waist: 86.0, chest: 104.0, arm_l: 36.0, arm_r: 36.2 },
      { date: '2026-11-30', waist: 84.5, chest: 104.5, arm_l: 36.2, arm_r: 36.4 },
    ],
    progressPhotos: [],
    routines: [],
    libraryFolders: [],
    customExercises: [],
    programLibrary: { bookmarks: [], completions: [], recentlyViewed: [], personalRatings: {}, activeFilters: {} },
    lastBackupAt: '2026-11-29T20:00:00+11:00',
  };
}

/**
 * The clock instant the fixture is authored for. Pin it before navigation so
 * "today" is Monday 30 November 2026 in the fixture's timezone.
 */
export const SYNTHETIC_CLOCK_MS = Date.parse(SYNTHETIC_CLOCK_ISO);
