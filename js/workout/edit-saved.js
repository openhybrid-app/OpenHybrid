// @ts-check
// =============================================================================
// EDIT A SAVED ACTIVITY (js/workout/edit-saved.js)
//
// A finished workout is history, not a frozen screenshot: correcting a typo,
// adding an exercise that was performed but never logged, or removing one that
// was logged by mistake should not require deleting the session.
//
// Strength edits happen on a DRAFT. Add/remove exercise and set never touch the
// stored week until Save, so Cancel is genuinely lossless. Committing preserves
// the session identity, date, activation and route, and keeps the finished
// summary honest about the new working-set count.
// =============================================================================
import { icon } from '../ui/icons.js';
import { markArchivedWeekDirty } from '../state/split-storage.js';
import {
  SET_MODE, formatDistance, formatDuration, isCompletedSet, isWarmupSet, parseDuration,
  setConventionLabels, setModeOf,
} from '../set-utils.js';
import { conventionLabelsForModel, conventionModelView } from './convention-summary.js';
import { loadModelForExercise, resolvedLoadMode } from './load-mode.js';
import { displayWeight, shouldCommitEnteredWeight, storedWeightFromInput } from './units.js';
import { runSessionsForDay, upsertRunSession } from '../state/run-sessions.js';
import { browseExercises, canonicalExerciseId } from '../exercises/catalog.js';
import { showToast } from '../state.js';
import { defaultSetModeForExercise } from './set-shape.js';
import { openManagedModal, closeManagedModal } from '../ui/modal-stack.js';
import { restampSessionRecords } from '../strength/records.js';
import { computeExercisePRs } from '../engine.js';
import { evaluateSessionCompletion } from './completion-policy.js';
import { resolveProgramForState } from '../programs/resolve.js';
import { stampCompletedSet } from '../exercises/load-model.js';
import { readExerciseSetupState } from './exercise-setups.js';
import { calculateSet, hasSetCalculation, hasPerformedIndependentSide } from './set-calculator.js';
import { cloneSide } from './independent-sides.js';
import { setVolume } from '../set-utils.js';
import { _paceFromDistTime } from './run-units.js';
import { displayWeightString } from '../metrics/weight-unit.js';

const esc = (value) => String(value == null ? '' : value).replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));

const clone = (value) => (value == null ? value : JSON.parse(JSON.stringify(value)));
const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object || {}, key);

let _ctx = null;
/** @type {{day:string,lifts:Record<string,any[]>,liftOrder:string[],notes:string,conventions:Record<string,string>,setups:Record<string,string>}|null} */
let _draft = null;

/** Update one stored strength set. Returns false when the target is gone. */
export function updateStrengthSet(week, day, lift, index, { w, r }) {
  const sets = week?.lifts?.[day]?.[lift];
  if (!Array.isArray(sets) || !sets[index]) return false;
  const nextW = String(w ?? '').trim();
  const nextR = String(r ?? '').trim();
  sets[index] = { ...sets[index], w: nextW, r: nextR };
  return true;
}

function paceFrom(dist, time) {
  return _paceFromDistTime(dist, String(time || '').trim());
}

/** Update the run session's stored fields, preserving its identity and route. */
export function updateSavedRun(week, day, sessionId, fields) {
  const list = runSessionsForDay(week, day);
  const current = list.find((run) => run.sessionId === sessionId) || list[0] || week?.runs?.[day];
  if (!current) return false;
  const next = {
    ...current,
    dist: String(fields.dist ?? current.dist ?? '').trim(),
    time: String(fields.time ?? current.time ?? '').trim(),
    avgHR: String(fields.avgHR ?? current.avgHR ?? '').trim(),
    maxHR: String(fields.maxHR ?? current.maxHR ?? '').trim(),
    notes: String(fields.notes ?? current.notes ?? '').trim(),
  };
  next.pace = paceFrom(next.dist, next.time) || current.pace || '';
  upsertRunSession(week, day, next, {
    sessionId: current.sessionId || sessionId,
    source: current.source || 'manual',
    localDate: current.localDate || week?.dates?.[day] || null,
    startTs: current.startTs,
  });
  return true;
}

/**
 * A lossless working copy of one saved strength day.
 * @param {any} week
 * @param {string} day
 */
export function buildSavedWorkoutDraft(week, day) {
  const lifts = clone(week?.lifts?.[day] || {}) || {};
  const storedOrder = Array.isArray(week?.liftOrder?.[day]) ? week.liftOrder[day] : [];
  const order = storedOrder.filter((name) => hasOwn(lifts, name));
  // Only lifts that actually carry saved work join the editable list. Later
  // program scaffolding on the same day is preserved on commit but is not
  // part of this historical session and must not be reordered or shown here.
  for (const name of Object.keys(lifts)) {
    if (!order.includes(name) && (lifts[name] || []).some(visibleSet)) order.push(name);
  }
  return { day, lifts, liftOrder: order, notes: String(week?.notes?.[day] || ''), conventions: {}, setups: {} };
}

/**
 * Apply explicit historical correction choices to the draft's committed day.
 * Convention corrections are sealed as a new frozen snapshot on the affected
 * completed sets only; untouched rows keep their original provenance.
 */
