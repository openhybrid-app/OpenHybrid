// @ts-check
// =============================================================================
// PROGRAM PLAN ANALYTICS (js/programs/plan-analytics.js)
//
// Read-only planning/adherence insights for the active programme. Reuses the
// canonical owners instead of creating parallel math:
//   • program-progress.js       duration elapsed + adherence rule
//   • plan-calendar.js          dated statuses (planned/moved/skipped/missed)
//   • completion-policy.js      modality-aware logged/finished per slot
//   • studio-model/muscle owners projected sets + muscle credits
//   • weekly-aggregate.js       canonical dated logged-slot index (no Garmin
//                               double counting; each activity row once)
//   • strength/duration.js      persisted duration parsing
// Estimates are labelled; unavailable evidence reads as unavailable, not zero.
// =============================================================================
import { localDayKey } from '../dates.js';
import { activeActivation, programWeekStartISO } from './plan-dates.js';
import { buildPlanCalendarWeek } from './plan-calendar.js';
import { buildProgramProgress } from './program-progress.js';
import { projectedMuscleMap, analyseProgramDraft } from './studio-model.js';
import { exerciseFrequency } from './studio-model.js';
import { previewProgramWeek } from './editor-model.js';
import { summarizeProgression } from './schedule.js';
import { indexSlotsByDate } from '../analytics/weekly-aggregate.js';
import { slotActivationId } from '../state/activation-identity.js';
import { parseStrengthDurationSeconds } from '../strength/duration.js';
import { parseDurationSeconds } from '../state/run-sessions.js';
import { muscleCreditsForExercise } from '../exercises/catalog.js';
import { isValidWorkingSet } from '../set-utils.js';
import { MUSCLE_LABELS } from '../analytics/calculations/volume-landmarks.js';
import { manualActivities } from '../activities/manual-activities.js';
import { activityTypeDefinition, normalizeActivityType } from '../activities/classification.js';

const round1 = (value) => Math.round((Number(value) || 0) * 10) / 10;
const int = (value) => Math.round(Number(value) || 0);

function emptyWeekRow(weekNumber, start, end, phaseLabel, isDeload) {
  return {
    weekNumber,
    weekStart: start,
    weekEnd: end,
    phaseLabel,
    isDeload,
    isCurrent: false,
    planned: 0,
    due: 0,
    logged: 0,
    finished: 0,
    missed: 0,
    skipped: 0,
    moved: 0,
    postponed: 0,
    upcoming: 0,
    inProgress: 0,
    adherencePct: null,
    plannedSets: 0,
    actualSets: 0,
    estimatedMinutes: 0,
    actualMinutes: 0,
    actualStrengthSessions: 0,
    actualRunSessions: 0,
    actualRunKm: 0,
    actualManualSessions: 0,
    actualConditioningSessions: 0,
    actualConditioningMinutes: 0,
    actualManualKm: 0,
    copiedSessions: 0,
    volumeKg: 0,
    hasActual: false,
  };
}

/**
 * @param {{ state:any, program:any, catalog?:any, now?:Date|string, tz?:string, weekNumber?:number }} input
 */
