// @ts-check
// =============================================================================
// CONNECTED HEALTH SOURCES — one reader over provider-specific stores
//
// Garmin Connect Personal API data (state.garmin.daily) and Android Health
// Connect data (state.healthConnect.*) remain stored separately with their real
// provenance. This module is the ONE reader that selects a current reading per
// metric and date, labels its source, and reports conflicts/staleness honestly.
//
// Rules:
//   • Never average two providers into a synthetic measurement.
//   • Garmin Connect is the preferred wearable source when it has a reading for
//     the date; Health Connect is the fallback (it often carries Garmin data on
//     Android too, so preferring the direct provider avoids double counting).
//   • Missing data is null, never zero. Stale data is reported with its age.
//   • Conflicts are surfaced to diagnostics/recovery copy, not silently hidden.
//
// PURE. No DOM, no state mutation.
// =============================================================================
import { addDaysISO, localDayKey, todayKey } from '../dates.js';

export const HEALTH_SOURCE_LABELS = Object.freeze({
  garmin: 'Garmin Connect',
  'health-connect': 'Health Connect',
  self: 'Wellness check-in',
});

export const HEALTH_SOURCE_PRIORITY = Object.freeze(['garmin', 'health-connect']);

const DAY_MS = 86400000;

function cookieDate(value) {
  if (typeof value !== 'string') return null;
  const match = value.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : null;
}

