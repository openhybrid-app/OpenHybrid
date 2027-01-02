// ==========================================
// WORKOUT VIEW
// ==========================================
import { icon } from './ui/icons.js';
import { getProgramById } from './state.js';
import { dayCustomActivityTitle } from './activities/titles.js';
import {
  setWorkoutContext,
  setWorkoutRenderer,
  setExerciseFocuser,
  setWorkoutBeforeSave,
  workoutContextReady,
  getState as _getState,
  getSelectedDay as _getSelectedDay,
  getDays as _getDays,
  saveState as _saveState,
  switchTab as _switchTab,
  scheduleSave as _scheduleSave,
} from './workout/context.js';
import { computeDiagnosticForLift, parseTargetFromDescription, prescribeSetsForLift, computeExercisePRs, liftTarget, repGoalFromTarget } from './engine.js';
import { getWeekModifier } from './schema.js';
import { dayBlueprintForWeek } from './programs/week-overrides.js';
import { jtLiftTarget, jtSetRoleTags, jtStoredRoleTag, jtBackoffFromTopSet } from './programs/jt-shed-model.js';
import {
  SET_MODE, formatDistance, formatDuration, isCompletedSet, isRepSet, isWarmupSet,
  isValidWorkingSet, parseDuration, setModeOf, setSummary, setVolume,
} from './set-utils.js';
import { effectiveSetMode } from './workout/set-shape.js';
import { perSideRepsLabel } from './workout/load-basis.js';
import { handleSetSheetAction, openSetSheet, refreshSetSheet } from './workout/set-sheet.js';
import { handlePlateSheetAction } from './workout/plate-sheet.js';
import {
  openEffortPicker, closeEffortPicker, pickEffortValue, clearEffortRating,
  toggleEffortPickerFailure,
} from './workout/effort-picker.js';
import { initSwipeRows, closeSwipeRows } from './workout/swipe-row.js';
import {
  initRestRatingUI, syncRestRatingControl, openRestRating, closeRestRating, pickRestRating,
} from './workout/rest-rating-ui.js';
import { buildRestRatingSource } from './workout/rest-rating.js';
import { triggerRestTimerEngine, adjustRestDuration, moveRestTimerToActiveExercise, dismissRestTimer, stopAndResetWorkoutTimer, getWorkoutElapsedSeconds, getWorkoutTimerSessionKey, startWorkoutTimer, bindWorkoutTimerSession, getRestTiers, setRestNextSetContext, isRestTimerActive, restHasKnownSession, restBelongsToSession, setLiveWorkoutContext, pauseWorkoutTimer, resumeWorkoutTimer, isWorkoutPaused, getWorkoutDurationBreakdown } from './timers.js';
import { mountExerciseDragAndDropSystems } from './dragdrop.js';
import { showToast, saveNewCustomExerciseToLibrary, hasPendingLocalSave } from './state.js';
import { escapeHtml, plural } from './util.js';
import { buildEmptyWorkoutCard, buildSetRow, buildExerciseCard } from './templates.js';
import { buildSessionOutline, outlineSummaryLine, shortExerciseName } from './workout/session-outline.js';
import { buildExerciseFocus, suggestionRowPolicy } from './workout/exercise-focus.js';
import { mountFinishRetention } from './workout/finish-retention-ui.js';
import { endSessionEquipmentTemporary, sessionEquipmentProfileId } from './equipment/environments.js';
import {
  applyReturnWeightReduction, clearReturnPlan, returnPlanLabel, returnWeightReductionPct,
} from './workout/return-to-training.js';
import { timeAdaptationLabel } from './workout/time-adaptation.js';
import { applyWorkoutPresentation } from './workout/presentation.js';
import { finalRestNextSetContext, formatRestNextSetContext } from './workout/rest-context.js';
import { explainTarget, formatProgressionSource } from './workout/target-why.js';
import { plannedSetsForLift } from './workout/set-plan.js';
import { addWarmupRamp, rampSetsFor } from './workout/warmup-ramp.js';
import { buildSessionReview } from './workout/session-review.js';
import { buildFinishReviewHTML } from './workout/finish-review.js';
import { accountStrengthDay, accountStrengthSets } from './workout/volume-accounting.js';
import { openVolumeBreakdownSheet } from './workout/volume-breakdown.js';
import { aggregateSetProgress, isFinalSessionWorkingSet, setProgressCounts, warmupProgressLabel } from './workout/session-progress.js';
import {
  colorForGroupId, detachMember, groupRestDuration, membersInOrder,
  normaliseGroupId, resolveJoin, roundState, shouldRestAfterSet,
} from './workout/superset.js';
import { activeSessionLiftNames, applyExerciseSwap, neighborDay, pickInheritedSet } from './workout-order.js';
import { getSubstitutions } from './workout/substitutions.js';
import { refreshCardSetPlateLines } from './workout/plate-hint-dom.js';
import { getActivePlateSetup, getActiveDumbbells } from './equipment-profiles.js';
import { resolveExercise } from './exercises/catalog.js';
import { deleteMapFromDB } from './db.js';
import { hapticTick, hapticSuccess } from './haptics.js';
import { dateKey } from './dates.js';
import { scheduledDayForDate } from './schedule/week.js';
import { isInternalLiftId, UNKNOWN_LIFT_NAME } from './state/lift-id.js';
import { computeDashboardModel } from './home/dashboard-model.js';
import { resolveEffectiveDay } from './coaching/effective-day.js';
import { generateRecommendation } from './brain/recommendations.js';
import { projectScore, projectionLine } from './brain/hybrid-score/project.js';
import { hasRunData, newRunSessionId, upsertRunSession } from './state/run-sessions.js';
import { completionPresentation, evaluateSessionCompletion } from './workout/completion-policy.js';
import { rescheduledWorkoutContext } from './workout/program-session-picker.js';
import {
  applyBandLoad, applyLoadMode, bandRole, effectiveBandWeights, loadModeShowsWeight,
  loadModelForExercise, loadModelForSet, resolvedLoadMode,
} from './workout/load-mode.js';
import {
  bandRoleForModel, defaultLoadModeForModel, stampCompletedSet,
} from './exercises/load-model.js';
import { compareWithPrevious, ghostForRow, setRowNumberLabels, validateSetEntry, primarySetEntryMessage } from './workout/set-entry.js';
import { previousValueFill } from './workout/previous-values.js';
import { deleteDayWorkoutData, hasDayWorkoutDraft, snapshotDayWorkoutData, restoreDayWorkoutData } from './workout/delete-day.js';
import { explicitSessionStatus, finishSession, markSessionInProgress, SESSION_STATUS } from './workout/session-status.js';
import { beginCanonicalSession, syncCanonicalSession, finishCanonicalSession, findSessionForDay } from './workout/session-runtime.js';
import { hasCanonicalPlan } from './progression/canonical-plan.js';
import { recommendationForLift, legacyDiagnosticFromRecommendation } from './progression/service.js';
import { openRecommendationExplanation, openRuleEditorForResult } from './progression/recommendation-ui.js';
import { syncWorkoutWakeLock } from './workout/keep-awake.js';
import {
  browseExercises, equipmentLabel, exerciseStatForName, EXERCISE_CATEGORY_LABELS,
} from './exercises/catalog.js';
import { openExerciseDetail } from './exercises/detail.js';
import { exerciseLoggerHistory } from './workout/exercise-history.js';
import {
  getExerciseLink, getExerciseNote, preferredLoadBasis, preferredLoadMode, shouldAutoWarmup,
} from './workout/exercise-config.js';
import { createReferenceLink } from './workout/reference-link.js';
import { openExerciseOptions } from './workout/exercise-options.js';
import { resolveExerciseSetupContext, stampSetExerciseSetup } from './workout/exercise-setups.js';
import { recoverySignalForState } from './workout/recovery-context.js';
import { isE1rmExercise } from './strength/e1rm.js';
import {
  RECORD_KIND, bestRecordBefore, bestRecordForSession, isRecord, previousComparableRecord, prKindLabel, recordKindForSet,
} from './strength/records.js';
import {
  activeOneOffSession, activeWorkoutDay, activeWorkoutDayForWeek, activeWorkoutWeekKey,
  clearActiveOneOffSession, discardActiveOneOffSession, oneOffBlueprint, routineNoteForSession,
} from './workout/one-off-session.js';
import { workoutSessionKey } from './workout/session-identity.js';
import { buildWorkoutRestartGuard } from './workout/lifecycle.js';
import { displayWeight, shouldCommitEnteredWeight, storedWeightFromInput, weightUnitLabel } from './workout/units.js';
import { fromCanonicalWeight, toCanonicalWeight } from './metrics/weight-unit.js';
import { effortForSet, formatEffort, normalizeEffortMode } from './workout/effort.js';
import { conventionCardSummary } from './workout/convention-summary.js';
import {
  openConfirmResetModal, closeConfirmResetModal, executeResetActiveDayMetrics,
} from './workout/clear-log.js';
import {
  renderRunInputs, renderImportedRunDetails, renderCockpitRunMap, positionRunPanel,
  commitRunLogging, handleRunLoggingInput,
} from './workout/run-logging.js';
import {
  appendCustomSetRow, appendWarmupSetRow, appendDropSetRow, removeCustomSetRow, cycleSetType, cycleSetMode,
  setSetLoadMode, setSetBand, setSetAssistance, cycleSetLoad, setPerSetRir, setSetEffort, toggleSetFailure, toggleLoadBasis,
  editSetRest, clearSetRest, editSetNote,
  currentBodyweight as _currentBodyweight,
} from './workout/set-mutations.js';
// Re-exported for js/app.js, which imports these from here.
export { openConfirmResetModal, closeConfirmResetModal, executeResetActiveDayMetrics };
export {
  appendCustomSetRow, appendWarmupSetRow, appendDropSetRow, removeCustomSetRow, cycleSetType, cycleSetMode,
  setSetLoadMode, setSetBand, setSetAssistance, cycleSetLoad, setPerSetRir, setSetEffort, toggleSetFailure, toggleLoadBasis,
  editSetRest, clearSetRest, editSetNote,
};
import {
  renderExerciseLibraryList,
  handleExerciseSearch,
  showMoreExercises,
  addExerciseToDayFromLibrary,
  pickExerciseFromLibrary,
  openSwapModal,
  openSwapLibrary,
  closeSwapModal,
  executeSwapExercise,
  confirmCustomSwap,
  openAddExerciseModal,
  closeAddExerciseModal,
  confirmAddExercise,
  confirmAddSelectedExercises,
  clearPickerSelection,
  movePickerSelection,
  removePickerSelection,
  togglePickerMultiSelect,
  toggleExerciseFavourite,
} from './workout/exercise-picker.js';

// Re-exported so js/app.js (the only importer of this file) keeps its existing
// import list. Moving the implementation is the change; moving the public
// surface too would make the diff span both files for no benefit.
export {
  handleExerciseSearch,
  addExerciseToDayFromLibrary,
  openSwapModal,
  closeSwapModal,
  executeSwapExercise,
  confirmCustomSwap,
  openAddExerciseModal,
  closeAddExerciseModal,
  confirmAddExercise,
  confirmAddSelectedExercises,
  clearPickerSelection,
  movePickerSelection,
  removePickerSelection,
  togglePickerMultiSelect,
};
import { replaceManagedModal } from './ui/modal-stack.js';

function syncActiveSessionBeforePersist() {
  const state = _getState?.();
  if (!state?.weeks) return;
  try {
    const weekKey = activeWorkoutWeekKey(state);
    const day = activeWorkoutDay(state, _getSelectedDay?.());
    const week = state.weeks?.[weekKey];
    if (!week || !day) return;
    const session = findSessionForDay(week, day);
    if (session?.status === 'in_progress') {
      syncCanonicalSession(state, { weekKey, dayKey: day, sessionOccurrenceId: session.sessionOccurrenceId });
    }
  } catch (error) { console.warn('Canonical session sync before save failed:', error); }
}
setWorkoutBeforeSave(syncActiveSessionBeforePersist);


