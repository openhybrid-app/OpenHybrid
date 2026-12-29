// @ts-check
// =============================================================================
// ATHLETE DASHBOARD 0.42 — deterministic synthetic preview fixtures
// -----------------------------------------------------------------------------
// Preview-only data. Every athlete, session, weigh-in and sensor reading below
// is fictional and generated deterministically from fixed inputs. No file,
// network, device or real athlete data is read.
//
// Scenarios:
//   experienced — 26 weeks of mixed training, last week matches the 0.41.2
//                 golden mixed week (1,455 sRPE / 315 min / 6 sessions),
//                 today is a planned Upper A session; Garmin-style recovery
//                 signals, bodyweight goal and /PR history are present.
//   partial     — shorter history, no wearable/check-in signals, no weigh-ins,
//                 no plan sheet; shows honest baseline-building and missing data.
//   empty       — no plan, no sessions, no measurements or connected signals.
// =============================================================================
import { addDaysISO } from '../../js/dates.js';
import { applyStandaloneRecording } from '../../js/activities/recordings.js';
import { recomputeLoadMetrics } from '../../js/brain/load_models.js';
import { defaultStudio3Prefs } from '../../js/theme/tokens.studio3.js';
import { normalizeUi } from '../../js/ui/customize.js';
import { strengthActivityKey } from '../../js/activities/titles.js';
import { stampCompletedSet, catalogueLoadModel } from '../../js/exercises/load-model.js';

export const PREVIEW_TODAY = '2026-12-28'; // Monday
export const PREVIEW_TIMEZONE = 'Australia/Sydney';
export const PREVIEW_LAST_WEEK_START = '2026-12-21'; // Monday–Sunday mixed week
export const PREVIEW_PROGRAM_ID = 'preview_hybrid_build';
export const PREVIEW_ACTIVATION_ID = 'act_preview_hybrid';

const WEEK_DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const WEEK_START = '2026-11-30'; // program week 1
const STRENGTH_INCREMENT = Object.freeze({
  'Barbell Bench Press': 0.5,
  'Barbell Row': 0.4,
  'Overhead Press': 0.35,
  'Incline Dumbbell Press': 0.25,
  'Lateral Raise': 0.15,
  'Cable Triceps Pushdown': 0.2,
  'Barbell Back Squat': 0.75,
  'Romanian Deadlift': 0.5,
  'Walking Lunge': 0.25,
  'Standing Calf Raise': 0.4,
});

const UPPER_A = Object.freeze([
  ['Barbell Bench Press', 105, 5, 4],
  ['Barbell Row', 75, 8, 4],
  ['Overhead Press', 52.5, 6, 3],
  ['Incline Dumbbell Press', 30, 10, 3],
  ['Lateral Raise', 12, 12, 3],
  ['Cable Triceps Pushdown', 25, 12, 3],
]);

const LOWER_A = Object.freeze([
  ['Barbell Back Squat', 140, 5, 4],
  ['Romanian Deadlift', 100, 8, 3],
  ['Walking Lunge', 22.5, 10, 3],
  ['Standing Calf Raise', 80, 15, 3],
]);

const STRENGTH_NAMES = [...UPPER_A, ...LOWER_A].map(([name]) => name);

const DAY_INDEX = Object.freeze({ mon: 0, tue: 1, wed: 2, thu: 3, fri: 4, sat: 5, sun: 6 });

function roundTo(value, step = 0.5) {
  return Math.round(Number(value) / step) * step;
}

function dayFor(weekStart, day) {
  return addDaysISO(weekStart, DAY_INDEX[day]);
}

function weekdayOf(date) {
  const [y, m, d] = String(date).split('-').map(Number);
  const key = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay()];
  return key;
}

function manualActivity(state, fields) {
  const now = `${fields.localDate}T18:00:00.000Z`;
  const activity = {
    id: fields.id,
    activityType: fields.activityType,
    localDate: fields.localDate,
    startTime: fields.startTime || null,
    durationSec: fields.durationSec,
    distanceM: fields.distanceM ?? null,
    rpe: fields.rpe ?? null,
    intensity: fields.intensity || null,
    notes: fields.notes || '',
    label: fields.label || '',
    plannedRef: null,
    createdAt: now,
    updatedAt: now,
    source: 'manual',
  };
  if (fields.activitySubtype) activity.activitySubtype = fields.activitySubtype;
  state.manualActivities.push(activity);
  return activity;
}