export function buildPlanAnalytics({ state, program, catalog = null, now = new Date(), tz = undefined, weekNumber = null } = /** @type {any} */ ({})) {
  if (!state || !program) {
    return { available: false, reason: 'No active programme', weeks: [], totals: null };
  }
  const today = localDayKey(now, tz) || localDayKey(new Date()) || '';
  const totalWeeks = Math.max(1, parseInt(String(catalog?.durationWeeks ?? program.totalWeeks ?? program.durationWeeks ?? 1), 10) || 1);
  const currentWeek = Math.min(totalWeeks, Math.max(1, parseInt(String(state.currentWeek || 1), 10) || 1));
  const activation = activeActivation(state);
  const activationId = state.activeActivationId || activation?.id || null;
  const index = indexSlotsByDate(state, { tz });
  const progress = buildProgramProgress({ state, program, catalog, now, tz });
  const weeks = [];
  let totals = {
    planned: 0, due: 0, logged: 0, finished: 0, missed: 0, skipped: 0,
    moved: 0, postponed: 0, upcoming: 0, inProgress: 0,
    plannedSets: 0, actualSets: 0, estimatedMinutes: 0, actualMinutes: 0,
    actualStrengthSessions: 0, actualRunSessions: 0, actualRunKm: 0,
    actualManualSessions: 0, actualConditioningSessions: 0, actualConditioningMinutes: 0, actualManualKm: 0,
    copiedSessions: 0, volumeKg: 0, loggedWeeks: 0,
  };

  for (let week = 1; week <= totalWeeks; week += 1) {
    const cal = buildPlanCalendarWeek({ state, program, weekNumber: week, today });
    if (!cal) continue;
    const modifier = program.weeklyVolModifiers?.[String(week)] || {};
    const row = emptyWeekRow(week, cal.weekStart, cal.weekEnd,
      String(modifier.intensityLabel || '').trim() || 'Training', cal.isDeload);
    row.isCurrent = week === currentWeek;
    const sessions = cal.days.flatMap((cell) => cell.sessions);
    for (const session of sessions) {
      if (session.status === 'skipped') { row.skipped += 1; continue; }
      row.planned += 1;
      if (session.postponed) row.postponed += 1;
      if (session.moved) row.moved += 1;
      if (session.completion?.finished) row.finished += 1;
      if (session.completion?.requiredLogged) row.logged += 1;
      if (session.status === 'missed') row.missed += 1;
      if (session.status === 'in_progress') row.inProgress += 1;
      if (session.copied) row.copiedSessions += 1;
      if (session.date > today) row.upcoming += 1;
      if (session.date <= today) row.due += 1;
    }
    row.adherencePct = row.due > 0 ? Math.round((row.logged / row.due) * 100) : null;
    const preview = previewProgramWeek(program, String(week));
    row.plannedSets = preview.reduce((sum, day) => sum + day.lifts.reduce((n, lift) => n + (Number(lift.sets) || 0), 0), 0);
    try {
      const analysis = analyseProgramDraft(program, { weekKey: String(week) });
      row.estimatedMinutes = analysis.days.reduce((sum, day) => sum + (Number(day.minutes) || 0), 0);
    } catch { row.estimatedMinutes = 0; }
    // Copied instances add their own planned sets/estimated time once.
    for (const cell of cal.days) {
      for (const session of cell.sessions) {
        if (!session.copied) continue;
        if (session.completion?.plannedSets) row.plannedSets += Number(session.completion.plannedSets) || 0;
        const activityMin = Number(session.activity?.durationMin) || 0;
        const strengthEst = session.copyHasStrength && session.completion?.plannedSets
          ? Math.max(10, ((Number(session.completion.plannedSets) || 0) * 3) + 6) : 0;
        row.estimatedMinutes += Math.max(activityMin, strengthEst);
      }
    }

    // Actual dated work within this program week's calendar range. The canonical
    // dated index deduplicates same-session copies and keeps strength/runs
    // separate; linked Garmin/FIT recordings remain one activity row.
    for (const [date, slots] of index.allByDate) {
      if (date < row.weekStart || date > row.weekEnd) continue;
      for (const slot of slots) {
        if (activationId && slotActivationId(state, slot) !== activationId) continue;
        const sets = Number(slot?.stats?.workingSets) || 0;
        const volume = Number(slot?.stats?.volumeKg) || 0;
        if (sets > 0) {
          row.actualSets += sets;
          row.actualStrengthSessions += 1;
          row.hasActual = true;
        }
        row.volumeKg += volume;
        const strengthSec = parseStrengthDurationSeconds(slot?.gymStats?.time);
        if (sets > 0 || strengthSec > 0) row.actualMinutes += strengthSec / 60;
        const runs = Array.isArray(slot?.runSessions) ? slot.runSessions : [];
        for (const run of runs) {
          if (run?.type === 'walk') continue;
          const dist = parseFloat(run?.dist) || 0;
          const time = String(run?.time || '').trim();
          if (!(dist > 0) && !/\d/.test(time)) continue;
          row.actualRunSessions += 1;
          row.actualRunKm += dist;
          row.actualMinutes += parseDurationSeconds(time) / 60;
          row.hasActual = true;
        }
      }
    }
    for (const activity of manualActivities(state)) {
      if (activity?.linkedRecordingId) continue;
      const date = localDayKey(activity?.localDate);
      if (!date || date < row.weekStart || date > row.weekEnd) continue;
      const minutes = Math.max(0, Number(activity.durationSec) || 0) / 60;
      if (!(minutes > 0)) continue;
      const type = normalizeActivityType(activity.activityType);
      const def = activityTypeDefinition(type);
      const km = Math.max(0, Number(activity.distanceM) || 0) / 1000;
      row.hasActual = true;
      row.actualMinutes += minutes;
      if (def.kind === 'run' && type !== 'walking') {
        row.actualRunSessions += 1;
        row.actualRunKm += km;
      } else {
        row.actualManualSessions += 1;
        row.actualConditioningSessions += 1;
        row.actualConditioningMinutes += minutes;
        row.actualManualKm += km;
      }
    }
    row.actualSets = int(row.actualSets);
    row.actualMinutes = Math.round(row.actualMinutes);
    row.actualRunKm = round1(row.actualRunKm);
    row.actualConditioningMinutes = Math.round(row.actualConditioningMinutes);
    row.actualManualKm = round1(row.actualManualKm);
    row.volumeKg = Math.round(row.volumeKg);
    weeks.push(row);
    for (const key of Object.keys(totals)) {
      if (key === 'loggedWeeks') continue;
      totals[key] += Number(row[key]) || 0;
    }
    if (row.hasActual || row.logged > 0) totals.loggedWeeks += 1;
  }
  totals = {
    ...totals,
    adherencePct: totals.due > 0 ? Math.round((totals.logged / totals.due) * 100) : null,
    actualRunKm: round1(totals.actualRunKm),
    actualConditioningMinutes: Math.round(totals.actualConditioningMinutes),
    actualManualKm: round1(totals.actualManualKm),
    volumeKg: Math.round(totals.volumeKg),
    actualMinutes: Math.round(totals.actualMinutes),
  };

  // ── Weekly muscle distribution: planned vs logged (selected program week) ──
  const focusWeek = Math.min(totalWeeks, Math.max(1, Math.round(Number(weekNumber) || currentWeek)));
  const focusCal = buildPlanCalendarWeek({ state, program, weekNumber: focusWeek, today });
  const plannedMap = projectedMuscleMap(program, String(focusWeek));
  /** @type {Record<string, {direct:number, indirect:number, total:number}>} */
  const actualMuscles = {};
  if (focusCal) {
    for (const [date, slots] of index.allByDate) {
      if (date < focusCal.weekStart || date > focusCal.weekEnd) continue;
      for (const slot of slots) {
        if (activationId && slotActivationId(state, slot) !== activationId) continue;
        for (const [name, sets] of Object.entries(slot?.lifts || {})) {
          if (!Array.isArray(sets)) continue;
          const workingCount = sets.filter(isValidWorkingSet).length;
          if (!workingCount) continue;
          const credits = muscleCreditsForExercise(name) || {};
          for (const [muscleId, rawCredit] of Object.entries(credits)) {
            const credit = Number(rawCredit);
            if (!(credit > 0)) continue;
            const row = actualMuscles[muscleId] || (actualMuscles[muscleId] = { direct: 0, indirect: 0, total: 0 });
            const amount = workingCount * credit;
            if (credit >= 1) row.direct += amount;
            else row.indirect += amount;
            row.total += amount;
          }
        }
      }
    }
  }
  const muscleIds = new Set([
    ...Object.keys(plannedMap.rows.reduce((acc, row) => { acc[row.id] = true; return acc; }, {})),
    ...Object.keys(actualMuscles),
  ]);
  const muscles = [...muscleIds].map((id) => {
    const planned = plannedMap.rows.find((row) => row.id === id);
    const actual = actualMuscles[id];
    return {
      id,
      label: MUSCLE_LABELS[id] || id,
      planned: round1(planned?.credit || 0),
      actual: round1(actual?.total || 0),
      plannedDirect: round1(planned?.direct || 0),
      actualDirect: round1(actual?.direct || 0),
    };
  }).filter((row) => row.planned > 0 || row.actual > 0)
    .sort((a, b) => b.planned - a.planned || b.actual - a.actual || a.label.localeCompare(b.label));

  // ── Strength / conditioning planning balance ──────────────────────────────
  let plannedStrength = 0;
  let plannedConditioning = 0;
  let plannedHybrid = 0;
  let plannedConditioningMinutes = 0;
  for (const row of weeks) {
    const cal = buildPlanCalendarWeek({ state, program, weekNumber: row.weekNumber, today });
    if (!cal) continue;
    for (const cell of cal.days) {
      for (const session of cell.sessions) {
        if (session.status === 'skipped') continue;
        if (session.hasStrength && session.hasConditioning) plannedHybrid += 1;
        else if (session.hasStrength) plannedStrength += 1;
        else plannedConditioning += 1;
        if (session.activity?.durationMin) plannedConditioningMinutes += Number(session.activity.durationMin);
      }
    }
  }
  const modality = {
    plannedStrengthSessions: plannedStrength,
    plannedConditioningSessions: plannedConditioning,
    plannedHybridSessions: plannedHybrid,
    plannedConditioningMinutes,
    actualStrengthSessions: totals.actualStrengthSessions,
    actualRunSessions: totals.actualRunSessions,
    actualRunKm: totals.actualRunKm,
    actualManualSessions: totals.actualManualSessions,
    actualConditioningSessions: totals.actualConditioningSessions,
    actualConditioningMinutes: totals.actualConditioningMinutes,
    actualManualKm: totals.actualManualKm,
    copiedPlannedSessions: totals.copiedSessions || 0,
    hasActual: totals.actualStrengthSessions > 0 || totals.actualRunSessions > 0 || totals.actualManualSessions > 0,
  };

  // ── Progression trend: logged working sets (honest, no invented estimate) ──
  const loggedRows = weeks.filter((row) => row.hasActual || row.logged > 0);
  let trend = { available: false, label: 'Not enough logged weeks yet', deltaSets: null };
  if (loggedRows.length >= 2) {
    const mid = Math.floor(loggedRows.length / 2);
    const early = loggedRows.slice(0, mid).reduce((sum, row) => sum + row.actualSets, 0);
    const late = loggedRows.slice(mid).reduce((sum, row) => sum + row.actualSets, 0);
    const delta = late - early;
    trend = {
      available: true,
      deltaSets: delta,
      label: delta > 0 ? `Logged working sets up ${delta} across the block`
        : delta < 0 ? `Logged working sets down ${Math.abs(delta)} across the block`
          : 'Logged working sets steady across the block',
    };
  }

  const progression = summarizeProgression(program);
  const blocks = progression.phases.map((phase) => {
    const rows = weeks.filter((row) => row.weekNumber >= phase.from && row.weekNumber <= phase.to);
    return {
      ...phase,
      planned: rows.reduce((sum, row) => sum + row.planned, 0),
      logged: rows.reduce((sum, row) => sum + row.logged, 0),
      finished: rows.reduce((sum, row) => sum + row.finished, 0),
      missed: rows.reduce((sum, row) => sum + row.missed, 0),
      skipped: rows.reduce((sum, row) => sum + row.skipped, 0),
      plannedSets: rows.reduce((sum, row) => sum + row.plannedSets, 0),
      actualSets: rows.reduce((sum, row) => sum + row.actualSets, 0),
      plannedMinutes: rows.reduce((sum, row) => sum + row.estimatedMinutes, 0),
      actualMinutes: rows.reduce((sum, row) => sum + row.actualMinutes, 0),
      actualConditioningMinutes: rows.reduce((sum, row) => sum + row.actualConditioningMinutes, 0),
      copiedSessions: rows.reduce((sum, row) => sum + row.copiedSessions, 0),
    };
  });

  return {
    available: true,
    today,
    totalWeeks,
    currentWeek,
    focusWeek,
    progress,
    weeks,
    totals,
    muscles: {
      weekNumber: focusWeek,
      rows: muscles,
      planned: muscles.reduce((sum, row) => sum + row.planned, 0),
      actual: muscles.reduce((sum, row) => sum + row.actual, 0),
      deload: plannedMap.deload,
      hasPlanned: muscles.some((row) => row.planned > 0),
      hasActual: muscles.some((row) => row.actual > 0),
    },
    frequency: exerciseFrequency(program, String(focusWeek)),
    modality,
    trend,
    blocks,
    estimates: {
      label: 'Session duration and weekly muscle credits are estimates projected from the plan; actuals come from logged strength sets and saved run activities only.',
    },
  };
}
