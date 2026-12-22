// =============================================================================
// LOCAL-ONLY REAL FIT DIAGNOSTIC (scripts/lib/fit-diagnostic.mjs)
//
// Accepts raw FIT bytes from a real Garmin/other device FIT file and reports
// privacy-safe coverage: sport/sub-sport, supported/unsupported messages,
// available metrics, sample counts, chart coverage, HR zones/TE, pause/interval
// evidence, and anything lost between parse → persist → render.
//
// Privacy contract: never returns or prints file names/paths, titles, notes,
// device serials, raw GPS coordinates, developer-field values or raw message
// dumps. Only schema names, booleans, counts and the recorded sport/sub-sport
// classification are emitted. Everything runs locally; no upload/network.
// =============================================================================
import {
  parseFitActivityBytes, buildFitRecording, FIT_LIMITS,
} from '../../js/fit/fit-engine.js';
import { applyStandaloneRecording } from '../../js/activities/recordings.js';
import { buildActivityHistory } from '../../js/activities/model.js';
import {
  buildActivityDetailModel, renderActivityDetailHTML, buildTimestampChartData, buildActivityChartConfig,
} from '../../js/activities/activity-detail.js';
import { streamChannels } from '../../js/activities/recording-reconcile.js';

const isObj = (value) => !!value && typeof value === 'object' && !Array.isArray(value);

const SUPPORTED_MESSAGES = new Set([
  'file_ids', 'device_infos', 'sports', 'sessions', 'session', 'laps', 'lap',
  'records', 'record', 'events', 'event', 'activity', 'sets', 'set',
  'workouts', 'workout', 'workout_steps', 'workout_step', 'lengths', 'length',
  'hr_zone', 'time_in_zone', 'activity_metrics', 'developer_data_ids',
  'field_descriptions',
]);

const SINGULAR_ALIASES = Object.freeze({
  file_id: 'file_ids',
  device_info: 'device_infos',
  sport: 'sports',
  session: 'sessions',
  lap: 'laps',
  record: 'records',
  event: 'events',
  set: 'sets',
  workout: 'workouts',
  workout_step: 'workout_steps',
  length: 'lengths',
});

const RAW_FIELD_CHANNEL = Object.freeze({
  timestamp: 'timestamp', elapsed_time: 'elapsed', timer_time: 'timer',
  heart_rate: 'hr', heartRate: 'hr',
  position_lat: 'gps', position_long: 'gps', positionLat: 'gps', positionLong: 'gps',
  altitude: 'altitude', enhanced_altitude: 'altitude',
  speed: 'speed', enhanced_speed: 'speed',
  distance: 'distance', cadence: 'cadence', fractional_cadence: 'cadence',
  power: 'power', temperature: 'temperature',
  respiration_rate: 'respiration', enhanced_respiration_rate: 'respiration',
  vertical_oscillation: 'running_form', stance_time_percent: 'running_form',
  stance_time: 'running_form', step_length: 'running_form', vertical_ratio: 'running_form',
  stance_time_balance: 'running_form', left_right_balance: 'running_form',
  grade: 'grade', vertical_speed: 'vertical_speed', grit: 'grit', flow: 'flow',
  stamina: 'stamina', potential_stamina: 'stamina', motor_power: 'motor_power',
  battery_soc: 'battery', performance_condition: 'performance_condition', calories: 'calories',
});

const RAW_CHANNEL_SUPPORTED = new Set([
  'hr', 'gps', 'altitude', 'speed', 'distance', 'cadence', 'power', 'temperature',
  'respiration', 'running_form', 'grade', 'vertical_speed', 'grit', 'flow',
  'stamina', 'motor_power', 'battery', 'performance_condition', 'calories',
]);

function channelFromRawKey(key) {
  if (Object.prototype.hasOwnProperty.call(RAW_FIELD_CHANNEL, key)) return RAW_FIELD_CHANNEL[key];
  return null;
}

