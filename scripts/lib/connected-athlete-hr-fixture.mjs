// =============================================================================
// CONNECTED ATHLETE H1–H3 SYNTHETIC HR + LINKED-STRENGTH FIXTURE
//
// Deterministic fictional sensor data for tests and rendered captures. No real
// athlete, Garmin account or FIT file is used. Heart rate follows repeating
// effort peaks and post-set recovery rather than a monotonically rising line.
// =============================================================================

export const LINKED_STRENGTH_START = Date.parse('2026-12-14T06:00:00+11:00');
export const LINKED_STRENGTH_DATE = '2026-12-14';

/**
 * Deterministic realistic HR curve: slow baseline drift plus an effort ramp
 * into each completed-set peak (peaks just after completion) and exponential
 * recovery between efforts. Repeated peaks/recoveries are guaranteed.
 * @param {{ startTs?: number, durationSec?: number, cadenceSec?: number, markerElapsedSec?: number[] }} [options]
 */
export function buildRealisticHrSamples({
  startTs = LINKED_STRENGTH_START,
  durationSec = 2700,
  cadenceSec = 15,
  markerElapsedSec = [300, 540, 840, 1380, 1620],
} = {}) {
  const points = markerElapsedSec.map((elapsedSec, index) => ({
    peakSec: elapsedSec + 8,
    level: 56 + (index % 3) * 4,
    riseSec: 42,
    recoverySec: 68 + (index % 2) * 12,
  }));
  const samples = [];
  for (let elapsedSec = 0; elapsedSec <= durationSec; elapsedSec += cadenceSec) {
    let hr = 96 + 4 * Math.sin(elapsedSec / 310);
    for (const point of points) {
      const delta = elapsedSec - point.peakSec;
      if (delta >= 0) {
        hr += point.level * Math.exp(-delta / point.recoverySec);
      } else if (delta >= -point.riseSec) {
        const progress = (delta + point.riseSec) / point.riseSec;
        hr += point.level * Math.pow(progress, 1.35);
      }
    }
    hr += 1.4 * Math.sin(elapsedSec / 19) + 0.8 * Math.cos(elapsedSec / 47);
    const clamped = Math.max(88, Math.min(186, Math.round(hr)));
    samples.push({
      timestamp: startTs + elapsedSec * 1000,
      elapsedSec,
      hr: clamped,
    });
  }
  return samples;
}

function deriveHrSummary(samples) {
  const values = samples.map((sample) => Number(sample.hr)).filter((value) => Number.isFinite(value));
  const avg = Math.round(values.reduce((sum, value) => sum + value, 0) / Math.max(1, values.length));
  const max = Math.max(...values);
  return { avgHR: avg, maxHR: max, minHR: Math.min(...values) };
}

/**
 * Linked Garmin strength History fixture used by tests and rendered captures.
 * Five authoritative OpenHybrid working sets across two exercises completed at
 * 06:05/06:09/06:14/06:23/06:27 local, with a 45:00 synthetic Garmin recording.
 */
