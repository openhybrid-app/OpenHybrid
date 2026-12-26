// @ts-check
// =============================================================================
// ACTIVITY STREAM PORTABILITY — bounded validation for backups/restores
//
// FIT sensor streams live in IndexedDB (`activityStreams`) and are carried in
// the versioned backup envelope as `activityStreams`. Imported files are
// untrusted: every numeric field is range-checked, sample/lap/set/event lists
// are capped, strings are bounded and only whitelisted fields survive. The
// sanitized stream keeps the exact shape the FIT engine writes so round-trips
// (export → restore → activity detail) are lossless for supported fields.
// =============================================================================

export const STREAM_LIMITS = Object.freeze({
  maxStreams: 2000,
  maxSamplesPerStream: 250000,
  maxLaps: 10000,
  maxEvents: 20000,
  maxSets: 10000,
  maxSessions: 64,
  maxLengths: 20000,
  maxWorkoutSteps: 500,
  maxWorkouts: 32,
  maxDeveloperFields: 128,
  maxRoutePoints: 200000,
  maxStringLength: 256,
});

const SAMPLE_NUMERIC = Object.freeze({
  elapsedSec: [0, 7 * 86400], timerSec: [0, 7 * 86400],
  hr: [20, 260], lat: [-90, 90], lng: [-180, 180],
  altitudeM: [-600, 10000], speedMps: [0, 120], distanceM: [0, 1e8],
  cadence: [0, 400], sourceCadence: [0, 400], powerW: [0, 5000], temperatureC: [-80, 80],
  respiration: [0, 120], verticalOscillationMm: [0, 500], stanceTimePercent: [0, 100],
  stanceTimeMs: [0, 2000], stepLengthMm: [0, 3000], verticalRatio: [0, 50],
  stanceTimeBalance: [0, 100], leftRightBalance: [0, 100], gradePercent: [-100, 100],
  verticalSpeedMps: [-30, 30], grit: [0, 1000], flow: [0, 1000], stamina: [0, 100],
  motorPowerW: [0, 100000], batteryPercent: [0, 100], performanceCondition: [-100, 100],
});

const LAP_NUMERIC = Object.freeze({
  index: [0, 1e6], startTs: [0, 1e16], endTs: [0, 1e16],
  startElapsedSec: [0, 7 * 86400], endElapsedSec: [0, 7 * 86400],
  durationSec: [0, 7 * 86400], elapsedSec: [0, 7 * 86400], movingSec: [0, 7 * 86400],
  distanceM: [0, 1e8], calories: [0, 100000], avgHR: [20, 260], maxHR: [20, 260], minHR: [20, 260],
  avgSpeedMps: [0, 200], maxSpeedMps: [0, 200], avgCadence: [0, 400], maxCadence: [0, 400],
  avgCadenceRaw: [0, 400], maxCadenceRaw: [0, 400],
  avgPowerW: [0, 5000], maxPowerW: [0, 5000], totalAscentM: [-1e5, 1e6], totalDescentM: [-1e5, 1e6],
  avgAltitudeM: [-1000, 1e5], minAltitudeM: [-1000, 1e5], maxAltitudeM: [-1000, 1e5],
  avgTemperatureC: [-100, 100], repetitionNum: [0, 1e6], totalReps: [0, 1e6],
});

const SET_NUMERIC = Object.freeze({
  index: [0, 1e6], startTs: [0, 1e16], elapsedSec: [0, 7 * 86400], durationSec: [0, 7 * 86400],
  repetitions: [0, 1e6], weightKg: [0, 1e5], categorySubtype: [-1e6, 1e6],
});

const LENGTH_NUMERIC = Object.freeze({
  index: [0, 1e6], startTs: [0, 1e16], totalElapsedSec: [0, 7 * 86400], totalTimerSec: [0, 7 * 86400],
  totalStrokes: [0, 1e6], avgSpeedMps: [0, 200], avgSwimmingCadence: [0, 500],
});