export function applySavedWorkoutCorrections(week, day, draft, state) {
  const lifts = week?.lifts?.[day];
  if (!lifts || typeof lifts !== 'object') return { changed: 0 };
  let changed = 0;
  for (const liftName of draft?.liftOrder || []) {
    const sets = lifts[liftName];
    if (!Array.isArray(sets)) continue;
    const choice = draft?.conventions?.[liftName] || 'keep';
    const setupChoice = draft?.setups?.[liftName] || 'keep';
    for (const set of sets) {
      if (!set || typeof set !== 'object') continue;
      if (choice && choice !== 'keep') {
        const override = choice === 'each'
          ? { implementsMovedPerRep: 2, weightEntry: 'per-implement' }
          : choice === 'combined'
            ? { implementsMovedPerRep: 1, weightEntry: 'combined' }
            : choice === 'per-side-reps'
              ? { repEntry: 'per-side', laterality: 'unilateral', sideStructure: 'paired', sideUnit: set?.loadModel?.sideUnit || 'side', e1rmPolicy: 'per-side-external' }
              : null;
        if (override) {
          set.loadModel = { ...(set.loadModel || {}), ...override };
          const performed = isCompletedSet(set) || hasPerformedIndependentSide(set);
          if (performed) {
            delete set.calcVersion;
            delete set.calc;
            Object.assign(set, stampCompletedSet(set, liftName, state));
          } else {
            delete set.calcVersion;
            delete set.calc;
          }
          changed += 1;
        }
      }
      if (setupChoice === 'none') {
        if (set.setupId !== undefined) { delete set.setupId; changed += 1; }
      } else if (setupChoice && setupChoice !== 'keep' && set.setupId !== setupChoice) {
        set.setupId = setupChoice;
        changed += 1;
      }
    }
  }
  return { changed };
}

function _daySummary(week, day) {
  const lifts = week?.lifts?.[day] || {};
  let volumeKg = 0, partialVolumeKg = 0, sets = 0, prs = 0, exercises = 0;
  for (const list of Object.values(lifts)) {
    if (!Array.isArray(list)) continue;
    let liftWork = false;
    for (const set of list) {
      if (!set || typeof set !== 'object') continue;
      if (set.isPR) prs += 1;
      const performed = isCompletedSet(set) || (hasSetCalculation(set) && hasPerformedIndependentSide(set));
      if (!performed) continue;
      liftWork = true;
      if (!isWarmupSet(set)) {
        const partialOnly = hasSetCalculation(set) && calculateSet(set).partial === true && !isCompletedSet(set);
        if (partialOnly) partialVolumeKg += setVolume(set);
        else {
          sets += 1;
          volumeKg += setVolume(set);
        }
      }
    }
    if (liftWork) exercises += 1;
  }
  return { volumeKg, partialVolumeKg, sets, exercises, prs };
}


/** Recompute the saved day's adherence snapshot from the one completion owner. */
export function recomputeSavedSessionSummary(state, weekKey, day) {
  const week = state?.weeks?.[weekKey];
  const summary = week?.sessionSummary?.[day];
  if (!week || !summary) return;
  try {
    const programId = week.programId || state?.activeProgramId || null;
    const program = programId ? resolveProgramForState(state, programId) : null;
    const completion = evaluateSessionCompletion(state, program, weekKey, day);
    const planned = Math.max(0, Number(completion.planned?.sets) || 0);
    const completed = Math.max(0, Math.min(planned || Number.MAX_SAFE_INTEGER,
      Number(completion.planned?.completedSets ?? completion.actual?.sets) || 0));
    const actualCompleted = Math.max(0, Number(completion.actual?.sets) || completed);
    summary.plannedSets = planned;
    summary.completedSets = completed;
    summary.skippedSets = Math.max(0, planned - completed);
    summary.actualCompletedSets = actualCompleted;
    summary.extraSets = Math.max(0, actualCompleted - completed);
    summary.warmupSets = Math.max(0, Number(completion.actual?.warmups) || 0);
    summary.adherencePct = planned > 0
      ? Math.min(100, Math.round((completed / planned) * 100))
      : (completion.actual?.run ? 100 : summary.adherencePct);
    summary.modified = true;
  } catch { /* leave the stored snapshot intact if a legacy day cannot be resolved */ }
}

/** Detached per-side snapshot of one day, normalized for truthful preview diffs. */
function sideStateRows(week, day) {
  const lifts = week?.lifts?.[day] || {};
  const rows = [];
  for (const [lift, sets] of Object.entries(lifts)) {
    if (!Array.isArray(sets)) continue;
    sets.forEach((set, index) => {
      if (!set || typeof set !== 'object') return;
      const raw = set.sides && typeof set.sides === 'object'
        && (set.sides.left || set.sides.right) ? set.sides : null;
      if (!raw) return;
      const sides = {};
      for (const key of ['left', 'right']) {
        const clean = cloneSide(raw[key]);
        if (clean) sides[key] = clean;
      }
      if (!Object.keys(sides).length) return;
      const calc = hasSetCalculation(set) ? calculateSet(set) : null;
      const completedSides = [sides.left, sides.right].filter((side) => side?.c === true).length;
      rows.push({
        lift, index, sides,
        partial: calc ? calc.partial === true : completedSides === 1,
        completedSides: calc ? (calc.completedSides ?? completedSides) : completedSides,
        eligible: calc ? calc.e1rm?.eligible === true : null,
      });
    });
  }
  rows.sort((a, b) => a.lift.localeCompare(b.lift) || a.index - b.index);
  return rows;
}

