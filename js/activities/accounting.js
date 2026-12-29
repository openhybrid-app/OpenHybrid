// @ts-check
// =============================================================================
// CANONICAL ACTIVITY ACCOUNTING (js/activities/accounting.js)
//
// ONE authoritative path for every physical training session, regardless of
// source: native strength, native/imported runs, manual activities, standalone
// FIT recordings, attached/supplementary recordings, restored/merged backups
// and reclassified activities.
//
// Rules:
//   • One History row identity maps to at most one canonical session.
//   • Explicit links (manualActivity.linkedRecordingId, week.recordingId,
//     week.attachedRecordingId) are reconciled once; supplementary recordings
//     enrich their host session and never add a second session.
//   • Same-day similar manual and imported activities are reported as an
//     AMBIGUOUS duplicate candidate and are NOT auto-merged. Only an explicit
//     user link or the same recording identity reconciles automatically.
//   • Missing duration/RPE/physiology stays null/zero with explicit eligibility
//     flags. Nothing is fabricated.
//   • Modality categories stay separate: strength, running, walking,
//     conditioning, endurance, motorised, mind-body and other. Motorised
//     distance is recorded evidence only and never human-powered distance.
//
// PURE. No DOM, no state mutation, no storage access.
// =============================================================================
import { addDaysISO, localDayKey, todayKey } from '../dates.js';
import { indexSlotsByDate } from '../analytics/weekly-aggregate.js';
import { parseDurationSeconds } from '../state/run-sessions.js';
import { parseStrengthDurationSeconds } from '../strength/duration.js';
import {
  ACTIVITY_SUBTYPES, normalizeActivityType, normalizeActivitySubtype, activityTypeDefinition,
  activitySubtypeLabel, activityTypeLabel,
} from './classification.js';
import { manualActivities, manualActivityRow, manualActivityRowId } from './manual-activities.js';
import {
  activityRecordKey, runActivityKey, strengthActivityKey, getCustomActivityTitle,
} from './titles.js';
import { recordingMatchesSession } from './attachment-scope.js';
import { validSessionRpe, strengthSessionRpe } from '../metrics/session-rpe.js';

export const ACTIVITY_CATEGORIES = Object.freeze([
  'strength', 'running', 'walking', 'conditioning', 'endurance',
  'motorised', 'mindBody', 'other',
]);

export { ACTIVITY_SUBTYPES, normalizeActivitySubtype, activitySubtypeLabel };

const DAY_MS = 86400000;

function finite(value) {
  if (value == null || value === '' || typeof value === 'boolean' || Array.isArray(value)) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function validDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
}

/**
 * Classify one activity by its canonical type and History row context.
 * @param {'strength'|'run'|'activity'|string} rowKind
 * @param {string} type
 * @param {any} run
 */
export function categoryForActivity(rowKind, type, run = null) {
  const normalized = normalizeActivityType(type);
  const def = activityTypeDefinition(normalized);
  if (rowKind === 'strength' || normalized === 'strength') return 'strength';
  if (normalized === 'walking' || (rowKind === 'run' && run?.type === 'walk' && !run?.activityType)) return 'walking';
  if (def.motorized) return 'motorised';
  if (def.kind === 'run') return def.runType === 'walk' ? 'walking' : 'running';
  if (def.conditioning) return 'conditioning';
  if (def.group === 'mind-body') return 'mindBody';
  if (def.group === 'endurance') return 'endurance';
  if (def.humanDistance) return 'endurance';
  return 'other';
}

function highIntensitySeconds(recording) {
  const zones = recording?.hrZones && Array.isArray(recording.hrZones.zones) ? recording.hrZones.zones : null;
  if (!zones || !zones.length) return null;
  let total = 0;
  let high = 0;
  for (const zone of zones) {
    const seconds = Math.max(0, finite(zone?.seconds) || 0);
    const number = Number(zone?.zone) || Number(String(zone?.label || '').replace(/[^0-9]/g, '')) || 0;
    total += seconds;
    if (number >= 4) high += seconds;
  }
  if (!(total > 0)) return null;
  return high;
}

function physiologyFromRecording(recording) {
  if (!recording || typeof recording !== 'object') return null;
  const hrZones = recording.hrZones && Array.isArray(recording.hrZones.zones) ? recording.hrZones : null;
  const highSec = highIntensitySeconds(recording);
  const providerTrainingLoad = finite(recording.trainingLoad);
  const values = {
    avgHR: finite(recording.avgHR),
    maxHR: finite(recording.maxHR),
    calories: finite(recording.calories),
    aerobicTrainingEffect: finite(recording.aerobicTrainingEffect),
    anaerobicTrainingEffect: finite(recording.anaerobicTrainingEffect),
    trainingLoad: providerTrainingLoad != null && providerTrainingLoad > 0 ? providerTrainingLoad : null,
    recoveryTimeMin: finite(recording.recoveryTimeMin),
    vo2Max: finite(recording.vo2Max),
    hrZones,
    highIntensitySec: highSec,
    highIntensityMin: highSec != null ? highSec / 60 : null,
  };
  const hasAny = Object.entries(values).some(([key, value]) => key !== 'highIntensityMin' && value != null);
  return hasAny ? values : null;
}

function manualLocalStartTs(manual, row, localDate) {
  const start = typeof manual?.startTime === 'string' ? manual.startTime.trim() : '';
  if (!start || !/^\d{2}:\d{2}$/.test(start) || !localDate) return null;
  const parsed = Date.parse(`${localDate}T${start}:00`);
  return Number.isFinite(parsed) ? parsed : finite(row?.timestamp);
}

