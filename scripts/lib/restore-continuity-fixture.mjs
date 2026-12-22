// @ts-check
// =============================================================================
// SYNTHETIC RESTORE CONTINUITY FIXTURE (scripts/lib/restore-continuity-fixture.mjs)
//
// A deterministic, entirely fictional mid-program training record used by
// restore preview/round-trip tests and real-browser acceptance. Never derived
// from a person's real data. Covers:
//   • active custom program at week 4 of 8 with a paused older activation;
//   • partial weeks, modified/substituted sessions, rescheduled day + extra
//     session, histories in numeric and archived week slots;
//   • progression/equipment/setup preferences, deload history, custom/archived
//     programs, routines, custom exercises and exercise setup presets;
//   • an interrupted workout (program draft or independent one-off session);
//   • Health Connect/Garmin summary history and photo metadata;
//   • explicit no-active-program, legacy schema and long-break variants.
// =============================================================================
export const FIXTURE_PROGRAM_ID = 'fixture_hybrid_block';
export const FIXTURE_ACTIVATION_ID = 'act_fixture_run_2026';
export const FIXTURE_ARCHIVED_PROGRAM_ID = 'fixture_archived_block';
export const FIXTURE_SECOND_PROGRAM_ID = 'fixture_second_block';
export const FIXTURE_ONE_OFF_KEY = 'session:str_fixture_unfinished';

const done = (w, r = 5, extra = {}) => ({ c: true, w: String(w), r: String(r), ...extra });
const pending = (w, r = 5, extra = {}) => ({ c: false, w: String(w), r: String(r), ...extra });

export const FIXTURE_PROGRAM = {
  id: FIXTURE_PROGRAM_ID,
  name: 'Fixture Mid-Program Block',
  totalWeeks: 8,
  category: 'hybrid',
  equipmentTier: 'home',
  difficulty: 'intermediate',
  days: {
    mon: { title: 'Lower Strength', lifts: ['Back Squat', 'Romanian Deadlift'], runs: 'Rest' },
    tue: { title: 'Upper Strength', lifts: ['Bench Press', 'Barbell Row'], runs: 'Rest' },
    wed: { title: 'Easy Run', lifts: [], runs: '30 min easy' },
    thu: { title: 'Tempo Run', lifts: [], runs: 'Tempo 25 min' },
    fri: { title: 'Full Body', lifts: ['Deadlift', 'Overhead Press'], runs: 'Rest' },
    sat: { title: 'Long Run', lifts: [], runs: 'Long 45 min' },
    sun: { title: 'Rest', lifts: [], runs: 'Rest' },
  },
  weeklyVolModifiers: {
    '1': { sets: 3, reps: 8, intensityLabel: 'Base' },
    '2': { sets: 3, reps: 8, intensityLabel: 'Build' },
    '3': { sets: 4, reps: 6, intensityLabel: 'Peak' },
    '4': { sets: 3, reps: 8, intensityLabel: 'Deload week', deload: true },
    '5': { sets: 3, reps: 8, intensityLabel: 'Build' },
    '6': { sets: 3, reps: 6, intensityLabel: 'Build' },
    '7': { sets: 3, reps: 5, intensityLabel: 'Peak' },
    '8': { sets: 2, reps: 5, intensityLabel: 'Test' },
  },
};

export const FIXTURE_SECOND_PROGRAM = {
  id: FIXTURE_SECOND_PROGRAM_ID,
  name: 'Fixture Second Block',
  totalWeeks: 4,
  days: {
    mon: { title: 'Fixture Push', lifts: ['Bench Press'], runs: 'Rest' },
    wed: { title: 'Fixture Pull', lifts: ['Barbell Row'], runs: 'Rest' },
  },
  weeklyVolModifiers: { '1': { sets: 3, reps: 10, intensityLabel: 'Base' } },
};

export const FIXTURE_ARCHIVED_PROGRAM = {
  id: FIXTURE_ARCHIVED_PROGRAM_ID,
  name: 'Fixture Archived Block',
  totalWeeks: 4,
  archived: true,
  archivedAt: '2026-08-01T00:00:00.000Z',
  days: {
    mon: { title: 'Archived Strength', lifts: ['Back Squat'], runs: 'Rest' },
  },
  weeklyVolModifiers: { '1': { sets: 3, reps: 5, intensityLabel: 'Base' } },
};

