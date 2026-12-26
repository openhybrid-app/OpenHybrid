// @ts-check
// =============================================================================
// HOME 2.0 MODELS (js/home/home-model.js)
//
// Pure adapters over the canonical owners. Nothing here recalculates training:
//   • Today reads buildTodayCardModel (via the caller) and only adds presentation
//     facts (exercise count, working sets, honest duration estimate);
//   • the week overview reads buildHomeWeekStrip + the schedule owner;
//   • recent records read buildRecordIndex (the shared e-1RM PR reader);
//   • recent activity reads buildActivityHistory;
//   • the muscle map reads buildSessionMuscles (the one session-credit owner).
// No DOM, no storage, no state mutation.
// =============================================================================
import { addDaysISO, daysBetween, localDayKey, startOfProgramWeek } from '../dates.js';
import { studio3PrefsFromState } from '../theme/tokens.studio3.js';
import {
  buildHomeWeekStrip, weekProgressLabels,
} from './week-strip.js';
import {
  isMovedAway, scheduledDayForDate, weekMoves,
} from '../schedule/week.js';
import { dayCustomActivityTitle } from '../activities/titles.js';
import { buildActivityHistory } from '../activities/model.js';
import { isConditioningActivityType } from '../activities/classification.js';
import { buildRecordIndex } from '../strength/pr-index.js';
import { buildSessionMuscles } from './session-muscles.js';
import { wellnessHasObservation } from '../metrics/wellness.js';
import { estimateSessionDuration, durationEstimateLabel } from '../workout/session-duration.js';
import { parseDurationSeconds } from '../state/run-sessions.js';
import { resolveProgramPhase } from '../programs/phase.js';
import { classifyPlannedSession } from '../workout/planned-session.js';
import {
  buildCalendarWeekStrength, indexSlotsByDate, weekStartOf,
} from '../analytics/weekly-aggregate.js';
import { formatVolume, formatWeight, weightUnitOf } from '../analytics/utils.js';
import { formatRunDistance } from '../workout/run-units.js';

