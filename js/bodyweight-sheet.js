// =============================================================================
// WEIGH-IN SHEET (js/bodyweight-sheet.js)
//
// A weigh-in is an observation the athlete actually made. A NEW date starts
// blank; an existing date opens its own value for editing. Last recorded and
// Goal are separate read-only context, and Use last value is an explicit action
// — neither context pre-fills the field. The sheet keeps recent readings and
// per-date typed drafts one tap away. This module owns that sheet; the Progress
// view owns the graph.
// =============================================================================
import { appState, saveStateToLocalStorage } from './state.js';
import { openManagedModal, closeManagedModal } from './ui/modal-stack.js';
import { confirmModal } from './ui/confirm-modal.js';
import { formatDayMonth, formatDayMonthShort, localDayKey, todayKey } from './dates.js';
import { showToast } from './toast.js';
import { MAX_BODYWEIGHT_KG, normalizeWeighIns, upsertWeighIn } from './metrics/bodyweight.js';
import {
  displayWeightString, fromCanonicalWeight, toCanonicalWeight,
} from './metrics/weight-unit.js';

// One shared canonical-kilogram ceiling: one mistyped 9999 would rescale every
// chart, mean and rate. The sheet converts it for the input bound.
const MAX_WEIGHT = MAX_BODYWEIGHT_KG;

let _render = () => {};
let _currentDate = null;
/** Unsaved typed values, keyed by local date, so a date change never discards them. */
const _drafts = new Map();
let _saving = false;
let _listenersBound = false;

/** @param {() => void} render */
export function initBodyweightSheet(render) {
  _render = typeof render === 'function' ? render : () => {};
  if (_listenersBound) return;
  _listenersBound = true;
  document.getElementById('bwSheetDate')?.addEventListener('change', _onDateChange);
}

function unit() {
  return appState.settings?.weightUnit === 'lbs' ? 'lbs' : 'kg';
}

function validDate(value) {
  const text = String(value || '');
  return /^\d{4}-\d{2}-\d{2}$/.test(text) && localDayKey(text) === text;
}

function entries() {
  return normalizeWeighIns(appState.bodyWeightLog).sort((a, b) => b.date.localeCompare(a.date));
}

function goalWeight() {
  const value = Number(appState.settings?.targetWeight);
  return Number.isFinite(value) && value > 0 ? value : null;
}

/** Paint the read-only last-record and goal context. */
function paintContext(latest) {
  const last = document.getElementById('bwSheetLast');
  const goal = document.getElementById('bwSheetGoal');
  const useLast = /** @type {HTMLButtonElement|null} */ (document.getElementById('bwSheetUseLast'));
  if (last) {
    last.textContent = latest
      ? `${displayWeightString(latest.weight, unit(), { decimals: 1 })} ${unit()} · ${formatDayMonthShort(latest.date)}`
      : 'No weigh-ins yet';
  }
  const target = goalWeight();
  if (goal) {
    goal.textContent = target == null
      ? 'Not set'
      : `${displayWeightString(target, unit(), { decimals: 1 })} ${unit()}`;
  }
  if (useLast) useLast.hidden = !latest;
}

function paintMode(existing) {
  const title = document.getElementById('bwSheetTitle');
  if (title) title.textContent = existing ? 'Edit weigh-in' : 'Log body weight';
  const save = document.querySelector('[data-action="save-bw-sheet"]');
  if (save) save.textContent = existing ? 'Save changes' : 'Log weight';
}

/**
 * Open the sheet on a date. An existing date opens its own value; a new date
 * starts blank. Last recorded and Goal are read-only context, never a prefill.
 * @param {string} [date]
 */
