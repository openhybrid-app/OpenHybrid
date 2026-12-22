// @ts-check
// =============================================================================
// RESTORE STATE SUMMARY (js/portability/restore-state-summary.js)
//
// Pure, read-only summary of the training state inside an untrusted backup so
// the preview can name what will really come back: active program and current
// week, next planned session, custom/archived programs, unfinished workout,
// photo-archive requirement and device-bound reconnections. It never resolves
// a missing program to a default and never claims a connection belongs to this
// device.
// =============================================================================
import { resolveProgramForState } from '../programs/resolve.js';
import { scheduledDayForDate, hasPlan } from '../schedule/week.js';
import { addDaysISO, localDayKey } from '../dates.js';

const isRecord = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const DAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];

function dayIndex(day) {
  const index = DAY_KEYS.indexOf(day);
  if (index < 0) return -1;
  return index;
}

function weekdayForDateISO(dateISO) {
  const key = localDayKey(dateISO);
  if (!key) return null;
  const [y, m, d] = key.split('-').map(Number);
  return DAY_KEYS[(new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay() + 6) % 7];
}

function dateLabel(dateISO, todayISO) {
  const key = localDayKey(dateISO);
  if (!key) return '';
  if (key === todayISO) return 'Today';
  const [y, m, d] = key.split('-').map(Number);
  const label = new Date(Date.UTC(y, m - 1, d, 12))
    .toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
    .replace(',', '');
  return label;
}

function findWeekSlot(state, dateISO, day, activationId, programId) {
  const weeks = isRecord(state?.weeks) ? state.weeks : {};
  for (const [key, week] of Object.entries(weeks)) {
    if (String(key).startsWith('arch:') || !isRecord(week)) continue;
    if (week.dates?.[day] !== dateISO) continue;
    if (activationId && week.activationId && week.activationId !== activationId) continue;
    if (programId && week.programId && week.programId !== programId) continue;
    return { key, week, day };
  }
  return null;
}

function matchingExtras(state, dateISO, activationId, programId) {
  const extras = isRecord(state?.weekScheduleExtras) ? state.weekScheduleExtras : {};
  for (const list of Object.values(extras)) {
    if (!Array.isArray(list)) continue;
    for (const entry of list) {
      if (!isRecord(entry) || entry.date !== dateISO) continue;
      if (activationId && entry.activationId && entry.activationId !== activationId) continue;
      if (programId && entry.programId && entry.programId !== programId) continue;
      return entry;
    }
  }
  return null;
}

/**
 * Locate an unfinished workout in the backup state without modifying it.
 * @param {any} state
 * @returns {{present:boolean, kind:string|null, weekKey:string|null, day:string|null, title:string, date:string|null}}
 */
export function findUnfinishedWorkout(state) {
  const empty = { present: false, kind: null, weekKey: null, day: null, title: '', date: null };
  if (!isRecord(state)) return empty;
  const weeks = isRecord(state.weeks) ? state.weeks : {};
  const activeOneOffKey = typeof state.activeStrengthSessionKey === 'string' && state.activeStrengthSessionKey
    ? state.activeStrengthSessionKey : null;
  if (activeOneOffKey && isRecord(weeks[activeOneOffKey])) {
    const week = weeks[activeOneOffKey];
    const day = typeof week.sessionDay === 'string' ? week.sessionDay : null;
    if (week.sessionStatus?.[day] !== 'finished') {
      return {
        present: true,
        kind: 'one-off',
        weekKey: activeOneOffKey,
        day,
        title: typeof week.sessionTitle === 'string' && week.sessionTitle.trim() ? week.sessionTitle.trim().slice(0, 120) : 'Workout',
        date: localDayKey(week.dates?.[day]) || null,
      };
    }
  }
  const activeActivation = typeof state.activeActivationId === 'string' ? state.activeActivationId : null;
  const orderedKeys = Object.keys(weeks).sort((a, b) => Number(String(a).startsWith('arch:')) - Number(String(b).startsWith('arch:')));
  for (const key of orderedKeys) {
    const week = weeks[key];
    if (!isRecord(week) || !isRecord(week.sessionStatus)) continue;
    if (activeActivation && week.activationId && week.activationId !== activeActivation) continue;
    for (const day of DAY_KEYS) {
      if (week.sessionStatus[day] !== 'in_progress') continue;
      const title = (typeof week.sessionTitle === 'string' && week.sessionTitle.trim())
        || (typeof week.liftMeta?.title === 'string' && week.liftMeta.title.trim())
        || 'Unfinished workout';
      return {
        present: true,
        kind: 'program',
        weekKey: key,
        day,
        title: title.slice(0, 120),
        date: localDayKey(week.dates?.[day]) || null,
      };
    }
  }
  return empty;
}

