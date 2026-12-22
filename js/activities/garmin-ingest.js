// @ts-check
// =============================================================================
// GARMIN PROVIDER ACTIVITY INGESTION (js/activities/garmin-ingest.js)
//
// Turns Garmin Personal API activity summaries + original FIT downloads into
// the existing OpenHybrid activity-history owners. No parallel activity store:
//   • standalone external activities are archived weeks + activityRecordings
//     (same as manual FIT import), streams in IndexedDB;
//   • strength recordings enrich an existing OpenHybrid workout as a
//     supplementary sensor recording through the existing attach path — they
//     NEVER create/replace sets, exercises, order, RIR/RPE or PR evidence;
//   • unmatched strength recordings become external activities only, with no
//     fabricated sets/tonnage;
//   • repeated syncs are idempotent by deterministic recording identity and
//     provider activity id; ambiguous matches go to review, never auto-link.
//   • a source activity removed from Garmin Connect is marked source-deleted
//     in provider metadata; OpenHybrid history is never deleted.
// =============================================================================
import { parseFitFiles, commitFitImportActions } from '../portability/import-fit.js';
import {
  ensureActivityCollections, findImportMatches, getRecording, recordingsList,
  detachRecording, applyStandaloneRecording,
} from './recordings.js';
import {
  activityTypeDefinition, activityTypeLabel, classifyFitActivity, normalizeActivityType,
} from './classification.js';
import {
  defaultGarminState, sanitizeGarminState, decodeBase64ToBytes,
} from '../health/garmin-model.js';
import { markStateSlicesDirty } from '../state/split-storage.js';
import { dateKey } from '../dates.js';
import { chooseRecordingMatch } from './garmin-match.js';

const isRecord = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const LEGACY_IMPORT_SOURCES = new Set(['fit-import', 'garmin', 'fit-history', 'csv-import']);
const DAY_MS = 86400000;

function parseMaybeJson(value) {
  if (typeof value !== 'string') return value;
  try { return JSON.parse(value); } catch { return null; }
}

function listFromResponse(value) {
  const parsed = parseMaybeJson(value);
  if (Array.isArray(parsed)) return parsed;
  if (isRecord(parsed)) {
    for (const key of ['activities', 'activityList', 'results', 'data', 'items']) {
      if (Array.isArray(parsed[key])) return parsed[key];
    }
    for (const entry of Object.values(parsed)) if (Array.isArray(entry)) return entry;
  }
  return [];
}

function finite(value, min = -Infinity, max = Infinity) {
  if (value == null || value === '' || typeof value === 'boolean') return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
}

function cleanString(value, max = 120) {
  if (typeof value !== 'string') return null;
  const text = value.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
  return text || null;
}

function parseGarminTime(gmt, local) {
  for (const value of [gmt, local]) {
    if (typeof value !== 'string' || !value.trim()) continue;
    const text = value.trim();
    const normalized = /[zZ]|[+-]\d{2}:?\d{2}$/.test(text)
      ? text
      : text.replace(' ', 'T') + (/^\d{4}-\d{2}-\d{2}T/.test(text) ? 'Z' : '');
    const ms = Date.parse(normalized);
    if (Number.isFinite(ms) && ms > Date.UTC(2000, 0, 1) && ms < Date.now() + 2 * DAY_MS) return ms;
  }
  return null;
}

const GARMIN_TYPE_MAP = Object.freeze({
  road_biking: 'cycling', cycling: 'cycling', indoor_cycling: 'indoor_cycling', virtual_ride: 'indoor_cycling',
  mountain_biking: 'mountain_biking', gravel_cycling: 'cycling', bmx: 'cycling',
  running: 'running', street_running: 'running', track_running: 'running', indoor_running: 'treadmill_running',
  treadmill_running: 'treadmill_running', trail_running: 'trail_running', trail: 'trail_running',
  walking: 'walking', casual_walking: 'walking', speed_walking: 'walking', hiking: 'hiking', mountaineering: 'hiking',
  lap_swimming: 'swimming', open_water_swimming: 'swimming', swimming: 'swimming',
  rowing: 'rowing', indoor_rowing: 'rowing', water_rowing: 'rowing', ergometer: 'rowing',
  strength_training: 'strength', free_weights: 'strength', weight_training: 'strength',
  functional_training: 'functional', boot_camp: 'functional', f45: 'functional', crossfit: 'cross_training',
  hiit: 'hiit', high_intensity_interval_training: 'hiit', interval_training: 'hiit', amrap: 'hiit', emom: 'hiit', tabata: 'hiit',
  cardio_training: 'cardio', cardio: 'cardio', circuit_training: 'circuit', cross_training: 'cross_training',
  yoga: 'yoga', pilates: 'pilates', mobility: 'mobility', flexibility_training: 'mobility', stretching: 'mobility',
  elliptical: 'elliptical', stair_climbing: 'cardio',
  motocross: 'motocross', moto_x: 'motocross', enduro: 'enduro', enduro_motocross: 'motocross',
  motorcycling: 'motorcycling', motorcycle: 'motorcycling', motorcycle_riding: 'motorcycling', motor_sports: 'motorcycling', motorsports: 'motorcycling',
  multisport: 'multisport', multi_sport: 'multisport', triathlon: 'multisport', duathlon: 'multisport',
  skiing: 'skiing', alpine_skiing: 'skiing', nordic_skiing: 'skiing', snowboarding: 'skiing', backcountry_skiing: 'skiing',
});