// E5 — the adherence baseline is the row's `data-prescribed` attribute (the
// coach's target). The visible placeholder can now follow the athlete's previous
// set, so it must never be read as the prescription. Default "kg"/"reps"
// ghosts are non-numeric and skipped.
// Returns the numeric target, or null when there's no real prescription.
function _numericPlaceholder(inputNode) {
  const explicit = inputNode?.getAttribute?.('data-prescribed');
  const raw = String((explicit != null && explicit !== '') ? explicit : (inputNode?.getAttribute?.('placeholder') || '')).trim();
  if (!/^\d+(?:\.\d+)?$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

function _prescribedRepGoal(inputNode) {
  const explicit = Number(inputNode?.dataset?.targetReps);
  return Number.isFinite(explicit) && explicit > 0 ? explicit : _numericPlaceholder(inputNode);
}

// Straight-set convenience: read this exercise's set rows from the live DOM and
// delegate to the pure `pickInheritedSet` — the nearest earlier completed set of
// the same kind fills the value only (never the placeholder), so an inherited set
// is never banked as a "prescribed target" and true-adherence stays honest.
function _setValueInput(row) {
  return row?.querySelector('.input-set-value-node') || null;
}

/** The numeric value of a row's second input, in its own shape. */
function _setRowValue(mode, value) {
  if (mode === SET_MODE.TIME) return parseDuration(value) || 0;
  if (mode === SET_MODE.DISTANCE) return parseFloat(value) || 0;
  return parseInt(value, 10) || 0;
}

// UX4: one polite announcement per canonical exercise + record kind in the
// active workout identity. In-memory on purpose: a reload starts a new life,
// and no announcement state is ever persisted with training data.
let _prAnnouncementSession = null;
const _announcedPRKinds = new Set();

function _resetPRAnnouncements() {
  _prAnnouncementSession = null;
  _announcedPRKinds.clear();
}

function _announceSetPR(liftName, kind, appState, weekKey, day) {
  const session = workoutSessionKey(appState, weekKey, day)
    || `${appState?.activeActivationId || 'legacy'}:${weekKey}:${day}`;
  if (session !== _prAnnouncementSession) {
    _prAnnouncementSession = session;
    _announcedPRKinds.clear();
  }
  const exercise = resolveExercise(liftName);
  const key = `${exercise?.id || liftName}\u0000${kind}`;
  if (_announcedPRKinds.has(key)) return false;
  _announcedPRKinds.add(key);
  const region = document.getElementById('workoutLiveAnnouncer');
  if (region) {
    region.textContent = '';
    region.textContent = `New personal record for ${exercise?.name || liftName}`;
  }
  return true;
}

/** Clear live PR evidence after a rolled-back write (no false record announcement). */
export function clearPRAnnouncements() {
  _resetPRAnnouncements();
  const region = typeof document !== 'undefined' ? document.getElementById('workoutLiveAnnouncer') : null;
  if (region) region.textContent = '';
}

document.addEventListener('session:finished', _resetPRAnnouncements);

function _historySetText(set, exerciseName, weightUnit) {
  const display = {
    ...set,
    loadMode: set?.calc?.loadMode || set?.loadMode || resolvedLoadMode(set, exerciseName),
    w: displayWeight({ settings: { weightUnit } }, set?.w),
  };
  if (set?.assistKg != null && set.assistKg !== '') {
    display.assistKg = displayWeight({ settings: { weightUnit } }, set.assistKg);
  }
  return setSummary(display, weightUnit);
}

function _setShowsWeightField(set, exerciseName, state) {
  const mode = set?.calc?.loadMode || resolvedLoadMode(set, exerciseName, state);
  const loadClass = set?.calc?.loadClass || loadModelForSet(exerciseName, state, set).loadClass;
  return loadModeShowsWeight(mode, loadClass);
}

function _inheritedSetFromSession(exCard, parentRow) {
  if (!exCard || !parentRow) return null;
  const rows = Array.from(exCard.querySelectorAll('.cockpit-set-row'));
  const idx = rows.indexOf(parentRow);
  if (idx < 0) return null;
  const sets = rows.map(row => {
    const mode = row.getAttribute('data-set-mode') || SET_MODE.REPS;
    const value = _setValueInput(row)?.value || '';
    return {
      type: row.classList.contains('type-warmup') ? 'W' : '',
      mode,
      w: row.querySelector('.input-weight-node')?.value || '',
      r: mode === SET_MODE.REPS ? value : '',
      value: mode === SET_MODE.REPS ? '' : value,
      done: !!row.querySelector('.gym-check')?.checked,
    };
  });
  return pickInheritedSet(sets, idx);
}

let _restContextInputBound = false;
let _draftAutosaveTimer = null;
let _draftAutosaveBound = false;
/** @type {{ sessionKey: string, weekKey: string, day: string } | null} */
let _draftAutosaveContext = null;
// Persistent identity-based guard: survives DOM row/checkbox replacement while
// an async completion is in flight. WeakSet nodes were insufficient because a
// re-render replaced the checkbox before save resolution.
const _setCompletionInFlight = new Set();

function _workoutCompletionContext() {
  const appState = _getState?.();
  if (!appState) return null;
  const weekKey = activeWorkoutWeekKey(appState);
  const day = activeWorkoutDayForWeek(appState, weekKey, _getSelectedDay());
  if (!weekKey || !day) return null;
  return { sessionKey: workoutSessionKey(appState, weekKey, day), weekKey, day };
}
function _completionKeyForRow(row) {
  if (!row) return '';
  const ctx = _workoutCompletionContext();
  if (!ctx) return '';
  const card = row.closest?.('.cockpit-exercise');
  const liftName = card?.getAttribute?.('data-liftname') || '';
  const rows = card ? Array.from(card.querySelectorAll('.cockpit-set-row')) : [];
  const idxAttr = row.getAttribute?.('data-set-index');
  const setIndex = idxAttr != null && idxAttr !== '' ? Number(idxAttr) : rows.indexOf(row);
  if (!Number.isInteger(setIndex) || setIndex < 0) return '';
  return `${ctx.sessionKey}|${ctx.weekKey}|${ctx.day}|${liftName}|${setIndex}`;
}
function _cancelDraftAutosave() {
  if (_draftAutosaveTimer) { clearTimeout(_draftAutosaveTimer); _draftAutosaveTimer = null; }
  _draftAutosaveContext = null;
}
function _draftContextMatchesCurrent(ctx) {
  if (!ctx) return false;
  const current = _workoutCompletionContext();
  return !!current && current.sessionKey === ctx.sessionKey && current.weekKey === ctx.weekKey && current.day === ctx.day;
}
function _commitScheduledDraft() {
  const ctx = _draftAutosaveContext;
  _draftAutosaveTimer = null;
  _draftAutosaveContext = null;
  if (!ctx || !_draftContextMatchesCurrent(ctx)) return false;
  try { commitWorkoutUIState(); return true; }
  catch (error) { console.warn('Draft autosave failed:', error); return false; }
}
function _flushDraftAutosave() {
  if (!_draftAutosaveTimer) return;
  _commitScheduledDraft();
}
function _scheduleDraftAutosave() {
  if (!_workoutCompletionContext()) return;
  if (_draftAutosaveTimer) clearTimeout(_draftAutosaveTimer);
  _draftAutosaveContext = _workoutCompletionContext();
  _draftAutosaveTimer = setTimeout(_commitScheduledDraft, 800);
}
function _bindDraftAutosave() {
  if (_draftAutosaveBound || typeof document === 'undefined') return;
  _draftAutosaveBound = true;
  document.addEventListener('input', (event) => {
    const target = /** @type {Element|null} */ (event.target);
    if (!target?.matches) return;
    if (target.matches('.input-weight-node, .input-set-value-node, .input-seg-weight-node, .input-seg-value-node, .input-side-weight-node, .input-side-value-node, #sessionNotesInput, #sessionGymRpeCockpit, #runInputDist, #runInputTime, #runInputRpeCockpit, #runInputPace, #runInputNotes')) {
      _scheduleDraftAutosave();
    }
  });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') _flushDraftAutosave(); });
  if (typeof window !== 'undefined') window.addEventListener('pagehide', _flushDraftAutosave);
  // Discard/finish/clear paths must cancel a pending debounce so a stale timer
  // can never resurrect a cleared draft or write into a switched session.
  document.addEventListener('workout:draft-clear', _cancelDraftAutosave);
  document.addEventListener('workout:draft-flush', _flushDraftAutosave);
}

export function initWorkout(getStateFn, getSelectedDayFn, getDaysFn, saveStateFn, switchTabFn, scheduleSaveFn) {
  // The accessors live in js/workout/context.js so modules split out of this
  // file can read them without importing this file back. See that module for
  // why the cycle matters.
  setWorkoutContext(getStateFn, getSelectedDayFn, getDaysFn, saveStateFn, switchTabFn, scheduleSaveFn);
  // Modules split out of this file ask the context for a redraw rather than
  // importing renderWorkout back and recreating the cycle.
  setWorkoutRenderer(renderWorkout);
  // The library modal has to expand and reveal the lift it just added. That is
  // the accordion's own single-open rule, so it is registered here instead of
  // letting the picker add/remove `collapsed` classes itself.
  setExerciseFocuser(jumpToExercise);
  // Keep the hint in place while the row is under the athlete's finger; the
  // next render removes it. Persisting the dismissal is enough here.
  initSwipeRows({ onReveal: () => markSetRowsHintSeen({ dismissVisible: false }) });
  initRestRatingUI();
  _bindDraftAutosave();
  // Typing a new target must refresh the rest dock as it changes, not only on
  // blur. Presentation only; the row remains the owner of the value.
  const container = document.getElementById('cockpitExercisesContainer');
  if (container && !_restContextInputBound) {
    _restContextInputBound = true;
    container.addEventListener('input', (event) => {
      const target = /** @type {Element|null} */ (event.target);
      if (target?.matches?.('.input-weight-node, .input-set-value-node')) syncRestNextSetContext();
    });
  }
}

/**
 * Mark the first-use set-row gesture hint as learned/dismissed. Presentation
 * only: no training data is changed, and the tip never repeats after this.
 */
function markSetRowsHintSeen({ persist = true, dismissVisible = true } = {}) {
  const appState = _getState?.();
  const already = appState?.settings?.ui?.workout?.setRowHintDismissed === true;
  if (!already) {
    if (appState) {
      if (!appState.settings) appState.settings = {};
      if (!appState.settings.ui || typeof appState.settings.ui !== 'object') appState.settings.ui = {};
      if (!appState.settings.ui.workout || typeof appState.settings.ui.workout !== 'object') {
        appState.settings.ui.workout = {};
      }
      appState.settings.ui.workout.setRowHintDismissed = true;
      if (persist) {
        try { void _saveState?.(true); } catch (error) { console.warn('Set-row hint save failed:', error); }
      }
    }
  }
  if (!dismissVisible) return;
  for (const hint of Array.from(document.querySelectorAll?.('[data-set-rows-hint]') || [])) {
    const active = document.activeElement;
    const card = hint.closest?.('.cockpit-exercise');
    const hadFocus = !!active && hint.contains(active);
    hint.remove();
    if (hadFocus) {
      try { card?.querySelector('.set-num-lbl')?.focus?.(); } catch (_) {}
    }
  }
}

export function dismissWorkoutSwipeRow() {
  return closeSwipeRows();
}

export function activeWorkoutTimerKey() {
  const state = _getState?.();
  if (!state) return null;
  const week = activeWorkoutWeekKey(state);
  const day = activeWorkoutDay(state, _getSelectedDay?.());
  return workoutSessionKey(state, week, day);
}

/**
 * Verified unsafe-to-restart guard for the active workout. Pure read over the
 * existing session, draft, rest-timer and local-save owners; exposed for the
 * later guarded PWA update protocol (V15b).
 */
export function getActiveWorkoutGuard() {
  const state = _getState?.();
  if (!state) return buildWorkoutRestartGuard({ state: null });
  const selectedDay = activeWorkoutDay(state, _getSelectedDay?.());
  const sessionKey = activeWorkoutTimerKey();
  const timerKey = getWorkoutTimerSessionKey();
  return buildWorkoutRestartGuard({
    state,
    selectedDay,
    timerActive: !!timerKey && timerKey === sessionKey,
    restActive: isRestTimerActive(),
    pendingSave: hasPendingLocalSave(),
  });
}

/**
 * Flush the visible cockpit draft and report the resulting restart guard.
 * V15b must refuse activation unless this returns `{ ok: true, blocked: false }`
 * (or the athlete explicitly resolves the workout).
 */
export async function flushActiveWorkoutForRestart({ skipCommit = false } = {}) {
  const cockpit = typeof document !== 'undefined' ? document.getElementById('trainCockpit') : null;
  const cockpitVisible = !!cockpit && !cockpit.hidden;
  let saved = true;
  try {
    if (cockpitVisible && !skipCommit) {
      const result = commitWorkoutUIState();
      saved = result && typeof result.then === 'function' ? await result : result !== false;
    } else if (hasPendingLocalSave()) {
      saved = await _saveState(true);
    }
  } catch (error) {
    console.warn('Workout flush before restart failed:', error);
    saved = false;
  }
  return { ok: saved !== false, ...getActiveWorkoutGuard() };
}

/**
 * Durable status used by program activation. A running timer or any user edit
 * makes the workout unresolved; a program switch must explicitly save or
 * discard it before activation state can change.
 */
export function activeWorkoutSwitchStatus() {
  const state = _getState?.();
  if (!state) return { unresolved: false, hasDraft: false, timerActive: false, week: null, day: null };
  const week = activeWorkoutWeekKey(state);
  const day = activeWorkoutDay(state, _getSelectedDay?.());
  const timerActive = getWorkoutElapsedSeconds(workoutSessionKey(state, week, day)) > 0;
  const hasDraft = !!day && hasDayWorkoutDraft(state.weeks?.[week], day);
  return { unresolved: timerActive || hasDraft, hasDraft, timerActive, week, day };
}

function blankProgramDay(state, week, day) {
  const program = getProgramById(state.activeProgramId);
  const blueprint = program ? dayBlueprintForWeek(program, week, day) : null;
  const lifts = {};
  const liftOrder = [];
  if (!program || !blueprint) return { lifts, liftOrder };
  const modifier = getWeekModifier(program, week);
  for (const liftName of (blueprint.lifts || [])) {
    if (typeof liftName !== 'string' || !liftName.trim()) continue;
    lifts[liftName] = prescribeSetsForLift(week, day, liftName, blueprint.desc, modifier, { program, week, dayKey: day, state });
    liftOrder.push(liftName);
  }
  return { lifts, liftOrder };
}

/**
 * Resolve the active workout before a program switch. Saving commits the live
 * controls and records elapsed time; discarding restores the blank prescription
 * (or removes a one-off session). Both stop the session timers before returning.
 * @param {'save'|'discard'} action
 */
export async function resolveWorkoutBeforeProgramSwitch(action) {
  if (action !== 'save' && action !== 'discard') return false;
  const state = _getState?.();
  if (!state) return false;
  const status = activeWorkoutSwitchStatus();
  const week = status.week;
  const day = status.day;
  if (!week || !day) return false;

  const oneOff = activeOneOffSession(state);
  if (action === 'save') {
    commitWorkoutUIState();
    const timerKey = workoutSessionKey(state, week, day);
    const elapsed = getWorkoutElapsedSeconds(timerKey);
    const weekData = state.weeks?.[week];
    if (elapsed > 0 && weekData) {
      if (!weekData.gymStats) weekData.gymStats = {};
      if (!weekData.gymStats[day]) weekData.gymStats[day] = { time: '', avgHR: '', maxHR: '', cals: '' };
      if (!weekData.gymStats[day].time) {
        weekData.gymStats[day].time = `${Math.floor(elapsed / 60)}:${String(elapsed % 60).padStart(2, '0')}`;
      }
    }
    if (oneOff?.key === week) {
      clearActiveOneOffSession(state);
      if (!hasDayWorkoutDraft(state.weeks?.[week], day)) delete state.weeks[week];
    }
  } else if (oneOff?.key === week) {
    delete state.weeks[week];
    clearActiveOneOffSession(state);
  } else {
    const replacement = blankProgramDay(state, week, day);
    deleteDayWorkoutData(state.weeks?.[week], day, replacement);
    try {
      await deleteMapFromDB(week, day, { activationId: state.activeActivationId });
    } catch (_) { /* state deletion remains authoritative; route cleanup is best-effort */ }
  }

  stopAndResetWorkoutTimer(workoutSessionKey(state, week, day));
  dismissRestTimer();
  _saveState(true);
  return true;
}

// ==========================================
// PRIVATE HELPERS
// ==========================================
function _priorDateLabel(date) {
  const value = new Date(`${date}T12:00:00`);
  return Number.isNaN(value.getTime()) ? String(date || 'Date unavailable') : value.toLocaleDateString(undefined, {
    weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
  });
}

function _previousSessionPanel(appState, performance, exerciseName, weightUnit, options = {}) {
  if (!performance) return '';
  const sourceWeek = appState.weeks?.[performance.weekKey] || {};
  const sourceProgram = getProgramById(performance.programId);
  const title = sourceWeek.sessionTitle || sourceProgram?.days?.[performance.day]?.title || 'Previous workout';
  const sets = performance.workingSets || [];
  const volume = Math.round(fromCanonicalWeight(accountStrengthSets(sets).workingVolumeKg, weightUnit) || 0);
  const shapes = new Set(sets.map((set) => setModeOf(set)));
  const setModes = sets.map((set) => set?.calc?.loadMode || resolvedLoadMode(set, exerciseName, appState));
  const allWeighted = setModes.length > 0 && setModes.every((mode) => mode === 'weighted');
  const allAssisted = setModes.length > 0 && setModes.every((mode) => mode === 'assisted');
  const comparableLoad = (isE1rmExercise(exerciseName, sets[0]) || allWeighted) && performance.weight > 0;
  const assistValues = sets.map((set) => Number(set?.assistKg) || 0);
  const commonAssist = allAssisted && assistValues.every((value) => value > 0 && value === assistValues[0])
    ? assistValues[0] : 0;
  const top = comparableLoad
    ? `top ${displayWeight({ settings: { weightUnit } }, performance.weight)}${weightUnit} × ${performance.reps}`
    : commonAssist > 0
      ? `Assist ${displayWeight({ settings: { weightUnit } }, commonAssist)}${weightUnit} × ${performance.reps}`
      : shapes.size === 1 && shapes.has(SET_MODE.TIME)
        ? `best ${formatDuration(Math.max(0, ...sets.map((set) => Number(set?.sec) || 0)))}`
        : shapes.size === 1 && shapes.has(SET_MODE.DISTANCE)
          ? `best ${formatDistance(Math.max(0, ...sets.map((set) => Number(set?.dist) || 0)))}m`
          : `${sets.reduce((sum, set) => sum + (parseInt(set?.r, 10) || 0), 0)} total reps`;
  const rows = sets.map((set, index) => {
    // One effort reader, and the existing copy: an entered RIR reads as
    // "1.5 reps left", a legacy RPE-only set keeps "RPE 8.5", and an unrated
    // set stays blank instead of showing a fabricated number.
    const hasRir = set?.rir != null && set.rir !== '';
    const effortText = escapeHtml(hasRir
      ? formatEffort(set, { style: 'reps-left' })
      : formatEffort(set, { scale: 'rpe' }));
    const summary = escapeHtml(_historySetText(set, exerciseName, weightUnit));
    return `<div class="previous-session__set"><span>S${index + 1}</span><strong>${summary}</strong><small>${effortText}</small></div>`;
  }).join('');
  // When the focus block already states the previous performance (the
  // previous-only case), the disclosure becomes set-by-set history and does not
  // repeat the same numbers or the same copy action.
  const previousOnly = options.focusKind === 'previous';
  const summary = previousOnly
    ? `<small>Last performed · ${escapeHtml(_priorDateLabel(performance.date))}</small><strong>Set-by-set history</strong>`
    : `<small>Last performed · ${escapeHtml(_priorDateLabel(performance.date))}</small><strong>${escapeHtml(top)} · ${sets.length} ${sets.length === 1 ? 'set' : 'sets'}</strong>`;
  const copyAction = previousOnly
    ? ''
    : '<button type="button" data-action="use-previous-values">Use previous values</button>';
  const whyTarget = options.whyTarget && options.whyTarget.reason
    ? `<div class="previous-session__why"><strong>Why this target?</strong><span>${escapeHtml(options.whyTarget.reason)}${
      options.whyTarget.source
        ? ` Source: ${escapeHtml(_priorDateLabel(options.whyTarget.date || performance.date))} · ${escapeHtml(options.whyTarget.source)}.`
        : ''
    }</span></div>`
    : '';
  return `<details class="previous-session">
    <summary><span>${summary}</span><b>Details</b></summary>
    <div class="previous-session__context">${escapeHtml(title)}${volume > 0 ? ` · ${volume.toLocaleString()} ${escapeHtml(weightUnit)} volume` : ''}</div>
    ${whyTarget}
    <div class="previous-session__sets">${rows}</div>
    <div class="previous-session__actions${previousOnly ? ' previous-session__actions--single' : ''}">${copyAction}<button type="button" data-action="open-activity-detail" data-activity-id="${escapeHtml(performance.activityId)}">View workout</button></div>
  </details>`;
}

/**
 * Refresh the per-side plate line on every set row of one barbell card. Plate
 * math describes a standard barbell carrying a weighted load, and it reads the
 * ACTIVE equipment profile so a plate the athlete does not own is never shown.
 * `focusedRow` is passed explicitly: the input audit drives events without a
 * real browser focus, and the typed total must still answer there.
 *
 * @param {any} card
 * @param {any} [focusedRow]
 * @returns {number} rows whose line is now visible
 */
function refreshCockpitPlateLines(card, focusedRow = null) {
  const state = _getState?.();
  if (!card || !state) return 0;
  const liftName = card.getAttribute?.('data-lift-display')
    || card.getAttribute?.('data-liftname') || '';
  if (resolveExercise(liftName)?.equipment?.includes('barbell') !== true) return 0;
  const unit = state.settings?.weightUnit === 'lbs' ? 'lbs' : 'kg';
  return refreshCardSetPlateLines(card, {
    unit,
    setup: getActivePlateSetup(state, unit),
    settingOn: state.settings?.showPlateHints === true,
    focusedRow,
  });
}

function _buildExerciseCardEl(liftName, loggedLiftsData, weekData, wk, selectedDay, appState, homeBlueprint, isCollapsed, groupId, ssColor, ssMemberCount = 0, ssOrdinal = null, overallPosition = null, recoverySignal = null) {
  const setsArr = loggedLiftsData[liftName];
  if (!Array.isArray(setsArr)) return null;

  const isCompleted = setsArr.length > 0 && setsArr.every(isCompletedSet);
  const exCard = document.createElement('div');
  exCard.className = `cockpit-exercise${isCollapsed ? ' collapsed' : ''}${isCompleted ? ' completed' : ''}`;
  // Any completed set (including a warm-up) owns performed identity, so the
  // substitution affordance must become "Add alternative" even when no working
  // set is logged. This is deliberately separate from `has-logged-work`, which
  // also governs the warm-up/drop shortcuts.
  exCard.classList.toggle('has-completed-set', (setsArr || []).some(isCompletedSet));
  exCard.setAttribute('data-liftname', liftName);
  exCard.setAttribute('draggable', 'true');

  let displayLiftName;
  if (!isNaN(liftName) && homeBlueprint.lifts?.[parseInt(liftName, 10)]) {
    displayLiftName = homeBlueprint.lifts[parseInt(liftName, 10)];
  } else if (isInternalLiftId(liftName)) {
    // Defense-in-depth: the v2 migration repairs stored data, but an un-migrated
    // key could still arrive from an older device's saved blob. Never surface a
    // raw internal id as an exercise name — show an honest fallback instead.
    // (The primary fix is the migration; this is not a cosmetic row filter — the
    // row still renders, just with a truthful label.)
    displayLiftName = UNKNOWN_LIFT_NAME;
  } else {
    displayLiftName = liftName;
  }
  // The resolved display name is what equipment/alias lookups need. Keep the
  // raw key on `data-liftname` (the handlers' contract) and add the resolved
  // name separately so an aliased or legacy internal key still gets plate math.
  exCard.setAttribute('data-lift-display', displayLiftName);
  const exerciseSetup = resolveExerciseSetupContext(appState, displayLiftName);
  const exerciseSetupId = exerciseSetup.id;

  let blueprintLabel = 'Target: Working Sets';
  let diagnostic = { isStalled: false, suggestedWeight: '', progression: null };
  // Per-working-set role tags (J&T tier model). Render-only, derived from the
  // structured prescription's setPlan; null for every non-J&T program so the
  // generic logger is byte-for-byte unchanged.
  let jtRoleTags = null;
  // Keep the resolved prescription available while rendering the set rows.
  // The fallback is deliberately blank rather than inventing a numeric target
  // if an old/custom program cannot be resolved.
  let target = { sets: setsArr.length, reps: '' };
  const activeProgram = getProgramById(appState.activeProgramId) || null;
  try {
    if (homeBlueprint.oneOff) {
      const copied = homeBlueprint.copyTargets?.[displayLiftName] || homeBlueprint.copyTargets?.[liftName];
      if (copied) {
        target = { sets: setsArr.length, reps: copied.reps || '' };
        blueprintLabel = copied.reps ? `Copied target: ${target.sets} × ${copied.reps}` : 'Copied workout';
      } else {
        const reps = setsArr.find((set) => String(set?.r || '').trim())?.r || '';
        target = { sets: setsArr.length, reps };
        blueprintLabel = reps ? `Copied target: ${target.sets} × ${reps}` : 'Your workout';
      }
    } else {
      // Resolve the prescribed target first so the auto-progression engine can
      // judge whether last session actually hit the rep goal.
      const weekModifier = getWeekModifier(activeProgram, wk);
      const jtCtx = { program: activeProgram, week: wk, dayKey: selectedDay };
      target = liftTarget(homeBlueprint.desc, displayLiftName, weekModifier, jtCtx);
      diagnostic = computeDiagnosticForLift(wk, selectedDay, liftName, repGoalFromTarget(target.reps) || 0, {
        program: activeProgram,
        target,
        setupId: exerciseSetupId,
        recoverySignal,
        date: weekData?.dates?.[selectedDay] || dateKey(),
      });
      // Label shows the SAME target we materialise (inline spec or week modifier),
      // so "Target: 4 × 5" always matches the number of set rows populated —
      // including after the athlete removes a set, which is why the count comes
      // from the session's own plan rather than straight off the prescription.
      // For the tiered J&T model, use its rich per-exercise label (10RM + 3×6 @
      // 70%, 15RM + 2 MRS, 3 × 6–10, …) instead of collapsing every tier to
      // sets×reps.
      const jtTarget = jtLiftTarget(activeProgram, wk, selectedDay, displayLiftName);
      const labelSets = plannedSetsForLift(weekData, selectedDay, liftName, target.sets);
      const targetValueLabel = target.mode === SET_MODE.TIME && Number(target.sec) > 0
        ? formatDuration(target.sec)
        : target.mode === SET_MODE.DISTANCE && Number(target.dist) > 0
          ? `${formatDistance(target.dist)}m`
          : target.reps;
      blueprintLabel = jtTarget ? `Target: ${jtTarget.label}` : `Target: ${labelSets} × ${targetValueLabel}`;
      if (jtTarget?.prescription?.setPlan?.length) jtRoleTags = jtSetRoleTags(jtTarget.prescription.setPlan);
    }
  } catch(e) { console.warn(e); }

  // #5 single-focus accordion — a finished exercise reads as a one-line achieved
  // summary ("✓ 3 × 5 @ 100kg") instead of its target, so a collapsed card is
  // informative at a glance and the cockpit stays focused on the current lift.
  // Keep the pure target too, so un-checking a set restores the prescription.
  const targetLabel = blueprintLabel;
  if (isCompleted) {
    const wu = appState.settings?.weightUnit || 'kg';
    blueprintLabel = _achievedSummaryFromSets(setsArr, wu, displayLiftName, appState) || blueprintLabel;
  }

  // Weights are stored in the user's configured unit — label them with it, not a
  // hardcoded "kg" (which mislabelled every number for lbs users).
  const wUnit = appState.settings?.weightUnit === 'lbs' ? 'lbs' : 'kg';
  // Unified 0.41 recommendation owner (M1/M3/M6). Authored J&T/Shed models keep
  // their specialised legacy path; every ordinary/canonical plan uses the one
  // deterministic evaluator for card suggestion and the explanation sheet.
  let unifiedRecommendation = null;
  // Canonical v2 plans use the unified recommendation owner. Legacy straight-
  // set plans and specialised authored programmes keep their compatibility
  // diagnostic path until deliberately converted by an explicit target edit.
  const unifiedEligible = !homeBlueprint.oneOff && hasCanonicalPlan(activeProgram);
  if (unifiedEligible) {
    try {
      const activeSession = findSessionForDay(weekData, selectedDay);
      const rec = recommendationForLift(appState, activeProgram, {
        weekKey: wk,
        dayKey: selectedDay,
        liftName,
        sessionOccurrenceId: activeSession?.sessionOccurrenceId || undefined,
        sessionDate: weekData?.dates?.[selectedDay] || dateKey(),
        unit: wUnit,
        recoverySignal,
      });
      if (rec.ok && rec.recommendation) {
        unifiedRecommendation = rec;
        diagnostic = legacyDiagnosticFromRecommendation(rec.recommendation, { unit: wUnit });
        diagnostic.recommendation = rec.recommendation;
        diagnostic.reasonInFocus = false;
      }
    } catch (error) { console.warn('Unified recommendation failed; using compatibility path:', error); }
  }
  const loggerHistory = exerciseLoggerHistory(appState, displayLiftName, {
    weekKey: wk,
    day: selectedDay,
    beforeDate: weekData?.dates?.[selectedDay] || dateKey(),
    scope: appState.settings?.previousValuesScope === 'program' ? 'program' : 'all',
    setupId: exerciseSetupId,
    equipmentProfileId: sessionEquipmentProfileId(appState, wk, selectedDay),
  });
  const priorPerformance = loggerHistory.latest;
  // Optional return-after-break adjustment (never automatic): reduces the
  // suggested working load only for the chosen next session; progression,
  // plan templates and completed history stay unchanged.
  const returnReductionPct = returnWeightReductionPct(appState, wk, selectedDay);
  const returnAdjustedProgression = diagnostic.progression && returnReductionPct > 0
    && Number(diagnostic.progression.weight) > 0
    ? (() => {
      const reduced = applyReturnWeightReduction(appState, wk, selectedDay, Number(diagnostic.progression.weight));
      return {
        ...diagnostic.progression,
        weight: reduced,
        summary: diagnostic.progression.summary ? `${diagnostic.progression.summary} · return −${returnReductionPct}%` : '',
        rationale: `${String(diagnostic.progression.rationale || '').trim()} ${returnPlanLabel(appState)}.`.trim(),
      };
    })()
    : diagnostic.progression;
  // UX1: one focus block answers the load question from the models that
  // already own each answer — the engine's progression, the current plan's
  // starting load and the real previous session. It never derives a second
  // load. Historical detail stays in the single disclosure below.
  const focus = !isCompleted ? buildExerciseFocus({
    progression: returnAdjustedProgression,
    previous: priorPerformance ? {
      weight: priorPerformance.weight,
      reps: priorPerformance.reps,
      sets: priorPerformance.workingSets?.length || 0,
    } : null,
    target,
    note: diagnostic.focusNote,
    unit: wUnit,
  }) : null;
  const hasTechnique = (resolveExercise(displayLiftName)?.instructions?.length || 0) > 0;
  const cardProgressCounts = setProgressCounts(setsArr || []);
  const progress = {
    done: cardProgressCounts.workingDone,
    total: cardProgressCounts.workingTotal,
    warmupsDone: cardProgressCounts.warmupsDone,
    warmupTotal: cardProgressCounts.warmupTotal,
  };

  const cardAccountForMeta = accountStrengthSets(setsArr || []);
  const formatCardVolume = (loadKg) => {
    if (!(loadKg > 0)) return '';
    const shown = fromCanonicalWeight(loadKg, wUnit);
    const rounded = Math.round((Number(shown) || 0) * 10) / 10;
    return `${rounded.toLocaleString('en-AU', { maximumFractionDigits: 1 })} ${wUnit}`;
  };
  const cardVolumeTotalKg = cardAccountForMeta.workingVolumeKg + cardAccountForMeta.partialVolumeKg;
  const cardVolumeSummary = cardVolumeTotalKg > 0 ? `${formatCardVolume(cardVolumeTotalKg)} volume` : '';
  const setupHasNoComparableHistory = !!exerciseSetup.setup && !priorPerformance;
  let historicalLineText = setupHasNoComparableHistory
    ? ''
    : 'First time logging this — today sets your baseline';
  let historyPanelHTML = '';
  if (priorPerformance) {
    const doneSets = priorPerformance.workingSets;
    historicalLineText = 'Last session: [ ' + doneSets.map((set) => {
      return escapeHtml(_historySetText(set, displayLiftName, wUnit));
    }).join(', ') + ' ]';
    historyPanelHTML = _previousSessionPanel(appState, priorPerformance, displayLiftName, wUnit, {
      focusKind: focus?.kind || null,
      whyTarget: diagnostic.progression?.reason ? {
        reason: diagnostic.progression.reason,
        date: diagnostic.progression.evidence?.date || priorPerformance.date,
        source: formatProgressionSource({
          progression: diagnostic.progression,
          performance: priorPerformance,
          unit: wUnit,
        }),
      } : null,
    });
  } else if (!setupHasNoComparableHistory && loggerHistory.globalBestEstimated1RM > 0) {
    historicalLineText = `Previous best: ${Math.round(Number(displayWeight(appState, loggerHistory.globalBestEstimated1RM)) || 0)}${wUnit} (estimated 1RM)`;
  }

  const safeLiftName = escapeHtml(liftName);
  const displaySafeName = escapeHtml(displayLiftName);

  // Only an activation-scoped progression suggestion may become an editable
  // ghost target. Global exercise history remains read-only in the Last
  // performed panel until the athlete deliberately chooses Use previous values.
  // The ghost is STORED data (the row template converts it once). The engine's
  // suggestion leaves as a display value, so it is converted back here; the
  // prescription is already canonical.
  const progressionSuggestion = diagnostic.progression || null;
  const progressionWeight = Number(progressionSuggestion?.weight);
  const progressionReps = Number(progressionSuggestion?.reps);
  const suggestedGhost = (progressionSuggestion && Number.isFinite(progressionWeight) && progressionWeight > 0)
    ? { w: toCanonicalWeight(progressionSuggestion.weight, wUnit), r: progressionSuggestion.reps }
    : (progressionSuggestion?.action === 'rep-up'
      && (progressionSuggestion.mode == null || progressionSuggestion.mode === 'reps')
      && Number.isFinite(progressionReps) && progressionReps > 0
      ? { w: null, r: String(progressionReps) }
      : (target.weight > 0 ? { w: target.weight, r: target.reps } : null));
  // The day's top-set (T1 rep-max) actual weight drives the Block-2 (weeks 7–11)
  // back-off suggestion. Read it from the STORED rep-max row so it survives edits
  // and reload; recomputed here at render, and live on input (see recalcJtBackoff).
  const topSetRow = Array.isArray(setsArr) ? setsArr.find((s) => s && s.role === 'repmax') : null;
  const topSetWeight = topSetRow ? Number(displayWeight(appState, topSetRow.w)) : NaN;

  const effortMode = normalizeEffortMode(appState.settings?.effortTrackingMode);
  const rateWarmupEffort = appState.settings?.rateWarmupEffort === true;
  const cardModelSet = setsArr.find((set) => set && set.loadModel && typeof set.loadModel === 'object') || null;
  const cardModel = loadModelForSet(displayLiftName, appState, cardModelSet);
  const prefLoadForCard = cardModelSet
    ? defaultLoadModeForModel(cardModel)
    : preferredLoadMode(appState, displayLiftName);
  const blankPrefLoad = prefLoadForCard === 'banded'
    ? (bandRoleForModel(cardModel) === 'assist' ? 'assisted' : 'banded')
    : prefLoadForCard;
  const cardLoadClass = cardModel.loadClass;
  const rowModesForColumn = setsArr.map((sData) => {
    const blank = !sData.c && !String(sData.w ?? '').trim() && !sData.bw && !sData.band
      && !sData.loadMode && !sData.basis && !sData.sec && !sData.dist;
    const mode = sData?.calc?.loadMode || (blank ? blankPrefLoad : resolvedLoadMode(sData, displayLiftName, appState));
    return { mode, loadClass: sData?.calc?.loadClass || cardLoadClass };
  });
  const hasWeightedColumn = rowModesForColumn.some(({ mode }) => mode === 'weighted');
  const hasBandedColumn = rowModesForColumn.some(({ mode }) => mode === 'banded');
  const hasWeightColumn = rowModesForColumn.some(({ mode, loadClass }) => loadModeShowsWeight(mode, loadClass));
  const hasAssistColumn = rowModesForColumn.some(({ mode }) => mode === 'assisted');
  const showWeightColumn = hasWeightColumn || hasAssistColumn;
  const loadColumnLabel = hasAssistColumn
    ? (hasWeightedColumn || hasBandedColumn ? 'Load' : 'Assist')
    : hasBandedColumn && !hasWeightedColumn ? 'Band' : 'Weight';
  const rowLabels = setRowNumberLabels(setsArr);
  let priorWorkingIndex = 0;
  let jtWorkingIndex = 0;
  let mrsOrdinal = 0;
  const setsMarkup = setsArr.map((sData, sIdx) => {
    const isWarmup = isWarmupSet(sData);
    const previousSet = isWarmup ? null : priorPerformance?.workingSets?.[priorWorkingIndex++];
    // Prefer the role STORED on the set (stable across warm-up insertion / set
    // removal — the role travels with the row). Fall back to the positional
    // setPlan mapping only for pre-role sessions, skipping warm-ups. Appended
    // extra working rows carry no role and stay untagged.
    let roleTag = null;
    if (!isWarmup) {
      if (sData && sData.class && sData.class !== 'working' && sData.class !== 'warmup') {
        const canonicalRoleLabels = {
          top: 'Top set', backoff: 'Back-off', drop: 'Drop chain', restPause: 'Rest-pause',
          myoRep: 'Myo-reps', cluster: 'Cluster', amrap: 'AMRAP', failure: 'Failure',
        };
        roleTag = { role: sData.class, label: canonicalRoleLabels[sData.class] || sData.class };
      }
      if (sData && sData.role) {
        if (sData.role === 'mrs') mrsOrdinal += 1;
        roleTag = jtStoredRoleTag(sData, mrsOrdinal);
      } else if (jtRoleTags) {
        roleTag = jtRoleTags[jtWorkingIndex] || null;
      }
      jtWorkingIndex += 1;
      // Block-2 back-off: suggest 85%/90% of the entered top-set load on rows the
      // athlete hasn't already filled. A row with a typed weight is a deliberate
      // override and is never auto-filled. No top set yet → no suggestion (never 0).
      if (roleTag && (roleTag.role === 'backoff' || roleTag.role === 'plus') && roleTag.boSrc === 'dayRepMax') {
        const alreadyEntered = String(sData?.w ?? '').trim() !== '';
        const suggest = jtBackoffFromTopSet(topSetWeight, roleTag.boPct);
        roleTag = { ...roleTag, unit: wUnit, backoffSuggest: (!alreadyEntered && suggest != null) ? suggest : null,
          backoffHint: suggest != null ? `${roleTag.boPct}% of ${topSetWeight}${wUnit} top set · ${suggest}${wUnit}` : '' };
      }
    }
    // The ghost follows the athlete's own previous set; the prescription stays
    // the adherence baseline (`prescribed` below) so nothing is re-measured.
    // The exercise-wide suggestion may only shape a row whose role, set type,
    // mode and load basis actually match — a warm-up, AMRAP, drop, hold or
    // role-specific row keeps its own target.
    const rowSuggestionPolicy = suggestionRowPolicy({
      type: sData.type || '',
      role: roleTag?.role || sData.role || '',
      mode: setModeOf(sData),
      loadMode: resolvedLoadMode(sData, displayLiftName, appState),
      failure: sData.failure === true,
      completed: sData.c === true,
    });
    const ghostFallback = suggestedGhost
      && ((rowSuggestionPolicy.weight && suggestedGhost.w != null)
        || (rowSuggestionPolicy.reps && (suggestedGhost.w == null || rowSuggestionPolicy.weight)))
      ? suggestedGhost
      : null;
    const ghostSet = ghostForRow(setsArr, sIdx, ghostFallback);
    // Per-exercise defaults shape a BLANK row only. They are applied to a
    // display copy so opening a workout never writes settings into the program
    // scaffold; completion stamps what the athlete actually used.
    const isBlankRow = !sData.c && !String(sData.w ?? '').trim() && !sData.bw && !sData.band
      && !sData.loadMode && !sData.basis && !sData.sec && !sData.dist;
    let displaySet = sData;
    if (isBlankRow) {
      displaySet = { ...sData };
      const prefLoad = prefLoadForCard;
      if (prefLoad === 'banded') {
        const bands = effectiveBandWeights(appState);
        displaySet = applyBandLoad(displaySet, 'M', {
          exercise: displayLiftName,
          bodyweight: _currentBodyweight(appState),
          bandWeights: bands,
          state: appState,
        });
        if (resolvedLoadMode(displaySet, displayLiftName, appState) === 'assisted') {
          const band = displaySet.band || 'M';
          const weight = bands[band];
          displaySet.loadMode = 'assisted';
          displaySet.w = '';
          if (weight > 0) displaySet.assistKg = String(weight);
        }
      } else if (prefLoad === 'assisted') {
        // Generic assistance (machine or unspecified): no implicit band tier.
        displaySet = { ...displaySet, loadMode: 'assisted', w: '' };
        delete displaySet.bw;
        delete displaySet.band;
      } else {
        displaySet = applyLoadMode(displaySet, prefLoad, {
          bodyweight: _currentBodyweight(appState),
          bandWeights: effectiveBandWeights(appState),
        });
        if (resolvedLoadMode(displaySet, displayLiftName, appState) === 'bodyweight') displaySet.w = '';
      }
      displaySet.basis = preferredLoadBasis(appState, displayLiftName);
    }
    return buildSetRow(
      displaySet, sIdx, safeLiftName, ghostSet, wUnit, displayLiftName,
      _currentBodyweight(appState), target.reps, repGoalFromTarget(target.reps), previousSet, roleTag,
      effectiveSetMode(displaySet, displayLiftName, appState),
      suggestedGhost,
      { keepWeightCell: showWeightColumn, state: appState, mode: effortMode, rateWarmupEffort, rowLabels },
    );
  }).join('');

  // The per-side build is answered AT the weight field by the row's own line.
  // The focus block deliberately does not repeat it: one owner, one line.
  try {
    // The column header names what the value field actually holds. A card whose
    // sets are all holds or all carries says Time / Distance; a mixed card keeps
    // the honest "Value" rather than labelling a plank in reps.
    const rowModes = new Set(
      (Array.isArray(setsArr) ? setsArr : [])
        .filter((set) => set && !isWarmupSet(set))
        .map((set) => effectiveSetMode(set, displayLiftName, appState)),
    );
    const weightColumnLabel = rowModes.size === 1
      ? ({ time: 'Time', distance: 'Distance' }[/** @type {string} */ ([...rowModes][0])] || 'Reps')
      : 'Value';
    let targetWhy = explainTarget(diagnostic, { week: wk, sets: target.sets, reps: target.reps, hasVisibleHistory: !!historyPanelHTML });
    if (setupHasNoComparableHistory && /^First time logging this/.test(targetWhy)) {
      targetWhy = 'First time with this setup — today sets your baseline.';
    }
    const overallTotal = Math.max(0, Number(overallPosition?.total) || 0);
    const overallIndex = Math.max(0, Number(overallPosition?.index) || 0);
    let positionLabel = overallIndex > 0 && overallTotal > 0
      ? `Exercise ${overallIndex} of ${overallTotal}`
      : '';
    if (ssOrdinal?.total > 1) {
      const circuit = `Superset ${ssOrdinal.index} of ${ssOrdinal.total}`;
      positionLabel = positionLabel ? `${positionLabel} · ${circuit}` : circuit;
    }
    const showSetRowsHint = !isCollapsed && setsArr.length > 0
      && appState.settings?.ui?.workout?.setRowHintDismissed !== true;
    exCard.innerHTML = buildExerciseCard({ displaySafeName, safeLiftName, isCompleted, diagnostic, blueprintLabel, targetLabel, targetWhy, historicalLineText, historyPanelHTML, setsMarkup, groupId, ssColor, ssMemberCount, ssOrdinal, positionLabel, weightUnit: wUnit, weightColumnLabel, loadColumnLabel, focus, hasTechnique, progress, showSetRowsHint, showWeightColumn, effortMode, setupLabel: exerciseSetup.setup ? `Setup · ${exerciseSetup.setup.name}` : '', conventionSummary: conventionCardSummary(displayLiftName, cardModel, wUnit), volumeSummary: cardVolumeSummary });
    if (unifiedRecommendation?.recommendation) {
      try {
        const whyBtn = document.createElement('button');
        whyBtn.type = 'button';
        whyBtn.className = 'cockpit-why-btn';
        whyBtn.dataset.action = 'open-target-why';
        whyBtn.dataset.liftname = liftName;
        whyBtn.setAttribute('aria-haspopup', 'dialog');
        whyBtn.textContent = 'Why this target';
        const rowsEl = exCard.querySelector('.set-rows');
        const focusEl = exCard.querySelector('.cockpit-focus');
        if (focusEl) focusEl.insertAdjacentElement('afterend', whyBtn);
        else if (rowsEl) rowsEl.parentNode?.insertBefore(whyBtn, rowsEl);
        else exCard.querySelector('.cockpit-body')?.appendChild(whyBtn);
      } catch (_) { /* presentation only */ }
    }
    // Free-text note and the private reference link both sit directly under the
    // history line. The note is DOM text (never HTML); the link is a real anchor
    // built through DOM APIs — neither value ever touches innerHTML.
    const insertInBody = (el) => {
      const anchor = exCard.querySelector('.local-timer-placeholder')
        || exCard.querySelector('.cockpit-focus')
        || exCard.querySelector('.cockpit-body');
      anchor?.insertAdjacentElement('afterend', el);
    };
    const exerciseNote = getExerciseNote(appState, displayLiftName);
    let noteEl = null;
    if (exerciseNote) {
      noteEl = document.createElement('div');
      noteEl.className = 'cockpit-ex-note';
      noteEl.textContent = exerciseNote;
      insertInBody(noteEl);
    }
    const exerciseLink = getExerciseLink(appState, displayLiftName);
    if (exerciseLink) {
      const linkEl = createReferenceLink(document, exerciseLink, displayLiftName);
      if (linkEl) {
        if (noteEl) noteEl.insertAdjacentElement('afterend', linkEl);
        else insertInBody(linkEl);
      }
    }
    // P4: the per-side build is answered AT the weight field. Typing a total
    // shows it even when the persistent "Plate hints" setting is off; that
    // setting keeps the same line on every set (ghost targets included). One
    // node, so the two modes can never print the answer twice.
    refreshCockpitPlateLines(exCard);
    // Any completed WORKING set means the athlete is past warming up. Kept in
    // sync on tick by refreshContextualRowActions(), since ticking updates the
    // DOM without re-rendering this card.
    exCard.classList.toggle('has-logged-work', (setsArr || []).some((s) => isCompletedSet(s) && !isWarmupSet(s)));
  } catch(e) {
    exCard.innerHTML = `<div class="card-dark p-3 text-inverse">${displaySafeName} (Render Error)</div>`;
  }
  return exCard;
}

// ==========================================
// RENDER
// ==========================================
// ---- Session outline (Phase 2A) --------------------------------------------
// A compact index above the accordion: every exercise, its set progress, and
// one line answering "how much is left?". Tapping an entry expands that
// exercise, so the outline is navigation as well as orientation.
function renderSessionOutline(loggedLiftsData, orderedNames, activeLift) {
  const el = document.getElementById('cockpitSessionOutline');
  if (!el) return;

  const outline = buildSessionOutline(loggedLiftsData, orderedNames, { activeLift });
  if (outline.empty) { el.hidden = true; el.innerHTML = ''; return; }
  el.hidden = false;

  const dots = (entry) => Array.from({ length: entry.total }, (_, i) =>
    `<i class="session-outline__dot${i < entry.done ? ' is-done' : ''}"></i>`).join('');

  el.innerHTML = `
    <div class="session-outline__head">
      <span class="session-outline__title">Session</span>
      <span class="session-outline__summary">${escapeHtml(outlineSummaryLine(outline))}</span>
    </div>
    <ol class="session-outline__list">
      ${outline.entries.map((entry) => `<li>
        <button type="button" class="session-outline__row is-${escapeHtml(entry.status)}"
          data-action="jump-to-exercise" data-liftname="${escapeHtml(entry.name)}"
          aria-label="${escapeHtml(entry.name)}: ${entry.done} of ${entry.total} set${entry.total === 1 ? '' : 's'} done">
          <span class="session-outline__mark" aria-hidden="true">${entry.status === 'done' ? '✓' : ''}</span>
          <span class="session-outline__name">${escapeHtml(entry.name)}</span>
          <span class="session-outline__dots" aria-hidden="true">${dots(entry)}</span>
          <span class="session-outline__count">${entry.done}/${entry.total}</span>
        </button>
      </li>`).join('')}
    </ol>`;
}

// ---- Active-session exercise rail -----------------------------------------
// A compact, numbered index shown only while a session is under way. The full
// vertical outline is hidden then; this keeps the active card at the top while
// retaining one-tap access to every other exercise.
function renderCockpitExerciseRail(loggedLiftsData, orderedNames, activeLift) {
  const el = document.getElementById('cockpitExerciseRail');
  if (!el) return;
  const existing = Array.from(el.querySelectorAll('.cockpit-exercise-rail__item'));
  const sameOrder = existing.length === orderedNames.length
    && existing.every((item, index) => item.getAttribute('data-liftname') === orderedNames[index]);
  if (sameOrder) {
    // Keep the buttons in place across in-place refreshes (typing blur, ticks):
    // replacing a focused/hovered rail button mid-click swallowed the click.
    existing.forEach((item, index) => {
      const name = orderedNames[index];
      const counts = setProgressCounts(loggedLiftsData?.[name] || []);
      const done = counts.workingDone;
      const total = counts.workingTotal;
      const isDone = total > 0 && done === total;
      const isActive = name === activeLift;
      const warm = counts.warmupsDone > 0 ? `, ${warmupProgressLabel(counts.warmupsDone)}` : '';
      item.classList.toggle('is-active', isActive);
      item.classList.toggle('is-done', isDone);
      item.setAttribute('aria-current', isActive ? 'step' : 'false');
      item.setAttribute('aria-label', `${name}: ${done} of ${total} working sets done${warm}`);
      const num = item.querySelector('.cockpit-exercise-rail__num');
      if (num && num.textContent !== String(index + 1)) num.textContent = String(index + 1);
      const label = item.querySelector('.cockpit-exercise-rail__name');
      const short = shortExerciseName(name);
      if (label && label.textContent !== short) label.textContent = short;
      const count = item.querySelector('.cockpit-exercise-rail__count');
      const countText = `${done}/${total}`;
      if (count && count.textContent !== countText) count.textContent = countText;
    });
    return;
  }
  el.innerHTML = orderedNames.map((name, index) => {
    const counts = setProgressCounts(loggedLiftsData?.[name] || []);
    const done = counts.workingDone;
    const total = counts.workingTotal;
    const isDone = total > 0 && done === total;
    const isActive = name === activeLift;
    const warm = counts.warmupsDone > 0 ? `, ${warmupProgressLabel(counts.warmupsDone)}` : '';
    return `<button type="button" class="cockpit-exercise-rail__item${isActive ? ' is-active' : ''}${isDone ? ' is-done' : ''}" data-action="jump-to-exercise" data-liftname="${escapeHtml(name)}" aria-label="${escapeHtml(name)}: ${done} of ${total} working sets done${escapeHtml(warm)}" aria-current="${isActive ? 'step' : 'false'}">
      <span class="cockpit-exercise-rail__num">${index + 1}</span>
      <span class="cockpit-exercise-rail__name">${escapeHtml(shortExerciseName(name))}</span>
      <span class="cockpit-exercise-rail__count">${done}/${total}</span>
    </button>`;
  }).join('');
}

/** Recompute the compact active-session stats and rail from stored state. */
let _lastWorkoutPauseToggleAt = -Infinity;
let _pauseReturnFocus = null;
let _pauseScrollY = null;

function _activeSessionKey(appState = _getState?.()) {
  if (!appState) return '';
  const wk = activeWorkoutWeekKey(appState);
  const day = activeWorkoutDayForWeek(appState, wk, _getSelectedDay());
  return workoutSessionKey(appState, wk, day) || '';
}

function _workoutPausedNow(appState = _getState?.()) {
  const key = _activeSessionKey(appState);
  return !!key && isWorkoutPaused(key);
}

function _pauseClock(seconds) {
  const diff = Math.max(0, Math.floor(Number(seconds) || 0));
  const h = Math.floor(diff / 3600).toString().padStart(2, '0');
  const m = Math.floor((diff % 3600) / 60).toString().padStart(2, '0');
  const s = (diff % 60).toString().padStart(2, '0');
  return h === '00' ? `${m}:${s}` : `${h}:${m}:${s}`;
}

/**
 * Paint the paused state without re-rendering the set list: completed sets,
 * partial inputs, RIR values, expanded exercise and scroll/position all stay
 * exactly where they were. Logging controls become inert; header Finish and the
 * paused panel's Resume/Review paths stay available.
 */
function applyWorkoutPausedUi() {
  if (typeof document === 'undefined') return;
  const appState = _getState?.();
  const view = document.getElementById('view-workout');
  if (!view) return;
  const sessionActive = view.classList.contains('cockpit-session-active');
  const paused = !!appState && sessionActive && _workoutPausedNow(appState);
  view.classList.toggle('workout-paused', paused);
  const panel = document.getElementById('workoutPausedPanel');
  if (panel) panel.hidden = !paused;
  const container = document.getElementById('cockpitExercisesContainer');
  if (container) {
    container.inert = paused;
    if (paused) container.setAttribute('aria-disabled', 'true');
    else container.removeAttribute('aria-disabled');
  }
  const restBar = document.getElementById('cockpitTimerBar');
  if (restBar) restBar.inert = paused;
  const pauseBtn = document.getElementById('workoutPauseBtn');
  if (pauseBtn) {
    pauseBtn.innerHTML = icon(paused ? 'play' : 'pause', { size: 18 });
    pauseBtn.setAttribute('aria-label', paused ? 'Resume workout' : 'Pause workout');
    pauseBtn.setAttribute('title', paused ? 'Resume workout' : 'Pause workout');
    pauseBtn.setAttribute('aria-pressed', paused ? 'true' : 'false');
    pauseBtn.classList.toggle('is-paused', paused);
  }
  if (!paused) return;
  const wk = activeWorkoutWeekKey(appState);
  const day = activeWorkoutDayForWeek(appState, wk, _getSelectedDay());
  const titleEl = document.getElementById('workoutPausedTitle');
  if (titleEl) titleEl.textContent = activeWorkoutDisplayTitle(appState, wk, day);
  const logged = appState.weeks?.[wk]?.lifts?.[day] || {};
  const counts = aggregateSetProgress(logged);
  const progressEl = document.getElementById('workoutPausedProgress');
  if (progressEl) {
    progressEl.textContent = counts.workingTotal > 0
      ? `${counts.workingDone}/${counts.workingTotal} ${counts.workingTotal === 1 ? 'set' : 'sets'}`
      : 'No sets logged yet';
  }
  const statusEl = document.getElementById('workoutPausedStatus');
  if (statusEl) {
    const exDone = Object.values(logged).filter((sets) => Array.isArray(sets) && sets.length > 0 && sets.every((set) => set?.c === true)).length;
    statusEl.textContent = counts.workingTotal > 0
      ? `${counts.workingDone} of ${counts.workingTotal} working sets complete${exDone ? ` · ${exDone} exercise${exDone === 1 ? '' : 's'} done` : ''}. Your entries and position are saved.`
      : 'Your workout is saved. Resume when you are ready.';
  }
  const breakdown = getWorkoutDurationBreakdown(_activeSessionKey(appState));
  const activeEl = document.getElementById('workoutPausedActive');
  if (activeEl) activeEl.textContent = _pauseClock(breakdown.activeSec);
  const pausedEl = document.getElementById('workoutPausedDuration');
  if (pausedEl) pausedEl.textContent = _pauseClock(breakdown.pausedSec);
}

/** One-tap idempotent pause/resume with a short rapid-tap guard. */
export function toggleWorkoutPause() {
  const appState = _getState?.();
  if (!appState) return false;
  const sessionKey = _activeSessionKey(appState);
  if (!sessionKey) return false;
  const now = (typeof performance !== 'undefined' && typeof performance.now === 'function')
    ? performance.now() : Date.now();
  if (now - _lastWorkoutPauseToggleAt < 350) return false;
  _lastWorkoutPauseToggleAt = now;
  const wasPaused = isWorkoutPaused(sessionKey);
  if (!wasPaused) {
    _pauseReturnFocus = document.activeElement;
    _pauseScrollY = typeof window !== 'undefined' ? window.scrollY : null;
    const changed = pauseWorkoutTimer(sessionKey);
    if (!changed) return false;
    applyWorkoutPausedUi();
    if (appState.settings?.haptics !== false) { try { hapticTick(); } catch (_) {} }
    requestAnimationFrame(() => {
      // Bring the paused panel directly below the sticky header; its original
      // scroll position is restored on resume.
      const panel = document.getElementById('workoutPausedPanel');
      const sticky = document.querySelector('.cockpit-active-sticky');
      if (panel && typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
        const stickyBottom = sticky?.getBoundingClientRect?.().bottom || 0;
        const delta = panel.getBoundingClientRect().top - stickyBottom - 8;
        if (delta > 0) { try { window.scrollTo(0, window.scrollY + delta); } catch (_) { /* best effort */ } }
      }
      const resume = document.getElementById('workoutResumeBtn');
      try { resume?.focus({ preventScroll: true }); } catch (_) { /* best effort */ }
    });
    return true;
  }
  const previousScroll = _pauseScrollY;
  _pauseScrollY = null;
  const changed = resumeWorkoutTimer(sessionKey);
  if (!changed) return false;
  applyWorkoutPausedUi();
  if (appState.settings?.haptics !== false) { try { hapticTick(); } catch (_) {} }
  const returnTarget = _pauseReturnFocus;
  _pauseReturnFocus = null;
  requestAnimationFrame(() => {
    if (previousScroll != null && typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      try { window.scrollTo(0, previousScroll); } catch (_) { /* best effort */ }
    }
    const visible = returnTarget && returnTarget.isConnected !== false
      && (typeof returnTarget.getClientRects !== 'function' || returnTarget.getClientRects().length > 0);
    if (visible) { try { returnTarget.focus({ preventScroll: true }); } catch (_) {} }
    else { try { document.getElementById('workoutPauseBtn')?.focus({ preventScroll: true }); } catch (_) {} }
  });
  return true;
}

function refreshCockpitActiveStats() {
  if (!workoutContextReady()) return;
  const appState = _getState();
  const selectedDay = activeWorkoutDay(appState, _getSelectedDay());
  const weekData = appState.weeks?.[activeWorkoutWeekKey(appState)];
  if (!weekData) return;
  const logged = weekData.lifts?.[selectedDay] || {};
  const active = document.querySelector('.cockpit-exercise:not(.collapsed)')?.getAttribute('data-liftname');
  const counts = aggregateSetProgress(logged);
  let volume = 0;
  for (const sets of Object.values(logged)) {
    if (!Array.isArray(sets)) continue;
    for (const set of sets) {
      if (isValidWorkingSet(set)) volume += setVolume(set);
    }
  }
  const unit = appState.settings?.weightUnit === 'lbs' ? 'lbs' : 'kg';
  const volEl = document.getElementById('cockpitActiveVolume');
  const setsEl = document.getElementById('cockpitActiveSets');
  const warmupsEl = document.getElementById('cockpitActiveWarmups');
  try {
    setLiveWorkoutContext({
      title: activeWorkoutDisplayTitle(appState, activeWorkoutWeekKey(appState), selectedDay),
      setsDone: counts.workingDone,
      setsTotal: counts.workingTotal,
    });
  } catch (_) { /* native notification is best-effort */ }
  if (volEl) volEl.textContent = `${Math.round(fromCanonicalWeight(volume, unit) || 0).toLocaleString('en-AU')} ${unit}`;
  if (setsEl) {
    setsEl.textContent = `${counts.workingDone}/${counts.workingTotal}`;
    setsEl.setAttribute('aria-label', `${counts.workingDone} of ${counts.workingTotal} working sets completed${counts.warmupsDone > 0 ? `, ${warmupProgressLabel(counts.warmupsDone)}` : ''}`);
  }
  if (warmupsEl) {
    const warmText = counts.warmupsDone > 0 ? warmupProgressLabel(counts.warmupsDone) : '';
    warmupsEl.textContent = warmText;
    warmupsEl.hidden = !warmText;
  }
  document.querySelectorAll('#cockpitExerciseRail .cockpit-exercise-rail__item').forEach((item) => {
    const name = item.getAttribute('data-liftname');
    const itemCounts = setProgressCounts(logged[name] || []);
    const done = itemCounts.workingDone;
    const total = itemCounts.workingTotal;
    const isDone = total > 0 && done === total;
    const isActive = name === active;
    const count = item.querySelector('.cockpit-exercise-rail__count');
    if (count) count.textContent = `${done}/${total}`;
    item.classList.toggle('is-done', isDone);
    item.classList.toggle('is-active', isActive);
    item.setAttribute('aria-current', isActive ? 'step' : 'false');
    item.setAttribute('aria-label', `${name}: ${done} of ${total} working sets done${itemCounts.warmupsDone > 0 ? `, ${warmupProgressLabel(itemCounts.warmupsDone)}` : ''}`);
  });
  try { refreshCardProgress(); } catch (_) { /* card progress is presentation-only */ }
}

/** Bring the expanded exercise card into view after Start. */
export function scrollCockpitToActiveExercise() {
  const run = () => {
    const card = document.querySelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)')
      || document.querySelector('#cockpitExercisesContainer .cockpit-exercise');
    scrollCardUnderSticky(card);
  };
  // Let the active-session class/rail layout and the sticky band's padded
  // geometry settle before measuring its height; measuring in the same task
  // saw the pre-padded band and parked the card under the sticky header.
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => requestAnimationFrame(run));
  } else {
    run();
  }
}

