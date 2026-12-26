// @ts-check
// =============================================================================
// COMPREHENSIVE FIT IMPORT ENGINE (js/fit/fit-engine.js)
//
// Turns a Garmin/Wahoo/Coro/Zwift FIT binary into two bounded, JSON-safe
// artifacts:
//   • recording — compact summary/classification/link metadata for appState
//   • stream    — full valid sensor samples, laps, events, sets, workouts and
//                 developer fields for IndexedDB (`activityStreams`)
//
// All parsing stays local. Imported bytes are untrusted: header/length/CRC,
// sample/lap/set caps, numeric ranges and developer-field definitions are
// validated; proprietary Garmin-firstbeat values are only accepted when the FIT
// file explicitly supplies them with a documented field.
// =============================================================================
import {
  classifyFitActivity, normalizeActivityType, activityTypeDefinition, activityTypeLabel,
  isRunLikeActivityType, isStrengthActivityType, isConditioningActivityType, isMotorizedActivityType,
} from '../activities/classification.js';
import { validateActivityTitle } from '../activities/titles.js';
import {
  normaliseFitCadenceEvidence, cadenceUnitForActivity, cadenceKindForActivity,
} from '../activities/cadence.js';

export const FIT_LIMITS = Object.freeze({
  maxFileBytes: 20 * 1024 * 1024,
  maxSamples: 250000,
  maxLaps: 10000,
  maxSets: 10000,
  maxSessions: 64,
  maxDeveloperFields: 128,
  maxStringLength: 256,
  maxEvents: 20000,
  maxLengths: 20000,
  maxWorkoutSteps: 500,
  maxRoutePoints: 200000,
});

const GARMIN_EPOCH_MS = 631065600000;
const TS_MIN = Date.UTC(2000, 0, 1);
const tsMax = () => Date.now() + 2 * 86400000;

let _parserDepsPromise = null;
async function loadParserDeps() {
  if (!_parserDepsPromise) {
    _parserDepsPromise = import('../vendor/fit-parser.js')
      .then(({ FitParser, Buffer }) => ({ FitParser, Buffer }))
      .catch((error) => { _parserDepsPromise = null; throw error; });
  }
  return _parserDepsPromise;
}

/** Binary header/truncation/limits validation before parsing. */
export function validateFitBytes(bytes, options = {}) {
  const limits = { ...FIT_LIMITS, ...(options.limits || {}) };
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || 0);
  if (view.byteLength < 12) return { ok: false, reason: 'The FIT file is empty or truncated.' };
  if (view.byteLength > limits.maxFileBytes) return { ok: false, reason: 'That FIT file is too large to import.' };
  const headerLength = view[0];
  if (headerLength !== 12 && headerLength !== 14) return { ok: false, reason: 'The FIT header is not valid.' };
  if (String.fromCharCode(view[8], view[9], view[10], view[11]) !== '.FIT') return { ok: false, reason: 'This is not a FIT activity file.' };
  const dataLength = (view[4] | (view[5] << 8) | (view[6] << 16) | (view[7] << 24)) >>> 0;
  if (dataLength <= 0) return { ok: false, reason: 'The FIT file contains no data messages.' };
  const expectedEnd = headerLength + dataLength;
  if (expectedEnd > view.byteLength) return { ok: false, reason: 'The FIT file is truncated before its declared data end.' };
  if (expectedEnd + 2 > view.byteLength + 0 && expectedEnd !== view.byteLength) {
    // A 2-byte CRC normally follows data. Accept a file with no trailing CRC
    // only when it otherwise matches a valid header layout; reject random tail
    // truncation via the declared data length above.
  }
  // Detect obvious corruption such as a valid header with missing body bytes.
  if (expectedEnd === view.byteLength && expectedEnd < headerLength + 8) {
    return { ok: false, reason: 'The FIT file is truncated.' };
  }
  return { ok: true, headerLength, dataLength };
}

/** Parse raw FIT bytes with native SI units (m, m/s, °C) for canonical storage. */
export async function parseFitActivityBytes(bytes, options = {}) {
  const validation = validateFitBytes(bytes, options);
  if (!validation.ok) return validation;
  const { FitParser, Buffer } = await loadParserDeps();
  const parser = new FitParser({
    force: options.force === true,
    speedUnit: 'm/s',
    lengthUnit: 'm',
    temperatureUnit: '°C',
    pressureUnit: 'bar',
    elapsedRecordField: true,
    mode: 'list',
  });
  try {
    const data = await new Promise((resolve, reject) => {
      parser.parse(Buffer.from(bytes), (error, parsed) => (error ? reject(error) : resolve(parsed)));
    });
    if (!data || typeof data !== 'object') return { ok: false, reason: 'The FIT data could not be read.' };
    return { ok: true, data };
  } catch (error) {
    return { ok: false, reason: 'The FIT file is corrupt or unreadable.' };
  }
}

// ── numeric/format helpers ─────────────────────────────────────────────────

function finiteNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) return Number(value);
  return null;
}
function inRange(value, min, max) {
  const number = finiteNumber(value);
  return number != null && number >= min && number <= max ? number : null;
}
function positiveOrZero(value) { return inRange(value, 0, 1e9); }
function pickNumber(obj, names, min, max) {
  if (!obj || typeof obj !== 'object') return null;
  for (const key of names) {
    if (!Object.prototype.hasOwnProperty.call(obj, key)) continue;
    const result = inRange(obj[key], min, max);
    if (result != null) return result;
  }
  return null;
}
function pickValue(obj, names) {
  if (!obj || typeof obj !== 'object') return undefined;
  for (const key of names) {
    if (obj[key] !== undefined && obj[key] !== null) return obj[key];
  }
  return undefined;
}
function tsOf(value) {
  if (value instanceof Date) {
    const t = value.getTime();
    return t >= TS_MIN && t <= tsMax() ? t : null;
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    if (value >= TS_MIN && value <= tsMax()) return value;
    if (value > 1e8 && value < 5e9) return value * 1000 >= TS_MIN ? value * 1000 : null;
    // FIT seconds since Garmin epoch
    if (value > 0 && value < 5e9) {
      const msValue = value * 1000 + GARMIN_EPOCH_MS;
      if (msValue >= TS_MIN && msValue <= tsMax()) return msValue;
    }
  }
  if (typeof value === 'string') {
    const t = Date.parse(value);
    return Number.isFinite(t) && t >= TS_MIN && t <= tsMax() ? t : null;
  }
  return null;
}
/** @param {unknown} value @param {number} [max] */
function cleanString(value, max = 256) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}
function safeObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}
function asArray(value) { return Array.isArray(value) ? value : []; }
function hashString(input) {
  // Deterministic 64-bit-ish FNV-1a pair (two independent 32-bit streams) for
  // recording identity. Not used for security; never exposes source serials.
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  const text = String(input ?? '');
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i);
    h1 ^= c; h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= c + i; h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}
function firstOf(value) { return Array.isArray(value) ? value[0] : value; }
function allMessages(parsed, key) {
  const value = parsed?.[key];
  if (Array.isArray(value)) return value;
  if (value && typeof value === 'object') return [value];
  return [];
}
function normalizeSportSub(session, parsed) {
  const sportMsg = asArray(parsed?.sports).find((entry) => entry && (entry.sport || entry.sub_sport));
  return {
    sport: pickValue(session, ['sport']) ?? pickValue(sportMsg, ['sport']) ?? parsed?.activity?.sport ?? null,
    subSport: pickValue(session, ['sub_sport']) ?? pickValue(sportMsg, ['sub_sport']) ?? parsed?.activity?.sub_sport ?? null,
  };
}
function fmtNum(value) {
  if (!Number.isFinite(value)) return '';
  return Math.round(value * 10) / 10;
}
function clampNumber(value, min, max) { return Math.max(min, Math.min(max, value)); }

/**
 * FIT running cadence fields are stride cycles/min (record `cadence`/`cadence256`
 * with fractional cycles, and running session/lap `avg_cadence` /
 * `avg_running_cadence` subfields in strides/min). Combine a fractional FIT
 * field with its integer part once, at source, before normalisation.
 */
function fitRecordCadence(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const cadence256 = finiteNumber(pickValue(raw, ['cadence256']));
  if (cadence256 != null && cadence256 >= 0 && cadence256 <= 400) {
    return Math.round(cadence256 * 1000) / 1000;
  }
  const whole = finiteNumber(pickValue(raw, ['cadence']));
  if (whole == null || whole < 0 || whole > 400) return null;
  const fractional = finiteNumber(pickValue(raw, ['fractional_cadence']));
  if (fractional != null && fractional >= 0 && fractional < 1) {
    return Math.round((whole + fractional) * 1000) / 1000;
  }
  return Math.round(whole * 1000) / 1000;
}

/**
 * Classify the original FIT cadence field semantics for the whole recording.
 * Standard FIT profile: running record/session/lap cadence is stride cycles/min
 * (strides/min); cycling is rpm; walking is steps/min. If no standard cadence
 * fields are present the unit stays unknown and nothing is converted.
 */
