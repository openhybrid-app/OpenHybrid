// @ts-check
// =============================================================================
// SET MUTATIONS — row structure and row metadata in the workout cockpit.
//
// This module owns adding/removing rows, removal Undo, set type, load mode,
// bodyweight/band handling and per-set RIR. The event router stays in
// js/workout.js and calls these handlers. State and redraws flow through the
// forward-only workout context, so this module never imports workout.js back.
//
// Quick-log, checkbox completion and finish-review persistence deliberately stay
// out: they coordinate PRs, timers, accordion flow and session completion, which
// are separate seams rather than simple row mutations.
// =============================================================================
import { setRowNumberLabel } from './set-entry.js';
import { setRestOverrides } from '../timers.js';
import { getProgramById, showToast } from '../state.js';
import { dateKey } from '../dates.js';
import { numberPromptModal, textPromptModal } from '../ui/confirm-modal.js';
import {
  anySideCompleted, canUseIndependentSides, hasSideEvidence, seedSidesForIndependent,
} from './independent-sides.js';
import { loadModelForExercise } from './load-mode.js';
import { stampCompletedSet } from '../exercises/load-model.js';
import { showUndo } from '../ui/undo-bar.js';
import { applySetRemoval, restoreSetRemoval } from './set-plan.js';
import { preferredSetMode } from './set-shape.js';
import { isCompletedSet, SET_MODE, setModeOf } from '../set-utils.js';
import {
  applyBandAssistance, applyBandLoad, applyBandResistance, applyLoadMode, bandRole,
  effectiveBandWeights, resolvedLoadMode, supportedLoadModes,
} from './load-mode.js';
import {
  defaultBasisForExercise, nextBasis, normalizeBasis,
} from './load-basis.js';
import { latestWeighIn } from '../metrics/bodyweight.js';
import { effortForSet, normalizeEffortRir } from './effort.js';
import { resolveRestRatingSource } from './rest-rating.js';
import { displayWeight, storedWeightFromInput } from './units.js';
import { fromCanonicalWeight, toCanonicalWeight } from '../metrics/weight-unit.js';
import { getExerciseRestOverride, setExerciseRestOverride } from './exercise-config.js';
import { DEFAULT_REST_TIERS, resolveRestDuration } from './rest-duration.js';
import { activeWorkoutDay, activeWorkoutWeekKey } from './one-off-session.js';
import { workoutSessionKey } from './session-identity.js';
import {
  getState as _getState,
  getSelectedDay as _getSelectedDay,
  saveState as _saveState,
  rerenderWorkout,
} from './context.js';

export function appendCustomSetRow(btnNode, liftName) {
  const appState = _getState();
  const selectedDay = activeWorkoutDay(appState, _getSelectedDay());
  const weekKey = activeWorkoutWeekKey(appState);

  if (!appState.weeks[weekKey].lifts[selectedDay]) appState.weeks[weekKey].lifts[selectedDay] = {};
  if (!appState.weeks[weekKey].lifts[selectedDay][liftName]) {
    appState.weeks[weekKey].lifts[selectedDay][liftName] = [];
  }
  const set = { w: '', r: '', c: false };
  const mode = preferredSetMode(appState, liftName);
  if (mode !== SET_MODE.REPS) set.mode = mode;
  appState.weeks[weekKey].lifts[selectedDay][liftName].push(set);
  _saveState(true);
  rerenderWorkout();
}

// A drop set is the same lift at a lighter load, performed immediately after
// the set it follows. The shortcut only SEEDS the row: 20% off the last
// working set, rounded to a loadable step, with the shape and reps copied so
// the athlete can tick it and adjust. Nothing is inferred at completion time.
const DROP_SET_FACTOR = 0.8;
const DROP_SET_STEP = { kg: 2.5, lb: 5 };

function _dropSetLoad(weightKg, unit) {
  // The 80% discount is a DISPLAY-unit decision: a lb athlete drops in 5 lb
  // steps, not 5 kg. Convert in, round, convert back to canonical kilograms.
  const step = DROP_SET_STEP[unit] || DROP_SET_STEP.kg;
  const display = fromCanonicalWeight(weightKg, unit) || 0;
  const target = display * DROP_SET_FACTOR;
  const rounded = Math.round(target / step) * step;
  // With no lighter rung available (a 2.5 kg dumbbell), keep the source load
  // rather than inventing a weight the equipment does not have.
  const next = rounded > 0 && rounded < display ? rounded : display;
  return toCanonicalWeight(next, unit) || 0;
}

// A prescribed card often has blank rows after the one just ticked. Seeding
// from "the last row" would therefore produce an empty drop; the source is the
// last row that actually carries work (completed or typed ahead).
function _hasDropSource(set) {
  if (!set || set.type === 'W') return false;
  if (set.c) return true;
  if (Number.parseFloat(set.w) > 0) return true;
  return Number(set.sec) > 0 || Number(set.dist) > 0;
}

/**
 * Add a drop-set row after the last working row, seeded from it. Drop sets are
 * separate rows (never a nested `drops` array): the type is `D`, so volume,
 * history and the type pill already understand it, and the athlete can edit
 * every seeded value like any other set.
 */
export function appendDropSetRow(btnNode, liftName) {
  const appState = _getState();
  const selectedDay = activeWorkoutDay(appState, _getSelectedDay());
  const weekKey = activeWorkoutWeekKey(appState);

  if (!appState.weeks[weekKey].lifts[selectedDay]) appState.weeks[weekKey].lifts[selectedDay] = {};
  if (!appState.weeks[weekKey].lifts[selectedDay][liftName]) {
    appState.weeks[weekKey].lifts[selectedDay][liftName] = [];
  }
  const sets = appState.weeks[weekKey].lifts[selectedDay][liftName];

  let source = null;
  for (let i = sets.length - 1; i >= 0; i -= 1) {
    if (_hasDropSource(sets[i])) { source = sets[i]; break; }
  }
  const next = { w: '', r: '', c: false, type: 'D' };

  if (source) {
    const mode = setModeOf(source);
    if (mode !== SET_MODE.REPS) next.mode = mode;

    const unit = appState.settings?.weightUnit === 'lbs' ? 'lb' : 'kg';
    const sourceLoadMode = resolvedLoadMode(source, liftName);
    const weight = parseFloat(source.w);
    if (sourceLoadMode === 'weighted' && Number.isFinite(weight) && weight > 0) {
      next.w = String(_dropSetLoad(weight, unit));
    } else if (source.w != null && source.w !== '') {
      // Bodyweight/assisted/banded: the load is not a free weight to discount.
      next.w = source.w;
    }
    if (source.bw) next.bw = true;
    if (source.band) next.band = source.band;
    if (source.loadMode) next.loadMode = source.loadMode;
    if (source.basis) next.basis = source.basis;

    if (mode === SET_MODE.TIME) {
      if (source.sec != null && source.sec !== '') next.sec = source.sec;
    } else if (mode === SET_MODE.DISTANCE) {
      if (source.dist != null && source.dist !== '') next.dist = source.dist;
    } else if (source.r != null && source.r !== '') {
      next.r = source.r;
    }
  } else {
    const mode = preferredSetMode(appState, liftName);
    if (mode !== SET_MODE.REPS) next.mode = mode;
  }

  // Extra rows belong at the end, after the prescribed sets, not wedged
  // between rows the plan already owns.
  sets.push(next);
  _saveState(true);
  rerenderWorkout();
}