/**
 * Understandable before/after preview for explicit historical corrections.
 * Every flag compares the detached draft against stored history, so merely
 * opening a workout (including one with independent sides) never claims a
 * side or comparability change.
 */
export function previewSavedWorkoutCorrection(state, weekKey, day, draft) {
  const originalWeek = state?.weeks?.[weekKey];
  if (!originalWeek || !draft) return null;
  const before = _daySummary(originalWeek, day);
  const beforeSides = sideStateRows(originalWeek, day);
  const tempWeek = JSON.parse(JSON.stringify(originalWeek));
  commitSavedWorkoutDraft(tempWeek, day, draft);
  applySavedWorkoutCorrections(tempWeek, day, draft, state);
  const tempState = { ...state, weeks: { ...state.weeks, [weekKey]: tempWeek } };
  try { restampSessionRecords(tempState, weekKey, day); } catch { /* preview remains arithmetic-only */ }
  const after = _daySummary(tempWeek, day);
  const afterSides = sideStateRows(tempWeek, day);
  const conventionChanged = Object.values(draft.conventions || {}).some((value) => value && value !== 'keep');
  const setupChanged = Object.values(draft.setups || {}).some((value) => value && value !== 'keep');
  const sidesChanged = JSON.stringify(beforeSides) !== JSON.stringify(afterSides);
  const sideComparabilityChanged = JSON.stringify(beforeSides.map(({ sides, ...rest }) => rest))
    !== JSON.stringify(afterSides.map(({ sides, ...rest }) => rest));
  const material = before.volumeKg !== after.volumeKg || before.partialVolumeKg !== after.partialVolumeKg
    || before.sets !== after.sets || before.exercises !== after.exercises || before.prs !== after.prs
    || conventionChanged || setupChanged || sideComparabilityChanged;
  return {
    before, after, material, conventionChanged, setupChanged, sidesChanged,
    comparabilityChanged: conventionChanged || sideComparabilityChanged,
  };
}

/** Add an exercise with one editable set in the exercise's natural shape. */
export function addExerciseToDraft(draft, name) {
  const clean = String(name || '').trim();
  if (!draft || !clean || hasOwn(draft.lifts, clean)) return false;
  // An alias of an exercise already in the draft is the same lift; adding it
  // again would create two groups the analytics later merge back together.
  const canonical = canonicalExerciseId(clean);
  if (canonical && Object.keys(draft.lifts).some((entry) => canonicalExerciseId(entry) === canonical)) return false;
  const set = { w: '', r: '', c: false, editNew: true };
  const mode = defaultSetModeForExercise(clean);
  if (mode !== SET_MODE.REPS) set.mode = mode;
  draft.lifts[clean] = [set];
  draft.liftOrder.push(clean);
  return true;
}

export function removeExerciseFromDraft(draft, name) {
  if (!draft || !hasOwn(draft.lifts, name)) return false;
  delete draft.lifts[name];
  draft.liftOrder = draft.liftOrder.filter((entry) => entry !== name);
  return true;
}

/** Add an editable set to an existing draft exercise. */
export function addSetToDraft(draft, name) {
  const sets = draft?.lifts?.[name];
  if (!Array.isArray(sets)) return false;
  const mode = sets.length ? setModeOf(sets[sets.length - 1]) : defaultSetModeForExercise(name);
  const set = { w: '', r: '', c: false, editNew: true };
  if (mode !== SET_MODE.REPS) set.mode = mode;
  sets.push(set);
  return true;
}

export function removeSetFromDraft(draft, name, index) {
  const sets = draft?.lifts?.[name];
  if (!Array.isArray(sets) || !sets[index]) return false;
  sets.splice(index, 1);
  return true;
}

/**
 * Write the draft back to the stored day. New sets with no value are dropped
 * (as is an exercise left with no sets); new sets with a value become completed
 * working sets. Existing sets are preserved exactly.
 * @returns {{ sets:number, exercises:number }}
 */
