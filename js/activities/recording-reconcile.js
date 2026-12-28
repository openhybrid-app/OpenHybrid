// @ts-check
// =============================================================================
// RECORDING REIMPORT RECONCILIATION — non-destructive metadata + stream merge
//
// A FIT file re-imported or exported a second time may be poorer (missing HR,
// GPS, power, laps or sets) or may carry extra channels; it must never erase
// richer evidence that is already saved. These pure helpers compare and merge
// recording summaries and IndexedDB streams by timestamp and channel:
//   • merge mode preserves every existing value/channel/array entry and only
//     adds data the saved recording did not have;
//   • replace mode is an explicit destructive sensor-data replacement (the
//     caller only selects it after a deliberate choice) while titles, notes,
//     classification, links, attachments and logged workout evidence stay
//     owned by the existing recording outside this module.
// No storage, DOM or network access.
// =============================================================================

const isObj = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const clone = (value) => (value == null ? value : JSON.parse(JSON.stringify(value)));
const finiteNumber = (value) => {
  if (value == null || value === '' || typeof value === 'boolean') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

/** Structural equality for bounded JSON-safe values. */
export function sameData(a, b) {
  if (a === b) return true;
  if (typeof a === 'number' && typeof b === 'number') return Math.abs(a - b) < 1e-9;
  if (a == null || b == null) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) if (!sameData(a[i], b[i])) return false;
    return true;
  }
  if (typeof a === 'object' && typeof b === 'object') {
    const ak = Object.keys(a);
    const bk = Object.keys(b);
    if (ak.length !== bk.length) return false;
    for (const key of ak) {
      if (!Object.prototype.hasOwnProperty.call(b, key) || !sameData(a[key], b[key])) return false;
    }
    return true;
  }
  return false;
}

const missing = (value) => value == null || (typeof value === 'string' && value.trim() === '');

/** Sensor channels evidenced by a recording summary. */
export function recordingChannels(recording) {
  const summary = isObj(recording?.streamSummary) ? recording.streamSummary : {};
  const channels = [];
  if (summary.hasHr === true || Number(summary.hrSampleCount) > 0) channels.push('hr');
  if (summary.hasGps === true || Number(recording?.routePointCount) > 0) channels.push('gps');
  if (summary.hasPower === true) channels.push('power');
  if (summary.hasCadence === true) channels.push('cadence');
  if (summary.hasElevation === true) channels.push('elevation');
  if (summary.hasTemperature === true) channels.push('temperature');
  if (Number(summary.developerFieldCount) > 0) channels.push('developer');
  return channels;
}

/** @type {Array<[string, string, ((a:number,b:number)=>number)|null]>} */
const METRIC_FIELDS = [
  ['durationSec', 'duration', (a, b) => Math.max(2, Math.max(Math.abs(a), Math.abs(b)) * 0.002)],
  ['elapsedSec', 'elapsed time', (a, b) => Math.max(2, Math.max(Math.abs(a), Math.abs(b)) * 0.002)],
  ['movingSec', 'moving time', (a, b) => Math.max(2, Math.max(Math.abs(a), Math.abs(b)) * 0.002)],
  ['pausedSec', 'paused time', (a, b) => Math.max(2, Math.max(Math.abs(a), Math.abs(b)) * 0.002)],
  ['distanceM', 'distance', (a, b) => Math.max(5, Math.max(Math.abs(a), Math.abs(b)) * 0.005)],
  ['calories', 'calories', (a, b) => Math.max(2, Math.max(Math.abs(a), Math.abs(b)) * 0.01)],
  ['avgHR', 'average HR', () => 1],
  ['maxHR', 'maximum HR', () => 2],
  ['minHR', 'minimum HR', () => 2],
  ['aerobicTrainingEffect', 'aerobic TE', () => 0.15],
  ['anaerobicTrainingEffect', 'anaerobic TE', () => 0.15],
  ['avgSpeedMps', 'average speed', (a, b) => Math.max(0.05, Math.max(Math.abs(a), Math.abs(b)) * 0.02)],
  ['maxSpeedMps', 'maximum speed', (a, b) => Math.max(0.05, Math.max(Math.abs(a), Math.abs(b)) * 0.02)],
  ['avgPaceSecPerKm', 'average pace', (a, b) => Math.max(2, Math.max(Math.abs(a), Math.abs(b)) * 0.02)],
  ['avgPowerW', 'average power', (a, b) => Math.max(3, Math.max(Math.abs(a), Math.abs(b)) * 0.03)],
  ['maxPowerW', 'maximum power', (a, b) => Math.max(3, Math.max(Math.abs(a), Math.abs(b)) * 0.03)],
  ['normalizedPowerW', 'normalized power', (a, b) => Math.max(3, Math.max(Math.abs(a), Math.abs(b)) * 0.03)],
  ['avgCadence', 'average cadence', () => 2],
  ['maxCadence', 'maximum cadence', () => 2],
  ['totalAscentM', 'elevation gain', (a, b) => Math.max(3, Math.max(Math.abs(a), Math.abs(b)) * 0.02)],
  ['totalDescentM', 'elevation loss', (a, b) => Math.max(3, Math.max(Math.abs(a), Math.abs(b)) * 0.02)],
  ['avgTemperatureC', 'average temperature', () => 1],
  ['trainingLoad', 'training load', () => 2],
  ['trainingStressScore', 'training stress', () => 2],
  ['recoveryTimeMin', 'recovery time', () => 2],
  ['vo2Max', 'VO₂ max', () => 0.3],
  ['lapCount', 'laps', null],
  ['recordedSetCount', 'recorded sets', null],
  ['workoutStepCount', 'workout steps', null],
  ['sessionCount', 'sessions', null],
];

