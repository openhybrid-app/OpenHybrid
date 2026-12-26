// @ts-check
// Mobile-first custom program editor. Stored programs intentionally retain the
// v1 bare-string exercise shape; the deeper per-exercise prescription contract
// remains R20. This surface only exposes behaviour the workout engine supports.

import { icon } from './ui/icons.js';
import { goBack } from './navigation/history.js';
import { plural, escapeHtml, safeAssignOwn } from './util.js';
import {
  saveStateToLocalStorage, getProgramById, appState, reconcileActiveProgramEdits,
  captureProgramRevision, listProgramRevisions, restoreProgramRevision,
} from './state.js';
import { trackVisibleViewport } from './ui/visible-viewport.js';
import { getWeekModifier } from './schema.js';
import { liftTarget } from './engine.js';
import {
  browseExercises, canonicalExerciseId, EQUIPMENT, EXERCISE_CATEGORIES,
  EXERCISE_CATEGORY_LABELS, MUSCLE_GROUPS, equipmentLabel, normaliseExerciseName,
} from './exercises/catalog.js';
import { openExerciseDetail } from './exercises/detail.js';
import {
  ensureWeeklyMods, setWeekField, markWeekDeload, isDeloadWeek, weekKeys,
  PROGRESSION_SHAPES, DELOAD_CADENCES, planProgressionShape, applyProgressionShape,
  describeProgressionPlan, sameWeekModifier, formatWeekModifier,
  previewCopyForward, applyCopyForward, previewProgressionShape, restoreProgression,
} from './programs/progression.js';
import { PROGRESSION_STYLES, normalizeProgressionStyle, resolveProgressionStrategy } from './programs/progression-style.js';
import {
  EDITOR_DAYS, EDITOR_DAY_LABELS, copyProgramDay, dayTrainingSummary,
  previewProgramWeek, programEditorSummary, normaliseProgramName, validateProgramDraft,
  replaceProgramExercise, addProgramExercise, removeProgramExercise,
  moveProgramExercise, makeProgramDayRest,
  captureProgramDraft, restoreProgramDraft,
  moveProgramDay, applyRoutineToProgramDay, freeProgramDays,
} from './programs/editor-model.js';
import { closeManagedModal, openManagedModal } from './ui/modal-stack.js';
import { buildExerciseRowHTML, exerciseRowMenuItems } from './programs/exercise-row.js';
import {
  clearLiftTarget, effortTargetText, setLiftTarget, targetFor, effectiveTargetFor,
  weekTargetFor, duplicateWeekSetup,
} from './programs/editor/prescriptions.js';
import { explainLiftPrescription } from './programs/prescription-source.js';
import { dayBlueprintForWeek, prepareWeekDayEdit, clearWeekDayOverride, clearWeekLayoutOverride, copyWeekLayoutOverride, applyWeekLayoutToFuture, hasWeekLayoutOverride, hasAnyWeekLayoutOverride, normalizeDayBlueprint } from './programs/week-overrides.js';
import {
  ACTIVITY_MODALITIES, ACTIVITY_INTENSITIES, normalizeDayActivity, plannedActivityText,
} from './programs/hybrid-plan.js';
import { openActionMenu } from './ui/action-menu.js';
import { displayWeightString, toCanonicalWeight } from './metrics/weight-unit.js';
import { openExerciseOptions } from './workout/exercise-options.js';
import {
  effectiveMusclePriorities, musclePriorityLabel, projectProgramMuscleCredits,
  volumeReferenceForPriority,
} from './analytics/volume-guide.js';
import { MUSCLE_LABELS } from './analytics/calculations/volume-landmarks.js';
import { analyseProgramDraft, isDraftProgram } from './programs/studio-model.js';
import { isFavourite, setFavourite, sortFavouritesFirst } from './exercises/favourites.js';
import { confirmModal } from './ui/confirm-modal.js';
import { showToast } from './toast.js';
import {
  hasCanonicalPlan, editableCanonicalPlan, commitCanonicalPlan,
  applyTargetPatchToCanonicalPlan, planWithUpdatedPolicy, findCanonicalBlockForLiftKey,
  findCanonicalBlocks, canonicalPlanSummary,
} from './progression/canonical-plan.js';
import { openSetPlanBuilder, planSummaryForLift } from './workout/set-plan-builder-ui.js';
import { prepareSetPlanForSave } from './set-plan/set-plan-authoring.js';
import { openPolicySheet, POLICY_LABELS } from './progression/policy-ui.js';
import { openTrainingMaxManager } from './progression/training-max-ui.js';
import { listTrainingMaxes, activeTrainingMax, trainingMaxUsage } from './progression/training-max-store.js';
import { policySummary, normalizeProgressionPolicy, normalizeDeloadRule } from './progression/policy.js';
import { readAvailableEquipment } from './equipment-profiles.js';
import { resolveExercise } from './exercises/catalog.js';
import { todayKey } from './dates.js';

let activeBuilderId = null;
let activeSection = 'plan';
let builderTab = 'schedule';
let selectedDay = 'mon';
let planDetailsOpen = false;
let previewWeek = '1';
let pickerTarget = null;
let pickerViewportTeardown = null;
let reconciliation = { updatedDays: 0, preservedDays: 0 };
// Simple vs Advanced progression editing (Phase 4C). Simple asks the one
// question — how should this get harder — and writes the whole block; Advanced
// is the existing per-week grid, kept intact for weekly targets and deloads.
let progressionMode = 'simple';
// null = edit the repeating template; numeric string = edit only that program week.
/** @type {string|null} */
let scopeWeek = null;
/** @type {import('./programs/progression.js').ProgressionShapeId} */
let shapeChoice = 'steady';
let deloadEvery = 0;
// One undo for every plan-changing edit in the editor — remove, replace, add,
// reorder, rest-day, copy-day and progression. Interaction principle 5 prefers
// Undo over repeated confirmation dialogs, and the builder previously had the
// dialogs without the Undo. Single level, in memory, cleared when a different
// program is opened.
let editorUndo = null;
let saveFailed = false;
let saveInFlight = null;
let savedProgramJson = null;
let revisionCaptured = false;
// Which plan-screen disclosures are open. Kept across re-renders so an edit
// inside Progression/Checks does not collapse the section the athlete is in.
const _openFolds = new Set();
// Exercise picker lightweight filters / multi-select (ephemeral).
const pickerUi = { multi: false, favourites: false, recent: false, custom: false, mine: false };
let pickerSelected = new Set();

function getProgram() { return getProgramById(activeBuilderId); }

function scopedWeekLabel() { return scopeWeek ? `Week ${scopeWeek}` : 'Repeating template'; }
function viewDay(program, day) {
  return scopeWeek ? dayBlueprintForWeek(program, scopeWeek, day) : program?.days?.[day];
}
function editableDay(program, day) {
  if (!program || !day) return null;
  ensureDays(program);
  return scopeWeek ? prepareWeekDayEdit(program, scopeWeek, day) : program.days[day];
}
function restDayBlueprint() {
  return { title: 'Rest', badge: 'Rest', color: 'var(--text-muted)', desc: '', runs: 'Rest', lifts: [] };
}
function copyScopedTargets(program, sourceDay, targetDay) {
  if (!scopeWeek || !program) return;
  const day = viewDay(program, sourceDay) || {};
  for (const name of (day.lifts || [])) {
    const target = effectiveTargetFor(program, sourceDay, name, scopeWeek);
    if (target) setLiftTarget(program, targetDay, name, target, { week: scopeWeek });
  }
}

function ensureDays(program) {
  if (!program.days || Array.isArray(program.days)) program.days = {};
  EDITOR_DAYS.forEach((day) => {
    if (!program.days[day] || typeof program.days[day] !== 'object') {
      program.days[day] = { title: 'Rest', badge: 'Rest', color: 'var(--text-muted)', desc: '', runs: 'Rest', lifts: [] };
    }
    if (!Array.isArray(program.days[day].lifts)) program.days[day].lifts = [];
    if (typeof program.days[day].runs !== 'string') program.days[day].runs = 'Rest';
  });
}

function setSaveStatus(label) {
  const status = document.getElementById('builderSaveStatus');
  if (status) status.textContent = label;
}

/** One-row minimum, growing with the wrapped name without a full repaint. */
function resizeProgramNameField(element) {
  if (!(element instanceof HTMLTextAreaElement)) return;
  element.style.height = 'auto';
  element.style.height = `${Math.max(48, element.scrollHeight)}px`;
}

window.addEventListener('resize', () => {
  resizeProgramNameField(document.getElementById('programEditorTitle'));
});

function persistProgram({ reconcile = true } = {}) {
  const program = getProgram();
  if (!program) { setSaveStatus('Couldn’t save — reopen this program'); return false; }
  // Snapshot the previously saved plan once per editing session, before the
  // first change commits. Revisions contain plan content only (never logs).
  if (!revisionCaptured && savedProgramJson && activeBuilderId) {
    try {
      const previous = JSON.parse(savedProgramJson);
      if (JSON.stringify(previous) !== JSON.stringify(program)) {
        captureProgramRevision(activeBuilderId, previous, {
          reason: 'Edited plan', weekNumber: Math.max(1, parseInt(String(appState.currentWeek || '1'), 10) || 1),
        });
        revisionCaptured = true;
      }
    } catch (err) { console.warn('Could not snapshot plan revision:', err); }
  }
  // Reconcile can touch a lot of stored weeks; a failure here must NEVER abort
  // the caller mid-edit, because handlers persist BEFORE they re-render — an
  // uncaught throw would leave the change unrendered and the editor frozen.
  if (reconcile) {
    try { reconciliation = reconcileActiveProgramEdits(program.id); }
    catch (err) { console.error('Program reconcile failed (edit still applied):', err); }
  }
  setSaveStatus('Saving on this device…');
  saveFailed = false;
  updateSaveFailureUI();
  const pendingSnapshot = JSON.stringify(program);
  // saveStateToLocalStorage is async and resolves to the real local-write result
  // (false when the write is suppressed — e.g. a pending recovery gate — or fails
  // on quota). Report that honestly instead of always claiming "Saved".
  saveInFlight = Promise.resolve()
    .then(() => saveStateToLocalStorage(true))
    .then((ok) => {
      saveFailed = ok === false;
      if (!saveFailed) savedProgramJson = pendingSnapshot;
      else applyPendingProgramSnapshot(pendingSnapshot);
      setSaveStatus(saveFailed
        ? 'Couldn’t save on this device — finish setup or free up storage'
        : 'Saved on this device');
      updateSaveFailureUI();
      return !saveFailed;
    })
    .catch((err) => {
      console.error('Program save failed:', err);
      saveFailed = true;
      applyPendingProgramSnapshot(pendingSnapshot);
      setSaveStatus('Couldn’t save — try again');
      updateSaveFailureUI();
      return false;
    });
  return true;
}

/**
 * The shared local store rolls an in-memory state back to its last committed
 * document when a write fails. In the editor the athlete can still see the
 * edit they just made, so keep that exact plan draft in the live object while
 * `saveFailed` is true; Retry persists it and Discard restores `savedProgramJson`.
 */
function applyPendingProgramSnapshot(json) {
  if (!json) return;
  let snapshot;
  try { snapshot = JSON.parse(json); } catch { return; }
  const program = getProgram();
  if (!program || typeof program !== 'object') return;
  for (const key of Object.keys(program)) if (!(key in snapshot)) delete program[key];
  safeAssignOwn(program, snapshot);
}

function updateSaveFailureUI() {
  const retry = document.getElementById('builderRetrySave');
  if (retry) retry.hidden = !saveFailed;
  const editor = document.querySelector('#builderViewContainer .program-editor');
  if (editor) editor.classList.toggle('is-save-failed', saveFailed);
  const banner = document.getElementById('builderSaveError');
  if (banner) {
    banner.hidden = !saveFailed;
    banner.textContent = saveFailed
      ? 'Not saved yet — this edit is open in this editor only. Earlier saved changes are safe on this device; retry save to keep this latest edit, or stay here. Closing or reloading discards only this latest edit.'
      : '';
  }
}

function retryProgramSave() {
  const program = getProgram();
  if (program && activeBuilderId) persistProgram();
}

window.addEventListener('beforeunload', (event) => {
  if (!saveFailed || !activeBuilderId) return;
  event.preventDefault();
  event.returnValue = 'Your latest plan edits could not be saved on this device.';
  return event.returnValue;
});

// Bottom navigation is still visible behind the editor. When an edit is
// unsaved, tapping another destination must not silently navigate away from
// it: hold the navigation, run the same stay/retry-or-discard guard as Back.
document.addEventListener('click', (event) => {
  if (!saveFailed || !activeBuilderId) return;
  const target = event.target instanceof Element ? event.target.closest('.bottom-nav [data-target]') : null;
  if (!target) return;
  const builder = document.getElementById('builderViewContainer');
  if (!builder || builder.style.display === 'none') return;
  event.preventDefault();
  event.stopImmediatePropagation();
  void requestCloseBuilder();
}, true);

/**
 * Snapshot the plan before an edit that changes it. Call BEFORE mutating —
 * the snapshot is what "Undo" restores.
 */
function markUndoable(label) {
  const program = getProgram();
  if (program) editorUndo = captureProgramDraft(program, label);
}

function undoLastEdit() {
  const program = getProgram();
  if (!program || !editorUndo) return;
  const label = editorUndo.label;
  restoreProgramDraft(program, editorUndo);
  editorUndo = null;
  // The restored plan is authoritative again; re-run the same guards openBuilder
  // uses so a restore can never leave a malformed day or week table behind.
  ensureDays(program);
  ensureWeeklyMods(program);
  persistProgram();
  renderBuilderUI();
  setSaveStatus(`Undone · ${label}`);
}

/**
 * The undo strip. Rendered above the section body so it is visible from any tab
 * — the edit that needs taking back is often not on the tab you ended up on.
 */
function renderUndoBar() {
  if (!editorUndo) return '';
  return `
    <div class="program-editor__undobar" role="status">
      <span>${escapeHtml(editorUndo.label)}</span>
      <button class="program-editor__undobar-btn" data-action="b-undo">Undo</button>
    </div>`;
}

export function openBuilder(programId) {
  activeBuilderId = programId;
  const program = getProgram();
  if (!program) return;
  ensureDays(program);
  ensureWeeklyMods(program);
  selectedDay = EDITOR_DAYS.find((day) => dayTrainingSummary(program.days[day]).training) || 'mon';
  activeSection = 'plan';
  builderTab = 'schedule';
  planDetailsOpen = false;
  previewWeek = '1';
  reconciliation = { updatedDays: 0, preservedDays: 0 };
  // Per-programme state: an Undo from the last program must never be offered
  // against this one, and Simple is the default entry point for every plan.
  progressionMode = 'simple';
  scopeWeek = null;
  shapeChoice = 'steady';
  deloadEvery = 0;
  editorUndo = null;
  saveFailed = false;
  revisionCaptured = false;
  _openFolds.clear();
  pickerUi.multi = false; pickerUi.favourites = false; pickerUi.recent = false; pickerUi.custom = false; pickerUi.mine = false;
  pickerSelected = new Set();

  const container = document.getElementById('builderViewContainer');
  if (container) container.style.display = 'block';
  for (const id of ['programLibraryScreen', 'programDetailScreen']) {
    const sibling = document.getElementById(id);
    if (sibling) sibling.style.display = 'none';
  }
  savedProgramJson = JSON.stringify(program);
  renderBuilderUI();
  updateSaveFailureUI();
  try { window.scrollTo(0, 0); } catch { /* best effort */ }
}

export function captureBuilderPosition() {
  const screen = document.getElementById('builderViewContainer');
  if (screen?.style.display !== 'block') return null;
  const id = activeBuilderId;
  const position = /** @type {const} */ ([activeSection, selectedDay, previewWeek, progressionMode, deloadEvery, builderTab, scopeWeek]);
  const shape = shapeChoice;
  const summary = reconciliation;
  const folds = [..._openFolds];
  return () => {
    if (!getProgramById(id)) return false;
    if (activeBuilderId !== id) editorUndo = null;
    activeBuilderId = id;
    [activeSection, selectedDay, previewWeek, progressionMode, deloadEvery, builderTab, scopeWeek] = position;
    shapeChoice = shape;
    reconciliation = summary;
    _openFolds.clear();
    folds.forEach((fold) => _openFolds.add(fold));
    renderBuilderUI();
    return true;
  };
}

function renderBuilderUI() {
  const program = getProgram();
  const container = document.getElementById('builderViewContainer');
  if (!program || !container) return;
  const existingDetails = /** @type {HTMLDetailsElement|null} */ (document.getElementById('builderPlanDetails'));
  if (existingDetails) planDetailsOpen = existingDetails.open;
  ensureDays(program);
  ensureWeeklyMods(program);
  const isDay = activeSection === 'day';

  // A render failure for one section must not freeze the whole editor (which is
  // indistinguishable to the user from "my edit didn't apply").
  let body;
  try {
    if (isDay) body = renderSchedule(program);
    else if (builderTab === 'progression') body = renderProgression(program);
    else if (builderTab === 'analysis') body = renderAnalysisScreen(program);
    else body = renderPlanScreen(program);
  } catch (err) {
    console.error('Program editor section render failed:', err);
    body = `<section class="program-editor__section-error"><p>This section couldn’t be displayed. Your program is safe — reopen it, and let us know if it keeps happening.</p></section>`;
  }

  container.innerHTML = `
    <div class="program-editor">
      <div class="program-editor__topbar">
        <button class="subview-back-btn program-editor__back" data-action="close-builder">← Plans</button>
        <span id="builderSaveStatus" class="program-editor__save" role="status">Saved on this device</span>
        <button type="button" id="builderRetrySave" class="program-editor__retry" data-action="b-retry-save" hidden>Retry save</button>
      </div>
      <div id="builderSaveError" class="program-editor__save-error" role="alert" hidden></div>
      ${isDay ? '' : renderPlanHero(program)}
      ${isDay ? '' : renderSectionNav()}
      ${renderUndoBar()}
      <div class="program-editor__body">${body}</div>
    </div>
  `;
  resizeProgramNameField(document.getElementById('programEditorTitle'));
  const planDetails = /** @type {HTMLDetailsElement|null} */ (document.getElementById('builderPlanDetails'));
  if (planDetails) planDetails.addEventListener('toggle', () => { planDetailsOpen = planDetails.open; });
  updateSaveFailureUI();
}