/**
 * Publish the live sticky active-session height as a CSS offset so scroll
 * margins and native focus scrolling always clear the real band (it grows when
 * the session starts, the rail appears, or text wraps at 200%).
 */
let _cockpitStickyObserver = null;
function syncCockpitStickyMetrics() {
  if (typeof document === 'undefined') return 0;
  const sticky = document.querySelector('#view-workout.cockpit-session-active .cockpit-active-sticky');
  const height = sticky ? Math.max(0, Math.round(sticky.getBoundingClientRect().height)) : 0;
  document.documentElement.style.setProperty('--cockpit-sticky-offset', `${height}px`);
  if (typeof ResizeObserver === 'function') {
    if (sticky && _cockpitStickyObserver?.target !== sticky) {
      try { _cockpitStickyObserver?.disconnect?.(); } catch (_) {}
      _cockpitStickyObserver = new ResizeObserver(() => syncCockpitStickyMetrics());
      _cockpitStickyObserver.target = sticky;
      _cockpitStickyObserver.observe(sticky);
    } else if (!sticky && _cockpitStickyObserver) {
      try { _cockpitStickyObserver.disconnect(); } catch (_) {}
      _cockpitStickyObserver = null;
    }
  }
  return height;
}

/**
 * Scroll one card to just below the sticky active-session band. The band grows
 * when the session starts (stats + rail), and a fixed scroll-margin cut the
 * exercise name off under it at 412px. Measuring the real band keeps the card
 * identity visible at every width and text size.
 * @param {Element|null} card
 */
function scrollCardUnderSticky(card) {
  if (!card) return;
  syncCockpitStickyMetrics();
  const sticky = document.querySelector('.cockpit-active-sticky');
  const stickyHeight = sticky ? Math.max(0, sticky.getBoundingClientRect().height) : 0;
  const top = window.scrollY + card.getBoundingClientRect().top - stickyHeight - 8;
  try {
    window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
  } catch (_) {
    try { card.scrollIntoView({ block: 'start', behavior: 'smooth' }); } catch {}
  }
}

function activeWorkoutDisplayTitle(appState, weekKey, day) {
  const week = appState?.weeks?.[weekKey] || {};
  const oneOff = activeOneOffSession(appState);
  const activeProgram = getProgramById(appState?.activeProgramId);
  const blueprint = oneOff
    ? oneOffBlueprint(appState, activeProgram ? dayBlueprintForWeek(activeProgram, weekKey, day) : { lifts: [], runs: 'Rest' })
    : (activeProgram ? dayBlueprintForWeek(activeProgram, weekKey, day) : null);
  const base = (oneOff && oneOff.week?.sessionTitle) || blueprint?.title || week.sessionTitle || 'Workout';
  return dayCustomActivityTitle(appState, weekKey, day) || base;
}

export function renderWorkout() {
  // Bail before the app has wired the context. Once the accessors moved behind
  // wrapper functions they became permanently truthy, so this must ask whether
  // the context is READY rather than whether the functions exist.
  if (!workoutContextReady()) return;
  
  const appState = _getState();
  applyWorkoutPresentation(appState.settings);
  const selectedDay = activeWorkoutDay(appState, _getSelectedDay());

  const wk = activeWorkoutWeekKey(appState);
  
  if (!appState.weeks) appState.weeks = {};
  if (!appState.weeks[wk]) appState.weeks[wk] = { runs: {}, lifts: {}, notes: {}, gymRpe: {}, bodyWeight: {}, gymStats: {} };
  
  if (!appState.weeks[wk].runs) appState.weeks[wk].runs = {};
  if (!appState.weeks[wk].lifts) appState.weeks[wk].lifts = {};
  if (!appState.weeks[wk].notes) appState.weeks[wk].notes = {};
  if (!appState.weeks[wk].gymRpe) appState.weeks[wk].gymRpe = {};
  if (!appState.weeks[wk].bodyWeight) appState.weeks[wk].bodyWeight = {};
  if (!appState.weeks[wk].gymStats) appState.weeks[wk].gymStats = {};
  if (!appState.weeks[wk].liftOrder) appState.weeks[wk].liftOrder = {};

  const weekData = appState.weeks[wk];

  const activeProgram = getProgramById(appState.activeProgramId);
  const oneOff = activeOneOffSession(appState);
  const homeBlueprint = oneOffBlueprint(appState,
    activeProgram ? dayBlueprintForWeek(activeProgram, wk, selectedDay) : { lifts: [], runs: 'Rest' });
  const weekdayToday = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][new Date().getDay()];
  // A moved plan owns today's date; the notice compares the opened slot with the
  // slot that is actually scheduled for today (HM2).
  const scheduledToday = scheduledDayForDate(appState, activeProgram, dateKey())?.day || weekdayToday;
  const movedContext = oneOff ? null : rescheduledWorkoutContext(activeProgram, selectedDay, scheduledToday);
  const cockpitTitle = document.getElementById('cockpitWorkoutTitle');
  const cockpitDayBadge = document.getElementById('cockpitDayBadge');
  const scheduleContext = document.getElementById('cockpitScheduleContext');
  const activeWorkoutTitle = activeWorkoutDisplayTitle(appState, wk, selectedDay);
  if (cockpitTitle) cockpitTitle.textContent = activeWorkoutTitle;
  const activeTitleEl = document.getElementById('cockpitActiveTitle');
  if (activeTitleEl) {
    activeTitleEl.textContent = activeWorkoutTitle;
    activeTitleEl.setAttribute('title', activeWorkoutTitle);
  }
  if (cockpitDayBadge) cockpitDayBadge.textContent = oneOff ? 'One-off' : movedContext ? 'Logging today' : 'Today';
  const adaptationLabel = timeAdaptationLabel(appState, wk, selectedDay);
  if (scheduleContext) {
    const contextParts = [
      movedContext
        ? `${movedContext.title} is scheduled ${movedContext.sourceLabel}. This workout will be logged today, ${movedContext.todayLabel}.`
        : '',
      adaptationLabel ? `${adaptationLabel}. Open Fit to review or restore.` : '',
    ].filter(Boolean);
    scheduleContext.hidden = contextParts.length === 0;
    scheduleContext.textContent = contextParts.join(' · ');
  }
  syncCockpitNoticeCard();

  renderRunInputs({ appState, weekData, selectedDay });

  // --- GYM METRICS ---
  const gymContext = weekData.gymStats[selectedDay] || { time: '', avgHR: '', maxHR: '', cals: '' };
  
  const gTimeEl        = document.getElementById('gymInputTime');
  const gAvgHREl       = document.getElementById('gymInputAvgHR');
  const gMaxHREl       = document.getElementById('gymInputMaxHR');
  const gCalsEl        = document.getElementById('gymInputCals');
  const gTEEl          = document.getElementById('gymInputTE');
  const gAerobicTEEl   = document.getElementById('gymInputAerobicTE');
  const gymStatsRow    = document.getElementById('gymStatsRow');

  if (gTimeEl)      gTimeEl.value      = gymContext.time         || '';
  if (gAvgHREl)     gAvgHREl.value     = gymContext.avgHR        || '';
  if (gMaxHREl)     gMaxHREl.value     = gymContext.maxHR        || '';
  if (gCalsEl)      gCalsEl.value      = gymContext.cals         || '';
  if (gTEEl)        gTEEl.value        = gymContext.trainingEffect || '';
  // "Anaerobic TE" field. Read the correctly-named field, falling back to the
  // legacy `aerobicTE` key on sessions saved before the R27 rename.
  if (gAerobicTEEl) gAerobicTEEl.value = (gymContext.anaerobicTE ?? gymContext.aerobicTE) || '';

  const hasGymStats = gymContext.time || gymContext.avgHR || gymContext.maxHR || gymContext.cals ||
                      gymContext.trainingEffect;
  if (gymStatsRow) gymStatsRow.style.display = hasGymStats ? 'block' : 'none';

  renderImportedRunDetails({ appState, weekData, selectedDay });

  const gStats = appState.weeks[wk].gymStats?.[selectedDay] || {};
  const gymSetsContainer = document.getElementById('gymSetsBreakdown');
  const gymSetsTable = document.getElementById('gymSetsTable');
  if (gymSetsContainer && gymSetsTable) {
      if (gStats.gymSets && gStats.gymSets.length > 0) {
          let html = '<div style="font-size: 0.75rem; color: #fff;">';
          gStats.gymSets.forEach(s => {
              html += `<div style="display:flex; justify-content:space-between; margin-bottom: 2px;">
                          <span>Set ${s.set}</span>
                          <span>${s.reps} ${plural(s.reps, 'rep')}</span>
                          <span>${escapeHtml(displayWeight(_getState?.() || {}, s.weight))} ${escapeHtml(weightUnitLabel(_getState?.() || {}))}</span>
                          <span style="color:var(--accent-blue);">${escapeHtml(String(s.category || ''))}</span>
                       </div>`;
          });
          html += '</div>';
          gymSetsTable.innerHTML = html;
          gymSetsContainer.style.display = 'block';
          
          if (gymStatsRow) gymStatsRow.style.display = 'block';
      } else {
          gymSetsContainer.style.display = 'none';
      }
  }

  renderCockpitRunMap({ appState, weekData, weekKey: wk, selectedDay });

  const notesEl = document.getElementById('sessionNotesInput');
  const gymRpeEl = document.getElementById('sessionGymRpeCockpit');

  if (notesEl) notesEl.value = weekData.notes[selectedDay] || '';
  if (gymRpeEl) gymRpeEl.value = weekData.gymRpe?.[selectedDay] || '';

  const exercisesContainer = document.getElementById('cockpitExercisesContainer');
  positionRunPanel({ homeBlueprint, exercisesContainer });

  const daySelectorBar = document.getElementById('cockpitDaySelectorBar');
  if (daySelectorBar) {
    daySelectorBar.hidden = !!oneOff;
    const pills = daySelectorBar.querySelectorAll('.day-pill');
    const days = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
    const todayKey = scheduledToday;
    pills.forEach((pill, idx) => {
      const dayKey = days[idx];
      const dayData = dayBlueprintForWeek(activeProgram, wk, dayKey);
      const badge = dayData?.badge || dayKey.charAt(0).toUpperCase() + dayKey.slice(1);
      const shortDay = dayKey.charAt(0).toUpperCase() + dayKey.slice(1, 3);
      pill.textContent = `${shortDay} (${badge})`;
      // Mark the selected day and the real calendar day so the active chip and
      // today are always distinct, including after notification returns.
      pill.classList.toggle('active', dayKey === selectedDay);
      pill.classList.toggle('day-pill--today', dayKey === todayKey);
    });
    // Centre the selected day in the horizontally-scrolling bar. On Sat/Sun the
    // active pill is otherwise off-screen to the right — the "today" chip was
    // invisible exactly when it mattered.
    const selIdx = days.indexOf(selectedDay);
    const activePill = (selIdx >= 0 && pills[selIdx]) || daySelectorBar.querySelector('.day-pill.active');
    if (activePill && typeof activePill.scrollIntoView === 'function') {
      try { activePill.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' }); } catch (_) {}
    }
    syncDaySelectorFade(daySelectorBar);
    if (!daySelectorBar.dataset.fadeBound) {
      daySelectorBar.dataset.fadeBound = '1';
      daySelectorBar.addEventListener('scroll', () => syncDaySelectorFade(daySelectorBar), { passive: true });
      window.addEventListener('resize', () => syncDaySelectorFade(daySelectorBar));
    }
  }

  // Day-appropriate primary action: the gym START button only makes sense on a
  // day that actually has lifts. On a run-only or rest day it's hidden (the run
  // panel carries its own Start/Track), so "Start Workout" never sits above
  // "No lifting scheduled today".
  const timerKey = workoutSessionKey(appState, wk, selectedDay);
  const timerBound = bindWorkoutTimerSession(timerKey);
  // A BOUND timer is a running session. The old `elapsed > 0` test made the
  // Start CTA reappear for the first second (a start renders at 0s), so a
  // one-tap start showed the button again immediately after starting.
  const timerRunning = timerBound;
  const sessionActive = timerBound || explicitSessionStatus(weekData, selectedDay) === SESSION_STATUS.IN_PROGRESS;
  // Keep the display on only while this workout tab is the visible surface and
  // the session is running. Leaving the tab releases it in app.js; finishing or
  // discarding also releases through that same tab switch.
  syncWorkoutWakeLock({
    enabled: appState.settings?.keepAwake !== false,
    // The tab check matters: renderWorkout can be called while another view is
    // mounted (for example a background refresh), and the screen must not be
    // kept awake for a workout the athlete is not looking at.
    active: sessionActive && Boolean(document.getElementById('view-workout')?.classList.contains('active')),
  });
  document.getElementById('view-workout')?.classList.toggle('cockpit-session-active', sessionActive);
  const activeHead = document.getElementById('cockpitActiveHead');
  const activeRail = document.getElementById('cockpitExerciseRail');
  if (activeHead) activeHead.hidden = !sessionActive;
  if (activeRail) activeRail.hidden = !sessionActive;
  syncCockpitStickyMetrics();

  const startBtn = document.getElementById('startWorkoutBtn');
  if (startBtn) {
    const hasGymToday = Array.isArray(homeBlueprint.lifts) && homeBlueprint.lifts.length > 0;
    // `timerRunning` is elapsed > 0, so a render inside the first second of a
    // session put Start back under the running clock. The session being active
    // is the real condition.
    startBtn.style.display = (hasGymToday && !sessionActive) ? '' : 'none';
  }

  if (!exercisesContainer) return;

  const currentScrollY = window.scrollY;
  const previouslyExpandedLift = document.querySelector('.cockpit-exercise:not(.collapsed)')?.getAttribute('data-liftname');

  const timerBar = document.getElementById('cockpitTimerBar');
  const viewWorkoutEl = document.getElementById('view-workout');
  if (timerBar && viewWorkoutEl && timerBar.parentNode !== viewWorkoutEl) {
    viewWorkoutEl.appendChild(timerBar);
  }

  closeSwipeRows();
  exercisesContainer.innerHTML = '';

  // The routine note is preparation context for a one-off started from the
  // library. It is read by reference (sourceRoutineId → current routine), so an
  // edit is reflected on the next render and a deleted routine leaves no stale
  // copy. A finished session never shows it.
  const routineNote = routineNoteForSession(appState, weekData, selectedDay);
  if (routineNote) {
    // `aside`, not `div`: the exercise cards are divs and existing selectors use
    // `:first-of-type`, so the banner must not become the first div in here.
    const banner = document.createElement('aside');
    banner.className = 'cockpit-routine-note';
    const label = document.createElement('span');
    label.className = 'cockpit-routine-note__label';
    label.textContent = 'Routine note';
    const text = document.createElement('p');
    text.className = 'cockpit-routine-note__text';
    text.textContent = routineNote.note;
    banner.append(label, text);
    exercisesContainer.append(banner);
  }

  const loggedLiftsData = weekData.lifts[selectedDay] || {};

  if (Object.keys(loggedLiftsData).length === 0 && selectedDay !== 'sun') {
    exercisesContainer.innerHTML = buildEmptyWorkoutCard();
  }

  // Ensure liftMeta exists
  if (!weekData.liftMeta) weekData.liftMeta = {};
  if (!weekData.liftMeta[selectedDay]) weekData.liftMeta[selectedDay] = {};
  const liftMeta = weekData.liftMeta[selectedDay];

  const orderedNames = activeSessionLiftNames(weekData, selectedDay, homeBlueprint, { oneOff: !!oneOff });
  // One existing-owner recovery caution per render; evaluator/risk owners stay
  // read-only and no new score is stored.
  const recoverySignal = recoverySignalForState(appState, { program: activeProgram });

  // Choose the ONE open exercise BEFORE building any card. The previously open
  // card owns the accordion; only when there is no valid previous card does the
  // first unfinished exercise open. Deriving this up front means a later
  // "previous card" branch can never open a second one.
  const openLiftName = (previouslyExpandedLift && orderedNames.includes(previouslyExpandedLift))
    ? previouslyExpandedLift
    : (orderedNames.find((name) => {
      const sets = loggedLiftsData[name];
      return Array.isArray(sets) && !(sets.length > 0 && sets.every(isCompletedSet));
    }) || (sessionActive ? orderedNames[0] : null) || null);

  // Session outline. Rendered from the SAME ordered names the accordion below
  // uses, so the index can never list an exercise the session does not have.
  renderSessionOutline(loggedLiftsData, orderedNames, openLiftName);

  if (sessionActive) {
    renderCockpitExerciseRail(loggedLiftsData, orderedNames, openLiftName);
  }

  // Build the circuit map in the session's OWN display order. Iterating
  // `loggedLiftsData` used `for…in` (object-key order), so a 3-member group
  // rendered in insertion order while the rest of the cockpit was ordered by
  // `liftOrder`. Quarantined historical rows still never appear here.
  /** @type {Record<string, string[]>} */
  const groupMap = {};
  for (const ln of orderedNames) {
    // A malformed legacy id (the old allocator could reach `[`) is not a
    // circuit: it renders as an ungrouped card and the panel starts a fresh A.
    const gId = normaliseGroupId(liftMeta[ln]?.groupId);
    if (!gId) continue;
    const members = membersInOrder(weekData, selectedDay, ln, orderedNames);
    if (members.length > 0) groupMap[gId] = members;
  }

  const renderedLifts = new Set();

  for (const liftName of orderedNames) {
    if (renderedLifts.has(liftName)) continue;
    const setsArr = loggedLiftsData[liftName];
    if (!Array.isArray(setsArr)) continue;

    const groupId     = normaliseGroupId(liftMeta[liftName]?.groupId);
    const groupMembers = groupId && groupMap[groupId]?.length > 1 ? groupMap[groupId] : null;

    if (groupMembers) {
      const ssColor = colorForGroupId(groupId);
      const circuit = roundState(weekData, selectedDay, liftName, { orderedNames });
      const wrapper = document.createElement('div');
      wrapper.className = `superset-group${circuit?.complete ? ' is-complete' : ''}`;
      wrapper.style.setProperty('--ss-color', ssColor);
      wrapper.setAttribute('data-group-id', groupId);

      const hdr = document.createElement('div');
      hdr.className = 'superset-group-header';
      hdr.innerHTML = `<span class="superset-badge">SS ${escapeHtml(String(groupId))}</span><span class="superset-group-meta">· ${groupMembers.length} exercises · rest after the last</span><span class="superset-group-progress">${circuit ? `· ${circuit.doneMembers} of ${circuit.members.length} done` : ''}</span>`;
      wrapper.appendChild(hdr);

      groupMembers.forEach((memberLift, mIdx) => {
        if (!Array.isArray(loggedLiftsData[memberLift])) return;
        const mCollapsed = memberLift !== openLiftName;

        const card = _buildExerciseCardEl(
          memberLift, loggedLiftsData, weekData, wk, selectedDay, appState, homeBlueprint,
          mCollapsed, groupId, ssColor, groupMembers.length,
          { index: mIdx + 1, total: groupMembers.length },
          { index: orderedNames.indexOf(memberLift) + 1, total: orderedNames.length },
          recoverySignal,
        );
        if (card) wrapper.appendChild(card);

        if (mIdx < groupMembers.length - 1) {
          const connector = document.createElement('div');
          connector.className = 'superset-connector';
          connector.textContent = `↕ ${mIdx + 2} of ${groupMembers.length}`;
          wrapper.appendChild(connector);
        }
        renderedLifts.add(memberLift);
      });

      exercisesContainer.appendChild(wrapper);
    } else {
      const isCollapsed = liftName !== openLiftName;

      const card = _buildExerciseCardEl(
        liftName, loggedLiftsData, weekData, wk, selectedDay, appState, homeBlueprint,
        isCollapsed, null, null, 0, null,
        { index: orderedNames.indexOf(liftName) + 1, total: orderedNames.length },
        recoverySignal,
      );
      if (card) exercisesContainer.appendChild(card);
      renderedLifts.add(liftName);
    }
  }

  if (sessionActive) {
    try { refreshCockpitActiveStats(); } catch (e) { console.warn(e); }
  }
  try { applyWorkoutPausedUi(); } catch (e) { console.warn(e); }

  try {
    window.scrollTo(0, currentScrollY);
    moveRestTimerToActiveExercise();
    mountExerciseDragAndDropSystems();
    _wireDaySwipe();
  } catch(e) { console.warn(e); }

  updateCockpitCoaching(appState, selectedDay, activeProgram);
  try { refreshCardProgress(); refreshNextSetState(); } catch (e) { console.warn(e); }
}

// C4c — swipe left/right on the exercise list to move between workout days, a
// native gesture expectation. Wired once; drives the existing day-pill switcher
// so all the commit/render/state handling is reused. Ignores vertical scrolls
// and short/slow drags so it never fights the list scroll.
function _wireDaySwipe() {
  const view = document.getElementById('cockpitExercisesContainer');
  if (!view || view._swipeWired) return;
  view._swipeWired = true;
  let x0 = null, y0 = null, t0 = 0;
  view.addEventListener('touchstart', (e) => {
    // Set rows own horizontal swipes (reveal Delete). Never let the same touch
    // also switch workout days.
    if (e.target?.closest?.('.set-row-shell, .set-rows, input, textarea, select, .set-sheet')) {
      x0 = null;
      return;
    }
    const t = e.changedTouches[0]; x0 = t.clientX; y0 = t.clientY; t0 = Date.now();
  }, { passive: true });
  view.addEventListener('touchend', (e) => {
    if (x0 == null) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - x0, dy = t.clientY - y0, dt = Date.now() - t0;
    x0 = null;
    if (dt > 600) return;                                  // too slow to be a swipe
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return; // not clearly horizontal
    _swipeToDay(dx < 0 ? 1 : -1);                          // swipe left → next day
  }, { passive: true });
}

/**
 * The day strip fades only the edge that actually hides more days. Centring the
 * selected day means either edge can be the one with content beyond it.
 * @param {HTMLElement|null} bar
 */
function syncDaySelectorFade(bar) {
  if (!bar) return;
  const max = bar.scrollWidth - bar.clientWidth;
  bar.classList.toggle('is-scroll-left', bar.scrollLeft > 2);
  bar.classList.toggle('is-scroll-right', max - bar.scrollLeft > 2);
}

function _swipeToDay(dir) {
  const pills = Array.from(document.querySelectorAll('#cockpitDaySelectorBar .day-pill'));
  const days = pills.map(p => p.getAttribute('data-day'));
  const target = neighborDay(days, _getSelectedDay(), dir);
  if (!target) return;
  const pill = pills.find(p => p.getAttribute('data-day') === target);
  pill?.click();  // routes through the set-day action (commit + render reused)
}

// The cockpit's coaching voice: a decisive, consequence-first intent line (the
// recommendation headline — same voice as the briefing, no mechanism numbers)
// and a live forward hook ("… train and it rises to 85") that recomputes as the
// session is logged. Best-effort: never blocks the cockpit if the engine can't run.
/** One notice card holds the move context and the live score hook. */
function syncCockpitNoticeCard() {
  const card = document.getElementById('cockpitNoticeCard');
  if (!card) return;
  const schedule = document.getElementById('cockpitScheduleContext');
  const hook = document.getElementById('cockpitScoreHook');
  const hasSchedule = !!schedule && !schedule.hidden && !!String(schedule.textContent || '').trim();
  const hasHook = !!hook && !hook.hidden && !!String(hook.textContent || '').trim();
  card.hidden = !hasSchedule && !hasHook;
  card.classList.toggle('cockpit-hook--stacked', hasSchedule && hasHook);
}

