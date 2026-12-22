// @ts-check
// =============================================================================
// PERIOD COMPARE (js/analytics/period-compare.js) — Progress & Analytics 2.0
//
// Compare any two training windows or programme activations without changing
// the data. Pure, DOM-free composition over the existing owners:
//   • dated slots / sets / duration — indexSlotsByDate, set-utils, duration parsers
//   • strength estimates          — estimatedE1rmForSet (canonical e1RM owner)
//   • muscle credits              — muscleCreditsForExercise / MUSCLE_LABELS
//   • PR events                   — buildRecordIndex (shared e1RM PR index)
//   • programme schedule          — scheduledDayForDate / scheduled plan days
//
// Equal-length windows are compared directly; unequal windows also expose
// per-week rates so totals cannot masquerade as progress. Strength comparisons
// only match the same canonical exercise with rep-set e1RM evidence in both
// periods (>=2 dated sessions each); anything else is reported as not
// comparable rather than invented.
// =============================================================================
import { addDaysISO, formatDayMonthShort, formatWeekRange, localDayKey } from '../dates.js';
import { indexSlotsByDate, gymTimeIsSession } from './weekly-aggregate.js';
import { isRepSet, isValidWorkingSet, setVolume } from '../set-utils.js';
import { parseStrengthDurationSeconds } from '../strength/duration.js';
import { parseDurationSeconds } from '../state/run-sessions.js';
import { estimatedE1rmForSet } from '../strength/e1rm.js';
import { setCalculationCohort } from '../workout/set-calculator.js';
import {
  comparableStrengthKey, setupLabelFor, slotComparableExerciseGroups,
} from './comparability.js';
import { muscleCreditsForExercise } from '../exercises/catalog.js';
import { MUSCLE_LABELS } from './calculations/volume-landmarks.js';
import { allocatePercentages } from './percent.js';
import { buildRecordIndex } from '../strength/pr-index.js';
import { effectiveWeekActivationId, slotActivationId } from '../state/activation-identity.js';
import { scheduledDayForDate } from '../schedule/week.js';
import { resolveProgramForState } from '../programs/resolve.js';
import { previousRange, resolveRange, validateCustomRange } from './ranges.js';

const round1 = (value) => Math.round((Number(value) || 0) * 10) / 10;

function median(values) {
  const list = [...values].filter((value) => Number.isFinite(value)).sort((a, b) => a - b);
  if (!list.length) return null;
  const middle = Math.floor(list.length / 2);
  return list.length % 2 ? list[middle] : (list[middle - 1] + list[middle]) / 2;
}

function activityIdFor(slot) {
  return slot?.sessionId
    ? `strength:${slot.sessionId}`
    : `strength:${encodeURIComponent(String(slot?.weekKey || ''))}:${slot?.day || ''}`;
}

function slotSessionMarker(slot) {
  return slot?.sessionId || `${slot?.weekKey || ''}:${slot?.day || ''}`;
}

function programHasStrengthDay(program, day) {
  const lifts = program?.days?.[day]?.lifts;
  return Array.isArray(lifts) && lifts.length > 0;
}

function rangeLabel(startISO, endISO) {
  if (!startISO || !endISO) return 'All time';
  if (startISO === endISO) return formatDayMonthShort(startISO);
  return formatWeekRange(startISO, endISO) || `${formatDayMonthShort(startISO)} – ${formatDayMonthShort(endISO)}`;
}

/**
 * Build the list of selectable comparison periods for the sheet. It includes
 * the active Progress range, its previous equal-length window, trailing
 * presets, and programme activations derived from stored dated weeks.
 *
 * @param {any} state
 * @param {{ todayISO?: string, activeRange?: any, index?: any }} [options]
 */
