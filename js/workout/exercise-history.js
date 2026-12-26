// @ts-check
// =============================================================================
// EXERCISE HISTORY — one chronological, date-strict performance query.
//
// Storage is organised by program week/day. Global exercise history scans every
// stored week key (numeric, archived and one-off), while active progression
// callers select an explicit activation/program scope. Every performance is
// attributed only by its persisted local date and explicit catalogue aliases;
// unknown custom exercises retain exact-name identity. Dates are never invented.
// =============================================================================
import { localDayKey, parseISOTimestamp } from '../dates.js';
import { strengthActivityId } from '../activities/model.js';
import { isValidWorkingSet } from '../set-utils.js';
import { canonicalExerciseId, exerciseStatForName } from '../exercises/catalog.js';
import { estimatedE1rmForSet, isE1rmExercise } from '../strength/e1rm.js';
import { uniformSetupIdForSets } from './setup-id.js';

export const EXERCISE_HISTORY_SCOPE = Object.freeze({
  ALL: 'all',
  ACTIVATION: 'activation',
  PROGRAM: 'program',
});

function explicitSessionTimestamp(week, day) {
  const candidates = [
    week?.gymStats?.[day]?.startedAt,
    week?.gymStats?.[day]?.startTs,
    week?.startedAt,
  ];
  for (const value of candidates) {
    const numeric = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
    if (typeof numeric === 'number' && Number.isSafeInteger(numeric) && numeric > 0) return numeric;
    const parsed = parseISOTimestamp(value);
    if (parsed != null) return parsed;
  }
  return null;
}

function bestSet(exerciseName, sets) {
  let e1rm = 0, weight = 0, reps = 0;
  let fallbackWeight = 0, fallbackReps = 0;
  for (const set of sets) {
    // Newly frozen bodyweight/assisted snapshots never expose effective body
    // mass as an external load in the previous-performance context. Legacy rows
    // without a snapshot keep their historical context exactly as before.
    const frozenMode = set?.calc?.loadMode;
    const suppressLoad = frozenMode === 'bodyweight' || frozenMode === 'assisted'
      || (frozenMode === 'banded' && set?.calc?.loadClass !== 'external-load');
    const w = suppressLoad ? 0 : parseFloat(set?.w) || 0;
    const r = parseInt(set?.r, 10) || 0;
    if (w > fallbackWeight || (w === fallbackWeight && r > fallbackReps)) {
      fallbackWeight = w;
      fallbackReps = r;
    }
    const estimate = estimatedE1rmForSet(exerciseName, set);
    if (estimate > e1rm) {
      e1rm = estimate;
      weight = w;
      reps = r;
    }
  }
  return {
    e1rm,
    weight: e1rm > 0 ? weight : fallbackWeight,
    reps: e1rm > 0 ? reps : fallbackReps,
  };
}

function inScope(state, week, scope, activationId, programId) {
  if (scope === EXERCISE_HISTORY_SCOPE.ACTIVATION) {
    return !!activationId && week?.activationId === activationId;
  }
  if (scope === EXERCISE_HISTORY_SCOPE.PROGRAM) {
    return !!programId && week?.programId === programId;
  }
  return true;
}

/**
 * Return completed working-set performances for one exercise identity, newest
 * first. Explicit catalogue aliases merge; unknown custom names stay exact.
 * Same-day sessions use an explicit persisted start timestamp when one exists;
 * otherwise their storage identity provides a stable tie-break only.
 *
 * @param {any} state
 * @param {string} exerciseName
 * @param {{
 *   scope?: 'all'|'activation'|'program',
 *   activationId?: string|null,
 *   programId?: string|null,
 *   exclude?: {weekKey?:string|number, day?:string},
 *   beforeDate?: string|Date,
 *   afterDate?: string|Date,
 *   days?: string[],
 *   setupId?: string|null,
 *   equipmentProfileId?: string|null,
 * }} [options]
 *   `setupId` filters to one exact comparable setup bucket: a string requires
 *   every working set in that session to carry that setup stamp; `null` matches
 *   legacy/unstamped sessions only; omitted leaves all histories included.
 */