/** The plan's identity, compact and editable inline. */
function renderPlanHero(program) {
  const summary = programEditorSummary(program);
  const active = appState.activeProgramId === program.id;
  const draft = isDraftProgram(program);
  const weeks = Math.max(1, parseInt(String(program.totalWeeks || 12), 10) || 12);
  const focusText = String(program.dossier?.focus || '').trim() || 'No focus';
  return `
    <section class="program-editor__hero" aria-labelledby="programEditorTitleHeading">
      <div class="program-editor__hero-head">
        <h1 id="programEditorTitleHeading" class="program-editor__title">Edit plan</h1>
        <p class="program-editor__summary" aria-label="Plan summary">${summary.strengthDays} strength day${summary.strengthDays === 1 ? '' : 's'} · ${summary.runDays} run day${summary.runDays === 1 ? '' : 's'} · ${summary.totalExercises} exercise${summary.totalExercises === 1 ? '' : 's'}</p>
      </div>
      <div class="program-editor__detail">
        <label class="program-editor__field-label" for="programEditorTitle">Plan name</label>
        <textarea id="programEditorTitle" class="program-editor__title-input" rows="1" maxlength="70"
          data-action="b-program-name" placeholder="Plan name" spellcheck="false">${escapeHtml(program.name || '')}</textarea>
      </div>
      ${draft ? '<p class="program-editor__draft-note" role="status">Draft · add a training day to make this plan activatable. It will not activate automatically.</p>' : ''}
      <details class="program-editor__hero-details" id="builderPlanDetails"${planDetailsOpen ? ' open' : ''}>
        <summary><span>Focus &amp; length</span><b>${escapeHtml(focusText)} · ${weeks} week${weeks === 1 ? '' : 's'}</b></summary>
        <div class="program-editor__details-grid">
          <div class="program-editor__detail">
            <label class="program-editor__field-label" for="programEditorFocus">Focus</label>
            <input id="programEditorFocus" type="text" maxlength="80" value="${escapeHtml(program.dossier?.focus || '')}" data-action="b-program-focus" placeholder="e.g. Strength + 10K">
          </div>
          <div class="program-editor__detail">
            <label class="program-editor__field-label" for="programEditorWeeks">Length</label>
            <div class="program-editor__weeks-input"><input id="programEditorWeeks" type="number" min="1" max="52" value="${escapeHtml(String(program.totalWeeks || 12))}" data-action="b-program-weeks" aria-label="Plan length in weeks"><span>weeks</span></div>
          </div>
        </div>
      </details>
      ${active ? `<div class="program-editor__active-note"><strong>Active plan</strong> <span>Changes apply to workouts you haven’t started.</span></div>
      <p class="program-editor__history-note">Logged workouts and past planned days are preserved. Editing creates a reversible plan revision.</p>` : ''}
    </section>`;
}

/** Schedule / Progression / Analysis tabs — each edits one concern, one at a time. */
function renderSectionNav() {
  const tabs = [['schedule', 'Schedule'], ['progression', 'Progression'], ['analysis', 'Analysis']];
  return `
    <nav class="program-editor__section-nav" role="tablist" aria-label="Plan sections">
      ${tabs.map(([id, label]) => `<button type="button" role="tab"
          class="program-editor__section-link${builderTab === id ? ' is-active' : ''}"
          aria-selected="${builderTab === id}" data-action="b-section" data-section="${id}">${label}</button>`).join('')}
    </nav>`;
}

/** Schedule: clean vertical weekly rows. Live analysis lives in its own tab. */
function renderPlanScreen(program) {
  const weekKey = scopeWeek || String(appState.currentWeek || '1');
  const weekPreview = previewProgramWeek(program, weekKey, appState);
  const tiles = EDITOR_DAYS.map((key) => {
    const day = viewDay(program, key) || {};
    const item = dayTrainingSummary(day);
    const preview = weekPreview.find((entry) => entry.key === key);
    const sets = (preview?.lifts || []).reduce((n, lift) => n + (Number(lift.sets) || 0), 0);
    const strengthBits = [
      item.lifts ? `${item.lifts} exercise${item.lifts === 1 ? '' : 's'}` : '',
      sets ? `${sets} ${plural(sets, 'set')}` : '',
    ].filter(Boolean).join(' · ');
    const conditioning = item.hasRun ? (plannedActivityText(day) || String(day.runs || '').trim() || 'Run') : '';
    const title = String(day.title || (item.training ? 'Training' : 'Rest'));
    const metaText = item.training
      ? [strengthBits, conditioning].filter(Boolean).join(' · ')
      : 'Rest day · Add training';
    const titleText = escapeHtml(title);
    const secondary = item.training
      ? `${strengthBits ? `<small class="program-editor__day-summary">${escapeHtml(strengthBits)}</small>` : ''}${conditioning ? `<small class="program-editor__day-cond">${escapeHtml(conditioning)}</small>` : ''}`
      : '<small class="program-editor__rest-add"><span aria-hidden="true">+</span> Add training</small>';
    return `<div class="program-editor__day program-editor__day-tile${item.training ? ' has-training' : ' is-rest'}"
              data-day="${key}" draggable="true" role="listitem" aria-label="${escapeHtml(`${EDITOR_DAY_LABELS[key]} · ${title} · ${metaText}`)}">
      <span class="program-editor__day-grip" aria-hidden="true"><svg viewBox="0 0 12 18" width="12" height="18" focusable="false" aria-hidden="true"><circle cx="3" cy="3" r="1.5" fill="currentColor"/><circle cx="9" cy="3" r="1.5" fill="currentColor"/><circle cx="3" cy="9" r="1.5" fill="currentColor"/><circle cx="9" cy="9" r="1.5" fill="currentColor"/><circle cx="3" cy="15" r="1.5" fill="currentColor"/><circle cx="9" cy="15" r="1.5" fill="currentColor"/></svg></span>
      <button type="button" class="program-editor__day-open" data-action="b-select-day" data-day="${key}">
        <span class="program-editor__day-row-day">${EDITOR_DAY_LABELS[key].slice(0, 3)}</span>
        <span class="program-editor__day-row-body"><strong>${titleText}</strong>${secondary}</span>
      </button>
      <button type="button" class="program-editor__day-menu" data-action="b-day-menu" data-day="${key}"
              aria-label="Actions for ${escapeHtml(EDITOR_DAY_LABELS[key])}" aria-haspopup="menu" aria-expanded="false">•••</button>
    </div>`;
  }).join('');

  const weekOptions = weekKeys(program).map((week) => `<option value="${escapeHtml(week)}"${scopeWeek === String(week) ? ' selected' : ''}>Week ${escapeHtml(week)}</option>`).join('');
  const overrideActive = scopeWeek != null && hasWeekLayoutOverride(program, scopeWeek);
  const scopeBanner = scopeWeek == null
    ? '<p class="program-editor__scope-banner"><strong>Repeating template</strong> <span>applies to every week unless a week has its own layout.</span></p>'
    : `<div class="program-editor__scope-banner program-editor__scope-banner--week" role="status">
        <p><strong>Editing Week ${escapeHtml(scopeWeek)} only.</strong> <span>${overrideActive ? 'This week has its own layout; unedited days still inherit the template.' : 'Changes here create a week override; the repeating template is unchanged.'}</span></p>
        ${overrideActive ? `<div class="program-editor__scope-actions">
          <button type="button" class="program-editor__style-reset" data-action="b-week-layout-reset">Reset week to template</button>
          <button type="button" class="program-editor__style-reset" data-action="b-week-layout-future" data-wk="${escapeHtml(scopeWeek)}">Apply to later weeks…</button>
        </div>` : ''}
      </div>`;
  return `
    <section id="builderSection-schedule" aria-labelledby="builderPlanTitle">
      <div class="program-editor__section-heading program-editor__heading--compact">
        <div><h2 id="builderPlanTitle">Schedule</h2><p>Tap a day to edit. Drag a row or use ••• to move, swap or duplicate.</p></div>
      </div>
      <div class="program-editor__scope-bar">
        <label class="program-editor__field"><span>Layout scope</span>
          <select id="builderLayoutScope" data-action="b-week-scope" aria-label="Which weeks this layout edit applies to">
            <option value=""${scopeWeek == null ? ' selected' : ''}>All weeks · repeating template</option>
            ${weekOptions}
          </select>
        </label>
      </div>
      ${scopeBanner}
      <div class="program-editor__day-list program-editor__week-board" role="list" aria-label="Weekly training planner">${tiles}</div>
    </section>
  `;
}

/** Analysis: live program check plus the logger checks/preview in one tab. */

function buildTargetProgressionChecks(program, weekKey = '1') {
  const issues = [];
  if (!hasCanonicalPlan(program)) return issues;
  const plan = program.prescriptionPlan;
  const available = readAvailableEquipment(appState);
  const setupCtxByKey = new Map();
  for (const [day, blocks] of Object.entries(plan.days || {})) {
    for (const block of Array.isArray(blocks) ? blocks : []) {
      const name = block?.exerciseName || block?.exerciseId || 'Exercise';
      const baseName = String(name).replace(/\s+·\s+Block\s+\d+$/i, '').trim();
      let setup = setupCtxByKey.get(baseName);
      if (!setup) { setup = resolveSheetSetup(appState, baseName); setupCtxByKey.set(baseName, setup); }
      const exercise = resolveExercise(baseName);
      const missingEquipment = (exercise?.equipment || []).filter((key) => key in available && available[key] === false);
      if (missingEquipment.length) {
        issues.push({ level: 'warning', message: `Equipment not available for ${name}: ${missingEquipment.join(', ')}` });
      }
      for (const set of Array.isArray(block?.sets) ? block.sets : []) {
        if (set?.load?.kind === 'trainingMaxPercent') {
          const tm = activeTrainingMax(appState, {
            exerciseId: block.exerciseId,
            setupId: setup.id ?? null,
            equipmentProfileId: appState.settings?.activeEquipmentProfileId || null,
            programId: program.id || null,
            sessionDate: todayKey(),
          });
          if (!tm) issues.push({ level: 'error', message: `Needs training max · ${name} (${set.load.percent}% of TM)` });
        }
        if (set?.shape === 'reps' && set?.reps?.kind === 'legacy') {
          issues.push({ level: 'warning', message: `Unsupported rep text · ${name} (${set.reps.text || 'legacy'})` });
        }
        if (Array.isArray(set?.segments)) {
          for (const segment of set.segments) {
            if (segment?.kind === 'drop' && !segment.load) {
              // Inherited drop load is valid; explicit percentage refs are validated by the model.
            }
          }
        }
      }
    }
  }
  return issues;
}