export function updateCockpitCoaching(appState, selectedDay, activeProgram) {
  const statusEl = document.getElementById('cockpitSessionStatus');
  const hookEl   = document.getElementById('cockpitScoreHook');
  if (!statusEl && !hookEl) return;
  if (activeOneOffSession(appState)) {
    if (statusEl) statusEl.textContent = 'One-off strength workout';
    if (hookEl) { hookEl.textContent = 'This session stays separate from your program schedule.'; hookEl.hidden = false; }
    syncCockpitNoticeCard();
    return;
  }
  try {
    const days    = _getDays ? _getDays() : ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
    const program = activeProgram || getProgramById(appState.activeProgramId);
    const todayISO = dateKey();
    const effectiveDay = resolveEffectiveDay({
      state: appState, program, dateISO: todayISO, todayISO, days,
    });
    const model   = computeDashboardModel(appState, days, program, selectedDay, {
      today: todayISO, todayISO, effectiveDay,
    });

    if (statusEl) {
      const rec = model.disposition || model.rec || generateRecommendation(appState, days, program, selectedDay, { effectiveDay, model });
      if (rec?.headline) statusEl.textContent = rec.headline;
    }
    if (hookEl) {
      const line = projectionLine(projectScore(model, appState, days));
      if (line) { hookEl.textContent = line; hookEl.hidden = false; }
      else { hookEl.hidden = true; }
    }
  } catch (_) { /* coaching is best-effort */ }
  syncCockpitNoticeCard();
}

// Stamp the calendar date the first time a day has a completed set, so the
// workout shows on the activity calendar. Idempotent; covers every completion
// path (manual checkbox, one-tap quick log, commit-on-navigate).
function _ensureWorkoutDateStamp(appState, wk, day) {
  const dayLifts = appState.weeks?.[wk]?.lifts?.[day];
  if (!dayLifts) return;
  const hasCompleted = Object.values(dayLifts).some(sets => Array.isArray(sets) && sets.some(isCompletedSet));
  if (!hasCompleted) return;
  if (!appState.weeks[wk].dates) appState.weeks[wk].dates = {};
  if (!appState.weeks[wk].dates[day]) appState.weeks[wk].dates[day] = dateKey();
  // Record the real session start once (completion paths only; historical
  // imported sets never pass through this writer). When the workout timer is
  // running its elapsed time gives a trustworthy start; otherwise the first
  // completed set's time is the best available evidence.
  if (!appState.weeks[wk].gymStats) appState.weeks[wk].gymStats = {};
  const stats = appState.weeks[wk].gymStats[day];
  if (stats && !(Number.isFinite(Number(stats.startTs)) && Number(stats.startTs) > 0)) {
    const sessionKey = workoutSessionKey(appState, wk, day);
    const breakdown = getWorkoutDurationBreakdown(sessionKey);
    const elapsed = getWorkoutElapsedSeconds(sessionKey);
    const now = Date.now();
    // A5: preserve the REAL recording start timestamp (wall clock), never
    // derive it from active seconds (which exclude paused time).
    stats.startTs = Math.round(breakdown.startedAt > 0
      ? breakdown.startedAt
      : (Number.isFinite(elapsed) && elapsed > 0 ? now - elapsed * 1000 : now));
  }
}

// Per-set comparison against the same set index last session. Shared by the
// manual tick and the one-tap/log-all paths so a quick log cannot skip it.
function applySetComparison(parentRow, value, mode = SET_MODE.REPS, weight = 0) {
  const prevEl = parentRow?.querySelector('.set-prev-col');
  if (!prevEl || prevEl.classList.contains('is-empty')) return;
  // The prior numbers are stamped on the PREVIOUS cell by the row template, so
  // the comparison can be refreshed in place instead of waiting for a full
  // re-render — the tick does not redraw the cockpit.
  const prior = {
    c: true,
    w: prevEl.getAttribute('data-prev-w') || '',
    mode: prevEl.getAttribute('data-prev-mode') || SET_MODE.REPS,
    r: prevEl.getAttribute('data-prev-r') || '',
    sec: prevEl.getAttribute('data-prev-value') || '',
    dist: prevEl.getAttribute('data-prev-value') || '',
  };
  const current = {
    c: true, w: String(weight), mode,
    r: mode === SET_MODE.REPS ? String(value) : '',
    sec: mode === SET_MODE.TIME ? String(value) : '',
    dist: mode === SET_MODE.DISTANCE ? String(value) : '',
  };
  const result = compareWithPrevious(current, prior);
  let cmp = prevEl.querySelector('.set-cmp');
  if (!result) { cmp?.remove(); return; }
  if (!cmp) {
    cmp = document.createElement('span');
    prevEl.appendChild(cmp);
  }
  cmp.className = `set-cmp set-cmp--${result.tone}`;
  cmp.textContent = result.glyph;
  cmp.setAttribute('aria-label', result.label);
  cmp.title = result.label;
}

// PR detection for one completed set, shape-aware via the shared records model.
// Extracted from the tick path so quick-log and log-all get the same live PR
// feedback instead of only manual ticks. Called for EVERY shape: a 60-second
// hold earns a Hold PR and a 40 m carry a Carry PR, never an estimated 1RM.
//
// The function always SYNCHRONISES the row: when the candidate no longer earns
// the record (a corrected-down weight, a shape change, a bodyweight load) it
// removes the class, badge and stored stamp. That removal branch is why a set
// edited after it was ticked cannot keep a trophy it no longer deserves.
//
// Detection is SILENT for a first-ever set: "not a record" is not an event, and
// a toast that covers the rest countdown is worse than no feedback. The row's
// badge (or its absence) and the tick are the feedback. `options.justTicked`
// still gates the PR announcement so a completed row corrected on blur does not
// re-announce a record.
export function detectSetPR(parentRow, liftName, setIndex, candidate, appState, weekKey, day, options = {}) {
  if (!parentRow || !liftName || setIndex < 0) return null;
  const storedSet = appState.weeks?.[weekKey]?.lifts?.[day]?.[liftName]?.[setIndex] || null;
  // Evaluate the set exactly as it will be persisted: a newly completed row
  // receives its frozen calculation snapshot BEFORE record eligibility and
  // comparability are decided. This keeps the live badge, persisted metadata,
  // Finish review, receipt and History in one calculation convention cohort.
  const live = stampCompletedSet({ ...(storedSet || {}), ...(candidate || {}), c: true }, liftName, appState);
  // Keep the live stored row aligned with the same snapshot when it has not
  // been stamped yet (commit path also stamps, this closes direct/legacy edits).
  if (storedSet && !storedSet.calcVersion && live?.calcVersion && candidate?.c !== false) {
    storedSet.calcVersion = live.calcVersion;
    storedSet.calc = live.calc;
  }
  const wasPR = parentRow.classList.contains('is-pr') || storedSet?.isPR === true;
  // The preference silences the BANNER only. Detection, the badge and the
  // persisted `isPR`/`prKind` evidence stay identical; a hidden banner must not
  // change what the athlete's history says.
  const announce = appState.settings?.livePR !== false;
  if (isWarmupSet(live)) { clearSetPR(parentRow, storedSet); return null; }
  const kind = recordKindForSet(live, liftName);
  if (!kind) { clearSetPR(parentRow, storedSet); return null; }
  const before = bestRecordBefore(appState, liftName, {
    excludeWeekKey: weekKey,
    excludeDay: day,
    beforeDate: appState.weeks?.[weekKey]?.dates?.[day] || dateKey(),
  });
  // Rep records are bucketed by load. A single-set candidate has exactly one
  // bucket, so take it rather than indexing an array as if it were a record.
  const sessionRecords = bestRecordForSession(liftName, [live]);
  const record = kind === RECORD_KIND.REPS ? (sessionRecords.reps[0] || null) : sessionRecords[kind];
  if (!record || !isRecord(kind, record, previousComparableRecord(before, record))) {
    clearSetPR(parentRow, storedSet);
    return null;
  }
  parentRow.classList.add('is-pr');
  if (parentRow.dataset) parentRow.dataset.prKind = kind;
  let badge = parentRow.querySelector('.pr-badge');
  if (!badge) {
    badge = document.createElement('span');
    badge.className = 'pr-badge';
    parentRow.appendChild(badge);
  }
  badge.textContent = prKindLabel(kind);
  // Persist additively. `prKind` names what was measured so a re-render shows
  // "Hold PR"/"Carry PR" instead of a generic trophy.
  if (storedSet) {
    storedSet.isPR = true;
    storedSet.prKind = kind;
  }
  if (!wasPR && announce && options.justTicked === true) {
    const announced = _announceSetPR(liftName, kind, appState, weekKey, day);
    if (announced && _getState?.()?.settings?.haptics !== false) hapticSuccess();
  }
  return { kind, record };
}

/** Remove a row's PR presentation and its stored stamp, if any. */
function clearSetPR(parentRow, storedSet) {
  parentRow?.classList.remove('is-pr');
  parentRow?.querySelector('.pr-badge')?.remove();
  if (parentRow?.dataset) delete parentRow.dataset.prKind;
  if (storedSet && typeof storedSet === 'object') {
    delete storedSet.isPR;
    delete storedSet.prKind;
  }
}

/**
 * Start (or explicitly suppress) the rest that follows one ticked set.
 *
 * A circuit gets ONE governing duration resolved across every member, so a
 * Bench/Curl round rests the same 180 s whichever member was ticked last.
 * Ungrouped lifts keep the exact single-set precedence path.
 *
 * @param {any} appState
 * @param {string} weekKey
 * @param {string} day
 * @param {string} liftName
 * @param {number} setIndex
 * @param {any} set
 * @param {string} setType
 * @param {number|string|null|undefined} planRest
 * @param {number|string|null|undefined} setRpe
 */
function _startRestAfterTickedSet(appState, weekKey, day, liftName, setIndex, set, setType, planRest, setRpe) {
  if (!liftName || !Number.isInteger(setIndex) || setIndex < 0) return;
  const weekData = appState?.weeks?.[weekKey];
  if (!weekData) return;
  if (!shouldRestAfterSet(weekData, day, liftName, { setIndex, set })) return;
  if (isFinalSessionWorkingSet({
    dayLifts: weekData.lifts?.[day] || {},
    liftName,
    setIndex,
    set,
    suppressFinalSetRest: appState.settings?.suppressFinalSetRest !== false,
  })) {
    // Configurable suppression of the unnecessary rest after the session's
    // final remaining working set. The athlete can turn this off in Settings.
    dismissRestTimer();
    return;
  }

  const groupDuration = groupRestDuration(weekData, day, liftName, {
    setIndex,
    set,
    setRpe,
    restTiers: getRestTiers(),
    restOverrides: appState.settings?.restOverrides || {},
    planRestFor: (name) => getProgramById(appState.activeProgramId)
      ?.prescriptions?.[day]?.[name]?.restSec,
  });

  const sessionKey = workoutSessionKey(appState, weekKey, day);
  // Exact completed set identity for the optional C4 rating control. The row
  // fingerprint prevents a later shift/edit from redirecting the rating.
  const ratingSource = buildRestRatingSource(appState, { weekKey, day, liftName, setIndex });
  if (groupDuration == null) {
    triggerRestTimerEngine(liftName, setRpe, setType, planRest, set?.restSec ?? set?.targetRestSec ?? null, null, sessionKey, ratingSource);
    return;
  }
  if (groupDuration > 0) {
    triggerRestTimerEngine(liftName, setRpe, setType, planRest, null, groupDuration, sessionKey, ratingSource);
  } else {
    dismissRestTimer();
  }
}

export function executeOneTapQuickLog(labelNode, liftName, sIdx, options = {}) {
  if (!labelNode) return false;
  const appState = _getState();
  const selectedDay = activeWorkoutDay(appState, _getSelectedDay());
  const wk = activeWorkoutWeekKey(appState);
  const parentRow = labelNode.closest('.cockpit-set-row');
  if (!parentRow) return false;
  const completionKey = _completionKeyForRow(parentRow);
  if (completionKey && _setCompletionInFlight.has(completionKey)) return false;
  if (completionKey) _setCompletionInFlight.add(completionKey);
  try {
    return _executeOneTapQuickLogBody({ labelNode, appState, selectedDay, wk, parentRow, liftName, sIdx, options });
  } finally {
    if (completionKey) _setCompletionInFlight.delete(completionKey);
  }
}
function _executeOneTapQuickLogBody({ labelNode, appState, selectedDay, wk, parentRow, liftName, sIdx, options = {} }) {
  const wInput = parentRow.querySelector('.input-weight-node');
  const valueInput = _setValueInput(parentRow);
  const checkbox = parentRow.querySelector('.gym-check');
  const setShape = parentRow.getAttribute('data-set-mode') || SET_MODE.REPS;
  const rowLoadMode = parentRow.dataset?.loadMode || 'weighted';
  const needsWeight = rowLoadMode === 'weighted';
  if (!valueInput || !checkbox || checkbox.checked) return false;
  if (needsWeight && !wInput) return false;

  let targetW = wInput?.value || '';
  let targetV = valueInput?.value || '';

  // Fall back to the on-screen ghost (the placeholder) — it now carries the
  // auto-progression suggestion, so one-tap logs exactly what the coach shows.
  // The default placeholders ("kg"/"reps"/"0:00"/"m") are non-numeric and ignored.
  if (needsWeight && !targetW && wInput) {
    const ph = wInput.getAttribute('placeholder');
    if (ph && !isNaN(parseFloat(ph))) targetW = ph;
  }
  if (!targetV) {
    const ph = valueInput.getAttribute('placeholder');
    if (setShape === SET_MODE.TIME) {
      const seconds = parseDuration(ph);
      if (seconds != null) targetV = formatDuration(seconds);
    } else if (setShape === SET_MODE.DISTANCE) {
      if (ph && !isNaN(parseFloat(ph))) targetV = ph;
    } else {
      const reps = _numericPlaceholder(valueInput);
      if (reps != null) targetV = String(reps);
    }
  }

  // Carry forward the athlete's own earlier set this session (straight sets), so
  // one-tapping S2–S3 copies S1 instead of inventing numbers.
  if ((needsWeight && !targetW) || !targetV) {
    const inh = _inheritedSetFromSession(parentRow.closest('.cockpit-exercise'), parentRow);
    if (inh) {
      if (needsWeight && !targetW) targetW = inh.w;
      if (inh.mode && inh.mode !== SET_MODE.REPS) {
        if (!targetV) targetV = inh.value || '';
      } else if (!targetV) {
        targetV = inh.r || '';
      }
    }
  }

  // Nothing honest to log (no typed value, active target, or prior set) —
  // ask for the numbers rather than fabricating a 40×10. Matches the manual-tick
  // path, which bounces the same way instead of inventing a load.
  if ((needsWeight && !targetW) || !targetV) {
    const wanted = setShape === SET_MODE.TIME ? 'time'
      : setShape === SET_MODE.DISTANCE ? 'distance' : 'reps';
    showToast(needsWeight ? `Enter weight & ${wanted} first` : `Enter ${wanted} first`, true);
    ((needsWeight && !targetW) ? wInput : valueInput)?.focus();
    return false;
  }

  // Bulk and individual quick logging must obey the same entry verdict as
  // the manual tick. A nonempty but invalid value is not completed work.
  const verdict = validateSetEntry({
    weight: targetW, value: targetV, mode: setShape,
    loadMode: rowLoadMode,
  });
  setRowMessage(parentRow, primarySetEntryMessage(verdict));
  if (!verdict.ok) {
    ((verdict.firstErrorField === 'weight' && wInput) ? wInput : valueInput)?.focus();
    return false;
  }

  if (wInput) wInput.value = targetW;
  valueInput.value = targetV;
  checkbox.checked = true;

  if (!appState.weeks[wk].lifts[selectedDay]) appState.weeks[wk].lifts[selectedDay] = {};
  if (!appState.weeks[wk].lifts[selectedDay][liftName]) appState.weeks[wk].lifts[selectedDay][liftName] = [];

  // E5 — record the PRESCRIBED target (the ghost placeholder) distinctly from the
  // actual, so true-adherence is measurable later. Read the placeholder, not the
  // logged value, so it's the coach's prescription even if the athlete typed a
  // different number. Additive + never overwritten: default "kg"/"reps" ghosts are
  // non-numeric and skipped, and an existing target is preserved.
  const _tw = wInput ? _numericPlaceholder(wInput) : null;
  const _tr = setShape === SET_MODE.REPS ? _prescribedRepGoal(valueInput) : null;

  // Merge — never replace: preserve any existing set metadata (type, rpe, isPR)
  // so quick-logging a warmup/drop set doesn't silently demote it to a working set.
  const _setArr = appState.weeks[wk].lifts[selectedDay][liftName];
  let _prev = _setArr[sIdx] || {};
  const loadMode = rowLoadMode;
  // A blank scaffold row can carry a default/effective load mode. Persist the
  // same mode identity with the completion, without copying body mass or
  // pretending a generic assisted row uses a band.
  const rowBand = parentRow.dataset?.band || '';
  const rowAssistDefault = parentRow.dataset?.assistDefault || '';
  const exModel = loadModelForExercise(liftName, appState);
  const bands = effectiveBandWeights(appState);
  const displayedWeight = String(parentRow.querySelector('.input-weight-node')?.getAttribute('data-display-value') ?? '').trim();
  const untouchedBandPrefill = loadMode === 'banded' && !!rowBand && !!targetW
    && String(targetW).trim() === displayedWeight;
  let appliedBandDefault = false;
  if (loadMode === 'bodyweight' && !_prev.loadMode && !_prev.bw && !_prev.band) {
    _prev = { ..._prev, loadMode: 'bodyweight', bw: true, w: '' };
  } else if (loadMode === 'assisted' && !_prev.loadMode) {
    _prev = { ..._prev, loadMode: 'assisted', w: '' };
    if (rowBand) _prev.band = rowBand;
    if (!_prev.assistKg && rowAssistDefault) _prev.assistKg = rowAssistDefault;
  } else if (loadMode === 'banded' && !_prev.loadMode && !_prev.bw && !_prev.band
    && String(_prev.w ?? '').trim() === '') {
    _prev = applyBandLoad(_prev, rowBand || 'M', {
      exercise: liftName,
      bodyweight: _currentBodyweight(appState),
      bandWeights: bands,
      state: appState,
    });
    appliedBandDefault = true;
  }
  if (loadMode === 'weighted' && exModel.loadClass !== 'external-load') {
    _prev.loadMode = 'weighted';
  }
  const quickSet = {
    ..._prev,
    w: wInput
      ? (appliedBandDefault && untouchedBandPrefill ? String(_prev.w ?? '') : storedWeightFromInput(appState, targetW))
      : '',
    c: true,
    mode: setShape,
  };
  if (loadMode === 'bodyweight' || loadMode === 'assisted') quickSet.w = '';
  if (setShape === SET_MODE.TIME) quickSet.sec = parseDuration(targetV) || 0;
  else if (setShape === SET_MODE.DISTANCE) quickSet.dist = parseFloat(targetV) || 0;
  else quickSet.r = targetV;
  Object.assign(quickSet, stampCompletedSet(quickSet, liftName, appState));
  if (!(Number.isFinite(Number(_prev.completedAt)) && Number(_prev.completedAt) > 0)) {
    quickSet.completedAt = Date.now();
  }
  stampSetExerciseSetup(quickSet, liftName, appState);
  _setArr[sIdx] = quickSet;
  const quickBasis = parentRow.getAttribute('data-load-basis');
  if (quickBasis) _setArr[sIdx].basis = quickBasis;
  // `tw` is the PRESCRIBED target weight, stored canonically like `w`.
  if (_tw != null && _prev.tw == null) _setArr[sIdx].tw = storedWeightFromInput(appState, _tw);
  if (_tr != null && _prev.tr == null) _setArr[sIdx].tr = _tr;
  _ensureWorkoutDateStamp(appState, wk, selectedDay);

  parentRow.classList.add('is-complete');
  if (_getState?.()?.settings?.haptics !== false) hapticTick();

  try {
    const gymRpeEl = document.getElementById('sessionGymRpeCockpit');
    const setRpe = gymRpeEl && gymRpeEl.value ? parseFloat(gymRpeEl.value) : null;
    const stored = appState.weeks[wk].lifts?.[selectedDay]?.[liftName]?.[sIdx] || {};
    const setType = stored.type || '';
    const planRest = getProgramById(appState.activeProgramId)?.prescriptions?.[selectedDay]?.[liftName]?.restSec;
    // A circuit rests once after its LAST member, with one governing duration.
    // `suppressRest` is used by Log all → so a batch starts exactly one rest.
    if (options?.suppressRest !== true) {
      _startRestAfterTickedSet(appState, wk, selectedDay, liftName, sIdx, stored, setType, planRest, setRpe);
    }
  } catch(e) { console.warn(e); }

  const quickW = wInput ? (parseFloat(targetW) || 0) : 0;
  // Every shape gets live PR feedback; a hold/carry was previously skipped
  // entirely because detection only ran for REPS.
  detectSetPR(parentRow, liftName, sIdx, {
    ...(_setArr[sIdx] || {}),
    w: wInput ? storedWeightFromInput(appState, targetW) : '',
    mode: setShape,
    c: true,
  }, appState, wk, selectedDay, { justTicked: true });
  applySetComparison(parentRow, _setRowValue(setShape, targetV), setShape, quickW);

  _saveState(true);
  evaluateAccordionAutoFlowTransitions();
  return true;
}

// T1 Block-2 (weeks 7–11) live back-off recalculation. When the day's top-set
// weight changes, recompute the 85%/90% suggestion for every dayRepMax back-off
// row in the SAME exercise card and refresh its placeholder + source line —
// without a re-render or reload. A row the athlete has already filled is a
// deliberate override and is left untouched. Clearing the top set clears the
// suggestion (restores the row's default ghost) rather than leaving a stale load.
function recalcJtBackoff(exCard) {
  if (!exCard || typeof exCard.querySelector !== 'function') return;
  const topRow = exCard.querySelector('.cockpit-set-row[data-set-role="repmax"]');
  if (!topRow) return;
  const topW = parseFloat(topRow.querySelector('.input-weight-node')?.value);
  const valid = Number.isFinite(topW) && topW > 0;
  const unit = _getState?.()?.settings?.weightUnit === 'lbs' ? 'lbs' : 'kg';
  exCard.querySelectorAll('.cockpit-set-row[data-bo-src="dayRepMax"]').forEach((row) => {
    const wInput = row.querySelector('.input-weight-node');
    if (!wInput) return;
    const pct = parseFloat(row.getAttribute('data-bo-pct'));
    const suggest = valid ? jtBackoffFromTopSet(topW, pct) : null;
    const hasValue = String(wInput.value || '').trim() !== '';
    if (!hasValue) {
      wInput.placeholder = suggest != null ? String(suggest) : (wInput.getAttribute('data-ghost-default') || unit);
    }
    const hintEl = row.querySelector('.set-backoff-hint');
    if (hintEl) hintEl.textContent = suggest != null ? `${pct}% of ${topW}${unit} top set · ${suggest}${unit}` : '';
  });
}

// Ghost targets #4 — accept the coach's suggestion for the whole exercise in one
// tap: fill + complete every incomplete WORKING set from its ghost target,
// reusing the exact one-tap path (PR detection, prescribed-vs-actual capture,
// rest timer, persistence). Warm-ups and already-logged sets are left alone.
export function logAllAtTarget(liftName) {
  const card = document.querySelector(`.cockpit-exercise[data-liftname="${(window.CSS && CSS.escape) ? CSS.escape(liftName) : liftName}"]`);
  if (!card) return;
  let logged = 0;
  let rejected = 0;
  // A batch must not start and restart a group's rest on every row. Log quietly,
  // then start at most ONE rest from the last rest-worthy row (skip drop rows:
  // they never start a rest and must not hide the group rest for the working
  // row before them).
  let lastRestIndex = null;
  Array.from(card.querySelectorAll('.cockpit-set-row')).forEach(row => {
    if (row.classList.contains('is-complete') || row.classList.contains('type-warmup')) return;
    const sIdx = parseInt(row.getAttribute('data-set-index'), 10);
    if (!isNaN(sIdx)) {
      if (executeOneTapQuickLog(row, liftName, sIdx, { suppressRest: true })) {
        logged++;
        if (!row.classList.contains('type-dropset')) lastRestIndex = sIdx;
      } else rejected++;
    }
  });
  if (logged > 0) {
    const appState = _getState();
    const selectedDay = activeWorkoutDay(appState, _getSelectedDay());
    const wk = activeWorkoutWeekKey(appState);
    if (lastRestIndex != null) {
      const stored = appState.weeks?.[wk]?.lifts?.[selectedDay]?.[liftName]?.[lastRestIndex] || {};
      const gymRpeEl = document.getElementById('sessionGymRpeCockpit');
      const setRpe = gymRpeEl && gymRpeEl.value ? parseFloat(gymRpeEl.value) : null;
      const planRest = getProgramById(appState.activeProgramId)?.prescriptions?.[selectedDay]?.[liftName]?.restSec;
      _startRestAfterTickedSet(
        appState, wk, selectedDay, liftName, lastRestIndex, stored,
        stored.type || '', planRest, setRpe,
      );
      syncRestNextSetContext();
    }
    if (_getState?.()?.settings?.haptics !== false) hapticSuccess();
    showToast(rejected
      ? `Logged ${logged} ${plural(logged, 'set')} · ${rejected} ${plural(rejected, 'set')} ${rejected === 1 ? 'needs' : 'need'} valid values`
      : `Logged ${logged} ${plural(logged, 'set')} ✓`);
  } else if (rejected) showToast('No sets logged — enter valid set values first.', true);
}

// UX1: accept the visible exercise-wide suggestion for eligible blank rows.
// This is deliberately NOT completion and NOT a second progression model: the
// values come from the focus block the engine already rendered. It persists the
// draft immediately through the one commit path, never overwrites a typed
// value, and never invents a load for a warm-up, drop, AMRAP, role-specific,
// hold, carry or non-weighted row.
export function applySuggestedLoad(liftName) {
  const card = document.querySelector(`.cockpit-exercise[data-liftname="${(window.CSS && CSS.escape) ? CSS.escape(liftName) : liftName}"]`);
  if (!card) return;
  const useButton = card.querySelector('.cockpit-focus__use');
  const status = card.querySelector('.cockpit-focus__status');
  const weightAttr = useButton?.getAttribute('data-suggest-weight');
  const weight = weightAttr != null && String(weightAttr).trim() !== '' ? parseFloat(weightAttr) : null;
  const reps = parseInt(useButton?.getAttribute('data-suggest-reps') || '', 10);
  const hasWeight = weight != null && Number.isFinite(weight) && weight > 0;
  const hasReps = Number.isFinite(reps) && reps > 0;
  if (!hasWeight && !hasReps) return;

  let filled = 0;
  let eligible = 0;
  let firstRow = null;
  let firstWantsWeight = false;
  card.querySelectorAll('.cockpit-set-row').forEach((row) => {
    const type = row.getAttribute('data-set-type') || (row.classList.contains('type-warmup') ? 'W' : '');
    const role = row.getAttribute('data-set-role') || '';
    const mode = row.getAttribute('data-set-mode') || SET_MODE.REPS;
    const loadMode = row.getAttribute('data-load-mode') || 'weighted';
    const failure = row.getAttribute('data-failure') === '1';
    const completed = row.classList.contains('is-complete') || !!row.querySelector('.gym-check')?.checked;
    const policy = suggestionRowPolicy({ type, role, mode, loadMode, failure, completed });
    const canApplyWeight = hasWeight && policy.weight;
    const canApplyReps = hasReps && policy.reps && mode === SET_MODE.REPS;
    if (!canApplyWeight && !canApplyReps) return;
    eligible += 1;
    if (!firstRow) { firstRow = row; firstWantsWeight = canApplyWeight; }
    const weightInput = row.querySelector('.input-weight-node');
    const valueInput = _setValueInput(row);
    let changed = false;
    if (canApplyWeight && weightInput && !String(weightInput.value || '').trim()) {
      weightInput.value = String(weight);
      weightInput.dispatchEvent(new Event('input', { bubbles: true }));
      changed = true;
    }
    if (canApplyReps && valueInput && !String(valueInput.value || '').trim()) {
      valueInput.value = String(reps);
      valueInput.dispatchEvent(new Event('input', { bubbles: true }));
      changed = true;
    }
    if (changed) filled += 1;
  });

  if (filled > 0) {
    // The ONE draft writer: this persists the accepted values immediately, so a
    // reload before the first tick restores them. It never marks a set complete.
    commitWorkoutUIState();
    syncRestNextSetContext();
  }
  if (status) {
    status.hidden = false;
    const filledWith = hasWeight
      ? `${weight}${_getState?.()?.settings?.weightUnit === 'lbs' ? 'lbs' : 'kg'}`
      : `${reps} ${plural(reps, 'rep')}`;
    status.textContent = filled > 0
      ? `Filled ${filled} ${plural(filled, 'set')} at ${filledWith}. Adjust anything before ticking.`
      : eligible > 0
        ? 'Those sets already have values.'
        : 'Prescribed warm-ups, drop sets and role-specific sets keep their own targets.';
  }
  if (firstRow) {
    const target = firstWantsWeight
      ? firstRow.querySelector('.input-weight-node')
      : firstRow.querySelector('.input-set-value-node');
    target?.focus();
  }
}

// Bring the latest exact exercise performance into the current draft without
// claiming the work is complete. Existing typed values, load modes, set types
// and completion flags are never overwritten.
/**
 * Tapping the PREVIOUS cell of an untouched, uncompleted regular row copies
 * that exact prior set through the one `previousValueFill` owner. Rows that are
 * already edited, completed, special or incompatible return false so the tap
 * still opens the set sheet as before.
 * @param {Element} prevEl
 * @param {string} liftName
 * @param {number} sIdx
 */
function tryApplyPreviousTap(prevEl, liftName, sIdx) {
  const appState = _getState?.();
  if (!appState || !prevEl || !liftName || !Number.isFinite(sIdx)) return false;
  const row = prevEl.closest('.cockpit-set-row');
  if (!row) return false;
  const selectedDay = activeWorkoutDay(appState, _getSelectedDay());
  const wk = activeWorkoutWeekKey(appState);
  const weekData = appState.weeks?.[wk];
  const sets = weekData?.lifts?.[selectedDay]?.[liftName];
  const set = Array.isArray(sets) ? sets[sIdx] : null;
  if (!set || isCompletedSet(set)) return false;
  const weightInput = /** @type {HTMLInputElement|null} */ (row.querySelector('.input-weight-node'));
  const valueInput = /** @type {HTMLInputElement|null} */ (row.querySelector('.input-set-value-node'));
  const hasTyped = !!String(weightInput?.value || '').trim()
    || !!String(valueInput?.value || '').trim()
    || Array.from(row.querySelectorAll('input-side-weight-node, input-side-value-node'))
      .some((input) => !!String(/** @type {HTMLInputElement} */ (input).value || '').trim());
  if (hasTyped) return false;
  const prior = {
    w: prevEl.getAttribute('data-prev-fill-kg') || '',
    r: prevEl.getAttribute('data-prev-fill-r') || '',
    sec: prevEl.getAttribute('data-prev-fill-mode') === SET_MODE.TIME ? prevEl.getAttribute('data-prev-fill-value') || '' : '',
    dist: prevEl.getAttribute('data-prev-fill-mode') === SET_MODE.DISTANCE ? prevEl.getAttribute('data-prev-fill-value') || '' : '',
    assistKg: prevEl.getAttribute('data-prev-fill-assist') || '',
    band: prevEl.getAttribute('data-prev-fill-band') || '',
    bw: prevEl.getAttribute('data-prev-fill-bw') === '1',
    loadMode: prevEl.getAttribute('data-prev-fill-load-mode') || '',
    basis: prevEl.getAttribute('data-prev-fill-basis') || '',
    type: prevEl.getAttribute('data-prev-fill-type') || '',
    mode: prevEl.getAttribute('data-prev-fill-mode') || '',
  };
  const fill = previousValueFill(set, prior, {
    mode: row.getAttribute('data-set-mode') || SET_MODE.REPS,
    loadMode: row.getAttribute('data-load-mode') || resolvedLoadMode(set, liftName, appState),
    basis: row.getAttribute('data-load-basis') || undefined,
    exerciseName: liftName,
    state: appState,
  });
  if (!fill.changed) {
    if (fill.reason === 'malformed' || fill.reason === 'ambiguous-shape') {
      showToast('Previous set was not used — the last record is ambiguous or invalid.', true);
      return true;
    }
    if (fill.reason === 'mode') {
      showToast('Previous set was not used — the set shape changed.', true);
      return true;
    }
    return false;
  }
  if (fill.changes.w != null) {
    set.w = fill.changes.w;
    if (weightInput) weightInput.value = displayWeight(appState, fill.changes.w);
  }
  if (fill.changes.band != null) {
    set.band = fill.changes.band;
    row.dataset.band = fill.changes.band;
  }
  if (fill.changes.assistKg != null) {
    set.assistKg = fill.changes.assistKg;
    row.dataset.assistDefault = fill.changes.assistKg;
    const assistLabel = row.querySelector('.set-entry--readonly .set-load-readonly');
    if (assistLabel) assistLabel.textContent = `Assist ${displayWeight(appState, fill.changes.assistKg)}${weightUnitLabel(appState)}`;
  } else if (fill.changes.band != null && row.getAttribute('data-load-mode') === 'assisted') {
    const assistLabel = row.querySelector('.set-entry--readonly .set-load-readonly');
    if (assistLabel && !set.assistKg) assistLabel.textContent = `Assist · ${fill.changes.band}`;
  }
  if (fill.changes.r != null) {
    set.r = fill.changes.r;
    if (valueInput) valueInput.value = fill.changes.r;
  }
  if (fill.changes.sec != null) {
    set.sec = fill.changes.sec;
    if (valueInput) valueInput.value = formatDuration(fill.changes.sec);
  }
  if (fill.changes.dist != null) {
    set.dist = fill.changes.dist;
    if (valueInput) valueInput.value = formatDistance(fill.changes.dist);
  }
  markSessionInProgress(weekData, selectedDay);
  try { refreshCockpitActiveStats(); } catch (_) { /* summary refresh is best effort */ }
  syncRestNextSetContext();
  try {
    const saved = _saveState(true);
    if (saved && typeof saved.then === 'function') {
      void saved.catch((error) => console.warn('Previous tap save failed:', error));
    }
  } catch (error) { console.warn('Previous tap save failed:', error); }
  showToast(`Set ${sIdx + 1} filled from last time`);
  return true;
}