function strengthDurationSec(state, row, recording) {
  const week = state?.weeks?.[row.week] || {};
  const fromGym = parseStrengthDurationSeconds(week?.gymStats?.[row.day]?.time);
  if (fromGym > 0) return fromGym;
  // Standalone FIT strength rows carry their measured recording duration here.
  const rowSeconds = finite(row.durationSeconds);
  if (rowSeconds != null && rowSeconds > 0) return rowSeconds;
  if (recording && row.week && state?.weeks?.[row.week]?.recordingId === row.recordingId) {
    return finite(recording.durationSec ?? recording.elapsedSec) || 0;
  }
  return 0;
}

function buildSessionFromRow(state, row, linkedManual) {
  const week = row.week && state?.weeks ? state.weeks[row.week] : null;
  const recording = row.recordingId && state?.activityRecordings
    ? state.activityRecordings[row.recordingId] || null
    : null;
  const manual = row.manualId
    ? (row.manualActivity || linkedManual || null)
    : (linkedManual || null);

  let type;
  if (row.manualId) {
    type = normalizeActivityType(manual?.activityType || row.activityType || 'other');
  } else if (row.kind === 'strength') {
    type = 'strength';
  } else if (row.kind === 'run') {
    type = normalizeActivityType(row.activityType || row.run?.activityType || (row.run?.type === 'walk' ? 'walking' : 'running'));
  } else {
    type = normalizeActivityType(recording?.activityType || row.activityType || 'other');
  }
  const def = activityTypeDefinition(type);
  const category = categoryForActivity(row.kind, type, row.run);

  let durationSec = 0;
  if (row.manualId) {
    durationSec = Math.max(0, finite(manual?.durationSec) || 0);
  } else if (row.kind === 'strength') {
    durationSec = strengthDurationSec(state, row, recording);
  } else if (row.kind === 'run') {
    durationSec = parseDurationSeconds(row.run?.time);
    if (!(durationSec > 0) && recording) durationSec = finite(recording.durationSec ?? recording.elapsedSec) || 0;
  } else {
    durationSec = finite(row.durationSeconds) ?? finite(recording?.durationSec) ?? finite(recording?.elapsedSec) ?? 0;
  }
  if (!Number.isFinite(durationSec) || durationSec < 0) durationSec = 0;

  let rpe = null;
  let rpeSource = null;
  if (row.manualId) {
    const value = validSessionRpe(manual?.rpe ?? row.rpe);
    if (value != null) { rpe = value; rpeSource = 'user'; }
  } else if (row.kind === 'strength') {
    const derived = strengthSessionRpe(week, row.day);
    if (derived > 0) {
      rpe = validSessionRpe(derived);
      rpeSource = validSessionRpe(week?.gymRpe?.[row.day]) != null ? 'session' : 'set-average';
    }
    if (rpe == null) {
      const recRpe = validSessionRpe(recording?.sessionRpe ?? recording?.rpe);
      if (recRpe != null) { rpe = recRpe; rpeSource = 'recording'; }
    }
  } else if (row.kind === 'run') {
    const runRpe = validSessionRpe(row.run?.rpe);
    if (runRpe != null) { rpe = runRpe; rpeSource = 'session'; }
    if (rpe == null) {
      const recRpe = validSessionRpe(recording?.sessionRpe ?? recording?.rpe ?? row.rpe);
      if (recRpe != null) { rpe = recRpe; rpeSource = 'recording'; }
    }
  } else {
    const recRpe = validSessionRpe(recording?.sessionRpe ?? recording?.rpe);
    if (recRpe != null) { rpe = recRpe; rpeSource = 'recording'; }
    else {
      const fallback = validSessionRpe(row.rpe ?? linkedManual?.rpe ?? manual?.rpe);
      if (fallback != null) { rpe = fallback; rpeSource = 'user'; }
    }
  }

  const minutes = durationSec > 0 ? durationSec / 60 : 0;
  const load = rpe != null && minutes > 0 ? rpe * minutes : 0;

  let rawDistanceM = null;
  if (row.manualId) {
    rawDistanceM = finite(manual?.distanceM);
  } else if (row.kind === 'run') {
    const km = finite(row.run?.dist);
    rawDistanceM = km != null && km >= 0 ? km * 1000 : null;
  } else if (row.kind !== 'strength') {
    rawDistanceM = finite(recording?.distanceM) ?? finite(row.distanceM);
  }
  const humanDistanceM = rawDistanceM != null && !def.motorized && def.humanDistance
    ? rawDistanceM : (category === 'running' || category === 'walking' || category === 'endurance' ? rawDistanceM : null);
  const recordedDistanceM = rawDistanceM != null ? rawDistanceM : null;

  const localDate = validDate(row.localDate || row.manualActivity?.localDate || recording?.localDate);
  let startTs = null;
  let startTime = null;
  if (row.manualId) {
    startTime = typeof manual?.startTime === 'string' && /^\d{2}:\d{2}$/.test(manual.startTime) ? manual.startTime : null;
    startTs = manualLocalStartTs(manual, row, localDate);
  } else {
    const recStart = finite(recording?.startTs);
    const rowStart = finite(row.timestamp);
    // Strength rows fall back to noon local when no start timestamp exists, so
    // only treat a real recording timestamp as start-time evidence.
    startTs = recStart ?? (row.kind === 'run' && row.run?.startTs ? finite(row.run.startTs) : null)
      ?? (row.recordingId && rowStart && row.origin === 'imported' ? rowStart : null);
  }

  const physiology = physiologyFromRecording(recording);
  const notes = typeof manual?.notes === 'string' && manual.notes.trim()
    ? manual.notes.trim()
    : (typeof recording?.notes === 'string' && recording.notes.trim()
      ? recording.notes.trim()
      : (typeof week?.notes?.[row.day] === 'string' ? week.notes[row.day].trim() : ''));
  const subtype = normalizeActivitySubtype(manual?.activitySubtype || recording?.activitySubtype || null);

  const completeness = {
    hasDuration: durationSec > 0,
    hasRpe: rpe != null,
    hasPhysiology: !!physiology,
    hasDistance: recordedDistanceM != null && recordedDistanceM > 0,
    hasStartTime: startTs != null || startTime != null,
    hasRecording: !!recording,
  };
  const completenessCount = Object.values(completeness).filter(Boolean).length;

  return {
    id: row.id,
    sourceKind: row.manualId ? 'manual' : (row.recordingId && week?.recordingId === row.recordingId
      ? 'standalone-recording' : row.kind),
    rowKind: row.kind,
    origin: row.manualId ? 'manual' : (row.origin || (recording ? 'imported' : 'app')),
    provenance: row.provenance || (row.manualId ? 'Manually logged' : (recording ? 'FIT recording' : '')),
    weekKey: row.manualId ? null : row.week,
    day: row.manualId ? null : row.day,
    manualId: row.manualId || linkedManual?.id || null,
    recordingId: row.recordingId || linkedManual?.linkedRecordingId || null,
    linkedToRecording: !!(row.recordingId && linkedManual),
    title: row.title || recording?.title || activityTypeDefinition(type).label,
    notes,
    activityType: type,
    activitySubtype: subtype,
    category,
    motorised: def.motorized === true,
    localDate,
    startTs,
    startTime,
    endTs: finite(recording?.endTs),
    durationSec,
    movingSec: finite(recording?.movingSec),
    elapsedSec: finite(recording?.elapsedSec),
    rpe,
    rpeSource,
    load,
    recordedDistanceM,
    distanceM: humanDistanceM,
    physiology,
    provider: recording || null,
    eligibility: {
      sRpeLoad: rpe != null && minutes > 0,
      duration: durationSec > 0,
      running: category === 'running',
      walking: category === 'walking',
      conditioning: category === 'conditioning',
      endurance: category === 'endurance',
      motorised: category === 'motorised',
      strengthVolume: category === 'strength',
      humanDistance: humanDistanceM != null && humanDistanceM > 0 && !def.motorized,
    },
    completeness: { ...completeness, score: Math.round((completenessCount / Object.keys(completeness).length) * 100) },
  };
}

