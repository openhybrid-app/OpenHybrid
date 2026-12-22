// @ts-check
// =============================================================================
// CONNECTED HEALTH DIAGNOSTICS (js/health/connected-diagnostics.js)
//
// Pure builder for the privacy-safe Connected services diagnostics screen and
// sanitized JSON export. It reports what was actually received:
// provider connection metadata, per-field availability/counts/latest dates,
// sources, freshness, conflicts, sync outcomes and understandable errors.
//
// The export deliberately excludes credentials, tokens, raw provider payloads,
// activity titles/notes, exact GPS coordinates/routes and stored sensor streams.
// It never invents a value for a missing provider field.
// =============================================================================
import { HEALTH_FIELDS, normalizeSyncFields } from './health-fields.js';
import {
  GARMIN_HEALTH_FIELDS, describeGarminFieldStatus, GARMIN_SOURCE,
} from './garmin-model.js';
import {
  buildConnectedHealthSummary, formatHealthValue,
} from './health-sources.js';
import { localDayKey, todayKey } from '../dates.js';

const DAY_MS = 86400000;

function asRecord(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function daysBetween(dateA, dateB) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateA || '')) || !/^\d{4}-\d{2}-\d{2}$/.test(String(dateB || ''))) return null;
  const a = Date.parse(`${dateA}T12:00:00Z`);
  const b = Date.parse(`${dateB}T12:00:00Z`);
  return Number.isFinite(a) && Number.isFinite(b) ? Math.max(0, Math.round((b - a) / DAY_MS)) : null;
}

function sourceCountsFromSeries(rows) {
  const counts = {};
  for (const row of Array.isArray(rows) ? rows : []) {
    const source = String(row?.sourceLabel || row?.source || 'Unknown');
    counts[source] = (counts[source] || 0) + 1;
  }
  return Object.entries(counts).map(([source, readings]) => ({ source, readings }));
}

function healthConnectFieldRows(state, today) {
  const hc = asRecord(state?.healthConnect);
  const seriesByField = {
    steps: Array.isArray(hc.steps) ? hc.steps : [],
    restingHR: Array.isArray(hc.restingHR) ? hc.restingHR : [],
    hrv: Array.isArray(hc.hrv) ? hc.hrv : [],
    sleep: Array.isArray(hc.sleep) ? hc.sleep : [],
  };
  const fieldStatus = asRecord(hc.fieldStatus);
  const collected = buildConnectedHealthSummary(state, { todayISO: today }).metrics;
  return HEALTH_FIELDS.map((field) => {
    const status = asRecord(fieldStatus[field.id]);
    const series = seriesByField[field.id] || [];
    const dates = series.map((entry) => String(entry?.date || '')).filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date)).sort();
    const latestDate = dates.length ? dates[dates.length - 1] : null;
    const summary = collected.find((metric) => {
      if (field.id === 'steps') return metric.id === 'steps';
      if (field.id === 'restingHR') return metric.id === 'restingHR';
      if (field.id === 'hrv') return metric.id === 'hrv';
      if (field.id === 'sleep') return metric.id === 'sleepHours';
      return false;
    });
    const latest = series.length
      ? [...series].filter((entry) => entry && (entry.date || entry.value != null)).sort((a, b) => String(b?.date || '').localeCompare(String(a?.date || '')))[0]
      : null;
    const sourceList = [...new Set(series.map((entry) => (typeof entry?.source === 'string' && entry.source.trim() ? entry.source.trim() : 'unknown')).filter(Boolean))];
    const value = latest
      ? (field.id === 'steps' ? latest.value ?? latest.count
        : field.id === 'restingHR' ? latest.bpm ?? latest.value
          : field.id === 'hrv' ? latest.rmssd ?? latest.value
            : latest.totalHours ?? latest.hours ?? null)
      : null;
    return {
      provider: 'health-connect',
      id: field.id,
      label: field.label,
      selected: normalizeSyncFields(hc.syncFields)[field.id],
      permission: status.permission || (hc.connected ? 'unknown' : 'not-requested'),
      connected: hc.connected === true,
      error: status.error === true,
      errorCode: status.error ? 'read-error' : null,
      readings: series.length,
      latestDate,
      lastReportedDate: status.lastDate || null,
      ageDays: latestDate ? daysBetween(latestDate, today) : null,
      sources: sourceList,
      sourceCounts: sourceCountsFromSeries(series),
      latestValue: value,
      latestValueLabel: field.id === 'sleep' ? formatHealthValue('sleepHours', value) : '',
      freshness: summary ? summary.freshness : (latestDate ? 'stale' : 'missing'),
      conflictDays: summary ? summary.conflictDays : 0,
    };
  });
}