export function openBodyweightSheet(date) {
  const sheet = document.getElementById('bwSheet');
  const backdrop = document.getElementById('bwSheetBackdrop');
  if (!sheet) return;
  const explicitDate = String(date || '').trim();
  if (explicitDate && !validDate(explicitDate)) {
    showToast('Choose a valid weigh-in date', true);
    return;
  }
  if (explicitDate && explicitDate > todayKey()) {
    showToast('Choose today or an earlier date', true);
    return;
  }
  const chosen = explicitDate || todayKey();
  // The sheet is a draft workspace: reopening it or using a recent Edit while
  // active must use the same draft-safe transition as the date picker, never
  // clear unsaved per-date values.
  if (sheet.classList.contains('active') && _currentDate) {
    _switchToDate(chosen);
    return;
  }
  _drafts.clear();
  _currentDate = chosen;
  const entriesNewest = entries();
  const existing = entriesNewest.find((entry) => entry.date === chosen);
  const latest = entriesNewest[0] || null;

  const dateInput = /** @type {HTMLInputElement|null} */ (document.getElementById('bwSheetDate'));
  if (dateInput) { dateInput.value = chosen; dateInput.max = todayKey(); }
  const weightInput = /** @type {HTMLInputElement|null} */ (document.getElementById('bwSheetWeight'));
  if (weightInput) {
    weightInput.value = existing
      ? displayWeightString(existing.weight, unit(), { decimals: 1 })
      : '';
    weightInput.placeholder = unit() === 'lbs' ? '180' : '80';
  }
  const unitLabel = document.getElementById('bwSheetUnit');
  if (unitLabel) unitLabel.textContent = unit();
  paintContext(latest);
  paintMode(existing);

  renderRecent(entriesNewest.filter((entry) => entry.date !== chosen).slice(0, 4));
  sheet.classList.add('active');
  backdrop?.classList.add('active');
  // Focus the close button, NOT the weight input. Autofocusing a number field
  // raised the mobile keyboard the moment the sheet opened, covering the
  // steppers and the recent list — the athlete chooses a value explicitly.
  openManagedModal(sheet, { initialFocus: '.sheet-close-btn' });
}

/**
 * One draft-safe transition for the date picker, recent Edit and an already
 * active sheet. The current typed value is retained under its own date before
 * the target date's draft/record/blank value is loaded.
 */
function _switchToDate(next) {
  const dateInput = /** @type {HTMLInputElement|null} */ (document.getElementById('bwSheetDate'));
  const weightInput = /** @type {HTMLInputElement|null} */ (document.getElementById('bwSheetWeight'));
  if (!validDate(next) || next > todayKey()) {
    showToast('Choose today or an earlier date', true);
    return false;
  }
  if (next === _currentDate) return true;

  if (_currentDate) _drafts.set(_currentDate, weightInput?.value ?? '');
  _currentDate = next;
  const entriesNewest = entries();
  const existing = entriesNewest.find((entry) => entry.date === next);
  const latest = entriesNewest[0] || null;
  const draft = _drafts.get(next);
  if (dateInput) dateInput.value = next;
  if (weightInput) {
    weightInput.value = draft != null
      ? draft
      : existing ? displayWeightString(existing.weight, unit(), { decimals: 1 }) : '';
  }
  paintContext(latest);
  paintMode(existing);
  renderRecent(entriesNewest.filter((entry) => entry.date !== next).slice(0, 4));
  return true;
}

function _onDateChange() {
  const dateInput = /** @type {HTMLInputElement|null} */ (document.getElementById('bwSheetDate'));
  const next = String(dateInput?.value || '');
  if (!_switchToDate(next) && dateInput) {
    dateInput.value = _currentDate || todayKey();
  }
}

/** Explicit athlete action: copy the last recorded value into the editable field. */
export function useLastBodyweight() {
  const latest = entries()[0] || null;
  if (!latest) return false;
  const input = /** @type {HTMLInputElement|null} */ (document.getElementById('bwSheetWeight'));
  if (!input) return false;
  input.value = displayWeightString(latest.weight, unit(), { decimals: 1 });
  input.focus();
  return true;
}

/** @param {Array<{date:string, weight:number}>} recent */
function renderRecent(recent) {
  const host = document.getElementById('bwSheetRecent');
  if (!host) return;
  host.textContent = '';
  if (!recent.length) return;

  const title = document.createElement('div');
  title.className = 'bw-sheet-recent-title';
  title.textContent = 'Recent weigh-ins';
  host.append(title);

  for (const entry of recent) {
    const row = document.createElement('div');
    row.className = 'bw-sheet-recent-row';

    const when = document.createElement('span');
    when.textContent = formatDayMonth(entry.date);

    const right = document.createElement('span');
    const value = document.createElement('strong');
    value.textContent = `${displayWeightString(entry.weight, unit(), { decimals: 1 })} ${unit()}`;

    const edit = document.createElement('button');
    edit.type = 'button';
    edit.dataset.action = 'edit-bw-row';
    edit.dataset.date = entry.date;
    edit.textContent = 'Edit';

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.dataset.action = 'delete-bw-row';
    remove.dataset.date = entry.date;
    remove.setAttribute('aria-label', `Delete weigh-in ${entry.date}`);
    remove.textContent = 'Delete';

    right.append(value, edit, remove);
    row.append(when, right);
    host.append(row);
  }
}