function collectMessageCounts(parsed) {
  /** @type {Map<string, number>} */
  const counts = new Map();
  const add = (name, count) => {
    if (!name || !(count > 0)) return;
    counts.set(name, (counts.get(name) || 0) + count);
  };
  for (const [rawKey, value] of Object.entries(parsed || {})) {
    if (rawKey === 'profileVersion' || rawKey === 'protocolVersion') continue;
    if (SINGULAR_ALIASES[rawKey]) {
      const plural = SINGULAR_ALIASES[rawKey];
      if (Array.isArray(parsed?.[plural]) && parsed[plural].length > 0) continue;
    }
    const canonical = SINGULAR_ALIASES[rawKey] || rawKey;
    if (Array.isArray(value)) {
      if (value.length > 0) add(canonical, value.length);
    } else if (isObj(value)) {
      if (Object.keys(value).length > 0) add(canonical, 1);
    }
  }
  return counts;
}

function rawRecordCoverage(parsed) {
  const records = Array.isArray(parsed?.records) ? parsed.records : [];
  const developerNames = new Set();
  for (const desc of Array.isArray(parsed?.field_descriptions) ? parsed.field_descriptions : []) {
    if (typeof desc?.field_name === 'string' && desc.field_name.trim()) developerNames.add(desc.field_name.trim());
  }
  /** @type {Record<string, number>} */
  const channelCounts = {};
  /** @type {Record<string, number>} */
  const unsupportedFieldCounts = {};
  let developerRecords = 0;
  for (const record of records) {
    if (!isObj(record)) continue;
    let hasDeveloper = false;
    for (const [key, value] of Object.entries(record)) {
      if (value == null) continue;
      if (developerNames.has(key)) {
        hasDeveloper = true;
        continue;
      }
      const channel = channelFromRawKey(key);
      if (!channel) {
        // Keep only bounded schema-like names (never arbitrary values).
        if (/^[a-z][a-z0-9_]{0,39}$/.test(key)) unsupportedFieldCounts[key] = (unsupportedFieldCounts[key] || 0) + 1;
        continue;
      }
      channelCounts[channel] = (channelCounts[channel] || 0) + 1;
    }
    if (hasDeveloper) developerRecords += 1;
  }
  if (developerRecords) channelCounts.developer = developerRecords;
  const supportedChannels = Object.keys(channelCounts)
    .filter((channel) => channel !== 'timestamp' && channel !== 'elapsed' && channel !== 'timer' && !['grade', 'vertical_speed', 'grit', 'flow', 'stamina', 'motor_power', 'battery', 'performance_condition', 'calories'].includes(channel))
    .sort();
  const unsupportedRecordFields = Object.keys(unsupportedFieldCounts).sort()
    .filter((key) => !RAW_CHANNEL_SUPPORTED.has(channelFromRawKey(key) || ''));
  return {
    records: records.length,
    channels: channelCounts,
    developerRecords,
    supportedRecordFields: supportedChannels,
    unsupportedRecordFields,
  };
}