function zoneSeconds(zones) {
  if (!isObj(zones) || !Array.isArray(zones.zones)) return null;
  return zones.zones.map((zone) => finiteNumber(zone?.seconds) || 0);
}

function zonesDiffer(a, b) {
  const aa = zoneSeconds(a);
  const bb = zoneSeconds(b);
  if (!aa || !bb) return aa !== bb;
  const maxLen = Math.max(aa.length, bb.length);
  for (let i = 0; i < maxLen; i += 1) {
    if (Math.abs((aa[i] || 0) - (bb[i] || 0)) > 2) return true;
  }
  return false;
}

/**
 * Compare an incoming recording summary with an existing saved recording.
 * This is synchronous and safe for the import preview (no streams required).
 * @param {any} incoming
 * @param {any} existing
 */
export function compareRecordings(incoming, existing) {
  const existingChannels = recordingChannels(existing);
  const incomingChannels = recordingChannels(incoming);
  const addedFields = [];
  const missingFields = [];
  const conflicts = [];
  const countDifferences = [];
  for (const [key, label, tolerance] of METRIC_FIELDS) {
    const inc = finiteNumber(incoming?.[key]);
    const ex = finiteNumber(existing?.[key]);
    if (inc == null && ex == null) continue;
    if (inc != null && ex == null) { addedFields.push(key); continue; }
    if (inc == null && ex != null) { missingFields.push(key); continue; }
    if (Math.abs(inc - ex) <= (tolerance ? tolerance(inc, ex) : 0)) continue;
    if (tolerance == null) {
      countDifferences.push({ field: key, label, incoming: inc, existing: ex });
    } else {
      conflicts.push({ scope: 'recording', field: key, label, incoming: inc, existing: ex });
    }
  }
  // String provenance/classification fields: never silently disagree.
  for (const [key, label] of [['recordedSport', 'recorded sport'], ['recordedSubSport', 'recorded sub-sport']]) {
    const inc = incoming?.[key];
    const ex = existing?.[key];
    if (missing(inc) && missing(ex)) continue;
    if (!missing(inc) && missing(ex)) { addedFields.push(key); continue; }
    if (missing(inc) && !missing(ex)) { missingFields.push(key); continue; }
    if (!sameData(inc, ex)) conflicts.push({ scope: 'recording', field: key, label, incoming: inc, existing: ex });
  }
  // Heart-rate zones are evidence, not presentation: keep richer saved zones on conflict.
  const incZones = isObj(incoming?.hrZones) ? incoming.hrZones : null;
  const exZones = isObj(existing?.hrZones) ? existing.hrZones : null;
  if (incZones && !exZones) addedFields.push('hrZones');
  else if (!incZones && exZones) missingFields.push('hrZones');
  else if (incZones && exZones && zonesDiffer(incZones, exZones)) {
    conflicts.push({ scope: 'recording', field: 'hrZones', label: 'heart-rate zones', incoming: zoneSeconds(incZones), existing: zoneSeconds(exZones) });
  }
  // A shorter/truncated or partial sample window is not a conflicting metric:
  // it is simply poorer stream coverage, resolved non-destructively by merge
  // (saved samples survive) or explicitly by Replace. Actual overlapping-value
  // conflicts are detected when the streams are reconciled at commit time.
  const incSummary = isObj(incoming?.streamSummary) ? incoming.streamSummary : {};
  const exSummary = isObj(existing?.streamSummary) ? existing.streamSummary : {};
  const addedChannels = incomingChannels.filter((channel) => !existingChannels.includes(channel));
  const removedChannels = existingChannels.filter((channel) => !incomingChannels.includes(channel));
  const incomingRicher = addedFields.length > 0 || addedChannels.length > 0;
  const existingRicher = missingFields.length > 0 || removedChannels.length > 0;
  let relation = 'equivalent';
  if (conflicts.length > 0) relation = 'conflict';
  else if (incomingRicher && existingRicher) relation = 'mixed';
  else if (incomingRicher) relation = 'incoming-richer';
  else if (existingRicher) relation = 'existing-richer';
  const incSamples = finiteNumber(incSummary.sampleCount);
  const exSamples = finiteNumber(exSummary.sampleCount);
  if (incSamples != null && exSamples != null && incSamples !== exSamples) {
    countDifferences.push({ field: 'sampleCount', label: 'samples', incoming: incSamples, existing: exSamples });
  }
  return {
    relation,
    conflict: conflicts.length > 0,
    conflicts,
    addedFields,
    missingFields,
    addedChannels,
    removedChannels,
    existingChannels,
    incomingChannels,
    countDifferences,
    samples: { existing: exSamples, incoming: incSamples },
    destructiveIfReplaced: conflicts.length > 0 || missingFields.length > 0 || removedChannels.length > 0,
    canMergeWithoutLoss: true,
  };
}

