// @ts-check
// =============================================================================
// BLOCK REVIEW (TI3)
//
// "Was enough of the program followed to interpret lift outcomes?" — a
// read-only review of the four COMPLETED calendar weeks before this one.
//
// Three separate stories, never conflated:
//   • planned strength attendance — current schedule vs recorded work
//   • saved set targets — valid at-finish summaries vs actual saved edits
//   • comparable lifts — matched explicit finishes, per-date estimates, medians
//
// The schedule projection is retrospective: today's plan is applied to the
// block's real calendar dates. That is why the UI labels it as the current
// schedule and withholds the aggregate when an anchor, move or identity is not
// trustworthy. Recorded work remains visible in every case.
//
// TI4 owns the lighter-week decision in `js/analytics/lighter-week.js`; this
// model exposes the upcoming week and comparable evidence. Neither writes.
// =============================================================================
import { addDaysISO, daysBetween, localDayKey, startOfProgramWeek } from '../dates.js';
import { indexSlotsByDate, weekStartOf } from './weekly-aggregate.js';
import { evaluateSessionCompletion } from '../workout/completion-policy.js';
import {
  hasPlan, scheduledDayForDate, weekMoves, SCHEDULE_DAYS,
} from '../schedule/week.js';
import {
  canonicalExerciseId, resolveExercise,
} from '../exercises/catalog.js';
import { classifyEstimateChange, estimatedE1rmForSet } from '../strength/e1rm.js';
import { isWarmupSet, isValidWorkingSet } from '../set-utils.js';
import { canonicalRecordView } from '../workout/canonical-set-view.js';
import { resolvedLoadMode } from '../workout/load-mode.js';
import { normalizeBasis } from '../workout/load-basis.js';
import { resolveProgramPhase, isDeloadLabel } from '../programs/phase.js';
import { liftTarget, progressionEffortReading } from '../engine.js';
import { plural } from '../util.js';

export const BLOCK_WEEKS = 4;
const DAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const COMPARABLE_MIN_DATES = 2;

/** A whole-string finite number; `80kg`, booleans and partial strings are not evidence. */
function strictNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(text)) return null;
  const number = Number(text);
  return Number.isFinite(number) ? number : null;
}

function strictInteger(value) {
  const number = strictNumber(value);
  return Number.isInteger(number) ? number : null;
}

/** Canonical phase classifier: flag/label/custom/applied deloads, never conditional rules. */
function isKnownDeload(modifier) {
  return !!(modifier && (modifier.deload === true || isDeloadLabel(modifier.intensityLabel)));
}

/** The largest integer in a fixed or range rep prescription. */
function repCeiling(reps) {
  const matches = String(reps ?? '').match(/\d+/g);
  if (!matches || !matches.length) return null;
  const values = matches.map(Number).filter(Number.isFinite);
  return values.length ? Math.max(...values) : null;
}

const PLAN_SCHEDULE_UNAVAILABLE = 'Plan schedule unavailable for this period.';
const NO_STRENGTH_SCHEDULED = 'No strength sessions scheduled in the available plan weeks.';
const NOT_ENOUGH_COMPARABLE = 'Not enough comparable workouts';

/** @param {number} value */
function round1(value) {
  return Math.round(value * 10) / 10;
}

/** @param {number} value @param {number} previous */
function deltaPct(value, previous) {
  if (!(value > 0) || !(previous > 0)) return null;
  return round1(((value - previous) / previous) * 100);
}

/** @param {unknown} value */
function liftNameOf(value) {
  if (typeof value === 'string') return value.trim();
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const name = /** @type {any} */ (value).name;
    return typeof name === 'string' ? name.trim() : '';
  }
  return '';
}

/** @param {any} program @param {string} day */
function plannedLiftsFor(program, day) {
  const lifts = program?.days?.[day]?.lifts;
  if (!Array.isArray(lifts)) return [];
  return lifts.map(liftNameOf).filter(Boolean);
}

/** @param {any} program */
function totalWeeksOf(program) {
  return Number(program?.durationWeeks || program?.totalWeeks) || 12;
}

/** @param {any} state */
function activationFor(state) {
  const id = state?.activeActivationId;
  return Array.isArray(state?.activations)
    ? state.activations.find((record) => record?.id === id) || null
    : null;
}

/** @param {string} dateISO */
function weekdayOf(dateISO) {
  const key = localDayKey(dateISO);
  if (!key) return null;
  const [year, month, day] = key.split('-').map(Number);
  const dow = new Date(Date.UTC(year, month - 1, day, 12)).getUTCDay();
  return DAY_KEYS[(dow + 6) % 7];
}

/** @param {any} slot */
function activityIdFor(slot) {
  return slot?.sessionId
    ? `strength:${slot.sessionId}`
    : `strength:${encodeURIComponent(String(slot?.weekKey || ''))}:${slot?.day || ''}`;
}