export function buildLinkedStrengthFixture({ startTs = LINKED_STRENGTH_START } = {}) {
  const mkDone = (offsetMin, weight, reps, rir) => ({
    c: true, w: String(weight), r: String(reps), rir,
    completedAt: startTs + offsetMin * 60_000,
  });
  const sets = {
    'Barbell Back Squat': [
      mkDone(5, 100, 5, 2),
      mkDone(9, 100, 5, 2),
      mkDone(14, 90, 8, 3),
    ],
    'Bench Press': [
      mkDone(23, 80, 8, 2),
      mkDone(27, 80, 8, 2),
    ],
  };
  const samples = buildRealisticHrSamples({ startTs });
  const summary = deriveHrSummary(samples);
  const state = {
    schemaVersion: 22,
    currentWeek: '5',
    activeProgramId: 'hybridhq_foundations',
    activeActivationId: 'act_connected_fixture',
    weekStartedAt: '2026-12-14',
    settings: {
      sex: 'male', name: 'Sam', onboardingComplete: true, theme: 'dark', palette: 'midnight',
      weightUnit: 'kg', distanceUnit: 'km', weekStartDay: 'mon',
      modules: { running: true, fasting: false, health: true, recovery: true },
      restPeriods: { warmup: 45, compound: 180, accessory: 120, isolation: 90 },
    },
    customPrograms: [], bodyWeightLog: [], bodyMeasurements: [], wellnessLog: [],
    routines: [], libraryFolders: [], activityTitles: {}, activityTypeOverrides: {},
    activityRecordings: {
      fit_linkedstrength1: {
        id: 'fit_linkedstrength1', version: 1, source: 'fit',
        originalTitle: 'Strength', title: 'Strength',
        activityType: 'strength', detectedActivityType: 'strength', activityTypeSource: 'fit',
        activityClass: 'activity', localDate: LINKED_STRENGTH_DATE, startTs, timeZoneOffsetMinutes: 660,
        endTs: startTs + 2700 * 1000, durationSec: 2700, elapsedSec: 2700,
        avgHR: summary.avgHR, maxHR: summary.maxHR, minHR: summary.minHR,
        activeCalories: 386, calories: 412,
        aerobicTrainingEffect: 2.8, anaerobicTrainingEffect: 1.9,
        hrZones: {
          source: 'fit-session', totalSeconds: 2700,
          zones: [
            { zone: 1, minBpm: 90, maxBpm: 110, seconds: 480, pct: 17.8 },
            { zone: 2, minBpm: 111, maxBpm: 130, seconds: 720, pct: 26.7 },
            { zone: 3, minBpm: 131, maxBpm: 148, seconds: 660, pct: 24.4 },
            { zone: 4, minBpm: 149, maxBpm: 164, seconds: 600, pct: 22.2 },
            { zone: 5, minBpm: 165, maxBpm: 185, seconds: 240, pct: 8.9 },
          ],
        },
        device: { model: 'Forerunner 255 Music', softwareVersion: 21.18 },
        streamSummary: { sampleCount: samples.length, fields: ['hr'], duplicateTimestampsMerged: 0, droppedSamples: 0 },
        provenance: { avgHR: 'fit-session', maxHR: 'fit-session', durationSec: 'fit-session' },
        warnings: [], notes: '',
        attachmentKind: 'supplementary',
        attachedWeekKey: '5', attachedDay: 'mon', linkedActivityId: 'strength:5:mon',
        provider: { provider: 'garmin', activityId: '9005', sourceDeleted: false },
      },
    },
    weeks: {
      '5': {
        activationId: 'act_connected_fixture', programId: 'hybridhq_foundations', sessionId: 's5',
        sessionTitle: 'Strength A',
        dates: { mon: LINKED_STRENGTH_DATE },
        lifts: { mon: sets },
        liftOrder: { mon: ['Barbell Back Squat', 'Bench Press'] },
        liftMeta: { mon: {} },
        gymStats: { mon: { time: '45:00', startTs, finishedAt: startTs + 2700 * 1000 } },
        notes: { mon: 'Felt strong; controlled tempo.' },
        gymRpe: { mon: '7.5' },
        sessionStatus: { mon: 'finished' },
        sessionSummary: { mon: { finishedAt: new Date(startTs + 2700 * 1000).toISOString() } },
        attachedRecordingId: 'fit_linkedstrength1',
        runs: {}, runSessions: {},
      },
    },
  };
  const activity = {
    id: 'strength:5:mon', kind: 'strength', week: '5', day: 'mon',
    localDate: LINKED_STRENGTH_DATE, title: 'Strength A', activityType: 'strength',
    exercises: ['Barbell Back Squat', 'Bench Press'], workingSets: 5,
    volume: 3000, durationSeconds: 2700, recordingId: 'fit_linkedstrength1',
  };
  const recording = state.activityRecordings.fit_linkedstrength1;
  const stream = { samples };
  return { state, activity, recording, stream, samples, startTs };
}

/**
 * Realistic linked 12-working-set strength fixture across three exercises plus
 * one warm-up and Garmin recorded active/rest sets. Each Garmin active set has
 * a genuine duration and ends 10 s before the OpenHybrid completion tick so the
 * set matcher is exercised with non-exact timestamps. Raw numeric Garmin
 * category values are intentionally present in the stream to prove the UI
 * never renders them.
 */