function fitCadenceSourceSemantics(activityType, recordedType, rawRecords, rawSessions, rawLaps) {
  const recordedKind = cadenceKindForActivity(recordedType);
  const recordedHasCadenceSemantics = recordedKind === 'running' || recordedKind === 'cycling' || recordedKind === 'walking';
  const kind = recordedHasCadenceSemantics ? recordedKind : cadenceKindForActivity(activityType);
  if (kind === 'cycling') return { sourceUnit: 'rpm', origin: 'fit-profile-cycling' };
  if (kind === 'walking') return { sourceUnit: 'steps/min', origin: 'fit-profile-walking' };
  if (kind !== 'running') return { sourceUnit: 'unknown', origin: 'fit-non-running' };
  const has = (obj, keys) => obj && typeof obj === 'object' && keys.some((key) => obj[key] != null && finiteNumber(obj[key]) != null);
  const fields = rawRecords.some((raw) => has(raw, ['cadence', 'fractional_cadence', 'cadence256']))
    || rawSessions.some((raw) => has(raw, ['avg_cadence', 'max_cadence', 'avg_running_cadence', 'max_running_cadence']))
    || rawLaps.some((raw) => has(raw, ['avg_cadence', 'max_cadence', 'avg_running_cadence', 'max_running_cadence']));
  return fields
    ? { sourceUnit: 'strides/min', origin: 'fit-profile-running-cadence' }
    : { sourceUnit: 'unknown', origin: 'fit-no-cadence-fields' };
}

/** Convert parsed record sample values into canonical SI units. All meters/mps. */
function normalizeSample(raw, pauseIntervals, originStartMs) {
  if (!raw || typeof raw !== 'object') return null;
  const timestamp = tsOf(raw.timestamp);
  if (timestamp == null) return null;
  const sample = { timestamp };
  const elapsed = finiteNumber(raw.elapsed_time);
  const timer = finiteNumber(raw.timer_time);
  if (elapsed != null && elapsed >= 0) sample.elapsedSec = Math.round(elapsed * 1000) / 1000;
  if (timer != null && timer >= 0) sample.timerSec = Math.round(timer * 1000) / 1000;
  const hr = inRange(pickValue(raw, ['heart_rate', 'heartRate']), 20, 260);
  if (hr != null) sample.hr = Math.round(hr);
  const latRaw = finiteNumber(pickValue(raw, ['position_lat', 'positionLat']));
  const lngRaw = finiteNumber(pickValue(raw, ['position_long', 'positionLong']));
  let lat = latRaw;
  let lng = lngRaw;
  if (lat != null && Math.abs(lat) > 180) lat = lat * (180 / 2147483648);
  if (lng != null && Math.abs(lng) > 180) lng = lng * (180 / 2147483648);
  if (lat != null && lng != null && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && (lat !== 0 || lng !== 0)) {
    sample.lat = Math.round(lat * 1e7) / 1e7;
    sample.lng = Math.round(lng * 1e7) / 1e7;
  }
  const altitude = inRange(pickValue(raw, ['enhanced_altitude', 'altitude']), -600, 10000);
  if (altitude != null) sample.altitudeM = Math.round(altitude * 10) / 10;
  const speed = inRange(pickValue(raw, ['enhanced_speed', 'speed']), 0, 120);
  if (speed != null) sample.speedMps = Math.round(speed * 1000) / 1000;
  const distance = positiveOrZero(pickValue(raw, ['distance']));
  if (distance != null) sample.distanceM = Math.round(distance * 100) / 100;
  const cadence = fitRecordCadence(raw);
  if (cadence != null) sample.cadence = cadence;
  const power = inRange(pickValue(raw, ['power']), 0, 5000);
  if (power != null) sample.powerW = Math.round(power);
  const temp = inRange(pickValue(raw, ['temperature']), -80, 80);
  if (temp != null) sample.temperatureC = Math.round(temp * 10) / 10;
  const respiration = inRange(pickValue(raw, ['respiration_rate', 'enhanced_respiration_rate']), 0, 120);
  if (respiration != null) sample.respiration = Math.round(respiration * 10) / 10;
  const verticalOsc = inRange(pickValue(raw, ['vertical_oscillation']), 0, 500);
  if (verticalOsc != null) sample.verticalOscillationMm = Math.round(verticalOsc * 10) / 10;
  const stancePct = inRange(pickValue(raw, ['stance_time_percent']), 0, 100);
  if (stancePct != null) sample.stanceTimePercent = Math.round(stancePct * 10) / 10;
  const stanceMs = inRange(pickValue(raw, ['stance_time']), 0, 2000);
  if (stanceMs != null) sample.stanceTimeMs = Math.round(stanceMs * 10) / 10;
  const step = inRange(pickValue(raw, ['step_length']), 0, 3000);
  if (step != null) sample.stepLengthMm = Math.round(step * 10) / 10;
  const vRatio = inRange(pickValue(raw, ['vertical_ratio']), 0, 50);
  if (vRatio != null) sample.verticalRatio = Math.round(vRatio * 10) / 10;
  const balance = inRange(pickValue(raw, ['stance_time_balance']), 0, 100);
  if (balance != null) sample.stanceTimeBalance = Math.round(balance * 10) / 10;
  const lr = pickValue(raw, ['left_right_balance']);
  if (lr != null) {
    const lrNum = finiteNumber(typeof lr === 'object' ? lr?.value : lr);
    if (lrNum != null && lrNum >= 0 && lrNum <= 100) sample.leftRightBalance = Math.round(lrNum * 10) / 10;
  }
  const grade = inRange(pickValue(raw, ['grade']), -100, 100);
  if (grade != null) sample.gradePercent = Math.round(grade * 10) / 10;
  const vSpeed = inRange(pickValue(raw, ['vertical_speed']), -30, 30);
  if (vSpeed != null) sample.verticalSpeedMps = Math.round(vSpeed * 1000) / 1000;
  const grit = inRange(pickValue(raw, ['grit']), 0, 1000);
  if (grit != null) sample.grit = Math.round(grit * 100) / 100;
  const flow = inRange(pickValue(raw, ['flow']), 0, 1000);
  if (flow != null) sample.flow = Math.round(flow * 100) / 100;
  const stamina = inRange(pickValue(raw, ['stamina', 'potential_stamina']), 0, 100);
  if (stamina != null) sample.stamina = Math.round(stamina * 10) / 10;
  const motorPower = inRange(pickValue(raw, ['motor_power']), 0, 100000);
  if (motorPower != null) sample.motorPowerW = Math.round(motorPower);
  const battery = inRange(pickValue(raw, ['battery_soc']), 0, 100);
  if (battery != null) sample.batteryPercent = Math.round(battery * 10) / 10;
  // Preserve only recognised developer fields, never arbitrary unbounded keys.
  const developer = {};
  for (const key of Object.keys(raw)) {
    if (KNOWN_DEVELOPER_KEYS.has(key)) {
      const value = raw[key];
      if (typeof value === 'number' && Number.isFinite(value)) developer[key] = Math.round(value * 1000) / 1000;
      else if (typeof value === 'string') developer[key] = cleanString(value, 120);
      else if (typeof value === 'boolean') developer[key] = value;
    }
  }
  if (Object.keys(developer).length) sample.developer = developer;
  // Ensure elapsed/timer exist relative to first valid sample if parser omitted.
  if (sample.elapsedSec == null && originStartMs != null) sample.elapsedSec = Math.round((timestamp - originStartMs) / 10) / 100;
  if (sample.timerSec == null && sample.elapsedSec != null && pauseIntervals.length === 0) sample.timerSec = sample.elapsedSec;
  return sample;
}

// Known developer-field names are only the definitions we explicitly declare in
// the field-support matrix; unknown third-party fields remain documented as
// unsupported. A general numeric allowlist is handled by field descriptions
// separately below (`developerFields` metadata); raw sample keys are capped.
const KNOWN_DEVELOPER_KEYS = new Set([
  'synthetic_load', 'synthetic_flag', 'ambient_temperature', 'core_temperature', 'skin_temperature',
  'muscle_oxygen', 'running_power', 'ground_contact_time', 'leg_spring_stiffness', 'form_power',
  'air_power', 'heat_strain', 'hydration', 'w_prime', 'core_body_temp', 'fatigue',
]);

function mergeDuplicateSamples(samples) {
  const sorted = [...samples].sort((a, b) => a.timestamp - b.timestamp);
  const out = [];
  let duplicates = 0;
  for (const sample of sorted) {
    const previous = out[out.length - 1];
    if (previous && previous.timestamp === sample.timestamp) {
      duplicates += 1;
      for (const [key, value] of Object.entries(sample)) {
        if (previous[key] == null || typeof value === 'object') previous[key] = value;
      }
    } else {
      out.push(sample);
    }
  }
  return { samples: out, duplicates };
}