function garminFieldRows(state) {
  const g = asRecord(state?.garmin);
  const fieldStatus = asRecord(g.fieldStatus);
  const statusByDate = {};
  for (const [date, day] of Object.entries(asRecord(g.daily))) {
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    statusByDate[date] = day;
  }
  const dates = Object.keys(statusByDate).sort();
  const latestDateAny = dates.length ? dates[dates.length - 1] : null;
  return GARMIN_HEALTH_FIELDS.map((field) => {
    const status = asRecord(fieldStatus[field.id]);
    const exists = {
      steps: (d) => d.steps != null,
      distance: (d) => d.distanceM != null,
      restingHR: (d) => d.restingHR != null,
      hrv: (d) => d.hrv != null,
      sleep: (d) => d.sleepHours != null,
      sleepScore: (d) => d.sleepScore != null,
      sleepStages: (d) => !!d.sleepStages,
      stress: (d) => d.stressAvg != null,
      bodyBattery: (d) => d.bodyBatteryMin != null || d.bodyBatteryMax != null || d.bodyBatteryAtWake != null,
      spo2: (d) => d.spo2Avg != null,
      vo2max: (d) => d.vo2max != null,
      activeCalories: (d) => d.activeCalories != null,
      totalCalories: (d) => d.totalCalories != null,
      intensityMinutes: (d) => d.intensityMinutes != null,
      weight: (d) => d.weightKg != null,
      bodyFat: (d) => d.bodyFatPct != null,
    }[field.id];
    const matching = exists ? dates.filter((date) => exists(statusByDate[date])) : [];
    const latestDate = matching.length ? matching[matching.length - 1] : null;
    const latest = latestDate ? statusByDate[latestDate] : null;
    const error = status.error === true;
    return {
      provider: 'garmin',
      id: field.id,
      label: field.label,
      endpoint: field.endpoint,
      connected: g.connected === true,
      configured: g.configured === true || g.connected === true,
      error,
      errorCode: error ? 'endpoint-read-error' : null,
      readings: matching.length,
      latestDate,
      ageDays: latestDate ? daysBetween(latestDate, latestDateAny || latestDate) : null,
      freshness: latestDate ? 'stored' : 'missing',
      latestValue: latest && exists ? (field.id === 'sleep' ? latest.sleepHours : latest[{
        steps: 'steps', distance: 'distanceM', restingHR: 'restingHR', hrv: 'hrv', sleepScore: 'sleepScore',
        stress: 'stressAvg', bodyBattery: 'bodyBatteryMax', spo2: 'spo2Avg', vo2max: 'vo2max',
        activeCalories: 'activeCalories', totalCalories: 'totalCalories', intensityMinutes: 'intensityMinutes',
        weight: 'weightKg', bodyFat: 'bodyFatPct', sleepStages: 'sleepStages',
      }[field.id]]) : null,
      statusText: describeGarminFieldStatus(field.id, { ...status, days: matching.length, lastDate: latestDate, error }).text,
    };
  });
}

/**
 * Build the local diagnostics model. `native` may include the native Garmin
 * bridge status and Health Connect background cache metadata; only safe fields
 * are copied.
 */
