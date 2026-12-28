// @ts-check
// =============================================================================
// ACTIVITY HISTORY MODEL
// One row per real activity. Strength and every run/walk/imported activity
// remain independent, even when they share a calendar day. Custom titles come
// from `state.activityTitles`; underlying program/import/type owners stay
// untouched.
// =============================================================================
import { isValidWorkingSet, setCompletedReps, setVolume } from '../set-utils.js';
import { runSessionsForDay } from '../state/run-sessions.js';
import { formatSessionDuration, parseStrengthDurationSeconds } from '../strength/duration.js';
import { fromCanonicalWeight } from '../metrics/weight-unit.js';
import { plural } from '../util.js';
import { isRunWork as _isRunWork } from '../workout/completion-policy.js';
import { strengthSessionTitle } from '../workout/planned-session.js';
import {
  activityRecordKey, activityTitleDetails, getCustomActivityTitle,
  resolveActivityTitle, runActivityKey, strengthActivityKey,
} from './titles.js';
import {
  activityTypeDefinition, activityTypeIconName, activityTypeLabel, normalizeActivityType,
} from './classification.js';
import { getRecording, formatActivityDuration } from './recordings.js';
import { recordingMatchesSession } from './attachment-scope.js';
import { manualActivityRows } from './manual-activities.js';

// Re-exported for the History title tests and any caller that reads the rule.
export { strengthSessionTitle };

const DAY_ORDER = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
import { formatRunPace } from '../workout/run-units.js';

const KM_TO_MI = 0.621371;

function distanceLabel(km, unit) {
  const value = unit === 'mi' ? km * KM_TO_MI : km;
  return `${value.toFixed(2)} ${unit}`;
}

function paceLabel(pacePerKm, unit) {
  return formatRunPace(pacePerKm, unit);
}

function sourceLabel(source) {
  if (source === 'garmin' || source === 'fit' || source === 'fit-import' || source === 'fit-history') return 'Imported from Garmin/FIT';
  if (source === 'csv-import') return 'Imported from CSV';
  if (source === 'gps') return 'GPS activity';
  return 'Logged activity';
}

/** Coarse provenance used by the History source filter. */
function activityOrigin(source) {
  return source === 'csv-import' || source === 'fit' || source === 'garmin' || source === 'fit-import' || source === 'fit-history'
    ? 'imported' : 'app';
}