function renderAnalysisScreen(program) {
  const weekKey = String(appState.currentWeek || '1');
  const analysis = analyseProgramDraft(program, { weekKey });
  const weekRows = analysis.weekSummaries;
  const distinctPhases = [...new Set(weekRows.map((row) => row.label).filter(Boolean))];
  const deloads = weekRows.filter((row) => /deload/i.test(row.label));
  const weekChanges = weekRows.reduce((changes, row, index) => {
    if (index === 0) return changes;
    const prev = weekRows[index - 1];
    if ((row.label && row.label !== prev.label) || (row.totalPrescribedSets !== prev.totalPrescribedSets)) {
      changes.push(`Week ${row.week}: ${row.totalPrescribedSets} prescribed sets${row.label ? ` · ${row.label}` : ''}`);
    }
    return changes;
  }, []);
  const targetChecks = buildTargetProgressionChecks(program, weekKey);
  const analysisNotes = [];
  if (analysis.repeated.length) {
    analysisNotes.push(`Repeated lifts: ${analysis.repeated.slice(0, 4).map((entry) => `${entry.name} (${entry.count}×)`).join(' · ')}`);
  }
  if (analysis.equipment.source === 'inferred') {
    analysisNotes.push(`Equipment inferred from the exercise catalogue: ${analysis.equipment.items.slice(0, 6).map(equipmentLabel).join(', ')}${analysis.equipment.unknownExercises.length ? ` · unknown for ${analysis.equipment.unknownExercises.slice(0, 3).join(', ')}` : ''}.`);
  } else if (analysis.equipment.source === 'declared') {
    analysisNotes.push(`Equipment declared by this plan: ${analysis.equipment.items.slice(0, 6).join(', ')}.`);
  } else {
    analysisNotes.push(analysis.equipment.unknownExercises?.length ? 'Equipment is not recorded; custom or unmapped exercises have no catalogue requirement.' : 'No equipment requirement is listed for this plan.');
  }
  if (distinctPhases.length > 1 || deloads.length) {
    analysisNotes.push(`Phases: ${distinctPhases.slice(0, 4).join(' → ') || 'Working Sets'}${deloads.length ? ` · ${deloads.length} deload week${deloads.length === 1 ? '' : 's'}` : ''}.`);
  } else {
    analysisNotes.push('Every week currently uses the same phase label; switch Progression to Advanced to vary weeks.');
  }
  const warnings = [...analysis.errors, ...analysis.warnings];
  return `
    <section id="builderSection-analysis" aria-labelledby="builderAnalysisTitle">
      <section class="program-editor__analysis" aria-labelledby="builderAnalysisTitle">
        <div class="program-editor__section-heading">
          <div><div class="program-editor__eyebrow">LIVE ANALYSIS · WEEK ${escapeHtml(weekKey)}</div>
            <h2 id="builderAnalysisTitle">Program check</h2>
            <p>Projected from your prescription as you edit. These are descriptive planning facts, not optimal-volume claims.</p></div>
        </div>
        <div class="program-editor__analysis-grid">
          <div><small>Training days</small><strong>${analysis.trainingDayCount} of 7</strong></div>
          <div><small>Working sets</small><strong>${analysis.totalWorkingSets}</strong></div>
          <div><small>Exercises</small><strong>${analysis.uniqueExercises}${analysis.repeated.length ? ` · ${analysis.repeated.length} repeated` : ''}</strong></div>
          <div><small>Avg session (est.)</small><strong>${analysis.averageMinutes ? `~${analysis.averageMinutes} min` : 'Not estimated'}</strong></div>
          <div><small>Muscle groups</small><strong>${analysis.muscle.topMuscles.length ? `${analysis.muscle.topMuscles.length} mapped` : 'Not mapped'}</strong></div>
          <div><small>Phases</small><strong>${escapeHtml(distinctPhases.length > 1 ? `${distinctPhases.length} phases` : (distinctPhases[0] || 'None labelled'))}</strong></div>
        </div>
        ${analysis.muscle.topMuscles.length ? `<div class="program-editor__analysis-muscles" aria-label="Top projected muscle groups">${analysis.muscle.topMuscles.slice(0, 6).map((row) => `<span><b>${escapeHtml(row.label)}</b> ${row.credit.toFixed(row.credit % 1 ? 1 : 0)} credits</span>`).join('')}</div>` : '<p class="program-editor__analysis-note">No mapped muscle credits yet — add catalogue exercises to preview distribution.</p>'}
        ${weekChanges.length ? `<div class="program-editor__analysis-block"><h4>Meaningful week changes</h4><ul>${weekChanges.slice(0, 6).map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul></div>` : ''}
        <div class="program-editor__analysis-block"><h4>Notes</h4><ul>${analysisNotes.map((line) => `<li>${escapeHtml(line)}</li>`).join('')}</ul></div>
        <div class="program-editor__analysis-block" data-target-progression-checks><h4>Targets &amp; progression</h4>${targetChecks.length ? `<ul>${targetChecks.map((issue) => `<li class="is-${escapeHtml(issue.level)}">${escapeHtml(issue.message)}</li>`).join('')}</ul>` : '<p class="program-editor__analysis-valid">No missing training maxes, unsupported rep text or missing equipment found in the structured plan.</p>'}</div>
        ${warnings.length ? `<div class="program-editor__analysis-block program-editor__analysis-block--issues"><h4>Needs attention</h4><ul>${warnings.slice(0, 6).map((issue) => `<li>${escapeHtml(issue.message)}</li>`).join('')}</ul></div>` : '<p class="program-editor__analysis-valid">No missing prescriptions or scheduling conflicts found for this week.</p>'}
      </section>
      <div class="program-editor__analysis-checks">${renderPreview(program)}</div>
      ${renderRevisionHistory(program)}
    </section>
  `;
}

function renderRevisionHistory(program) {
  const revisions = activeBuilderId ? listProgramRevisions(activeBuilderId) : [];
  if (!revisions.length) return '';
  return `<section class="program-editor__revisions" aria-labelledby="builderRevisionsTitle">
    <div class="program-editor__section-heading">
      <div><div class="program-editor__eyebrow">PLAN HISTORY</div><h3 id="builderRevisionsTitle">Saved revisions</h3>
      <p>Snapshots of plan content only (no logged training). Restoring keeps history and past days safe and creates a new revision first.</p></div>
    </div>
    <ul class="program-editor__revision-list">
      ${revisions.slice(0, 6).map((revision) => `<li>
        <span><strong>${escapeHtml(revision.reason || 'Edited plan')}</strong><small>${escapeHtml(String(revision.capturedAt || '').slice(0, 10))}${revision.weekNumber ? ` · week ${revision.weekNumber}` : ''} · ${escapeHtml(revision.name || '')}</small></span>
        <button type="button" class="program-editor__revision-restore" data-action="b-restore-revision" data-revision-id="${escapeHtml(revision.id)}">Restore</button>
      </li>`).join('')}
    </ul>
  </section>`;
}

function renderDayActivityEditor(program, dayKey) {
  const day = viewDay(program, dayKey) || {};
  /** @type {any} */
  const activity = normalizeDayActivity(day.activity) || {};
  const hasActivity = !!normalizeDayActivity(day.activity);
  const option = (value, label, current) => `<option value="${escapeHtml(value)}"${value === current ? ' selected' : ''}>${escapeHtml(label)}</option>`;
  const intervals = activity.intervals || {};
  return `<details class="program-editor__activity"${hasActivity ? ' open' : ''}>
    <summary><span>Cross-training &amp; hybrid details</span><b>${escapeHtml(plannedActivityText(day) || 'Optional')}</b></summary>
    <p class="program-editor__activity-hint">Plan running, cycling, cardio, HIIT/F45-style conditioning, recreational sport, motocross/enduro or recovery alongside strength. Saved in the plan, backup and plan JSON; logging still uses the activity/run tools.</p>
    <div class="program-editor__activity-grid">
      <label><span>Activity type</span><select data-action="b-day-activity" data-day="${dayKey}" data-field="modality">
        ${option('', 'None / text only', activity.modality || '')}
        ${ACTIVITY_MODALITIES.map((item) => option(item.id, item.label, activity.modality || '')).join('')}
      </select></label>
      <label><span>Label</span><input type="text" maxlength="80" value="${escapeHtml(activity.label || '')}" data-action="b-day-activity" data-day="${dayKey}" data-field="label" placeholder="e.g. F45 Athletica"></label>
      <label><span>Duration (min)</span><input type="number" min="1" max="600" inputmode="numeric" value="${activity.durationMin == null ? '' : escapeHtml(String(activity.durationMin))}" data-action="b-day-activity" data-day="${dayKey}" data-field="durationMin"></label>
      <label><span>Distance (km)</span><input type="number" min="0.1" max="1000" step="0.1" inputmode="decimal" value="${activity.distanceKm == null ? '' : escapeHtml(String(activity.distanceKm))}" data-action="b-day-activity" data-day="${dayKey}" data-field="distanceKm"></label>
      <label><span>Intensity</span><select data-action="b-day-activity" data-day="${dayKey}" data-field="intensity">
        ${option('', 'Not set', activity.intensity || '')}
        ${ACTIVITY_INTENSITIES.map((item) => option(item.id, item.label, activity.intensity || '')).join('')}
      </select></label>
      <label><span>Effort RPE min</span><input type="number" min="1" max="10" step="0.5" inputmode="decimal" value="${activity.effortRpeMin == null ? '' : escapeHtml(String(activity.effortRpeMin))}" data-action="b-day-activity" data-day="${dayKey}" data-field="effortRpeMin"></label>
      <label><span>Effort RPE max</span><input type="number" min="1" max="10" step="0.5" inputmode="decimal" value="${activity.effortRpeMax == null ? '' : escapeHtml(String(activity.effortRpeMax))}" data-action="b-day-activity" data-day="${dayKey}" data-field="effortRpeMax"></label>
      <label><span>Interval reps</span><input type="number" min="1" max="100" inputmode="numeric" value="${intervals.reps == null ? '' : escapeHtml(String(intervals.reps))}" data-action="b-day-activity" data-day="${dayKey}" data-field="intervals.reps"></label>
      <label><span>Work (sec)</span><input type="number" min="1" max="3600" inputmode="numeric" value="${intervals.workSec == null ? '' : escapeHtml(String(intervals.workSec))}" data-action="b-day-activity" data-day="${dayKey}" data-field="intervals.workSec"></label>
      <label><span>Work (m)</span><input type="number" min="1" max="100000" inputmode="numeric" value="${intervals.workM == null ? '' : escapeHtml(String(intervals.workM))}" data-action="b-day-activity" data-day="${dayKey}" data-field="intervals.workM"></label>
      <label><span>Rest (sec)</span><input type="number" min="0" max="3600" inputmode="numeric" value="${intervals.restSec == null ? '' : escapeHtml(String(intervals.restSec))}" data-action="b-day-activity" data-day="${dayKey}" data-field="intervals.restSec"></label>
      <label class="program-editor__activity-notes"><span>Notes</span><input type="text" maxlength="240" value="${escapeHtml(activity.notes || '')}" data-action="b-day-activity" data-day="${dayKey}" data-field="notes" placeholder="Session focus, terrain, bike setup…"></label>
    </div>
  </details>`;
}

// NOTE: the rest/training toggle below MUST carry data-day. Both its handlers
// are guarded by `&& day`, so without it the button silently did nothing at all
// — it was dead from the day it was written, and only driving the editor in a
// browser surfaced it.
function renderSchedule(program) {
  const day = viewDay(program, selectedDay) || {};
  const summary = dayTrainingSummary(day);
  return `
    <section aria-labelledby="builderScheduleTitle">
      <div class="program-editor__day-topbar">
        <button type="button" class="program-editor__back" data-action="b-close-day">‹ Week</button>
        <h2 id="builderScheduleTitle" class="program-editor__day-topbar-title">${EDITOR_DAY_LABELS[selectedDay]}${scopeWeek ? ` · Week ${escapeHtml(scopeWeek)}` : ''}</h2>
      </div>
      ${scopeWeek ? `<div class="program-editor__scope-banner program-editor__scope-banner--week" role="status"><p><strong>${scopeWeek ? `Week ${escapeHtml(scopeWeek)} override` : ''}.</strong> <span>Edits here affect only Week ${escapeHtml(scopeWeek)}; the repeating template and other weeks stay unchanged.</span></p>${hasWeekLayoutOverride(program, scopeWeek) ? `<div class="program-editor__scope-actions"><button type="button" class="program-editor__style-reset" data-action="b-day-reset-override" data-day="${selectedDay}">Reset ${escapeHtml(EDITOR_DAY_LABELS[selectedDay])} to template</button></div>` : ''}</div>` : ''}

      <article class="program-editor__day-card">
        <div class="program-editor__day-heading">
          <div><span>${EDITOR_DAY_LABELS[selectedDay]}</span><strong>${escapeHtml(summary.label)}</strong></div>
          <button class="program-editor__rest-toggle${summary.training ? '' : ' is-rest'}" data-day="${selectedDay}" data-action="${summary.training ? 'b-mark-rest' : 'b-mark-training'}">${summary.training ? 'Make rest day' : 'Add training'}</button>
        </div>

        <label class="program-editor__field"><span>Session name</span><input type="text" maxlength="70" value="${escapeHtml(day.title || '')}" data-action="b-day-title" data-day="${selectedDay}" placeholder="e.g. Upper strength"></label>
        <label class="program-editor__field"><span>Progression for this workout <small>Optional override</small></span>
          <select data-action="b-day-progression" data-day="${selectedDay}">
            <option value=""${!day.progressionStyle ? ' selected' : ''}>Inherit (program style → exercise → app default)</option>
            ${PROGRESSION_STYLES.map((style) => `<option value="${escapeHtml(style.id)}"${day.progressionStyle === style.id ? ' selected' : ''}>${escapeHtml(style.label)}</option>`).join('')}
          </select>
        </label>
        <label class="program-editor__field"><span>Run / cardio <small>Optional</small></span><input type="text" maxlength="120" value="${escapeHtml(day.runs || 'Rest')}" data-action="b-day-runs" data-day="${selectedDay}" placeholder="e.g. 5 km easy or 6 × 800 m"></label>
        ${renderDayActivityEditor(program, selectedDay)}

        <div class="program-editor__list-heading"><div><span>Exercises</span><small>${day.lifts.length} in workout order</small></div><div class="program-editor__list-actions">${(appState.routines || []).length ? `<button type="button" class="program-editor__add program-editor__use-routine" data-action="b-use-routine" data-day="${selectedDay}">Use routine</button>` : ''}<button class="program-editor__add" data-action="b-open-picker" data-day="${selectedDay}">+ Add exercise</button></div></div>
        <div class="program-editor__exercise-list">
          ${Array.isArray(day.lifts) && day.lifts.length ? day.lifts.map((name, index) => buildExerciseRowHTML(
            selectedDay, name, index, day.lifts.length, appState,
            { target: rowTarget(program, selectedDay, name) },
          )).join('') : `
            <button class="program-editor__empty" data-action="b-open-picker" data-day="${selectedDay}"><strong>No exercises yet</strong><span>Add the first exercise to this session</span></button>
          `}
        </div>

        <div class="program-editor__copy-row">
          <label><span>Copy another day</span><select id="builderCopySource" aria-label="Day to copy">${EDITOR_DAYS.filter((key) => key !== selectedDay).map((key) => `<option value="${key}">${EDITOR_DAY_LABELS[key]} · ${escapeHtml(dayTrainingSummary(viewDay(program, key)).label)}</option>`).join('')}</select></label>
          <button class="btn-pad" data-action="b-copy-day" data-day="${selectedDay}">Copy</button>
        </div>
      </article>
    </section>
  `;
}


function openProgramPolicyEditor({ focusDeload = false } = {}) {
  const program = getProgram();
  if (!program) return;
  const canonical = hasCanonicalPlan(program);
  const initialPolicy = canonical
    ? normalizeProgressionPolicy(program.prescriptionPlan.progression) || normalizeProgressionPolicy('double')
    : normalizeProgressionPolicy(program.progressionStyle || 'double') || normalizeProgressionPolicy('double');
  const initialDeload = canonical
    ? normalizeDeloadRule(program.prescriptionPlan.deloadRule)
    : normalizeDeloadRule(program.deloadRule);
  openPolicySheet({
    title: focusDeload ? 'Program deload rule' : 'Program progression',
    scopeLabel: 'Program default',
    policy: initialPolicy,
    allowInherit: false,
    deloadRule: initialDeload,
    allowDeloadRule: true,
    inheritedDeloadLabel: initialDeload ? '' : 'No custom rule yet — half sets is the built-in default.',
    onSave({ policy: nextPolicy, deloadRule: nextRule }) {
      const edit = canonical
        ? { ok: true, plan: JSON.parse(JSON.stringify(program.prescriptionPlan)), converted: false }
        : editableCanonicalPlan(program, { weekKey: '1' });
      if (!edit.ok) { showToast(edit.error || 'Could not update this program rule', true); return; }
      const updated = planWithUpdatedPolicy(edit.plan, {
        policy: nextPolicy || normalizeProgressionPolicy('double'),
        deloadRule: nextRule,
      });
      if (!updated.ok) { showToast(updated.error || 'Could not update this program rule', true); return; }
      markUndoable(focusDeload ? 'Updated deload rule' : 'Updated progression rule');
      const committed = commitCanonicalPlan(program, updated.plan);
      if (!committed.ok) { showToast(committed.issues?.[0]?.message || 'Could not update this program rule', true); return; }
      const mappedStyle = LEGACY_STYLE_FROM_POLICY[nextPolicy?.preset || ''];
      if (mappedStyle) program.progressionStyle = mappedStyle;
      else delete program.progressionStyle;
      if (nextRule) program.deloadRule = nextRule;
      else delete program.deloadRule;
      persistProgram();
      renderBuilderUI();
      showToast(focusDeload ? 'Deload rule saved' : 'Program progression saved');
    },
  });
}

function renderProgressionPolicyCard(program) {
  const canonical = hasCanonicalPlan(program);
  const plan = canonical ? program.prescriptionPlan : null;
  const policy = canonical
    ? normalizeProgressionPolicy(plan.progression) || normalizeProgressionPolicy('double')
    : normalizeProgressionPolicy(program.progressionStyle || 'double') || normalizeProgressionPolicy('double');
  const overridden = canonical
    ? Object.values(plan.days || {}).flat().filter((block) => block?.progression != null).length
    : Object.values(program.prescriptions || {}).flatMap((day) => Object.values(day || {})).filter((entry) => entry?.progressionStyle).length;
  const tmRecords = listTrainingMaxes(appState);
  const usage = trainingMaxUsage(appState);
  const usedExercises = [...usage.keys()].length;
  const deloadRule = canonical ? normalizeDeloadRule(plan.deloadRule) : normalizeDeloadRule(program.deloadRule);
  return `
    <div class="program-editor__policy-card" aria-label="Progression rules summary">
      <div class="program-editor__policy-row">
        <div><strong>Program default: ${escapeHtml(policySummary(policy))}</strong><small>${overridden ? `${overridden} exercise override${overridden === 1 ? '' : 's'}` : 'No per-exercise overrides'}</small></div>
        <button type="button" class="program-editor__style-reset" data-action="b-open-program-policy">Change progression…</button>
      </div>
      <div class="program-editor__policy-row">
        <div><strong>Deload: ${escapeHtml(deloadRuleSummary(deloadRule))}</strong><small>${deloadRule ? 'Only reduces shown targets after preview; history stays untouched.' : 'Built-in default: half sets, no load change.'}</small></div>
        <button type="button" class="program-editor__style-reset" data-action="b-open-program-deload">Deload rule…</button>
      </div>
      <div class="program-editor__policy-row">
        <div><strong>Training maxes: ${tmRecords.length ? `${tmRecords.length} record${tmRecords.length === 1 ? '' : 's'}${usedExercises ? ` · ${usedExercises} exercise${usedExercises === 1 ? '' : 's'} used` : ''}` : 'None yet'}</strong><small>Dated working references for percentage loads; personal data stays on this device and in backups only.</small></div>
      </div>
    </div>`;
}

function renderProgression(program) {
  const simple = progressionMode === 'simple';
  const explicitStyle = program.progressionStyle;
  const progressionStyle = resolveProgressionStrategy({
    programStyle: explicitStyle,
    globalStyle: appState.settings?.progressionStrategy,
  });
  const defaultNote = explicitStyle
    ? ' This plan-wide style applies ahead of individual exercise preferences.'
    : ' No plan-wide style is set: each exercise preference applies, then your app default.';
  return `
    <section id="builderSection-progression" aria-labelledby="builderProgressionTitle">
      <div class="program-editor__section-heading">
        <div>
          <div class="program-editor__eyebrow">BLOCK</div>
          <h2 id="builderProgressionTitle">Progression</h2>
          <p>Weekly targets apply when an exercise has no target of its own. A deload week halves every working set, including per-exercise targets. Set plan structures and progression rules are configured separately.</p>
        </div>
      </div>
      <div class="program-editor__coach-style">
        <div class="program-editor__eyebrow">COACH PROGRESSION</div>
        <p>How the suggested next load responds when you complete the target.${defaultNote}</p>
        <div class="program-editor__shape-list" role="radiogroup" aria-label="Coach progression style">
          ${PROGRESSION_STYLES.map((style) => `
            <button class="program-editor__shape${style.id === progressionStyle ? ' is-active' : ''}"
                    role="radio" aria-checked="${style.id === progressionStyle}"
                    data-action="b-prog-style" data-style="${escapeHtml(style.id)}">
              <strong>${escapeHtml(style.label)}</strong>
              <span>${escapeHtml(style.blurb)}</span>
            </button>`).join('')}
        </div>
        ${explicitStyle ? '<button type="button" class="program-editor__style-reset" data-action="b-prog-style-reset">Use app default instead</button>' : ''}
      </div>
      ${renderProgressionPolicyCard(program)}
      <div class="program-editor__mode" role="tablist" aria-label="Progression editing mode">
        <button class="program-editor__mode-btn${simple ? ' is-active' : ''}" role="tab" aria-selected="${simple}"
                data-action="b-prog-mode" data-mode="simple">Simple</button>
        <button class="program-editor__mode-btn${simple ? '' : ' is-active'}" role="tab" aria-selected="${!simple}"
                data-action="b-prog-mode" data-mode="advanced">Advanced</button>
      </div>
      ${simple ? renderSimpleProgression(program) : `
        <p class="program-editor__mode-note">Every week edited directly. ${escapeHtml(String(weekKeys(program).length))} weeks · current and future weeks only for bulk changes.</p>
        <div class="program-editor__week-list">
          ${weekKeys(program).map((week) => renderWeekRow(program, week, activePreservedBeforeWeek(program))).join('')}
        </div>`}
      <p class="program-editor__scope-note">Changes here apply to the plan template whenever this program week occurs; per-date exceptions aren’t stored. Use Home to move or skip one session.</p>
    </section>
  `;
}

/**
 * Simple progression — 4C's "broad progression" for the Simple editor.
 *
 * One question ("how should this get harder?") instead of a grid that asks for
 * 3 numbers × every week before the program exists. It writes the same
 * `weeklyVolModifiers` the Advanced grid writes, so nothing new is stored and the
 * ADR gate on per-lift prescription DATA is untouched.
 *
 * The resulting block is described BEFORE it is applied, and applying it offers
 * an Undo, because this is the one edit that rewrites every week at once.
 */
function renderSimpleProgression(program) {
  const plan = planProgressionShape(program, shapeChoice, { deloadEvery });
  const preview = describeProgressionPlan(plan);
  const writePreview = previewProgressionShape(program, shapeChoice, {
    deloadEvery,
    preservedBeforeWeek: activePreservedBeforeWeek(program),
  });
  const changedCount = writePreview.changedWeeks.length;
  const preservedCount = writePreview.preservedWeeks.length;
  const impactText = changedCount
    ? `${changedCount} week${changedCount === 1 ? '' : 's'} would change${preservedCount ? ` · ${preservedCount} completed week${preservedCount === 1 ? '' : 's'} preserved` : ''}. You will see the changes before applying.`
    : (preservedCount
      ? `Completed week${preservedCount === 1 ? '' : 's'} preserved; no open weeks need changing.`
      : 'Every week already matches this shape.');
  return `
    <div class="program-editor__simple">
      <div class="program-editor__shape-list" role="radiogroup" aria-label="How this program gets harder">
        ${PROGRESSION_SHAPES.map((shape) => `
          <button class="program-editor__shape${shape.id === shapeChoice ? ' is-active' : ''}"
                  role="radio" aria-checked="${shape.id === shapeChoice}"
                  data-action="b-prog-shape" data-shape="${escapeHtml(shape.id)}">
            <strong>${escapeHtml(shape.label)}</strong>
            <span>${escapeHtml(shape.blurb)}</span>
          </button>`).join('')}
      </div>

      <label class="program-editor__field program-editor__deload-field">
        <span>Recovery weeks</span>
        <select data-action="b-prog-deload" aria-label="Deload cadence">
          ${DELOAD_CADENCES.map((cadence) => `
            <option value="${cadence.value}" ${cadence.value === deloadEvery ? 'selected' : ''}>${escapeHtml(cadence.label)}</option>`).join('')}
        </select>
      </label>

      <div class="program-editor__shape-preview" role="status">
        <div class="program-editor__eyebrow">THIS WOULD GIVE YOU</div>
        <p>${escapeHtml(preview)}</p>
        <p class="program-editor__bulk-impact">${escapeHtml(impactText)}</p>
      </div>

      <div class="program-editor__shape-actions">
        <button class="program-editor__apply" data-action="b-prog-apply" ${changedCount ? '' : 'disabled'}>${changedCount ? `Apply to ${changedCount} week${changedCount === 1 ? '' : 's'}…` : 'No open weeks to change'}</button>
      </div>
      <p class="program-editor__mode-note">Applying asks you to confirm the affected weeks first. Completed weeks stay unchanged; Undo restores the previous block. Switch to Advanced to fine-tune one week at a time.</p>
    </div>
  `;
}

function renderWeekRow(program, week, completedBefore = 1) {
  const modifier = program.weeklyVolModifiers[week] || { sets: 3, reps: 10, intensityLabel: '' };
  const deload = isDeloadWeek(modifier);
  const completed = Number(week) < completedBefore;
  return `
    <article class="program-editor__week${deload ? ' is-deload' : ''}${completed ? ' is-completed' : ''}" data-week="${week}">
      <div class="program-editor__week-title"><strong>Week ${week}</strong>${deload ? '<span>DELOAD</span>' : ''}${completed ? '<span class="program-editor__week-completed">COMPLETED · KEPT</span>' : ''}
        ${Number(week) > 1 ? `<button data-action="b-copy-week" data-wk="${week}" aria-label="Copy Week ${Number(week) - 1} to Week ${week}">Copy W${Number(week) - 1}</button>` : ''}
        ${Number(week) < weekKeys(program).length ? `<button data-action="b-duplicate-week" data-wk="${week}" aria-label="Duplicate Week ${week} into Week ${Number(week) + 1}">Duplicate W${Number(week) + 1}</button>` : ''}
        ${Number(week) < weekKeys(program).length ? `<button data-action="b-copy-week-forward" data-wk="${week}" aria-label="Preview copying Week ${week} to later weeks">Copy forward…</button>` : ''}
      </div>
      <div class="program-editor__week-fields">
        <label><span>Sets</span><input type="number" min="1" max="12" value="${escapeHtml(String(modifier.sets))}" data-action="b-week-sets" data-wk="${week}"></label>
        <label><span>Reps</span><input type="text" maxlength="24" value="${escapeHtml(String(modifier.reps))}" data-action="b-week-reps" data-wk="${week}" placeholder="8–10"></label>
        <label class="program-editor__phase-field"><span>Phase</span><input type="text" maxlength="50" value="${escapeHtml(String(modifier.intensityLabel || ''))}" data-action="b-week-label" data-wk="${week}" placeholder="Build, Peak…"></label>
      </div>
      <button class="program-editor__deload${deload ? ' is-active' : ''}" data-action="b-week-deload" data-wk="${week}" ${deload ? 'disabled' : ''}>${deload ? 'Deload applied ✓' : 'Make this a deload'}</button>
    </article>
  `;
}

function renderPreview(program) {
  const issues = validateProgramDraft(program);
  const days = previewProgramWeek(program, previewWeek, appState).filter((day) => day.lifts.length || day.run);
  const volumeProjection = renderProgramVolumeProjection(program);
  return `
    <section id="builderSection-preview" aria-labelledby="builderPreviewTitle">
      <div class="program-editor__section-heading program-editor__preview-heading">
        <div><div class="program-editor__eyebrow">LOGGER PREVIEW</div><h2 id="builderPreviewTitle">What you will train</h2><p>Targets below use the same resolver as the workout logger.</p></div>
        <label><span>Week</span><select data-action="b-preview-week">${weekKeys(program).map((week) => `<option value="${week}" ${week === previewWeek ? 'selected' : ''}>${week}</option>`).join('')}</select></label>
      </div>
      ${issues.length ? `<div class="program-editor__issues" role="status">${issues.map((issue) => `<button data-action="b-open-issue" data-day="${issue.day || ''}" data-field="${issue.field || ''}" class="is-${issue.level}">${issue.level === 'error' ? 'Fix' : 'Check'} · ${escapeHtml(issue.message)}</button>`).join('')}</div>` : `<div class="program-editor__valid">Ready to train · no schedule issues found</div>`}
      ${volumeProjection}
      <div class="program-editor__preview-list">
        ${days.length ? days.map((day) => `<article class="program-editor__preview-day"><div><span>${day.label}</span><strong>${escapeHtml(day.title)}</strong></div>${day.run ? `<p class="program-editor__preview-run">${escapeHtml(day.lifts?.length ? 'Cross-training' : 'Activity')} · ${escapeHtml(day.run)}</p>` : ''}<ul>${day.lifts.map((lift) => {
          const unit = appState.settings?.weightUnit === 'lbs' ? 'lbs' : 'kg';
          const extras = [];
          if (lift.mode === 'time' && Number(lift.sec) > 0) extras.push(`${formatPreviewDuration(Number(lift.sec))} hold`);
          if (lift.mode === 'distance' && Number(lift.dist) > 0) extras.push(`${Math.round(Number(lift.dist) * 100) / 100} m`);
          if (Number(lift.weight) > 0) extras.push(`${displayWeightString(Number(lift.weight), unit)} ${unit}`);
          if (Number(lift.restSec) > 0) extras.push(`Rest ${Math.round(Number(lift.restSec))}s`);
          if (lift.targetLoad?.kind === 'trainingMaxPercent' && lift.targetLoad?.percent != null) extras.push(`${lift.targetLoad.percent}% of TM`);
          if (lift.targetStatus && lift.targetStatus !== 'resolved') extras.push(String(lift.targetStatus).replace(/-/g, ' '));
          const repsLabel = lift.mode === 'time' && Number(lift.sec) > 0 ? String(lift.sec)
            : lift.mode === 'distance' && Number(lift.dist) > 0 ? String(lift.dist)
              : String(lift.reps);
          return `<li><span>${escapeHtml(lift.name)}</span><strong>${escapeHtml(String(lift.sets))} × ${escapeHtml(repsLabel)}${extras.length ? ` <small class="program-editor__preview-target">${escapeHtml(extras.join(' · '))}</small>` : ''}</strong></li>`;
        }).join('')}</ul></article>`).join('') : `<div class="program-editor__empty-static"><strong>No training sessions yet</strong><span>Add a workout in Schedule.</span></div>`}
      </div>
      ${reconciliation.preservedDays ? `<p class="program-editor__preserved">${reconciliation.preservedDays} started or logged workout slot${reconciliation.preservedDays === 1 ? ' was' : 's were'} preserved while this plan changed.</p>` : ''}
    </section>
  `;
}

function renderProgramVolumeProjection(program) {
  const projection = projectProgramMuscleCredits(program, previewWeek);
  const priorities = effectiveMusclePriorities(appState, projection);
  const rows = Object.entries(projection.muscles)
    .map(([id, values]) => {
      const priority = priorities[id] || 'track';
      const reference = volumeReferenceForPriority(id, priority);
      return { id, name: MUSCLE_LABELS[id] || id, priority, reference, ...values };
    })
    .filter((row) => row.total > 0)
    .sort((a, b) => Number(a.priority === 'track') - Number(b.priority === 'track') || b.total - a.total || a.name.localeCompare(b.name));

  if (!rows.length) {
    return `<section class="program-editor__volume"><div class="program-editor__section-heading"><div><div class="program-editor__eyebrow">MUSCLE VOLUME</div><h3>Projected coverage</h3><p>Add mapped strength exercises to preview estimated set credits.</p></div></div></section>`;
  }

  return `<section class="program-editor__volume" aria-labelledby="builderVolumeTitle">
    <div class="program-editor__section-heading"><div><div class="program-editor__eyebrow">MUSCLE VOLUME</div><h3 id="builderVolumeTitle">Projected coverage</h3><p>Week ${escapeHtml(previewWeek)} · direct and supporting set credits</p></div></div>
    ${projection.deload ? '<div class="program-editor__volume-note">Planned deload · lower volume is expected and will not trigger a warning.</div>' : ''}
    <div class="program-editor__volume-list">${rows.map((row) => {
      const ceiling = Math.max(row.total, row.reference?.max || 0, 1);
      const directWidth = Math.min(100, row.direct / ceiling * 100);
      const indirectWidth = Math.min(100 - directWidth, row.indirect / ceiling * 100);
      const referenceText = row.reference
        ? `${row.reference.min}–${row.reference.max} general reference`
        : 'Tracked without a target';
      return `<div class="program-editor__volume-row">
        <div class="program-editor__volume-head"><span><strong>${escapeHtml(row.name)}</strong><small>${musclePriorityLabel(row.priority)}</small></span><b>${row.total.toFixed(row.total % 1 ? 1 : 0)}</b></div>
        <div class="program-editor__volume-track" aria-label="${escapeHtml(row.name)}: ${row.direct.toFixed(1)} direct and ${row.indirect.toFixed(1)} indirect credits"><span class="is-direct" style="width:${directWidth}%"></span><span class="is-indirect" style="width:${indirectWidth}%"></span></div>
        <div class="program-editor__volume-meta"><span>${row.direct.toFixed(row.direct % 1 ? 1 : 0)} direct · ${row.indirect.toFixed(row.indirect % 1 ? 1 : 0)} indirect</span><span>${referenceText}</span></div>
      </div>`;
    }).join('')}</div>
    <p class="program-editor__volume-caveat">Projection uses the same sets prescribed by the logger. References are general guidance, not personal minimum or recovery limits.</p>
  </section>`;
}


// ── Canonical target plan draft (0.41) ──────────────────────────────────────
const LEGACY_STYLE_FROM_POLICY = Object.freeze({
  double: 'double', linear: 'linear', rep: 'rep-first', 'rep-first': 'rep-first',
  autoregulated: 'autoregulated',
});

function sheetProgram(program, draft = targetPlanDraft) {
  if (!draft || !program) return program;
  return { ...program, prescriptionPlan: draft };
}

function ensureTargetPlanDraft(program, dayKey, name) {
  if (targetPlanDraft) return { ok: true, plan: targetPlanDraft, converted: targetPlanDirty };
  const weekKey = '1';
  const edit = editableCanonicalPlan(program, { weekKey });
  if (!edit.ok) return { ok: false, error: edit.error || 'Could not convert this plan to a structured set plan.' };
  targetPlanDraft = edit.plan;
  targetPlanDirty = true;
  return { ok: true, plan: edit.plan, converted: true };
}

function policyForProgramDisplay(program) {
  if (hasCanonicalPlan(program)) {
    return normalizeProgressionPolicy(program.prescriptionPlan.progression)
      || normalizeProgressionPolicy('double');
  }
  return normalizeProgressionPolicy(program?.progressionStyle || 'double')
    || normalizeProgressionPolicy('double');
}

function blockPolicySummary(block, program) {
  const blockPolicy = normalizeProgressionPolicy(block?.progression);
  if (blockPolicy) return `${policySummary(blockPolicy)} · exercise override`;
  const planPolicy = hasCanonicalPlan(program)
    ? normalizeProgressionPolicy(program.prescriptionPlan.progression)
    : normalizeProgressionPolicy(program?.progressionStyle);
  return `${policySummary(planPolicy || normalizeProgressionPolicy('double'))} · program default`;
}


function formatPreviewDuration(total) {
  const seconds = Math.max(0, Math.round(Number(total) || 0));
  const mins = Math.floor(seconds / 60);
  const rem = seconds % 60;
  return mins > 0 ? `${mins}:${String(rem).padStart(2, '0')}` : `${rem}s`;
}

function deloadRuleSummary(rule) {
  if (!rule) return 'Half sets (legacy default)';
  const volume = rule.volumeReduce === 'percent' ? `Volume −${rule.volumePercent}%`
    : rule.volumeReduce === 'halve' ? 'Half sets' : 'No volume change';
  const load = rule.loadReduce === 'percent' ? `load −${rule.loadPercent}%` : 'no load change';
  return `${volume} · ${load}${rule.cadenceWeeks ? ` · every ${rule.cadenceWeeks} weeks` : ''} · preview only`;
}

function targetSheetTmStatus(program, day, name) {
  const baseProgram = sheetProgram(program);
  const block = hasCanonicalPlan(baseProgram)
    ? findCanonicalBlockForLiftKey(baseProgram.prescriptionPlan, day, name)
    : null;
  const baseName = name.replace(/\s+·\s+Block\s+\d+$/i, '').trim();
  const setupCtx = resolveSheetSetup(appState, baseName);
  const sessionDate = appState.weeks?.[appState.currentWeek]?.dates?.[day] || todayKey();
  const query = {
    exerciseId: block?.exerciseId || canonicalExerciseId(baseName) || `custom:${baseName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
    setupId: setupCtx.id ?? null,
    equipmentProfileId: appState.settings?.activeEquipmentProfileId || null,
    programId: program?.id || null,
    sessionDate,
  };
  const active = activeTrainingMax(appState, query);
  const needsTm = block
    ? (block.sets || []).some((set) => set.load?.kind === 'trainingMaxPercent')
    : false;
  if (needsTm && !active) return { text: 'No matching training max for this date — percentage loads stay unresolved until you set one.', missing: true, query };
  if (active) return { text: `Training max: ${displayWeightString(active.valueKg, sheetUnit())} ${sheetUnitLabel()} · effective ${active.effectiveDate}`, missing: false, query };
  return { text: 'No training max yet for this scope. Add one before using a % of training max target.', missing: false, query };
}

function sheetUnit() { return appState.settings?.weightUnit === 'lbs' ? 'lbs' : 'kg'; }
function sheetUnitLabel() { return sheetUnit() === 'lbs' ? 'lbs' : 'kg'; }
function resolveSheetSetup(state, name) {
  // local lightweight read of active setup matching exercise-setups contract
  const prefs = state?.settings?.exercisePrefs || {};
  const keys = [name, name.toLowerCase(), canonicalExerciseId(name), normaliseExerciseName(name)].filter(Boolean);
  let prefsEntry = null;
  for (const key of keys) { if (prefs[key] && typeof prefs[key] === 'object') { prefsEntry = prefs[key]; break; } }
  if (!prefsEntry) {
    for (const [key, value] of Object.entries(prefs)) {
      if (key.toLowerCase() === name.toLowerCase() && value && typeof value === 'object') { prefsEntry = value; break; }
    }
  }
  const setups = Array.isArray(prefsEntry?.setups) ? prefsEntry.setups : [];
  const activeId = prefsEntry?.activeSetupId;
  const setup = setups.find((entry) => entry && entry.id === activeId && entry.archived !== true) || null;
  return { id: setup?.id || null, setup };
}

function openTargetSheetVisible() {
  const root = ensureTargetSheet();
  const program = getProgram();
  if (!root || !program || !targetEdit) return;
  const displayed = sheetProgram(program);
  const title = root.querySelector('#builderTargetTitle');
  if (title) title.textContent = targetEdit.name;
  const initialWeekScope = scopeWeek || '';
  populateTargetScopeSelect(root, program, initialWeekScope);
  fillTargetSheetFields(root, displayed, targetEdit.day, targetEdit.name, initialWeekScope || null);
  const body = root.querySelector('.program-editor__target-body');
  if (body) body.scrollTop = 0;
  root.classList.add('active');
  openManagedModal(root, { initialFocus: '#bTargetSets' });
  if (body) body.scrollTop = 0;
}

function hideTargetSheetOnly() {
  const root = document.getElementById('builderTargetSheet');
  if (!root) return;
  root.classList.remove('active');
  closeManagedModal(root);
}

/**
 * What the Schedule row shows for one lift: the athlete's own target when set,
 * otherwise the week's default. `own` is what the row labels.
 */
function rowTarget(program, day, name) {
  const weekKey = String(appState.currentWeek || '1');
  if (hasCanonicalPlan(program)) {
    const modifier = getWeekModifier(program, weekKey);
    const blueprint = viewDay(program, day) || program?.days?.[day] || {};
    const target = liftTarget(blueprint.desc, name, modifier, { program, week: weekKey, dayKey: day, state: appState });
    if (target) {
      const block = findCanonicalBlockForLiftKey(program.prescriptionPlan, day, name);
      const working = (block?.sets || []).filter((set) => set.class !== 'warmup').length || target.sets || 1;
      const targetText = target.mode === 'time' ? `${target.sets} × ${target.sec || target.reps || ''}s`
        : target.mode === 'distance' ? `${target.sets} × ${target.dist || target.reps || ''}m`
          : `${target.sets} × ${target.reps}`;
      return {
        sets: target.sets, reps: target.reps, own: true,
        targetText,
        effort: target.targetRirMin != null ? `RIR ${target.targetRirMin}${target.targetRirMax != null && target.targetRirMax !== target.targetRirMin ? `–${target.targetRirMax}` : ''}` : '',
        sourceLabel: 'Set plan',
        advanced: working > 0 && ((block?.sets || []).some((set) => set.class !== 'working' && set.class !== 'warmup') || (block?.sets || []).some((set) => set.segments?.length)),
      };
    }
  }
  const weekOwn = weekTargetFor(program, weekKey, day, name);
  const own = weekOwn || targetFor(program, day, name);
  if (own) {
    return {
      sets: own.sets, reps: own.reps, own: true,
      effort: effortTargetText(own),
      sourceLabel: weekOwn ? `Week ${weekKey} override` : 'This plan',
    };
  }
  const mod = getWeekModifier(program, weekKey) || {};
  if (!mod.sets && !mod.reps) return null;
  return { sets: mod.sets || 3, reps: mod.reps == null ? '8' : mod.reps, own: false };
}

/** Which row the target sheet is editing. */
let targetEdit = null;
/** @type {any|null} */
let targetPlanDraft = null;
let targetPlanDirty = false;
/** @type {string|null} */
let targetPlanInitialStyle = null;

function ensureTargetSheet() {
  let root = document.getElementById('builderTargetSheet');
  if (root) return root;
  root = document.createElement('div');
  root.id = 'builderTargetSheet';
  root.className = 'modal-overlay program-editor__target-overlay';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-labelledby', 'builderTargetTitle');
  root.setAttribute('data-modal-root', '');
  root.setAttribute('data-modal-close-action', 'b-close-target');
  root.setAttribute('inert', '');
  root.setAttribute('aria-hidden', 'true');
  root.innerHTML = `
    <div class="modal-content program-editor__target-sheet">
      <div class="program-editor__target-head">
        <h2 id="builderTargetTitle">Exercise target</h2>
        <button type="button" data-action="b-close-target" aria-label="Close target">${icon('close', { size: 18 })}</button>
      </div>
      <div class="program-editor__target-body" tabindex="-1">
        <p id="builderTargetDefault" class="program-editor__target-default"></p>
        <p id="bTargetEffective" class="program-editor__target-effective" role="status"></p>
        <div class="program-editor__target-grid">
          <label><span>Sets</span><input id="bTargetSets" type="number" min="1" max="12" step="1" inputmode="numeric"></label>
          <label><span>Reps</span><input id="bTargetReps" type="text" maxlength="24" placeholder="6-8" autocomplete="off"></label>
          <label><span>Rest (sec)</span><input id="bTargetRest" type="number" min="0" max="900" step="5" inputmode="numeric" placeholder="Week default"></label>
          <label><span id="bTargetWeightLabel">Starting load</span><input id="bTargetWeight" type="number" min="0" max="500" step="0.5" inputmode="decimal" placeholder="None"></label>
          <label><span>Target RIR min</span><input id="bTargetRirMin" type="number" min="0" max="4" step="0.5" inputmode="decimal" placeholder="Optional"></label>
          <label><span>Target RIR max</span><input id="bTargetRirMax" type="number" min="0" max="4" step="0.5" inputmode="decimal" placeholder="Optional"></label>
          <label><span>Progression</span><select id="bTargetProgression">
            <option value="">Inherit workout / program</option>
            ${PROGRESSION_STYLES.map((style) => `<option value="${escapeHtml(style.id)}">${escapeHtml(style.label)}</option>`).join('')}
          </select></label>
          <label><span>Applies to</span><select id="bTargetScope"></select></label>
          <label><span>Set shape</span><select id="bTargetMode">
            <option value="reps">Reps</option><option value="time">Time</option><option value="distance">Distance</option>
          </select></label>
          <label><span>Time (sec)</span><input id="bTargetSec" type="number" min="1" max="86400" inputmode="numeric" placeholder="Optional"></label>
          <label><span>Distance (m)</span><input id="bTargetDist" type="number" min="1" max="100000" inputmode="numeric" placeholder="Optional"></label>
          <label><span>Load mode</span><select id="bTargetLoadMode">
            <option value="">Default</option><option value="weighted">Weighted</option><option value="bodyweight">Bodyweight</option><option value="assisted">Assisted</option><option value="banded">Banded</option>
          </select></label>
          <label><span>Band</span><select id="bTargetBand">
            <option value="">None</option><option value="L">Light</option><option value="M">Medium</option><option value="H">Heavy</option>
          </select></label>
          <label><span>Assist (kg)</span><input id="bTargetAssist" type="number" min="0" max="10000" step="0.5" inputmode="decimal" placeholder="Optional"></label>
          <label><span>Basis</span><select id="bTargetBasis">
            <option value="">Default</option><option value="each">Each side</option><option value="total">Total</option><option value="per-side">Per side</option>
          </select></label>
          <label><span>Tempo</span><input id="bTargetTempo" type="text" maxlength="5" placeholder="3-1-2" inputmode="numeric" autocomplete="off"></label>
          <label><span>Alternatives</span><input id="bTargetAlternatives" type="text" maxlength="240" placeholder="Optional" autocomplete="off"></label>
        </div>
        <label class="program-editor__target-notes"><span>Exercise note</span><input id="bTargetNotes" type="text" maxlength="240" placeholder="Cue, setup or focus for this exercise" autocomplete="off"></label>
        <section class="program-editor__target-advanced" aria-label="Set plan and progression">
          <div class="program-editor__target-advanced-row">
            <div><strong>Set plan</strong><small id="bTargetSetPlanSummary">Straight sets</small><p>Different work on individual sets lives here. Optional — sets × reps stays the default.</p></div>
            <button type="button" class="program-editor__style-reset" data-action="b-open-set-plan">Set plan</button>
          </div>
          <div class="program-editor__target-advanced-row">
            <div><strong>Progression</strong><small id="bTargetPolicySummary">Double progression · program default</small><p>How the next target is chosen. Structure and method are independent.</p></div>
            <button type="button" class="program-editor__style-reset" data-action="b-open-target-policy">Change rule</button>
          </div>
          <div class="program-editor__target-advanced-row">
            <div><strong>Training max</strong><small id="bTargetTmStatus">No training max yet.</small><p id="bTargetPercentHint">Only needed for percentage loads. A dated working reference — never guessed from an estimated 1RM.</p></div>
            <button type="button" class="program-editor__style-reset" data-action="b-manage-tm">Manage</button>
          </div>
          <label class="program-editor__target-notes"><span>% of training max <small>Optional</small></span><input id="bTargetPercent" type="number" min="1" max="150" step="0.5" inputmode="decimal" placeholder="e.g. 87.5"></label>
          <p id="bTargetLoadHint" class="program-editor__target-hint">For a percentage target leave Starting load blank and enter a percent here. Without a matching dated training max the target stays unresolved — no 0 kg fallback.</p>
        </section>
        <p class="program-editor__target-hint">A deload week halves these sets once. Rest, starting load and optional RIR effort are used by the logger. Choose “Week N only” to override one week without changing other weeks; the plan-wide target stays inherited. Set shape/load convention fields are saved, exported/imported and applied to materialised sets.</p>
      </div>
      <div class="program-editor__target-actions">
        <button type="button" class="program-editor__target-clear" data-action="b-target-clear">Use week default</button>
        <button type="button" class="program-editor__target-save" data-action="b-target-save">Save target</button>
      </div>
    </div>`;
  document.body.appendChild(root);
  return root;
}

function populateTargetScopeSelect(root, program, selectedWeek = '') {
  const select = /** @type {HTMLSelectElement|null} */ (root.querySelector('#bTargetScope'));
  if (!select) return;
  const weeks = weekKeys(program);
  select.innerHTML = `<option value="">All weeks (plan target)</option>` + weeks.map((week) =>
    `<option value="${escapeHtml(week)}">Week ${escapeHtml(week)} only</option>`).join('');
  select.value = selectedWeek ? String(selectedWeek) : '';
}

function fillTargetSheetFields(root, program, day, name, weekKey) {
  const set = (id, value) => {
    const control = /** @type {HTMLInputElement|HTMLSelectElement|HTMLElement|null} */ (root.querySelector(id));
    if (!control) return;
    if ('value' in control) control.value = value == null ? '' : String(value);
    else control.textContent = value == null ? '' : String(value);
  };
  const unit = sheetUnit();
  const canonicalBlock = hasCanonicalPlan(program)
    ? findCanonicalBlockForLiftKey(program.prescriptionPlan, day, name)
    : null;
  if (canonicalBlock) {
    const sets = Array.isArray(canonicalBlock.sets) ? canonicalBlock.sets : [];
    const working = sets.filter((entry) => entry.class !== 'warmup');
    const anchor = working.find((entry) => entry.class === 'top')
      || working.find((entry) => entry.class === 'working')
      || working.find((entry) => entry.class === 'amrap' || entry.class === 'failure')
      || working[0] || sets[0] || {};
    const load = anchor.load || {};
    const effort = anchor.effort || null;
    const loadMode = load.kind === 'bodyweight' ? 'bodyweight'
      : load.kind === 'assisted' ? 'assisted'
        : load.kind === 'banded' ? 'banded'
          : 'weighted';
    const repsText = canonicalRepTextForSheet(anchor.reps);
    const appliedKg = anchor.appliedLoadKg ?? anchor.targetLoadKg ?? null;
    set('#bTargetSets', working.length || sets.length);
    set('#bTargetReps', repsText);
    set('#bTargetRest', anchor.restSec ?? '');
    set('#bTargetWeight', load.kind === 'absolute' && load.kg != null ? displayWeightString(load.kg, unit) : (load.kind === 'addedLoad' && load.kg != null ? displayWeightString(load.kg, unit) : ''));
    set('#bTargetPercent', load.kind === 'trainingMaxPercent' ? load.percent : '');
    set('#bTargetRirMin', effort ? effort.rirMin : '');
    set('#bTargetRirMax', effort ? effort.rirMax : '');
    set('#bTargetMode', anchor.shape === 'time' || anchor.shape === 'distance' ? anchor.shape : 'reps');
    set('#bTargetSec', anchor.shape === 'time' ? anchor.durationSec ?? '' : '');
    set('#bTargetDist', anchor.shape === 'distance' ? anchor.distanceM ?? '' : '');
    set('#bTargetLoadMode', loadMode);
    set('#bTargetBand', load.band || '');
    set('#bTargetAssist', load.assistKg != null ? displayWeightString(load.assistKg, unit) : '');
    set('#bTargetBasis', '');
    set('#bTargetTempo', anchor.tempo || '');
    set('#bTargetAlternatives', Array.isArray(canonicalBlock.alternatives) ? canonicalBlock.alternatives.join(', ') : '');
    set('#bTargetNotes', canonicalBlock.notes || '');
    set('#bTargetProgression', '');
    const weightLabel = root.querySelector('#bTargetWeightLabel');
    if (weightLabel) weightLabel.textContent = `Starting load (${sheetUnitLabel()})`;
    const hint = root.querySelector('#builderTargetDefault');
    if (hint) hint.textContent = `Set plan · ${working.length} working set${working.length === 1 ? '' : 's'}${load.kind === 'trainingMaxPercent' ? ` · ${load.percent}% of training max` : ''}${anchor.tempo ? ` · tempo ${anchor.tempo}` : ''}`;
    const structured = working.some((entry) => entry.class !== 'working') || working.some((entry) => Array.isArray(entry.segments) && entry.segments.length);
    const first = working[0] || sets[0];
    const setPlanText = structured
      ? `${(first?.class || 'working').replace(/^./, (c) => c.toUpperCase())}${working.length > 1 ? ` + ${working.length - 1} more` : ''}`
      : `Straight sets · ${working.length} set${working.length === 1 ? '' : 's'}`;
    set('#bTargetSetPlanSummary', setPlanText);
    set('#bTargetPolicySummary', blockPolicySummary(canonicalBlock, program));
    targetPlanInitialStyle = canonicalBlock.progression?.preset || null;
    const tmStatus = targetSheetTmStatus(getProgram() || program, day, name);
    const tmEl = root.querySelector('#bTargetTmStatus');
    if (tmEl) {
      tmEl.textContent = tmStatus.text;
      tmEl.dataset.missing = tmStatus.missing ? 'true' : 'false';
    }
    return;
  }
  const own = weekKey ? weekTargetFor(program, weekKey, day, name) : targetFor(program, day, name);
  const current = effectiveTargetFor(program, day, name, weekKey || undefined) || {};
  const mod = getWeekModifier(program, weekKey || appState.currentWeek || '1') || {};
  set('#bTargetSets', current?.sets ?? mod.sets ?? 3);
  set('#bTargetReps', current?.reps ?? mod.reps ?? '8');
  set('#bTargetRest', current?.restSec ?? '');
  set('#bTargetWeight', current?.weight != null ? displayWeightString(current.weight, unit) : '');
  set('#bTargetPercent', '');
  set('#bTargetRirMin', current?.targetRirMin ?? '');
  set('#bTargetRirMax', current?.targetRirMax ?? '');
  set('#bTargetMode', current?.mode === 'time' || current?.mode === 'distance' ? current.mode : 'reps');
  set('#bTargetSec', current?.sec ?? '');
  set('#bTargetDist', current?.dist ?? '');
  set('#bTargetLoadMode', current?.loadMode || '');
  set('#bTargetBand', current?.band || '');
  set('#bTargetAssist', current?.assistKg ?? '');
  set('#bTargetBasis', current?.basis || '');
  set('#bTargetProgression', current?.progressionStyle || '');
  targetPlanInitialStyle = current?.progressionStyle || null;
  set('#bTargetTempo', current?.tempo || '');
  set('#bTargetAlternatives', Array.isArray(current?.alternatives) ? current.alternatives.join(', ') : '');
  set('#bTargetNotes', current?.notes || '');
  const weightLabel = root.querySelector('#bTargetWeightLabel');
  if (weightLabel) weightLabel.textContent = `Starting load (${sheetUnitLabel()})`;
  const hint = root.querySelector('#builderTargetDefault');
  if (hint) hint.textContent = `Week default: ${mod.sets || 3} × ${mod.reps == null ? '8' : mod.reps}${own ? ' · this exercise has its own target' : ''}`;
  const explain = explainLiftPrescription(appState, program, day, name, weekKey || appState.currentWeek || '1');
  const effective = root.querySelector('#bTargetEffective');
  if (effective) effective.textContent = explain?.summary ? `Effective: ${explain.summary}${explain.progressionStyle ? ` · ${({ double: 'Double', linear: 'Linear', 'rep-first': 'Rep-first', autoregulated: 'Autoregulated' })[explain.progressionStyle] || explain.progressionStyle} (${explain.progressionSource || 'default'})` : ''}` : '';
  const setPlanEl = root.querySelector('#bTargetSetPlanSummary');
  if (setPlanEl) setPlanEl.textContent = `Straight sets · ${Number(current?.sets ?? mod.sets ?? 3)} set${Number(current?.sets ?? mod.sets ?? 3) === 1 ? '' : 's'}`;
  const policyEl = root.querySelector('#bTargetPolicySummary');
  if (policyEl) {
    const style = current?.progressionStyle || program.progressionStyle || appState.settings?.progressionStrategy || 'double';
    const label = { double: 'Double progression', linear: 'Linear', 'rep-first': 'Rep progression', autoregulated: 'Autoregulated (RIR/RPE)' }[style] || 'Double progression';
    policyEl.textContent = `${label} · ${current?.progressionStyle ? 'exercise override' : program.progressionStyle ? 'program default' : 'app default'}`;
  }
  const tmStatus = targetSheetTmStatus(getProgram() || program, day, name);
  const tmEl = root.querySelector('#bTargetTmStatus');
  if (tmEl) {
    tmEl.textContent = tmStatus.text;
    tmEl.dataset.missing = tmStatus.missing ? 'true' : 'false';
  }
}

function canonicalRepTextForSheet(reps) {
  if (!reps || typeof reps !== 'object') return '';
  if (reps.kind === 'fixed') return String(reps.reps);
  if (reps.kind === 'range') return `${reps.min}-${reps.max}`;
  if (reps.kind === 'amrap') return `${reps.min}+`;
  if (reps.kind === 'legacy') return String(reps.text || '');
  return '';
}

function openLiftTargetSheet(day, index) {
  const program = getProgram();
  const name = viewDay(program, day)?.lifts?.[index];
  if (!program || !name) return;
  targetEdit = { day, index, name };
  targetPlanDraft = hasCanonicalPlan(program) ? JSON.parse(JSON.stringify(program.prescriptionPlan)) : null;
  targetPlanDirty = false;
  openTargetSheetVisible();
}

function closeLiftTargetSheet() {
  hideTargetSheetOnly();
  targetEdit = null;
  targetPlanDraft = null;
  targetPlanDirty = false;
  targetPlanInitialStyle = null;
}

function openSetPlanFromTargetSheet() {
  const program = getProgram();
  if (!program || !targetEdit) return;
  const draftInfo = ensureTargetPlanDraft(program, targetEdit.day, targetEdit.name);
  if (!draftInfo.ok) { showToast(draftInfo.error || 'Could not open the set plan', true); return; }
  const draft = draftInfo.plan;
  const block = findCanonicalBlockForLiftKey(draft, targetEdit.day, targetEdit.name);
  const baseName = targetEdit.name.replace(/\s+·\s+Block\s+\d+$/i, '').trim();
  hideTargetSheetOnly();
  openSetPlanBuilder({
    plan: draft,
    dayKey: targetEdit.day,
    liftKey: targetEdit.name,
    exerciseId: block?.exerciseId || canonicalExerciseId(baseName) || `custom:${baseName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
    exerciseName: block?.exerciseName || baseName,
    onSave(plan) {
      targetPlanDraft = plan;
      targetPlanDirty = true;
      openTargetSheetVisible();
    },
    onCancel() {
      openTargetSheetVisible();
    },
  });
}

function openTargetPolicySheet() {
  const program = getProgram();
  if (!program || !targetEdit) return;
  const draftInfo = ensureTargetPlanDraft(program, targetEdit.day, targetEdit.name);
  if (!draftInfo.ok) { showToast(draftInfo.error || 'Could not open progression rules', true); return; }
  const draft = draftInfo.plan;
  const block = findCanonicalBlockForLiftKey(draft, targetEdit.day, targetEdit.name);
  const programPolicy = normalizeProgressionPolicy(draft.progression) || normalizeProgressionPolicy('double');
  hideTargetSheetOnly();
  openPolicySheet({
    title: 'Progression rule',
    scopeLabel: `Exercise · ${targetEdit.name}`,
    policy: block?.progression || null,
    inheritedLabel: `Inherits program: ${policySummary(programPolicy)}`,
    allowInherit: true,
    allowDeloadRule: false,
    exerciseName: targetEdit.name,
    onSave({ policy: nextPolicy }) {
      const nextPlan = JSON.parse(JSON.stringify(targetPlanDraft || draft));
      const found = findCanonicalBlockForLiftKey(nextPlan, targetEdit.day, targetEdit.name);
      if (found) {
        if (nextPolicy) found.progression = nextPolicy;
        else delete found.progression;
      }
      const prepared = prepareSetPlanForSave(nextPlan);
      if (!prepared.ok) {
        showToast(prepared.issues?.[0]?.message || 'Could not save that progression rule', true);
      } else {
        targetPlanDraft = prepared.plan;
        targetPlanDirty = true;
      }
      openTargetSheetVisible();
    },
    onCancel() {
      openTargetSheetVisible();
    },
  });
}

function openTargetTmManager() {
  const program = getProgram();
  if (!program || !targetEdit) return;
  const baseName = targetEdit.name.replace(/\s+·\s+Block\s+\d+$/i, '').trim();
  const displayed = sheetProgram(program);
  const block = hasCanonicalPlan(displayed)
    ? findCanonicalBlockForLiftKey(displayed.prescriptionPlan, targetEdit.day, targetEdit.name)
    : null;
  hideTargetSheetOnly();
  openTrainingMaxManager({
    state: appState,
    exerciseId: block?.exerciseId || canonicalExerciseId(baseName) || null,
    exerciseName: baseName,
    programId: program.id,
    onSaved() {
      void saveStateToLocalStorage(true);
    },
    onClose() {
      openTargetSheetVisible();
    },
  });
}

function saveLiftTarget() {
  const program = getProgram();
  if (!program || !targetEdit) return;
  const root = document.getElementById('builderTargetSheet');
  const value = (id) => /** @type {HTMLInputElement|HTMLSelectElement|null} */ (root?.querySelector(id))?.value ?? '';
  const unit = appState.settings?.weightUnit === 'lbs' ? 'lbs' : 'kg';
  const scopeWeekValue = value('#bTargetScope') || null;
  const percentRaw = value('#bTargetPercent').trim();
  const useCanonical = Boolean(targetPlanDraft) || hasCanonicalPlan(program) || percentRaw !== '';
  if (!useCanonical) {
    markUndoable(scopeWeekValue ? `Week ${scopeWeekValue} target for ${targetEdit.name}` : `Target for ${targetEdit.name}`);
    setLiftTarget(program, targetEdit.day, targetEdit.name, {
      sets: value('#bTargetSets'),
      reps: value('#bTargetReps'),
      restSec: value('#bTargetRest'),
      weight: toCanonicalWeight(value('#bTargetWeight'), unit),
      targetRirMin: value('#bTargetRirMin'),
      targetRirMax: value('#bTargetRirMax'),
      mode: value('#bTargetMode'),
      sec: value('#bTargetSec'),
      dist: value('#bTargetDist'),
      loadMode: value('#bTargetLoadMode'),
      band: value('#bTargetBand'),
      assistKg: value('#bTargetAssist'),
      basis: value('#bTargetBasis'),
      tempo: value('#bTargetTempo'),
      alternatives: value('#bTargetAlternatives'),
      notes: value('#bTargetNotes'),
      progressionStyle: value('#bTargetProgression'),
    }, { week: scopeWeekValue });
    persistProgram();
    closeLiftTargetSheet();
    renderBuilderUI();
    return;
  }
  // Canonical structured target edit. Convert lazily on a clone; zero writes
  // happen until Save succeeds.
  let draft = targetPlanDraft;
  if (!draft) {
    const edit = editableCanonicalPlan(program, { weekKey: '1' });
    if (!edit.ok) { showToast(edit.error || 'Could not convert this target', true); return; }
    draft = edit.plan;
  }
  if (percentRaw !== '') {
    const percent = Number(percentRaw);
    if (!Number.isFinite(percent) || percent <= 0 || percent > 150) {
      showToast('Enter a % of training max between 1 and 150, or leave it blank.', true);
      return;
    }
  }
  const shape = value('#bTargetMode') === 'time' ? 'time' : value('#bTargetMode') === 'distance' ? 'distance' : 'reps';
  const assistRaw = value('#bTargetAssist').trim();
  const patch = {
    sets: Number(value('#bTargetSets')),
    reps: value('#bTargetReps'),
    restSec: value('#bTargetRest') === '' ? null : Number(value('#bTargetRest')),
    weight: value('#bTargetWeight') === '' ? null : toCanonicalWeight(value('#bTargetWeight'), unit),
    ...(percentRaw !== '' ? { percent: Number(percentRaw) } : {}),
    mode: shape,
    sec: value('#bTargetSec') === '' ? null : Number(value('#bTargetSec')),
    dist: value('#bTargetDist') === '' ? null : Number(value('#bTargetDist')),
    loadMode: value('#bTargetLoadMode'),
    band: value('#bTargetBand'),
    assistKg: assistRaw === '' ? null : (unit === 'lbs' ? toCanonicalWeight(assistRaw, 'lbs') : Number(assistRaw)),
    tempo: value('#bTargetTempo'),
    notes: value('#bTargetNotes'),
    alternatives: value('#bTargetAlternatives'),
    targetRirMin: value('#bTargetRirMin'),
    targetRirMax: value('#bTargetRirMax'),
  };
  const result = applyTargetPatchToCanonicalPlan(draft, { dayKey: targetEdit.day, liftKey: targetEdit.name, patch });
  if (!result.ok) {
    showToast(result.issues?.[0]?.message || 'That target is not valid. Check the values and try again.', true);
    return;
  }
  const wasLegacy = !hasCanonicalPlan(program);
  markUndoable(`Target for ${targetEdit.name}`);
  const committed = commitCanonicalPlan(program, result.plan);
  if (!committed.ok) {
    showToast(committed.issues?.[0]?.message || 'Could not save that target', true);
    return;
  }
  persistProgram();
  closeLiftTargetSheet();
  renderBuilderUI();
  if (wasLegacy) showToast('Target saved as a structured set plan');
}

function clearLiftTargetFromSheet() {
  const program = getProgram();
  if (!program || !targetEdit) return;
  const root = document.getElementById('builderTargetSheet');
  const scopeWeekValue = /** @type {HTMLSelectElement|null} */ (root?.querySelector('#bTargetScope'))?.value || null;
  if (!targetPlanDraft && !hasCanonicalPlan(program)) {
    markUndoable(scopeWeekValue ? `Removed ${targetEdit.name}'s week ${scopeWeekValue} target` : `Removed ${targetEdit.name}'s target`);
    clearLiftTarget(program, targetEdit.day, targetEdit.name, { week: scopeWeekValue });
    persistProgram();
    closeLiftTargetSheet();
    renderBuilderUI();
    return;
  }
  const draftInfo = ensureTargetPlanDraft(program, targetEdit.day, targetEdit.name);
  if (!draftInfo.ok) { showToast(draftInfo.error || 'Could not reset this target', true); return; }
  const modifier = getWeekModifier(program, appState.currentWeek || '1');
  const baseName = targetEdit.name.replace(/\s+·\s+Block\s+\d+$/i, '').trim();
  const block = findCanonicalBlockForLiftKey(draftInfo.plan, targetEdit.day, targetEdit.name);
  const result = applyTargetPatchToCanonicalPlan(draftInfo.plan, {
    dayKey: targetEdit.day,
    liftKey: targetEdit.name,
    exerciseId: block?.exerciseId || canonicalExerciseId(baseName) || `custom:${baseName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
    patch: {
      sets: Number(modifier.sets) || 3,
      reps: String(modifier.reps ?? 8),
      weight: null,
      mode: 'reps',
      restSec: null,
      tempo: '',
      notes: '',
      alternatives: '',
      loadMode: 'weighted',
      band: '',
      assistKg: null,
      targetRirMin: '',
      targetRirMax: '',
      targetReps: { kind: 'fixed', reps: Math.max(1, Number.parseInt(String(modifier.reps ?? 8), 10) || 8) },
    },
  });
  if (!result.ok) { showToast(result.issues?.[0]?.message || 'Could not reset that target', true); return; }
  const nextPlan = JSON.parse(JSON.stringify(result.plan));
  const found = findCanonicalBlockForLiftKey(nextPlan, targetEdit.day, targetEdit.name);
  if (found) {
    delete found.progression;
    delete found.deloadRule;
    delete found.effortTarget;
    delete found.trainingMaxId;
    if (Array.isArray(found.sets)) {
      for (const set of found.sets) {
        if (set?.progressionRole === 'anchor') delete set.progression;
      }
    }
  }
  const prepared = prepareSetPlanForSave(nextPlan);
  if (!prepared.ok) { showToast(prepared.issues?.[0]?.message || 'Could not reset that target', true); return; }
  markUndoable(`Reset ${targetEdit.name} to week default`);
  const committed = commitCanonicalPlan(program, prepared.plan);
  if (!committed.ok) { showToast(committed.issues?.[0]?.message || 'Could not reset that target', true); return; }
  persistProgram();
  closeLiftTargetSheet();
  renderBuilderUI();
}

function ensurePicker() {
  let root = document.getElementById('builderExercisePicker');
  if (root) return root;
  root = document.createElement('div');
  root.id = 'builderExercisePicker';
  root.className = 'modal-overlay program-editor__picker-overlay';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-labelledby', 'builderExercisePickerTitle');
  root.setAttribute('data-modal-root', '');
  root.setAttribute('data-modal-close-action', 'b-close-picker');
  root.setAttribute('inert', '');
  root.setAttribute('aria-hidden', 'true');
  const categoryOptions = EXERCISE_CATEGORIES.map((key) => `<option value="${key}">${EXERCISE_CATEGORY_LABELS[key]}</option>`).join('');
  const equipmentOptions = EQUIPMENT.map((key) => `<option value="${key}">${escapeHtml(equipmentLabel(key))}</option>`).join('');
  const muscleOptions = Object.entries(MUSCLE_GROUPS).map(([key, group]) => `<option value="${key}">${escapeHtml(group.label)}</option>`).join('');
  root.innerHTML = `<div class="modal-content program-editor__picker">
    <div class="program-editor__picker-head"><div><div class="program-editor__eyebrow">EXERCISE LIBRARY</div><h2 id="builderExercisePickerTitle">Add exercise</h2></div><button data-action="b-close-picker" aria-label="Close exercise picker">${icon('close', { size: 18 })}</button></div>
    <label class="program-editor__picker-search"><span class="sr-only">Search exercises</span><input id="builderExerciseSearch" type="search" autocomplete="off" placeholder="Search bench, squat, row…"></label>
    <div class="program-editor__picker-filters">
      <label><span class="sr-only">Filter by muscle</span><select id="builderExerciseMuscle"><option value="">All muscles</option>${muscleOptions}</select></label>
      <label><span class="sr-only">Filter by movement</span><select id="builderExerciseCategory"><option value="">All movements</option>${categoryOptions}</select></label>
      <label><span class="sr-only">Filter by equipment</span><select id="builderExerciseEquipment"><option value="">All equipment</option>${equipmentOptions}</select></label>
    </div>
    <div class="program-editor__picker-tools" role="group" aria-label="Exercise filters and selection">
      <button type="button" class="program-editor__picker-chip" data-action="b-picker-filter" data-filter="favourites" aria-pressed="false">★ Favourites</button>
      <button type="button" class="program-editor__picker-chip" data-action="b-picker-filter" data-filter="recent" aria-pressed="false">Recently used</button>
      <button type="button" class="program-editor__picker-chip" data-action="b-picker-filter" data-filter="custom" aria-pressed="false">My exercises</button>
      <button type="button" class="program-editor__picker-chip" data-action="b-picker-equipment-mine" aria-pressed="false">My equipment</button>
      <button type="button" class="program-editor__picker-chip" data-action="b-picker-multi" aria-pressed="false">Select multiple</button>
    </div>
    <p id="builderExerciseSummary" class="program-editor__picker-summary" role="status" aria-live="polite"></p>
    <div id="builderExerciseResults" class="program-editor__picker-results"></div>
    <div class="program-editor__picker-foot">
      <button type="button" id="builderPickSelected" class="program-editor__picker-addselected" data-action="b-pick-selected" hidden>Add selected</button>
    </div>
  </div>`;
  document.body.appendChild(root);
  return root;
}

function openExercisePicker(day, index = null) {
  pickerTarget = { day, index: Number.isInteger(index) ? index : null };
  const root = ensurePicker();
  const title = root.querySelector('#builderExercisePickerTitle');
  if (title) title.textContent = pickerTarget.index == null ? 'Add exercise' : 'Replace exercise';
  pickerUi.multi = false;
  pickerUi.favourites = false;
  pickerUi.recent = false;
  pickerUi.custom = false;
  pickerUi.mine = false;
  pickerSelected = new Set();
  const search = /** @type {HTMLInputElement|null} */ (root.querySelector('#builderExerciseSearch'));
  const category = /** @type {HTMLSelectElement|null} */ (root.querySelector('#builderExerciseCategory'));
  const equipment = /** @type {HTMLSelectElement|null} */ (root.querySelector('#builderExerciseEquipment'));
  const muscle = /** @type {HTMLSelectElement|null} */ (root.querySelector('#builderExerciseMuscle'));
  if (search) search.value = '';
  if (category) category.value = '';
  if (equipment) equipment.value = '';
  if (muscle) muscle.value = '';
  // Initial/recent choices are shown immediately; the results list starts at the
  // top so the first match sits directly below the search field.
  renderPickerResults('');
  const results = root.querySelector('#builderExerciseResults');
  if (results) results.scrollTop = 0;
  root.classList.add('active');
  if (pickerViewportTeardown) { pickerViewportTeardown(); pickerViewportTeardown = null; }
  pickerViewportTeardown = trackVisibleViewport(typeof window !== 'undefined' ? window : undefined);
  // Size the picker to the REAL visible viewport so its scrollable results end
  // above the on-screen keyboard, and keep it correct as the keyboard toggles.
  // The managed modal owns dialog semantics, background scroll-lock, focus entry
  // (into the search field), focus trapping, Escape and Android Back.
  openManagedModal(root, { initialFocus: '#builderExerciseSearch' });
}

function closeExercisePicker() {
  if (pickerViewportTeardown) { pickerViewportTeardown(); pickerViewportTeardown = null; }
  const root = document.getElementById('builderExercisePicker');
  if (!root) { pickerTarget = null; return; }
  root.classList.remove('active');
  closeManagedModal(root);
  pickerTarget = null;
}

function recentExerciseNames() {
  const seen = [];
  const weeks = appState?.weeks && typeof appState.weeks === 'object' ? appState.weeks : {};
  const entries = Object.entries(weeks)
    .map(([key, week]) => {
      const dates = Object.values(week?.dates || {}).filter((d) => typeof d === 'string' && d);
      return { key, week, date: dates.sort().slice(-1)[0] || '' };
    })
    .sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.key).localeCompare(String(a.key)));
  for (const { week } of entries) {
    for (const day of EDITOR_DAYS) {
      for (const name of Object.keys(week?.lifts?.[day] || {})) {
        if (typeof name === 'string' && name.trim() && !seen.includes(name)) seen.push(name);
      }
      if (seen.length >= 40) return seen;
    }
  }
  return seen;
}

const EQUIP_KEY = Object.freeze({
  barbell: 'barbell', rack: 'rack', dumbbells: 'dumbbells', cables: 'cables',
  'pull-up-bar': 'pullupBar', pullups: 'pullupBar', kettlebells: 'kettlebells',
  bands: 'bands', treadmill: 'treadmill', ezBar: 'ezBar', 'ez-bar': 'ezBar', ezbar: 'ezBar',
  kettlebell: 'kettlebells',
});

function ownedEquipmentMap() {
  const settings = appState?.settings || {};
  const raw = settings.equipment;
  // Legacy projection is a boolean map. Some imported/fixture states kept an
  // array of enabled keys instead, so normalise that too and fall back to the
  // active equipment profile rather than claiming no kit is known.
  if (raw && !Array.isArray(raw) && typeof raw === 'object' && Object.values(raw).some((value) => typeof value === 'boolean')) {
    return raw;
  }
  if (Array.isArray(raw)) {
    return Object.fromEntries(raw.filter((key) => typeof key === 'string').map((key) => [key, true]));
  }
  const profiles = Array.isArray(settings.equipmentProfiles) ? settings.equipmentProfiles : [];
  const active = profiles.find((profile) => profile?.id === settings.activeEquipmentProfileId) || profiles[0];
  const profileEquipment = active?.equipment;
  if (Array.isArray(profileEquipment)) {
    return Object.fromEntries(profileEquipment.filter((key) => typeof key === 'string').map((key) => [key, true]));
  }
  if (profileEquipment && typeof profileEquipment === 'object') return profileEquipment;
  return null;
}

function ownedEquipmentFilter(items) {
  const owned = ownedEquipmentMap();
  if (!owned || !Object.values(owned).some((value) => value === true)) return items;
  return items.filter((item) => item.equipment.every((token) => {
    if (token === 'bodyweight' || token === 'none' || token === 'bench') return true;
    const key = EQUIP_KEY[token];
    return !key || owned[key] === true;
  }));
}

function renderPickerResults(query) {
  const target = document.getElementById('builderExerciseResults');
  if (!target) return;
  const root = document.getElementById('builderExercisePicker');
  if (root) {
    for (const chip of root.querySelectorAll('[data-action="b-picker-filter"]')) {
      const active = !!pickerUi[chip.getAttribute('data-filter')];
      chip.classList.toggle('is-active', active);
      chip.setAttribute('aria-pressed', String(active));
    }
    const mineChip = root.querySelector('[data-action="b-picker-equipment-mine"]');
    if (mineChip) { mineChip.classList.toggle('is-active', pickerUi.mine); mineChip.setAttribute('aria-pressed', String(pickerUi.mine)); }
    const multiChip = /** @type {HTMLButtonElement|null} */ (root.querySelector('[data-action="b-picker-multi"]'));
    if (multiChip) {
      multiChip.classList.toggle('is-active', pickerUi.multi);
      multiChip.setAttribute('aria-pressed', String(pickerUi.multi));
      multiChip.disabled = pickerTarget?.index != null;
    }
  }
  const category = /** @type {HTMLSelectElement|null} */ (document.getElementById('builderExerciseCategory'))?.value || '';
  const equipment = /** @type {HTMLSelectElement|null} */ (document.getElementById('builderExerciseEquipment'))?.value || '';
  const muscleGroup = /** @type {HTMLSelectElement|null} */ (document.getElementById('builderExerciseMuscle'))?.value || '';
  let allMatches = browseExercises({ query, category, equipment, muscleGroup }, 500);
  // Custom exercises are real entries in this athlete's library.
  const customNames = Array.isArray(appState.customExercises) ? appState.customExercises.filter((name) => typeof name === 'string' && name.trim()) : [];
  const qLower = String(query || '').trim().toLowerCase();
  for (const name of customNames) {
    if (category || muscleGroup || equipment) continue;
    if (qLower && !name.toLowerCase().includes(qLower)) continue;
    if (!allMatches.some((item) => item.name === name)) {
      allMatches.push({ name, movement: 'custom', category: 'custom', equipment: [], custom: true });
    }
  }
  const recent = recentExerciseNames();
  const customSet = new Set(customNames);
  if (pickerUi.favourites) allMatches = allMatches.filter((item) => isFavourite(appState, item.name));
  if (pickerUi.recent) {
    const recentSet = new Set(recent);
    allMatches = allMatches.filter((item) => recentSet.has(item.name));
  }
  if (pickerUi.custom) allMatches = allMatches.filter((item) => customSet.has(item.name));
  if (pickerUi.mine) allMatches = ownedEquipmentFilter(allMatches);
  if (pickerUi.favourites) allMatches = sortFavouritesFirst(allMatches, appState, (item) => item.name);
  const matches = allMatches.slice(0, 100);
  const selected = pickerSelected;
  const custom = String(query || '').trim() && !category && !equipment && !muscleGroup && !pickerUi.favourites && !pickerUi.recent && !pickerUi.custom
    ? `<button class="program-editor__custom-exercise" data-action="b-pick-custom" data-name="${escapeHtml(String(query).trim().slice(0, 80))}"><span><strong>Use “${escapeHtml(String(query).trim().slice(0, 80))}”</strong><small>Create a custom exercise name</small></span><b>+</b></button>`
    : '';
  target.innerHTML = `${matches.map((item) => {
    const isSelected = selected.has(item.name);
    const favourite = isFavourite(appState, item.name);
    const detail = item.custom
      ? 'Custom exercise'
      : `${escapeHtml(String(item.movement || '').replaceAll('_', ' '))}${item.equipment?.length ? ` · ${escapeHtml(item.equipment.map(equipmentLabel).join(', '))}` : ''}`;
    return `<div class="program-editor__picker-result${isSelected ? ' is-selected' : ''}">
    <button data-action="b-pick-exercise" data-name="${escapeHtml(item.name)}" aria-pressed="${pickerUi.multi ? isSelected : undefined}"><span><strong>${escapeHtml(item.name)}</strong><small>${detail}</small></span><b>${isSelected ? '✓' : '+'}</b></button>
    <button class="program-editor__picker-fav${favourite ? ' is-favourite' : ''}" data-action="b-picker-favourite" data-name="${escapeHtml(item.name)}" aria-pressed="${favourite}" aria-label="${favourite ? 'Remove' : 'Add'} ${escapeHtml(item.name)} ${favourite ? 'from' : 'to'} favourites"><span aria-hidden="true">${favourite ? '★' : '☆'}</span></button>
    ${item.custom ? '' : `<button class="program-editor__picker-info" data-action="b-exercise-info" data-name="${escapeHtml(item.name)}" aria-label="View details for ${escapeHtml(item.name)}">i</button>`}
  </div>`;
  }).join('')}${custom}${!matches.length && !custom ? '<p class="program-editor__picker-empty">No matches. Try another search or clear a filter.</p>' : ''}`;
  const summary = document.getElementById('builderExerciseSummary');
  if (summary) {
    const visible = allMatches.length > matches.length ? `Showing ${matches.length} of ${allMatches.length}` : `${allMatches.length}`;
    const muscleLabel = muscleGroup ? MUSCLE_GROUPS[muscleGroup]?.label : '';
    const activeBits = [
      muscleLabel,
      equipment ? equipmentLabel(equipment) : '',
      pickerUi.favourites ? 'favourites' : '',
      pickerUi.recent ? 'recent' : '',
      pickerUi.custom ? 'custom' : '',
      pickerUi.mine ? 'my equipment' : '',
    ].filter(Boolean);
    summary.textContent = `${visible} exercise${allMatches.length === 1 ? '' : 's'}${activeBits.length ? ` · ${activeBits.join(' · ')}` : ''}`;
  }
  const footBtn = /** @type {HTMLButtonElement|null} */ (document.getElementById('builderPickSelected'));
  if (footBtn) {
    footBtn.hidden = !pickerUi.multi;
    footBtn.disabled = selected.size === 0;
    footBtn.textContent = `Add ${selected.size || ''} selected exercise${selected.size === 1 ? '' : 's'}`.replace('  ', ' ');
  }
}

function sameExercise(a, b) {
  const aId = canonicalExerciseId(a);
  const bId = canonicalExerciseId(b);
  return aId && bId ? aId === bId : normaliseExerciseName(a) === normaliseExerciseName(b);
}

function chooseExercise(name) {
  const program = getProgram();
  if (!program || !pickerTarget || !String(name || '').trim()) return;
  if (pickerUi.multi && pickerTarget.index == null) {
    if (pickerSelected.has(name)) pickerSelected.delete(name);
    else pickerSelected.add(name);
    renderPickerResults(/** @type {HTMLInputElement|null} */ (document.getElementById('builderExerciseSearch'))?.value || '');
    return;
  }
  const lifts = viewDay(program, pickerTarget.day)?.lifts || [];
  const duplicate = lifts.some((existing, index) => index !== pickerTarget.index && sameExercise(existing, name));
  if (duplicate) {
    const results = document.getElementById('builderExerciseResults');
    if (results) results.insertAdjacentHTML('afterbegin', `<p class="program-editor__picker-error">${escapeHtml(name)} is already in this workout.</p>`);
    return;
  }
  const day = editableDay(program, pickerTarget.day);
  if (!day) return;
  markUndoable(pickerTarget.index == null
    ? `Added ${name}`
    : `Replaced ${day.lifts[pickerTarget.index]} with ${name}`);
  if (pickerTarget.index == null) addProgramExercise(day, name);
  else if (scopeWeek) {
    const oldName = day.lifts[pickerTarget.index];
    const oldTarget = effectiveTargetFor(program, pickerTarget.day, oldName, scopeWeek);
    day.lifts[pickerTarget.index] = name;
    if (oldTarget) setLiftTarget(program, pickerTarget.day, name, oldTarget, { week: scopeWeek });
    clearLiftTarget(program, pickerTarget.day, oldName, { week: scopeWeek });
  } else replaceProgramExercise(day, pickerTarget.index, name, { program, dayKey: pickerTarget.day });
  persistProgram();
  closeExercisePicker();
  renderBuilderUI();
}

function addSelectedExercises() {
  const program = getProgram();
  if (!program || !pickerTarget || !pickerSelected.size) return;
  const day = editableDay(program, pickerTarget.day);
  if (!day) return;
  const existing = day.lifts;
  const names = [...pickerSelected].filter((name) => !existing.some((item) => sameExercise(item, name)));
  if (!names.length) return;
  markUndoable(`Added ${names.length} exercise${names.length === 1 ? '' : 's'}`);
  for (const name of names) addProgramExercise(day, name);
  persistProgram();
  closeExercisePicker();
  renderBuilderUI();
}

function applyDayMove(sourceDay, targetDay) {
  const program = getProgram();
  if (!program || !sourceDay || !targetDay || sourceDay === targetDay) return;
  if (scopeWeek) {
    const source = normalizeDayBlueprint(viewDay(program, sourceDay));
    const target = normalizeDayBlueprint(viewDay(program, targetDay));
    if (!dayTrainingSummary(source).training) return;
    const targetHasTraining = dayTrainingSummary(target).training;
    markUndoable(targetHasTraining
      ? `Swapped ${EDITOR_DAY_LABELS[sourceDay]} and ${EDITOR_DAY_LABELS[targetDay]} in Week ${scopeWeek}`
      : `Moved ${EDITOR_DAY_LABELS[sourceDay]} to ${EDITOR_DAY_LABELS[targetDay]} in Week ${scopeWeek}`);
    const sourceTargets = {};
    for (const name of source.lifts || []) sourceTargets[name] = effectiveTargetFor(program, sourceDay, name, scopeWeek);
    const targetTargets = {};
    for (const name of target.lifts || []) targetTargets[name] = effectiveTargetFor(program, targetDay, name, scopeWeek);
    // Clear week-own targets on both days, then place the moved session's targets.
    for (const name of source.lifts || []) clearLiftTarget(program, sourceDay, name, { week: scopeWeek });
    for (const name of target.lifts || []) clearLiftTarget(program, targetDay, name, { week: scopeWeek });
    prepareWeekDayEdit(program, scopeWeek, targetDay);
    prepareWeekDayEdit(program, scopeWeek, sourceDay);
    program.weekOverrides[scopeWeek].days[targetDay] = JSON.parse(JSON.stringify(source));
    program.weekOverrides[scopeWeek].days[sourceDay] = targetHasTraining ? JSON.parse(JSON.stringify(target)) : restDayBlueprint();
    for (const [name, value] of Object.entries(sourceTargets)) if (value) setLiftTarget(program, targetDay, name, value, { week: scopeWeek });
    if (targetHasTraining) for (const [name, value] of Object.entries(targetTargets)) if (value) setLiftTarget(program, sourceDay, name, value, { week: scopeWeek });
    persistProgram();
    renderBuilderUI();
    return;
  }
  const targetHasTraining = dayTrainingSummary(program.days[targetDay]).training;
  markUndoable(targetHasTraining
    ? `Swapped ${EDITOR_DAY_LABELS[sourceDay]} and ${EDITOR_DAY_LABELS[targetDay]}`
    : `Moved ${EDITOR_DAY_LABELS[sourceDay]} to ${EDITOR_DAY_LABELS[targetDay]}`);
  if (moveProgramDay(program, sourceDay, targetDay)) {
    persistProgram();
    renderBuilderUI();
  } else {
    editorUndo = null;
  }
}

function duplicateDayTo(sourceDay, targetDay) {
  const program = getProgram();
  if (!program || !sourceDay || !targetDay || sourceDay === targetDay) return;
  if (dayTrainingSummary(viewDay(program, targetDay)).training) return;
  if (scopeWeek) {
    const source = normalizeDayBlueprint(viewDay(program, sourceDay));
    if (!dayTrainingSummary(source).training) return;
    markUndoable(`Duplicated ${EDITOR_DAY_LABELS[sourceDay]} to ${EDITOR_DAY_LABELS[targetDay]} in Week ${scopeWeek}`);
    prepareWeekDayEdit(program, scopeWeek, targetDay);
    program.weekOverrides[scopeWeek].days[targetDay] = JSON.parse(JSON.stringify(source));
    copyScopedTargets(program, sourceDay, targetDay);
    persistProgram();
    renderBuilderUI();
    return;
  }
  markUndoable(`Duplicated ${EDITOR_DAY_LABELS[sourceDay]} to ${EDITOR_DAY_LABELS[targetDay]}`);
  if (copyProgramDay(program, sourceDay, targetDay)) {
    persistProgram();
    renderBuilderUI();
  } else {
    editorUndo = null;
  }
}

function openDayMenu(target, day) {
  const program = getProgram();
  if (!program || !day) return;
  const free = scopeWeek
    ? EDITOR_DAYS.filter((key) => key !== day && !dayTrainingSummary(viewDay(program, key)).training)
    : freeProgramDays(program).filter((key) => key !== day);
  const routines = Array.isArray(appState.routines) ? appState.routines.filter((routine) => routine?.id).slice(0, 4) : [];
  const items = [
    { label: 'Open day', action: 'b-select-day', dataset: { day } },
    ...free.slice(0, 2).map((key) => ({ label: `Duplicate to ${EDITOR_DAY_LABELS[key]}`, action: 'b-duplicate-day-to', dataset: { day, target: key } })),
    ...EDITOR_DAYS.filter((key) => key !== day).map((key) => ({
      label: `${dayTrainingSummary(viewDay(program, key)).training ? 'Swap' : 'Move'} with ${EDITOR_DAY_LABELS[key].slice(0, 3)}`,
      action: 'b-move-day-to', dataset: { day, target: key },
    })),
    ...(!scopeWeek ? routines.map((routine) => ({ label: `Use routine: ${String(routine.name || 'Routine').slice(0, 28)}`, action: 'b-apply-routine', routineId: routine.id, dataset: { day } })) : []),
    ...(dayTrainingSummary(viewDay(program, day)).training ? [{ label: scopeWeek ? `Make Week ${scopeWeek} rest day` : 'Make rest day', action: 'b-mark-rest', dataset: { day }, danger: true }] : []),
  ];
  if (scopeWeek && hasWeekLayoutOverride(program, scopeWeek)) {
    items.push({ label: `Reset ${EDITOR_DAY_LABELS[day]} to template`, action: 'b-day-reset-override', dataset: { day } });
  }
  openActionMenu(target, items, { label: `Actions for ${EDITOR_DAY_LABELS[day]}` });
}

function openUseRoutineMenu(target, day) {
  const routines = Array.isArray(appState.routines) ? appState.routines.filter((routine) => routine?.id) : [];
  if (!routines.length) return;
  openActionMenu(target, routines.slice(0, 12).map((routine) => ({
    label: String(routine.name || 'Routine'),
    action: 'b-apply-routine',
    routineId: routine.id,
    dataset: { day },
  })), { label: 'Use a saved routine' });
}

function applyRoutineToDay(day, routineId) {
  const program = getProgram();
  const routine = (appState.routines || []).find((entry) => entry?.id === routineId);
  if (!program || !day || !routine) return;
  markUndoable(`Applied routine ${routine.name || ''} to ${EDITOR_DAY_LABELS[day]}`.trim());
  if (scopeWeek) {
    const sourceDayKey = Object.keys(routine.days || {})[0];
    const sourceDay = sourceDayKey ? routine.days?.[sourceDayKey] : null;
    const lifts = Array.isArray(sourceDay?.lifts) ? sourceDay.lifts.filter((name) => typeof name === 'string' && name.trim()) : [];
    if (!lifts.length) { editorUndo = null; return; }
    prepareWeekDayEdit(program, scopeWeek, day);
    program.weekOverrides[scopeWeek].days[day] = normalizeDayBlueprint({
      ...restDayBlueprint(),
      title: String(sourceDay.title || routine.name || 'Routine').trim() || 'Routine',
      badge: sourceDay.badge || 'Routine',
      color: sourceDay.color || 'var(--accent-blue)',
      runs: 'Rest',
      lifts: [...lifts],
    });
    for (const name of Object.keys(program.weekOverrides[scopeWeek]?.prescriptions?.[day] || {})) clearLiftTarget(program, day, name, { week: scopeWeek });
    persistProgram();
    renderBuilderUI();
    return;
  }
  if (applyRoutineToProgramDay(program, routine, day)) {
    persistProgram();
    renderBuilderUI();
  } else {
    editorUndo = null;
  }
}

function setDayField(day, field, value) {
  const program = getProgram();
  if (!program) return;
  const target = editableDay(program, day);
  if (!target) return;
  target[field] = value;
  persistProgram();
}

function moveLift(day, index, direction) {
  const program = getProgram();
  if (!program) return;
  const snapshot = captureProgramDraft(program, `Moved ${viewDay(program, day)?.lifts?.[index] || 'exercise'}`);
  const target = editableDay(program, day);
  if (!target || !moveProgramExercise(target, index, index + direction)) return;
  editorUndo = snapshot; // only after the move actually happened
  persistProgram();
  renderBuilderUI();
}

// These three used to open a confirmation modal each. They now snapshot and let
// the athlete take the edit back, per interaction principle 5 — a dialog asks a
// question before the fact and still leaves a mistake permanent, while Undo
// answers the case a confirmation was actually protecting against. All three
// change the PLAN only; logged workouts live in `state.weeks` and are untouched
// either way.
function removeLift(day, index) {
  const program = getProgram();
  const viewLifts = viewDay(program, day)?.lifts;
  if (!program || !Array.isArray(viewLifts) || !viewLifts[index]) return;
  const liftName = viewLifts[index];
  markUndoable(`Removed ${liftName}`);
  const target = editableDay(program, day);
  if (scopeWeek) {
    removeProgramExercise(target, index);
    clearLiftTarget(program, day, liftName, { week: scopeWeek });
  } else {
    removeProgramExercise(target, index, { program, dayKey: day });
  }
  persistProgram();
  renderBuilderUI();
}

function makeRestDay(day) {
  const program = getProgram();
  if (!program) return;
  const label = scopeWeek ? `${EDITOR_DAY_LABELS[day]} is now a rest day in Week ${scopeWeek}` : `${EDITOR_DAY_LABELS[day]} is now a rest day`;
  markUndoable(label);
  const target = editableDay(program, day);
  if (scopeWeek) {
    for (const name of viewDay(program, day)?.lifts || []) clearLiftTarget(program, day, name, { week: scopeWeek });
    program.weekOverrides[scopeWeek].days[day] = restDayBlueprint();
  } else {
    makeProgramDayRest(target, { program, dayKey: day });
  }
  persistProgram();
  renderBuilderUI();
}

function copyDay(targetDay) {
  const program = getProgram();
  const select = /** @type {HTMLSelectElement|null} */ (document.getElementById('builderCopySource'));
  const sourceDay = select?.value;
  if (!program || !sourceDay) return;
  markUndoable(`Copied ${EDITOR_DAY_LABELS[sourceDay]} over ${EDITOR_DAY_LABELS[targetDay]}${scopeWeek ? ` in Week ${scopeWeek}` : ''}`);
  if (scopeWeek) {
    const source = normalizeDayBlueprint(viewDay(program, sourceDay));
    prepareWeekDayEdit(program, scopeWeek, targetDay);
    program.weekOverrides[scopeWeek].days[targetDay] = JSON.parse(JSON.stringify(source));
    for (const name of viewDay(program, targetDay)?.lifts || []) clearLiftTarget(program, targetDay, name, { week: scopeWeek });
    copyScopedTargets(program, sourceDay, targetDay);
    // clear target overrides on target for lifts that no longer exist after copy
    for (const name of Object.keys(program.weekOverrides?.[scopeWeek]?.prescriptions?.[targetDay] || {})) {
      if (!source.lifts.includes(name)) clearLiftTarget(program, targetDay, name, { week: scopeWeek });
    }
    persistProgram();
    renderBuilderUI();
    return;
  }
  if (copyProgramDay(program, sourceDay, targetDay)) {
    persistProgram();
    renderBuilderUI();
  } else {
    editorUndo = null; // nothing changed, so there is nothing to offer back
  }
}

/** Completed program weeks of the active activation (never overwritten in bulk). */
function activePreservedBeforeWeek(program) {
  if (!program || appState.activeProgramId !== program.id) return 1;
  return Math.max(1, Math.round(Number(appState.currentWeek) || 1));
}

/** Human preview text for any bulk week write: exact before → after per week. */
function bulkPreviewMessage(preview) {
  const changed = preview.rows.filter((row) => row.changed);
  const lines = [`Changes ${changed.length} week${changed.length === 1 ? '' : 's'}:`];
  for (const row of changed.slice(0, 10)) {
    lines.push(`Week ${row.week}: ${formatWeekModifier(row.before)} → ${formatWeekModifier(row.after)}`);
  }
  if (changed.length > 10) lines.push(`…and ${changed.length - 10} more week${changed.length - 10 === 1 ? '' : 's'}.`);
  if (preview.unchangedWeeks.length) {
    lines.push(`Already matching (no change): ${preview.unchangedWeeks.map((week) => `Week ${week}`).join(', ')}.`);
  }
  if (preview.preservedWeeks.length) {
    lines.push(`Completed week${preview.preservedWeeks.length === 1 ? '' : 's'} preserved: ${preview.preservedWeeks.map((week) => `Week ${week}`).join(', ')}.`);
  }
  lines.push('Logged workouts and history are never changed. Undo is offered after applying.');
  return lines.join('\n');
}

async function confirmBulkWeekWrite(preview, { title, confirmLabel }) {
  return confirmModal({
    title,
    message: bulkPreviewMessage(preview),
    confirmLabel,
    cancelLabel: 'Cancel',
    danger: true,
  });
}

function copyPreviousWeek(week) {
  const program = getProgram();
  const prior = program?.weeklyVolModifiers?.[String(Number(week) - 1)];
  if (!program || !prior) return;
  if (sameWeekModifier(program.weeklyVolModifiers[week], prior)) {
    showToast(`Week ${week} already matches Week ${Number(week) - 1}`);
    return;
  }
  markUndoable(`Copied Week ${Number(week) - 1} targets to Week ${week}`);
  program.weeklyVolModifiers[week] = { ...prior };
  persistProgram();
  renderBuilderUI();
}

async function copyWeekForward(week) {
  const program = getProgram();
  const source = program?.weeklyVolModifiers?.[String(week)];
  if (!program || !source) return;
  const preserve = activePreservedBeforeWeek(program);
  const preview = previewCopyForward(program, week, { preservedBeforeWeek: preserve });
  if (!preview) return;
  if (!preview.changedWeeks.length) {
    const note = preview.preservedWeeks.length ? ' Completed weeks stay unchanged.' : '';
    showToast(`Later weeks already match Week ${week}.${note}`);
    return;
  }
  const confirmed = await confirmBulkWeekWrite(preview, {
    title: `Copy Week ${week} forward?`,
    confirmLabel: `Overwrite ${preview.changedWeeks.length} week${preview.changedWeeks.length === 1 ? '' : 's'}`,
  });
  if (!confirmed) return;
  const current = getProgram();
  if (!current) return;
  markUndoable(`Copied Week ${week} targets to later weeks`);
  const applied = applyCopyForward(current, week, { preservedBeforeWeek: activePreservedBeforeWeek(current) });
  // Copy week-specific prescription overrides along with the target row.
  for (const targetWeek of applied.changedWeeks || []) { duplicateWeekSetup(current, week, targetWeek); copyWeekLayoutOverride(current, week, targetWeek); }
  persistProgram();
  renderBuilderUI();
}

async function applyShapeToBlock() {
  const program = getProgram();
  if (!program) return;
  const preserve = activePreservedBeforeWeek(program);
  const preview = previewProgressionShape(program, shapeChoice, { deloadEvery, preservedBeforeWeek: preserve });
  if (!preview.changedWeeks.length) {
    showToast(preview.preservedWeeks.length
      ? 'No open weeks to change — completed weeks are preserved'
      : 'This progression is already applied');
    return;
  }
  const confirmed = await confirmBulkWeekWrite(preview, {
    title: 'Apply progression to the block?',
    confirmLabel: `Overwrite ${preview.changedWeeks.length} week${preview.changedWeeks.length === 1 ? '' : 's'}`,
  });
  if (!confirmed) return;
  const current = getProgram();
  if (!current) return;
  markUndoable('Progression applied to every week');
  applyProgressionShape(current, shapeChoice, {
    deloadEvery,
    preservedBeforeWeek: activePreservedBeforeWeek(current),
  });
  persistProgram();
  renderBuilderUI();
}

function closeBuilder() {
  closeExercisePicker();
  const container = document.getElementById('builderViewContainer');
  if (container) container.style.display = 'none';
  const library = document.getElementById('programLibraryScreen');
  if (library) library.style.display = 'block';
  document.dispatchEvent(new CustomEvent('app:library-updated'));
}

async function requestCloseBuilder() {
  // A close tapped while the local write is still settling must wait for its
  // outcome before deciding whether the unsaved-edit guard is needed.
  if (saveInFlight) {
    try { await saveInFlight; } catch { /* failure handled by persistProgram */ }
  }
  if (saveFailed) {
    const discard = await confirmModal({
      title: 'Latest changes are not saved',
      message: 'This edit exists only in this open editor — it is not stored anywhere else. Stay and retry save to keep it, or close without saving and lose only this latest edit. Earlier saved edits remain on this device. If another tab changed this plan, check it before retrying so the newer change is not overwritten.',
      confirmLabel: 'Close without saving',
      cancelLabel: 'Stay and retry',
      danger: true,
    });
    if (!discard) {
      retryProgramSave();
      return;
    }
    // Discarding the failed write puts the in-memory plan back to the last
    // snapshot that actually reached this device, so no later save can carry
    // an edit the athlete chose to abandon.
    const program = getProgram();
    if (program && savedProgramJson) {
      try {
        const snapshot = JSON.parse(savedProgramJson);
        for (const key of Object.keys(program)) if (!(key in snapshot)) delete program[key];
        safeAssignOwn(program, snapshot);
      } catch (err) { console.warn('Could not restore saved program snapshot:', err); }
    }
    saveFailed = false;
    updateSaveFailureUI();
  }
  if (goBack('plan-editor')) return;
  closeBuilder();
}

document.addEventListener('click', async (event) => {
  const target = /** @type {HTMLElement|null} */ (event.target instanceof Element ? event.target.closest('[data-action]') : null);
  if (!target) return;
  const action = target.dataset.action;
  const day = target.dataset.day;
  const index = Number.parseInt(target.dataset.i || '', 10);

  if (action === 'b-close-picker') closeExercisePicker();
  else if (action === 'b-exercise-info') openExerciseDetail(target.dataset.name || '');
  else if (action === 'b-pick-exercise' || action === 'b-pick-custom') chooseExercise(target.dataset.name || '');
  else if (action === 'b-picker-filter') {
    const filter = target.dataset.filter;
    if (filter && Object.prototype.hasOwnProperty.call(pickerUi, filter) && filter !== 'multi' && filter !== 'mine') {
      pickerUi[filter] = !pickerUi[filter];
      const search = /** @type {HTMLInputElement|null} */ (document.getElementById('builderExerciseSearch'));
      renderPickerResults(search?.value || '');
    }
  }
  else if (action === 'b-picker-equipment-mine') {
    pickerUi.mine = !pickerUi.mine;
    const owned = ownedEquipmentMap();
    const known = owned && Object.values(owned).some((value) => value === true);
    if (!known && pickerUi.mine) {
      showToast('Add your equipment in Settings first to filter by it.');
    }
    const search = /** @type {HTMLInputElement|null} */ (document.getElementById('builderExerciseSearch'));
    renderPickerResults(search?.value || '');
  }
  else if (action === 'b-picker-multi') {
    if (pickerTarget?.index == null) {
      pickerUi.multi = !pickerUi.multi;
      pickerSelected = new Set();
      const search = /** @type {HTMLInputElement|null} */ (document.getElementById('builderExerciseSearch'));
      renderPickerResults(search?.value || '');
    }
  }
  else if (action === 'b-pick-selected') addSelectedExercises();
  else if (action === 'b-picker-favourite') {
    const name = target.dataset.name || '';
    if (name) {
      setFavourite(appState, name);
      saveStateToLocalStorage(true);
      const search = /** @type {HTMLInputElement|null} */ (document.getElementById('builderExerciseSearch'));
      renderPickerResults(search?.value || '');
    }
  }
  // The target sheet lives at body level (managed modal), like the picker, so
  // its actions must be routed before the builder-container guard.
  else if (action === 'b-close-target') closeLiftTargetSheet();
  else if (action === 'b-target-save') saveLiftTarget();
  else if (action === 'b-target-clear') clearLiftTargetFromSheet();
  else if (action === 'b-open-set-plan') openSetPlanFromTargetSheet();
  else if (action === 'b-open-target-policy') openTargetPolicySheet();
  else if (action === 'b-manage-tm') openTargetTmManager();
  else if (action === 'b-open-program-policy') openProgramPolicyEditor({ focusDeload: false });
  else if (action === 'b-open-program-deload') openProgramPolicyEditor({ focusDeload: true });
  // The row menu is appended to <body>, so it is outside the builder container.
  // While the editor is open it is the editor's menu and its actions must route.
  else if (!target.closest('#builderViewContainer')
    && !(target.closest('.action-menu') && document.getElementById('builderViewContainer')?.style.display !== 'none')) return;
  else if (action === 'close-builder') {
    void requestCloseBuilder();
  }
  else if (action === 'b-section') {
    const raw = target.dataset.section || 'schedule';
    // Real tabs replaced the old scroll-anchor folds. Accept the previous
    // section ids as aliases so older links still land in the right place.
    const section = raw === 'preview' ? 'analysis' : raw === 'week' ? 'schedule' : raw;
    activeSection = 'plan';
    builderTab = ['schedule', 'progression', 'analysis'].includes(section) ? section : 'schedule';
    renderBuilderUI();
    try { window.scrollTo({ top: 0, behavior: 'instant' }); } catch { /* best effort */ }
  }
  else if (action === 'b-close-day') { activeSection = 'plan'; renderBuilderUI(); }
  else if (action === 'b-select-day' && day) { selectedDay = day; activeSection = 'day'; renderBuilderUI(); }
  else if (action === 'b-open-picker' && day) openExercisePicker(day, Number.isNaN(index) ? null : index);
  else if (action === 'b-lift-target' && day && Number.isInteger(index)) openLiftTargetSheet(day, index);
  else if (action === 'b-row-menu' && day && Number.isInteger(index)) {
    const program = getProgram();
    const name = program?.days?.[day]?.lifts?.[index];
    if (name) {
      openActionMenu(target, exerciseRowMenuItems({
        day, index, count: program.days[day].lifts.length, name, extended: true,
      }), { label: 'Exercise actions' });
    }
  }
  else if (action === 'b-move-up' && day) moveLift(day, index, -1);
  else if (action === 'b-move-down' && day) moveLift(day, index, 1);
  else if (action === 'b-remove-lift' && day) removeLift(day, index);
  else if ((action === 'b-edit-set-plan' || action === 'b-edit-exercise-policy') && day && Number.isInteger(index)) {
    const program = getProgram();
    const name = program?.days?.[day]?.lifts?.[index];
    if (program && name) {
      selectedDay = day;
      targetEdit = { day, index, name };
      targetPlanDraft = hasCanonicalPlan(program) ? JSON.parse(JSON.stringify(program.prescriptionPlan)) : null;
      targetPlanDirty = false;
      if (action === 'b-edit-set-plan') openSetPlanFromTargetSheet();
      else openTargetPolicySheet();
    }
  }
  else if (action === 'b-exercise-settings' && day && Number.isInteger(index)) {
    // Preferences are keyed by the canonical exercise name, exactly like the
    // cockpit. The sheet re-renders the builder when it closes so a newly set
    // note/link appears on the row immediately.
    const program = getProgram();
    const name = program?.days?.[day]?.lifts?.[index];
    if (name) openExerciseOptions(name, { onClose: () => renderBuilderUI() });
  }
  else if (action === 'b-mark-rest' && day) makeRestDay(day);
  else if (action === 'b-mark-training' && day) {
    const program = getProgram();
    if (program) {
      const target = editableDay(program, day);
      target.title = 'Training';
      persistProgram(); renderBuilderUI(); openExercisePicker(day);
    }
  }
  else if (action === 'b-copy-day' && day) copyDay(day);
  else if (action === 'b-day-menu' && day) openDayMenu(target, day);
  else if (action === 'b-move-day-to' && day) applyDayMove(day, target.dataset.target || '');
  else if (action === 'b-duplicate-day-to' && day) duplicateDayTo(day, target.dataset.target || '');
  else if (action === 'b-use-routine' && day) openUseRoutineMenu(target, day);
  else if (action === 'b-apply-routine' && day) applyRoutineToDay(day, target.dataset.routineId || target.dataset.routineid || '');
  else if (action === 'b-retry-save') { retryProgramSave(); }
  else if (action === 'b-week-layout-reset') {
    const program = getProgram();
    if (program && scopeWeek) {
      markUndoable(`Reset Week ${scopeWeek} layout to template`);
      for (const key of EDITOR_DAYS) clearWeekDayOverride(program, scopeWeek, key);
      clearWeekLayoutOverride(program, scopeWeek);
      persistProgram();
      renderBuilderUI();
    }
  }
  else if (action === 'b-day-reset-override' && day) {
    const program = getProgram();
    if (program && scopeWeek) {
      markUndoable(`Reset ${EDITOR_DAY_LABELS[day]} in Week ${scopeWeek} to template`);
      clearWeekDayOverride(program, scopeWeek, day);
      for (const name of Object.keys(program.weekOverrides?.[scopeWeek]?.prescriptions?.[day] || {})) clearLiftTarget(program, day, name, { week: scopeWeek });
      persistProgram();
      renderBuilderUI();
    }
  }
  else if (action === 'b-week-layout-future') {
    const program = getProgram();
    const week = target.dataset.wk || scopeWeek;
    if (program && week) {
      const confirmed = await confirmModal({
        title: `Apply Week ${week}'s layout to later weeks?`,
        message: `Copies this week's day layout and session targets to Weeks ${Number(week) + 1}–${weekKeys(program).length}. Completed weeks are preserved; logged history is never changed. Undo restores the previous plan.`,
        confirmLabel: 'Apply to later weeks', cancelLabel: 'Cancel',
      });
      if (!confirmed) return;
      markUndoable(`Applied Week ${week} layout to later weeks`);
      const preserve = activePreservedBeforeWeek(program);
      let changed = 0;
      for (const row of weekKeys(program)) {
        if (Number(row) <= Number(week) || Number(row) < preserve) continue;
        duplicateWeekSetup(program, week, row);
        copyWeekLayoutOverride(program, week, row);
        changed += 1;
      }
      persistProgram();
      renderBuilderUI();
      showToast(changed ? `Week ${week} layout applied to ${changed} week${changed === 1 ? '' : 's'}` : 'No open later weeks to change');
    }
  }
  else if (action === 'b-copy-week') copyPreviousWeek(target.dataset.wk || '');
  else if (action === 'b-duplicate-week') {
    const program = getProgram();
    const week = target.dataset.wk || '';
    if (program && week && Number(week) < weekKeys(program).length) {
      markUndoable(`Duplicated Week ${week} into Week ${Number(week) + 1}`);
      duplicateWeekSetup(program, week, Number(week) + 1);
      copyWeekLayoutOverride(program, week, Number(week) + 1);
      persistProgram();
      renderBuilderUI();
    }
  }
  else if (action === 'b-restore-revision') {
    const revisionId = target.dataset.revisionId || '';
    const program = getProgram();
    if (!program || !revisionId) return;
    confirmModal({
      title: 'Restore this plan revision?',
      message: 'The plan definition is replaced by this saved snapshot. Logged training and past planned days stay untouched. Your current definition is saved as a revision first.',
      confirmLabel: 'Restore revision',
      cancelLabel: 'Cancel',
    }).then((confirmed) => {
      if (!confirmed) return;
      const result = restoreProgramRevision(activeBuilderId, revisionId);
      if (!result.ok) { showToast(result.message || 'Could not restore revision', true); return; }
      savedProgramJson = JSON.stringify(getProgram());
      revisionCaptured = true;
      editorUndo = null;
      reconciliation = reconcileActiveProgramEdits(activeBuilderId);
      renderBuilderUI();
      showToast(result.message || 'Revision restored');
    });
  }
  else if (action === 'b-copy-week-forward') void copyWeekForward(target.dataset.wk || '');
  else if (action === 'b-week-deload') {
    const program = getProgram();
    const week = target.dataset.wk || '';
    if (program && week) {
      markUndoable(`Week ${week} marked as a deload`);
      markWeekDeload(program, week);
      persistProgram();
      renderBuilderUI();
    }
  }
  else if (action === 'b-prog-mode') {
    progressionMode = target.dataset.mode === 'advanced' ? 'advanced' : 'simple';
    renderBuilderUI();
  }
  else if (action === 'b-prog-style') {
    const program = getProgram();
    if (program) {
      program.progressionStyle = normalizeProgressionStyle(target.dataset.style);
      persistProgram({ reconcile: false });
      renderBuilderUI();
    }
  }
  else if (action === 'b-prog-style-reset') {
    const program = getProgram();
    if (program) {
      delete program.progressionStyle;
      persistProgram({ reconcile: false });
      renderBuilderUI();
    }
  }
  else if (action === 'b-prog-shape') {
    const picked = PROGRESSION_SHAPES.find((shape) => shape.id === target.dataset.shape);
    shapeChoice = /** @type {any} */ (picked?.id || 'steady');
    renderBuilderUI(); // preview only — nothing is written until Apply
  }
  else if (action === 'b-prog-apply') {
    void applyShapeToBlock();
  }
  else if (action === 'b-undo') undoLastEdit();
  else if (action === 'b-open-issue') {
    if (day) { selectedDay = day; activeSection = 'day'; renderBuilderUI(); }
    else if (target.dataset.field === 'name') document.getElementById('programEditorTitle')?.focus();
    else { activeSection = 'plan'; builderTab = 'schedule'; renderBuilderUI(); }
  }
});