function availableMetrics(recording, stream) {
  const r = recording || {};
  return {
    duration: r.durationSec != null || r.elapsedSec != null,
    elapsed: r.elapsedSec != null,
    movingTime: r.movingSec != null,
    pausedTime: r.pausedSec != null && Number(r.pausedSec) > 0,
    distance: r.distanceM != null,
    calories: r.calories != null,
    heartRate: { avg: r.avgHR != null, max: r.maxHR != null, min: r.minHR != null },
    trainingEffect: { aerobic: r.aerobicTrainingEffect != null, anaerobic: r.anaerobicTrainingEffect != null },
    speed: { avg: r.avgSpeedMps != null, max: r.maxSpeedMps != null },
    pace: r.avgPaceSecPerKm != null,
    power: { avg: r.avgPowerW != null, max: r.maxPowerW != null, normalized: r.normalizedPowerW != null },
    cadence: { avg: r.avgCadence != null, max: r.maxCadence != null },
    elevation: { ascent: r.totalAscentM != null, descent: r.totalDescentM != null, minAltitude: r.minAltitudeM != null, maxAltitude: r.maxAltitudeM != null },
    temperature: { avg: r.avgTemperatureC != null, min: r.minTemperatureC != null, max: r.maxTemperatureC != null },
    runningForm: {
      verticalOscillation: r.avgVerticalOscillationMm != null,
      groundContact: r.avgStanceTimeMs != null,
      stancePercent: r.avgStanceTimePercent != null,
      strideLength: r.avgStepLengthMm != null,
      balance: r.leftRightBalance != null,
    },
    trainingLoad: r.trainingLoad != null,
    trainingStress: r.trainingStressScore != null,
    recoveryTime: r.recoveryTimeMin != null,
    vo2Max: r.vo2Max != null,
    laps: r.lapCount || 0,
    recordedSets: r.recordedSetCount || 0,
    sessions: r.sessionCount || 0,
    workoutSteps: r.workoutStepCount || 0,
    hrZones: !!(r.hrZones && Array.isArray(r.hrZones.zones) && r.hrZones.zones.length),
    developerFields: Array.isArray(stream?.developerFields) ? stream.developerFields.length : 0,
    routePoints: Array.isArray(stream?.routeCoordinates) ? stream.routeCoordinates.length : 0,
  };
}

/**
 * Analyse one FIT file locally and return a privacy-safe coverage report.
 * @param {Uint8Array|ArrayBuffer} input
 * @param {{ limits?: Partial<typeof FIT_LIMITS> }} [options]
 */