export function appendWarmupSetRow(btnNode, liftName) {
  const appState = _getState();
  const selectedDay = activeWorkoutDay(appState, _getSelectedDay());
  const weekKey = activeWorkoutWeekKey(appState);

  if (!appState.weeks[weekKey].lifts[selectedDay]) appState.weeks[weekKey].lifts[selectedDay] = {};
  if (!appState.weeks[weekKey].lifts[selectedDay][liftName]) {
    appState.weeks[weekKey].lifts[selectedDay][liftName] = [];
  }
  const sets = appState.weeks[weekKey].lifts[selectedDay][liftName];
  const firstWorkingIndex = sets.findIndex((set) => !set.type || set.type !== 'W');
  const newSet = { w: '', r: '', c: false, type: 'W' };
  const mode = preferredSetMode(appState, liftName);
  if (mode !== SET_MODE.REPS) newSet.mode = mode;
  if (firstWorkingIndex === -1) sets.push(newSet);
  else sets.splice(firstWorkingIndex, 0, newSet);

  _saveState(true);
  rerenderWorkout();
}

/**
 * Set a row's shape directly. The set sheet offers the three shapes as a
 * segment, so it must not have to cycle through the two it does not want.
 * @param {string} liftName
 * @param {number} setIndex
 * @param {'reps'|'time'|'distance'} mode
 */
export function setSetMode(liftName, setIndex, mode) {
  const appState = _getState();
  if (!appState) return;
  const selectedDay = activeWorkoutDay(appState, _getSelectedDay());
  const weekKey = activeWorkoutWeekKey(appState);
  const set = appState.weeks?.[weekKey]?.lifts?.[selectedDay]?.[liftName]?.[setIndex];
  if (!set) return;
  if (setModeOf(set) === mode) return;
  // A completed row must not stay ticked when the new shape has no value to
  // show (60×8 is not a hold). Switching back to a shape that still carries its
  // old value keeps completion; nothing typed is ever deleted.
  const hasValue = mode === SET_MODE.TIME ? (Number(set.sec) || 0) > 0
    : mode === SET_MODE.DISTANCE ? (Number(set.dist) || 0) > 0
    : (parseInt(set.r, 10) || 0) > 0;
  if (!hasValue) {
    set.c = false;
    // Withdraw the completed row's setup stamp with the completion itself.
    if (set.setupId) delete set.setupId;
  }
  // The record belonged to the OLD shape; a hold PR must not survive a switch to
  // reps (or vice versa). It is re-earned on the next tick.
  delete set.isPR;
  delete set.prKind;
  set.mode = mode;
  _saveState(true);
  rerenderWorkout();
}

/** Cycle a row's shape: Reps → Time → Distance → Reps. */
export function cycleSetMode(liftName, setIndex) {
  const appState = _getState();
  if (!appState) return;
  const selectedDay = activeWorkoutDay(appState, _getSelectedDay());
  const weekKey = activeWorkoutWeekKey(appState);
  const set = appState.weeks?.[weekKey]?.lifts?.[selectedDay]?.[liftName]?.[setIndex];
  if (!set) return;
  const current = setModeOf(set);
  const next = current === SET_MODE.REPS ? SET_MODE.TIME
    : current === SET_MODE.TIME ? SET_MODE.DISTANCE : SET_MODE.REPS;
  setSetMode(liftName, setIndex, /** @type {any} */ (next));
}

let setChangePending = false;

async function saveSetChange(week, day, mutate) {
  // A failure restores the pre-action day, including absent scaffolding keys.
  // The local writer runs synchronously before its promise resolves.
  const fields = ['lifts', 'liftOrder', 'liftMeta'];
  const previous = fields.map((field) => ({
    field,
    hadField: Object.hasOwn(week, field),
    dayData: field === 'lifts' && week.lifts?.[day]
      // Delete/Undo changes list membership, never the performed row objects.
      // Keep their identity so a failed write cannot retire a valid rest source.
      ? Object.fromEntries(Object.entries(week.lifts[day]).map(([lift, rows]) => [
        lift, Array.isArray(rows) ? rows.slice() : rows,
      ]))
      : structuredClone(week[field]?.[day]),
  }));
  const result = mutate();
  if (!result) return { result, saved: false };
  let saved = false;
  try {
    saved = await _saveState(true, { requireLocal: true, notifyFailure: false });
  } catch (error) {
    console.warn('Set change save failed:', error);
  }
  if (!saved) {
    for (const { field, hadField, dayData } of previous) {
      if (!hadField) delete week[field];
      else if (dayData === undefined) delete week[field]?.[day];
      else week[field][day] = dayData;
    }
  }
  return { result, saved: saved === true };
}

export async function removeCustomSetRow(liftName, setIndex) {
  if (setChangePending) return false;
  const appState = _getState();
  const selectedDay = activeWorkoutDay(appState, _getSelectedDay());
  const weekKey = activeWorkoutWeekKey(appState);
  const week = appState.weeks?.[weekKey];
  if (!week) return false;

  setChangePending = true;
  try {
    const sessionKey = workoutSessionKey(appState, weekKey, selectedDay);
    const { result, saved } = await saveSetChange(week, selectedDay, () => {
      const removal = applySetRemoval(week, selectedDay, liftName, setIndex);
      return removal.ok ? removal : null;
    });
    if (!result) return false;
    rerenderWorkout();
    if (!saved) {
      showToast('Couldn’t remove this set. Free up storage and try again.', true);
      return false;
    }
    offerSetUndo({ liftName, selectedDay, weekKey, sessionKey, snapshot: result });
    return true;
  } finally {
    setChangePending = false;
  }
}

