// @ts-check
// =============================================================================
// BODYWEIGHT + STRENGTH CONTEXT (TI5)
//
// A dated strength comparison beside the same 21-day bodyweight trend. This is
// deliberately a read-only evidence join, not a new analytics engine:
//   • bodyweight fit and window come from js/metrics/bodyweight.js
//   • dated performances come from js/workout/exercise-history.js
//   • per-set e1RM and the similar/higher/lower reducer come from js/strength/e1rm.js
//
// It never writes, changes a goal or claims that one trend caused the other.
// =============================================================================
import { addDaysISO, daysBetween, localDayKey, parseISOTimestamp } from '../dates.js';
import { indexStrengthActivitySources } from '../activities/model.js';
import { canonicalExerciseId, resolveExercise } from '../exercises/catalog.js';
import { normalizeWeighIns } from '../metrics/bodyweight.js';
import { classifyEstimateChange, comparableWeightedSet } from '../strength/e1rm.js';
import { exercisePerformanceHistory } from '../workout/exercise-history.js';

/** Explicit finish: a finished status or a complete saved finish snapshot. */
function explicitlyFinished(week, day, today) {
  const status = week?.sessionStatus?.[day];
  if (status === 'in_progress') return false;
  if (status === 'finished') return true;
  const summary = week?.sessionSummary?.[day];
  if (!summary || typeof summary !== 'object' || Array.isArray(summary)) return false;
  const timestamp = parseISOTimestamp(summary.finishedAt);
  if (timestamp == null || localDayKey(new Date(timestamp)) > today) return false;
  return positiveSetCount(summary.plannedSets) && positiveSetCount(summary.completedSets);
}

function positiveSetCount(value) {
  const count = typeof value === 'string' && /^\d+(?:\.0+)?$/.test(value.trim()) ? Number(value) : value;
  return typeof count === 'number' && Number.isSafeInteger(count) && count > 0;
}

/** @param {any} program @param {string} day @param {string} id */
function plannedNameFor(program, day, id) {
  const lifts = program?.days?.[day]?.lifts;
  if (!Array.isArray(lifts)) return '';
  for (const lift of lifts) {
    const name = typeof lift === 'string' ? lift : lift?.name;
    if (typeof name === 'string' && canonicalExerciseId(name) === id) return name;
  }
  return '';
}

/** @param {any} log */
function validWeighIns(log) {
  return normalizeWeighIns(log);
}

/**
 * @param {any} state
 * @param {{ now?: number, rate?: any, program?: any }} [options]
 */
