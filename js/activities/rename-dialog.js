// @ts-check
// =============================================================================
// RENAME WORKOUT DIALOG — shared first-class activity naming interaction
// =============================================================================
import { closeManagedModal, openManagedModal } from '../ui/modal-stack.js';
import {
  MAX_ACTIVITY_TITLE_LENGTH, normalizeActivityTitleText, validateActivityTitle,
} from './titles.js';

let _stylesInjected = false;
function ensureStyles() {
  if (_stylesInjected || typeof document === 'undefined') return;
  _stylesInjected = true;
  if (document.getElementById('activityRenameStyles')) return;
  const style = document.createElement('style');
  style.id = 'activityRenameStyles';
  style.textContent = `
  .activity-rename-overlay {
    position: fixed; inset: 0; z-index: 4300; display: flex; align-items: center; justify-content: center;
    padding: 20px; background: var(--overlay-scrim);
    -webkit-backdrop-filter: blur(5px); backdrop-filter: blur(5px);
    opacity: 0; transition: opacity .18s ease;
  }
  .activity-rename-overlay.is-open { opacity: 1; }
  .activity-rename-dialog {
    width: 100%; max-width: 380px; padding: 22px 20px 18px; border-radius: 20px;
    background: var(--surface-1); color: var(--text);
    border: 1px solid var(--border-strong);
    box-shadow: var(--elevation-3));
    transform: scale(.97); transition: transform .18s ease;
  }
  .activity-rename-overlay.is-open .activity-rename-dialog { transform: scale(1); }
  .activity-rename-title { margin: 0 0 6px; font-size: 1.15rem; font-weight: 800; letter-spacing: -.025em; }
  .activity-rename-copy { margin: 0 0 15px; color: var(--text-2); font-size: .78rem; line-height: 1.45; }
  .activity-rename-field { display: grid; gap: 6px; margin-bottom: 8px; }
  .activity-rename-label { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; font-size: .68rem; font-weight: 800; letter-spacing: .08em; text-transform: uppercase; color: var(--text-2); }
  .activity-rename-count { font-size: .65rem; font-weight: 650; letter-spacing: 0; text-transform: none; color: var(--text-3); font-variant-numeric: tabular-nums; }
  .activity-rename-input {
    width: 100%; min-height: 48px; box-sizing: border-box; padding: 11px 13px; border-radius: 12px;
    border: 1px solid var(--border-strong); background: var(--surface-2);
    color: var(--text); font: inherit; font-size: 1rem; font-weight: 700;
  }
  .activity-rename-input:focus { outline: 2px solid var(--focus-ring); outline-offset: 1px; border-color: var(--accent); }
  .activity-rename-error { min-height: 1.15em; margin: 0 0 8px; color: var(--danger-text); font-size: .74rem; font-weight: 650; }
  .activity-rename-original { margin: 0 0 12px; color: var(--text-2); font-size: .72rem; line-height: 1.4; overflow-wrap: anywhere; }
  .activity-rename-reset { display: inline-flex; align-items: center; min-height: 44px; padding: 0 2px; border: 0; background: transparent; color: var(--accent-text); font: inherit; font-size: .78rem; font-weight: 700; cursor: pointer; }
  .activity-rename-reset[disabled] { opacity: .45; cursor: default; }
  .activity-rename-actions { display: flex; gap: 10px; margin-top: 14px; }
  .activity-rename-actions button { flex: 1; min-height: 48px; border-radius: 12px; font: inherit; font-weight: 750; cursor: pointer; }
  .activity-rename-cancel { background: var(--surface-2); color: var(--text); border: 1px solid var(--border-strong); }
  .activity-rename-save { background: var(--action-fill); color: var(--action-ink); border: 1px solid transparent; }
  .activity-rename-save[disabled] { opacity: .5; cursor: default; }
  @media (prefers-reduced-motion: reduce) { .activity-rename-overlay, .activity-rename-dialog { transition: none !important; transform: none !important; } }
  `;
  document.head.appendChild(style);
}

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));

/**
 * Open the shared Rename workout dialog.
 * @param {{
 *   title?: string,
 *   value?: string,
 *   originalTitle?: string,
 *   message?: string,
 *   canReset?: boolean,
 *   hasCustomTitle?: boolean,
 * }} [options]
 * @returns {Promise<null | { action: 'save', title: string } | { action: 'reset' }>}
 */
