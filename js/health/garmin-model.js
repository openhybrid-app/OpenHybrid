// @ts-check
// =============================================================================
// GARMIN CONNECT PERSONAL API — canonical local health model
//
// Personal, on-device integration using the official Garmin Connect Personal API
// (https://developer.garmin.com/gc-developer-program/personal/personal-api/).
// The Android host owns the API key and bearer token; this module receives
// ONLY the bounded Garmin data payloads native fetched, maps them into the one
// appState.garmin slice, and never sees or stores credentials.
//
// Storage stays compact:
//   • appState.garmin.daily      — one small per-calendar-day summary object,
//                                  bounded to GARMIN_MAX_DAYS (latest 400 days).
//   • appState.garmin.activities — bounded provider activity metadata for
//                                  matching/review only; imported recordings
//                                  and sensor streams live in the existing
//                                  activityRecordings / IndexedDB owners.
//   • state.garmin.fieldStatus   — honest per-metric sync outcome + last date.
//
// Never manufactures a Garmin value. Missing, stale, invalid and failed reads
// stay absent and are reported as such. No raw provider payload, exact GPS
// coordinate, serial number or credential is stored here.
// =============================================================================

import { dateKey } from '../dates.js';

export const GARMIN_MAX_DAYS = 400;
export const GARMIN_MAX_ACTIVITIES = 500;
export const GARMIN_SOURCE = 'garmin-personal-api';

/** @typedef {'steps'|'distance'|'restingHR'|'hrv'|'sleep'|'sleepScore'|'sleepStages'|'stress'|'bodyBattery'|'spo2'|'vo2max'|'activeCalories'|'totalCalories'|'intensityMinutes'|'weight'|'bodyFat'} GarminFieldId */

export const GARMIN_HEALTH_FIELDS = Object.freeze([
  Object.freeze({ id: 'steps', label: 'Daily steps', unit: 'steps', endpoint: 'dailySummaries', min: 0, max: 200000 }),
  Object.freeze({ id: 'distance', label: 'Walking & running distance', unit: 'km', endpoint: 'dailySummaries', min: 0, max: 500 }),
  Object.freeze({ id: 'restingHR', label: 'Resting heart rate', unit: 'bpm', endpoint: 'dailySummaries', min: 20, max: 250 }),
  Object.freeze({ id: 'hrv', label: 'Heart rate variability', unit: 'ms', endpoint: 'hrvSummaries', min: 1, max: 500 }),
  Object.freeze({ id: 'sleep', label: 'Sleep duration', unit: 'hours', endpoint: 'sleepSummaries', min: 0, max: 24 }),
  Object.freeze({ id: 'sleepScore', label: 'Sleep score', unit: 'score', endpoint: 'sleepSummaries', min: 0, max: 100 }),
  Object.freeze({ id: 'sleepStages', label: 'Sleep stages', unit: 'minutes', endpoint: 'sleepSummaries', min: 0, max: 1440 }),
  Object.freeze({ id: 'stress', label: 'Stress', unit: 'score', endpoint: 'stress', min: 0, max: 100 }),
  Object.freeze({ id: 'bodyBattery', label: 'Body Battery', unit: 'score', endpoint: 'bodyBattery', min: 0, max: 100 }),
  Object.freeze({ id: 'spo2', label: 'Pulse oxygen', unit: '%', endpoint: 'spo2', min: 50, max: 100 }),
  Object.freeze({ id: 'vo2max', label: 'VO₂ max', unit: 'mL/kg/min', endpoint: 'vo2max', min: 5, max: 100 }),
  Object.freeze({ id: 'activeCalories', label: 'Active calories', unit: 'kcal', endpoint: 'dailySummaries', min: 0, max: 30000 }),
  Object.freeze({ id: 'totalCalories', label: 'Total calories', unit: 'kcal', endpoint: 'dailySummaries', min: 0, max: 40000 }),
  Object.freeze({ id: 'intensityMinutes', label: 'Intensity minutes', unit: 'min', endpoint: 'dailySummaries', min: 0, max: 2000 }),
  Object.freeze({ id: 'weight', label: 'Weight', unit: 'kg', endpoint: 'weight', min: 20, max: 400 }),
  Object.freeze({ id: 'bodyFat', label: 'Body fat', unit: '%', endpoint: 'weight', min: 2, max: 75 }),
]);

export const GARMIN_FIELD_IDS = Object.freeze(GARMIN_HEALTH_FIELDS.map((field) => field.id));
/** @type {Map<string, any>} */
const FIELD_BY_ID = new Map(GARMIN_HEALTH_FIELDS.map((field) => [field.id, field]));

export function garminFieldById(id) {
  return FIELD_BY_ID.get(String(id || '')) || null;
}

/** Fresh Garmin provider state. Connection flags are display state only: the
 * credentials and bearer token live exclusively in Android Keystore/native. */