function finite(value) {
  if (value == null || value === '' || typeof value === 'boolean') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Metric extraction rules. Each returns a finite plausible value or null. */
const METRIC_RULES = Object.freeze({
  steps: {
    label: 'Steps', unit: 'steps',
    garmin: (d) => finite(d?.steps),
    hc: (e) => finite(e?.value ?? e?.count),
    tolerance: (a, b) => Math.max(1000, Math.max(a, b) * 0.15),
  },
  distanceKm: {
    label: 'Distance', unit: 'km',
    garmin: (d) => finite(d?.distanceM) != null ? Number(d.distanceM) / 1000 : null,
    hc: (e) => finite(e?.km ?? (e?.meters != null ? Number(e.meters) / 1000 : null)),
    tolerance: (a, b) => Math.max(0.5, Math.max(a, b) * 0.1),
  },
  restingHR: {
    label: 'Resting heart rate', unit: 'bpm',
    garmin: (d) => finite(d?.restingHR),
    hc: (e) => finite(e?.bpm ?? e?.value),
    tolerance: (a, b) => Math.max(3, Math.max(a, b) * 0.05),
  },
  hrv: {
    label: 'HRV', unit: 'ms',
    garmin: (d) => finite(d?.hrv),
    hc: (e) => finite(e?.rmssd ?? e?.value),
    tolerance: (a, b) => Math.max(5, Math.max(a, b) * 0.15),
  },
  sleepHours: {
    label: 'Sleep', unit: 'hours',
    garmin: (d) => finite(d?.sleepHours),
    hc: (e) => {
      const hours = finite(e?.totalHours ?? e?.hours);
      if (hours != null) return hours;
      const ms = finite(e?.durationMs);
      return ms != null ? ms / 3600000 : null;
    },
    tolerance: (a, b) => Math.max(0.75, Math.max(a, b) * 0.12),
  },
  sleepScore: {
    label: 'Sleep score', unit: 'score',
    garmin: (d) => finite(d?.sleepScore),
    hc: () => null,
    tolerance: (a, b) => Math.max(8, Math.max(a, b) * 0.12),
  },
  activeCalories: {
    label: 'Active calories', unit: 'kcal',
    garmin: (d) => finite(d?.activeCalories),
    hc: (e) => finite(e?.value ?? e?.kcal),
    tolerance: (a, b) => Math.max(80, Math.max(a, b) * 0.2),
  },
  intensityMinutes: {
    label: 'Intensity minutes', unit: 'min',
    garmin: (d) => finite(d?.intensityMinutes),
    hc: () => null,
    tolerance: (a, b) => Math.max(10, Math.max(a, b) * 0.2),
  },
  stressAvg: {
    label: 'Stress', unit: 'score',
    garmin: (d) => finite(d?.stressAvg),
    hc: () => null,
    tolerance: (a, b) => Math.max(8, Math.max(a, b) * 0.15),
  },
  bodyBatteryMin: {
    label: 'Body Battery low', unit: 'score',
    garmin: (d) => finite(d?.bodyBatteryMin),
    hc: () => null,
    tolerance: (a, b) => Math.max(8, Math.max(a, b) * 0.15),
  },
  bodyBatteryMax: {
    label: 'Body Battery high', unit: 'score',
    garmin: (d) => finite(d?.bodyBatteryMax),
    hc: () => null,
    tolerance: (a, b) => Math.max(8, Math.max(a, b) * 0.15),
  },
  spo2: {
    label: 'Pulse oxygen', unit: '%',
    garmin: (d) => finite(d?.spo2Avg),
    hc: () => null,
    tolerance: (a, b) => Math.max(2, Math.max(a, b) * 0.03),
  },
  vo2max: {
    label: 'VO₂ max', unit: 'mL/kg/min',
    garmin: (d) => finite(d?.vo2max),
    hc: () => null,
    tolerance: (a, b) => Math.max(2, Math.max(a, b) * 0.08),
  },
  weightKg: {
    label: 'Weight', unit: 'kg',
    garmin: (d) => finite(d?.weightKg),
    hc: (e) => finite(e?.kg ?? e?.value),
    tolerance: (a, b) => Math.max(0.8, Math.max(a, b) * 0.03),
  },
  bodyFatPct: {
    label: 'Body fat', unit: '%',
    garmin: (d) => finite(d?.bodyFatPct),
    hc: (e) => finite(e?.pct ?? e?.value),
    tolerance: (a, b) => Math.max(2, Math.max(a, b) * 0.1),
  },
});

export function healthMetricRule(metric) {
  return METRIC_RULES[String(metric || '')] || null;
}

function healthConnectSeriesFor(hc, metric) {
  const key = {
    steps: 'steps', distanceKm: 'distance', restingHR: 'restingHR', hrv: 'hrv',
    sleepHours: 'sleep', sleepScore: 'sleepScore', activeCalories: 'activeCalories',
    intensityMinutes: 'intensityMinutes', stressAvg: 'stress', bodyBatteryMin: 'bodyBattery',
    bodyBatteryMax: 'bodyBattery', spo2: 'spo2', vo2max: 'vo2max', weightKg: 'weight', bodyFatPct: 'weight',
  }[metric];
  const list = key ? hc?.[key] : null;
  return Array.isArray(list) ? list : [];
}

/**
 * Return raw readings for one metric, one row per (date, source), including
 * provider alternatives. `preferred` picks the merged entry value but all
 * alternatives stay inspectable for conflict/diagnostic handling.
 */
export function collectHealthReadings(state, metric, options = {}) {
  const rule = healthMetricRule(metric);
  if (!rule) return [];
  const today = localDayKey(options.todayISO || todayKey());
  const days = Number.isFinite(Number(options.days)) ? Math.max(1, Math.round(Number(options.days))) : 400;
  const cutoff = addDaysISO(today, -(days - 1));
  /** @type {Map<string, any>} */
  const byDate = new Map();

  const garminDaily = state?.garmin?.daily;
  if (garminDaily && typeof garminDaily === 'object' && !Array.isArray(garminDaily)) {
    for (const [date, day] of Object.entries(garminDaily)) {
      const d = cookieDate(date);
      if (!d || d < cutoff || d > today) continue;
      const value = rule.garmin(day);
      if (value == null) continue;
      const entry = byDate.get(d) || { date: d, readings: {} };
      entry.readings.garmin = { value, source: 'garmin', sourceLabel: HEALTH_SOURCE_LABELS.garmin };
      byDate.set(d, entry);
    }
  }

  for (const raw of healthConnectSeriesFor(state?.healthConnect || {}, metric)) {
    const d = cookieDate(raw?.date);
    if (!d || d < cutoff || d > today) continue;
    const value = rule.hc(raw);
    if (value == null) continue;
    const entry = byDate.get(d) || { date: d, readings: {} };
    const sourceLabel = typeof raw?.source === 'string' && raw.source.trim()
      ? `${HEALTH_SOURCE_LABELS['health-connect']} · ${raw.source.trim().slice(0, 60)}`
      : HEALTH_SOURCE_LABELS['health-connect'];
    entry.readings['health-connect'] = { value, source: 'health-connect', sourceLabel, rawSource: raw?.source || null };
    byDate.set(d, entry);
  }

  const configuredPriority = state?.settings?.healthSourcePriority === 'health-connect'
    ? Object.freeze(['health-connect', 'garmin'])
    : HEALTH_SOURCE_PRIORITY;
  const priority = Array.isArray(options.priority) && options.priority.length
    ? options.priority.filter((s) => s === 'garmin' || s === 'health-connect')
    : configuredPriority;
  const out = [];
  for (const entry of [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date))) {
    const primarySource = priority.find((source) => entry.readings[source]) || null;
    if (!primarySource) continue;
    const primary = entry.readings[primarySource];
    const alternatives = Object.entries(entry.readings)
      .filter(([source]) => source !== primarySource)
      .map(([source, reading]) => ({ source, ...reading }));
    let conflicting = false;
    let conflictDelta = null;
    for (const alt of alternatives) {
      const delta = Math.abs(Number(primary.value) - Number(alt.value));
      if (delta > rule.tolerance(Number(primary.value), Number(alt.value))) {
        conflicting = true;
        conflictDelta = Math.max(conflictDelta ?? 0, Math.round(delta * 100) / 100);
      }
    }
    out.push({
      date: entry.date,
      value: Number(primary.value),
      source: primary.source,
      sourceLabel: primary.sourceLabel,
      alternatives,
      conflicting,
      conflictDelta,
    });
  }
  return out;
}