/** @param {any} state @param {any} slot */
function slotTimestamp(state, slot) {
  const week = state?.weeks?.[slot?.weekKey];
  const gym = week?.gymStats?.[slot?.day] || {};
  const candidates = [gym.startedAt, gym.startTs, week?.startedAt, week?.updatedAt];
  for (const value of candidates) {
    if (value == null || value === '') continue;
    const numeric = Number(value);
    if (Number.isFinite(numeric) && numeric > 0) return numeric;
    const parsed = Date.parse(String(value));
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

/** @param {string} startISO @param {string} endISO */
function formatRange(startISO, endISO) {
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const part = (iso, withYear) => {
    const [year, month, day] = iso.split('-').map(Number);
    return `${day} ${months[month - 1]}${withYear ? ` ${year}` : ''}`;
  };
  const sameYear = startISO.slice(0, 4) === endISO.slice(0, 4);
  return `${part(startISO, !sameYear)} – ${part(endISO, true)}`;
}

/**
 * Resolve one date's planned strength day, rejecting a move collision rather
 * than silently choosing one side of it.
 * @param {any} state @param {any} program @param {string} dateISO @param {string} weekStartISO
 */
function scheduledPlanForDate(state, program, dateISO, weekStartISO) {
  const moves = weekMoves(state, weekStartISO);
  const targeters = Object.entries(moves)
    .filter(([movedDay, target]) => localDayKey(target) === dateISO && hasPlan(program, movedDay))
    .map(([movedDay]) => movedDay);
  if (targeters.length > 1) return { ambiguous: true, plan: null, targeters };
  const scheduled = scheduledDayForDate(state, program, dateISO);
  if (!scheduled) return { ambiguous: false, plan: null, targeters };
  if (targeters.length === 1 && targeters[0] !== scheduled.day) {
    return { ambiguous: true, plan: null, targeters };
  }
  const lifts = plannedLiftsFor(program, scheduled.day);
  if (!lifts.length) return { ambiguous: false, plan: null, targeters };
  return {
    ambiguous: false,
    targeters,
    plan: { day: scheduled.day, blueprint: program?.days?.[scheduled.day], lifts },
  };
}

/** @param {any} state @param {any} program @param {any} slot @param {any} blueprint */
function finishedForSlot(state, program, slot, blueprint) {
  const week = state?.weeks?.[slot.weekKey];
  if (week?.sessionStatus?.[slot.day] === 'finished') return true;
  const finishedAt = week?.sessionSummary?.[slot.day]?.finishedAt;
  if (typeof finishedAt === 'string' && Number.isFinite(Date.parse(finishedAt))) return true;
  try {
    // A moved session is stored on the target weekday. Substitute the planned
    // blueprint for completion semantics without mutating the program.
    const completionProgram = slot.day === blueprint?.day
      ? program
      : { ...program, days: { ...(program?.days || {}), [slot.day]: blueprint } };
    return evaluateSessionCompletion(state, completionProgram, slot.weekKey, slot.day).finished === true;
  } catch {
    return false;
  }
}

/**
 * TI4 needs an explicit finish: a finished status or a saved finish snapshot.
 * It must never inherit the legacy inferred finish used by TI3's reporting.
 * An explicit in-progress status always wins over a stale summary.
 * @param {any} state
 * @param {any} slot
 */
function explicitlyFinishedForSlot(state, slot) {
  const week = state?.weeks?.[slot.weekKey];
  const status = week?.sessionStatus?.[slot.day];
  if (status === 'in_progress') return false;
  if (status === 'finished') return true;
  const finishedAt = week?.sessionSummary?.[slot.day]?.finishedAt;
  return typeof finishedAt === 'string' && Number.isFinite(Date.parse(finishedAt));
}

/** @param {any} summary @param {number} actualSets */
function validFinishSnapshot(summary, actualSets) {
  if (!summary || typeof summary !== 'object') return null;
  const planned = Number(summary.plannedSets);
  const completed = Number(summary.completedSets);
  if (!Number.isInteger(planned) || planned < 1) return null;
  if (!Number.isInteger(completed) || completed < 0) return null;
  // New summaries distinguish planned completion from ALL actual working sets
  // (unplanned extras). Legacy snapshots only stored completedSets = actual, so
  // fall back to it when actualCompletedSets is absent.
  const actualCompleted = summary.actualCompletedSets != null
    ? Number(summary.actualCompletedSets)
    : completed;
  if (!Number.isInteger(actualCompleted) || actualCompleted !== actualSets) return null;
  const finishedAt = summary.finishedAt;
  if (typeof finishedAt !== 'string' || !Number.isFinite(Date.parse(finishedAt))) return null;
  return { planned, completed: Math.min(completed, planned) };
}

/** @param {any[]} slots */
function chooseBestSlot(slots) {
  return slots.slice().sort((a, b) => {
    const sets = (Number(b?.stats?.workingSets) || 0) - (Number(a?.stats?.workingSets) || 0);
    if (sets) return sets;
    return (Number(b?.stats?.volumeKg) || 0) - (Number(a?.stats?.volumeKg) || 0);
  })[0] || null;
}

/**
 * @param {any} state
 * @param {{ todayISO?: string, weeks?: number, program?: any, checks?: Array<any> }} [options]
 */
export function buildBlockReview(state, { todayISO, weeks = BLOCK_WEEKS, program = null, checks } = {}) {
  const today = localDayKey(todayISO || new Date());
  if (!today) throw new Error('buildBlockReview: could not resolve today');
  const calendarWeekStartDay = state?.settings?.weekStartDay === 'sun' ? 'sun' : 'mon';
  const calendarWeekStart = weekStartOf(today, calendarWeekStartDay);
  if (!calendarWeekStart) throw new Error('buildBlockReview: could not resolve the calendar week');
  const span = Math.max(1, Math.trunc(weeks));
  const blockDays = span * 7;
  const startISO = /** @type {string} */ (addDaysISO(calendarWeekStart, -blockDays));
  const endISO = /** @type {string} */ (addDaysISO(calendarWeekStart, -1));
  const midISO = /** @type {string} */ (addDaysISO(startISO, Math.floor(blockDays / 2)));
  const previousStartISO = /** @type {string} */ (addDaysISO(startISO, -blockDays));
  const previousEndISO = /** @type {string} */ (addDaysISO(startISO, -1));
  const index = indexSlotsByDate(state);

  // ---- recorded work, independent of the current plan ---------------------
  const recordedById = new Map();
  let previousVolumeKg = 0;
  for (const [dateISO, slots] of index.allByDate) {
    if (dateISO < startISO || dateISO > endISO) {
      if (dateISO >= previousStartISO && dateISO <= previousEndISO) {
        for (const slot of slots) previousVolumeKg += Number(slot?.stats?.volumeKg) || 0;
      }
      continue;
    }
    for (const slot of slots) {
      if (!(Number(slot?.stats?.workingSets) > 0)) continue;
      const id = activityIdFor(slot);
      if (!recordedById.has(id)) recordedById.set(id, slot);
    }
  }
  const recordedSlots = [...recordedById.values()];
  const recordedSessions = recordedSlots.length;
  const workingSets = recordedSlots.reduce((sum, slot) => sum + (Number(slot?.stats?.workingSets) || 0), 0);
  const volumeKg = recordedSlots.reduce((sum, slot) => sum + (Number(slot?.stats?.volumeKg) || 0), 0);
  const recordedWeeks = new Set(recordedSlots.map((slot) => weekStartOf(slot.dateISO, calendarWeekStartDay)).filter(Boolean));
  const volumeDeltaPct = deltaPct(volumeKg, previousVolumeKg);

  // ---- current-schedule projection ---------------------------------------
  const activation = activationFor(state);
  const activationId = state?.activeActivationId || activation?.id || null;
  const programId = state?.activeProgramId || program?.id || null;
  const totalWeeks = totalWeeksOf(program);
  const startWeek = Math.max(1, Number.parseInt(String(activation?.startWeek), 10) || 1);
  const activationStartDate = localDayKey(activation?.startDate) || localDayKey(activation?.startedAt);
  // The activation's own start is the schedule anchor. The current week counter
  // is deliberately not used here: a stale auto-advance or a paused run must
  // not invent past program slots. Without this anchor the schedule is
  // unavailable, while recorded work remains visible.
  const activationAnchor = activationStartDate ? startOfProgramWeek(activationStartDate) : null;
  const programHasStrength = !!program && DAY_KEYS.some((day) => plannedLiftsFor(program, day).length > 0);

  /** @type {{ status:'complete'|'incomplete'|'unavailable'|'none', rows:any[], planned:number, logged:number, finished:number, loggedNotFinished:number, missed:number, reason:string }} */
  const schedule = {
    status: 'unavailable', rows: [], planned: 0, logged: 0, finished: 0,
    loggedNotFinished: 0, missed: 0, reason: PLAN_SCHEDULE_UNAVAILABLE,
  };

  let planName = program?.name || null;
  let activationLabel = activationId ? 'Current activation' : '';
  /** @type {any[]} */
  let opportunities = [];
  let scheduleConflict = false;

  if (program && activationId && programId && activationAnchor && activationStartDate) {
    // Validate stored week anchors once. A conflicting/overlapping identity is
    // not repaired; the aggregate is withheld and known dates stay visible.
    const anchorConflicts = new Set();
    const startOwner = new Map();
    for (const [key, week] of Object.entries(state?.weeks || {})) {
      if (!/^\d+$/.test(key) || !week || typeof week !== 'object') continue;
      const weekNumber = Number.parseInt(key, 10);
      if (weekNumber < startWeek || weekNumber > totalWeeks) continue;
      const hasStrength = Object.values(week.lifts || {}).some((sets) =>
        Array.isArray(sets) && sets.some((set) => isValidWorkingSet(set)));
      if (hasStrength && (!week.activationId || !week.programId)) {
        anchorConflicts.add(weekNumber);
      }
      if (week.activationId && week.activationId !== activationId) {
        if (hasStrength) anchorConflicts.add(weekNumber);
        continue;
      }
      if (week.programId && week.programId !== programId) {
        if (hasStrength) anchorConflicts.add(weekNumber);
        continue;
      }
      const starts = new Set(
        Object.values(week.dates || {}).map((value) => localDayKey(value)).filter(Boolean).map((date) => startOfProgramWeek(date)),
      );
      if (starts.size > 1) {
        if (hasStrength) anchorConflicts.add(weekNumber);
        continue;
      }
      const [start] = [...starts];
      if (start) {
        if (startOwner.has(start) && startOwner.get(start) !== weekNumber) {
          anchorConflicts.add(weekNumber);
          anchorConflicts.add(startOwner.get(start));
        } else {
          startOwner.set(start, weekNumber);
        }
      }
    }

    if (!programHasStrength) {
      schedule.status = 'none';
      schedule.reason = NO_STRENGTH_SCHEDULED;
    } else {
      for (let cursor = startISO; cursor <= endISO; cursor = /** @type {string} */ (addDaysISO(cursor, 1))) {
        const dateISO = cursor;
        if (activationStartDate && dateISO < activationStartDate) continue;
        const programWeekStart = startOfProgramWeek(dateISO);
        const diff = programWeekStart ? daysBetween(activationAnchor, programWeekStart) : null;
        if (diff == null || diff % 7 !== 0) {
          scheduleConflict = true;
          continue;
        }
        const weekNumber = startWeek + diff / 7;
        if (weekNumber < startWeek) continue;
        if (weekNumber > totalWeeks) {
          scheduleConflict = true;
          continue;
        }
        const storedWeek = state?.weeks?.[String(weekNumber)];
        let conflict = anchorConflicts.has(weekNumber);
        if (storedWeek) {
          const starts = new Set(
            Object.values(storedWeek.dates || {}).map((value) => localDayKey(value)).filter(Boolean).map((date) => startOfProgramWeek(date)),
          );
          if (starts.size === 1 && !starts.has(programWeekStart)) conflict = true;
          if (starts.size > 1) conflict = true;
          if (storedWeek.activationId && storedWeek.activationId !== activationId) conflict = true;
          if (storedWeek.programId && storedWeek.programId !== programId) conflict = true;
        }
        if (startOwner.has(programWeekStart) && startOwner.get(programWeekStart) !== weekNumber) {
          conflict = true;
        }
        // Validate moves for this program week; an invalid target makes the
        // date's identity untrustworthy.
        const moves = weekMoves(state, programWeekStart);
        for (const [movedDay, target] of Object.entries(moves)) {
          const targetDate = localDayKey(target);
          if (!targetDate || startOfProgramWeek(targetDate) !== programWeekStart) conflict = true;
          if (hasPlan(program, movedDay) && !SCHEDULE_DAYS.includes(movedDay)) conflict = true;
        }
        const resolved = scheduledPlanForDate(state, program, dateISO, programWeekStart);
        if (resolved.ambiguous) conflict = true;
        if (!resolved.plan) continue;
        opportunities.push({
          dateISO,
          weekNumber,
          weekStartISO: programWeekStart,
          day: resolved.plan.day,
          blueprint: resolved.plan.blueprint,
          lifts: resolved.plan.lifts,
          conflict,
        });
      }

      const trusted = opportunities.filter((entry) => !entry.conflict);
      if (!trusted.length) {
        schedule.status = 'unavailable';
        schedule.reason = PLAN_SCHEDULE_UNAVAILABLE;
      } else if (scheduleConflict || opportunities.some((entry) => entry.conflict)) {
        schedule.status = 'incomplete';
        schedule.reason = 'Schedule incomplete for this block';
      } else {
        schedule.status = 'complete';
        schedule.reason = '';
      }
    }
  } else if (program && !programHasStrength) {
    schedule.status = 'none';
    schedule.reason = NO_STRENGTH_SCHEDULED;
  }

  // ---- join planned opportunities to recorded strength -------------------
  // One scoped collection per render pass: index every strength slot by its
  // stored week so cross-window matching does not rescan the archive per row.
  const slotsByWeek = new Map();
  const duplicateByWeek = new Map();
  for (const slots of index.allByDate.values()) {
    for (const slot of slots) {
      if (!(Number(slot?.stats?.workingSets) > 0)) continue;
      const key = String(slot.weekKey);
      if (!slotsByWeek.has(key)) slotsByWeek.set(key, []);
      slotsByWeek.get(key).push(slot);
    }
  }
  for (const slot of index.duplicates || []) {
    if (!(Number(slot?.stats?.workingSets) > 0)) continue;
    const key = String(slot.weekKey);
    if (!duplicateByWeek.has(key)) duplicateByWeek.set(key, []);
    duplicateByWeek.get(key).push(slot);
  }
  const rows = [];
  const matchedActivityIds = new Set();
  let setDone = 0;
  let setPlanned = 0;
  let setWorkouts = 0;
  let setIncomplete = 0;

  for (const opportunity of opportunities) {
    const weekKey = String(opportunity.weekNumber);
    const week = state?.weeks?.[weekKey];
    const row = {
      dateISO: opportunity.dateISO,
      weekNumber: opportunity.weekNumber,
      day: opportunity.day,
      dayTitle: opportunity.blueprint?.title || '',
      status: 'missed',
      label: 'No strength logged',
      activityId: null,
      loggedDate: null,
      explicitFinished: false,
      conflict: !!opportunity.conflict,
      _slot: null,
      _opportunity: opportunity,
    };
    if (row.conflict) {
      row.status = 'unavailable';
      row.label = 'Schedule unavailable';
      rows.push(row);
      continue;
    }
    const identityMatches = (slot) => {
      const slotWeek = state?.weeks?.[slot.weekKey];
      return !!slotWeek
        && slotWeek.activationId === activationId
        && slotWeek.programId === programId;
    };
    const movedTarget = weekMoves(state, opportunity.weekStartISO)[opportunity.day];
    const movedDay = movedTarget ? weekdayOf(localDayKey(movedTarget)) : null;
    const allowedDays = new Set([opportunity.day, movedDay].filter(Boolean));
    const hasPlannedStrength = (slot) => {
      try {
        // A moved planned day is stored on its target weekday; evaluate the
        // planned blueprint at that stored slot without mutating the program.
        const completionProgram = slot.day === opportunity.day
          ? program
          : { ...program, days: { ...(program?.days || {}), [slot.day]: opportunity.blueprint } };
        const completion = evaluateSessionCompletion(state, completionProgram, slot.weekKey, slot.day);
        return (completion.planned?.completedSets || 0) > 0;
      } catch {
        return false;
      }
    };
    const sameDateSlots = (index.allByDate.get(opportunity.dateISO) || [])
      .filter((slot) => identityMatches(slot)
        && slot.weekKey === weekKey
        && Number(slot?.stats?.workingSets) > 0
        && allowedDays.has(slot.day)
        && hasPlannedStrength(slot));
    // Slots whose only work is unplanned/added exercises are real history but
    // must not satisfy, conflict with, or stand in for a planned opportunity.
    const weekSlots = (slotsByWeek.get(weekKey) || []).filter(hasPlannedStrength);
    const sameSlotOtherDates = weekSlots.filter((slot) =>
      identityMatches(slot)
      && slot.dateISO !== opportunity.dateISO
      && allowedDays.has(slot.day)
      && hasPlannedStrength(slot));
    const otherDates = [...new Set(sameSlotOtherDates.map((slot) => slot.dateISO))];

    let chosen = null;
    if (sameDateSlots.length > 1) {
      chosen = chooseBestSlot(sameDateSlots);
    } else if (sameDateSlots.length === 1) {
      chosen = sameDateSlots[0];
    } else if (otherDates.length === 1) {
      chosen = chooseBestSlot(sameSlotOtherDates);
    } else if (otherDates.length > 1) {
      row.status = 'unavailable';
      row.label = 'Schedule unavailable';
      row.conflict = true;
      rows.push(row);
      continue;
    }

    if (chosen) {
      matchedActivityIds.add(activityIdFor(chosen));
      row._slot = chosen;
      row.activityId = activityIdFor(chosen);
      row.loggedDate = chosen.dateISO !== opportunity.dateISO ? chosen.dateISO : null;
      row.finished = finishedForSlot(state, program, chosen, opportunity.blueprint);
      row.explicitFinished = explicitlyFinishedForSlot(state, chosen);
      row.status = row.finished ? 'finished' : 'logged';
      row.label = row.finished ? 'Finished' : 'Logged only';
      if (row.finished) {
        const summary = week?.sessionSummary?.[chosen.day];
        const snapshot = validFinishSnapshot(summary, Number(chosen?.stats?.workingSets) || 0);
        if (snapshot) {
          setDone += snapshot.completed;
          setPlanned += snapshot.planned;
          setWorkouts += 1;
        } else {
          setIncomplete += 1;
        }
      }
      rows.push(row);
      continue;
    }

    // A discarded duplicate means the same workout already owns another slot;
    // leave this row unknown rather than calling it missed or counting it twice.
    const duplicate = (duplicateByWeek.get(weekKey) || []).find((slot) =>
      identityMatches(slot) && allowedDays.has(slot.day) && hasPlannedStrength(slot));
    if (duplicate) {
      row.status = 'unavailable';
      row.label = 'Schedule unavailable';
      row.activityId = activityIdFor(duplicate);
      row.loggedDate = duplicate.dateISO;
      row.conflict = true;
      rows.push(row);
      continue;
    }

    // A matching slot outside the block is a cross-window unknown, not a miss.
    const outside = weekSlots.filter((slot) =>
      identityMatches(slot) && allowedDays.has(slot.day));
    if (outside.length) {
      const chosenOutside = chooseBestSlot(outside);
      row.status = 'unavailable';
      row.label = 'Schedule unavailable';
      row.activityId = activityIdFor(chosenOutside);
      row.loggedDate = chosenOutside.dateISO;
      row.conflict = true;
      rows.push(row);
      continue;
    }
    rows.push(row);
  }

  if (schedule.status === 'complete' && rows.some((row) => row.conflict)) {
    schedule.status = 'incomplete';
    schedule.reason = 'Schedule incomplete for this block';
  }
  schedule.rows = rows.map(({ _slot, _opportunity, ...row }) => row);
  if (schedule.status === 'complete') {
    schedule.planned = rows.length;
    schedule.logged = rows.filter((row) => row.status === 'finished' || row.status === 'logged').length;
    schedule.finished = rows.filter((row) => row.status === 'finished').length;
    schedule.loggedNotFinished = schedule.logged - schedule.finished;
    schedule.missed = schedule.planned - schedule.logged;
  } else if (schedule.status === 'incomplete') {
    schedule.planned = rows.filter((row) => !row.conflict).length;
    schedule.logged = rows.filter((row) => !row.conflict && (row.status === 'finished' || row.status === 'logged')).length;
    schedule.finished = rows.filter((row) => !row.conflict && row.status === 'finished').length;
    schedule.loggedNotFinished = schedule.logged - schedule.finished;
    schedule.missed = schedule.planned - schedule.logged;
  }

  // ---- comparable lifts ---------------------------------------------------
  const comparable = buildComparableLifts(rows, state, program, activationId, programId, startISO, midISO, endISO);
  const comparisonRows = comparable.comparisons;
  const liftCohorts = comparable.cohorts;
  const outsidePlanSessions = recordedSessions - matchedActivityIds.size;

  // ---- observation precedence --------------------------------------------
  let observation = 'Keep logging the same lifts to make a comparison.';
  let observationKind = 'none';
  if (schedule.status === 'unavailable' || schedule.status === 'incomplete') {
    observation = PLAN_SCHEDULE_UNAVAILABLE;
    observationKind = 'schedule_unavailable';
  } else if (schedule.status === 'none') {
    observation = NO_STRENGTH_SCHEDULED;
    observationKind = 'schedule_none';
  } else if (schedule.planned >= 4 && schedule.logged / schedule.planned < 0.75) {
    observation = 'Review the schedule before judging the plan.';
    observationKind = 'schedule';
  } else {
    const directions = comparisonRows.map((row) => row.direction);
    if (directions.includes('higher') && directions.includes('lower')) {
      observation = 'Your lifts moved in different directions. Review the comparisons.';
      observationKind = 'mixed';
    } else if (directions.includes('lower')) {
      observation = 'Review the lifts with lower estimates.';
      observationKind = 'lower';
    } else if (directions.includes('higher')) {
      observation = 'Some lifts had higher estimates in this block.';
      observationKind = 'higher';
    } else if (directions.includes('similar')) {
      observation = 'The lifts you can compare had similar estimates.';
      observationKind = 'similar';
    }
  }

  // ---- upcoming target week (TI4 owns the decision) ----------------------
  const currentProgramWeek = Number.parseInt(state?.currentWeek, 10) || 0;
  const candidateWeek = currentProgramWeek > 0 ? currentProgramWeek + 1 : null;
  const nextWeek = candidateWeek && (!totalWeeks || candidateWeek <= totalWeeks) ? candidateWeek : null;
  const nextModifier = nextWeek ? program?.weeklyVolModifiers?.[String(nextWeek)] : null;
  const nextWeekIsDeload = !!nextWeek && resolveProgramPhase(program, nextWeek, state).isDeload;

  return {
    weeks: span,
    startISO,
    endISO,
    midISO,
    previousStartISO,
    previousEndISO,
    label: formatRange(startISO, endISO),
    planName,
    activationLabel,
    hasData: recordedSessions > 0 || schedule.status === 'complete' || schedule.planned > 0,
    schedule,
    setTargets: {
      done: setDone,
      planned: setPlanned,
      workouts: setWorkouts,
      incomplete: setIncomplete,
      available: setWorkouts > 0,
    },
    recorded: {
      sessions: recordedSessions,
      workingSets,
      volumeKg: Math.round(volumeKg),
      outsidePlanSessions,
    },
    comparisons: comparisonRows,
    liftCohorts,
    notEnoughComparable: comparisonRows.length === 0,
    observation,
    observationKind,
    // Recorded-work context retained for the analytics and tests.
    sessions: recordedSessions,
    workingSets,
    volumeKg: Math.round(volumeKg),
    previousVolumeKg: Math.round(previousVolumeKg),
    volumeDeltaPct,
    weeksWithData: recordedWeeks.size,
    nextWeek,
    nextWeekIsDeload,
  };
}

/**
 * Build the matched-finish comparison rows. Every occurrence is one activity;
 * aliases that collide inside an activity are excluded, and same-day duplicates
 * must have an unambiguous timestamp before one is chosen.
 * @param {any[]} rows
 * @param {any} state
 * @param {any} program
 * @param {string} activationId
 * @param {string} programId
 * @param {string} startISO
 * @param {string} midISO
 * @param {string} endISO
 */
function buildComparableLifts(rows, state, program, activationId, programId, startISO, midISO, endISO) {
  /** @type {Map<string, any[]>} */
  const cohorts = new Map();
  /** @type {Map<string, Set<string>>} */
  const partialDates = new Map();
  /** @type {any[]} */
  const cohortEvidence = [];
  for (const row of rows) {
    if (!row?._slot || row.status !== 'finished' || row.conflict) continue;
    const opportunity = row._opportunity;
    const slot = row._slot;
    const modifier = program?.weeklyVolModifiers?.[String(opportunity.weekNumber)];
    if (isKnownDeload(modifier) || String(state?.deloadApplied) === String(opportunity.weekNumber)) {
      continue; // known/applied deloads are not comparison evidence
    }
    const lifts = slot?.lifts || {};
    const aliasCounts = new Map();
    for (const [name, sets] of Object.entries(lifts)) {
      if (!Array.isArray(sets) || !sets.some((set) => isValidWorkingSet(set))) continue;
      const id = canonicalExerciseId(name);
      if (id) aliasCounts.set(id, (aliasCounts.get(id) || 0) + 1);
    }
    for (const [name, sets] of Object.entries(lifts)) {
      if (!Array.isArray(sets)) continue;
      const id = canonicalExerciseId(name);
      if (!id) continue;
      const dayKey = opportunity.day;
      const markPartial = () => {
        const key = `${id}|${dayKey}|partial`;
        if (!partialDates.has(key)) partialDates.set(key, new Set());
        partialDates.get(key).add(slot.dateISO);
      };
      if (aliasCounts.get(id) > 1) { markPartial(); continue; }
      const exercise = resolveExercise(id);
      if (!exercise || !Array.isArray(exercise.equipment) || !exercise.equipment.includes('barbell')) continue;
      const day = opportunity.day;
      const plannedNames = plannedLiftsFor(program, day);
      const plannedName = plannedNames.find((planned) => canonicalExerciseId(planned) === id) || '';
      const planned = !!plannedName;
      const eligible = [];
      const working = sets.filter((set) => set && !set.role && !isWarmupSet(set));
      const workingCount = working.length;
      for (const originalSet of working) {
        const set = canonicalRecordView(originalSet);
        if (!isValidWorkingSet(originalSet) || set?.role) continue;
        if (resolvedLoadMode(set, name) !== 'weighted') continue;
        const tr = strictInteger(set?.tr);
        const reps = strictInteger(set?.r);
        const weight = strictNumber(set?.w);
        if (tr == null || tr < 1 || reps == null || reps < 1 || reps > 12 || weight == null || !(weight > 0)) continue;
        const estimate = estimatedE1rmForSet(name, originalSet);
        if (!(estimate > 0)) continue;
        eligible.push({ tr, basis: normalizeBasis(set.basis), estimate, reps, weight, set: originalSet });
      }
      if (!eligible.length) { markPartial(); continue; }
      const cohortKeys = new Set(eligible.map((entry) => `${entry.tr}|${entry.basis}`));
      if (cohortKeys.size !== 1) { markPartial(); continue; }
      eligible.sort((a, b) => b.estimate - a.estimate);
      const best = eligible[0];
      const graded = eligible.map((entry) => progressionEffortReading(entry.set));
      const rated = graded.filter((entry) => entry.rated).length;
      const hard = graded.filter((entry) => entry.rated && entry.rir != null && entry.rir <= 1).length;
      const dayIndex = DAY_KEYS.indexOf(day);
      const liftIndex = plannedNames.findIndex((plannedLift) => canonicalExerciseId(plannedLift) === id);
      const cohortKey = `${id}|${day}|${best.tr}|${best.basis}`;
      const target = liftTarget(program?.days?.[day]?.desc, plannedName || name, modifier, {
        program, week: String(opportunity.weekNumber), dayKey: day,
      });
      const plannedSets = Number(target?.sets);
      const prescribedReps = repCeiling(target?.reps);
      const prescriptionMatches = planned
        && Number.isInteger(plannedSets) && plannedSets > 0
        && prescribedReps != null && best.tr === prescribedReps;
      const activityId = activityIdFor(slot);
      const occurrence = {
        cohortKey,
        exerciseId: id,
        exercise: exercise.name,
        day,
        dayIndex,
        liftIndex: liftIndex < 0 ? 999 : liftIndex,
        date: slot.dateISO,
        weekNumber: opportunity.weekNumber,
        estimate: best.estimate,
        weight: best.weight,
        reps: best.reps,
        activityId,
        attributable: !!activityId,
        explicit: row.explicitFinished === true,
        planned,
        tr: best.tr,
        basis: best.basis,
        plannedSets: Number.isFinite(plannedSets) ? plannedSets : null,
        prescribedReps,
        prescriptionMatches,
        workingSets: workingCount,
        partial: !activityId || row.explicitFinished !== true || !planned
          || eligible.length !== workingCount || workingCount !== plannedSets || !prescriptionMatches,
        ratings: { eligible: eligible.length, rated, hard },
        slot,
      };
      if (!cohorts.has(cohortKey)) cohorts.set(cohortKey, []);
      cohorts.get(cohortKey).push(occurrence);
      if (occurrence.partial) {
        if (!partialDates.has(cohortKey)) partialDates.set(cohortKey, new Set());
        partialDates.get(cohortKey).add(slot.dateISO);
      }
    }
  }

  const byExercise = new Map();
  for (const [cohortKey, occurrences] of cohorts) {
    // One occurrence per local date. Same-day order must be unambiguous.
    const byDate = new Map();
    for (const occurrence of occurrences) {
      if (!byDate.has(occurrence.date)) byDate.set(occurrence.date, []);
      byDate.get(occurrence.date).push(occurrence);
    }
    const dates = [];
    for (const [date, dateOccurrences] of byDate) {
      if (date < startISO || date > endISO) continue;
      if (dateOccurrences.length === 1) {
        dates.push(dateOccurrences[0]);
        continue;
      }
      const timestamps = dateOccurrences.map((occurrence) => slotTimestamp(state, occurrence.slot));
      const markAmbiguous = () => {
        if (!partialDates.has(cohortKey)) partialDates.set(cohortKey, new Set());
        partialDates.get(cohortKey).add(date);
      };
      if (timestamps.some((value) => value == null)) { markAmbiguous(); continue; }
      const newest = Math.max(...timestamps);
      const top = dateOccurrences.filter((_, index) => timestamps[index] === newest);
      if (top.length === 1) dates.push(top[0]);
      else markAmbiguous();
    }
    if (dates.length) {
      const combinedPartial = new Set([
        ...(partialDates.get(cohortKey) || []),
        ...(partialDates.get(`${dates[0].exerciseId}|${dates[0].day}|partial`) || []),
      ]);
      cohortEvidence.push({
        cohortKey,
        exerciseId: dates[0].exerciseId,
        exercise: dates[0].exercise,
        day: dates[0].day,
        dayIndex: dates[0].dayIndex,
        liftIndex: dates[0].liftIndex,
        tr: dates[0].tr,
        basis: dates[0].basis,
        dates: dates.slice().sort((a, b) => a.date.localeCompare(b.date)).map(publicEvidence),
        partialDates: [...combinedPartial].sort(),
      });
    }
    const earlier = dates.filter((entry) => entry.date < midISO);
    const later = dates.filter((entry) => entry.date >= midISO);
    if (earlier.length < COMPARABLE_MIN_DATES || later.length < COMPARABLE_MIN_DATES) continue;
    const change = classifyEstimateChange(
      earlier.map((entry) => entry.estimate),
      later.map((entry) => entry.estimate),
    );
    if (!change) continue;
    const total = earlier.length + later.length;
    const minCount = Math.min(earlier.length, later.length);
    const candidate = {
      cohortKey,
      exerciseId: earlier[0].exerciseId,
      exercise: earlier[0].exercise,
      day: earlier[0].day,
      dayIndex: earlier[0].dayIndex,
      liftIndex: earlier[0].liftIndex,
      tr: earlier[0].tr,
      basis: earlier[0].basis,
      minCount,
      total,
      earlier: {
        startISO,
        endISO: /** @type {string} */ (addDaysISO(midISO, -1)),
        dates: earlier.slice().sort((a, b) => a.date.localeCompare(b.date)),
        median: change.earlierMedian,
      },
      later: {
        startISO: midISO,
        endISO,
        dates: later.slice().sort((a, b) => a.date.localeCompare(b.date)),
        median: change.laterMedian,
      },
      delta: change.delta,
      threshold: change.threshold,
      direction: change.direction,
      partialDates: [...new Set([
        ...(partialDates.get(cohortKey) || []),
        ...(partialDates.get(`${earlier[0].exerciseId}|${earlier[0].day}|partial`) || []),
      ])].sort(),
    };
    const existing = byExercise.get(candidate.exerciseId);
    if (!existing || candidate.minCount > existing.minCount
      || (candidate.minCount === existing.minCount && candidate.total > existing.total)
      || (candidate.minCount === existing.minCount && candidate.total === existing.total
        && (candidate.dayIndex < existing.dayIndex
          || (candidate.dayIndex === existing.dayIndex && candidate.tr < existing.tr)))) {
      byExercise.set(candidate.exerciseId, candidate);
    }
  }

  const comparisons = [...byExercise.values()]
    .sort((a, b) => a.dayIndex - b.dayIndex || a.liftIndex - b.liftIndex || a.exerciseId.localeCompare(b.exerciseId))
    .map((row) => ({
      exerciseId: row.exerciseId,
      exercise: row.exercise,
      day: row.day,
      earlier: {
        startISO: row.earlier.startISO,
        endISO: row.earlier.endISO,
        median: row.earlier.median,
        dates: row.earlier.dates.map(publicEvidence),
      },
      later: {
        startISO: row.later.startISO,
        endISO: row.later.endISO,
        median: row.later.median,
        dates: row.later.dates.map(publicEvidence),
      },
      delta: row.delta,
      threshold: row.threshold,
      direction: row.direction,
    }));
  return { comparisons, cohorts: cohortEvidence };
}

/** @param {any} occurrence */
function publicEvidence(occurrence) {
  return {
    date: occurrence.date,
    estimate: occurrence.estimate,
    weight: occurrence.weight,
    reps: occurrence.reps,
    activityId: occurrence.activityId,
    explicit: occurrence.explicit,
    weekNumber: occurrence.weekNumber,
    planned: occurrence.planned,
    prescribedReps: occurrence.prescribedReps,
    prescriptionMatches: occurrence.prescriptionMatches,
    plannedSets: occurrence.plannedSets,
    workingSets: occurrence.workingSets,
    partial: occurrence.partial,
    ratings: occurrence.ratings,
  };
}

/**
 * Assertion-friendly copy constants. The presenter uses the same strings.
 */
export const BLOCK_REVIEW_COPY = Object.freeze({
  PLAN_SCHEDULE_UNAVAILABLE,
  NO_STRENGTH_SCHEDULED,
  NOT_ENOUGH_COMPARABLE,
});