function categoriesCompatible(a, b) {
  if (a.category === b.category) return true;
  // Conditioning-family manual/imported classes (F45, HIIT, functional, circuit)
  // describe the same physical session even when one source labels it cardio.
  const conditioningFamily = new Set(['conditioning']);
  return conditioningFamily.has(a.category) && conditioningFamily.has(b.category);
}

function ambiguousDuplicateCandidate(a, b) {
  if (!a || !b) return null;
  if (a.localDate !== b.localDate) return null;
  if (a.manualId === b.manualId) return null;
  if (a.explicitlyLinked || b.explicitlyLinked) return null;
  // Only compare a manual record against an imported/recording record. Two
  // manual records or two imported recordings are separate user/app records.
  const aManual = a.sourceKind === 'manual';
  const bManual = b.sourceKind === 'manual';
  if (aManual === bManual) return null;
  const imported = aManual ? b : a;
  const manual = aManual ? a : b;
  if (imported.sourceKind === 'manual') return null;
  if (!imported.recordingId && imported.origin !== 'imported') return null;
  if (!categoriesCompatible(manual, imported)) return null;
  if (!(manual.durationSec > 0 && imported.durationSec > 0)) return null;
  const durationDiff = Math.abs(manual.durationSec - imported.durationSec);
  const durationTolerance = Math.max(60, Math.max(manual.durationSec, imported.durationSec) * 0.05);
  if (durationDiff > durationTolerance) return null;
  let startMatches = null;
  if (manual.startTs != null && imported.startTs != null) {
    startMatches = Math.abs(manual.startTs - imported.startTs) <= 5 * 60 * 1000;
    if (!startMatches) return null;
  }
  const confidence = startMatches === true ? 'high' : 'medium';
  return {
    kind: 'possible-duplicate-activity',
    ambiguous: true,
    reconciled: false,
    action: 'review',
    confidence,
    date: manual.localDate,
    manualSessionId: manual.id,
    importedSessionId: imported.id,
    reason: startMatches === true
      ? 'Same day, compatible activity type, similar duration and start time — possible duplicate from manual logging and an import.'
      : 'Same day, compatible activity type and similar duration — possible duplicate; start time is missing or unavailable, so it is not auto-merged.',
    durationDifferenceSec: Math.round(durationDiff),
  };
}

/**
 * Build the canonical session list and duplicate/reconciliation evidence.
 * @param {any} state
 * @param {{ tz?: string, index?: any }} [options]
 */