export function defaultGarminState() {
  return {
    configured: false,
    connected: false,
    lastSync: null,
    lastAttemptAt: null,
    lastError: null,
    keyExpiresAt: null,
    syncHealth: true,
    syncActivities: true,
    historyFrom: null,
    daily: {},
    activities: {},
    fieldStatus: {},
    lastAutoAttemptAt: null,
    lastAutoSuccessAt: null,
    nextAutoSyncAt: null,
    consecutiveFailures: 0,
    lastAutoTrigger: null,
    pendingRecordings: [],
  };
}

const isRecord = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const ACTIVITY_ID_RE = /^[0-9]{1,24}$/;

function finite(value, min = -Infinity, max = Infinity) {
  if (value == null || value === '' || typeof value === 'boolean' || Array.isArray(value)) return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
}

function cleanString(value, max = 120) {
  if (typeof value !== 'string') return null;
  const text = value.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
  return text || null;
}

function dateOf(value) {
  if (typeof value === 'string') {
    const match = value.match(/^(\d{4}-\d{2}-\d{2})/);
    if (match && !Number.isNaN(Date.parse(`${match[1]}T12:00:00Z`))) return match[1];
  }
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    const ms = value > 1e12 ? value : value * 1000;
    const date = new Date(ms);
    if (!Number.isNaN(date.getTime())) return dateKey(date);
  }
  return null;
}

function parseBody(body) {
  if (body == null) return null;
  if (typeof body === 'string') {
    try { return JSON.parse(body); } catch { return null; }
  }
  return body;
}

function firstArray(value, depth = 0) {
  if (Array.isArray(value)) return value;
  if (!isRecord(value) || depth > 2) return [];
  for (const key of [
    'userSummaries', 'dailySummaries', 'sleepSummaries', 'hrvSummaries', 'summaries',
    'stressChart', 'bodyBattery', 'reports', 'dateWeightList', 'weightList', 'values',
    'data', 'items', 'results',
  ]) {
    if (Array.isArray(value[key])) return value[key];
  }
  for (const entry of Object.values(value)) {
    if (Array.isArray(entry)) return entry;
  }
  for (const entry of Object.values(value)) {
    if (isRecord(entry)) {
      const nested = firstArray(entry, depth + 1);
      if (nested.length) return nested;
    }
  }
  return [];
}

function pick(obj, keys) {
  if (!isRecord(obj)) return undefined;
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(obj, key) && obj[key] != null) return obj[key];
  }
  return undefined;
}

function pickNum(obj, keys, min, max) {
  for (const key of keys) {
    const value = finite(pick(obj, [key]), min, max);
    if (value != null) return value;
  }
  return null;
}

function dayRecord(daily, date) {
  if (!DAY_RE.test(String(date || ''))) return null;
  if (!isRecord(daily[date])) daily[date] = {};
  return daily[date];
}

function setIfValue(target, key, value) {
  if (value != null && Number.isFinite(Number(value))) target[key] = Number(value);
}

function normalizedHrvStatus(value) {
  const text = typeof value === 'string' ? value.trim().toLowerCase().replace(/\s+/g, '-') : '';
  if (!text) return null;
  if (text.includes('balanced') || text === 'baseline' || text === 'normal') return 'balanced';
  if (text.includes('unbalanced') || text.includes('low')) return text.includes('very') || text.includes('poor') ? 'low' : 'unbalanced';
  if (text.includes('high') || text.includes('elevated')) return 'high';
  return text.slice(0, 24);
}

// ── Endpoint response mappers (pure) ────────────────────────────────────────
// Every mapper tolerates absent/renamed fields and invalid values by omitting
// them. Shapes are validated against official Personal API Swagger DTOs and
// synthetic fixtures in tests/garmin_provider.test.js.