export function listComparePeriods(state, options = {}) {
  const today = localDayKey(options.todayISO || new Date());
  const index = options.index || indexSlotsByDate(state);
  const earliest = [...index.allByDate.keys()].sort()[0] || null;
  const activeRange = options.activeRange
    || resolveRange('30d', today, { earliestISO: earliest });
  const out = [];

  if (activeRange) {
    const selectedStart = activeRange.startISO || earliest || activeRange.endISO;
    out.push({
      id: 'selected',
      label: `Selected range · ${activeRange.label} (${activeRange.spanLabel || rangeLabel(selectedStart, activeRange.endISO)})`,
      kind: 'range',
      group: 'Periods',
      rangeId: activeRange.id,
      startISO: selectedStart,
      endISO: activeRange.endISO,
    });
    const prev = previousRange(activeRange);
    if (prev) {
      out.push({
        id: 'previous',
        label: `Previous period · ${rangeLabel(prev.startISO, prev.endISO)}`,
        kind: 'range',
        group: 'Periods',
        startISO: prev.startISO,
        endISO: prev.endISO,
      });
    }
  }
  for (const id of ['7d', '30d', '3m', '1y', 'all']) {
    const range = resolveRange(id, today, { earliestISO: earliest });
    if (!range) continue;
    if (id === activeRange?.id) continue;
    const start = range.startISO || earliest || range.endISO;
    out.push({
      id,
      label: `${range.label} · ${rangeLabel(start, range.endISO)}`,
      kind: 'range',
      group: 'Periods',
      rangeId: id,
      startISO: start,
      endISO: range.endISO,
    });
  }

  // Programme activations from the dated week records. A legacy week without
  // an activationId belongs to the active activation when its program matches,
  // otherwise to a clearly-labelled current programme group.
  /** @type {Map<string, { id: string, programId: string, dates: string[] }>} */
  const byActivation = new Map();
  for (const week of Object.values(state?.weeks || {})) {
    if (!week || typeof week !== 'object') continue;
    const programId = week.programId || state?.activeProgramId || '';
    const activationId = effectiveWeekActivationId(state, week);
    let entry = byActivation.get(activationId);
    if (!entry) {
      entry = { id: activationId, programId, dates: [] };
      byActivation.set(activationId, entry);
    }
    if (!entry.programId && programId) entry.programId = programId;
    for (const value of Object.values(week.dates || {})) {
      const date = localDayKey(value);
      if (date) entry.dates.push(date);
    }
  }
  let activationCount = 0;
  for (const entry of byActivation.values()) {
    if (!entry.dates.length) continue;
    const dates = entry.dates.slice().sort();
    const startISO = dates[0];
    const endISO = dates[dates.length - 1] > today ? today : dates[dates.length - 1];
    const program = entry.programId ? resolveProgramForState(state, entry.programId) : null;
    const programName = program?.name || state?.customPrograms?.find((p) => p?.id === entry.programId)?.name
      || (entry.id === state?.activeActivationId ? 'Current programme' : 'Programme');
    out.push({
      id: `activation:${entry.id}`,
      label: `${programName} · ${rangeLabel(startISO, endISO)}`,
      kind: 'activation',
      group: 'Programme activations',
      activationId: entry.id,
      programId: entry.programId || null,
      startISO,
      endISO,
    });
    activationCount += 1;
    if (activationCount >= 8) break;
  }

  return out;
}

/**
 * Resolve one comparison selection into concrete inclusive local dates.
 * @param {any} state
 * @param {any} option
 * @param {{ todayISO?: string, activeRange?: any, index?: any }} [options]
 */