function dateStamp(localDate, startTs, fallbackIndex) {
  const explicit = Number(startTs);
  if (Number.isFinite(explicit) && explicit > 0) return explicit;
  if (localDate) {
    const parsed = Date.parse(`${localDate}T12:00:00`);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallbackIndex;
}

function strengthSummary(week, day) {
  const lifts = week?.lifts?.[day] || {};
  let workingSets = 0;
  let totalReps = 0;
  let volume = 0;
  const exercises = [];
  for (const [name, sets] of Object.entries(lifts)) {
    if (!Array.isArray(sets)) continue;
    const done = sets.filter(isValidWorkingSet);
    if (!done.length) continue;
    exercises.push(name);
    workingSets += done.length;
    for (const set of done) {
      totalReps += setCompletedReps(set);
      volume += setVolume(set);
    }
  }
  return { exercises, workingSets, totalReps, volume: Math.round(volume) };
}

export function hasStrengthActivity(week, day) {
  const summary = strengthSummary(week, day);
  if (summary.workingSets > 0) return true;
  // Notes and a session RPE are metadata, not a strength session. The CSV
  // importer writes a workout note for cardio-only sessions too, which used to
  // create a phantom strength row with no metrics and no detail. Only real gym
  // evidence (duration/HR/calories/TE or FIT lap sets) counts.
  const stats = week?.gymStats?.[day] || {};
  return ['time', 'avgHR', 'maxHR', 'cals', 'trainingEffect', 'te', 'gymSets']
    .some((key) => stats[key] != null && String(stats[key]).trim() !== '');
}

export function strengthActivityId(weekKey, day, sessionId) {
  return strengthActivityKey(weekKey, day, sessionId || null);
}

function historyDays(week) {
  return new Set([
    ...Object.keys(week.dates || {}),
    ...Object.keys(week.lifts || {}),
    ...Object.keys(week.runSessions || {}),
    ...Object.keys(week.runs || {}),
  ]);
}

/**
 * Resolve the requested strength IDs to real History slots. A colliding ID can
 * occur within one stored week, so inspect activity days only in relevant weeks.
 * @param {any} state
 * @param {Array<{activityId:string, weekKey:string}>} evidence
 */
export function indexStrengthActivitySources(state, evidence) {
  const ids = new Set(evidence.map((entry) => entry.activityId));
  const weekKeys = new Set(evidence.map((entry) => entry.weekKey));
  /** @type {Map<string, {week:string, day:string}|null>} */
  const sources = new Map();
  for (const [weekKey, week] of Object.entries(state?.weeks || {})) {
    if (!week || typeof week !== 'object') continue;
    if (!weekKeys.has(weekKey) && !(week.sessionId && ids.has(strengthActivityId(weekKey, '', week.sessionId)))) continue;
    for (const day of historyDays(week)) {
      const id = strengthActivityId(weekKey, day, week.sessionId);
      if (!ids.has(id) || !hasStrengthActivity(week, day)) continue;
      sources.set(id, sources.has(id) ? null : { week: weekKey, day });
    }
  }
  return sources;
}

/** An ID alone must name one activity. A History row can also supply its slot. */
export function findUniqueActivity(rows, id, { week = null, day = null } = {}) {
  if (!id) return null;
  const matches = rows.filter((row) => row.id === id
    && (week == null || row.week === week)
    && (day == null || row.day === day));
  return matches.length === 1 ? matches[0] : null;
}

function activityDateLabel(localDate) {
  if (!localDate) return 'Date unavailable';
  const parsed = new Date(`${localDate}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return localDate;
  return parsed.toLocaleDateString(undefined, {
    weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
  });
}

function runName(run, fallback = null) {
  if (fallback && String(fallback).trim()) return String(fallback).trim();
  if (String(run?.name || '').trim()) return String(run.name).trim();
  return run?.type === 'walk' ? 'Walk' : 'Run';
}

function effectiveWeekRecording(state, week) {
  return week?.recordingId ? getRecording(state, week.recordingId) : null;
}
function attachedRecording(state, week) {
  return week?.attachedRecordingId ? getRecording(state, week.attachedRecordingId) : null;
}

function recordingTitle(recording) {
  return String(recording?.originalTitle || recording?.title || activityTypeLabel(recording?.activityType || 'other')).trim();
}

function recordingMetricList(recording, state) {
  const type = normalizeActivityType(recording?.activityType);
  const def = activityTypeDefinition(type);
  const metrics = [];
  const duration = recording?.durationSec != null || recording?.elapsedSec != null ? formatActivityDuration(recording.durationSec ?? recording.elapsedSec) : '';
  if (duration) metrics.push(duration);
  if (def.kind === 'run' || def.humanDistance) {
    if (recording?.distanceM != null && !def.motorized) {
      const km = recording.distanceM / 1000;
      metrics.push(distanceLabel(km, state?.settings?.distanceUnit === 'mi' ? 'mi' : 'km'));
    }
  } else if (def.motorized && recording?.distanceM != null) {
    // Motorised distance is distinct evidence; show it only as a secondary
    // metric with no pace/run interpretation.
    const km = recording.distanceM / 1000;
    metrics.push(`${distanceLabel(km, state?.settings?.distanceUnit === 'mi' ? 'mi' : 'km')} recorded`);
  }
  if (recording?.avgHR != null) metrics.push(`${Math.round(recording.avgHR)} bpm avg`);
  if (recording?.calories != null) metrics.push(`${Math.round(recording.calories)} kcal`);
  return metrics;
}

function baseActivityType(kind, run, recording) {
  if (recording?.activityType) return normalizeActivityType(recording.activityType);
  if (kind === 'strength') return 'strength';
  if (kind === 'run') return run?.type === 'walk' ? 'walking' : 'running';
  return 'other';
}

async function _unused() { /* keeps async imports out of this pure module */ }

/**
 * Flatten persisted training into activity rows.
 * @param {any} state
 * @param {{ programLookup?: (id: string|null) => any }} [options]
 * @returns {Array<any>}
 */
export function buildActivityHistory(state, options = {}) {
  const programLookup = typeof options.programLookup === 'function' ? options.programLookup : null;
  const rows = [];
  let fallbackIndex = 0;
  for (const [weekKey, week] of Object.entries(state?.weeks || {})) {
    if (!week || typeof week !== 'object') continue;
    const standaloneRecording = effectiveWeekRecording(state, week);
    const supplementary = attachedRecording(state, week);
    const standaloneType = standaloneRecording ? normalizeActivityType(standaloneRecording.activityType) : null;
    const standaloneClass = standaloneRecording ? activityTypeDefinition(standaloneType).kind : null;
    for (const day of historyDays(week)) {
      const localDate = week.dates?.[day] || null;
      // An archived standalone FIT activity is represented by the effective
      // recording type even when it was later corrected after import.
      if (standaloneRecording) {
        const row = buildStandaloneRecordingRow(state, weekKey, week, day, localDate, standaloneRecording, standaloneType, standaloneClass, ++fallbackIndex);
        if (row) rows.push(row);
        continue;
      }
      const strengthActivity = hasStrengthActivity(week, day);
      const sessions = runSessionsForDay(week, day);
      if (strengthActivity) {
        const summary = strengthSummary(week, day);
        const duration = week.gymStats?.[day]?.time || '';
        const program = programLookup?.(week.programId || state?.activeProgramId || null);
        const blueprint = program?.days?.[day] || null;
        const programTitle = blueprint?.title || null;
        const baseTitle = week.sessionTitle
          || strengthSessionTitle(programTitle, blueprint, sessions.some(_isRunWork))
          || 'Strength Workout';
        const id = strengthActivityId(weekKey, day, week.sessionId);
        const details = activityTitleDetails(state, id, {
          baseTitle,
          importedTitle: week.sessionTitle || '',
          programTitle: programTitle || '',
          fallbackTitle: 'Strength Workout',
        });
        const recording = recordingMatchesSession(supplementary, week, weekKey, day, id, 'strength') ? supplementary : null;
        const activityType = 'strength';
        rows.push({
          id, kind: 'strength', week: weekKey, day, sessionId: week.sessionId || null,
          activationId: week.activationId || null,
          localDate, dateLabel: activityDateLabel(localDate),
          timestamp: dateStamp(localDate, week.gymStats?.[day]?.startTs, ++fallbackIndex),
          title: details.title,
          baseTitle: details.baseTitle,
          customTitle: details.customTitle,
          titleSource: details.isCustom ? 'custom' : (week.sessionTitle ? 'imported' : (programTitle ? 'program' : 'fallback')),
          activityType, activityTypeLabel: activityTypeLabel(activityType),
          iconName: activityTypeIconName(activityType),
          recordingId: recording?.id || null,
          source: week.source || null,
          origin: activityOrigin(week.source || null),
          provenance: week.source ? sourceLabel(week.source) : null,
          status: week.sessionStatus?.[day] || null,
          adherence: week.sessionSummary?.[day] || null,
          subtitle: summary.exercises.slice(0, 2).join(', ') + (summary.exercises.length > 2 ? ` +${summary.exercises.length - 2}` : ''),
          metrics: [
            summary.workingSets ? `${summary.workingSets} ${plural(summary.workingSets, 'set')}` : '',
            summary.volume
              ? `${Math.round(fromCanonicalWeight(summary.volume, state?.settings?.weightUnit) || 0).toLocaleString()} ${state?.settings?.weightUnit || 'kg'}`
              : '',
            formatSessionDuration(duration),
          ].filter(Boolean),
          durationSeconds: parseStrengthDurationSeconds(duration),
          ...summary,
        });
      }

      const distanceUnit = state?.settings?.distanceUnit === 'mi' ? 'mi' : 'km';
      const runTitle = !strengthActivity && sessions.length === 1 && String(week.sessionTitle || '').trim()
        ? week.sessionTitle
        : null;
      sessions.forEach((run, index) => {
        const dist = parseFloat(run.dist) || 0;
        const localRunDate = run.localDate || localDate;
        const id = runActivityKey(weekKey, day, run.sessionId || null, index);
        const fallbackBase = runTitle || runName(run);
        const custom = getCustomActivityTitle(state, id);
        const title = custom || fallbackBase;
        const rec = recordingMatchesSession(supplementary, week, weekKey, day, id, 'run') ? supplementary : null;
        // Only a run-like attached recording refines a logged run/walk row's
        // type; a non-run sensor classification never turns a logged run into
        // a different family or leaks stale running totals.
        const recRunType = rec?.activityType && activityTypeDefinition(rec.activityType).kind === 'run'
          ? normalizeActivityType(rec.activityType) : null;
        const activityType = recRunType
          || normalizeActivityType(run.activityType || (run.type === 'walk' ? 'walking' : 'running'));
        rows.push({
          id, kind: 'run', week: weekKey, day,
          sessionId: run.sessionId || null,
          activationId: run.activationId || week.activationId || null,
          localDate: localRunDate,
          dateLabel: activityDateLabel(localRunDate),
          timestamp: dateStamp(localRunDate, run.startTs || run.updatedTs, ++fallbackIndex),
          title,
          baseTitle: fallbackBase,
          customTitle: custom,
          titleSource: custom ? 'custom' : (runTitle ? 'imported' : (run.name ? 'imported' : 'fallback')),
          activityType, activityTypeLabel: activityTypeLabel(activityType),
          iconName: activityTypeIconName(activityType),
          recordingId: run.recordingId || (rec ? rec.id : null),
          source: run.source || null,
          origin: activityOrigin(run.source || null),
          provenance: sourceLabel(run.source),
          subtitle: sourceLabel(run.source),
          metrics: [dist > 0 ? distanceLabel(dist, distanceUnit) : '', run.time || '', run.pace ? paceLabel(run.pace, distanceUnit) : ''].filter(Boolean),
          run: { ...run },
        });
      });
    }
  }
  const visibleRecordings = new Set(rows.map(row => row.recordingId).filter(Boolean));
  for (const row of manualActivityRows(state)) {
    if (row.linkedRecordingId && visibleRecordings.has(row.linkedRecordingId)) continue;
    // A deleted/missing recording must not hide the underlying manual log.
    rows.push({ ...row, recordingId: null });
  }
  return rows.sort((a, b) => b.timestamp - a.timestamp || b.id.localeCompare(a.id));
}

function buildStandaloneRecordingRow(state, weekKey, week, day, localDate, recording, activityType, classKind, fallbackIndex) {
  const details = activityTitleDetails(state, activityRecordKey(recording.id), {
    baseTitle: recordingTitle(recording),
    importedTitle: recording.originalTitle || recording.title || '',
    fallbackTitle: activityTypeLabel(activityType),
  });
  if (classKind === 'run') {
    // Prefer the stored run session for distance/time/splits compatibility;
    // fall back to the recording summary if the type was corrected after import.
    const sessions = runSessionsForDay(week, day);
    const run = sessions[0] || {
      sessionId: recording.id,
      type: activityTypeDefinition(activityType).runType === 'walk' ? 'walk' : 'run',
      dist: recording.distanceM != null ? (recording.distanceM / 1000).toFixed(2) : '',
      time: formatActivityDuration(recording.durationSec ?? recording.elapsedSec),
      avgHR: recording.avgHR != null ? Math.round(recording.avgHR) : '',
      maxHR: recording.maxHR != null ? Math.round(recording.maxHR) : '',
      cals: recording.calories != null ? Math.round(recording.calories) : '',
      source: 'fit',
    };
    const id = runActivityKey(weekKey, day, run.sessionId || recording.id, 0);
    const custom = getCustomActivityTitle(state, id);
    const baseTitle = recordingTitle(recording);
    // A custom title stored under the standalone strength/activity key or this
    // run key is resolved consistently; the title map is keyed by row id.
    const title = custom || resolveActivityTitle(state, id, baseTitle);
    const dist = parseFloat(run.dist) || 0;
    const distanceUnit = state?.settings?.distanceUnit === 'mi' ? 'mi' : 'km';
    const localRunDate = run.localDate || localDate;
    return {
      id, kind: 'run', week: weekKey, day,
      sessionId: run.sessionId || recording.id,
      activationId: 'imported',
      localDate: localRunDate,
      dateLabel: activityDateLabel(localRunDate),
      timestamp: dateStamp(localRunDate, recording.startTs || run.startTs, fallbackIndex),
      title,
      baseTitle,
      customTitle: custom,
      titleSource: custom ? 'custom' : 'imported',
      activityType, activityTypeLabel: activityTypeLabel(activityType),
      iconName: activityTypeIconName(activityType),
      recordingId: recording.id,
      source: 'fit',
      origin: 'imported',
      provenance: sourceLabel('fit'),
      status: week.sessionStatus?.[day] || 'finished',
      adherence: week.sessionSummary?.[day] || null,
      subtitle: sourceLabel('fit'),
      metrics: [dist > 0 ? distanceLabel(dist, distanceUnit) : '', run.time || '', run.pace ? paceLabel(run.pace, distanceUnit) : ''].filter(Boolean),
      run: { ...run },
    };
  }
  if (classKind === 'strength') {
    const summary = strengthSummary(week, day);
    const duration = recording.durationSec != null || recording.elapsedSec != null ? formatActivityDuration(recording.durationSec ?? recording.elapsedSec) : formatSessionDuration(week.gymStats?.[day]?.time);
    const id = strengthActivityKey(weekKey, day, week.sessionId || recording.id);
    const custom = getCustomActivityTitle(state, id);
    const baseTitle = recordingTitle(recording);
    return {
      id, kind: 'strength', week: weekKey, day, sessionId: week.sessionId || recording.id,
      activationId: 'imported',
      localDate, dateLabel: activityDateLabel(localDate),
      timestamp: dateStamp(localDate, recording.startTs ?? week.gymStats?.[day]?.startTs, fallbackIndex),
      title: custom || baseTitle,
      baseTitle, customTitle: custom,
      titleSource: custom ? 'custom' : 'imported',
      activityType: 'strength', activityTypeLabel: activityTypeLabel('strength'),
      iconName: activityTypeIconName('strength'),
      recordingId: recording.id,
      source: 'fit', origin: 'imported', provenance: sourceLabel('fit'),
      status: 'finished', adherence: null,
      subtitle: recording.recordedSetCount ? `Garmin recorded · ${recording.recordedSetCount} set${recording.recordedSetCount === 1 ? '' : 's'}` : 'Garmin sensor recording',
      metrics: [duration, recording.avgHR != null ? `${Math.round(recording.avgHR)} bpm avg` : '', recording.calories != null ? `${Math.round(recording.calories)} kcal` : ''].filter(Boolean),
      durationSeconds: recording.durationSec ?? recording.elapsedSec ?? 0,
      ...summary,
    };
  }
  const id = activityRecordKey(recording.id);
  const baseTitle = recordingTitle(recording);
  const custom = getCustomActivityTitle(state, id);
  const title = custom || baseTitle;
  return {
    id, kind: 'activity', week: weekKey, day,
    sessionId: recording.id,
    activationId: 'imported',
    localDate, dateLabel: activityDateLabel(localDate),
    timestamp: dateStamp(localDate, recording.startTs, fallbackIndex),
    title,
    baseTitle,
    customTitle: custom,
    titleSource: custom ? 'custom' : 'imported',
    activityType, activityTypeLabel: activityTypeLabel(activityType),
    iconName: activityTypeIconName(activityType),
    recordingId: recording.id,
    source: 'fit',
    origin: 'imported',
    provenance: sourceLabel('fit'),
    status: 'finished',
    adherence: null,
    subtitle: `${activityTypeLabel(activityType)}${recording.device?.model ? ` · ${recording.device.model}` : ''}`,
    metrics: recordingMetricList(recording, state),
    durationSeconds: recording.durationSec ?? recording.elapsedSec ?? null,
    avgHR: recording.avgHR ?? null,
    maxHR: recording.maxHR ?? null,
    calories: recording.calories ?? null,
    distanceM: recording.distanceM ?? null,
  };
}

export function filterActivityHistory(rows, kind = 'all', localDate = null, activationId = null, origin = 'all', activityType = 'all') {
  return (rows || []).filter((row) =>
    (kind === 'all' || row.kind === kind)
    && (!localDate || row.localDate === localDate)
    && (!activationId || row.activationId === activationId)
    && (origin === 'all' || row.origin === origin)
    && (!activityType || activityType === 'all' || row.activityType === activityType)
  );
}

/** Case-insensitive search over the visible row fields. */
export function searchActivityHistory(rows, query) {
  const needle = String(query || '').trim().toLowerCase();
  if (!needle) return rows || [];
  return (rows || []).filter((row) => {
    const haystack = [
      row.title, row.baseTitle, row.subtitle, row.provenance, row.dateLabel,
      row.activityType, row.activityTypeLabel,
      ...(row.metrics || []),
      ...(row.exercises || []),
      ...(row.run ? [row.run.name, row.run.type, row.run.activityType] : []),
    ].filter(Boolean).join(' ').toLowerCase();
    return haystack.includes(needle);
  });
}

/** Resolve a date tap without choosing arbitrarily between same-day sessions. */
export function activityDestinationForDate(rows, localDate) {
  const matches = filterActivityHistory(rows, 'all', localDate);
  return {
    mode: matches.length === 1 ? 'detail' : 'list',
    activity: matches.length === 1 ? matches[0] : null,
    rows: matches,
  };
}