/** Merge non-destructively: saved values win; incoming only fills missing fields. */
function mergeDevice(existing, incoming) {
  if (!isObj(existing)) return isObj(incoming) ? clone(incoming) : (existing ?? incoming ?? null);
  if (!isObj(incoming)) return clone(existing);
  const out = clone(existing);
  for (const [key, value] of Object.entries(incoming)) {
    if (key === 'sensors') continue;
    if (missing(out[key]) && !missing(value)) out[key] = clone(value);
  }
  const exSensors = Array.isArray(existing.sensors) ? existing.sensors : [];
  const incSensors = Array.isArray(incoming.sensors) ? incoming.sensors : [];
  if (!exSensors.length && incSensors.length) out.sensors = clone(incSensors);
  else if (exSensors.length && incSensors.length) {
    const merged = clone(exSensors);
    const seen = new Set(exSensors.map((sensor) => `${sensor?.deviceIndex ?? ''}|${sensor?.manufacturer ?? ''}|${sensor?.productId ?? ''}|${sensor?.sourceType ?? ''}`));
    for (const sensor of incSensors) {
      const key = `${sensor?.deviceIndex ?? ''}|${sensor?.manufacturer ?? ''}|${sensor?.productId ?? ''}|${sensor?.sourceType ?? ''}`;
      if (!seen.has(key)) { seen.add(key); merged.push(clone(sensor)); }
    }
    out.sensors = merged;
  } else {
    out.sensors = exSensors.length ? clone(exSensors) : [];
  }
  return out;
}

/**
 * Merge stream summary metadata without erasing richer channels/evidence.
 * The import commit recomputes exact counts from the reconciled stream; this
 * helper is for direct/non-stream callers and preview-safe metadata merges.
 */
export function reconcileStreamSummary(existing, incoming) {
  const ex = isObj(existing) ? existing : {};
  const inc = isObj(incoming) ? incoming : {};
  const fields = [];
  for (const field of [...(Array.isArray(ex.fields) ? ex.fields : []), ...(Array.isArray(inc.fields) ? inc.fields : [])]) {
    if (typeof field === 'string' && !fields.includes(field)) fields.push(field);
  }
  return {
    ...inc,
    ...ex,
    sampleCount: Math.max(Number(ex.sampleCount) || 0, Number(inc.sampleCount) || 0),
    firstTimestamp: ex.firstTimestamp ?? inc.firstTimestamp ?? null,
    lastTimestamp: ex.lastTimestamp ?? inc.lastTimestamp ?? null,
    fields,
    hasGps: ex.hasGps === true || inc.hasGps === true,
    hasHr: ex.hasHr === true || inc.hasHr === true,
    hasPower: ex.hasPower === true || inc.hasPower === true,
    hasCadence: ex.hasCadence === true || inc.hasCadence === true,
    hasElevation: ex.hasElevation === true || inc.hasElevation === true,
    hasTemperature: ex.hasTemperature === true || inc.hasTemperature === true,
    hrSampleCount: Math.max(Number(ex.hrSampleCount) || 0, Number(inc.hrSampleCount) || 0),
    gapCount: Math.max(Number(ex.gapCount) || 0, Number(inc.gapCount) || 0),
    smartRecordingSuspected: ex.smartRecordingSuspected === true || inc.smartRecordingSuspected === true,
    developerFieldCount: Math.max(Number(ex.developerFieldCount) || 0, Number(inc.developerFieldCount) || 0),
    duplicateTimestampsMerged: Math.max(Number(ex.duplicateTimestampsMerged) || 0, Number(inc.duplicateTimestampsMerged) || 0),
    droppedSamples: Math.max(Number(ex.droppedSamples) || 0, Number(inc.droppedSamples) || 0),
    sampleLimitReached: ex.sampleLimitReached === true || inc.sampleLimitReached === true,
  };
}

const PROTECTED_EXISTING_KEYS = new Set([
  'id', 'importedAt', 'updatedAt', 'linkedActivityId', 'standaloneActivityId',
  'attachedWeekKey', 'attachedDay', 'attachmentKind', 'supplementary',
  'legacyEnriched', 'importedLegacyEnriched', 'activityType', 'activityClass',
  'activityTypeSource', 'detectedActivityType', 'title', 'originalTitle', 'notes',
  'sessionRpe', 'rpe', 'activitySubtype',
]);
const SPECIAL_MERGE_KEYS = new Set(['streamSummary', 'device', 'hrZones', 'provenance', 'warnings', 'sessions']);

/**
 * Merge recording summary metadata. Link/classification fields are applied by
 * the caller (`applyRecordingUpdate`) after reconciliation.
 * @param {any} incoming
 * @param {any} existing
 * @param {{ mode?: 'merge'|'replace', now?: number, streamSummary?: any, routePointCount?: number|null, routeBounds?: any }} [options]
 */
