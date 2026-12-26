// @ts-check
// =============================================================================
// EFFECTIVE DAY RESOLUTION (js/coaching/effective-day.js)
//
// One pure, deterministic, read-only model for "what actually exists on this
// calendar date?" It composes the existing canonical owners rather than
// re-deriving their facts:
//   • programs/plan-dates.js      — program week anchor for a date
//   • programs/week-overrides.js  — effective day blueprint for that week
//   • programs/phase.js           — canonical phase/deload truth
//   • schedule/week.js + adaptive   — stamped moves/skips/rotation
//   • workout/planned-session.js    — kind/label
//   • workout/completion-policy.js  — completion state for each session
//   • workout/one-off-session.js    — independent one-off sessions
//   • workout/session-status.js     — explicit lifecycle
//   • analytics/weekly-aggregate.js — dated stored slots not in the active week
//
// A day can contain ZERO, ONE OR MULTIPLE sessions/activities. This module
// never collapses the day to one boolean and never mutates state.
// =============================================================================
import { addDaysISO, daysBetween, localDayKey, startOfProgramWeek, todayKey } from '../dates.js';
import {
  activeActivation, isBeforeActivationPlanStart, programWeekStartISO,
} from '../programs/plan-dates.js';
import { dayBlueprintForWeek } from '../programs/week-overrides.js';
import { resolveProgramPhase } from '../programs/phase.js';
import {
  SCHEDULE_DAYS, defaultDateFor, isDaySkipped, weekMoves,
} from '../schedule/week.js';
import { readSchedulePreferences, rotatedSlotDates } from '../schedule/adaptive.js';
import { classifyPlannedSession, strengthSessionTitle } from '../workout/planned-session.js';
import { evaluateSessionCompletion } from '../workout/completion-policy.js';
import { manualActivities } from '../activities/manual-activities.js';
import { activityTypeDefinition, normalizeActivityType } from '../activities/classification.js';
import { isOneOffWeek } from '../workout/one-off-session.js';
import { explicitSessionStatus, SESSION_STATUS } from '../workout/session-status.js';
import { indexSlotsByDate } from '../analytics/weekly-aggregate.js';