document.addEventListener('input', (event) => {
  const target = event.target;
  if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return;
  if (target.id === 'builderExerciseSearch') { renderPickerResults(target.value); return; }
  if (!target.closest('#builderViewContainer')) return;
  const action = target.dataset.action;
  const program = getProgram();
  if (!program) return;
  if (action === 'b-program-name') {
    const raw = target.value;
    const next = normaliseProgramName(raw);
    if (next !== raw) {
      const caret = target.selectionStart ?? raw.length;
      target.value = next;
      const nextCaret = Math.max(0, Math.min(next.length, caret - (raw.length - next.length)));
      target.setSelectionRange(nextCaret, nextCaret);
    }
    if (target instanceof HTMLTextAreaElement) resizeProgramNameField(target);
    program.name = target.value;
    persistProgram({ reconcile: false });
  }
  else if (action === 'b-program-focus') {
    if (!program.dossier) program.dossier = {};
    program.dossier.focus = target.value;
    persistProgram({ reconcile: false });
  }
  else if (action === 'b-day-title') setDayField(target.dataset.day, 'title', target.value);
  else if (action === 'b-day-runs') setDayField(target.dataset.day, 'runs', target.value);
  else if (action === 'b-week-sets') { setWeekField(program, target.dataset.wk, 'sets', target.value); persistProgram(); }
  else if (action === 'b-week-reps') { setWeekField(program, target.dataset.wk, 'reps', target.value); persistProgram(); }
  else if (action === 'b-week-label') { setWeekField(program, target.dataset.wk, 'intensityLabel', target.value); persistProgram(); }
  else if (action === 'b-day-activity') updateDayActivityField(target.dataset.day || selectedDay, target.dataset.field || '', target.value);
});

