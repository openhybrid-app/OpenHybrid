// @ts-check
// =============================================================================
// COPY / EDIT COPIED SESSION SHEET (js/programs/copy-session-sheet.js)
//
// Copy a planned session to any future date (including another week) and edit
// a copied session's independent title/exercises/targets without touching the
// original programme or any other scheduled session.
// =============================================================================
import { escapeHtml } from '../util.js';
import { closeManagedModal, openManagedModal } from '../ui/modal-stack.js';
import { localDayKey } from '../dates.js';
import { copyDayToDate, updateExtraSession } from '../schedule/week.js';
import { buildCopySnapshot, copySnapshotSourceWeek } from './copy-session.js';
import { normalizeDayBlueprint } from './week-overrides.js';

const esc = escapeHtml;
const DAY_LABEL = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' };

function titleCase(value) {
  const text = String(value || '');
  return text ? text[0].toUpperCase() + text.slice(1) : text;
}

/**
 * @param {{
 *   state:any, program:any, day:string, weekStart?:string, weekNumber?:number,
 *   mode?:'copy'|'edit', extra?:any,
 *   onCopied?:(result:any, date:string)=>void,
 *   onSaved?:(extra:any)=>void,
 * }} options
 */
export function openCopySessionSheet(options) {
  const { state, program, day } = options || {};
  if (!state || !program || !day) return;
  const mode = options.mode === 'edit' && options.extra ? 'edit' : 'copy';
  const extra = mode === 'edit' ? options.extra : null;
  const today = localDayKey(new Date());
  const sourceWeekNumber = Math.max(1, Number(options.weekNumber || extra?.sourceWeekNumber || 1));
  const snapshot = extra?.snapshot || buildCopySnapshot(program, sourceWeekNumber, day);
  const blueprint = normalizeDayBlueprint(snapshot.day || {});
  const targets = { ...(snapshot.targets || {}) };
  const initialTitle = extra?.title || blueprint.title || 'Workout';
  const initialDate = mode === 'edit' ? extra?.date : today;
  const weekStart = options.weekStart || extra?.sourceWeekStart || '';
  const root = document.createElement('div');
  root.className = 'cmodal-overlay copy-session-overlay active';
  root.setAttribute('data-modal-root', '');
  root.setAttribute('data-modal-open-class', 'active');
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', mode === 'edit' ? 'Edit copied session' : 'Copy session');
  let closed = false;
  const close = (result = null) => {
    if (closed) return;
    closed = true;
    closeManagedModal(root);
    root.remove();
    if (result) options.onCopied?.(result.result, result.date);
    else if (mode === 'edit' && result === undefined) { /* cancelled */ }
    resolve(result);
  };
  let resolve;
  const promise = new Promise((done) => { resolve = done; });

  const renderTargetRows = () => blueprint.lifts.map((name) => {
    const target = targets[name] || { sets: 3, reps: '' };
    return `<div class="copy-session-row" data-copy-lift="${esc(name)}">
      <strong>${esc(name)}</strong>
      <label><span>Sets</span><input type="number" min="1" max="20" step="1" inputmode="numeric" data-copy-sets value="${esc(String(target.sets ?? 3))}" aria-label="${esc(name)} sets"></label>
      <label><span>Reps / target</span><input type="text" maxlength="24" data-copy-reps value="${esc(String(target.reps ?? ''))}" aria-label="${esc(name)} reps"></label>
      <button type="button" class="copy-session-remove" data-copy-remove aria-label="Remove ${esc(name)} from copy">Remove</button>
    </div>`;
  }).join('');

  root.innerHTML = `
    <div class="cmodal copy-session-sheet">
      <div class="cmodal__title">${mode === 'edit' ? 'Edit copied session' : 'Copy session'}</div>
      <p class="cmodal__msg">${mode === 'edit'
        ? 'This changes only this copied instance. The original workout, other scheduled sessions and logged history stay untouched.'
        : 'Creates an independent scheduled session. The original stays on its date; you can start, edit, complete or remove the copy.'}</p>
      <form id="copySessionForm" novalidate>
        <label class="copy-session-field"><span>Session name</span><input id="copySessionTitle" type="text" maxlength="90" value="${esc(initialTitle)}"></label>
        ${mode === 'copy' ? `<label class="copy-session-field"><span>Copy to date</span><input id="copySessionDate" type="date" min="${esc(today || '')}" value="${esc(initialDate || today || '')}"></label>` : `<p class="copy-session-date">${esc(DAY_LABEL[day] || day)} · ${esc(extra?.date || '')} (${esc(options.program ? '' : '')}copied instance)</p>`}
        ${blueprint.lifts.length ? `<div class="copy-session-list" id="copySessionList">${renderTargetRows()}</div>` : '<p class="copy-session-note">This copied session is an activity; use Log activity from the calendar to record it.</p>'}
        <p id="copySessionError" class="copy-session-error" role="alert" hidden></p>
        <div class="copy-session-actions">
          <button type="button" class="studio-btn" id="copySessionCancel">Cancel</button>
          <button type="submit" class="studio-btn studio-btn--primary">${mode === 'edit' ? 'Save copy' : 'Copy session'}</button>
        </div>
      </form>
    </div>`;
  document.body.appendChild(root);
  openManagedModal(root, { onRequestClose: () => close(null) });
  root.addEventListener('click', (event) => {
    if (event.target === root) { close(null); return; }
    const remove = /** @type {HTMLElement} */ (event.target).closest('[data-copy-remove]');
    if (remove) {
      const row = remove.closest('[data-copy-lift]');
      const name = row?.getAttribute('data-copy-lift');
      if (row && name) row.remove();
    }
  });
  root.querySelector('#copySessionCancel')?.addEventListener('click', () => close(null));
  const errorEl = /** @type {HTMLElement|null} */ (root.querySelector('#copySessionError'));
  const showError = (message) => { if (errorEl) { errorEl.hidden = !message; errorEl.textContent = message || ''; } };

  root.querySelector('#copySessionForm')?.addEventListener('submit', (event) => {
    event.preventDefault();
    const title = String(/** @type {HTMLInputElement} */ (root.querySelector('#copySessionTitle')).value || '').trim().slice(0, 90);
    if (!title) { showError('Give this session a name.'); return; }
    if (mode === 'copy') {
      const date = String(/** @type {HTMLInputElement} */ (root.querySelector('#copySessionDate')).value || localDayKey(new Date()) || '');
      if (!date) { showError('Choose a date.'); return; }
      const result = copyDayToDate(state, program, day, date, {
        today, weekStart, weekNumber: sourceWeekNumber,
      });
      if (!result.ok) { showError(result.reason || 'Could not copy this session.'); return; }
      if (result.extra && title !== result.extra.title) {
        updateExtraSession(state, result.weekStart, result.id, { title });
      }
      close({ result: { ...result, extra: result.extra ? { ...result.extra, title } : result.extra }, date });
      return;
    }
    // Edit copy: read current rows and build a fresh independent snapshot.
    const nextTargets = {};
    const lifts = [];
    root.querySelectorAll('[data-copy-lift]').forEach((row) => {
      const name = row.getAttribute('data-copy-lift') || '';
      if (!name) return;
      const setsInput = /** @type {HTMLInputElement|null} */ (row.querySelector('[data-copy-sets]'));
      const repsInput = /** @type {HTMLInputElement|null} */ (row.querySelector('[data-copy-reps]'));
      const sets = Math.round(Number(setsInput?.value));
      if (!Number.isInteger(sets) || sets < 1 || sets > 20) { showError(`Sets for ${name} must be between 1 and 20.`); return; }
      const prev = targets[name] || {};
      nextTargets[name] = { ...prev, sets, reps: String(repsInput?.value || '').trim().slice(0, 24) };
      lifts.push(name);
    });
    if (errorEl && !errorEl.hidden) return;
    if (!lifts.length) { showError('Keep at least one exercise, or remove the copied session from the calendar.'); return; }
    const nextDay = normalizeDayBlueprint({ ...blueprint, title, lifts });
    const nextExtra = updateExtraSession(state, weekStart, extra.id, { title, snapshot: { day: nextDay, targets: nextTargets } });
    if (!nextExtra) { showError('That copied session could not be found.'); return; }
    close(undefined);
    options.onSaved?.(nextExtra);
  });
  return promise;
}