export const EFFECTIVE_DAY_DAYS = Object.freeze(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']);
const DAY_INDEX = Object.freeze(Object.fromEntries(EFFECTIVE_DAY_DAYS.map((day, i) => [day, i])));
const WEEKDAY_KEYS = Object.freeze(['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']);

function weekdayKeyFor(dateISO) {
  const key = localDayKey(dateISO);
  if (!key) return null;
  const [y, m, d] = key.split('-').map(Number);
  return WEEKDAY_KEYS[new Date(Date.UTC(y, m - 1, d, 12)).getUTCDay()] || null;
}

function isoWeekdayOf(dateISO) {
  return weekdayKeyFor(dateISO);
}

function uniqueStrings(list) {
  const out = [];
  for (const item of Array.isArray(list) ? list : []) {
    if (typeof item === 'string' && item && !out.includes(item)) out.push(item);
  }
  return out;
}

function safeCompletion(state, program, weekKey, day) {
  try {
    return evaluateSessionCompletion(state, program, String(weekKey), day);
  } catch {
    return null;
  }
}

function statusState(completion, week, day) {
  const explicit = explicitSessionStatus(week, day);
  if (explicit === SESSION_STATUS.FINISHED || completion?.finished) return 'completed';
  if (explicit === SESSION_STATUS.IN_PROGRESS || completion?.anyLogged) return 'in_progress';
  return 'planned';
}

function periodFields(weekData, day, returnPlanActive) {
  const adapted = !!weekData?.sessionAdaptations?.[day]
    || !!weekData?.returnAdjustments?.[day];
  return {
    adapted,
    adaptationKind: weekData?.sessionAdaptations?.[day] ? 'time'
      : weekData?.returnAdjustments?.[day] ? 'return' : null,
    returnAdjusted: !!weekData?.returnAdjustments?.[day] || !!returnPlanActive,
    weekOverrideApplied: false,
  };
}

function slotSignature(item) {
  return `${item.weekKey}:${item.day}:${item.source === 'one-off' ? 'one-off' : 'programme'}`;
}

function resolveProgrammeWeek({ state, program, dateISO }) {
  const duration = Math.max(1, Number.parseInt(String(program?.totalWeeks ?? program?.durationWeeks ?? 12), 10) || 12);
  const activation = activeActivation(state);
  const activationAnchor = activation?.startDate || activation?.startedAt || null;
  const hasAnchor = !!(activationAnchor || state?.weekStartedAt);
  // A stamped numeric week slot owns its real date even if a legacy activation
  // anchor/current-week counter disagree (existing backups/fixtures keep stored
  // logged dates authoritative). Prefer the active numeric week on ties.
  const currentNumeric = String(Math.max(1, parseInt(String(state?.currentWeek || '1'), 10) || 1));
  const numericKeys = Object.keys(state?.weeks || {})
    .filter((key) => /^\d+$/.test(key))
    .sort((a, b) => (a === currentNumeric ? -1 : b === currentNumeric ? 1 : Number(a) - Number(b)));
  for (const key of numericKeys) {
    const weekNumber = Number(key);
    if (weekNumber < 1 || weekNumber > duration) continue;
    const stored = state?.weeks?.[key];
    const dates = stored?.dates && typeof stored.dates === 'object' ? Object.values(stored.dates) : [];
    if (!dates.some((value) => localDayKey(value) === dateISO)) continue;
    const start = startOfProgramWeek(dateISO);
    if (!start) continue;
    return { weekNumber, weekStartISO: start, anchored: true, activation, duration, inProgramme: true };
  }
  if (isBeforeActivationPlanStart(state, dateISO, activation)) {
    // Days before the active run began have no programme slot. Stored history
    // and one-off/manual activities remain factual below; planned sessions
    // cannot be due or missed before activation.
    return {
      weekNumber: null,
      weekStartISO: startOfProgramWeek(dateISO),
      anchored: true,
      activation,
      duration,
      inProgramme: false,
    };
  }
  if (activationAnchor) {
    for (let week = 1; week <= duration; week += 1) {
      const start = programWeekStartISO(state, week, activation || undefined);
      if (!start) continue;
      const end = addDaysISO(start, 6);
      if (dateISO >= start && dateISO <= end) {
        return { weekNumber: week, weekStartISO: start, anchored: true, activation, duration, inProgramme: true };
      }
    }
    // The date falls outside this activation's program duration. Do not map
    // it onto today's display week: historical/future dates outside the run
    // have no program slot (only stored history/one-offs remain factual).
    return {
      weekNumber: null,
      weekStartISO: startOfProgramWeek(dateISO),
      anchored: true,
      activation,
      duration,
      inProgramme: false,
    };
  }
  // Legacy/state-anchored run (or tests without an activation start date):
  // `state.weekStartedAt` is the Monday of `state.currentWeek`.
  if (hasAnchor) {
    const currentWeek = Math.max(1, parseInt(String(state?.currentWeek || '1'), 10) || 1);
    const currentStart = startOfProgramWeek(state.weekStartedAt);
    const dateStart = startOfProgramWeek(dateISO);
    const diffDays = currentStart && dateStart ? daysBetween(currentStart, dateStart) : null;
    if (currentStart && diffDays != null && diffDays % 7 === 0) {
      const weekNumber = currentWeek + diffDays / 7;
      if (weekNumber >= 1 && weekNumber <= duration) {
        return {
          weekNumber,
          weekStartISO: dateStart,
          anchored: true,
          activation,
          duration,
          inProgramme: true,
        };
      }
      return {
        weekNumber: null,
        weekStartISO: dateStart,
        anchored: true,
        activation,
        duration,
        inProgramme: false,
      };
    }
  }
  const currentWeek = Math.max(1, Math.min(duration, Number.parseInt(String(state?.currentWeek || '1'), 10) || 1));
  return {
    weekNumber: currentWeek,
    weekStartISO: startOfProgramWeek(dateISO),
    anchored: false,
    activation,
    duration,
    inProgramme: true,
  };
}
function returnPlanContext(state, weekKey, day) {
  const plan = state?.returnPlan;
  if (!plan || typeof plan !== 'object' || plan.dismissed) return null;
  if (plan.weekKey && String(plan.weekKey) !== String(weekKey)) return null;
  if (plan.sessionDay && plan.sessionDay !== day) return null;
  return plan;
}

/**
 * Resolve every session/activity item that belongs to one calendar date.
 *
 * @param {{
 *   state:any, program?:any, dateISO?:string, todayISO?:string,
 *   days?:string[], index?:any, includeHistory?:boolean,
 * }} input
 */
export function resolveEffectiveDay(input = /** @type {any} */ ({})) {
  const state = input?.state || {};
  const program = input?.program || null;
  const dateISO = localDayKey(input?.dateISO || input?.todayISO || todayKey());
  const todayISO = localDayKey(input?.todayISO || todayKey());
  const days = Array.isArray(input?.days) && input.days.length ? input.days : [...EFFECTIVE_DAY_DAYS];
  const weekday = weekdayKeyFor(dateISO);
  const historical = !!(dateISO && todayISO && dateISO < todayISO);
  const future = !!(dateISO && todayISO && dateISO > todayISO);
  const base = {
    dateISO,
    weekday,
    todayISO,
    historical,
    future,
    items: /** @type {any[]} */ ([]),
    programmeContext: null,
    restInfo: { isRest: true, movedAway: [], skipped: [], notes: [] },
    unknown: [],
  };
  if (!dateISO || !weekday) return base;

  const items = [];
  const restMovedAway = [];
  const skippedNotes = [];
  let programmeContext = null;

  if (program) {
    const { weekNumber, weekStartISO, anchored, activation, duration, inProgramme } = resolveProgrammeWeek({ state, program, dateISO });
    const weekKey = inProgramme && weekNumber != null ? String(weekNumber) : null;
    const phase = weekKey ? resolveProgramPhase(program, weekKey, state) : null;
    const weekData = weekKey ? (state?.weeks?.[weekKey] || null) : null;
    const weekStartForSlots = anchored ? weekStartISO : startOfProgramWeek(dateISO);
    const scheduleKeys = weekKey ? uniqueStrings([
      startOfProgramWeek(dateISO),
      weekStartForSlots,
      programWeekStartISO(state, weekNumber, activation || undefined),
    ]) : [];
    const prefs = readSchedulePreferences(state);
    let rotation = { weekStart: weekStartForSlots, assignments: {} };
    if (weekKey) {
      try {
        rotation = rotatedSlotDates({ state, program, weekNumber, prefs });
      } catch { /* fallback to authored weekdays */ }
    }

    programmeContext = {
      activationId: state?.activeActivationId || null,
      programId: program?.id || state?.activeProgramId || null,
      weekNumber,
      weekKey,
      weekStartISO: weekStartForSlots,
      phase,
      isDeload: phase?.isDeload === true,
      deloadSource: phase?.source || 'none',
      anchored,
      inProgramme,
      duration,
      scheduleKeys,
      preferences: prefs,
    };

    for (const day of (weekKey ? days : [])) {
      if (!EFFECTIVE_DAY_DAYS.includes(day)) continue;
      const blueprint = dayBlueprintForWeek(program, weekKey, day) || {};
      const kind = classifyPlannedSession(blueprint);
      // Effective week blueprint is authoritative: an overridden rest day has
      // no planned session even if the base template had one.
      if (kind.isRest) continue;

      const dateForDay = (targetDay) => {
        const baseDate = defaultDateFor(weekStartForSlots, targetDay);
        return baseDate || null;
      };
      const assignmentDate = rotation?.assignments?.[day]?.date || null;
      const rotatedDay = assignmentDate ? isoWeekdayOf(assignmentDate) : day;
      const targetDay = EFFECTIVE_DAY_DAYS.includes(rotatedDay) ? rotatedDay : day;

      // Explicit user-scheduled moves/skips win over rotation/default when the
      // stamp belongs to this activation/program (existing week.js owners).
      let skipped = false;
      let movedTo = null;
      for (const key of scheduleKeys) {
        if (!key) continue;
        if (isDaySkipped(state, day, key)) skipped = true;
        const moves = weekMoves(state, key);
        if (moves[day]) movedTo = moves[day];
      }
      const baseDate = dateForDay(day);
      const rotatedDate = dateForDay(targetDay);
      const effectiveDate = movedTo || rotatedDate;
      const weekOverrideApplied = !!(program?.weekOverrides?.[weekKey]?.days?.[day]);
      const title = String(blueprint.title || kind.label || day);
      const returnPlan = returnPlanContext(state, weekKey, day);
      const fields = periodFields(weekData, day, !!returnPlan);
      fields.weekOverrideApplied = weekOverrideApplied;

      const common = {
        weekKey,
        day,
        originDateISO: baseDate,
        title,
        kind,
        blueprint,
        lifts: Array.isArray(blueprint.lifts) ? blueprint.lifts : [],
        runs: blueprint.runs || '',
        fields,
        identity: {
          activationId: weekData?.activationId || state?.activeActivationId || null,
          programId: weekData?.programId || program?.id || state?.activeProgramId || null,
          slotDay: day,
          oneOffKey: null,
          sessionId: null,
        },
      };

      if (skipped) {
        if (effectiveDate === dateISO) {
          const item = {
            ...common,
            id: `skipped:${weekKey}:${day}`,
            sessionKey: `${weekKey}:${day}`,
            dateISO,
            carryover: false,
            source: 'skipped',
            state: 'skipped',
            completion: null,
            schedule: { moved: false, movedFrom: null, movedTo: null, fixed: kind.hasRun, skip: true },
          };
          items.push(item);
          skippedNotes.push({ slot: day, title, dateISO });
        }
        continue;
      }

      if (movedTo) {
        if (movedTo === dateISO) {
          const completion = safeCompletion(state, program, weekKey, day);
          const stateValue = statusState(completion, weekData, day);
          items.push({
            ...common,
            id: `moved-in:${weekKey}:${day}`,
            sessionKey: `${weekKey}:${day}`,
            dateISO,
            carryover: false,
            source: 'moved-in',
            state: stateValue,
            completion,
            schedule: { moved: true, movedFrom: baseDate, movedTo, fixed: kind.hasRun, skip: false },
          });
        } else if (baseDate === dateISO) {
          const item = {
            ...common,
            id: `moved-away:${weekKey}:${day}`,
            sessionKey: `${weekKey}:${day}`,
            dateISO,
            carryover: false,
            source: 'moved-away',
            state: 'moved_away',
            completion: null,
            schedule: { moved: true, movedFrom: baseDate, movedTo, fixed: kind.hasRun, skip: false },
          };
          items.push(item);
          restMovedAway.push({ slot: day, title, toDate: movedTo, reason: 'moved' });
        }
        continue;
      }

      if (effectiveDate === dateISO) {
        const completion = safeCompletion(state, program, weekKey, day);
        const stateValue = statusState(completion, weekData, day);
        const rotatedIn = targetDay !== day || rotatedDate !== baseDate;
        const baseSchedule = {
          moved: rotatedIn, movedFrom: baseDate, movedTo: effectiveDate,
          fixed: kind.hasRun, skip: false, rotated: rotatedIn,
        };
        const baseSource = weekOverrideApplied ? 'week-override' : rotatedIn ? 'rotated-in' : 'programme';
        // A hybrid day can be completed in two parts (e.g. morning strength,
        // planned evening run). Represent each component honestly instead of
        // collapsing the day into one unfinished blob.
        // Component completion is authoritative even when the logger marked
        // the strength portion finished: a planned run that was not logged is
        // still the remaining focus, not hidden by a done day.
        const split = kind.hasGym && kind.hasRun ? completion?.componentOutcome : null;
        if (split === 'strength-complete' || split === 'run-complete') {
          const gymDone = split === 'strength-complete';
          const explicit = explicitSessionStatus(weekData, day);
          // The strength portion is in progress when sets were actually logged
          // (or the logger marked it explicitly in progress), not merely because
          // the run portion completed.
          const gymState = gymDone
            ? 'completed'
            : (Number(completion?.actual?.sets) > 0 || explicit === SESSION_STATUS.IN_PROGRESS)
              ? 'in_progress'
              : 'planned';
          const strengthTitle = strengthSessionTitle(title, blueprint, false) || title;
          items.push({
            ...common,
            id: `${baseSource}:${weekKey}:${day}:gym`,
            sessionKey: `${weekKey}:${day}`,
            dateISO,
            carryover: false,
            source: baseSource,
            state: gymState,
            completion: gymDone || gymState === 'in_progress' ? completion : null,
            identity: { ...common.identity },
            title: strengthTitle,
            kind: { hasGym: true, hasRun: false, isRest: false, label: 'Gym Session' },
            blueprint: { ...(blueprint || {}), runs: 'Rest' },
            parentBlueprint: blueprint || {},
            lifts: common.lifts,
            runs: 'Rest',
            fields: { ...fields },
            schedule: { ...baseSchedule },
          });
          const runTitle = String(blueprint?.runs || title || 'Run');
          items.push({
            ...common,
            id: `${baseSource}:${weekKey}:${day}:run`,
            sessionKey: `${weekKey}:${day}:run`,
            dateISO,
            carryover: false,
            source: baseSource,
            state: gymDone ? 'planned' : 'completed',
            completion: gymDone ? null : completion,
            identity: { ...common.identity },
            title: runTitle,
            kind: { hasGym: false, hasRun: true, isRest: false, label: 'Run Day' },
            blueprint: { ...(blueprint || {}), lifts: [] },
            parentBlueprint: blueprint || {},
            lifts: [],
            runs: String(blueprint?.runs || ''),
            fields: { ...fields },
            schedule: { ...baseSchedule },
          });
        } else {
          items.push({
            ...common,
            id: `${baseSource}:${weekKey}:${day}`,
            sessionKey: `${weekKey}:${day}`,
            dateISO,
            carryover: false,
            source: baseSource,
            state: stateValue,
            completion,
            schedule: { ...baseSchedule },
          });
        }
      } else if (baseDate === dateISO) {
        // The authored weekday is now rest because rotation moved this slot.
        const item = {
          ...common,
          id: `rotated-away:${weekKey}:${day}`,
          sessionKey: `${weekKey}:${day}`,
          dateISO,
          carryover: false,
          source: 'moved-away',
          state: 'moved_away',
          completion: null,
          schedule: { moved: true, movedFrom: baseDate, movedTo: effectiveDate, fixed: kind.hasRun, skip: false, rotated: true },
        };
        items.push(item);
        restMovedAway.push({ slot: day, title, toDate: effectiveDate, reason: 'rotated' });
      }
    }

    // Moves/postpones stored under another week can target this calendar date
    // (e.g. Sunday → next Monday). Scan valid stamped moves across weeks, just
    // like scheduledDayForDate, and attach them with their source week identity.
    try {
      for (const storedWeekStart of Object.keys(state?.weekSchedule || {})) {
        if (!localDayKey(storedWeekStart)) continue;
        const moves = weekMoves(state, storedWeekStart);
        for (const sourceDay of SCHEDULE_DAYS) {
          if (moves[sourceDay] !== dateISO) continue;
          const sourceCtx = resolveProgrammeWeek({ state, program, dateISO: storedWeekStart });
          if (!sourceCtx.inProgramme || sourceCtx.weekNumber == null) continue;
          const sourceWeekKey = String(sourceCtx.weekNumber);
          if (items.some((item) => item.weekKey === sourceWeekKey && item.day === sourceDay && item.source === 'moved-in')) continue;
          const sourceBlueprint = dayBlueprintForWeek(program, sourceWeekKey, sourceDay) || {};
          const sourceKind = classifyPlannedSession(sourceBlueprint);
          if (sourceKind.isRest) continue;
          const sourceWeekData = state?.weeks?.[sourceWeekKey] || null;
          const completion = safeCompletion(state, program, sourceWeekKey, sourceDay);
          const stateValue = statusState(completion, sourceWeekData, sourceDay);
          const sourceFields = periodFields(sourceWeekData, sourceDay, !!returnPlanContext(state, sourceWeekKey, sourceDay));
          sourceFields.weekOverrideApplied = !!(program?.weekOverrides?.[sourceWeekKey]?.days?.[sourceDay]);
          const sourceTitle = String(sourceBlueprint.title || sourceKind.label || sourceDay);
          items.push({
            weekKey: sourceWeekKey,
            day: sourceDay,
            originDateISO: defaultDateFor(sourceCtx.weekStartISO, sourceDay),
            title: sourceTitle,
            kind: sourceKind,
            blueprint: sourceBlueprint,
            lifts: Array.isArray(sourceBlueprint.lifts) ? sourceBlueprint.lifts : [],
            runs: sourceBlueprint.runs || '',
            fields: sourceFields,
            identity: {
              activationId: sourceWeekData?.activationId || state?.activeActivationId || null,
              programId: sourceWeekData?.programId || program?.id || state?.activeProgramId || null,
              slotDay: sourceDay,
              oneOffKey: null,
              sessionId: null,
            },
            id: `moved-in:${sourceWeekKey}:${sourceDay}`,
            sessionKey: `${sourceWeekKey}:${sourceDay}`,
            dateISO,
            carryover: false,
            source: 'moved-in',
            state: stateValue,
            completion,
            schedule: {
              moved: true,
              movedFrom: defaultDateFor(sourceCtx.weekStartISO, sourceDay),
              movedTo: dateISO,
              fixed: sourceKind.hasRun,
              skip: false,
            },
          });
        }
      }
    } catch { /* malformed schedule metadata must not break day resolution */ }
  }

  // -------------------------------------------------------------------------
  // One-off sessions for this date (and active carryover for today)
  // -------------------------------------------------------------------------
  for (const [weekKey, week] of Object.entries(state?.weeks || {})) {
    if (!isOneOffWeek(week)) continue;
    const day = week?.sessionDay || Object.keys(week?.dates || {})[0] || weekday;
    const sessionDate = localDayKey(week?.dates?.[day]);
    const isActive = state?.activeStrengthSessionKey === weekKey;
    const isForDate = sessionDate === dateISO;
    if (!isForDate && !(isActive && !historical)) continue;
    const completion = safeCompletion(state, program, weekKey, day);
    const explicit = explicitSessionStatus(week, day);
    const finished = explicit === SESSION_STATUS.FINISHED || completion?.finished === true;
    let itemState;
    if (finished) itemState = 'completed';
    else if (isActive || completion?.anyLogged || explicit === SESSION_STATUS.IN_PROGRESS) {
      itemState = isForDate && !isActive ? 'in_progress' : 'in_progress';
    } else itemState = 'planned';
    const carryover = !isForDate;
    if (carryover && finished) continue;
    const title = String(week?.sessionTitle || 'One-off workout');
    const fields = periodFields(week, day, false);
    items.push({
      id: `one-off:${weekKey}`,
      sessionKey: weekKey,
      weekKey,
      day,
      dateISO,
      originDateISO: sessionDate || dateISO,
      carryover,
      source: 'one-off',
      state: carryover ? 'unfinished_carryover' : itemState,
      completion,
      identity: {
        activationId: week?.activationId || null,
        programId: null,
        slotDay: day,
        oneOffKey: weekKey,
        sessionId: week?.sessionId || null,
      },
      title,
      kind: { hasGym: true, hasRun: false, isRest: false, label: 'Strength Workout' },
      blueprint: null,
      lifts: Object.keys(week?.lifts?.[day] || {}),
      runs: '',
      fields,
      schedule: { moved: false, movedFrom: null, movedTo: null, fixed: false, skip: false },
    });
  }

  // Active one-off may exist without being stored in weeks? activeOneOffSession
  // already resolves from state.weeks; the loop above covers it. Keep this guard
  // for callers with a malformed record: do not invent one.

  // -------------------------------------------------------------------------
  // Unfinished program carryover (prior dates) when resolving today
  // -------------------------------------------------------------------------
  if (!historical && dateISO === todayISO && program) {
    const currentNumericWeek = String(Math.max(1, parseInt(String(state?.currentWeek || '1'), 10) || 1));
    for (const [weekKey, week] of Object.entries(state?.weeks || {})) {
      if (!/^\d+$/.test(String(weekKey)) || !week || isOneOffWeek(week)) continue;
      const inCurrentWeek = String(weekKey) === currentNumericWeek;
      const weekHasExplicitOpen = Object.values(week?.sessionStatus || {}).some((status) => status === SESSION_STATUS.IN_PROGRESS);
      if (!inCurrentWeek && !weekHasExplicitOpen) continue;
      for (const day of days) {
        const slotDate = localDayKey(week?.dates?.[day]);
        if (!slotDate || slotDate >= dateISO) continue;
        const completion = safeCompletion(state, program, weekKey, day);
        const explicit = explicitSessionStatus(week, day);
        // An unfinished program session must actually have planned work in
        // progress (or an explicit in_progress lifecycle). A stray run logged on
        // a lifting-only day or a completed older week is history, not an
        // unfinished planned session.
        const open = explicit === SESSION_STATUS.IN_PROGRESS
          || (inCurrentWeek && completion?.requiredLogged === true && !completion?.finished && explicit !== SESSION_STATUS.FINISHED);
        if (!open) continue;
        if (items.some((item) => slotSignature(item) === `${weekKey}:${day}:program`)) continue;
        const blueprint = dayBlueprintForWeek(program, weekKey, day) || {};
        const kind = classifyPlannedSession(blueprint);
        const title = String(blueprint.title || kind.label || day);
        const fields = periodFields(week, day, false);
        const item = {
          id: `carryover:${weekKey}:${day}`,
          sessionKey: `${weekKey}:${day}`,
          weekKey: String(weekKey),
          day,
          dateISO,
          originDateISO: slotDate,
          carryover: true,
          source: 'carryover',
          state: 'unfinished_carryover',
          completion,
          identity: {
            activationId: week?.activationId || state?.activeActivationId || null,
            programId: week?.programId || program?.id || null,
            slotDay: day,
            oneOffKey: null,
            sessionId: null,
          },
          title,
          kind,
          blueprint,
          lifts: Array.isArray(blueprint.lifts) ? blueprint.lifts : [],
          runs: blueprint.runs || '',
          fields: { ...fields, weekOverrideApplied: false },
          schedule: { moved: false, movedFrom: null, movedTo: null, fixed: kind.hasRun, skip: false },
        };
        items.push(item);
      }
    }
  }

  // -------------------------------------------------------------------------
  // Manual activities on this date (independent non-strength sessions)
  // -------------------------------------------------------------------------
  if (input?.includeHistory !== false) {
  try {
    for (const activity of manualActivities(state)) {
      const activityDate = localDayKey(activity?.localDate);
      if (!activityDate || activityDate !== dateISO) continue;
      if (!(Number(activity?.durationSec) > 0)) continue;
      const type = normalizeActivityType(activity.activityType);
      const definition = activityTypeDefinition(type);
      const title = String(activity?.label || definition?.label || type);
      items.push({
        id: `manual:${activity.id}`,
        sessionKey: `manual:${activity.id}`,
        weekKey: null,
        day: weekday,
        dateISO,
        originDateISO: dateISO,
        carryover: false,
        source: 'manual-activity',
        state: 'completed',
        completion: null,
        identity: {
          activationId: null,
          programId: null,
          slotDay: weekday,
          oneOffKey: null,
          sessionId: activity.id || null,
        },
        title,
        kind: { hasGym: false, hasRun: false, isRest: false, label: definition?.label || 'Activity' },
        blueprint: null,
        lifts: [],
        runs: '',
        fields: { adapted: false, adaptationKind: null, returnAdjusted: false, weekOverrideApplied: false },
        schedule: { moved: false, movedFrom: null, movedTo: null, fixed: false, skip: false },
      });
    }
  } catch { /* malformed optional activities must not break day resolution */ }

  // -------------------------------------------------------------------------
  // Stored completed/history slots on this date not already represented
  // -------------------------------------------------------------------------
  }
  if (input?.includeHistory !== false && state?.weeks) {
    let slotsForDate = [];
    try {
      const index = input?.index || indexSlotsByDate(state);
      slotsForDate = index?.allByDate?.get(dateISO) || [];
    } catch {
      slotsForDate = [];
    }
    const represented = new Set(items.map((item) => `${item.weekKey}:${item.day}`));
    for (const slot of slotsForDate) {
      if (!slot) continue;
      const sourceWeek = state?.weeks?.[slot.weekKey];
      if (slot.sessionId && isOneOffWeek(sourceWeek)) continue;
      const key = `${String(slot.weekKey)}:${slot.day}`;
      if (represented.has(key)) continue;
      const completion = safeCompletion(state, program, slot.weekKey, slot.day);
      const workingSets = Number(slot?.stats?.workingSets) || 0;
      const hasRun = Array.isArray(slot?.runSessions) && slot.runSessions.length > 0
        || !!(slot?.run && (parseFloat(slot.run.dist) > 0 || String(slot.run.time || '').trim()));
      if (!workingSets && !hasRun && !completion?.anyLogged && !completion?.finished) continue;
      represented.add(key);
      const explicit = explicitSessionStatus(state?.weeks?.[slot.weekKey], slot.day);
      const finished = explicit === SESSION_STATUS.FINISHED || completion?.finished === true
        || (hasRun && !workingSets) || historical || dateISO < todayISO;
      const itemState = finished ? 'completed' : (completion?.anyLogged || workingSets > 0 || hasRun) ? 'in_progress' : 'planned';
      const blueprint = slot?.blueprint || {};
      const kind = classifyPlannedSession(blueprint);
      const hasGym = workingSets > 0 || !!slot?.gymStats?.time;
      const title = String(slot?.customTitle || slot?.sessionTitle || 'Logged activity');
      const fields = periodFields(state?.weeks?.[slot.weekKey], slot.day, false);
      items.push({
        id: `activity:${slot.weekKey}:${slot.day}`,
        sessionKey: `${slot.weekKey}:${slot.day}`,
        weekKey: String(slot.weekKey),
        day: slot.day,
        dateISO,
        originDateISO: dateISO,
        carryover: false,
        source: 'activity-only',
        state: itemState,
        completion,
        identity: {
          activationId: slot?.activationId || null,
          programId: slot?.programId || null,
          slotDay: slot.day,
          oneOffKey: null,
          sessionId: null,
        },
        title,
        kind: kind.isRest ? { hasGym, hasRun, isRest: !hasGym && !hasRun, label: hasGym ? 'Gym Session' : 'Run Day' } : kind,
        blueprint: null,
        lifts: [],
        runs: '',
        fields,
        schedule: { moved: false, movedFrom: null, movedTo: null, fixed: false, skip: false },
      });
    }
  }

  // Deterministic order: active/carryover first, then planned, skipped/moved,
  // completed/history last; stable by day index then id.
  const stateWeight = (item) => {
    if (item.state === 'in_progress' || item.state === 'unfinished_carryover') return 0;
    if (item.state === 'planned') return 1;
    if (item.state === 'skipped' || item.state === 'moved_away') return 2;
    if (item.state === 'completed') return 3;
    return 4;
  };
  items.sort((a, b) => stateWeight(a) - stateWeight(b)
    || (DAY_INDEX[a.day] ?? 9) - (DAY_INDEX[b.day] ?? 9)
    || String(a.id).localeCompare(String(b.id)));

  const activeOrPlanned = items.filter((item) => !['skipped', 'moved_away'].includes(item.state));
  const actionable = activeOrPlanned.filter((item) => item.state !== 'completed');
  const completed = activeOrPlanned.filter((item) => item.state === 'completed');
  const isRest = activeOrPlanned.length === 0;

  return {
    ...base,
    items,
    programmeContext,
    restInfo: {
      isRest,
      movedAway: restMovedAway,
      skipped: skippedNotes,
      notes: [
        ...restMovedAway.map((entry) => `${entry.title} moved to ${entry.toDate}`),
        ...skippedNotes.map((entry) => `${entry.title} skipped for this week`),
      ],
      hasCompletedWork: completed.length > 0,
      allRelevantSessionsComplete: activeOrPlanned.length > 0 && actionable.length === 0 && completed.length > 0,
      hasActionableSession: actionable.length > 0,
    },
  };
}

/**
 * Pick the single focus session deterministically from an EffectiveDay.
 * Active/unfinished sessions beat planned sessions; completed work is used only
 * when nothing remains. Skipped/moved-away rows are never focus.
 * @param {any} effectiveDay
 */
export function selectFocusSession(effectiveDay) {
  const items = Array.isArray(effectiveDay?.items) ? effectiveDay.items : [];
  const active = items.find((item) => item.state === 'in_progress' || item.state === 'unfinished_carryover');
  if (active) return active;
  const planned = items.find((item) => item.state === 'planned');
  if (planned) {
    // An archived/imported completed session on the same real date that
    // satisfies the planned modality is today's completed work (the existing
    // Home calendar-review contract), not a hidden plan to start again.
    const calendarDone = items.find((item) => item.state === 'completed'
      && item.source === 'activity-only'
      && item.dateISO === planned.dateISO
      && ((planned.kind?.hasGym && item.kind?.hasGym) || (planned.kind?.hasRun && item.kind?.hasRun)));
    if (calendarDone) return calendarDone;
    return planned;
  }
  const completed = items.find((item) => item.state === 'completed');
  if (completed) return completed;
  return null;
}
