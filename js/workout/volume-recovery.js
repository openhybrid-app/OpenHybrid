// @ts-check
// =============================================================================
// HISTORICAL VOLUME RECOVERY (js/workout/volume-recovery.js)
//
// Reversible, explicit recovery for completed historical rows whose frozen
// calculation snapshot was stamped by the pre-0.40.1 bug with
// `implementsMovedPerRep: 0` on an external weighted repetition exercise.
//
// Safety properties:
//   - Read-only preview never mutates state.
//   - Only completed/finished historical rows with the exact old bug signature
//     are candidates; in-progress drafts, invalid snapshots, warm-ups and active
//     sessions are ignored.
//   - Original weights, reps, dates, exercise names, notes, PR flags and all
//     other fields are preserved. The frozen e1RM/PR policy is NOT changed.
//   - Known-safe reviewed/rule conventions apply only after an explicit preview
//     and apply call; ambiguous/unknown rows require an explicit convention
//     choice and fail closed until every ambiguity is confirmed.
//   - A compact backup of exact before/after snapshots enables exact rollback.
//   - Idempotent: after recovery a second preview finds zero affected rows.
// =============================================================================
import { calculateSet, hasSetCalculation } from './set-calculator.js';
import { SET_CALC_VERSION, validCalculationSnapshot } from './set-conventions.js';
import { catalogueLoadModel, mergeLoadModel } from '../exercises/load-model.js';
import { resolveExercise } from '../exercises/catalog.js';
import { classifyLoadEntry } from '../exercises/load-classification.js';
import { exerciseConfigKey, getExercisePrefs } from './exercise-prefs.js';
import { accountStrengthSets } from './volume-accounting.js';
import { isCompletedSet, isWarmupSet, setSummary } from '../set-utils.js';

export const VOLUME_RECOVERY_CONVENTIONS = Object.freeze([
  { id: 'combined', label: 'One combined load (barbell / EZ bar / stack / single dumbbell)', fields: {
    implementsMovedPerRep: 1, weightEntryDefault: 'combined', laterality: 'bilateral',
    repEntryDefault: 'standard', sideUnit: null, sideStructure: 'paired',
  } },
  { id: 'pair-per-hand', label: 'Pair of dumbbells entered per hand', fields: {
    implementsMovedPerRep: 2, weightEntryDefault: 'per-implement', laterality: 'bilateral',
    repEntryDefault: 'standard', sideUnit: null, sideStructure: 'paired',
  } },
  { id: 'single-per-side', label: 'One implement, reps per side (unilateral)', fields: {
    implementsMovedPerRep: 1, weightEntryDefault: 'combined', laterality: 'unilateral',
    repEntryDefault: 'per-side', sideStructure: 'paired',
  } },
  { id: 'pair-per-side', label: 'Pair entered per hand, reps per side (unilateral / paired)', fields: {
    implementsMovedPerRep: 2, weightEntryDefault: 'per-implement', laterality: 'unilateral',
    repEntryDefault: 'per-side', sideStructure: 'paired',
  } },
  { id: 'alternating-single', label: 'One implement moved at a time, alternating sides', fields: {
    implementsMovedPerRep: 1, weightEntryDefault: 'combined', laterality: 'alternating',
    repEntryDefault: 'per-side', sideStructure: 'paired',
  } },
  { id: 'keep', label: 'Keep this historical row unchanged', keep: true },
]);

const CONVENTION_BY_ID = new Map(VOLUME_RECOVERY_CONVENTIONS.map((entry) => [entry.id, entry]));

const clone = (value) => value == null ? value : JSON.parse(JSON.stringify(value));
const stable = (value) => JSON.stringify(value ?? null);

/**
 * Is this snapshot the exact pre-0.40.1 zero-implement external repetition bug?
 * @param {any} set
 */
