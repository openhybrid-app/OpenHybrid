// =============================================================================
// CONNECTED ATHLETE UX REDESIGN — realistic synthetic fixture
//
// One deterministic athlete dataset shared by the before/after evidence capture
// and the redesign browser checks. Pinned to Wednesday 16 December 2026
// (Australia/Sydney). No real athlete data.
//
// Scenario names: normal | reduced | nowearable | stale | conflict |
// insufficient | empty
// =============================================================================
import { applyStandaloneRecording } from '../../js/activities/recordings.js';
import { addDaysISO } from '../../js/dates.js';

export const TODAY = '2026-12-16'; // Wednesday
export const WEEK_START = '2026-12-14'; // Monday
export const PROGRAM_ID = 'hybridhq_foundations';
export const ACTIVATION_ID = 'act_ux_demo';
const DAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
export const day = (offset) => addDaysISO(TODAY, offset);
const weekdayFor = (date) => DAY_KEYS[new Date(`${date}T12:00:00Z`).getUTCDay()];
const pinTs = (date, hour = 7) => Date.parse(`${date}T${String(hour).padStart(2, '0')}:00:00+11:00`);

function freshWeek(key, { activationId = ACTIVATION_ID, programId = PROGRAM_ID, sessionId = key } = {}) {
  return {
    activationId, programId, sessionId,
    dates: {}, lifts: {}, liftOrder: {}, liftMeta: {}, notes: {}, gymRpe: {}, bodyWeight: {},
    gymStats: {}, sessionStatus: {}, sessionSummary: {}, runs: {}, runSessions: {},
  };
}

function strengthSets(lifts, bump = 0) {
  return Object.fromEntries(lifts.map(([name, weight, reps, sets = 3]) => {
    const load = weight > 0 ? String(Math.round((weight + bump) * 10) / 10) : '';
    return [name, Array.from({ length: sets }, () => ({
      c: true, ...(load ? { w: load } : {}), r: String(reps), rir: '2',
    }))];
  }));
}

const STRENGTH_DAYS = {
  mon: {
    title: 'Strength A',
    lifts: [['Bench Press', 80, 6, 4], ['Barbell Row', 70, 8, 4], ['Back Squat', 105, 6, 3], ['Lateral Raise', 12, 12, 3], ['Hammer Curl', 16, 10, 3]],
  },
  wed: {
    title: 'Strength B',
    lifts: [['Deadlift', 140, 5, 4], ['Romanian Deadlift', 95, 8, 3], ['Bulgarian Split Squat', 28, 8, 3], ['Calf Raises', 60, 15, 3], ['Face Pull', 25, 15, 3]],
  },
  fri: {
    title: 'Strength C',
    lifts: [['Standing OHP', 55, 6, 4], ['Pull-Ups', 0, 8, 3], ['Incline DB Press', 30, 10, 3], ['Rear Delt Fly', 14, 15, 3], ['Incline DB Curl', 14, 10, 3]],
  },
};

function addStrengthDay(week, date, dayId, template, { bump = 0, rpe = '7.5', time = '56:00', status = 'finished' } = {}) {
  const lifts = strengthSets(template.lifts, bump);
  week.dates[dayId] = date;
  week.lifts[dayId] = lifts;
  week.gymRpe[dayId] = rpe;
  week.gymStats[dayId] = { time, avgHR: '', maxHR: '', cals: '' };
  week.sessionStatus[dayId] = status;
  return lifts;
}

function runSession(date, index, type = 'run', { dist = '8.0', time = '44:00', rpe = '8' } = {}) {
  return {
    sessionId: `${type}_${date}_${index}`, type, dist, time, rpe,
    localDate: date, startTs: pinTs(date, 6),
  };
}