const isRecord = (value) => !!value && typeof value === 'object' && !Array.isArray(value);

function finiteInRange(raw, min, max) {
  if (raw == null || raw === '' || typeof raw === 'boolean') return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < min || n > max) return null;
  return Math.round(n * 1e6) / 1e6;
}

/** @param {unknown} raw @param {number} [max] */
function cleanText(raw, max = 256) {
  if (typeof raw !== 'string') return null;
  const text = raw.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
  return text || null;
}

/** @param {unknown} raw @param {number} [max] */
function safeEnum(raw, max = 60) {
  if (typeof raw === 'string') return cleanText(raw, max);
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  return null;
}

function sanitizeNumericObject(raw, table, issues, label) {
  const out = {};
  if (!isRecord(raw)) return out;
  for (const [key, [min, max]] of Object.entries(table)) {
    if (!Object.prototype.hasOwnProperty.call(raw, key) || raw[key] == null) continue;
    const value = finiteInRange(raw[key], min, max);
    if (value == null) {
      issues?.push({ kind: 'activity stream', id: label, reason: `invalid ${key} value ignored` });
      continue;
    }
    out[key] = value;
  }
  return out;
}

function sanitizeSample(raw, index, issues, streamId) {
  if (!isRecord(raw)) {
    issues?.push({ kind: 'activity stream', id: streamId, reason: `sample ${index} is not an object` });
    return null;
  }
  const timestamp = finiteInRange(raw.timestamp, 0, 1e16);
  if (timestamp == null || timestamp <= 0) {
    issues?.push({ kind: 'activity stream', id: streamId, reason: `sample ${index} has no valid timestamp` });
    return null;
  }
  const sample = { timestamp };
  Object.assign(sample, sanitizeNumericObject(raw, SAMPLE_NUMERIC, issues, streamId));
  if (raw.developer != null) {
    if (!isRecord(raw.developer)) {
      issues?.push({ kind: 'activity stream', id: streamId, reason: 'sample developer fields are not an object' });
    } else {
      const developer = {};
      let count = 0;
      for (const [key, value] of Object.entries(raw.developer)) {
        if (count >= 40) break;
        if (!/^[A-Za-z][A-Za-z0-9_]{0,59}$/.test(key)) continue;
        if (typeof value === 'number' && Number.isFinite(value)) developer[key] = Math.max(-1e12, Math.min(1e12, value));
        else if (typeof value === 'string') developer[key] = (cleanText(value, 120) || '');
        else if (typeof value === 'boolean') developer[key] = value;
        else continue;
        count += 1;
      }
      if (Object.keys(developer).length) sample.developer = developer;
    }
  }
  return sample;
}

function sanitizeHrZones(raw, issues, streamId) {
  if (!isRecord(raw) || !Array.isArray(raw.zones)) return null;
  const zones = raw.zones.slice(0, 10).filter(isRecord).map((zone, index) => ({
    zone: finiteInRange(zone.zone, 0, 100) ?? index + 1,
    label: cleanText(zone.label, 20) || `Z${index + 1}`,
    minBpm: finiteInRange(zone.minBpm, 20, 260),
    maxBpm: finiteInRange(zone.maxBpm, 20, 260),
    seconds: finiteInRange(zone.seconds, 0, 7 * 86400) ?? 0,
    pct: finiteInRange(zone.pct, 0, 100) ?? 0,
  }));
  if (!zones.length) {
    issues?.push({ kind: 'activity stream', id: streamId, reason: 'empty heart-rate zones were omitted' });
    return null;
  }
  return {
    source: cleanText(raw.source, 40) || 'fit-session',
    totalSeconds: finiteInRange(raw.totalSeconds, 0, 7 * 86400) ?? 0,
    zones,
  };
}