function updateDayActivityField(dayKey, field, value) {
  const program = getProgram();
  if (!program || !field) return;
  const day = editableDay(program, dayKey);
  if (!day) return;
  const existing = normalizeDayActivity(day.activity) || {};
  if (field === 'modality') {
    if (!value) { delete day.activity; persistProgram(); return; }
    day.activity = normalizeDayActivity({ ...existing, modality: value });
  } else {
    if (!day.activity || typeof day.activity !== 'object') return;
    const next = JSON.parse(JSON.stringify(existing));
    const parts = field.split('.');
    if (parts.length === 2) {
      if (!next[parts[0]] || typeof next[parts[0]] !== 'object') next[parts[0]] = {};
      if (value === '' || value == null) delete next[parts[0]][parts[1]];
      else next[parts[0]][parts[1]] = value;
    } else if (value === '' || value == null) {
      delete next[field];
    } else {
      next[field] = value;
    }
    const normalized = normalizeDayActivity(next);
    if (normalized) day.activity = normalized;
    else delete day.activity;
  }
  persistProgram();
}

// Enter commits the single-line name and leaves the field; a newline never
// reaches saved plan data. Shift+Enter deliberately behaves the same way.
document.addEventListener('keydown', (event) => {
  const target = event.target;
  if (target instanceof HTMLTextAreaElement
    && target.dataset.action === 'b-program-name'
    && event.key === 'Enter') {
    event.preventDefault();
    target.blur();
  }
});

