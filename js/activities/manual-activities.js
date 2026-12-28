// @ts-check
// =============================================================================
// MANUAL ACTIVITIES (js/activities/manual-activities.js)
//
// Lightweight, local-only activity records for non-strength sessions: walking,
// cycling, cardio, HIIT, F45/functional, sport, motocross/enduro, mobility,
// recovery and custom activities. Stored additively in `state.manualActivities`
// (schema v23), never in strength `weeks` sets or Garmin recording objects.
// They flow through the ONE History row model and contribute one canonical
// activity row to training-load/analytics consumers.
// =============================================================================
import { localDayKey } from '../dates.js';
import { secureRandomSuffix } from '../util/secure-id.js';
import {
  ACTIVITY_TYPES, activityTypeDefinition, activityTypeIconName, activityTypeLabel,
  normalizeActivityType, normalizeActivitySubtype, activitySubtypeLabel,
} from './classification.js';
import { activityTitleDetails, getCustomActivityTitle, resolveActivityTitle } from './titles.js';
import { displayWeightString } from '../metrics/weight-unit.js';

export const MANUAL_ACTIVITY_TYPES = Object.freeze(Object.keys(ACTIVITY_TYPES).filter((id) => id !== 'strength'));

function clone(value) {
  return value == null ? value : JSON.parse(JSON.stringify(value));
}