export function buildCanonicalActivitySessions(state, options = {}) {
  const tz = options.tz;
  const index = options.index || indexSlotsByDate(state, { tz });

  // Manual records with an explicit recording link are reconciled onto that
  // recording's canonical session; they never produce a silent second session.
  const manuals = manualActivities(state);
  const linkedManualByRecording = new Map();
  for (const manual of manuals) {
    if (!manual?.id || !manual.linkedRecordingId) continue;
    linkedManualByRecording.set(manual.linkedRecordingId, manual);
  }

  /** @type {any[]} */
  const duplicates = [];
  const excluded = [];
  const candidates = [];
  const seenRowIds = new Set();
  const recordingsById = state?.activityRecordings && typeof state.activityRecordings === 'object'
    ? state.activityRecordings : {};
  const weeks = state?.weeks && typeof state.weeks === 'object' ? state.weeks : {};

  const addRow = (row, linkedManual = null) => {
    if (!row || !row.id) return null;
    if (seenRowIds.has(row.id)) {
      excluded.push({ id: row.id, reason: 'duplicate-row-identity' });
      return null;
    }
    seenRowIds.add(row.id);
    const session = buildSessionFromRow(state, row, linkedManual);
    if (!session.localDate) {
      excluded.push({ id: session.id, reason: 'missing-date' });
      return null;
    }
    if (linkedManual && session.recordingId) {
      session.explicitlyLinked = true;
      duplicates.push({
        kind: 'linked-manual-recording',
        ambiguous: false,
        reconciled: true,
        action: 'explicit-link',
        recordingId: session.recordingId,
        manualActivityId: linkedManual.id,
        keptSessionId: session.id,
        reason: 'Manual activity is explicitly linked to this recording; counted once.',
      });
    }
    candidates.push(session);
    return session;
  };

  // Direct canonical row synthesis from the deduplicated dated slot index. This
  // deliberately avoids re-running the full History presentation builder for
  // every analytics read (a two-year history stays bounded while the row ids
  // and titles remain identical to History).
  for (const slots of index.allByDate.values()) {
    for (const slot of slots) {
      const week = weeks[slot.weekKey] || {};
      const recording = week.recordingId ? recordingsById[week.recordingId] || null : null;
      const attached = !recording && week.attachedRecordingId ? recordingsById[week.attachedRecordingId] || null : null;
      const localDate = slot.dateISO;
      if (recording) {
        const recordType = normalizeActivityType(recording.activityType || week.activityType || slot.activityType || 'other');
        const recordDef = activityTypeDefinition(recordType);
        if (recordDef.kind === 'run') {
          const run = Array.isArray(slot.runSessions) && slot.runSessions.length ? slot.runSessions[0] : {
            sessionId: recording.id,
            type: recordDef.runType === 'walk' ? 'walk' : 'run',
            dist: recording.distanceM != null ? (recording.distanceM / 1000).toFixed(2) : '',
            time: recording.durationSec != null || recording.elapsedSec != null
              ? (() => {
                  const total = Math.max(0, Math.round(Number(recording.durationSec ?? recording.elapsedSec) || 0));
                  const h = Math.floor(total / 3600); const m = Math.floor((total % 3600) / 60); const s = total % 60;
                  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
                })()
              : '',
            avgHR: recording.avgHR != null ? Math.round(recording.avgHR) : '',
            maxHR: recording.maxHR != null ? Math.round(recording.maxHR) : '',
            cals: recording.calories != null ? Math.round(recording.calories) : '',
            source: 'fit',
          };
          const id = runActivityKey(slot.weekKey, slot.day, run.sessionId || recording.id, 0);
          const title = getCustomActivityTitle(state, id)
            || String(recording.originalTitle || recording.title || activityTypeLabel(recordType)).trim();
          addRow({
            id, title, kind: 'run', week: slot.weekKey, day: slot.day, localDate: run.localDate || localDate,
            run, activityType: recordType, recordingId: recording.id,
            source: 'fit', origin: 'imported', provenance: 'Imported from Garmin/FIT',
            timestamp: recording.startTs || run.startTs,
          });
          continue;
        }
        if (recordDef.kind === 'strength') {
          const id = strengthActivityKey(slot.weekKey, slot.day, week.sessionId || recording.id);
          const title = getCustomActivityTitle(state, id)
            || String(recording.originalTitle || recording.title || 'Strength Workout').trim();
          addRow({
            id, title, kind: 'strength', week: slot.weekKey, day: slot.day, localDate,
            activityType: 'strength', recordingId: recording.id,
            source: 'fit', origin: 'imported', provenance: 'Imported from Garmin/FIT',
            durationSeconds: Number(recording.durationSec ?? recording.elapsedSec) || 0,
            timestamp: recording.startTs,
          });
          continue;
        }
        // Other standalone recording type that happens to have slot data.
        const id = activityRecordKey(recording.id);
        addRow({
          id, title: getCustomActivityTitle(state, id) || String(recording.originalTitle || recording.title || activityTypeLabel(recordType)).trim(), kind: 'activity', week: slot.weekKey, day: slot.day, localDate,
          activityType: recordType, recordingId: recording.id,
          source: 'fit', origin: 'imported', provenance: 'Imported from Garmin/FIT',
          durationSeconds: Number(recording.durationSec ?? recording.elapsedSec) || 0,
          timestamp: recording.startTs,
        });
        continue;
      }

      const lifts = slot.lifts || {};
      const stats = slot.gymStats || {};
      const hasStats = ['time', 'avgHR', 'maxHR', 'cals', 'trainingEffect', 'te', 'gymSets']
        .some((key) => stats[key] != null && String(stats[key]).trim() !== '');
      const hasStrength = (slot.stats?.workingSets || 0) > 0 || hasStats;
      if (hasStrength) {
        const id = strengthActivityKey(slot.weekKey, slot.day, week.sessionId || null);
        const baseTitle = week.sessionTitle || 'Strength Workout';
        const title = getCustomActivityTitle(state, id) || String(baseTitle).trim();
        const offset = week.source === 'csv-import' || week.source === 'fit' || week.source === 'garmin'
          || week.source === 'fit-import' || week.source === 'fit-history';
        addRow({
          id, title, kind: 'strength', week: slot.weekKey, day: slot.day, localDate,
          activityType: 'strength', source: week.source || null,
          recordingId: recordingMatchesSession(attached, week, slot.weekKey, slot.day, id, 'strength') ? attached.id : null,
          origin: offset ? 'imported' : 'app',
          provenance: offset ? 'Imported' : '',
          timestamp: stats.startTs,
        });
      }
      const runList = Array.isArray(slot.runSessions) ? slot.runSessions : [];
      runList.forEach((run, runIndex) => {
        const id = runActivityKey(slot.weekKey, slot.day, run.sessionId || null, runIndex);
        const runDate = run.localDate || localDate;
        const runType = normalizeActivityType(run.activityType || (run.type === 'walk' ? 'walking' : 'running'));
        const title = getCustomActivityTitle(state, id)
          || String(run.name || week.sessionTitle || (run.type === 'walk' ? 'Walk' : 'Run')).trim();
        const source = run.source || null;
        const imported = ['fit', 'fit-import', 'fit-history', 'garmin', 'csv-import'].includes(String(source || ''));
        addRow({
          id, title, kind: 'run', week: slot.weekKey, day: slot.day, localDate: runDate,
          run, activityType: runType,
          recordingId: run.recordingId || (recordingMatchesSession(attached, week, slot.weekKey, slot.day, id, 'run') ? attached.id : null),
          source, origin: imported ? 'imported' : 'app',
          provenance: imported ? 'Imported from Garmin/FIT' : '',
          timestamp: run.startTs || run.updatedTs,
        });
      });
    }
  }

  // Standalone imported activities (F45/HIIT/cycling/motocross/etc.) are
  // archived weeks with a recording and no strength/run slot. They are still
  // canonical physical sessions and must feed every load/analytics reader.
  for (const [weekKey, week] of Object.entries(weeks)) {
    if (!week || !week.recordingId) continue;
    const recording = recordingsById[week.recordingId];
    if (!recording) continue;
    const recordType = normalizeActivityType(recording.activityType || week.activityType || 'other');
    const recordDef = activityTypeDefinition(recordType);
    if (recordDef.kind === 'run' || recordDef.kind === 'strength' || seenRowIds.has(activityRecordKey(recording.id))) continue;
    const day = Object.keys(week.dates || {})[0];
    const localDate = day ? week.dates?.[day] : recording.localDate;
    const id = activityRecordKey(recording.id);
    const title = getCustomActivityTitle(state, id)
      || String(recording.originalTitle || recording.title || activityTypeLabel(recordType)).trim();
    addRow({
      id, title, kind: 'activity', week: weekKey, day: day || 'mon', localDate,
      activityType: recordType, recordingId: recording.id,
      source: 'fit', origin: 'imported', provenance: 'Imported from Garmin/FIT',
      durationSeconds: Number(recording.durationSec ?? recording.elapsedSec) || 0,
      timestamp: recording.startTs,
    });
  }

  // Manual activities (or dangling linked manuals) that are not reconciled onto
  // an existing recording row.
  const manualRowIds = new Set(candidates.filter((session) => session.recordingId).map((session) => session.recordingId));
  const emittedManualContent = new Map();
  for (const manual of manuals) {
    if (!manual?.id) continue;
    if (manual.linkedRecordingId && manualRowIds.has(manual.linkedRecordingId)) {
      emittedManualContent.set(manual.linkedRecordingId, manual);
      continue;
    }
    if (manual.linkedRecordingId) {
      duplicates.push({
        kind: 'dangling-recording-link',
        ambiguous: false,
        reconciled: false,
        action: 'counted-manual-record',
        manualActivityId: manual.id,
        recordingId: manual.linkedRecordingId,
        reason: 'Linked recording is not present on this device; the manual activity is counted once instead of disappearing.',
      });
    }
    const row = manualActivityRow(state, manual);
    if (row) addRow(row);
  }
  // Attach linked-manual metadata after recording rows were built.
  if (emittedManualContent.size) {
    for (const session of candidates) {
      if (!session.recordingId) continue;
      const manual = emittedManualContent.get(session.recordingId);
      if (!manual) continue;
      session.manualId = manual.id;
      session.explicitlyLinked = true;
      session.activitySubtype = session.activitySubtype || normalizeActivitySubtype(manual.activitySubtype) || null;
      if (!session.notes && typeof manual.notes === 'string' && manual.notes.trim()) session.notes = manual.notes.trim();
      if (session.rpe == null) {
        const rpe = validSessionRpe(manual.rpe);
        if (rpe != null) {
          session.rpe = rpe;
          session.rpeSource = 'user';
          session.load = session.durationSec > 0 ? rpe * (session.durationSec / 60) : 0;
          session.eligibility.sRpeLoad = rpe != null && session.durationSec > 0;
          session.completeness.hasRpe = true;
        }
      }
      duplicates.push({
        kind: 'linked-manual-recording',
        ambiguous: false,
        reconciled: true,
        action: 'explicit-link',
        recordingId: session.recordingId,
        manualActivityId: manual.id,
        keptSessionId: session.id,
        reason: 'Manual activity is explicitly linked to this recording; counted once.',
      });
    }
  }

  // Preserve explicit exclusions for legacy duplicate/undated slots.
  for (const slot of index.duplicates || []) {
    excluded.push({ id: `${slot.weekKey}:${slot.day}`, reason: 'duplicate-slot-or-undated', detail: 'Duplicate legacy slot suppressed by the canonical dated slot index.' });
  }
  for (const slot of index.undated || []) {
    excluded.push({ id: `${slot.weekKey}:${slot.day}`, reason: 'missing-date', detail: 'Undated legacy slot is preserved but never dated to today.' });
  }

  // Exact recording identity shared by more than one canonical row is not two
  // physical sessions. Reconcile to the richer row and report it.
  const byRecordingId = new Map();
  const afterRecordingIdentity = [];
  for (const session of candidates) {
    if (!session.recordingId) { afterRecordingIdentity.push(session); continue; }
    const existing = byRecordingId.get(session.recordingId);
    if (!existing) {
      byRecordingId.set(session.recordingId, session);
      afterRecordingIdentity.push(session);
      continue;
    }
    const existingScore = (existing.completeness?.score || 0) + (existing.rpe != null ? 10 : 0);
    const candidateScore = (session.completeness?.score || 0) + (session.rpe != null ? 10 : 0);
    if (candidateScore > existingScore) {
      const indexOfExisting = afterRecordingIdentity.indexOf(existing);
      if (indexOfExisting >= 0) afterRecordingIdentity[indexOfExisting] = session;
      byRecordingId.set(session.recordingId, session);
      duplicates.push({
        kind: 'duplicate-recording-identity',
        ambiguous: false,
        reconciled: true,
        action: 'kept-richer-session',
        recordingId: session.recordingId,
        keptSessionId: session.id,
        droppedSessionId: existing.id,
        reason: 'Same recording identity appeared in two rows; the richer row is counted once.',
      });
      excluded.push({ id: existing.id, reason: 'duplicate-recording-identity' });
    } else {
      duplicates.push({
        kind: 'duplicate-recording-identity',
        ambiguous: false,
        reconciled: true,
        action: 'kept-richer-session',
        recordingId: session.recordingId,
        keptSessionId: existing.id,
        droppedSessionId: session.id,
        reason: 'Same recording identity appeared in two rows; the richer row is counted once.',
      });
      excluded.push({ id: session.id, reason: 'duplicate-recording-identity' });
    }
  }

  // Ambiguous same-day manual/imported pairs are surfaced for review only.
  const manualsSessions = afterRecordingIdentity.filter((session) => session.sourceKind === 'manual');
  const importedByDate = new Map();
  if (manualsSessions.length) {
    for (const session of afterRecordingIdentity) {
      if (session.sourceKind === 'manual' || (!session.recordingId && session.origin !== 'imported')) continue;
      const key = session.localDate + ':' + session.category;
      const bucket = importedByDate.get(key) || [];
      bucket.push(session);
      importedByDate.set(key, bucket);
    }
  }
  for (const manual of manualsSessions) {
    for (const imported of importedByDate.get(manual.localDate + ':' + manual.category) || []) {
      const candidate = ambiguousDuplicateCandidate(manual, imported);
      if (candidate) duplicates.push(candidate);
    }
  }


  return {
    sessions: afterRecordingIdentity,
    duplicates,
    excluded,
  };
}