async function restoreRemovedSet(undo) {
  if (setChangePending) return;
  const appState = _getState();
  const { weekKey, selectedDay, sessionKey, liftName, snapshot } = undo;
  const week = appState.weeks?.[weekKey];
  if (!week || workoutSessionKey(appState, weekKey, selectedDay) !== sessionKey) return;

  setChangePending = true;
  try {
    const { result, saved } = await saveSetChange(week, selectedDay,
      () => restoreSetRemoval(week, selectedDay, liftName, snapshot));
    if (!result) return;
    rerenderWorkout();
    if (!saved) {
      showToast('Couldn’t restore the set. Free up storage and try Undo again.', true);
      offerSetUndo(undo);
      return;
    }
    showToast('Set restored ✓');
  } finally {
    setChangePending = false;
  }
}

function offerSetUndo(undo) {
  showUndo('Set removed', () => restoreRemovedSet(undo), () => {}, 6000);
}

/**
 * Set the type directly (the set sheet offers four choices) instead of cycling
 * through them. Same DOM refresh as the cycle path so the row's colour, label
 * and stored shape cannot disagree.
 * @param {string} liftName
 * @param {number} setIndex
 * @param {''|'W'|'D'|'F'} type
 */
export function setSetType(liftName, setIndex, type) {
  const next = type === 'W' || type === 'D' || type === 'F' ? type : '';
  const appState = _getState();
  const selectedDay = activeWorkoutDay(appState, _getSelectedDay());
  const weekKey = activeWorkoutWeekKey(appState);
  const sets = appState.weeks?.[weekKey]?.lifts?.[selectedDay]?.[liftName];
  if (!sets || setIndex >= sets.length) return;
  if ((sets[setIndex].type || '') === next) return;
  sets[setIndex].type = next;
  // A PR badge belongs to the working set that earned it. Retyping the row as a
  // warm-up/drop/failure row must not leave a trophy on work no reader counts.
  if (next) {
    delete sets[setIndex].isPR;
    delete sets[setIndex].prKind;
  }

  const exerciseCard = document.querySelector(`.cockpit-exercise[data-liftname="${CSS.escape(liftName)}"]`);
  const row = exerciseCard?.querySelectorAll('.cockpit-set-row')?.[setIndex];
  if (row) {
    row.setAttribute('data-set-type', next);
    row.classList.remove('type-warmup', 'type-dropset', 'type-amrap');
    if (next === 'W') row.classList.add('type-warmup');
    else if (next === 'D') row.classList.add('type-dropset');
    else if (next === 'F') row.classList.add('type-amrap');
    const label = row.querySelector('.set-num-lbl');
    if (label) label.textContent = setRowNumberLabel(next, setIndex);
    if (next) row.querySelector('.pr-badge')?.remove();
  }
  _saveState(true);
}

export function cycleSetType(liftName, setIndex) {
  const appState = _getState();
  const selectedDay = activeWorkoutDay(appState, _getSelectedDay());
  const weekKey = activeWorkoutWeekKey(appState);
  const sets = appState.weeks?.[weekKey]?.lifts?.[selectedDay]?.[liftName];
  if (!sets || setIndex >= sets.length) return;
  const cycle = /** @type {Record<string, string>} */ ({ '': 'W', W: 'D', D: 'F', F: '' });
  setSetType(liftName, setIndex, /** @type {any} */ (cycle[sets[setIndex].type || '']));
}

/** The latest athlete-supplied body weight, or null. Never fabricate a default. */
export function currentBodyweight(appState) {
  // Date order, not array order: a back-dated weigh-in appended after today's
  // is history, not the current body weight (S-F2).
  const latest = latestWeighIn(appState.bodyWeightLog || []);
  if (latest) return latest.weight;
  const defaultWeight = parseFloat(appState.settings?.defaultBodyWeight);
  if (Number.isFinite(defaultWeight) && defaultWeight > 0) return defaultWeight;
  return null;
}

function _replaceSet(sets, index, next) {
  // Preserve array identity because other workout consumers can hold this list.
  sets[index] = next;
}

function _syncLoadModeRow(liftName, setIndex, set) {
  const exerciseCard = document.querySelector(`.cockpit-exercise[data-liftname="${CSS.escape(liftName)}"]`);
  const row = /** @type {HTMLElement|undefined} */ (exerciseCard?.querySelectorAll('.cockpit-set-row')?.[setIndex]);
  if (!row) return;
  const mode = resolvedLoadMode(set, liftName, _getState());
  row.dataset.loadMode = mode;
  const weightInput = /** @type {HTMLInputElement|null} */ (row.querySelector('.input-weight-node'));
  if (weightInput) weightInput.value = displayWeight(_getState(), set.w) || '';
  // The set sheet re-renders the whole card after a mode change, but keep the
  // DOM mirror honest for direct/legacy callers too.
  if (set.assistKg) row.dataset.assistDefault = String(set.assistKg);
  else delete row.dataset.assistDefault;
  if (set.band) row.dataset.band = String(set.band);
  else delete row.dataset.band;
}

/** Ask once when a bodyweight-dependent load mode has no real body weight. */
async function _ensureBodyweight(appState) {
  const known = currentBodyweight(appState);
  if (known != null) return known;

  const unit = appState.settings?.weightUnit === 'lbs' ? 'lbs' : 'kg';
  const entered = await numberPromptModal({
    title: 'What do you weigh?',
    message: 'Bodyweight and band-assisted sets are logged against your body weight, so this is the load for those sets.',
    label: 'Body weight',
    unit,
    confirmLabel: 'Save',
    max: unit === 'lbs' ? 1000 : 450,
  });
  if (entered == null) return null;

  // The prompt is in the athlete's unit; bodyweight is stored in kilograms.
  const kg = toCanonicalWeight(entered, unit);
  if (kg == null) return null;
  if (!appState.settings) appState.settings = {};
  appState.settings.defaultBodyWeight = kg;
  if (!Array.isArray(appState.bodyWeightLog)) appState.bodyWeightLog = [];
  const today = dateKey();
  const existing = appState.bodyWeightLog.findIndex((entry) => entry?.date === today);
  if (existing >= 0) appState.bodyWeightLog[existing].weight = kg;
  else appState.bodyWeightLog.push({ date: today, weight: kg });
  _saveState(true);
  return kg;
}