function numberOrNull(value, lo = null, hi = null, decimals = 0) {
  if (value == null || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  let out = decimals > 0 ? Math.round(n * 10 ** decimals) / 10 ** decimals : Math.round(n);
  if (lo != null) out = Math.max(lo, out);
  if (hi != null) out = Math.min(hi, out);
  return out;
}

function normalizeClock(value) {
  const text = String(value ?? '').trim();
  if (!text) return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(text);
  if (!m) return null;
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

/** Normalize a manual activity draft; returns { ok, activity|error }. */
export function normalizeManualActivity(input, existing = null) {
  const source = input && typeof input === 'object' ? input : {};
  const activityType = normalizeActivityType(source.activityType || existing?.activityType || 'other');
  if (activityType === 'strength') return { ok: false, error: 'Use Start Workout for strength sessions.' };
  const localDate = localDayKey(source.localDate || existing?.localDate || new Date());
  if (!localDate) return { ok: false, error: 'Choose a valid date.' };
  const rawDuration = source.durationSec !== undefined ? source.durationSec : existing?.durationSec;
  const durationNumber = Number(rawDuration);
  if (!Number.isFinite(durationNumber) || durationNumber < 1 || durationNumber > 86400) {
    return { ok: false, error: 'Enter a duration between 1 second and 24 hours.' };
  }
  const durationSec = Math.round(durationNumber);
  const distanceM = numberOrNull(source.distanceM !== undefined ? source.distanceM : existing?.distanceM, 0, 1000000, 5);
  const rpe = numberOrNull(source.rpe !== undefined ? source.rpe : existing?.rpe, 1, 10, 1);
  const intensity = ['easy', 'moderate', 'tempo', 'threshold', 'hard', 'max'].includes(String(source.intensity || existing?.intensity || ''))
    ? String(source.intensity || existing?.intensity) : null;
  const notes = String(source.notes !== undefined ? source.notes : (existing?.notes || '')).slice(0, 1000).trim();
  const label = String(source.label !== undefined ? source.label : (existing?.label || '')).slice(0, 80).trim();
  const subtype = normalizeActivitySubtype(
    source.activitySubtype !== undefined ? source.activitySubtype : existing?.activitySubtype,
  );
  const now = new Date().toISOString();
  return {
    ok: true,
    activity: {
      id: existing?.id || `manual_${Date.now().toString(36)}_${secureRandomSuffix(6)}`,
      activityType,
      localDate,
      startTime: normalizeClock(source.startTime !== undefined ? source.startTime : existing?.startTime) || null,
      durationSec,
      distanceM: distanceM != null ? distanceM : null,
      rpe: rpe != null ? rpe : null,
      intensity,
      ...(subtype ? { activitySubtype: subtype } : {}),
      notes,
      ...(label ? { label } : {}),
      plannedRef: String(source.plannedRef !== undefined ? source.plannedRef : (existing?.plannedRef || '')).slice(0, 160) || null,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
      ...(typeof existing?.linkedRecordingId === 'string' && existing.linkedRecordingId.length <= 100
        ? { linkedRecordingId: existing.linkedRecordingId } : {}),
      source: 'manual',
    },
  };
}

export function manualActivities(state) {
  return Array.isArray(state?.manualActivities) ? state.manualActivities : [];
}

export function findManualActivity(state, id) {
  if (!id) return null;
  return manualActivities(state).find((item) => item?.id === id) || null;
}

/** Add or update a manual activity; returns { ok, activity } or { ok:false,error }. */
export function upsertManualActivity(state, input, id = null) {
  if (!state || typeof state !== 'object') return { ok: false, error: 'State unavailable' };
  if (!Array.isArray(state.manualActivities)) state.manualActivities = [];
  const existing = id ? findManualActivity(state, id) : null;
  if (id && !existing) return { ok: false, error: 'Activity could not be found.' };
  const result = normalizeManualActivity(input, existing);
  if (!result.ok) return result;
  if (existing) {
    const index = state.manualActivities.findIndex((item) => item.id === existing.id);
    state.manualActivities[index] = result.activity;
  } else {
    state.manualActivities.unshift(result.activity);
  }
  return { ok: true, activity: clone(result.activity) };
}

export function deleteManualActivity(state, id) {
  if (!state || !Array.isArray(state.manualActivities)) return null;
  const index = state.manualActivities.findIndex((item) => item?.id === id);
  if (index < 0) return null;
  const [removed] = state.manualActivities.splice(index, 1);
  return clone(removed);
}

export function restoreManualActivity(state, snapshot) {
  if (!state || !snapshot?.id) return false;
  if (!Array.isArray(state.manualActivities)) state.manualActivities = [];
  if (state.manualActivities.some((item) => item.id === snapshot.id)) return false;
  state.manualActivities.push(clone(snapshot));
  return true;
}

/** Stable History row id for a manual activity. */
export function manualActivityRowId(activity) {
  return `manual:${activity?.id || ''}`;
}

export function formatManualDuration(seconds) {
  const n = Math.max(0, Math.round(Number(seconds) || 0));
  const h = Math.floor(n / 3600);
  const m = Math.floor((n % 3600) / 60);
  const s = n % 60;
  if (h) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/** Convert a manual activity into the canonical History row shape. */
export function manualActivityRow(state, activity) {
  if (!activity?.id) return null;
  const type = normalizeActivityType(activity.activityType || 'other');
  const def = activityTypeDefinition(type);
  const unit = state?.settings?.distanceUnit === 'mi' ? 'mi' : 'km';
  const km = activity.distanceM != null ? Number(activity.distanceM) / 1000 : null;
  const distance = km != null && km > 0
    ? (unit === 'mi' ? `${(km * 0.621371).toFixed(2)} mi` : `${km.toFixed(2)} km`)
    : '';
  const distanceMetric = km != null && km > 0 && def.motorized ? `${distance} recorded` : distance;
  const duration = formatManualDuration(activity.durationSec);
  const rpe = activity.rpe != null ? `RPE ${activity.rpe}` : '';
  const id = manualActivityRowId(activity);
  const baseTitle = String(activity.label || '').trim() || activityTypeLabel(type);
  const details = activityTitleDetails(state, id, {
    baseTitle, importedTitle: '', programTitle: '', fallbackTitle: activityTypeLabel(type),
  });
  const parsed = new Date(`${activity.localDate}T${activity.startTime || '12:00'}:00`);
  const timestamp = Number.isFinite(parsed.getTime()) ? parsed.getTime() : Date.parse(`${activity.localDate}T12:00:00`);
  const dateLabel = new Date(`${activity.localDate}T12:00:00`).toLocaleDateString(undefined, {
    weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
  });
  return {
    id, manualId: activity.id,
    kind: def.kind === 'run' ? 'run' : 'activity',
    week: `manual:${activity.id}`, day: 'manual',
    sessionId: activity.id,
    activationId: 'manual',
    localDate: activity.localDate,
    dateLabel,
    timestamp: Number.isFinite(timestamp) ? timestamp : 0,
    title: details.title,
    baseTitle: details.baseTitle,
    customTitle: details.customTitle,
    titleSource: details.isCustom ? 'custom' : 'manual',
    activityType: type,
    activityTypeLabel: activityTypeLabel(type),
    activitySubtype: activity.activitySubtype || null,
    activitySubtypeLabel: activitySubtypeLabel(activity.activitySubtype),
    iconName: activityTypeIconName(type),
    recordingId: activity.linkedRecordingId || null,
    linkedRecordingId: activity.linkedRecordingId || null,
    source: 'manual',
    origin: 'app',
    provenance: 'Manually logged',
    status: 'finished',
    adherence: null,
    subtitle: `${activityTypeLabel(type)} · manually logged`,
    metrics: [duration, distanceMetric, rpe].filter(Boolean),
    durationSeconds: activity.durationSec,
    distanceM: activity.distanceM,
    rpe: activity.rpe,
    intensity: activity.intensity || null,
    notes: activity.notes || '',
    plannedRef: activity.plannedRef || null,
    manualActivity: clone(activity),
    load: activity.rpe != null && activity.durationSec > 0
      ? (Number(activity.rpe) * activity.durationSec) / 60 : 0,
  };
}

/** All manual rows newest first. */
export function manualActivityRows(state) {
  return manualActivities(state)
    .map((activity) => manualActivityRow(state, activity))
    .filter(Boolean)
    .sort((a, b) => b.timestamp - a.timestamp || b.id.localeCompare(a.id));
}

/** Bounded sanitizer for backups/imports; returns array of valid activities. */
export function sanitizeManualActivities(source, { dropped = null } = {}) {
  if (!Array.isArray(source)) return [];
  const out = [];
  const seen = new Set();
  for (const raw of source.slice(0, 5000)) {
    if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !raw.id || raw.id.length > 100 || seen.has(raw.id)) {
      if (dropped) dropped.push({ kind: 'manualActivity', reason: 'invalid or duplicate manual activity' });
      continue;
    }
    const result = normalizeManualActivity({
      activityType: raw.activityType,
      localDate: raw.localDate,
      startTime: raw.startTime,
      durationSec: raw.durationSec,
      distanceM: raw.distanceM,
      rpe: raw.rpe,
      intensity: raw.intensity,
      activitySubtype: raw.activitySubtype,
      notes: raw.notes,
      label: raw.label,
      plannedRef: raw.plannedRef,
    }, { id: raw.id, createdAt: typeof raw.createdAt === 'string' ? raw.createdAt.slice(0, 40) : new Date().toISOString() });
    if (!result.ok) {
      if (dropped) dropped.push({ kind: 'manualActivity', id: raw.id, reason: result.error });
      continue;
    }
    if (typeof raw.linkedRecordingId === 'string' && raw.linkedRecordingId.length <= 100) {
      /** @type {any} */ (result.activity).linkedRecordingId = raw.linkedRecordingId;
    }
    seen.add(raw.id);
    out.push(result.activity);
  }
  return out;
}

/** Deterministic stable planned-session reference keys for calendar links. */
export function plannedSessionKey({ activationId = '', week = '', day = '', extraId = '' } = /** @type {{activationId?:string, week?:string|number, day?:string, extraId?:string}} */ ({})) {
  if (extraId) return `copy:${extraId}`;
  return `plan:${activationId || 'active'}:${week}:${day}`;
}

/** Explicit matching links: plannedSessionKey → { kind, id, rowId? }. */
export function plannedActivityLinks(state) {
  const links = state?.plannedActivityLinks;
  return links && typeof links === 'object' && !Array.isArray(links) ? links : {};
}

export function setPlannedActivityLink(state, plannedKey, link) {
  if (!state || !plannedKey) return false;
  if (!state.plannedActivityLinks || typeof state.plannedActivityLinks !== 'object' || Array.isArray(state.plannedActivityLinks)) {
    state.plannedActivityLinks = {};
  }
  if (!link) delete state.plannedActivityLinks[plannedKey];
  else state.plannedActivityLinks[plannedKey] = clone(link);
  return true;
}

/** Human load description for a manual detail header. */
export function manualLoadSummary(activity) {
  if (activity?.rpe == null || !(activity.durationSec > 0)) return '';
  const load = Math.round(((Number(activity.rpe) * Number(activity.durationSec)) / 60) * 10) / 10;
  return `${load} sRPE load (${load} AU)`;
}