function strengthSets(spec, weeksBehind) {
  return Object.fromEntries(spec.map(([name, baseWeight, reps, sets]) => {
    const decrement = (STRENGTH_INCREMENT[name] || 0.25) * weeksBehind;
    const weight = Math.max(2.5, roundTo(baseWeight - decrement, 0.5));
    return [name, Array.from({ length: sets }, () => ({ c: true, w: String(weight), r: String(reps), rir: '2' }))];
  }));
}

function runSplits(totalSeconds, lapCount = 6, variant = 0) {
  const base = Math.floor(totalSeconds / lapCount);
  const remainder = totalSeconds - base * lapCount;
  const pattern = [0, -2, 2, -1, 1, 0];
  return Array.from({ length: lapCount }, (_, index) => ({
    lap: index + 1,
    dist: 1000, // FIT lap distance is metres; source:'fit' tells best-efforts this scale
    time: base + pattern[(index + variant) % pattern.length] + (index < remainder ? 1 : 0),
    avgHR: 140 + ((index + variant) % 4),
  }));
}

function makeRunSession(date, weeksBehind) {
  const total = 2100 + weeksBehind * 6; // 35:00 in the final week, slower earlier
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return {
    sessionId: `run_preview_${date}`,
    source: 'fit',
    type: 'run',
    activityType: 'running',
    localDate: date,
    startTs: Date.parse(`${date}T06:30:00+11:00`),
    name: 'Easy run',
    dist: '6.0',
    time: `${minutes}:${String(seconds).padStart(2, '0')}`,
    rpe: '5',
    avgHR: String(142 + (weeksBehind % 3)),
    maxHR: String(162 + (weeksBehind % 3)),
    splits: runSplits(total, 6, weeksBehind),
  };
}

function emptyWeek(weekStart, extra = {}) {
  return {
    activationId: PREVIEW_ACTIVATION_ID,
    programId: PREVIEW_PROGRAM_ID,
    weekStart,
    dates: {},
    lifts: {},
    liftOrder: {},
    liftMeta: {},
    notes: {},
    gymRpe: {},
    bodyWeight: {},
    gymStats: {},
    sessionStatus: {},
    sessionSummary: {},
    runs: {},
    runSessions: {},
    ...extra,
  };
}

function addStrength(state, weekKey, weekStart, day, spec, weeksBehind, { week } = {}) {
  const date = dayFor(weekStart, day);
  const targetWeek = week || (state.weeks[weekKey] || (state.weeks[weekKey] = emptyWeek(weekStart)));
  targetWeek.dates[day] = date;
  targetWeek.lifts[day] = strengthSets(spec, weeksBehind);
  targetWeek.liftOrder[day] = spec.map(([name]) => name);
  targetWeek.gymRpe[day] = day === 'thu' ? '8' : '8';
  targetWeek.gymStats[day] = { time: day === 'thu' ? '55:00' : '60:00' };
  targetWeek.sessionStatus[day] = 'finished';
  targetWeek.notes[day] = day === 'thu'
    ? 'Squat depth consistent; final set left two reps in reserve.'
    : 'Bench moved well; paused every rep.';
  state.activityTitles[strengthActivityKey(weekKey, day, targetWeek.sessionId || null)] = {
    title: day === 'thu' ? 'Lower A' : 'Upper A',
    updatedAt: Date.parse(`${date}T08:00:00+11:00`),
  };
  return targetWeek;
}

function addRun(state, weekKey, weekStart, day, weeksBehind, { week } = {}) {
  const date = dayFor(weekStart, day);
  const targetWeek = week || (state.weeks[weekKey] || (state.weeks[weekKey] = emptyWeek(weekStart)));
  targetWeek.dates[day] = date;
  targetWeek.runSessions[day] = [makeRunSession(date, weeksBehind)];
  targetWeek.sessionStatus[day] = 'finished';
  return targetWeek;
}

