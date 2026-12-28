// @ts-check
import { recordingMatchesSession } from './attachment-scope.js';
// =============================================================================
// ACTIVITY RECORDINGS — links between FIT sensor evidence and History workouts
//
// Recording summaries and links are compact JSON in `appState.activityRecordings`;
// detailed streams live in IndexedDB (`activityStreams`). A standalone import
// creates one archived week with `week.recordingId`; attaching to an existing
// workout only sets `week.attachedRecordingId` and never creates another
// History row or modifies OpenHybrid-confirmed sets/notes/titles.
// =============================================================================
import {
  activityTypeDefinition, normalizeActivityType, activityTypeLabel, normalizeActivitySubtype,
} from './classification.js';
import { validSessionRpe } from '../metrics/session-rpe.js';
import { markArchivedWeekDirty, markRecordingsDirty, markStateSlicesDirty } from '../state/split-storage.js';
import { activityRecordKey, strengthActivityKey, runActivityKey, getCustomActivityTitle, copyActivityTitle } from './titles.js';
import { runSessionsForDay, upsertRunSession, clearRunSessions } from '../state/run-sessions.js';
import {
  compareRecordings, mergeRecordingMetadata, reconcileActivityStreams, summarizeActivityStream,
  routeMetadataFromStream,
} from './recording-reconcile.js';
import { scoreRecordingCandidate } from './garmin-match.js';

const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const DAY_MS = 86_400_000;
const isRecord = (value) => !!value && typeof value === 'object' && !Array.isArray(value);

function touchActivityPersistence(recording, weekKey) {
  markRecordingsDirty();
  if (weekKey) markArchivedWeekDirty(weekKey);
}


export function ensureActivityCollections(state) {
  if (!isRecord(state.activityTitles)) state.activityTitles = {};
  if (!isRecord(state.activityRecordings)) state.activityRecordings = {};
  if (!isRecord(state.activityTypeOverrides)) state.activityTypeOverrides = {};
  return state;
}

export function dayForLocalDate(localDate) {
  const [year, month, day] = String(localDate || '').split('-').map(Number);
  if (!year || !month || !day) return 'mon';
  return DAYS[new Date(Date.UTC(year, month - 1, day, 12)).getUTCDay()] || 'mon';
}