export async function usePreviousValues(liftName) {
  const appState = _getState();
  const selectedDay = activeWorkoutDay(appState, _getSelectedDay());
  const wk = activeWorkoutWeekKey(appState);
  const sets = appState.weeks?.[wk]?.lifts?.[selectedDay]?.[liftName];
  const card = document.querySelector(`.cockpit-exercise[data-liftname="${(window.CSS && CSS.escape) ? CSS.escape(liftName) : liftName}"]`);
  if (!Array.isArray(sets) || !card) return;
  const previous = exerciseLoggerHistory(appState, liftName, {
    weekKey: wk, day: selectedDay,
    beforeDate: appState.weeks?.[wk]?.dates?.[selectedDay] || dateKey(),
    scope: appState.settings?.previousValuesScope === 'program' ? 'program' : 'all',
    setupId: resolveExerciseSetupContext(appState, liftName).id,
    equipmentProfileId: sessionEquipmentProfileId(appState, wk, selectedDay),
  }).latest?.workingSets || [];
  let previousIndex = 0;
  let filled = 0;
  let blocked = null;
  sets.forEach((set, setIndex) => {
    if (isWarmupSet(set)) return;
    const prior = previous[previousIndex++];
    if (!prior) return;
    const row = card.querySelector(`.cockpit-set-row[data-set-index="${setIndex}"]`);
    if (!row) return;
    const weightInput = row.querySelector('.input-weight-node');
    const valueInput = _setValueInput(row);
    const fillOptions = {
      mode: row.getAttribute('data-set-mode') || SET_MODE.REPS,
      loadMode: row.getAttribute('data-load-mode') || resolvedLoadMode(set, liftName, appState),
      basis: row.getAttribute('data-load-basis') || undefined,
      exerciseName: liftName,
      state: appState,
    };
    const fill = previousValueFill(set, prior, fillOptions);
    if (!fill.changed) {
      if (!blocked && (fill.reason === 'malformed' || fill.reason === 'ambiguous-shape' || fill.reason === 'mode')) {
        blocked = fill.reason;
      }
      return;
    }
    if (fill.changes.w != null) {
      set.w = fill.changes.w;
      if (weightInput) weightInput.value = displayWeight(appState, fill.changes.w);
    }
    if (fill.changes.band != null) {
      set.band = fill.changes.band;
      row.dataset.band = fill.changes.band;
    }
    if (fill.changes.assistKg != null) {
      set.assistKg = fill.changes.assistKg;
      row.dataset.assistDefault = fill.changes.assistKg;
      const assistLabel = row.querySelector('.set-entry--readonly .set-load-readonly');
      if (assistLabel) {
        assistLabel.textContent = `Assist ${displayWeight(appState, fill.changes.assistKg)}${weightUnitLabel(appState)}`;
      }
    } else if (fill.changes.band != null && fillOptions.loadMode === 'assisted') {
      const assistLabel = row.querySelector('.set-entry--readonly .set-load-readonly');
      if (assistLabel && !set.assistKg) assistLabel.textContent = `Assist · ${fill.changes.band}`;
    }
    if (fill.changes.r != null) {
      set.r = fill.changes.r;
      if (valueInput) valueInput.value = fill.changes.r;
    }
    if (fill.changes.sec != null) {
      set.sec = fill.changes.sec;
      if (valueInput) valueInput.value = formatDuration(fill.changes.sec);
    }
    if (fill.changes.dist != null) {
      set.dist = fill.changes.dist;
      if (valueInput) valueInput.value = formatDistance(fill.changes.dist);
    }
    filled++;
  });
  syncRestNextSetContext();
  if (!filled) {
    if (blocked === 'malformed' || blocked === 'ambiguous-shape') {
      showToast('Previous values were not used — the last record is ambiguous or invalid.', true);
    } else if (blocked === 'mode') {
      showToast('Previous values were not used — the set shape changed.', true);
    } else {
      showToast('Current values already filled');
    }
    return;
  }
  markSessionInProgress(appState.weeks[wk], selectedDay);
  let saved = false;
  try { saved = await _saveState(true); } catch (error) { console.warn('Previous values save failed:', error); }
  if (saved === false) {
    // The filled values stay visible as an unsaved draft. Do not claim they
    // reached storage; the existing persistence failure notice already explains
    // the device/mirror state, and the next successful write can recover them.
    showToast('Previous values are filled but not saved on this device yet. Export a backup before closing.', true);
    return;
  }
  showToast(`Previous values added to ${filled} ${filled === 1 ? 'set' : 'sets'}`);
}

export function updateInputState(inputNode) {
  if (!inputNode) return;
  const appState = _getState();
  const selectedDay = activeWorkoutDay(appState, _getSelectedDay());
  const wk = activeWorkoutWeekKey(appState);
  const exCard = inputNode.closest('.cockpit-exercise');
  if (!exCard) return;
  
  const liftName = exCard.getAttribute('data-liftname');
  const row = inputNode.closest('.cockpit-set-row');
  if (!row) return;
  
  const sIdx = Array.from(exCard.querySelectorAll('.cockpit-set-row')).indexOf(row);

  // Also cleared live on `input` (see the document input listener); repeated
  // here so a programmatic value change that only fires `change` clears it too.
  setRowMessage(row, null);

  if (!appState.weeks[wk].lifts[selectedDay]) appState.weeks[wk].lifts[selectedDay] = {};
  if (!appState.weeks[wk].lifts[selectedDay][liftName]) appState.weeks[wk].lifts[selectedDay][liftName] = [];
  if (!appState.weeks[wk].lifts[selectedDay][liftName][sIdx]) {
    appState.weeks[wk].lifts[selectedDay][liftName][sIdx] = { w: '', r: '', c: false };
  }

  // E5 — capture the prescribed target (ghost placeholder) alongside the actual,
  // additively, so a manually-typed set still records what it was measured against.
  const setObj = appState.weeks[wk].lifts[selectedDay][liftName][sIdx];
  markSessionInProgress(appState.weeks[wk], selectedDay);
  const isRepInput = inputNode.classList.contains('input-reps-node');
  const ph = isRepInput
    ? _prescribedRepGoal(inputNode)
    : _numericPlaceholder(inputNode);
  if (inputNode.classList.contains('input-weight-node')) {
    setObj.w = storedWeightFromInput(appState, inputNode.value);
    if (ph != null && setObj.tw == null) setObj.tw = storedWeightFromInput(appState, ph);
    // Opt-in auto ramp: after the first working weight is entered, add an
    // editable ladder above it once. The liftMeta stamp means deleting a
    // warm-up does not bring it back on the next edit.
    const rampExercise = resolveExercise(liftName);
    const rampEquipment = rampExercise?.equipment || [];
    const isBarbellLift = rampEquipment.includes('barbell');
    // Dumbbells have no bar to subtract, so they ramp on the owned ladder
    // instead. An unconfigured ladder yields no ramp rather than inventing
    // weights the athlete does not own.
    const isDumbbellLift = !isBarbellLift && rampEquipment.includes('dumbbells');
    if (shouldAutoWarmup(appState, liftName) && (isBarbellLift || isDumbbellLift)) {
      const sets = appState.weeks[wk].lifts[selectedDay][liftName];
      const firstWorking = sets.findIndex((set) => !isWarmupSet(set));
      if (sIdx === firstWorking) {
        const unit = appState.settings?.weightUnit || 'kg';
        const setup = isBarbellLift
          ? getActivePlateSetup(appState, unit)
          : {
            dumbbells: getActiveDumbbells(appState, unit),
            basis: setObj.basis || preferredLoadBasis(appState, liftName),
          };
        if (addWarmupRamp(appState.weeks[wk], selectedDay, liftName, inputNode.value, {
          ...setup, unit, rungs: rampSetsFor(rampExercise),
        })) {
          _saveState(true);
          renderWorkout();
          return;
        }
      }
    }
  } else if (inputNode.classList.contains('input-time-node')) {
    const seconds = parseDuration(inputNode.value);
    setObj.sec = inputNode.value.trim() === '' ? '' : (seconds != null ? seconds : setObj.sec);
  } else if (inputNode.classList.contains('input-dist-node')) {
    setObj.dist = inputNode.value;
  } else {
    setObj.r = inputNode.value;
    if (ph != null && setObj.tr == null) setObj.tr = ph;
  }
  // A COMPLETED row can still be corrected. `updateInputState` is driven by
  // `change`/blur, not by every keystroke, so this re-evaluation costs one
  // history scan when the athlete leaves the field — not one per typed digit.
  // Tick, quick-log and log-all stay immediate (they pass `justTicked`).
  if (isCompletedSet(setObj)) {
    // A completed row can still be corrected. Change/blur is the right moment
    // to re-run the SAME verdict the tick used: a set edited to 0 reps, a blank
    // hold or a negative weight must not stay ticked while analytics drop it.
    const weightInput = row.querySelector('.input-weight-node');
    const valueInput = row.querySelector('.input-set-value-node');
    const verdict = validateSetEntry({
      weight: weightInput?.value ?? '',
      value: valueInput?.value ?? '',
      mode: setObj.mode || SET_MODE.REPS,
      loadMode: row.dataset.loadMode || 'weighted',
    });
    if (!verdict.ok) {
      setObj.c = false;
      // An invalid correction unticks the row; its setup stamp belongs to the
      // withdrawn completion and must not pin a later tick to the old setup.
      if (setObj.setupId) delete setObj.setupId;
      row.classList.remove('is-complete');
      const tick = row.querySelector('.gym-check');
      if (tick) tick.checked = false;
      // The withdrawn entry also withdraws its comparison and PR claim. The
      // row is no longer completed evidence, so no trophy may survive it.
      row.querySelector('.set-cmp')?.remove();
      clearSetPR(row, setObj);
      setRowMessage(row, primarySetEntryMessage(verdict));
      _saveState(true);
      // A corrected completed set is no longer completed. Every completion
      // surface must follow the authoritative state, not the stale check mark:
      // card count, session count, rail, outline, completed styling and the
      // next-set cue all come from the same refresh path.
      try { evaluateAccordionAutoFlowTransitions(); } catch (e) { console.warn(e); }
      try { refreshCockpitActiveStats(); } catch (e) { console.warn(e); }
      return;
    }
    detectSetPR(row, liftName, sIdx, setObj, appState, wk, selectedDay);
  }
  // High-frequency keystroke path: debounce the local write instead of
  // serialising the whole state on every digit. Set-completion, quick-log and
  // finish still persist immediately (they use _saveState). A backgrounded app
  // flushes any pending write (state.js pagehide/visibilitychange).
  _scheduleSave();
  // The next row may be the one being edited; keep the rest dock's target in
  // step with the committed field values.
  syncRestNextSetContext();
  // A corrected completed set changes live volume/PR surfaces immediately;
  // waiting for the next tick would leave the cockpit showing stale totals.
  try { refreshCockpitActiveStats(); } catch (e) { console.warn(e); }
}

/** Read side fields from one expanded L/R row without inventing unentered work. */
function _readIndependentSidesFromRow(row, appState, mode, storedSet) {
  const sides = {};
  for (const key of ['left', 'right']) {
    const existing = storedSet?.sides?.[key] && typeof storedSet.sides[key] === 'object'
      ? { ...storedSet.sides[key] } : {};
    const wIn = /** @type {HTMLInputElement|null} */ (row.querySelector(`.input-side-weight-node[data-side="${key}"]`));
    const vIn = /** @type {HTMLInputElement|null} */ (row.querySelector(`.input-side-value-node[data-side="${key}"]`));
    const cIn = /** @type {HTMLInputElement|null} */ (row.querySelector(`.side-check[data-side="${key}"]`));
    if (wIn) {
      const displayed = wIn.getAttribute('data-display-value');
      if (shouldCommitEnteredWeight({ entered: wIn.value, displayed, hasStoredWeight: String(existing.w ?? '').trim() !== '' })) {
        const clean = String(wIn.value ?? '').trim();
        existing.w = clean === '' ? '' : storedWeightFromInput(appState, wIn.value);
      }
    }
    if (vIn) {
      if (mode === SET_MODE.TIME) {
        const text = String(vIn.value ?? '').trim();
        existing.sec = text === '' ? '' : (parseDuration(text) ?? '');
      } else if (mode === SET_MODE.DISTANCE) {
        const text = String(vIn.value ?? '').trim();
        existing.dist = text === '' ? '' : (parseFloat(text) || '');
      } else {
        existing.r = String(vIn.value ?? '').trim();
      }
    }
    if (cIn) {
      if (cIn.checked) existing.c = true;
      else delete existing.c;
    }
    const hasSide = Object.keys(existing).some((field) => {
      if (field === 'c') return isCompletedSet(existing);
      if (field === 'rir' || field === 'rpe' || field === 'failure') return existing[field] != null;
      return String(existing[field] ?? '').trim() !== '' || Number(existing[field]) > 0;
    });
    if (hasSide || Object.keys(existing).length) sides[key] = existing;
  }
  return sides;
}

/** Complete/withdraw one side of an expanded independent L/R set (WLC-03). */
export async function toggleIndependentSideCheck(sideCheckbox) {
  if (!sideCheckbox) return false;
  const row = sideCheckbox.closest('.cockpit-set-row');
  const card = sideCheckbox.closest('.cockpit-exercise');
  if (!row || !card) return false;
  const side = sideCheckbox.getAttribute('data-side') || '';
  const baseKey = _completionKeyForRow(row);
  const sideKeyGuard = baseKey ? `${baseKey}|side:${side}` : '';
  if (sideKeyGuard && _setCompletionInFlight.has(sideKeyGuard)) return false;
  if (sideKeyGuard) _setCompletionInFlight.add(sideKeyGuard);
  try { return await _toggleIndependentSideCheckBody(sideCheckbox, { row, card, side }); }
  finally { if (sideKeyGuard) _setCompletionInFlight.delete(sideKeyGuard); }
}
async function _toggleIndependentSideCheckBody(sideCheckbox, { row, card, side }) {
  const liftName = card.getAttribute('data-liftname');
  const appState = _getState();
  if (_workoutPausedNow(appState)) {
    sideCheckbox.checked = false;
    setRowMessage(row, { level: 'warning', text: 'Resume the workout to log sets.' });
    return false;
  }
  const selectedDay = activeWorkoutDay(appState, _getSelectedDay());
  const weekKey = activeWorkoutWeekKey(appState);
  const sets = appState.weeks?.[weekKey]?.lifts?.[selectedDay]?.[liftName];
  const setIndex = Array.from(card.querySelectorAll('.cockpit-set-row')).indexOf(row);
  const storedSet = sets?.[setIndex];
  const sideKey = sideCheckbox.getAttribute('data-side');
  if (!storedSet || (sideKey !== 'left' && sideKey !== 'right')) {
    sideCheckbox.checked = false;
    return false;
  }
  const mode = row.getAttribute('data-set-mode') || SET_MODE.REPS;
  const rowLoadMode = row.getAttribute('data-load-mode') || 'weighted';
  if (sideCheckbox.checked) {
    const wRaw = /** @type {HTMLInputElement|null} */ (row.querySelector(`.input-side-weight-node[data-side="${sideKey}"]`))?.value ?? '';
    const vRaw = /** @type {HTMLInputElement|null} */ (row.querySelector(`.input-side-value-node[data-side="${sideKey}"]`))?.value ?? '';
    const verdict = validateSetEntry({ weight: wRaw, value: vRaw, mode, loadMode: rowLoadMode });
    if (!verdict.ok) {
      sideCheckbox.checked = false;
      setRowMessage(row, primarySetEntryMessage(verdict));
      const focusEl = row.querySelector(`.input-side-weight-node[data-side="${sideKey}"], .input-side-value-node[data-side="${sideKey}"]`);
      if (focusEl instanceof HTMLElement) focusEl.focus();
      return false;
    }
    setRowMessage(row, primarySetEntryMessage(verdict));
    markSessionInProgress(appState.weeks?.[weekKey], selectedDay);
    if (!appState.weeks[weekKey].dates) appState.weeks[weekKey].dates = {};
    if (!appState.weeks[weekKey].dates[selectedDay]) appState.weeks[weekKey].dates[selectedDay] = dateKey();
  }
  const sides = _readIndependentSidesFromRow(row, appState, mode, storedSet);
  if (sideCheckbox.checked) sides[sideKey] = { ...(sides[sideKey] || {}), c: true };
  storedSet.sides = sides;
  storedSet.loadModel = { ...(storedSet.loadModel || {}), sideLogging: 'independent' };
  storedSet.mode = mode;
  const leftDone = isCompletedSet(sides.left);
  const rightDone = isCompletedSet(sides.right);
  const anyDone = leftDone || rightDone;
  const bothDone = leftDone && rightDone;
  storedSet.c = bothDone;
  if (anyDone) {
    Object.assign(storedSet, stampCompletedSet(storedSet, liftName, appState));
    if (!(Number.isFinite(Number(storedSet.completedAt)) && Number(storedSet.completedAt) > 0)) storedSet.completedAt = Date.now();
    if (bothDone) stampSetExerciseSetup(storedSet, liftName, appState);
  } else {
    delete storedSet.calcVersion;
    delete storedSet.calc;
  }
  let saved = true;
  try {
    const result = await _saveState(true);
    saved = result !== false;
  } catch (error) {
    console.warn('Side save failed:', error);
    saved = false;
  }
  if (!saved) {
    clearPRAnnouncements();
    return false;
  }
  const sideRow = row.querySelector(`.set-side-row[data-side-row="${sideKey}"]`);
  sideRow?.classList.toggle('is-complete', sideCheckbox.checked);
  row.classList.toggle('is-complete', bothDone);
  row.classList.toggle('has-partial-side', anyDone && !bothDone);
  if (anyDone) {
    detectSetPR(row, liftName, setIndex, { ...storedSet, c: true }, appState, weekKey, selectedDay, { justTicked: bothDone });
  } else {
    clearSetPR(row, storedSet);
  }
  if (bothDone && sideCheckbox.checked) {
    try {
      const planRest = getProgramById(appState.activeProgramId)?.prescriptions?.[selectedDay]?.[liftName]?.restSec;
      const setRpe = (() => {
        const el = document.getElementById('sessionGymRpeCockpit');
        return el && el.value ? parseFloat(el.value) : null;
      })();
      _startRestAfterTickedSet(appState, weekKey, selectedDay, liftName, setIndex, storedSet, storedSet.type || '', planRest, setRpe);
    } catch (error) { console.warn('Rest after independent side failed:', error); }
  }
  try { evaluateAccordionAutoFlowTransitions(); } catch (_) { /* best effort */ }
  refreshCockpitActiveStats();
  refreshCardProgress();
  refreshNextSetState();
  return true;
}

export function applyWorkoutInputsToState() {
  // The cockpit can be hidden behind the Train landing. Its blank scaffolding
  // must never be committed as a draft — doing so marked the day in_progress
  // before the athlete had started it.
  const cockpit = typeof document !== 'undefined' ? document.getElementById('trainCockpit') : null;
  if (cockpit && cockpit.hidden) return true;
  const appState = _getState();
  const selectedDay = activeWorkoutDay(appState, _getSelectedDay());
  const wk = activeWorkoutWeekKey(appState);
  const weekData = appState.weeks[wk];

  commitRunLogging({ appState, weekData, selectedDay });

  if (!weekData.gymStats) weekData.gymStats = {};
  const gTimeEl = document.getElementById('gymInputTime');
  const gAvgHREl = document.getElementById('gymInputAvgHR');
  const gMaxHREl = document.getElementById('gymInputMaxHR');
  const gCalsEl = document.getElementById('gymInputCals');

  if (gTimeEl && gTimeEl.offsetParent !== null) {
    // Spread existing so .FIT-imported extras (trainingEffect, anaerobicTE,
    // gymSets) survive — they have no inputs here and would otherwise be wiped.
    const existingGym = weekData.gymStats[selectedDay] || {};
    weekData.gymStats[selectedDay] = {
        ...existingGym,
        time: gTimeEl.value,
        avgHR: gAvgHREl ? gAvgHREl.value : '',
        maxHR: gMaxHREl ? gMaxHREl.value : '',
        cals: gCalsEl ? gCalsEl.value : ''
    };
  }

  const notesEl = document.getElementById('sessionNotesInput');
  const rpeGymEl = document.getElementById('sessionGymRpeCockpit');

  if (notesEl && notesEl.offsetParent !== null) weekData.notes[selectedDay] = notesEl.value;
  
  if (rpeGymEl && rpeGymEl.offsetParent !== null) {
    if (!weekData.gymRpe) weekData.gymRpe = {};
    weekData.gymRpe[selectedDay] = rpeGymEl.value;
  }

  const targetCardContainer = document.getElementById('cockpitExercisesContainer');
  if (targetCardContainer) {
    targetCardContainer.querySelectorAll('.cockpit-exercise').forEach(exCard => {
      const liftName = exCard.getAttribute('data-liftname');
      const exModel = loadModelForExercise(liftName, appState);
      exCard.querySelectorAll('.cockpit-set-row').forEach((row, idx) => {
        if (appState.weeks[wk].lifts[selectedDay]?.[liftName]?.[idx]) {
          const wIn = row.querySelector('.input-weight-node');
          const valueIn = _setValueInput(row);
          const cIn = row.querySelector('.gym-check');
          const mode = row.getAttribute('data-set-mode') || SET_MODE.REPS;
          
          const storedSet = appState.weeks[wk].lifts[selectedDay][liftName][idx];
          const wasCompleted = isCompletedSet(storedSet);
          if (row.classList.contains('is-independent-sides')) {
            const indepMode = row.getAttribute('data-set-mode') || SET_MODE.REPS;
            const sides = _readIndependentSidesFromRow(row, appState, indepMode, storedSet);
            const hasAnySide = Object.keys(sides).length > 0
              || Array.from(row.querySelectorAll('.side-check')).some((box) => box.checked)
              || Array.from(row.querySelectorAll('.input-side-value-node, .input-side-weight-node')).some((input) => String(input.value || '').trim() !== '');
            if (hasAnySide || storedSet.sides) {
              storedSet.sides = sides;
              storedSet.loadModel = { ...(storedSet.loadModel || {}), sideLogging: 'independent' };
              storedSet.mode = indepMode;
            }
            const leftDone = isCompletedSet(sides.left);
            const rightDone = isCompletedSet(sides.right);
            const anyDone = leftDone || rightDone;
            const bothDone = leftDone && rightDone;
            if (hasAnySide || wasCompleted) storedSet.c = bothDone;
            if (anyDone) {
              Object.assign(storedSet, stampCompletedSet(storedSet, liftName, appState));
              if (!(Number.isFinite(Number(storedSet.completedAt)) && Number(storedSet.completedAt) > 0)) storedSet.completedAt = Date.now();
              if (bothDone) stampSetExerciseSetup(storedSet, liftName, appState);
            } else if (!anyDone && wasCompleted) {
              delete storedSet.completedAt;
            }
            return;
          }
          const rowLoadMode = row.getAttribute('data-load-mode');
          const rowBand = row.dataset?.band || '';
          const rowAssistDefault = row.dataset?.assistDefault || '';
          // Do not persist the bodyweight/assisted DISPLAY prefill on a blank,
          // unticked row. It is the athlete's mass shown as a convenience, not
          // an entered load, and writing it made opening a workout look like a
          // draft (and marked the session in_progress).
          const hasValue = String(valueIn?.value ?? '').trim() !== '';
          const hasStoredWeight = String(storedSet.w ?? '').trim() !== '';
          const isTicked = !!cIn?.checked;
          const displayed = wIn?.getAttribute('data-display-value');
          const enteredWeight = String(wIn?.value ?? '').trim();
          // A deliberately entered load is a draft even when reps are blank
          // (for example accepting 60 kg for an 8–12 rep range). The unedited
          // bodyweight/assisted display prefill is not an entered load.
          const hasEditedWeight = enteredWeight !== '' && enteredWeight !== String(displayed ?? '').trim();
          const hasDraft = isTicked || hasValue || hasStoredWeight || hasEditedWeight;
          if (wIn && hasDraft) {
            // An untouched field still shows the stored value; re-parsing that
            // display string would rewrite e.g. 100 kg as 100.02 kg on every tick.
            if (shouldCommitEnteredWeight({ entered: wIn.value, displayed, hasStoredWeight })) {
              storedSet.w = storedWeightFromInput(appState, wIn.value);
            }
          }
          // A blank Band-default row shows the configured band weight in the
          // display unit. Keep its canonical stored value instead of round-tripping
          // the rounded display number back through pounds.
          if (hasDraft && rowLoadMode === 'banded' && rowBand && !hasStoredWeight
            && enteredWeight !== '' && enteredWeight === String(displayed ?? '').trim()) {
            storedSet.w = String(effectiveBandWeights(appState)[rowBand] ?? '');
          }
          const hadStoredValue = storedSet.sec != null || storedSet.dist != null || String(storedSet.r ?? '').trim() !== '';
          if (valueIn && (isTicked || hasValue || hadStoredValue)) {
            if (mode === SET_MODE.TIME) {
              // Clearing the field clears the stored hold; invalid partial text
              // is not committed (the tick is refused until it parses).
              storedSet.sec = parseDuration(valueIn.value) ?? '';
            } else if (mode === SET_MODE.DISTANCE) {
              storedSet.dist = valueIn.value.trim() === '' ? '' : (parseFloat(valueIn.value) || '');
            } else {
              storedSet.r = valueIn.value;
            }
          }
          // Persist the shape only once there is real user data, so a blank
          // scaffold row stays untouched for the prescription reconciler.
          if (isTicked || hasValue || hasEditedWeight) storedSet.mode = mode;
          if (cIn) storedSet.c = cIn.checked;
          // Stamp the dumbbell basis only once there is real user data. A blank
          // scaffold row must not gain `basis` and stop being recognised as
          // untouched by the prescription reconciler.
          const rowBasis = row.getAttribute('data-load-basis');
          if (rowBasis && hasDraft) storedSet.basis = rowBasis;
          // Stamp a non-weighted default only once real work exists. The row's
          // effective load already reflects it; this keeps the set's stored
          // meaning explicit instead of re-inferring it on every reader.
          if (rowLoadMode && rowLoadMode !== 'weighted' && !storedSet.loadMode
            && !storedSet.bw && !storedSet.band && hasDraft) {
            storedSet.loadMode = rowLoadMode;
            if (rowLoadMode === 'bodyweight') storedSet.bw = true;
            else if (rowLoadMode === 'assisted') {
              if (rowBand) storedSet.band = rowBand;
            } else storedSet.band = storedSet.band || rowBand || 'M';
          }
          if (hasDraft && rowLoadMode === 'assisted' && !storedSet.assistKg && rowAssistDefault) {
            storedSet.assistKg = rowAssistDefault;
          }
          if (hasDraft && rowLoadMode === 'weighted' && !storedSet.loadMode
            && exModel.loadClass !== 'external-load') {
            storedSet.loadMode = 'weighted';
          }
          // Bodyweight/assisted rows never keep the old display-only body-mass
          // prefill as their entered load. Historical completed rows are already
          // protected by `wasCompleted` and are never rewritten here.
          if (!wasCompleted && (rowLoadMode === 'bodyweight' || rowLoadMode === 'assisted')) {
            storedSet.w = '';
          }
          // Freeze the canonical snapshot for a newly completed bodyweight-class
          // set (including added resistance, band-resisted and assisted modes),
          // never rewriting historical completed records that happen to be on screen.
          // Every newly completed row freezes its semantic calculation snapshot
          // (metadata/preferences may later change without reinterpreting it).
          if (!wasCompleted && isCompletedSet(storedSet)) {
            Object.assign(storedSet, stampCompletedSet(storedSet, liftName, appState));
            storedSet.completedAt = Date.now();
          } else if (!isCompletedSet(storedSet) && storedSet.completedAt != null) {
            delete storedSet.completedAt;
          }
          if (!wasCompleted && isCompletedSet(storedSet)) {
            stampSetExerciseSetup(storedSet, liftName, appState);
          } else if (wasCompleted && !isCompletedSet(storedSet) && storedSet.setupId) {
            // Withdrawing a ticked row withdraws its setup stamp too, so a
            // later completion records whatever setup is active then.
            delete storedSet.setupId;
          }
          // Structured segments (0.41): each segment logs its own values once
          // under one parent set-equivalent. Blank segments stay uncompleted.
          const segRows = row.querySelectorAll('.set-segments-block .set-segment-row');
          if (segRows.length) {
            const previousSegments = Array.isArray(storedSet.segments) ? storedSet.segments : [];
            const targetSegments = Array.isArray(storedSet.targetSegments) ? storedSet.targetSegments : [];
            const segMode = row.getAttribute('data-set-mode') || SET_MODE.REPS;
            const nextSegments = [];
            segRows.forEach((segRow, segIndex) => {
              const idx = Number(segRow.getAttribute('data-segment-row') ?? segIndex);
              const prior = previousSegments[idx] && typeof previousSegments[idx] === 'object' ? previousSegments[idx] : {};
              const wSeg = segRow.querySelector('.input-seg-weight-node');
              const vSeg = segRow.querySelector('.input-seg-value-node');
              const wText = String(wSeg?.value ?? '').trim();
              const vText = String(vSeg?.value ?? '').trim();
              const target = targetSegments[idx] || {};
              const nextSeg = {
                ...prior,
                order: idx,
                segmentId: target.segmentId || prior.segmentId || null,
                kind: target.kind || prior.kind || 'drop',
              };
              if (wText !== '') {
                if (wSeg.getAttribute('data-display-value') !== wSeg.value) {
                  nextSeg.w = storedWeightFromInput(appState, wSeg.value);
                  wSeg.setAttribute('data-display-value', wSeg.value);
                }
              } else delete nextSeg.w;
              if (vText !== '') {
                if (segMode === SET_MODE.TIME) nextSeg.sec = parseDuration(vText) ?? vText;
                else if (segMode === SET_MODE.DISTANCE) nextSeg.dist = parseFloat(vText) || '';
                else nextSeg.r = vText;
              } else { delete nextSeg.r; delete nextSeg.sec; delete nextSeg.dist; }
              const hasValue = String(nextSeg.r ?? nextSeg.sec ?? nextSeg.dist ?? '').trim() !== '';
              nextSeg.c = hasValue;
              nextSegments.push(nextSeg);
            });
            // A ticked structured row with no segment values treats the parent
            // row's entered values as its primary (first) segment.
            if (isCompletedSet(storedSet) && nextSegments.length && !nextSegments.some((seg) => seg.c)) {
              const first = nextSegments[0];
              if (segMode === SET_MODE.TIME) first.sec = storedSet.sec;
              else if (segMode === SET_MODE.DISTANCE) first.dist = storedSet.dist;
              else first.r = storedSet.r;
              if (storedSet.w !== undefined && String(storedSet.w).trim() !== '') first.w = storedSet.w;
              first.c = true;
            }
            storedSet.segments = nextSegments;
          }
          // PR stamps are written by detectSetPR (shape-aware, with `prKind`)
          // and cleared there when a corrected set no longer earns one. Copying
          // the row's class here used to persist a stale badge forever.
        }
      });
    });
  }
  _ensureWorkoutDateStamp(appState, wk, selectedDay);
  if (hasDayWorkoutDraft(weekData, selectedDay)) {
    markSessionInProgress(weekData, selectedDay);
    try {
      beginCanonicalSession(appState, {
        weekKey: wk, dayKey: selectedDay,
        program: getProgramById(appState.activeProgramId),
        sessionDate: weekData.dates?.[selectedDay],
      });
      syncCanonicalSession(appState, { weekKey: wk, dayKey: selectedDay });
    } catch (error) { console.warn('Canonical session sync failed:', error); }
  }
  try { updateExercisePRs(); } catch(e) { console.warn(e); }
  return { appState, wk, selectedDay };
}