export function mapDailySummaries(body) {
  const out = {};
  for (const row of firstArray(parseBody(body))) {
    if (!isRecord(row)) continue;
    const date = dateOf(pick(row, ['calendarDate', 'date', 'startTimeLocal', 'startTimeGMT']));
    if (!date) continue;
    const day = out[date] || (out[date] = {});
    const steps = pickNum(row, ['totalSteps', 'steps', 'stepCount'], 0, 200000);
    setIfValue(day, 'steps', steps);
    const distanceM = pickNum(row, ['totalDistanceMeters', 'distanceMeters', 'totalDistance'], 0, 1e7);
    if (distanceM != null) day.distanceM = Math.round(distanceM);
    const rhr = pickNum(row, ['restingHeartRate', 'restingHeartRateInBeatsPerMinute', 'restingHR'], 20, 250);
    setIfValue(day, 'restingHR', rhr);
    setIfValue(day, 'activeCalories', pickNum(row, ['activeKilocalories', 'activeCalories', 'activeKilocaloriesBurned'], 0, 30000));
    setIfValue(day, 'totalCalories', pickNum(row, ['totalKilocalories', 'totalCalories', 'bmrKilocalories'], 0, 40000));
    const stress = pickNum(row, ['averageStressLevel', 'avgStressLevel', 'stressAverage'], 0, 100);
    setIfValue(day, 'stressAvg', stress);
    const mod = pickNum(row, ['moderateIntensityMinutes', 'moderateIntensityMinutesValue'], 0, 2000);
    const vig = pickNum(row, ['vigorousIntensityMinutes', 'vigorousIntensityMinutesValue'], 0, 2000);
    if (mod != null || vig != null) {
      day.moderateIntensityMinutes = mod ?? 0;
      day.vigorousIntensityMinutes = vig ?? 0;
      day.intensityMinutes = Math.round((mod ?? 0) + (vig ?? 0) * 2);
    }
    const maxHR = pickNum(row, ['maxHeartRate', 'maxHeartRateInBeatsPerMinute'], 30, 250);
    setIfValue(day, 'maxHR', maxHR);
    const minHR = pickNum(row, ['minHeartRate', 'minHeartRateInBeatsPerMinute'], 20, 250);
    setIfValue(day, 'minHR', minHR);
  }
  return out;
}

export function mapStepsStats(body) {
  const out = {};
  const rows = firstArray(parseBody(body));
  for (const row of rows) {
    if (!isRecord(row)) continue;
    const date = dateOf(pick(row, ['calendarDate', 'date', 'startTimeLocal']));
    if (!date) continue;
    const steps = pickNum(row, ['totalSteps', 'steps', 'total', 'value'], 0, 200000);
    if (steps != null) setIfValue(out[date] || (out[date] = {}), 'steps', steps);
  }
  return out;
}

export function mapStress(body) {
  const out = {};
  const rows = firstArray(parseBody(body));
  for (const row of rows) {
    if (!isRecord(row)) continue;
    const date = dateOf(pick(row, ['calendarDate', 'date', 'startTimeLocal']));
    if (!date) continue;
    const day = out[date] || (out[date] = {});
    setIfValue(day, 'stressAvg', pickNum(row, ['avgStressLevel', 'averageStressLevel', 'overallStressLevel', 'value'], 0, 100));
    setIfValue(day, 'stressMax', pickNum(row, ['maxStressLevel', 'maximumStressLevel'], 0, 100));
  }
  return out;
}

export function mapSleepSummaries(body) {
  const out = {};
  const rows = firstArray(parseBody(body));
  for (const row of rows) {
    if (!isRecord(row)) continue;
    const nested = isRecord(row.dailySleepDTO) ? row.dailySleepDTO : row;
    const date = dateOf(pick(nested, ['calendarDate', 'date', 'sleepStartTimestampLocal', 'sleepStartTimestampGMT'])
      || pick(row, ['calendarDate', 'date']));
    if (!date) continue;
    const day = out[date] || (out[date] = {});
    let seconds = pickNum(nested, ['sleepTimeSeconds', 'totalSleepSeconds', 'sleepDurationSeconds'], 0, 86400);
    if (seconds == null) {
      const minutes = pickNum(nested, ['sleepTimeMinutes', 'totalSleepMinutes', 'durationMinutes'], 0, 1440);
      if (minutes != null) seconds = minutes * 60;
    }
    if (seconds != null) {
      const hours = Math.round((seconds / 3600) * 100) / 100;
      if (hours > 0 && hours <= 24) day.sleepHours = hours;
    }
    const deep = pickNum(nested, ['deepSleepSeconds', 'deepSleepDurationSeconds'], 0, 86400);
    const light = pickNum(nested, ['lightSleepSeconds', 'lightSleepDurationSeconds'], 0, 86400);
    const rem = pickNum(nested, ['remSleepSeconds', 'remSleepDurationSeconds'], 0, 86400);
    const awake = pickNum(nested, ['awakeDurationSeconds', 'awakeSleepSeconds', 'awakeTimeSeconds'], 0, 86400);
    if ([deep, light, rem, awake].some((value) => value != null)) {
      day.sleepStages = {};
      if (deep != null) day.sleepStages.deepMin = Math.round(deep / 60);
      if (light != null) day.sleepStages.lightMin = Math.round(light / 60);
      if (rem != null) day.sleepStages.remMin = Math.round(rem / 60);
      if (awake != null) day.sleepStages.awakeMin = Math.round(awake / 60);
    }
    let score = pickNum(nested, ['sleepScore', 'overallSleepScore', 'sleepScoreValue'], 0, 100);
    if (score == null && isRecord(nested.sleepScores)) {
      score = pickNum(nested.sleepScores.overall, ['value', 'score'], 0, 100);
    }
    setIfValue(day, 'sleepScore', score);
    const start = cleanString(pick(nested, ['sleepStartTimestampGMT', 'sleepStartTimestampLocal', 'startTime']), 40);
    const end = cleanString(pick(nested, ['sleepEndTimestampGMT', 'sleepEndTimestampLocal', 'endTime']), 40);
    if (start) day.sleepStart = start;
    if (end) day.sleepEnd = end;
  }
  return out;
}