export function buildBodyweightStrengthContext(state, { rate = null, program = null } = {}) {
  const empty = { enough: false, rate, start: null, end: null, mid: null, rows: [], small: false };
  if (!rate?.enough || !rate.from || !rate.to) return empty;
  const weighIns = validWeighIns(state?.bodyWeightLog)
    .filter((entry) => entry.date <= rate.to);
  if (!weighIns.length) return empty;
  const start = rate.from > weighIns[0].date ? rate.from : weighIns[0].date;
  const end = rate.to < weighIns[weighIns.length - 1].date ? rate.to : weighIns[weighIns.length - 1].date;
  if (!start || !end || start > end) return empty;
  const mid = addDaysISO(start, Math.floor(daysBetween(start, end) / 2));
  if (!mid) return empty;

  const names = new Map();
  for (const week of Object.values(state?.weeks || {})) {
    const weekDates = Object.values(week?.dates || {}).map((value) => localDayKey(value)).filter(Boolean);
    if (!weekDates.some((date) => date >= start && date <= end)) continue;
    for (const dayLifts of Object.values(week?.lifts || {})) {
      if (!dayLifts || typeof dayLifts !== 'object' || Array.isArray(dayLifts)) continue;
      for (const name of Object.keys(dayLifts)) {
        const id = canonicalExerciseId(name);
        if (!id || names.has(id)) continue;
        const exercise = resolveExercise(id);
        if (!exercise || !Array.isArray(exercise.equipment) || !exercise.equipment.includes('barbell')) continue;
        names.set(id, exercise.name || name);
      }
    }
  }
  for (const day of Object.values(program?.days || {})) {
    for (const lift of day?.lifts || []) {
      const name = typeof lift === 'string' ? lift : lift?.name;
      if (typeof name !== 'string') continue;
      const id = canonicalExerciseId(name);
      if (!id || names.has(id)) continue;
      const exercise = resolveExercise(id);
      if (!exercise || !Array.isArray(exercise.equipment) || !exercise.equipment.includes('barbell')) continue;
      names.set(id, exercise.name || name);
    }
  }

  /** @type {Map<string, any>} */
  const cohorts = new Map();
  for (const [id, displayName] of names) {
    const occurrencesByDate = new Map();
    const performances = exercisePerformanceHistory(state, displayName, {
      scope: 'all', afterDate: start, beforeDate: end,
    });
    for (const row of performances) {
      if (!row?.date || row.date < start || row.date > end) continue;
      if (Array.isArray(row.storedExerciseNames) && row.storedExerciseNames.length !== 1) continue;
      const week = state?.weeks?.[row.weekKey];
      if (!week || !explicitlyFinished(week, row.day, rate.to)) continue;
      const oneOff = !!week.sessionId && (week.sessionKind === 'empty' || week.sessionKind === 'copy');
      let scopeKey = '';
      let slotOrder = '';
      if (oneOff) {
        const routineId = week.sourceRoutineId;
        if (typeof routineId !== 'string' || !routineId.trim()) continue;
        scopeKey = `one:${routineId}`;
        slotOrder = `1:${routineId}`;
      } else {
        const activeActivationId = state?.activeActivationId || null;
        const activeProgramId = state?.activeProgramId || null;
        if (week.sessionId || !activeActivationId || !activeProgramId) continue;
        if (!row.activationId || row.activationId !== activeActivationId) continue;
        if (!row.programId || row.programId !== activeProgramId) continue;
        if (!plannedNameFor(program, row.day, id)) continue;
        scopeKey = `prog:${row.programId}:${row.day}`;
        slotOrder = `0:${row.day}`;
      }
      const profile = week.equipmentProfileId ?? null;
      if (profile !== null && (typeof profile !== 'string' || !profile.trim())) continue;

      const eligible = (Array.isArray(row.workingSets) ? row.workingSets : [])
        .map((set) => comparableWeightedSet(displayName, set, { requireTr: !oneOff }))
        .filter(Boolean);
      if (!eligible.length) continue;
      const trValues = eligible.map((entry) => entry.tr);
      const repValues = eligible.map((entry) => entry.reps);
      const bases = new Set(eligible.map((entry) => entry.basis));
      const conventions = new Set(eligible.map((entry) => entry.cohort ?? 'legacy'));
      if (bases.size !== 1 || conventions.size !== 1) continue;
      let prescription = 'stamped';
      let repCeiling = null;
      if (oneOff) {
        if (trValues.every((value) => value != null)) {
          if (new Set(trValues).size !== 1) continue;
          repCeiling = trValues[0];
        } else if (trValues.every((value) => value == null)) {
          if (new Set(repValues).size !== 1) continue;
          prescription = 'actual';
          repCeiling = repValues[0];
        } else {
          continue;
        }
      } else {
        if (trValues.some((value) => value == null) || new Set(trValues).size !== 1) continue;
        repCeiling = trValues[0];
      }
      if (!(repCeiling > 0)) continue;
      let best = null;
      for (const entry of eligible) {
        if (!best || entry.estimate > best.estimate) best = entry;
      }
      if (!best) continue;
      const basis = [...bases][0];
      const cohortKey = JSON.stringify([id, scopeKey, profile, prescription, repCeiling, basis, [...conventions][0]]);
      if (!cohorts.has(cohortKey)) {
        cohorts.set(cohortKey, {
          cohortKey,
          exerciseId: id,
          exercise: displayName,
          scopeKey,
          slotOrder,
          repCeiling,
          basis,
          dates: [],
        });
      }
      if (!occurrencesByDate.has(row.date)) occurrencesByDate.set(row.date, []);
      occurrencesByDate.get(row.date).push({
        cohortKey,
        date: row.date,
        e1rm: best.estimate,
        weight: best.weight,
        reps: best.reps,
        activityId: row.activityId,
        weekKey: row.weekKey,
        day: row.day,
        timestamp: row.sessionTimestamp,
        sourceAvailable: false,
      });
    }
    for (const entries of occurrencesByDate.values()) {
      if (entries.length === 1) {
        cohorts.get(entries[0].cohortKey).dates.push(entries[0]);
        continue;
      }
      const timestamps = entries.map((entry) => entry.timestamp);
      if (timestamps.some((value) => !Number.isFinite(value))) continue;
      const newest = Math.max(...timestamps);
      const latest = entries.filter((entry) => entry.timestamp === newest);
      if (latest.length === 1) cohorts.get(latest[0].cohortKey).dates.push(latest[0]);
    }
  }

  /** @type {Map<string, any>} */
  const byExercise = new Map();
  for (const cohort of cohorts.values()) {
    const dates = cohort.dates;
    dates.sort((a, b) => a.date.localeCompare(b.date));
    if (dates.length < 3) continue;
    const first = dates[0].date;
    const last = dates[dates.length - 1].date;
    if (daysBetween(first, last) < 10) continue;
    const earlier = dates.filter((entry) => entry.date <= mid);
    const later = dates.filter((entry) => entry.date > mid);
    if (!earlier.length || !later.length) continue;
    const change = classifyEstimateChange(
      earlier.map((entry) => entry.e1rm),
      later.map((entry) => entry.e1rm),
    );
    if (!change) continue;
    const candidate = {
      ...cohort,
      dates,
      earlier,
      later,
      earlierCount: earlier.length,
      laterCount: later.length,
      total: dates.length,
      minCount: Math.min(earlier.length, later.length),
      first: change.earlierMedian,
      last: change.laterMedian,
      direction: change.direction,
      halfNote: earlier.length === 1
        ? 'One workout in the earlier half'
        : later.length === 1 ? 'One workout in the later half' : '',
    };
    const existing = byExercise.get(candidate.exerciseId);
    if (!existing || candidate.minCount > existing.minCount
      || (candidate.minCount === existing.minCount && candidate.total > existing.total)
      || (candidate.minCount === existing.minCount && candidate.total === existing.total
        && candidate.slotOrder < existing.slotOrder)) {
      byExercise.set(candidate.exerciseId, candidate);
    }
  }

  const rows = [...byExercise.values()]
    .sort((a, b) => b.total - a.total || a.exerciseId.localeCompare(b.exerciseId))
    .slice(0, 2);
  const evidence = rows.flatMap((row) => row.dates);
  if (evidence.length) {
    const sources = indexStrengthActivitySources(state, evidence);
    for (const entry of evidence) {
      const source = sources.get(entry.activityId);
      entry.sourceAvailable = !!source && source.week === entry.weekKey && source.day === entry.day;
    }
  }
  return {
    enough: true,
    rate,
    start,
    end,
    mid,
    rows,
    small: isSmallBodyweightChange(rate),
  };
}

/** The small-direction rule is shared by the view and its tests. */
export function isSmallBodyweightChange(rate) {
  return Math.abs(Number(rate?.pct) || 0) < 0.25;
}