export function commitWorkoutUIState() {
  _cancelDraftAutosave();
  applyWorkoutInputsToState();
  const result = _saveState(true);
  // Segment/side/field commits can change completed-set volume, achieved
  // summaries and card counts without a structural re-render. Recompute the
  // same dependent summaries the tick path uses so nothing stays stale.
  try { evaluateAccordionAutoFlowTransitions(); } catch (error) { console.warn(error); }
  try { refreshCockpitActiveStats(); } catch (error) { console.warn(error); }
  return result;
}

export function updateExercisePRs() {
  const appState = _getState();
  if (!appState.exerciseStats) appState.exerciseStats = {};
  computeExercisePRs(appState, appState.exerciseStats);
}

/**
 * The next unticked set in the same exercise, focusing its weight field. A
 * typed-but-unticked row is the next row, never skipped. Warm-up rows are
 * included: they are still work the athlete may want to log.
 * @param {Element|null} row
 * @returns {Element|null} the row that received focus
 */
function focusNextSetRow(row) {
  const card = row?.closest?.('.cockpit-exercise');
  if (!card) return null;
  const rows = Array.from(card.querySelectorAll('.cockpit-set-row'));
  const start = rows.indexOf(row);
  if (start < 0) return null;
  for (let i = start + 1; i < rows.length; i++) {
    const next = rows[i];
    if (next.querySelector('.gym-check')?.checked) continue;
    const input = next.querySelector('.input-weight-node, .input-set-value-node, .input-side-weight-node, .input-side-value-node');
    if (input && !input.disabled) {
      input.focus();
      try { input.select(); } catch (_) {}
      return next;
    }
  }
  return null;
}

// UX4: after Skip hides the dock, focus must land somewhere useful rather than
// on the body. Prefer the next editable set, then the last completed tick, then
// Finish — the same order the dock's own controls use.
export function restoreWorkoutFocusAfterRestDismiss() {
  const card = document.querySelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)');
  if (card) {
    const rows = Array.from(card.querySelectorAll('.cockpit-set-row'));
    for (const row of rows) {
      const input = row.querySelector('.input-weight-node, .input-set-value-node');
      if (input && !input.disabled && !row.querySelector('.gym-check')?.checked) {
        input.focus();
        try { input.select(); } catch (_) {}
        return 'next';
      }
    }
    const completed = rows.filter((row) => row.querySelector('.gym-check')?.checked).pop();
    if (completed) {
      completed.querySelector('.gym-check')?.focus();
      return 'completed';
    }
  }
  const finish = document.querySelector('#cockpitActiveHead [data-action="open-finish-modal"]')
    || document.querySelector('[data-action="open-finish-modal"]');
  if (finish) {
    finish.focus();
    return 'finish';
  }
  return null;
}

// UX4: the rest dock is fixed above the nav, so the browser's default focus
// scroll can stop behind it. Reveal the complete target row with the smallest
// scroll correction that works; if the row is taller than the clear area,
// reveal the focused control instead.
let _restRevealFrame = null;

function _workoutClearBounds() {
  syncCockpitStickyMetrics();
  const sticky = document.querySelector('.cockpit-session-active .cockpit-active-sticky');
  const dock = document.getElementById('cockpitTimerBar');
  const nav = document.querySelector('.bottom-nav');
  const visual = typeof window !== 'undefined' ? window.visualViewport : null;
  const viewportBottom = visual && Number.isFinite(visual.height)
    ? Math.min(window.innerHeight, visual.height + (visual.offsetTop || 0))
    : window.innerHeight;
  let top = Math.max(0, sticky?.getBoundingClientRect?.().bottom || 0) + 8;
  let bottom = viewportBottom;
  const dockRect = dock?.getBoundingClientRect?.();
  if (dock?.classList?.contains?.('active') && dockRect?.height > 0) {
    bottom = Math.min(bottom, dockRect.top - 8);
  }
  const navRect = nav?.getBoundingClientRect?.();
  if (navRect?.height > 0) bottom = Math.min(bottom, navRect.top - 8);
  return { top, bottom };
}

function _revealWorkoutTargetAfterRest() {
  const dock = document.getElementById('cockpitTimerBar');
  if (!dock?.classList?.contains?.('active')) return;
  const active = document.activeElement;
  const card = active?.closest?.('.cockpit-exercise')
    || document.querySelector('#cockpitExercisesContainer .cockpit-exercise:not(.collapsed)');
  if (!card) return;
  const rows = Array.from(card.querySelectorAll('.cockpit-set-row'));
  let row = active?.closest?.('.cockpit-set-row');
  if (!row || active?.matches?.('.gym-check:checked')) {
    row = rows.find((candidate) => !candidate.querySelector('.gym-check')?.checked)
      || rows.filter((candidate) => candidate.querySelector('.gym-check')?.checked).pop()
      || rows[0];
  }
  if (!row || !row.getBoundingClientRect) return;

  const { top, bottom } = _workoutClearBounds();
  if (bottom <= top) return;
  const rowRect = row.getBoundingClientRect();
  const rowHeight = rowRect.height || 0;
  let delta = 0;
  if (rowHeight > 0 && rowHeight <= bottom - top) {
    if (rowRect.top < top) delta = rowRect.top - top;
    else if (rowRect.bottom > bottom) delta = rowRect.bottom - bottom;
  } else {
    const focus = active?.closest?.('.cockpit-set-row') === row
      ? active
      : row.querySelector('.input-weight-node, .input-set-value-node, .gym-check');
    const focusRect = focus?.getBoundingClientRect?.();
    if (!focusRect) return;
    if (focusRect.top < top) delta = focusRect.top - top;
    else if (focusRect.bottom > bottom) delta = focusRect.bottom - bottom;
  }
  // Programmatic rest-dock clearance must not stop with the active card's
  // heading half-hidden behind the sticky band. When scrolling up would leave
  // part of the header intersecting that band, snap the whole header cleanly
  // above it (keeping the target row below the band) so only card content
  // shows under the opaque sticky chrome.
  if (delta > 0) {
    const stickyRect = document.querySelector('.cockpit-session-active .cockpit-active-sticky')?.getBoundingClientRect?.();
    const headerRect = card.querySelector('.cockpit-header')?.getBoundingClientRect?.();
    const cardRect = card.getBoundingClientRect?.();
    const stickyBottom = Math.max(0, stickyRect?.bottom || 0);
    if (stickyRect && headerRect && cardRect && stickyBottom > 0) {
      const cardTopAfter = cardRect.top - delta;
      const headerBottomAfter = headerRect.bottom - delta;
      if (headerBottomAfter > stickyBottom + 1 && cardTopAfter < stickyBottom - 1) {
        const snapDelta = headerRect.bottom - stickyBottom;
        if (snapDelta > delta && rowRect.top - snapDelta >= stickyBottom - 1) delta = snapDelta;
      }
    }
  }
  if (Math.abs(delta) >= 1 && typeof window !== 'undefined' && typeof window.scrollBy === 'function') {
    window.scrollBy(0, Math.round(delta));
  }
}

function _scheduleWorkoutRestReveal() {
  if (typeof requestAnimationFrame !== 'function') {
    _revealWorkoutTargetAfterRest();
    return;
  }
  if (_restRevealFrame != null && typeof cancelAnimationFrame === 'function') {
    cancelAnimationFrame(_restRevealFrame);
  }
  _restRevealFrame = requestAnimationFrame(() => {
    _restRevealFrame = null;
    _revealWorkoutTargetAfterRest();
  });
}

document.addEventListener('rest-dock:change', _scheduleWorkoutRestReveal);
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
  window.addEventListener('resize', () => {
    syncCockpitStickyMetrics();
    if (document.getElementById('cockpitTimerBar')?.classList?.contains?.('active')) {
      _scheduleWorkoutRestReveal();
    }
  }, { passive: true });
}

export async function toggleGymCheckLoggingState(checkboxNode, options = {}) {
  if (!checkboxNode) return false;
  const row = checkboxNode.closest('.cockpit-set-row');
  const completionKey = _completionKeyForRow(row);
  if (completionKey && _setCompletionInFlight.has(completionKey)) return false;
  if (completionKey) _setCompletionInFlight.add(completionKey);
  try { return await _toggleGymCheckLoggingState(checkboxNode, options); }
  finally { if (completionKey) _setCompletionInFlight.delete(completionKey); }
}
async function _toggleGymCheckLoggingState(checkboxNode, options = {}) {
  if (!checkboxNode) return;
  const parentRow = checkboxNode.closest('.cockpit-set-row');
  const exCard = checkboxNode.closest('.cockpit-exercise');
  const lifecycleState = _getState();
  if (_workoutPausedNow(lifecycleState)) {
    checkboxNode.checked = false;
    parentRow?.classList.remove('is-complete');
    if (parentRow) setRowMessage(parentRow, { level: 'warning', text: 'Resume the workout to log sets.' });
    return;
  }
  const lifecycleWeek = activeWorkoutWeekKey(lifecycleState);
  const lifecycleDay = activeWorkoutDayForWeek(lifecycleState, lifecycleWeek, _getSelectedDay());
  markSessionInProgress(lifecycleState.weeks?.[lifecycleWeek], lifecycleDay);
  /** @type {{ weekKey: string, day: string, liftName: string|null, setIndex: number, planRest: any, setRpe: number|null } | null} */
  let pendingRest = null;
  let inputsApplied = false;
  
  if (checkboxNode.checked) {
    if (parentRow) parentRow.classList.add('is-complete');

    const wInput = parentRow ? parentRow.querySelector('.input-weight-node') : null;
    const valueInput = parentRow ? _setValueInput(parentRow) : null;
    const rowMode = parentRow?.getAttribute('data-set-mode') || SET_MODE.REPS;
    
    if (valueInput && (!valueInput.value || (wInput && !wInput.value))) {
      const appState = _getState();
      const selectedDay = activeWorkoutDay(appState, _getSelectedDay());
      const wk = activeWorkoutWeekKey(appState);
      const liftName = exCard ? exCard.getAttribute('data-liftname') : null;
      const sIdx = Array.from(exCard.querySelectorAll('.cockpit-set-row')).indexOf(parentRow);
      
      // 1) Carry forward the athlete's own earlier set this session —
      //    straight-set logging (3×8 at one weight) without re-typing, and the
      //    only fill a brand-new user with no coach target/history can get.
      if (!valueInput.value || (wInput && !wInput.value)) {
        const inh = _inheritedSetFromSession(exCard, parentRow);
        if (inh) {
          if (wInput && !wInput.value) wInput.value = inh.w;
          if (inh.mode && inh.mode !== SET_MODE.REPS) {
            if (!valueInput.value) valueInput.value = inh.value || '';
          } else if (!valueInput.value) {
            valueInput.value = inh.r || '';
          }
        }
      }
      // 2) Otherwise fall back to the visible active target shown in the field —
      //    but only when it's an actual number. Never invent an arbitrary load.
      if (wInput) {
        const wGhost = parseFloat(wInput.placeholder);
        if (!wInput.value && Number.isFinite(wGhost)) wInput.value = String(wGhost);
      }
      if (!valueInput.value) {
        if (rowMode === SET_MODE.REPS) {
          const rGhost = parseInt(valueInput.placeholder, 10);
          if (Number.isFinite(rGhost)) valueInput.value = String(rGhost);
        } else if (rowMode === SET_MODE.TIME) {
          const secGhost = parseDuration(valueInput.placeholder);
          if (secGhost != null) valueInput.value = formatDuration(secGhost);
        } else {
          const distGhost = parseFloat(valueInput.placeholder);
          if (Number.isFinite(distGhost)) valueInput.value = String(distGhost);
        }
      }

    }

    // 3) Validate whatever the row now holds — typed, inherited or suggested.
    //    This used to be a blank check only, which let `-50` and `0` reps
    //    through: setVolume is parseFloat(w) * parseInt(r), so a negative weight
    //    SUBTRACTS from tonnage, weekly volume and every landmark built on it,
    //    and a zero-rep set reads as done here while isValidWorkingSet drops it
    //    from analytics. The message lands on the row rather than in a toast —
    //    a toast appears away from the offending field and is gone before you
    //    look up (roadmap 2A: "invalid or incomplete input explained inline").
    if (valueInput) {
      const verdict = validateSetEntry({
        weight: wInput?.value ?? '',
        value: valueInput.value,
        mode: rowMode,
        // Defaults to 'weighted', the strictest mode: absent the attribute this
        // can only over-require a weight, never under-require one — and that is
        // exactly the behaviour this check had before the exemption existed.
        loadMode: parentRow?.dataset?.loadMode || 'weighted',
      });
      const message = primarySetEntryMessage(verdict);
      if (!verdict.ok) {
        checkboxNode.checked = false;
        parentRow.classList.remove('is-complete');
        checkboxNode.focus?.({ preventScroll: true });
        setRowMessage(parentRow, message);
        return;
      }
      setRowMessage(parentRow, message);
    }

    if (_getState?.()?.settings?.haptics !== false) hapticTick();
    // Auto-start only after the set has valid current-session values. A bounced
    // blank check must not create a running timer for work that was never logged.
    try { startWorkoutTimer(workoutSessionKey(lifecycleState, lifecycleWeek, lifecycleDay)); } catch (_) {}

    try {
      const liftName = exCard ? exCard.getAttribute('data-liftname') : null;
      const gymRpeEl = document.getElementById('sessionGymRpeCockpit');
      const setRpe = gymRpeEl && gymRpeEl.value ? parseFloat(gymRpeEl.value) : null;
      const _appState = _getState();
      const _wk = activeWorkoutWeekKey(_appState);
      // Resolve the day FROM the week the tick will write to. `activeWorkoutDay`
      // alone answers for the active one-off and can disagree with `_wk` when a
      // program day is selected, which would stamp one slot and untick another.
      const _selDay = activeWorkoutDayForWeek(_appState, _wk, _getSelectedDay());
      const _sIdx = exCard ? Array.from(exCard.querySelectorAll('.cockpit-set-row')).indexOf(parentRow) : -1;
      const storedForRest = _appState.weeks[_wk].lifts?.[_selDay]?.[liftName]?.[_sIdx] || {};
      const planRest = getProgramById(_appState.activeProgramId)?.prescriptions?.[_selDay]?.[liftName]?.restSec;
      // The rest starts after the ticked row is committed below, so its slice
      // snapshot describes the committed row rather than the pre-commit draft.
      pendingRest = { weekKey: _wk, day: _selDay, liftName, setIndex: _sIdx, planRest, setRpe };
      // Stamp workout date on first set completion for this day
      if (!_appState.weeks[_wk].dates) _appState.weeks[_wk].dates = {};
      if (!_appState.weeks[_wk].dates[_selDay]) {
        _appState.weeks[_wk].dates[_selDay] = dateKey();
      }

      // Commit this row's inputs to state and freeze its calculation snapshot
      // BEFORE evaluating a live PR. The badge must judge the same persisted
      // set the Finish review/receipt/History will judge — never a pre-stamp
      // legacy view that changes cohort as soon as it is saved.
      applyWorkoutInputsToState();
      inputsApplied = true;
      const committedStored = _appState.weeks?.[_wk]?.lifts?.[_selDay]?.[liftName]?.[_sIdx] || storedForRest;

      // PR + per-set comparison, for EVERY shape. Shared with quick-log/log-all
      // so those paths cannot silently skip the feedback a manual tick gets.
      if (liftName && _sIdx >= 0) {
        const wIn = parentRow?.querySelector('.input-weight-node');
        const valueIn = parentRow ? _setValueInput(parentRow) : null;
        const w = parseFloat(wIn?.value) || 0;
        const candidate = {
          ...committedStored,
          w: wIn ? storedWeightFromInput(_appState, wIn.value) : committedStored.w,
          mode: rowMode,
          c: true,
        };
        if (rowMode === SET_MODE.TIME) candidate.sec = parseDuration(valueIn?.value) || '';
        else if (rowMode === SET_MODE.DISTANCE) candidate.dist = parseFloat(valueIn?.value) || '';
        else candidate.r = valueIn?.value ?? committedStored.r;
        detectSetPR(parentRow, liftName, _sIdx, candidate, _appState, _wk, _selDay, { justTicked: true });
        applySetComparison(parentRow, _setRowValue(rowMode, valueIn?.value), rowMode, w);
      }
    } catch(e) { console.warn(e); }
  } else {
    if (parentRow) {
      parentRow.classList.remove('is-complete');
      parentRow.querySelector('.set-cmp')?.remove();
      // Withdrawing the entry withdraws its claim. A PR ticked by mistake must
      // not survive unticking or the next render would resurrect the trophy.
      const liftName = exCard ? exCard.getAttribute('data-liftname') : null;
      if (liftName && exCard) {
        const sIdx = Array.from(exCard.querySelectorAll('.cockpit-set-row')).indexOf(parentRow);
        const appState = _getState();
        const wk = activeWorkoutWeekKey(appState);
        // Same pair the tick used: the week decides its own day.
        const selDay = activeWorkoutDayForWeek(appState, wk, _getSelectedDay());
        const stored = appState.weeks?.[wk]?.lifts?.[selDay]?.[liftName]?.[sIdx];
        clearSetPR(parentRow, stored);
      }
    }
    // Un-ticking is the athlete withdrawing the entry, so the complaint about it
    // goes too. Leaving it would accuse a row that no longer claims anything.
    setRowMessage(parentRow, null);
  }
  let saved = true;
  try {
    const result = inputsApplied ? _saveState(true) : commitWorkoutUIState();
    saved = result && typeof result.then === 'function' ? await result : result !== false;
  } catch (error) {
    console.warn('Set save failed:', error);
    saved = false;
  }
  if (!saved) {
    // Storage failed synchronously? The store rolled the live state back and
    // scheduled the central DOM reconcile; never start a rest for a set that
    // was not persisted or keep the PR announcement.
    clearPRAnnouncements();
    return;
  }
  if (pendingRest && checkboxNode.checked) {
    try {
      // The rest dock names the NEXT set, so advance the highlighted row and
      // its already-rendered values before the timer becomes visible.
      refreshNextSetState();
      const freshState = _getState();
      const committed = freshState.weeks?.[pendingRest.weekKey]?.lifts?.[pendingRest.day]?.[pendingRest.liftName]?.[pendingRest.setIndex] || {};
      const setType = committed.type || '';
      _startRestAfterTickedSet(
        freshState, pendingRest.weekKey, pendingRest.day, pendingRest.liftName, pendingRest.setIndex,
        { ...committed, type: setType }, setType, pendingRest.planRest, pendingRest.setRpe,
      );
    } catch (e) { console.warn(e); }
  }
  evaluateAccordionAutoFlowTransitions();
  // Done keeps focus on its checkbox. The next row remains visible without
  // giving an editable field focus and reopening the on-screen keyboard.
  if (options?.keepFocus !== true) checkboxNode.focus?.({ preventScroll: true });
  // The transient per-side plate line belongs to an entered set, not a
  // completed one. Refresh here because focus no longer leaves to the next
  // weight field (the only earlier trigger that hid it for a ticked row).
  refreshCockpitPlateLines(exCard, null);
  if (checkboxNode.checked) _scheduleWorkoutRestReveal();
}

/**
 * Show (or clear) the inline entry message on one set row.
 * @param {Element|null} row
 * @param {{level: string, text: string}|null} message
 */
function setRowMessage(row, message) {
  const slot = row?.querySelector('.set-row-msg');
  if (!slot) return;
  if (!message) {
    slot.textContent = '';
    slot.setAttribute('hidden', '');
    slot.classList.remove('is-warning');
    return;
  }
  slot.textContent = message.text;
  slot.classList.toggle('is-warning', message.level === 'warning');
  // Removed after the text is set so the live region announces the message
  // rather than an empty node.
  slot.removeAttribute('hidden');
}

// Achieved one-line summary (#5). Two readers: from state sets (full render) and
// from the live DOM rows (in-place, the moment an exercise is completed).
function _achievedLabel(n, weights, reps, unit) {
  const sameW = weights.every(x => x === weights[0]);
  const sameR = reps.every(x => x === reps[0]);
  if (!weights.some(x => x > 0)) return sameR ? `✓ ${n} × ${reps[0]} ${plural(reps[0], 'rep')}` : `✓ ${n} ${plural(n, 'set')}`;
  return (sameW && sameR && weights[0] > 0)
    ? `✓ ${n} × ${reps[0]} @ ${weights[0]}${unit}`
    : `✓ ${n} ${plural(n, 'set')} · top ${Math.max(...weights)}${unit}`;
}
function _shapeSummary(shape, values) {
  const best = Math.max(0, ...values);
  return shape === SET_MODE.TIME
    ? `✓ ${values.length} holds · best ${formatDuration(best)}`
    : `✓ ${values.length} carries · best ${formatDistance(best)}m`;
}
function _achievedSummaryFromSets(setsArr, unit, liftName = '', state = null) {
  const working = (setsArr || []).filter(s => isCompletedSet(s) && !isWarmupSet(s));
  if (!working.length) return '✓ Complete';
  const shapes = new Set(working.map((s) => setModeOf(s)));
  if (shapes.size > 1) return `✓ ${working.length} ${plural(working.length, 'set')}`;
  if (!working.some(isRepSet)) {
    const shape = setModeOf(working[0]);
    return _shapeSummary(shape, working.map(s => shape === SET_MODE.TIME ? Number(s.sec) || 0 : Number(s.dist) || 0));
  }
  // Body mass, assistance and a band are not an achieved external load; only
  // weighted rows contribute a load to the compact "✓ n × r @ load" summary.
  return _achievedLabel(
    working.length,
    working.map((s) => {
      const mode = s?.calc?.loadMode || resolvedLoadMode(s, liftName, state);
      if (mode === 'bodyweight' || mode === 'assisted' || mode === 'banded') return 0;
      return parseFloat(displayWeight({ settings: { weightUnit: unit } }, s.w)) || 0;
    }),
    working.map(s => parseInt(s.r, 10) || 0),
    unit,
  );
}
function _achievedSummaryFromCard(card, unit) {
  const done = Array.from(card.querySelectorAll('.cockpit-set-row'))
    .filter(r => !r.classList.contains('type-warmup') && r.querySelector('.gym-check')?.checked);
  if (!done.length) return '✓ Complete';
  const shapes = new Set(done.map((r) => r.getAttribute('data-set-mode') || SET_MODE.REPS));
  if (shapes.size > 1) return `✓ ${done.length} ${plural(done.length, 'set')}`;
  const shape = done[0].getAttribute('data-set-mode');
  if (shape && shape !== SET_MODE.REPS) {
    return _shapeSummary(shape, done.map(r => _setRowValue(shape, _setValueInput(r)?.value)));
  }
  return _achievedLabel(done.length,
    done.map(r => parseFloat(r.querySelector('.input-weight-node')?.value) || 0),
    done.map(r => parseInt(_setValueInput(r)?.value, 10) || 0), unit);
}

/**
 * Re-render the outline from current state without a full cockpit re-render.
 *
 * Ticking a set deliberately updates the DOM in place rather than rebuilding
 * the accordion, so the outline had no way to learn about it and went stale
 * the moment anyone logged anything — a stale index is worse than no index.
 */
export function refreshSessionOutline() {
  // Bail before the app has wired the context. Once the accessors moved behind
  // wrapper functions they became permanently truthy, so this must ask whether
  // the context is READY rather than whether the functions exist.
  if (!workoutContextReady()) return;
  const appState = _getState();
  const selectedDay = activeWorkoutDay(appState, _getSelectedDay());
  const weekData = appState.weeks?.[activeWorkoutWeekKey(appState)];
  if (!weekData) return;
  const oneOff = activeOneOffSession(appState);
  const homeBlueprint = oneOffBlueprint(appState,
    dayBlueprintForWeek(getProgramById(appState.activeProgramId), appState.currentWeek || '1', selectedDay) || { lifts: [], runs: 'Rest' });
  const logged = weekData.lifts?.[selectedDay] || {};
  const activeLift = document.querySelector('.cockpit-exercise:not(.collapsed)')?.getAttribute('data-liftname');
  const orderedNames = activeSessionLiftNames(weekData, selectedDay, homeBlueprint, { oneOff: !!oneOff });
  renderSessionOutline(logged, orderedNames, activeLift);
  // Keep the active rail and its stats in step with a completed/un-ticked set
  // without re-rendering the whole cockpit.
  const rail = document.getElementById('cockpitExerciseRail');
  if (rail && !rail.hidden) {
    renderCockpitExerciseRail(logged, orderedNames, activeLift || orderedNames[0] || null);
    refreshCockpitActiveStats();
  }
}

/**
 * M1.3 — repair the live cockpit after a failed write rolled canonical state
 * back, without rebuilding rows: typed inputs and the open effort picker must
 * remain intact as explicit drafts. Completion ticks, PR badges/classes and the
 * active stats/rail are reconciled from the restored state; a structural change
 * (for example a failed exercise add) falls back to the normal render.
 */
export function reconcileWorkoutAfterRollback() {
  if (!workoutContextReady()) return false;
  const appState = _getState();
  const selectedDay = activeWorkoutDay(appState, _getSelectedDay());
  const wk = activeWorkoutWeekKey(appState);
  const weekData = appState.weeks?.[wk];
  const root = document.getElementById('cockpitExercisesContainer');
  if (!weekData || !root) return false;
  const logged = weekData.lifts?.[selectedDay] || {};
  const oneOff = activeOneOffSession(appState);
  const homeBlueprint = oneOffBlueprint(appState,
    dayBlueprintForWeek(getProgramById(appState.activeProgramId), appState.currentWeek || '1', selectedDay) || { lifts: [], runs: 'Rest' });
  const orderedNames = activeSessionLiftNames(weekData, selectedDay, homeBlueprint, { oneOff: !!oneOff });
  const expectedCardNames = orderedNames.filter((name) => Array.isArray(logged[name]));
  const cardNames = Array.from(root.querySelectorAll('.cockpit-exercise'))
    .map((card) => card.getAttribute('data-liftname'));
  if (cardNames.length !== expectedCardNames.length
    || cardNames.some((name, index) => name !== expectedCardNames[index])) {
    renderWorkout();
    return true;
  }
  root.querySelectorAll('.cockpit-exercise').forEach((card) => {
    const liftName = card.getAttribute('data-liftname');
    const sets = Array.isArray(logged[liftName]) ? logged[liftName] : [];
    const rows = Array.from(card.querySelectorAll('.cockpit-set-row'));
    rows.forEach((row, index) => {
      const stored = sets[index];
      if (!stored) return;
      const completed = isCompletedSet(stored);
      const checkbox = row.querySelector('.gym-check');
      if (checkbox && checkbox.checked !== completed) checkbox.checked = completed;
      row.classList.toggle('is-complete', completed);
      if (row.classList.contains('is-independent-sides')) {
        const sides = stored.sides && typeof stored.sides === 'object' ? stored.sides : {};
        let anyDone = false;
        for (const key of ['left', 'right']) {
          const sideBox = row.querySelector(`.side-check[data-side="${key}"]`);
          const sideDone = isCompletedSet(sides[key]);
          if (sideBox) sideBox.checked = sideDone;
          row.querySelector(`.set-side-row[data-side-row="${key}"]`)?.classList.toggle('is-complete', sideDone);
          anyDone = anyDone || sideDone;
        }
        row.classList.toggle('has-partial-side', anyDone && !isCompletedSet(stored));
      }
      if (!stored.isPR) {
        row.classList.remove('is-pr');
        row.querySelector('.pr-badge')?.remove();
      }
      const failureButton = row.querySelector('[data-action="toggle-set-failure"]');
      if (failureButton) {
        const failed = stored.failure === true || stored.isFailure === true;
        failureButton.classList.toggle('is-active', failed);
        failureButton.setAttribute('aria-pressed', failed ? 'true' : 'false');
      }
    });
  });
  evaluateAccordionAutoFlowTransitions();
  refreshCockpitActiveStats();
  return true;
}

/**
 * Keep `.has-logged-work` current on every card. Ticking a set updates the DOM
 * WITHOUT re-rendering the card, so anything derived from completion state at
 * render time is only ever right until the first tick. Reads the live rows
 * rather than state so it cannot disagree with what is on screen.
 */
export function refreshContextualRowActions() {
  document.querySelectorAll('.cockpit-exercise').forEach((card) => {
    const rows = Array.from(card.querySelectorAll('.cockpit-set-row'));
    const logged = rows.some((row) => !row.classList.contains('type-warmup')
      && row.querySelector('.gym-check')?.checked);
    const completed = rows.some((row) => row.querySelector('.gym-check')?.checked);
    card.classList.toggle('has-logged-work', logged);
    card.classList.toggle('has-completed-set', completed);
  });
  refreshCardProgress();
}

/**
 * Keep the card's small completion count in step with the tick without a
 * re-render. Reads the live rows, so it can never disagree with the checkboxes
 * the athlete sees.
 */
export function refreshCardProgress() {
  document.querySelectorAll('.cockpit-exercise').forEach((card) => {
    const rows = Array.from(card.querySelectorAll('.cockpit-set-row'));
    const working = rows.filter((row) => !row.classList.contains('type-warmup'));
    const warmups = rows.filter((row) => row.classList.contains('type-warmup'));
    const total = working.length;
    const done = working.filter((row) => row.querySelector('.gym-check')?.checked).length;
    const count = card.querySelector('.cockpit-ex-progress-count');
    if (count) count.textContent = `${done}/${total}`;
    const warmDone = warmups.filter((row) => row.querySelector('.gym-check')?.checked).length;
    const warmEl = card.querySelector('[data-warmup-progress]');
    if (warmEl) {
      warmEl.textContent = `W ${warmDone}/${warmups.length}`;
      warmEl.setAttribute('aria-label', warmupProgressLabel(warmDone) || `${warmDone} of ${warmups.length} warm-ups completed`);
    }
    const fill = card.querySelector('[data-ex-progress-fill]');
    if (fill) fill.style.width = `${total > 0 ? Math.round((done / total) * 100) : 0}%`;
    const volumeEl = card.querySelector('[data-ex-volume]');
    const appState = _getState?.();
    const liftName = card.getAttribute('data-liftname') || '';
    if (volumeEl && appState && liftName) {
      const selectedDay = activeWorkoutDay(appState, _getSelectedDay());
      const week = appState.weeks?.[activeWorkoutWeekKey(appState)];
      const sets = week?.lifts?.[selectedDay]?.[liftName] || [];
      const account = accountStrengthSets(sets);
      const totalKg = account.workingVolumeKg + account.partialVolumeKg;
      if (totalKg > 0) {
        const unit = appState.settings?.weightUnit === 'lbs' ? 'lbs' : 'kg';
        const shown = fromCanonicalWeight(totalKg, unit);
        const rounded = Math.round((Number(shown) || 0) * 10) / 10;
        volumeEl.textContent = `${rounded.toLocaleString('en-AU', { maximumFractionDigits: 1 })} ${unit} volume`;
        volumeEl.hidden = false;
      } else {
        volumeEl.textContent = '';
        volumeEl.hidden = true;
      }
    }
  });
}

/**
 * Mark the first uncompleted row on each card as the next set. Purely
 * presentational; completion remains the tick's decision.
 */