export function buildConnectedDiagnostics(state, options = {}) {
  const today = localDayKey(options.todayISO || todayKey());
  const now = Number.isFinite(options.now) ? options.now : Date.now();
  const g = asRecord(state?.garmin);
  const hc = asRecord(state?.healthConnect);
  const garminBridge = options.garminBridge || { availability: g.connected ? 'AVAILABLE' : 'UNKNOWN', ok: null };
  const nativeGarmin = asRecord(options.garminNative);
  const hcBackground = asRecord(options.healthConnectBackground || hc.background);

  const sourceSummary = buildConnectedHealthSummary(state, { todayISO: today });
  const activityMeta = asRecord(g.activities);
  const activityStates = {};
  for (const meta of Object.values(activityMeta)) {
    const key = String(asRecord(meta).state || 'unknown');
    activityStates[key] = (activityStates[key] || 0) + 1;
  }
  const errorReasons = {};
  for (const meta of Object.values(activityMeta)) {
    const error = asRecord(meta).error;
    if (typeof error === 'string' && error) errorReasons[error] = (errorReasons[error] || 0) + 1;
  }
  const reviewItems = Object.values(activityMeta)
    .filter((meta) => asRecord(meta).state === 'needs-review')
    .map((meta) => ({
      id: String(meta.id || ''),
      title: typeof meta.title === 'string' ? meta.title : 'Garmin activity',
      activityType: typeof meta.activityType === 'string' ? meta.activityType : 'other',
      startTs: Number.isFinite(Number(meta.startTs)) ? Number(meta.startTs) : null,
      candidateId: typeof meta.candidateId === 'string' ? meta.candidateId : null,
    }));
  const sourceDeletedCount = Object.values(activityMeta).filter((meta) => asRecord(meta).sourceDeleted === true || asRecord(meta).state === 'source-deleted').length;

  return {
    generatedAt: now,
    today,
    appVersion: options.appVersion || '',
    buildId: options.buildId || '',
    providers: {
      garmin: {
        availability: garminBridge.availability || 'UNKNOWN',
        bridgeOk: garminBridge.ok,
        source: GARMIN_SOURCE,
        configured: nativeGarmin.configured === true || g.configured === true,
        connected: g.connected === true,
        lastSync: Number.isFinite(Number(g.lastSync)) ? Number(g.lastSync) : null,
        lastAttemptAt: Number.isFinite(Number(g.lastAttemptAt)) ? Number(g.lastAttemptAt) : null,
        lastError: typeof g.lastError === 'string' ? g.lastError : null,
        storedDays: Object.keys(asRecord(g.daily)).length,
        historyFrom: typeof g.historyFrom === 'string' ? g.historyFrom : null,
        activitiesTracked: Object.keys(activityMeta).length,
        activityStates,
        errorReasons,
        sourceDeletedCount,
        healthFields: garminFieldRows(state),
        reviewItems,
      },
      healthConnect: {
        available: options.healthConnectAvailable === true,
        availability: options.healthConnectAvailability || 'UNKNOWN',
        connected: hc.connected === true,
        lastSync: Number.isFinite(Number(hc.lastSync)) ? Number(hc.lastSync) : null,
        background: {
          syncedAt: typeof hcBackground.syncedAt === 'string' ? hcBackground.syncedAt : null,
          grantedFields: Array.isArray(hcBackground.grantedFields) ? hcBackground.grantedFields.filter((f) => typeof f === 'string') : [],
          fieldCount: Number(hcBackground.fieldCount) || 0,
        },
        healthFields: healthConnectFieldRows(state, today),
      },
    },
    unifiedFields: sourceSummary.metrics.map((metric) => ({
      id: metric.id,
      label: metric.label,
      unit: metric.unit,
      readings: metric.readings,
      latestDate: metric.latestDate,
      latestSource: metric.latestSource,
      latestSourceLabel: metric.latestSourceLabel,
      latestValue: metric.latestValue,
      freshness: metric.freshness,
      ageDays: metric.ageDays,
      sources: metric.sources,
      conflictDays: metric.conflictDays,
      sourceSwitches: metric.sourceSwitches,
    })),
  };
}