export function setSetLoadMode(liftName, setIndex, mode) {
  if (!['bodyweight', 'weighted', 'assisted', 'banded'].includes(mode)) return false;
  const appState = _getState();
  const supported = supportedLoadModes(liftName, appState);
  if (!supported.includes(mode)) return false;
  const selectedDay = activeWorkoutDay(appState, _getSelectedDay());
  const weekKey = activeWorkoutWeekKey(appState);
  const sets = appState.weeks?.[weekKey]?.lifts?.[selectedDay]?.[liftName];
  if (!sets || setIndex < 0 || setIndex >= sets.length) return false;
  const current = sets[setIndex] || {};
  const assistRole = bandRole(liftName, appState) === 'assist';
  const bands = effectiveBandWeights(appState);
  // Re-tapping the same load control is a no-op and keeps logged work. Band
  // assistance and generic (machine/unspecified) assistance are distinct even
  // though both calculate with loadMode 'assisted': one owns a band tier, the
  // other owns only an optional measurable assist load.
  if (mode === 'assisted' && current.loadMode === 'assisted' && !current.band) return true;
  if (mode === 'banded' && assistRole && current.loadMode === 'assisted' && current.band) return true;
  if (mode === 'banded' && !assistRole && current.loadMode === 'banded' && current.band) return true;
  if (mode === 'bodyweight' && current.loadMode === 'bodyweight') return true;
  if (mode === 'weighted' && current.loadMode === 'weighted') return true;

  let next;
  if (mode === 'bodyweight') {
    next = { ...current, loadMode: 'bodyweight', bw: true, w: '' };
    delete next.band;
    delete next.assistKg;
  } else if (mode === 'assisted') {
    next = { ...current, loadMode: 'assisted', w: '' };
    delete next.bw;
    delete next.band;
  } else if (mode === 'weighted') {
    next = applyLoadMode(current, 'weighted', {
      bodyweight: currentBodyweight(appState),
      bandWeights: bands,
    });
    delete next.assistKg;
  } else if (assistRole) {
    const band = current.band || 'M';
    next = applyBandAssistance(current, band, {
      bodyweight: currentBodyweight(appState),
      bandWeights: bands,
    });
    next.loadMode = 'assisted';
    delete next.bw;
    next.w = '';
    const weight = bands[band];
    if (weight > 0) next.assistKg = String(weight);
    else delete next.assistKg;
  } else {
    const band = current.band || 'M';
    next = applyBandResistance(current, band, { bandWeights: bands });
    delete next.bw;
    delete next.assistKg;
  }
  _replaceSet(sets, setIndex, next);
  _syncLoadModeRow(liftName, setIndex, next);
  _saveState(true);
  return true;
}

/** Choose the band tier for a band-loaded or band-assisted row. */
export function setSetBand(liftName, setIndex, band) {
  if (!['L', 'M', 'H'].includes(band)) return false;
  const appState = _getState();
  if (!supportedLoadModes(liftName, appState).includes('banded')) return false;
  const selectedDay = activeWorkoutDay(appState, _getSelectedDay());
  const weekKey = activeWorkoutWeekKey(appState);
  const sets = appState.weeks?.[weekKey]?.lifts?.[selectedDay]?.[liftName];
  if (!sets || setIndex < 0 || setIndex >= sets.length) return false;
  const current = sets[setIndex] || {};
  const bands = effectiveBandWeights(appState);
  const assistRole = bandRole(liftName, appState) === 'assist';
  let next;
  if (assistRole) {
    next = applyBandAssistance(current, band, {
      bodyweight: currentBodyweight(appState),
      bandWeights: bands,
    });
    next.loadMode = 'assisted';
    delete next.bw;
    next.w = '';
    const weight = bands[band];
    if (weight > 0) next.assistKg = String(weight);
    else delete next.assistKg;
  } else {
    next = applyBandResistance(current, band, { bandWeights: bands });
    delete next.bw;
    delete next.assistKg;
  }
  _replaceSet(sets, setIndex, next);
  _syncLoadModeRow(liftName, setIndex, next);
  _saveState(true);
  return true;
}

/** Record the assistance actually used (machine counterweight or band). */
export function setSetAssistance(liftName, setIndex, rawValue) {
  const appState = _getState();
  const selectedDay = activeWorkoutDay(appState, _getSelectedDay());
  const weekKey = activeWorkoutWeekKey(appState);
  const sets = appState.weeks?.[weekKey]?.lifts?.[selectedDay]?.[liftName];
  const set = sets?.[setIndex];
  if (!set) return false;
  if (resolvedLoadMode(set, liftName, appState) !== 'assisted') return false;
  const raw = String(rawValue ?? '').trim();
  let next = '';
  if (raw) {
    const display = Number(raw);
    if (!Number.isFinite(display) || display < 0 || display > 10000) return false;
    const stored = storedWeightFromInput(appState, raw);
    const canonical = Number(stored);
    if (!Number.isFinite(canonical) || canonical < 0 || canonical > 10000) return false;
    next = stored;
  }
  const current = set.assistKg != null ? String(set.assistKg) : '';
  if (next === current) return true;
  if (next) set.assistKg = next;
  else delete set.assistKg;
  _saveState(true);
  return true;
}

