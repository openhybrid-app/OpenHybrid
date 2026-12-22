// @ts-check
// =============================================================================
// EFFORT PICKER — the compact managed bottom sheet opened by an inline effort
// cell or the secondary Edit effort row in Set options.
//
// It renders from the ONE EFFORT_OPTIONS source in js/workout/effort.js,
// shares the canonical setSetEffort() mutation with every other effort surface,
// and never writes a rating when dismissed. Failure is a separate set flag and
// never invents a numeric RIR. Choosing/clearing a value closes the sheet and
// returns focus to the cell that opened it without focusing a text input.
// =============================================================================
import { escapeHtml } from '../util.js';
import { setSummary } from '../set-utils.js';
import { activeWorkoutDay, activeWorkoutWeekKey } from './one-off-session.js';
import { workoutSessionKey } from './session-identity.js';
import { getSelectedDay, getState } from './context.js';
import { EFFORT_OPTIONS, effortForSet, normalizeEffortMode, normalizeEffortRir } from './effort.js';
import { setSetEffort, toggleSetFailure } from './set-mutations.js';
import { syncEffortCellInDom } from './effort-cell.js';
import { closeManagedModal, openManagedModal } from '../ui/modal-stack.js';

/** @type {{ liftName: string, setIndex: number, side: 'left'|'right'|null, returnFocus: any, onSaved: any, row: any, setCount: number, sessionKey: string, saving: boolean } | null} */
let _open = null;

function pickerRoot() {
  return document.getElementById('effortPicker');
}

function setsFor(liftName) {
  const appState = getState();
  if (!appState) return null;
  const day = activeWorkoutDay(appState, getSelectedDay());
  const weekKey = activeWorkoutWeekKey(appState);
  const sets = appState.weeks?.[weekKey]?.lifts?.[day]?.[liftName];
  return Array.isArray(sets) ? { sets, appState, day, weekKey } : null;
}

/** @param {string} liftName @param {number} setIndex */
function storedSet(liftName, setIndex) {
  const found = setsFor(liftName);
  return found?.sets?.[setIndex] || null;
}

/**
 * Revalidate the exact row captured when the picker opened. A removed,
 * replaced, re-indexed or cross-session row must never receive the rating
 * meant for this set.
 * @param {NonNullable<typeof _open>} open
 */
function resolveOpenTarget(open) {
  const found = setsFor(open.liftName);
  if (!found) return { ok: false, reason: 'missing' };
  const { sets, appState, day, weekKey } = found;
  const row = sets[open.setIndex];
  if (!row) return { ok: false, reason: 'missing' };
  const sessionKey = workoutSessionKey(appState, weekKey, day) || '';
  if (sessionKey !== open.sessionKey) return { ok: false, reason: 'session' };
  if (sets.length !== open.setCount || row !== open.row) return { ok: false, reason: 'changed' };
  return { ok: true, set: row };
}

function failureMessage(reason) {
  if (reason === 'storage') return 'Couldn’t save effort on this device. Try again.';
  if (reason === 'session') return 'This workout changed. Close and reopen the set.';
  if (reason === 'changed') return 'That set changed. Close and reopen it to rate.';
  if (reason === 'missing') return 'That set is no longer available.';
  if (reason === 'busy') return 'Saving effort…';
  return 'Choose an effort value from the scale to save.';
}

function cardFor(liftName) {
  const escaped = (typeof CSS !== 'undefined' && CSS.escape) ? CSS.escape(liftName) : liftName;
  return document.querySelector(`.cockpit-exercise[data-liftname="${escaped}"]`);
}

function rowFor(liftName, setIndex) {
  return cardFor(liftName)?.querySelector?.(`.cockpit-set-row[data-set-index="${Number(setIndex)}"]`) || null;
}

function contextLine(liftName, setIndex, set) {
  const parts = [liftName];
  const prior = rowFor(liftName, setIndex)?.querySelector('.set-prev-col')?.getAttribute('title') || '';
  if (prior.startsWith('Last time:')) parts.push(prior);
  else {
    const summary = setSummary(set);
    if (summary) parts.push(summary);
  }
  return parts.join(' · ');
}