function sanitizeRouteCoordinates(raw, issues, streamId) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const point of raw) {
    if (out.length >= STREAM_LIMITS.maxRoutePoints) {
      issues?.push({ kind: 'activity stream', id: streamId, reason: 'route coordinates capped for backup/restore' });
      break;
    }
    if (!Array.isArray(point) || point.length < 2) continue;
    const lat = finiteInRange(point[0], -90, 90);
    const lng = finiteInRange(point[1], -180, 180);
    if (lat == null || lng == null) continue;
    out.push([lat, lng]);
  }
  return out;
}

/**
 * Validate + normalise one activity stream record.
 * @param {any} raw
 * @param {any[]} [issues]
 * @returns {any|null}
 */
export function sanitizeActivityStreamRecord(raw, issues = []) {
  if (!isRecord(raw)) {
    issues.push({ kind: 'activity stream', id: '', reason: 'activity stream is not an object' });
    return null;
  }
  const id = cleanText(raw.id, 160);
  if (!id || !/^[A-Za-z0-9_-]{1,160}$/.test(id)) {
    issues.push({ kind: 'activity stream', id: String(raw.id ?? '').slice(0, 80), reason: 'invalid activity stream id' });
    return null;
  }
  if (raw.recordingId != null && raw.recordingId !== id) {
    issues.push({ kind: 'activity stream', id, reason: 'stream recording id does not match its id' });
    return null;
  }
  const rawSamples = Array.isArray(raw.samples) ? raw.samples : [];
  if (!Array.isArray(raw.samples)) {
    issues.push({ kind: 'activity stream', id, reason: 'stream samples are not a list' });
    return null;
  }
  if (rawSamples.length > STREAM_LIMITS.maxSamplesPerStream) {
    issues.push({ kind: 'activity stream', id, reason: `samples capped at ${STREAM_LIMITS.maxSamplesPerStream}` });
  }
  const samples = [];
  for (let i = 0; i < rawSamples.length && samples.length < STREAM_LIMITS.maxSamplesPerStream; i += 1) {
    const clean = sanitizeSample(rawSamples[i], i, issues, id);
    if (clean) samples.push(clean);
  }
  if (samples.length !== rawSamples.length && rawSamples.length <= STREAM_LIMITS.maxSamplesPerStream) {
    issues.push({ kind: 'activity stream', id, reason: `${rawSamples.length - samples.length} invalid sample${rawSamples.length - samples.length === 1 ? '' : 's'} dropped` });
  }

  const laps = [];
  for (const lap of Array.isArray(raw.laps) ? raw.laps : []) {
    if (laps.length >= STREAM_LIMITS.maxLaps) break;
    if (!isRecord(lap)) continue;
    const clean = sanitizeNumericObject(lap, LAP_NUMERIC, issues, id);
    for (const key of ['lapTrigger', 'intensity', 'sport', 'subSport']) {
      if (lap[key] != null) { const v = safeEnum(lap[key]); if (v != null) clean[key] = v; }
    }
    if (Array.isArray(lap.timeInHrZone)) {
      clean.timeInHrZone = lap.timeInHrZone.slice(0, 10).map((v) => finiteInRange(v, 0, 7 * 86400)).filter((v) => v != null);
    }
    if (Object.keys(clean).length) laps.push(clean);
  }

  const sessions = [];
  for (const session of Array.isArray(raw.sessions) ? raw.sessions : []) {
    if (sessions.length >= STREAM_LIMITS.maxSessions) break;
    if (!isRecord(session)) continue;
    const clean = sanitizeNumericObject(session, {
      startTs: [0, 1e16], endTs: [0, 1e16], durationSec: [0, 7 * 86400], elapsedSec: [0, 7 * 86400],
      distanceM: [0, 1e8], avgHR: [20, 260], maxHR: [20, 260], calories: [0, 1e6],
      avgCadence: [0, 400], maxCadence: [0, 400], avgCadenceRaw: [0, 400], maxCadenceRaw: [0, 400],
    }, issues, id);
    for (const key of ['sport', 'subSport']) {
      if (session[key] != null) { const v = safeEnum(session[key]); if (v != null) clean[key] = v; }
    }
    if (Array.isArray(session.sets)) {
      clean.sets = sanitizeSets(session.sets, issues, id);
    }
    sessions.push(clean);
  }

  const events = [];
  for (const event of Array.isArray(raw.events) ? raw.events : []) {
    if (events.length >= STREAM_LIMITS.maxEvents) break;
    if (!isRecord(event)) continue;
    const clean = sanitizeNumericObject(event, {
      timestamp: [0, 1e16], elapsedSec: [0, 7 * 86400], data: [-1e12, 1e12], eventGroup: [0, 1e6],
    }, issues, id);
    if (event.event != null) clean.event = safeEnum(event.event, 40) ?? '';
    if (event.eventType != null) clean.eventType = safeEnum(event.eventType, 40) ?? '';
    if (Object.keys(clean).length) events.push(clean);
  }

  const pauses = [];
  for (const pause of Array.isArray(raw.pauses) ? raw.pauses : []) {
    if (pauses.length >= 200) break;
    if (!isRecord(pause)) continue;
    const clean = sanitizeNumericObject(pause, { startTs: [0, 1e16], endTs: [0, 1e16], durationSec: [0, 7 * 86400] }, issues, id);
    if (Object.keys(clean).length) pauses.push(clean);
  }

  const sets = sanitizeSets(Array.isArray(raw.sets) ? raw.sets : [], issues, id);
  const lengths = [];
  for (const length of Array.isArray(raw.lengths) ? raw.lengths : []) {
    if (lengths.length >= STREAM_LIMITS.maxLengths) break;
    if (!isRecord(length)) continue;
    const clean = sanitizeNumericObject(length, LENGTH_NUMERIC, issues, id);
    for (const key of ['swimStroke', 'lengthType']) {
      if (length[key] != null) { const v = safeEnum(length[key]); if (v != null) clean[key] = v; }
    }
    if (Object.keys(clean).length) lengths.push(clean);
  }

  const workouts = [];
  for (const workout of Array.isArray(raw.workouts) ? raw.workouts : []) {
    if (workouts.length >= STREAM_LIMITS.maxWorkouts) break;
    if (!isRecord(workout)) continue;
    workouts.push({
      sport: safeEnum(workout.sport), name: cleanText(workout.name, 120),
      numValidSteps: finiteInRange(workout.numValidSteps, 0, 1e6),
    });
  }
  const workoutSteps = [];
  for (const step of Array.isArray(raw.workoutSteps) ? raw.workoutSteps : []) {
    if (workoutSteps.length >= STREAM_LIMITS.maxWorkoutSteps) break;
    if (!isRecord(step)) continue;
    const clean = sanitizeNumericObject(step, {
      index: [0, 1e6], durationValue: [-1e12, 1e12], targetValue: [-1e12, 1e12],
      customLow: [-1e12, 1e12], customHigh: [-1e12, 1e12],
    }, issues, id);
    clean.name = cleanText(step.name, 120);
    clean.durationType = safeEnum(step.durationType); clean.targetType = safeEnum(step.targetType);
    clean.intensity = safeEnum(step.intensity);
    workoutSteps.push(clean);
  }
  const developerFields = [];
  for (const field of Array.isArray(raw.developerFields) ? raw.developerFields : []) {
    if (developerFields.length >= STREAM_LIMITS.maxDeveloperFields) break;
    if (!isRecord(field)) continue;
    const name = cleanText(field.fieldName, 80);
    if (!name) continue;
    developerFields.push({
      developerDataIndex: finiteInRange(field.developerDataIndex, 0, 255),
      fieldDefinitionNumber: finiteInRange(field.fieldDefinitionNumber, 0, 255),
      baseTypeId: finiteInRange(field.baseTypeId, 0, 255),
      fieldName: name,
      scale: finiteInRange(field.scale, -1e6, 1e6),
      offset: finiteInRange(field.offset, -1e6, 1e6),
      units: cleanText(field.units, 40) || '',
    });
  }

  const hrZones = raw.hrZones === undefined ? null : sanitizeHrZones(raw.hrZones, issues, id);
  const metaRaw = isRecord(raw.meta) ? raw.meta : {};
  const meta = sanitizeNumericObject(metaRaw, {
    startTs: [0, 1e16], endTs: [0, 1e16], sampleCount: [0, 1e9], sampleLimit: [0, 1e9],
  }, issues, id);
  meta.localDate = /^\d{4}-\d{2}-\d{2}$/.test(String(metaRaw.localDate || '')) ? metaRaw.localDate : null;

  return {
    id,
    version: 1,
    recordingId: id,
    samples,
    laps,
    sessions,
    events,
    pauses,
    sets,
    lengths,
    workouts,
    workoutSteps,
    developerFields,
    hrZones,
    routeCoordinates: sanitizeRouteCoordinates(raw.routeCoordinates, issues, id),
    meta,
  };
}