export function mapHrvSummaries(body) {
  const out = {};
  const rows = firstArray(parseBody(body));
  for (const row of rows) {
    if (!isRecord(row)) continue;
    const date = dateOf(pick(row, ['calendarDate', 'date', 'startTimeLocal']));
    if (!date) continue;
    const day = out[date] || (out[date] = {});
    const hrv = pickNum(row, ['lastNightAvg', 'lastNightAverage', 'hrvValue', 'value', 'avg'], 1, 500);
    setIfValue(day, 'hrv', hrv);
    setIfValue(day, 'hrvWeeklyAvg', pickNum(row, ['weeklyAvg', 'weeklyAverage', 'lastSevenDaysAvg'], 1, 500));
    const status = normalizedHrvStatus(pick(row, ['status', 'hrvStatus', 'feedback']));
    if (status) day.hrvStatus = status;
  }
  return out;
}

export function mapBodyBattery(body) {
  const out = {};
  const rows = firstArray(parseBody(body));
  for (const row of rows) {
    if (!isRecord(row)) continue;
    const date = dateOf(pick(row, ['date', 'calendarDate', 'startDate', 'startTimeLocal']));
    if (!date) continue;
    const day = out[date] || (out[date] = {});
    const samples = Array.isArray(row.bodyBatteryValuesArray) ? row.bodyBatteryValuesArray : [];
    const values = [];
    for (const sample of samples) {
      const raw = Array.isArray(sample) ? sample[1] : (isRecord(sample) ? pick(sample, ['value', 'bodyBattery', 'level']) : null);
      const value = finite(raw, 0, 100);
      if (value != null) values.push(value);
    }
    const min = pickNum(row, ['minBodyBattery', 'minimumBodyBattery', 'bodyBatteryLowest'], 0, 100) ?? (values.length ? Math.min(...values) : null);
    const max = pickNum(row, ['maxBodyBattery', 'maximumBodyBattery', 'bodyBatteryHighest'], 0, 100) ?? (values.length ? Math.max(...values) : null);
    const wake = pickNum(row, ['bodyBatteryAtWake', 'atWake', 'wakeValue', 'charged'], 0, 100);
    setIfValue(day, 'bodyBatteryMin', min);
    setIfValue(day, 'bodyBatteryMax', max);
    setIfValue(day, 'bodyBatteryAtWake', wake);
  }
  return out;
}

export function mapVo2Max(body) {
  const out = {};
  const rows = firstArray(parseBody(body));
  for (const row of rows) {
    if (!isRecord(row)) continue;
    const date = dateOf(pick(row, ['calendarDate', 'date', 'startTimeLocal']));
    if (!date) continue;
    const day = out[date] || (out[date] = {});
    const value = pickNum(row, ['vo2MaxValue', 'vo2Max', 'value', 'maxMet'], 5, 100);
    if (value == null) continue;
    // Keep the highest valid sport estimate for the day; never average running
    // and cycling estimates into a new fabricated number.
    if (day.vo2max == null || value > day.vo2max) day.vo2max = value;
    const sport = cleanString(pick(row, ['sport', 'sportType', 'activityType']), 32);
    if (sport) day.vo2maxSport = sport.toLowerCase();
  }
  return out;
}

export function mapWeight(body) {
  const out = {};
  const parsed = parseBody(body);
  const rows = firstArray(parsed);
  for (const row of rows) {
    if (!isRecord(row)) continue;
    const rawDate = pick(row, ['calendarDate', 'date', 'timestampGMT', 'timestamp', 'startTimeLocal']);
    const date = dateOf(rawDate);
    if (!date) continue;
    const day = out[date] || (out[date] = {});
    const kgDirect = pickNum(row, ['weightKg', 'weightInKg'], 20, 400);
    const grams = pickNum(row, ['weight', 'value'], 20, 400000);
    let kg = kgDirect;
    if (kg == null && grams != null) kg = grams > 400 ? grams / 1000 : grams;
    if (kg != null && kg >= 20 && kg <= 400) {
      const ts = finite(pick(row, ['timestampGMT', 'timestamp']), 0, 1e15);
      if (day.weightTs == null || !ts || ts >= day.weightTs) {
        day.weightKg = Math.round(kg * 100) / 100;
        if (ts) day.weightTs = ts;
      }
    }
    const bodyFat = pickNum(row, ['bodyFat', 'bodyFatPercent', 'bodyFatPercentage'], 2, 75);
    if (bodyFat != null) day.bodyFatPct = Math.round(bodyFat * 10) / 10;
  }
  return out;
}