export async function diagnoseFitBytes(input, options = {}) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input || 0);
  const file = { bytes: bytes.byteLength };
  let parsed;
  try {
    parsed = await parseFitActivityBytes(bytes, options);
  } catch {
    return { ok: false, file, stage: 'parse', error: 'The FIT file could not be parsed.' };
  }
  if (!parsed?.ok) {
    return { ok: false, file, stage: 'parse', error: parsed?.reason || 'The FIT file could not be read.' };
  }
  const parsedData = parsed.data || {};
  const messageCounts = collectMessageCounts(parsedData);
  const supportedMessages = [];
  const unsupportedMessages = [];
  for (const [name, count] of [...messageCounts.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    if (SUPPORTED_MESSAGES.has(name)) supportedMessages.push({ name, count });
    else unsupportedMessages.push({ name, count });
  }
  let built;
  try {
    built = buildFitRecording(parsedData, { buffer: bytes, limits: options.limits });
  } catch {
    built = { ok: false, reason: 'The FIT data could not be normalised.' };
  }
  if (!built?.ok) {
    return {
      ok: false, file, stage: 'normalise', error: built?.reason || 'The FIT data could not be normalised.',
      messages: { supported: supportedMessages, unsupported: unsupportedMessages },
    };
  }
  const recording = built.recording;
  const stream = built.stream;
  const rawCoverage = rawRecordCoverage(parsedData);
  const streamSummary = recording.streamSummary || {};
  const persistedChannels = streamChannels(stream);
  const summaryChannels = [];
  if (streamSummary.hasHr || Number(streamSummary.hrSampleCount) > 0) summaryChannels.push('hr');
  if (streamSummary.hasGps) summaryChannels.push('gps');
  if (streamSummary.hasPower) summaryChannels.push('power');
  if (streamSummary.hasCadence) summaryChannels.push('cadence');
  if (streamSummary.hasElevation) summaryChannels.push('elevation');
  if (streamSummary.hasTemperature) summaryChannels.push('temperature');
  if (Number(streamSummary.developerFieldCount) > 0) summaryChannels.push('developer');

  // Build the same detail model/HTML as the app without touching storage.
  const state = {
    schemaVersion: 21,
    settings: { distanceUnit: 'km', weightUnit: 'kg' },
    weeks: {}, activityTitles: {}, activityRecordings: {}, activityTypeOverrides: {},
  };
  let model = null;
  let html = '';
  let renderError = null;
  try {
    const applied = applyStandaloneRecording(state, recording, { stream });
    if (applied?.ok) {
      const row = buildActivityHistory(state).find((entry) => entry.id === applied.activityId)
        || buildActivityHistory(state)[0];
      if (row) {
        model = buildActivityDetailModel(state, row, recording, stream);
        if (model) html = renderActivityDetailHTML(model, { chartField: model.chartFields?.[0]?.field });
      }
    }
  } catch {
    renderError = 'The detail model/renderer threw while formatting this recording.';
  }
  const chartRows = [];
  for (const field of model?.chartFields || []) {
    let data = null;
    let config = null;
    try {
      data = buildTimestampChartData(model, field.field, 480);
      config = buildActivityChartConfig(model, field.field, 480);
    } catch { /* reported below as a loss */ }
    chartRows.push({
      field: field.field,
      label: field.label,
      points: data?.points?.length || 0,
      rawPoints: data?.rawCount || 0,
      gaps: Array.isArray(data?.gapBefore) ? data.gapBefore.filter(Boolean).length : 0,
      downsampled: !!(data && data.rawCount > data.points.length),
      configReady: !!config,
    });
  }
  const sampleKeys = new Set();
  for (const sample of stream.samples || []) {
    for (const key of Object.keys(sample || {})) sampleKeys.add(key);
  }
  const chartedFields = new Set((model?.chartFields || []).map((entry) => entry.field));
  const chartedSampleKeys = new Set(['hr', 'speedMps', 'altitudeM', 'powerW', 'cadence', 'temperatureC', 'elapsedSec']);
  const unplottedSampleFields = [...sampleKeys].filter((key) => !chartedSampleKeys.has(key)
    && !['timestamp', 'timerSec', 'distanceM', 'gradePercent', 'developer'].includes(key)
    && !/^(verticalOscillation|stanceTime|stepLength|verticalRatio|leftRightBalance|gradePercent|speedMps|altitudeM)/.test(key));
  const losses = [];
  if (renderError) losses.push(renderError);
  // Parse → persist coverage checks.
  const channelAliases = {
    hr: ['hr'],
    gps: ['gps'],
    power: ['power'],
    cadence: ['cadence'],
    altitude: ['elevation', 'altitude'],
    temperature: ['temperature'],
    running_form: ['running_form'],
    respiration: ['respiration'],
    developer: ['developer'],
  };
  for (const [rawChannel, canonicalList] of Object.entries(channelAliases)) {
    const parsedCount = Number(rawCoverage.channels?.[rawChannel]) || 0;
    if (!parsedCount) continue;
    const persisted = canonicalList.some((name) => persistedChannels.includes(name))
      || (rawChannel === 'altitude' && streamSummary.hasElevation === true)
      || (rawChannel === 'gps' && streamSummary.hasGps === true)
      || (rawChannel === 'developer' && Number(streamSummary.developerFieldCount) > 0)
      || (rawChannel === 'running_form' && (streamSummary.fields || []).some((field) => /^(verticalOscillation|stanceTime|stepLength|verticalRatio|leftRightBalance)/.test(field)))
      || (rawChannel === 'respiration' && (streamSummary.fields || []).includes('respiration'));
    if (!persisted) losses.push(`Parsed ${rawChannel} evidence was not present in the persisted stream.`);
  }
  const parsedRecords = Array.isArray(parsedData.records) ? parsedData.records.length : 0;
  const mergedDup = Number(streamSummary.duplicateTimestampsMerged) || 0;
  const skipped = Number(streamSummary.droppedSamples) || 0;
  if (!streamSummary.sampleLimitReached && parsedRecords > (stream.samples?.length || 0) + mergedDup + skipped) {
    losses.push(`${parsedRecords - (stream.samples?.length || 0) - mergedDup - skipped} parsed record(s) were not accounted for after persistence.`);
  }
  if (rawCoverage.unsupportedRecordFields.length) {
    losses.push(`Unsupported record field(s) were not persisted: ${rawCoverage.unsupportedRecordFields.slice(0, 8).join(', ')}${rawCoverage.unsupportedRecordFields.length > 8 ? '…' : ''}.`);
  }
  const parsedLaps = Array.isArray(parsedData.laps) ? parsedData.laps.length : 0;
  const parsedSets = Array.isArray(parsedData.sets) ? parsedData.sets.length : 0;
  const parsedWorkoutSteps = Array.isArray(parsedData.workout_steps) ? parsedData.workout_steps.length
    : (isObj(parsedData.workout_step) ? 1 : 0);
  const parsedDeveloperFields = Array.isArray(parsedData.field_descriptions) ? parsedData.field_descriptions.length : 0;
  if (parsedLaps > 0 && !(stream.laps?.length > 0)) losses.push('Parsed lap messages were not persisted.');
  if (parsedSets > 0 && !(stream.sets?.length > 0)) losses.push('Parsed set messages were not persisted.');
  if (parsedWorkoutSteps > 0 && !(stream.workoutSteps?.length > 0)) losses.push('Parsed workout step messages were not persisted.');
  if (parsedDeveloperFields > 0 && !(stream.developerFields?.length > 0)) losses.push('Parsed developer field descriptions were not persisted.');
  // Persist → render coverage checks.
  if (model) {
    if (!html.includes('Recording information')) losses.push('Recording information section was not rendered.');
    if (model.streamAvailable && chartRows.length && !html.includes('data-ichart=')) losses.push('Persisted sensor stream was not rendered as an interactive chart.');
    if (streamSummary.hasHr && !chartedFields.has('hr')) losses.push('Persisted HR samples were not exposed as a chart field.');
    if (streamSummary.hasPower && !chartedFields.has('power') && !model.tiles?.some((tile) => /power/i.test(tile.label))) losses.push('Persisted power samples were not exposed in chart or summary.');
    for (const row of chartRows) {
      if (!row.configReady) losses.push(`Chart field ${row.field} could not be built for rendering.`);
    }
    if ((stream.hrZones?.zones?.length || 0) > 0 && !(model.hrZones?.zones?.length > 0)) losses.push('Persisted HR zones were not exposed in the detail model.');
    const activeSets = (stream.sets || []).filter((set) => set && (set.setType !== 'rest' || set.repetitions > 0 || set.weightKg > 0));
    if (activeSets.length > 0 && model.sets.length !== stream.sets.length) losses.push('Persisted recorded sets were not exposed in the detail model.');
    if ((stream.laps?.length || 0) > 0 && model.laps.length !== stream.laps.length) losses.push('Persisted laps were not exposed in the detail model.');
    if ((stream.workoutSteps?.length || 0) > 0 && model.workoutSteps.length !== stream.workoutSteps.length) losses.push('Persisted workout steps were not exposed in the detail model.');
    if ((stream.developerFields?.length || 0) > 0 && model.developerFields.length !== stream.developerFields.length) losses.push('Persisted developer fields were not exposed in the detail model.');
    if ((stream.routeCoordinates?.length || 0) >= 2 && !model.route) losses.push('Persisted route coordinates were not exposed as a route outline.');
    if ((recording.aerobicTrainingEffect != null || recording.anaerobicTrainingEffect != null) && !(model.teScales?.length > 0)) {
      losses.push('Persisted training-effect values were not exposed in the detail model.');
    }
  } else {
    losses.push('Detail model was not built.');
  }
  const rawZones = Array.isArray(parsedData.hr_zone) ? parsedData.hr_zone.length : 0;
  const rawTimeInZone = Array.isArray(parsedData.time_in_zone) ? parsedData.time_in_zone.length : 0;
  const rawSessionZones = (parsedData.sessions || []).some((session) => Array.isArray(session?.time_in_hr_zone) && session.time_in_hr_zone.some((value) => Number(value) > 0));
  const zones = recording.hrZones;
  const hrZonesAndTe = {
    zonesPresent: !!(zones && Array.isArray(zones.zones) && zones.zones.length),
    zoneCount: Array.isArray(zones?.zones) ? zones.zones.length : 0,
    zoneSource: zones?.source || null,
    parsedZoneEvidence: {
      hrZoneMessages: rawZones,
      timeInZoneMessages: rawTimeInZone,
      sessionTimeInZone: rawSessionZones,
    },
    aerobicTrainingEffect: recording.aerobicTrainingEffect != null,
    anaerobicTrainingEffect: recording.anaerobicTrainingEffect != null,
    primaryBenefit: typeof recording.primaryBenefit === 'string' && recording.primaryBenefit.length > 0,
  };
  const timerEvents = (Array.isArray(parsedData.events) ? parsedData.events : [])
    .filter((event) => /timer/i.test(String(event?.event || ''))).length;
  const intervalLaps = (stream.laps || []).filter((lap) => lap?.repetitionNum != null).length;
  const pausesAndIntervals = {
    pauseIntervals: Array.isArray(stream.pauses) ? stream.pauses.length : 0,
    pausedTimePresent: recording.pausedSec != null && Number(recording.pausedSec) > 0,
    parsedTimerEvents: timerEvents,
    persistedEvents: Array.isArray(stream.events) ? stream.events.length : 0,
    laps: Array.isArray(stream.laps) ? stream.laps.length : 0,
    intervalRepetitionLaps: intervalLaps,
    workoutSteps: Array.isArray(stream.workoutSteps) ? stream.workoutSteps.length : 0,
    recordedSets: Array.isArray(stream.sets) ? stream.sets.length : 0,
    lengths: Array.isArray(stream.lengths) ? stream.lengths.length : 0,
    sessions: Array.isArray(stream.sessions) ? stream.sessions.length : 0,
  };
  const renderSections = {
    modelBuilt: !!model,
    streamAvailable: !!model?.streamAvailable,
    primaryMetrics: model?.primaryMetrics?.length || 0,
    additionalStatistics: model?.additionalTiles?.length || 0,
    chartFields: model?.chartFields?.length || 0,
    hrChart: chartRows.some((row) => row.field === 'hr' && row.points > 0),
    hrZonesRendered: !!model && html.includes('Heart-rate zones'),
    trainingEffectRendered: !!model && html.includes('Training effect'),
    lapsRendered: !!model && /Intervals &amp; laps|Laps &amp; splits|>Laps</.test(html),
    setsRendered: !!model && /Recorded sets/.test(html),
    sessionsRendered: !!model && /Multisport sessions/.test(html),
    runningFormRendered: !!model && /Running form/.test(html),
    routeRendered: !!model && /Recorded route outline/.test(html),
    additionalStatsRendered: !!model && /Additional statistics/.test(html),
    recordingInfoRendered: !!model && /Recording information/.test(html),
    developerFieldsRendered: !!model && /Developer fields/.test(html),
    workoutStepsRendered: !!model && /Workout steps/.test(html),
  };
  return {
    ok: true,
    file,
    sport: {
      recordedSport: recording.recordedSport ?? null,
      recordedSubSport: recording.recordedSubSport ?? null,
      activityType: recording.activityType || null,
      detectedActivityType: recording.detectedActivityType || null,
      activityTypeSource: recording.activityTypeSource || null,
    },
    messages: {
      supported: supportedMessages,
      unsupported: unsupportedMessages,
      parsedRecordFields: { supported: rawCoverage.supportedRecordFields, unsupported: rawCoverage.unsupportedRecordFields },
    },
    metrics: availableMetrics(recording, stream),
    samples: {
      parsedRecords,
      parsedChannelRecords: rawCoverage.channels,
      persistedSamples: Array.isArray(stream.samples) ? stream.samples.length : 0,
      persistedHrSamples: Number(streamSummary.hrSampleCount) || 0,
      duplicateTimestampsMerged: mergedDup,
      droppedSamples: skipped,
      sampleLimitReached: streamSummary.sampleLimitReached === true,
      gapCount: Number(streamSummary.gapCount) || 0,
      smartRecordingSuspected: streamSummary.smartRecordingSuspected === true,
      persistedChannels,
      summaryChannels,
    },
    charts: {
      fields: chartRows,
      renderedChart: !!model && html.includes('data-ichart='),
      unplottedSampleFields,
    },
    hrZonesAndTe,
    pausesAndIntervals,
    persistence: {
      streamBuilt: true,
      streamSamples: Array.isArray(stream.samples) ? stream.samples.length : 0,
      laps: Array.isArray(stream.laps) ? stream.laps.length : 0,
      sets: Array.isArray(stream.sets) ? stream.sets.length : 0,
      sessions: Array.isArray(stream.sessions) ? stream.sessions.length : 0,
      events: Array.isArray(stream.events) ? stream.events.length : 0,
      pauses: Array.isArray(stream.pauses) ? stream.pauses.length : 0,
      lengths: Array.isArray(stream.lengths) ? stream.lengths.length : 0,
      workoutSteps: Array.isArray(stream.workoutSteps) ? stream.workoutSteps.length : 0,
      developerFields: Array.isArray(stream.developerFields) ? stream.developerFields.length : 0,
      routePoints: Array.isArray(stream.routeCoordinates) ? stream.routeCoordinates.length : 0,
      warningCount: Array.isArray(recording.warnings) ? recording.warnings.length : 0,
    },
    render: renderSections,
    losses,
  };
}