export function formatActivityDuration(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  const hours = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hours > 0) return `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function getRecording(state, recordingId) {
  if (!recordingId) return null;
  return state?.activityRecordings?.[recordingId] || null;
}

export function recordingsList(state) {
  return Object.values(state?.activityRecordings || {}).filter((recording) => isRecord(recording) && typeof recording.id === 'string');
}

export function recordingForActivity(state, activityId) {
  if (!activityId) return null;
  const direct = recordingsList(state).find((recording) =>
    recording.linkedActivityId === activityId || recording.standaloneActivityId === activityId);
  return direct || null;
}

export function recordingForWeekDay(state, weekKey, day) {
  const week = state?.weeks?.[weekKey];
  if (!week) return null;
  if (week.recordingId) return getRecording(state, week.recordingId);
  const recording = getRecording(state, week.attachedRecordingId);
  const id = strengthActivityKey(weekKey, day, week.sessionId);
  return recordingMatchesSession(recording, week, weekKey, day, id, 'strength') ? recording : null;
}

/** Activity id that a standalone import will produce. */
export function standaloneActivityIdFor(recording) {
  const classification = activityTypeDefinition(recording?.activityType);
  if (classification.kind === 'run') return `run:${recording.id}`;
  if (classification.kind === 'strength') return `strength:${recording.id}`;
  return activityRecordKey(recording.id);
}

function existingActivitySummary(state, weekKey, day) {
  const week = state?.weeks?.[weekKey] || {};
  const date = week.dates?.[day] || null;
  const sessions = runSessionsForDay(week, day);
  if (sessions.length) {
    return sessions.map((run, index) => ({
      activityId: runActivityKey(weekKey, day, run.sessionId || null, index),
      weekKey, day,
      kind: 'run',
      title: week.sessionTitle || run.name || (run.type === 'walk' ? 'Walk' : 'Run'),
      localDate: run.localDate || date,
      startTs: Number.isFinite(Number(run.startTs)) ? Number(run.startTs) : null,
      durationSec: parseTimeToSeconds(run.time),
      activityType: normalizeActivityType(run.activityType || (run.type === 'walk' ? 'walking' : 'running')),
      sessionId: run.sessionId || null,
      weekSource: week.source || null,
      hasRecording: !!(week.recordingId || week.attachedRecordingId || run.recordingId),
      weekHasMultipleRunsOrWork: sessions.length > 1,
      setTimestamps: [],
    }));
  }
  const id = strengthActivityKey(weekKey, day, week.sessionId || null);
  const lifts = week.lifts?.[day] || {};
  const workingSets = Object.values(lifts).reduce((sum, sets) => sum + (Array.isArray(sets) ? sets.filter((s) => s?.c === true).length : 0), 0);
  const stats = week.gymStats?.[day] || {};
  const hasStats = ['time', 'avgHR', 'maxHR', 'cals', 'trainingEffect', 'te', 'gymSets'].some((key) => stats[key] != null && String(stats[key]).trim() !== '');
  if (!workingSets && !hasStats) return [];
  const setTimestamps = [];
  for (const sets of Object.values(lifts)) {
    if (!Array.isArray(sets)) continue;
    for (const set of sets) {
      if (!set || set.c !== true) continue;
      const ts = Number(set.completedAt);
      if (Number.isFinite(ts) && ts > 0) setTimestamps.push(ts);
    }
  }
  setTimestamps.sort((a, b) => a - b);
  return [{
    activityId: id, weekKey, day, kind: 'strength',
    title: week.sessionTitle || (week.source === 'csv-import' ? 'Imported Workout' : 'Strength workout'),
    localDate: date,
    startTs: Number.isFinite(Number(stats.startTs)) ? Number(stats.startTs) : null,
    endTs: Number.isFinite(Number(stats.finishedAt)) ? Number(stats.finishedAt) : (Number.isFinite(Number(stats.endTs)) ? Number(stats.endTs) : null),
    durationSec: parseTimeToSeconds(stats.time),
    activityType: normalizeActivityType(week.activityType || 'strength'),
    sessionId: week.sessionId || null,
    weekSource: week.source || null,
    hasRecording: !!(week.recordingId || week.attachedRecordingId),
    hasOtherContent: runSessionsForDay(week, day).length > 0,
    setTimestamps,
  }];
}

export function parseTimeToSeconds(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  const text = String(value ?? '').trim();
  if (!text) return null;
  const parts = text.split(':').map(Number);
  if (parts.some((part) => !Number.isFinite(part))) return null;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return null;
}

function cloneRecording(value) {
  return value == null ? value : JSON.parse(JSON.stringify(value));
}

function effectiveRecordingType(incoming, existing) {
  const incomingUser = incoming?.activityTypeSource === 'user';
  const keepExistingUser = !incomingUser && existing?.activityTypeSource === 'user';
  const fallback = existing?.activityType || incoming?.detectedActivityType || incoming?.activityType || 'other';
  const type = normalizeActivityType(keepExistingUser ? existing.activityType : (incoming?.activityType || existing?.activityType || fallback), fallback);
  const source = incomingUser
    ? 'user'
    : (keepExistingUser || existing?.activityTypeSource === 'user' ? 'user' : (incoming?.activityTypeSource || existing?.activityTypeSource || 'fit'));
  return {
    type,
    source,
    detected: existing?.detectedActivityType || incoming?.detectedActivityType || type,
  };
}

/** Minimal strength projection for a standalone recording (never invents lifts). */
export function strengthStatsFromRecording(recording, stream = null) {
  const duration = recording.durationSec ?? recording.elapsedSec;
  const gymSets = (stream?.sets || []).filter((set) => set.repetitions > 0 || set.weightKg > 0).map((set, index) => ({
    set: index + 1,
    reps: set.repetitions || 0,
    weight: set.weightKg || 0,
    category: set.category || '',
  }));
  return {
    time: formatActivityDuration(duration),
    avgHR: recording.avgHR != null ? Math.round(recording.avgHR) : '',
    maxHR: recording.maxHR != null ? Math.round(recording.maxHR) : '',
    cals: recording.calories != null ? Math.round(recording.calories) : '',
    trainingEffect: recording.aerobicTrainingEffect != null ? recording.aerobicTrainingEffect : '',
    anaerobicTE: recording.anaerobicTrainingEffect != null ? recording.anaerobicTrainingEffect : '',
    gymSets: gymSets.length ? gymSets : null,
  };
}

function patchRunSessionMissingFields(target, recording) {
  const patch = { ...(target || {}), recordingId: recording.id };
  // Fill only missing/blank display fields from the recording; never overwrite
  // logged or previously saved values.
  if (!String(patch.dist || '').trim() && recording.distanceM != null && !activityTypeDefinition(recording.activityType).motorized) {
    patch.dist = (recording.distanceM / 1000).toFixed(2);
  }
  if (!String(patch.time || '').trim()) patch.time = formatActivityDuration(recording.durationSec ?? recording.elapsedSec);
  if (!String(patch.avgHR || '').trim() && recording.avgHR != null) patch.avgHR = Math.round(recording.avgHR);
  if (!String(patch.maxHR || '').trim() && recording.maxHR != null) patch.maxHR = Math.round(recording.maxHR);
  if (!String(patch.cals || '').trim() && recording.calories != null) patch.cals = Math.round(recording.calories);
  if (!patch.hrZones && recording.hrZones) patch.hrZones = recording.hrZones;
  if (!patch.trainingEffect && recording.aerobicTrainingEffect != null) patch.trainingEffect = recording.aerobicTrainingEffect;
  if (!patch.anaerobicTE && recording.anaerobicTrainingEffect != null) patch.anaerobicTE = recording.anaerobicTrainingEffect;
  return patch;
}

function runTypeForRecording(recording) {
  return activityTypeDefinition(recording.activityType).runType === 'walk' ? 'walk' : 'run';
}

/** Remove all run-session projections owned by a standalone recording. */
function clearOwnedRunSessions(week, recordingId, dayHint = null) {
  if (!week || !recordingId) return 0;
  let cleared = 0;
  const days = new Set([...(week.runSessions && typeof week.runSessions === 'object' ? Object.keys(week.runSessions) : []), ...(dayHint ? [dayHint] : [])]);
  for (const day of days) {
    for (const entry of [...runSessionsForDay(week, day)]) {
      if (!entry) continue;
      if (entry.sessionId === recordingId || entry.recordingId === recordingId) {
        cleared += clearRunSessions(week, day, entry.sessionId);
      }
    }
    if (week.runs?.[day]?.recordingId === recordingId && !runSessionsForDay(week, day).length) {
      week.runs[day] = { dist: '', time: '', rpe: '' };
    }
  }
  return cleared;
}

/**
 * Canonical classification reconciliation shared by the activity editor and
 * FIT reimport preview/update: migrates standalone activity ids + custom titles,
 * creates/removes the run-session projection, updates week class/gymStats and
 * preserves links for attached recordings.
 */
export function reconcileRecordingType(state, recording, previousTypeRaw, options = {}) {
  markRecordingsDirty();
  if (recording?.attachedWeekKey) markArchivedWeekDirty(recording.attachedWeekKey);
  ensureActivityCollections(state);
  const previous = normalizeActivityType(previousTypeRaw || recording?.activityType || 'other', 'other');
  const normalized = normalizeActivityType(recording?.activityType || previous, previous);
  const previousClass = activityTypeDefinition(previous).kind;
  const newClass = activityTypeDefinition(normalized).kind;
  recording.activityType = normalized;
  recording.activityClass = newClass;
  const stream = options.stream || null;
  if (recording.attachmentKind === 'standalone') {
    const oldId = options.previousActivityId || recording.linkedActivityId || recording.standaloneActivityId || standaloneActivityIdFor({ ...recording, activityType: previous });
    const newId = standaloneActivityIdFor(recording);
    if (oldId && newId && oldId !== newId) {
      if (getCustomActivityTitle(state, oldId)) copyActivityTitle(state, oldId, newId);
      if (state.activityTitles) delete state.activityTitles[oldId];
    }
    recording.linkedActivityId = newId;
    recording.standaloneActivityId = newId;
    const weekKey = recording.attachedWeekKey;
    const week = weekKey && state.weeks ? state.weeks[weekKey] : null;
    if (week) {
      const day = recording.attachedDay || options.day || Object.keys(week.dates || {})[0] || null;
      if (day && !recording.attachedDay) recording.attachedDay = day;
      week.activityType = normalized;
      week.activityClass = newClass;
      if (day) {
        if (newClass === 'run') {
          // Remove stale non-canonical owned sessions before ensuring one stable session.
          for (const entry of [...runSessionsForDay(week, day)]) {
            if (entry && (entry.sessionId === recording.id || entry.recordingId === recording.id) && entry.sessionId !== recording.id) {
              clearRunSessions(week, day, entry.sessionId);
            }
          }
          ensureStandaloneRunSession(week, day, recording, stream);
        } else {
          clearOwnedRunSessions(week, recording.id, day);
        }
        if (newClass === 'strength') {
          if (!isRecord(week.gymStats)) week.gymStats = {};
          const hasStats = previousClass === 'strength' && isRecord(week.gymStats[day]) && String(week.gymStats[day].time || '').trim() !== '';
          if (!hasStats) week.gymStats[day] = strengthStatsFromRecording(recording, stream);
        } else if (previousClass === 'strength') {
          const lifts = isRecord(week.lifts?.[day]) ? week.lifts[day] : {};
          const hasLifts = Object.values(lifts).some((sets) => Array.isArray(sets) && sets.length > 0);
          const hasNotes = String(week.notes?.[day] || '').trim() !== '';
          if (!hasLifts && !hasNotes && isRecord(week.gymStats)) week.gymStats[day] = {};
        }
      }
    }
    return {
      ok: true,
      activityId: newId,
      previousActivityId: oldId,
      previousType: previous,
      activityType: normalized,
      classificationChanged: previous !== normalized,
    };
  }
  // Attached / legacy / supplementary recording: keep links and logged workout
  // evidence; align a linked run session when the recording is run-like.
  const week = recording.attachedWeekKey && state.weeks ? state.weeks[recording.attachedWeekKey] : null;
  if (week && recording.attachedDay) {
    const day = recording.attachedDay;
    if (newClass === 'run') {
      const sessions = runSessionsForDay(week, day);
      const linkedSessionId = typeof recording.linkedActivityId === 'string' && recording.linkedActivityId.startsWith('run:')
        ? recording.linkedActivityId.slice(4) : null;
      const target = sessions.find((entry) => (linkedSessionId && entry.sessionId === linkedSessionId)
        || entry.recordingId === recording.id || entry.sessionId === recording.id);
      if (target) {
        upsertRunSession(week, day, {
          ...target,
          recordingId: target.recordingId || recording.id,
          type: runTypeForRecording(recording),
          activityType: normalized,
        }, {
          sessionId: target.sessionId, source: target.source, localDate: target.localDate, startTs: target.startTs,
        });
      }
    }
    week.activityTypeOverride = normalized;
  }
  return {
    ok: true,
    activityId: recording.linkedActivityId || recording.standaloneActivityId || null,
    previousActivityId: recording.linkedActivityId || null,
    previousType: previous,
    activityType: normalized,
    classificationChanged: previous !== normalized,
  };
}

function alternateRecordingSimilarity(candidate, recording) {
  if (!candidate || !recording || candidate.id === recording.id) return null;
  const startA = finiteOrNull(candidate.startTs);
  const startB = finiteOrNull(recording.startTs);
  if (startA == null || startB == null || Math.abs(startA - startB) > 5000) return null;
  if (candidate.localDate && recording.localDate && candidate.localDate !== recording.localDate) return null;
  const durA = finiteOrNull(candidate.durationSec ?? candidate.elapsedSec);
  const durB = finiteOrNull(recording.durationSec ?? recording.elapsedSec);
  if (durA != null && durB != null) {
    const delta = Math.abs(durA - durB);
    if (delta > Math.max(15, Math.max(durA, durB) * 0.03)) return null;
  }
  const sportA = String(candidate.recordedSport ?? '').trim().toLowerCase();
  const sportB = String(recording.recordedSport ?? '').trim().toLowerCase();
  if (sportA && sportB && sportA !== sportB) return null;
  const typeA = normalizeActivityType(candidate.activityType);
  const typeB = normalizeActivityType(recording.activityType);
  const defA = activityTypeDefinition(typeA);
  const defB = activityTypeDefinition(typeB);
  const compatible = typeA === typeB || defA.kind === defB.kind
    || ((defA.conditioning || defB.conditioning) && (defA.kind === 'activity' || defB.kind === 'activity'));
  if (!compatible) return null;
  const devA = candidate.device || null;
  const devB = recording.device || null;
  if (devA && devB) {
    const prodA = devA.productId ?? devA.productName ?? devA.model ?? null;
    const prodB = devB.productId ?? devB.productName ?? devB.model ?? null;
    if (prodA != null && prodB != null && String(prodA) !== String(prodB)) return null;
  }
  const reasons = [];
  let score = 6;
  if (startA === startB) { reasons.push('same_start_time'); score += 2; }
  else reasons.push('nearby_start_time');
  if (durA != null && durB != null) {
    if (Math.abs(durA - durB) <= 5) { reasons.push('matching_duration'); score += 2; }
    else { reasons.push('similar_duration'); score += 1; }
  }
  if (typeA === typeB) { reasons.push('same_activity_type'); score += 2; }
  else if (compatible) { reasons.push('compatible_activity_type'); score += 1; }
  if (devA && devB) { reasons.push('same_device_model'); score += 1; }
  return {
    score,
    reasons,
    confidence: score >= 11 ? 'high' : score >= 8 ? 'medium' : 'low',
    conflict: false,
    comparison: compareRecordings(recording, candidate),
  };
}

/** Existing recordings that look like alternate exports of the same workout. */
export function findAlternateRecordingMatches(state, recording) {
  const out = [];
  for (const candidate of recordingsList(state)) {
    if (!candidate || candidate.id === recording?.id) continue;
    const similarity = alternateRecordingSimilarity(candidate, recording);
    if (!similarity) continue;
    out.push({
      recordingId: candidate.id,
      id: candidate.id,
      title: candidate.originalTitle || candidate.title || activityTypeLabel(candidate.activityType),
      localDate: candidate.localDate || recording?.localDate || '',
      attachmentKind: candidate.attachmentKind || null,
      linkedActivityId: candidate.linkedActivityId || candidate.standaloneActivityId || null,
      activityType: normalizeActivityType(candidate.activityType),
      ...similarity,
    });
  }
  out.sort((a, b) => b.score - a.score || String(b.localDate || '').localeCompare(String(a.localDate || '')));
  return out;
}

/**
 * Find existing recordings and potential workouts that could match a new FIT
 * recording. Never mutates; UI presents these so the athlete explicitly picks
 * import-as-new, attach, or enrich.
 */
export function findImportMatches(state, recording) {
  ensureActivityCollections(state);
  const existingRecording = getRecording(state, recording.id);
  const alternateRecordingMatches = existingRecording ? [] : findAlternateRecordingMatches(state, recording);
  const matches = [];
  const start = finiteOrNull(recording.startTs);
  const date = recording.localDate;
  for (const [weekKey, week] of Object.entries(state.weeks || {})) {
    if (!isRecord(week)) continue;
    const days = new Set([...Object.keys(week.dates || {}), ...Object.keys(week.lifts || {}), ...Object.keys(week.runSessions || {})]);
    for (const day of days) {
      const localDate = week.dates?.[day] || null;
      if (date && localDate && date !== localDate && Math.abs(Date.parse(`${date}T12:00:00Z`) - Date.parse(`${localDate}T12:00:00Z`)) > 2 * DAY_MS) continue;
      const candidates = existingActivitySummary(state, weekKey, day);
      for (const candidate of candidates) {
        if (candidate.activityId === existingRecording?.linkedActivityId) continue;
        if (week.attachedRecordingId === recording.id) continue;
        if (!date && start != null && candidate.localDate && !candidate.startTs) continue;
        const evidence = scoreRecordingCandidate(recording, candidate);
        if (!evidence.reasons.length) continue;
        matches.push({
          ...candidate,
          score: evidence.score,
          confidence: evidence.confidence,
          reasons: evidence.reasons,
          reasonLabels: evidence.reasonLabels,
          conflict: evidence.conflict,
          compatible: evidence.compatible,
          canAttach: evidence.canAttach,
          matchEvidence: evidence.evidence,
        });
      }
    }
  }
  // Non-week standalone recordings/activities? Legacy archived weeks are already scanned.
  const legacyMatches = matches
    .filter((match) => match.kind !== 'activity')
    .sort((a, b) => b.score - a.score || String(a.localDate || '').localeCompare(String(b.localDate || '')) || String(a.activityId || '').localeCompare(String(b.activityId || '')));
  return {
    existingRecording,
    duplicateRecording: !!existingRecording,
    reconciliation: existingRecording ? compareRecordings(recording, existingRecording) : null,
    alternateRecordingMatches,
    legacyCandidate: !existingRecording && legacyMatches.length ? legacyMatches[0] : null,
    matches: legacyMatches,
  };
}

function finiteOrNull(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function splitSummaryFromStream(stream) {
  const laps = Array.isArray(stream?.laps) ? stream.laps : [];
  return laps.map((lap, index) => ({
    lap: index + 1,
    time: lap.durationSec ?? lap.elapsedSec ?? 0,
    dist: lap.distanceM != null ? lap.distanceM / 1000 : 0,
    avgHR: lap.avgHR ?? 0,
  }));
}

/** Build the persisted run-session projection for a standalone run/walk recording. */
export function runFieldsFromRecording(recording, stream = null) {
  const classification = activityTypeDefinition(recording.activityType);
  const duration = recording.durationSec ?? recording.elapsedSec;
  const laps = Array.isArray(stream?.laps) ? stream.laps : [];
  return {
    dist: recording.distanceM != null ? (recording.distanceM / 1000).toFixed(2) : '',
    time: formatActivityDuration(duration),
    type: classification.runType === 'walk' ? 'walk' : 'run',
    rpe: '',
    name: recording.originalTitle || activityTypeLabel(recording.activityType),
    activityType: normalizeActivityType(recording.activityType),
    recordingId: recording.id,
    avgHR: recording.avgHR != null ? Math.round(recording.avgHR) : '',
    maxHR: recording.maxHR != null ? Math.round(recording.maxHR) : '',
    elev: recording.totalAscentM != null ? Math.round(recording.totalAscentM) : '',
    descent: recording.totalDescentM != null ? Math.round(recording.totalDescentM) : '',
    cals: recording.calories != null ? Math.round(recording.calories) : '',
    avgCadence: recording.avgCadence != null ? Math.round(recording.avgCadence) : '',
    cadenceUnit: recording.cadenceUnit || '',
    cadenceNormalization: recording.cadenceNormalization ? { ...recording.cadenceNormalization } : null,
    trainingEffect: recording.aerobicTrainingEffect != null ? recording.aerobicTrainingEffect : '',
    anaerobicTE: recording.anaerobicTrainingEffect != null ? recording.anaerobicTrainingEffect : '',
    hrZones: recording.hrZones || null,
    splits: laps.map((lap, index) => ({
      lap: index + 1,
      time: lap.durationSec ?? lap.elapsedSec ?? 0,
      dist: lap.distanceM != null ? lap.distanceM / 1000 : 0,
      avgHR: lap.avgHR ?? 0,
    })),
    notes: '',
  };
}

/** Ensure one standalone run session exists for a recording without duplicating. */
function ensureStandaloneRunSession(week, day, recording, stream = null) {
  const localDate = recording.localDate || week.dates?.[day] || '';
  const sessions = runSessionsForDay(week, day);
  const existing = sessions.find((run) => run.sessionId === recording.id || run.recordingId === recording.id);
  if (existing) {
    const patch = patchRunSessionMissingFields({
      ...existing,
      type: runTypeForRecording(recording),
      activityType: normalizeActivityType(recording.activityType),
    }, recording);
    upsertRunSession(week, day, patch, {
      sessionId: existing.sessionId || recording.id, source: existing.source || 'fit',
      localDate: existing.localDate || localDate, startTs: existing.startTs ?? recording.startTs,
    });
    return;
  }
  const fields = runFieldsFromRecording(recording, stream);
  upsertRunSession(week, day, fields, { sessionId: recording.id, source: 'fit', localDate, startTs: recording.startTs });
}

/** Clear any week or run-session link pointing at this recording without deleting it. */
function clearRecordingLinks(state, recordingId) {
  if (!state?.weeks || !recordingId) return;
  for (const week of Object.values(state.weeks)) {
    if (!isRecord(week)) continue;
    if (week.attachedRecordingId === recordingId) delete week.attachedRecordingId;
    const byDay = week.runSessions;
    if (!byDay || typeof byDay !== 'object') continue;
    for (const day of Object.keys(byDay)) {
      const list = Array.isArray(byDay[day]) ? byDay[day] : [];
      for (const run of list) {
        if (run && run.recordingId === recordingId) {
          upsertRunSession(week, day, { ...run, recordingId: null }, {
            sessionId: run.sessionId, source: run.source, localDate: run.localDate, startTs: run.startTs,
          });
        }
      }
    }
  }
}

/** Create a standalone archived week/activity row for a new recording. */
export function applyStandaloneRecording(state, recording, options = {}) {
  markRecordingsDirty();
  ensureActivityCollections(state);
  if (!state.weeks) state.weeks = {};
  const id = recording.id;
  const existingWeekKey = Object.values(state.weeks).find((week) => week?.recordingId === id) ? true : false;
  if (existingWeekKey || state.activityRecordings[id]) return { ok: false, reason: 'already-imported' };
  const localDate = String(recording.localDate || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(localDate)) return { ok: false, reason: 'missing-date' };
  const day = options.day || dayForLocalDate(localDate);
  const weekKey = `arch:fit:${id}`;
  const classification = activityTypeDefinition(recording.activityType);
  const week = {
    activationId: 'imported',
    programId: 'imported',
    sessionId: id,
    sessionTitle: recording.originalTitle || recording.title || activityTypeLabel(recording.activityType),
    source: 'fit-import',
    sourceActivityId: `fit:${id}`,
    recordingId: id,
    activityType: normalizeActivityType(recording.activityType),
    activityClass: classification.kind,
    dates: { [day]: localDate },
    lifts: { [day]: {} },
    liftOrder: { [day]: [] },
    liftMeta: { [day]: {} },
    notes: { [day]: '' },
    gymRpe: { [day]: '' },
    bodyWeight: {},
    gymStats: { [day]: {} },
    sessionStatus: { [day]: 'finished' },
    sessionSummary: {},
    runs: {},
    runSessions: {},
  };
  let activityId;
  if (classification.kind === 'run') {
    activityId = `run:${id}`;
    const run = runFieldsFromRecording({ ...recording, id }, options.stream);
    upsertRunSession(week, day, run, { sessionId: id, source: 'fit', localDate, startTs: recording.startTs });
  } else if (classification.kind === 'strength') {
    activityId = `strength:${id}`;
    week.gymStats[day] = strengthStatsFromRecording(recording, options.stream);
  } else {
    activityId = activityRecordKey(id);
  }
  state.weeks[weekKey] = week;
  state.activityRecordings[id] = {
    ...cloneRecording(recording),
    importedAt: recording.importedAt || Date.now(),
    updatedAt: Date.now(),
    linkedActivityId: activityId,
    standaloneActivityId: activityId,
    attachedWeekKey: weekKey,
    attachedDay: day,
    attachmentKind: 'standalone',
    supplementary: false,
    legacyEnriched: false,
  };
  return { ok: true, activityId, weekKey, day };
}

/** Attach/update a recording on an existing workout without creating a duplicate. */
export function applyAttachRecording(state, recording, match, options = {}) {
  markRecordingsDirty();
  markArchivedWeekDirty(match?.weekKey || options?.weekKey || '');
  ensureActivityCollections(state);
  const weekKey = match?.weekKey || options.weekKey;
  const day = match?.day || options.day;
  const week = state?.weeks?.[weekKey];
  if (!week || !day) return { ok: false, reason: 'workout-not-found' };
  let replacedRecordingId = null;
  if (week.attachedRecordingId && week.attachedRecordingId !== recording.id) {
    if (options.replaceExisting === false) return { ok: false, reason: 'already-attached' };
    replacedRecordingId = week.attachedRecordingId;
    clearRecordingLinks(state, replacedRecordingId);
    delete state.activityRecordings[replacedRecordingId];
    delete week.attachedRecordingId;
  }
  // If this recording id already exists and points at a standalone import,
  // do not silently orphan that week unless the caller explicitly reconciles a
  // confirmed later match (the old standalone row is removed so history shows
  // one authoritative workout, not a duplicate).
  const existing = getRecording(state, recording.id);
  if (existing?.attachmentKind === 'standalone' && existing.attachedWeekKey !== weekKey) {
    if (options.reconcileStandalone !== true) return { ok: false, reason: 'recording-exists-standalone' };
    const oldWeekKey = existing.attachedWeekKey;
    const oldWeek = state.weeks?.[oldWeekKey];
    if (oldWeek && String(oldWeek.recordingId || '') === existing.id) {
      delete state.weeks[oldWeekKey];
      markArchivedWeekDirty(oldWeekKey);
    }
  }
  if (existing) clearRecordingLinks(state, recording.id);
  const activityId = match?.activityId || existingActivitySummary(state, weekKey, day)[0]?.activityId || null;
  const matchKind = match?.kind || existingActivitySummary(state, weekKey, day)[0]?.kind || null;
  const matchSessionId = match?.sessionId || existingActivitySummary(state, weekKey, day)[0]?.sessionId || null;
  const sessionFields = recording.sessionFields && typeof recording.sessionFields === 'object' ? recording.sessionFields : null;
  if (matchKind === 'run' && matchSessionId) {
    // Run sessions can share a day. Link the exact session so a second run is
    // never overwritten and no duplicate History row is created.
    const list = runSessionsForDay(week, day);
    const target = list.find((run) => run.sessionId === matchSessionId);
    if (!target) return { ok: false, reason: 'workout-not-found' };
    if (target.recordingId && target.recordingId !== recording.id) {
      if (options.replaceExisting === false) return { ok: false, reason: 'already-attached' };
      replacedRecordingId = target.recordingId;
      clearRecordingLinks(state, replacedRecordingId);
      delete state.activityRecordings[replacedRecordingId];
    }
    const patch = patchRunSessionMissingFields({ ...target, recordingId: recording.id }, recording);
    if (!patch.splits && Array.isArray(options.reconciledStream?.laps || options.stream?.laps)) {
      patch.splits = splitSummaryFromStream(options.reconciledStream || options.stream);
    }
    if (sessionFields && typeof sessionFields === 'object' && sessionFields.activityType) patch.activityType = normalizeActivityType(sessionFields.activityType);
    upsertRunSession(week, day, patch, {
      sessionId: matchSessionId, source: target.source, localDate: target.localDate,
      startTs: target.startTs, updatedTs: Date.now(),
    });
  } else {
    week.attachedRecordingId = recording.id;
  }
  const typeInfo = effectiveRecordingType(recording, existing);
  const reconciledStream = options.reconciledStream || null;
  const streamSummary = reconciledStream ? summarizeActivityStream(reconciledStream, existing?.streamSummary || {}) : null;
  const routeMeta = reconciledStream ? routeMetadataFromStream(reconciledStream) : null;
  const mergedMeta = existing
    ? mergeRecordingMetadata(recording, existing, {
      mode: 'merge',
      streamSummary,
      routePointCount: routeMeta?.routePointCount,
      routeBounds: routeMeta?.routeBounds,
    }).merged
    : cloneRecording(recording);
  state.activityRecordings[recording.id] = {
    ...mergedMeta,
    id: recording.id,
    importedAt: existing?.importedAt || recording.importedAt || Date.now(),
    updatedAt: Date.now(),
    activityType: typeInfo.type,
    activityClass: activityTypeDefinition(typeInfo.type).kind,
    activityTypeSource: typeInfo.source,
    detectedActivityType: typeInfo.detected,
    recordedSport: existing?.recordedSport ?? recording.recordedSport ?? null,
    recordedSubSport: existing?.recordedSubSport ?? recording.recordedSubSport ?? null,
    linkedActivityId: activityId,
    standaloneActivityId: null,
    attachedWeekKey: weekKey,
    attachedDay: day,
    attachmentKind: 'supplementary',
    supplementary: true,
    legacyEnriched: false,
  };
  return { ok: true, activityId, weekKey, day, replacedRecordingId };
}

/** Link a comprehensive FIT recording to a summary-only legacy imported activity. */
export function applyLegacyEnrichment(state, recording, match, options = {}) {
  markRecordingsDirty();
  markArchivedWeekDirty(match?.weekKey || options?.weekKey || '');
  ensureActivityCollections(state);
  const weekKey = match?.weekKey || options.weekKey;
  const day = match?.day || options.day;
  const week = state?.weeks?.[weekKey];
  if (!week || !day) return { ok: false, reason: 'workout-not-found' };
  let replacedRecordingId = null;
  if (week.attachedRecordingId && week.attachedRecordingId !== recording.id) {
    if (options.replaceExisting === false) return { ok: false, reason: 'already-attached' };
    replacedRecordingId = week.attachedRecordingId;
    clearRecordingLinks(state, replacedRecordingId);
    delete state.activityRecordings[replacedRecordingId];
    delete week.attachedRecordingId;
  }
  const existingRec = getRecording(state, recording.id);
  if (existingRec?.attachmentKind === 'standalone' && existingRec.attachedWeekKey !== weekKey) {
    return { ok: false, reason: 'recording-exists-standalone' };
  }
  if (existingRec) clearRecordingLinks(state, recording.id);
  week.attachedRecordingId = recording.id;
  const activityId = match?.activityId || existingActivitySummary(state, weekKey, day)[0]?.activityId || null;
  const runMatch = match?.kind === 'run' && match?.sessionId ? match : null;
  if (runMatch) {
    const target = runSessionsForDay(week, day).find((run) => run.sessionId === runMatch.sessionId);
    if (target) {
      const patch = patchRunSessionMissingFields({ ...target, recordingId: recording.id }, recording);
      if (Array.isArray(options.stream?.laps) && !patch.splits) patch.splits = splitSummaryFromStream(options.stream);
      upsertRunSession(week, day, patch, {
        sessionId: target.sessionId, source: target.source, localDate: target.localDate, startTs: target.startTs,
      });
    }
  }
  const typeInfo = effectiveRecordingType(recording, existingRec);
  const reconciledStream = options.reconciledStream || null;
  const streamSummary = reconciledStream ? summarizeActivityStream(reconciledStream, existingRec?.streamSummary || {}) : null;
  const routeMeta = reconciledStream ? routeMetadataFromStream(reconciledStream) : null;
  const mergedMeta = existingRec
    ? mergeRecordingMetadata(recording, existingRec, {
      mode: 'merge',
      streamSummary,
      routePointCount: routeMeta?.routePointCount,
      routeBounds: routeMeta?.routeBounds,
    }).merged
    : cloneRecording(recording);
  state.activityRecordings[recording.id] = {
    ...mergedMeta,
    id: recording.id,
    importedAt: existingRec?.importedAt || recording.importedAt || Date.now(),
    updatedAt: Date.now(),
    activityType: typeInfo.type,
    activityClass: activityTypeDefinition(typeInfo.type).kind,
    activityTypeSource: typeInfo.source,
    detectedActivityType: typeInfo.detected,
    recordedSport: existingRec?.recordedSport ?? recording.recordedSport ?? null,
    recordedSubSport: existingRec?.recordedSubSport ?? recording.recordedSubSport ?? null,
    linkedActivityId: activityId,
    standaloneActivityId: null,
    attachedWeekKey: weekKey,
    attachedDay: day,
    attachmentKind: 'legacy',
    supplementary: false,
    legacyEnriched: true,
  };
  return { ok: true, activityId, weekKey, day, replacedRecordingId };
}

/** Detach a supplementary or legacy-enriched recording without touching the workout. */
export function detachRecording(state, recordingId) {
  markRecordingsDirty();
  markArchivedWeekDirty(getRecording(state, recordingId)?.attachedWeekKey || '');
  const recording = getRecording(state, recordingId);
  if (!recording) return { ok: false, reason: 'missing-recording' };
  if (recording.attachmentKind === 'standalone') return { ok: false, reason: 'standalone-activity' };
  clearRecordingLinks(state, recordingId);
  const week = state.weeks?.[recording.attachedWeekKey];
  if (week && week.attachedRecordingId === recordingId) delete week.attachedRecordingId;
  delete state.activityRecordings[recordingId];
  return { ok: true, recording, weekKey: recording.attachedWeekKey, day: recording.attachedDay, activityId: recording.linkedActivityId, deleteStream: true };
}

/**
 * Refresh an existing recording from a re-imported or alternate FIT export
 * without creating another History row, recording or stream. In merge mode
 * richer existing fields/channels always win and incoming data only fills gaps;
 * replace mode is the explicit destructive sensor-data replacement. Titles,
 * notes, classification, links, attachments and logged exercise evidence are
 * preserved in both modes.
 */
export function applyRecordingUpdate(state, recording, existing, options = {}) {
  markRecordingsDirty();
  markArchivedWeekDirty(existing?.attachedWeekKey || recording?.attachedWeekKey || '');
  ensureActivityCollections(state);
  if (!existing) return { ok: false, reason: 'missing-recording' };
  if (existing.id !== recording.id && options.targetRecordingId !== existing.id) {
    return { ok: false, reason: 'identity-mismatch' };
  }
  const mode = options.mode === 'replace' ? 'replace' : 'merge';
  const previousType = normalizeActivityType(existing.activityType || 'other', 'other');
  const previousActivityId = existing.linkedActivityId || existing.standaloneActivityId || null;
  const typeInfo = effectiveRecordingType(recording, existing);
  const reconciledStream = options.reconciledStream || null;
  const streamSummary = reconciledStream
    ? summarizeActivityStream(reconciledStream, existing.streamSummary || {})
    : null;
  const routeMeta = reconciledStream ? routeMetadataFromStream(reconciledStream) : null;
  const metadataResult = mergeRecordingMetadata(recording, existing, {
    mode,
    now: options.now,
    streamSummary,
    routePointCount: routeMeta?.routePointCount,
    routeBounds: routeMeta?.routeBounds,
  });
  const merged = metadataResult.merged;
  merged.id = existing.id;
  merged.importedAt = existing.importedAt || recording.importedAt || Date.now();
  merged.updatedAt = options.now ?? Date.now();
  merged.linkedActivityId = existing.linkedActivityId;
  merged.standaloneActivityId = existing.standaloneActivityId;
  merged.attachedWeekKey = existing.attachedWeekKey;
  merged.attachedDay = existing.attachedDay;
  merged.attachmentKind = existing.attachmentKind;
  merged.supplementary = existing.supplementary;
  merged.legacyEnriched = existing.legacyEnriched;
  merged.importedLegacyEnriched = existing.importedLegacyEnriched;
  merged.activityType = typeInfo.type;
  merged.activityClass = activityTypeDefinition(typeInfo.type).kind;
  merged.activityTypeSource = typeInfo.source;
  merged.detectedActivityType = typeInfo.detected;
  merged.recordedSport = existing.recordedSport ?? recording.recordedSport ?? null;
  merged.recordedSubSport = existing.recordedSubSport ?? recording.recordedSubSport ?? null;
  if (!merged.notes && recording.notes) merged.notes = recording.notes;
  state.activityRecordings[existing.id] = merged;
  const classification = reconcileRecordingType(state, merged, previousType, {
    stream: reconciledStream || options.stream || null,
    previousActivityId,
  });
  return {
    ok: true,
    recording: merged,
    updated: true,
    mode,
    targetRecordingId: existing.id,
    sourceRecordingId: recording.id,
    classification,
    activityId: classification.activityId,
    previousActivityId: classification.previousActivityId,
    report: {
      ...metadataResult.report,
      stream: options.streamReport || null,
      comparison: options.comparison || null,
    },
  };
}

/**
 * Add or edit athlete-entered session metadata on an existing recording
 * without creating a duplicate recording or touching imported sensor evidence.
 * @param {any} state
 * @param {string} recordingId
 * @param {{ sessionRpe?: unknown, notes?: unknown, activitySubtype?: unknown }} input
 */
export function setRecordingUserFields(state, recordingId, input = {}) {
  markRecordingsDirty();
  markArchivedWeekDirty(getRecording(state, recordingId)?.attachedWeekKey || '');
  ensureActivityCollections(state);
  const recording = getRecording(state, recordingId);
  if (!recording) return { ok: false, reason: 'missing-recording' };
  if (Object.prototype.hasOwnProperty.call(input, 'sessionRpe')) {
    const value = validSessionRpe(input.sessionRpe);
    if (input.sessionRpe != null && String(input.sessionRpe).trim() !== '' && value == null) {
      return { ok: false, reason: 'invalid-rpe' };
    }
    if (value == null) {
      delete recording.sessionRpe;
      delete recording.rpe;
    } else {
      recording.sessionRpe = value;
      delete recording.rpe;
    }
  }
  if (Object.prototype.hasOwnProperty.call(input, 'notes')) {
    const text = typeof input.notes === 'string' ? input.notes.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 2000) : '';
    recording.notes = text;
  }
  if (Object.prototype.hasOwnProperty.call(input, 'activitySubtype')) {
    const subtype = normalizeActivitySubtype(input.activitySubtype);
    if (input.activitySubtype != null && String(input.activitySubtype).trim() !== '' && subtype == null) {
      return { ok: false, reason: 'invalid-subtype' };
    }
    if (subtype == null) delete recording.activitySubtype;
    else recording.activitySubtype = subtype;
  }
  recording.updatedAt = Date.now();
  return { ok: true, recording: cloneRecording(recording) };
}

/** Update the effective user classification while preserving the recorded FIT sport. */
export function setRecordingActivityType(state, recordingId, type, options = {}) {
  markRecordingsDirty();
  markArchivedWeekDirty(getRecording(state, recordingId)?.attachedWeekKey || '');
  ensureActivityCollections(state);
  const recording = getRecording(state, recordingId);
  if (!recording) return { ok: false, reason: 'missing-recording' };
  const previous = normalizeActivityType(recording.activityType || 'other', 'other');
  const normalized = normalizeActivityType(type, previous);
  recording.activityType = normalized;
  const result = reconcileRecordingType(state, recording, previous, options);
  recording.activityTypeSource = 'user';
  recording.updatedAt = Date.now();
  return { ok: true, recording, previous, ...result, activityType: normalized };
}


/** Whether the recording is linked to an existing workout/workout row. */
export function recordingIsLinked(state, recording) {
  if (!recording) return false;
  if (recording.attachedWeekKey && state.weeks?.[recording.attachedWeekKey]) return true;
  return !!(recording.linkedActivityId && recordingForActivity(state, recording.linkedActivityId));
}

/**
 * Sanitize imported recording summaries. Unknown/hostile structures are
 * dropped/reported rather than reaching detail rendering, share cards or
 * matching logic. Sensor streams are separate (validated by the backup stream
 * archive importer), never trusted from arbitrary state JSON.
 * @param {any} raw
 * @param {{ dropped?: Array<{kind:string,id:string,reason:string}>, max?: number }} [options]
 */
export function sanitizeActivityRecordings(raw, options = {}) {
  const out = Object.create(null);
  if (raw == null) return out;
  if (!isRecord(raw)) {
    options.dropped?.push({ kind: 'activity recording', id: '', reason: 'recordings collection is not a map' });
    return out;
  }
  const max = Number(options.max) || 2000;
  let count = 0;
  for (const [key, value] of Object.entries(raw)) {
    if (count >= max) break;
    if (!key || key.length > 160 || key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    if (!isRecord(value) || value.id !== key || !/^fit_[0-9a-f]{8,32}$/.test(key)) {
      options.dropped?.push({ kind: 'activity recording', id: key, reason: 'invalid recording identity or shape' });
      continue;
    }
    const clean = sanitizeRecordingFields(value, options.dropped);
    if (!clean) continue;
    out[key] = clean;
    count += 1;
  }
  return out;
}

function sanitizeRecordingFields(value, dropped) {
  const type = normalizeActivityType(value.activityType, 'other');
  const detected = normalizeActivityType(value.detectedActivityType, type);
  const startTs = Number(value.startTs);
  if (!Number.isFinite(startTs) || startTs <= 0) {
    dropped?.push({ kind: 'activity recording', id: value.id, reason: 'invalid recording start time' });
    return null;
  }
  const num = (raw, min = -1e12, max = 1e12) => {
    if (raw == null || raw === '') return null;
    const n = Number(raw);
    return Number.isFinite(n) && n >= min && n <= max ? n : null;
  };
  const str = (raw, max = 160) => (typeof raw === 'string' ? raw.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, max) : null);
  const safeId = (raw) => {
    if (typeof raw !== 'string' || !raw || raw.length > 220) return null;
    if (/^[a-z]+:[A-Za-z0-9_:%.-]+$/.test(raw) || /^[A-Za-z0-9_:%-]+$/.test(raw)) return raw;
    return null;
  };
  const localDate = str(value.localDate, 10);
  if (!localDate || !/^\d{4}-\d{2}-\d{2}$/.test(localDate)) {
    dropped?.push({ kind: 'activity recording', id: value.id, reason: 'invalid recording local date' });
    return null;
  }
  const hrZones = sanitizeHrZones(value.hrZones);
  const device = isRecord(value.device) ? {
    manufacturer: str(value.device.manufacturer, 50),
    productId: num(value.device.productId, 0, 1e6),
    productName: str(value.device.productName, 80),
    model: str(value.device.model, 80),
    softwareVersion: num(value.device.softwareVersion, 0, 1e9),
    sourceFileType: str(value.device.sourceFileType, 30),
    sensors: Array.isArray(value.device.sensors) ? value.device.sensors.slice(0, 16).filter(isRecord).map((sensor) => ({
      deviceIndex: num(sensor.deviceIndex, 0, 255),
      manufacturer: str(sensor.manufacturer, 50),
      productId: num(sensor.productId, 0, 1e6),
      productName: str(sensor.productName, 80),
      softwareVersion: num(sensor.softwareVersion, 0, 1e9),
      sourceType: str(sensor.sourceType, 40),
      sensorPosition: str(sensor.sensorPosition, 40),
      batteryStatus: str(sensor.batteryStatus, 30),
    })) : [],
  } : null;
  const summaryRaw = isRecord(value.streamSummary) ? value.streamSummary : {};
  const streamSummary = {
    sampleCount: Math.max(0, Math.round(num(summaryRaw.sampleCount, 0, 1000000) || 0)),
    firstTimestamp: num(summaryRaw.firstTimestamp, 0, 1e15),
    lastTimestamp: num(summaryRaw.lastTimestamp, 0, 1e15),
    fields: Array.isArray(summaryRaw.fields) ? summaryRaw.fields.filter((f) => typeof f === 'string' && /^[A-Za-z0-9_]{1,40}$/.test(f)).slice(0, 60) : [],
    hasGps: summaryRaw.hasGps === true,
    hasHr: summaryRaw.hasHr === true,
    hasPower: summaryRaw.hasPower === true,
    hasCadence: summaryRaw.hasCadence === true,
    hasElevation: summaryRaw.hasElevation === true,
    hasTemperature: summaryRaw.hasTemperature === true,
    hrSampleCount: Math.max(0, Math.round(num(summaryRaw.hrSampleCount, 0, 1000000) || 0)),
    gapCount: Math.max(0, Math.round(num(summaryRaw.gapCount, 0, 1000000) || 0)),
    smartRecordingSuspected: summaryRaw.smartRecordingSuspected === true,
    developerFieldCount: Math.max(0, Math.round(num(summaryRaw.developerFieldCount, 0, 128) || 0)),
    duplicateTimestampsMerged: Math.max(0, Math.round(num(summaryRaw.duplicateTimestampsMerged, 0, 1000000) || 0)),
    droppedSamples: Math.max(0, Math.round(num(summaryRaw.droppedSamples, 0, 1000000) || 0)),
    sampleLimitReached: summaryRaw.sampleLimitReached === true,
  };
  const attachmentKind = ['standalone', 'supplementary', 'legacy'].includes(value.attachmentKind) ? value.attachmentKind : null;
  const activityId = safeId(value.linkedActivityId) || safeId(value.standaloneActivityId);
  if (activityId && value.linkedActivityId && !safeId(value.linkedActivityId)) {
    dropped?.push({ kind: 'activity recording', id: value.id, reason: 'invalid recording activity link' });
  }
  const warnings = Array.isArray(value.warnings)
    ? value.warnings.filter((w) => typeof w === 'string').slice(0, 20).map((w) => w.slice(0, 240))
    : [];
  const maxString = (raw) => {
    const text = str(raw, 500);
    return text == null ? null : text;
  };
  const recording = {
    id: value.id,
    version: 1,
    source: 'fit',
    fileName: maxString(value.fileName),
    fileSizeBytes: num(value.fileSizeBytes, 0, 100 * 1024 * 1024),
    fileHashPrefix: str(value.fileHashPrefix, 32),
    importedAt: num(value.importedAt, 0, 1e15),
    updatedAt: num(value.updatedAt, 0, 1e15),
    title: maxString(value.title) || str(value.originalTitle, 500) || activityTypeLabel(type),
    originalTitle: maxString(value.originalTitle) || str(value.title, 500) || activityTypeLabel(type),
    activityType: type,
    detectedActivityType: detected,
    activityTypeSource: value.activityTypeSource === 'user' ? 'user' : 'fit',
    activityClass: activityTypeDefinition(type).kind,
    recordedSport: typeof value.recordedSport === 'string' || typeof value.recordedSport === 'number' ? value.recordedSport : null,
    recordedSubSport: typeof value.recordedSubSport === 'string' || typeof value.recordedSubSport === 'number' ? value.recordedSubSport : null,
    startTs,
    endTs: num(value.endTs, 0, 1e15),
    localDate,
    startTimeMs: startTs,
    timeZoneOffsetMinutes: num(value.timeZoneOffsetMinutes, -840, 840),
    durationSec: num(value.durationSec, 0, 86400 * 7),
    elapsedSec: num(value.elapsedSec, 0, 86400 * 7),
    movingSec: num(value.movingSec, 0, 86400 * 7),
    pausedSec: num(value.pausedSec, 0, 86400 * 7),
    distanceM: num(value.distanceM, 0, 1e8),
    calories: num(value.calories, 0, 1e6),
    activeCalories: num(value.activeCalories, 0, 1e6),
    avgHR: num(value.avgHR, 0, 300),
    maxHR: num(value.maxHR, 0, 300),
    minHR: num(value.minHR, 0, 300),
    aerobicTrainingEffect: num(value.aerobicTrainingEffect, 0, 5),
    anaerobicTrainingEffect: num(value.anaerobicTrainingEffect, 0, 5),
    trainingLoad: num(value.trainingLoad, 0, 1e6),
    trainingStressScore: num(value.trainingStressScore, 0, 1e6),
    intensityFactor: num(value.intensityFactor, 0, 20),
    recoveryTimeMin: num(value.recoveryTimeMin, 0, 1e5),
    performanceCondition: num(value.performanceCondition, -100, 100),
    respirationAvg: num(value.respirationAvg, 0, 120),
    respirationMax: num(value.respirationMax, 0, 120),
    respirationMin: num(value.respirationMin, 0, 120),
    vo2Max: num(value.vo2Max, 0, 120),
    primaryBenefit: str(value.primaryBenefit, 40),
    avgSpeedMps: num(value.avgSpeedMps, 0, 200),
    maxSpeedMps: num(value.maxSpeedMps, 0, 200),
    avgPaceSecPerKm: num(value.avgPaceSecPerKm, 0, 86400),
    avgCadence: num(value.avgCadence, 0, 500),
    maxCadence: num(value.maxCadence, 0, 500),
    cadenceUnit: ['spm', 'rpm', ''].includes(String(value.cadenceUnit || '')) ? String(value.cadenceUnit || '') : null,
    cadenceNormalization: isRecord(value.cadenceNormalization) ? {
      applied: value.cadenceNormalization.applied === true,
      kind: ['running', 'cycling', 'walking', 'rowing', 'swimming', 'other'].includes(String(value.cadenceNormalization.kind || ''))
        ? String(value.cadenceNormalization.kind) : 'other',
      sourceUnit: str(value.cadenceNormalization.sourceUnit, 20),
      displayUnit: ['spm', 'rpm', ''].includes(String(value.cadenceNormalization.displayUnit || '')) ? String(value.cadenceNormalization.displayUnit || '') : null,
      factor: num(value.cadenceNormalization.factor, 0, 10) || 1,
    } : null,
    avgPowerW: num(value.avgPowerW, 0, 1e5),
    maxPowerW: num(value.maxPowerW, 0, 1e5),
    normalizedPowerW: num(value.normalizedPowerW, 0, 1e5),
    totalAscentM: num(value.totalAscentM, -1e5, 1e6),
    totalDescentM: num(value.totalDescentM, -1e5, 1e6),
    minAltitudeM: num(value.minAltitudeM, -1000, 1e5),
    maxAltitudeM: num(value.maxAltitudeM, -1000, 1e5),
    avgTemperatureC: num(value.avgTemperatureC, -100, 100),
    maxTemperatureC: num(value.maxTemperatureC, -100, 100),
    minTemperatureC: num(value.minTemperatureC, -100, 100),
    avgVerticalOscillationMm: num(value.avgVerticalOscillationMm, 0, 500),
    avgStanceTimePercent: num(value.avgStanceTimePercent, 0, 100),
    avgStanceTimeMs: num(value.avgStanceTimeMs, 0, 2000),
    avgStepLengthMm: num(value.avgStepLengthMm, 0, 5000),
    leftRightBalance: num(value.leftRightBalance, 0, 100),
    lapCount: Math.max(0, Math.round(num(value.lapCount, 0, 1e6) || 0)),
    lengthCount: Math.max(0, Math.round(num(value.lengthCount, 0, 1e6) || 0)),
    sessionCount: Math.max(1, Math.round(num(value.sessionCount, 1, 100) || 1)),
    recordedSetCount: Math.max(0, Math.round(num(value.recordedSetCount, 0, 1e6) || 0)),
    workoutStepCount: Math.max(0, Math.round(num(value.workoutStepCount, 0, 1e6) || 0)),
    hrZones,
    device,
    streamSummary,
    provenance: isRecord(value.provenance) ? Object.fromEntries(Object.entries(value.provenance).filter(([, v]) => v == null || typeof v === 'string').slice(0, 30)) : {},
    warnings,
    sessions: Array.isArray(value.sessions) ? value.sessions.slice(0, 64).filter(isRecord).map((s) => ({
      startTs: num(s.startTs, 0, 1e15), endTs: num(s.endTs, 0, 1e15),
      sport: s.sport ?? null, subSport: s.subSport ?? null,
      durationSec: num(s.durationSec, 0, 86400 * 7), elapsedSec: num(s.elapsedSec, 0, 86400 * 7),
      distanceM: num(s.distanceM, 0, 1e8), avgHR: num(s.avgHR, 0, 300), maxHR: num(s.maxHR, 0, 300), calories: num(s.calories, 0, 1e6),
    })) : undefined,
    linkedActivityId: safeId(value.linkedActivityId),
    standaloneActivityId: safeId(value.standaloneActivityId),
    attachedWeekKey: str(value.attachedWeekKey, 160),
    attachedDay: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].includes(value.attachedDay) ? value.attachedDay : null,
    attachmentKind,
    supplementary: attachmentKind === 'supplementary',
    legacyEnriched: value.legacyEnriched === true,
    importedLegacyEnriched: value.importedLegacyEnriched === true,
    routePointCount: Math.max(0, Math.round(num(value.routePointCount, 0, 2000000) || 0)),
    routeBounds: isRecord(value.routeBounds) ? {
      minLat: num(value.routeBounds.minLat, -90, 90), maxLat: num(value.routeBounds.maxLat, -90, 90),
      minLng: num(value.routeBounds.minLng, -180, 180), maxLng: num(value.routeBounds.maxLng, -180, 180),
    } : null,
    notes: typeof value.notes === 'string' ? value.notes.slice(0, 2000) : '',
    sessionRpe: validSessionRpe(value.sessionRpe ?? value.rpe),
    activitySubtype: normalizeActivitySubtype(value.activitySubtype),
  };
  // Optional provider provenance (e.g. Garmin Personal API activity id) so a
  // synced recording is idempotent and a removed source activity can be marked
  // without deleting authoritative OpenHybrid history. Bounded and origin-free.
  if (isRecord(value.provider)) {
    const provider = value.provider;
    const providerName = typeof provider.provider === 'string' && /^[a-z][a-z0-9_-]{1,24}$/.test(provider.provider) ? provider.provider : null;
    const activityId = typeof provider.activityId === 'string' && /^[0-9]{1,24}$/.test(provider.activityId) ? provider.activityId : null;
    if (providerName && activityId) {
      recording.provider = {
        provider: providerName,
        activityId,
        sourceDeleted: provider.sourceDeleted === true,
        lastSeenAt: num(provider.lastSeenAt, 0, 1e15),
        activityTypeKey: str(provider.activityTypeKey, 60),
        ...(provider.manualSeparate === true ? { manualSeparate: true } : {}),
        ...(provider.manualUnlink === true ? { manualUnlink: true } : {}),
      };
    }
  }
  return recording;
}

function sanitizeHrZones(raw) {
  if (!isRecord(raw) || !Array.isArray(raw.zones)) return null;
  const zones = raw.zones.slice(0, 10).filter(isRecord).map((zone, index) => ({
    zone: Number(zone.zone) || index + 1,
    label: typeof zone.label === 'string' ? zone.label.slice(0, 20) : `Z${index + 1}`,
    minBpm: Number.isFinite(Number(zone.minBpm)) ? Number(zone.minBpm) : null,
    maxBpm: Number.isFinite(Number(zone.maxBpm)) ? Number(zone.maxBpm) : null,
    seconds: Math.max(0, Number(zone.seconds) || 0),
    pct: Math.max(0, Math.min(100, Number(zone.pct) || 0)),
  }));
  if (!zones.length) return null;
  return {
    source: typeof raw.source === 'string' ? raw.source.slice(0, 40) : 'fit-session',
    totalSeconds: Math.max(0, Number(raw.totalSeconds) || 0),
    zones,
  };
}


/**
 * Snapshot + remove a standalone FIT-created History row (its archived week and
 * recording summary). Returns a restore closure payload; the caller deletes the
 * sensor stream only after the Undo window closes.
 */
export function deleteStandaloneRecordingActivity(state, weekKey, day, activityId) {
  markRecordingsDirty();
  markArchivedWeekDirty(weekKey);
  const week = state?.weeks?.[weekKey];
  const recordingId = week?.recordingId;
  const recording = recordingId ? getRecording(state, recordingId) : null;
  if (!week || !recording || recording.attachmentKind !== 'standalone') return { ok: false, reason: 'not-standalone-recording' };
  const titleKey = activityId || recording.linkedActivityId || recording.standaloneActivityId || null;
  const snapshot = {
    weekKey,
    day,
    week: JSON.parse(JSON.stringify(week)),
    recording: JSON.parse(JSON.stringify(recording)),
    titleKey,
    titleEntry: titleKey && state.activityTitles?.[titleKey] ? JSON.parse(JSON.stringify(state.activityTitles[titleKey])) : null,
  };
  delete state.weeks[weekKey];
  delete state.activityRecordings[recordingId];
  if (titleKey && state.activityTitles) delete state.activityTitles[titleKey];
  return { ok: true, snapshot, recordingId, deleteStream: true };
}

export function restoreStandaloneRecordingActivity(state, snapshot) {
  markRecordingsDirty();
  markArchivedWeekDirty(snapshot?.weekKey || snapshot?.recording?.attachedWeekKey || '');
  if (!snapshot?.weekKey || !snapshot.week || !snapshot.recording) return false;
  ensureActivityCollections(state);
  if (!state.weeks) state.weeks = {};
  state.weeks[snapshot.weekKey] = JSON.parse(JSON.stringify(snapshot.week));
  state.activityRecordings[snapshot.recording.id] = JSON.parse(JSON.stringify(snapshot.recording));
  if (snapshot.titleKey && snapshot.titleEntry) {
    state.activityTitles[snapshot.titleKey] = JSON.parse(JSON.stringify(snapshot.titleEntry));
  }
  return true;
}