export function mapDailyHeartRate(body) {
  const out = {};
  const parsed = parseBody(body);
  const rows = Array.isArray(parsed) ? parsed : (isRecord(parsed) ? [parsed] : []);
  for (const row of rows) {
    if (!isRecord(row)) continue;
    const date = dateOf(pick(row, ['calendarDate', 'date', 'startTimeLocal']));
    if (!date) continue;
    const day = out[date] || (out[date] = {});
    setIfValue(day, 'restingHR', pickNum(row, ['restingHeartRate', 'restingHeartRateInBeatsPerMinute'], 20, 250));
    setIfValue(day, 'maxHR', pickNum(row, ['maxHeartRate', 'maxHeartRateInBeatsPerMinute'], 30, 250));
    setIfValue(day, 'minHR', pickNum(row, ['minHeartRate', 'minHeartRateInBeatsPerMinute'], 20, 250));
  }
  return out;
}

export function mapSpo2(body) {
  const out = {};
  const parsed = parseBody(body);
  const rows = Array.isArray(parsed) ? parsed : (isRecord(parsed) ? [parsed] : []);
  for (const row of rows) {
    if (!isRecord(row)) continue;
    const date = dateOf(pick(row, ['calendarDate', 'date', 'startTimeLocal']));
    if (!date) continue;
    const day = out[date] || (out[date] = {});
    setIfValue(day, 'spo2Avg', pickNum(row, ['averageSpO2', 'averageSPO2', 'avgSpo2', 'latestSpO2', 'latestSPO2', 'value'], 50, 100));
    setIfValue(day, 'spo2Min', pickNum(row, ['lowestSpO2', 'lowestSPO2', 'minSpO2'], 50, 100));
  }
  return out;
}

/** Merge a day map into an existing day map without erasing other fields. */
function mergeDayMaps(target, incoming) {
  let touched = 0;
  for (const [date, fields] of Object.entries(incoming || {})) {
    if (!DAY_RE.test(date) || !isRecord(fields)) continue;
    const day = target[date] || (target[date] = {});
    for (const [key, value] of Object.entries(fields)) {
      if (value == null) continue;
      if (isRecord(value)) {
        day[key] = { ...(isRecord(day[key]) ? day[key] : {}), ...value };
      } else {
        day[key] = value;
      }
    }
    touched += 1;
  }
  return touched;
}

function isValidDayShape(day) {
  if (!isRecord(day)) return false;
  const fields = [
    'steps', 'distanceM', 'restingHR', 'activeCalories', 'totalCalories', 'stressAvg', 'stressMax',
    'moderateIntensityMinutes', 'vigorousIntensityMinutes', 'intensityMinutes', 'maxHR', 'minHR',
    'hrv', 'hrvWeeklyAvg', 'sleepHours', 'sleepScore', 'bodyBatteryMin', 'bodyBatteryMax',
    'bodyBatteryAtWake', 'vo2max', 'weightKg', 'bodyFatPct', 'spo2Avg', 'spo2Min', 'weightTs',
  ];
  return fields.some((key) => key in day) || isRecord(day.sleepStages);
}

/** Bounded sanitizer used by backup import/merge and state repair. Never
 * accepts connection credentials or unbounded provider maps. */