export function isAffectedZeroImplementSnapshot(set) {
  if (!set || typeof set !== 'object') return false;
  if (set.calcVersion !== SET_CALC_VERSION || !hasSetCalculation(set)) return false;
  if (isWarmupSet(set)) return false;
  const performed = isCompletedSet(set)
    || [set?.sides?.left, set?.sides?.right].some((side) => side?.c === true);
  if (!performed) return false;
  const calc = set.calc;
  if (!validCalculationSnapshot(calc)) return false;
  if (calc.loadClass !== 'external-load') return false;
  if (calc.loadMode !== 'weighted') return false;
  if (Number(calc.implementsMovedPerRep) !== 0) return false;
  // A frozen weighted external row zeroed only because its convention was not
  // confirmed has the combined/standard fallback shape.
  return calc.weightEntry === 'combined' && calc.repEntry === 'standard';
}

function activeContext(options = {}) {
  const keys = new Set(Array.isArray(options.activeSessionKeys) ? options.activeSessionKeys.filter(Boolean).map(String) : []);
  return keys;
}

function sessionKeyFor(state, weekKey, day, week) {
  if (week?.sessionId) return `session:${week.sessionId}:${day}`;
  const activation = week?.activationId || state?.activeActivationId || 'legacy';
  return `program:${activation}:${weekKey}:${day}`;
}

function skipDayForRecovery(state, weekKey, week, day, activeKeys) {
  if (!week || !day) return true;
  if (week.sessionStatus?.[day] === 'in_progress') return true;
  if (activeKeys.has(sessionKeyFor(state, weekKey, day, week))) return true;
  if (state?.activeStrengthSessionKey && String(state.activeStrengthSessionKey) === String(weekKey)) return true;
  return false;
}

function userConventionModel(state, name, set) {
  if (!state) return null;
  const key = exerciseConfigKey(name);
  const prefs = state?.settings?.exercisePrefs?.[key];
  if (!prefs || typeof prefs !== 'object') return null;
  let model = catalogueLoadModel(name);
  let source = '';
  if (prefs.loadModel && typeof prefs.loadModel === 'object' && Object.keys(prefs.loadModel).length > 0) {
    model = mergeLoadModel(model, prefs.loadModel);
    source = 'user-convention';
  }
  // A historical setup stamp resolves only that setup's archived/current
  // override; the current active setup is never applied to a row that did not
  // record it.
  if (set?.setupId && Array.isArray(prefs.setups)) {
    const setup = prefs.setups.find((item) => item && item.id === set.setupId && item.loadModel
      && typeof item.loadModel === 'object' && Object.keys(item.loadModel).length > 0);
    if (setup) {
      model = mergeLoadModel(model, setup.loadModel);
      source = 'setup-convention';
    }
  }
  if (set?.loadModel && typeof set.loadModel === 'object' && Object.keys(set.loadModel).length > 0) {
    model = mergeLoadModel(model, set.loadModel);
    if (!source) source = 'set-convention';
  }
  if (!source) return null;
  return { model, source };
}

function resolveProposedModel(state, name, set, choiceId) {
  const entry = resolveExercise(name);
  const base = catalogueLoadModel(name);
  const choice = choiceId ? CONVENTION_BY_ID.get(choiceId) : null;
  if (choice?.fields) {
    return {
      model: { ...base, ...choice.fields, requiresConfirmation: false },
      source: 'explicit-confirmation',
      ambiguous: false,
      ambiguousReason: '',
      entry,
    };
  }
  const userResolution = userConventionModel(state, name, set);
  if (userResolution) {
    const userModel = userResolution.model;
    const usable = userModel.loadClass === 'external-load'
      && Number(userModel.implementsMovedPerRep) > 0
      && userModel.defaultLoadMode !== 'banded';
    return {
      model: userModel,
      source: userResolution.source,
      ambiguous: !usable,
      ambiguousReason: usable ? '' : 'saved user convention is not a weighted external repetition convention',
      entry,
    };
  }
  const ambiguousReason = !entry
    ? 'uncatalogued exercise name — confirm its loading convention'
    : base.requiresConfirmation
      ? 'catalogue default is ambiguous for this exercise — confirm its loading convention'
      : base.loadClass !== 'external-load'
        ? 'current catalogue metadata classifies this as non-external — confirm its historical loading convention'
        : base.defaultLoadMode === 'banded'
          ? 'band exercise — confirm how its historical load was entered'
          : '';
  return {
    model: base,
    source: base.modelSource || 'catalogue',
    ambiguous: ambiguousReason !== '',
    ambiguousReason,
    entry,
  };
}