function addWeekActivities(state, weekStart, weeksBehind, { programWeek = null, withMoto = true } = {}) {
  const weekKey = programWeek != null ? String(programWeek) : `arch:preview:${weekStart}`;
  let week = state.weeks[weekKey];
  if (!week) {
    week = emptyWeek(weekStart);
    if (programWeek != null) {
      week.activationId = PREVIEW_ACTIVATION_ID;
      week.programId = PREVIEW_PROGRAM_ID;
    }
    state.weeks[weekKey] = week;
  }
  addStrength(state, weekKey, weekStart, 'mon', UPPER_A, weeksBehind, { week });
  addStrength(state, weekKey, weekStart, 'thu', LOWER_A, weeksBehind, { week });
  addRun(state, weekKey, weekStart, 'fri', weeksBehind, { week });

  const tue = dayFor(weekStart, 'tue');
  const wed = dayFor(weekStart, 'wed');
  const sat = dayFor(weekStart, 'sat');
  manualActivity(state, {
    id: `manual_preview_f45_${tue}`,
    activityType: 'functional',
    activitySubtype: weeksBehind % 3 === 0 ? 'hybrid' : (weeksBehind % 3 === 1 ? 'resistance' : 'cardio'),
    localDate: tue,
    startTime: '18:00',
    durationSec: 2700,
    rpe: 8,
    label: 'F45 Athletica',
    notes: 'Class focus recorded at log time.',
  });
  manualActivity(state, {
    id: `manual_preview_walk_${wed}`,
    activityType: 'walking',
    localDate: wed,
    startTime: '12:30',
    durationSec: 1800,
    rpe: null,
    label: 'Recovery walk',
  });
  if (weeksBehind > 0 && weeksBehind % 5 === 2) {
    const sun = dayFor(weekStart, 'sun');
    manualActivity(state, {
      id: `manual_preview_cycle_${sun}`,
      activityType: 'indoor_cycling',
      localDate: sun,
      startTime: '09:00',
      durationSec: 2700,
      distanceM: 18000,
      rpe: 6,
      label: 'Indoor cycling',
      notes: 'Steady endurance ride.',
    });
  }

  if (withMoto && weeksBehind % 2 === 0) {
    const idNumber = (0x00e0e0e0 + weeksBehind * 2 + (programWeek == null ? 100 : 0))
      .toString(16).padStart(8, '0').slice(0, 8);
    const recordingId = `fit_${idNumber}`;
    const activityType = weeksBehind === 0 ? 'enduro' : 'motocross';
    applyStandaloneRecording(state, {
      id: recordingId,
      version: 1,
      source: 'fit',
      originalTitle: activityType === 'enduro' ? 'Enduro practice' : 'Motocross practice',
      title: activityType === 'enduro' ? 'Enduro practice' : 'Motocross practice',
      activityType,
      detectedActivityType: activityType,
      activityTypeSource: 'fit',
      activityClass: 'activity',
      startTs: Date.parse(`${sat}T09:00:00+11:00`),
      localDate: sat,
      durationSec: 5400,
      elapsedSec: 5400,
      distanceM: activityType === 'enduro' ? 38000 : 26000,
      avgHR: 151,
      maxHR: 178,
      calories: 640,
      aerobicTrainingEffect: 2.4,
      anaerobicTrainingEffect: 3.1,
      trainingLoad: 88,
      hrZones: {
        source: 'fit-session',
        totalSeconds: 5400,
        zones: [
          { zone: 3, label: 'Z3', minBpm: 130, maxBpm: 150, seconds: 4200, pct: 78 },
          { zone: 4, label: 'Z4', minBpm: 150, maxBpm: 165, seconds: 840, pct: 15.5 },
          { zone: 5, label: 'Z5', minBpm: 165, maxBpm: 185, seconds: 360, pct: 6.7 },
        ],
      },
      streamSummary: { sampleCount: 320, fields: ['hr'] },
      device: { model: 'Forerunner 255' },
      provenance: {},
      warnings: [],
      notes: '',
      ...(weeksBehind > 0 && weeksBehind % 4 === 0 ? { sessionRpe: 7 } : {}),
    }, {});
  }
  return week;
}