export function sanitizeGarminState(raw, options = {}) {
  const out = defaultGarminState();
  if (!isRecord(raw)) return out;
  const dropped = options.dropped || null;
  // A backup is portable data, never a credential or live connection claim.
  if (raw.key != null || raw.apiKey != null || raw.token != null || raw.accessToken != null) {
    dropped?.push({ kind: 'garmin', id: 'credentials', reason: 'credentials are never importable; configure the key on this device' });
  }
  out.syncHealth = raw.syncHealth !== false;
  out.syncActivities = raw.syncActivities !== false;
  out.lastSync = finite(raw.lastSync, 0, 1e15);
  out.historyFrom = DAY_RE.test(String(raw.historyFrom || '')) ? raw.historyFrom : null;
  if (options.preserveConnection === true) {
    out.configured = raw.configured === true;
    out.connected = raw.connected === true;
    out.keyExpiresAt = finite(raw.keyExpiresAt, 0, 1e15);
    out.lastAttemptAt = finite(raw.lastAttemptAt, 0, 1e15);
    out.lastError = cleanString(raw.lastError, 64);
    out.lastAutoAttemptAt = finite(raw.lastAutoAttemptAt, 0, 1e15);
    out.lastAutoSuccessAt = finite(raw.lastAutoSuccessAt, 0, 1e15);
    out.nextAutoSyncAt = finite(raw.nextAutoSyncAt, 0, 1e15);
    out.consecutiveFailures = Math.max(0, Math.min(99, Math.round(finite(raw.consecutiveFailures, 0, 99) || 0)));
    out.lastAutoTrigger = cleanString(raw.lastAutoTrigger, 24);
    const pending = [];
    for (const entry of Array.isArray(raw.pendingRecordings) ? raw.pendingRecordings : []) {
      if (!isRecord(entry)) continue;
      const id = cleanString(entry.id, 120);
      const kind = ['strength', 'run', 'activity'].includes(entry.kind) ? entry.kind : null;
      const weekKey = cleanString(entry.weekKey, 80);
      const day = /^(mon|tue|wed|thu|fri|sat|sun)$/.test(String(entry.day || '')) ? entry.day : null;
      const dateISO = DAY_RE.test(String(entry.dateISO || '')) ? entry.dateISO : null;
      if (!id || !kind || !weekKey || !day || !dateISO) continue;
      pending.push({
        id, kind, weekKey, day,
        sessionId: cleanString(entry.sessionId, 80),
        dateISO,
        startTs: finite(entry.startTs, 0, 1e15),
        finishedAt: finite(entry.finishedAt, 0, 1e15),
        createdAt: finite(entry.createdAt, 0, 1e15),
        attempts: Math.max(0, Math.min(20, Math.round(finite(entry.attempts, 0, 20) || 0))),
        nextCheckAt: finite(entry.nextCheckAt, 0, 1e15),
      });
    }
    out.pendingRecordings = pending.slice(-25);
  }

  const daily = {};
  const dayEntries = Object.entries(isRecord(raw.daily) ? raw.daily : {})
    .filter(([date]) => DAY_RE.test(date))
    .sort(([a], [b]) => b.localeCompare(a))
    .slice(0, GARMIN_MAX_DAYS);
  for (const [date, fields] of dayEntries) {
    if (!isValidDayShape(fields)) continue;
    const clean = {};
    const day = fields;
    for (const [key, field] of [['steps', 'steps'], ['distanceM', 'distance'], ['restingHR', 'restingHR'], ['activeCalories', 'activeCalories'], ['totalCalories', 'totalCalories'], ['stressAvg', 'stress'], ['stressMax', 'stress'], ['moderateIntensityMinutes', 'intensityMinutes'], ['vigorousIntensityMinutes', 'intensityMinutes'], ['intensityMinutes', 'intensityMinutes'], ['hrv', 'hrv'], ['hrvWeeklyAvg', 'hrv'], ['sleepHours', 'sleep'], ['sleepScore', 'sleepScore'], ['bodyBatteryMin', 'bodyBattery'], ['bodyBatteryMax', 'bodyBattery'], ['bodyBatteryAtWake', 'bodyBattery'], ['vo2max', 'vo2max'], ['weightKg', 'weight'], ['bodyFatPct', 'bodyFat'], ['spo2Avg', 'spo2'], ['spo2Min', 'spo2'], ['maxHR', 'restingHR'], ['minHR', 'restingHR']]) {
      const def = garminFieldById(field);
      const value = finite(day[key], def?.min ?? -Infinity, def?.max ?? Infinity);
      if (value != null) clean[key] = value;
    }
    if (Number.isFinite(Number(day.weightTs)) && Number(day.weightTs) > 0) clean.weightTs = Number(day.weightTs);
    if (typeof day.vo2maxSport === 'string') clean.vo2maxSport = day.vo2maxSport.slice(0, 32);
    if (isRecord(day.sleepStages)) {
      const stages = {};
      for (const key of ['deepMin', 'lightMin', 'remMin', 'awakeMin']) {
        const value = finite(day.sleepStages[key], 0, 1440);
        if (value != null) stages[key] = value;
      }
      if (Object.keys(stages).length) clean.sleepStages = stages;
    }
    if (typeof day.hrvStatus === 'string') clean.hrvStatus = day.hrvStatus.slice(0, 24);
    if (typeof day.sleepStart === 'string') clean.sleepStart = day.sleepStart.slice(0, 40);
    if (typeof day.sleepEnd === 'string') clean.sleepEnd = day.sleepEnd.slice(0, 40);
    if (Object.keys(clean).length) daily[date] = clean;
  }
  out.daily = daily;

  const activities = {};
  const activityEntries = Object.entries(isRecord(raw.activities) ? raw.activities : {})
    .filter(([id]) => ACTIVITY_ID_RE.test(id))
    .slice(0, GARMIN_MAX_ACTIVITIES);
  for (const [id, entry] of activityEntries) {
    if (!isRecord(entry)) continue;
    const clean = { id };
    const state = cleanString(entry.state, 32);
    if (state) clean.state = state;
    const recordingId = typeof entry.recordingId === 'string' && /^fit_[0-9a-f]{8,32}$/.test(entry.recordingId) ? entry.recordingId : null;
    if (recordingId) clean.recordingId = recordingId;
    for (const key of ['candidateId', 'candidateActivityId', 'candidateRecordingId', 'candidateKind', 'candidateWeekKey', 'candidateDay', 'candidateSessionId']) {
      const value = typeof entry[key] === 'string' ? cleanString(entry[key], key === 'candidateId' || key === 'candidateActivityId' ? 220 : 160) : null;
      if (value) clean[key] = value;
    }
    for (const key of ['startTs', 'observedStartTs']) {
      const value = finite(entry[key], 0, 1e15);
      if (value) clean[key] = value;
    }
    for (const key of ['durationSec', 'observedDurationSec']) {
      const value = finite(entry[key], 0, 86400 * 7);
      if (value != null) clean[key] = value;
    }
    for (const key of ['distanceM', 'observedDistanceM']) {
      const value = finite(entry[key], 0, 1e8);
      if (value != null) clean[key] = value;
    }
    for (const key of ['activityType', 'activityTypeKey', 'activitySubTypeKey']) {
      const value = cleanString(entry[key], key === 'activityType' ? 40 : 60);
      if (value) clean[key] = value;
    }
    const title = cleanString(entry.title, 120);
    if (title) clean.title = title;
    const lastSeenAt = finite(entry.lastSeenAt, 0, 1e15);
    if (lastSeenAt) clean.lastSeenAt = lastSeenAt;
    const error = cleanString(entry.error, 120);
    if (error) clean.error = error;
    if (typeof entry.sourceDeleted === 'boolean') clean.sourceDeleted = entry.sourceDeleted;
    if (Object.keys(clean).length > 1) activities[id] = clean;
  }
  out.activities = activities;

  const fieldStatus = {};
  for (const field of GARMIN_HEALTH_FIELDS) {
    const status = isRecord(raw.fieldStatus) ? raw.fieldStatus[field.id] : null;
    if (!isRecord(status)) continue;
    fieldStatus[field.id] = {
      days: Math.max(0, Math.round(finite(status.days, 0, 100000) || 0)),
      lastDate: DAY_RE.test(String(status.lastDate || '')) ? status.lastDate : null,
      endpoint: cleanString(status.endpoint, 40) || field.endpoint,
      error: status.error === true,
      updatedAt: finite(status.updatedAt, 0, 1e15),
    };
  }
  out.fieldStatus = fieldStatus;
  return out;
}