export function resolveCompareWindow(state, option, options = {}) {
  const today = localDayKey(options.todayISO || new Date());
  if (!today) throw new Error('Invalid reference day');
  if (!option) throw new Error('Choose a period to compare');
  let raw = option;
  if (typeof option === 'string') {
    const list = listComparePeriods(state, options);
    raw = list.find((entry) => entry.id === option) || null;
  }
  if (!raw || typeof raw !== 'object') throw new Error('Choose a valid period');
  if (raw.kind === 'custom' || raw.id === 'custom') {
    const custom = validateCustomRange(raw.startISO, raw.endISO);
    if (custom.ok === false) {
      throw new Error(custom.reason === 'start-after-end'
        ? 'Start date must be on or before the end date.'
        : 'Choose valid custom dates.');
    }
    return {
      id: raw.id || 'custom',
      label: raw.label || 'Custom dates',
      kind: 'custom',
      startISO: custom.startISO,
      endISO: custom.endISO,
      days: custom.days,
      spanLabel: rangeLabel(custom.startISO, custom.endISO),
    };
  }
  const startISO = localDayKey(raw.startISO);
  const endISO = localDayKey(raw.endISO);
  if (!startISO || !endISO || startISO > endISO) throw new Error('Choose a valid period');
  const days = Math.round((Date.parse(`${endISO}T12:00:00Z`) - Date.parse(`${startISO}T12:00:00Z`)) / 86400000) + 1;
  return {
    id: raw.id || 'range',
    label: raw.label || rangeLabel(startISO, endISO),
    kind: raw.kind || 'range',
    rangeId: raw.rangeId || null,
    activationId: raw.activationId || null,
    programId: raw.programId || null,
    startISO,
    endISO,
    days: Math.max(1, days),
    spanLabel: rangeLabel(startISO, endISO),
  };
}