export const FIXTURE_ROUTINE = {
  id: 'rtn_fixture_push',
  kind: 'routine',
  name: 'Fixture Push Routine',
  folderId: 'fld_fixture_strength',
  category: 'strength',
  note: 'Fixture routine note',
  days: { mon: { title: 'Push session', lifts: ['Bench Press', 'Overhead Press'] } },
  prescriptions: {
    mon: {
      'Bench Press': { sets: 3, reps: 8, weight: 72.5, restSec: 150 },
      'Overhead Press': { sets: 3, reps: '8', weight: 45, restSec: 120 },
    },
  },
};

/**
 * @param {{
 *   schemaVersion?: number,
 *   unfinished?: 'program'|'one-off'|'none',
 *   healthConnected?: boolean,
 *   weekStartedAt?: string,
 *   activeProgramId?: string,
 *   includeActivePlan?: boolean,
 * }} [options]
 */
export function fixtureMidProgramState(options = {}) {
  const schemaVersion = options.schemaVersion ?? 18;
  const unfinished = options.unfinished ?? 'program';
  const weeks = {
    '1': {
      activationId: FIXTURE_ACTIVATION_ID,
      programId: FIXTURE_PROGRAM_ID,
      dates: { mon: '2026-10-26', tue: '2026-10-27', sat: '2026-10-31' },
      lifts: {
        mon: {
          'Back Squat': [done(90, 5), done(90, 5), done(90, 5)],
          'Landmine Row': [done(25, 10), done(25, 10), done(25, 10)],
        },
        tue: {
          'Bench Press': [done(70, 8), done(70, 8), done(70, 8)],
          'Barbell Row': [done(60, 8), done(60, 8)],
        },
      },
      liftMeta: {
        mon: { 'Landmine Row': { origin: 'swap', replaces: 'Romanian Deadlift' } },
        tue: {},
      },
      liftOrder: { mon: ['Back Squat', 'Landmine Row'], tue: ['Bench Press', 'Barbell Row'] },
      runSessions: { sat: [{ sessionId: 'run_fixture_w1', localDate: '2026-10-31', dist: '8', time: '44:00', type: 'run', rpe: '5' }] },
      runs: {},
      notes: { mon: 'Fixture week 1 left knee felt fine', tue: 'Paused reps last set' },
      gymRpe: { mon: '7', tue: '8' },
      bodyWeight: {},
      gymStats: { mon: { time: '52:00' }, tue: { time: '48:00' } },
      sessionStatus: { mon: 'finished', tue: 'finished' },
      sessionSummary: {
        mon: { plannedSets: 3, completedSets: 3, skippedSets: 0, actualCompletedSets: 3, modified: true, finishedAt: '2026-10-26T09:00:00.000Z' },
        tue: { plannedSets: 4, completedSets: 4, skippedSets: 0, actualCompletedSets: 4, modified: false, finishedAt: '2026-10-27T09:00:00.000Z' },
      },
    },
    '2': {
      activationId: FIXTURE_ACTIVATION_ID,
      programId: FIXTURE_PROGRAM_ID,
      dates: { mon: '2026-11-02' },
      lifts: { mon: { 'Back Squat': [done(92.5, 5), done(92.5, 5), done(92.5, 5)] } },
      liftMeta: { mon: {} },
      liftOrder: { mon: ['Back Squat'] },
      runSessions: {}, runs: {},
      notes: { mon: 'Partial week only lower body logged' },
      gymRpe: { mon: '7.5' },
      bodyWeight: {},
      gymStats: { mon: { time: '40:00' } },
      sessionStatus: { mon: 'finished' },
      sessionSummary: { mon: { plannedSets: 3, completedSets: 3, skippedSets: 0, actualCompletedSets: 3, modified: false, finishedAt: '2026-11-02T09:00:00.000Z' } },
    },
    '3': {
      activationId: FIXTURE_ACTIVATION_ID,
      programId: FIXTURE_PROGRAM_ID,
      dates: { tue: '2026-11-10', sat: '2026-11-14' },
      lifts: { tue: { 'Bench Press': [done(72.5, 8), done(72.5, 8), done(72.5, 8), done(72.5, 8)] } },
      liftMeta: { tue: {} },
      liftOrder: { tue: ['Bench Press'] },
      runSessions: { sat: [{ sessionId: 'run_fixture_w3', localDate: '2026-11-14', dist: '12', time: '62:00', type: 'run' }] },
      runs: {},
      notes: { tue: 'Moved from Thursday' },
      gymRpe: { tue: '8' },
      bodyWeight: {},
      gymStats: { tue: { time: '45:00' } },
      sessionStatus: { tue: 'finished' },
      sessionSummary: { tue: { plannedSets: 4, completedSets: 4, skippedSets: 0, actualCompletedSets: 4, modified: false, finishedAt: '2026-11-10T09:00:00.000Z' } },
    },
    '4': {
      activationId: FIXTURE_ACTIVATION_ID,
      programId: FIXTURE_PROGRAM_ID,
      sessionTitle: 'Lower Strength',
      dates: unfinished === 'program'
        ? { mon: '2026-11-16' }
        : { mon: '2026-11-16' },
      lifts: unfinished === 'program'
        ? { mon: { 'Back Squat': [done(95, 5), pending(95, 5), pending(95, 5)] } }
        : {},
      liftMeta: { mon: {} },
      liftOrder: { mon: unfinished === 'program' ? ['Back Squat'] : [] },
      runSessions: {}, runs: {},
      notes: unfinished === 'program' ? { mon: 'Draft interrupted after set one' } : {},
      gymRpe: {},
      bodyWeight: {},
      gymStats: unfinished === 'program'
        ? { mon: { time: '11:20', startedAt: '2026-11-16T08:45:00.000Z' } }
        : {},
      sessionStatus: unfinished === 'program' ? { mon: 'in_progress' } : {},
      sessionSummary: {},
    },
    'arch:fixture_old_run:1': {
      activationId: 'act_fixture_paused',
      programId: FIXTURE_PROGRAM_ID,
      dates: { mon: '2026-09-07' },
      lifts: { mon: { 'Back Squat': [done(85, 5), done(85, 5)] } },
      notes: { mon: 'Earlier run kept as archived history' },
      sessionStatus: { mon: 'finished' },
    },
  };
  if (unfinished === 'one-off') {
    weeks[FIXTURE_ONE_OFF_KEY] = {
      sessionId: 'str_fixture_unfinished',
      sessionKind: 'empty',
      sessionTitle: 'Fixture Unfinished One-Off',
      sessionDay: 'mon',
      startedAt: '2026-11-16T08:50:00.000Z',
      programId: null,
      dates: { mon: '2026-11-16' },
      runs: {}, runSessions: {},
      lifts: { mon: { 'Landmine Row': [pending(30, 10), pending(30, 10)] } },
      liftOrder: { mon: ['Landmine Row'] },
      liftMeta: { mon: {} },
      notes: { mon: '' },
      gymRpe: { mon: '' },
      bodyWeight: {},
      gymStats: { mon: { time: '04:10', startedAt: '2026-11-16T08:50:00.000Z' } },
    };
  }
  const activeProgramId = options.includeActivePlan === false
    ? ''
    : (options.activeProgramId ?? FIXTURE_PROGRAM_ID);
  const state = {
    schemaVersion,
    unitBasis: 'kg',
    currentWeek: '4',
    activeProgramId,
    activeActivationId: activeProgramId ? FIXTURE_ACTIVATION_ID : null,
    activations: [
      {
        id: FIXTURE_ACTIVATION_ID,
        programId: FIXTURE_PROGRAM_ID,
        startWeek: 1,
        startedAt: '2026-10-26T00:00:00.000Z',
        status: 'active',
      },
      {
        id: 'act_fixture_paused',
        programId: FIXTURE_PROGRAM_ID,
        startWeek: 1,
        startedAt: '2026-09-07T00:00:00.000Z',
        pausedAt: '2026-10-20T00:00:00.000Z',
        status: 'paused',
      },
    ],
    weekStartedAt: options.weekStartedAt ?? '2026-10-26',
    weekSchedule: {
      '2026-11-09': { thu: '2026-11-10' },
    },
    weekScheduleMeta: {
      '2026-11-09': {
        thu: {
          status: 'moved',
          activationId: FIXTURE_ACTIVATION_ID,
          programId: FIXTURE_PROGRAM_ID,
          originalDate: '2026-11-12',
          fromDate: '2026-11-12',
          movedAt: '2026-11-09T07:00:00.000Z',
        },
      },
    },
    weekScheduleExtras: {
      '2026-11-09': [{
        id: 'extra_fixture_core',
        sourceDay: 'sun',
        sourceWeekStart: '2026-11-09',
        date: '2026-11-15',
        title: 'Fixture Extra Core Session',
        activationId: FIXTURE_ACTIVATION_ID,
        programId: FIXTURE_PROGRAM_ID,
        createdAt: '2026-11-09T08:00:00.000Z',
        sourceWeekNumber: 3,
      }],
    },
    planRevisions: {
      [FIXTURE_PROGRAM_ID]: [{
        id: 'rev_fixture_1',
        capturedAt: '2026-11-01T00:00:00.000Z',
        reason: 'Before swapping accessory',
        name: FIXTURE_PROGRAM.name,
        totalWeeks: FIXTURE_PROGRAM.totalWeeks,
        activationId: FIXTURE_ACTIVATION_ID,
        weekNumber: 2,
        snapshot: { name: FIXTURE_PROGRAM.name, totalWeeks: FIXTURE_PROGRAM.totalWeeks, days: FIXTURE_PROGRAM.days, weeklyVolModifiers: { '1': { sets: 3, reps: 8 } } },
      }],
    },
    weeks,
    activeStrengthSessionKey: unfinished === 'one-off' ? FIXTURE_ONE_OFF_KEY : undefined,
    settings: {
      name: 'Fixture Athlete',
      sex: 'female',
      weightUnit: 'kg',
      distanceUnit: 'km',
      measurementUnit: 'cm',
      weekStartDay: 'mon',
      theme: 'dark',
      palette: 'midnight',
      onboardingComplete: true,
      fitnessGoal: 'hybrid',
      fitnessLevel: 'intermediate',
      equipmentTier: 'home',
      weightGoal: 'cut',
      weeklyFrequency: 'high',
      sessionMinutes: 60,
      autoAdvanceWeek: true,
      targetWeight: 68,
      rateGoal: -0.25,
      defaultBodyWeight: 72.5,
      heightCm: 168,
      birthDate: null,
      trainingStartDate: '2026-09-07',
      progressionStrategy: 'double',
      progressionGoal: 'strength',
      progressionIncrement: 2.5,
      recoveryAwareProgression: true,
      effortTrackingMode: 'rir',
      previousValuesScope: 'all',
      modules: { recovery: true, running: true, fasting: true, health: true },
      equipmentProfiles: [
        { id: 'eqp_fixture_home', name: 'Fixture Home', equipment: { barbell: true, rack: true, dumbbells: true, bench: true, cables: false, pullupBar: true, bands: true, kettlebells: true, ezBar: true, treadmill: false }, bandWeights: { L: 10, M: 20, H: 30 } },
        { id: 'eqp_fixture_gym', name: 'Fixture Gym', equipment: { barbell: true, rack: true, dumbbells: true, bench: true, cables: true, pullupBar: true, bands: true, kettlebells: true, ezBar: true, treadmill: true }, bandWeights: { L: 10, M: 20, H: 30 } },
      ],
      activeEquipmentProfileId: 'eqp_fixture_home',
      equipment: { barbell: true, rack: true, dumbbells: true, bench: true, cables: false, pullupBar: true, bands: true, kettlebells: true, ezBar: true, treadmill: false },
      exercisePrefs: {
        'Back Squat': {
          note: 'Fixture setup note',
          setups: [{ id: 'exs_fixture_lowbar', name: 'Fixture Low Bar', incrementKg: 2.5, ladder: { kg: [20, 25, 30], lb: [] } }],
          activeSetupId: 'exs_fixture_lowbar',
          progression: { style: 'double', incrementKg: 2.5 },
        },
      },
      favouriteExercises: { 'Back Squat': true, 'Bench Press': true },
      restOverrides: { 'Back Squat': 180 },
      restPeriods: { warmup: 45, compound: 180, accessory: 120, isolation: 90 },
      musclePriorities: { quads: 'grow' },
      ui: {
        home: { hidden: ['insight'], order: [] },
        progress: { hidden: ['body'], order: [] },
        homePreviewDensity: 'standard',
      },
    },
    deloadApplied: '4',
    _deloadDismissedWeek: '3',
    customPrograms: [FIXTURE_PROGRAM, FIXTURE_SECOND_PROGRAM, FIXTURE_ARCHIVED_PROGRAM],
    routines: [FIXTURE_ROUTINE],
    libraryFolders: [{ id: 'fld_fixture_strength', name: 'Fixture Strength' }],
    customExercises: ['Fixture Landmine Row', 'Fixture Sled Push'],
    bodyWeightLog: [
      { date: '2026-10-26', weight: 73.5 },
      { date: '2026-11-09', weight: 72.8 },
      { date: '2026-11-15', weight: 72.5 },
    ],
    bodyMeasurements: [{ date: '2026-11-09', waist: 81, bodyFat: 19 }],
    wellnessLog: [{ date: '2026-11-15', sleep: 7.5, energy: 4, soreness: 2 }],
    progressPhotos: [{
      id: 'photo:2026-11-15',
      date: '2026-11-15',
      note: 'Fixture progress photo note',
      width: 900,
      height: 1200,
      bytes: 42000,
      updatedAt: 1700000000000,
    }],
    activityTitles: { '4:tue': { title: 'Moved Upper Strength' } },
    activityRecordings: {
      fit_fedcba9876543210: {
        id: 'fit_fedcba9876543210',
        title: 'Fixture Treadmill Run',
        activityType: 'running',
        localDate: '2026-11-03',
        startTs: 1793683200000,
        durationSec: 1800,
        updatedAt: 1700000000000,
      },
    },
    activityTypeOverrides: {},
    manualActivities: [],
    plannedActivityLinks: {},
    healthConnect: {
      connected: options.healthConnected ?? true,
      lastSync: 1700000000000,
      background: { syncedAt: '2026-11-15T21:00:00.000Z', outcome: 'ok' },
      hrv: [{ date: '2026-11-15', rmssd: 58 }],
      restingHR: [{ date: '2026-11-15', bpm: 54 }],
      sleep: [{ date: '2026-11-15', totalHours: 7.5 }],
      steps: [{ date: '2026-11-15', count: 9200 }],
      vo2max: [],
      stepGoal: 10000,
      syncFields: { steps: true, restingHR: true, hrv: true, sleep: true },
      fieldStatus: {
        steps: { selected: true, permission: 'granted', error: false, days: 1, lastDate: '2026-11-15', updatedAt: 1700000000000 },
      },
    },
    garmin: {
      configured: true,
      connected: true,
      lastSync: 1700000000000,
      lastError: null,
      syncHealth: true,
      syncActivities: true,
      daily: {
        '2026-11-14': { steps: 8500, restingHR: 55, hrv: 60, sleepHours: 7.2 },
      },
      activities: {
        '123456': { id: '123456', activityType: 'running', date: '2026-11-14', title: 'Fixture Garmin Run' },
      },
      fieldStatus: {},
    },
    prGoals: { 'Back Squat': 120, 'Bench Press': 90 },
    thresholdPaceSeconds: 285,
    programLibrary: {
      bookmarks: [FIXTURE_PROGRAM_ID],
      completions: [],
      recentlyViewed: [{ programId: FIXTURE_PROGRAM_ID, viewedAt: '2026-11-15T00:00:00.000Z' }],
      personalRatings: { [FIXTURE_PROGRAM_ID]: { rating: 4, review: 'Fixture personal review', ratedAt: '2026-11-15T00:00:00.000Z' } },
      activeFilters: {},
    },
    fastingSession: { active: false, startTime: null, goal: 16, history: [] },
  };
  if (unfinished !== 'one-off') delete state.activeStrengthSessionKey;
  return state;
}

/** Validated current-schema wrapper used by browser imports. */
export function fixtureBackupEnvelope(options = {}) {
  const state = fixtureMidProgramState(options);
  return {
    format: 'openhybrid-export',
    version: 4,
    schemaVersion: state.schemaVersion,
    exportedAt: '2026-11-16T08:00:00.000Z',
    appVersion: '0.33.2',
    state,
    routes: {},
    routeRecords: [],
    routeCoverage: { complete: true, source: 'records', count: 0 },
  };
}