/** Map a Garmin activity typeKey/subTypeKey to the canonical OpenHybrid type. */
export function classifyGarminActivityType(typeKey, subTypeKey = null) {
  const key = String(typeKey || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  const sub = String(subTypeKey || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  for (const candidate of [sub, key]) {
    if (!candidate) continue;
    if (Object.prototype.hasOwnProperty.call(GARMIN_TYPE_MAP, candidate)) return GARMIN_TYPE_MAP[candidate];
    const normalized = normalizeActivityType(candidate, 'other');
    if (normalized !== 'other') return normalized;
  }
  return classifyFitActivity({ sport: key, subSport: sub });
}

/** Normalize an activities-endpoint response into bounded summaries. */
export function extractGarminActivities(value) {
  const rows = listFromResponse(value);
  const out = [];
  const seen = new Set();
  for (const row of rows) {
    if (!isRecord(row)) continue;
    const rawId = row.activityId ?? row.activityID ?? row.id;
    const id = rawId == null ? '' : String(rawId).trim();
    if (!/^[0-9]{1,24}$/.test(id) || seen.has(id)) continue;
    const typeKey = cleanString(
      row.activityTypeKey
      || row.typeKey
      || row.activityType?.typeKey
      || (typeof row.activityType === 'string' ? row.activityType : null),
      60,
    );
    const subTypeKey = cleanString(
      row.activitySubTypeKey
      || row.subTypeKey
      || row.activitySubType?.typeKey
      || (typeof row.activitySubType === 'string' ? row.activitySubType : null),
      60,
    );
    // Accept both raw Garmin summaries and already-normalized summaries so
    // extraction is idempotent when staged/paginated batches pass through the
    // same ingestion owner more than once.
    const startTs = parseGarminTime(row.startTimeGMT, row.startTimeLocal)
      ?? finite(row.startTs, 1, Date.now() + 2 * DAY_MS);
    const durationSec = finite(row.duration ?? row.elapsedDuration ?? row.durationSec, 0, 86400 * 7);
    const distanceM = finite(row.distance ?? row.distanceM, 0, 1e8);
    const activityType = classifyGarminActivityType(typeKey, subTypeKey);
    const title = cleanString(row.activityName || row.name || row.title, 120)
      || cleanString(typeKey ? activityTypeLabel(activityType) : null, 120)
      || 'Garmin activity';
    out.push({
      id,
      title,
      typeKey: typeKey || null,
      subTypeKey: subTypeKey || null,
      activityType,
      startTs,
      localDate: startTs ? dateKey(new Date(startTs)) : null,
      durationSec,
      distanceM,
    });
  }
  return out;
}

function providerFor(activity, now) {
  return {
    provider: 'garmin',
    activityId: activity.id,
    sourceDeleted: false,
    lastSeenAt: now,
    activityTypeKey: activity.typeKey || null,
  };
}

function setRecordingProvider(state, recordingId, provider) {
  const recording = state?.activityRecordings?.[recordingId];
  if (!isRecord(recording)) return false;
  recording.provider = { ...provider };
  recording.updatedAt = Date.now();
  markStateSlicesDirty({ recordings: true });
  return true;
}

function findRecordingByProvider(state, activityId) {
  return recordingsList(state).find((recording) =>
    recording?.provider?.provider === 'garmin' && recording.provider.activityId === String(activityId)) || null;
}

function metaFor(g, activity, now) {
  if (!isRecord(g.activities)) g.activities = {};
  const prev = isRecord(g.activities[activity.id]) ? g.activities[activity.id] : { id: activity.id };
  return {
    ...prev,
    id: activity.id,
    title: activity.title,
    activityType: activity.activityType,
    activityTypeKey: activity.typeKey || prev.activityTypeKey || null,
    activitySubTypeKey: activity.subTypeKey || prev.activitySubTypeKey || null,
    startTs: activity.startTs ?? prev.startTs ?? null,
    durationSec: activity.durationSec ?? prev.durationSec ?? null,
    distanceM: activity.distanceM ?? prev.distanceM ?? null,
    lastSeenAt: now,
    sourceDeleted: false,
  };
}

function changedSinceObserved(meta, activity) {
  const prevStart = finite(meta.observedStartTs, 0, 1e15);
  const prevDuration = finite(meta.observedDurationSec, 0, 86400 * 7);
  const prevDistance = finite(meta.observedDistanceM, 0, 1e8);
  let changed = false;
  if (prevStart != null && activity.startTs != null && Math.abs(prevStart - activity.startTs) > 60_000) changed = true;
  if (prevDuration != null && activity.durationSec != null && Math.abs(prevDuration - activity.durationSec) > 60) changed = true;
  if (prevDistance != null && activity.distanceM != null && Math.abs(prevDistance - activity.distanceM) > Math.max(50, prevDistance * 0.05)) changed = true;
  return changed;
}

/**
 * Ingest Garmin activity summaries + original FIT files.
 *
 * @param {any} state
 * @param {any} rawActivities raw activities-endpoint body (array/object/JSON string)
 * @param {{
 *   now?: number,
 *   rangeStart?: string, rangeEnd?: string,
 *   completeActivityList?: boolean,
 *   downloadActivity?: (id:string)=>Promise<any>,
 *   maxDownloads?: number,
 *   saveState?: (suppressToast?: boolean)=>any,
 *   commitActions?: typeof commitFitImportActions,
 *   parseFiles?: typeof parseFitFiles,
 * }} [deps]
 */
export async function syncGarminActivities(state, rawActivities, deps = {}) {
  if (!state || typeof state !== 'object') return { ok: false, reason: 'missing-state' };
  ensureActivityCollections(state);
  if (!isRecord(state.garmin)) state.garmin = defaultGarminState();
  const g = state.garmin;
  if (!isRecord(g.activities)) g.activities = {};
  const now = Number.isFinite(deps.now) ? Number(deps.now) : Date.now();
  const activities = extractGarminActivities(rawActivities);
  const seen = new Set(activities.map((activity) => activity.id));
  const maxDownloads = Math.max(1, Math.min(100, Math.round(Number(deps.maxDownloads) || 25)));
  const download = deps.downloadActivity || (async (id) => {
    const { downloadGarminActivityFile } = await import('../health/garmin-bridge.js');
    return downloadGarminActivityFile(id);
  });
  const parseFiles = deps.parseFiles || parseFitFiles;
  const commitActions = deps.commitActions || commitFitImportActions;
  const saveState = deps.saveState || (async () => true);

  const summary = {
    ok: true, seen: activities.length, imported: 0, updated: 0, linked: 0, enriched: 0,
    ignored: 0, review: 0, errors: 0, pending: 0, sourceDeleted: 0, downloads: 0,
    results: [],
  };
  /** @type {Array<{ activity:any, meta:any, recording:any, action:any }>} */
  const plans = [];

  // Update metadata + decide which activities need a FIT download.
  for (const activity of activities) {
    const meta = metaFor(g, activity, now);
    g.activities[activity.id] = meta;
    if (meta.state === 'ignored') { summary.ignored += 1; continue; }
    if (meta.state === 'unlinked') { summary.ignored += 1; continue; }
    if (meta.state === 'needs-review') {
      // Keep the candidate pending while it still overlaps the fetched range.
      summary.review += 1;
      continue;
    }
    const existingRecording = findRecordingByProvider(state, activity.id);
    const changed = existingRecording && changedSinceObserved(meta, activity);
    if (existingRecording && !changed && meta.state !== 'pending' && meta.state !== 'error') {
      // A Garmin recording imported before an OpenHybrid workout existed can be
      // reconciled into that workout on a later sync (F). Re-run evidence
      // matching against current sessions instead of silently keeping a
      // duplicate standalone row forever.
      if (existingRecording.attachmentKind === 'standalone' && !existingRecording.provider?.sourceDeleted && existingRecording.provider?.manualSeparate !== true) {
        const candidates = (findImportMatches(state, existingRecording).matches || [])
          .filter((match) => match && match.activityId && !match.conflict && match.canAttach !== false);
        const decision = chooseRecordingMatch(candidates);
        if (decision.decision === 'auto' && decision.match) {
          plans.push({
            activity, meta, recording: existingRecording,
            action: {
              kind: 'attach', recording: existingRecording, stream: null,
              fileName: existingRecording.fileName || `garmin-${activity.id}.fit`, fileSize: 0,
              match: decision.match, reconcileStandalone: true,
              originalTitle: existingRecording.originalTitle || '',
            },
          });
          continue;
        }
        if (decision.decision === 'review' && decision.match) {
          const top = decision.match;
          meta.state = 'needs-review';
          meta.candidateId = top.activityId || null;
          meta.candidateActivityId = top.activityId || null;
          meta.candidateWeekKey = top.weekKey || null;
          meta.candidateDay = top.day || null;
          meta.candidateSessionId = top.sessionId || null;
          meta.candidateKind = top.kind || null;
          meta.error = null;
          summary.review += 1;
          summary.results.push({ id: activity.id, status: 'review', candidateId: meta.candidateId });
          continue;
        }
      }
      if (existingRecording.provider?.sourceDeleted) {
        existingRecording.provider = { ...existingRecording.provider, sourceDeleted: false, lastSeenAt: now };
        markStateSlicesDirty({ recordings: true });
      }
      meta.recordingId = existingRecording.id;
      meta.state = 'synced';
      meta.error = null;
      meta.candidateId = null;
      meta.candidateActivityId = null;
      meta.candidateKind = null;
      summary.linked += 1;
      continue;
    }
    if (summary.downloads >= maxDownloads) {
      if (meta.state !== 'pending') { meta.state = 'pending'; summary.pending += 1; }
      continue;
    }
    // Perform the download + parse for this activity.
    summary.downloads += 1;
    try {
      const file = await download(activity.id);
      if (!file || file.ok !== true || !file.fitBase64) {
        meta.state = 'error';
        meta.error = cleanString(file?.code, 60) || 'download-failed';
        summary.errors += 1;
        summary.results.push({ id: activity.id, status: 'error', error: meta.error });
        continue;
      }
      const bytes = decodeBase64ToBytes(file.fitBase64);
      const parsed = await parseFiles([{
        name: cleanString(file.fileName, 160) || `garmin-${activity.id}.fit`,
        fileName: cleanString(file.fileName, 160) || `garmin-${activity.id}.fit`,
        size: bytes.byteLength,
        bytes,
      }]);
      const item = Array.isArray(parsed) ? parsed[0] : null;
      if (!item?.ok || !item.recording) {
        meta.state = 'error';
        meta.error = cleanString(item?.error, 120) || 'fit-unreadable';
        summary.errors += 1;
        summary.results.push({ id: activity.id, status: 'error', error: meta.error });
        continue;
      }
      const recording = item.recording;
      const stream = item.stream;
      recording.provider = providerFor(activity, now);
      recording.fileName = recording.fileName || cleanString(file.fileName, 160) || `garmin-${activity.id}.fit`;
      const fileName = recording.fileName;

      if (existingRecording && meta.state === 'synced' && meta.recordingId === existingRecording.id) {
        // Source edit (start/duration/distance changed): non-destructive update.
        plans.push({
          activity, meta, recording,
          action: { kind: 'update', recording, stream, fileName, fileSize: bytes.byteLength, targetRecordingId: existingRecording.id, originalTitle: recording.originalTitle || '' },
        });
        continue;
      }

      const found = findImportMatches(state, recording);
      if (found.duplicateRecording) {
        const id = found.existingRecording?.id || recording.id;
        if (!getRecording(state, id)?.provider) setRecordingProvider(state, id, providerFor(activity, now));
        meta.recordingId = id;
        meta.state = 'synced';
        meta.error = null;
        summary.linked += 1;
        summary.results.push({ id: activity.id, status: 'linked', recordingId: id });
        continue;
      }

      const alternates = Array.isArray(found.alternateRecordingMatches) ? found.alternateRecordingMatches : [];
      const topAlternate = alternates[0] || null;
      if (alternates.length && topAlternate) {
        if (alternates.length === 1 && topAlternate.confidence === 'high' && topAlternate.conflict !== true) {
          setRecordingProvider(state, topAlternate.recordingId, providerFor(activity, now));
          meta.recordingId = topAlternate.recordingId;
          meta.state = 'synced';
          meta.error = null;
          summary.linked += 1;
          summary.results.push({ id: activity.id, status: 'linked', recordingId: topAlternate.recordingId });
          continue;
        }
        meta.state = 'needs-review';
        meta.candidateId = topAlternate.recordingId || null;
        meta.candidateRecordingId = topAlternate.recordingId || null;
        meta.candidateKind = 'recording';
        meta.error = null;
        summary.review += 1;
        summary.results.push({ id: activity.id, status: 'review', candidateId: meta.candidateId });
        continue;
      }

      const candidates = (found.matches || []).filter((match) => match && match.activityId && !match.conflict && match.canAttach !== false);
      const decision = chooseRecordingMatch(candidates);
      let chosen = null;
      if (decision.decision === 'auto' && decision.match) {
        chosen = decision.match;
      } else if (decision.decision === 'review' && decision.match) {
        const top = decision.match;
        meta.state = 'needs-review';
        meta.candidateId = top.activityId || null;
        meta.candidateActivityId = top.activityId || null;
        meta.candidateWeekKey = top.weekKey || null;
        meta.candidateDay = top.day || null;
        meta.candidateSessionId = top.sessionId || null;
        meta.candidateKind = top.kind || null;
        meta.error = null;
        summary.review += 1;
        summary.results.push({ id: activity.id, status: 'review', candidateId: meta.candidateId });
        continue;
      }

      if (chosen) {
        const legacy = LEGACY_IMPORT_SOURCES.has(String(chosen.weekSource || ''));
        plans.push({
          activity, meta, recording,
          action: {
            kind: legacy ? 'enrich' : 'attach',
            recording, stream, fileName, fileSize: bytes.byteLength, match: chosen,
            originalTitle: recording.originalTitle || '',
          },
        });
        continue;
      }

      // Unmatched external activity: import as a standalone archived recording.
      plans.push({
        activity, meta, recording,
        action: { kind: 'new', recording, stream, fileName, fileSize: bytes.byteLength, targetRecordingId: null, originalTitle: recording.originalTitle || '' },
      });
    } catch (error) {
      meta.state = 'error';
      meta.error = cleanString(error?.message, 60) || 'sync-error';
      summary.errors += 1;
      summary.results.push({ id: activity.id, status: 'error', error: meta.error });
    }
  }

  // Commit all planned imports/updates atomically through the existing FIT owner.
  if (plans.length) {
    const actions = plans.map((plan) => plan.action);
    let result;
    try {
      result = await commitActions(state, actions, { saveState });
    } catch {
      result = { ok: false, results: [], error: 'This activity could not be saved.' };
    }
    const liveG = state.garmin;
    if (!isRecord(liveG.activities)) liveG.activities = {};
    for (let index = 0; index < plans.length; index += 1) {
      const plan = plans[index];
      const liveMeta = liveG.activities[plan.activity.id] || (liveG.activities[plan.activity.id] = { id: plan.activity.id });
      const out = result?.ok === false ? null : result?.results?.[index];
      if (!result?.ok || !out || out.status === 'failed') {
        liveMeta.state = 'error';
        liveMeta.error = cleanString(out?.error || result?.error, 120) || 'import-failed';
        summary.errors += 1;
        summary.results.push({ id: plan.activity.id, status: 'error', error: liveMeta.error });
        continue;
      }
      liveMeta.recordingId = out.recordingId || plan.action.recording.id;
      liveMeta.state = 'synced';
      liveMeta.error = null;
      liveMeta.candidateId = null;
      liveMeta.candidateActivityId = null;
      liveMeta.candidateWeekKey = null;
      liveMeta.candidateDay = null;
      liveMeta.candidateSessionId = null;
      liveMeta.candidateKind = null;
      if (out.status === 'attached' || out.status === 'enriched') summary.enriched += 1;
      else if (out.status === 'updated') summary.updated += 1;
      else summary.imported += 1;
      summary.results.push({
        id: plan.activity.id, status: out.status, recordingId: liveMeta.recordingId,
        activityId: out.activityId || null, weekKey: out.weekKey || null, day: out.day || null,
      });
    }
  }

  const liveG = state.garmin;
  if (!isRecord(liveG.activities)) liveG.activities = {};

  // Record the observed provider summary so future syncs can detect edits.
  for (const activity of activities) {
    const meta = liveG.activities[activity.id];
    if (!meta) continue;
    meta.observedStartTs = activity.startTs;
    meta.observedDurationSec = activity.durationSec;
    meta.observedDistanceM = activity.distanceM;
  }

  // Source deletion detection only for a complete list within the requested
  // range; never delete authoritative OpenHybrid history or recording rows.
  if (deps.completeActivityList === true && deps.rangeStart && deps.rangeEnd) {
    const startMs = Date.parse(`${deps.rangeStart}T00:00:00Z`);
    const endMs = Date.parse(`${deps.rangeEnd}T23:59:59Z`);
    if (Number.isFinite(startMs) && Number.isFinite(endMs)) {
      for (const [id, meta] of Object.entries(liveG.activities)) {
        if (seen.has(id) || !isRecord(meta) || meta.sourceDeleted === true) continue;
        const startTs = finite(meta.startTs, 0, 1e15);
        if (startTs == null || startTs < startMs || startTs > endMs + DAY_MS) continue;
        meta.sourceDeleted = true;
        meta.state = 'source-deleted';
        const recording = meta.recordingId ? state.activityRecordings?.[meta.recordingId] : findRecordingByProvider(state, id);
        if (recording?.provider && recording.provider.provider === 'garmin' && recording.provider.activityId === id) {
          recording.provider = { ...recording.provider, sourceDeleted: true };
          recording.updatedAt = now;
          markStateSlicesDirty({ recordings: true });
        }
        summary.sourceDeleted += 1;
      }
    }
  }

  const daily = liveG.daily || {};
  if (Object.keys(liveG.activities).length > 500) {
    // Bound transient provider metadata; imported recordings remain in slices.
    const ordered = Object.entries(liveG.activities).sort((a, b) =>
      Number(b[1]?.lastSeenAt || b[1]?.startTs || 0) - Number(a[1]?.lastSeenAt || a[1]?.startTs || 0));
    liveG.activities = Object.fromEntries(ordered.slice(0, 500));
  }
  state.garmin = sanitizeGarminState({ ...liveG, daily }, { preserveConnection: true });
  await saveState(true);
  return summary;
}

/** Deterministic match suggestion for an existing recording (including a
 * standalone Garmin recording that may now match a newly completed workout). */
export function garminMatchSuggestionForRecording(state, recording) {
  if (!state || !recording) return chooseRecordingMatch([]);
  const found = findImportMatches(state, recording);
  const candidates = (found.matches || [])
    .filter((match) => match && match.activityId && !match.conflict && match.canAttach !== false);
  return chooseRecordingMatch(candidates);
}

/** Move an attached Garmin recording out to a standalone History activity and
 * remember the owner's unlink decision so automatic matching never re-links it. */
export function unlinkGarminWorkoutRecording(state, recordingId) {
  const recording = getRecording(state, recordingId);
  if (!isRecord(recording)) return { ok: false, reason: 'missing-recording' };
  if (recording.attachmentKind === 'standalone') return { ok: false, reason: 'standalone-activity' };
  const activityId = recording.provider?.provider === 'garmin' ? recording.provider.activityId : null;
  const oldWeekKey = recording.attachedWeekKey || null;
  const oldDay = recording.attachedDay || null;
  const detached = detachRecording(state, recordingId);
  if (!detached.ok) return detached;
  const moved = applyStandaloneRecording(state, detached.recording);
  if (!moved.ok) {
    // Restore the attached recording to avoid losing the sensor data.
    state.activityRecordings[recordingId] = detached.recording;
    if (oldWeekKey && state.weeks?.[oldWeekKey]) {
      state.weeks[oldWeekKey].attachedRecordingId = recordingId;
    }
    return { ok: false, reason: moved.reason || 'unlink-failed' };
  }
  const saved = getRecording(state, recordingId);
  if (saved) {
    saved.updatedAt = Date.now();
    if (saved.provider) saved.provider = { ...saved.provider, manualUnlink: true, manualSeparate: false };
  }
  if (activityId && state.garmin?.activities?.[activityId]) {
    state.garmin.activities[activityId] = {
      ...state.garmin.activities[activityId],
      recordingId: moved.recordingId || recordingId,
      state: 'unlinked',
      candidateId: null,
      candidateActivityId: null,
      candidateRecordingId: null,
      candidateWeekKey: null,
      candidateDay: null,
      candidateSessionId: null,
      candidateKind: null,
      error: null,
    };
  }
  markStateSlicesDirty({ recordings: true });
  return {
    ok: true, activityId: moved.activityId, weekKey: moved.weekKey, day: moved.day,
    oldWeekKey, oldDay, garminActivityId: activityId,
  };
}

/** Convert a standalone Garmin recording into an attachment on an explicit
 * candidate workout, removing the old standalone History row. */
async function linkStandaloneGarminRecording(state, garminActivityId, match, deps = {}) {
  const committed = await commitFitImportActions(state, [{
    kind: 'attach', recording: getRecording(state, deps.recordingId),
    stream: null, fileName: getRecording(state, deps.recordingId)?.fileName || `garmin-${garminActivityId}.fit`,
    fileSize: 0, match, reconcileStandalone: true,
    originalTitle: getRecording(state, deps.recordingId)?.originalTitle || '',
  }], { saveState: async () => true });
  const out = committed?.ok === false ? null : committed?.results?.[0];
  if (!committed?.ok || !out || out.status === 'failed') {
    return { ok: false, reason: cleanString(out?.error || committed?.error, 120) || 'link-failed' };
  }
  const linkedRecording = getRecording(state, out.recordingId || deps.recordingId);
  if (linkedRecording?.provider) {
    linkedRecording.provider = { ...linkedRecording.provider, manualSeparate: false, manualUnlink: false };
    linkedRecording.updatedAt = Date.now();
    markStateSlicesDirty({ recordings: true });
  }
  const live = state.garmin?.activities?.[garminActivityId] || null;
  if (live) {
    live.recordingId = out.recordingId || deps.recordingId;
    live.state = 'synced';
    live.error = null;
    live.candidateId = null;
    live.candidateActivityId = null;
    live.candidateRecordingId = null;
    live.candidateWeekKey = null;
    live.candidateDay = null;
    live.candidateSessionId = null;
    live.candidateKind = null;
  }
  return { ok: true, state: 'synced', recordingId: out.recordingId || deps.recordingId, status: out.status };
}

/**
 * Prepare a contextual relink for a manually unlinked standalone recording by
 * computing current evidence and setting a review candidate (or auto-link when
 * unambiguous high confidence is explicitly accepted by the caller).
 */
export async function prepareGarminRelink(state, garminActivityId, { acceptHighConfidence = false } = {}) {
  const meta = state?.garmin?.activities?.[garminActivityId];
  if (!meta) return { ok: false, reason: 'not-found' };
  const recording = meta.recordingId ? getRecording(state, meta.recordingId) : null;
  if (!recording || recording.attachmentKind !== 'standalone') return { ok: false, reason: 'not-standalone' };
  const decision = garminMatchSuggestionForRecording(state, recording);
  if (!decision.match) return { ok: false, reason: 'no-candidate' };
  const top = decision.match;
  meta.candidateId = top.activityId || null;
  meta.candidateActivityId = top.activityId || null;
  meta.candidateWeekKey = top.weekKey || null;
  meta.candidateDay = top.day || null;
  meta.candidateSessionId = top.sessionId || null;
  meta.candidateKind = top.kind || 'strength';
  meta.error = null;
  if (decision.decision === 'auto' && acceptHighConfidence) {
    return await linkStandaloneGarminRecording(state, garminActivityId, top, { recordingId: recording.id });
  }
  meta.state = 'needs-review';
  markStateSlicesDirty({ recordings: true });
  return { ok: true, state: 'needs-review', match: top, decision: decision.decision };
}

/** Mark one Garmin activity ignored/restored from the review UI. */
export function setGarminActivityState(state, activityId, nextState) {
  const g = state?.garmin;
  const id = String(activityId || '');
  const meta = g?.activities?.[id];
  if (!meta) return { ok: false, reason: 'not-found' };
  if (nextState === 'ignore') {
    meta.state = 'ignored';
    meta.error = null;
    return { ok: true, state: 'ignored' };
  }
  if (nextState === 'restore') {
    meta.state = meta.recordingId ? 'synced' : 'pending';
    meta.sourceDeleted = false;
    meta.error = null;
    const rec = meta.recordingId ? state.activityRecordings?.[meta.recordingId] : null;
    if (rec?.provider) rec.provider.sourceDeleted = false;
    return { ok: true, state: meta.state };
  }
  return { ok: false, reason: 'unsupported-action' };
}

/** Unlink provider metadata from a recording without deleting history. */
export function unlinkGarminRecordingProvider(state, recordingId) {
  const recording = state?.activityRecordings?.[recordingId];
  if (!isRecord(recording) || !recording.provider) return { ok: false, reason: 'not-linked' };
  const activityId = recording.provider.provider === 'garmin' ? recording.provider.activityId : null;
  delete recording.provider;
  recording.updatedAt = Date.now();
  if (activityId && state.garmin?.activities?.[activityId]) {
    state.garmin.activities[activityId] = {
      ...state.garmin.activities[activityId],
      recordingId: null,
      state: 'pending',
    };
  }
  markStateSlicesDirty({ recordings: true });
  return { ok: true, activityId };
}

/**
 * Resolve a needs-review Garmin activity explicitly from the UI. `link` uses
 * the stored candidate (existing recording or OpenHybrid workout), `separate`
 * imports it as a standalone external activity, `retry` re-queues a failed
 * download, and ignore/restore delegate to setGarminActivityState.
 */
export async function resolveGarminReview(state, activityId, mode, deps = {}) {
  const id = String(activityId || '');
  const g = state?.garmin;
  const meta = g?.activities?.[id];
  if (!meta) return { ok: false, reason: 'not-found' };
  const saveState = deps.saveState || (async () => true);
  if (mode === 'ignore' || mode === 'restore') {
    const res = setGarminActivityState(state, id, mode);
    await saveState(true);
    return res;
  }
  if (mode === 'retry') {
    meta.state = 'pending';
    meta.error = null;
    await saveState(true);
    return { ok: true, state: 'pending' };
  }
  if (mode !== 'link' && mode !== 'separate') return { ok: false, reason: 'unsupported-action' };
  const existingLinked = meta.recordingId ? getRecording(state, meta.recordingId) : null;
  if (existingLinked?.attachmentKind === 'standalone') {
    if (mode === 'separate') {
      if (existingLinked.provider) {
        existingLinked.provider = { ...existingLinked.provider, manualSeparate: true, manualUnlink: false };
        existingLinked.updatedAt = Date.now();
        markStateSlicesDirty({ recordings: true });
      }
      meta.state = 'synced';
      meta.error = null;
      meta.candidateId = null;
      meta.candidateActivityId = null;
      meta.candidateRecordingId = null;
      meta.candidateWeekKey = null;
      meta.candidateDay = null;
      meta.candidateSessionId = null;
      meta.candidateKind = null;
      await saveState(true);
      return { ok: true, state: 'synced', recordingId: existingLinked.id };
    }
    if (meta.candidateActivityId && meta.candidateWeekKey && meta.candidateDay) {
      const week = state.weeks?.[meta.candidateWeekKey];
      const match = {
        activityId: meta.candidateActivityId,
        weekKey: meta.candidateWeekKey,
        day: meta.candidateDay,
        kind: meta.candidateKind || 'strength',
        sessionId: meta.candidateSessionId || week?.sessionId || null,
        weekSource: week?.source || null,
        conflict: false,
        canAttach: true,
      };
      const linked = await linkStandaloneGarminRecording(state, id, match, { recordingId: existingLinked.id });
      if (linked.ok) await saveState(true);
      return linked;
    }
  }
  if (mode === 'link' && meta.candidateRecordingId && !meta.candidateActivityId) {
    setRecordingProvider(state, meta.candidateRecordingId, providerFor({
      id, title: meta.title || '', typeKey: meta.activityTypeKey || null,
    }, Date.now()));
    meta.recordingId = meta.candidateRecordingId;
    meta.state = 'synced';
    meta.error = null;
    meta.candidateId = null;
    meta.candidateRecordingId = null;
    meta.candidateKind = null;
    await saveState(true);
    return { ok: true, state: 'synced', recordingId: meta.recordingId };
  }
  const activity = {
    id,
    title: meta.title || 'Garmin activity',
    typeKey: meta.activityTypeKey || null,
    subTypeKey: meta.activitySubTypeKey || null,
    activityType: meta.activityType || 'other',
    startTs: meta.observedStartTs ?? meta.startTs ?? null,
    durationSec: meta.observedDurationSec ?? meta.durationSec ?? null,
    distanceM: meta.observedDistanceM ?? meta.distanceM ?? null,
  };
  const now = Date.now();
  const download = deps.downloadActivity || (async (activityId) => {
    const { downloadGarminActivityFile } = await import('../health/garmin-bridge.js');
    return downloadGarminActivityFile(activityId);
  });
  const parseFiles = deps.parseFiles || parseFitFiles;
  const commitActions = deps.commitActions || commitFitImportActions;
  let file;
  try { file = await download(id); } catch { file = null; }
  if (!file || file.ok !== true || !file.fitBase64) {
    meta.state = 'error';
    meta.error = cleanString(file?.code, 60) || 'download-failed';
    await saveState(true);
    return { ok: false, reason: meta.error };
  }
  let parsed;
  try {
    const bytes = decodeBase64ToBytes(file.fitBase64);
    parsed = await parseFiles([{
      name: cleanString(file.fileName, 160) || `garmin-${id}.fit`,
      fileName: cleanString(file.fileName, 160) || `garmin-${id}.fit`,
      size: bytes.byteLength, bytes,
    }]);
  } catch { parsed = null; }
  const item = Array.isArray(parsed) ? parsed[0] : null;
  if (!item?.ok || !item.recording) {
    meta.state = 'error';
    meta.error = cleanString(item?.error, 120) || 'fit-unreadable';
    await saveState(true);
    return { ok: false, reason: meta.error };
  }
  const recording = item.recording;
  recording.provider = providerFor(activity, now);
  if (mode === 'separate') {
    recording.provider = { ...recording.provider, manualSeparate: true, manualUnlink: false };
  }
  const fileName = recording.fileName || cleanString(file.fileName, 160) || `garmin-${id}.fit`;
  let planAction;
  if (mode === 'separate') {
    planAction = { kind: 'new', recording, stream: item.stream, fileName, fileSize: Number(file.size) || 0, originalTitle: recording.originalTitle || '' };
  } else {
    if (!meta.candidateActivityId || !meta.candidateWeekKey || !meta.candidateDay) {
      meta.state = 'needs-review';
      meta.error = 'no-match-candidate';
      await saveState(true);
      return { ok: false, reason: 'no-candidate' };
    }
    const week = state.weeks?.[meta.candidateWeekKey];
    const match = {
      activityId: meta.candidateActivityId,
      weekKey: meta.candidateWeekKey,
      day: meta.candidateDay,
      kind: meta.candidateKind || 'strength',
      sessionId: meta.candidateSessionId || week?.sessionId || null,
      weekSource: week?.source || null,
      conflict: false,
      canAttach: true,
    };
    const legacy = LEGACY_IMPORT_SOURCES.has(String(match.weekSource || ''));
    planAction = {
      kind: legacy ? 'enrich' : 'attach',
      recording, stream: item.stream, fileName, fileSize: Number(file.size) || 0,
      match, originalTitle: recording.originalTitle || '',
    };
  }
  const result = await commitActions(state, [planAction], { saveState: async () => true });
  const out = result?.ok === false ? null : result?.results?.[0];
  if (!result?.ok || !out || out.status === 'failed') {
    const liveMeta = state.garmin?.activities?.[id] || meta;
    liveMeta.state = 'error';
    liveMeta.error = cleanString(out?.error || result?.error, 120) || 'import-failed';
    await saveState(true);
    return { ok: false, reason: liveMeta.error };
  }
  const liveMeta = state.garmin?.activities?.[id] || meta;
  liveMeta.recordingId = out.recordingId || recording.id;
  liveMeta.state = 'synced';
  liveMeta.error = null;
  liveMeta.candidateId = null;
  liveMeta.candidateActivityId = null;
  liveMeta.candidateRecordingId = null;
  liveMeta.candidateWeekKey = null;
  liveMeta.candidateDay = null;
  liveMeta.candidateSessionId = null;
  liveMeta.candidateKind = null;
  await saveState(true);
  return { ok: true, state: 'synced', recordingId: liveMeta.recordingId, status: out.status };
}