function addPastTraining(state) {
  // Four completed weeks + current week up to Tuesday. Today (Wed) is planned.
  for (let weeksAgo = 4; weeksAgo >= 1; weeksAgo -= 1) {
    const monday = addDaysISO(WEEK_START, -7 * weeksAgo);
    const tuesday = addDaysISO(monday, 1);
    const wednesday = addDaysISO(monday, 2);
    const thursday = addDaysISO(monday, 3);
    const friday = addDaysISO(monday, 4);
    const saturday = addDaysISO(monday, 5);
    const sunday = addDaysISO(monday, 6);
    const bump = (4 - weeksAgo) * 2.5;
    for (const [dayId, date] of [['mon', monday], ['wed', wednesday], ['fri', friday]]) {
      const week = freshWeek(`arch:strength:${date}`);
      addStrengthDay(week, date, dayId, STRENGTH_DAYS[dayId], {
        bump, rpe: dayId === 'wed' ? '8' : '7.5', time: dayId === 'wed' ? '64:00' : '56:00',
      });
      state.weeks[week.sessionId] = week;
    }
    const runWeek = freshWeek(`arch:runs:${monday}`);
    runWeek.dates.tue = tuesday;
    runWeek.runSessions.tue = [runSession(tuesday, 0, 'run', { dist: '8.0', time: `${43 + weeksAgo}:00`, rpe: '8' })];
    runWeek.dates.thu = thursday;
    runWeek.runSessions.thu = [runSession(thursday, 1, 'run', { dist: '6.5', time: '36:00', rpe: '7' })];
    runWeek.dates.sun = sunday;
    runWeek.runSessions.sun = [runSession(sunday, 2, 'walk', { dist: '3.4', time: '42:00', rpe: '' })];
    state.weeks[runWeek.sessionId] = runWeek;
  }
  // Current week: completed Monday strength + Tuesday run.
  const current = freshWeek(String(state.currentWeek), { sessionId: String(state.currentWeek) });
  delete current.sessionId;
  addStrengthDay(current, '2026-12-14', 'mon', STRENGTH_DAYS.mon, { bump: 14, rpe: '7.5', time: '58:00' });
  // Tuesday's completed run is part of the current calendar week, so Home's
  // Training balance reflects this week's real strength + endurance mix.
  current.dates.tue = '2026-12-15';
  current.runSessions.tue = [runSession('2026-12-15', 0, 'run', { dist: '8.0', time: '44:00', rpe: '8' })];
  current.sessionStatus.tue = 'finished';
  current.dates.wed = TODAY;
  state.weeks[String(state.currentWeek)] = current;

  // External Garmin-style recordings: F45 on Saturdays and motocross on
  // alternate Sundays across the training block.
  let fitIndex = 0;
  const fitting = (id, date, options) => {
    const recording = {
      id, version: 1, source: 'fit', originalTitle: options.title, title: options.title,
      activityType: options.type, detectedActivityType: options.type, activityTypeSource: 'fit',
      activityClass: 'activity', startTs: pinTs(date, options.hour || 8), localDate: date,
      durationSec: options.durationSec, elapsedSec: options.durationSec,
      avgHR: options.avgHR, maxHR: options.maxHR, calories: options.calories,
      aerobicTrainingEffect: options.te, anaerobicTrainingEffect: options.anaerobicTe,
      trainingLoad: options.trainingLoad,
      hrZones: options.zones ? { source: 'fit-session', totalSeconds: options.zones.reduce((sum, zone) => sum + zone.seconds, 0), zones: options.zones } : null,
      streamSummary: { sampleCount: 120, fields: ['hr'] }, device: { model: 'Forerunner 255 Music' },
      provenance: {}, warnings: [], notes: '',
    };
    applyStandaloneRecording(state, recording, {});
  };
  for (let weeksAgo = 4; weeksAgo >= 1; weeksAgo -= 1) {
    const monday = addDaysISO(WEEK_START, -7 * weeksAgo);
    const saturday = addDaysISO(monday, 5);
    const sunday = addDaysISO(monday, 6);
    fitIndex += 1;
    fitting(`fit_f45w${fitIndex}`, saturday, {
      title: 'F45 Hollywood', type: 'hiit', hour: 8, durationSec: 2700,
      avgHR: 148, maxHR: 178, calories: 470, te: 3.2, anaerobicTe: 2.0, trainingLoad: 92,
      zones: [1, 2, 3, 4, 5].map((zone) => ({ zone, label: `Z${zone}`, seconds: zone === 4 ? 600 : zone === 5 ? 270 : 450, pct: 10 })),
    });
    if (weeksAgo % 2 === 0) {
      fitting(`fit_moto${fitIndex}`, sunday, {
        title: 'Motocross practice', type: 'motocross', hour: 10, durationSec: 3600,
        avgHR: 142, maxHR: 181, calories: 520, te: 2.6, anaerobicTe: 3.1, trainingLoad: 74,
        zones: [{ zone: 4, label: 'Z4', seconds: 780, pct: 22 }, { zone: 5, label: 'Z5', seconds: 240, pct: 7 }],
      });
    }
  }
}