function slotsInWindow(index, window, state = null) {
  const out = [];
  const seen = new Set();
  for (const [dateISO, slots] of index.allByDate) {
    if (dateISO < window.startISO || dateISO > window.endISO) continue;
    for (const slot of slots) {
      // Activation windows use the same effective membership rule as the
      // activation list, adherence and PR attribution (including legacy weeks
      // with no stored activationId and overlapping activation dates).
      if (window.activationId && slotActivationId(state, slot) !== window.activationId) continue;
      const marker = slotSessionMarker(slot);
      const key = `${dateISO}:${marker}:${slot.stats?.workingSets || 0}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({ slot, dateISO });
    }
  }
  return out;
}

function emptyMetrics() {
  return {
    sessions: 0,
    strengthSessions: 0,
    runSessions: 0,
    walkSessions: 0,
    activeDays: 0,
    workingSets: 0,
    volumeKg: 0,
    durationSec: 0,
    sessionsWithDuration: 0,
    strengthDurations: /** @type {number[]} */ ([]),
    runKm: 0,
    walkKm: 0,
  };
}

/**
 * Collect the period metrics and canonical evidence.
 * @param {any} state
 * @param {any} window
 * @param {{ index: any, recordIndex?: any, todayISO: string, program?: any }} ctx
 */
function collectPeriod(state, window, ctx) {
  const index = ctx.index;
  const rows = slotsInWindow(index, window, state);
  const totals = emptyMetrics();
  /** @type {Map<string, number>} */
  const sessionsByDate = new Map();
  /** @type {Map<string, { date: string, activityId: string, lifts: Record<string, any[]>, workingSets: number, durationSeconds: number }>} */
  const strengthSessions = new Map();
  /** @type {Record<string, number>} */
  const muscleTotals = {};
  let totalCredits = 0;
  /** @type {Map<string, { key: string, id: string, exerciseId: string, name: string, setupId: string|null, setupLabel: string, cohort: string, byDate: Map<string, { estimate: number, activityId: string }> }>} */
  const comparableExercises = new Map();
  /** @type {Set<string>} */
  const excludedMixedSessions = new Set();

  for (const { slot, dateISO } of rows) {
    const workingSets = Number(slot.stats?.workingSets) || 0;
    const strength = workingSets > 0 || gymTimeIsSession(slot);
    if (strength) {
      const id = activityIdFor(slot);
      const marker = slotSessionMarker(slot);
      if (!strengthSessions.has(`${dateISO}:${marker}`)) {
        strengthSessions.set(`${dateISO}:${marker}`, {
          date: dateISO,
          activityId: id,
          lifts: /** @type {Record<string, any[]>} */ ({}),
          workingSets,
          durationSeconds: parseStrengthDurationSeconds(slot.gymStats?.time),
        });
        totals.strengthSessions += 1;
        const seconds = parseStrengthDurationSeconds(slot.gymStats?.time);
        if (seconds > 0) {
          totals.durationSec += seconds;
          totals.sessionsWithDuration += 1;
          totals.strengthDurations.push(seconds);
        }
      }
      for (const [liftName, sets] of Object.entries(slot.lifts || {})) {
        if (!Array.isArray(sets)) continue;
        const valid = sets.filter(isValidWorkingSet);
        if (!valid.length) continue;
        const session = strengthSessions.get(`${dateISO}:${marker}`);
        if (session) session.lifts[liftName] = [...(session.lifts[liftName] || []), ...valid];
        totals.workingSets += valid.length;
        totals.volumeKg += valid.reduce((sum, set) => sum + setVolume(set), 0);
        const credits = muscleCreditsForExercise(liftName) || {};
        for (const [muscle, rawCredit] of Object.entries(credits)) {
          const credit = Number(rawCredit);
          if (!(credit > 0)) continue;
          muscleTotals[muscle] = (muscleTotals[muscle] || 0) + credit * valid.length;
        }
        const perSetCredits = Object.values(credits).reduce(
          (sum, credit) => sum + (Number(credit) > 0 ? Number(credit) : 0),
          0,
        );
        totalCredits += valid.length * perSetCredits;
      }

      // Comparable strength evidence: only genuinely comparable performance
      // enters a bucket. Each session groups canonical aliases; mixed or
      // malformed setup stamps fail closed, and calculation cohorts (legacy vs
      // frozen loading conventions) never merge with each other.
      for (const group of slotComparableExerciseGroups(slot)) {
        if (!group.setup.ok) {
          excludedMixedSessions.add(`${dateISO}:${marker}:${group.identity}`);
          continue;
        }
        const setupId = group.setup.setupId;
        /** @type {Map<string, number>} */
        const cohortBest = new Map();
        for (const set of group.workingSets) {
          if (!isRepSet(set)) continue;
          const estimate = estimatedE1rmForSet(group.name, set);
          if (!(estimate > 0)) continue;
          const cohort = setCalculationCohort(set);
          if (estimate > (cohortBest.get(cohort) || 0)) cohortBest.set(cohort, estimate);
        }
        for (const [cohort, best] of cohortBest) {
          const key = comparableStrengthKey(group.identity, setupId, cohort);
          let entry = comparableExercises.get(key);
          if (!entry) {
            entry = {
              key,
              id: group.identity,
              exerciseId: group.identity,
              name: group.name,
              setupId,
              setupLabel: setupLabelFor(state, group.name, setupId),
              cohort,
              byDate: new Map(),
            };
            comparableExercises.set(key, entry);
          }
          const previous = entry.byDate.get(dateISO);
          if (!previous || best > previous.estimate) {
            entry.byDate.set(dateISO, { estimate: round1(best), activityId: activityIdFor(slot) });
          }
        }
      }
    }
    const runs = Array.isArray(slot.runSessions) ? slot.runSessions : [];
    const runList = runs.length ? runs : (slot.run && ((parseFloat(slot.run.dist) || 0) > 0 || String(slot.run.time || '').trim())
      ? [{ ...slot.run, type: slot.run.type || 'run' }] : []);
    for (const run of runList) {
      const isWalk = run?.type === 'walk';
      const seconds = parseDurationSeconds(run?.time);
      const distance = parseFloat(run?.dist) || 0;
      if (seconds > 0) {
        totals.durationSec += seconds;
        totals.sessionsWithDuration += 1;
      }
      if (isWalk) totals.walkSessions += 1;
      else totals.runSessions += 1;
      if (isWalk) totals.walkKm += distance;
      else totals.runKm += distance;
    }
    const daySessions = (strength ? 1 : 0) + runList.length;
    if (daySessions > 0) {
      sessionsByDate.set(dateISO, (sessionsByDate.get(dateISO) || 0) + 1);
    }
  }

  totals.sessions = totals.strengthSessions + totals.runSessions + totals.walkSessions;
  totals.activeDays = sessionsByDate.size;

  const days = window.days;
  const weeks = Math.max(1 / 7, days / 7);
  const perWeek = {
    sessions: round1(totals.sessions / weeks),
    strengthSessions: round1(totals.strengthSessions / weeks),
    workingSets: round1(totals.workingSets / weeks),
    durationMinutes: round1((totals.durationSec / 60) / weeks),
    activeDays: round1(totals.activeDays / weeks),
  };
  const durationValues = [];
  for (const session of strengthSessions.values()) if (session.durationSeconds > 0) durationValues.push(session.durationSeconds);
  for (const { slot } of rows) {
    for (const run of Array.isArray(slot.runSessions) ? slot.runSessions : []) {
      const seconds = parseDurationSeconds(run?.time);
      if (seconds > 0) durationValues.push(seconds);
    }
  }
  const avgSessionDurationSec = durationValues.length
    ? Math.round(durationValues.reduce((sum, value) => sum + value, 0) / durationValues.length)
    : null;

  const comparableLifts = [...comparableExercises.values()].map((entry) => {
    const events = [...entry.byDate.entries()]
      .map(([date, value]) => ({ date, ...value }))
      .sort((a, b) => a.date.localeCompare(b.date));
    return {
      key: entry.key,
      id: entry.id,
      exerciseId: entry.exerciseId,
      name: entry.name,
      setupId: entry.setupId,
      setupLabel: entry.setupLabel,
      cohort: entry.cohort,
      dates: events.length,
      median: median(events.map((event) => event.estimate)),
      best: events.length ? Math.max(...events.map((event) => event.estimate)) : null,
      events,
    };
  }).filter((entry) => entry.dates > 0);

  // PR events from the shared index, dated inside this window. Activation
  // windows additionally require the event's originating session to belong to
  // the same activation membership as every other metric in the window.
  const prs = (ctx.recordIndex?.allEvents ?? ctx.recordIndex?.feed ?? [])
    .filter((event) => event.date >= window.startISO && event.date <= window.endISO
      && (!window.activationId || event.activationId === window.activationId))
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date) || b.e1rm - a.e1rm);

  // Programme adherence: projected strength schedule days vs days with logged
  // strength work. Only shown for a programme activation with a resolvable
  // programme and schedule; arbitrary date windows return unavailable.
  /** @type {{ available: boolean, reason?: string, planned?: number, logged?: number, pct?: number, basis?: string }} */
  let adherence = { available: false, reason: 'Choose a programme activation to see adherence.' };
  if (window.kind === 'activation' && ctx.program?.days) {
    const program = ctx.program;
    const strengthDays = Object.keys(program.days).filter((day) => programHasStrengthDay(program, day));
    if (!strengthDays.length) {
      adherence = { available: false, reason: 'This programme has no scheduled strength days.' };
    } else {
      let planned = 0;
      let logged = 0;
      const dateLimit = window.endISO > ctx.todayISO ? ctx.todayISO : window.endISO;
      // Logged strength dates come from the same activation-filtered rows as
      // every other metric, so overlapping activations and legacy weeks cannot
      // credit another activation's session.
      const loggedDates = new Set(rows
        .filter(({ slot }) => Number(slot?.stats?.workingSets) > 0)
        .map(({ dateISO }) => dateISO));
      for (let cursor = window.startISO; cursor && cursor <= dateLimit; cursor = /** @type {string} */ (addDaysISO(cursor, 1))) {
        const scheduled = scheduledDayForDate(state, program, cursor);
        if (!scheduled || !programHasStrengthDay(program, scheduled.day)) continue;
        planned += 1;
        if (loggedDates.has(cursor)) logged += 1;
      }
      adherence = planned > 0
        ? {
          available: true,
          planned,
          logged,
          pct: Math.round((logged / planned) * 100),
          basis: 'Current schedule projected over the activation dates',
        }
        : { available: false, reason: 'No scheduled strength days fall inside this period.' };
    }
  }

  const shareMap = totalCredits > 0 ? allocatePercentages(muscleTotals, totalCredits) : {};
  const muscleDistribution = Object.entries(muscleTotals)
    .map(([key, sets]) => ({
      key,
      label: MUSCLE_LABELS[key] || key,
      sets: round1(sets),
      sharePct: shareMap[key] || 0,
    }))
    .sort((a, b) => b.sets - a.sets || a.label.localeCompare(b.label));

  return {
    window,
    days,
    weeks,
    totals: {
      ...totals,
      volumeKg: Math.round(totals.volumeKg),
      durationSec: Math.round(totals.durationSec),
      avgSessionDurationSec,
      perWeek,
    },
    perWeek,
    avgSessionDurationSec,
    adherence,
    exercises: comparableLifts,
    mixedSetupExcluded: excludedMixedSessions.size,
    muscleDistribution,
    muscleTotalCredits: round1(totalCredits),
    prs,
    prCount: prs.length,
    prsPerWeek: round1(prs.length / weeks),
    sessionList: [...strengthSessions.values()].sort((a, b) => b.date.localeCompare(a.date)),
    hasData: totals.sessions > 0 || totals.workingSets > 0,
  };
}

/** Direction wording without claiming better/worse from a numeric change. */
function directionLabel(delta) {
  if (delta == null) return 'Not comparable';
  if (Math.abs(delta) < 0.5) return 'Similar estimate';
  return delta > 0 ? 'Higher estimate' : 'Lower estimate';
}

/**
 * Build the complete two-period comparison.
 *
 * @param {any} state
 * @param {{
 *   todayISO?: string,
 *   activeRange?: any,
 *   a: any,
 *   b: any,
 * }} options
 */
export function buildPeriodComparison(state, options) {
  const today = localDayKey(options.todayISO || new Date());
  if (!today) throw new Error('Invalid reference day');
  const index = indexSlotsByDate(state);
  const a = resolveCompareWindow(state, options.a, { todayISO: today, activeRange: options.activeRange, index });
  const b = resolveCompareWindow(state, options.b, { todayISO: today, activeRange: options.activeRange, index });
  let recordIndex = null;
  try { recordIndex = buildRecordIndex(state); } catch { recordIndex = null; }
  const programFor = (window) => {
    const id = window.programId || (window.activationId ? state?.activeProgramId : null);
    return id ? resolveProgramForState(state, id) : null;
  };
  const left = collectPeriod(state, a, { index, recordIndex, todayISO: today, program: programFor(a) });
  const right = collectPeriod(state, b, { index, recordIndex, todayISO: today, program: programFor(b) });

  // Matched strength comparisons: exact same canonical exercise, equipment
  // setup bucket and calculation convention; >=2 dated sessions in each period;
  // compared with the median session estimate in each window.
  const allComparable = [...left.exercises, ...right.exercises];
  const cohortsByBase = new Map();
  const setupKeysByExercise = new Map();
  for (const entry of allComparable) {
    const base = JSON.stringify([entry.exerciseId, entry.setupId ?? null]);
    if (!cohortsByBase.has(base)) cohortsByBase.set(base, new Set());
    cohortsByBase.get(base).add(entry.cohort);
    if (!setupKeysByExercise.has(entry.exerciseId)) setupKeysByExercise.set(entry.exerciseId, new Set());
    setupKeysByExercise.get(entry.exerciseId).add(entry.setupId ?? null);
  }
  const comparableDisplayName = (entry) => {
    const parts = [entry.name];
    if (entry.setupId != null) {
      parts.push(entry.setupLabel || 'Saved setup');
    } else if ((setupKeysByExercise.get(entry.exerciseId)?.size || 0) > 1) {
      parts.push('No setup');
    }
    if ((cohortsByBase.get(JSON.stringify([entry.exerciseId, entry.setupId ?? null]))?.size || 0) > 1) {
      parts.push(entry.cohort === 'legacy' ? 'legacy convention' : 'current convention');
    }
    return parts.join(' · ');
  };
  const leftMap = new Map(left.exercises.map((entry) => [entry.key, entry]));
  const rightMap = new Map(right.exercises.map((entry) => [entry.key, entry]));
  const strengthComparisons = [];
  for (const entry of left.exercises) {
    const other = rightMap.get(entry.key);
    if (!other) continue;
    if (entry.dates < 2 || other.dates < 2) continue;
    if (entry.median == null || other.median == null || !(entry.median > 0) || !(other.median > 0)) continue;
    const deltaPct = round1(((other.median - entry.median) / entry.median) * 100);
    strengthComparisons.push({
      key: entry.key,
      id: entry.exerciseId,
      exerciseId: entry.exerciseId,
      name: entry.name,
      displayName: comparableDisplayName(entry),
      setupId: entry.setupId,
      setupLabel: entry.setupLabel,
      cohort: entry.cohort,
      a: { median: round1(entry.median), dates: entry.dates, best: entry.best, events: entry.events },
      b: { median: round1(other.median), dates: other.dates, best: other.best, events: other.events },
      deltaPct,
      direction: directionLabel(deltaPct),
    });
  }
  strengthComparisons.sort((a, b) => b.a.median - a.a.median || a.displayName.localeCompare(b.displayName));
  const unmatched = {
    a: left.exercises
      .filter((entry) => !rightMap.has(entry.key) || (entry.dates < 2 || (rightMap.get(entry.key)?.dates || 0) < 2))
      .map(comparableDisplayName),
    b: right.exercises
      .filter((entry) => !leftMap.has(entry.key) || (entry.dates < 2 || (leftMap.get(entry.key)?.dates || 0) < 2))
      .map(comparableDisplayName),
  };

  const muscleKeys = [...new Set([
    ...left.muscleDistribution.map((entry) => entry.key),
    ...right.muscleDistribution.map((entry) => entry.key),
  ])];
  const leftMuscles = new Map(left.muscleDistribution.map((entry) => [entry.key, entry]));
  const rightMuscles = new Map(right.muscleDistribution.map((entry) => [entry.key, entry]));
  const muscleComparison = muscleKeys.map((key) => {
    const aEntry = leftMuscles.get(key);
    const bEntry = rightMuscles.get(key);
    return {
      key,
      label: aEntry?.label || bEntry?.label || MUSCLE_LABELS[key] || key,
      a: aEntry || { sets: 0, sharePct: 0 },
      b: bEntry || { sets: 0, sharePct: 0 },
      shareDelta: round1((bEntry?.sharePct || 0) - (aEntry?.sharePct || 0)),
    };
  }).sort((a, b) => Math.max(b.a.sharePct, b.b.sharePct) - Math.max(a.a.sharePct, a.b.sharePct));

  const lengthRatio = left.days > 0 && right.days > 0
    ? Math.max(left.days / right.days, right.days / left.days)
    : 1;
  const unequal = Math.abs(left.days - right.days) > 0;

  return {
    today,
    a: left,
    b: right,
    equalLength: !unequal,
    normalization: {
      unequal,
      lengthRatio: round1(lengthRatio),
      note: unequal
        ? `Periods differ in length (${left.days} vs ${right.days} days). Per-week rates, percentages and matched strength comparisons are shown alongside totals so longer windows do not look like progress.`
        : `Both periods are ${left.days} day${left.days === 1 ? '' : 's'} long; totals and per-week rates cover equal windows.`,
    },
    strengthComparisons,
    unmatched,
    mixedSetupExcluded: left.mixedSetupExcluded + right.mixedSetupExcluded,
    muscleComparison,
    notes: [
      'Estimated 1RM is projected from eligible rep working sets, not a tested single. Strength comparisons include only the same canonical exercise, exact equipment setup bucket and calculation convention with at least two dated sessions in each period.',
      'Mixed-setup sessions and malformed setup stamps fail closed and never enter a comparable strength bucket. Legacy unstamped sets stay separate from setup-stamped sets, and removed-setup history remains isolated under its original setup id.',
      'Muscle shares are estimated credit-weighted set percentages (1.0 primary, 0.5/0.25 supporting). They describe distribution, not an optimal-volume target or muscle growth.',
      'Programme adherence is shown only for a programme activation with a resolvable schedule; it is the current schedule projected over all activation dates (including runs longer than one year), not a reconstructed historical schedule. Logged days use the same activation membership as the other metrics, including legacy weeks and overlapping activation dates.',
      'PR counts come from the shared estimated-1RM PR index (scoped to the same equipment setup and calculation convention) and are dated inside each period; activation comparisons also require the record event to belong to that activation.',
    ],
  };
}