document.addEventListener('change', (event) => {
  const target = /** @type {HTMLInputElement|HTMLSelectElement|null} */ (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement ? event.target : null);
  if (target?.id === 'builderExerciseCategory' || target?.id === 'builderExerciseEquipment' || target?.id === 'builderExerciseMuscle') {
    const search = /** @type {HTMLInputElement|null} */ (document.getElementById('builderExerciseSearch'));
    renderPickerResults(search?.value || '');
    return;
  }
  if (!target?.closest('#builderViewContainer')) return;
  const program = getProgram();
  if (!program) return;
  if (target.dataset.action === 'b-day-activity') {
    updateDayActivityField(target.dataset.day || selectedDay, target.dataset.field || '', target.value);
    return;
  }
  if (target.dataset.action === 'b-day-progression') {
    const program = getProgram();
    const dayEl = program ? editableDay(program, target.dataset.day || selectedDay) : null;
    if (!dayEl) return;
    const style = String(target.value || '');
    if (PROGRESSION_STYLES.some((entry) => entry.id === style)) dayEl.progressionStyle = style;
    else delete dayEl.progressionStyle;
    persistProgram();
    renderBuilderUI();
    return;
  }
  if (target.dataset.action === 'b-week-scope') {
    const value = String(target.value || '');
    scopeWeek = value && /^[1-9]\d*$/.test(value) && weekKeys(program).includes(value) ? value : null;
    renderBuilderUI();
    return;
  }
  if (target.id === 'bTargetScope') {
    const root = document.getElementById('builderTargetSheet');
    const program = getProgram();
    if (root && program && targetEdit) {
      fillTargetSheetFields(root, sheetProgram(program), targetEdit.day, targetEdit.name, target.value || null);
    }
    return;
  }
  if (target.id === 'bTargetPercent' && targetEdit) {
    const root = document.getElementById('builderTargetSheet');
    const tmEl = root?.querySelector('#bTargetTmStatus');
    if (tmEl) {
      const percent = String(target.value || '').trim();
      const status = targetSheetTmStatus(sheetProgram(getProgram()), targetEdit.day, targetEdit.name);
      tmEl.textContent = percent === ''
        ? status.text
        : status.text.startsWith('Training max:')
          ? `${status.text} · ${percent}% = ${displayWeightString(Number(status.query ? activeTrainingMax(appState, status.query)?.valueKg || 0 : 0) * Number(percent) / 100, sheetUnit())} ${sheetUnitLabel()} before rounding`
          : status.text;
    }
    return;
  }
  if (target.dataset.action === 'b-program-weeks') {
    const minimum = appState.activeProgramId === program.id ? Math.max(1, Number(appState.currentWeek) || 1) : 1;
    program.totalWeeks = Math.max(minimum, Math.min(52, Math.round(Number(target.value) || 12)));
    ensureWeeklyMods(program);
    persistProgram();
    renderBuilderUI();
  } else if (target.dataset.action === 'b-preview-week') {
    previewWeek = target.value;
    renderBuilderUI();
  } else if (target.dataset.action === 'b-prog-deload') {
    // Preview only, like the shape buttons — the block is not written until Apply.
    deloadEvery = Math.max(0, Math.round(Number(target.value) || 0));
    renderBuilderUI();
  }
});


