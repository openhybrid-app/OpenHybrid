// @ts-check
// =============================================================================
// SET SHEET — the per-set metadata that used to live in an expanding row.
//
// The logger contract is one line per set and ONE primary action: the tick.
// Set type, value shape, load, weight meaning, rest, effort and the note are
// real controls, but they are adjustments, not the main loop — so they live
// behind the set number instead of pushing the next set down the screen. The
// previous version expanded eight equally-prominent pills inside the row, which
// both broke the one-line rhythm and made the rare action as loud as the common
// one.
//
// Everything here is a thin view over js/workout/set-mutations.js, which owns
// the data changes. Nothing in this module writes state directly, so the stored
// shape cannot diverge from what the logger shows.
// =============================================================================
import { hasSetCalculation } from './set-calculator.js';
import {
  defaultBasisForExercise, normalizeBasis, supportsLoadBasis,
} from './load-basis.js';
import {
  bandRole, loadModelForExercise, loadModelForSet, resolvedLoadMode,
} from './load-mode.js';
import { supportedLoadModesForModel } from '../exercises/load-model.js';
import { resolveExercise } from '../exercises/catalog.js';
import {
  editSetNote, editSetRest, editSetTempo, insertSetRow, duplicateSetRow, removeCustomSetRow, setLoadBasis,
  setSetAssistance, setSetBand, setSetLoadMode, setSetMode, setSetRest, setSetSideLogging, setSetType, toggleSetFailure,
} from './set-mutations.js';
import { canUseIndependentSides, hasSideEvidence, isIndependentSet } from './independent-sides.js';
import { getProgramById, showToast } from '../state.js';
import { effectiveSetMode } from './set-shape.js';
import { effortForSet, formatEffort, normalizeEffortMode } from './effort.js';
import { getExerciseRestOverride } from './exercise-config.js';
import { DEFAULT_REST_TIERS, resolveRestDuration } from './rest-duration.js';
import { activeWorkoutDay, activeWorkoutWeekKey } from './one-off-session.js';
import { closeManagedModal, openManagedModal } from '../ui/modal-stack.js';
import { getSelectedDay, getState, rerenderWorkout } from './context.js';
import { openPlateSheet } from './plate-sheet.js';
import { displayWeightString, normalizeWeightUnit } from '../metrics/weight-unit.js';
import { weightChoicesForSet } from './weight-choices.js';
import { weightUnitLabel } from './units.js';

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));

/** The set the sheet is currently editing, so a redraw can refresh in place. */
let _open = /** @type {{ liftName: string, setIndex: number } | null} */ (null);

function sheetRoot() {
  return document.getElementById('setSheet');
}

/** @param {string} liftName @param {number} setIndex */
function storedSet(liftName, setIndex) {
  const appState = getState();
  if (!appState) return null;
  const day = activeWorkoutDay(appState, getSelectedDay());
  const weekKey = activeWorkoutWeekKey(appState);
  return appState.weeks?.[weekKey]?.lifts?.[day]?.[liftName]?.[setIndex] || null;
}

/**
 * The prior performance for this set index, read from the row that already
 * shows it. The logger computed it once for the PREVIOUS column, so the sheet
 * repeats that number rather than re-deriving history a second way and risking
 * two different "last time" answers on one screen.
 * @param {string} liftName @param {number} setIndex
 */
function previousLabel(liftName, setIndex) {
  const card = document.querySelector(`.cockpit-exercise[data-liftname="${(window.CSS && CSS.escape) ? CSS.escape(liftName) : liftName}"]`);
  const button = card?.querySelectorAll('.cockpit-set-row')[setIndex]?.querySelector('.set-prev-col');
  const title = button?.getAttribute('title') || '';
  return title.startsWith('Last time:') ? title : '';
}