function flag(value) {
  return value ? 'yes' : 'no';
}

/** Human-readable privacy-safe report for the local CLI. */
export function formatFitDiagnostic(report) {
  if (!report) return 'FIT diagnostic failed.';
  if (!report.ok) {
    return [
      'OPENHYBRID FIT DIAGNOSTIC (local only · no data uploaded)',
      `Input: ${report.file?.bytes ?? 0} bytes (name/identifiers never displayed)`,
      `FAILED at ${report.stage || 'parse'}: ${report.error || 'The FIT file could not be read.'}`,
    ].join('\n');
  }
  const lines = [];
  lines.push('OPENHYBRID FIT DIAGNOSTIC (local only · no data uploaded)');
  lines.push(`Input: ${report.file.bytes} bytes · identifiers, serials, coordinates and notes are never displayed`);
  lines.push(`Sport: recorded=${report.sport.recordedSport ?? 'unknown'}/${report.sport.recordedSubSport ?? 'unknown'} · classified=${report.sport.activityType}${report.sport.detectedActivityType && report.sport.detectedActivityType !== report.sport.activityType ? ` (detected ${report.sport.detectedActivityType})` : ''}`);
  lines.push(`Supported messages: ${report.messages.supported.length ? report.messages.supported.map((m) => `${m.name}×${m.count}`).join(', ') : 'none'}`);
  lines.push(`Unsupported/uninterpreted messages: ${report.messages.unsupported.length ? report.messages.unsupported.map((m) => `${m.name}×${m.count}`).join(', ') : 'none'}`);
  lines.push(`Record channels: supported=${report.messages.parsedRecordFields.supported.join(', ') || 'none'} · unsupported=${report.messages.parsedRecordFields.unsupported.join(', ') || 'none'}`);
  const s = report.samples;
  lines.push(`Samples: parsed=${s.parsedRecords} · persisted=${s.persistedSamples} · HR=${s.persistedHrSamples} · gaps=${s.gapCount} · mergedDuplicates=${s.duplicateTimestampsMerged} · skipped=${s.droppedSamples}${s.sampleLimitReached ? ' · limitReached' : ''}${s.smartRecordingSuspected ? ' · smartRecording' : ''}`);
  lines.push(`Persisted channels: ${s.persistedChannels.length ? s.persistedChannels.join(', ') : 'none'}`);
  const m = report.metrics;
  const metricParts = [];
  for (const [key, value] of Object.entries(m)) {
    if (typeof value === 'boolean') { if (value) metricParts.push(key); continue; }
    if (typeof value === 'number') { if (value > 0) metricParts.push(`${key}=${value}`); continue; }
    if (value && typeof value === 'object') {
      const present = Object.entries(value).filter(([, flagValue]) => flagValue === true || (typeof flagValue === 'number' && flagValue > 0)).map(([name]) => name);
      if (present.length) metricParts.push(`${key}:${present.join('/')}`);
    }
  }
  lines.push(`Available metrics: ${metricParts.join(', ') || 'none'}`);
  lines.push(`Charts: ${report.charts.fields.length ? report.charts.fields.map((row) => `${row.field} ${row.points}/${row.rawPoints}${row.gaps ? ` (${row.gaps} gaps)` : ''}${row.downsampled ? ' downsampled' : ''}${row.configReady ? '' : ' NOT READY'}`).join(' · ') : 'none'} · rendered=${flag(report.charts.renderedChart)}`);
  const h = report.hrZonesAndTe;
  lines.push(`HR zones/TE: zones=${h.zonesPresent ? `${h.zoneCount} (${h.zoneSource || 'source'})` : 'none'} · parsedZoneEvidence=${h.parsedZoneEvidence.hrZoneMessages} zone msgs/${h.parsedZoneEvidence.timeInZoneMessages} time-in-zone msgs${h.parsedZoneEvidence.sessionTimeInZone ? '/session' : ''} · aerobicTE=${flag(h.aerobicTrainingEffect)} · anaerobicTE=${flag(h.anaerobicTrainingEffect)}`);
  const p = report.pausesAndIntervals;
  lines.push(`Pauses/intervals: pauses=${p.pauseIntervals} · pausedTime=${flag(p.pausedTimePresent)} · timerEvents=${p.parsedTimerEvents}/${p.persistedEvents} · laps=${p.laps} (interval reps ${p.intervalRepetitionLaps}) · steps=${p.workoutSteps} · sets=${p.recordedSets} · lengths=${p.lengths} · sessions=${p.sessions}`);
  const persistence = report.persistence;
  lines.push(`Persistence: samples=${persistence.streamSamples} · laps=${persistence.laps} · sets=${persistence.sets} · sessions=${persistence.sessions} · events=${persistence.events} · pauses=${persistence.pauses} · lengths=${persistence.lengths} · steps=${persistence.workoutSteps} · developerFields=${persistence.developerFields} · routePoints=${persistence.routePoints} · warnings=${persistence.warningCount}`);
  const r = report.render;
  lines.push(`Render coverage: model=${flag(r.modelBuilt)} · stream=${flag(r.streamAvailable)} · primary=${r.primaryMetrics} · additionalStats=${r.additionalStatistics} · charts=${r.chartFields} · hrChart=${flag(r.hrChart)} · zones=${flag(r.hrZonesRendered)} · TE=${flag(r.trainingEffectRendered)} · laps=${flag(r.lapsRendered)} · sets=${flag(r.setsRendered)} · sessions=${flag(r.sessionsRendered)} · form=${flag(r.runningFormRendered)} · route=${flag(r.routeRendered)} · recordingInfo=${flag(r.recordingInfoRendered)}`);
  if (report.charts.unplottedSampleFields.length) {
    lines.push(`Persisted sample fields not plotted as charts: ${report.charts.unplottedSampleFields.join(', ')}`);
  }
  lines.push(`Data lost between parse → persist → render: ${report.losses.length ? report.losses.join(' | ') : 'none detected'}`);
  return lines.join('\n');
}