function proposedSnapshotPatch(model, oldCalc) {
  const calc = { ...oldCalc };
  calc.version = SET_CALC_VERSION;
  calc.loadClass = model.loadClass;
  calc.loadMode = oldCalc.loadMode || 'weighted';
  calc.laterality = model.laterality || 'bilateral';
  calc.sideStructure = model.sideStructure || 'paired';
  calc.implementsMovedPerRep = Number(model.implementsMovedPerRep) || 0;
  calc.weightEntry = model.weightEntryDefault || model.weightEntry || 'combined';
  calc.repEntry = model.repEntryDefault || model.repEntry || (calc.laterality !== 'bilateral' ? 'per-side' : 'standard');
  calc.sideUnit = model.sideUnit ?? oldCalc.sideUnit ?? null;
  // Preserve the frozen PR/e1RM policy and side-logging history. Volume is
  // repaired independently from e1RM/PR eligibility.
  calc.e1rmPolicy = oldCalc.e1rmPolicy;
  calc.sideLogging = oldCalc.sideLogging === 'independent'
    && calc.laterality !== 'bilateral' && calc.sideStructure === 'paired'
    ? 'independent' : 'paired';
  if (oldCalc.side === 'left' || oldCalc.side === 'right') calc.side = oldCalc.side;
  else delete calc.side;
  return calc;
}

function evaluateSet(state, weekKey, day, lift, index, set, options) {
  if (!isAffectedZeroImplementSnapshot(set)) return null;
  const key = `${weekKey}|${day}|${lift}|${index}`;
  const choiceId = options.choices?.[key];
  if (choiceId === 'keep') {
    return {
      key, weekKey, day, lift, setIndex: index,
      oldCalc: clone(set.calc), oldVolumeKg: 0,
      proposedCalc: clone(set.calc), newVolumeKg: 0,
      keep: true, confidence: 'explicit-keep', resolved: true,
      source: 'explicit-keep', ambiguousReason: '', classification: { category: 'kept', label: 'Kept unchanged' },
    };
  }
  const resolvedModel = resolveProposedModel(state, lift, set, choiceId);
  const model = resolvedModel.model;
  const proposedCalc = proposedSnapshotPatch(model, set.calc);
  const hypothetical = { ...set, calcVersion: SET_CALC_VERSION, calc: proposedCalc };
  const calc = calculateSet(hypothetical);
  const classification = classifyLoadEntry(resolvedModel.entry || { name: lift, equipment: [] }, model);
  const oldVolumeKg = calculateSet(set).volumeKg;
  const resolved = !resolvedModel.ambiguous;
  return {
    key, weekKey, day, lift, setIndex: index,
    oldCalc: clone(set.calc), oldVolumeKg, setSummary: setSummary(set),
    proposedCalc, newVolumeKg: resolved ? calc.volumeKg : oldVolumeKg,
    keep: false,
    confidence: resolvedModel.ambiguous ? 'ambiguous' : 'known-safe',
    resolved,
    source: resolvedModel.source,
    ambiguousReason: resolvedModel.ambiguousReason,
    classification,
    oldSnapshot: clone(set.calc),
  };
}

/**
 * Read-only preview of zero-implement historical snapshots with old/new totals.
 * @param {any} state
 * @param {{ choices?: Record<string, string>, activeSessionKeys?: string[] }} [options]
 */