export async function cycleSetLoad(liftName, setIndex) {
  const appState = _getState();
  const selectedDay = activeWorkoutDay(appState, _getSelectedDay());
  const weekKey = activeWorkoutWeekKey(appState);
  const sets = appState.weeks?.[weekKey]?.lifts?.[selectedDay]?.[liftName];
  if (!sets || setIndex < 0 || setIndex >= sets.length) return;
  const set = sets[setIndex];
  const bands = effectiveBandWeights(appState);
  const supported = supportedLoadModes(liftName, appState);
  if (supported.length <= 1) return;

  // Only modes the metadata supports are cycled: an external lift never passes
  // through bodyweight, and a bodyweight-only lift without assistance never
  // passes through Assisted.
  const order = [];
  if (supported.includes('weighted')) order.push('');
  if (supported.includes('bodyweight')) order.push('BW');
  if (supported.includes('banded')) order.push('L', 'M', 'H');
  const current = set.band ? set.band : ((set.bw || set.loadMode === 'bodyweight') ? 'BW' : '');
  const index = order.indexOf(current);
  const next = order[(index + 1) % order.length];
  const assistRole = bandRole(liftName, appState) === 'assist';
  const needsBodyweight = next === 'BW' || (!!next && assistRole);
  if (needsBodyweight && await _ensureBodyweight(appState) == null) return;

  let nextSet;
  if (next === 'BW') {
    nextSet = applyLoadMode(set, 'bodyweight', {
      bodyweight: currentBodyweight(appState), bandWeights: bands,
    });
    nextSet.w = '';
  } else if (next) {
    nextSet = applyBandLoad(set, next, {
      exercise: liftName,
      bodyweight: currentBodyweight(appState),
      bandWeights: bands,
      state: appState,
    });
    if (assistRole) {
      nextSet.loadMode = 'assisted';
      delete nextSet.bw;
      nextSet.w = '';
      const weight = bands[next];
      if (weight > 0) nextSet.assistKg = String(weight);
      else delete nextSet.assistKg;
    } else {
      delete nextSet.assistKg;
    }
  } else {
    nextSet = applyLoadMode(set, 'weighted', {
      bodyweight: currentBodyweight(appState), bandWeights: bands,
    });
    delete nextSet.assistKg;
  }
  _replaceSet(sets, setIndex, nextSet);

  const exerciseCard = document.querySelector(`.cockpit-exercise[data-liftname="${CSS.escape(liftName)}"]`);
  const row = exerciseCard?.querySelectorAll('.cockpit-set-row')?.[setIndex];
  if (row) {
    const chip = /** @type {HTMLElement|null} */ (row.querySelector('.btn-load'));
    const labels = { '': 'Weighted', BW: 'Bodyweight', L: '🟢 Light band', M: '🟡 Med band', H: '🔴 Heavy band' };
    const className = next === '' ? 'weighted' : next === 'BW' ? 'bw' : next;
    if (chip) {
      chip.textContent = labels[next];
      chip.className = `btn-load tactile-scale load-${className}`;
    }
    const weightInput = /** @type {HTMLInputElement|null} */ (row.querySelector('.input-weight-node'));
    if (weightInput) weightInput.value = displayWeight(_getState(), nextSet.w);
  }
  _syncLoadModeRow(liftName, setIndex, nextSet);
  _saveState(true);
}

/**
 * Failure is a per-set fact independent of set type. `type: 'F'` is AMRAP and
 * must stay that way; a set taken to failure can be a normal working set.
 */
export async function toggleSetFailure(liftName, setIndex, options = {}) {
  const appState = _getState();
  const day = activeWorkoutDay(appState, _getSelectedDay());
  const weekKey = activeWorkoutWeekKey(appState);
  const sets = appState.weeks?.[weekKey]?.lifts?.[day]?.[liftName];
  if (!sets || !sets[setIndex]) return false;
  const sideKey = options.side === 'left' || options.side === 'right' ? options.side : null;
  let set = sets[setIndex];
  if (sideKey) {
    if (!set.sides || typeof set.sides[sideKey] !== 'object') return false;
    set.sides = { ...set.sides, [sideKey]: { ...set.sides[sideKey] } };
    set = set.sides[sideKey];
  }
  const hadFailure = Object.prototype.hasOwnProperty.call(set, 'failure');
  const previousFailure = set.failure;
  const nextFailure = !set.failure;
  if (nextFailure) set.failure = true;
  else delete set.failure;
  let saved = false;
  try {
    saved = await _saveState(true, { requireLocal: true, notifyFailure: false }) !== false;
  } catch (error) {
    console.warn('Set failure save failed:', error);
  }
  if (!saved) {
    if (Boolean(set.failure) === nextFailure) {
      if (hadFailure) set.failure = previousFailure;
      else delete set.failure;
    }
    return false;
  }
  if (sideKey) return true;
  const escaped = (typeof CSS !== 'undefined' && CSS.escape) ? CSS.escape(liftName) : liftName;
  const row = document.querySelector(
    `.cockpit-exercise[data-liftname="${escaped}"] .cockpit-set-row[data-set-index="${setIndex}"]`,
  );
  row?.setAttribute('data-failure', set.failure ? '1' : '');
  return true;
}

/**
 * Cycle a dumbbell set's load basis between Each (the entered number is per
 * dumbbell) and Both (the entered number is the pair total). Volume only; e1RM
 * remains per-implement. Legacy completed sets with no basis read as Both.
 */
/**
 * Set what the entered weight means. The set sheet offers all three choices as
 * a segment, so this takes the value directly instead of cycling — `nextBasis`
 * only ever toggles between the exercise's primary basis and `total`, which
 * would make "Per side" unreachable on a dumbbell lift.
 * @param {string} liftName
 * @param {number} setIndex
 * @param {'each'|'total'|'per-side'} basis
 */
export function setLoadBasis(liftName, setIndex, basis) {
  const appState = _getState();
  const day = _getSelectedDay();
  const weekKey = activeWorkoutWeekKey(appState);
  const sets = appState.weeks?.[weekKey]?.lifts?.[day]?.[liftName];
  if (!sets || !sets[setIndex]) return;
  const set = sets[setIndex];
  const current = normalizeBasis(set.basis || (set.c ? 'total' : defaultBasisForExercise(liftName)));
  const next = normalizeBasis(basis);
  if (current === next) return;
  set.basis = next;
  _saveState(true);
  const row = document.querySelector(
    `.cockpit-exercise[data-liftname="${CSS.escape(liftName)}"] .cockpit-set-row[data-set-index="${setIndex}"]`,
  );
  if (row) row.setAttribute('data-load-basis', next);
}

export function toggleLoadBasis(liftName, setIndex) {
  const appState = _getState();
  const day = _getSelectedDay();
  const weekKey = activeWorkoutWeekKey(appState);
  const sets = appState.weeks?.[weekKey]?.lifts?.[day]?.[liftName];
  if (!sets || !sets[setIndex]) return;
  const set = sets[setIndex];
  const current = normalizeBasis(set.basis || (set.c ? 'total' : defaultBasisForExercise(liftName)));
  setLoadBasis(liftName, setIndex, /** @type {any} */ (nextBasis(liftName, current)));
}