export function exercisePerformanceHistory(state, exerciseName, options = {}) {
  if (typeof exerciseName !== 'string' || exerciseName === '') return [];
  const requestedId = canonicalExerciseId(exerciseName);
  // A renamed custom exercise keeps its stored workout keys. Resolve its
  // recorded previous names from the existing preference owner so every
  // history reader (detail, logger, analytics) sees the same identity.
  const customAliases = new Set();
  if (!requestedId) {
    const prefs = state?.settings?.exercisePrefs;
    const custom = prefs?.[`name:${exerciseName.trim().toLowerCase()}`]?.custom;
    for (const previous of Array.isArray(custom?.previousNames) ? custom.previousNames : []) {
      if (typeof previous === 'string' && previous.trim()) customAliases.add(previous.trim().toLowerCase());
    }
  }
  const scope = options.scope || EXERCISE_HISTORY_SCOPE.ALL;
  const activationId = options.activationId ?? state?.activeActivationId ?? null;
  const programId = options.programId ?? state?.activeProgramId ?? null;
  const beforeDate = options.beforeDate ? localDayKey(options.beforeDate) : null;
  const afterDate = options.afterDate ? localDayKey(options.afterDate) : null;
  const excludedWeek = options.exclude?.weekKey == null ? null : String(options.exclude.weekKey);
  const excludedDay = options.exclude?.day;
  const hasSetupFilter = Object.prototype.hasOwnProperty.call(options, 'setupId') && options.setupId !== undefined;
  const setupFilter = hasSetupFilter
    ? (typeof options.setupId === 'string' && options.setupId.trim() ? options.setupId.trim() : null)
    : undefined;
  const dayFilter = Array.isArray(options.days) && options.days.length
    ? new Set(options.days)
    : null;
  const rows = [];

  for (const [weekKey, week] of Object.entries(state?.weeks || {})) {
    if (!week || typeof week !== 'object') continue;
    if (!inScope(state, week, scope, activationId, programId)) continue;
    if (afterDate || beforeDate) {
      const weekDates = Object.values(week.dates || {}).map((value) => localDayKey(value)).filter(Boolean);
      if (!weekDates.length) continue;
      if (afterDate && weekDates.every((date) => date < afterDate)) continue;
      if (beforeDate && weekDates.every((date) => date > beforeDate)) continue;
    }
    const dayKeys = Object.keys(week.lifts || {});
    for (const day of dayKeys) {
      if (dayFilter && !dayFilter.has(day)) continue;
      if (weekKey === excludedWeek && (!excludedDay || day === excludedDay)) continue;
      const date = localDayKey(week.dates?.[day]);
      if (!date || (beforeDate && date > beforeDate) || (afterDate && date < afterDate)) continue;
      const matchingEntries = Object.entries(week.lifts?.[day] || {}).filter(([storedName, sets]) =>
        Array.isArray(sets) && (requestedId
          ? canonicalExerciseId(storedName) === requestedId
          : (storedName === exerciseName || customAliases.has(String(storedName || '').trim().toLowerCase())))
      );
      if (!matchingEntries.length) continue;
      const sets = matchingEntries.flatMap(([, values]) => values);
      const workingSets = sets.filter(isValidWorkingSet);
      if (!workingSets.length) continue;
      const rowSetup = uniformSetupIdForSets(workingSets);
      if (hasSetupFilter && (!rowSetup.ok || rowSetup.setupId !== setupFilter)) continue;
      const stampedEnvironments = new Set(workingSets
        .map((set) => (typeof set?.equipmentProfileId === 'string' && set.equipmentProfileId.trim() ? set.equipmentProfileId.trim() : null))
        .filter(Boolean));
      const rowEnvironment = stampedEnvironments.size === 1
        ? [...stampedEnvironments][0]
        : stampedEnvironments.size > 1 ? 'mixed' : null;
      if (Object.prototype.hasOwnProperty.call(options, 'equipmentProfileId')) {
        const wantedEnvironment = options.equipmentProfileId;
        if (wantedEnvironment == null || wantedEnvironment === '') {
          // Legacy/unstamped bucket only.
          if (rowEnvironment != null) continue;
        } else {
          // Same named environment or legacy unstamped rows remain usable;
          // explicit stamps from a DIFFERENT gym/machine are never comparable.
          if (rowEnvironment == null) { /* legacy rows keep legacy compatibility */ }
          else if (rowEnvironment !== wantedEnvironment) continue;
        }
      }
      const best = bestSet(exerciseName, workingSets);
      rows.push({
        exerciseName,
        canonicalExerciseId: requestedId,
        storedExerciseNames: matchingEntries.map(([storedName]) => storedName),
        setupId: rowSetup.ok ? rowSetup.setupId : null,
        setupComparable: rowSetup.ok,
        equipmentProfileId: rowEnvironment,
        adapted: !!(week.sessionSummary?.[day]?.adapted
          || week.sessionAdaptations?.[day]
          || week.returnAdjustments?.[day]),
        adaptationKind: week.sessionSummary?.[day]?.adaptationKind
          || (week.sessionAdaptations?.[day] ? 'time' : week.returnAdjustments?.[day] ? 'return' : null),
        weekKey,
        day,
        date,
        activationId: week.activationId || null,
        programId: week.programId || null,
        sessionId: week.sessionId || null,
        activityId: strengthActivityId(weekKey, day, week.sessionId),
        sessionTimestamp: explicitSessionTimestamp(week, day),
        workingSets,
        ...best,
      });
    }
  }

  return rows.sort((a, b) =>
    b.date.localeCompare(a.date)
    || (b.sessionTimestamp || 0) - (a.sessionTimestamp || 0)
    || `${b.weekKey}:${b.day}`.localeCompare(`${a.weekKey}:${a.day}`)
  );
}