function buildProgram() {
  const prescriptions = {};
  for (const [day, spec] of [['mon', UPPER_A], ['thu', LOWER_A]]) {
    const rest = [180, 120, 120, 90, 60, 60];
    prescriptions[day] = Object.fromEntries(spec.map(([name, , reps, sets], index) => [name, {
      sets, reps, restSec: rest[index] ?? 90,
    }]));
  }
  return {
    id: PREVIEW_PROGRAM_ID,
    name: 'Hybrid Build 8',
    totalWeeks: 8,
    isPrimaryCustomization: true,
    sourceProgramId: 'hybrid_engine',
    progressionStyle: 'double',
    dossier: { creator: 'Synthetic preview', focus: 'Hybrid strength and endurance' },
    sessionDurationMinutes: { min: 55, max: 65 },
    days: {
      mon: { title: 'Upper A', badge: 'Upper', color: '#3b82f6', desc: 'Bench, row, press and accessories.', runs: 'Rest', lifts: UPPER_A.map(([name]) => name) },
      tue: { title: 'F45 Conditioning', badge: 'Conditioning', color: '#f97316', desc: 'Class focus: hybrid.', runs: 'Rest', lifts: [] },
      wed: { title: 'Recovery walk', badge: 'Recovery', color: '#64748b', desc: 'Easy walk.', runs: 'Rest', lifts: [] },
      thu: { title: 'Lower A', badge: 'Lower', color: '#8b5cf6', desc: 'Squat, hinge and accessories.', runs: 'Rest', lifts: LOWER_A.map(([name]) => name) },
      fri: { title: 'Easy run', badge: 'Run', color: '#14b8a6', desc: 'Easy aerobic base.', runs: 'Easy run · 6 km', lifts: [] },
      sat: { title: 'Enduro / motocross', badge: 'Moto', color: '#b79af9', desc: 'Motorised practice when scheduled.', runs: 'Rest', lifts: [] },
      sun: { title: 'Rest', badge: 'Rest', color: '#64748b', desc: 'Full rest.', runs: 'Rest', lifts: [] },
    },
    weeklyVolModifiers: Object.fromEntries(Array.from({ length: 8 }, (_, index) => [index + 1, {
      sets: index === 6 ? 3 : 4,
      reps: 5,
      intensityLabel: index === 6 ? 'Deload' : (index === 0 ? 'Base' : 'Build'),
      ...(index === 6 ? { deload: true } : {}),
    }])),
    prescriptions,
    weekOverrides: {},
    prescriptionPlan: null,
  };
}

function addHealthSignals(state, { days = 60, endDate = PREVIEW_TODAY, staleDays = 0 } = {}) {
  const daily = {};
  const lastDate = addDaysISO(endDate, -staleDays);
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const date = addDaysISO(endDate, -offset);
    if (staleDays && date > lastDate) continue;
    const index = days - 1 - offset;
    const wave = Math.sin(index / 5) * 1.8;
    const epochWeek = Math.floor(index / 7);
    daily[date] = {
      steps: Math.round(8200 + Math.sin(index / 2) * 900),
      distanceM: Math.round(6100 + Math.sin(index / 2) * 700),
      restingHR: Math.round(49 + Math.cos(index / 4) * 1.4),
      hrv: Math.round(66 + wave - epochWeek * 0.05),
      sleepHours: Math.round((7.75 + Math.cos(index / 3) * 0.35) * 10) / 10,
      sleepScore: Math.round(82 + Math.sin(index / 3) * 4),
      stressAvg: Math.round(26 + Math.cos(index / 5) * 4),
      bodyBatteryMin: Math.round(56 + Math.sin(index / 4) * 6),
      bodyBatteryMax: 86,
      activeCalories: 560,
      intensityMinutes: 42,
      spo2Avg: 97,
      vo2max: 51.6,
      weightKg: 82.4,
    };
  }
  // Pin today to the preview story values rather than a wave artefact.
  if (!staleDays && daily[endDate]) {
    daily[endDate] = {
      ...daily[endDate],
      restingHR: 49,
      hrv: 68,
      sleepHours: 7.8,
      sleepScore: 84,
      stressAvg: 24,
      bodyBatteryMin: 62,
    };
  }
  state.garmin = {
    configured: true,
    connected: true,
    lastSync: Date.parse(`${lastDate}T06:42:00+11:00`),
    lastAttemptAt: Date.parse(`${lastDate}T06:42:00+11:00`),
    lastError: null,
    keyExpiresAt: null,
    syncHealth: true,
    syncActivities: true,
    historyFrom: addDaysISO(endDate, -(days - 1)),
    daily,
    activities: {},
    fieldStatus: {},
  };
}

function addWellness(state, { days = 21, endDate = PREVIEW_TODAY } = {}) {
  const log = [];
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const date = addDaysISO(endDate, -offset);
    log.push({
      date,
      sleep: 7.6,
      sleepObserved: true,
      mood: offset === 0 ? 4 : 4,
      soreness: offset === 0 ? 2 : (offset % 4 === 0 ? 2 : 3),
      energy: 4,
      motivation: offset % 5 === 0 ? 3 : 4,
      perceivedRecovery: offset === 0 ? 4 : 3,
    });
  }
  state.wellnessLog = log;
}

