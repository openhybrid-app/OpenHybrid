// @ts-check
// =============================================================================
// HOME STRENGTH INSIGHT (js/home/strength-insight.js)
//
// TI1's shared evidence now drives ONE coaching action for Home and the live
// Week in Review slot. The selector is pure: it reads the current activation,
// the authored plan and dated recorded work, then returns one action with its
// exact evidence and an existing route. Safety warnings stay with their owners.
//
// Priority: planned deload → return after >21 days → missed planned strength
// sessions → repeated effort near failure → repeated rep misses. Incomplete,
// stale, contradictory or ambiguous evidence yields no candidate.
// =============================================================================
import { getProgramById } from '../state.js';
import { getWeekModifier } from '../schema.js';
import { dayBlueprintForWeek } from '../programs/week-overrides.js';
import { resolveEffectiveDay } from '../coaching/effective-day.js';
import { resolveProgramPhase, isDeloadLabel } from '../programs/phase.js';
import {
  computeDiagnosticForLift, liftTarget, repGoalFromTarget, progressionEffortReading,
} from '../engine.js';
import {
  evaluateEffortTarget, normalizeEffortTarget, progressionReturnStage,
} from '../workout/adaptive-progression.js';
import { resolveExerciseSetupContext } from '../workout/exercise-setups.js';
import { recoverySignalForState } from '../workout/recovery-context.js';
import {
  EXERCISE_HISTORY_SCOPE, exercisePerformanceHistory,
} from '../workout/exercise-history.js';
import { buildActivityHistory } from '../activities/model.js';
import { isOneOffWeek } from '../workout/one-off-session.js';
import {
  addDaysISO, daysBetween, localDayKey, startOfProgramWeek, todayKey,
} from '../dates.js';
import { isValidWorkingSet } from '../set-utils.js';
import { plural } from '../util.js';
import { recommendationForLift, recommendationStallSummary } from '../progression/service.js';
import { hasCanonicalPlan } from '../progression/canonical-plan.js';

const MISSED_WINDOW_DAYS = 14;
const EFFORT_WINDOW_DAYS = 21;
const WEEK_HORIZON_DAYS = 7;
const EFFORT_MIN_RATED = 2;
const EFFORT_MIN_LOW = 2;

/**
 * A planned deload week is labelled "Deload week". Conditional labels such as
 * "Deload if stalling — reset 10%" describe a rule, not this week's intent.
 * @param {unknown} label
 */