export function previewVolumeRecovery(state, options = /** @type {any} */ ({})) {
  const activeKeys = activeContext(options);
  const workouts = [];
  let affectedSetCount = 0;
  let knownSafeSetCount = 0;
  let ambiguousSetCount = 0;
  let unresolvedAmbiguousCount = 0;
  let totalBeforeExact = 0;
  let totalAfterExact = 0;

  for (const [weekKey, week] of Object.entries(state?.weeks || {})) {
    if (!week || typeof week !== 'object' || !week.lifts || typeof week.lifts !== 'object') continue;
    for (const [day, dayLifts] of Object.entries(week.lifts)) {
      if (!dayLifts || typeof dayLifts !== 'object' || skipDayForRecovery(state, weekKey, week, day, activeKeys)) continue;
      /** @type {any[]} */
      const evaluated = [];
      for (const [lift, sets] of Object.entries(dayLifts)) {
        if (!Array.isArray(sets)) continue;
        sets.forEach((set, setIndex) => {
          const item = evaluateSet(state, weekKey, day, lift, setIndex, set, options);
          if (item) evaluated.push(item);
        });
      }
      if (!evaluated.length) continue;

      const beforeTotals = accountStrengthSets(
        Object.values(dayLifts).flatMap((sets) => Array.isArray(sets) ? sets : []),
      );
      const patchedDay = {};
      for (const [lift, sets] of Object.entries(dayLifts)) {
        if (!Array.isArray(sets)) continue;
        patchedDay[lift] = sets.map((set, setIndex) => {
          const match = evaluated.find((entry) => entry.lift === lift && entry.setIndex === setIndex);
          if (!match || !match.resolved || match.keep) return set;
          return { ...set, calcVersion: SET_CALC_VERSION, calc: match.proposedCalc };
        });
      }
      const afterTotals = accountStrengthSets(
        Object.values(patchedDay).flatMap((sets) => Array.isArray(sets) ? sets : []),
      );
      const beforeKg = round2(beforeTotals.workingVolumeKg);
      const afterKg = round2(afterTotals.workingVolumeKg);
      const sets = evaluated.map((entry) => {
        affectedSetCount += 1;
        if (entry.confidence === 'ambiguous') {
          ambiguousSetCount += 1;
          if (!entry.resolved) unresolvedAmbiguousCount += 1;
        } else if (entry.confidence === 'known-safe') {
          knownSafeSetCount += 1;
        }
        return {
          ...entry,
          oldVolumeKg: round2(entry.oldVolumeKg),
          newVolumeKg: round2(entry.newVolumeKg),
          deltaKg: round2(entry.newVolumeKg - entry.oldVolumeKg),
        };
      });
      workouts.push({
        key: `${weekKey}|${day}`,
        weekKey, day,
        date: week.dates?.[day] || null,
        title: week.sessionTitle || week.lifts?.[day]?.title || '',
        beforeKg,
        afterKg,
        deltaKg: round2(afterKg - beforeKg),
        sets,
      });
      totalBeforeExact += beforeKg;
      totalAfterExact += afterKg;
    }
  }

  const ambiguousKeys = workouts.flatMap((workout) => workout.sets
    .filter((entry) => entry.confidence === 'ambiguous' && !entry.resolved)
    .map((entry) => entry.key));
  return {
    ok: true,
    affectedSetCount,
    workoutCount: workouts.length,
    knownSafeSetCount,
    ambiguousSetCount,
    unresolvedAmbiguousCount,
    ambiguousKeys,
    totalBeforeKg: round2(totalBeforeExact),
    totalAfterKg: round2(totalAfterExact),
    deltaKg: round2(totalAfterExact - totalBeforeExact),
    workouts,
  };
}

/**
 * Apply a previewed recovery plan. Fails closed when any ambiguous convention is
 * unconfirmed or the state changed since preview. Only affected set snapshots
 * are rewritten; a compact exact backup is returned for rollback.
 * @param {any} state
 * @param {{ choices?: Record<string, string>, activeSessionKeys?: string[], now?: string|number }} [options]
 */