function sanitizeSets(rawSets, issues, streamId) {
  const sets = [];
  for (const set of rawSets) {
    if (sets.length >= STREAM_LIMITS.maxSets) break;
    if (!isRecord(set)) continue;
    const clean = sanitizeNumericObject(set, SET_NUMERIC, issues, streamId);
    clean.setType = ['active', 'rest'].includes(set.setType) ? set.setType : null;
    clean.category = cleanText(set.category, 60);
    clean.exerciseName = cleanText(set.exerciseName, 80);
    sets.push(clean);
  }
  return sets;
}

/**
 * Sanitize an envelope's activity stream list.
 * @param {any} raw
 * @param {Partial<typeof STREAM_LIMITS>} [limits]
 * @returns {{ streams: any[], dropped: number, issues: Array<{kind:string,id:string,reason:string,count?:number}> }}
 */
export function sanitizeActivityStreams(raw, limits = STREAM_LIMITS) {
  const out = [];
  const issues = [];
  let dropped = 0;
  if (raw == null) return { streams: out, dropped, issues };
  if (!Array.isArray(raw)) {
    issues.push({ kind: 'activity stream', id: '', reason: 'activity streams are not a list' });
    return { streams: out, dropped: 1, issues };
  }
  const maxStreams = Number(limits.maxStreams) || STREAM_LIMITS.maxStreams;
  const seen = new Set();
  for (let index = 0; index < raw.length; index += 1) {
    const value = raw[index];
    if (out.length >= maxStreams) {
      dropped += 1;
      if (issues.length < 500) issues.push({ kind: 'activity stream', id: String(value?.id ?? index).slice(0, 120), reason: 'activity stream limit exceeded' });
      continue;
    }
    const streamIssues = [];
    const clean = sanitizeActivityStreamRecord(value, streamIssues);
    if (!clean || seen.has(clean.id)) {
      dropped += 1;
      issues.push(...streamIssues.slice(0, 10));
      if (!streamIssues.length) issues.push({ kind: 'activity stream', id: String(value?.id ?? index).slice(0, 120), reason: clean ? 'duplicate activity stream id' : 'invalid activity stream' });
      continue;
    }
    seen.add(clean.id);
    out.push(clean);
    // Surface bounded repairs without flooding the import report.
    for (const issue of streamIssues.slice(0, 5)) issues.push(issue);
  }
  return { streams: out, dropped, issues };
}

/**
 * Stream ids that may be written for a state with the given recordings map.
 * Never store a stream without its compact recording summary in appState.
 * @param {any} state
 * @param {any[]} streams
 */
export function referencedStreamsForState(state, streams) {
  const recordings = isRecord(state?.activityRecordings) ? state.activityRecordings : {};
  return (Array.isArray(streams) ? streams : []).filter((stream) => stream?.id && isRecord(recordings[stream.id]) && recordings[stream.id].id === stream.id);
}

/** Keep ids for cleanup after deletes/restores. */
export function referencedRecordingIds(state) {
  return Object.keys(isRecord(state?.activityRecordings) ? state.activityRecordings : {}).filter((id) => /^fit_[0-9a-f]{8,32}$/.test(id));
}