export function buildLinkedStrengthSetsFixture({ startTs = LINKED_STRENGTH_START } = {}) {
  const plan = [
    {
      exercise: 'Barbell Back Squat',
      sets: [
        { warmup: true, offsetMin: 3, weight: 60, reps: 5, rir: null, durationSec: 25, category: '4294836239' },
        { offsetMin: 6, weight: 100, reps: 5, rir: 2, durationSec: 40, category: '4294836239' },
        { offsetMin: 9, weight: 100, reps: 5, rir: 2, durationSec: 38, category: '4294836239' },
        { offsetMin: 12, weight: 105, reps: 5, rir: 2, durationSec: 42, category: '4294836239' },
        { offsetMin: 15, weight: 105, reps: 5, rir: 1, durationSec: 40, category: '4294836239' },
      ],
    },
    {
      exercise: 'Barbell Bench Press',
      sets: [
        { offsetMin: 19, weight: 80, reps: 8, rir: 2, durationSec: 32, category: '524286' },
        { offsetMin: 22, weight: 80, reps: 8, rir: 2, durationSec: 30, category: '524286' },
        { offsetMin: 25, weight: 82.5, reps: 6, rir: 2, durationSec: 35, category: '524286' },
        { offsetMin: 28, weight: 82.5, reps: 6, rir: 1, durationSec: 34, category: '524286' },
      ],
    },
    {
      exercise: 'Barbell Row',
      sets: [
        { offsetMin: 32, weight: 70, reps: 10, rir: 2, durationSec: 40, category: '524286' },
        { offsetMin: 35, weight: 70, reps: 10, rir: 2, durationSec: 39, category: '524286' },
        { offsetMin: 38, weight: 72.5, reps: 8, rir: 2, durationSec: 42, category: '524286' },
        { offsetMin: 41, weight: 72.5, reps: 8, rir: 1, durationSec: 41, category: '524286' },
      ],
    },
  ];
  const lifts = {};
  const liftOrder = [];
  const activeRows = [];
  let workingSets = 0;
  let warmupSets = 0;
  let volume = 0;
  for (const group of plan) {
    lifts[group.exercise] = [];
    liftOrder.push(group.exercise);
    for (const spec of group.sets) {
      const completedAt = startTs + spec.offsetMin * 60_000;
      const set = {
        c: true,
        w: String(spec.weight),
        r: String(spec.reps),
        ...(spec.rir != null ? { rir: spec.rir } : {}),
        ...(spec.warmup ? { type: 'W' } : {}),
        completedAt,
      };
      lifts[group.exercise].push(set);
      if (spec.warmup) warmupSets += 1;
      else { workingSets += 1; volume += spec.weight * spec.reps; }
      activeRows.push({ ...spec, exercise: group.exercise, completedAt });
    }
  }
  const samples = buildRealisticHrSamples({
    startTs,
    durationSec: 2700,
    cadenceSec: 15,
    markerElapsedSec: activeRows.filter((row) => !row.warmup).map((row) => row.offsetMin * 60),
  });
  const summary = deriveHrSummary(samples);
  const recordedSets = [];
  let sequence = 0;
  for (let index = 0; index < activeRows.length; index += 1) {
    const row = activeRows[index];
    const endTs = row.completedAt - 10_000;
    const setStartTs = endTs - row.durationSec * 1000;
    recordedSets.push({
      index: sequence++,
      startTs: setStartTs,
      elapsedSec: Math.round(((setStartTs - startTs) / 1000) * 10) / 10,
      durationSec: row.durationSec,
      repetitions: row.reps,
      weightKg: row.weight,
      setType: 'active',
      category: row.category,
      categorySubtype: null,
      exerciseName: null,
    });
    const next = activeRows[index + 1];
    if (next) {
      const nextStartTs = next.completedAt - 10_000 - next.durationSec * 1000;
      const restSec = Math.round(((nextStartTs - endTs) / 1000) * 10) / 10;
      if (restSec > 0) {
        recordedSets.push({
          index: sequence++,
          startTs: endTs,
          elapsedSec: Math.round(((endTs - startTs) / 1000) * 10) / 10,
          durationSec: restSec,
          repetitions: 0,
          weightKg: 0,
          setType: 'rest',
          category: '524286',
          categorySubtype: null,
          exerciseName: null,
        });
      }
    }
  }
  const date = LINKED_STRENGTH_DATE;
  const recordingId = 'fit_linkedstrength12';
  const state = {
    schemaVersion: 22,
    currentWeek: '5',
    activeProgramId: 'hybridhq_foundations',
    activeActivationId: 'act_connected_fixture',
    weekStartedAt: '2026-12-14',
    settings: {
      sex: 'male', name: 'Sam', onboardingComplete: true, theme: 'dark', palette: 'midnight',
      weightUnit: 'kg', distanceUnit: 'km', weekStartDay: 'mon',
      modules: { running: true, fasting: false, health: true, recovery: true },
      restPeriods: { warmup: 45, compound: 180, accessory: 120, isolation: 90 },
    },
    customPrograms: [], bodyWeightLog: [], bodyMeasurements: [], wellnessLog: [],
    routines: [], libraryFolders: [], activityTitles: {}, activityTypeOverrides: {},
    activityRecordings: {
      [recordingId]: {
        id: recordingId, version: 1, source: 'fit',
        originalTitle: 'Strength', title: 'Strength',
        activityType: 'strength', detectedActivityType: 'strength', activityTypeSource: 'fit',
        activityClass: 'activity', localDate: date, startTs, timeZoneOffsetMinutes: 660,
        endTs: startTs + 2700 * 1000, durationSec: 2700, elapsedSec: 2700,
        avgHR: summary.avgHR, maxHR: summary.maxHR, minHR: summary.minHR,
        activeCalories: 412, calories: 438,
        aerobicTrainingEffect: 2.9, anaerobicTrainingEffect: 2.0,
        recordedSetCount: recordedSets.length,
        hrZones: {
          source: 'fit-session', totalSeconds: 2700,
          zones: [
            { zone: 1, minBpm: 90, maxBpm: 110, seconds: 480, pct: 17.8 },
            { zone: 2, minBpm: 111, maxBpm: 130, seconds: 720, pct: 26.7 },
            { zone: 3, minBpm: 131, maxBpm: 148, seconds: 660, pct: 24.4 },
            { zone: 4, minBpm: 149, maxBpm: 164, seconds: 600, pct: 22.2 },
            { zone: 5, minBpm: 165, maxBpm: 185, seconds: 240, pct: 8.9 },
          ],
        },
        device: { model: 'Forerunner 255 Music', softwareVersion: 21.18 },
        streamSummary: { sampleCount: samples.length, fields: ['hr'], duplicateTimestampsMerged: 0, droppedSamples: 0 },
        provenance: { avgHR: 'fit-session', maxHR: 'fit-session', durationSec: 'fit-session' },
        warnings: [], notes: '',
        attachmentKind: 'supplementary',
        attachedWeekKey: '5', attachedDay: 'mon', linkedActivityId: 'strength:5:mon',
        provider: { provider: 'garmin', activityId: '9012', sourceDeleted: false },
      },
    },
    weeks: {
      '5': {
        activationId: 'act_connected_fixture', programId: 'hybridhq_foundations', sessionId: 's5',
        sessionTitle: 'Strength A',
        dates: { mon: date },
        lifts: { mon: lifts },
        liftOrder: { mon: liftOrder },
        liftMeta: { mon: {} },
        gymStats: { mon: { time: '45:00', startTs, finishedAt: startTs + 2700 * 1000 } },
        notes: { mon: 'Felt strong; controlled tempo.' },
        gymRpe: { mon: '7.5' },
        sessionStatus: { mon: 'finished' },
        sessionSummary: { mon: { finishedAt: new Date(startTs + 2700 * 1000).toISOString() } },
        attachedRecordingId: recordingId,
        runs: {}, runSessions: {},
      },
    },
  };
  const activity = {
    id: 'strength:5:mon', kind: 'strength', week: '5', day: 'mon',
    localDate: date, title: 'Strength A', activityType: 'strength',
    exercises: liftOrder, workingSets, volume,
    durationSeconds: 2700, recordingId,
  };
  const recording = state.activityRecordings[recordingId];
  const stream = { samples, sets: recordedSets };
  return {
    state, activity, recording, stream, samples, startTs,
    expected: {
      workingSetCount: workingSets,
      warmupSetCount: warmupSets,
      activeSetCount: activeRows.length,
      restIntervalCount: recordedSets.filter((set) => set.setType === 'rest').length,
      durations: Object.fromEntries(plan.map((group) => [group.exercise, group.sets.map((spec) => spec.durationSec)])),
      restDurations: recordedSets.filter((set) => set.setType === 'rest').map((set) => set.durationSec),
    },
  };
}