function _setAt(liftName, setIndex) {
  const appState = _getState();
  // One active-workout day resolution for the picker and every row mutation:
  // an active one-off session owns its own sessionDay even when the selected
  // programme day differs.
  const day = activeWorkoutDay(appState, _getSelectedDay());
  const weekKey = activeWorkoutWeekKey(appState);
  return { appState, day, weekKey, sets: appState.weeks?.[weekKey]?.lifts?.[day]?.[liftName] };
}

function _syncSetMetaRow(liftName, setIndex) {
  const row = document.querySelector(
    `.cockpit-exercise[data-liftname="${CSS.escape(liftName)}"] .cockpit-set-row[data-set-index="${setIndex}"]`,
  );
  if (!row) return;
  const located = _setAt(liftName, setIndex);
  const appState = located.appState;
  const set = located.sets?.[setIndex] || {};
  // The row states its EFFECTIVE rest using the one precedence owner: per-set
  // restSec > warm-up/AMRAP > plan rest > remembered exercise override > tier.
  const planRest = getProgramById(appState.activeProgramId)?.prescriptions?.[located.day]?.[liftName]?.restSec;
  const effective = resolveRestDuration({
    liftName,
    setType: set.type || '',
    planRestSec: planRest,
    setRestSec: set.restSec,
    restTiers: appState.settings?.restTiers || DEFAULT_REST_TIERS,
    restOverrides: appState.settings?.restOverrides || {},
  });
  row.setAttribute('data-rest-label', effective <= 0
    ? 'Rest off'
    : `Rest ${Math.floor(effective / 60)}:${String(effective % 60).padStart(2, '0')}`)
  ;
  row.querySelector('.set-num-lbl')?.setAttribute(
    'aria-label',
    `Set ${setIndex + 1} options: ${(row.getAttribute('data-rest-label') || '').toLowerCase()}`,
  );
  let noteEl = row.querySelector('.set-note');
  if (set.note) {
    if (!noteEl) {
      noteEl = document.createElement('div');
      noteEl.className = 'set-note';
      const plate = row.querySelector('.set-plate-line');
      if (plate) row.insertBefore(noteEl, plate);
      else row.appendChild(noteEl);
    }
    noteEl.textContent = set.note;
  } else {
    noteEl?.remove();
  }
}

export function setSetRest(liftName, setIndex, seconds) {
  const { sets } = _setAt(liftName, setIndex);
  if (!sets?.[setIndex]) return;
  // Rest is an EXERCISE preference. Choosing it here remembers it on the lift,
  // so every later set and the next session use it; the row's own restSec is
  // cleared so it cannot pin a stale value. A restSec that was already stored on
  // ANOTHER set still outranks the override — logged/legacy rows are not
  // rewritten.
  setExerciseRestOverride(_getState(), liftName, seconds == null ? null : seconds);
  // The timer engine keeps its own copy of the override map, refreshed at boot and
  // by the exercise-options sheet. Without this push, the very next set of this
  // lift resolves from the movement tier instead of the rest just chosen.
  setRestOverrides(_getState().settings?.restOverrides || {});
  if ('restSec' in sets[setIndex]) delete sets[setIndex].restSec;
  _saveState(true);
  _syncSetMetaRow(liftName, setIndex);
}

export async function editSetRest(liftName, setIndex) {
  const { sets } = _setAt(liftName, setIndex);
  if (!sets?.[setIndex]) return;
  const value = await numberPromptModal({
    title: `Rest for ${liftName}`,
    message: 'Seconds. 0 turns the timer off for this exercise; cancel keeps the current setting. Remembered for this exercise.',
    label: 'Seconds',
    unit: 's',
    min: -1,
    max: 600,
    confirmLabel: 'Save rest',
  });
  if (value == null) return;
  setSetRest(liftName, setIndex, value);
}

export function clearSetRest(liftName, setIndex) {
  setSetRest(liftName, setIndex, null);
}

export function setSetNote(liftName, setIndex, note) {
  const { sets } = _setAt(liftName, setIndex);
  if (!sets?.[setIndex]) return;
  const value = String(note || '').trim().slice(0, 140);
  if (value) sets[setIndex].note = value;
  else delete sets[setIndex].note;
  _saveState(true);
  _syncSetMetaRow(liftName, setIndex);
}

export async function editSetNote(liftName, setIndex) {
  const { sets } = _setAt(liftName, setIndex);
  if (!sets?.[setIndex]) return;
  const value = await textPromptModal({
    title: 'Set note',
    message: 'A short cue for this set only. Clearing the field removes it.',
    label: 'Note',
    placeholder: 'e.g. paused, belt, left side felt heavy',
    value: sets[setIndex].note || '',
    maxLength: 140,
    confirmLabel: 'Save note',
  });
  if (value == null) return;
  setSetNote(liftName, setIndex, value);
}

/**
 * Save the exact rating selected while resting (C4). Unlike the set sheet's
 * toggle, choosing the already-recorded value is idempotent. Revalidates the
 * captured workout/set identity and source-row fingerprint before writing, and
 * changes only this set's effort fields — never completion, rest or another
 * set.
 * @param {any} source
 * @param {number|string|null|undefined} rir
 * @returns {Promise<{ ok: true, rir: number, rpe: number } | { ok: false, reason: string }>}
 */
export async function rateRestSet(source, rir) {
  const appState = _getState();
  if (!appState) return { ok: false, reason: 'missing' };
  const resolved = resolveRestRatingSource(appState, source);
  if (!resolved.ok) return { ok: false, reason: /** @type {any} */ (resolved).reason };
  const next = normalizeEffortRir(rir);
  if (next == null) return { ok: false, reason: 'invalid' };
  const target = resolved.set;
  const previousRir = target.rir;
  const previousRpe = target.rpe;
  target.rir = next;
  target.rpe = 10 - next;
  try {
    if (await _saveState(true, { requireLocal: true, notifyFailure: false }) !== false) {
      return { ok: true, rir: next, rpe: 10 - next };
    }
  } catch (_) { /* Revert a failed local write below. */ }
  if (target.rir === next && target.rpe === 10 - next) {
    if (previousRir === undefined) delete target.rir;
    else target.rir = previousRir;
    if (previousRpe === undefined) delete target.rpe;
    else target.rpe = previousRpe;
  }
  return { ok: false, reason: 'storage' };
}