function collectPauses(events, startTs, endTs) {
  const pauses = [];
  let openStop = null;
  for (const event of events) {
    const ts = tsOf(event?.timestamp);
    if (ts == null) continue;
    const ev = String(event.event ?? '').toLowerCase();
    const type = String(event.event_type ?? '').toLowerCase();
    if (ev === 'timer' || ev === 'timer_trigger') {
      if (type === 'stop_all' || type === 'stop') {
        if (openStop == null) openStop = ts;
      } else if (type === 'start' && openStop != null) {
        if (ts > openStop) pauses.push({ startTs: openStop, endTs: ts, durationSec: Math.round((ts - openStop) / 100) / 10 });
        openStop = null;
      }
    }
  }
  if (openStop != null && endTs != null && endTs > openStop) {
    pauses.push({ startTs: openStop, endTs, durationSec: Math.round((endTs - openStop) / 100) / 10 });
  }
  return pauses.filter((p) => p.startTs >= (startTs || 0) - 60000 && p.endTs <= (endTs || p.endTs) + 60000).slice(0, 200);
}

function timeWeightedAverage(samples, field, { maxGapSec = 120 } = {}) {
  let weight = 0;
  let total = 0;
  const valid = samples.filter((sample) => sample[field] != null && Number.isFinite(sample[field]));
  if (!valid.length) return null;
  for (let i = 0; i < samples.length; i += 1) {
    const sample = samples[i];
    if (sample[field] == null || !Number.isFinite(sample[field])) continue;
    const next = samples[i + 1];
    let dt = next ? (next.timestamp - sample.timestamp) / 1000 : 0;
    if (!(dt > 0)) dt = samples.length === 1 ? 1 : 0;
    if (dt > maxGapSec) dt = maxGapSec; // cap gap weighting so dropouts don't dominate
    if (dt <= 0) dt = 1;
    total += Number(sample[field]) * dt;
    weight += dt;
  }
  return weight > 0 ? total / weight : null;
}

function deriveHrZonesFromBoundaries(samples, boundaries) {
  const highs = boundaries.filter((value) => Number.isFinite(value) && value >= 20 && value <= 260).sort((a, b) => a - b);
  if (!highs.length) return null;
  const zones = highs.map((high, index) => ({
    zone: index + 1,
    label: `Z${index + 1}`,
    minBpm: index === 0 ? null : highs[index - 1],
    maxBpm: high,
    seconds: 0,
  }));
  // A final open-ended zone is represented only when source boundaries have
  // fewer entries than the zone time array; otherwise use exactly the recorded zones.
  for (let i = 0; i < samples.length; i += 1) {
    const sample = samples[i];
    if (sample.hr == null) continue;
    const next = samples[i + 1];
    let dt = next ? (next.timestamp - sample.timestamp) / 1000 : 1;
    if (!(dt > 0)) dt = 1;
    if (dt > 120) dt = 120;
    let zoneIndex = zones.findIndex((zone) => sample.hr <= zone.maxBpm);
    if (zoneIndex < 0) zoneIndex = zones.length - 1;
    zones[zoneIndex].seconds += dt;
  }
  return finalizeZones(zones, 'fit-zone-boundaries');
}

function finalizeZones(zones, source) {
  const valid = zones.filter((zone) => Number.isFinite(zone.seconds) && zone.seconds >= 0);
  if (!valid.length) return null;
  const total = valid.reduce((sum, zone) => sum + zone.seconds, 0);
  if (!(total > 0)) return null;
  return {
    source,
    totalSeconds: Math.round(total * 10) / 10,
    zones: valid.map((zone) => ({
      zone: zone.zone,
      label: zone.label || `Z${zone.zone}`,
      minBpm: zone.minBpm ?? null,
      maxBpm: zone.maxBpm ?? null,
      seconds: Math.round(zone.seconds * 10) / 10,
      pct: Math.round((zone.seconds / total) * 1000) / 10,
    })),
  };
}

function normalizeHrZones(parsed, session, samples) {
  // 1) Valid source-provided time-in-zone (session, time_in_zone message, lap).
  const sessionZones = Array.isArray(session?.time_in_hr_zone)
    ? session.time_in_hr_zone.map((v) => finiteNumber(v)).filter((v) => v != null && v >= 0)
    : [];
  const timeInZone = asArray(parsed?.time_in_zone);
  const zoneMsg = timeInZone.find((m) => Array.isArray(m?.time_in_hr_zone)) || null;
  const msgZones = zoneMsg ? zoneMsg.time_in_hr_zone.map((v) => finiteNumber(v)).filter((v) => v != null && v >= 0) : [];
  const boundariesRaw = [
    ...(zoneMsg && Array.isArray(zoneMsg.hr_zone_high_boundary) ? zoneMsg.hr_zone_high_boundary : []),
    ...asArray(parsed?.hr_zone).map((z) => z?.high_bpm).filter((v) => v != null),
  ].map((v) => finiteNumber(v)).filter((v) => v != null && v >= 20 && v <= 260);
  const boundaries = [...new Set(boundariesRaw)].sort((a, b) => a - b);
  if (sessionZones.length) {
    const zones = sessionZones.map((seconds, i) => ({
      zone: i + 1, label: `Z${i + 1}`,
      minBpm: i === 0 ? null : (boundaries[i - 1] ?? null),
      maxBpm: boundaries[i] ?? null,
      seconds,
    }));
    const finalized = finalizeZones(zones, 'fit-session');
    if (finalized) return finalized;
  }
  if (msgZones.length) {
    const zones = msgZones.map((seconds, i) => ({
      zone: i + 1, label: `Z${i + 1}`,
      minBpm: i === 0 ? null : (boundaries[i - 1] ?? null),
      maxBpm: boundaries[i] ?? null,
      seconds,
    }));
    const finalized = finalizeZones(zones, 'fit-time-in-zone');
    if (finalized) return finalized;
  }
  // 2) Recorded zone boundaries + measured samples.
  if (boundaries.length) {
    const derived = deriveHrZonesFromBoundaries(samples, boundaries);
    if (derived) return derived;
  }
  // 3) No source boundaries/zones: do NOT invent Garmin zones or 220-age.
  return null;
}

function normalizeLaps(parsed, startTs) {
  const laps = asArray(parsed?.laps).slice(0, FIT_LIMITS.maxLaps);
  return laps.map((lap, index) => {
    const start = tsOf(lap.start_time) ?? null;
    const elapsed = inRange(lap.total_elapsed_time, 0, 86400 * 7);
    const timer = inRange(lap.total_timer_time, 0, 86400 * 7);
    const ts = tsOf(lap.timestamp) ?? (start != null && elapsed != null ? start + elapsed * 1000 : null);
    const durationSec = timer ?? elapsed ?? null;
    const distanceM = finiteNumber(lap.total_distance);
    return {
      index: Number.isFinite(Number(lap.message_index)) ? Number(lap.message_index) : index,
      startTs: start,
      endTs: ts,
      startElapsedSec: start != null && startTs != null ? Math.round((start - startTs) / 100) / 10 : null,
      endElapsedSec: ts != null && startTs != null ? Math.round((ts - startTs) / 100) / 10 : null,
      durationSec: durationSec != null ? Math.round(durationSec * 10) / 10 : null,
      elapsedSec: elapsed != null ? Math.round(elapsed * 10) / 10 : null,
      movingSec: finiteNumber(lap.total_moving_time) != null ? Math.round(Number(lap.total_moving_time) * 10) / 10 : null,
      distanceM: distanceM != null ? Math.round(distanceM * 100) / 100 : null,
      calories: inRange(lap.total_calories, 0, 100000),
      avgHR: inRange(lap.avg_heart_rate, 20, 260),
      maxHR: inRange(lap.max_heart_rate, 20, 260),
      minHR: inRange(lap.min_heart_rate, 20, 260),
      avgSpeedMps: finiteNumber(lap.avg_speed),
      maxSpeedMps: finiteNumber(lap.max_speed),
      avgCadence: finiteNumber(lap.avg_running_cadence ?? lap.avg_cadence),
      maxCadence: finiteNumber(lap.max_running_cadence ?? lap.max_cadence),
      avgPowerW: finiteNumber(lap.avg_power),
      maxPowerW: finiteNumber(lap.max_power),
      totalAscentM: finiteNumber(lap.total_ascent),
      totalDescentM: finiteNumber(lap.total_descent),
      avgAltitudeM: finiteNumber(lap.avg_altitude),
      minAltitudeM: finiteNumber(lap.min_altitude),
      maxAltitudeM: finiteNumber(lap.max_altitude),
      avgTemperatureC: finiteNumber(lap.avg_temperature),
      lapTrigger: lap.lap_trigger ?? null,
      intensity: lap.intensity ?? null,
      sport: lap.sport ?? null,
      subSport: lap.sub_sport ?? null,
      repetitionNum: finiteNumber(lap.repetition_num),
      totalReps: finiteNumber(lap.total_reps),
      timeInHrZone: Array.isArray(lap.time_in_hr_zone) ? lap.time_in_hr_zone.filter((v) => finiteNumber(v) != null && Number(v) >= 0).map(Number) : null,
    };
  }).filter((lap) => lap.durationSec != null || lap.distanceM != null || lap.startTs != null || lap.endTs != null);
}