function emptyCategory() {
  return { load: 0, min: 0, ratedMin: 0, unratedMin: 0, sessions: 0 };
}

function emptyCategoryMap() {
  return Object.fromEntries(ACTIVITY_CATEGORIES.map((category) => [category, emptyCategory()]));
}

/**
 * Aggregate canonical sessions into calendar-day category totals plus the
 * legacy strength/endurance/walk/unrated projection. One calculation owner.
 * @param {Array<any>} sessions
 * @param {{ throughDate?: string|Date, tz?: string }} [options]
 */
export function aggregateActivitySessionsByDay(sessions, options = {}) {
  const throughDate = localDayKey(options.throughDate || todayKey(options.tz), options.tz);
  if (!throughDate) return [];
  const byDate = new Map();
  for (const session of sessions || []) {
    const date = validDate(session?.localDate);
    if (!date || date > throughDate) continue;
    const entry = byDate.get(date) || { categories: emptyCategoryMap(), sessions: 0 };
    const category = ACTIVITY_CATEGORIES.includes(session.category) ? session.category : 'other';
    const bucket = entry.categories[category];
    const minutes = session.durationSec > 0 ? session.durationSec / 60 : 0;
    const load = Number(session.load) > 0 ? Number(session.load) : 0;
    bucket.sessions += 1;
    bucket.load += load;
    bucket.min += minutes;
    if (load > 0) bucket.ratedMin += minutes;
    else if (minutes > 0) bucket.unratedMin += minutes;
    entry.sessions += 1;
    byDate.set(date, entry);
  }
  const dates = [...byDate.keys()].sort();
  if (!dates.length) return [];
  const rows = [];
  for (let date = dates[0]; date && date <= throughDate; date = addDaysISO(date, 1)) {
    const entry = byDate.get(date) || { categories: emptyCategoryMap(), sessions: 0 };
    const cats = entry.categories;
    const strength = cats.strength.load;
    const strengthMin = cats.strength.min;
    const nonStrength = ACTIVITY_CATEGORIES.filter((category) => category !== 'strength');
    const endurance = nonStrength.reduce((sum, category) => sum + cats[category].load, 0);
    const enduranceMin = nonStrength.reduce((sum, category) => sum + cats[category].min, 0);
    const walkLoad = cats.walking.load;
    const walkMin = cats.walking.min;
    const unratedEnduranceMin = nonStrength
      .filter((category) => category !== 'walking')
      .reduce((sum, category) => sum + cats[category].unratedMin, 0);
    rows.push({
      date,
      // legacy shape preserved exactly (training-load API compatibility)
      strength,
      endurance,
      total: strength + endurance,
      strengthMin,
      enduranceMin,
      walkLoad,
      walkMin,
      unratedStrengthMin: cats.strength.unratedMin,
      unratedEnduranceMin,
      // richer canonical breakdown for modality-aware consumers
      categories: {
        strength: { ...cats.strength },
        running: { ...cats.running },
        walking: { ...cats.walking },
        conditioning: { ...cats.conditioning },
        endurance: { ...cats.endurance },
        motorised: { ...cats.motorised },
        mindBody: { ...cats.mindBody },
        other: { ...cats.other },
      },
      sessions: entry.sessions,
    });
  }
  return rows;
}