export function applyVolumeRecovery(state, options = /** @type {any} */ ({})) {
  const preview = previewVolumeRecovery(state, options);
  if (preview.unresolvedAmbiguousCount > 0) {
    return {
      ok: false,
      reason: 'ambiguous-conventions-unconfirmed',
      missing: preview.ambiguousKeys,
      preview,
    };
  }
  const items = preview.workouts.flatMap((workout) => workout.sets)
    .filter((entry) => entry.resolved && !entry.keep);
  const entries = [];
  const staged = [];
  for (const item of items) {
    const week = state?.weeks?.[item.weekKey];
    const set = week?.lifts?.[item.day]?.[item.lift]?.[item.setIndex];
    if (!set) return { ok: false, reason: 'state-changed', preview };
    if (stable(set.calc) !== stable(item.oldCalc) || set.calcVersion !== SET_CALC_VERSION) {
      return { ok: false, reason: 'state-changed', preview };
    }
    const after = {
      calcVersion: SET_CALC_VERSION,
      calc: clone(item.proposedCalc),
    };
    staged.push({ set, after });
    entries.push({
      key: item.key,
      weekKey: item.weekKey,
      day: item.day,
      lift: item.lift,
      setIndex: item.setIndex,
      before: { calcVersion: set.calcVersion, calc: clone(set.calc) },
      after,
    });
  }
  for (const { set, after } of staged) {
    set.calcVersion = after.calcVersion;
    set.calc = clone(after.calc);
  }
  const orNow = options.now != null ? options.now : Date.now();
  const createdAt = typeof orNow === 'number' ? new Date(orNow).toISOString() : String(orNow);
  return {
    ok: true,
    preview,
    changedSetCount: entries.length,
    beforeKg: preview.totalBeforeKg,
    afterKg: preview.totalAfterKg,
    deltaKg: preview.deltaKg,
    backup: {
      version: 1,
      kind: 'openhybrid-volume-recovery',
      createdAt,
      entries,
    },
  };
}

/**
 * Restore exact pre-recovery snapshots from a saved backup. Conflicting rows
 * (edited after recovery) are skipped and reported rather than overwritten.
 * @param {any} state
 * @param {any} backup
 */
export function rollbackVolumeRecovery(state, backup) {
  if (!backup || backup.version !== 1 || backup.kind !== 'openhybrid-volume-recovery' || !Array.isArray(backup.entries)) {
    return { ok: false, reason: 'invalid-backup', restoredSetCount: 0, skippedSetCount: 0, conflicts: [] };
  }
  let restoredSetCount = 0;
  let skippedSetCount = 0;
  const conflicts = [];
  for (const entry of backup.entries) {
    const set = state?.weeks?.[entry.weekKey]?.lifts?.[entry.day]?.[entry.lift]?.[entry.setIndex];
    if (!set) { conflicts.push({ key: entry.key, reason: 'missing-set' }); continue; }
    const currentVersion = set.calcVersion;
    const currentCalc = set.calc;
    if (stable(currentCalc) === stable(entry.before?.calc) && currentVersion === entry.before?.calcVersion) {
      skippedSetCount += 1;
      continue;
    }
    if (stable(currentCalc) !== stable(entry.after?.calc) || currentVersion !== entry.after?.calcVersion) {
      conflicts.push({ key: entry.key, reason: 'changed-after-recovery' });
      continue;
    }
    if (entry.before && Object.prototype.hasOwnProperty.call(entry.before, 'calcVersion') && entry.before.calcVersion !== undefined) {
      set.calcVersion = entry.before.calcVersion;
    } else {
      delete set.calcVersion;
    }
    if (entry.before && Object.prototype.hasOwnProperty.call(entry.before, 'calc')) set.calc = clone(entry.before.calc);
    else delete set.calc;
    restoredSetCount += 1;
  }
  return {
    ok: conflicts.length === 0,
    restoredSetCount,
    skippedSetCount,
    conflicts,
  };
}

function round2(value) {
  const n = Number(value) || 0;
  return Math.round(n * 100) / 100;
}