export function mergeRecordingMetadata(incoming, existing, options = {}) {
  const replaceMode = options.mode === 'replace';
  const now = options.now ?? Date.now();
  const merged = clone(existing) || {};
  const addedFields = [];
  const replacedFields = [];
  const keptExistingFields = [];
  const protectedMetadata = {
    id: existing.id,
    importedAt: existing.importedAt || incoming.importedAt || now,
    updatedAt: now,
    linkedActivityId: existing.linkedActivityId ?? null,
    standaloneActivityId: existing.standaloneActivityId ?? null,
    attachedWeekKey: existing.attachedWeekKey ?? null,
    attachedDay: existing.attachedDay ?? null,
    attachmentKind: existing.attachmentKind ?? null,
    supplementary: existing.supplementary,
    legacyEnriched: existing.legacyEnriched,
    importedLegacyEnriched: existing.importedLegacyEnriched,
    title: existing.title || incoming.title || existing.originalTitle || incoming.originalTitle || '',
    originalTitle: existing.originalTitle || incoming.originalTitle || existing.title || incoming.title || '',
    notes: typeof existing.notes === 'string' && existing.notes.length ? existing.notes : (typeof incoming.notes === 'string' ? incoming.notes : ''),
    sessionRpe: existing.sessionRpe ?? existing.rpe ?? null,
    activitySubtype: existing.activitySubtype ?? null,
  };
  const existingHasCadence = existing?.avgCadence != null || existing?.maxCadence != null || existing?.streamSummary?.hasCadence === true;
  for (const [key, incomingValue] of Object.entries(incoming || {})) {
    if (PROTECTED_EXISTING_KEYS.has(key) || SPECIAL_MERGE_KEYS.has(key)) continue;
    if ((key === 'cadenceNormalization' || key === 'cadenceUnit') && !replaceMode && existingHasCadence) {
      // Cadence unit/marker is coupled to the retained existing cadence values:
      // never adopt incoming metadata alone onto legacy raw values (or vice versa).
      merged[key] = existing?.[key] == null ? null : clone(existing[key]);
      keptExistingFields.push(key);
      continue;
    }
    const existingValue = existing?.[key];
    if (missing(incomingValue)) {
      if (!missing(existingValue)) keptExistingFields.push(key);
      continue;
    }
    if (missing(existingValue)) {
      merged[key] = clone(incomingValue);
      addedFields.push(key);
      continue;
    }
    if (sameData(incomingValue, existingValue)) continue;
    const zeroIsAbsence = ['lapCount', 'recordedSetCount', 'workoutStepCount', 'sessionCount'].includes(key);
    if (!replaceMode && zeroIsAbsence && Number(existingValue) === 0 && Number(incomingValue) > 0) {
      merged[key] = clone(incomingValue);
      addedFields.push(key);
      continue;
    }
    if (replaceMode) {
      merged[key] = clone(incomingValue);
      replacedFields.push(key);
    } else {
      keptExistingFields.push(key);
    }
  }
  // Ensure existing keys missing from incoming survive untouched in merge.
  for (const [key, existingValue] of Object.entries(existing || {})) {
    if (PROTECTED_EXISTING_KEYS.has(key) || SPECIAL_MERGE_KEYS.has(key)) continue;
    if (!Object.prototype.hasOwnProperty.call(incoming || {}, key) && !missing(existingValue)) keptExistingFields.push(key);
  }
  merged.device = replaceMode
    ? (isObj(incoming?.device) ? clone(incoming.device) : clone(existing.device ?? null))
    : mergeDevice(existing.device, incoming?.device);
  if (replaceMode) {
    merged.hrZones = isObj(incoming?.hrZones) ? clone(incoming.hrZones) : clone(existing.hrZones ?? null);
    merged.sessions = Array.isArray(incoming?.sessions) && incoming.sessions.length ? clone(incoming.sessions) : clone(existing.sessions);
    merged.provenance = { ...(isObj(existing.provenance) ? existing.provenance : {}), ...(isObj(incoming?.provenance) ? incoming.provenance : {}) };
    merged.warnings = Array.isArray(incoming?.warnings) ? clone(incoming.warnings) : clone(existing.warnings || []);
  } else {
    merged.hrZones = isObj(existing.hrZones) ? clone(existing.hrZones) : (isObj(incoming?.hrZones) ? clone(incoming.hrZones) : null);
    merged.sessions = mergeSessions(existing.sessions, incoming?.sessions);
    merged.provenance = { ...(isObj(incoming?.provenance) ? incoming.provenance : {}), ...(isObj(existing.provenance) ? existing.provenance : {}) };
    const warnings = [];
    for (const warning of [...(Array.isArray(existing.warnings) ? existing.warnings : []), ...(Array.isArray(incoming?.warnings) ? incoming.warnings : [])]) {
      if (typeof warning === 'string' && !warnings.includes(warning)) warnings.push(warning);
    }
    merged.warnings = warnings;
  }
  if (options.streamSummary) merged.streamSummary = clone(options.streamSummary);
  else if (replaceMode) merged.streamSummary = reconcileStreamSummary(incoming?.streamSummary, existing?.streamSummary);
  else merged.streamSummary = reconcileStreamSummary(existing?.streamSummary, incoming?.streamSummary);
  if (options.routePointCount != null) merged.routePointCount = options.routePointCount;
  else if (replaceMode && incoming?.routePointCount != null) merged.routePointCount = incoming.routePointCount;
  else if (existing?.routePointCount != null) merged.routePointCount = existing.routePointCount;
  if (options.routeBounds != null) merged.routeBounds = clone(options.routeBounds);
  else if (replaceMode && isObj(incoming?.routeBounds)) merged.routeBounds = clone(incoming.routeBounds);
  else if (isObj(existing?.routeBounds)) merged.routeBounds = clone(existing.routeBounds);
  return {
    merged: { ...merged, ...protectedMetadata },
    report: {
      mode: replaceMode ? 'replace' : 'merge',
      addedFields,
      replacedFields,
      keptExistingFields,
      preservedMetadata: ['id', 'titles', 'notes', 'links', 'attachments'],
    },
  };
}

