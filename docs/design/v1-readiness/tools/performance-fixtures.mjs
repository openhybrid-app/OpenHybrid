// Deterministic large synthetic datasets for the v1 readiness performance review.
// Entirely fictional: 10 years of strength history, optional FIT runs/streams.
import { buildSyntheticAthleteState } from '../../../../scripts/lib/synthetic-athlete.mjs';
import { requiredFitFixtures } from '../../../../scripts/lib/fit-fixture.mjs';
import { importFitBytes } from '../../../../js/fit/fit-engine.js';

export const PERF_TODAY = '2026-11-30';
export const PERF_CLOCK_MS = Date.parse('2026-11-30T09:00:00+11:00');
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const LIFTS = ['Back Squat', 'Barbell Bench Press', 'Romanian Deadlift', 'Overhead Press', 'Barbell Row'];

function addDays(iso, days) {
  const date = new Date(`${iso}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
function weekDates(monday) {
  return Object.fromEntries(DAYS.map((day, i) => [day, addDays(monday, i)]));
}

let _fitTemplatePromise = null;
export function fitTemplate() {
  if (!_fitTemplatePromise) {
    _fitTemplatePromise = (async () => {
      const fx = requiredFitFixtures();
      const result = await importFitBytes(fx.running.buffer, { fileName: fx.running.name, nowMs: Date.parse('2026-12-19T10:00:00+11:00') });
      if (!result.ok) throw new Error('performance fixtures: running FIT fixture failed');
      return { recording: result.recording, stream: result.stream };
    })();
  }
  return _fitTemplatePromise;
}

export function recordedStrengthWeek(monday, weekIndex, base) {
  const dates = weekDates(monday);
  const load = 70 + (weekIndex % 52) * 0.5 + Math.floor(weekIndex / 104) * 2.5;
  const sessions = ['mon', 'tue', 'thu', 'sat'];
  const lifts = {};
  const liftOrder = {};
  const liftMeta = {};
  const sessionStatus = {};
  const sessionSummary = {};
  const gymStats = {};
  const gymRpe = {};
  const notes = {};
  for (const [dayIndex, day] of sessions.entries()) {
    const dayLifts = {};
    for (const [liftIndex, lift] of LIFTS.entries()) {
      dayLifts[lift] = Array.from({ length: 4 }, () => ({
        w: String(Math.round((load + liftIndex * 5 + dayIndex * 2.5) * 2) / 2),
        r: '5', c: true, tr: '5',
      }));
    }
    lifts[day] = dayLifts;
    liftOrder[day] = [...LIFTS];
    liftMeta[day] = {};
    sessionStatus[day] = 'finished';
    sessionSummary[day] = { plannedSets: 20, completedSets: 20, skippedSets: 0, adherencePct: 100, finishedAt: `${dates[day]}T09:00:00+11:00` };
    gymStats[day] = { time: '62:00', avgHR: '124', maxHR: '154', cals: '430' };
    gymRpe[day] = '8';
    notes[day] = dayIndex === 0 ? 'Consistent session.' : '';
  }
  return {
    activationId: base.activeActivationId,
    programId: base.activeProgramId,
    weekStart: monday,
    dates,
    lifts,
    liftOrder,
    liftMeta,
    runs: {},
    runSessions: {},
    notes,
    gymRpe,
    gymStats,
    bodyWeight: {},
    sessionStatus,
    sessionSummary,
  };
}

export function standaloneFitWeek(recording, stream, day) {
  return {
    activationId: 'imported',
    programId: 'imported',
    sessionId: recording.id,
    sessionTitle: recording.title,
    source: 'fit-import',
    sourceActivityId: `fit:${recording.id}`,
    recordingId: recording.id,
    activityType: recording.activityType,
    activityClass: 'run',
    dates: { [day]: recording.localDate },
    lifts: { [day]: {} },
    liftOrder: { [day]: [] },
    liftMeta: { [day]: {} },
    notes: { [day]: '' },
    gymRpe: { [day]: '' },
    bodyWeight: {},
    gymStats: { [day]: {} },
    sessionStatus: { [day]: 'finished' },
    sessionSummary: {},
    runs: {},
    runSessions: {
      [day]: [{
        sessionId: recording.id,
        source: 'fit',
        localDate: recording.localDate,
        startTs: recording.startTs,
        dist: (recording.distanceM / 1000).toFixed(2),
        time: '30:00',
        type: 'run',
        rpe: '',
        name: recording.title,
        activityType: recording.activityType,
        recordingId: recording.id,
        avgHR: recording.avgHR,
        maxHR: recording.maxHR,
        cals: recording.calories,
        splits: [],
      }],
    },
  };
}

/**
 * @param {{ fitCount?: number, years?: number }} [options]
 */
export async function buildLargeState({ fitCount = 0, years = 10 } = {}) {
  const base = buildSyntheticAthleteState({ theme: 'dark' });
  const program = structuredClone(base.customPrograms[0]);
  program.totalWeeks = 8;
  program.days = {
    mon: { title: 'Upper Strength', desc: '', runs: 'Rest', lifts: ['Barbell Bench Press', 'Barbell Row', 'Overhead Press'] },
    tue: { title: 'Lower Strength', desc: '', runs: 'Rest', lifts: ['Back Squat', 'Romanian Deadlift'] },
    wed: { title: 'Recovery', desc: '', runs: 'Rest', lifts: [] },
    thu: { title: 'Push Strength', desc: '', runs: 'Rest', lifts: ['Incline Dumbbell Press', 'Lateral Raise'] },
    fri: { title: 'Rest', desc: '', runs: 'Rest', lifts: [] },
    sat: { title: 'Saturday Strength', desc: '', runs: 'Rest', lifts: ['Barbell Row', 'Back Squat'] },
    sun: { title: 'Rest', desc: '', runs: 'Rest', lifts: [] },
  };
  program.prescriptions = {};
  for (const day of ['mon', 'tue', 'thu', 'sat']) {
    program.prescriptions[day] = Object.fromEntries(program.days[day].lifts.map((lift) => [lift, { sets: 4, reps: 5, restSec: 120 }]));
  }
  const state = {
    ...base,
    schemaVersion: 21,
    customPrograms: [program],
    currentWeek: '4',
    activeActivationId: base.activeActivationId,
    weekStartedAt: '2026-11-30',
    activations: [{
      id: base.activeActivationId, programId: base.activeProgramId, startWeek: 1, status: 'active',
      startedAt: '2026-11-09T08:00:00+11:00',
    }],
    weeks: {},
    bodyWeightLog: [],
    bodyMeasurements: [],
    progressPhotos: [],
    wellnessLog: [],
    activityTitles: {},
    activityRecordings: {},
    activityTypeOverrides: {},
    loadMetrics: { atl: 0, ctl: 0 },
  };
  const totalWeeks = Math.max(4, Math.round(years * 52));
  const historicalWeeks = totalWeeks - 4; // three completed live weeks + current live week remain numeric 1..4
  const liveStartMonday = '2026-11-30'; // current week 4 starts today; week 1..3 are 3 prior weeks
  const firstMonday = addDays(liveStartMonday, -historicalWeeks * 7);
  const weeks = {};
  for (let index = 0; index < historicalWeeks; index += 1) {
    const monday = addDays(firstMonday, index * 7);
    const key = `arch:perf${Math.floor(index / 12)}:${index + 1}`;
    weeks[key] = recordedStrengthWeek(monday, index, state);
    delete weeks[key].activationId;
    weeks[key].activationId = `act_${Math.floor(index / 52)}`;
  }
  for (let week = 1; week <= 3; week += 1) {
    const monday = addDays(liveStartMonday, -(4 - week) * 7);
    weeks[String(week)] = recordedStrengthWeek(monday, historicalWeeks + week - 1, state);
  }
  // Current live week: honest planned blank rows, today planned and unlogged.
  const currentMonday = liveStartMonday;
  const current = {
    activationId: state.activeActivationId,
    programId: state.activeProgramId,
    weekStart: currentMonday,
    dates: {},
    lifts: {
      mon: Object.fromEntries(program.days.mon.lifts.map((lift) => [lift, Array.from({ length: 4 }, () => ({ r: '' }))])),
      tue: Object.fromEntries(program.days.tue.lifts.map((lift) => [lift, Array.from({ length: 4 }, () => ({ r: '' }))])),
      thu: Object.fromEntries(program.days.thu.lifts.map((lift) => [lift, Array.from({ length: 4 }, () => ({ r: '' }))])),
      sat: Object.fromEntries(program.days.sat.lifts.map((lift) => [lift, Array.from({ length: 4 }, () => ({ r: '' }))])),
    },
    liftOrder: {
      mon: [...program.days.mon.lifts], tue: [...program.days.tue.lifts],
      thu: [...program.days.thu.lifts], sat: [...program.days.sat.lifts],
    },
    liftMeta: { mon: {}, tue: {}, thu: {}, sat: {} },
    runs: {}, runSessions: {}, notes: {}, gymRpe: {}, gymStats: {}, bodyWeight: {}, sessionStatus: {}, sessionSummary: {},
  };
  weeks['4'] = current;
  state.weeks = weeks;

  // Weekly bodyweight history (fictional).
  for (let index = 0; index < totalWeeks; index += 1) {
    const date = addDays(firstMonday, index * 7);
    state.bodyWeightLog.push({ date, weight: Math.round((86 - (index / totalWeeks) * 6 + Math.sin(index / 20) * 0.8) * 10) / 10 });
  }

  let fitBase = null;
  let streamBase = null;
  if (fitCount > 0) {
    const template = await fitTemplate();
    fitBase = template.recording;
    streamBase = template.stream;
    const existingFitWeeks = [];
    for (let index = 0; index < fitCount; index += 1) {
      const id = `fit_${(0x100000 + index).toString(16).padStart(16, '0')}`;
      const localDate = addDays(firstMonday, (index % historicalWeeks) * 7 + 6); // Sunday of each historical week
      const day = DAYS[new Date(`${localDate}T12:00:00Z`).getUTCDay()];
      const startTs = Date.parse(`${localDate}T06:00:00+11:00`);
      const recording = {
        ...structuredClone(fitBase),
        id,
        title: `Garmin Run ${index + 1}`,
        originalTitle: `Garmin Run ${index + 1}`,
        fileName: `synthetic-run-${index + 1}.fit`,
        importedAt: Date.parse('2026-12-19T10:00:00+11:00'),
        updatedAt: Date.parse('2026-12-19T10:00:00+11:00'),
        startTs,
        endTs: startTs + (fitBase.endTs - fitBase.startTs),
        startTimeMs: startTs,
        localDate,
        linkedActivityId: `run:${id}`,
        standaloneActivityId: `run:${id}`,
        attachedWeekKey: `arch:fit:${id}`,
        attachedDay: day,
        attachmentKind: 'standalone',
        supplementary: false,
        legacyEnriched: false,
      };
      const week = standaloneFitWeek(recording, null, day);
      weeks[`arch:fit:${id}`] = week;
      state.activityRecordings[id] = recording;
      existingFitWeeks.push({ id, day, startTs, baseStartTs: streamBase.samples[0].timestamp });
    }
    // Store compact seed recipe rather than 500 full stream copies in evidence.
    state.__fitStreamSeed = { baseStream: streamBase, items: existingFitWeeks };
  }
  return state;
}

export function stripSeedRecipe(state) {
  const copy = structuredClone(state);
  delete copy.__fitStreamSeed;
  return copy;
}