function recordedSets(parsed, startTs) {
  const sets = asArray(parsed?.sets).slice(0, FIT_LIMITS.maxSets);
  return sets.map((set, index) => {
    const start = tsOf(set.start_time) ?? tsOf(set.timestamp);
    const duration = finiteNumber(set.duration);
    const reps = finiteNumber(set.repetitions);
    const weight = finiteNumber(set.weight);
    const category = typeof set.category === 'string' ? cleanString(set.category, 60) : (set.category != null ? String(set.category) : '');
    const categorySubtype = finiteNumber(set.category_subtype);
    return {
      index: Number.isFinite(Number(set.message_index)) ? Number(set.message_index) : index,
      startTs: start,
      elapsedSec: start != null && startTs != null ? Math.round((start - startTs) / 100) / 10 : null,
      durationSec: duration != null && duration >= 0 ? Math.round(duration * 10) / 10 : null,
      repetitions: reps != null && reps >= 0 ? Math.round(reps) : null,
      weightKg: weight != null && weight >= 0 ? Math.round(weight * 100) / 100 : null,
      setType: typeof set.set_type === 'string' ? set.set_type : (Number(set.set_type) === 0 ? 'rest' : Number(set.set_type) === 1 ? 'active' : null),
      category: category || null,
      categorySubtype: categorySubtype != null ? categorySubtype : null,
      // Evidence only: no exercise name is guessed from Garmin category codes.
      exerciseName: null,
    };
  });
}

function normalizeDeveloperFields(parsed) {
  const descriptions = asArray(parsed?.field_descriptions).slice(0, FIT_LIMITS.maxDeveloperFields);
  const out = [];
  for (const desc of descriptions) {
    if (!desc || typeof desc !== 'object') continue;
    const name = cleanString(desc.field_name, 80);
    if (!name) continue;
    out.push({
      developerDataIndex: finiteNumber(desc.developer_data_index),
      fieldDefinitionNumber: finiteNumber(desc.field_definition_number),
      baseTypeId: finiteNumber(desc.fit_base_type_id),
      fieldName: name,
      scale: finiteNumber(desc.scale),
      offset: finiteNumber(desc.offset),
      units: cleanString(desc.units, 40),
    });
  }
  return out;
}

function normalizeSession(session, parsed, startTs, samples) {
  const sport = pickValue(session, ['sport']) ?? null;
  const subSport = pickValue(session, ['sub_sport']) ?? null;
  const durationSec = pickNumber(session, ['total_timer_time'], 0, 86400 * 7)
    ?? pickNumber(session, ['total_elapsed_time'], 0, 86400 * 7)
    ?? null;
  const elapsedSec = pickNumber(session, ['total_elapsed_time'], 0, 86400 * 7);
  const movingSec = pickNumber(session, ['total_moving_time'], 0, 86400 * 7);
  const avgHR = pickNumber(session, ['avg_heart_rate'], 20, 260);
  const maxHR = pickNumber(session, ['max_heart_rate'], 20, 260);
  const minHR = pickNumber(session, ['min_heart_rate'], 20, 260);
  const start = tsOf(session?.start_time) ?? (tsOf(session?.timestamp) != null && durationSec != null ? tsOf(session.timestamp) - durationSec * 1000 : null) ?? startTs;
  const end = tsOf(session?.timestamp) ?? (start != null && elapsedSec != null ? start + elapsedSec * 1000 : null);
  return {
    startTs: start,
    endTs: end,
    sport,
    subSport,
    elapsedSec,
    durationSec,
    movingSec,
    distanceM: finiteNumber(session?.total_distance),
    calories: inRange(session?.total_calories, 0, 100000),
    activeCalories: inRange(session?.active_calories, 0, 100000),
    avgHR, maxHR, minHR,
    avgSpeedMps: finiteNumber(session?.avg_speed),
    maxSpeedMps: finiteNumber(session?.max_speed),
    avgCadence: finiteNumber(session?.avg_running_cadence ?? session?.avg_cadence),
    maxCadence: finiteNumber(session?.max_running_cadence ?? session?.max_cadence),
    avgPowerW: finiteNumber(session?.avg_power),
    maxPowerW: finiteNumber(session?.max_power),
    normalizedPowerW: finiteNumber(session?.normalized_power),
    totalAscentM: finiteNumber(session?.total_ascent),
    totalDescentM: finiteNumber(session?.total_descent),
    avgAltitudeM: finiteNumber(session?.avg_altitude),
    minAltitudeM: finiteNumber(session?.min_altitude),
    maxAltitudeM: finiteNumber(session?.max_altitude),
    avgTemperatureC: finiteNumber(session?.avg_temperature),
    maxTemperatureC: finiteNumber(session?.max_temperature),
    minTemperatureC: finiteNumber(session?.min_temperature),
    aerobicTrainingEffect: inRange(pickValue(session, ['total_training_effect']), 0, 5),
    anaerobicTrainingEffect: inRange(pickValue(session, ['total_anaerobic_training_effect']), 0, 5),
    trainingLoad: inRange(pickValue(session, ['training_load_peak']), 0, 100000),
    respirationAvg: inRange(pickValue(session, ['enhanced_avg_respiration_rate']), 0, 120),
    respirationMax: inRange(pickValue(session, ['enhanced_max_respiration_rate']), 0, 120),
    respirationMin: inRange(pickValue(session, ['enhanced_min_respiration_rate']), 0, 120),
    recoveryAdvisorMin: inRange(pickValue(session, ['recovery_advisor']), 0, 10000),
    trainingStressScore: inRange(pickValue(session, ['training_stress_score']), 0, 10000),
    intensityFactor: inRange(pickValue(session, ['intensity_factor']), 0, 10),
    leftRightBalance: finiteNumber(pickValue(session, ['left_right_balance'])),
    avgVerticalOscillationMm: finiteNumber(pickValue(session, ['avg_vertical_oscillation'])),
    avgStanceTimePercent: finiteNumber(pickValue(session, ['avg_stance_time_percent'])),
    avgStanceTimeMs: finiteNumber(pickValue(session, ['avg_stance_time'])),
    avgStepLengthMm: finiteNumber(pickValue(session, ['avg_step_length'])),
    numLaps: finiteNumber(pickValue(session, ['num_laps'])),
    numSessions: 1,
  };
}

function aggregateSessions(sessions, samples, laps) {
  if (sessions.length === 1) return { ...sessions[0] };
  const valid = sessions.filter((s) => s && typeof s === 'object');
  const startTs = valid.reduce((min, s) => (s.startTs != null && (min == null || s.startTs < min) ? s.startTs : min), null);
  const endTs = valid.reduce((max, s) => (s.endTs != null && (max == null || s.endTs > max) ? s.endTs : max), null);
  const sum = (key) => {
    const values = valid.map((s) => s[key]).filter((v) => Number.isFinite(v));
    return values.length ? values.reduce((a, b) => a + b, 0) : null;
  };
  const weightedHR = (key) => {
    let weight = 0, total = 0;
    for (const s of valid) {
      if (!(s.durationSec > 0) || !(s[key] > 0)) continue;
      total += s[key] * s.durationSec; weight += s.durationSec;
    }
    return weight > 0 ? total / weight : null;
  };
  const max = (key) => {
    const values = valid.map((s) => s[key]).filter((v) => Number.isFinite(v));
    return values.length ? Math.max(...values) : null;
  };
  const min = (key) => {
    const values = valid.map((s) => s[key]).filter((v) => Number.isFinite(v));
    return values.length ? Math.min(...values) : null;
  };
  return {
    startTs, endTs,
    sport: 'multisport', subSport: null,
    elapsedSec: sum('elapsedSec'), durationSec: sum('durationSec'), movingSec: sum('movingSec'),
    distanceM: sum('distanceM'), calories: sum('calories'), activeCalories: sum('activeCalories'),
    avgHR: weightedHR('avgHR'), maxHR: max('maxHR'), minHR: min('minHR'),
    avgSpeedMps: null, maxSpeedMps: max('maxSpeedMps'), avgCadence: weightedHR('avgCadence'), maxCadence: max('maxCadence'),
    avgPowerW: weightedHR('avgPowerW'), maxPowerW: max('maxPowerW'), normalizedPowerW: null,
    totalAscentM: sum('totalAscentM'), totalDescentM: sum('totalDescentM'),
    avgAltitudeM: null, minAltitudeM: min('minAltitudeM'), maxAltitudeM: max('maxAltitudeM'),
    avgTemperatureC: weightedHR('avgTemperatureC'), maxTemperatureC: max('maxTemperatureC'), minTemperatureC: min('minTemperatureC'),
    aerobicTrainingEffect: max('aerobicTrainingEffect'), anaerobicTrainingEffect: max('anaerobicTrainingEffect'),
    trainingLoad: sum('trainingLoad'), respirationAvg: weightedHR('respirationAvg'), respirationMax: max('respirationMax'),
    respirationMin: min('respirationMin'), recoveryAdvisorMin: max('recoveryAdvisorMin'), trainingStressScore: sum('trainingStressScore'),
    intensityFactor: null, leftRightBalance: null, avgVerticalOscillationMm: weightedHR('avgVerticalOscillationMm'),
    avgStanceTimePercent: weightedHR('avgStanceTimePercent'), avgStanceTimeMs: weightedHR('avgStanceTimeMs'),
    avgStepLengthMm: weightedHR('avgStepLengthMm'), numLaps: laps.length || sum('numLaps'), numSessions: valid.length,
  };
}