function countScheduleEdits(state) {
  let moves = 0;
  const schedule = isRecord(state?.weekSchedule) ? state.weekSchedule : {};
  for (const movesMap of Object.values(schedule)) {
    if (isRecord(movesMap)) moves += Object.keys(movesMap).length;
  }
  const meta = isRecord(state?.weekScheduleMeta) ? state.weekScheduleMeta : {};
  let statuses = 0;
  for (const days of Object.values(meta)) {
    if (isRecord(days)) statuses += Object.keys(days).length;
  }
  const extras = isRecord(state?.weekScheduleExtras) ? state.weekScheduleExtras : {};
  for (const list of Object.values(extras)) if (Array.isArray(list)) statuses += list.length;
  return { moves, statuses, total: Math.max(moves, statuses) };
}

function findNextSession(state, program, programId, todayISO) {
  if (!program) return { present: false, label: 'No active plan', title: null, date: null, moved: false };
  const activationId = typeof state.activeActivationId === 'string' ? state.activeActivationId : null;
  for (let offset = 0; offset < 14; offset += 1) {
    const date = addDaysISO(todayISO, offset);
    const extra = matchingExtras(state, date, activationId, programId);
    if (extra) {
      const day = typeof extra.sourceDay === 'string' ? extra.sourceDay : null;
      const label = dateLabel(date, todayISO);
      return {
        present: true,
        label: label ? `${label} · extra session` : 'Extra session',
        title: String(extra.title || 'Workout').slice(0, 120),
        date,
        moved: true,
      };
    }
    const scheduled = scheduledDayForDate(state, program, date);
    if (!scheduled?.day || !hasPlan(program, scheduled.day)) continue;
    if (scheduled.date && scheduled.date !== date) continue;
    const slot = findWeekSlot(state, date, scheduled.day, activationId, programId);
    if (slot?.week?.sessionStatus?.[scheduled.day] === 'finished') continue;
    const blueprint = program.days?.[scheduled.day] || {};
    const title = typeof blueprint.title === 'string' && blueprint.title.trim()
      ? blueprint.title.trim().slice(0, 120)
      : 'Planned session';
    const label = dateLabel(date, todayISO);
    return {
      present: true,
      label: label || date,
      title,
      date,
      moved: scheduled.moved === true || scheduled.postponed === true,
    };
  }
  return { present: false, label: 'No session scheduled in the next 2 weeks', title: null, date: null, moved: false };
}

/**
 * Summarize what a validated, migrated backup state will restore.
 * @param {any} state
 * @param {{ today?: string }} [options]
 */
export function buildRestoreStateSummary(state, options = {}) {
  if (!isRecord(state)) return null;
  const todayISO = localDayKey(options.today) || localDayKey(new Date());
  const activeId = typeof state.activeProgramId === 'string' ? state.activeProgramId : '';
  const customPrograms = Array.isArray(state.customPrograms) ? state.customPrograms.filter(isRecord) : [];
  const archivedPrograms = customPrograms.filter((program) => program.archived === true).length;
  const customProject = customPrograms.filter((program) => program.archived !== true).length;
  const program = activeId ? resolveProgramForState(state, activeId) : null;
  const customRecordExists = activeId && customPrograms.some((item) => item.id === activeId);
  const hasPlan = !!program;
  const currentWeekNumber = Math.max(1, parseInt(String(state.currentWeek ?? '1'), 10) || 1);
  const totalWeeks = hasPlan
    ? Math.max(1, parseInt(String(program.totalWeeks || program.durationWeeks || 12), 10) || 12)
    : null;
  const nextSession = findNextSession(state, program, activeId, todayISO);
  const unfinishedWorkout = findUnfinishedWorkout(state);
  const routines = Array.isArray(state.routines) ? state.routines.filter(isRecord).length : 0;
  const photoEntries = Array.isArray(state.progressPhotos) ? state.progressPhotos.filter(isRecord).length : 0;
  const hc = isRecord(state.healthConnect) ? state.healthConnect : {};
  const hcHistory = ['hrv', 'restingHR', 'sleep', 'steps', 'vo2max'].reduce(
    (sum, key) => sum + (Array.isArray(hc[key]) ? hc[key].length : 0),
    0,
  );
  const garmin = isRecord(state.garmin) ? state.garmin : {};
  const garminDays = isRecord(garmin.daily) ? Object.keys(garmin.daily).length : 0;
  const garminActivities = isRecord(garmin.activities) ? Object.keys(garmin.activities).length : 0;
  const healthConnect = {
    historyRecords: hcHistory,
    wasConnected: hc.connected === true,
    shouldReconnect: hcHistory > 0 || hc.connected === true,
    label: 'Health Connect',
  };
  const garminConnect = {
    historyDays: garminDays,
    activities: garminActivities,
    shouldReconnect: garminDays > 0 || garminActivities > 0 || garmin.configured === true || garmin.connected === true,
    label: 'Garmin Connect',
  };
  const reconnectNames = [
    healthConnect.shouldReconnect ? healthConnect.label : null,
    garminConnect.shouldReconnect ? garminConnect.label : null,
  ].filter(Boolean);
  const scheduleEdits = countScheduleEdits(state);
  const archivedWeeks = isRecord(state.weeks)
    ? Object.keys(state.weeks).filter((key) => String(key).startsWith('arch:')).length : 0;
  return {
    activeProgram: {
      id: activeId || null,
      hasPlan,
      name: hasPlan ? (program.name || activeId) : null,
      savedReference: activeId || null,
      reason: hasPlan ? null : (!activeId ? 'none' : (customRecordExists ? 'corrupt' : 'missing')),
      currentWeek: currentWeekNumber,
      totalWeeks,
      weekLabel: hasPlan ? `Week ${currentWeekNumber}${totalWeeks ? ` of ${totalWeeks}` : ''}` : `Week ${currentWeekNumber}`,
    },
    currentWeek: currentWeekNumber,
    customPrograms: customProject,
    archivedPrograms,
    routines,
    archivedWeeks,
    scheduleEdits,
    nextSession,
    unfinishedWorkout,
    photos: {
      metadataEntries: photoEntries,
      imagesIncluded: false,
      requiresArchive: true,
    },
    deviceBound: {
      healthConnect,
      garmin: garminConnect,
      reconnectNames,
      credentialsExcluded: true,
    },
    today: todayISO,
  };
}

