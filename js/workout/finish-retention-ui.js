// =============================================================================
// FINISH RETENTION UI (js/workout/finish-retention-ui.js)
//
// Optional review embedded in the existing Finish sheet. Detects durable
// changes, lists them with checkboxes and scopes, and applies only the selected
// items on explicit confirmation. Temporary/recovery/time-limited changes are
// listed but not selectable. Undo stays available inline.
// =============================================================================
import { appState, saveStateToLocalStorage, showToast, getProgramById } from '../state.js';
import { escapeHtml } from '../util.js';
import {
  detectWorkoutChanges, retentionOptions, applyRetainedChanges, undoRetainedChanges,
} from './change-retention.js';
import { activeWorkoutWeekKey, activeWorkoutDay } from './one-off-session.js';
import { selectedDay } from '../state.js';

const SCOPE_LABELS = Object.freeze({
  'today-only': 'Today only',
  'this-routine': 'This routine',
  'future-occurrences': 'Future occurrences of this workout',
  'remaining-programme-weeks': 'Remaining programme weeks',
});

function refreshViews() {
  try { document.dispatchEvent(new CustomEvent('app:training-changed')); } catch { /* ignore */ }
  try { document.dispatchEvent(new Event('app:storage-loaded')); } catch { /* ignore */ }
}

/**
 * Mount (or refresh) the optional retention review in the finish modal.
 * @param {{ weekKey?: string|number, day?: string }} [options]
 */
export function mountFinishRetention(options = {}) {
  if (typeof document === 'undefined') return;
  const state = appState;
  if (!state) return;
  const weekKey = options.weekKey || activeWorkoutWeekKey(state);
  const day = options.day || activeWorkoutDay(state, selectedDay || 'mon');
  const program = getProgramById(state.activeProgramId);
  let host = document.getElementById('finishKeepChanges');
  if (!host) {
    host = document.createElement('section');
    host.id = 'finishKeepChanges';
    host.className = 'finish-keep';
    host.hidden = true;
    const scroll = document.getElementById('summaryReviewScroll');
    const effort = document.getElementById('summaryEffortDetails');
    if (scroll) scroll.insertBefore(host, effort || null);
    else document.getElementById('summaryModal')?.querySelector('.finish-review')?.appendChild(host);
    host.addEventListener('change', onHostEvent);
    host.addEventListener('click', onHostEvent);
  }
  host._context = { weekKey, day, program };
  renderHost(host);
}

function getContext(host) {
  return host?._context || null;
}