export function refreshNextSetState() {
  document.querySelectorAll('.cockpit-exercise').forEach((card) => {
    let marked = false;
    card.querySelectorAll('.cockpit-set-row').forEach((row) => {
      const isNext = !marked && !row.querySelector('.gym-check')?.checked;
      row.classList.toggle('is-next', isNext);
      if (isNext) row.setAttribute('aria-current', 'true');
      else row.removeAttribute('aria-current');
      if (isNext) marked = true;
    });
  });
  syncRestNextSetContext();
}

/**
 * Presentation only: read the row `refreshNextSetState` already marked and
 * pass its existing label/values to the rest dock. No load, rep target or
 * prescription is computed here; a blank row simply has no target to show.
 */
function syncRestNextSetContext() {
  try { syncRestRatingControl(); } catch (e) { console.warn(e); }
  if (!workoutContextReady()) { setRestNextSetContext(''); try { setLiveWorkoutContext({ nextText: '' }); } catch (_) {} return; }
  // A running/restored rest may not describe the DOM we are looking at until
  // the app has reconciled its workoutSessionKey. Suppress ambiguous context,
  // especially for legacy snapshots that carry no identity.
  if (isRestTimerActive()
    && (!restHasKnownSession() || !restBelongsToSession(activeWorkoutTimerKey()))) {
    setRestNextSetContext('');
    try { setLiveWorkoutContext({ nextText: '' }); } catch (_) {}
    return;
  }
  const root = document.getElementById('cockpitExercisesContainer');
  if (!root) { setRestNextSetContext(''); try { setLiveWorkoutContext({ nextText: '' }); } catch (_) {} return; }
  const cards = Array.from(root.querySelectorAll('.cockpit-exercise'));
  const nextRowIn = (card) => card?.querySelector('.cockpit-set-row.is-next') || null;
  const expanded = root.querySelector('.cockpit-exercise:not(.collapsed)');
  const card = nextRowIn(expanded) ? expanded : cards.find((candidate) => nextRowIn(candidate));
  if (!card) {
    const hasRows = !!root.querySelector('.cockpit-set-row');
    const text = hasRows ? finalRestNextSetContext() : '';
    setRestNextSetContext(text);
    try { setLiveWorkoutContext({ nextText: text }); } catch (_) {}
    return;
  }
  const row = nextRowIn(card);
  if (!row) { setRestNextSetContext(''); try { setLiveWorkoutContext({ nextText: '' }); } catch (_) {} return; }
  const weightInput = row.querySelector('.input-weight-node');
  const valueInput = row.querySelector('.input-set-value-node');
  const mode = String(row.getAttribute('data-set-mode') || SET_MODE.REPS);
  const value = String(valueInput?.value || '').trim();
  const weight = String(weightInput?.value || '').trim()
    || String(weightInput?.getAttribute('data-prescribed') || '').trim();
  const reps = mode === SET_MODE.REPS
    ? (value || String(valueInput?.getAttribute('data-target-reps') || '').trim())
    : '';
  const unit = _getState?.()?.settings?.weightUnit === 'lbs' ? 'lbs' : 'kg';
  const assistStored = String(row.dataset?.assistDefault || '').trim();
  const assist = assistStored && Number.isFinite(Number(assistStored))
    ? displayWeight({ settings: { weightUnit: unit } }, assistStored)
    : '';
  const nextText = formatRestNextSetContext({
    exercise: card.querySelector('.cockpit-ex-name')?.textContent?.trim() || '',
    setLabel: row.querySelector('.set-num-lbl')?.textContent?.trim() || '',
    mode,
    loadMode: row.getAttribute('data-load-mode') || '',
    loadBasis: row.getAttribute('data-load-basis') || '',
    weight,
    reps,
    assist,
    time: mode === SET_MODE.TIME ? value : '',
    distance: mode === SET_MODE.DISTANCE ? value : '',
    unit,
  });
  setRestNextSetContext(nextText);
  try { setLiveWorkoutContext({ nextText }); } catch (_) {}
}

/**
 * Refresh the circuit header's derived progress without re-rendering the
 * cockpit. Group completion is never stored — it is roundState over the same
 * sets the logger just ticked.
 */
function refreshSupersetGroupProgress() {
  if (!workoutContextReady()) return;
  const appState = _getState();
  const selectedDay = activeWorkoutDay(appState, _getSelectedDay());
  const weekData = appState.weeks?.[activeWorkoutWeekKey(appState)];
  if (!weekData) return;
  document.querySelectorAll('#cockpitExercisesContainer .superset-group').forEach((wrapper) => {
    const names = Array.from(wrapper.querySelectorAll('.cockpit-exercise'))
      .map((card) => card.getAttribute('data-liftname'))
      .filter(Boolean);
    if (!names.length) return;
    const circuit = roundState(weekData, selectedDay, names[0], { orderedNames: names });
    wrapper.classList.toggle('is-complete', !!circuit?.complete);
    const progress = wrapper.querySelector('.superset-group-progress');
    if (progress && circuit) progress.textContent = `· ${circuit.doneMembers} of ${circuit.members.length} done`;
  });
}

export function evaluateAccordionAutoFlowTransitions() {
  // These run BEFORE the early return: they must track every completion change,
  // including ones made while no card happens to be expanded.
  try { refreshSessionOutline(); } catch (e) { console.warn(e); }
  try { refreshContextualRowActions(); } catch (e) { console.warn(e); }
  try { refreshSupersetGroupProgress(); } catch (e) { console.warn(e); }
  try { refreshNextSetState(); } catch (e) { console.warn(e); }

  const expandedCard = document.querySelector('.cockpit-exercise:not(.collapsed)');
  if (!expandedCard) return;
  const rows = Array.from(expandedCard.querySelectorAll('.cockpit-set-row'));
  if (rows.length === 0) return; // a card with no sets isn't "finished"
  const finished = rows.every(r => r.querySelector('.gym-check')?.checked);
  const statusNode = expandedCard.querySelector('.cockpit-ex-status');
  const targetNode = expandedCard.querySelector('.cockpit-ex-target');
  const unit = _getState?.().settings?.weightUnit || 'kg';

  if (finished) {
    expandedCard.classList.add('completed');
    if (statusNode) statusNode.textContent = 'DONE';
    // Swap the target line for the achieved summary the instant it's done.
    // Only the target copy changes; inline volume/previous metadata survives.
    if (targetNode) targetNode.textContent = _achievedSummaryFromCard(expandedCard, unit);
    // Keep the card expanded after the final set so the per-set RPE pad (which
    // only appears on completed sets) stays reachable — previously the card
    // collapsed and auto-advanced the instant the last set was ticked, hiding
    // RPE before it could be entered. Move on by tapping the next exercise.
  } else {
    // Unchecking a set after completion re-opens the exercise and restores its
    // prescription line (stashed at build time).
    expandedCard.classList.remove('completed');
    if (statusNode) statusNode.textContent = 'LOG';
    if (targetNode && targetNode.dataset.targetLabel) targetNode.textContent = targetNode.dataset.targetLabel;
  }
}

// The logger's own day order. The panel used `Object.keys(lifts)`, which made
// its member list disagree with the cockpit it edits.
function _dayLiftOrder(weekData, day) {
  const lifts = weekData?.lifts?.[day] || {};
  const order = Array.isArray(weekData?.liftOrder?.[day]) ? weekData.liftOrder[day] : [];
  const names = [];
  const seen = new Set();
  for (const name of [...order, ...Object.keys(lifts)]) {
    if (seen.has(name) || !Array.isArray(lifts[name])) continue;
    names.push(name);
    seen.add(name);
  }
  return names;
}

function _circuitPanelCandidate(candidateName, liftName, myGroupId, dayMeta) {
  const theirGroup = normaliseGroupId(dayMeta[candidateName]?.groupId);
  const crossGroup = !!myGroupId && !!theirGroup && theirGroup !== myGroupId;
  const label = theirGroup ? `Join circuit ${theirGroup}` : `Add ${candidateName}`;
  return `<div class="ss-candidate-row${crossGroup ? ' is-blocked' : ''}">
    <button type="button" class="btn-pad ss-candidate" data-action="link-superset" data-liftname="${escapeHtml(liftName)}" data-partner="${escapeHtml(candidateName)}"${crossGroup ? ' disabled aria-disabled="true"' : ''} aria-label="${escapeHtml(crossGroup ? `${candidateName} is already in circuit ${theirGroup}` : `${label} to this circuit`)}">${escapeHtml(label)}</button>
    ${crossGroup ? `<span class="ss-candidate-note">In circuit ${escapeHtml(String(theirGroup))} — unlink it first</span>` : ''}
  </div>`;
}

export function showSupersetLinkPanel(exCard) {
  if (!exCard) return;
  const appState   = _getState();
  const selectedDay = activeWorkoutDay(appState, _getSelectedDay());
  const wk = activeWorkoutWeekKey(appState);
  const liftName = exCard.getAttribute('data-liftname');

  document.querySelectorAll('.ss-link-panel').forEach(p => p.remove());

  if (!appState.weeks[wk].liftMeta) appState.weeks[wk].liftMeta = {};
  if (!appState.weeks[wk].liftMeta[selectedDay]) appState.weeks[wk].liftMeta[selectedDay] = {};
  const weekData = appState.weeks[wk];
  const dayMeta = weekData.liftMeta[selectedDay];
  const myGroupId = normaliseGroupId(dayMeta[liftName]?.groupId);
  const dayLifts = _dayLiftOrder(weekData, selectedDay);
  const members = myGroupId ? membersInOrder(weekData, selectedDay, liftName, dayLifts) : [];
  const memberSet = new Set(members);
  const candidates = dayLifts.filter((name) => name !== liftName && !memberSet.has(name));

  const panel = document.createElement('div');
  panel.className = 'ss-link-panel';

  const candidateHtml = candidates.length
    ? candidates.map((name) => _circuitPanelCandidate(name, liftName, myGroupId, dayMeta)).join('')
    : `<p class="ss-panel-note">${myGroupId
      ? 'Every exercise in this workout is already in the circuit.'
      : 'Add another exercise to this workout, then start a circuit here.'}</p>`;

  if (myGroupId) {
    const memberRows = members.map((name) => `<div class="ss-member-row">
      <span class="ss-member-name">${escapeHtml(name)}</span>
      <button type="button" class="btn-pad ss-member-remove" data-action="remove-from-superset" data-member="${escapeHtml(name)}" aria-label="Remove ${escapeHtml(name)} from this circuit">Remove</button>
    </div>`).join('');
    panel.innerHTML = `
      <div class="ss-panel-title">Circuit ${escapeHtml(String(myGroupId))}</div>
      <div class="ss-panel-section">
        <div class="ss-panel-label">In this circuit</div>
        ${memberRows}
        <button type="button" class="btn-pad ss-unlink" data-action="unlink-superset" data-liftname="${escapeHtml(liftName)}">Unlink circuit</button>
      </div>
      <div class="ss-panel-section">
        <div class="ss-panel-label">Add to this circuit</div>
        ${candidateHtml}
      </div>`;
  } else {
    panel.innerHTML = `
      <div class="ss-panel-title">Superset / circuit</div>
      <p class="ss-panel-note">Pick an exercise to start a circuit. Rest starts after the last exercise, not after every member.</p>
      <div class="ss-panel-section">
        <div class="ss-panel-label">Add to this circuit</div>
        ${candidateHtml}
      </div>`;
  }

  exCard.classList.remove('collapsed');
  const header = exCard.querySelector('.cockpit-header');
  if (header) header.after(panel);

  setTimeout(() => {
    const close = (ev) => {
      if (!panel.contains(ev.target) && !ev.target.closest('[data-action="show-ss-panel"]')) {
        panel.remove();
        document.removeEventListener('click', close);
      }
    };
    document.addEventListener('click', close);
  }, 0);
}

/**
 * Pair `liftName` with `partnerName`. Joining an existing circuit KEEPS its
 * letter — the old code always allocated a new one, which silently unpaired the
 * athlete's previous partner. A cross-group merge is refused with an explanation
 * instead of re-lettering either side.
 */
export function pairAsSuperset(liftName, partnerName) {
  const appState   = _getState();
  const selectedDay = activeWorkoutDay(appState, _getSelectedDay());
  const wk = activeWorkoutWeekKey(appState);

  if (!appState.weeks[wk].liftMeta) appState.weeks[wk].liftMeta = {};
  if (!appState.weeks[wk].liftMeta[selectedDay]) appState.weeks[wk].liftMeta[selectedDay] = {};
  const dayMeta = appState.weeks[wk].liftMeta[selectedDay];

  const join = resolveJoin(dayMeta, liftName, partnerName);
  if (!join.ok) {
    showToast(join.reason === 'cross-group'
      ? `“${partnerName}” is already in circuit ${join.theirs}. Unlink that circuit first.`
      : 'Pick a different exercise to pair.', true);
    return;
  }
  const letter = join.groupId;

  dayMeta[liftName]    = { ...(dayMeta[liftName]    || {}), groupId: letter };
  dayMeta[partnerName] = { ...(dayMeta[partnerName] || {}), groupId: letter };

  _saveState(true);
  renderWorkout();
}

/** Remove one exercise from its circuit; a lone remaining tag is cleared too. */
export function removeFromSuperset(memberName) {
  const appState   = _getState();
  const selectedDay = activeWorkoutDay(appState, _getSelectedDay());
  const wk = activeWorkoutWeekKey(appState);

  const dayMeta = appState.weeks?.[wk]?.liftMeta?.[selectedDay];
  if (!dayMeta || !memberName) return;
  const removed = detachMember(dayMeta, memberName);
  if (!removed.removed) return;
  _saveState(true);
  renderWorkout();
}

export function unpairSuperset(liftName) {
  const appState   = _getState();
  const selectedDay = activeWorkoutDay(appState, _getSelectedDay());
  const wk = activeWorkoutWeekKey(appState);

  const dayMeta = appState.weeks?.[wk]?.liftMeta?.[selectedDay];
  if (!dayMeta) return;
  const groupId = normaliseGroupId(dayMeta[liftName]?.groupId);
  if (!groupId) return;

  Object.keys(dayMeta).forEach(n => { if (dayMeta[n]?.groupId === groupId) delete dayMeta[n].groupId; });
  _saveState(true);
  renderWorkout();
}

// Next unfinished exercise after `fromCard` (wrapping to the top), or null when
// every other exercise is already done.
function _nextIncompleteCard(fromCard) {
  const cards = Array.from(document.querySelectorAll('.cockpit-exercise'));
  const idx = cards.indexOf(fromCard);
  for (let i = idx + 1; i < cards.length; i++) if (!cards[i].classList.contains('completed')) return cards[i];
  for (let i = 0; i < idx; i++) if (!cards[i].classList.contains('completed')) return cards[i];
  return null;
}

/** One selection path for the outline, rail and exercise headings. */
function selectCockpitExercise(card, { scroll = true } = {}) {
  document.querySelectorAll('.cockpit-exercise').forEach((c) => c.classList.add('collapsed'));
  card.classList.remove('collapsed');
  try { moveRestTimerToActiveExercise(); } catch (e) { console.warn(e); }
  try { refreshSessionOutline(); } catch (e) { console.warn(e); }
  try { refreshNextSetState(); } catch (e) { console.warn(e); }
  if (scroll) scrollCardUnderSticky(card);
}

/** @param {string} liftName */
export function jumpToExercise(liftName) {
  if (!liftName) return;
  const escape = (window.CSS && CSS.escape) ? CSS.escape(liftName) : liftName;
  const card = document.querySelector(`.cockpit-exercise[data-liftname="${escape}"]`);
  if (card) selectCockpitExercise(card);
}

export function toggleAccordionManual(elementNode) {
  if (!elementNode) return;
  const wasCollapsed = elementNode.classList.contains('collapsed');
  const wasCompleted = elementNode.classList.contains('completed');
  // Heading and rail use the same selection path. Tapping an open unfinished
  // card leaves it open; a deliberate tap on a completed card can still move
  // to the next unfinished exercise. If none remain, keep the completed card.
  const next = !wasCollapsed && wasCompleted ? _nextIncompleteCard(elementNode) : null;
  const target = next || elementNode;
  selectCockpitExercise(target, { scroll: wasCollapsed || target !== elementNode });
}

/** Weights are stored in the configured unit and never converted — label, don't assume. */

// Normalise a duration entry to canonical "M:SS" (matching .FIT imports). A
// bare number is treated as minutes ("45" → "45:00"); "" stays "".
function _normalizeDuration(v) {
  const s = String(v ?? '').trim();
  if (!s) return '';
  if (s.includes(':')) {
    // Accept M:SS and H:MM:SS without silently dropping seconds; clamp a
    // malformed "1:75" to a real clock time instead of storing it verbatim.
    const parts = s.split(':').map((part) => parseInt(part, 10) || 0);
    const total = parts.length >= 3
      ? parts[0] * 3600 + parts[1] * 60 + parts[2]
      : parts[0] * 60 + parts[1];
    const minutes = Math.floor(total / 60);
    const seconds = total % 60;
    return `${minutes}:${String(seconds).padStart(2, '0')}`;
  }
  const n = parseInt(s, 10);
  return Number.isFinite(n) ? `${n}:00` : '';
}

/**
 * Render the "notable progress" block, or hide it entirely.
 *
 * Hidden rather than showing an encouraging placeholder: most good sessions are
 * not PR sessions, and a line that appears every time is a line nobody reads.
 */
function renderSessionHighlights(appState, weekKey, day, liftNames) {
  const host = document.getElementById('summaryHighlights');
  if (!host) return;
  let review;
  try {
    review = buildSessionReview(appState, { weekKey, day, liftNames });
  } catch (err) {
    console.warn('session review failed', err);
    host.hidden = true;
    host.textContent = '';
    return;
  }
  const highlights = review.highlights || [];
  if (!highlights.length) {
    host.hidden = true;
    host.textContent = '';
    return;
  }
  const unit = weightUnitLabel(appState || {});
  const round = (value) => (Math.round(value * 10) / 10).toString().replace(/\.0$/, '');
  const gainText = (h) => {
    if (h.kind === 'hold') return `Hold PR · ${formatDuration(h.value)} · +${round(h.delta)}s`;
    if (h.kind === 'carry') return `Carry PR · ${formatDistance(h.value)}m · +${round(h.delta)}m`;
    if (h.kind === 'reps') {
      const load = Number(h.load) > 0 ? `${round(fromCanonicalWeight(h.load, unit) || 0)} ${unit} × ` : '';
      return `Rep PR · ${load}${round(h.value)} ${plural(Number(h.value), 'rep')} · +${round(h.delta)}`;
    }
    return `${round(fromCanonicalWeight(h.e1rm, unit) || 0)} ${unit} est. 1RM · +${round(fromCanonicalWeight(h.delta, unit) || 0)}`;
  };
  host.hidden = false;
  host.innerHTML = `
    <div class="summary-highlights__title">Notable progress</div>
    ${highlights.map((h) => `
      <div class="summary-highlights__row">
        <span class="summary-highlights__lift">${escapeHtml(h.lift)}</span>
        <span class="summary-highlights__gain">${gainText(h)}</span>
      </div>`).join('')}
    <div class="summary-highlights__note">${highlights.some((h) => h.kind !== 'hold' && h.kind !== 'carry' && h.kind !== 'reps')
      ? 'Estimated from your best set — not a tested max.'
      : 'Measured from the sets you completed.'}</div>
  `;
}

let _finishSaveInFlight = false;
let _finishActionLabel = 'Finish Workout';
let _finishReviewTab = 'summary';
let _finishReviewYear = 0;
let _finishReviewBounds = false;

function _finishPreviewOverrides() {
  const notesEl = document.getElementById('summaryNotes');
  const durEl = document.getElementById('summaryDuration');
  const rpeEl = document.getElementById('summaryGymRPE');
  return {
    notes: notesEl ? notesEl.value : '',
    duration: durEl ? durEl.value : '',
    gymRpe: rpeEl ? rpeEl.value : '',
  };
}

/**
 * Paint the canonical History-equivalent detail into the review scroll.
 * Display-only: never mutates persisted state. Re-run when the Summary /
 * Breakdown tab or the optional finish fields change.
 */
function paintFinishReviewPreview({ keepScroll = true } = {}) {
  const appState = _getState?.();
  const host = document.getElementById('summaryPreview');
  const scroll = document.getElementById('summaryReviewScroll');
  if (!appState || !host) return;
  const wk = activeWorkoutWeekKey(appState);
  const day = activeWorkoutDayForWeek(appState, wk, _getSelectedDay());
  const title = activeWorkoutDisplayTitle(appState, wk, day);
  const rendered = buildFinishReviewHTML(appState, {
    weekKey: wk,
    day,
    title,
    tab: _finishReviewTab,
    overrides: _finishPreviewOverrides(),
  });
  const scrollTop = keepScroll && scroll ? scroll.scrollTop : 0;
  host.innerHTML = rendered.html;
  host.querySelectorAll('[data-recap-tab]').forEach((button) => {
    button.addEventListener('click', () => {
      _finishReviewTab = button.getAttribute('data-recap-tab') === 'breakdown' ? 'breakdown' : 'summary';
      paintFinishReviewPreview();
      host.querySelector(`[data-recap-tab="${_finishReviewTab}"]`)?.focus({ preventScroll: true });
    });
  });
  if (scroll && keepScroll) scroll.scrollTop = scrollTop;
}

function bindFinishReviewFields() {
  if (_finishReviewBounds) return;
  _finishReviewBounds = true;
  const modal = document.getElementById('summaryModal');
  if (!modal) return;
  let timer = null;
  const refresh = () => {
    if (!modal.classList.contains('active')) return;
    clearTimeout(timer);
    timer = setTimeout(() => paintFinishReviewPreview(), 120);
  };
  modal.addEventListener('input', (event) => {
    const target = /** @type {Element|null} */ (event.target);
    if (!target) return;
    if (target.id === 'summaryDuration' || target.id === 'summaryGymRPE' || target.id === 'summaryNotes') refresh();
  });
}

function _setSummarySaveStatus(message, { recovery = false } = {}) {
  const statusEl = document.getElementById('summarySaveStatus');
  const recoveryEl = document.getElementById('summarySaveRecovery');
  if (statusEl) {
    statusEl.textContent = message || '';
    statusEl.hidden = !message;
  }
  if (recoveryEl) recoveryEl.hidden = !recovery;
}

function _setSummarySaving(saving) {
  const actionEl = document.getElementById('summarySaveAction');
  const discardEl = document.getElementById('summaryDiscardAction');
  const cancelEl = document.querySelector('#summaryModal [data-action="cancel-finish-modal"]');
  if (actionEl) {
    actionEl.disabled = !!saving;
    actionEl.textContent = saving ? 'Saving…' : _finishActionLabel;
  }
  if (discardEl) discardEl.disabled = !!saving;
  if (cancelEl) cancelEl.disabled = !!saving;
}

export function openFinishSessionModal() {
  const appState = _getState();
  const selectedDay = activeWorkoutDay(appState, _getSelectedDay());
  const wk = activeWorkoutWeekKey(appState);
  _finishReviewTab = 'summary';
  bindFinishReviewFields();
  let vol = 0, setsDone = 0;
  const activeProgram = getProgramById(appState.activeProgramId);
  const oneOff = activeOneOffSession(appState);
  const blueprint = oneOffBlueprint(appState, activeProgram ? dayBlueprintForWeek(activeProgram, wk, selectedDay) : {});
  const allLiftsData = appState.weeks[wk]?.lifts?.[selectedDay] || {};
  const activeNames = activeSessionLiftNames(appState.weeks[wk], selectedDay, blueprint, { oneOff: !!oneOff });
  const liftsData = Object.fromEntries(activeNames.map((name) => [name, allLiftsData[name]]));
  
  // ONE working-volume contract: warm-ups and partial-side work never inflate
  // this finish summary; it must agree with the recap, History and analytics.
  const finishTotals = accountStrengthDay(liftsData, { liftNames: activeNames });
  vol = finishTotals.workingVolumeKg;
  setsDone = finishTotals.workingSets;
  
  const sumVolEl = document.getElementById('summaryVolume');
  const sumSetsEl = document.getElementById('summarySets');
  const sumDurEl = document.getElementById('summaryDuration');
  const sumGymRpeEl = document.getElementById('summaryGymRPE');
  const sumRunRpeEl = document.getElementById('summaryRunRPE');
  const sumModalEl = document.getElementById('summaryModal');
  const titleEl = document.getElementById('summaryModalTitle');
  const copyEl = document.getElementById('summaryModalCopy');
  const actionEl = document.getElementById('summarySaveAction');
  const discardEl = document.getElementById('summaryDiscardAction');
  const progressEl = document.getElementById('summaryCompletionProgress');
  const completion = evaluateSessionCompletion(appState, activeProgram, wk, selectedDay);
  const presentation = completionPresentation(completion);
  _finishSaveInFlight = false;
  _finishActionLabel = presentation.action || 'Finish Workout';
  _setSummarySaveStatus('');
  _setSummarySaving(false);
  if (sumModalEl) sumModalEl.dataset.outcome = completion.outcome;
  if (progressEl) {
    const progressParts = [completion.progressLabel];
    const extra = Math.max(0, Number(completion.actual?.extraSets) || 0);
    const warmups = Math.max(0, Number(completion.actual?.warmups) || 0);
    if (extra > 0) progressParts.push(`${extra} extra working ${extra === 1 ? 'set' : 'sets'}`);
    if (warmups > 0) progressParts.push(warmupProgressLabel(warmups));
    if (_workoutPausedNow(appState)) {
      const pausedSec = getWorkoutDurationBreakdown(_activeSessionKey(appState)).pausedSec;
      progressParts.push(`Paused ${_pauseClock(pausedSec)}`);
    }
    progressEl.textContent = progressParts.filter(Boolean).join(' · ');
  }
  if (titleEl) titleEl.textContent = presentation.title;
  if (copyEl) copyEl.textContent = presentation.body;
  const workoutNameEl = document.getElementById('summaryWorkoutName');
  if (workoutNameEl) workoutNameEl.textContent = activeWorkoutDisplayTitle(appState, wk, selectedDay);
  if (actionEl) {
    actionEl.textContent = _finishActionLabel;
    actionEl.hidden = !presentation.action;
  }
  if (discardEl) {
    discardEl.hidden = false;
    discardEl.disabled = false;
  }

  if (sumVolEl) {
    const finishUnit = weightUnitLabel(_getState?.() || {});
    sumVolEl.textContent = `${Math.round(fromCanonicalWeight(vol, finishUnit) || 0).toLocaleString('en-AU')} ${finishUnit}`;
  }
  if (sumSetsEl) sumSetsEl.textContent = setsDone;
  const sumExEl = document.getElementById('summaryExercises');
  if (sumExEl) sumExEl.textContent = String(Object.values(finishTotals.lifts).filter((entry) => entry.workingSets > 0).length);
  const partialNoteEl = document.getElementById('summaryPartialNote');
  if (partialNoteEl) {
    const finishUnit = weightUnitLabel(_getState?.() || {});
    if (finishTotals.partialVolumeKg > 0) {
      partialNoteEl.hidden = false;
      partialNoteEl.textContent = `Partial-side work ${Math.round(fromCanonicalWeight(finishTotals.partialVolumeKg, finishUnit) || 0).toLocaleString('en-AU')} ${finishUnit} is saved separately and excluded from working volume.`;
    } else {
      partialNoteEl.hidden = true;
      partialNoteEl.textContent = '';
    }
  }

  // Notable progress, computed from the SAME canonical primitives the Strength
  // screen uses, so a "new best" here can never be one the rest of the app
  // disagrees with. Must run here rather than in the finish handler: that runs
  // updateExercisePRs() as the sheet closes, i.e. after the only moment the
  // athlete is looking at it.
  renderSessionHighlights(appState, wk, selectedDay, activeNames);
  // Prefill duration with an already-logged value (e.g. .FIT import), else the
  // session timer's elapsed — surfaced here so it's confirmed/corrected at the
  // moment of finishing rather than silently logged.
  if (sumDurEl) {
    const existing = appState.weeks[wk].gymStats?.[selectedDay]?.time;
    if (existing) {
      sumDurEl.value = existing;
    } else {
      const elapsed = getWorkoutElapsedSeconds(workoutSessionKey(appState, wk, selectedDay));
      sumDurEl.value = elapsed > 0 ? _normalizeDuration(`${Math.floor(elapsed / 60)}:${(elapsed % 60).toString().padStart(2, '0')}`) : '';
    }
  }
  if (sumGymRpeEl) sumGymRpeEl.value = appState.weeks[wk].gymRpe?.[selectedDay] || '';
  if (sumRunRpeEl) sumRunRpeEl.value = appState.weeks[wk].runs?.[selectedDay]?.rpe || '';

  // Notes are the SAME store the cockpit's notes field writes to
  // (`week.notes[day]`), not a second place to put them — so whichever surface
  // the athlete used, the other shows what they already wrote instead of asking
  // again on a blank field.
  const sumNotesEl = document.getElementById('summaryNotes');
  if (sumNotesEl) sumNotesEl.value = appState.weeks[wk].notes?.[selectedDay] || '';

  // Optional by default, but already-entered effort or notes must never hide
  // behind a closed disclosure — that would read as "not recorded".
  const effortEl = document.getElementById('summaryEffortDetails');
  if (effortEl) {
    const hasEffort = !!(sumGymRpeEl?.value || sumRunRpeEl?.value || sumNotesEl?.value);
    /** @type {any} */ (effortEl).open = hasEffort;
  }

  // Only ask for the RPE that matches what was actually done today: a run RPE
  // prompt on a lift-only day (and vice versa) is a question with no answer.
  // Fall back to showing both if the day is somehow empty of both signals.
  const hasLifts = Object.values(liftsData).some(a => Array.isArray(a) && a.length > 0);
  const runCtx = appState.weeks[wk].runs?.[selectedDay] || {};
  const hasRun = !!(runCtx.dist || runCtx.time || runCtx.pace || runCtx.rpe);
  const gymBlock = document.getElementById('summaryGymRpeBlock');
  const runBlock = document.getElementById('summaryRunRpeBlock');
  if (gymBlock && runBlock) {
    if (hasLifts || hasRun) {
      gymBlock.style.display = hasLifts ? '' : 'none';
      runBlock.style.display = hasRun ? '' : 'none';
    } else {
      gymBlock.style.display = '';
      runBlock.style.display = '';
    }
  }

  // The full History-equivalent preview is built from the canonical recap
  // model AFTER duration/effort/notes fields are prefilled, so the preview
  // reflects the same values the Finish action will save.
  try { paintFinishReviewPreview({ keepScroll: false }); } catch (error) { console.warn('Finish preview failed:', error); }
  // Optional "keep useful changes" review inside the existing finish flow;
  // hidden automatically when nothing durable changed.
  try { mountFinishRetention({ weekKey: wk, day: selectedDay }); } catch (error) { console.warn('Keep-changes review failed:', error); }
  if (sumModalEl) {
    sumModalEl.classList.add('active');
    const scroll = document.getElementById('summaryReviewScroll');
    if (scroll) scroll.scrollTop = 0;
  }
}

// Dismiss the finish modal WITHOUT saving/leaving — the finish flow otherwise
// had a single "Save & Return Home" action, so an accidental Finish tap had no
// way out. The typed values persist in the fields for when they reopen it.
export function cancelFinishSessionModal() {
  document.getElementById('summaryModal')?.classList.remove('active');
}

export function discardFinishWorkout() {
  openConfirmResetModal({ replaceFrom: document.getElementById('summaryModal') });
}