function addBodyweight(state, curve = true) {
  if (!curve) return;
  const log = [];
  for (let daysAgo = 120; daysAgo >= 0; daysAgo -= 1) {
    if (daysAgo > 30 && ((daysAgo + 3) % 7 !== 0 && (daysAgo + 3) % 7 !== 3)) continue;
    if (daysAgo <= 30 && ((daysAgo + 1) % 2 !== 0)) continue;
    const date = addDaysISO(PREVIEW_TODAY, -daysAgo);
    const trend = 82.05 + daysAgo * 0.031;
    const noise = Math.sin(daysAgo * 1.7) * 0.22 + Math.cos(daysAgo * 0.9) * 0.12;
    const weight = Math.round((trend + noise) * 10) / 10;
    log.push({ date, weight });
  }
  // Keep today's latest reading at 82.4 and the recent week around 82.6 avg.
  log.push({ date: PREVIEW_TODAY, weight: 82.4 });
  state.bodyWeightLog = log;
}

export function buildPreviewState(scenario = 'experienced') {
  const partial = scenario === 'partial';
  const isEmpty = scenario === 'empty';
  const isStale = scenario === 'stale';
  const isUnrated = scenario === 'unrated';
  const isPlanning = scenario === 'planning';
  const experienced = !partial && !isEmpty;
  const weeksToBuild = experienced ? 26 : (partial ? 3 : 0);
  const today = PREVIEW_TODAY;
  const state = {
    schemaVersion: 24,
    unitBasis: 'kg',
    currentWeek: '5',
    activeProgramId: PREVIEW_PROGRAM_ID,
    activeActivationId: PREVIEW_ACTIVATION_ID,
    activations: [],
    weekStartedAt: '2026-12-28',
    weeks: {},
    activityTitles: {},
    activityRecordings: {},
    activityTypeOverrides: {},
    manualActivities: [],
    plannedActivityLinks: {},
    customPrograms: [],
    trainingMaxes: [],
    routines: [],
    libraryFolders: [],
    customExercises: [],
    bodyWeightLog: [],
    bodyMeasurements: [],
    progressPhotos: [],
    wellnessLog: [],
    healthConnect: {
      connected: false,
      hrv: [], restingHR: [], sleep: [], steps: [], vo2max: [],
      syncFields: { steps: true, restingHR: true, hrv: true, sleep: true },
      fieldStatus: {},
    },
    garmin: { configured: false, connected: false, daily: {}, activities: {}, fieldStatus: {} },
    loadMetrics: { atl: 0, ctl: 0 },
    prGoals: (partial || isEmpty) ? (isEmpty ? {} : {
      'Barbell Bench Press': 130,
      'Barbell Back Squat': 170,
      'Overhead Press': 70,
    }) : {
      'Barbell Bench Press': 130,
      'Barbell Back Squat': 170,
      'Overhead Press': 70,
    },
    strengthGoals: isEmpty ? [] : [
      { id: 'goal-bench-actual-120x5', exercise: 'Barbell Bench Press', label: 'Bench press', type: 'actual', weight: 120, reps: 5 },
      { id: 'goal-squat-actual-140x5', exercise: 'Barbell Back Squat', label: 'Squat', type: 'actual', weight: 140, reps: 5 },
      { id: 'goal-bench-est-140', exercise: 'Barbell Bench Press', label: 'Bench press', type: 'estimated_1rm', weight: 140 },
    ],
    weekSchedule: {},
    weekScheduleMeta: {},
    weekScheduleExtras: {},
    planRevisions: {},
    programLibrary: { bookmarks: [], completions: [], recentlyViewed: [], personalRatings: {}, activeFilters: {} },
    streakData: { current: 0, longest: 0, lastActivityDate: null },
    goalData: { milestones: [], completedCount: 0 },
    fastingSession: { active: false, startTime: null, goal: 16, history: [] },
    hybridScore: { history: [], xp: 0, lastRecordedDate: null },
    settings: {
      name: 'Avery',
      sex: 'male',
      theme: 'dark',
      palette: 'midnight',
      weightUnit: 'kg',
      distanceUnit: 'km',
      measurementUnit: 'cm',
      weekStartDay: 'mon',
      onboardingComplete: true,
      fitnessGoal: 'hybrid',
      fitnessLevel: 'intermediate',
      weightGoal: 'cut',
      targetWeight: 80,
      rateGoal: { dir: 'lose', by: 'w', lo: 0.2, hi: 0.5 },
      equipmentTier: 'gym',
      healthSourcePriority: 'garmin',
      modules: { running: true, fasting: true, health: true, recovery: true },
      hybridTraining: true,
      studio3: defaultStudio3Prefs(),
      ui: normalizeUi({}),
      // Preview-only in-memory proposal for configurable indicators. Production
      // persistence is intentionally not added in Phase A.1.
      ...(isEmpty ? {} : {
        dashboardPerformance: {
          indicators: [
            { id: 'ind-load', kind: 'load' },
            { id: 'ind-lift-bench', kind: 'lift', lift: 'Barbell Bench Press' },
            { id: 'ind-running', kind: 'running' },
          ],
        },
      }),
    },
  };

  if (experienced || isStale) {
    state.customPrograms.push(buildProgram());
    state.activations.push({
      id: PREVIEW_ACTIVATION_ID,
      programId: PREVIEW_PROGRAM_ID,
      startDate: WEEK_START,
      startWeek: 1,
      startedAt: `${WEEK_START}T07:00:00+11:00`,
      status: 'active',
    });
  } else if (partial) {
    // Partial state keeps a current plan so Today still has a real decision,
    // but has no wearable/check-in or weigh-in evidence.
    state.customPrograms.push(buildProgram());
    state.activations.push({
      id: PREVIEW_ACTIVATION_ID,
      programId: PREVIEW_PROGRAM_ID,
      startDate: WEEK_START,
      startWeek: 1,
      startedAt: `${WEEK_START}T07:00:00+11:00`,
      status: 'active',
    });
  } else {
    state.activeProgramId = null;
    state.activeActivationId = null;
    state.currentWeek = '1';
    state.weekStartedAt = null;
    state.prGoals = {};
  }

  if (weeksToBuild > 0) {
    for (let weeksBehind = weeksToBuild - 1; weeksBehind >= 0; weeksBehind -= 1) {
      const weekStart = addDaysISO(PREVIEW_LAST_WEEK_START, -7 * weeksBehind);
      const programWeekNumber = state.customPrograms.length
        ? Math.floor((Date.parse(`${weekStart}T12:00:00Z`) - Date.parse(`${WEEK_START}T12:00:00Z`)) / (7 * 86400000)) + 1
        : null;
      const programWeek = programWeekNumber != null && programWeekNumber >= 1 && programWeekNumber <= 8
        ? programWeekNumber
        : null;
      addWeekActivities(state, weekStart, weeksBehind, {
        programWeek,
        withMoto: weeksBehind % 2 === 0,
      });
      if (partial && weeksBehind === 0) {
        // One unrated F45 class shows the honest "effort unknown" state.
        const f45 = state.manualActivities.find((item) => item.id === `manual_preview_f45_${dayFor(weekStart, 'tue')}`);
        if (f45) f45.rpe = null;
      }
    }
  }

  if (isUnrated) {
    for (const week of Object.values(state.weeks)) {
      if (!week || !Object.values(week.dates || {}).includes(PREVIEW_LAST_WEEK_START)) continue;
      week.gymRpe = {};
      for (const dayLifts of Object.values(week.lifts || {})) {
        for (const sets of Object.values(dayLifts || {})) {
          for (const set of Array.isArray(sets) ? sets : []) {
            delete set.rir;
            delete set.rpe;
          }
        }
      }
      for (const list of Object.values(week.runSessions || {})) {
        for (const session of Array.isArray(list) ? list : []) session.rpe = null;
      }
    }
    for (const activity of state.manualActivities) {
      if (['2026-12-22', '2026-12-23'].includes(activity.localDate)) activity.rpe = null;
    }
  }
  if (isPlanning) {
    manualActivity(state, {
      id: `manual_preview_morning_walk_${today}`,
      activityType: 'walking',
      localDate: today,
      startTime: '07:00',
      durationSec: 1800,
      rpe: null,
      label: 'Morning walk',
      notes: 'Easy morning walk before the evening planned session.',
    });
  }

  if (experienced || isStale) {
    addHealthSignals(state, {
      days: 60,
      endDate: today,
      staleDays: isStale ? 5 : 0,
    });
    if (!isStale) addWellness(state, { days: 21, endDate: today });
  }
  if (experienced) addBodyweight(state, true);

  if (weeksToBuild > 0) {
    state.loadMetrics = recomputeLoadMetrics(state, { throughDate: today, tz: PREVIEW_TIMEZONE });
    state.streakData = { current: experienced ? 2 : 1, longest: 14, lastActivityDate: addDaysISO(today, -2) };
  }

  return state;
}