function markActive(container, attribute, value) {
  container?.querySelectorAll('button').forEach((button) => {
    const active = button.getAttribute(attribute) === value;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
}

/**
 * Fill the sheet for one set. Called on open and after every change, so the
 * segmented controls always describe the STORED set rather than the tap that
 * just happened.
 * @param {string} liftName
 * @param {number} setIndex
 */
function render(liftName, setIndex) {
  const set = storedSet(liftName, setIndex);
  const root = sheetRoot();
  if (!set || !root) return;

  const state = getState();
  const type = String(set.type || '');
  const mode = effectiveSetMode(set, liftName, state);
  const versioned = hasSetCalculation(set);
  const model = loadModelForSet(liftName, state, set);
  const supported = supportedLoadModesForModel(model);
  const assistRole = bandRole(liftName, state) === 'assist';
  const resolvedMode = versioned && set.calc?.loadMode
    ? set.calc.loadMode
    : resolvedLoadMode(set, liftName, state);
  const activeLoadControl = set.band ? 'banded' : resolvedMode;
  const basisCapable = !versioned && supportsLoadBasis(liftName);
  const basis = basisCapable
    ? normalizeBasis(set.basis || (set.c ? 'total' : defaultBasisForExercise(liftName)))
    : null;

  const title = document.getElementById('setSheetTitle');
  if (title) title.textContent = `Set ${setIndex + 1}`;
  const sub = document.getElementById('setSheetSub');
  if (sub) {
    const parts = [liftName];
    const prior = previousLabel(liftName, setIndex);
    if (prior) parts.push(prior);
    sub.textContent = parts.join(' · ');
  }

  markActive(document.getElementById('setSheetType'), 'data-type', type);
  markActive(document.getElementById('setSheetMode'), 'data-mode', mode);
  markActive(document.getElementById('setSheetBasis'), 'data-basis', basis || '');
  const rememberedRest = getExerciseRestOverride(state, liftName);
  markActive(document.getElementById('setSheetRest'), 'data-rest', (() => {
    const rest = rememberedRest;
    return rest == null ? '-1' : String(rest);
  })());
  const restScope = document.getElementById('setSheetRestScope');
  if (restScope) {
    const day = activeWorkoutDay(state, getSelectedDay());
    const legacyPlanRest = getProgramById(state.activeProgramId)?.prescriptions?.[day]?.[liftName]?.restSec;
    const planRest = legacyPlanRest ?? set.targetRestSec ?? null;
    const effectiveRest = resolveRestDuration({
      liftName,
      setType: type,
      planRestSec: planRest,
      setRestSec: set.restSec,
      restTiers: state.settings?.restTiers || DEFAULT_REST_TIERS,
      restOverrides: state.settings?.restOverrides || {},
    });
    const source = set.restSec != null
      ? 'this set’s own value'
      : type === 'W'
        ? 'warm-up tier'
        : type === 'F'
          ? 'AMRAP fixed rest'
          : Number(planRest) > 0
            ? 'plan prescription'
            : rememberedRest != null
              ? 'remembered exercise override'
              : 'movement tier and RPE';
    const mins = Math.floor(effectiveRest / 60);
    const secs = String(effectiveRest % 60).padStart(2, '0');
    restScope.textContent = `Remembered for this exercise. Effective: ${effectiveRest <= 0 ? 'off' : `${mins}:${secs}`} (${source}). A plan rest or a per-set value takes priority.`;
  }
  const effort = effortForSet(set);
  const effortMode = normalizeEffortMode(state?.settings?.effortTrackingMode);
  // Secondary Effort row: the primary edit surface is the table cell, but Set
  // options keeps one honest summary + Edit effort for keyboard/assistive use
  // and for stored ratings when the global column is Off. Clearing an existing
  // rating remains reachable through the same picker.
  const effortSummary = document.getElementById('setSheetEffortSummary');
  if (effortSummary) {
    effortSummary.textContent = effort.rated
      ? formatEffort(set, { scale: effortMode === 'rpe' ? 'rpe' : 'rir' })
      : 'Not rated';
  }
  const effortEdit = document.getElementById('setSheetEditEffort');
  if (effortEdit) {
    effortEdit.dataset.liftname = liftName;
    effortEdit.dataset.sidx = String(setIndex);
    effortEdit.toggleAttribute('hidden', effortMode === 'off' && !effort.rated);
  }

  // Only the loading modes this exercise metadata supports are offered; a
  // legacy/current unsupported mode stays visible so the athlete can see and
  // correct it. `banded` is the Band control and resolves to assisted or
  // resisted storage according to metadata (never by "bodyweight = assist").
  const visibleLoadModes = versioned ? [] : supported.slice();
  if (!versioned && activeLoadControl && !visibleLoadModes.includes(activeLoadControl)) {
    visibleLoadModes.push(activeLoadControl);
  }
  const loadSeg = document.getElementById('setSheetLoad');
  loadSeg?.querySelectorAll('button[data-mode]').forEach((button) => {
    const show = visibleLoadModes.includes(button.getAttribute('data-mode') || '');
    /** @type {HTMLButtonElement} */ (button).hidden = !show;
    /** @type {HTMLButtonElement} */ (button).disabled = !show;
  });
  markActive(loadSeg, 'data-mode', activeLoadControl);
  const loadWrap = document.getElementById('setSheetLoadWrap');
  if (loadWrap) {
    const showLoad = !versioned && visibleLoadModes.length > 1;
    loadWrap.toggleAttribute('hidden', !showLoad);
  }
  const assistWrap = document.getElementById('setSheetAssistWrap');
  if (assistWrap) {
    const showAssist = !versioned && resolvedMode === 'assisted';
    assistWrap.toggleAttribute('hidden', !showAssist);
    if (showAssist) {
      const unit = normalizeWeightUnit(state?.settings?.weightUnit === 'lbs' ? 'lbs' : 'kg');
      const input = /** @type {HTMLInputElement|null} */ (document.getElementById('setSheetAssistValue'));
      if (input) {
        input.value = set.assistKg != null && set.assistKg !== ''
          ? displayWeightString(set.assistKg, unit) : '';
        input.dataset.displayed = input.value;
        input.placeholder = set.band ? 'Band weight' : '0';
        input.setAttribute('aria-label', `Assistance in ${unit} for set ${setIndex + 1}`);
      }
      const unitEl = document.getElementById('setSheetAssistUnit');
      if (unitEl) unitEl.textContent = unit;
    }
  }
  const bandWrap = document.getElementById('setSheetBandWrap');
  if (bandWrap) {
    const showBand = !versioned && supported.includes('banded')
      && (resolvedMode === 'banded' || (resolvedMode === 'assisted' && assistRole));
    bandWrap.toggleAttribute('hidden', !showBand);
    const bandLabel = document.getElementById('setSheetBandLabel');
    if (bandLabel && !versioned && supported.includes('banded')) {
      bandLabel.textContent = assistRole ? 'Band assistance' : 'Band resistance';
    }
    if (showBand) {
      markActive(document.getElementById('setSheetBand'), 'data-band', set.band || '');
    }
  }
  const basisWrap = document.getElementById('setSheetBasisWrap');
  if (basisWrap) basisWrap.toggleAttribute('hidden', !basisCapable);
  const sidesWrap = document.getElementById('setSheetSidesWrap');
  const sidesCapable = canUseIndependentSides(model);
  if (sidesWrap) sidesWrap.toggleAttribute('hidden', !sidesCapable);
  if (sidesCapable) {
    const indep = isIndependentSet(set, model);
    markActive(document.getElementById('setSheetSides'), 'data-sides', indep ? 'independent' : 'paired');
    const pairedBtn = /** @type {HTMLButtonElement|null} */ (root.querySelector('#setSheetSides [data-sides="paired"]'));
    if (pairedBtn) {
      pairedBtn.disabled = indep && hasSideEvidence(set);
      pairedBtn.title = pairedBtn.disabled ? 'This set already has separate side entries.' : '';
    }
  }
  const tempoState = document.getElementById('setSheetTempoState');
  if (tempoState) tempoState.textContent = set.tempo ? String(set.tempo) : '';
  // Plate math belongs to a weighted barbell set; hiding it elsewhere keeps
  // bodyweight, assisted and band-only options free of irrelevant controls.
  const platesButton = root.querySelector('[data-action="set-sheet-plates"]');
  if (platesButton) {
    const barbell = resolveExercise(liftName)?.equipment?.includes('barbell') === true;
    const showPlates = barbell && resolvedMode === 'weighted';
    /** @type {HTMLButtonElement} */ (platesButton).hidden = !showPlates;
    /** @type {HTMLButtonElement} */ (platesButton).disabled = !showPlates;
  }

  // Equipment-aware weight choices for the row this sheet belongs to. The
  // sheet stays read-only until a choice goes through the row's own weight
  // input/change path, so conversion, validation and persistence stay in one
  // owner. Hidden for non-weighted rows and profiles without a matching kit.
  // Independent L/R rows get separate Left/Right suggestion groups so each
  // side can take its own achievable load.
  const weightChoicesWrap = document.getElementById('setSheetWeightChoices');
  const weightChoiceList = document.getElementById('setSheetWeightChoiceList');
  const weightChoiceHint = document.getElementById('setSheetWeightChoiceHint');
  if (weightChoicesWrap && weightChoiceList) {
    const card = document.querySelector(`.cockpit-exercise[data-liftname="${(window.CSS && CSS.escape) ? CSS.escape(liftName) : liftName}"]`);
    const row = card?.querySelectorAll('.cockpit-set-row')[setIndex] || null;
    const sideInputs = row
      ? Array.from(row.querySelectorAll('.input-side-weight-node'), (node) => /** @type {HTMLInputElement} */ (node))
      : [];
    const standardInput = /** @type {HTMLInputElement|null} */ (row?.querySelector('.input-weight-node'));
    const targets = [];
    if (!versioned && resolvedMode === 'weighted') {
      if (sideInputs.length) {
        for (const input of sideInputs) {
          targets.push({ input, side: input.getAttribute('data-side') || '' });
        }
      } else if (standardInput) {
        targets.push({ input: standardInput, side: '' });
      }
    }
    const groups = [];
    for (const target of targets) {
      const rawTarget = String(target.input?.value || '').trim() || String(target.input?.getAttribute('placeholder') || '').trim();
      const targetNum = Number.parseFloat(rawTarget.replace(',', '.'));
      const model = weightChoicesForSet({
        state,
        liftName,
        target: Number.isFinite(targetNum) ? targetNum : null,
        unit: weightUnitLabel(state),
      });
      if (model.choices.length) groups.push({ ...target, model });
    }
    const choiceCount = groups.reduce((sum, group) => sum + group.model.choices.length, 0);
    weightChoicesWrap.toggleAttribute('hidden', choiceCount === 0);
    const grouped = groups.some((group) => group.side);
    weightChoiceList.classList.toggle('has-groups', grouped);
    if (choiceCount) {
      const renderChoices = (group) => group.model.choices.map((choice) => `<button type="button" class="set-sheet-weight-chip"
        data-action="set-sheet-weight"${group.side ? ` data-side="${esc(group.side)}"` : ''} data-weight="${esc(choice.display)}"
        aria-label="Use ${esc(choice.label)}${group.side ? ` for ${group.side === 'left' ? 'left' : 'right'} side` : ''}">${esc(choice.label)}</button>`).join('');
      if (!grouped) {
        weightChoiceList.innerHTML = renderChoices(groups[0]);
      } else {
        weightChoiceList.innerHTML = groups.map((group) => {
          const sideLabel = group.side === 'left' ? 'Left side' : group.side === 'right' ? 'Right side' : 'Suggested';
          return `<div class="set-sheet-weight-group">
            <p class="set-sheet-weight-group__label">${esc(sideLabel)}</p>
            <div class="set-sheet-weight-choices">${renderChoices(group)}</div>
          </div>`;
        }).join('');
      }
      if (weightChoiceHint) {
        const sourceLabel = groups[0].model.sourceLabel;
        weightChoiceHint.textContent = grouped
          ? `${sourceLabel} · choosing fills that side's weight.`
          : `${sourceLabel} · choosing fills this set's weight.`;
      }
    } else {
      weightChoiceList.innerHTML = '';
      weightChoiceList.classList.remove('has-groups');
      if (weightChoiceHint) weightChoiceHint.textContent = '';
    }
  }

  const failure = root.querySelector('[data-failure-toggle]');
  if (failure) {
    failure.classList.toggle('is-active', !!set.failure);
    failure.setAttribute('aria-pressed', set.failure ? 'true' : 'false');
  }
  const noteState = document.getElementById('setSheetNoteState');
  if (noteState) noteState.textContent = set.note ? '✓' : '';
}

/**
 * Open the sheet for a set. Safe to call twice — it re-renders instead of
 * stacking a second copy.
 * @param {string} liftName
 * @param {number} setIndex
 */
export function openSetSheet(liftName, setIndex) {
  const root = sheetRoot();
  if (!root) return;
  _open = { liftName, setIndex };
  render(liftName, setIndex);
  // The managed-modal helper owns focus, scroll lock and history; the open
  // class is what actually moves the sheet into view, and the backdrop is a
  // companion that has to be told separately.
  root.classList.add('active');
  document.getElementById('setSheetBackdrop')?.classList.add('active');
  openManagedModal(root);
}

export function closeSetSheet({ flushAssist = true } = {}) {
  if (flushAssist && _open) {
    const wrap = document.getElementById('setSheetAssistWrap');
    const input = /** @type {HTMLInputElement|null} */ (document.getElementById('setSheetAssistValue'));
    if (wrap && !wrap.hasAttribute('hidden') && input && input.value !== (input.dataset.displayed || '')) {
      const before = storedSet(_open.liftName, _open.setIndex)?.assistKg ?? '';
      const saved = setSetAssistance(_open.liftName, _open.setIndex, input.value);
      const after = storedSet(_open.liftName, _open.setIndex)?.assistKg ?? '';
      if (saved && after !== before) rerenderWorkout();
    }
  }
  _open = null;
  // The open class is the sheet's own state, not the modal stack's: leaving it
  // on makes the stack's observer see a still-open dialog and re-open it on the
  // next mutation, which is why the sheet used to refuse to close.
  sheetRoot()?.classList.remove('active');
  document.getElementById('setSheetBackdrop')?.classList.remove('active');
  closeManagedModal(sheetRoot());
}

/** Refresh the open sheet from storage; a no-op when nothing is open. */
export function refreshSetSheet() {
  if (_open) render(_open.liftName, _open.setIndex);
}

/**
 * The sheet's own actions. The workout router forwards `set-sheet-*` here so
 * there is still exactly one document-level listener, while the sheet's
 * mechanics stay in this module.
 * @param {Element} target
 * @param {string} action
 * @param {string|null} liftName
 * @param {number} sIdx
 */
export async function handleSetSheetAction(target, action, liftName, sIdx) {
  const root = sheetRoot();
  if (!root || !_open) return;
  const name = liftName || _open.liftName;
  const index = Number.isFinite(sIdx) ? sIdx : _open.setIndex;

  if (action === 'close-set-sheet') { closeSetSheet(); return; }
  if (action === 'set-sheet-plates') {
    // The set sheet stays open underneath, so Escape on the calculator comes
    // back here; the callback closes it only after a real weight was applied.
    openPlateSheet(name, index, { onApplied: closeSetSheet });
    return;
  }
  if (action === 'set-sheet-weight') {
    const value = target.getAttribute('data-weight') || '';
    if (!value) return;
    const side = target.getAttribute('data-side') || '';
    const card = document.querySelector(`.cockpit-exercise[data-liftname="${(window.CSS && CSS.escape) ? CSS.escape(name) : name}"]`);
    const row = card?.querySelectorAll('.cockpit-set-row')[index] || null;
    const input = side
      ? /** @type {HTMLInputElement|null} */ (row?.querySelector(`.input-side-weight-node[data-side="${CSS.escape(side)}"]`))
      : /** @type {HTMLInputElement|null} */ (row?.querySelector('.input-weight-node'));
    if (!input) return;
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    closeSetSheet({ flushAssist: false });
    return;
  }
  if (action === 'set-sheet-type') {
    setSetType(name, index, /** @type {any} */ (target.getAttribute('data-type') || ''));
    refreshSetSheet();
    // A warm-up/drop/AMRAP row no longer accepts the exercise-wide suggestion
    // ghost; repaint the card so the old placeholder cannot linger behind the
    // sheet. The sheet itself keeps its own focus.
    rerenderWorkout();
    return;
  }
  if (action === 'set-sheet-mode') {
    setSetMode(name, index, /** @type {any} */ (target.getAttribute('data-mode') || 'reps'));
    refreshSetSheet();
    rerenderWorkout();
    return;
  }
  if (action === 'set-sheet-load') {
    const changed = await setSetLoadMode(name, index, target.getAttribute('data-mode') || 'weighted');
    refreshSetSheet();
    if (changed !== false) rerenderWorkout();
    return;
  }
  if (action === 'set-sheet-band') {
    const changed = setSetBand(name, index, target.getAttribute('data-band') || 'M');
    refreshSetSheet();
    if (changed !== false) rerenderWorkout();
    return;
  }
  if (action === 'set-sheet-basis') {
    setLoadBasis(name, index, /** @type {any} */ (target.getAttribute('data-basis') || 'total'));
    refreshSetSheet();
    rerenderWorkout();
    return;
  }
  if (action === 'set-sheet-sides') {
    const mode = target.getAttribute('data-sides') || 'paired';
    const changed = await setSetSideLogging(name, index, mode);
    if (!changed && mode === 'paired' && hasSideEvidence(storedSet(name, index))) {
      showToast('Clear the separate side entries before combining sides again.', true);
    }
    refreshSetSheet();
    return;
  }
  if (action === 'set-sheet-duplicate' || action === 'set-sheet-insert-above' || action === 'set-sheet-insert-below') {
    const where = action === 'set-sheet-insert-above' ? 'above' : 'below';
    const done = action === 'set-sheet-duplicate'
      ? await duplicateSetRow(name, index, 'below')
      : await insertSetRow(name, index, where);
    if (done) closeSetSheet({ flushAssist: false });
    return;
  }
  if (action === 'set-sheet-tempo') {
    await editSetTempo(name, index);
    refreshSetSheet();
    return;
  }
  if (action === 'set-sheet-rest') {
    const raw = target.getAttribute('data-rest');
    setSetRest(name, index, raw === '-1' ? null : Number(raw));
    refreshSetSheet();
    return;
  }
  if (action === 'set-sheet-custom-rest') {
    await editSetRest(name, index);
    refreshSetSheet();
    return;
  }
  if (action === 'toggle-set-failure') {
    await toggleSetFailure(name, index);
    refreshSetSheet();
    return;
  }
  if (action === 'set-sheet-note') {
    await editSetNote(name, index);
    refreshSetSheet();
    return;
  }
  if (action === 'set-sheet-remove') {
    const removed = await removeCustomSetRow(name, index);
    if (!removed) {
      // Persistence failed and the original row was restored; keep the sheet
      // open on the still-existing set so the athlete can retry safely.
      refreshSetSheet();
    } else {
      closeSetSheet({ flushAssist: false });
    }
  }
}

let _assistInputBound = false;
if (typeof document !== 'undefined' && !_assistInputBound) {
  _assistInputBound = true;
  document.addEventListener('change', (event) => {
    const input = /** @type {HTMLElement|null} */ (event.target);
    if (!input || input.id !== 'setSheetAssistValue' || !_open) return;
    const field = /** @type {HTMLInputElement} */ (input);
    if (field.value === (field.dataset.displayed || '')) return;
    if (setSetAssistance(_open.liftName, _open.setIndex, field.value)) {
      refreshSetSheet();
      rerenderWorkout();
    } else {
      refreshSetSheet();
    }
  });
}
