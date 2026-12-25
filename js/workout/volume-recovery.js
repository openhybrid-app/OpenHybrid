// @ts-check
// =============================================================================
// HISTORICAL VOLUME RECOVERY (js/workout/volume-recovery.js)
//
// Reversible, explicit, atomic recovery for completed historical rows whose
// frozen calculation snapshot was stamped by the pre-0.40.1 bug with
// `implementsMovedPerRep: 0` on an external weighted repetition exercise.
//
// Safety properties:
//   - Read-only preview never mutates state.
//   - Only completed/finished historical rows with the exact old defect
//     signature are candidates; in-progress drafts, invalid snapshots, warm-ups
//     and active sessions are ignored.
//   - Original weights, reps, dates, exercise names, notes, effort, setup,
//     convention, PR flags and all other fields are preserved. The frozen
//     e1RM/PR policy is NOT changed.
//   - Known-safe reviewed/rule conventions apply only after an explicit preview
//     and apply call; ambiguous/unknown rows require an explicit convention
//     choice and fail closed until every ambiguity is confirmed.
//   - Every affected row is bound to stable identity where present, occurrence
//     context and deterministic full-row fingerprints (legacy fallback).
//   - Apply and rollback validate every row and the source dataset before any
//     mutation, and are all-or-nothing.
//   - Backups are compact exact before/after snapshots; a stale preview or a
//     backup from another profile/import/restored dataset is rejected.
//   - Idempotent: after recovery a second preview finds zero affected rows.
// =============================================================================
import { calculateSet, hasSetCalculation } from './set-calculator.js';
import { SET_CALC_VERSION, validCalculationSnapshot } from './set-conventions.js';
import { catalogueLoadModel, mergeLoadModel } from '../exercises/load-model.js';
import { resolveExercise } from '../exercises/catalog.js';
import { classifyLoadEntry } from '../exercises/load-classification.js';
import { exerciseConfigKey } from './exercise-prefs.js';
import { isCompletedSet, isWarmupSet, setSummary } from '../set-utils.js';
import { accountStrengthSets } from './volume-accounting.js';

export const VOLUME_RECOVERY_BACKUP_VERSION = 2;
export const VOLUME_RECOVERY_KIND = 'openhybrid-volume-recovery';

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
const isRecord = (value) => !!value && typeof value === 'object' && !Array.isArray(value);

function canonicalize(value) {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (isRecord(value)) {
    const out = {};
    for (const key of Object.keys(value).sort()) {
      if (value[key] !== undefined) out[key] = canonicalize(value[key]);
    }
    return out;
  }
  if (typeof value === 'number' && !Number.isFinite(value)) return null;
  return value;
}

function stableStringify(value) {
  return JSON.stringify(canonicalize(value));
}

/** Deterministic non-cryptographic fingerprint for local consistency checks. */
function fingerprint(value) {
  const text = typeof value === 'string' ? value : stableStringify(value);
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 = Math.imul(h2 ^ code, 0x85ebca6b);
    h2 ^= h2 >>> 13;
  }
  h1 = (h1 ^ (h1 >>> 16)) >>> 0;
  h2 = (h2 ^ (h2 >>> 16)) >>> 0;
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

function stripCalcFields(set) {
  const copy = { ...set };
  delete copy.calcVersion;
  delete copy.calc;
  return copy;
}

function rowFingerprint(set) {
  return fingerprint(set);
}

function rowContentFingerprint(set) {
  return fingerprint(stripCalcFields(set));
}

function stableSetIdentity(set) {
  if (!isRecord(set)) return null;
  for (const key of ['performedSetId', 'setId', 'rowId', 'id']) {
    const value = set[key];
    if (typeof value === 'string' && value.trim()) return { key, value: value.trim() };
  }
  return null;
}

function weekOccurrence(state, weekKey, day, lift, setIndex, liftOrdinal, liftSetCount = null) {
  const week = state?.weeks?.[weekKey];
  return {
    activationId: typeof week?.activationId === 'string' ? week.activationId : null,
    sessionId: typeof week?.sessionId === 'string' ? week.sessionId : null,
    date: week?.dates?.[day] ?? null,
    liftOrdinal: Number.isInteger(liftOrdinal) ? liftOrdinal : null,
    liftSetCount: Number.isInteger(liftSetCount) ? liftSetCount : null,
  };
}