export const PREVIEW_SCENARIOS = Object.freeze(['experienced', 'partial', 'empty', 'stale', 'planning', 'unrated']);

/** Build a deterministic synthetic state for tests/performance runs. */
export function buildLongHistoryState(days = 730) {
  const state = buildPreviewState('experienced');
  // Extend the archived history backwards with weekly mixed sessions.
  const weeks = Math.floor(days / 7);
  const extraStart = addDaysISO(PREVIEW_LAST_WEEK_START, -7 * (weeks - 1));
  for (let index = 0; index < weeks - 26; index += 1) {
    const weekStart = addDaysISO(extraStart, 7 * index);
    const weeksBehind = weeks - index;
    if (state.weeks[`arch:preview:${weekStart}`]) continue;
    addWeekActivities(state, weekStart, weeksBehind, { programWeek: null, withMoto: weeksBehind % 4 === 0 });
  }
  return state;
}

export { WEEK_DAYS, weekdayOf, STRENGTH_NAMES };

// =============================================================================
// Phase A.2 synthetic state catalogue — extends the frozen Phase A.1 fixtures
// =============================================================================
export const A2_SCENARIOS = Object.freeze([
  'experienced', 'partial', 'empty', 'stale', 'planning', 'unrated',
  'active', 'reduced', 'disabled', 'noplan', 'rest', 'missed', 'golden',
]);
export const A2_SCENARIO_LABELS = Object.freeze({
  experienced: 'Experienced (104 weeks)',
  partial: 'Partial data',
  empty: 'Empty',
  stale: 'Stale signals',
  planning: 'Mixed planned/recorded',
  unrated: 'Unrated week',
  active: 'Active session',
  reduced: 'Reduced training',
  disabled: 'Modules disabled',
  noplan: 'No active plan',
  rest: 'Rest day',
  missed: 'Missed session',
  golden: 'Golden strength reproduction',
});