function garminSeries(scenario) {
  const daily = {};
  const days = scenario === 'insufficient' ? 2 : 35;
  const staleCutoff = scenario === 'stale' ? 5 : 0;
  for (let offset = days - 1; offset >= staleCutoff; offset -= 1) {
    const date = day(-offset);
    const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
    const recentLow = scenario === 'reduced' && offset <= 2;
    const hrv = recentLow ? [45, 46, 47][offset] : 62 + ((weekday % 3) - 1);
    const restingHR = scenario === 'reduced' && offset === 0 ? 60
      : scenario === 'reduced' && offset <= 2 ? 58 : 52 + (weekday % 2);
    const sleepHours = scenario === 'reduced' && offset <= 2 ? 5.8 + offset * 0.1
      : scenario === 'conflict' && offset === 0 ? 5.9
        : scenario === 'normal' && offset === 0 ? 7.8
          : 7.6 + ((weekday % 3) - 1) * 0.15;
    const stressAvg = scenario === 'reduced' && offset <= 2 ? 40 : 26 + (weekday % 4);
    const bodyBatteryMin = scenario === 'reduced' && offset <= 2 ? 31 : 57 + (weekday % 5);
    daily[date] = {
      steps: 8300 + weekday * 320, distanceM: 6200 + weekday * 220,
      restingHR, hrv, sleepHours, sleepScore: scenario === 'reduced' && offset <= 2 ? 58 : 82,
      stressAvg, bodyBatteryMin, bodyBatteryMax: 82, activeCalories: 560,
      intensityMinutes: 42, spo2Avg: 97, vo2max: 52.4, weightKg: 78.4,
    };
  }
  return daily;
}

function wellnessLog(scenario) {
  if (scenario === 'nowearable' || scenario === 'empty') return [];
  if (scenario === 'stale') return [];
  const logs = [];
  for (let offset = 20; offset >= 1; offset -= 1) {
    logs.push({
      date: day(-offset), sleep: 7.5, sleepObserved: true, mood: 4, soreness: 2,
      energy: 4, motivation: 4, perceivedRecovery: 4,
    });
  }
  if (scenario === 'reduced') {
    logs.push({
      date: TODAY, sleep: 5.8, sleepObserved: true, mood: 2, soreness: 4,
      energy: 2, motivation: 2, perceivedRecovery: 2,
    });
  } else {
    logs.push({
      date: TODAY, sleep: 7.8, sleepObserved: true, mood: 4, soreness: 2,
      energy: 4, motivation: 4, perceivedRecovery: 4,
    });
  }
  return logs;
}

/**
 * Build the synthetic athlete state for a scenario and theme.
 * @param {string} scenario
 * @param {{ theme?: string, reducedMotion?: string }} [options]
 */