export function isDeloadWeek(label) {
  return isDeloadLabel(label);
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

/** @param {any} blueprint */
function plannedLiftsForBlueprint(blueprint) {
  const lifts = blueprint?.lifts;
  if (!Array.isArray(lifts)) return [];
  return lifts.map(liftNameOf).filter(Boolean);
}

/** @param {any} program @param {string} day @param {string|number|null} [weekNumber] */
function plannedLiftsFor(program, day, weekNumber = null) {
  const blueprint = weekNumber != null
    ? dayBlueprintForWeek(program, weekNumber, day)
    : program?.days?.[day];
  return plannedLiftsForBlueprint(blueprint);
}

/** @param {any} program @param {string|number} weekNumber @param {string} day */
function plannedLiftsBlueprintDesc(program, weekNumber, day) {
  return (dayBlueprintForWeek(program, weekNumber, day) || program?.days?.[day])?.desc;
}

/** @param {any} program */
function totalWeeksOf(program) {
  return Number(program?.durationWeeks || program?.totalWeeks) || 12;
}

/** @param {any} state @param {string} activationId */
function activationStartWeek(state, activationId) {
  const activation = Array.isArray(state?.activations)
    ? state.activations.find((record) => record?.id === activationId)
    : null;
  const start = Number(activation?.startWeek);
  return Number.isInteger(start) && start > 0 ? start : 1;
}

/**
 * The current program-week anchor. The app stamps `weekStartedAt` as the
 * Monday of the active program week; a legacy state without it cannot support
 * a trustworthy past-opportunity window.
 * @param {any} state @param {string} today
 */
function programWeekContext(state, today) {
  const explicit = localDayKey(state?.weekStartedAt);
  const anchor = startOfProgramWeek(explicit || today);
  const current = Number.parseInt(String(state?.currentWeek), 10);
  if (!anchor || !Number.isInteger(current) || current < 1 || !explicit) return null;
  return { anchor, current };
}

/** @param {{anchor:string,current:number}} context @param {string} date */
function weekNumberForDate(context, date) {
  const start = startOfProgramWeek(date);
  if (!start) return null;
  const diff = daysBetween(context.anchor, start);
  if (diff == null || diff % 7 !== 0) return null;
  return context.current + diff / 7;
}

/**
 * One calendar date can only own one planned strength session. A move target
 * that collides with another planned date is an ambiguous schedule; the caller
 * suppresses rather than counting a slot twice.
 * @param {any} state
 * @param {any} program
 * @param {string} date
 * @returns {{ ambiguous:boolean, planned:{day:string, blueprint:any, lifts:string[]}|null }}
 */
function scheduledStrengthPlan(state, program, date, todayISO = null) {
  const key = localDayKey(date);
  if (!key) return { ambiguous: true, planned: null };
  let effective;
  try {
    // Planned slot lookup only needs program/calendar facts, not the full
    // stored-history index — avoids O(history) scans per candidate date.
    effective = resolveEffectiveDay({
      state, program, dateISO: key, todayISO: todayISO || key, includeHistory: false,
    });
  } catch {
    return { ambiguous: true, planned: null };
  }
  // Effective-day resolves week overrides, moves/skips, rotation and the
  // program week together. One-off/manual/activity-only rows are not a
  // planned strength occurrence of the program.
  const gymItems = (effective.items || []).filter((item) =>
    ['planned', 'in_progress', 'completed', 'unfinished_carryover'].includes(item.state)
    && item.kind?.hasGym
    && !['one-off', 'manual-activity', 'activity-only'].includes(item.source)
    && item.weekKey != null);
  if (gymItems.length > 1) return { ambiguous: true, planned: null };
  if (!gymItems.length) return { ambiguous: false, planned: null };
  const item = gymItems[0];
  const blueprint = item.blueprint || dayBlueprintForWeek(program, item.weekKey, item.day);
  const lifts = plannedLiftsForBlueprint(blueprint);
  if (!lifts.length) return { ambiguous: false, planned: null };
  return {
    ambiguous: false,
    planned: { day: item.day, blueprint, lifts },
  };
}

/**
 * A stored week that disagrees with the current activation/program makes the
 * schedule untrustworthy. Missing stamps stay legacy-compatible; conflicting
 * ones fail closed.
 * @param {any} state
 * @param {string|number} weekNumber
 * @param {string} activationId
 * @param {string} programId
 */
function weekIdentityConflict(state, weekNumber, activationId, programId) {
  const week = state?.weeks?.[String(weekNumber)];
  if (!week || typeof week !== 'object') return false;
  if (week.activationId && week.activationId !== activationId) return true;
  if (week.programId && week.programId !== programId) return true;
  return false;
}

/** Dated strength activities in the current run, excluding one-off/imported work. */
function strengthActivityRows(state, activationId, programId) {
  let rows = [];
  try { rows = buildActivityHistory(state, { programLookup: getProgramById }); } catch { return []; }
  return rows.filter((row) => {
    if (row.kind !== 'strength' || row.activationId !== activationId) return false;
    if (row.origin !== 'app' || !(Number(row.workingSets) > 0) || !row.localDate) return false;
    const week = state?.weeks?.[row.week];
    if (!week || isOneOffWeek(week) || week.source) return false;
    if (programId && week.programId && week.programId !== programId) return false;
    return true;
  });
}

/** @param {any[]} rows @param {string} activityId */
function activityExists(rows, activityId) {
  return !!activityId && rows.some((row) => row.id === activityId);
}

/** @param {any} state @param {any} row @param {string} activationId @param {string} programId */
function comparableWeek(state, row, activationId, programId) {
  if (!row || row.activationId !== activationId) return false;
  if (programId && row.programId && row.programId !== programId) return false;
  const week = state?.weeks?.[row.weekKey];
  if (!week || isOneOffWeek(week) || week.source) return false;
  if (week.activationId && week.activationId !== activationId) return false;
  if (programId && week.programId && week.programId !== programId) return false;
  return true;
}

/** @param {unknown} date */
function nextDate(date) {
  return addDaysISO(String(date || ''), 1);
}

/** @param {any[]} rows */
function effortDates(rows) {
  const grouped = new Map();
  for (const row of rows) {
    if (!grouped.has(row.date)) grouped.set(row.date, []);
    grouped.get(row.date).push(row);
  }
  return [...grouped.entries()]
    .sort((a, b) => String(b[0]).localeCompare(String(a[0])))
    .map(([date, entries]) => ({ date, entries }));
}

/**
 * One performance's explicit effort coverage. A lone near-failure rating is not
 * repeated hard effort: each occurrence needs at least two low-RIR ratings and
 * at least half of its logged working sets rated.
 * @param {any} row
 */
function effortOccurrence(row) {
  const sets = Array.isArray(row?.workingSets) ? row.workingSets : [];
  let rated = 0;
  let low = 0;
  for (const set of sets) {
    const reading = progressionEffortReading(set);
    if (!reading.rated) continue;
    rated += 1;
    if (reading.rir <= 1) low += 1;
  }
  if (!sets.length || rated < EFFORT_MIN_RATED || low < EFFORT_MIN_LOW) return null;
  if (rated * 2 < sets.length || low * 2 < rated) return null;
  return { rated, low, working: sets.length };
}

/**
 * A planned occurrence of the same exercise between the newer evidence and the
 * destination means this pair has already had its turn. Unchanged evidence must
 * not follow the athlete to a later exercise slot.
 * @param {any} state
 * @param {any} program
 * @param {string} afterDate
 * @param {string} beforeDate
 * @param {string} lift
 */
function hasInterveningPlannedLift(state, program, afterDate, beforeDate, lift) {
  let cursor = nextDate(afterDate);
  while (cursor && cursor < beforeDate) {
    const plan = scheduledStrengthPlan(state, program, cursor, beforeDate);
    if (plan.ambiguous || plan.planned?.lifts.includes(lift)) return true;
    cursor = nextDate(cursor);
  }
  return false;
}

/** @param {any} state @param {any} program @param {string} day @param {string|number} weekNumber @param {string} lift @param {string} destinationDate @param {any[]} activities */
function repMissForLift(state, program, day, weekNumber, lift, destinationDate, activities, recoverySignal = null) {
  const weekKey = String(weekNumber);
  const modifier = getWeekModifier(program, weekNumber);
  const blueprint = dayBlueprintForWeek(program, weekNumber, day) || program?.days?.[day];
  const target = liftTarget(blueprint?.desc, lift, modifier, {
    program, week: weekNumber, dayKey: day, state,
  });
  const repTarget = Number(repGoalFromTarget(target?.reps)) || 0;
  try {
    /** @type {any} */
    let miss = null;
    if (hasCanonicalPlan(program)) {
      const recResult = recommendationForLift(state, program, {
        weekKey, dayKey: day, liftName: lift,
        sessionDate: destinationDate, unit: state.settings?.weightUnit === 'lbs' ? 'lbs' : 'kg',
        recoverySignal,
      });
      const summary = recResult.ok && recResult.recommendation
        ? recommendationStallSummary(recResult.recommendation, target, lift, { surface: 'home' })
        : null;
      if (summary) miss = { ...summary, source: recResult.recommendation };
    } else {
      const diagnostic = computeDiagnosticForLift(weekKey, day, lift, repTarget, {
        program, target, date: destinationDate, recoverySignal,
      });
      const decision = diagnostic?.ti1Decision || diagnostic?.adaptiveDecision;
      const repeated = decision?.reasonCode === 'repeated-miss'
        || ['review-volume', 'reduce-load'].includes(diagnostic?.adaptiveDecision?.outcome);
      if (diagnostic?.isStalled && repeated) {
        const decisionMode = decision?.mode
          || (target?.mode === 'time' || (Number(target?.sec) || 0) > 0 ? 'time'
            : target?.mode === 'distance' || (Number(target?.dist) || 0) > 0 ? 'distance' : 'reps');
        const targetUnit = decisionMode === 'time' ? 'sec' : decisionMode === 'distance' ? 'm' : 'reps';
        const parsedNumbers = String(target?.reps ?? '').match(/\d+(?:\.\d+)?/g) || [];
        const threshold = decision?.evidence?.threshold
          ?? (decisionMode === 'time' ? (Number(target?.sec) || repTarget)
            : decisionMode === 'distance' ? (Number(target?.dist) || Number(parsedNumbers[0]) || repTarget) : repTarget);
        miss = { threshold, unit: targetUnit, sessions: 3, message: `${lift} missed ${threshold} ${targetUnit} in 3 comparable workouts.` };
      }
    }
    if (!miss) return null;
    const latestRow = exercisePerformanceHistory(state, lift, {
      scope: EXERCISE_HISTORY_SCOPE.ACTIVATION,
      activationId: state.activeActivationId,
      days: [day],
      setupId: resolveExerciseSetupContext(state, lift).id,
      beforeDate: destinationDate,
      exclude: { weekKey, day },
    })[0];
    const activityId = latestRow?.activityId || miss.source?.evidence?.latest?.activityId;
    if (!activityId || !activityExists(activities, activityId)) return null;
    return {
      kind: 'miss',
      action: 'Review the sets that missed your target.',
      evidence: miss.message,
      linkLabel: 'View latest workout',
      link: { action: 'open-activity-detail', activityId },
      tone: 'coaching',
      exercise: lift,
    };
  } catch {
    return null;
  }
}

/**
 * Select the one coaching action for a planned strength destination.
 *
 * @param {any} state
 * @param {{
 *   program:any,
 *   destination:{date:string,day:string,weekKey:string|number,weekNumber?:number,activationId?:string,programId?:string},
 *   today?:string,
 *   surface?:'home'|'week'
 * }} input
 * @returns {any|null}
 */
export function selectCoachingAction(state, input = /** @type {any} */ ({})) {
  try {
    const program = input.program;
    const destination = input.destination;
    const date = localDayKey(destination?.date);
    const day = String(destination?.day || '');
    if (!state || !program || !date || !day) return null;
    const today = localDayKey(input.today) || todayKey();
    const weekNumber = Number.parseInt(String(destination?.weekNumber ?? destination?.weekKey), 10);
    const totalWeeks = totalWeeksOf(program);
    if (!Number.isInteger(weekNumber) || weekNumber < 1 || weekNumber > totalWeeks) return null;
    const lifts = plannedLiftsFor(program, day, weekNumber);
    if (!lifts.length) return null;
    const activationId = destination?.activationId || state.activeActivationId;
    const programId = destination?.programId || state.activeProgramId || program.id || null;
    if (!activationId || !programId) return null;
    if (state.activeActivationId && destination?.activationId
      && destination.activationId !== state.activeActivationId) return null;
    if (state.activeProgramId && destination?.programId
      && destination.programId !== state.activeProgramId) return null;
    if (program.id && programId && program.id !== programId) return null;
    const currentWeekNumber = Number.parseInt(String(state.currentWeek), 10);
    if (Number.isInteger(currentWeekNumber)
      && weekIdentityConflict(state, currentWeekNumber, activationId, programId)) return null;
    if (weekIdentityConflict(state, weekNumber, activationId, programId)) return null;
    const activities = strengthActivityRows(state, activationId, programId);
    const recoverySignal = recoverySignalForState(state, { todayISO: today, program });

    // 1. Canonical phase deload (label/flag/applied/custom); a conditional
    // "Deload if…" rule is not this week's intent.
    if (resolveProgramPhase(program, weekNumber, state).isDeload) {
      return {
        kind: 'deload',
        action: 'Follow your planned deload.',
        evidence: `Week ${weekNumber} already has lighter work scheduled.`,
        linkLabel: `View week ${weekNumber}`,
        link: { action: 'open-program-detail', programId, week: weekNumber },
        tone: 'coaching',
      };
    }

    // 2. Graduated return after 14+ days without a completed working set:
    // ease back into the plan for 14–41 days, then choose a starting load.
    // No cliff between adjacent days (for example 21 vs 22).
    const previous = activities
      .filter((row) => row.localDate < date && row.localDate <= today)
      .sort((a, b) => b.localDate.localeCompare(a.localDate))[0];
    if (previous) {
      const age = daysBetween(previous.localDate, date);
      const returnStage = age != null && age > 0 ? progressionReturnStage(age) : 'normal';
      if (returnStage !== 'normal' && activityExists(activities, previous.id)) {
        return {
          kind: 'return',
          action: returnStage === 'restart'
            ? 'Choose a starting load when you warm up.'
            : 'Ease back into this plan.',
          evidence: `Last strength workout in this plan was ${age} days ago.`,
          linkLabel: 'View last workout',
          link: { action: 'open-activity-detail', activityId: previous.id },
          tone: 'coaching',
          returnStage,
        };
      }
    }

    // 3. Missed planned strength sessions in the prior 14 calendar days.
    const context = programWeekContext(state, today);
    if (context) {
      const startWeek = activationStartWeek(state, activationId);
      const start = addDaysISO(today, -MISSED_WINDOW_DAYS);
      const end = addDaysISO(today, -1);
      const loggedDates = new Set(activities.map((row) => row.localDate));
      const opportunities = [];
      let ambiguous = false;
      if (start && end) {
        for (let cursor = start; cursor <= end; cursor = nextDate(cursor)) {
          const scheduled = scheduledStrengthPlan(state, program, cursor, today);
          if (scheduled.ambiguous) { ambiguous = true; break; }
          if (!scheduled.planned) continue;
          const number = weekNumberForDate(context, cursor);
          if (number == null || number > context.current) { ambiguous = true; break; }
          if (number < startWeek) continue;
          if (weekIdentityConflict(state, number, activationId, programId)) {
            ambiguous = true;
            break;
          }
          opportunities.push({
            date: cursor,
            weekNumber: number,
            missed: !loggedDates.has(cursor),
          });
        }
      }
      const missed = opportunities.filter((entry) => entry.missed).length;
      const latest = opportunities[opportunities.length - 1];
      const qualifies = !ambiguous
        && missed >= 2
        && opportunities.length >= 3
        && missed * 2 >= opportunities.length
        && !!latest && latest.missed;
      if (qualifies) {
        // The destination must be the next planned strength occurrence. A
        // logged or unlogged planned slot between the window and the destination
        // means this miss sequence is stale or the destination is not next.
        let intervening = activities.some((row) =>
          row.localDate === date || (row.localDate > end && row.localDate < date));
        if (!intervening) {
          for (let cursor = today; cursor < date; cursor = nextDate(cursor)) {
            const plan = scheduledStrengthPlan(state, program, cursor, today);
            if (plan.ambiguous || plan.planned) { intervening = true; break; }
          }
        }
        if (!intervening) {
          return {
            kind: 'missed',
            action: 'Start with your next planned workout.',
            evidence: `In the past 14 days, ${missed} of ${opportunities.length} scheduled strength sessions had no workout logged.`,
            linkLabel: 'View this week’s plan',
            link: { action: 'open-program-detail', programId, week: weekNumber },
            tone: 'coaching',
          };
        }
      }
    }

    // 4. Repeated effort near failure: the two latest comparable performances,
    // each with enough explicit ratings and at least half of them at <=1 RIR.
    const effortCandidates = [];
    for (let order = 0; order < lifts.length; order++) {
      const lift = lifts[order];
      let rows = [];
      try {
        rows = exercisePerformanceHistory(state, lift, {
          scope: EXERCISE_HISTORY_SCOPE.ACTIVATION,
          activationId,
          days: [day],
          setupId: resolveExerciseSetupContext(state, lift).id,
          beforeDate: date,
          exclude: { weekKey: weekNumber, day },
        });
      } catch {
        continue;
      }
      const usable = rows.filter((row) => {
        if (!row?.date || row.date >= date || row.date > today) return false;
        if (!comparableWeek(state, row, activationId, programId)) return false;
        const week = state?.weeks?.[row.weekKey];
        if (week?.sessionStatus?.[row.day] !== 'finished') return false;
        const age = daysBetween(row.date, today);
        return age != null && age >= 0 && age <= EFFORT_WINDOW_DAYS;
      });
      const groups = effortDates(usable).slice(0, 2);
      if (groups.length < 2 || groups.some((group) => group.entries.length !== 1)) continue;
      const newer = groups[0].entries[0];
      const older = groups[1].entries[0];
      const first = effortOccurrence(newer);
      const second = effortOccurrence(older);
      if (!first || !second) continue;
      if (!activityExists(activities, newer.activityId)) continue;
      if (hasInterveningPlannedLift(state, program, newer.date, date, lift)) continue;
      // A prescribed effort range changes what "near failure" means. If the
      // plan explicitly asks for RIR 0–1, rating those sets 0–1 is adherence,
      // not a reason to hold; only raise the review prompt when both latest
      // performances are actually harder than the prescribed range. Without a
      // prescribed range the existing repeated near-failure rule applies.
      const prescribedTarget = normalizeEffortTarget(liftTarget(
        program?.days?.[day]?.desc,
        lift,
        getWeekModifier(program, weekNumber),
        { program, week: weekNumber, dayKey: day },
      ));
      if (prescribedTarget) {
        const isHarderThanPrescribed = (performance) => {
          const effort = evaluateEffortTarget(performance.workingSets, prescribedTarget);
          return effort.failures > 0 || effort.status === 'harder' || effort.status === 'mixed';
        };
        if (!isHarderThanPrescribed(newer) || !isHarderThanPrescribed(older)) continue;
      }
      const near = first.low + second.low;
      const rated = first.rated + second.rated;
      effortCandidates.push({
        kind: 'effort',
        action: 'Review your effort before adding weight.',
        evidence: `${near} of ${rated} rated sets for ${lift} were within 1 rep of failure across 2 ${plural(2, 'workout')}.`,
        linkLabel: 'View latest workout',
        link: { action: 'open-activity-detail', activityId: newer.activityId },
        tone: 'coaching',
        exercise: lift,
        order,
        near,
      });
    }
    effortCandidates.sort((a, b) => b.near - a.near || a.order - b.order);
    if (effortCandidates.length) return effortCandidates[0];

    // 5. Repeated rep misses from TI1's bounded engine evidence.
    for (const lift of lifts) {
      const miss = repMissForLift(state, program, day, weekNumber, lift, date, activities, recoverySignal);
      if (miss) return miss;
    }
    return null;
  } catch {
    // Coaching is advisory; a calculation failure omits the row and leaves the
    // surrounding Home/Review surface intact.
    return null;
  }
}

/**
 * The next planned strength occurrence after today, for the live Week review.
 * Today's own gym slot must already be finished or absent; otherwise Home owns
 * the upcoming session and the weekly row stays out of its way.
 *
 * @param {any} state
 * @param {any} program
 * @param {string} today
 * @param {{ todayGymFinishedOrAbsent?: boolean }} [options]
 * @returns {any|null}
 */
export function nextPlannedStrengthDestination(state, program, today, { todayGymFinishedOrAbsent = true } = {}) {
  const todayValue = localDayKey(today);
  if (!state || !program || !todayValue) return null;
  const todayPlan = scheduledStrengthPlan(state, program, todayValue, todayValue);
  if (todayPlan.ambiguous) return null;
  if (todayPlan.planned && !todayGymFinishedOrAbsent) return null;
  const context = programWeekContext(state, todayValue);
  if (!context) return null;
  const activationId = state.activeActivationId;
  const programId = state.activeProgramId || program.id || null;
  if (!activationId || !programId) return null;
  if (program.id && program.id !== programId) return null;
  const startWeek = activationStartWeek(state, activationId);
  const totalWeeks = totalWeeksOf(program);
  if (weekIdentityConflict(state, context.current, activationId, programId)) return null;
  for (let offset = 1; offset <= WEEK_HORIZON_DAYS; offset++) {
    const date = addDaysISO(todayValue, offset);
    if (!date) return null;
    const scheduled = scheduledStrengthPlan(state, program, date, todayValue);
    if (scheduled.ambiguous) return null;
    if (!scheduled.planned) continue;
    const weekNumber = weekNumberForDate(context, date);
    if (!Number.isInteger(weekNumber) || weekNumber < startWeek || weekNumber > totalWeeks) return null;
    if (weekIdentityConflict(state, weekNumber, activationId, programId)) return null;
    return {
      date,
      day: scheduled.planned.day,
      weekKey: String(weekNumber),
      weekNumber,
      activationId,
      programId,
    };
  }
  return null;
}

/** @param {any} state */
function homeProgram(state) {
  return getProgramById(state?.activeProgramId);
}

/** @param {any} state @param {any} model @param {{safetyActive?:boolean,selectedDay?:string,scheduledDay?:string,today?:string,disposition?:any,effectiveDay?:any}} [options] */
export function buildStrengthInsight(state, model, options = {}) {
  if (options.safetyActive) return null;
  if (model?.rec?.badge === 'Session Done') return null;
  // Shared disposition owns the day's action. When it says rest/done/history/
  // active/one-off, a separate missed/return/effort prompt must not compete.
  const disp = options.disposition || model?.disposition || null;
  if (disp && ['rest', 'done', 'historical', 'in-progress', 'one-off'].includes(disp.mode)) return null;
  const day = String(options.selectedDay || '');
  if (!day) return null;
  // Home must be showing Today's real scheduled day. A moved-away weekday plan
  // still exists in the program, but it is not today's session.
  if (Object.prototype.hasOwnProperty.call(options, 'scheduledDay')
    && options.scheduledDay !== day) return null;
  const program = homeProgram(state);
  if (!program) return null;
  const weekKey = String(state?.currentWeek || '1');
  const weekNumber = Number.parseInt(weekKey, 10);
  if (!Number.isInteger(weekNumber) || weekNumber < 1 || weekNumber > totalWeeksOf(program)) return null;
  const lifts = plannedLiftsFor(program, day, weekNumber);
  if (!lifts.length) return null;
  const today = localDayKey(options.today) || todayKey();
  const weekData = state?.weeks?.[weekKey];
  if (weekData?.sessionStatus?.[day] === 'in_progress' || weekData?.sessionStatus?.[day] === 'finished') return null;
  const todaySets = weekData?.lifts?.[day] || {};
  if (Object.values(todaySets).some((sets) =>
    Array.isArray(sets) && sets.some((set) => isValidWorkingSet(set)))) return null;
  const activationId = weekData?.activationId || state.activeActivationId;
  const programId = weekData?.programId || state.activeProgramId || program.id;
  if (!activationId || !programId) return null;
  if (weekData?.activationId && state.activeActivationId
    && weekData.activationId !== state.activeActivationId) return null;
  if (weekData?.programId && state.activeProgramId
    && weekData.programId !== state.activeProgramId) return null;
  return selectCoachingAction(state, {
    program,
    destination: {
      date: today,
      day,
      weekKey,
      weekNumber,
      activationId,
      programId,
    },
    today,
    surface: 'home',
  });
}

/**
 * A safety warning owns the line. Otherwise a grounded coaching action replaces
 * a neutral/positive generic insight; if there is no candidate, the prior
 * generic precedence remains intact.
 * @param {any} topInsight
 * @param {any} coaching
 * @param {{ safetyActive?: boolean }} [options]
 */
export function chooseHomeInsight(topInsight, coaching, { safetyActive = false } = {}) {
  if (safetyActive) return topInsight || null;
  if (topInsight && (topInsight.tone === 'warning' || topInsight.tone === 'caution')) return topInsight;
  return coaching || topInsight || null;
}