/** Canonical field status from a day map (counts real values only). */
function statusForDays(daily, fieldId) {
  const check = {
    steps: (d) => d.steps != null,
    distance: (d) => d.distanceM != null,
    restingHR: (d) => d.restingHR != null,
    hrv: (d) => d.hrv != null,
    sleep: (d) => d.sleepHours != null,
    sleepScore: (d) => d.sleepScore != null,
    sleepStages: (d) => isRecord(d.sleepStages),
    stress: (d) => d.stressAvg != null,
    bodyBattery: (d) => d.bodyBatteryMin != null || d.bodyBatteryMax != null || d.bodyBatteryAtWake != null,
    spo2: (d) => d.spo2Avg != null,
    vo2max: (d) => d.vo2max != null,
    activeCalories: (d) => d.activeCalories != null,
    totalCalories: (d) => d.totalCalories != null,
    intensityMinutes: (d) => d.intensityMinutes != null,
    weight: (d) => d.weightKg != null,
    bodyFat: (d) => d.bodyFatPct != null,
  }[fieldId];
  if (!check) return { days: 0, lastDate: null };
  const dates = Object.keys(daily || {}).filter((date) => isRecord(daily[date]) && check(daily[date])).sort();
  return { days: dates.length, lastDate: dates[dates.length - 1] || null };
}

/**
 * Apply one native Garmin sync result to appState.garmin.
 *
 * Native returns:
 *   { ok, code?, message?, keyExpiresAt?, tokenExpiresAt?, results: [
 *       { endpoint, start?, end?, status, body? }
 *   ] }
 * Each endpoint result is mapped independently. A failed endpoint never erases
 * previously stored readings; it only marks its fields as errored for this run.
 * Re-syncing the same range updates values in place (idempotent by date).
 *
 * @param {any} state
 * @param {any} payload
 * @param {{ now?: number, includeHealth?: boolean }} [options]
 */