function mergeSessions(existing, incoming) {
  const a = Array.isArray(existing) ? existing : [];
  const b = Array.isArray(incoming) ? incoming : [];
  if (!a.length) return b.length ? clone(b) : (Array.isArray(existing) ? [] : existing);
  if (!b.length) return clone(a);
  const out = clone(a);
  const seen = new Set(a.map((session, index) => `${session?.startTs ?? index}|${session?.sport ?? ''}|${session?.subSport ?? ''}`));
  for (const session of b) {
    const key = `${session?.startTs ?? ''}|${session?.sport ?? ''}|${session?.subSport ?? ''}`;
    if (!seen.has(key)) { seen.add(key); out.push(clone(session)); }
  }
  return out;
}

// ── sensor stream reconciliation ────────────────────────────────────────────

/** @type {Array<[string, (sample:any)=>boolean]>} */
const CHANNEL_RESOLVERS = [
  ['hr', (sample) => sample?.hr != null && Number.isFinite(Number(sample.hr))],
  ['gps', (sample) => sample?.lat != null && sample?.lng != null],
  ['altitude', (sample) => sample?.altitudeM != null && Number.isFinite(Number(sample.altitudeM))],
  ['speed', (sample) => sample?.speedMps != null && Number.isFinite(Number(sample.speedMps))],
  ['distance', (sample) => sample?.distanceM != null && Number.isFinite(Number(sample.distanceM))],
  ['cadence', (sample) => sample?.cadence != null && Number.isFinite(Number(sample.cadence))],
  ['power', (sample) => sample?.powerW != null && Number.isFinite(Number(sample.powerW))],
  ['temperature', (sample) => sample?.temperatureC != null && Number.isFinite(Number(sample.temperatureC))],
  ['respiration', (sample) => sample?.respiration != null && Number.isFinite(Number(sample.respiration))],
  ['running_form', (sample) => sample?.verticalOscillationMm != null || sample?.stanceTimeMs != null || sample?.stanceTimePercent != null || sample?.stepLengthMm != null || sample?.verticalRatio != null || sample?.stanceTimeBalance != null],
  ['developer', (sample) => isObj(sample?.developer) && Object.keys(sample.developer).length > 0],
];

/** Logical sensor channels present in a stream's samples. */
export function streamChannels(stream) {
  const samples = Array.isArray(stream?.samples) ? stream.samples : [];
  return CHANNEL_RESOLVERS.filter(([, predicate]) => samples.some((sample) => predicate(sample))).map(([name]) => name);
}

const SAMPLE_FIELD_LABELS = Object.freeze({
  hr: 'hr', lat: 'gps', lng: 'gps', powerW: 'power', cadence: 'cadence',
  altitudeM: 'elevation', temperatureC: 'temperature', speedMps: 'speed',
  distanceM: 'distance', respiration: 'respiration',
});

function sampleClose(key, a, b) {
  if (key === 'hr') return Math.abs(Number(a) - Number(b)) <= 0.5;
  const na = Number(a);
  const nb = Number(b);
  if (Number.isFinite(na) && Number.isFinite(nb)) return Math.abs(na - nb) <= Math.max(1e-6, Math.max(Math.abs(na), Math.abs(nb)) * 0.0005);
  return sameData(a, b);
}

const ARRAY_KEYS = ['laps', 'sets', 'sessions', 'events', 'pauses', 'lengths', 'workouts', 'workoutSteps', 'developerFields'];

function arrayKeyFn(name) {
  switch (name) {
    case 'laps': return (item, index) => `${item?.startTs ?? ''}|${item?.endTs ?? ''}|${item?.startElapsedSec ?? ''}|${item?.endElapsedSec ?? ''}|${item?.index ?? index}|${item?.repetitionNum ?? ''}`;
    case 'sets': return (item, index) => `${item?.startTs ?? ''}|${item?.elapsedSec ?? ''}|${item?.index ?? index}|${item?.setType ?? ''}`;
    case 'sessions': return (item, index) => `${item?.index ?? index}|${item?.startTs ?? ''}|${item?.sport ?? ''}|${item?.subSport ?? ''}`;
    case 'events': return (item) => `${item?.timestamp ?? ''}|${item?.event ?? ''}|${item?.eventType ?? ''}|${item?.data ?? ''}|${item?.eventGroup ?? ''}`;
    case 'pauses': return (item) => `${item?.startTs ?? ''}|${item?.endTs ?? ''}`;
    case 'lengths': return (item, index) => `${item?.index ?? index}|${item?.startTs ?? ''}|${item?.totalTimerSec ?? ''}`;
    case 'workoutSteps': return (item, index) => `${item?.index ?? index}`;
    case 'workouts': return (item, index) => `${item?.name ?? ''}|${item?.sport ?? ''}|${index}`;
    case 'developerFields': return (item) => `${item?.developerDataIndex ?? ''}|${item?.fieldDefinitionNumber ?? ''}|${item?.fieldName ?? ''}`;
    default: return (item, index) => String(index);
  }
}