/**
 * Plain-language preview lines for the restore sheet / outcome notes.
 * @param {ReturnType<typeof buildRestoreStateSummary>} summary
 * @param {{ scopeLabel?: string }} [meta]
 */
export function restoreStateSummaryLines(summary, meta = {}) {
  if (!summary) return [];
  const lines = [];
  const plan = summary.activeProgram;
  if (plan.hasPlan) {
    lines.push(`Active program: ${plan.name} · ${plan.weekLabel}`);
  } else {
    const why = plan.reason === 'missing'
      ? 'saved reference is unavailable'
      : plan.reason === 'corrupt'
        ? 'saved program could not be read'
        : 'no active program';
    lines.push(`Active program: none (${why}) · no default plan will be activated`);
  }
  if (plan.hasPlan) {
    lines.push(summary.nextSession?.present
      ? `Next session: ${summary.nextSession.title} · ${summary.nextSession.label}${summary.nextSession.moved ? ' · rescheduled' : ''}`
      : `Next session: ${summary.nextSession?.label || 'none scheduled'}`);
  } else {
    lines.push('Next session: no active plan — choose a plan or start an empty workout after restore');
  }
  const programBits = [`${summary.customPrograms} custom program${summary.customPrograms === 1 ? '' : 's'}`];
  if (summary.archivedPrograms) programBits.push(`${summary.archivedPrograms} archived`);
  programBits.push(`${summary.routines} routine${summary.routines === 1 ? '' : 's'}`);
  if (summary.archivedWeeks) programBits.push(`${summary.archivedWeeks} archived week${summary.archivedWeeks === 1 ? '' : 's'} kept`);
  if (summary.scheduleEdits?.total) programBits.push(`${summary.scheduleEdits.total} scheduling change${summary.scheduleEdits.total === 1 ? '' : 's'}`);
  lines.push(`Plans & schedules: ${programBits.join(' · ')}`);
  if (summary.unfinishedWorkout?.present) {
    const when = summary.unfinishedWorkout.date ? ` (${summary.unfinishedWorkout.date})` : '';
    lines.push(`Unfinished workout: ${summary.unfinishedWorkout.title}${when} — resume it from Home after restore`);
  }
  if (summary.photos.metadataEntries > 0) {
    lines.push(`Progress photos: ${summary.photos.metadataEntries} date/note entr${summary.photos.metadataEntries === 1 ? 'y' : 'ies'} in the backup — image files use the separate photo ZIP; images are not restored from this file and photo metadata already on this device is kept`);
  } else {
    lines.push('Progress photos: no entries in this backup — image files use the separate photo ZIP');
  }
  const names = summary.deviceBound.reconnectNames;
  lines.push(names.length
    ? `Device reconnections: ${names.join(' · ')} — history is restored, but connections and credentials stay device-bound; reconnect in Settings on this phone`
    : 'Device reconnections: none required from this backup — Health Connect and Garmin connections, if used, are device-bound and stay on the original phone');
  if (meta.scopeLabel) lines.push(`Restore scope: ${meta.scopeLabel}`);
  return lines;
}

/** Normalize imported plan identity: missing/blank never invents a default plan. */
export function normalizeRestoredPlanIdentity(state) {
  if (!isRecord(state)) return state;
  if (typeof state.currentWeek === 'number') state.currentWeek = String(state.currentWeek);
  if (!state.currentWeek) state.currentWeek = '1';
  if (typeof state.activeProgramId !== 'string' || !state.activeProgramId.trim()) {
    state.activeProgramId = '';
    state.activeActivationId = null;
    if (!Array.isArray(state.activations)) state.activations = [];
  }
  if (!Array.isArray(state.activations)) state.activations = [];
  return state;
}

export { dayIndex, weekdayForDateISO };