export function closeBodyweightSheet() {
  _drafts.clear();
  _currentDate = null;
  const sheet = document.getElementById('bwSheet');
  document.getElementById('bwSheetBackdrop')?.classList.remove('active');
  sheet?.classList.remove('active');
  if (sheet) closeManagedModal(sheet);
}

/**
 * @param {number|string} delta
 */
export function stepBodyweight(delta) {
  const input = /** @type {HTMLInputElement|null} */ (document.getElementById('bwSheetWeight'));
  if (!input) return;
  // A blank field is "not answered yet": a stepper must not invent a starting
  // weight. The athlete types the number instead.
  if (!String(input.value ?? '').trim()) return;
  const current = parseFloat(input.value) || 0;
  const maxDisplay = Math.round(fromCanonicalWeight(MAX_WEIGHT, unit()) || MAX_WEIGHT);
  const next = Math.min(maxDisplay, Math.max(1, Math.round((current + Number(delta) || 0) * 10) / 10));
  input.value = next.toFixed(1);
}

export async function saveBodyweightSheet() {
  if (_saving) return;
  const dateInput = /** @type {HTMLInputElement|null} */ (document.getElementById('bwSheetDate'));
  const weightInput = /** @type {HTMLInputElement|null} */ (document.getElementById('bwSheetWeight'));
  const date = String(dateInput?.value || '');
  if (!validDate(date)) {
    showToast('Choose a valid date', true);
    return;
  }
  if (date > todayKey()) {
    showToast('Choose today or an earlier date', true);
    return;
  }
  const entered = parseFloat(weightInput?.value || '');
  // Same bound the Measures entry uses, expressed in the unit being typed: one
  // mistyped 9999 permanently rescales every chart, mean and rate.
  const maxDisplay = Math.round(fromCanonicalWeight(MAX_WEIGHT, unit()) || MAX_WEIGHT);
  if (!Number.isFinite(entered) || entered <= 0 || entered > maxDisplay) {
    showToast(`Enter a weight between 1 and ${maxDisplay}`, true);
    return;
  }
  // The input is the athlete's unit; storage is canonical kilograms.
  const weight = toCanonicalWeight(entered, unit());
  if (!Number.isFinite(weight) || weight <= 0) {
    showToast('Enter a valid weight', true);
    return;
  }
  const existing = entries().some((entry) => entry.date === date);
  const prior = Array.isArray(appState.bodyWeightLog)
    ? appState.bodyWeightLog.map((row) => ({ ...row }))
    : null;
  if (!Array.isArray(appState.bodyWeightLog)) appState.bodyWeightLog = [];
  appState.bodyWeightLog = upsertWeighIn(appState.bodyWeightLog, date, weight);

  _saving = true;
  let saved = false;
  try { saved = await saveStateToLocalStorage(true); }
  catch (error) { console.warn('Weigh-in save failed:', error); }
  finally { _saving = false; }
  if (saved === false) {
    if (prior) appState.bodyWeightLog = prior;
    else delete appState.bodyWeightLog;
    // Keep the sheet and typed draft open; the next attempt can succeed.
    showToast('Weigh-in not saved on this device yet. Try again.', true);
    return;
  }
  // W2c: confirm only after persistence succeeds, naming the recorded value
  // and unit the athlete entered. A failed save never reaches this line.
  showToast(`${existing ? 'Weight updated' : 'Weight logged'} · ${displayWeightString(weight, unit(), { decimals: 1 })} ${unit()} · ${formatDayMonthShort(date)}`);
  closeBodyweightSheet();
  _render();
}

/** @param {string} date */
export async function deleteBodyweightEntry(date) {
  const entry = entries().find((row) => row.date === date);
  if (!entry) return;
  const confirmed = await confirmModal({
    title: 'Delete weigh-in?',
    message: `${date} · ${displayWeightString(entry.weight, unit(), { decimals: 1 })} ${unit()}`,
    confirmLabel: 'Delete',
    danger: true,
  });
  if (!confirmed) return;
  const prior = Array.isArray(appState.bodyWeightLog)
    ? appState.bodyWeightLog.map((row) => ({ ...row }))
    : null;
  appState.bodyWeightLog = (appState.bodyWeightLog || []).filter((row) => row?.date !== date);
  let saved = false;
  try { saved = await saveStateToLocalStorage(true); }
  catch (error) { console.warn('Weigh-in delete failed:', error); }
  if (saved === false) {
    if (prior) appState.bodyWeightLog = prior;
    showToast('Weigh-in was not deleted on this device. Try again.', true);
    return;
  }
  closeBodyweightSheet();
  _render();
}