export function openActivityRenameModal(options = {}) {
  if (typeof document === 'undefined') return Promise.resolve(null);
  ensureStyles();
  const initial = normalizeActivityTitleText(options.value || '');
  const original = String(options.originalTitle || '').trim();
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'activity-rename-overlay';
    overlay.innerHTML = `
      <div class="activity-rename-dialog" role="dialog" aria-modal="true" aria-labelledby="activityRenameTitle" aria-describedby="activityRenameCopy">
        <h2 class="activity-rename-title" id="activityRenameTitle">${esc(options.title || 'Rename workout')}</h2>
        <p class="activity-rename-copy" id="activityRenameCopy">${esc(options.message || 'Only this workout uses this name. Your programme and other sessions keep their own titles.')}</p>
        <label class="activity-rename-field">
          <span class="activity-rename-label"><span>Workout name</span><span class="activity-rename-count" data-rename-count></span></span>
          <input class="activity-rename-input" type="text" data-rename-input autocomplete="off" autocapitalize="sentences" spellcheck="true"
            maxlength="${MAX_ACTIVITY_TITLE_LENGTH * 2}" value="${esc(initial)}" placeholder="e.g. F45 Hollywood">
        </label>
        <p class="activity-rename-error" data-rename-error role="alert" hidden></p>
        ${original ? `<p class="activity-rename-original">Original: <span>${esc(original)}</span></p>` : ''}
        ${options.canReset !== false ? '<button type="button" class="activity-rename-reset" data-rename-reset>Reset to original name</button>' : ''}
        <div class="activity-rename-actions">
          <button type="button" class="activity-rename-cancel" data-rename-cancel>Cancel</button>
          <button type="button" class="activity-rename-save" data-rename-save>Save</button>
        </div>
      </div>`;
    document.body.appendChild(overlay);
    const input = /** @type {HTMLInputElement} */ (overlay.querySelector('[data-rename-input]'));
    const count = /** @type {HTMLElement} */ (overlay.querySelector('[data-rename-count]'));
    const error = /** @type {HTMLElement} */ (overlay.querySelector('[data-rename-error]'));
    const save = /** @type {HTMLButtonElement} */ (overlay.querySelector('[data-rename-save]'));
    const reset = /** @type {HTMLButtonElement|null} */ (overlay.querySelector('[data-rename-reset]'));
    let done = false;

    const update = () => {
      const normalized = normalizeActivityTitleText(input.value);
      count.textContent = `${Array.from(normalized).length}/${MAX_ACTIVITY_TITLE_LENGTH}`;
      const validation = validateActivityTitle(input.value);
      save.disabled = !validation.ok && !(!input.value.trim() && options.canReset !== false);
      if (input.value.trim() !== '' && validation.ok === false) {
        error.textContent = validation.error;
        error.hidden = false;
        input.setAttribute('aria-invalid', 'true');
      } else {
        error.hidden = true;
        error.textContent = '';
        input.removeAttribute('aria-invalid');
      }
      if (reset) reset.disabled = options.hasCustomTitle !== true;
    };
    const close = (result) => {
      if (done) return;
      done = true;
      closeManagedModal(overlay);
      overlay.classList.remove('is-open');
      setTimeout(() => { overlay.remove(); resolve(result); }, 180);
    };
    const submit = () => {
      const pending = normalizeActivityTitleText(input.value);
      // Saving an empty field is an explicit reset when reset is allowed;
      // otherwise validation explains why it cannot be saved.
      if (!pending && options.canReset !== false) { close({ action: 'reset' }); return; }
      const validation = validateActivityTitle(input.value);
      if (validation.ok === false) {
        error.textContent = validation.error;
        error.hidden = false;
        input.setAttribute('aria-invalid', 'true');
        input.focus();
        return;
      }
      close({ action: 'save', title: validation.title });
    };
    overlay.addEventListener('click', (event) => {
      const target = /** @type {HTMLElement} */ (event.target);
      if (target === overlay) close(null);
      else if (target.closest('[data-rename-cancel]')) close(null);
      else if (target.closest('[data-rename-save]')) submit();
      else if (target.closest('[data-rename-reset]')) close({ action: 'reset' });
    });
    input.addEventListener('input', update);
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') { event.preventDefault(); submit(); }
    });
    openManagedModal(overlay, {
      initialFocus: '[data-rename-input]',
      onRequestClose: () => close(null),
    });
    update();
    requestAnimationFrame(() => {
      overlay.classList.add('is-open');
      try { input.focus(); input.select(); } catch { /* ignore */ }
    });
  });
}

/**
 * Small reusable dialog to override an imported/recording activity type.
 * @param {{ value?: string, options: Array<{value:string,label:string}>, title?: string, message?: string }} settings
 * @returns {Promise<null | string>}
 */
export function openActivityTypeModal(settings) {
  if (typeof document === 'undefined') return Promise.resolve(null);
  ensureStyles();
  const optionsHtml = (settings.options || []).map((option) =>
    `<option value="${esc(option.value)}"${option.value === settings.value ? ' selected' : ''}>${esc(option.label)}</option>`).join('');
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'activity-rename-overlay';
    overlay.innerHTML = `
      <div class="activity-rename-dialog" role="dialog" aria-modal="true" aria-labelledby="activityTypeTitle">
        <h2 class="activity-rename-title" id="activityTypeTitle">${esc(settings.title || 'Change activity type')}</h2>
        <p class="activity-rename-copy">${esc(settings.message || 'Choose what this recording was. The recorded FIT sport stays preserved separately.')}</p>
        <label class="activity-rename-field">
          <span class="activity-rename-label"><span>Activity type</span></span>
          <select class="activity-rename-input" data-activity-type-select aria-label="Activity type">${optionsHtml}</select>
        </label>
        <div class="activity-rename-actions">
          <button type="button" class="activity-rename-cancel" data-type-cancel>Cancel</button>
          <button type="button" class="activity-rename-save" data-type-save>Save type</button>
        </div>
      </div>`;
    document.body.appendChild(overlay);
    const select = /** @type {HTMLSelectElement} */ (overlay.querySelector('[data-activity-type-select]'));
    let done = false;
    const close = (result) => {
      if (done) return;
      done = true;
      closeManagedModal(overlay);
      overlay.classList.remove('is-open');
      setTimeout(() => { overlay.remove(); resolve(result); }, 180);
    };
    overlay.addEventListener('click', (event) => {
      const target = /** @type {HTMLElement} */ (event.target);
      if (target === overlay) close(null);
      else if (target.closest('[data-type-cancel]')) close(null);
      else if (target.closest('[data-type-save]')) close(select.value || null);
    });
    openManagedModal(overlay, { initialFocus: '[data-activity-type-select]', onRequestClose: () => close(null) });
    requestAnimationFrame(() => { overlay.classList.add('is-open'); try { select.focus(); } catch { /* ignore */ } });
  });
}