function mergeKeyedArray(priorList, incomingList, keyFn, label, reportArrays) {
  const prior = Array.isArray(priorList) ? priorList : null;
  const incoming = Array.isArray(incomingList) ? incomingList : null;
  if (!prior || !prior.length) {
    const value = incoming ? clone(incoming) : (prior ? [] : prior);
    if (incoming?.length) reportArrays[label] = { prior: 0, incoming: incoming.length, merged: incoming.length, added: incoming.length, matched: 0, conflicts: 0 };
    return value;
  }
  if (!incoming || !incoming.length) {
    if (prior.length) reportArrays[label] = { prior: prior.length, incoming: 0, merged: prior.length, added: 0, matched: 0, conflicts: 0 };
    return clone(prior);
  }
  const out = [];
  const slotByKey = new Map();
  prior.forEach((item, index) => {
    const key = keyFn(item, index);
    slotByKey.set(key, out.length);
    out.push(clone(item));
  });
  let added = 0;
  let matched = 0;
  let conflicts = 0;
  incoming.forEach((item, index) => {
    const key = keyFn(item, index);
    if (slotByKey.has(key)) {
      matched += 1;
      const slot = slotByKey.get(key);
      if (!sameData(out[slot], item)) conflicts += 1;
      return;
    }
    slotByKey.set(key, out.length);
    out.push(clone(item));
    added += 1;
  });
  reportArrays[label] = { prior: prior.length, incoming: incoming.length, merged: out.length, added, matched, conflicts };
  return out;
}

function arrayIdentityCheck(priorList, incomingList) {
  // Different-length arrays of primitive-ish structures still merge by key;
  // everything non-conflicting is preserved.
  return { prior: Array.isArray(priorList) ? priorList.length : 0, incoming: Array.isArray(incomingList) ? incomingList.length : 0 };
}

/**
 * Merge two activity streams without destroying richer saved channels/gaps.
 * Samples are unioned by timestamp; overlapping conflicting values keep the
 * existing saved sample in merge mode. Arrays (laps/sets/sessions/events/...)
 * are merged by stable keys so existing entries are never overwritten/removed.
 * @param {any} prior
 * @param {any} incoming
 * @param {{ mode?: 'merge'|'replace', recordingId?: string|null }} [options]
 */