/** Remove values, identifiers, titles, coordinates and raw content from an
 * export. Keeps only the availability/timestamp/count/source/error facts the
 * owner needs to diagnose a connection. */
export function sanitizeDiagnosticsExport(diagnostics) {
  const d = asRecord(diagnostics);
  const providers = asRecord(d.providers);
  const garmin = asRecord(providers.garmin);
  const hc = asRecord(providers.healthConnect);
  const stripField = (field) => {
    const f = asRecord(field);
    return {
      provider: f.provider,
      id: f.id,
      label: f.label,
      ...(f.endpoint ? { endpoint: f.endpoint } : {}),
      connected: f.connected === true,
      ...(f.configured != null ? { configured: f.configured === true } : {}),
      ...(f.selected != null ? { selected: f.selected === true } : {}),
      ...(f.permission ? { permission: f.permission } : {}),
      error: f.error === true,
      ...(f.errorCode ? { errorCode: f.errorCode } : {}),
      readings: Number(f.readings) || 0,
      latestDate: typeof f.latestDate === 'string' ? f.latestDate : null,
      ...(f.lastReportedDate ? { lastReportedDate: f.lastReportedDate } : {}),
      ...(f.ageDays != null ? { ageDays: Number(f.ageDays) || 0 } : {}),
      ...(f.freshness ? { freshness: f.freshness } : {}),
      ...(f.statusText ? { statusText: f.statusText } : {}),
      ...(Array.isArray(f.sourceCounts) ? { sourceCounts: f.sourceCounts.map((entry) => ({ source: String(entry?.source || ''), readings: Number(entry?.readings) || 0 })) } : {}),
      ...(Array.isArray(f.sources) ? { sources: f.sources.map((entry) => typeof entry === 'string' ? entry : String(entry?.source || '')) } : {}),
    };
  };
  return {
    kind: 'openhybrid-connected-health-diagnostics',
    version: 1,
    generatedAt: d.generatedAt || null,
    today: d.today || null,
    appVersion: d.appVersion || '',
    buildId: d.buildId || '',
    providers: {
      garmin: {
        availability: garmin.availability || 'UNKNOWN',
        bridgeOk: garmin.bridgeOk === true ? true : (garmin.bridgeOk === false ? false : null),
        source: GARMIN_SOURCE,
        configured: garmin.configured === true,
        connected: garmin.connected === true,
        lastSync: garmin.lastSync || null,
        lastAttemptAt: garmin.lastAttemptAt || null,
        lastError: typeof garmin.lastError === 'string' ? garmin.lastError : null,
        storedDays: Number(garmin.storedDays) || 0,
        historyFrom: typeof garmin.historyFrom === 'string' ? garmin.historyFrom : null,
        activitiesTracked: Number(garmin.activitiesTracked) || 0,
        activityStates: Object.fromEntries(Object.entries(asRecord(garmin.activityStates)).map(([k, v]) => [k, Number(v) || 0])),
        errorReasons: Object.fromEntries(Object.entries(asRecord(garmin.errorReasons)).map(([k, v]) => [String(k).slice(0, 80), Number(v) || 0])),
        sourceDeletedCount: Number(garmin.sourceDeletedCount) || 0,
        healthFields: (Array.isArray(garmin.healthFields) ? garmin.healthFields : []).map(stripField),
      },
      healthConnect: {
        available: hc.available === true,
        availability: hc.availability || 'UNKNOWN',
        connected: hc.connected === true,
        lastSync: hc.lastSync || null,
        background: {
          syncedAt: asRecord(hc.background).syncedAt || null,
          grantedFields: Array.isArray(asRecord(hc.background).grantedFields) ? asRecord(hc.background).grantedFields : [],
          fieldCount: Number(asRecord(hc.background).fieldCount) || 0,
        },
        healthFields: (Array.isArray(hc.healthFields) ? hc.healthFields : []).map(stripField),
      },
    },
    unifiedFields: (Array.isArray(d.unifiedFields) ? d.unifiedFields : []).map((field) => {
      const f = asRecord(field);
      return {
        id: f.id,
        label: f.label,
        unit: f.unit,
        readings: Number(f.readings) || 0,
        latestDate: typeof f.latestDate === 'string' ? f.latestDate : null,
        latestSource: f.latestSource || null,
        latestSourceLabel: f.latestSourceLabel || null,
        freshness: f.freshness || 'missing',
        ageDays: f.ageDays != null ? Number(f.ageDays) || 0 : null,
        sources: Array.isArray(f.sources) ? f.sources : [],
        conflictDays: Number(f.conflictDays) || 0,
        sourceSwitches: Number(f.sourceSwitches) || 0,
      };
    }),
  };
}

