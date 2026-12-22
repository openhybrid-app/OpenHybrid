// @ts-check
// =============================================================================
// EXECUTABLE CALENDAR COPY SNAPSHOTS (js/programs/copy-session.js)
//
// A copied calendar session is a real, independent planned instance. At copy
// time it snapshots the effective day blueprint + per-lift targets for that
// program week, so later edits to the original do not silently mutate the copy.
// Starting it creates an ordinary one-off strength session with a stable copy
// identity (`sourceCopyId`) that the calendar can show as in-progress/completed.
// =============================================================================
import { liftTarget } from '../engine.js';
import { getWeekModifier } from '../schema.js';
import { normalizeDayBlueprint, dayBlueprintForWeek } from './week-overrides.js';
import { classifyPlannedSession } from '../workout/planned-session.js';
import { isCompletedSet } from '../set-utils.js';
import { explicitSessionStatus, SESSION_STATUS } from '../workout/session-status.js';
import { manualActivities, plannedActivityLinks, plannedSessionKey } from '../activities/manual-activities.js';

/** Snapshot the effective day blueprint + targets for a copied programme day. */
export function buildCopySnapshot(program, weekNumber, day) {
  const blueprint = normalizeDayBlueprint(dayBlueprintForWeek(program, weekNumber, day));
  const modifier = getWeekModifier(program, weekNumber);
  const targets = {};
  for (const name of blueprint.lifts) {
    const target = liftTarget(blueprint.desc, name, modifier, {
      program, week: String(weekNumber), dayKey: day,
    });
    if (!target) continue;
    targets[name] = {
      sets: Math.max(1, Math.min(20, Math.round(Number(target.sets) || 3))),
      reps: target.reps == null ? '' : String(target.reps),
      ...(target.mode ? { mode: target.mode } : {}),
      ...(Number(target.sec) > 0 ? { sec: Number(target.sec) } : {}),
      ...(Number(target.dist) > 0 ? { dist: Number(target.dist) } : {}),
      ...(target.loadMode ? { loadMode: target.loadMode } : {}),
      ...(Number(target.restSec) > 0 ? { restSec: Number(target.restSec) } : {}),
      ...(target.targetRirMin != null ? { targetRirMin: target.targetRirMin, targetRirMax: target.targetRirMax } : {}),
    };
  }
  return { day: blueprint, targets };
}

/** Build the temporary source-week shape consumed by createOneOffStrengthSession. */
export function copySnapshotSourceWeek(extra) {
  const dayKey = extra?.sourceDay || 'mon';
  const snapshot = extra?.snapshot || {};
  const blueprint = snapshot.day || {};
  const targets = snapshot.targets || {};
  const names = Array.isArray(blueprint.lifts)
    ? blueprint.lifts.filter((name) => typeof name === 'string' && name.trim())
    : Object.keys(targets);
  const lifts = {};
  for (const name of names) {
    const target = targets[name] || { sets: 3, reps: '' };
    const count = Math.max(1, Math.min(20, Math.round(Number(target.sets) || 3)));
    lifts[name] = Array.from({ length: count }, () => ({
      w: '', r: '', c: false,
      ...(target.mode && target.mode !== 'reps' ? { mode: target.mode } : {}),
      ...(target.sec ? { sec: target.sec } : {}),
      ...(target.dist ? { dist: target.dist } : {}),
      ...(target.loadMode ? { loadMode: target.loadMode } : {}),
      ...(target.restSec ? { restSec: target.restSec } : {}),
      ...(target.targetRirMin != null ? { targetRirMin: target.targetRirMin, targetRirMax: target.targetRirMax } : {}),
    }));
  }
  return {
    lifts: { [dayKey]: lifts },
    liftOrder: { [dayKey]: names },
    liftMeta: { [dayKey]: {} },
    __copyBlueprint: blueprint,
    __copyTargets: targets,
  };
}

/** True when a copied extra is a strength session that can be started. */
export function copyHasStrength(extra) {
  const lifts = extra?.snapshot?.day?.lifts;
  return Array.isArray(lifts) && lifts.length > 0;
}

/** True when a copied extra has a conditioning/activity component. */
export function copyHasConditioning(extra) {
  const blueprint = extra?.snapshot?.day || {};
  return classifyPlannedSession(blueprint).hasRun;
}

/** Build the one-off week key for a started copy. */
export function copyWeekKey(extra) {
  return extra?.sessionId ? `session:${extra.sessionId}` : null;
}

/** Completion/progress for a copied planned instance (logged work only). */
export function copyCompletion(state, extra, dayKey, date, today) {
  const weekKey = copyWeekKey(extra);
  const week = weekKey ? state?.weeks?.[weekKey] : null;
  const plannedKey = plannedSessionKey({ extraId: extra?.id || '' });
  const linkedManual = manualActivities(state).some((entry) => entry?.plannedRef === plannedKey);
  const linkedOther = !!plannedActivityLinks(state)[plannedKey];
  if (!week) {
    if (linkedManual || linkedOther) {
      return { anyLogged: true, finished: true, status: 'completed', completedSets: 0, plannedSets: 0 };
    }
    return { anyLogged: false, finished: false, status: date && today && date < today ? 'missed' : (date === today ? 'today' : 'planned'), completedSets: 0, plannedSets: 0 };
  }
  const day = week.sessionDay || dayKey || extra?.sourceDay || 'mon';
  const lifts = week.lifts?.[day] || {};
  let completedSets = 0;
  let plannedSets = 0;
  for (const sets of Object.values(lifts)) {
    if (!Array.isArray(sets)) continue;
    plannedSets += sets.length;
    completedSets += sets.filter(isCompletedSet).length;
  }
  const finished = explicitSessionStatus(week, day) === SESSION_STATUS.FINISHED;
  const anyLogged = completedSets > 0;
  return {
    anyLogged, finished, completedSets, plannedSets,
    status: finished ? 'completed' : anyLogged ? 'in_progress' : (date && today && date < today ? 'missed' : (date === today ? 'today' : 'planned')),
  };
}

/** Remove copy link when the one-off is discarded? Kept for undo safety. */
export function markCopyStarted(extra, session) {
  if (!extra || !session) return;
  extra.sessionId = session.sessionId;
  extra.sessionKey = session.key;
  extra.startedAt = new Date().toISOString();
}