function renderHost(host, { status = '', undoAvailable = false } = {}) {
  const context = getContext(host);
  if (!context) return;
  const { weekKey, day, program } = context;
  const changes = detectWorkoutChanges(appState, { weekKey, day, program });
  if (!changes.length) {
    host.hidden = true;
    host.innerHTML = '';
    return;
  }
  const options = retentionOptions(appState, { weekKey, day, changes });
  const selectedIds = new Set(
    [...host.querySelectorAll('[data-keep-change]:checked')].map((input) => input.getAttribute('data-keep-change')),
  );
  const scopeSelect = /** @type {HTMLSelectElement|null} */ (host.querySelector('#finishKeepScope'));
  const selectedScope = scopeSelect?.value || 'future-occurrences';
  const retainable = changes.filter((change) => change.retainable !== false);
  if (!retainable.length) {
    host.hidden = true;
    host.innerHTML = '';
    return;
  }
  host.hidden = false;
  host.innerHTML = `
    <div class="finish-keep__head">
      <p class="finish-keep__eyebrow">Keep useful changes</p>
      <h3 class="finish-keep__title">${escapeHtml(options.title)}</h3>
      <p class="finish-keep__sub">Optional. Pick only what should apply to future workouts — weights, failed reps and temporary adjustments are never copied.</p>
    </div>
    <ul class="finish-keep__list">
      ${changes.map((change) => {
        const canKeep = change.retainable !== false;
        const checked = selectedIds.has(change.id);
        return `<li class="finish-keep__row${canKeep ? '' : ' is-disabled'}">
          <label class="finish-keep__label">
            <input type="checkbox" data-keep-change="${escapeHtml(change.id)}" ${canKeep ? '' : 'disabled'} ${checked && canKeep ? 'checked' : ''} aria-label="Keep ${escapeHtml(change.label)}: ${escapeHtml(change.detail)}">
            <span><strong>${escapeHtml(change.label)}</strong><small>${escapeHtml(change.detail)}${canKeep ? '' : ` · ${escapeHtml(change.temporaryReason || 'Not kept for future workouts')}`}</small></span>
          </label>
        </li>`;
      }).join('')}
    </ul>
    <div class="finish-keep__controls">
      <label class="finish-keep__scope"><span>Apply to</span>
        <select id="finishKeepScope" class="finish-keep__select" aria-label="Where to keep selected changes">
          ${options.scopes.map((scope) => `<option value="${escapeHtml(scope.id)}" ${scope.available ? '' : 'disabled'}${scope.id === selectedScope && scope.available ? ' selected' : (scope.id === selectedScope && !scope.available ? '' : '')}>${escapeHtml(SCOPE_LABELS[scope.id] || scope.label)}${scope.available ? '' : ` — ${escapeHtml(scope.reason || 'Unavailable')}`}</option>`).join('')}
        </select>
      </label>
      ${options.scopes.find((scope) => scope.id === selectedScope)?.note ? `<p class="finish-keep__note">${escapeHtml(options.scopes.find((scope) => scope.id === selectedScope).note)}</p>` : ''}
      <button type="button" class="finish-keep__apply" data-keep-action="apply" ${retainable.length ? '' : 'disabled'}>Keep selected</button>
    </div>
    ${status ? `<p class="finish-keep__status" role="status">${escapeHtml(status)}</p>` : ''}
    ${undoAvailable ? '<button type="button" class="finish-keep__undo" data-keep-action="undo">Undo keep</button>' : ''}`;
  // Ensure an unavailable default scope falls back to an available one.
  const select = /** @type {HTMLSelectElement|null} */ (host.querySelector('#finishKeepScope'));
  if (select && select.selectedOptions[0]?.disabled) {
    const firstAvailable = options.scopes.find((scope) => scope.available);
    if (firstAvailable) select.value = firstAvailable.id;
  }
}

async function onHostEvent(event) {
  const host = /** @type {HTMLElement} */ (event.currentTarget);
  const target = event.target instanceof Element ? event.target : null;
  if (!target) return;
  if (event.type === 'change' && target.id === 'finishKeepScope') {
    renderHost(host);
    return;
  }
  const applyBtn = target.closest('[data-keep-action="apply"]');
  if (applyBtn) {
    const context = getContext(host);
    if (!context) return;
    const changeIds = [...host.querySelectorAll('[data-keep-change]:checked')]
      .map((input) => input.getAttribute('data-keep-change')).filter(Boolean);
    const scope = /** @type {HTMLSelectElement|null} */ (host.querySelector('#finishKeepScope'))?.value || 'future-occurrences';
    if (!changeIds.length) {
      renderHost(host, { status: 'Select at least one change to keep, or leave this empty.' });
      return;
    }
    const result = applyRetainedChanges(appState, {
      weekKey: context.weekKey,
      day: context.day,
      program: context.program,
      scope,
      changeIds,
    });
    if (!result.ok) {
      renderHost(host, { status: result.reason || 'Could not keep those changes.' });
      return;
    }
    if (!result.snapshot) {
      renderHost(host, { status: result.message });
      return;
    }
    const saved = await saveStateToLocalStorage(true);
    if (saved === false) {
      undoRetainedChanges(appState, result.snapshot);
      renderHost(host, { status: 'Could not save those choices. Nothing was changed.' });
      return;
    }
    host._undoSnapshot = result.snapshot;
    host._lastMessage = result.message;
    refreshViews();
    renderHost(host, { status: `${result.message} You can undo this below.`, undoAvailable: true });
    return;
  }
  const undoBtn = target.closest('[data-keep-action="undo"]');
  if (undoBtn) {
    const snapshot = host._undoSnapshot;
    if (!snapshot) return;
    const ok = undoRetainedChanges(appState, snapshot);
    if (!ok) {
      renderHost(host, { status: 'Could not undo this change.' });
      return;
    }
    host._undoSnapshot = null;
    const saved = await saveStateToLocalStorage(true);
    if (saved === false) showToast('Could not save the undo', true);
    refreshViews();
    renderHost(host, { status: 'Kept changes were undone. Future workouts are back to how they were.' });
  }
}