function addA2CadenceFixture(state) {
  for (const week of Object.values(state.weeks || {})) {
    for (const list of Object.values(week?.runSessions || {})) {
      for (const run of Array.isArray(list) ? list : []) {
        if (!run || run.type !== 'run') continue;
        if (run.avgCadence == null) {
          run.avgCadence = '84';
          run.cadenceUnit = 'steps/min';
        }
      }
    }
  }
  return state;
}
function addA2MeasurementFixture(state) {
  // Synthetic entered measurements only — body fat/waist are never inferred.
  // Empty/partial/stale/planning/unrated fixtures deliberately do not receive
  // entered body measurements so missing-measurement states stay honest.
  state.bodyMeasurements = [
    { date: '2026-11-15', waist: 85.2, chest: 102, arm_l: 34.5, thigh_l: 59, bodyFat: 18.6 },
    { date: '2026-12-13', waist: 84.4, chest: 102, arm_l: 34.7, thigh_l: 59.2, bodyFat: 18.1 },
  ];
  return addA2CadenceFixture(state);
}

export function buildA2State(scenario = 'experienced') {
  const safe = A2_SCENARIOS.includes(scenario) ? scenario : 'experienced';
  if (safe === 'experienced') {
    return addA2MeasurementFixture(buildLongHistoryState(780));
  }
  if (safe === 'golden') {
    // A.3 review reproduction fixture: 2,502.5 kg / 60 reps golden week from
    // stampCompletedSet + canonical accounting (warm-up excluded, 400 per-side
    // dumbbell, 640 structured drop lunge, 562.5 squat).
    const state = buildPreviewState('empty');
    const complete = (name, fields = {}) => stampCompletedSet({ c: true, ...fields }, name, state);
    const date = '2026-12-24';
    const day = 'thu';
    const key = 'arch:preview:golden';
    const lungeConvention = catalogueLoadModel('Dumbbell One Arm Lunge');
    const lungeDrop = stampCompletedSet({
      class: 'drop', shape: 'reps', loadMode: 'weighted', completed: true, basis: 'standard',
      loadModel: lungeConvention, loadConvention: lungeConvention, c: true,
      segments: [{ kind: 'drop', w: '20', r: '10', c: true }, { kind: 'drop', w: '15', r: '8', c: true }],
    }, 'Dumbbell One Arm Lunge', state);
    const lifts = {
      'Barbell Bench Press': [
        complete('Barbell Bench Press', { w: '60', r: '8', type: 'W' }),
        complete('Barbell Bench Press', { w: '100', r: '5' }),
        complete('Barbell Bench Press', { w: '100', r: '4' }),
      ],
      'Dumbbell Bench Press': [complete('Dumbbell Bench Press', { w: '20', r: '10' })],
      'Dumbbell One Arm Lunge': [lungeDrop],
      'Barbell Back Squat': [complete('Barbell Back Squat', { w: '112.5', r: '5' })],
    };
    state.weeks[key] = {
      sessionId: key, activationId: 'preview_golden', programId: 'preview_golden',
      weekStart: PREVIEW_LAST_WEEK_START, sessionTitle: 'Golden strength reproduction',
      dates: { [day]: date }, lifts: { [day]: lifts }, liftOrder: { [day]: Object.keys(lifts) },
      gymRpe: { [day]: '8' }, gymStats: { [day]: { time: '60:00' } },
      sessionStatus: { [day]: 'finished' }, runs: {}, runSessions: {}, liftMeta: {}, notes: {},
    };
    return state;
  }
  if (safe === 'active') {
    const state = addA2MeasurementFixture(buildLongHistoryState(780));
    const key = 'session:preview_active';
    state.weeks[key] = {
      sessionId: 'preview_active_session',
      sessionKind: 'empty',
      sessionTitle: 'Upper A',
      sessionDay: 'mon',
      activationId: null,
      programId: null,
      dates: { mon: PREVIEW_TODAY },
      lifts: {
        mon: {
          'Barbell Bench Press': [
            { c: true, w: '105', r: '5', rir: '2' },
            { c: false, w: '105', r: '5' },
            { c: false, w: '105', r: '5' },
          ],
          'Barbell Row': [
            { c: true, w: '75', r: '8', rir: '2' },
            { c: false, w: '75', r: '8' },
          ],
        },
      },
      liftOrder: { mon: ['Barbell Bench Press', 'Barbell Row'] },
      liftMeta: {},
      notes: { mon: 'Started before work; resume to finish rows and press.' },
      gymRpe: { mon: '8' },
      gymStats: { mon: { time: '18:00' } },
      sessionStatus: { mon: 'in_progress' },
      sessionSummary: {},
      runs: {},
      runSessions: {},
      runCustomTitles: {},
      activityTitles: {},
    };
    state.activeStrengthSessionKey = key;
    return state;
  }
  if (safe === 'reduced') {
    const state = addA2MeasurementFixture(buildLongHistoryState(780));
    state.returnPlan = {
      active: true,
      weekKey: '5',
      sessionDay: 'mon',
      targetSets: 2,
      reason: 'Reduced training while returning from illness',
    };
    return state;
  }
  if (safe === 'disabled') {
    const state = addA2MeasurementFixture(buildPreviewState('experienced'));
    state.settings.modules = { running: false, fasting: false, health: false, recovery: false };
    state.settings.hybridTraining = false;
    return state;
  }
  if (safe === 'noplan') {
    const state = buildPreviewState('empty');
    state.manualActivities = [];
    state.weeks = {};
    state.bodyWeightLog = [];
    state.bodyMeasurements = [];
    state.garmin = { configured: false, connected: false, daily: {}, activities: {}, fieldStatus: {} };
    state.wellnessLog = [];
    return state;
  }
  if (safe === 'rest') {
    const state = addA2MeasurementFixture(buildPreviewState('experienced'));
    if (state.customPrograms[0]) {
      state.customPrograms[0].days = {
        ...state.customPrograms[0].days,
        mon: { title: 'Rest', badge: 'Rest', color: '#64748b', desc: 'Full rest.', runs: 'Rest', lifts: [] },
      };
    }
    return state;
  }
  if (safe === 'missed') {
    const state = addA2MeasurementFixture(buildPreviewState('experienced'));
    const week = state.weeks['4'] || Object.values(state.weeks).find((entry) => Object.values(entry.dates || {}).includes('2026-12-21'));
    if (week) {
      delete week.lifts?.mon;
      delete week.gymStats?.mon;
      delete week.sessionStatus?.mon;
    }
    return state;
  }
  return addA2CadenceFixture(buildPreviewState(safe));
}