function currentLiftOrdinal(state, weekKey, day, lift) {
  const week = state?.weeks?.[weekKey];
  const order = week?.liftOrder?.[day];
  if (Array.isArray(order)) return order.indexOf(lift);
  const lifts = week?.lifts?.[day];
  return lifts && typeof lifts === 'object' ? Object.keys(lifts).indexOf(lift) : -1;
}

function currentLiftSetCount(state, weekKey, day, lift) {
  const sets = state?.weeks?.[weekKey]?.lifts?.[day]?.[lift];
  return Array.isArray(sets) ? sets.length : -1;
}

function occurrencesMatch(entryOccurrence, current) {
  if (!isRecord(entryOccurrence) || !isRecord(current)) return false;
  return entryOccurrence.activationId === current.activationId
    && entryOccurrence.sessionId === current.sessionId
    && entryOccurrence.date === current.date
    && (entryOccurrence.liftOrdinal == null || current.liftOrdinal === entryOccurrence.liftOrdinal)
    && (entryOccurrence.liftSetCount == null || current.liftSetCount === entryOccurrence.liftSetCount);
}

function identityMatches(entry, currentSet, state, locator) {
  if (!isRecord(currentSet)) return false;
  const storedIdentity = entry?.identity;
  if (isRecord(storedIdentity) && (storedIdentity.stableId || storedIdentity.stableIdKey)) {
    const current = stableSetIdentity(currentSet);
    if (!current || current.key !== storedIdentity.stableIdKey || current.value !== storedIdentity.stableId) return false;
  }
  const occurrence = weekOccurrence(
    state, locator.weekKey, locator.day, locator.lift, locator.setIndex,
    currentLiftOrdinal(state, locator.weekKey, locator.day, locator.lift),
    currentLiftSetCount(state, locator.weekKey, locator.day, locator.lift),
  );
  if (!occurrencesMatch(entry?.occurrence, occurrence)) return false;
  return true;
}

function setupFingerprint(state) {
  const settings = isRecord(state?.settings) ? state.settings : {};
  return fingerprint({
    exercisePrefs: settings.exercisePrefs || {},
    activeEquipmentProfileId: settings.activeEquipmentProfileId ?? null,
    equipmentProfiles: settings.equipmentProfiles || [],
    equipment: settings.equipment || null,
    bandWeights: settings.bandWeights || null,
  });
}

function datasetIdentity(state) {
  const settings = isRecord(state?.settings) ? state.settings : {};
  const schemaVersion = state?.schemaVersion ?? null;
  const activeActivationId = state?.activeActivationId ?? null;
  const activeProgramId = state?.activeProgramId ?? null;
  const sex = settings.sex ?? null;
  const name = settings.name ?? null;
  const setup = setupFingerprint(state);
  return {
    schemaVersion,
    activeActivationId,
    activeProgramId,
    sex,
    name,
    setupFingerprint: setup,
    fingerprint: fingerprint({ schemaVersion, activeActivationId, activeProgramId, sex, name, setup }),
  };
}

function stateFingerprint(state) {
  return fingerprint({
    schemaVersion: state?.schemaVersion ?? null,
    activeActivationId: state?.activeActivationId ?? null,
    activeProgramId: state?.activeProgramId ?? null,
    currentWeek: state?.currentWeek ?? null,
    settings: isRecord(state?.settings) ? state.settings : {},
    weeks: isRecord(state?.weeks) ? state.weeks : {},
  });
}

function datasetMatches(backup, state) {
  if (!isRecord(backup) || !isRecord(backup.dataset)) return false;
  const current = datasetIdentity(state);
  return backup.dataset.schemaVersion === current.schemaVersion
    && backup.dataset.activeActivationId === current.activeActivationId
    && backup.dataset.activeProgramId === current.activeProgramId
    && backup.dataset.sex === current.sex
    && backup.dataset.name === current.name
    && backup.dataset.setupFingerprint === current.setupFingerprint
    && backup.dataset.fingerprint === current.fingerprint;
}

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
      ? (base.requiresConfirmationReason || 'catalogue default is ambiguous for this exercise — confirm its loading convention')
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

function planFingerprintFor(state, preview, choices) {
  return fingerprint({
    stateFingerprint: stateFingerprint(state),
    choices: canonicalize(choices || {}),
    previewTotals: {
      affectedSetCount: preview.affectedSetCount,
      workoutCount: preview.workoutCount,
      unresolvedAmbiguousCount: preview.unresolvedAmbiguousCount,
      totalBeforeKg: preview.totalBeforeKg,
      totalAfterKg: preview.totalAfterKg,
      deltaKg: preview.deltaKg,
      workouts: preview.workouts.map((workout) => ({
        key: workout.key,
        beforeKg: workout.beforeKg,
        afterKg: workout.afterKg,
        sets: workout.sets.map((entry) => ({
          key: entry.key,
          resolved: entry.resolved,
          keep: entry.keep,
          confidence: entry.confidence,
          oldVolumeKg: entry.oldVolumeKg,
          newVolumeKg: entry.newVolumeKg,
          proposedCalc: entry.keep ? null : entry.proposedCalc,
        })),
      })),
    },
  });
}

