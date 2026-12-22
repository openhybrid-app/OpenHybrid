// @ts-check
// =============================================================================
// BACKUP PASSWORD SHEET
//
// One managed modal for unlocking an encrypted backup. The password is used
// for the in-flight decrypt attempt and is never written to state, logs or the
// DOM after submission. A wrong password stays safe: the sheet shows an inline
// message, keeps the file untouched and lets the athlete retry or cancel.
// =============================================================================
import { closeManagedModal, openManagedModal } from '../ui/modal-stack.js';

const esc = (value) => String(value == null ? '' : value)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** @type {HTMLElement|null} */
let _root = null;
/** @type {((result: null | { password: string }) => void)|null} */
let _resolve = null;
let _busy = false;

function ensureRoot() {
  if (_root || typeof document === 'undefined') return _root;
  const root = document.createElement('div');
  root.id = 'backupPasswordSheet';
  root.className = 'bkp-sheet';
  root.setAttribute('data-modal-root', '');
  root.setAttribute('data-modal-open-class', 'active');
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-labelledby', 'backupPasswordTitle');
  root.innerHTML = `
    <div class="bkp-sheet__panel">
      <header class="bkp-sheet__head">
        <h2 class="bkp-sheet__title" id="backupPasswordTitle">Unlock encrypted backup</h2>
        <button type="button" class="imp__close" id="backupPasswordCancel" data-modal-close>Cancel</button>
      </header>
      <div class="bkp-sheet__body">
        <p class="bkp-sheet__copy" id="backupPasswordCopy"></p>
        <label class="bkp-field">
          <span class="bkp-field__label">Backup password</span>
          <input class="s-input bkp-input" id="backupPasswordInput" type="password"
            autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false"
            aria-describedby="backupPasswordHint backupPasswordError">
        </label>
        <p class="bkp-hint" id="backupPasswordHint">The password stays on this device and is never sent to the server. openHybrid cannot recover a forgotten backup password.</p>
        <p class="bkp-error" id="backupPasswordError" role="alert" hidden></p>
      </div>
      <footer class="bkp-sheet__foot">
        <button type="button" class="imp__btn imp__btn--primary" id="backupPasswordSubmit">Unlock backup</button>
      </footer>
    </div>`;
  document.body.appendChild(root);
  _root = root;
  root.addEventListener('click', (event) => {
    const target = /** @type {HTMLElement} */ (event.target);
    if (!target?.closest) return;
    if (target.closest('#backupPasswordCancel')) { cancel(); return; }
    if (target.closest('#backupPasswordSubmit')) { void submit(); }
  });
  root.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && /** @type {HTMLElement} */ (event.target)?.id === 'backupPasswordInput') {
      event.preventDefault();
      void submit();
    }
  });
  return _root;
}

function setBusy(busy) {
  _busy = busy;
  const submit = /** @type {HTMLButtonElement|null} */ (_root?.querySelector('#backupPasswordSubmit'));
  const cancel = /** @type {HTMLButtonElement|null} */ (_root?.querySelector('#backupPasswordCancel'));
  const input = /** @type {HTMLInputElement|null} */ (_root?.querySelector('#backupPasswordInput'));
  if (submit) {
    submit.disabled = busy;
    submit.textContent = busy ? 'Unlocking…' : (_root?.dataset.submitLabel || 'Unlock backup');
  }
  if (cancel) cancel.disabled = busy;
  if (input) input.readOnly = busy;
  _root?.setAttribute('data-modal-dismissible', busy ? 'false' : 'true');
}

function showError(message) {
  const error = /** @type {HTMLElement|null} */ (_root?.querySelector('#backupPasswordError'));
  if (!error) return;
  error.textContent = message || '';
  error.hidden = !message;
}

function close() {
  if (!_root) return;
  _root.classList.remove('active');
  closeManagedModal(_root);
}

function cancel() {
  if (_busy) return;
  const resolve = _resolve;
  _resolve = null;
  const input = /** @type {HTMLInputElement|null} */ (_root?.querySelector('#backupPasswordInput'));
  if (input) input.value = '';
  showError('');
  close();
  resolve?.(null);
}

/** @type {((password: string) => Promise<{ok:boolean, message?:string}>)|null} */
let _onSubmit = null;

async function submit() {
  if (_busy || !_onSubmit) return;
  const input = /** @type {HTMLInputElement|null} */ (_root?.querySelector('#backupPasswordInput'));
  const password = String(input?.value || '');
  if (!password) {
    showError('Enter the backup password.');
    input?.focus?.();
    return;
  }
  showError('');
  setBusy(true);
  let result;
  try {
    result = await _onSubmit(password);
  } catch (error) {
    result = { ok: false, message: error instanceof Error ? error.message : 'Incorrect password, or this backup is damaged or modified.' };
  }
  if (!result?.ok) {
    setBusy(false);
    showError(result?.message || 'Incorrect password, or this backup is damaged or modified.');
    input?.focus?.();
    try { input?.select?.(); } catch { /* ignore */ }
    return;
  }
  const resolve = _resolve;
  _resolve = null;
  _onSubmit = null;
  if (input) input.value = '';
  setBusy(false);
  close();
  resolve?.({ password });
}

/**
 * Prompt for a backup password. `onSubmit` may perform the decrypt attempt so
 * incorrect-password handling stays inline and the sheet never closes on a
 * failed attempt.
 *
 * @param {{
 *   fileName?: string,
 *   title?: string,
 *   message?: string,
 *   submitLabel?: string,
 *   hint?: string,
 *   onSubmit?: (password: string) => Promise<{ ok: boolean, message?: string }>,
 * }} [options]
 * @returns {Promise<null | { password: string }>}
 */
export function askBackupPassword(options = {}) {
  if (typeof document === 'undefined') return Promise.resolve(null);
  const root = ensureRoot();
  if (!root) return Promise.resolve(null);
  // Settle a previous pending prompt as cancelled.
  if (_resolve) { const prior = _resolve; _resolve = null; prior(null); }
  _busy = false;
  _onSubmit = typeof options.onSubmit === 'function' ? options.onSubmit : async () => ({ ok: true });
  root.dataset.submitLabel = options.submitLabel || 'Unlock backup';
  root.setAttribute('data-modal-dismissible', 'true');
  const title = /** @type {HTMLElement|null} */ (root.querySelector('#backupPasswordTitle'));
  if (title) title.textContent = options.title || 'Unlock encrypted backup';
  const copy = /** @type {HTMLElement|null} */ (root.querySelector('#backupPasswordCopy'));
  if (copy) copy.textContent = options.message || (options.fileName
    ? `Enter the password used to encrypt ${options.fileName}.`
    : 'Enter the backup password to continue.');
  const hint = /** @type {HTMLElement|null} */ (root.querySelector('#backupPasswordHint'));
  if (hint) hint.textContent = options.hint || 'The password stays on this device and is never sent to the server. openHybrid cannot recover a forgotten backup password.';
  const input = /** @type {HTMLInputElement|null} */ (root.querySelector('#backupPasswordInput'));
  if (input) { input.value = ''; input.readOnly = false; }
  showError('');
  setBusy(false);
  root.classList.add('active');
  openManagedModal(root, { initialFocus: '#backupPasswordInput' });
  return new Promise((resolve) => { _resolve = resolve; });
}

/** Close any open password sheet as cancelled (used by tests/navigation). */
export function closeBackupPasswordSheet() {
  if (_root?.classList.contains('active')) cancel();
}

export function backupPasswordSheetRoot() { return _root; }