export function reconcileActivityStreams(prior, incoming, options = {}) {
  const mode = options.mode === 'replace' ? 'replace' : 'merge';
  const recordingId = options.recordingId || prior?.id || incoming?.id || null;
  const priorSamples = Array.isArray(prior?.samples) ? prior.samples : [];
  const incomingSamples = Array.isArray(incoming?.samples) ? incoming.samples : [];
  const priorChannels = streamChannels(prior);
  const incomingChannels = streamChannels(incoming);
  if (mode === 'replace') {
    const replaced = clone(incoming || {});
    replaced.id = recordingId || replaced.id;
    replaced.recordingId = replaced.id;
    replaced.version = replaced.version || 1;
    if (!Array.isArray(replaced.samples)) replaced.samples = [];
    const mergedChannels = streamChannels(replaced);
    const reportArrays = {};
    for (const key of ARRAY_KEYS) {
      const before = arrayIdentityCheck(prior?.[key], replaced?.[key]);
      reportArrays[key] = { ...before, merged: Array.isArray(replaced[key]) ? replaced[key].length : 0, added: 0, matched: 0, conflicts: 0 };
    }
    return {
      stream: replaced,
      report: {
        mode: 'replace',
        destructive: true,
        recordingId: replaced.id,
        samples: {
          prior: priorSamples.length, incoming: incomingSamples.length, merged: (replaced.samples || []).length,
          addedFromIncoming: incomingSamples.length, keptFromExisting: 0,
          overlapping: 0, priorOnly: priorSamples.length, conflictFields: {},
          droppedFromExisting: Math.max(0, priorSamples.length - incomingSamples.length),
        },
        channels: {
          prior: priorChannels, incoming: incomingChannels, merged: mergedChannels,
          added: incomingChannels.filter((c) => !priorChannels.includes(c)),
          preserved: priorChannels.filter((c) => incomingChannels.includes(c)),
          removed: priorChannels.filter((c) => !incomingChannels.includes(c)),
        },
        arrays: reportArrays,
        conflicts: [],
        conflictCount: 0,
        enriched: false,
        keptExisting: false,
      },
    };
  }
  const priorById = new Map();
  priorSamples.forEach((sample, index) => {
    const ts = finiteNumber(sample?.timestamp);
    priorById.set(ts != null ? `t:${ts}` : `p:${index}`, { sample: clone(sample), order: index });
  });
  const mergedById = new Map(priorById);
  const conflictFields = {};
  const matchedPriorKeys = new Set();
  let incomingOnly = 0;
  let overlapping = 0;
  let addedChannels = 0;
  incomingSamples.forEach((sample, index) => {
    const ts = finiteNumber(sample?.timestamp);
    const key = ts != null ? `t:${ts}` : `i:${index}`;
    if (!mergedById.has(key)) {
      mergedById.set(key, { sample: clone(sample), order: priorSamples.length + index });
      incomingOnly += 1;
      return;
    }
    overlapping += 1;
    if (priorById.has(key)) matchedPriorKeys.add(key);
    const slot = mergedById.get(key);
    const mergedSample = slot.sample;
    for (const [field, incomingValue] of Object.entries(sample || {})) {
      if (field === 'timestamp') continue;
      if (field === 'developer' && isObj(incomingValue)) {
        const existingDev = isObj(mergedSample.developer) ? { ...mergedSample.developer } : {};
        let changed = false;
        for (const [devKey, devValue] of Object.entries(incomingValue)) {
          if (missing(devValue)) continue;
          if (existingDev[devKey] == null) {
            existingDev[devKey] = clone(devValue);
            changed = true;
            addedChannels += 1;
            conflictFields.developer = conflictFields.developer || 0;
          } else if (!sameData(existingDev[devKey], devValue)) {
            const fieldKey = `developer.${devKey}`;
            conflictFields[fieldKey] = (conflictFields[fieldKey] || 0) + 1;
          }
        }
        if (changed) mergedSample.developer = existingDev;
        continue;
      }
      if (missing(incomingValue)) continue;
      if (mergedSample[field] == null) {
        mergedSample[field] = clone(incomingValue);
        addedChannels += 1;
        continue;
      }
      if (!sampleClose(field, mergedSample[field], incomingValue)) {
        const label = SAMPLE_FIELD_LABELS[field] || field;
        conflictFields[label] = (conflictFields[label] || 0) + 1;
      }
    }
  });
  const samples = [...mergedById.values()]
    .sort((a, b) => {
      const ta = finiteNumber(a.sample?.timestamp);
      const tb = finiteNumber(b.sample?.timestamp);
      if (ta != null && tb != null && ta !== tb) return ta - tb;
      return a.order - b.order;
    })
    .map((entry) => entry.sample);
  const stream = clone(prior) || {};
  stream.id = recordingId || stream.id;
  stream.recordingId = stream.id;
  stream.version = stream.version || 1;
  stream.samples = samples;
  const reportArrays = {};
  for (const name of ARRAY_KEYS) {
    const mergedArray = mergeKeyedArray(prior?.[name], incoming?.[name], arrayKeyFn(name), name, reportArrays);
    if (mergedArray !== undefined) stream[name] = mergedArray;
    else stream[name] = Array.isArray(prior?.[name]) ? clone(prior[name]) : (Array.isArray(incoming?.[name]) ? clone(incoming[name]) : []);
  }
  if (isObj(existingHrZones(prior)) || isObj(existingHrZones(incoming))) {
    const pz = existingHrZones(prior);
    const iz = existingHrZones(incoming);
    stream.hrZones = pz || iz || null;
  } else if ('hrZones' in (prior || {}) || 'hrZones' in (incoming || {})) {
    stream.hrZones = prior?.hrZones ?? incoming?.hrZones ?? null;
  }
  const gpsSamples = samples.filter((sample) => sample?.lat != null && sample?.lng != null);
  if (gpsSamples.length) stream.routeCoordinates = gpsSamples.map((sample) => [sample.lat, sample.lng]);
  else if (Array.isArray(prior?.routeCoordinates) && prior.routeCoordinates.length) stream.routeCoordinates = clone(prior.routeCoordinates);
  else if (Array.isArray(incoming?.routeCoordinates)) stream.routeCoordinates = clone(incoming.routeCoordinates);
  else stream.routeCoordinates = [];
  const priorMeta = isObj(prior?.meta) ? prior.meta : {};
  const incomingMeta = isObj(incoming?.meta) ? incoming.meta : {};
  stream.meta = {
    ...incomingMeta,
    ...priorMeta,
    startTs: priorMeta.startTs ?? incomingMeta.startTs ?? null,
    endTs: priorMeta.endTs ?? incomingMeta.endTs ?? null,
    localDate: priorMeta.localDate ?? incomingMeta.localDate ?? null,
    sampleCount: samples.length,
  };
  const mergedChannels = streamChannels(stream);
  const overlap = matchedPriorKeys.size;
  const conflictList = Object.entries(conflictFields)
    .filter(([, count]) => count > 0)
    .map(([field, count]) => ({ scope: 'samples', field, count, kept: 'existing' }));
  for (const [name, entry] of Object.entries(reportArrays)) {
    if (entry.conflicts > 0) conflictList.push({ scope: 'array', field: name, count: entry.conflicts, kept: 'existing' });
  }
  const conflictCount = conflictList.reduce((sum, entry) => sum + entry.count, 0);
  const arraysAdded = Object.values(reportArrays).reduce((sum, entry) => sum + (entry.added || 0), 0);
  const arraysPreserved = Object.entries(reportArrays).some(([, entry]) => entry.prior > 0 && (entry.conflicts > 0 || entry.added === 0));
  const addedChannelNames = mergedChannels.filter((channel) => !priorChannels.includes(channel));
  return {
    stream,
    report: {
      mode: 'merge',
      destructive: false,
      recordingId: stream.id,
      samples: {
        prior: priorSamples.length,
        incoming: incomingSamples.length,
        merged: samples.length,
        addedFromIncoming: incomingOnly,
        keptFromExisting: overlapping,
        priorOnly: Math.max(0, priorSamples.length - overlap),
        overlapping: overlap,
        conflictFields,
        conflicts: Object.values(conflictFields).reduce((sum, count) => sum + count, 0),
      },
      channels: {
        prior: priorChannels,
        incoming: incomingChannels,
        merged: mergedChannels,
        added: addedChannelNames,
        preserved: priorChannels.filter((channel) => !incomingChannels.includes(channel) && mergedChannels.includes(channel)),
        removed: [],
      },
      arrays: reportArrays,
      conflicts: conflictList,
      conflictCount,
      enriched: incomingOnly > 0 || addedChannels > 0 || addedChannelNames.length > 0 || arraysAdded > 0,
      keptExisting: overlapping > 0 || conflictCount > 0 || arraysPreserved || priorSamples.length > 0,
    },
  };
}