/** Render-friendly text for an error code (never exposes raw payloads). */
export function describeProviderError(code) {
  const text = String(code || '');
  return ({
    'not-configured': 'No Garmin Personal API key is saved on this device.',
    'key-rejected': 'Garmin rejected the saved key. Create a new key in Garmin Connect and reconnect.',
    'invalid-token': 'Garmin returned an unexpected token response. Reconnect with a new Personal API key.',
    'network-error': 'Could not reach Garmin Connect. Check the internet connection and retry.',
    timeout: 'Garmin Connect did not respond in time. Retry when the connection is stable.',
    'rate-limited': 'Garmin limited requests for now. Wait a few minutes before syncing again.',
    'provider-unavailable': 'Garmin Connect is temporarily unavailable. Try again later.',
    'not-found': 'The requested Garmin activity file was not found.',
    'download-failed': 'The original Garmin activity file could not be downloaded.',
    'no-fit-in-archive': 'The Garmin download did not contain a FIT activity file.',
    'fit-unreadable': 'The downloaded FIT file could not be read.',
    'storage-error': 'The key could not be stored securely on this device.',
    'storage-keystore-unavailable': 'Android secure storage is unavailable on this device. Reconnect after restarting the device.',
    'storage-key-generation-failed': 'Android could not create the secure storage key on this device. Reconnect and try again.',
    'storage-key-missing': 'The saved Garmin credential could not be unlocked on this device. Save the key again.',
    'storage-encryption-failed': 'The Garmin credential could not be encrypted on this device. Reconnect and try again.',
    'storage-iv-unavailable': 'Android could not generate a secure encryption value on this device. Reconnect and try again.',
    'storage-decryption-failed': 'The saved Garmin credential could not be decrypted on this device. Save the key again.',
    'storage-preferences-read-failed': 'The saved Garmin credential could not be read on this device. Reconnect and try again.',
    'storage-preferences-write-failed': 'The Garmin credential could not be saved on this device. Check free storage and reconnect.',
    'storage-clear-failed': 'Garmin credentials could not be fully removed from this device. Try disconnecting again.',
    'token-storage-error': 'The Garmin key was saved, but the login token could not be cached securely. Reconnect to try again.',
    'disconnect-failed': 'Garmin credentials could not be fully removed from this device. Try disconnecting again.',
    'invalid-key': 'That key format is not valid. Paste the Personal API key from Garmin Connect.',
    'bridge-unavailable': 'Garmin Connect sync requires the personal Android build on this device.',
    'sync-in-progress': 'A Garmin sync is already running.',
    'sync-failed': 'Garmin sync failed. Check the connection and retry.',
    'import-failed': 'The Garmin activity could not be saved on this device.',
    'permissions-denied': 'Health Connect permission was not granted.',
    'permissions-revoked': 'Health Connect permissions were revoked. Reconnect to resume syncing.',
    'read-error': 'Health Connect could not read this field. Check its permission and try again.',
    'endpoint-read-error': 'Garmin did not return this field on the last sync. Try again later.',
    'key-expired': 'The saved Garmin key is no longer accepted. Create a new key and reconnect.',
  }[text] || (text ? `Sync issue: ${text}` : 'No error recorded.'));
}
