// @ts-check
// =============================================================================
// LIGHTER WEEK ELIGIBILITY (TI4)
//
// One pure decision shared by the Block Review action and its preview. The
// evidence contract is deliberately narrow:
//   • attendance gate over the four completed calendar weeks (planned deloads
//     and untraceable rows excluded)
//   • per canonical lift cohort, the latest four finished occurrences, each
//     half's means, a real decline and repeated hard sets in the recent two
//   • at least two distinct lifts
//   • the exact upcoming currentWeek + 1, untouched, on a personal standard
//     plan with an existing modifier and resolvable prescriptions.
//
// It never writes. `js/analytics/block-deload.js` builds and applies the preview.
// =============================================================================
import { addDaysISO, daysBetween, localDayKey, startOfProgramWeek } from '../dates.js';
import { isCompletedSet } from '../set-utils.js';
import { getCatalogEntry } from '../programs/catalog.js';
import { isDeloadWeek } from '../programs/progression.js';
import { isDeloadLabel } from '../programs/phase.js';

const MIN_FINISHED = 6;
const MIN_WEEKS = 3;
const MIN_PLANNED = 6;
const MIN_COVERAGE = 0.75;
const MIN_LIFTS = 2;
const WINDOW_DAYS = [14, 27];

/** @param {number[]} values */
function mean(values) {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/** Canonical deload detection (flag or phase label); a conditional rule is not. */
function knownDeload(modifier) {
  return !!(modifier && (modifier.deload === true || isDeloadLabel(modifier.intensityLabel)));
}

/** Directly configured or inherited specialised progression model. */
function specialised(program, state) {
  if (program?.progressionModel) return true;
  if (!program?.sourceProgramId) return false;
  const source = getCatalogEntry(program.sourceProgramId);
  if (source?.progressionModel) return true;
  return Array.isArray(state?.customPrograms)
    && state.customPrograms.some((entry) => entry?.id === program.sourceProgramId && entry?.progressionModel);
}

/**
 * Whether a stored future week has any real athlete input. Blank scaffolding
 * that the app materialises for a future session is not a write.
 *
 * @param {any} state
 * @param {number|string} week
 */
export function isTargetWeekTouched(state, week) {
  const stored = state?.weeks?.[String(week)];
  if (!stored || typeof stored !== 'object') return false;
  // Persisted training is nested: week.lifts[day][exercise] = set[].
  const days = stored.lifts;
  if (days && typeof days === 'object' && !Array.isArray(days)) {
    for (const exercises of Object.values(days)) {
      if (!exercises || typeof exercises !== 'object' || Array.isArray(exercises)) continue;
      for (const sets of Object.values(exercises)) {
        if (!Array.isArray(sets)) continue;
        for (const set of sets) {
          if (!set || typeof set !== 'object') continue;
          if (isCompletedSet(set)) return true;
          if (set.failure === true || set.failure === 'true' || set.failure === 1 || set.failure === '1') return true;
          for (const field of ['w', 'r', 'dist', 'sec', 'rir', 'rpe', 'note']) {
            if (set[field] != null && String(set[field]).trim() !== '') return true;
          }
        }
      }
    }
  }
  for (const status of Object.values(stored.sessionStatus || {})) {
    if (status && status !== 'not_started') return true;
  }
  for (const summary of Object.values(stored.sessionSummary || {})) {
    if (summary && (summary.finishedAt || Number(summary.completedSets) > 0 || Number(summary.plannedSets) > 0)) {
      return true;
    }
  }
  for (const day of Object.values(stored.liftMeta || {})) {
    for (const meta of Object.values(/** @type {any} */ (day) || {})) {
      if (meta && /** @type {any} */ (meta).plannedSets != null) return true;
    }
  }
  return false;
}

/**
 * @param {any} model block review model
 * @param {{program:any, state:any, todayISO?:string}} context
 * @returns {{eligible:boolean, reason:string, nextWeek:number|null,
 *   summary:string, lifts:Array<any>, planned?:number, logged?:number}}
 */
export function evaluateLighterWeek(model, { program, state, todayISO } = /** @type {any} */ ({})) {
  const no = (reason, extra = {}) => ({
    eligible: false, reason, nextWeek: null, summary: '', lifts: [], ...extra,
  });
  if (!model || !program || !state) return no('unavailable');
  if (program.id !== state.activeProgramId) return no('not-active');
  const editable = Array.isArray(state.customPrograms)
    && state.customPrograms.some((entry) => entry?.id === program.id);
  let blocked = '';
  if (!editable) blocked = 'catalogue-plan';
  else if (program.archived) blocked = 'archived-plan';
  else if (specialised(program, state)) blocked = 'specialized-plan';

  const today = localDayKey(todayISO || new Date());
  if (!today) return no('unavailable');

  const schedule = model.schedule;
  if (!schedule || schedule.status !== 'complete' || !Array.isArray(schedule.rows)) return no('schedule');

  // Planned deload opportunities are not attendance evidence. Excluding them
  // can only remove weeks, never manufacture the three the rule requires.
  const rows = schedule.rows.filter((row) =>
    !knownDeload(program.weeklyVolModifiers?.[String(row.weekNumber)]));
  const planned = rows.length;
  const logged = rows.filter((row) => row.status === 'finished' || row.status === 'logged').length;
  if (planned < MIN_PLANNED) return no('planned');
  const finished = rows.filter((row) => row.status === 'finished' && row.explicitFinished === true);
  const finishedIds = new Set(finished.map((row) =>
    row.activityId || `${row.weekNumber}|${row.dateISO || ''}|${row.day || ''}`));
  const finishedWeeks = new Set(finished.map((row) => row.weekNumber));
  if (finishedIds.size < MIN_FINISHED || finishedWeeks.size < MIN_WEEKS) return no('attendance');
  if (logged / planned < MIN_COVERAGE) return no('coverage');

  const currentWeek = Number.parseInt(String(state.currentWeek), 10);
  const totalWeeks = Number(program.durationWeeks || program.totalWeeks) || 12;
  if (!Number.isInteger(currentWeek) || currentWeek < 1) return no('target-week');
  const nextWeek = currentWeek + 1;
  if (nextWeek > totalWeeks) return no('target-week');

  const candidates = Array.isArray(model.liftCohorts)
    ? model.liftCohorts
    : (model.comparisons || []).map((row) => ({
      ...row,
      dates: [...(row.earlier?.dates || []), ...(row.later?.dates || [])],
    }));
  /** @type {Map<string, any>} */
  const qualifying = new Map();
  for (const cohort of candidates) {
    const dates = (cohort.dates || [])
      .filter((entry) => entry?.date && Number.isFinite(entry.estimate))
      .sort((a, b) => a.date.localeCompare(b.date));
    if (dates.length < 4) continue;
    const latest = dates.slice(-4);
    const span = daysBetween(latest[0].date, latest[3].date);
    if (span == null || span < WINDOW_DAYS[0] || span > WINDOW_DAYS[1]) continue;
    if (latest.some((entry) => entry.explicit !== true
      || entry.partial === true
      || entry.planned === false
      || entry.prescriptionMatches === false)) continue;
    const partialDates = Array.isArray(cohort.partialDates) ? cohort.partialDates : [];
    if (partialDates.some((date) => date >= latest[0].date && date <= latest[3].date)) continue;
    if (latest.some((entry) => !Number.isFinite(entry.plannedSets)
      || !Number.isFinite(entry.workingSets)
      || entry.workingSets !== entry.plannedSets)) continue;
    if (new Set(latest.map((entry) => entry.plannedSets)).size !== 1) continue;

    const baseline = mean([latest[0].estimate, latest[1].estimate]);
    const recent = mean([latest[2].estimate, latest[3].estimate]);
    const cutoff = Math.max(1, baseline * 0.05);
    if (!(recent <= baseline - cutoff)) continue;
    if (!(latest[2].estimate <= baseline - cutoff && latest[3].estimate <= baseline - cutoff)) continue;

    const recentOccurrences = latest.slice(2);
    const effortOk = recentOccurrences.every((entry) => {
      const ratings = entry?.ratings;
      if (!ratings) return false;
      const eligible = Number(ratings.eligible || 0);
      const rated = Number(ratings.rated || 0);
      const hard = Number(ratings.hard || 0);
      return rated >= 2 && rated >= Math.ceil(eligible / 2) && hard >= Math.ceil(rated / 2);
    });
    if (!effortOk) continue;

    const hard = recentOccurrences.reduce((sum, entry) => sum + Number(entry?.ratings?.hard || 0), 0);
    const rated = recentOccurrences.reduce((sum, entry) => sum + Number(entry?.ratings?.rated || 0), 0);
    const candidate = {
      exerciseId: cohort.exerciseId,
      exercise: cohort.exercise,
      baseline,
      recent,
      decline: baseline - recent,
      hard,
      rated,
      plannedSets: latest[0].plannedSets,
      latestActivityId: recentOccurrences[1]?.activityId || null,
      cohortKey: cohort.cohortKey,
      day: cohort.day,
      dayIndex: cohort.dayIndex,
      liftIndex: cohort.liftIndex,
    };
    // TI4 evaluates every qualifying cohort independently; one canonical lift
    // still appears once. Greater unrounded decline and then programme order
    // choose between two programme days.
    const existing = qualifying.get(candidate.exerciseId);
    if (!existing || candidate.decline > existing.decline
      || (candidate.decline === existing.decline
        && (candidate.dayIndex < existing.dayIndex
          || (candidate.dayIndex === existing.dayIndex && candidate.liftIndex < existing.liftIndex)))) {
      qualifying.set(candidate.exerciseId, candidate);
    }
  }

  const lifts = [...qualifying.values()].sort((a, b) =>
    a.dayIndex - b.dayIndex || a.liftIndex - b.liftIndex || a.exerciseId.localeCompare(b.exerciseId));
  const distinct = new Set(lifts.map((lift) => lift.exerciseId)).size;
  const evidence = {
    nextWeek,
    summary: `${distinct} lifts had lower estimates and repeated hard sets in recent workouts.`,
    lifts,
    planned,
    logged,
  };
  if (distinct < MIN_LIFTS) return no('evidence', { ...evidence, summary: '', lifts: [] });
  if (blocked) return no(blocked, evidence);

  // The target must be the untouched upcoming programme week on the current
  // activation, resolved from the same anchor the plan uses.
  const activationId = state.activeActivationId
    || (Array.isArray(state.activations) ? state.activations[0]?.id : null);
  const activation = Array.isArray(state.activations)
    ? state.activations.find((record) => record?.id === activationId)
    : null;
  if (!activation || activation.programId !== program.id) return no('activation', evidence);
  const startWeek = Math.max(1, Number.parseInt(String(activation.startWeek), 10) || 1);
  const anchor = startOfProgramWeek(localDayKey(activation.startedAt));
  if (!anchor) return no('schedule', evidence);

  const currentStart = startOfProgramWeek(localDayKey(state.weekStartedAt));
  let targetStart = null;
  if (currentStart) {
    const diff = daysBetween(anchor, currentStart);
    if (diff == null || diff < 0 || diff % 7 !== 0) return no('schedule', evidence);
    if (startWeek + diff / 7 !== currentWeek) return no('schedule', evidence);
    targetStart = addDaysISO(currentStart, 7);
  } else {
    targetStart = addDaysISO(anchor, (nextWeek - startWeek) * 7);
  }
  if (!targetStart || targetStart <= today) return no('target-week', evidence);

  const currentModifier = program.weeklyVolModifiers?.[String(currentWeek)];
  const targetModifier = program.weeklyVolModifiers?.[String(nextWeek)];
  if (!targetModifier || typeof targetModifier !== 'object') return no('target-modifier', evidence);
  if (isDeloadWeek(targetModifier)) return no('already-deload', evidence);
  if (isDeloadWeek(currentModifier)) return no('current-deload', evidence);

  const stored = state.weeks?.[String(nextWeek)];
  if (stored) {
    if (stored.activationId && stored.activationId !== activation.id) return no('activation', evidence);
    if (stored.programId && stored.programId !== program.id) return no('activation', evidence);
    for (const value of Object.values(stored.dates || {})) {
      const date = localDayKey(value);
      if (date && startOfProgramWeek(date) !== targetStart) return no('schedule', evidence);
    }
    if (isTargetWeekTouched(state, nextWeek)) return no('touched-week', evidence);
  }

  return { eligible: true, reason: '', ...evidence };
}