function existingHrZones(value) {
  return isObj(value) && Array.isArray(value.zones) && value.zones.length ? value : null;
}

/** Recompute the compact streamSummary from an actual reconciled stream. */
export function summarizeActivityStream(stream, baseSummary = {}) {
  const samples = Array.isArray(stream?.samples) ? stream.samples : [];
  const base = isObj(baseSummary) ? baseSummary : {};
  const fields = [];
  const addField = (field) => { if (typeof field === 'string' && field && !fields.includes(field)) fields.push(field); };
  for (const sample of samples) {
    for (const key of Object.keys(sample || {})) {
      if (key === 'timestamp' || key === 'elapsedSec' || key === 'timerSec' || key === 'developer') continue;
      addField(key);
    }
  }
  const has = (predicate) => samples.some(predicate);
  const hrSampleCount = samples.filter((sample) => sample?.hr != null && Number.isFinite(Number(sample.hr))).length;
  let gaps = 0;
  for (let i = 1; i < samples.length; i += 1) {
    const a = finiteNumber(samples[i - 1]?.timestamp);
    const b = finiteNumber(samples[i]?.timestamp);
    if (a != null && b != null && (b - a) / 1000 > 60) gaps += 1;
  }
  const firstTimestamp = finiteNumber(samples[0]?.timestamp) ?? base.firstTimestamp ?? null;
  const lastTimestamp = finiteNumber(samples[samples.length - 1]?.timestamp) ?? base.lastTimestamp ?? null;
  return {
    ...base,
    sampleCount: samples.length,
    firstTimestamp,
    lastTimestamp,
    fields,
    hasGps: (Array.isArray(stream?.routeCoordinates) && stream.routeCoordinates.length > 0) || has((sample) => sample?.lat != null && sample?.lng != null),
    hasHr: hrSampleCount > 0,
    hasPower: has((sample) => sample?.powerW != null && Number.isFinite(Number(sample.powerW))),
    hasCadence: has((sample) => sample?.cadence != null && Number.isFinite(Number(sample.cadence))),
    hasElevation: has((sample) => sample?.altitudeM != null && Number.isFinite(Number(sample.altitudeM))),
    hasTemperature: has((sample) => sample?.temperatureC != null && Number.isFinite(Number(sample.temperatureC))),
    hrSampleCount,
    gapCount: gaps,
    smartRecordingSuspected: base.smartRecordingSuspected === true,
    developerFieldCount: Math.max(Number(base.developerFieldCount) || 0, Array.isArray(stream?.developerFields) ? stream.developerFields.length : 0),
    duplicateTimestampsMerged: Number(base.duplicateTimestampsMerged) || 0,
    droppedSamples: Number(base.droppedSamples) || 0,
    sampleLimitReached: base.sampleLimitReached === true,
  };
}

/** Route metadata derived from the actual reconciled stream samples. */
export function routeMetadataFromStream(stream) {
  const coords = Array.isArray(stream?.routeCoordinates) ? stream.routeCoordinates : [];
  if (!coords.length) return { routePointCount: 0, routeBounds: null };
  const valid = coords.filter((point) => Array.isArray(point) && Number.isFinite(Number(point[0])) && Number.isFinite(Number(point[1])));
  if (!valid.length) return { routePointCount: 0, routeBounds: null };
  let minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity;
  for (const [lat, lng] of valid) {
    if (lat < minLat) minLat = lat; if (lat > maxLat) maxLat = lat;
    if (lng < minLng) minLng = lng; if (lng > maxLng) maxLng = lng;
  }
  return { routePointCount: valid.length, routeBounds: { minLat, maxLat, minLng, maxLng } };
}