/** Merged ascending series [{date, value, source, sourceLabel, conflicts...}]. */
export function healthSeries(state, metric, options = {}) {
  return collectHealthReadings(state, metric, options);
}

/** Latest reading with explicit freshness (never conflates stale with zero). */
export function latestHealthReading(state, metric, options = {}) {
  const today = localDayKey(options.todayISO || todayKey());
  const maxAgeDays = Number.isFinite(Number(options.maxAgeDays)) ? Number(options.maxAgeDays) : 2;
  const rows = healthSeries(state, metric, { ...options, days: options.days || 14 });
  const latest = rows.length ? rows[rows.length - 1] : null;
  if (!latest) return { value: null, date: null, source: null, sourceLabel: null, ageDays: null, status: 'missing', stale: false };
  const todayMs = Date.parse(`${today}T12:00:00Z`);
  const dateMs = Date.parse(`${latest.date}T12:00:00Z`);
  const ageDays = Number.isFinite(todayMs) && Number.isFinite(dateMs) ? Math.max(0, Math.round((todayMs - dateMs) / DAY_MS)) : null;
  const stale = ageDays != null && ageDays > maxAgeDays;
  return {
    ...latest,
    ageDays,
    stale,
    status: stale ? 'stale' : 'current',
  };
}

/** Count source switches in a series (diagnostic for baseline re-baselining). */
export function sourceSwitchCount(rows) {
  let switches = 0;
  for (let i = 1; i < (rows || []).length; i += 1) {
    if (rows[i].source !== rows[i - 1].source) switches += 1;
  }
  return switches;
}

/** Diagnostics model: every supported metric, its latest reading, count,
 * sources, conflicts and freshness. Used by Connected services and the
 * sanitized diagnostic export. */
export function buildConnectedHealthSummary(state, options = {}) {
  const today = localDayKey(options.todayISO || todayKey());
  const metrics = [];
  for (const [id, rule] of Object.entries(METRIC_RULES)) {
    const rows = healthSeries(state, id, { todayISO: today, days: 400 });
    const latest = latestHealthReading(state, id, { todayISO: today, days: 14, maxAgeDays: 2 });
    const sources = [...new Set(rows.map((row) => row.source))];
    const conflictDays = rows.filter((row) => row.conflicting).length;
    const switches = sourceSwitchCount(rows);
    metrics.push({
      id,
      label: rule.label,
      unit: rule.unit,
      readings: rows.length,
      latestValue: latest.value,
      latestDate: latest.date,
      latestSource: latest.source,
      latestSourceLabel: latest.sourceLabel,
      freshness: latest.status,
      ageDays: latest.ageDays,
      sources,
      conflictDays,
      sourceSwitches: switches,
    });
  }
  return { today, metrics };
}

export function formatHealthValue(metric, value) {
  if (value == null || !Number.isFinite(Number(value))) return '—';
  const n = Number(value);
  if (metric === 'sleepHours') return `${n.toFixed(1)} h`;
  if (metric === 'steps') return Math.round(n).toLocaleString('en-AU');
  if (metric === 'distanceKm') return `${n.toFixed(2)} km`;
  if (metric === 'weightKg') return `${n.toFixed(1)} kg`;
  if (metric === 'restingHR') return `${Math.round(n)} bpm`;
  if (metric === 'hrv') return `${Math.round(n)} ms`;
  if (metric === 'spo2' || metric === 'bodyFatPct') return `${Math.round(n)}%`;
  if (metric === 'vo2max') return `${n.toFixed(1)}`;
  if (metric === 'activeCalories' || metric === 'totalCalories') return `${Math.round(n)} kcal`;
  return `${Math.round(n * 10) / 10}`;
}