export function commitSavedWorkoutDraft(week, day, draft) {
  if (!week || typeof week !== 'object' || !draft) return { sets: 0, exercises: 0 };
  const lifts = {};
  const existingNames = new Set(Object.keys(week.lifts?.[day] || {}));
  const editable = new Set(draft.liftOrder || []);
  // Preserve every lift that was not part of the editable session list (for
  // example the active program's scaffolding on the same day) exactly.
  for (const [name, sets] of Object.entries(draft.lifts || {})) {
    if (!editable.has(name) && Array.isArray(sets)) lifts[name] = clone(sets);
  }
  const order = [];
  for (const name of draft.liftOrder || []) {
    if (!hasOwn(draft.lifts, name) || hasOwn(lifts, name)) continue;
    const sets = (draft.lifts[name] || []).map((set) => {
      const next = { ...set };
      delete next.editNew;
      if (set.editNew) {
        const hasValue = String(next.w ?? '').trim()
          || String(next.r ?? '').trim()
          || (Number(next.sec) || 0) > 0
          || (Number(next.dist) || 0) > 0;
        if (!hasValue) return null;
        next.c = true;
      }
      if (next.mode === SET_MODE.REPS) delete next.mode;
      return next;
    }).filter(Boolean);
    if (!sets.length) continue;
    // An exercise newly added to a saved workout is real extra work. Mark its
    // provenance so session totals/History include it without attributing it
    // to a prescribed program slot when the day's blueprint rows are present.
    if (!existingNames.has(name)) {
      if (!week.liftMeta || typeof week.liftMeta !== 'object') week.liftMeta = {};
      if (!week.liftMeta[day] || typeof week.liftMeta[day] !== 'object') week.liftMeta[day] = {};
      week.liftMeta[day][name] = { ...(week.liftMeta[day][name] || {}), origin: 'added' };
    }
    lifts[name] = sets;
    order.push(name);
  }
  week.lifts = week.lifts || {};
  week.liftOrder = week.liftOrder || {};
  week.notes = week.notes || {};
  week.lifts[day] = lifts;
  week.liftOrder[day] = order;
  week.notes[day] = String(draft.notes || '');
  if (week.liftMeta?.[day]) {
    for (const name of Object.keys(week.liftMeta[day])) {
      if (!hasOwn(lifts, name)) delete week.liftMeta[day][name];
    }
  }

  const summary = week.sessionSummary?.[day];
  if (summary) {
    const working = Object.values(lifts).reduce((total, sets) =>
      total + sets.filter((set) => isCompletedSet(set) && !isWarmupSet(set)).length, 0);
    const planned = Math.max(0, Number(summary.plannedSets) || 0);
    summary.completedSets = working;
    summary.skippedSets = Math.max(0, planned - working);
    summary.adherencePct = planned > 0
      ? Math.min(100, Math.round((working / planned) * 100))
      : summary.adherencePct;
    summary.modified = true;
  }
  return { sets: Object.values(lifts).reduce((total, sets) => total + sets.length, 0), exercises: order.length };
}

function visibleSet(set) {
  return isCompletedSet(set)
    || set?.type === 'W'
    || set?.editNew === true
    || String(set?.w ?? '').trim() !== ''
    || String(set?.r ?? '').trim() !== ''
    || (Number(set?.sec) || 0) > 0
    || (Number(set?.dist) || 0) > 0;
}

function savedLoadMode(set, lift, state) {
  if (set?.calc?.loadMode) return set.calc.loadMode;
  if (['weighted', 'bodyweight', 'assisted', 'banded', 'addedLoad'].includes(set?.loadMode)) return set.loadMode;
  try { return resolvedLoadMode(set, lift, state); } catch { return 'weighted'; }
}

/**
 * Visible field labels for one saved set using its frozen calculation snapshot
 * (falling back to the exercise/set convention for legacy rows). Never changes
 * the stored convention or the prescription.
 */
export function savedSetConventionLabels(set, lift, unit = 'kg', state = null) {
  const calc = set?.calc && typeof set.calc === 'object' && set.calc.loadClass ? set.calc : null;
  let baseModel = null;
  try { baseModel = loadModelForExercise(lift, state); } catch { baseModel = null; }
  const view = conventionModelView({
    ...(baseModel || {}),
    ...(set?.loadModel && typeof set.loadModel === 'object' ? set.loadModel : {}),
    ...(calc || {}),
  });
  const labels = conventionLabelsForModel(view, unit);
  // Legacy stored basis flags remain explicit when no snapshot exists.
  if (!calc && !set?.loadModel) {
    if (set?.basis === 'each') labels.weight = `${unit} each`;
    if (set?.basis === 'each') labels.weightSuffix = ' each';
  }
  const loadMode = savedLoadMode(set, lift, state);
  const loadClass = calc?.loadClass || view.loadClass || 'external-load';
  let weight = `Weight (${labels.weight})`;
  if (loadMode === 'assisted') weight = `Assist (${unit})`;
  else if (loadMode === 'banded') weight = `Band load (${unit})`;
  else if (loadMode === 'bodyweight') weight = `Bodyweight (${unit})`;
  else if (loadClass === 'weighted-bodyweight') weight = `Added load (${unit})`;
  else if (loadClass !== 'external-load') weight = `Load (${unit})`;
  let reps = labels.reps || 'Reps';
  if (setModeOf(set) === SET_MODE.REPS) {
    reps = view.repEntry === 'per-side'
      ? `Reps/${view.sideUnit || 'side'}`
      : view.repEntry === 'total' && view.laterality !== 'bilateral' ? 'Total reps'
        : 'Reps';
  }
  return {
    weight,
    reps,
    weightField: loadMode === 'assisted' ? 'assistKg' : 'w',
    weightSuffix: labels.weightSuffix || '',
    repsSuffix: labels.repsSuffix || '',
    loadMode,
  };
}