function round2(value) {
  const n = Number(value) || 0;
  return Math.round(n * 100) / 100;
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
      const evaluated = [];
      for (const [lift, sets] of Object.entries(dayLifts)) {
        if (!Array.isArray(sets)) continue;
        sets.forEach((set, setIndex) => {
          const item = evaluateSet(state, weekKey, day, lift, setIndex, set, options);
          if (item) {
            const ordinal = currentLiftOrdinal(state, weekKey, day, lift);
            item.liftOrdinal = ordinal;
            item.identity = {
              stableIdKey: stableSetIdentity(set)?.key ?? null,
              stableId: stableSetIdentity(set)?.value ?? null,
              occurrence: weekOccurrence(state, weekKey, day, lift, setIndex, ordinal, Array.isArray(sets) ? sets.length : null),
              beforeFingerprint: rowFingerprint(set),
              beforeContentFingerprint: rowContentFingerprint(set),
            };
            evaluated.push(item);
          }
        });
      }
      if (!evaluated.length) continue;

      const beforeTotals = accountSets(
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
      const afterTotals = accountSets(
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
        date: week.dates?.[day] ?? null,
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
  const preview = {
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
    dataset: datasetIdentity(state),
  };
  return {
    ...preview,
    planFingerprint: planFingerprintFor(state, preview, options.choices || {}),
  };
}

function accountSets(sets) {
  return accountStrengthSets(sets);
}

/**
 * Apply a previewed recovery plan. Fails closed when any ambiguous convention is
 * unconfirmed, the state/preview changed since preview, or any row identity
 * moved/changed. No mutation occurs until every row validates.
 * @param {any} state
 * @param {{ choices?: Record<string, string>, activeSessionKeys?: string[], now?: string|number, expectedPreviewFingerprint?: string }} [options]
 */
/**
 * Replace validated set rows by cloning only the touched week/day/lift shells.
 * Immutable week references let split-storage slice diffing and persistence
 * rollback detect archived-week corrections without mutating shared refs.
 */
function replaceRows(state, replacements) {
  if (!Array.isArray(replacements) || !replacements.length) return;
  const touchedWeeks = new Map();
  for (const { locator, row } of replacements) {
    const originalWeek = state?.weeks?.[locator.weekKey];
    if (!originalWeek) continue;
    let week = touchedWeeks.get(locator.weekKey);
    if (!week) {
      week = { ...originalWeek, lifts: { ...(originalWeek.lifts || {}) } };
      touchedWeeks.set(locator.weekKey, week);
    }
    const originalDay = originalWeek.lifts?.[locator.day];
    let dayLifts = week.lifts[locator.day];
    if (dayLifts === originalDay) {
      dayLifts = { ...(dayLifts || {}) };
      week.lifts[locator.day] = dayLifts;
    }
    const originalSets = originalDay?.[locator.lift];
    let sets = dayLifts[locator.lift];
    if (sets === originalSets) {
      sets = Array.isArray(sets) ? sets.slice() : [];
      dayLifts[locator.lift] = sets;
    }
    if (!Array.isArray(sets) || locator.setIndex == null || locator.setIndex < 0 || locator.setIndex >= sets.length) continue;
    sets[locator.setIndex] = row;
  }
  for (const [weekKey, week] of touchedWeeks) state.weeks[weekKey] = week;
}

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
  if (options.expectedPreviewFingerprint && options.expectedPreviewFingerprint !== preview.planFingerprint) {
    return {
      ok: false,
      reason: 'stale-preview',
      preview,
      expectedPreviewFingerprint: options.expectedPreviewFingerprint,
      actualPreviewFingerprint: preview.planFingerprint,
    };
  }
  const items = preview.workouts.flatMap((workout) => workout.sets)
    .filter((entry) => entry.resolved && !entry.keep);
  const entries = [];
  const staged = [];
  const seenLocators = new Set();
  for (const item of items) {
    const locator = { weekKey: item.weekKey, day: item.day, lift: item.lift, setIndex: item.setIndex };
    const locatorKey = `${locator.weekKey}|${locator.day}|${locator.lift}|${locator.setIndex}`;
    if (seenLocators.has(locatorKey)) return { ok: false, reason: 'invalid-preview', preview };
    seenLocators.add(locatorKey);
    const week = state?.weeks?.[item.weekKey];
    const set = week?.lifts?.[item.day]?.[item.lift]?.[item.setIndex];
    if (!set) return { ok: false, reason: 'state-changed', preview };
    if (!identityMatches({ identity: { ...item.identity, stableIdKey: item.identity?.stableIdKey, stableId: item.identity?.stableId }, occurrence: item.identity?.occurrence }, set, state, locator)) {
      return { ok: false, reason: 'state-changed', preview };
    }
    if (rowFingerprint(set) !== item.identity.beforeFingerprint
      || rowContentFingerprint(set) !== item.identity.beforeContentFingerprint
      || stableStringify(set.calc) !== stableStringify(item.oldCalc)
      || set.calcVersion !== SET_CALC_VERSION) {
      return { ok: false, reason: 'state-changed', preview };
    }
    const afterSet = { ...set, calcVersion: SET_CALC_VERSION, calc: clone(item.proposedCalc) };
    const before = {
      hasCalcVersion: Object.prototype.hasOwnProperty.call(set, 'calcVersion'),
      calcVersion: set.calcVersion,
      hasCalc: Object.prototype.hasOwnProperty.call(set, 'calc'),
      calc: clone(set.calc),
    };
    const after = {
      calcVersion: SET_CALC_VERSION,
      calc: clone(item.proposedCalc),
    };
    staged.push({ set, after, before, locator });
    entries.push({
      key: item.key,
      locator,
      occurrence: clone(item.identity.occurrence),
      identity: {
        stableIdKey: item.identity.stableIdKey,
        stableId: item.identity.stableId,
        liftOrdinal: item.identity.occurrence.liftOrdinal,
      },
      before,
      after,
      beforeFingerprint: item.identity.beforeFingerprint,
      beforeContentFingerprint: item.identity.beforeContentFingerprint,
      afterFingerprint: rowFingerprint(afterSet),
      afterContentFingerprint: rowContentFingerprint(afterSet),
    });
  }
  // All rows validated; now replace atomically through cloned week shells so
  // both compact-root and split-storage archived slices observe the change.
  replaceRows(state, staged.map(({ set, after, locator }) => ({
    locator,
    row: { ...set, calcVersion: after.calcVersion, calc: clone(after.calc) },
  })));
  const orNow = options.now != null ? options.now : Date.now();
  const createdAt = typeof orNow === 'number' ? new Date(orNow).toISOString() : String(orNow);
  const backup = {
    version: VOLUME_RECOVERY_BACKUP_VERSION,
    kind: VOLUME_RECOVERY_KIND,
    createdAt,
    dataset: preview.dataset,
    entries,
  };
  return {
    ok: true,
    preview,
    changedSetCount: entries.length,
    beforeKg: preview.totalBeforeKg,
    afterKg: preview.totalAfterKg,
    deltaKg: preview.deltaKg,
    backup,
  };
}

function validEntryShape(entry) {
  if (!isRecord(entry)) return false;
  const locator = entry.locator;
  if (!isRecord(locator) || typeof locator.weekKey !== 'string' || typeof locator.day !== 'string'
    || typeof locator.lift !== 'string' || !Number.isInteger(locator.setIndex) || locator.setIndex < 0) return false;
  if (!isRecord(entry.occurrence) || !isRecord(entry.identity)) return false;
  if (typeof entry.beforeFingerprint !== 'string' || typeof entry.afterFingerprint !== 'string') return false;
  if (typeof entry.beforeContentFingerprint !== 'string' || typeof entry.afterContentFingerprint !== 'string') return false;
  if (!isRecord(entry.before) || !isRecord(entry.after)) return false;
  if (typeof entry.after.calcVersion !== 'number' || !isRecord(entry.after.calc)) return false;
  if (!validCalculationSnapshot(entry.after.calc)) return false;
  if (!Object.prototype.hasOwnProperty.call(entry.before, 'hasCalc') || !Object.prototype.hasOwnProperty.call(entry.before, 'hasCalcVersion')) return false;
  if (entry.before.hasCalc && !isRecord(entry.before.calc)) return false;
  if (entry.before.hasCalcVersion && typeof entry.before.calcVersion !== 'number') return false;
  return true;
}

function validateBackup(backup) {
  if (!isRecord(backup) || backup.version !== VOLUME_RECOVERY_BACKUP_VERSION
    || backup.kind !== VOLUME_RECOVERY_KIND || !Array.isArray(backup.entries)
    || backup.entries.length === 0) return { ok: false, reason: 'invalid-backup' };
  if (!isRecord(backup.dataset) || typeof backup.dataset.fingerprint !== 'string') return { ok: false, reason: 'invalid-backup' };
  const keys = new Set();
  const locators = new Set();
  for (const entry of backup.entries) {
    if (!validEntryShape(entry)) return { ok: false, reason: 'invalid-backup' };
    const key = String(entry.key || '');
    const locatorKey = `${entry.locator.weekKey}|${entry.locator.day}|${entry.locator.lift}|${entry.locator.setIndex}`;
    if (!key || keys.has(key) || locators.has(locatorKey)) return { ok: false, reason: 'invalid-backup' };
    keys.add(key);
    locators.add(locatorKey);
  }
  return { ok: true };
}

export function validateVolumeRecoveryBackup(backup) {
  return validateBackup(backup);
}

/**
 * Restore exact pre-recovery snapshots from a saved backup. The whole backup is
 * validated against the current dataset, row identities, ordering and exact
 * corrected row fingerprints before any row is restored (all-or-nothing).
 * @param {any} state
 * @param {any} backup
 * @param {{ activeSessionKeys?: string[] }} [options]
 */
export function rollbackVolumeRecovery(state, backup, options = {}) {
  const shape = validateBackup(backup);
  if (!shape.ok) {
    return { ok: false, reason: 'invalid-backup', restoredSetCount: 0, skippedSetCount: 0, conflicts: [] };
  }
  if (!datasetMatches(backup, state)) {
    return {
      ok: false, reason: 'dataset-mismatch', restoredSetCount: 0, skippedSetCount: 0,
      conflicts: [{ key: null, reason: 'dataset-mismatch' }],
    };
  }
  const activeKeys = activeContext(options);
  const conflicts = [];
  const staged = [];
  let unchangedCount = 0;
  for (const entry of backup.entries) {
    const { locator } = entry;
    const week = state?.weeks?.[locator.weekKey];
    if (!week || skipDayForRecovery(state, locator.weekKey, week, locator.day, activeKeys)) {
      conflicts.push({ key: entry.key, reason: 'active-or-missing-session' });
      continue;
    }
    const set = week?.lifts?.[locator.day]?.[locator.lift]?.[locator.setIndex];
    if (!set) {
      conflicts.push({ key: entry.key, reason: 'missing-set' });
      continue;
    }
    if (!identityMatches(entry, set, state, locator)) {
      conflicts.push({ key: entry.key, reason: 'identity-or-occurrence-changed' });
      continue;
    }
    if (rowFingerprint(set) === entry.beforeFingerprint
      && rowContentFingerprint(set) === entry.beforeContentFingerprint) {
      unchangedCount += 1;
      continue;
    }
    if (rowFingerprint(set) !== entry.afterFingerprint
      || rowContentFingerprint(set) !== entry.afterContentFingerprint
      || set.calcVersion !== entry.after.calcVersion
      || stableStringify(set.calc) !== stableStringify(entry.after.calc)) {
      conflicts.push({ key: entry.key, reason: 'changed-after-recovery' });
      continue;
    }
    // Also verify the row is still in the same ordered position in its lift/day.
    const ordinal = currentLiftOrdinal(state, locator.weekKey, locator.day, locator.lift);
    if (entry.identity.liftOrdinal != null && ordinal !== entry.identity.liftOrdinal) {
      conflicts.push({ key: entry.key, reason: 'reordered' });
      continue;
    }
    staged.push({ entry, set });
  }
  if (conflicts.length) {
    return {
      ok: false,
      reason: 'rollback-conflict',
      restoredSetCount: 0,
      skippedSetCount: unchangedCount,
      conflicts,
    };
  }
  replaceRows(state, staged.map(({ entry, set }) => {
    const row = { ...set };
    if (entry.before.hasCalcVersion) row.calcVersion = entry.before.calcVersion;
    else delete row.calcVersion;
    if (entry.before.hasCalc) row.calc = clone(entry.before.calc);
    else delete row.calc;
    return { locator: entry.locator, row };
  }));
  return {
    ok: true,
    reason: '',
    restoredSetCount: staged.length,
    skippedSetCount: unchangedCount,
    conflicts: [],
  };
}