export async function closeFinishSessionModal() {
  if (_finishSaveInFlight) return false;
  // Any pending debounce belongs to this draft; cancel it before the finish
  // transaction snapshots and marks the session finished.
  _cancelDraftAutosave();
  const appState = _getState();
  const selectedDay = activeWorkoutDay(appState, _getSelectedDay());
  const wk = activeWorkoutWeekKey(appState);
  const completion = evaluateSessionCompletion(appState, getProgramById(appState.activeProgramId), wk, selectedDay);
  if (!completion.anyLogged) {
    showToast('No working sets or run recorded');
    return false;
  }

  // Capture every field this finish path mutates before changing anything.
  // A storage failure must restore the exact live draft and keep the finish
  // dialog open; no finished receipt, timer reset or navigation may escape.
  const weekData = appState.weeks[wk];
  const daySnapshot = snapshotDayWorkoutData(weekData, selectedDay);
  const datesSnapshot = weekData?.dates === undefined
    ? undefined
    : JSON.parse(JSON.stringify(weekData.dates));
  const hadExerciseStats = Object.prototype.hasOwnProperty.call(appState, 'exerciseStats');
  const exerciseStatsSnapshot = hadExerciseStats
    ? JSON.parse(JSON.stringify(appState.exerciseStats))
    : undefined;
  const hadActiveKey = Object.prototype.hasOwnProperty.call(appState, 'activeStrengthSessionKey');
  const activeKeySnapshot = appState.activeStrengthSessionKey;
  const sessionCollectionsSnapshot = weekData
    ? Object.fromEntries(['sessions', 'sessionSnapshots', 'sessionOverrides', 'sessionContexts'].map((field) => [
      field,
      weekData[field] === undefined ? undefined : JSON.parse(JSON.stringify(weekData[field])),
    ]))
    : null;
  const rollbackDraft = () => {
    if (weekData) {
      restoreDayWorkoutData(weekData, daySnapshot);
      if (datesSnapshot === undefined) delete weekData.dates;
      else weekData.dates = datesSnapshot;
      if (sessionCollectionsSnapshot) {
        for (const field of ['sessions', 'sessionSnapshots', 'sessionOverrides', 'sessionContexts']) {
          const value = sessionCollectionsSnapshot[field];
          if (value === undefined) delete weekData[field];
          else weekData[field] = JSON.parse(JSON.stringify(value));
        }
      }
    }
    if (hadExerciseStats) appState.exerciseStats = exerciseStatsSnapshot;
    else delete appState.exerciseStats;
    if (hadActiveKey) appState.activeStrengthSessionKey = activeKeySnapshot;
    else delete appState.activeStrengthSessionKey;
  };

  _finishSaveInFlight = true;
  _setSummarySaveStatus('');
  _setSummarySaving(true);
  let finishResult = { ok: false, alreadyFinished: false };
  try {
    if (!appState.weeks[wk].gymRpe) appState.weeks[wk].gymRpe = {};

    const sumGymRpeEl = document.getElementById('summaryGymRPE');
    const sumRunRpeEl = document.getElementById('summaryRunRPE');

    if (sumGymRpeEl) appState.weeks[wk].gymRpe[selectedDay] = sumGymRpeEl.value;
    if (sumRunRpeEl && appState.weeks[wk].runs[selectedDay]) {
      const existingRun = appState.weeks[wk].runs[selectedDay];
      existingRun.rpe = sumRunRpeEl.value;
      if (existingRun.sessionId || hasRunData(existingRun)) {
        upsertRunSession(appState.weeks[wk], selectedDay, existingRun, {
          sessionId: existingRun.sessionId || newRunSessionId(),
          source: existingRun.source || 'cockpit',
          localDate: existingRun.localDate || appState.weeks[wk].dates?.[selectedDay] || null,
          startTs: existingRun.startTs,
        });
      }
    }

    // Notes written in the finish sheet land in the same store as the cockpit's
    // notes field, so the two can never hold different text for one session.
    const sumNotesEl = document.getElementById('summaryNotes');
    if (sumNotesEl) {
      if (!appState.weeks[wk].notes) appState.weeks[wk].notes = {};
      appState.weeks[wk].notes[selectedDay] = sumNotesEl.value;
    }

    // Persist the confirmed session duration from the summary field (prefilled
    // from the timer in openFinishSessionModal, editable by the user).
    const sumDurEl = document.getElementById('summaryDuration');
    if (sumDurEl) {
      const normalized = _normalizeDuration(sumDurEl.value);
      if (!appState.weeks[wk].gymStats) appState.weeks[wk].gymStats = {};
      if (!appState.weeks[wk].gymStats[selectedDay]) {
        appState.weeks[wk].gymStats[selectedDay] = { time: '', avgHR: '', maxHR: '', cals: '' };
      }
      appState.weeks[wk].gymStats[selectedDay].time = normalized;
    }

    // A5 — additive pause/duration metadata. The active duration is the human
    // duration used everywhere above; wall timestamps and paused time are kept
    // separately for review/audit and never rewrite Garmin/recording durations.
    try {
      const breakdown = getWorkoutDurationBreakdown(_activeSessionKey(appState));
      if (breakdown.startedAt > 0) {
        if (!appState.weeks[wk].gymStats) appState.weeks[wk].gymStats = {};
        if (!appState.weeks[wk].gymStats[selectedDay]) {
          appState.weeks[wk].gymStats[selectedDay] = { time: '', avgHR: '', maxHR: '', cals: '' };
        }
        const stats = appState.weeks[wk].gymStats[selectedDay];
        stats.startedAt = Math.round(breakdown.startedAt);
        stats.finishedAt = Math.round(breakdown.finishedAt);
        stats.pausedMs = Math.round(breakdown.pausedMs);
        stats.activeDurationSec = Math.round(breakdown.activeMs / 1000);
        stats.elapsedSec = Math.round(breakdown.elapsedMs / 1000);
      }
    } catch (error) { console.warn('Workout duration metadata failed:', error); }

    try { updateExercisePRs(); } catch(e) { console.warn(e); }
    // Safety net: a deliberately finished workout must carry its local calendar
    // date so it can never sink into the undated bucket (excluded from calendar
    // analytics + sorted to the bottom of history). Logging normally stamps this on
    // the first completed set; this also covers completed sets that arrived via a
    // sync/import that never ran the local stamp. Idempotent — never overwrites an
    // existing date, so a workout logged on an earlier day keeps that day.
    _ensureWorkoutDateStamp(appState, wk, selectedDay);
    finishResult = finishSession(appState.weeks[wk], selectedDay, completion);
    try { finishCanonicalSession(appState, wk, selectedDay); } catch (error) { console.warn('Canonical session finish sync failed:', error); }
    const oneOff = activeOneOffSession(appState);
    if (oneOff?.key === wk) {
      clearActiveOneOffSession(appState);
    }

    let saved = false;
    try {
      // The inline recovery panel is the one honest failure result here; a
      // transient toast would cover the review's safe actions.
      saved = await _saveState(true, { requireLocal: true, notifyFailure: false });
    } catch (error) {
      console.warn('Finish workout save failed:', error);
      saved = false;
    }
    if (!saved) {
      rollbackDraft();
      _finishSaveInFlight = false;
      _setSummarySaving(false);
      _setSummarySaveStatus(
        'Couldn’t save this workout on this device. Your draft is still open here — free space or export a backup, then try Finish again.',
        { recovery: true },
      );
      return false;
    }
  } catch (error) {
    console.warn('Finish workout failed before save:', error);
    rollbackDraft();
    _finishSaveInFlight = false;
    _setSummarySaving(false);
    _setSummarySaveStatus(
      'Couldn’t finish this workout. Your draft is still open here — try again.',
      { recovery: true },
    );
    return false;
  }

  _finishSaveInFlight = false;
  _setSummarySaving(false);
  _setSummarySaveStatus('');
  if (finishResult.ok) _resetPRAnnouncements();
  // End a temporary session gym switch (restores the default profile, keeping
  // the used profile recorded on the session) and clear a pending return plan.
  try {
    endSessionEquipmentTemporary(appState, wk, selectedDay);
    clearReturnPlan(appState);
    await _saveState(true);
  } catch (error) { console.warn('Post-finish equipment/return cleanup failed:', error); }

  const sumNotesEl = document.getElementById('summaryNotes');
  if (sumNotesEl) {
    const cockpitNotesEl = document.getElementById('sessionNotesInput');
    if (cockpitNotesEl) cockpitNotesEl.value = sumNotesEl.value;
  }
  const gymRpeEl = document.getElementById('sessionGymRpeCockpit');
  const runRpeEl = document.getElementById('runInputRpeCockpit');
  if (gymRpeEl) gymRpeEl.value = appState.weeks[wk].gymRpe[selectedDay] || '';
  if (runRpeEl) runRpeEl.value = appState.weeks[wk].runs[selectedDay]?.rpe || '';

  const sumModalEl = document.getElementById('summaryModal');
  if (sumModalEl) sumModalEl.classList.remove('active');

  try {
    stopAndResetWorkoutTimer(workoutSessionKey(appState, wk, selectedDay));
    dismissRestTimer();
    applyWorkoutPausedUi();
  } catch(e) { console.warn(e); }

  // The finish transaction owns every persisted field; switching tabs must
  // not re-commit stale cockpit inputs (or a pending draft) into the finished
  // session after the summary has been saved.
  if (_switchTab) _switchTab('home', { skipWorkoutCommit: true });

  // Finishing is a lifecycle choice, independent of perfect prescription
  // adherence. Repeated taps remain idempotent and do not duplicate recaps.
  if (finishResult.ok && !finishResult.alreadyFinished) {
    try {
      document.dispatchEvent(new CustomEvent('session:finished', {
        detail: { week: wk, day: selectedDay, outcome: 'finished', adherence: completion.outcome },
      }));
    } catch (_) {}
  } else if (finishResult.alreadyFinished) {
    showToast('Workout already finished');
  }
  return true;
}

/**
 * Complete-set-on-effort. Called only after a rating value was saved for an
 * INCOMPLETE set (never on clear, failure toggle, or a completed set). It
 * revalidates the captured workout and exact set row again immediately before
 * ticking, validates the row's CURRENT entered values without inventing a
 * load/reps, refuses warm-ups and already completed sets, then delegates to the
 * one existing validated completion owner — so the tick, PR detection, rest
 * timer and persistence run exactly once for the intended set.
 *
 * Independent L/R sets complete the rated side through the same validated
 * side-check owner; the parent set completes (and starts rest once) only when
 * the second side is ticked.
 * @param {any} detail Saved-effort callback detail with captured row/session identity.
 */
async function maybeCompleteSetFromEffort(detail) {
  const { liftName, setIndex, row: capturedRow, sessionKey: capturedSessionKey, side } = detail || {};
  const appState = _getState?.();
  if (!appState) return false;
  if (_workoutPausedNow(appState)) return false;
  if (!liftName || !Number.isInteger(setIndex) || setIndex < 0 || !capturedRow) return false;
  const wk = activeWorkoutWeekKey(appState);
  const selectedDay = activeWorkoutDayForWeek(appState, wk, _getSelectedDay());
  if ((workoutSessionKey(appState, wk, selectedDay) || '') !== (capturedSessionKey || '')) return false;
  const stored = appState.weeks?.[wk]?.lifts?.[selectedDay]?.[liftName]?.[setIndex];
  if (!stored || stored !== capturedRow || stored.c === true) return false;
  const escaped = (window.CSS && CSS.escape) ? CSS.escape(liftName) : liftName;
  const card = document.querySelector(`.cockpit-exercise[data-liftname="${escaped}"]`);
  const row = card?.querySelector(`.cockpit-set-row[data-set-index="${setIndex}"]`);
  if (!row) return false;
  if (row.classList.contains('is-complete')) return false;
  if (isWarmupSet(stored) || row.classList.contains('type-warmup')) return false;
  const rowMode = row.getAttribute('data-set-mode') || SET_MODE.REPS;
  const loadMode = row.getAttribute('data-load-mode') || 'weighted';

  if (side === 'left' || side === 'right') {
    const sideStored = stored.sides && typeof stored.sides === 'object' ? stored.sides[side] : null;
    if (!sideStored || sideStored.c === true) return false;
    const sideRow = row.querySelector(`.set-side-row[data-side-row="${side}"]`);
    const sideCheck = /** @type {HTMLInputElement|null} */ (sideRow?.querySelector(`.side-check[data-side="${side}"]`));
    if (!sideRow || !sideCheck || sideCheck.checked) return false;
    const verdict = validateSetEntry({
      weight: sideRow.querySelector(`.input-side-weight-node[data-side="${side}"]`)?.value ?? '',
      value: sideRow.querySelector(`.input-side-value-node[data-side="${side}"]`)?.value ?? '',
      mode: rowMode,
      loadMode,
    });
    const message = primarySetEntryMessage(verdict);
    if (!verdict.ok) {
      setRowMessage(row, message);
      return false;
    }
    if (message) setRowMessage(row, message);
    sideCheck.checked = true;
    return toggleIndependentSideCheck(sideCheck);
  }

  const checkbox = /** @type {HTMLInputElement|null} */ (row.querySelector('.gym-check'));
  if (!checkbox) return false;
  const completionKey = _completionKeyForRow(row);
  if (checkbox.checked || row.classList.contains('is-complete') || (completionKey && _setCompletionInFlight.has(completionKey))) return false;
  const weightInput = row.querySelector('.input-weight-node');
  const valueInput = _setValueInput(row);
  const verdict = validateSetEntry({
    weight: weightInput?.value ?? '',
    value: valueInput?.value ?? '',
    mode: rowMode,
    loadMode,
  });
  const message = primarySetEntryMessage(verdict);
  if (!verdict.ok) {
    setRowMessage(row, message);
    return false;
  }
  if (message) setRowMessage(row, message);
  checkbox.checked = true;
  await toggleGymCheckLoggingState(checkbox, { keepFocus: true });
  return true;
}

async function handleEffortSelectionSaved(detail) {
  const { cleared, side, liftName, setIndex, row } = detail || {};
  if (!cleared) {
    // Even re-selecting the stored rating on an incomplete set retries
    // completion; completed sets are refused inside maybeCompleteSetFromEffort.
    try { await maybeCompleteSetFromEffort(detail); } catch (error) { console.warn('Effort auto-completion failed:', error); }
  }
  if (side) {
    try {
      const appState = _getState();
      const wk = activeWorkoutWeekKey(appState);
      const day = activeWorkoutDayForWeek(appState, wk, _getSelectedDay());
      const stored = appState.weeks?.[wk]?.lifts?.[day]?.[liftName]?.[setIndex];
      const sideSet = stored?.sides?.[side];
      const button = row?.querySelector?.(`.side-effort-btn[data-side="${side}"]`);
      if (button && sideSet) {
        const mode = normalizeEffortMode(appState?.settings?.effortTrackingMode);
        const effort = effortForSet(sideSet);
        button.textContent = effort.rated ? formatEffort(sideSet, { scale: mode === 'rpe' ? 'rpe' : 'rir' }) : '—';
      }
    } catch (_) { /* best effort */ }
  }
  try { refreshSetSheet(); } catch (_) { /* sheet may not be open */ }
  try { syncRestRatingControl(); } catch (_) { /* rest dock may be unavailable */ }
}

// ==========================================
// EVENT DELEGATION ROUTER
// ==========================================
document.addEventListener('click', (e) => {
  const target = e.target.closest('[data-action]');
  if (!target) return;

  const action = target.getAttribute('data-action');

  // While paused, logging mutations in the cockpit are blocked; navigation,
  // Resume, Review/Finish and Discard remain reachable. The exercise container
  // is also inert, so this is defence in depth for delegated/programmatic taps.
  if (_workoutPausedNow(_getState?.()) && target.closest?.('#view-workout')) {
    const allowed = new Set([
      'toggle-workout-pause', 'open-finish-modal', 'back-to-train-landing',
      'open-workout-settings', 'close-workout-settings',
      'switch-tab', 'open-quick-start', 'open-exercise-detail', 'open-analytics', 'open-volume-breakdown',
    ]);
    if (!allowed.has(action || '')) return;
  }
  
  // Context extractors
  const exCard = target.closest('.cockpit-exercise');
  const liftName = exCard ? exCard.getAttribute('data-liftname') : target.getAttribute('data-liftname');
  const sIdx = parseInt(target.getAttribute('data-sidx'), 10);

  // The in-dock rating panel is non-modal: the rest clock and controls stay
  // live while it is open. Its own actions save or dismiss without leaving the
  // workout.
  if (action === 'open-rest-rating') { openRestRating(); return; }
  if (action === 'close-rest-rating') { closeRestRating(); return; }
  if (action === 'pick-rest-rating') {
    void pickRestRating(target).then((ok) => {
      if (!ok) return;
      try { refreshSetSheet(); } catch (_) { /* sheet may not be open */ }
      try { syncRestRatingControl(); } catch (_) { /* best effort */ }
    });
    return;
  }
  // WLC-05 inline effort picker. Its own values are resolved from the stored
  // set at action time; the callback updates the sheet/dock and delegates
  // completion to the one tick owner above.
  if (action === 'close-effort-picker') { closeEffortPicker(); return; }
  if (action === 'pick-effort') {
    void pickEffortValue(target.getAttribute('data-rir')).catch((error) => console.warn('Effort save failed:', error));
    return;
  }
  if (action === 'clear-effort') {
    void clearEffortRating().catch((error) => console.warn('Effort clear failed:', error));
    return;
  }
  if (action === 'toggle-effort-failure') {
    void toggleEffortPickerFailure().then((saved) => {
      if (!saved) return;
      try { refreshSetSheet(); } catch (_) { /* sheet may not be open */ }
      try { syncRestRatingControl(); } catch (_) { /* best effort */ }
    }).catch((error) => console.warn('Failure toggle failed:', error));
    return;
  }
  if (action === 'open-effort-picker') {
    closeSwipeRows();
    markSetRowsHintSeen();
    openEffortPicker(liftName, sIdx, {
      returnFocus: target,
      onSaved: handleEffortSelectionSaved,
      side: target.getAttribute('data-side') || undefined,
    });
    return;
  }
  // The per-set sheet owns its own controls, including the failure toggle that
  // already exists on the row — route those first so the sheet's copy is read
  // against the set it is actually showing.
  if (action.startsWith('set-sheet-') || action === 'close-set-sheet'
    || (action === 'toggle-set-failure' && target.closest('#setSheet'))) {
    handleSetSheetAction(target, action, liftName, sIdx);
    // Effort/type/removal from set options can change the dock's rating action
    // (for example clearing a rating or making the source row ineligible).
    syncRestRatingControl();
    return;
  }
  if (action === 'open-set-sheet') {
    if (target.classList.contains('set-prev-col') && tryApplyPreviousTap(target, liftName, sIdx)) return;
    closeSwipeRows(); markSetRowsHintSeen(); openSetSheet(liftName, sIdx); return;
  }
  if (action === 'dismiss-set-rows-hint') { markSetRowsHintSeen(); return; }
  // The calculator is its own stacked dialog: its controls live outside any
  // `.cockpit-exercise`, so they carry no lift context and read it from module
  // state instead.
  if (action === 'close-plate-sheet' || action === 'plate-use-weight') {
    handlePlateSheetAction(target, action);
    return;
  }

  if (action === 'log-all-target') logAllAtTarget(liftName);
  else if (action === 'use-previous-values') usePreviousValues(liftName);
  else if (action === 'apply-suggested-load') applySuggestedLoad(liftName);
  else if (action === 'open-volume-breakdown') {
    const appState = _getState?.();
    if (appState) {
      const activeWeek = activeWorkoutWeekKey(appState);
      const activeDay = activeWorkoutDay(appState, _getSelectedDay?.());
      openVolumeBreakdownSheet({
        state: appState,
        weekKey: activeWeek,
        day: activeDay,
        onJump: (name) => { try { jumpToExercise(name); } catch (_) {} },
      });
    }
  }
  else if (action === 'open-target-why') {
    const appState = _getState?.();
    const activeProgram = getProgramById(appState?.activeProgramId);
    if (activeProgram && appState) {
      const activeDay = activeWorkoutDay(appState, _getSelectedDay?.());
      const activeWeek = activeWorkoutWeekKey(appState);
      openRecommendationExplanation({
        state: appState,
        program: activeProgram,
        weekKey: activeWeek,
        dayKey: activeDay,
        liftKey: liftName,
        unit: appState.settings?.weightUnit === 'lbs' ? 'lbs' : 'kg',
        persist: () => _saveState?.(true),
        onUseTarget: () => applySuggestedLoad(liftName),
        onChanged: () => { try { renderWorkout(); } catch (_) {} },
        onEditRule: (result) => openRuleEditorForResult({ ...result, state: appState, program: activeProgram }),
        onViewHistory: () => { try { openExerciseDetail(liftName); } catch (_) {} },
      });
    }
  }
  else if (action === 'append-set') appendCustomSetRow(target, liftName);
  else if (action === 'append-warmup-set') appendWarmupSetRow(target, liftName);
  else if (action === 'append-drop-set') appendDropSetRow(target, liftName);
  else if (action === 'remove-set') {
    const shouldReturnFocus = document.activeElement === target;
    closeSwipeRows();
    void removeCustomSetRow(liftName, sIdx).then(() => {
      if (!shouldReturnFocus || !document.getElementById('view-workout')?.classList.contains('active')) return;
      const card = document.querySelector(`.cockpit-exercise[data-liftname="${CSS.escape(liftName)}"]`);
      const options = card?.querySelectorAll('.set-num-lbl');
      const next = options?.length ? options[Math.min(sIdx, options.length - 1)]
        : document.querySelector('.cockpit-exercise:not(.collapsed) .set-num-lbl')
          || document.querySelector('#view-workout [data-action="open-add-exercise"]');
      if (next instanceof HTMLElement) next.focus({ preventScroll: true });
    });
  }
  else if (action === 'cycle-set-type') cycleSetType(liftName, sIdx);
  else if (action === 'cycle-set-mode') cycleSetMode(liftName, sIdx);
  else if (action === 'set-load-mode') setSetLoadMode(liftName, sIdx, target.getAttribute('data-mode'));
  else if (action === 'cycle-load') cycleSetLoad(liftName, sIdx);
  else if (action === 'show-ss-panel') showSupersetLinkPanel(exCard);
  else if (action === 'open-exercise-options') openExerciseOptions(liftName);
  else if (action === 'link-superset') pairAsSuperset(liftName, target.getAttribute('data-partner'));
  else if (action === 'remove-from-superset') removeFromSuperset(target.getAttribute('data-member'));
  else if (action === 'unlink-superset') unpairSuperset(liftName);
  else if (action === 'toggle-accordion') toggleAccordionManual(exCard);
  else if (action === 'jump-to-exercise') jumpToExercise(liftName);
  else if (action === 'toggle-set-failure') toggleSetFailure(liftName, sIdx);
  else if (action === 'toggle-load-basis') toggleLoadBasis(liftName, sIdx);
  else if (action === 'edit-set-rest') void editSetRest(liftName, sIdx);
  else if (action === 'clear-set-rest') clearSetRest(liftName, sIdx);
  else if (action === 'edit-set-note') void editSetNote(liftName, sIdx);
  else if (action === 'toggle-workout-pause') { toggleWorkoutPause(); }
  else if (action === 'rest-adjust') adjustRestDuration(parseInt(target.getAttribute('data-delta'), 10));
  else if (action === 'open-add-exercise') openAddExerciseModal();
  else if (action === 'close-add-exercise') closeAddExerciseModal();
  else if (action === 'el-pick') pickExerciseFromLibrary(target.getAttribute('data-exname'));
  else if (action === 'toggle-multi-select') togglePickerMultiSelect();
  else if (action === 'el-remove-selected') removePickerSelection(target.getAttribute('data-el-uid'));
  else if (action === 'el-move-selected') movePickerSelection(target.getAttribute('data-el-uid'), target.getAttribute('data-dir'));
  else if (action === 'el-clear-selection') clearPickerSelection();
  else if (action === 'confirm-add-selected') void confirmAddSelectedExercises();
  else if (action === 'el-info') openExerciseDetail(target.getAttribute('data-exname'));
  else if (action === 'el-favourite') toggleExerciseFavourite(target.getAttribute('data-exname'));
  else if (action === 'el-show-more') showMoreExercises();
  else if (action === 'confirm-add-exercise') confirmAddExercise();
  else if (action === 'swap-exercise') openSwapModal(liftName);
  else if (action === 'swap-browse-all') openSwapLibrary(target.getAttribute('data-liftname'));
  else if (action === 'close-swap-exercise') closeSwapModal();
  else if (action === 'swap-pick') executeSwapExercise(target.getAttribute('data-exname'));
  else if (action === 'swap-confirm-custom') confirmCustomSwap();
  else if (action === 'open-reset-modal') openConfirmResetModal();
  else if (action === 'close-reset-modal') closeConfirmResetModal();
  else if (action === 'execute-reset') { _resetPRAnnouncements(); executeResetActiveDayMetrics(); }
  else if (action === 'open-finish-modal') openFinishSessionModal();
  else if (action === 'close-finish-modal') void closeFinishSessionModal();
  else if (action === 'cancel-finish-modal') cancelFinishSessionModal();
  else if (action === 'discard-finish-workout') discardFinishWorkout();
  else if (action === 'expand-run') document.getElementById('cockpitRunPanel')?.classList.remove('run-collapsed');
});

document.addEventListener('change', (e) => {
  const target = e.target;
  if (target.id === 'elCategoryFilter' || target.id === 'elEquipmentFilter' || target.id === 'elMuscleFilter') {
    renderExerciseLibraryList(document.getElementById('elSearchInput')?.value || '');
  } else if (target.classList.contains('input-weight-node') || target.classList.contains('input-set-value-node')) {
    updateInputState(target);
  } else if (target.classList.contains('gym-check')) {
    toggleGymCheckLoggingState(target);
  } else if (target.classList.contains('side-check')) {
    void toggleIndependentSideCheck(target);
  } else if (target.classList.contains('input-seg-weight-node') || target.classList.contains('input-seg-value-node')) {
    commitWorkoutUIState();
  } else if (target.classList.contains('input-side-weight-node') || target.classList.contains('input-side-value-node')) {
    commitWorkoutUIState();
  }
});

document.addEventListener('focusin', (e) => {
  const target = e.target;
  // Focusing a row is enough to answer for its GHOST target, so the athlete can
  // see the loading plan before typing. Typing is not required.
  if (target?.classList?.contains('input-weight-node')) {
    refreshCockpitPlateLines(target.closest?.('.cockpit-exercise'), target.closest?.('.cockpit-set-row'));
  }
  // Rapid precise entry: a keyboard/pointer focus selects an existing numeric
  // value so typing replaces it instead of appending to an old 100 kg.
  if (target?.classList?.contains('input-weight-node')
    || target?.classList?.contains('input-set-value-node')
    || target?.classList?.contains('input-side-weight-node')
    || target?.classList?.contains('input-side-value-node')) {
    try { target.select?.(); } catch (_) { /* best effort */ }
  }
});

document.addEventListener('focusout', (e) => {
  const target = e.target;
  if (target.matches('.input-weight-node, .input-set-value-node, .input-seg-weight-node, .input-seg-value-node, .input-side-weight-node, .input-side-value-node, #sessionNotesInput, #sessionGymRpeCockpit, #runInputDist, #runInputTime, #runInputRpeCockpit, #runInputPace, #runInputNotes')) {
    commitWorkoutUIState();
  }
  // A focus move WITHIN the same row (weight → reps) keeps that row's answer;
  // leaving it hides the transient line unless the persistent setting is on.
  if (target.matches?.('.input-weight-node')) {
    const row = target.closest?.('.cockpit-set-row');
    const card = target.closest?.('.cockpit-exercise');
    if (row && card) {
      const nextRow = e.relatedTarget?.closest?.('.cockpit-set-row') || null;
      refreshCockpitPlateLines(card, nextRow === row ? row : null);
    }
  }
});

/**
 * Keep the NEXT working row's ghost in step with what was just entered here.
 * Presentation only: `data-prescribed` (the adherence baseline) is untouched,
 * so the coach's target is still what a completed set is measured against.
 * A corrected source (0 reps, blank hold or negative weight) restores that
 * row's own rendered ghost instead of leaving a stale copy.
 * @param {HTMLElement|null} row
 */
function syncNextRowGhost(row) {
  const card = row?.closest?.('.cockpit-exercise');
  if (!card) return;
  const rows = Array.from(card.querySelectorAll('.cockpit-set-row'));
  const index = rows.indexOf(row);
  if (index < 0) return;
  const rawWeight = row.querySelector('.input-weight-node')?.value?.trim() || '';
  const numericWeight = rawWeight ? Number(rawWeight) : NaN;
  const weight = Number.isFinite(numericWeight) && numericWeight >= 0 ? rawWeight : '';
  const rawReps = row.querySelector('.input-reps-node')?.value?.trim() || '';
  const numericReps = rawReps ? Number(rawReps) : NaN;
  const reps = Number.isFinite(numericReps) && Number.isInteger(numericReps) && numericReps >= 1
    ? rawReps : '';
  for (let i = index + 1; i < rows.length; i++) {
    const next = rows[i];
    if (next.classList.contains('type-warmup')) continue;
    const weightInput = next.querySelector('.input-weight-node');
    const repsInput = next.querySelector('.input-reps-node');
    if (weightInput && !weightInput.value) {
      weightInput.placeholder = weight || weightInput.getAttribute('data-ghost-default') || '';
    }
    if (repsInput && !repsInput.value) {
      repsInput.placeholder = reps || repsInput.getAttribute('data-ghost-default') || '';
    }
    return;
  }
}

// A numeric field's keyboard "next" key walks weight → value → the next set's
// weight. At the last set it lands on the tick, so the keyboard can finish the
// exercise without a reach back to the row.
document.addEventListener('keydown', (e) => {
  const target = e.target;
  if (e.key !== 'Enter' || !target?.classList) return;
  const isWeight = target.classList.contains('input-weight-node');
  const isValue = target.classList.contains('input-set-value-node');
  const sideWeight = target.classList.contains('input-side-weight-node');
  const sideValue = target.classList.contains('input-side-value-node');
  if (!isWeight && !isValue && !sideWeight && !sideValue) return;
  e.preventDefault();
  const row = target.closest('.cockpit-set-row');
  if (!row) return;
  if (sideWeight || sideValue) {
    const side = target.getAttribute('data-side') === 'right' ? 'right' : 'left';
    if (sideWeight) {
      const next = row.querySelector(`.input-side-value-node[data-side="${side}"]`);
      if (next) { next.focus(); try { next.select(); } catch (_) {} }
      return;
    }
    if (side === 'left') {
      const nextWeight = row.querySelector('.input-side-weight-node[data-side="right"]');
      if (nextWeight) { nextWeight.focus(); try { nextWeight.select(); } catch (_) {} }
      return;
    }
    const rightCheck = row.querySelector('.side-check[data-side="right"]');
    if (rightCheck) { rightCheck.focus(); return; }
    const advanced = focusNextSetRow(row);
    if (!advanced) row.querySelector('.gym-check')?.focus();
    return;
  }
  if (isWeight) {
    const value = _setValueInput(row);
    if (value) {
      value.focus();
      try { value.select(); } catch (_) {}
    }
    return;
  }
  const advanced = focusNextSetRow(row);
  if (!advanced) row.querySelector('.gym-check')?.focus();
});

document.addEventListener('input', (e) => {
  const target = e.target;
  // Clear an inline entry error the moment the athlete starts answering it.
  // This lives on `input` rather than `change` because `change` only fires on
  // blur — the complaint would otherwise sit there through the whole retype.
  // It only CLEARS; re-validating per keystroke would flag "-" and "1." as the
  // number is still being typed. The verdict is re-taken when they tick.
  if (target.classList?.contains('input-weight-node') || target.classList?.contains('input-set-value-node')) {
    setRowMessage(target.closest?.('.cockpit-set-row'), null);
  }
  // G2: a unilateral row states its per-side split as the total is typed.
  if (target.classList?.contains('input-reps-node')) {
    const hint = target.closest?.('.cockpit-set-row')?.querySelector('[data-per-side]');
    if (hint) hint.textContent = perSideRepsLabel(target.value) || 'total reps';
  }
  // The ghost of the next set follows this one, so the athlete sees the load
  // they just used rather than the original prescription.
  if (target.classList?.contains('input-weight-node') || target.classList?.contains('input-reps-node')) {
    syncNextRowGhost(target.closest?.('.cockpit-set-row'));
  }
  if (target.classList?.contains('input-seg-weight-node') || target.classList?.contains('input-seg-value-node')) {
    _scheduleSave();
  }
  // Live T1 Block-2 back-off recalculation: editing a top-set (rep-max) weight
  // immediately refreshes the suggested back-off loads in the same card.
  if (target.classList && target.classList.contains('input-weight-node')) {
    const row = target.closest?.('.cockpit-set-row');
    if (row && row.getAttribute('data-set-role') === 'repmax') {
      recalcJtBackoff(target.closest('.cockpit-exercise'));
    }
    // P4: a typed target total answers "what goes on each side?" at the field.
    // The row is passed explicitly so a synthetic input event (the audit) and a
    // real keystroke take the same path, with no dependence on activeElement.
    refreshCockpitPlateLines(target.closest?.('.cockpit-exercise'), row);
  }
  if (target.matches('#runInputDist, #runInputTime, #runInputRpeCockpit, #runInputPace, #runInputNotes')) {
    const state = _getState();
    const day = activeWorkoutDay(state, _getSelectedDay());
    handleRunLoggingInput(target, {
      appState: state,
      weekKey: activeWorkoutWeekKey(state),
      selectedDay: day,
    });
  }
});


// Keep the paused presentation in sync when the native notification Pause /
// Resume action or timer restoration changes canonical state.
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
  document.addEventListener('workout:pause-changed', () => {
    try { applyWorkoutPausedUi(); } catch (_) { /* best effort */ }
  });
}
