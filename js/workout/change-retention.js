// @ts-check
// =============================================================================
// KEEP USEFUL WORKOUT CHANGES (js/workout/change-retention.js)
//
// Compares the planned prescription with what the athlete actually did today
// and offers selected, scoped retention at finish time. It never changes weights,
// failed reps, recovery-driven reductions, one-off time reductions or temporary
// equipment switches. Historical sessions/completed weeks are never rewritten.
//
// SCOPES
//   • Today only                 — no persisted change (the session is already saved)
//   • This routine               — update the routine this session started from
//   • Future occurrences         — edit the active programme's day template
//   • Remaining programme weeks  — add per-week overrides for remaining weeks
//
// Every persisted change returns an undo snapshot; `undoRetainedChanges`
// restores the exact routine/program identity and structure.
// =============================================================================
import { isCompletedSet, isWarmupSet, isValidWorkingSet } from '../set-utils.js';
import { liftTarget } from '../engine.js';
import { getWeekModifier } from '../schema.js';
import { dayBlueprintForWeek, prepareWeekDayEdit, setWeekDayOverride } from '../programs/week-overrides.js';
import {
  setLiftTarget, clearLiftTarget, renameLiftTarget, targetFor, weekTargetFor,
} from '../programs/editor/prescriptions.js';
import { orderedLiftNames, activeSessionLiftNames, sameExerciseIdentity } from '../workout-order.js';
import { sessionSetPlan, plannedSetsForLift, workingSetCount } from './set-plan.js';
import { normaliseGroupId, pruneSingleMemberGroups } from './superset.js';
import { activeOneOffSession } from './one-off-session.js';
import { getActiveEquipmentProfile } from '../equipment-profiles.js';

export const RETENTION_SCOPES = Object.freeze([
  { id: 'today-only', label: 'Today only', description: 'No change to future workouts. Today\'s log is already saved.' },
  { id: 'this-routine', label: 'This routine', description: 'Update the routine this workout was started from.' },
  { id: 'future-occurrences', label: 'Future occurrences of this workout', description: 'Edit this day in your programme template.' },
  { id: 'remaining-programme-weeks', label: 'Remaining programme weeks', description: 'Apply only to unstarted/remaining weeks in this block.' },
]);