export function applyGarminSyncResult(state, payload, options = {}) {
  if (!state || typeof state !== 'object') return { ok: false, reason: 'missing-state' };
  if (!isRecord(state.garmin)) state.garmin = defaultGarminState();
  const g = state.garmin;
  if (!isRecord(g.daily)) g.daily = {};
  if (!isRecord(g.fieldStatus)) g.fieldStatus = {};
  const now = Number.isFinite(options.now) ? Number(options.now) : Date.now();
  const includeHealth = options.includeHealth !== false;
  g.lastAttemptAt = now;

  if (!isRecord(payload)) {
    g.lastError = 'invalid-response';
    return { ok: false, reason: 'invalid-response' };
  }
  if (payload.keyExpiresAt != null && finite(payload.keyExpiresAt, 0, 1e15)) {
    g.keyExpiresAt = Number(payload.keyExpiresAt);
  }
  if (payload.ok === false) {
    g.connected = false;
    g.lastError = cleanString(payload.code, 64) || 'sync-failed';
    return { ok: false, reason: g.lastError, message: cleanString(payload.message, 200) || '' };
  }

  const results = Array.isArray(payload.results) ? payload.results : [];
  const endpointStatus = new Map();
  const merged = {};
  let healthDaysTouched = 0;
  /** @type {any} */ let activitiesPayload = null;

  const mappers = {
    dailySummaries: mapDailySummaries,
    steps: mapStepsStats,
    stress: mapStress,
    sleepSummaries: mapSleepSummaries,
    hrvSummaries: mapHrvSummaries,
    bodyBattery: mapBodyBattery,
    vo2max: mapVo2Max,
    weight: mapWeight,
    dailyHeartRate: mapDailyHeartRate,
    spo2: mapSpo2,
  };

  for (const result of results) {
    if (!isRecord(result)) continue;
    const endpoint = cleanString(result.endpoint, 40) || '';
    const ok = result.status == null ? true : (Number(result.status) >= 200 && Number(result.status) < 300);
    if (!endpointStatus.has(endpoint)) endpointStatus.set(endpoint, { ok: true, error: false });
    if (!ok) {
      endpointStatus.set(endpoint, { ok: false, error: true });
      if (endpoint === 'activities' || endpoint === 'activityDetail') continue;
      continue;
    }
    if (endpoint === 'activities') {
      activitiesPayload = parseBody(result.body);
      continue;
    }
    const mapper = mappers[endpoint];
    if (!mapper) continue;
    const mapped = mapper(result.body);
    mergeDayMaps(merged, mapped);
  }

  if (includeHealth && Object.keys(merged).length) {
    healthDaysTouched = mergeDayMaps(g.daily, merged);
    // Bounded retention: keep the most recent GARMIN_MAX_DAYS dates only.
    const dates = Object.keys(g.daily).filter((date) => DAY_RE.test(date)).sort();
    if (dates.length > GARMIN_MAX_DAYS) {
      for (const date of dates.slice(0, dates.length - GARMIN_MAX_DAYS)) delete g.daily[date];
    }
  }

  // Per-field status: a failed endpoint marks its fields errored even though
  // previously stored readings remain available (nothing is deleted).
  for (const field of GARMIN_HEALTH_FIELDS) {
    const counts = statusForDays(g.daily, field.id);
    const endpointState = endpointStatus.get(field.endpoint);
    const hadEndpoint = endpointState != null;
    const endpointErrored = hadEndpoint && endpointState.ok === false;
    g.fieldStatus[field.id] = {
      days: counts.days,
      lastDate: counts.lastDate,
      endpoint: field.endpoint,
      error: endpointErrored,
      updatedAt: now,
    };
  }

  g.lastSync = now;
  g.connected = true;
  g.lastError = null;
  const dates = Object.keys(g.daily).sort();
  if (dates.length) g.historyFrom = dates[0];

  return {
    ok: true,
    healthDaysTouched,
    dailyDays: dates.length,
    activities: activitiesPayload,
    results: results.map((r) => ({ endpoint: r?.endpoint || '', status: r?.status ?? null })),
    fieldStatus: g.fieldStatus,
  };
}

/** Human copy for a Garmin field status row (diagnostics). */
export function describeGarminFieldStatus(fieldId, status) {
  const field = garminFieldById(fieldId);
  if (!status) return { text: 'Not synced yet', tone: 'muted' };
  if (status.error) return { text: 'Last read failed', tone: 'warn' };
  if (status.days > 0) {
    return { text: `${status.days} day${status.days === 1 ? '' : 's'} · latest ${status.lastDate || 'unknown'}`, tone: 'ok' };
  }
  return { text: 'No data returned', tone: 'muted' };
}

/** Decode base64 FIT bytes from the native bridge (browser WebView or Node). */
export function decodeBase64ToBytes(base64) {
  if (typeof base64 !== 'string' || !base64) throw new Error('empty-fit');
  if (typeof atob === 'function') {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }
  const nodeBuffer = /** @type {any} */ (globalThis).Buffer;
  if (typeof nodeBuffer !== 'undefined') return new Uint8Array(nodeBuffer.from(base64, 'base64'));
  throw new Error('base64-unavailable');
}

// Keep an explicit export so callers can assert this module never accepts
// credential material into app state.
export const GARMIN_CREDENTIAL_KEYS = Object.freeze(['apiKey', 'key', 'token', 'accessToken']);

// Suppress unused helper lint without changing runtime behaviour.
export { dateOf as _garminDateOf };