/** Most recent eligible exact-name performance, or null. */
export function latestExercisePerformance(state, exerciseName, options = {}) {
  return exercisePerformanceHistory(state, exerciseName, options)[0] || null;
}

/**
 * One source for the workout logger's read-only Last performed reference. Dated
 * history wins; a legacy aggregate stat still prevents a false "first time"
 * claim when the underlying session predates reliable date stamps.
 *
 * @param {any} state
 * @param {string} exerciseName
 * @param {{
 *   weekKey?:string|number,
 *   day?:string,
 *   beforeDate?:string|Date,
 *   scope?:'all'|'activation'|'program',
 *   setupId?:string|null,
 *   equipmentProfileId?:string|null,
 *   exclude?: {weekKey?:string|number, day?:string}|false,
 * }} [options]
 */
export function exerciseLoggerHistory(state, exerciseName, options = {}) {
  const performances = exercisePerformanceHistory(state, exerciseName, {
    // "Last performed" can be scoped to the current program. PR detection stays
    // all-time and is computed by the caller with the default ALL scope.
    scope: options.scope || EXERCISE_HISTORY_SCOPE.ALL,
    activationId: state?.activeActivationId ?? null,
    programId: state?.activeProgramId ?? null,
    exclude: options.weekKey == null
      ? undefined
      : { weekKey: options.weekKey, day: options.day },
    beforeDate: options.beforeDate,
    ...(Object.prototype.hasOwnProperty.call(options, 'setupId') ? { setupId: options.setupId } : {}),
    ...(Object.prototype.hasOwnProperty.call(options, 'equipmentProfileId')
      ? { equipmentProfileId: options.equipmentProfileId } : {}),
  });
  const latest = performances[0] || null;
  const aggregate = exerciseStatForName(state?.exerciseStats, exerciseName);
  const legacyMax = Number(aggregate?.legacyMax) || 0;
  const datedBestEstimated1RM = Math.max(0, ...performances.map((row) => row.e1rm));
  // When a caller excludes the current session (the logger passes week/day and
  // date), `exerciseStats.allTimeMax` may already include the set being logged.
  // Never present that current-session value back as a previous best: dated
  // prior performances plus the rescued unbacked legacy floor are the only
  // prior-record evidence in that context. Global callers without exclusions
  // keep the aggregate-derived maximum.
  const hasSessionExclusion = options.weekKey != null && options.exclude !== false;
  const globalBestEstimated1RM = isE1rmExercise(exerciseName)
    ? (hasSessionExclusion
      ? Math.max(datedBestEstimated1RM, legacyMax)
      : Math.max(Number(aggregate?.allTimeMax) || 0, legacyMax))
    : 0;
  return {
    latest,
    datedBestEstimated1RM,
    globalBestEstimated1RM,
    hasHistory: !!latest || globalBestEstimated1RM > 0,
  };
}