export const HOME_DAY_KEYS = Object.freeze(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);
export const HOME_DAY_SHORT = Object.freeze({ mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat', sun: 'Sun' });
export const HOME_DAY_FULL = Object.freeze({ mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' });

function shortDate(iso) {
  const [y, m, d] = String(iso || '').split('-').map(Number);
  if (!y || !m || !d) return '';
  return new Date(Date.UTC(y, m - 1, d, 12))
    .toLocaleDateString('en-AU', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}

function weekdayOfDate(iso) {
  const [y, m, d] = String(iso || '').split('-').map(Number);
  if (!y || !m || !d) return '';
  return new Date(Date.UTC(y, m - 1, d, 12))
    .toLocaleDateString('en-AU', { weekday: 'short', timeZone: 'UTC' });
}

/** @param {string} dateISO */
export function formatHomeDayLabel(dateISO) {
  const weekday = weekdayOfDate(dateISO);
  const date = shortDate(dateISO);
  return [weekday, date].filter(Boolean).join(' ');
}

/**
 * The compact Home Today model: what is happening today and one action, never
 * the complete prescription table Train owns.
 *
 * @param {{ state:any, program?:any, card:any, now?:Date }} input
 */
export function buildHomeTodayDetails({ state, program, card, now = new Date() }) {
  const phase = program ? resolveProgramPhase(program, state?.currentWeek || '1', state) : null;
  const weekNumber = Math.max(1, parseInt(String(state?.currentWeek || '1'), 10) || 1);
  const totalWeeks = Math.max(0, Number(program?.totalWeeks || program?.durationWeeks) || 0);
  const weekLabel = program
    ? (totalWeeks && weekNumber <= totalWeeks ? `Week ${weekNumber} of ${totalWeeks}` : `Week ${weekNumber}`)
    : '';
  const phaseLabel = phase?.authoredLabel || '';
  const phaseLine = [weekLabel, phaseLabel].filter(Boolean).join(' · ');

  const preview = Array.isArray(card?.preview) ? card.preview : [];
  const exerciseCount = preview.length;
  const workingSets = preview.reduce((sum, item) => sum + (Number(item?.sets) || 0), 0);
  const showStrengthFacts = card?.state === 'ready' && exerciseCount > 0;
  const estimate = showStrengthFacts ? estimateSessionDuration(state, program, card.day) : null;
  const facts = [];
  if (showStrengthFacts) {
    facts.push({ key: 'exercises', value: String(exerciseCount), label: exerciseCount === 1 ? 'exercise' : 'exercises' });
    if (workingSets > 0) facts.push({ key: 'sets', value: String(workingSets), label: workingSets === 1 ? 'working set' : 'working sets' });
    if (estimate?.minutes) facts.push({ key: 'duration', value: `~${estimate.minutes}`, label: 'min est.' });
  } else if (card?.state === 'completed' && card.summary) {
    if (card.summary.sets > 0) facts.push({ key: 'sets', value: String(card.summary.sets), label: card.summary.sets === 1 ? 'working set' : 'working sets' });
    if (card.summary.exercises > 0) facts.push({ key: 'exercises', value: String(card.summary.exercises), label: card.summary.exercises === 1 ? 'exercise' : 'exercises' });
    const sessionTime = card.summary.durationLabel || card.summary.duration || '';
    if (sessionTime) facts.push({ key: 'duration', value: sessionTime, label: 'session time' });
  } else if (card?.state === 'in_progress' || card?.state === 'unresolved') {
    // In-progress meta already carries the live set progress; no duplicate fact.
  }

  return {
    phase,
    phaseLine,
    programName: card?.programName || program?.name || '',
    facts,
    durationLabel: durationEstimateLabel(estimate),
    detailAction: { action: 'switch-tab', target: 'workout', label: 'View workout details on Train' },
  };
}

/**
 * Compact, interactive weekly overview. It uses the same calendar-date and
 * schedule owners as Train's detailed week panel but presents one week only.
 * Selecting a day never starts, replaces or commits a session.
 *
 * @param {{ state:any, program?:any, today?:string, selectedDate?:string|null }} input
 */
export function buildHomeWeekOverview({ state, program = null, today, selectedDate = null }) {
  const todayISO = localDayKey(today) || localDayKey(new Date());
  const strip = buildHomeWeekStrip({ state, program, days: [...HOME_DAY_KEYS], today: todayISO });
  const weekStart = strip.weekStart || startOfProgramWeek(todayISO);
  const moves = weekMoves(state, weekStart);
  const ordered = state?.settings?.weekStartDay === 'sun'
    ? ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']
    : [...HOME_DAY_KEYS];

  const cells = strip.days.map((cell) => {
    const fullDay = HOME_DAY_FULL[cell.day] || cell.day;
    const scheduled = scheduledDayForDate(state, program, cell.date);
    const planned = !!cell.planned;
    const movedAway = !!program && !!weekStart && isMovedAway(state, cell.day, weekStart) && !cell.moved;
    const movedDate = movedAway ? moves[cell.day] || null : null;
    const customTitle = dayCustomActivityTitle(state, String(/** @type {any} */ (cell).weekKey || state?.currentWeek || '1'), cell.day);
    const blueprint = scheduled ? program?.days?.[scheduled.day] : (program?.days?.[cell.day] || null);
    const plannedTitle = customTitle || String(blueprint?.title || '').trim() || 'Workout';
    const plannedKind = blueprint ? classifyPlannedSession(blueprint) : null;

    let mark = 'rest';
    let kind = 'rest';
    let title = 'Rest day';
    if (cell.done) {
      mark = cell.finished ? 'finished' : 'logged';
      kind = 'done';
      title = customTitle || String(blueprint?.title || '').trim() || (cell.finished ? 'Finished session' : 'Activity logged');
    } else if (cell.isToday) {
      if (planned) {
        mark = 'planned'; kind = 'today'; title = plannedTitle;
      } else if (movedAway) {
        mark = 'moved'; kind = 'rescheduled'; title = movedDate ? `Moved to ${formatHomeDayLabel(movedDate)}` : 'Moved';
      } else {
        mark = 'rest'; kind = 'rest'; title = plannedKind?.hasRun && !plannedKind?.hasGym ? 'Recovery day' : 'Rest day';
      }
    } else if (cell.date > todayISO) {
      if (planned) {
        mark = 'planned'; kind = 'upcoming'; title = plannedTitle;
      } else if (movedAway) {
        mark = 'moved'; kind = 'rescheduled'; title = movedDate ? `Moved to ${formatHomeDayLabel(movedDate)}` : 'Moved';
      } else {
        mark = 'rest'; kind = 'rest'; title = 'Rest day';
      }
    } else if (cell.date < todayISO) {
      if (planned) {
        mark = 'missed'; kind = 'missed'; title = plannedTitle;
      } else if (movedAway) {
        mark = 'moved'; kind = 'rescheduled'; title = movedDate ? `Moved to ${formatHomeDayLabel(movedDate)}` : 'Moved';
      } else {
        mark = 'rest'; kind = 'rest'; title = 'Rest day';
      }
    }
    if (cell.moved && planned) {
      kind = cell.isToday ? 'today' : (cell.date > todayISO ? 'upcoming' : 'missed');
      mark = cell.date < todayISO && !cell.done ? 'missed' : 'planned';
      title = `Rescheduled · ${plannedTitle}`;
    }

    const statusLabel = {
      done: cell.finished ? 'Finished' : 'Logged · not finished',
      today: 'Planned',
      upcoming: 'Planned',
      missed: 'Missed · no workout logged',
      rescheduled: 'Rescheduled',
      rest: 'Rest',
    }[kind] || '';
    const note = kind === 'today'
      ? (blueprint?.title || 'Planned today')
      : kind === 'missed'
        ? 'Not logged'
        : kind === 'upcoming'
          ? (cell.moved ? 'Moved here' : 'Planned')
          : kind === 'done'
            ? (cell.finished ? 'Finished' : 'Logged')
            : kind === 'rescheduled'
              ? (movedDate ? `→ ${shortDate(movedDate)}` : 'Moved')
              : 'Recovery';
    const ariaLabel = `${fullDay} ${shortDate(cell.date)}, ${title}, ${statusLabel}${cell.isToday ? ', today' : ''}`;
    return {
      day: cell.day,
      short: HOME_DAY_SHORT[cell.day] || cell.day,
      fullDay,
      date: cell.date,
      dayNumber: String(Number(String(cell.date || '').slice(-2)) || ''),
      kind,
      mark,
      status: cell.status,
      title,
      note,
      statusLabel,
      isToday: cell.isToday,
      planned,
      moved: cell.moved || movedAway,
      movedDate,
      done: cell.done,
      logged: cell.logged,
      finished: cell.finished,
      selected: false,
      ariaLabel,
      raw: cell,
      blueprint,
      plannedTitle,
    };
  });
  // Keep the athlete's week-start preference for display order.
  if (state?.settings?.weekStartDay === 'sun') {
    cells.sort((a, b) => ordered.indexOf(a.day) - ordered.indexOf(b.day));
  }

  // Today is selected by default so the concise detail always explains the
  // current day; a tap selects another date for inspection only.
  const preferredSelection = selectedDate && cells.some((cell) => cell.date === selectedDate)
    ? selectedDate
    : todayISO;
  for (const cell of cells) cell.selected = cell.date === preferredSelection;
  const selectedCell = cells.find((cell) => cell.date === preferredSelection) || null;
  const selectedDay = selectedCell?.day || null;
  let selectedPlan = null;
  if (selectedCell && program) {
    const scheduled = scheduledDayForDate(state, program, selectedCell.date) || (selectedCell.planned ? { day: selectedDay, date: selectedCell.date, moved: false } : null);
    const dayKey = scheduled?.day || selectedDay;
    const blueprint = dayKey ? program.days?.[dayKey] : null;
    if (blueprint) {
      const kind = classifyPlannedSession(blueprint);
      const isFutureOrToday = selectedCell.date >= todayISO;
      selectedPlan = {
        day: dayKey,
        title: selectedCell.plannedTitle,
        kind,
        isRest: kind.isRest,
        canMove: isFutureOrToday && selectedCell.date !== todayISO && !selectedCell.done && !selectedCell.moved,
      };
    }
  }

  const plannedCount = strip.plannedCount;
  const finishedCount = strip.finishedCount;
  const loggedCount = strip.loggedCount;
  const labels = weekProgressLabels(strip);
  const pct = plannedCount > 0 ? Math.round(((finishedCount || loggedCount) / plannedCount) * 100) : null;
  const nextPlanned = strip.nextPlanned
    ? { ...strip.nextPlanned, label: formatHomeDayLabel(strip.nextPlanned.date) }
    : null;
  return {
    todayISO,
    weekStart,
    weekEnd: addDaysISO(weekStart, 6),
    range: strip.range,
    cells,
    selectedDate: selectedCell?.date || null,
    selectedCell,
    selectedPlan,
    counts: { planned: plannedCount, finished: finishedCount, logged: loggedCount },
    labels,
    pct,
    nextPlanned,
    missedCount: cells.filter((cell) => cell.kind === 'missed').length,
    rescheduledCount: cells.filter((cell) => cell.kind === 'rescheduled').length,
    hasProgram: !!program,
  };
}

/**
 * Recent genuine e1RM records from the shared record index. The first-ever
 * baseline is not a record (the index never emits it).
 * @param {any} state
 * @param {number} [limit]
 */
export function buildHomeRecentPrs(state, limit = 3) {
  let index;
  try { index = buildRecordIndex(state, { feedLimit: 80 }); }
  catch { return null; }
  const events = Array.isArray(index?.allEvents) && index.allEvents.length
    ? index.allEvents
    : (Array.isArray(index?.feed) ? index.feed : []);
  if (!events.length) return null;
  const sorted = [...events].sort((a, b) => String(b.date).localeCompare(String(a.date))
    || Number(b.e1rm || 0) - Number(a.e1rm || 0)
    || String(a.lift || '').localeCompare(String(b.lift || '')));
  return { events: sorted.slice(0, Math.max(1, limit)) };
}

/**
 * Most recent dated activities, including imported conditioning/F45 records.
 * @param {any} state
 * @param {number} [limit]
 */
export function buildHomeRecentActivities(state, limit = 3) {
  let rows = [];
  try {
    const lookup = (id) => (Array.isArray(state?.customPrograms) ? state.customPrograms.find((program) => program?.id === id) : null)
      || (id && id === state?.activeProgramId ? state?.activeProgram : null)
      || null;
    rows = buildActivityHistory(state, { programLookup: lookup }) || [];
  } catch { return { rows: [] }; }
  const dated = rows.filter((row) => row && row.localDate)
    .sort((a, b) => String(b.localDate).localeCompare(String(a.localDate)));
  return { rows: dated.slice(0, Math.max(1, limit)), hasAny: dated.length > 0 };
}

/**
 * Last completed strength session muscle distribution using the shared
 * session-muscle owner and the protected body map renderer's input shape.
 * @param {any} state
 * @param {{ today?: string|Date }} [options]
 */
export function buildHomeMuscleMap(state, { today } = {}) {
  const todayISO = localDayKey(today) || localDayKey(new Date());
  let best = null;
  for (const [weekKey, week] of Object.entries(state?.weeks || {})) {
    if (!week || typeof week !== 'object') continue;
    for (const day of HOME_DAY_KEYS) {
      const lifts = week.lifts?.[day];
      if (!lifts || typeof lifts !== 'object') continue;
      const hasAny = Object.values(lifts).some((sets) => Array.isArray(sets) && sets.some((set) => set?.c === true || (Number(set?.r) > 0 && set?.w !== undefined)));
      if (!hasAny) continue;
      const muscles = buildSessionMuscles(lifts);
      if (!muscles.hasData) continue;
      const date = localDayKey(week.dates?.[day])
        || localDayKey(week.weekStart)
        || '';
      const sortDate = date || (weekKey === String(state?.currentWeek) ? todayISO : '0000-00-00');
      if (!best || sortDate > best.sortDate) {
        const title = dayCustomActivityTitle(state, weekKey, day)
          || week.sessionTitle || 'Strength session';
        best = { sortDate, date, day, weekKey, title, muscles };
      }
    }
  }
  if (!best) return null;
  return {
    date: best.date,
    dateLabel: best.date ? shortDate(best.date) : '',
    title: best.title,
    muscles: best.muscles,
    topLabels: best.muscles.top.map((muscle) => muscle.label),
  };
}


// ============================================================================
// HOME PERFORMANCE METRICS & INSIGHT CONTEXT (design review refinement)
// ============================================================================

const METRIC_WEEKS = 8;

function finiteNumber(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function rowDurationSeconds(row) {
  if (!row) return 0;
  if (row.kind === 'strength') return Math.max(0, finiteNumber(row.durationSeconds));
  if (row.kind === 'run') return Math.max(0, parseDurationSeconds(row.run?.time));
  return Math.max(0, finiteNumber(row.durationSeconds));
}

function rowDistanceKm(row) {
  if (!row) return 0;
  if (row.kind === 'run') return Math.max(0, finiteNumber(row.run?.dist));
  if (row.kind === 'activity') return Math.max(0, finiteNumber(row.distanceM) / 1000);
  return 0;
}

function isConditioningRow(row) {
  if (!row || row.kind === 'strength') return false;
  if (row.kind === 'run') return true;
  return isConditioningActivityType(row.activityType);
}

/** Format seconds for a compact metric tile: 0 min, 45 min, 1h 55m. */
export function formatHomeTrainingTime(seconds) {
  const totalMinutes = Math.max(0, Math.round(finiteNumber(seconds) / 60));
  if (totalMinutes < 60) return `${totalMinutes} min`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return minutes ? `${hours}h ${minutes}m` : `${hours}h`;
}

function compareMetric({ current, previous, previousText, qualifier, hasPreviousWeek }) {
  if (current > 0 && previous > 0) {
    const pct = Math.round(((current - previous) / previous) * 100);
    if (pct === 0) return { tone: 'flat', text: `Even vs ${qualifier}` };
    return { tone: pct > 0 ? 'up' : 'down', text: `${pct > 0 ? '+' : ''}${pct}% vs ${qualifier}` };
  }
  if (current > 0 && previous <= 0) {
    return {
      tone: 'up',
      text: hasPreviousWeek ? `No prior-week comparison ${qualifier === 'last week' ? 'last week' : 'at this point'}` : 'Building your first week of data',
    };
  }
  if (current <= 0 && previous > 0) {
    // A week with no work logged yet is not a performance collapse: keep the
    // prior figure visible, but stay neutral instead of a red -100% / "0 vs" loss.
    return { tone: 'flat', text: `No training yet — ${previousText} ${qualifier}` };
  }
  return { tone: 'flat', text: 'Nothing logged yet' };
}

/**
 * Compact weekly performance metrics from canonical calendar owners:
 *   • Strength volume — buildCalendarWeekStrength (completed working sets)
 *   • Training time  — strength gym time + running/conditioning activity duration
 *   • Recorded sessions — dated activity-history sessions (strength, run, activity;
 *     multiple sessions on one day, unscheduled work and partial work all count,
 *     and the tile names how many days those sessions fell on). This is separate
 *     from planned training days finished in the week overview.
 *   • Conditioning   — running/walking and conditioning activity sessions
 *
 * In-progress weeks compare with the SAME elapsed days of last week and say so.
 * Sparklines are the last 8 real calendar weeks (current week through today);
 * no trend is synthesised when there is no recorded activity.
 *
 * @param {{ state:any, today?: string|Date, tz?: string }} input
 */
export function buildHomePerformanceMetrics({ state, today, tz } = /** @type {any} */ ({})) {
  const todayISO = localDayKey(today || new Date(), tz) || localDayKey(new Date()) || '';
  const weekStartDay = state?.settings?.weekStartDay === 'sun' ? 'sun' : 'mon';
  const weekStart = weekStartOf(todayISO, weekStartDay) || todayISO;
  const unit = weightUnitOf(state);
  const distanceUnit = state?.settings?.distanceUnit === 'mi' ? 'mi' : 'km';
  const elapsedDays = Math.min(7, Math.max(1, (daysBetween(weekStart, todayISO) ?? 6) + 1));
  const isCompleteWeek = elapsedDays >= 7;
  const qualifier = isCompleteWeek ? 'last week' : 'same point last week';
  const index = indexSlotsByDate(state, { tz });
  let rows = [];
  try { rows = buildActivityHistory(state) || []; } catch { rows = []; }
  const datedRows = rows.filter((row) => row && /^\d{4}-\d{2}-\d{2}$/.test(String(row.localDate || '')));

  const strengthVolumeForWeek = (start) => {
    try {
      const model = buildCalendarWeekStrength(state, { today: todayISO, weekStart: start, index, tz });
      return Math.max(0, finiteNumber(model?.totalVolumeKg));
    } catch { return 0; }
  };
  const collectRange = (start, end) => {
    const scoped = datedRows.filter((row) => row.localDate >= start && row.localDate <= end);
    const conditioningRows = scoped.filter(isConditioningRow);
    const sessionDates = new Set(scoped.map((row) => row.localDate).filter(Boolean));
    return {
      sessions: scoped.length,
      sessionDays: sessionDates.size,
      durationSec: scoped.reduce((sum, row) => sum + rowDurationSeconds(row), 0),
      conditioning: conditioningRows.length,
      conditioningDistanceKm: conditioningRows.reduce((sum, row) => sum + rowDistanceKm(row), 0),
    };
  };

  const currentRange = collectRange(weekStart, todayISO);
  const prevStart = addDaysISO(weekStart, -7);
  const prevEnd = addDaysISO(prevStart, elapsedDays - 1);
  const previousRange = collectRange(prevStart, prevEnd);

  const currentVolumeKg = strengthVolumeForWeek(weekStart);
  let previousVolumeKg = 0;
  try {
    const prevStrength = buildCalendarWeekStrength(state, { today: todayISO, weekStart: prevStart, index, tz });
    previousVolumeKg = (prevStrength?.days || []).slice(0, elapsedDays)
      .reduce((sum, day) => sum + finiteNumber(day.volumeKg), 0);
  } catch { previousVolumeKg = 0; }

  /** @type {{offset:number,start:string,end:string}[]} */
  const weekWindows = [];
  for (let offset = METRIC_WEEKS - 1; offset >= 0; offset -= 1) {
    const start = addDaysISO(weekStart, -offset * 7);
    weekWindows.push({ offset, start, end: offset === 0 ? todayISO : addDaysISO(start, 6) });
  }
  const series = weekWindows.map(({ offset, start, end }) => {
    const range = offset === 0 ? currentRange : collectRange(start, end);
    return {
      volume: strengthVolumeForWeek(start),
      durationSec: range.durationSec,
      sessions: range.sessions,
      conditioning: range.conditioning,
    };
  });
  const spark = (key) => {
    const values = series.map((entry) => finiteNumber(entry[key]));
    return values.some((value) => value > 0) ? values : null;
  };

  const previousVolumeText = formatVolume(previousVolumeKg, unit);
  const previousDurationText = formatHomeTrainingTime(previousRange.durationSec);
  const previousSessionsText = `${previousRange.sessions} session${previousRange.sessions === 1 ? '' : 's'}`;
  const previousConditioningText = `${previousRange.conditioning} session${previousRange.conditioning === 1 ? '' : 's'}`;
  const hasPreviousWeek = Number(datedRows.length) > 0 || series.slice(0, -1).some((entry) => entry.volume > 0 || entry.sessions > 0);

  const sessionUnit = currentRange.sessions === 1 ? 'session' : 'sessions';
  const sessionDaysExtra = currentRange.sessionDays > 0
    ? `on ${currentRange.sessionDays} day${currentRange.sessionDays === 1 ? '' : 's'}`
    : '';
  const conditioningUnit = currentRange.conditioning === 1 ? 'session' : 'sessions';
  const conditioningExtra = currentRange.conditioningDistanceKm > 0
    ? formatRunDistance(currentRange.conditioningDistanceKm, distanceUnit)
    : '';

  const metrics = [
    {
      id: 'volume', label: 'Strength volume', valueText: formatVolume(currentVolumeKg, unit), unitText: '',
      extraText: '', comparison: compareMetric({
        current: currentVolumeKg, previous: previousVolumeKg, previousText: previousVolumeText, qualifier, hasPreviousWeek,
      }), sparkline: spark('volume'), context: 'hub',
    },
    {
      id: 'duration', label: 'Training time', valueText: formatHomeTrainingTime(currentRange.durationSec), unitText: '',
      extraText: '', comparison: compareMetric({
        current: currentRange.durationSec, previous: previousRange.durationSec, previousText: previousDurationText, qualifier, hasPreviousWeek,
      }), sparkline: spark('durationSec'), context: 'hub',
    },
    {
      id: 'sessions', label: 'Recorded sessions', valueText: String(currentRange.sessions), unitText: sessionUnit,
      extraText: sessionDaysExtra, comparison: compareMetric({
        current: currentRange.sessions, previous: previousRange.sessions, previousText: previousSessionsText, qualifier, hasPreviousWeek,
      }), sparkline: spark('sessions'), context: 'hub',
    },
    {
      id: 'conditioning', label: 'Conditioning', valueText: String(currentRange.conditioning), unitText: conditioningUnit,
      extraText: conditioningExtra, comparison: compareMetric({
        current: currentRange.conditioning, previous: previousRange.conditioning, previousText: previousConditioningText, qualifier, hasPreviousWeek,
      }), sparkline: spark('conditioning'), context: 'running',
    },
  ];

  const preferred = new Set(studio3PrefsFromState(state).home.metrics);
  const chosen = metrics.filter((metric) => preferred.has(metric.id));
  const visibleMetrics = chosen.length ? chosen : metrics;
  return {
    todayISO, weekStart, weekEnd: addDaysISO(weekStart, 6), elapsedDays, isCompleteWeek,
    weekdays: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
    qualifier, metrics: visibleMetrics,
    hasAnyData: visibleMetrics.some((metric) => metric.sparkline) || hasPreviousWeek,
  };
}

/**
 * Authored next program milestone (deload, phase change or final week) for
 * Home's Training Intelligence line. Nothing is invented: only authored week
 * labels/phases in the program are inspected.
 * @param {any} program
 * @param {number|string} currentWeek
 * @param {any} [state]
 */
export function buildHomeProgramMilestone(program, currentWeek = 1, state = null) {
  if (!program || typeof program !== 'object') return null;
  const current = Math.max(1, parseInt(String(currentWeek || 1), 10) || 1);
  const total = Math.max(1, parseInt(String(program?.totalWeeks || program?.durationWeeks || 1), 10) || 1);
  if (current >= total) {
    return { kind: 'final', week: total, label: 'Final week of the program', detail: `Week ${total} of ${total}` };
  }
  const currentPhase = resolveProgramPhase(program, current, state);
  const mods = program?.weeklyVolModifiers && typeof program.weeklyVolModifiers === 'object' ? program.weeklyVolModifiers : {};
  const phaseLabelAt = (week) => String(mods[String(week)]?.intensityLabel || '').trim();
  const currentLabel = phaseLabelAt(current) || currentPhase?.label || '';
  for (let week = current + 1; week <= total; week += 1) {
    const next = resolveProgramPhase(program, week, state);
    const diff = week - current;
    if (next?.isDeload && !currentPhase?.isDeload) {
      return {
        kind: 'deload', week,
        label: `Deload in ${diff} week${diff === 1 ? '' : 's'} · Week ${week}`,
        detail: `Week ${current} of ${total}${currentLabel ? ` · ${currentLabel}` : ''}`,
      };
    }
    const nextLabel = phaseLabelAt(week);
    if (nextLabel && currentLabel && nextLabel !== currentLabel) {
      return {
        kind: 'phase', week,
        label: `Next phase: ${nextLabel} · Week ${week}`,
        detail: `Week ${current} of ${total} · ${currentLabel}`,
      };
    }
  }
  return null;
}

/**
 * Actionable fallback for Home Training Intelligence when the today-specific
 * strength coach has no candidate. Priority: schedule adjustment → comparable
 * strength improvement → authored program milestone → limited-evidence
 * recovery observation. Returns `null` when there is nothing grounded to say.
 *
 * @param {{ state:any, program?:any, hybridModel?:any, readiness?:any, overview?:any, today?:string }} input
 */
export function buildHomeFallbackInsight({ state, program = null, hybridModel = null, readiness = null, overview = null, today } = /** @type {any} */ ({})) {
  if (!state) return null;
  const missed = Number(overview?.missedCount) || 0;
  if (missed > 0) {
    return {
      tone: 'coaching',
      action: `${missed} planned session${missed === 1 ? '' : 's'} missed this week.`,
      evidence: 'Pick it up on Train or reschedule it from the weekly overview.',
      linkLabel: 'Open Train',
      link: { action: 'switch-tab', target: 'workout' },
    };
  }
  const topChange = hybridModel?.strength?.topChange;
  const deltaKg = Number(topChange?.deltaKg) || 0;
  if (topChange?.exerciseName && deltaKg >= 0.5) {
    const unit = weightUnitOf(state);
    const delta = formatWeight(deltaKg, unit, { decimals: 1 });
    return {
      tone: 'coaching',
      action: 'Comparable strength is trending up.',
      evidence: `${topChange.exerciseName} e1RM +${delta} vs last week.`,
      linkLabel: 'View Progress',
      link: { action: 'open-analytics', context: 'progress' },
    };
  }
  const currentWeek = Math.max(1, parseInt(String(state?.currentWeek || 1), 10) || 1);
  const milestone = buildHomeProgramMilestone(program, currentWeek, state);
  if (milestone && (milestone.kind === 'deload' || milestone.kind === 'phase' || milestone.kind === 'final')) {
    const programId = String(program?.id || state?.activeProgramId || '');
    return {
      tone: 'coaching',
      action: `${milestone.label}.`,
      evidence: `${milestone.detail}.`,
      linkLabel: 'View program',
      link: programId ? { action: 'open-program-detail', programId, week: String(milestone.week) } : { action: 'open-analytics', context: 'progress' },
    };
  }
  const lowConfidence = readiness?.confidence === 'low' && readiness?.hasData !== false && readiness?.score != null;
  if (lowConfidence) {
    const evidence = Array.isArray(readiness?.evidence) ? readiness.evidence : [];
    const single = evidence.length === 1 ? String(evidence[0]?.label || '').trim() : '';
    const todayISO = localDayKey(today || new Date()) || '';
    const checkinDone = (Array.isArray(state?.wellnessLog) ? state.wellnessLog : [])
      .some((entry) => entry?.date === todayISO && wellnessHasObservation(entry));
    if (!checkinDone) {
      return {
        tone: 'coaching',
        action: 'Add a check-in for a clearer recovery read.',
        evidence: single ? `Only ${single} is available today.` : 'Only one recovery signal is available today.',
        linkLabel: 'Check in',
        link: { action: 'open-wellness-checkin' },
      };
    }
  }
  return null;
}