/**
 * THE canonical effort writer for a set row (inline picker and set options).
 * Sets the stored RIR and derived RPE together; an explicit null/blank clears
 * both fields (unrated distinct from RIR 0). `toggle: true` keeps the legacy
 * set-options behaviour where tapping the active value clears it. Values the
 * 0–4 half-step logger cannot represent are refused without touching state.
 *
 * Persistence is transactional like the rest-dock rating: the caller awaits
 * confirmed local storage, a failed write restores the exact prior fields and
 * reports `{ ok: false, reason: 'storage' }`, and an unchanged value skips the
 * write entirely.
 * @param {string} liftName
 * @param {number} setIndex
 * @param {number|string|null|undefined} rir
 * @param {{ toggle?: boolean, save?: boolean, side?: 'left'|'right' }} [options]
 * @returns {Promise<{ ok: boolean, reason?: string, rir?: number|null, rpe?: number|null, cleared?: boolean, changed?: boolean, side?: string }>}
 */
export async function setSetEffort(liftName, setIndex, rir, options = {}) {
  const { sets } = _setAt(liftName, setIndex);
  if (!sets || !sets[setIndex]) return { ok: false, reason: 'missing' };
  const row = sets[setIndex];
  const sideKey = options.side === 'left' || options.side === 'right' ? options.side : null;
  if (sideKey) {
    if (!row.sides || typeof row.sides[sideKey] !== 'object') return { ok: false, reason: 'missing' };
    // Mutate the side in place and preserve the row object identity: the effort
    // picker, rest-rating dock and completion owners hold the exact row captured
    // before the save. Replacing `sets[index]` made the picker treat every side
    // effort save as a stale row and skipped automatic side completion.
    const previousSide = { ...row.sides[sideKey] };
    const sideSet = { ...previousSide };
    const blankSide = rir == null || (typeof rir === 'string' && rir.trim() === '');
    const nextSide = blankSide ? null : normalizeEffortRir(rir);
    if (!blankSide && nextSide == null) return { ok: false, reason: 'invalid' };
    const prevRir = sideSet.rir;
    const prevRpe = sideSet.rpe;
    const desiredRir = options.toggle === true && nextSide != null && effortForSet(sideSet).rir === nextSide ? null : nextSide;
    const desiredRpe = desiredRir == null ? null : 10 - desiredRir;
    const changedSide = desiredRir == null
      ? (prevRir != null || prevRpe != null)
      : (prevRir !== desiredRir || prevRpe !== desiredRpe);
    if (!changedSide) return { ok: true, rir: desiredRir, rpe: desiredRpe, cleared: desiredRir == null, changed: false };
    if (desiredRir == null) { delete sideSet.rir; delete sideSet.rpe; }
    else { sideSet.rir = desiredRir; sideSet.rpe = desiredRpe; }
    row.sides = { ...row.sides, [sideKey]: sideSet };
    if (options.save !== false) {
      let saved = false;
      try { saved = await _saveState(true, { requireLocal: true, notifyFailure: false }) !== false; } catch { saved = false; }
      if (!saved) {
        if (row.sides?.[sideKey] === sideSet) row.sides = { ...row.sides, [sideKey]: previousSide };
        return { ok: false, reason: 'storage' };
      }
    }
    return { ok: true, rir: desiredRir, rpe: desiredRpe, cleared: desiredRir == null, changed: true, side: sideKey };
  }
  const set = sets[setIndex];
  const blank = rir == null || (typeof rir === 'string' && rir.trim() === '');
  let next = blank ? null : normalizeEffortRir(rir);
  if (!blank && next == null) return { ok: false, reason: 'invalid' };
  if (options.toggle === true && next != null) {
    // Compare the EFFECTIVE RIR, so a legacy set that stored only `rpe: 8`
    // clears when its already-active "2" is tapped.
    const current = effortForSet(set);
    if (current.rated && current.rir === next) next = null;
  }
  const hadRir = Object.prototype.hasOwnProperty.call(set, 'rir');
  const hadRpe = Object.prototype.hasOwnProperty.call(set, 'rpe');
  const previousRir = set.rir;
  const previousRpe = set.rpe;
  const desiredRir = next;
  const desiredRpe = next == null ? null : 10 - next;
  const changed = next == null
    ? (previousRir != null || previousRpe != null)
    : (previousRir !== desiredRir || previousRpe !== desiredRpe);

  if (!changed) {
    return {
      ok: true,
      rir: next,
      rpe: desiredRpe,
      cleared: next == null,
      changed: false,
    };
  }

  if (next == null) {
    set.rir = null;
    set.rpe = null;
  } else {
    set.rir = next;
    set.rpe = 10 - next;
  }

  if (options.save !== false) {
    let saved = false;
    try {
      saved = await _saveState(true, { requireLocal: true, notifyFailure: false }) !== false;
    } catch (error) {
      console.warn('Effort save failed:', error);
    }
    if (!saved) {
      // Restore the exact prior shape (including absent fields) unless a newer
      // edit replaced the target while the save was pending.
      if (set.rir === desiredRir && set.rpe === desiredRpe) {
        if (hadRir) set.rir = previousRir;
        else delete set.rir;
        if (hadRpe) set.rpe = previousRpe;
        else delete set.rpe;
      }
      return { ok: false, reason: 'storage' };
    }
  }

  return {
    ok: true,
    rir: next,
    rpe: next == null ? null : 10 - next,
    cleared: next == null,
    changed,
  };
}

/**
 * Legacy set-options toggle adapter over the one canonical writer. An
 * unrepresentable tap is a no-op, not a silent clear of a real rating.
 */
export function setPerSetRir(liftName, setIndex, rir) {
  const next = normalizeEffortRir(rir);
  if (next == null) return;
  return setSetEffort(liftName, setIndex, next, { toggle: true });
}

/**
 * WLC-03 — deliberately expand a paired unilateral set to independent L/R
 * sides (or collapse only when no side evidence exists, so nothing is lost).
 * Uses the canonical load model and transactional save; completed sets are
 * re-sealed with the independent convention snapshot.
 */