/** Convenience: canonical sessions + daily aggregation in one pass. */
export function buildActivityAccounting(state, options = {}) {
  const canonical = buildCanonicalActivitySessions(state, options);
  const daily = aggregateActivitySessionsByDay(canonical.sessions, options);
  return { ...canonical, daily };
}

/** Daily category totals from the one canonical accounting path. */
export function dailyActivityAccounting(state, options = {}) {
  return buildActivityAccounting(state, options).daily;
}

/**
 * Find manual activities that look like a not-yet-imported recording. Import
 * preview uses this to warn BEFORE creating a potential duplicate; nothing is
 * auto-merged or deleted.
 * @param {any} state
 * @param {any} recording
 */
export function findPotentialManualDuplicates(state, recording) {
  const localDate = validDate(recording?.localDate);
  if (!localDate) return [];
  const durationSec = finite(recording?.durationSec ?? recording?.elapsedSec) || 0;
  const recordingType = normalizeActivityType(recording?.activityType || 'other');
  const recordingDef = activityTypeDefinition(recordingType);
  const recordingCategory = categoryForActivity(recordingDef.kind === 'run' ? 'run' : 'activity', recordingType, null);
  const recordingStartTs = finite(recording?.startTs);
  const matches = [];
  for (const manual of manualActivities(state)) {
    if (!manual?.id || manual.linkedRecordingId) continue;
    if (validDate(manual.localDate) !== localDate) continue;
    const type = normalizeActivityType(manual.activityType || 'other');
    const def = activityTypeDefinition(type);
    const category = categoryForActivity(def.kind === 'run' ? 'run' : 'activity', type, null);
    if (category !== recordingCategory && !(category === 'conditioning' && recordingCategory === 'conditioning')) continue;
    const manualDuration = Math.max(0, finite(manual.durationSec) || 0);
    if (!(manualDuration > 0) || !(durationSec > 0)) continue;
    const tolerance = Math.max(60, Math.max(manualDuration, durationSec) * 0.05);
    if (Math.abs(manualDuration - durationSec) > tolerance) continue;
    let confidence = 'medium';
    const manualStartTs = manualLocalStartTs(manual, null, localDate);
    if (manualStartTs != null && recordingStartTs != null) {
      if (Math.abs(manualStartTs - recordingStartTs) > 5 * 60 * 1000) continue;
      confidence = 'high';
    }
    matches.push({
      id: manual.id,
      title: String(manual.label || activityTypeLabel(type)),
      localDate,
      durationSec: manualDuration,
      rpe: validSessionRpe(manual.rpe),
      confidence,
      reason: confidence === 'high'
        ? 'Same day, compatible activity type, similar duration and start time.'
        : 'Same day, compatible activity type and similar duration; start time unavailable, so this is a suggestion only.',
    });
  }
  return matches;
}