function isObject(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function clone(value) {
  return value == null ? value : JSON.parse(JSON.stringify(value));
}

function cleanName(value) {
  return String(value == null ? '' : value).trim().slice(0, 80);
}

function blueprintFor(program, weekKey, day) {
  if (!program) return {};
  return dayBlueprintForWeek(program, weekKey, day) || program?.days?.[day] || {};
}

function blueprintLiftNames(blueprint) {
  return Array.isArray(blueprint?.lifts)
    ? blueprint.lifts.map((entry) => (typeof entry === 'string' ? entry.trim() : cleanName(entry?.name))).filter(Boolean)
    : [];
}

function baselineTarget(program, weekKey, day, blueprint, liftName) {
  try {
    return liftTarget(blueprint?.desc || '', liftName, getWeekModifier(program, weekKey), {
      program, week: weekKey, dayKey: day,
    }) || { sets: null, reps: '', restSec: null };
  } catch {
    return { sets: null, reps: '', restSec: null };
  }
}

/** Find the lift-name a substitution meta record replaced, if any. */
function replacementSource(metaEntry) {
  if (!isObject(metaEntry)) return '';
  if (metaEntry.origin === 'swap' || metaEntry.replaces) return cleanName(metaEntry.replaces || '');
  return '';
}

/**
 * Detect durable changes made to today's workout versus the planned session.
 * Pure and read-only.
 *
 * @param {any} state
 * @param {{ weekKey: string|number, day: string, program?: any,
 *   recoveryAdjusted?: boolean, temporaryChangeIds?: string[] }} options
 */
export function detectWorkoutChanges(state, options = /** @type {any} */ ({})) {
  const { weekKey, day, program = null } = options || /** @type {any} */ ({});
  if (!state || weekKey == null || !day) return [];
  const wk = String(weekKey);
  const weekData = state.weeks?.[wk];
  if (!weekData?.lifts?.[day]) return [];
  const activeProgram = program;
  const blueprint = blueprintFor(activeProgram, wk, day);
  const plannedNames = blueprintLiftNames(blueprint);
  const dayLifts = weekData.lifts[day] || {};
  const dayMeta = weekData.liftMeta?.[day] || {};
  const oneOff = activeOneOffSession(state);
  if (oneOff && oneOff.key === wk) return detectOneOffChanges(state, wk, day, options);
  const adaptation = weekData.sessionAdaptations?.[day] || null;
  const recoveryAdjusted = options.recoveryAdjusted === true || !!weekData.recoveryAdjustments?.[day];
  const temporaryIds = new Set(Array.isArray(options.temporaryChangeIds) ? options.temporaryChangeIds : []);
  const changes = [];
  const add = (change) => {
    change = /** @type {any} */ (change);
    const id = change.id;
    if (temporaryIds.has(id)) {
      change.retainable = false;
      change.temporaryReason = 'Temporarily changed for this session only';
    }
    if (adaptation && ['set-count', 'order', 'superset', 'removed-exercise'].includes(change.type) && change.origin !== 'manual') {
      change.retainable = false;
      change.temporaryReason = change.temporaryReason || 'One-off adjustment for available time';
    }
    if (recoveryAdjusted) {
      change.retainable = false;
      change.temporaryReason = change.temporaryReason || 'Recovery-driven adjustment for this session';
    }
    changes.push(change);
  };

  // Map each blueprint slot to the stored name that actually represents it.
  const slotPresent = new Map();
  const substitutionRecords = [];
  for (const name of Object.keys(dayLifts)) {
    if (!Array.isArray(dayLifts[name])) continue;
    const meta = dayMeta[name];
    const source = replacementSource(meta);
    if (meta?.origin === 'swap' && source && !plannedNames.some((planned) => sameExerciseIdentity(planned, name))) {
      substitutionRecords.push({ from: source, to: name, meta });
      const blueprintName = plannedNames.find((planned) => sameExerciseIdentity(planned, source)) || source;
      slotPresent.set(blueprintName, name);
    }
  }
  for (const name of plannedNames) {
    if (slotPresent.has(name)) continue;
    if (Array.isArray(dayLifts[name])) {
      slotPresent.set(name, name);
      continue;
    }
    // Legacy/unmeta swap fallback: a single missing slot and one unowned lift.
    const replacement = Object.keys(dayLifts).find((candidate) => {
      if (plannedNames.some((planned) => sameExerciseIdentity(planned, candidate))) return false;
      const meta = dayMeta[candidate];
      return meta?.origin === 'swap' || meta?.replaces;
    });
    if (replacement && !slotPresent.has(name)) {
      const exists = substitutionRecords.some((record) => record.to === replacement);
      if (!exists) substitutionRecords.push({ from: name, to: replacement });
      slotPresent.set(name, replacement);
    }
  }

  for (const record of substitutionRecords) {
    add({
      id: `substitution:${record.from}->${record.to}`,
      type: 'substitution',
      label: 'Exercise substitution',
      detail: `${record.from} → ${record.to}`,
      from: record.from,
      to: record.to,
      liftName: record.to,
      retainable: true,
      origin: record.meta?.origin === 'swap' ? 'swap' : 'legacy',
    });
  }

  // Removed exercises (blueprint slot has no stored lift and no replacement).
  for (const name of plannedNames) {
    if (slotPresent.has(name)) continue;
    if (Object.prototype.hasOwnProperty.call(dayLifts, name)) continue;
    add({
      id: `removed:${name}`,
      type: 'removed-exercise',
      label: 'Exercise removed',
      detail: name,
      liftName: name,
      retainable: true,
    });
  }

  // Added exercises not representing a blueprint slot.
  const plannedSet = new Set(plannedNames);
  for (const name of Object.keys(dayLifts)) {
    if (!Array.isArray(dayLifts[name])) continue;
    const represented = [...slotPresent.values()].includes(name);
    const isReplacement = substitutionRecords.some((record) => record.to === name);
    if (represented || isReplacement) continue;
    if (plannedSet.has(name) || plannedNames.some((planned) => sameExerciseIdentity(planned, name))) continue;
    const meta = dayMeta[name];
    // A swap record that was mapped above is not an addition.
    if (meta?.origin === 'swap') continue;
    const planned = sessionSetPlan(weekData, day, name) ?? workingSetCount(dayLifts[name]);
    const target = { sets: planned, reps: '' };
    add({
      id: `added:${name}`,
      type: 'added-exercise',
      label: 'Exercise added',
      detail: name,
      liftName: name,
      sets: planned,
      reps: target.reps,
      retainable: true,
      origin: meta?.origin || 'added',
    });
  }

  // Set count changes on retained/replacement lifts.
  for (const blueprintName of plannedNames) {
    const present = slotPresent.get(blueprintName);
    if (!present || !Array.isArray(dayLifts[present])) continue;
    const baseline = baselineTarget(activeProgram, wk, day, blueprint, blueprintName);
    const explicit = sessionSetPlan(weekData, day, present);
    if (explicit == null) continue;
    const prescribed = Number(baseline?.sets);
    if (!Number.isFinite(prescribed) || explicit === prescribed) continue;
    add({
      id: `sets:${present}`,
      type: 'set-count',
      label: 'Set count changed',
      detail: `${present}: ${prescribed} → ${explicit} sets`,
      liftName: present,
      fromSets: prescribed,
      toSets: explicit,
      retainable: true,
      origin: adaptation ? 'adaptation' : 'manual',
    });
  }

  // Rep range changes (explicit session metadata).
  for (const name of Object.keys(dayMeta)) {
    const repRange = cleanName(dayMeta[name]?.repRange || dayMeta[name]?.repsOverride);
    if (!repRange) continue;
    const sourceName = replacementSource(dayMeta[name]) || name;
    const baseline = baselineTarget(activeProgram, wk, day, blueprint, plannedNames.find((p) => sameExerciseIdentity(p, sourceName)) || sourceName);
    if (repRange === String(baseline?.reps || '').trim()) continue;
    add({
      id: `reps:${name}`,
      type: 'rep-range',
      label: 'Rep range changed',
      detail: `${name}: ${baseline?.reps || '—'} → ${repRange}`,
      liftName: name,
      fromReps: String(baseline?.reps || ''),
      toReps: repRange,
      retainable: true,
    });
  }

  // Rest changes from explicit per-set rest overrides.
  for (const name of Object.keys(dayLifts)) {
    const sets = dayLifts[name];
    if (!Array.isArray(sets)) continue;
    const baselineName = substitutionRecords.find((record) => record.to === name)?.from || name;
    const baseline = baselineTarget(activeProgram, wk, day, blueprint, baselineName);
    const explicitRests = [...new Set(sets
      .filter((set) => set && !isWarmupSet(set) && set.restSec != null && set.restSec !== '')
      .map((set) => Number(set.restSec))
      .filter((value) => Number.isFinite(value) && value >= 0))];
    if (explicitRests.length !== 1) continue;
    const rest = explicitRests[0];
    const prescribed = Number(baseline?.restSec);
    if (Number.isFinite(prescribed) && prescribed === rest) continue;
    add({
      id: `rest:${name}`,
      type: 'rest',
      label: 'Rest duration changed',
      detail: `${name}: ${rest}s rest`,
      liftName: name,
      restSec: rest,
      retainable: true,
    });
  }

  // Superset configuration.
  const groupMembers = {};
  for (const name of Object.keys(dayMeta)) {
    if (!Array.isArray(dayLifts[name])) continue;
    const groupId = normaliseGroupId(dayMeta[name]?.groupId);
    if (!groupId) continue;
    if (!groupMembers[groupId]) groupMembers[groupId] = [];
    groupMembers[groupId].push(name);
  }
  for (const [groupId, members] of Object.entries(groupMembers)) {
    if (members.length < 2) continue;
    add({
      id: `superset:${[...members].sort().join('|')}`,
      type: 'superset',
      label: 'Superset configured',
      detail: `${members.join(' + ')}`,
      members: [...members],
      groupId,
      retainable: true,
    });
  }

  // Order change among represented planned lifts.
  if (plannedNames.length > 1) {
    const ordered = orderedLiftNames(weekData, day, blueprint);
    const represented = ordered.filter((name) => [...slotPresent.values()].includes(name));
    const expected = plannedNames.map((name) => slotPresent.get(name)).filter(Boolean);
    if (represented.length > 1 && represented.join('|') !== expected.join('|')) {
      add({
        id: 'order',
        type: 'order',
        label: 'Exercise order changed',
        detail: represented.join(' → '),
        order: represented,
        retainable: true,
        origin: adaptation ? 'adaptation' : 'manual',
      });
    }
  }

  // Temporary equipment switch (never retained by default).
  const usedProfile = weekData.equipmentByDay?.[day];
  const persistentProfile = typeof state?.settings?.activeEquipmentProfileId === 'string'
    ? state.settings.activeEquipmentProfileId : null;
  if (usedProfile && persistentProfile && usedProfile !== persistentProfile) {
    add({
      id: `equipment:${usedProfile}`,
      type: 'equipment',
      label: 'Temporary equipment change',
      detail: 'Used a different gym profile for this session',
      profileId: usedProfile,
      retainable: false,
      temporaryReason: 'Temporary equipment adjustment',
    });
  }
  return changes;
}

function detectOneOffChanges(state, wk, day, options) {
  // One-off workouts have no programme baseline; only explicit supersets/rest
  // are meaningful to retain when the session came from a routine.
  const weekData = state.weeks[wk];
  const dayMeta = weekData.liftMeta?.[day] || {};
  const changes = [];
  const groupMembers = {};
  for (const [name, meta] of Object.entries(dayMeta)) {
    const groupId = normaliseGroupId(meta?.groupId);
    if (!groupId) continue;
    if (!groupMembers[groupId]) groupMembers[groupId] = [];
    groupMembers[groupId].push(name);
  }
  for (const [groupId, members] of Object.entries(groupMembers)) {
    if (members.length < 2) continue;
    changes.push({
      id: `superset:${[...members].sort().join('|')}`,
      type: 'superset', label: 'Superset configured', detail: members.join(' + '),
      members: [...members], groupId, retainable: true,
    });
  }
  for (const [name, sets] of Object.entries(weekData.lifts?.[day] || {})) {
    if (!Array.isArray(sets)) continue;
    const explicitRests = [...new Set(sets
      .filter((set) => set && !isWarmupSet(set) && set.restSec != null && set.restSec !== '')
      .map((set) => Number(set.restSec)).filter((value) => Number.isFinite(value) && value >= 0))];
    if (explicitRests.length === 1) {
      changes.push({
        id: `rest:${name}`, type: 'rest', label: 'Rest duration changed',
        detail: `${name}: ${explicitRests[0]}s rest`, liftName: name, restSec: explicitRests[0], retainable: true,
      });
    }
  }
  if (options?.recoveryAdjusted) {
    for (const change of /** @type {any[]} */ (changes)) {
      change.retainable = false;
      change.temporaryReason = 'Recovery-driven adjustment for this session';
    }
  }
  return changes;
}

/**
 * Determine which scopes are available for a session and which changes can be
 * retained in each. Pure.
 */
export function retentionOptions(state, { weekKey, day, changes = [], routineId = null }) {
  const week = state?.weeks?.[String(weekKey)];
  const resolvedRoutineId = routineId || week?.sourceRoutineId || null;
  const routine = resolvedRoutineId && Array.isArray(state?.routines)
    ? state.routines.find((entry) => entry?.id === resolvedRoutineId) || null
    : null;
  const program = state?.activeProgramId ? (state.customPrograms || []).find((p) => p?.id === state.activeProgramId) : null;
  const scopes = RETENTION_SCOPES.map((scope) => {
    if (scope.id === 'today-only') return { ...scope, available: true, reason: '' };
    if (scope.id === 'this-routine') {
      return { ...scope, available: !!routine, reason: routine ? '' : 'This workout was not started from a routine.' };
    }
    if (scope.id === 'future-occurrences') {
      const hasPlan = !!state?.activeProgramId;
      return {
        ...scope,
        available: hasPlan,
        reason: hasPlan ? '' : 'No active programme to update.',
        note: program ? '' : 'Built-in plan: a personal copy will be created to keep history intact.',
      };
    }
    if (scope.id === 'remaining-programme-weeks') {
      const hasPlan = !!state?.activeProgramId;
      return { ...scope, available: hasPlan, reason: hasPlan ? '' : 'No active programme to update.' };
    }
    return { ...scope, available: false, reason: '' };
  });
  const retainable = changes.filter((change) => change.retainable !== false);
  return {
    scopes,
    changes,
    retainable,
    retainableCount: retainable.length,
    routineId: routine?.id || null,
    routineName: routine?.name || '',
    title: changes.length
      ? `You changed ${changes.length} thing${changes.length === 1 ? '' : 's'} today. Keep any for next time?`
      : '',
  };
}

function ensureEditableProgram(state, fallbackProgram) {
  if (!state) return { ok: false, reason: 'No state.' };
  const activeId = state.activeProgramId;
  if (!activeId) return { ok: false, reason: 'No active programme to update.' };
  const existing = (state.customPrograms || []).find((program) => program?.id === activeId);
  if (existing) {
    return { ok: true, program: existing, forked: false, addedProgramId: null };
  }
  if (!fallbackProgram) return { ok: false, reason: 'Programme could not be resolved.' };
  const source = clone(fallbackProgram);
  const newId = `program_personal_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const personal = {
    ...source,
    id: newId,
    sourceProgramId: state.activeProgramId,
    isPrimaryCustomization: true,
    keepName: true,
    archived: false,
  };
  if (!Array.isArray(state.customPrograms)) state.customPrograms = [];
  state.customPrograms.push(personal);
  const previousActiveId = state.activeProgramId;
  state.activeProgramId = newId;
  const activation = Array.isArray(state.activations)
    ? state.activations.find((record) => record?.id === state.activeActivationId)
    : null;
  const previousActivationProgramId = activation?.programId ?? null;
  if (activation) activation.programId = newId;
  return {
    ok: true, program: personal, forked: true, addedProgramId: newId,
    previousActiveId, previousActivationProgramId,
  };
}

function applyChangesToBlueprint(blueprint, selected, options) {
  const day = options.day;
  const key = options.weekKey || null;
  const program = options.program;
  let lifts = Array.isArray(blueprint.lifts) ? blueprint.lifts.filter((name) => typeof name === 'string' && name.trim()) : [];
  const substitutions = selected.filter((change) => change.type === 'substitution');
  const added = selected.filter((change) => change.type === 'added-exercise');
  const removed = selected.filter((change) => change.type === 'removed-exercise');
  const orderChange = selected.find((change) => change.type === 'order');
  for (const change of substitutions) {
    const index = lifts.findIndex((name) => name === change.from || sameExerciseIdentity(name, change.from));
    if (index >= 0) lifts[index] = change.to;
    else lifts.push(change.to);
    if (key) {
      const previous = weekTargetFor(program, key, day, change.from) || targetFor(program, day, change.from);
      if (previous) {
        setLiftTarget(program, day, change.to, previous, { week: key });
        clearLiftTarget(program, day, change.from, { week: key });
      }
    } else {
      renameLiftTarget(program, day, change.from, change.to);
    }
  }
  for (const change of removed) {
    lifts = lifts.filter((name) => name !== change.liftName && !sameExerciseIdentity(name, change.liftName));
    clearLiftTarget(program, day, change.liftName, key ? { week: key } : {});
  }
  for (const change of added) {
    if (!lifts.some((name) => sameExerciseIdentity(name, change.liftName))) lifts.push(change.liftName);
    const patch = {};
    if (change.sets != null) patch.sets = change.sets;
    if (change.reps) patch.reps = change.reps;
    if (Object.keys(patch).length) {
      setLiftTarget(program, day, change.liftName, patch, key ? { week: key } : {});
    }
  }
  for (const change of selected.filter((entry) => entry.type === 'set-count')) {
    setLiftTarget(program, day, change.liftName, { sets: change.toSets }, key ? { week: key } : {});
  }
  for (const change of selected.filter((entry) => entry.type === 'rep-range')) {
    setLiftTarget(program, day, change.liftName, { reps: change.toReps }, key ? { week: key } : {});
  }
  for (const change of selected.filter((entry) => entry.type === 'rest')) {
    setLiftTarget(program, day, change.liftName, { restSec: change.restSec }, key ? { week: key } : {});
  }
  for (const change of selected.filter((entry) => entry.type === 'superset')) {
    for (const member of change.members) {
      setLiftTarget(program, day, member, { groupId: change.groupId }, key ? { week: key } : {});
    }
  }
  if (orderChange && Array.isArray(orderChange.order)) {
    const wanted = orderChange.order.filter((name) => lifts.some((lift) => sameExerciseIdentity(lift, name)));
    const rest = lifts.filter((name) => !wanted.some((entry) => sameExerciseIdentity(entry, name)));
    lifts = [...wanted, ...rest];
  }
  blueprint.lifts = lifts;
  return blueprint;
}

function applyChangesToRoutine(routine, selected, activeProfileId) {
  if (!routine || !isObject(routine.days)) return false;
  const dayKeys = Object.keys(routine.days);
  for (const dayKey of dayKeys) {
    const day = routine.days[dayKey];
    if (!day || !Array.isArray(day.lifts)) continue;
    const prescriptions = routine.prescriptions?.[dayKey] || {};
    const substitutions = selected.filter((change) => change.type === 'substitution');
    const added = selected.filter((change) => change.type === 'added-exercise');
    const removed = selected.filter((change) => change.type === 'removed-exercise');
    let lifts = [...day.lifts];
    for (const change of substitutions) {
      const index = lifts.findIndex((name) => name === change.from || sameExerciseIdentity(name, change.from));
      if (index >= 0) lifts[index] = change.to;
      else lifts.push(change.to);
      if (prescriptions[change.from]) {
        prescriptions[change.to] = prescriptions[change.from];
        delete prescriptions[change.from];
      } else if (!prescriptions[change.to]) {
        prescriptions[change.to] = { sets: 3, reps: '' };
      }
    }
    for (const change of removed) {
      lifts = lifts.filter((name) => name !== change.liftName && !sameExerciseIdentity(name, change.liftName));
      delete prescriptions[change.liftName];
    }
    for (const change of added) {
      if (!lifts.some((name) => sameExerciseIdentity(name, change.liftName))) lifts.push(change.liftName);
      if (!prescriptions[change.liftName]) {
        prescriptions[change.liftName] = {
          sets: Math.max(1, Math.min(12, Number(change.sets) || 3)),
          reps: change.reps || '',
        };
      }
    }
    for (const change of selected.filter((entry) => entry.type === 'set-count')) {
      if (!prescriptions[change.liftName]) prescriptions[change.liftName] = { sets: Math.max(1, Number(change.toSets) || 3), reps: '' };
      prescriptions[change.liftName].sets = Math.max(1, Math.min(12, Number(change.toSets) || 1));
    }
    for (const change of selected.filter((entry) => entry.type === 'rep-range')) {
      if (!prescriptions[change.liftName]) prescriptions[change.liftName] = { sets: 3, reps: change.toReps };
      prescriptions[change.liftName].reps = cleanName(change.toReps);
    }
    for (const change of selected.filter((entry) => entry.type === 'rest')) {
      if (!prescriptions[change.liftName]) prescriptions[change.liftName] = { sets: 3, reps: '' };
      prescriptions[change.liftName].restSec = Math.max(0, Math.min(900, Number(change.restSec) || 0));
    }
    for (const change of selected.filter((entry) => entry.type === 'superset')) {
      for (const member of change.members) {
        if (!prescriptions[member]) prescriptions[member] = { sets: 3, reps: '' };
        prescriptions[member].groupId = change.groupId;
      }
    }
    const orderChange = selected.find((change) => change.type === 'order');
    if (orderChange && Array.isArray(orderChange.order)) {
      const wanted = orderChange.order.filter((name) => lifts.some((lift) => sameExerciseIdentity(lift, name)));
      const rest = lifts.filter((name) => !wanted.some((entry) => sameExerciseIdentity(entry, name)));
      lifts = [...wanted, ...rest];
    }
    day.lifts = lifts;
    if (!routine.prescriptions) routine.prescriptions = {};
    routine.prescriptions[dayKey] = prescriptions;
    pruneSingleMemberGroups(prescriptions);
  }
  const equipmentChange = selected.find((change) => change.type === 'equipment');
  if (equipmentChange?.profileId) routine.equipmentProfileId = equipmentChange.profileId;
  else if (activeProfileId && selected.some((change) => change.type === 'equipment')) routine.equipmentProfileId = activeProfileId;
  // A routine is a future template; never store completed-session fields.
  routine.updatedAt = new Date().toISOString();
  return true;
}

/**
 * Apply selected retained changes to the chosen scope.
 * Caller persists state after success and can call undoRetainedChanges on
 * failure/cancel. `changes` may contain full change objects or `{ id }` refs
 * from detectWorkoutChanges.
 *
 * @param {any} state
 * @param {{
 *   weekKey: string|number, day: string, scope: string,
 *   changes?: any[], changeIds?: string[], program?: any, routineId?: string|null,
 *   now?: Date,
 * }} options
 */
export function applyRetainedChanges(state, options = /** @type {any} */ ({})) {
  const { weekKey, day, scope, program = null } = options;
  if (!state || weekKey == null || !day) return { ok: false, reason: 'Workout not found.' };
  if (!RETENTION_SCOPES.some((entry) => entry.id === scope)) return { ok: false, reason: 'Unknown scope.' };
  const detected = detectWorkoutChanges(state, { weekKey, day, program });
  const requestedIds = Array.isArray(options.changeIds)
    ? new Set(options.changeIds)
    : new Set((Array.isArray(options.changes) ? options.changes : []).map((change) => typeof change === 'string' ? change : change?.id).filter(Boolean));
  const selected = selectedChangesFrom(detected, options, requestedIds);
  if (scope === 'today-only') {
    return {
      ok: true, scope, applied: [], changes: selected,
      message: 'Kept for today only. Future workouts are unchanged.',
      undo: null,
    };
  }
  const retainableSelected = selected.filter((change) => change.retainable !== false);
  if (!retainableSelected.length) {
    return { ok: false, reason: 'Select at least one change that can be kept for future workouts.' };
  }
  if (scope === 'this-routine') {
    const routineId = options.routineId || state.weeks?.[String(weekKey)]?.sourceRoutineId;
    const routine = routineId && Array.isArray(state.routines)
      ? state.routines.find((entry) => entry?.id === routineId) : null;
    if (!routine) return { ok: false, reason: 'This workout was not started from a routine.' };
    const snapshot = { scope, routineId, routineSnapshot: clone(routine) };
    const activeProfileId = getActiveEquipmentProfile(state)?.id || null;
    const applied = applyChangesToRoutine(routine, retainableSelected, activeProfileId);
    if (!applied) return { ok: false, reason: 'Could not update this routine.' };
    return {
      ok: true, scope, applied: retainableSelected,
      message: `Kept ${retainableSelected.length} change${retainableSelected.length === 1 ? '' : 's'} in ${routine.name || 'this routine'}.`,
      snapshot,
    };
  }
  if (scope === 'future-occurrences' || scope === 'remaining-programme-weeks') {
    const editable = ensureEditableProgram(state, program);
    if (!editable.ok) return { ok: false, reason: editable.reason };
    const activeProgram = editable.program;
    if (!isObject(activeProgram.days)) activeProgram.days = {};
    const snapshot = {
      scope,
      day,
      programId: activeProgram.id,
      programSnapshot: clone(activeProgram),
      weekOverridesSnapshot: clone(activeProgram.weekOverrides || {}),
      forked: editable.forked,
      addedProgramId: editable.addedProgramId,
      previousActiveId: editable.previousActiveId,
      previousActivationProgramId: editable.previousActivationProgramId,
    };
    const currentWeek = Math.max(1, Number.parseInt(String(state.currentWeek || '1'), 10) || 1);
    const totalWeeks = Math.max(1, Number.parseInt(String(activeProgram.totalWeeks || activeProgram.durationWeeks || 12), 10) || 12);
    if (scope === 'future-occurrences') {
      const template = isObject(activeProgram.days[day])
        ? activeProgram.days[day]
        : { title: 'Session', lifts: [], runs: 'Rest', desc: '' };
      // Replace the template with a normalized edit applied to a copy so the
      // change is deliberate and cannot mutate other days.
      const templateCopy = clone(template);
      templateCopy.lifts = Array.isArray(templateCopy.lifts) ? templateCopy.lifts.filter((name) => typeof name === 'string') : [];
      applyChangesToBlueprint(templateCopy, retainableSelected, { program: activeProgram, day, weekKey: null });
      activeProgram.days[day] = templateCopy;
      // Week overrides for this day in remaining weeks should not silently
      // override the new template if they are untouched identical copies.
      // Keep explicit authored overrides as they are.
    } else {
      // Remaining weeks: per-week overrides for every not-yet-completed week.
      for (let week = currentWeek; week <= totalWeeks; week += 1) {
        const weekData = state.weeks?.[String(week)];
        // Never edit a week that has already been started/finished on this day.
        if (week === currentWeek && weekData && dayHasStartedWork(weekData, day)) continue;
        const override = prepareWeekDayEdit(activeProgram, week, day);
        if (!override) continue;
        override.lifts = Array.isArray(override.lifts) ? override.lifts.filter((name) => typeof name === 'string') : [];
        applyChangesToBlueprint(override, retainableSelected, {
          program: activeProgram, day, weekKey: String(week),
        });
        setWeekDayOverride(activeProgram, week, day, override);
      }
      // Ensure remaining week scaffolds that are untouched reflect the change.
      for (let week = currentWeek; week <= totalWeeks; week += 1) {
        const weekData = state.weeks?.[String(week)];
        if (!weekData || !weekData.lifts?.[day]) continue;
        if (week === currentWeek && dayHasStartedWork(weekData, day)) continue;
        if (dayHasStartedWork(weekData, day)) continue;
        applyChangesToUnstartedScaffold(weekData, day, retainableSelected);
      }
    }
    return {
      ok: true,
      scope,
      applied: retainableSelected,
      forked: editable.forked,
      message: `${editable.forked ? 'Created a personal copy and kept' : 'Kept'} ${retainableSelected.length} change${retainableSelected.length === 1 ? '' : 's'} for ${scope === 'future-occurrences' ? 'future occurrences' : 'the remaining programme weeks'}.`,
      snapshot,
    };
  }
  return { ok: false, reason: 'Unknown scope.' };
}

function selectedChangesFrom(detected, options, requestedIds) {
  if (!requestedIds.size) return [];
  return detected.filter((change) => requestedIds.has(change.id));
}

function dayHasStartedWork(weekData, day) {
  if (!weekData) return false;
  const lifts = weekData.lifts?.[day] || {};
  for (const sets of Object.values(lifts)) {
    if (Array.isArray(sets) && sets.some((set) => isCompletedSet(set) || isValidWorkingSet(set))) return true;
  }
  const status = weekData.sessionStatus?.[day];
  return status === 'finished' || status === 'in_progress';
}

function applyChangesToUnstartedScaffold(weekData, day, selected) {
  // Only unstarted scaffolds are touched; blueprints were already updated so
  // the next reconciliation would also reset them. Do it here so an already
  // materialised next week reflects the athlete's choice immediately.
  const lifts = weekData.lifts?.[day];
  if (!lifts || typeof lifts !== 'object') return;
  for (const change of selected.filter((entry) => entry.type === 'substitution')) {
    if (Array.isArray(lifts[change.from]) && !lifts[change.to]) {
      lifts[change.to] = lifts[change.from].map((set) => ({ ...set, setupId: undefined, equipmentProfileId: undefined }));
      delete lifts[change.from];
      if (Array.isArray(weekData.liftOrder?.[day])) {
        weekData.liftOrder[day] = weekData.liftOrder[day].map((name) => (name === change.from ? change.to : name));
      }
    }
  }
  for (const change of selected.filter((entry) => entry.type === 'removed-exercise')) {
    if (Array.isArray(lifts[change.liftName])) delete lifts[change.liftName];
    if (Array.isArray(weekData.liftOrder?.[day])) {
      weekData.liftOrder[day] = weekData.liftOrder[day].filter((name) => name !== change.liftName);
    }
  }
  for (const change of selected.filter((entry) => entry.type === 'added-exercise')) {
    if (!Array.isArray(lifts[change.liftName])) {
      const count = Math.max(1, Math.min(12, Number(change.sets) || 3));
      lifts[change.liftName] = Array.from({ length: count }, () => ({ w: '', r: '', c: false }));
      if (Array.isArray(weekData.liftOrder?.[day])) weekData.liftOrder[day].push(change.liftName);
    }
  }
  for (const change of selected.filter((entry) => entry.type === 'set-count')) {
    const sets = lifts[change.liftName];
    if (!Array.isArray(sets) || sets.some(isCompletedSet)) continue;
    const target = Math.max(1, Math.min(12, Number(change.toSets) || 1));
    if (sets.length < target) {
      while (sets.length < target) sets.push({ w: '', r: '', c: false });
    } else if (sets.length > target) {
      sets.length = target;
    }
    if (!weekData.liftMeta?.[day]?.[change.liftName]) {
      if (!weekData.liftMeta) weekData.liftMeta = {};
      if (!weekData.liftMeta[day]) weekData.liftMeta[day] = {};
      if (!weekData.liftMeta[day][change.liftName]) weekData.liftMeta[day][change.liftName] = {};
    }
    weekData.liftMeta[day][change.liftName].plannedSets = target;
  }
  for (const change of selected.filter((entry) => entry.type === 'rest')) {
    const sets = lifts[change.liftName];
    if (!Array.isArray(sets)) continue;
    for (const set of sets) {
      if (!set || isWarmupSet(set) || isCompletedSet(set)) continue;
      set.restSec = Math.max(0, Math.min(900, Number(change.restSec) || 0));
    }
  }
  for (const change of selected.filter((entry) => entry.type === 'superset')) {
    if (!weekData.liftMeta) weekData.liftMeta = {};
    if (!weekData.liftMeta[day]) weekData.liftMeta[day] = {};
    for (const member of change.members) {
      if (!Array.isArray(lifts[member])) continue;
      if (!weekData.liftMeta[day][member]) weekData.liftMeta[day][member] = {};
      weekData.liftMeta[day][member].groupId = change.groupId;
    }
  }
  const orderChange = selected.find((change) => change.type === 'order');
  if (orderChange && Array.isArray(orderChange.order)) {
    const existing = new Set(Object.keys(lifts));
    const wanted = orderChange.order.filter((name) => existing.has(name));
    const rest = [...existing].filter((name) => !wanted.includes(name));
    weekData.liftOrder = weekData.liftOrder || {};
    weekData.liftOrder[day] = [...wanted, ...rest];
  }
}

/** Undo a previously applied retention snapshot. */
export function undoRetainedChanges(state, snapshot) {
  if (!state || !snapshot) return false;
  if (snapshot.scope === 'this-routine') {
    const routine = (state.routines || []).find((entry) => entry?.id === snapshot.routineId);
    if (!routine || !snapshot.routineSnapshot) return false;
    for (const key of Object.keys(routine)) delete routine[key];
    Object.assign(routine, clone(snapshot.routineSnapshot));
    return true;
  }
  if (snapshot.scope === 'future-occurrences' || snapshot.scope === 'remaining-programme-weeks') {
    const program = (state.customPrograms || []).find((entry) => entry?.id === snapshot.programId);
    if (program && snapshot.programSnapshot) {
      for (const key of Object.keys(program)) delete program[key];
      Object.assign(program, clone(snapshot.programSnapshot));
    }
    if (snapshot.forked && snapshot.addedProgramId) {
      state.customPrograms = (state.customPrograms || []).filter((entry) => entry?.id !== snapshot.addedProgramId);
      if (snapshot.previousActiveId) state.activeProgramId = snapshot.previousActiveId;
      const activation = (state.activations || []).find((record) => record?.id === state.activeActivationId);
      if (activation && snapshot.previousActivationProgramId != null) activation.programId = snapshot.previousActivationProgramId;
    }
    return true;
  }
  return false;
}

export { plannedSetsForLift };