export async function setSetSideLogging(liftName, setIndex, mode) {
  const appState = _getState();
  if (!appState) return false;
  const selectedDay = activeWorkoutDay(appState, _getSelectedDay());
  const weekKey = activeWorkoutWeekKey(appState);
  const week = appState.weeks?.[weekKey];
  const sets = week?.lifts?.[selectedDay]?.[liftName];
  if (!sets || !sets[setIndex]) return false;
  if (mode !== 'independent' && mode !== 'paired') return false;
  const model = loadModelForExercise(liftName, appState);
  if (!canUseIndependentSides(model)) return false;
  const current = sets[setIndex];
  if (mode === 'independent') {
    if (current.calc?.sideLogging === 'independent' && current.sides) return true;
    const next = {
      ...current,
      loadModel: { ...(current.loadModel || {}), sideLogging: 'independent' },
      sides: seedSidesForIndependent(current),
      sideLogging: 'independent',
    };
    // Keep the parent completion truth in step with both seeded sides.
    const bothDone = isCompletedSet(next.sides.left) && isCompletedSet(next.sides.right);
    next.c = bothDone;
    delete next.calcVersion;
    delete next.calc;
    if (bothDone || anySideCompleted(next)) {
      Object.assign(next, stampCompletedSet(next, liftName, appState));
    }
    const { result, saved } = await saveSetChange(week, selectedDay, () => {
      _replaceSet(sets, setIndex, next);
      return next;
    });
    if (!result) return false;
    rerenderWorkout();
    if (!saved) showToast('Couldn’t switch to separate L/R. Free up storage and try again.', true);
    return saved;
  }
  // Collapsing is only safe before any side value/completion exists.
  if (hasSideEvidence(current)) return false;
  const next = { ...current };
  delete next.sides;
  if (next.loadModel && typeof next.loadModel === 'object') {
    const copy = { ...next.loadModel };
    delete copy.sideLogging;
    if (Object.keys(copy).length) next.loadModel = copy;
    else delete next.loadModel;
  }
  delete next.sideLogging;
  const { result, saved } = await saveSetChange(week, selectedDay, () => {
    _replaceSet(sets, setIndex, next);
    return next;
  });
  if (!result) return false;
  rerenderWorkout();
  if (!saved) showToast('Couldn’t switch side logging. Free up storage and try again.', true);
  return saved;
}

function uncompletedClone(set) {
  const next = JSON.parse(JSON.stringify(set || {}));
  delete next.c;
  delete next.isPR;
  delete next.prKind;
  delete next.rir;
  delete next.rpe;
  delete next.failure;
  delete next.calcVersion;
  delete next.calc;
  delete next.setupId;
  delete next.editNew;
  if (next.sides && typeof next.sides === 'object') {
    for (const key of ['left', 'right']) {
      const side = next.sides[key];
      if (!side || typeof side !== 'object') continue;
      delete side.c;
      delete side.rir;
      delete side.rpe;
      delete side.failure;
    }
  }
  return next;
}

/**
 * WLC-08 — create an uncompleted copy of a set immediately above/below it.
 * Achieved metadata (completion, effort, PR, calc snapshot, setup/effort) is
 * explicitly cleared; entered load/reps/type/note stay as a fast starting point.
 */
export async function duplicateSetRow(liftName, setIndex, where = 'below') {
  const appState = _getState();
  if (!appState) return false;
  const selectedDay = activeWorkoutDay(appState, _getSelectedDay());
  const weekKey = activeWorkoutWeekKey(appState);
  const week = appState.weeks?.[weekKey];
  const sets = week?.lifts?.[selectedDay]?.[liftName];
  if (!sets || !sets[setIndex]) return false;
  const clone = uncompletedClone(sets[setIndex]);
  const insertAt = where === 'above' ? setIndex : setIndex + 1;
  const { result, saved } = await saveSetChange(week, selectedDay, () => {
    sets.splice(insertAt, 0, clone);
    return clone;
  });
  if (!result) return false;
  rerenderWorkout();
  if (!saved) showToast('Couldn’t duplicate this set. Free up storage and try again.', true);
  return saved;
}

/** WLC-08 — insert a fresh blank set above or below with the exercise shape. */
export async function insertSetRow(liftName, setIndex, where = 'below') {
  const appState = _getState();
  if (!appState) return false;
  const selectedDay = activeWorkoutDay(appState, _getSelectedDay());
  const weekKey = activeWorkoutWeekKey(appState);
  const week = appState.weeks?.[weekKey];
  const sets = week?.lifts?.[selectedDay]?.[liftName];
  if (!sets || !sets[setIndex]) return false;
  const mode = preferredSetMode(appState, liftName);
  const fresh = { w: '', r: '', c: false };
  if (mode !== SET_MODE.REPS) fresh.mode = mode;
  const insertAt = where === 'above' ? setIndex : setIndex + 1;
  const { result, saved } = await saveSetChange(week, selectedDay, () => {
    sets.splice(insertAt, 0, fresh);
    return fresh;
  });
  if (!result) return false;
  rerenderWorkout();
  if (!saved) showToast('Couldn’t insert a set. Free up storage and try again.', true);
  return saved;
}

/** Optional per-set tempo (eccentric-pause-concentric seconds, e.g. 3-1-2). */
export function setSetTempo(liftName, setIndex, tempo) {
  const { sets } = _setAt(liftName, setIndex);
  if (!sets?.[setIndex]) return false;
  const raw = String(tempo ?? '').trim();
  if (!raw) delete sets[setIndex].tempo;
  else if (/^\d-\d-\d$/.test(raw)) sets[setIndex].tempo = raw;
  else return false;
  _saveState(true);
  return true;
}

export async function editSetTempo(liftName, setIndex) {
  const { sets } = _setAt(liftName, setIndex);
  if (!sets?.[setIndex]) return;
  const value = await textPromptModal({
    title: 'Set tempo',
    message: 'Optional seconds written as eccentric-pause-concentric, for example 3-1-2. Leave blank to clear.',
    label: 'Tempo',
    placeholder: 'e.g. 3-1-2',
    value: sets[setIndex].tempo || '',
    maxLength: 5,
    confirmLabel: 'Save tempo',
  });
  if (value == null) return;
  if (!setSetTempo(liftName, setIndex, value)) {
    showToast('Use three numbers separated by dashes, like 3-1-2.', true);
  }
}