/**
 * Public transparency helper: describe exactly which canonical sessions
 * contributed to a date, and which were excluded with reasons.
 * @param {any} state
 * @param {string} dateISO
 * @param {{ tz?: string }} [options]
 */
export function explainActivityContributionsForDate(state, dateISO, options = {}) {
  const date = validDate(dateISO);
  const accounting = buildActivityAccounting(state, { ...options, throughDate: date || undefined });
  const included = accounting.sessions.filter((session) => session.localDate === date);
  const candidates = new Set(included.map((session) => session.id));
  return {
    date,
    included,
    excluded: accounting.excluded.filter((entry) => !entry.id || !candidates.has(entry.id)),
    duplicates: accounting.duplicates.filter((entry) => entry.date === date || (entry.manualSessionId && included.some((s) => s.id === entry.manualSessionId || s.id === entry.importedSessionId))),
  };
}

/**
 * Explain one activity's exact training contribution from the canonical
 * accounting path. Used by History detail transparency ("How was this
 * calculated?"), so it cannot diverge from the values used by load analytics.
 * @param {any} state
 * @param {any} activityOrId  History row, manual activity, or row id
 * @param {{ tz?: string }} [options]
 */
export function buildActivityContributionModel(state, activityOrId, options = {}) {
  const row = activityOrId && typeof activityOrId === 'object' ? activityOrId : null;
  const id = typeof activityOrId === 'string'
    ? activityOrId
    : (row?.id || (row?.manualId ? manualActivityRowId(row) : null));
  const canonical = buildCanonicalActivitySessions(state, options);
  let session = id ? canonical.sessions.find((item) => item.id === id) : null;
  if (!session && row?.recordingId) {
    session = canonical.sessions.find((item) => item.recordingId === row.recordingId) || null;
  }
  if (!session && (row?.manualId || row?.manualActivity?.id)) {
    const manualId = row?.manualId || row?.manualActivity?.id;
    session = canonical.sessions.find((item) => item.manualId === manualId) || null;
  }
  const references = (entry) => {
    if (!session) return false;
    const ids = [session.id, session.manualId, session.recordingId].filter(Boolean);
    return ['keptSessionId', 'droppedSessionId', 'manualSessionId', 'importedSessionId', 'manualActivityId', 'recordingId', 'keptSessionId']
      .some((key) => entry?.[key] != null && ids.includes(entry[key]));
  };
  const reconciliation = canonical.duplicates.filter((entry) => entry.reconciled === true && references(entry));
  const duplicateCandidates = canonical.duplicates.filter((entry) => entry.ambiguous === true && references(entry));
  const excludedEntry = canonical.excluded.find((entry) => entry.id === id) || null;

  if (!session) {
    return {
      included: false,
      activityId: id || null,
      reason: excludedEntry?.reason || 'not-in-canonical-accounting',
      detail: excludedEntry?.detail || 'This record is not counted as a separate physical session.',
      reconciliation,
      duplicateCandidates,
      canonicalSessionId: null,
      metrics: {
        durationMinutes: 0, sRpeLoad: 0, rpe: null, rpeKnown: false,
        conditioningMinutes: 0, runningMinutes: 0, walkingMinutes: 0, strengthMinutes: 0,
        enduranceMinutes: 0, motorisedMinutes: 0, mindBodyMinutes: 0, otherMinutes: 0,
        highIntensityMinutes: null, providerTrainingLoad: null,
      },
      missingEvidence: ['No canonical session matched this record.'],
      confidence: 'none',
      dataOrigin: 'none',
    };
  }

  const minutes = session.durationSec > 0 ? session.durationSec / 60 : 0;
  const categoryMinutes = {
    strength: session.category === 'strength' ? minutes : 0,
    running: session.category === 'running' ? minutes : 0,
    walking: session.category === 'walking' ? minutes : 0,
    conditioning: session.category === 'conditioning' ? minutes : 0,
    endurance: session.category === 'endurance' ? minutes : 0,
    motorised: session.category === 'motorised' ? minutes : 0,
    mindBody: session.category === 'mindBody' ? minutes : 0,
    other: session.category === 'other' ? minutes : 0,
  };
  const missingEvidence = [];
  if (!(session.durationSec > 0)) missingEvidence.push('Duration unavailable — no session load or training minutes can be derived.');
  if (!(session.rpe != null)) missingEvidence.push('Session RPE not recorded — effort is unknown, not zero; sRPE load is not calculated.');
  if (!session.physiology) missingEvidence.push('No sensor recording supplied heart-rate, zone or training-effect evidence.');
  if (session.category === 'motorised') missingEvidence.push('Motorised activity: recorded distance/speed are never used as human-powered running or cycling distance.');
  if (!(session.recordedDistanceM > 0) && ['running', 'walking'].includes(session.category)) missingEvidence.push('Distance was not recorded for this activity.');

  let confidence = 'none';
  if (session.completeness.hasDuration && session.completeness.hasRpe && session.completeness.hasPhysiology) confidence = 'high';
  else if (session.completeness.hasDuration && (session.completeness.hasRpe || session.completeness.hasPhysiology)) confidence = 'moderate';
  else if (session.completeness.hasDuration || session.completeness.hasPhysiology) confidence = 'limited';

  return {
    included: true,
    activityId: session.id,
    canonicalSessionId: session.id,
    sourceKind: session.sourceKind,
    title: session.title,
    activityType: session.activityType,
    activitySubtype: session.activitySubtype || null,
    activitySubtypeLabel: session.activitySubtype ? activitySubtypeLabel(session.activitySubtype) : '',
    category: session.category,
    localDate: session.localDate,
    reconciliation,
    duplicateCandidates,
    needsDuplicateReview: duplicateCandidates.length > 0,
    metrics: {
      durationMinutes: minutes,
      sRpeLoad: session.load,
      rpe: session.rpe,
      rpeKnown: session.rpe != null,
      rpeSource: session.rpeSource,
      strengthMinutes: categoryMinutes.strength,
      runningMinutes: categoryMinutes.running,
      walkingMinutes: categoryMinutes.walking,
      conditioningMinutes: categoryMinutes.conditioning,
      enduranceMinutes: categoryMinutes.endurance,
      motorisedMinutes: categoryMinutes.motorised,
      mindBodyMinutes: categoryMinutes.mindBody,
      otherMinutes: categoryMinutes.other,
      distanceM: session.distanceM,
      recordedDistanceM: session.recordedDistanceM,
      motorised: session.motorised,
      highIntensityMinutes: session.physiology?.highIntensityMin ?? null,
      providerTrainingLoad: session.physiology?.trainingLoad ?? null,
      aerobicTrainingEffect: session.physiology?.aerobicTrainingEffect ?? null,
      anaerobicTrainingEffect: session.physiology?.anaerobicTrainingEffect ?? null,
    },
    missingEvidence,
    confidence,
    completenessPct: session.completeness?.score ?? 0,
    eligibility: { ...session.eligibility },
    dataOrigin: session.sourceKind === 'manual' ? 'user-entered'
      : session.recordingId ? 'recording + user/app metadata' : 'app-logged',
    limitations: [
      'Heart-rate, training-effect, calorie and provider-training-load values are device estimates and are kept separate from session-RPE load.',
      'Session-RPE load is RPE × minutes only when both are known; it never diagnoses recovery, injury or overtraining.',
      'Motorised activities retain physiological evidence but never contribute to human-powered running/cycling distance or pace.',
    ],
  };
}

export { DAY_MS as ACCOUNTING_DAY_MS };