// ── Weekly planner drag-and-drop (accessible alternative: day ••• menu) ─────
let _dragSourceDay = null;
document.addEventListener('dragstart', (event) => {
  const tile = event.target instanceof Element ? event.target.closest('.program-editor__day-tile') : null;
  if (!tile || document.getElementById('builderViewContainer')?.style.display === 'none') return;
  _dragSourceDay = tile.getAttribute('data-day');
  tile.classList.add('is-dragging');
  try {
    event.dataTransfer?.setData('text/plain', _dragSourceDay || '');
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
  } catch { /* ignore */ }
});
document.addEventListener('dragover', (event) => {
  const tile = event.target instanceof Element ? event.target.closest('.program-editor__day-tile') : null;
  if (!tile || !_dragSourceDay || tile.getAttribute('data-day') === _dragSourceDay) return;
  event.preventDefault();
  tile.classList.add('is-drop-target');
});
document.addEventListener('dragleave', (event) => {
  const tile = event.target instanceof Element ? event.target.closest('.program-editor__day-tile') : null;
  if (tile) tile.classList.remove('is-drop-target');
});
document.addEventListener('drop', (event) => {
  const tile = event.target instanceof Element ? event.target.closest('.program-editor__day-tile') : null;
  const targetDay = tile?.getAttribute('data-day');
  if (!tile || !_dragSourceDay || !targetDay || targetDay === _dragSourceDay) return;
  event.preventDefault();
  const source = _dragSourceDay;
  _dragSourceDay = null;
  for (const node of document.querySelectorAll('.program-editor__day-tile')) node.classList.remove('is-dragging', 'is-drop-target');
  applyDayMove(source, targetDay);
});
document.addEventListener('dragend', () => {
  _dragSourceDay = null;
  for (const node of document.querySelectorAll('.program-editor__day-tile')) node.classList.remove('is-dragging', 'is-drop-target');
});