function strengthBody(draft, unit) {
  const state = _ctx?.state || null;
  const groups = (draft?.liftOrder || []).map((lift) => {
    const visible = (draft.lifts[lift] || []).map((set, index) => ({ set, index })).filter(({ set }) => visibleSet(set));
    const setupState = state ? readExerciseSetupState(state, lift) : { setups: [] };
    const conventionChoice = draft?.conventions?.[lift] || 'keep';
    const setupChoice = draft?.setups?.[lift] || 'keep';
    const sampleSet = visible.find(({ set }) => isCompletedSet(set))?.set || visible[0]?.set || {};
    const recordedLabels = savedSetConventionLabels(sampleSet, lift, unit, state);
    return `<section class="edit-saved-group" data-edit-group="${esc(lift)}">
      <h4><span>${esc(lift)}</span><button type="button" class="edit-saved-remove" data-edit-remove-lift="${esc(lift)}" aria-label="Remove ${esc(lift)}">Remove</button></h4>
      <div class="edit-saved-exercise-meta">
        <p class="edit-saved-current-convention" data-current-convention><span>Recorded convention</span><strong>${esc(`${recordedLabels.weight} · ${recordedLabels.reps}`)}</strong></p>
        <label class="edit-saved-correction"><span>Convention correction</span><select data-edit-convention="${esc(lift)}" aria-label="Loading convention correction for ${esc(lift)}">
          <option value="keep"${conventionChoice === 'keep' ? ' selected' : ''}>Keep recorded convention</option>
          <option value="each"${conventionChoice === 'each' ? ' selected' : ''}>Correct: weight is per hand/implement (×2 pair)</option>
          <option value="combined"${conventionChoice === 'combined' ? ' selected' : ''}>Correct: entered weight is the single total</option>
          <option value="per-side-reps"${conventionChoice === 'per-side-reps' ? ' selected' : ''}>Correct: reps are per side</option>
        </select></label>
        ${setupState.setups.length ? `<label class="edit-saved-correction"><span>Equipment setup</span><select data-edit-setup="${esc(lift)}" aria-label="Equipment setup attribution for ${esc(lift)}">
          <option value="keep"${setupChoice === 'keep' ? ' selected' : ''}>Keep recorded setup</option>
          <option value="none"${setupChoice === 'none' ? ' selected' : ''}>No setup</option>
          ${setupState.setups.map((setup) => `<option value="${esc(setup.id)}"${setupChoice === setup.id ? ' selected' : ''}>${esc(setup.name)}${setup.archived ? ' (removed)' : ''}</option>`).join('')}
        </select></label>` : ''}
      </div>
      ${visible.map(({ set, index }) => {
        const mode = setModeOf(set);
        const labels = savedSetConventionLabels(set, lift, unit, state);
        const valueField = mode === SET_MODE.TIME ? 'sec' : mode === SET_MODE.DISTANCE ? 'dist' : 'r';
        const valueLabel = mode === SET_MODE.TIME ? 'Time (M:SS)' : mode === SET_MODE.DISTANCE ? 'Distance (m)' : labels.reps;
        const rirValue = set.rir != null ? set.rir : (set.rpe != null ? 10 - Number(set.rpe) : '');
        const value = mode === SET_MODE.TIME ? (set.sec ? formatDuration(set.sec) : '')
          : mode === SET_MODE.DISTANCE ? (set.dist ?? '') : (set.r ?? '');
        const independent = !!(set?.sides && typeof set.sides === 'object' && (set.sides.left || set.sides.right));
        const shownWeight = labels.weightField === 'assistKg'
          ? displayWeight(_ctx?.state, set.assistKg)
          : displayWeight(_ctx?.state, set.w);
        const sideMarkup = independent ? `<div class="edit-saved-sides">
          ${['left', 'right'].map((key) => {
            const side = set.sides?.[key] || {};
            const sideValue = mode === SET_MODE.TIME
              ? (side.sec ? formatDuration(side.sec) : '')
              : mode === SET_MODE.DISTANCE ? (side.dist ?? '') : (side.r ?? '');
            const sideWeight = displayWeight(_ctx?.state, side.w);
            const sideTag = key === 'left' ? 'L' : 'R';
            const sideWeightLabel = /\(/.test(labels.weight)
              ? labels.weight.replace(/^([^(]+?)(\s*\()/, (_m, name, paren) => `${name} ${sideTag}${paren}`)
              : `${labels.weight} ${sideTag}`;
            return `<div class="edit-saved-side-row" data-edit-side-row="${key}">
              <span>${sideTag}</span>
              <label><span>${esc(sideWeightLabel)}</span><input type="number" inputmode="decimal" step="0.5" min="0" data-edit-lift="${esc(lift)}" data-edit-index="${index}" data-edit-side="${key}" data-edit-field="w" data-display-value="${esc(sideWeight)}" value="${esc(sideWeight)}"></label>
              <label><span>${esc(valueLabel)}</span><input type="${mode === SET_MODE.TIME ? 'text' : 'number'}" ${mode === SET_MODE.TIME ? 'inputmode="text" autocapitalize="off" spellcheck="false"' : 'inputmode="decimal" step="0.01" min="0"'} data-edit-lift="${esc(lift)}" data-edit-index="${index}" data-edit-side="${key}" data-edit-field="${valueField}" value="${esc(sideValue)}"></label>
              <label class="edit-saved-side-done"><span>Done</span><input type="checkbox" data-edit-lift="${esc(lift)}" data-edit-index="${index}" data-edit-side="${key}" data-edit-side-check ${side.c === true || side.c === 'true' || side.c === 1 ? 'checked' : ''}></label>
            </div>`;
          }).join('')}
        </div>` : '';
        return `<div class="edit-saved-set" data-edit-set>
          <span class="edit-saved-set__n">${index + 1}${set.type ? ` · ${esc(set.type)}` : ''}</span>
          <label class="edit-saved-type"><span>Type</span><select data-edit-lift="${esc(lift)}" data-edit-index="${index}" data-edit-field="type" aria-label="Set type">
            <option value=""${!set.type ? ' selected' : ''}>Working</option>
            <option value="W"${set.type === 'W' ? ' selected' : ''}>Warm-up</option>
            <option value="D"${set.type === 'D' ? ' selected' : ''}>Drop</option>
            <option value="F"${set.type === 'F' ? ' selected' : ''}>AMRAP</option>
          </select></label>
          ${independent ? sideMarkup : `<label class="edit-saved-weight"><span>${esc(labels.weight)}</span><input type="number" inputmode="decimal" step="0.5" min="0" data-edit-lift="${esc(lift)}" data-edit-index="${index}" data-edit-field="${labels.weightField}" data-display-value="${esc(shownWeight)}" value="${esc(shownWeight)}"></label>
          <label class="edit-saved-value"><span>${esc(valueLabel)}</span><input type="${mode === SET_MODE.TIME ? 'text' : 'number'}" ${mode === SET_MODE.TIME ? 'inputmode="text" autocapitalize="off" spellcheck="false"' : 'inputmode="decimal" step="0.01" min="0"'} data-edit-lift="${esc(lift)}" data-edit-index="${index}" data-edit-field="${valueField}" value="${esc(value)}"></label>`}
          <label class="edit-saved-rir"><span>RIR</span><input type="number" inputmode="decimal" min="0" max="4" step="0.5" placeholder="—" data-edit-lift="${esc(lift)}" data-edit-index="${index}" data-edit-field="rir" value="${esc(String(rirValue ?? ''))}"></label>
          <button type="button" class="edit-saved-remove-set" data-edit-remove-set data-edit-lift="${esc(lift)}" data-edit-index="${index}" aria-label="Remove set ${index + 1} of ${esc(lift)}">${icon('close', { size: 16 })}</button>
        </div>`;
      }).join('')}
      <button type="button" class="edit-saved-add-set" data-edit-add-set="${esc(lift)}">+ Add set</button>
    </section>`;
  }).join('');

  return `${groups || '<p class="edit-saved-empty">No sets are stored. Add the first exercise below.</p>'}
    <section class="edit-saved-add">
      <h4>Add exercise</h4>
      <label class="edit-saved-search"><span>Search the catalogue or type a custom name</span><input id="editAddExerciseSearch" type="search" autocomplete="off" placeholder="Search exercise…"></label>
      <div id="editAddExerciseResults" class="edit-saved-add-results" role="listbox" aria-label="Exercise results"></div>
    </section>
    <label class="edit-saved-notes"><span>Session notes</span><textarea id="editSavedNotes" rows="3">${esc(draft?.notes || '')}</textarea></label>
    <div class="edit-saved-preview" id="editSavedPreview" role="status" aria-live="polite"></div>`;
}

function renderAddExerciseResults() {
  const body = document.getElementById('editSavedBody');
  const input = /** @type {HTMLInputElement|null} */ (body?.querySelector('#editAddExerciseSearch'));
  const results = body?.querySelector('#editAddExerciseResults');
  if (!body || !input || !results) return;
  const query = String(input.value || '').trim();
  if (!query) { results.innerHTML = ''; return; }
  const matches = browseExercises({ query }, 6);
  const exact = matches.some((item) => item.name.toLowerCase() === query.toLowerCase());
  results.innerHTML = matches.map((item) => `<button type="button" class="edit-saved-add-result" data-edit-add-lift="${esc(item.name)}" role="option">${esc(item.name)}</button>`).join('')
    + (exact ? '' : `<button type="button" class="edit-saved-add-result edit-saved-add-result--custom" data-edit-add-lift="${esc(query)}" role="option">Add “${esc(query)}” as a new exercise</button>`);
}

function captureDraftInputs() {
  const body = document.getElementById('editSavedBody');
  if (!body || !_draft) return;
  _draft.conventions = _draft.conventions || {};
  _draft.setups = _draft.setups || {};
  body.querySelectorAll('[data-edit-convention]').forEach((node) => {
    const select = /** @type {HTMLSelectElement} */ (node);
    const lift = select.getAttribute('data-edit-convention');
    if (lift) _draft.conventions[lift] = select.value || 'keep';
  });
  body.querySelectorAll('[data-edit-setup]').forEach((node) => {
    const select = /** @type {HTMLSelectElement} */ (node);
    const lift = select.getAttribute('data-edit-setup');
    if (lift) _draft.setups[lift] = select.value || 'keep';
  });
  body.querySelectorAll('[data-edit-lift]').forEach((node) => {
    const input = /** @type {HTMLInputElement} */ (node);
    const lift = input.getAttribute('data-edit-lift');
    const index = Number(input.getAttribute('data-edit-index'));
    const field = input.getAttribute('data-edit-field');
    const sideKey = input.getAttribute('data-edit-side');
    const set = lift ? _draft.lifts[lift]?.[index] : null;
    if (!set || !field) return;
    if (input.hasAttribute('data-edit-side-check')) {
      if (sideKey === 'left' || sideKey === 'right') {
        set.sides = set.sides || {};
        set.sides[sideKey] = set.sides[sideKey] || {};
        if (input.checked) set.sides[sideKey].c = true;
        else delete set.sides[sideKey].c;
        set.c = ['left', 'right'].every((key) => set.sides[key]?.c === true);
      }
      return;
    }
    const target = sideKey === 'left' || sideKey === 'right'
      ? (set.sides = set.sides || {}, set.sides[sideKey] = set.sides[sideKey] || {}, set.sides[sideKey])
      : set;
    if (field === 'type') {
      target.type = input.value === 'W' || input.value === 'D' || input.value === 'F' ? input.value : '';
      if (target.type) { delete target.isPR; delete target.prKind; }
      return;
    }
    if (field === 'rir') {
      const raw = String(input.value ?? '').trim();
      if (raw === '') { target.rir = null; target.rpe = null; }
      else {
        const value = Number(raw);
        if (Number.isFinite(value) && value >= 0 && value <= 10) {
          target.rir = value;
          target.rpe = 10 - value;
        }
      }
      return;
    }
    if (field === 'assistKg') {
      const raw = String(input.value ?? '').trim();
      if (raw === '') delete target.assistKg;
      else {
        const stored = storedWeightFromInput(_ctx?.state, input.value);
        if (Number.isFinite(Number(stored)) && Number(stored) >= 0) target.assistKg = stored;
      }
    } else if (field === 'sec') {
      target.sec = parseDuration(input.value) ?? '';
    } else if (field === 'dist') {
      target.dist = input.value;
    } else if (field === 'w') {
      const displayed = input.getAttribute('data-display-value');
      if (shouldCommitEnteredWeight({
        entered: input.value,
        displayed,
        hasStoredWeight: String(target.w ?? '').trim() !== '',
      })) {
        target.w = storedWeightFromInput(_ctx?.state, input.value);
      }
    } else {
      target[field] = input.value;
    }
  });
  const notes = /** @type {HTMLTextAreaElement|null} */ (body.querySelector('#editSavedNotes'));
  if (notes) _draft.notes = notes.value;
}

function renderEditPreview() {
  const slot = document.getElementById('editSavedPreview');
  if (!slot || !_draft || !_ctx?.state) return;
  captureDraftInputs();
  const preview = previewSavedWorkoutCorrection(_ctx.state, _ctx.weekKey, _draft.day, _draft);
  if (!preview) { slot.textContent = ''; return; }
  const unit = _ctx.state.settings?.weightUnit === 'lbs' ? 'lbs' : 'kg';
  const fmt = (kgValue) => {
    const value = displayWeightString(kgValue, unit === 'lbs' ? 'lb' : 'kg');
    return `${value} ${unit}`;
  };
  const parts = [];
  if (preview.before.volumeKg !== preview.after.volumeKg) parts.push(`Volume ${fmt(preview.before.volumeKg)} → ${fmt(preview.after.volumeKg)}`);
  if (preview.before.partialVolumeKg !== preview.after.partialVolumeKg) parts.push(`Partial-side work ${fmt(preview.before.partialVolumeKg)} → ${fmt(preview.after.partialVolumeKg)}`);
  if (preview.before.sets !== preview.after.sets) parts.push(`Sets ${preview.before.sets} → ${preview.after.sets}`);
  if (preview.before.exercises !== preview.after.exercises) parts.push(`Exercises ${preview.before.exercises} → ${preview.after.exercises}`);
  if (preview.before.prs !== preview.after.prs) parts.push(`PRs ${preview.before.prs} → ${preview.after.prs}`);
  if (preview.conventionChanged) parts.push('Loading convention corrected for this day only');
  if (preview.setupChanged) parts.push('Equipment setup attribution corrected');
  if (preview.sidesChanged) parts.push('Independent sides keep only finished side work');
  slot.textContent = parts.length
    ? `Correction preview · ${parts.join(' · ')}`
    : 'Correction preview · no material change yet';
  slot.dataset.material = preview.material ? 'true' : 'false';
}

function renderDraft() {
  const body = document.getElementById('editSavedBody');
  if (!body || !_draft) return;
  const scroll = body.scrollTop;
  const unit = _ctx?.state?.settings?.weightUnit === 'lbs' ? 'lbs' : 'kg';
  body.innerHTML = strengthBody(_draft, unit);
  body.scrollTop = scroll;
  renderEditPreview();
}

function bindStrengthEditor(body) {
  body.onclick = (event) => {
    const target = /** @type {HTMLElement} */ (event.target);
    const addLift = target.closest('[data-edit-add-lift]');
    if (addLift) {
      captureDraftInputs();
      if (addExerciseToDraft(_draft, addLift.getAttribute('data-edit-add-lift') || '')) renderDraft();
      else showToast('That exercise is already in this workout', true);
      return;
    }
    const removeLift = target.closest('[data-edit-remove-lift]');
    if (removeLift) {
      captureDraftInputs();
      if (removeExerciseFromDraft(_draft, removeLift.getAttribute('data-edit-remove-lift') || '')) renderDraft();
      return;
    }
    const addSet = target.closest('[data-edit-add-set]');
    if (addSet) {
      captureDraftInputs();
      if (addSetToDraft(_draft, addSet.getAttribute('data-edit-add-set') || '')) renderDraft();
      return;
    }
    const removeSet = target.closest('[data-edit-remove-set]');
    if (removeSet) {
      captureDraftInputs();
      if (removeSetFromDraft(_draft, removeSet.getAttribute('data-edit-lift') || '', Number(removeSet.getAttribute('data-edit-index')))) renderDraft();
    }
  };
  body.oninput = (event) => {
    if (/** @type {HTMLElement} */ (event.target).id === 'editAddExerciseSearch') renderAddExerciseResults();
    else renderEditPreview();
  };
  body.onchange = (event) => {
    if (/** @type {HTMLElement} */ (event.target).closest?.('[data-edit-convention], [data-edit-setup], [data-edit-lift]')) renderEditPreview();
  };
}

function runBody(week, day, sessionId) {
  const list = runSessionsForDay(week, day);
  const run = list.find((entry) => entry.sessionId === sessionId) || list[0] || week?.runs?.[day] || {};
  return `<div class="edit-saved-run">
    <label><span>Distance (km)</span><input type="number" inputmode="decimal" step="0.01" min="0" id="editRunDist" value="${esc(run.dist ?? '')}"></label>
    <label><span>Duration (M:SS)</span><input type="text" inputmode="text" autocapitalize="off" spellcheck="false" id="editRunTime" maxlength="6" value="${esc(run.time ?? '')}"></label>
    <label><span>Avg HR</span><input type="number" inputmode="numeric" min="0" max="260" id="editRunAvgHR" value="${esc(run.avgHR ?? '')}"></label>
    <label><span>Max HR</span><input type="number" inputmode="numeric" min="0" max="260" id="editRunMaxHR" value="${esc(run.maxHR ?? '')}"></label>
    <label class="edit-saved-notes"><span>Notes</span><textarea id="editRunNotes" rows="3">${esc(run.notes ?? '')}</textarea></label>
  </div>`;
}

/** @param {{state:any, weekKey:string, day:string, kind:'strength'|'run', sessionId?:string|null, save:Function, onSaved?:Function}} ctx */
export function openSavedWorkoutEditor(ctx) {
  const sheet = document.getElementById('editSavedSheet');
  const body = document.getElementById('editSavedBody');
  const title = document.getElementById('editSavedTitle');
  if (!sheet || !body || !ctx?.state) return;
  _ctx = ctx;
  if (title) title.textContent = ctx.kind === 'run' ? 'Edit run' : 'Edit workout';
  _draft = ctx.kind === 'strength'
    ? buildSavedWorkoutDraft(ctx.state.weeks?.[ctx.weekKey], ctx.day)
    : null;
  body.innerHTML = _draft
    ? strengthBody(_draft, ctx.state.settings?.weightUnit === 'lbs' ? 'lbs' : 'kg')
    : runBody(ctx.state.weeks?.[ctx.weekKey], ctx.day, ctx.sessionId);
  if (_draft) { bindStrengthEditor(body); renderEditPreview(); }
  else { body.onclick = null; body.oninput = null; body.onchange = null; }
  sheet.classList.add('active');
  document.getElementById('editSavedBackdrop')?.classList.add('active');
  openManagedModal(sheet, { initialFocus: body.querySelector('input, textarea, button') });
}

export function closeSavedWorkoutEditor() {
  const sheet = document.getElementById('editSavedSheet');
  if (!sheet) return;
  sheet.classList.remove('active');
  document.getElementById('editSavedBackdrop')?.classList.remove('active');
  closeManagedModal(sheet);
  const body = document.getElementById('editSavedBody');
  if (body) { body.onclick = null; body.oninput = null; body.onchange = null; }
  _ctx = null;
  _draft = null;
}

export async function saveSavedWorkoutEditor() {
  const ctx = _ctx;
  if (!ctx) return false;
  const week = ctx.state.weeks?.[ctx.weekKey];
  if (!week) { closeSavedWorkoutEditor(); return false; }
  let changed = false;
  if (ctx.kind === 'run') {
    const field = (id) => /** @type {HTMLInputElement|HTMLTextAreaElement|null} */ (document.getElementById(id))?.value;
    changed = updateSavedRun(week, ctx.day, ctx.sessionId, {
      dist: field('editRunDist'),
      time: field('editRunTime'),
      avgHR: field('editRunAvgHR'),
      maxHR: field('editRunMaxHR'),
      notes: field('editRunNotes'),
    });
  } else if (_draft) {
    captureDraftInputs();
    commitSavedWorkoutDraft(week, ctx.day, _draft);
    applySavedWorkoutCorrections(week, ctx.day, _draft, ctx.state);
    // The saved day is history again: a corrected-down set must lose the PR it
    // no longer earns, and a raised set that now beats the all-time baseline
    // must gain one. The baseline excludes this whole week/day, so the edit is
    // compared with genuine prior training rather than with itself.
    restampSessionRecords(ctx.state, ctx.weekKey, ctx.day);
    recomputeSavedSessionSummary(ctx.state, ctx.weekKey, ctx.day);
    const state = ctx.state;
    if (state) {
      if (!state.exerciseStats) state.exerciseStats = {};
      computeExercisePRs(state, state.exerciseStats);
    }
    changed = true;
  }
  if (!changed) { closeSavedWorkoutEditor(); return false; }
  markArchivedWeekDirty(ctx.weekKey);
  let saved = true;
  try {
    const result = await Promise.resolve(ctx.save?.(true));
    saved = result !== false;
  } catch {
    saved = false;
  }
  if (!saved) {
    // The store rolled the live state back and the central rollback listener
    // repainted the underlying History detail. Keep this explicit draft sheet
    // open so the athlete can free space and retry Save without retyping.
    return false;
  }
  const onSaved = ctx.onSaved;
  closeSavedWorkoutEditor();
  onSaved?.();
  return true;
}