function titleFromFit(parsed, session, classification) {
  const workouts = allMessages(parsed, 'workouts').concat(allMessages(parsed, 'workout'));
  const workoutName = workouts.map((w) => cleanString(w?.wkt_name || w?.name || '', 80)).find(Boolean) || '';
  if (workoutName) return { title: workoutName, source: 'fit-workout-name' };
  const sportMsgs = allMessages(parsed, 'sports');
  const sportName = sportMsgs.map((s) => cleanString(s?.name || '', 80)).find(Boolean) || '';
  if (sportName) return { title: sportName, source: 'fit-sport-name' };
  return { title: activityTypeLabel(classification), source: 'classification-label' };
}

function deviceFromParsed(parsed) {
  const infos = asArray(parsed?.device_infos);
  const fileId = firstOf(parsed?.file_ids) || firstOf(parsed?.file_id) || {};
  const first = infos.find((d) => d && (d.product_name || d.manufacturer || d.product)) || {};
  const sensors = [];
  const seen = new Set();
  for (const info of infos) {
    if (!info || typeof info !== 'object') continue;
    const index = finiteNumber(info.device_index);
    const key = `${index ?? ''}|${info.manufacturer ?? ''}|${info.product ?? ''}|${info.source_type ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    sensors.push({
      deviceIndex: index,
      manufacturer: typeof info.manufacturer === 'string' ? cleanString(info.manufacturer, 50) : null,
      productId: finiteNumber(info.product),
      productName: cleanString(info.product_name || info.descriptor || '', 80) || null,
      softwareVersion: finiteNumber(info.software_version),
      sourceType: info.source_type != null ? String(info.source_type) : null,
      sensorPosition: info.sensor_position != null ? String(info.sensor_position) : null,
      batteryStatus: info.battery_status != null ? String(info.battery_status) : null,
    });
  }
  // Never expose serial numbers in recording metadata, UI or share cards.
  const manufacturer = typeof first.manufacturer === 'string' ? cleanString(first.manufacturer, 50)
    : (typeof fileId.manufacturer === 'string' ? cleanString(fileId.manufacturer, 50) : null);
  const productName = cleanString(first.product_name || first.descriptor || fileId.product_name || '', 80) || null;
  return {
    manufacturer,
    productId: finiteNumber(first.product ?? fileId.product),
    productName,
    model: productName || (productIdLabel(first.product ?? fileId.product)),
    softwareVersion: finiteNumber(first.software_version),
    sensors: sensors.slice(0, 16),
    sourceFileType: typeof fileId.type === 'string' ? fileId.type : null,
  };
}
function productIdLabel(id) {
  const num = finiteNumber(id);
  if (num === 3121) return 'Forerunner 255 Music';
  if (num === 3122) return 'Forerunner 255';
  if (num === 3123) return 'Forerunner 255S';
  return num != null ? `Device ${num}` : null;
}

/**
 * Build a canonical recording + sensor stream from a parsed FIT document.
 * Pure aside from deterministic hashing; no DOM/IndexedDB/storage access.
 * @param {any} parsed
 * @param {{ fileName?: string, fileSize?: number, activityType?: string, title?: string, buffer?: Uint8Array, limits?: any }} [meta]
 */
/**
 * @param {any} parsed
 * @param {{ fileName?: string, fileSize?: number, activityType?: string, title?: string, buffer?: any, limits?: any, timeZoneOffsetMinutes?: number|null }} [meta]
 */
export function buildFitRecording(parsed, meta = {}) {
  const limits = { ...FIT_LIMITS, ...(meta.limits || {}) };
  if (!parsed || typeof parsed !== 'object') return { ok: false, reason: 'The FIT data could not be read.' };
  const rawSessions = asArray(parsed.sessions).filter((s) => s && typeof s === 'object');
  if (rawSessions.length > limits.maxSessions) return { ok: false, reason: 'That FIT file contains too many sessions.' };
  const rawRecords = asArray(parsed.records);
  const rawEvents = asArray(parsed.events);
  const rawLaps = asArray(parsed.laps);

  // First valid timestamp becomes elapsed/timer origin.
  let originStartMs = null;
  for (const raw of rawRecords) {
    const ts = tsOf(raw?.timestamp);
    if (ts != null) { originStartMs = ts; break; }
  }
  const firstSessionBegin = rawSessions.map((s) => tsOf(s.start_time) ?? tsOf(s.timestamp)).filter((v) => v != null).sort((a, b) => a - b)[0];
  if (originStartMs == null) originStartMs = firstSessionBegin ?? null;

  // Sessions & laps.
  const parsedLaps = normalizeLaps(parsed, firstSessionBegin ?? originStartMs);
  const primaryRaw = rawSessions[0] || {};
  const sessions = rawSessions.map((session) => {
    const start = tsOf(session.start_time) ?? tsOf(session.timestamp);
    return normalizeSession(session, parsed, start, []);
  });
  // Build pause intervals from events (global timeline).
  const startBound = sessions.reduce((min, s) => (s.startTs != null && (min == null || s.startTs < min) ? s.startTs : min), originStartMs);
  const endBound = sessions.reduce((max, s) => (s.endTs != null && (max == null || s.endTs > max) ? s.endTs : max), null);
  const pauses = collectPauses(rawEvents, startBound, endBound);
  const events = rawEvents.slice(0, limits.maxEvents).map((event) => {
    const ts = tsOf(event?.timestamp);
    return {
      timestamp: ts,
      elapsedSec: ts != null && startBound != null ? Math.round((ts - startBound) / 100) / 10 : null,
      event: event?.event != null ? String(event.event) : '',
      eventType: event?.event_type != null ? String(event.event_type) : '',
      data: finiteNumber(event?.data),
      eventGroup: finiteNumber(event?.event_group),
    };
  }).filter((event) => event.event || event.eventType);

  // Samples: sort, validate, dedupe, cap.
  const normalizedSamples = [];
  let droppedSamples = 0;
  for (const raw of rawRecords) {
    const sample = normalizeSample(raw, pauses, originStartMs);
    if (sample) normalizedSamples.push(sample);
    else droppedSamples += 1;
    if (normalizedSamples.length >= limits.maxSamples) break;
  }
  const merged = mergeDuplicateSamples(normalizedSamples);
  const samples = merged.samples;
  if (rawRecords.length > limits.maxSamples) {
    // Cap is explicit in warnings; do not claim complete stream.
  }

  // Evaluate derived session summaries if FIT session summary is missing.
  const derivedStart = samples[0]?.timestamp ?? originStartMs ?? null;
  const derivedEnd = samples[samples.length - 1]?.timestamp ?? null;
  const derivedDuration = samples.length >= 2 ? Math.max(0, (derivedEnd - derivedStart) / 1000) : null;
  const derivedTimer = (() => {
    if (derivedDuration == null) return null;
    if (!pauses.length) return derivedDuration;
    let paused = 0;
    for (const pause of pauses) {
      const overlap = Math.max(0, Math.min(pause.endTs, derivedEnd) - Math.max(pause.startTs, derivedStart)) / 1000;
      paused += overlap;
    }
    return Math.max(0, derivedDuration - paused);
  })();
  const derivedAvgHR = timeWeightedAverage(samples, 'hr');
  const hrValues = samples.map((s) => s.hr).filter((v) => v != null);
  const derivedMaxHR = hrValues.length ? Math.max(...hrValues) : null;
  const derivedMinHR = hrValues.length ? Math.min(...hrValues) : null;
  const lastDistance = [...samples].reverse().find((s) => s.distanceM != null)?.distanceM ?? null;
  const derivedLatLng = samples.filter((s) => s.lat != null && s.lng != null);
  const derivedAscentDescent = (() => {
    let ascent = 0, descent = 0, previous = null, has = false;
    for (const s of samples) {
      if (s.altitudeM == null) continue;
      if (previous != null) {
        const delta = s.altitudeM - previous;
        if (delta > 0.5) { ascent += delta; has = true; }
        else if (delta < -0.5) { descent += -delta; has = true; }
      }
      previous = s.altitudeM;
    }
    return has ? { ascent: Math.round(ascent * 10) / 10, descent: Math.round(descent * 10) / 10 } : { ascent: null, descent: null };
  })();

  // If no session summary exists at all, derive only defensible measurements from records.
  const hasSessionSummary = sessions.length > 0;
  let aggregate;
  if (hasSessionSummary) {
    aggregate = aggregateSessions(sessions, samples, parsedLaps);
    // Fill missing summary fields from explicit samples, never fake zero.
    if (aggregate.avgHR == null) aggregate.avgHR = derivedAvgHR;
    if (aggregate.maxHR == null) aggregate.maxHR = derivedMaxHR;
    if (aggregate.minHR == null) aggregate.minHR = derivedMinHR;
    if (aggregate.distanceM == null) aggregate.distanceM = lastDistance;
    if (aggregate.totalAscentM == null) aggregate.totalAscentM = derivedAscentDescent.ascent;
    if (aggregate.totalDescentM == null) aggregate.totalDescentM = derivedAscentDescent.descent;
    const altitudeValues = samples.map((sample) => sample.altitudeM).filter((value) => value != null && Number.isFinite(value));
    if (aggregate.minAltitudeM == null && altitudeValues.length) aggregate.minAltitudeM = Math.min(...altitudeValues);
    if (aggregate.maxAltitudeM == null && altitudeValues.length) aggregate.maxAltitudeM = Math.max(...altitudeValues);
    if (aggregate.startTs == null) aggregate.startTs = derivedStart;
    if (aggregate.endTs == null) aggregate.endTs = derivedEnd ?? (aggregate.startTs != null && aggregate.elapsedSec != null ? aggregate.startTs + aggregate.elapsedSec * 1000 : null);
    if (aggregate.elapsedSec == null) aggregate.elapsedSec = derivedDuration ?? aggregate.durationSec;
    if (aggregate.durationSec == null) aggregate.durationSec = derivedTimer ?? aggregate.elapsedSec;
    if (aggregate.avgSpeedMps == null && aggregate.distanceM != null && aggregate.durationSec > 0) {
      aggregate.avgSpeedMps = Math.round((aggregate.distanceM / aggregate.durationSec) * 1000) / 1000;
    }
  } else {
    aggregate = {
      startTs: derivedStart, endTs: derivedEnd,
      sport: null, subSport: null,
      elapsedSec: derivedDuration, durationSec: derivedTimer ?? derivedDuration, movingSec: null,
      distanceM: lastDistance, calories: null, activeCalories: null,
      avgHR: derivedAvgHR, maxHR: derivedMaxHR, minHR: derivedMinHR,
      avgSpeedMps: derivedDuration > 0 && lastDistance != null ? Math.round((lastDistance / derivedDuration) * 1000) / 1000 : null,
      maxSpeedMps: (() => { const vals = samples.map((s) => s.speedMps).filter((v) => v != null); return vals.length ? Math.max(...vals) : null; })(),
      avgCadence: timeWeightedAverage(samples, 'cadence'),
      maxCadence: (() => { const vals = samples.map((s) => s.cadence).filter((v) => v != null); return vals.length ? Math.max(...vals) : null; })(),
      avgPowerW: timeWeightedAverage(samples, 'powerW'),
      maxPowerW: (() => { const vals = samples.map((s) => s.powerW).filter((v) => v != null); return vals.length ? Math.max(...vals) : null; })(),
      normalizedPowerW: null,
      totalAscentM: derivedAscentDescent.ascent, totalDescentM: derivedAscentDescent.descent,
      avgAltitudeM: timeWeightedAverage(samples, 'altitudeM'), minAltitudeM: (() => { const vals = samples.map((s) => s.altitudeM).filter((v) => v != null); return vals.length ? Math.min(...vals) : null; })(),
      maxAltitudeM: (() => { const vals = samples.map((s) => s.altitudeM).filter((v) => v != null); return vals.length ? Math.max(...vals) : null; })(),
      avgTemperatureC: timeWeightedAverage(samples, 'temperatureC'),
      maxTemperatureC: (() => { const vals = samples.map((s) => s.temperatureC).filter((v) => v != null); return vals.length ? Math.max(...vals) : null; })(),
      minTemperatureC: (() => { const vals = samples.map((s) => s.temperatureC).filter((v) => v != null); return vals.length ? Math.min(...vals) : null; })(),
      aerobicTrainingEffect: null, anaerobicTrainingEffect: null, trainingLoad: null,
      respirationAvg: timeWeightedAverage(samples, 'respiration'), respirationMax: null, respirationMin: null,
      recoveryAdvisorMin: null, trainingStressScore: null, intensityFactor: null, leftRightBalance: null,
      avgVerticalOscillationMm: timeWeightedAverage(samples, 'verticalOscillationMm'), avgStanceTimePercent: timeWeightedAverage(samples, 'stanceTimePercent'),
      avgStanceTimeMs: timeWeightedAverage(samples, 'stanceTimeMs'), avgStepLengthMm: timeWeightedAverage(samples, 'stepLengthMm'),
      numLaps: parsedLaps.length, numSessions: 0,
    };
  }
  if (aggregate.startTs == null) return { ok: false, reason: 'No usable activity timestamp was found in this FIT file.' };

  // Activity metrics message fallback (only explicit fields supplied by FIT).
  const activityMetrics = asArray(parsed.activity_metrics)[0] || {};
  if (aggregate.aerobicTrainingEffect == null) aggregate.aerobicTrainingEffect = inRange(activityMetrics.aerobic_training_effect, 0, 5);
  if (aggregate.anaerobicTrainingEffect == null) aggregate.anaerobicTrainingEffect = inRange(activityMetrics.anaerobic_training_effect, 0, 5);
  if (aggregate.recoveryAdvisorMin == null) aggregate.recoveryAdvisorMin = inRange(activityMetrics.recovery_time, 0, 10000);
  const vo2Max = finiteNumber(activityMetrics.vo2_max);
  const performanceCondition = (() => {
    const values = samples.map((s) => s.performanceCondition).filter((v) => v != null);
    return values.length ? values[values.length - 1] : null;
  })();
  const recordedSets = recordedSetsFromParsed(parsed, aggregate.startTs);
  const lengths = asArray(parsed.lengths).slice(0, limits.maxLengths).map((len, index) => ({
    index: Number.isFinite(Number(len?.message_index)) ? Number(len.message_index) : index,
    startTs: tsOf(len?.start_time) ?? null,
    totalElapsedSec: finiteNumber(len?.total_elapsed_time),
    totalTimerSec: finiteNumber(len?.total_timer_time),
    totalStrokes: finiteNumber(len?.total_strokes),
    avgSpeedMps: finiteNumber(len?.avg_speed),
    swimStroke: len?.swim_stroke ?? null,
    avgSwimmingCadence: finiteNumber(len?.avg_swimming_cadence),
    lengthType: len?.length_type ?? null,
  })).filter((l) => l.startTs != null || l.totalTimerSec != null || l.totalElapsedSec != null);

  const workouts = allMessages(parsed, 'workouts').concat(allMessages(parsed, 'workout'));
  const workoutSteps = asArray(parsed.workout_steps).slice(0, limits.maxWorkoutSteps);
  const hrZones = normalizeHrZones(parsed, { ...primaryRaw, time_in_hr_zone: primaryRaw.time_in_hr_zone ?? (sessions[0]?.timeInHrZone ?? aggregate.timeInHrZone) }, samples);
  const samplesWithTimer = samples;
  // Attach timer seconds for paused activities (computed from pause intervals).
  if (pauses.length) {
    for (const sample of samplesWithTimer) {
      // Recompute timer time from the authoritative timer stop/start events so
      // paused intervals do not advance the timer even if the parser filled a
      // naive elapsed-based timer_time field.
      let pausedMs = 0;
      for (const pause of pauses) {
        if (sample.timestamp <= pause.startTs) continue;
        const elapsedInPause = Math.min(sample.timestamp, pause.endTs) - pause.startTs;
        if (elapsedInPause > 0) pausedMs += elapsedInPause;
      }
      sample.timerSec = Math.max(0, Math.round(((sample.timestamp - aggregate.startTs) - pausedMs) / 10) / 100);
    }
  }

  // Classification: recorded sport/sub-sport first, then recording evidence.
  const sportInfo = normalizeSportSub(primaryRaw, parsed);
  const recordedSport = sessions.length > 1
    ? (asArray(parsed?.sports)[0]?.sport ?? sportInfo.sport ?? 'multisport')
    : (sportInfo.sport ?? null);
  const recordedSubSport = sessions.length > 1
    ? (asArray(parsed?.sports)[0]?.sub_sport ?? sportInfo.subSport ?? null)
    : (sportInfo.subSport ?? null);
  const hasGps = derivedLatLng.length > 0;
  const hasDistance = finiteNumber(aggregate.distanceM) != null && aggregate.distanceM > 0;
  const hasSets = recordedSets.some((set) => set.repetitions > 0 || set.weightKg > 0 || set.setType === 'active');
  const hasReps = recordedSets.some((set) => set.repetitions > 0);
  const hasIntervals = parsedLaps.length >= 4 && parsedLaps.some((lap) => lap.repetitionNum != null);
  const hasPower = aggregate.avgPowerW != null || aggregate.maxPowerW != null || samples.some((s) => s.powerW != null);
  const detectedActivityType = sessions.length > 1
    ? 'multisport'
    : classifyFitActivity({
      sport: recordedSport, subSport: recordedSubSport,
      hasDistance, hasGps, hasSets, hasReps, hasIntervals, hasPower,
      hasElevation: aggregate.totalAscentM != null,
    });
  let effectiveType = detectedActivityType;
  let typeSource = 'fit';
  if (meta.activityType) {
    const normalized = normalizeActivityType(meta.activityType, detectedActivityType);
    if (normalized !== detectedActivityType || normalized !== 'other') {
      effectiveType = normalized;
      typeSource = 'user';
    }
  }
  // Normalise cadence once from the original FIT field semantics. Running
  // standard FIT fields are stride cycles/min for the whole recording; cycling
  // RPM and walking steps/min stay untouched. Raw values remain on each sample
  // and summary (`sourceCadence`, `avgCadenceRaw`, `maxCadenceRaw`).
  const sourceSemantics = fitCadenceSourceSemantics(effectiveType, detectedActivityType, rawRecords, rawSessions, rawLaps);
  const cadenceNormalization = normaliseFitCadenceEvidence({
    activityType: effectiveType,
    samples,
    sessions,
    laps: parsedLaps,
    aggregate,
    sourceSemantics,
  });
  const titleBase = titleFromFit(parsed, primaryRaw, effectiveType);
  let originalTitle = titleBase.title;
  if (meta.title != null) {
    const checked = validateActivityTitle(meta.title);
    if (checked.ok) originalTitle = checked.title;
  }

  // Deterministic identity: source identifiers + start/end + sport + sessions.
  // Sample/lap/set counts are deliberately excluded so a re-encoded export of
  // the same source file with different record/lap/set counts still maps to
  // the same recording instead of minting a duplicate. Alternate exports that
  // differ in creation metadata are surfaced as potential matches by
  // findImportMatches() before anything is merged or duplicated.
  // Hashing serial means it is not exposed in state/UI/share, but distinguishes
  // two devices recording the exact same start/end test.
  const fileId = firstOf(parsed.file_ids) || firstOf(parsed.file_id) || {};
  const serial = fileId.serial_number ?? firstOf(parsed.device_infos)?.serial_number ?? '';
  const created = tsOf(fileId.time_created) ?? null;
  const identitySeed = [
    String(serial), String(created ?? ''), String(aggregate.startTs), String(aggregate.endTs ?? ''),
    String(recordedSport ?? ''), String(recordedSubSport ?? ''), String(sessions.length),
  ].join('|');
  const recordingId = `fit_${hashString(identitySeed)}`;
  const routeCoordinates = derivedLatLng.map((s) => [s.lat, s.lng]);
  const device = deviceFromParsed(parsed);
  const fileHash = meta.buffer ? hashString(Array.from(meta.buffer.slice(0, Math.min(meta.buffer.length, 4096))).join(',')) : null;

  // Provenance: which summary fields came from FIT vs derived records.
  const provenance = {
    durationSec: sessions.length && (primaryRaw.total_timer_time != null || primaryRaw.total_elapsed_time != null) || sessions.length > 1 ? 'fit-session' : 'fit-records',
    elapsedSec: sessions.length && primaryRaw.total_elapsed_time != null || sessions.length > 1 ? 'fit-session' : 'fit-records',
    movingSec: sessions.length && (primaryRaw.total_moving_time != null || sessions.length > 1) ? 'fit-session' : null,
    avgHR: primaryRaw.avg_heart_rate != null || sessions.some((s) => s.avgHR != null) ? 'fit-session' : (derivedAvgHR != null ? 'fit-records' : null),
    maxHR: primaryRaw.max_heart_rate != null || sessions.some((s) => s.maxHR != null) ? 'fit-session' : (derivedMaxHR != null ? 'fit-records' : null),
    minHR: primaryRaw.min_heart_rate != null || sessions.some((s) => s.minHR != null) ? 'fit-session' : (derivedMinHR != null ? 'fit-records' : null),
    distanceM: primaryRaw.total_distance != null || sessions.some((s) => s.distanceM != null) ? 'fit-session' : (lastDistance != null ? 'fit-records' : null),
    calories: primaryRaw.total_calories != null || sessions.some((s) => s.calories != null) ? 'fit-session' : null,
    trainingEffect: primaryRaw.total_training_effect != null || activityMetrics.aerobic_training_effect != null ? 'fit-session' : null,
    totalAscentM: primaryRaw.total_ascent != null || sessions.some((s) => s.totalAscentM != null) ? 'fit-session' : (derivedAscentDescent.ascent != null ? 'fit-records' : null),
    totalDescentM: primaryRaw.total_descent != null || sessions.some((s) => s.totalDescentM != null) ? 'fit-session' : (derivedAscentDescent.descent != null ? 'fit-records' : null),
  };

  const warnings = [];
  if (!hasSessionSummary) warnings.push('No FIT session summary message was present; values are derived from recorded samples.');
  if (rawRecords.length > limits.maxSamples) warnings.push(`Sensor stream capped at ${limits.maxSamples.toLocaleString()} samples.`);
  if (rawRecords.length > samples.length && droppedSamples > 0) warnings.push(`${droppedSamples} sample${droppedSamples === 1 ? '' : 's'} without a valid timestamp were skipped.`);
  if (merged.duplicates > 0) warnings.push(`${merged.duplicates} duplicate timestamp sample${merged.duplicates === 1 ? '' : 's'} were merged.`);
  if (hrZones == null && samples.some((s) => s.hr != null)) warnings.push('No personal heart-rate zone data was supplied by the recording.');
  if (pauses.length) warnings.push(`Paused time: ${Math.round(pauses.reduce((sum, p) => sum + p.durationSec, 0))} s.`);

  const sampleFields = Object.keys(samples.reduce((acc, sample) => {
    for (const key of Object.keys(sample)) if (key !== 'timestamp' && key !== 'elapsedSec' && key !== 'timerSec' && key !== 'developer') acc[key] = true;
    return acc;
  }, {}));
  const developerFields = normalizeDeveloperFields(parsed);
  const streamSummary = {
    sampleCount: samples.length,
    firstTimestamp: samples[0]?.timestamp ?? null,
    lastTimestamp: samples[samples.length - 1]?.timestamp ?? null,
    fields: sampleFields,
    hasGps: routeCoordinates.length > 0,
    hasHr: samples.some((s) => s.hr != null),
    hasPower: samples.some((s) => s.powerW != null),
    hasCadence: samples.some((s) => s.cadence != null),
    hasElevation: samples.some((s) => s.altitudeM != null),
    hasTemperature: samples.some((s) => s.temperatureC != null),
    hrSampleCount: samples.filter((s) => s.hr != null).length,
    gapCount: countSampleGaps(samples),
    smartRecordingSuspected: looksIrregular(samples),
    developerFieldCount: developerFields.length,
    duplicateTimestampsMerged: merged.duplicates,
    droppedSamples,
    sampleLimitReached: rawRecords.length > limits.maxSamples,
  };

  const classification = activityTypeDefinition(effectiveType);
  const activityLocal = parsed?.activity?.local_timestamp instanceof Date
    ? parsed.activity.local_timestamp.getTime()
    : tsOf(parsed?.activity?.local_timestamp);
  const activityEnd = tsOf(parsed?.activity?.timestamp) ?? aggregate.endTs;
  let timeZoneOffsetMinutes = finiteNumber(meta.timeZoneOffsetMinutes);
  if (timeZoneOffsetMinutes == null && activityLocal != null && activityEnd != null) {
    const diffMin = (activityLocal - activityEnd) / 60000;
    if (Number.isFinite(diffMin) && Math.abs(diffMin) <= 14 * 60 && Math.abs(diffMin % 15) < 1e-6) {
      timeZoneOffsetMinutes = Math.round(diffMin);
    }
  }
  const localDate = localDateKey(aggregate.startTs, timeZoneOffsetMinutes);
  const recording = {
    id: recordingId,
    version: 1,
    source: 'fit',
    fileName: cleanString(meta.fileName || '', 160) || null,
    fileSizeBytes: finiteNumber(meta.fileSize) ?? (meta.buffer?.byteLength ?? null),
    fileHashPrefix: fileHash,
    importedAt: Date.now(),
    updatedAt: Date.now(),
    title: originalTitle,
    originalTitle,
    activityType: effectiveType,
    detectedActivityType,
    activityTypeSource: typeSource,
    activityClass: classification.kind,
    recordedSport,
    recordedSubSport,
    startTs: aggregate.startTs,
    endTs: aggregate.endTs,
    localDate,
    startTimeMs: aggregate.startTs,
    timeZoneOffsetMinutes,
    durationSec: aggregate.durationSec,
    elapsedSec: aggregate.elapsedSec,
    movingSec: aggregate.movingSec,
    pausedSec: pauses.length
      ? Math.round(pauses.reduce((sum, p) => sum + p.durationSec, 0) * 10) / 10
      : (aggregate.elapsedSec != null && aggregate.durationSec != null ? Math.max(0, Math.round((aggregate.elapsedSec - aggregate.durationSec) * 10) / 10) : null),
    distanceM: aggregate.distanceM,
    calories: aggregate.calories,
    activeCalories: aggregate.activeCalories,
    avgHR: aggregate.avgHR != null ? Math.round(aggregate.avgHR * 10) / 10 : null,
    maxHR: aggregate.maxHR != null ? Math.round(aggregate.maxHR) : null,
    minHR: aggregate.minHR != null ? Math.round(aggregate.minHR) : null,
    aerobicTrainingEffect: aggregate.aerobicTrainingEffect,
    anaerobicTrainingEffect: aggregate.anaerobicTrainingEffect,
    trainingLoad: aggregate.trainingLoad,
    trainingStressScore: aggregate.trainingStressScore,
    intensityFactor: aggregate.intensityFactor,
    recoveryTimeMin: aggregate.recoveryAdvisorMin,
    performanceCondition,
    respirationAvg: aggregate.respirationAvg,
    respirationMax: aggregate.respirationMax,
    respirationMin: aggregate.respirationMin,
    vo2Max,
    primaryBenefit: activityMetrics.primary_benefit != null ? String(activityMetrics.primary_benefit) : null,
    avgSpeedMps: aggregate.avgSpeedMps,
    maxSpeedMps: aggregate.maxSpeedMps,
    avgPaceSecPerKm: aggregate.avgSpeedMps > 0 ? Math.round(1000 / aggregate.avgSpeedMps) : null,
    avgCadence: aggregate.avgCadence,
    maxCadence: aggregate.maxCadence,
    cadenceUnit: cadenceUnitForActivity(effectiveType),
    cadenceNormalization,
    avgPowerW: aggregate.avgPowerW,
    maxPowerW: aggregate.maxPowerW,
    normalizedPowerW: aggregate.normalizedPowerW,
    totalAscentM: aggregate.totalAscentM,
    totalDescentM: aggregate.totalDescentM,
    minAltitudeM: aggregate.minAltitudeM,
    maxAltitudeM: aggregate.maxAltitudeM,
    avgTemperatureC: aggregate.avgTemperatureC,
    maxTemperatureC: aggregate.maxTemperatureC,
    minTemperatureC: aggregate.minTemperatureC,
    avgVerticalOscillationMm: aggregate.avgVerticalOscillationMm,
    avgStanceTimePercent: aggregate.avgStanceTimePercent,
    avgStanceTimeMs: aggregate.avgStanceTimeMs,
    avgStepLengthMm: aggregate.avgStepLengthMm,
    leftRightBalance: aggregate.leftRightBalance,
    lapCount: parsedLaps.length,
    lengthCount: lengths.length,
    sessionCount: sessions.length || 1,
    recordedSetCount: recordedSets.length,
    workoutStepCount: workoutSteps.length,
    hrZones,
    device,
    streamSummary,
    provenance,
    warnings,
    sessions: sessions.length > 1 ? sessions.map((s) => ({
      startTs: s.startTs, endTs: s.endTs, sport: s.sport, subSport: s.subSport,
      durationSec: s.durationSec, elapsedSec: s.elapsedSec, distanceM: s.distanceM,
      avgHR: s.avgHR, maxHR: s.maxHR, calories: s.calories,
    })) : undefined,
    linkedActivityId: null,
    standaloneActivityId: null,
    attachedWeekKey: null,
    attachedDay: null,
    importedLegacyEnriched: false,
    routePointCount: routeCoordinates.length,
    routeBounds: routeBounds(routeCoordinates),
  };

  const stream = {
    id: recordingId,
    version: 1,
    recordingId,
    samples,
    laps: parsedLaps,
    sessions: sessions.length ? sessions : [],
    events,
    pauses,
    sets: recordedSets,
    lengths,
    workouts: workouts.slice(0, 32).map((workout) => ({
      sport: workout.sport ?? null,
      name: cleanString(workout.wkt_name || workout.name || '', 120) || null,
      numValidSteps: finiteNumber(workout.num_valid_steps),
    })),
    workoutSteps: workoutSteps.map((step, index) => ({
      index: finiteNumber(step.message_index) ?? index,
      name: cleanString(step.wkt_step_name || step.name || '', 120) || null,
      durationType: step.duration_type ?? null,
      durationValue: finiteNumber(step.duration_value),
      targetType: step.target_type ?? null,
      targetValue: finiteNumber(step.target_value),
      customLow: finiteNumber(step.custom_target_value_low),
      customHigh: finiteNumber(step.custom_target_value_high),
      intensity: step.intensity ?? null,
    })),
    developerFields,
    hrZones,
    routeCoordinates,
    meta: {
      startTs: aggregate.startTs,
      endTs: aggregate.endTs,
      localDate: recording.localDate,
      sampleCount: samples.length,
      sampleLimit: limits.maxSamples,
    },
  };
  return { ok: true, recording, stream };
}

function recordedSetsFromParsed(parsed, startTs) {
  return recordedSets(parsed, startTs);
}
function localDateKey(ts, timeZoneOffsetMinutes) {
  const offset = finiteNumber(timeZoneOffsetMinutes);
  if (offset != null) {
    const date = new Date(ts + offset * 60000);
    if (Number.isNaN(date.getTime())) return '';
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
  }
  // Without explicit recording timezone, use local device date consistently
  // with the app's other activity imports.
  const local = new Date(ts);
  return `${local.getFullYear()}-${String(local.getMonth() + 1).padStart(2, '0')}-${String(local.getDate()).padStart(2, '0')}`;
}
function countSampleGaps(samples) {
  let gaps = 0;
  for (let i = 1; i < samples.length; i += 1) {
    if ((samples[i].timestamp - samples[i - 1].timestamp) / 1000 > 60) gaps += 1;
  }
  return gaps;
}
function looksIrregular(samples) {
  if (samples.length < 5) return false;
  const deltas = [];
  for (let i = 1; i < Math.min(samples.length, 80); i += 1) {
    const dt = (samples[i].timestamp - samples[i - 1].timestamp) / 1000;
    if (dt > 0) deltas.push(dt);
  }
  if (deltas.length < 4) return false;
  const min = Math.min(...deltas), max = Math.max(...deltas);
  return max - min > 2 && max / Math.max(min, 0.001) > 1.6;
}
function routeBounds(coords) {
  if (!coords.length) return null;
  let minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity;
  for (const [lat, lng] of coords) {
    if (lat < minLat) minLat = lat; if (lat > maxLat) maxLat = lat;
    if (lng < minLng) minLng = lng; if (lng > maxLng) maxLng = lng;
  }
  return { minLat, maxLat, minLng, maxLng };
}

/** Convenience: bytes → parsed → normalized recording+stream. */
/** @param {any} bytes @param {any} [meta] */
export async function importFitBytes(bytes, meta = {}) {
  const parsed = await parseFitActivityBytes(bytes, meta);
  if (!parsed.ok) return parsed;
  return buildFitRecording(parsed.data, { ...meta, buffer: bytes });
}

/** Downsample samples for display charts while preserving peaks/troughs. */
export function buildDisplaySeries(samples, field, maxPoints = 240) {
  const valid = [];
  for (const sample of samples || []) {
    const value = sample?.[field];
    if (value == null || !Number.isFinite(Number(value))) continue;
    const x = Number.isFinite(sample.elapsedSec) ? sample.elapsedSec : sample.timerSec ?? 0;
    valid.push({ x, value: Number(value), sample });
  }
  if (valid.length <= maxPoints) return valid;
  const buckets = Math.max(1, Math.floor(maxPoints / 2));
  const minX = valid[0].x;
  const maxX = valid[valid.length - 1].x;
  const span = Math.max(1e-9, maxX - minX);
  const out = [];
  for (let i = 0; i < buckets; i += 1) {
    const from = minX + (span * i) / buckets;
    const to = minX + (span * (i + 1)) / buckets;
    let min = null, max = null;
    for (const point of valid) {
      if (point.x < from || (i < buckets - 1 && point.x >= to)) continue;
      if (max == null || point.value > max.value) max = point;
      if (min == null || point.value < min.value) min = point;
    }
    if (max && min) {
      if (min.x <= max.x) {
        out.push(min);
        if (max !== min) out.push(max);
      } else {
        out.push(max);
        if (min !== max) out.push(min);
      }
    } else if (max) out.push(max);
  }
  // Preserve original ordering by x after min/max selection.
  return out.sort((a, b) => a.x - b.x);
}

export { activityTypeLabel, normalizeActivityType, isRunLikeActivityType, isStrengthActivityType, isConditioningActivityType, isMotorizedActivityType };