export function buildUxFixture(scenario = 'normal', { theme = 'dark', reducedMotion = 'system' } = {}) {
  const state = {
    schemaVersion: 22, currentWeek: '5', activeProgramId: PROGRAM_ID, activeActivationId: ACTIVATION_ID,
    weekStartedAt: WEEK_START,
    settings: {
      sex: 'male', name: 'Sam', theme, palette: 'midnight', weightUnit: 'kg', distanceUnit: 'km',
      weekStartDay: 'mon', onboardingComplete: true, fitnessGoal: 'hybrid', fitnessLevel: 'intermediate',
      equipmentTier: 'gym', reducedMotion, healthSourcePriority: 'garmin',
      modules: { running: true, fasting: true, health: true, recovery: true },
      equipment: { barbell: true, rack: true, dumbbells: true, cables: true, pullupBar: true },
      bandWeights: { L: 10, M: 20, H: 30 }, equipmentProfiles: [], activeEquipmentProfileId: null,
      restPeriods: { warmup: 45, compound: 180, accessory: 120, isolation: 90 },
      notificationsEnabled: true,
    },
    customPrograms: [], bodyWeightLog: [], wellnessLog: wellnessLog(scenario),
    weeks: {}, activityTitles: {}, activityTypeOverrides: {}, activityRecordings: {},
    programLibrary: { bookmarks: [], completions: [], recentlyViewed: [], personalRatings: {}, activeFilters: {} },
    hybridScore: { history: [], xp: 0, lastRecordedDate: null },
    loadMetrics: { atl: 62, ctl: 70 },
    garmin: { configured: false, connected: false, daily: {}, activities: {}, fieldStatus: {} },
    healthConnect: {
      connected: false, hrv: [], restingHR: [], sleep: [], steps: [], vo2max: [],
      syncFields: { steps: false, restingHR: false, hrv: false, sleep: false }, fieldStatus: {},
    },
  };

  if (scenario !== 'empty') addPastTraining(state);

  const hasGarmin = !['nowearable', 'empty'].includes(scenario);
  if (hasGarmin) {
    const daily = garminSeries(scenario);
    const lastDate = Object.keys(daily).sort().slice(-1)[0] || TODAY;
    state.garmin = {
      configured: true, connected: true, lastSync: pinTs(lastDate, 8) + 30 * 60000,
      lastAttemptAt: pinTs(lastDate, 8) + 30 * 60000, lastError: null, keyExpiresAt: null,
      syncHealth: true, syncActivities: true, historyFrom: day(-34), daily,
      activities: {
        '9001': {
          id: '9001', state: 'needs-review', title: 'Strength', activityType: 'strength_training',
          startTs: Date.parse('2026-12-14T07:04:00+11:00'), durationSec: 3510, avgHR: 124, maxHR: 164,
          candidateActivityId: 'strength:5:mon', candidateWeekKey: '5', candidateDay: 'mon',
        },
        '9002': {
          id: '9002', state: 'needs-review', title: 'Riverside Trail Run', activityType: 'trail_running',
          startTs: Date.parse('2026-12-10T06:02:00+11:00'), durationSec: 2640, distanceM: 8220,
          avgHR: 152, maxHR: 176,
          candidateActivityId: 'run:run_2026-12-10_1',
        },
        '9003': {
          id: '9003', state: 'error', title: 'Evening Ride', activityType: 'cycling',
          startTs: Date.parse('2026-12-13T17:20:00+11:00'), error: 'network-error',
        },
        '9004': {
          id: '9004', state: 'ignored', title: 'Dog walk', activityType: 'walking',
          startTs: Date.parse('2026-12-12T07:00:00+11:00'),
        },
      },
      fieldStatus: {
        hrv: { days: 35, lastDate, endpoint: 'hrvSummaries', error: false, updatedAt: 1 },
        restingHR: { days: 35, lastDate, endpoint: 'dailySummaries', error: false, updatedAt: 1 },
        steps: { days: 35, lastDate, endpoint: 'dailySummaries', error: false, updatedAt: 1 },
        sleep: { days: 35, lastDate, endpoint: 'sleepSummaries', error: false, updatedAt: 1 },
        bodyBattery: { days: 35, lastDate, endpoint: 'bodyBattery', error: false, updatedAt: 1 },
        stress: { days: 35, lastDate, endpoint: 'stress', error: false, updatedAt: 1 },
        spo2: { days: 35, lastDate, endpoint: 'spo2', error: false, updatedAt: 1 },
        weight: { days: 2, lastDate, endpoint: 'weight', error: false, updatedAt: 1 },
      },
    };
  }

  const hasHC = ['normal', 'reduced', 'conflict', 'insufficient'].includes(scenario);
  if (hasHC) {
    const daily = garminSeries(scenario);
    const todayRow = daily[TODAY] || daily[Object.keys(daily).sort().slice(-1)[0]] || {};
    state.healthConnect = {
      connected: true, lastSync: pinTs(TODAY, 8), stepGoal: 10000,
      hrv: [{ date: TODAY, rmssd: todayRow.hrv ?? 62, source: 'com.garmin.android.apps.connectmobile' }],
      restingHR: [{ date: TODAY, bpm: todayRow.restingHR ?? 52, source: 'com.garmin.android.apps.connectmobile' }],
      sleep: [{
        date: TODAY, hours: scenario === 'conflict' ? 8.6 : (todayRow.sleepHours ?? 7.8),
        stages: { deepMin: 90, lightMin: 240, remMin: 110, awakeMin: 14 },
        source: 'com.garmin.android.apps.connectmobile',
      }],
      steps: [{ date: TODAY, value: todayRow.steps ?? 8600, count: todayRow.steps ?? 8600, source: 'com.garmin.android.apps.connectmobile' }],
      vo2max: [{ date: TODAY, value: 52.4, source: 'com.garmin.android.apps.connectmobile' }],
      syncFields: { steps: true, restingHR: true, hrv: true, sleep: true },
      fieldStatus: {
        steps: { selected: true, permission: 'granted', error: false, days: 2, lastDate: TODAY, updatedAt: 1 },
        restingHR: { selected: true, permission: 'granted', error: false, days: 2, lastDate: TODAY, updatedAt: 1 },
        hrv: { selected: true, permission: 'granted', error: false, days: 2, lastDate: TODAY, updatedAt: 1 },
        sleep: { selected: true, permission: 'granted', error: false, days: 2, lastDate: TODAY, updatedAt: 1 },
      },
      background: { syncedAt: `${TODAY}T08:00:00Z`, grantedFields: ['steps', 'restingHR', 'hrv', 'sleep'], fieldCount: 4 },
    };
  }
  return state;
}

export const UX_SCENARIOS = Object.freeze(['normal', 'reduced', 'nowearable', 'stale', 'conflict', 'insufficient', 'empty']);