function scaleMarkup(mode) {
  const scale = mode === 'rpe' ? 'rpe' : 'rir';
  return EFFORT_OPTIONS.map((option) => {
    const label = scale === 'rpe' ? option.rpeLabel : option.label;
    const aria = scale === 'rpe' ? option.rpeAriaLabel : option.ariaLabel;
    return `<button type="button" class="effort-picker-option${option.tone === 'danger' ? ' is-danger' : option.tone === 'warning' ? ' is-warning' : ''}" data-action="pick-effort" data-rir="${option.rir}" aria-label="${escapeHtml(aria)}" aria-pressed="false">${escapeHtml(label)}</button>`;
  }).join('');
}

function render() {
  if (!_open) return;
  const root = pickerRoot();
  const fullSet = storedSet(_open.liftName, _open.setIndex);
  if (!root || !fullSet) return;
  const set = _open.side && fullSet.sides?.[_open.side] ? fullSet.sides[_open.side] : fullSet;
  const state = getState();
  const scaleMode = normalizeEffortMode(state?.settings?.effortTrackingMode) === 'rpe' ? 'rpe' : 'rir';
  const title = document.getElementById('effortPickerTitle');
  const sub = document.getElementById('effortPickerSub');
  const scale = document.getElementById('effortPickerScale');
  const error = document.getElementById('effortPickerError');
  const number = _open.setIndex + 1;
  const sideLabel = _open.side === 'left' ? 'Left' : _open.side === 'right' ? 'Right' : '';
  if (title) title.textContent = `${sideLabel ? `${sideLabel} · ` : ''}${scaleMode === 'rpe' ? `Effort for set ${number}` : `Reps left in set ${number}`}`;
  if (sub) sub.textContent = `${sideLabel ? `${sideLabel} side · ` : ''}${contextLine(_open.liftName, _open.setIndex, set)}`;
  if (error) { error.textContent = ''; error.hidden = true; }
  if (scale) {
    scale.setAttribute('aria-label', scaleMode === 'rpe' ? 'Effort scale, RPE 10 to 6' : 'Reps in reserve');
    scale.innerHTML = scaleMarkup(scaleMode);
    const effort = effortForSet(set);
    const selected = effort.rated ? normalizeEffortRir(effort.rir) : null;
    scale.querySelectorAll('[data-rir]').forEach((button) => {
      const value = Number(button.getAttribute('data-rir'));
      const active = selected != null && Number.isFinite(value) && value === selected;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }
  const failure = document.getElementById('effortPickerFailure');
  if (failure) {
    failure.classList.toggle('is-active', !!set.failure);
    failure.setAttribute('aria-pressed', set.failure ? 'true' : 'false');
  }
  const clear = /** @type {HTMLButtonElement|null} */ (document.getElementById('effortPickerClear'));
  if (clear) {
    clear.disabled = !effortForSet(set).rated || !!_open.saving;
    clear.setAttribute('aria-label', 'Clear rating and leave unrated');
  }
  if (root) root.setAttribute('aria-busy', _open.saving ? 'true' : 'false');
  if (scale) {
    scale.querySelectorAll('button').forEach((button) => {
      /** @type {HTMLButtonElement} */ (button).disabled = !!_open.saving;
    });
  }
  if (failure) /** @type {HTMLButtonElement} */ (failure).disabled = !!_open.saving;
}

function focusRestoreTarget(open) {
  const target = open?.returnFocus;
  const visible = target && target.isConnected !== false
    && (typeof target.getClientRects !== 'function' || target.getClientRects().length > 0);
  if (visible) {
    try { target.focus({ preventScroll: true }); } catch (_) { /* best effort */ }
    return;
  }
  // If the opener disappeared (for example Set options hid Edit effort after a
  // clear while Off), keep focus inside the parent sheet rather than dropping it.
  const sheet = document.getElementById('setSheet');
  if (sheet?.classList.contains('active')) {
    const fallback = /** @type {HTMLElement|null} */ (sheet.querySelector('.sheet-close-btn'));
    try { fallback?.focus({ preventScroll: true }); } catch (_) { /* best effort */ }
  }
}

/**
 * Open the picker for one current-workout set.
 * @param {string} liftName
 * @param {number} setIndex
 * @param {{ returnFocus?: any, onSaved?: ((detail: any) => void)|null, side?: 'left'|'right' }} [options]
 */
export function openEffortPicker(liftName, setIndex, options = {}) {
  const root = pickerRoot();
  if (!root || !liftName || !Number.isInteger(Number(setIndex)) || Number(setIndex) < 0) return false;
  const index = Number(setIndex);
  const found = setsFor(liftName);
  const row = found?.sets?.[index];
  if (!found || !row) return false;
  if (_open?.saving) return false;
  if (_open) closeEffortPicker({ restoreFocus: false });
  const side = options.side === 'left' || options.side === 'right' ? options.side : null;
  if (side && (!row.sides || typeof row.sides[side] !== 'object')) return false;
  _open = {
    liftName,
    setIndex: index,
    side,
    returnFocus: options.returnFocus || null,
    onSaved: typeof options.onSaved === 'function' ? options.onSaved : null,
    row,
    setCount: found.sets.length,
    sessionKey: workoutSessionKey(found.appState, found.weekKey, found.day) || '',
    saving: false,
  };
  render();
  root.classList.add('active');
  document.getElementById('effortPickerBackdrop')?.classList.add('active');
  openManagedModal(root, {
    initialFocus: '#effortPickerScale .effort-picker-option.is-active, #effortPickerScale .effort-picker-option',
    onRequestClose: () => closeEffortPicker(),
  });
  return true;
}

/** Close the picker without changing any rating. */
export function closeEffortPicker({ restoreFocus = true } = {}) {
  if (!_open) return false;
  // A pending confirmed save is brief; dismissing during it would hide the
  // error result and could let the rating land after an apparent cancel.
  if (_open.saving) return false;
  const open = _open;
  _open = null;
  const root = pickerRoot();
  root?.classList.remove('active');
  document.getElementById('effortPickerBackdrop')?.classList.remove('active');
  closeManagedModal(root);
  if (restoreFocus) focusRestoreTarget(open);
  return true;
}

export function refreshEffortPicker() {
  if (_open) render();
}

// A failed write rolls the canonical rows back and the central listener
// re-renders the cockpit with restored row objects. Rebind the open picker to
// the restored row at the same stable identity so Retry works without closing
// an explicit draft, while a real row/session change still blocks the rating.
document.addEventListener('app:state-rolled-back', () => {
  if (!_open) return;
  const found = setsFor(_open.liftName);
  if (!found) return;
  const row = found.sets?.[_open.setIndex];
  const sessionKey = workoutSessionKey(found.appState, found.weekKey, found.day) || '';
  if (row && found.sets.length === _open.setCount && sessionKey === _open.sessionKey) {
    const errorEl = document.getElementById('effortPickerError');
    const previousError = errorEl?.textContent || '';
    const previousHidden = errorEl?.hidden;
    _open.row = row;
    render();
    if (errorEl && previousError) {
      errorEl.textContent = previousError;
      errorEl.hidden = previousHidden === true;
    }
  }
});

export function isEffortPickerOpen() {
  return !!_open;
}

function setPickerError(message) {
  const error = document.getElementById('effortPickerError');
  if (!error) return;
  error.textContent = message || '';
  error.hidden = !message;
}

/**
 * Choose one scale value. Persists through the transactional canonical writer,
 * closes only after a confirmed save, and returns focus to the opener. A
 * failed write keeps the picker open with an inline error and saves nothing;
 * the auto-completion callback therefore never runs.
 * @param {number|string|null|undefined} rawRir
 */
export async function pickEffortValue(rawRir) {
  if (!_open) return { ok: false, reason: 'missing' };
  const open = _open;
  if (open.saving) return { ok: false, reason: 'busy' };
  const target = resolveOpenTarget(open);
  if (!target.ok) {
    setPickerError(failureMessage(target.reason));
    return target;
  }
  open.saving = true;
  setPickerError('');
  render();
  let result;
  try {
    result = await setSetEffort(open.liftName, open.setIndex, rawRir, open.side ? { side: open.side } : {});
  } finally {
    open.saving = false;
  }
  if (_open !== open) return result;
  if (!result.ok) {
    render();
    setPickerError(failureMessage(result.reason));
    return result;
  }
  // Persistence awaited: revalidate the captured workout/session and exact
  // row before syncing or firing the saved callback (which owns automatic set
  // completion). A session switch, row replacement or reorder during the
  // pending write must never complete or display against another set.
  const current = resolveOpenTarget(open);
  if (!current.ok) {
    closeEffortPicker();
    return { ...result, stale: current.reason };
  }
  render();
  const state = getState();
  const mode = normalizeEffortMode(state?.settings?.effortTrackingMode);
  if (!open.side) syncEffortCellInDom(open.liftName, open.setIndex, current.set, mode);
  closeEffortPicker({ restoreFocus: false });
  try {
    open.onSaved?.({
      liftName: open.liftName, setIndex: open.setIndex, cleared: false,
      changed: result.changed === true, rir: result.rir, rpe: result.rpe,
      row: open.row, sessionKey: open.sessionKey, ...(open.side ? { side: open.side } : {}),
    });
  } catch (error) { console.warn('Effort saved callback failed:', error); }
  focusRestoreTarget(open);
  return result;
}

/** Clear the rating (leave unrated) distinct from RIR 0. */
export async function clearEffortRating() {
  if (!_open) return { ok: false, reason: 'missing' };
  const open = _open;
  if (open.saving) return { ok: false, reason: 'busy' };
  const target = resolveOpenTarget(open);
  if (!target.ok) {
    setPickerError(failureMessage(target.reason));
    return target;
  }
  open.saving = true;
  setPickerError('');
  render();
  let result;
  try {
    result = await setSetEffort(open.liftName, open.setIndex, null, open.side ? { side: open.side } : {});
  } finally {
    open.saving = false;
  }
  if (_open !== open) return result;
  if (!result.ok) {
    render();
    setPickerError(result.reason === 'storage'
      ? 'Couldn’t clear effort on this device. Try again.'
      : failureMessage(result.reason));
    return result;
  }
  const current = resolveOpenTarget(open);
  if (!current.ok) {
    closeEffortPicker();
    return { ...result, stale: current.reason };
  }
  render();
  const state = getState();
  const mode = normalizeEffortMode(state?.settings?.effortTrackingMode);
  if (!open.side) syncEffortCellInDom(open.liftName, open.setIndex, current.set, mode);
  closeEffortPicker({ restoreFocus: false });
  try {
    open.onSaved?.({
      liftName: open.liftName, setIndex: open.setIndex, cleared: true,
      changed: result.changed === true, rir: null, rpe: null,
      row: open.row, sessionKey: open.sessionKey, ...(open.side ? { side: open.side } : {}),
    });
  } catch (error) { console.warn('Effort cleared callback failed:', error); }
  focusRestoreTarget(open);
  return result;
}

/** Failure is a separate set flag; it never invents a numeric RIR or closes the picker. */
export async function toggleEffortPickerFailure() {
  if (!_open) return false;
  const open = _open;
  if (open.saving) return false;
  const target = resolveOpenTarget(open);
  if (!target.ok) {
    setPickerError(failureMessage(target.reason));
    return false;
  }
  open.saving = true;
  setPickerError('');
  render();
  let saved = false;
  try {
    saved = await toggleSetFailure(open.liftName, open.setIndex, open.side ? { side: open.side } : {});
  } finally {
    open.saving = false;
  }
  if (_open !== open) return saved;
  render();
  if (!saved) {
    setPickerError('Couldn’t update failure on this device. Try again.');
    return false;
  }
  const fullSet = storedSet(open.liftName, open.setIndex);
  const set = open.side && fullSet?.sides?.[open.side] ? fullSet.sides[open.side] : fullSet;
  const failure = document.getElementById('effortPickerFailure');
  if (failure) {
    failure.classList.toggle('is-active', !!set?.failure);
    failure.setAttribute('aria-pressed', set?.failure ? 'true' : 'false');
  }
  return true;
}