/**
 * Representative linked-strength fixture for the compact linked-set table: four working sets
 * plus one warm-up on Barbell Bench Press, three bodyweight Pull-up sets and
 * three per-hand Dumbbell Incline Bench Press sets. RIR is deliberately mixed
 * (unrated, whole, fractional and zero), the warm-up has no heart-rate sample,
 * and the watch recorded a duration for every set plus rest intervals.
 */
export function buildCompactLinkedWorkoutFixture({ startTs = LINKED_STRENGTH_START } = {}) {
  const plan = [
    {
      exercise: 'Barbell Bench Press',
      sets: [
        { warmup: true, offsetMin: 3, weight: 60, reps: 6, rir: null, durationSec: 36, category: '4294836239' },
        { offsetMin: 8, weight: 90, reps: 6, rir: null, durationSec: 36, category: '4294836239' },
        { offsetMin: 12, weight: 95, reps: 6, rir: 1, durationSec: 38, category: '4294836239' },
        { offsetMin: 16, weight: 90, reps: 6, rir: 1.5, durationSec: 38, category: '4294836239' },
        { offsetMin: 20, weight: 90, reps: 6, rir: 0, durationSec: 43, category: '4294836239' },
      ],
    },
    {
      exercise: 'Pull-Ups',
      sets: [
        { bodyweight: true, offsetMin: 24, weight: 0, reps: 8, rir: 1, durationSec: 42, category: '524286' },
        { bodyweight: true, offsetMin: 27, weight: 0, reps: 7, rir: 2, durationSec: 39, category: '524286' },
        { bodyweight: true, offsetMin: 30, weight: 0, reps: 6, rir: 3, durationSec: 37, category: '524286' },
      ],
    },
    {
      exercise: 'Dumbbell Incline Bench Press',
      sets: [
        { perHand: true, offsetMin: 34, weight: 22.5, watchWeightKg: 45, reps: 8, rir: 1, durationSec: 32, category: '524286' },
        { perHand: true, offsetMin: 38, weight: 22.5, watchWeightKg: 45, reps: 8, rir: 0, durationSec: 34, category: '524286' },
        { perHand: true, offsetMin: 42, weight: 22.5, watchWeightKg: 45, reps: 7, rir: 1.5, durationSec: 33, category: '524286' },
      ],
    },
  ];
  const lifts = {};
  const liftOrder = [];
  const activeRows = [];
  let workingSets = 0;
  let warmupSets = 0;
  let volumeKg = 0;
  for (const group of plan) {
    lifts[group.exercise] = [];
    liftOrder.push(group.exercise);
    for (const spec of group.sets) {
      const completedAt = startTs + spec.offsetMin * 60_000;
      const set = {
        c: true,
        w: spec.weight > 0 ? String(spec.weight) : '',
        r: String(spec.reps),
        ...(spec.rir != null ? { rir: spec.rir } : {}),
        ...(spec.warmup ? { type: 'W' } : {}),
        ...(spec.bodyweight ? { bw: true, loadMode: 'bodyweight' } : {}),
        ...(spec.perHand ? { basis: 'each', calc: { version: 1, loadMode: 'weighted', loadClass: 'external-load', weightEntry: 'per-implement', implementsMovedPerRep: 2, repEntry: 'total', laterality: 'bilateral', sideStructure: 'none', sideLogging: 'single', e1rmPolicy: 'allow', optionalAddedResistance: false } } : {}),
        completedAt,
      };
      lifts[group.exercise].push(set);
      if (spec.warmup) warmupSets += 1;
      else { workingSets += 1; volumeKg += spec.weight * spec.reps; }
      activeRows.push({ ...spec, exercise: group.exercise, completedAt });
    }
  }
  // Start the HR stream after the warm-up so that set has no nearby sample,
  // while every later set has a genuine sample within the cadence tolerance.
  const samples = buildRealisticHrSamples({
    startTs: startTs + 5 * 60_000,
    durationSec: 2400,
    cadenceSec: 15,
    markerElapsedSec: activeRows.filter((row) => !row.warmup).map((row) => (row.offsetMin - 5) * 60),
  });
  const summary = deriveHrSummary(samples);
  const recordedSets = [];
  let sequence = 0;
  for (let index = 0; index < activeRows.length; index += 1) {
    const row = activeRows[index];
    const endTs = row.completedAt - 9_000;
    const durationSec = row.durationSec;
    const setStartTs = endTs - durationSec * 1000;
    recordedSets.push({
      index: sequence++,
      startTs: setStartTs,
      elapsedSec: Math.round(((setStartTs - startTs) / 1000) * 10) / 10,
      durationSec,
      repetitions: row.reps,
      weightKg: row.watchWeightKg ?? row.weight,
      setType: 'active',
      category: row.category,
      categorySubtype: null,
      exerciseName: null,
    });
    const next = activeRows[index + 1];
    if (next) {
      const nextStartTs = next.completedAt - 9_000 - next.durationSec * 1000;
      const restSec = Math.round(((nextStartTs - endTs) / 1000) * 10) / 10;
      if (restSec > 0) {
        recordedSets.push({
          index: sequence++,
          startTs: endTs,
          elapsedSec: Math.round(((endTs - startTs) / 1000) * 10) / 10,
          durationSec: restSec,
          repetitions: 0,
          weightKg: 0,
          setType: 'rest',
          category: '524286',
          categorySubtype: null,
          exerciseName: null,
        });
      }
    }
  }
  const date = LINKED_STRENGTH_DATE;
  const recordingId = 'fit_compactlinked1';
  const state = {
    schemaVersion: 22,
    currentWeek: '5',
    activeProgramId: 'hybridhq_foundations',
    activeActivationId: 'act_connected_fixture',
    weekStartedAt: '2026-12-14',
    settings: {
      sex: 'male', name: 'Sam', onboardingComplete: true, theme: 'dark', palette: 'midnight',
      weightUnit: 'kg', distanceUnit: 'km', weekStartDay: 'mon',
      modules: { running: true, fasting: false, health: true, recovery: true },
      restPeriods: { warmup: 45, compound: 180, accessory: 120, isolation: 90 },
    },
    customPrograms: [], bodyWeightLog: [], bodyMeasurements: [], wellnessLog: [],
    routines: [], libraryFolders: [], activityTitles: {}, activityTypeOverrides: {},
    activityRecordings: {
      [recordingId]: {
        id: recordingId, version: 1, source: 'fit',
        originalTitle: 'Strength', title: 'Strength',
        activityType: 'strength', detectedActivityType: 'strength', activityTypeSource: 'fit',
        activityClass: 'activity', localDate: date, startTs, timeZoneOffsetMinutes: 660,
        endTs: startTs + 2700 * 1000, durationSec: 2700, elapsedSec: 2700,
        avgHR: summary.avgHR, maxHR: summary.maxHR, minHR: summary.minHR,
        activeCalories: 398, calories: 424,
        aerobicTrainingEffect: 2.8, anaerobicTrainingEffect: 1.9,
        recordedSetCount: recordedSets.length,
        device: { model: 'Forerunner 255 Music', softwareVersion: 21.18 },
        streamSummary: { sampleCount: samples.length, fields: ['hr'] },
        provenance: {}, warnings: [], notes: '',
        attachmentKind: 'supplementary',
        attachedWeekKey: '5', attachedDay: 'mon', linkedActivityId: 'strength:5:mon',
        provider: { provider: 'garmin', activityId: '9013', sourceDeleted: false },
      },
    },
    weeks: {
      '5': {
        activationId: 'act_connected_fixture', programId: 'hybridhq_foundations', sessionId: 's5',
        sessionTitle: 'Strength B',
        dates: { mon: date }, lifts: { mon: lifts }, liftOrder: { mon: liftOrder }, liftMeta: { mon: {} },
        gymStats: { mon: { time: '45:00', startTs, finishedAt: startTs + 2700 * 1000 } },
        notes: { mon: 'Felt strong; controlled tempo.' },
        gymRpe: { mon: '7.5' }, sessionStatus: { mon: 'finished' },
        sessionSummary: { mon: { finishedAt: new Date(startTs + 2700 * 1000).toISOString() } },
        attachedRecordingId: recordingId, runs: {}, runSessions: {},
      },
    },
  };
  const activity = {
    id: 'strength:5:mon', kind: 'strength', week: '5', day: 'mon', localDate: date,
    title: 'Strength B', activityType: 'strength', exercises: liftOrder,
    workingSets, volume: volumeKg, durationSeconds: 2700, recordingId,
  };
  return {
    state, activity, recording: state.activityRecordings[recordingId],
    stream: { samples, sets: recordedSets }, samples, startTs,
    expected: {
      workingSetCount: workingSets,
      warmupSetCount: warmupSets,
      activeSetCount: activeRows.length,
      restIntervalCount: recordedSets.filter((set) => set.setType === 'rest').length,
      durations: Object.fromEntries(plan.map((group) => [group.exercise, group.sets.map((spec) => spec.durationSec)])),
    },
  };
}
