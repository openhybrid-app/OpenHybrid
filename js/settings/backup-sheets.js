// @ts-check
// =============================================================================
// BACKUP & DATA SHEETS
//
// Managed Studio modals for:
//   • creating an encrypted backup (compact/comprehensive + password confirm)
//   • connecting a WebDAV/Nextcloud server (test connection, credentials,
//     schedule, Wi-Fi/charging constraints and retention)
//   • browsing and restoring/deleting remote backups
//   • viewing backup contents coverage and storage diagnostics
//
// Password inputs are cleared whenever a sheet closes and are never placed in
// state, logs, diagnostics or backup metadata.
// =============================================================================
import { closeManagedModal, openManagedModal } from '../ui/modal-stack.js';
import { confirmModal } from '../ui/confirm-modal.js';
import { validateNewBackupPassword, backupPasswordHint, PBKDF2_DEFAULT_ITERATIONS } from '../portability/backup-crypto.js';
import {
  BACKUP_CATEGORIES, BACKUP_KIND_LABELS, buildBackupCoverage, describeBackupCoverage, normalizeBackupKind,
  normalizeBackupPreview,
} from '../portability/backup-coverage.js';
import { describeRetentionPlan, normalizeRetentionSettings, RETENTION_DEFAULTS } from '../portability/backup-retention.js';

const esc = (value) => String(value == null ? '' : value)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

function ensureRoot(id, title, inner) {
  let root = /** @type {HTMLElement|null} */ (document.getElementById(id));
  if (root) return root;
  root = document.createElement('div');
  root.id = id;
  root.className = 'bkp-sheet';
  root.setAttribute('data-modal-root', '');
  root.setAttribute('data-modal-open-class', 'active');
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-labelledby', `${id}Title`);
  root.innerHTML = `
    <div class="bkp-sheet__panel">
      <header class="bkp-sheet__head">
        <h2 class="bkp-sheet__title" id="${id}Title">${esc(title)}</h2>
        <button type="button" class="imp__close" data-bkp-close>Cancel</button>
      </header>
      <div class="bkp-sheet__body">${inner}</div>
      <footer class="bkp-sheet__foot"></footer>
    </div>`;
  document.body.appendChild(root);
  return root;
}

function closeRoot(root) {
  if (!root) return;
  root.classList.remove('active');
  closeManagedModal(root);
}

function clearPasswordInputs(root) {
  root.querySelectorAll('input[type="password"], input[data-sensitive]').forEach((input) => {
    /** @type {HTMLInputElement} */ (input).value = '';
  });
}

function setInlineError(root, selector, message) {
  const el = /** @type {HTMLElement|null} */ (root.querySelector(selector));
  if (!el) return;
  el.textContent = message || '';
  el.hidden = !message;
}

/** Extract `{ href }` style field from `id` */
const val = (root, id) => String(/** @type {HTMLInputElement|null} */ (root.querySelector(`#${id}`))?.value || '').trim();
const rawVal = (root, id) => String(/** @type {HTMLInputElement|null} */ (root.querySelector(`#${id}`))?.value || '');
const checked = (root, id) => !!/** @type {HTMLInputElement|null} */ (root.querySelector(`#${id}`))?.checked;

/* ------------------------------------------------------------------------- */
/* Encrypted export options                                                   */
/* ------------------------------------------------------------------------- */

/** @type {null | ((result: null | { kind: string, password: string }) => void)} */
let _exportResolve = null;

/**
 * Ask for compact/comprehensive + a backup password.
 * @returns {Promise<null | { kind: 'compact'|'comprehensive', password: string }>}
 */
export function askEncryptedExportOptions() {
  if (typeof document === 'undefined') return Promise.resolve(null);
  if (_exportResolve) { const prior = _exportResolve; _exportResolve = null; prior(null); }
  const root = ensureRoot('encryptedExportSheet', 'Create encrypted backup', `
    <p class="bkp-copy" id="encryptedExportIntro">Encrypt this backup with a password you choose. The password is never sent or stored, and openHybrid cannot recover it.</p>
    <fieldset class="bkp-fieldset">
      <legend class="bkp-field__label">What should it include?</legend>
      <label class="bkp-choice">
        <input type="radio" name="encryptedExportKind" value="comprehensive" checked>
        <span><strong>Comprehensive</strong><small>Training, settings, programmes, activity summaries, GPS routes and sensor streams.</small></span>
      </label>
      <label class="bkp-choice">
        <input type="radio" name="encryptedExportKind" value="compact">
        <span><strong>Compact</strong><small>Training, settings, programmes and activity summaries, without large GPS route maps or sensor streams. Smaller and faster.</small></span>
      </label>
    </fieldset>
    <label class="bkp-field">
      <span class="bkp-field__label">Backup password</span>
      <input class="s-input bkp-input" id="encryptedExportPassword" type="password" autocomplete="new-password" autocapitalize="none" spellcheck="false" aria-describedby="encryptedExportHint">
    </label>
    <label class="bkp-field">
      <span class="bkp-field__label">Confirm backup password</span>
      <input class="s-input bkp-input" id="encryptedExportConfirm" type="password" autocomplete="new-password" autocapitalize="none" spellcheck="false">
    </label>
    <p class="bkp-hint" id="encryptedExportHint">${esc(backupPasswordHint(''))} Uses AES-256-GCM with PBKDF2-SHA256 (${Number(PBKDF2_DEFAULT_ITERATIONS).toLocaleString('en-AU')} iterations).</p>
    <label class="bkp-check">
      <input type="checkbox" id="encryptedExportUnderstand">
      <span>I understand openHybrid cannot recover this password if it is lost.</span>
    </label>
    <p class="bkp-error" id="encryptedExportError" role="alert" hidden></p>
    <p class="bkp-hint">Progress photo images are not included in backups; export them separately as a photo ZIP.</p>
  `);
  const foot = /** @type {HTMLElement} */ (root.querySelector('.bkp-sheet__foot'));
  foot.innerHTML = `<button type="button" class="imp__btn imp__btn--primary" id="encryptedExportSubmit">Create encrypted backup</button>`;
  root.setAttribute('data-modal-dismissible', 'true');
  setInlineError(root, '#encryptedExportError', '');

  const passwordInput = /** @type {HTMLInputElement|null} */ (root.querySelector('#encryptedExportPassword'));
  const confirmInput = /** @type {HTMLInputElement|null} */ (root.querySelector('#encryptedExportConfirm'));
  const hint = root.querySelector('#encryptedExportHint');
  const updateHint = () => {
    if (hint) hint.textContent = `${backupPasswordHint(passwordInput?.value || '')} Uses AES-256-GCM with PBKDF2-SHA256 (${Number(PBKDF2_DEFAULT_ITERATIONS).toLocaleString('en-AU')} iterations).`;
  };
  passwordInput?.addEventListener('input', updateHint);
  updateHint();

  const close = (result) => {
    clearPasswordInputs(root);
    setInlineError(root, '#encryptedExportError', '');
    closeRoot(root);
    const resolve = _exportResolve;
    _exportResolve = null;
    resolve?.(result);
  };

  root.onclick = (event) => {
    const target = /** @type {HTMLElement} */ (event.target);
    if (!target?.closest) return;
    if (target.closest('[data-bkp-close]')) { close(null); return; }
    if (!target.closest('#encryptedExportSubmit')) return;
    const password = String(passwordInput?.value || '');
    const confirm = String(confirmInput?.value || '');
    const check = validateNewBackupPassword(password);
    if (!check.ok) { setInlineError(root, '#encryptedExportError', check.message); passwordInput?.focus?.(); return; }
    if (password !== confirm) { setInlineError(root, '#encryptedExportError', 'The two passwords do not match.'); confirmInput?.focus?.(); return; }
    if (!checked(root, 'encryptedExportUnderstand')) {
      setInlineError(root, '#encryptedExportError', 'Confirm that you understand the password cannot be recovered.');
      /** @type {HTMLElement|null} */ (root.querySelector('#encryptedExportUnderstand'))?.focus?.();
      return;
    }
    const kind = /** @type {HTMLInputElement|null} */ (root.querySelector('input[name="encryptedExportKind"]:checked'))?.value === 'compact' ? 'compact' : 'comprehensive';
    close({ kind, password });
  };

  root.classList.add('active');
  openManagedModal(root, { initialFocus: '#encryptedExportPassword', onRequestClose: () => close(null) });
  return new Promise((resolve) => { _exportResolve = /** @type {any} */ (resolve); });
}

/* ------------------------------------------------------------------------- */
/* WebDAV / Nextcloud configuration                                           */
/* ------------------------------------------------------------------------- */

/** @type {null | ((action: 'saved'|'cancelled'|'disconnected') => void)} */
let _remoteResolve = null;
/** @type {null | ((values: any) => Promise<{ ok: boolean, message?: string, status?: any }>)} */
let _remoteSave = null;
/** @type {null | ((values: any) => Promise<{ ok: boolean, message?: string }>)} */
let _remoteTest = null;

/**
 * @param {{
 *   status: any,
 *   platform?: 'android'|'browser',
 *   onTest: (values: any) => Promise<{ ok: boolean, message?: string }>,
 *   onSave: (values: any) => Promise<{ ok: boolean, message?: string }>,
 * }} options
 * @returns {Promise<'saved'|'cancelled'|null>}
 */
export function openRemoteBackupSetupSheet(options) {
  if (typeof document === 'undefined') return Promise.resolve(null);
  if (_remoteResolve) { const prior = _remoteResolve; _remoteResolve = null; prior('cancelled'); }
  const status = options.status || {};
  const platform = options.platform || status.platform || 'android';
  const configured = status.configured === true;
  const retention = normalizeRetentionSettings(status.retention || RETENTION_DEFAULTS);
  const android = platform === 'android';
  const root = ensureRoot('remoteBackupSetupSheet', configured ? 'Remote backup settings' : 'Connect encrypted remote backup', `
    <p class="bkp-copy" id="remoteBackupIntro">Use your own Nextcloud or WebDAV server. Create a dedicated app password in Nextcloud → Personal → Security → App passwords; never use your main account password.</p>
    <div class="bkp-note" id="remoteBackupPlatformNote">${android
      ? 'Android keeps the server app password and backup password sealed with Android Keystore, and uploads staged encrypted backups in the background.'
      : 'In a browser the connection is held for this page session only and backups are manual: browser CORS and background limits prevent automatic WebDAV backups. Automatic encrypted remote backups run in the Android app.'}</div>
    <label class="bkp-field">
      <span class="bkp-field__label">Server WebDAV address</span>
      <input class="s-input bkp-input" id="remoteUrl" type="url" inputmode="url" autocomplete="off" autocapitalize="none" spellcheck="false"
        placeholder="https://cloud.example.com/remote.php/dav/files/yourname/" value="${esc(status.url || '')}">
    </label>
    <p class="bkp-hint">HTTPS only. For self-hosted Nextcloud use <code>/remote.php/dav/files/&lt;username&gt;/</code>; with Tailscale use the tailnet HTTPS name.</p>
    <label class="bkp-field">
      <span class="bkp-field__label">Username</span>
      <input class="s-input bkp-input" id="remoteUsername" type="text" autocomplete="off" autocapitalize="none" spellcheck="false" value="${esc(status.username || '')}">
    </label>
    <label class="bkp-field">
      <span class="bkp-field__label">Dedicated app password</span>
      <input class="s-input bkp-input" id="remotePassword" type="password" autocomplete="new-password" autocapitalize="none" spellcheck="false"
        placeholder="${configured ? 'Leave blank to keep the saved app password' : 'Nextcloud app password'}" data-sensitive>
    </label>
    <label class="bkp-field">
      <span class="bkp-field__label">Remote backup folder</span>
      <input class="s-input bkp-input" id="remoteFolder" type="text" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="openHybrid" value="${esc(status.folder || 'openHybrid')}">
    </label>
    <p class="bkp-hint">A relative folder inside your WebDAV home. openHybrid only creates and manages its own backup files here.</p>
    <label class="bkp-field">
      <span class="bkp-field__label">Backup encryption password</span>
      <input class="s-input bkp-input" id="remoteBackupPassword" type="password" autocomplete="new-password" autocapitalize="none" spellcheck="false"
        placeholder="${configured && status.hasBackupPassword ? 'Leave blank to keep the saved backup password' : 'Password for encrypted backups'}" data-sensitive aria-describedby="remoteBackupPasswordHint">
    </label>
    <label class="bkp-field">
      <span class="bkp-field__label">Confirm backup password</span>
      <input class="s-input bkp-input" id="remoteBackupPasswordConfirm" type="password" autocomplete="new-password" autocapitalize="none" spellcheck="false" placeholder="Repeat the backup password" data-sensitive>
    </label>
    <p class="bkp-hint" id="remoteBackupPasswordHint">The backup password encrypts every uploaded backup before it leaves this phone. You must remember it to restore on a new device — openHybrid and your server never receive it, and openHybrid cannot recover it. It is separate from the Nextcloud app password.</p>
    <fieldset class="bkp-fieldset">
      <legend class="bkp-field__label">Automatic schedule</legend>
      <label class="bkp-field bkp-field--inline">
        <span class="bkp-field__label">When to back up</span>
        <select class="s-input" id="remoteSchedule" ${android ? '' : 'disabled'}>
          <option value="off"${(status.schedule || 'off') === 'off' ? ' selected' : ''}>Off</option>
          <option value="daily"${status.schedule === 'daily' ? ' selected' : ''}>Daily</option>
          <option value="weekly"${status.schedule === 'weekly' ? ' selected' : ''}>Weekly</option>
        </select>
      </label>
      <label class="bkp-check">
        <input type="checkbox" id="remoteWifi" ${status.wifiOnly !== false ? 'checked' : ''} ${android ? '' : 'disabled'}>
        <span>Only upload on Wi-Fi / unmetered connections</span>
      </label>
      <label class="bkp-check">
        <input type="checkbox" id="remoteCharging" ${status.chargingOnly === true ? 'checked' : ''} ${android ? '' : 'disabled'}>
        <span>Only upload while charging</span>
      </label>
      <p class="bkp-hint">${android ? 'Android WorkManager wakes in the background with retry and backoff. Backup uploads are always encrypted and never block OpenHybrid when the server is unreachable.' : 'Automatic schedules are available in the Android app. In a browser, use Back up now when you want a copy.'}</p>
    </fieldset>
    <fieldset class="bkp-fieldset">
      <legend class="bkp-field__label">Retention</legend>
      <div class="bkp-inline-fields">
        <label class="bkp-field bkp-field--compact">
          <span class="bkp-field__label">Daily</span>
          <input class="s-input" id="remoteRetainDaily" type="text" inputmode="numeric" enterkeyhint="done" autocomplete="off" value="${retention.daily}" aria-label="Keep daily backups for days">
        </label>
        <label class="bkp-field bkp-field--compact">
          <span class="bkp-field__label">Weekly</span>
          <input class="s-input" id="remoteRetainWeekly" type="text" inputmode="numeric" enterkeyhint="done" autocomplete="off" value="${retention.weekly}" aria-label="Keep weekly backups for weeks">
        </label>
        <label class="bkp-field bkp-field--compact">
          <span class="bkp-field__label">Monthly</span>
          <input class="s-input" id="remoteRetainMonthly" type="text" inputmode="numeric" enterkeyhint="done" autocomplete="off" value="${retention.monthly}" aria-label="Keep monthly backups for months">
        </label>
      </div>
      <p class="bkp-hint">Automatic backups are kept by daily, weekly and monthly periods; a single backup can satisfy more than one. Manual and protected backups are never deleted automatically, and older backups are removed only after a new backup is verified.</p>
    </fieldset>
    <p class="bkp-status-line" id="remoteTestResult" role="status" aria-live="polite"></p>
    <p class="bkp-error" id="remoteFormError" role="alert" hidden></p>
  `);
  const foot = /** @type {HTMLElement} */ (root.querySelector('.bkp-sheet__foot'));
  foot.innerHTML = `
    <button type="button" class="imp__btn imp__btn--secondary" id="remoteTestBtn">Test connection</button>
    <button type="button" class="imp__btn imp__btn--primary" id="remoteSaveBtn">${configured ? 'Save changes' : 'Connect'}</button>`;

  const close = (outcome) => {
    clearPasswordInputs(root);
    setInlineError(root, '#remoteFormError', '');
    const result = /** @type {HTMLElement|null} */ (root.querySelector('#remoteTestResult'));
    if (result) { result.textContent = ''; result.className = 'bkp-status-line'; }
    closeRoot(root);
    const resolve = _remoteResolve;
    _remoteResolve = null;
    resolve?.(outcome || 'cancelled');
  };

  const readValues = () => ({
    url: val(root, 'remoteUrl'),
    username: val(root, 'remoteUsername'),
    password: rawVal(root, 'remotePassword'),
    folder: val(root, 'remoteFolder'),
    backupPassword: rawVal(root, 'remoteBackupPassword'),
    backupPasswordConfirm: rawVal(root, 'remoteBackupPasswordConfirm'),
    schedule: android ? (val(root, 'remoteSchedule') || 'off') : 'off',
    wifiOnly: android ? checked(root, 'remoteWifi') : true,
    chargingOnly: android ? checked(root, 'remoteCharging') : false,
    retention: {
      daily: Number(val(root, 'remoteRetainDaily')) || RETENTION_DEFAULTS.daily,
      weekly: Number(val(root, 'remoteRetainWeekly')) || RETENTION_DEFAULTS.weekly,
      monthly: Number(val(root, 'remoteRetainMonthly')) || RETENTION_DEFAULTS.monthly,
    },
  });

  const validate = (values) => {
    for (const [id, label] of [['remoteRetainDaily', 'Daily'], ['remoteRetainWeekly', 'Weekly'], ['remoteRetainMonthly', 'Monthly']]) {
      const raw = val(root, id);
      if (!/^\d+$/.test(raw) || Number(raw) < 1 || Number(raw) > 365) {
        return `${label} retention must be a whole number from 1 to 365.`;
      }
    }
    if (!values.url) return 'Enter the WebDAV server address.';
    if (!/^https:\/\//i.test(values.url)) return 'Use an HTTPS WebDAV address. Unencrypted HTTP is not allowed.';
    if (!values.username) return 'Enter the WebDAV username.';
    if (!configured && !values.password) return 'Enter the dedicated Nextcloud app password.';
    const newPassword = values.backupPassword;
    if (newPassword) {
      const check = validateNewBackupPassword(newPassword);
      if (!check.ok) return check.message;
      if (newPassword !== values.backupPasswordConfirm) return 'The two backup passwords do not match.';
    } else if (!configured || !status.hasBackupPassword) {
      return 'Choose a backup password so every uploaded backup is encrypted.';
    }
    return '';
  };

  /** @type {HTMLElement|null} */
  const testResult = root.querySelector('#remoteTestResult');
  const setBusy = (busy, which = '') => {
    for (const id of ['remoteTestBtn', 'remoteSaveBtn']) {
      const btn = /** @type {HTMLButtonElement|null} */ (root.querySelector(`#${id}`));
      if (btn) btn.disabled = busy;
    }
    const saveBtn = /** @type {HTMLButtonElement|null} */ (root.querySelector('#remoteSaveBtn'));
    const testBtn = /** @type {HTMLButtonElement|null} */ (root.querySelector('#remoteTestBtn'));
    if (saveBtn) saveBtn.textContent = busy && which === 'save' ? 'Saving…' : (configured ? 'Save changes' : 'Connect');
    if (testBtn) testBtn.textContent = busy && which === 'test' ? 'Testing…' : 'Test connection';
  };

  root.onclick = (event) => {
    const target = /** @type {HTMLElement} */ (event.target);
    if (!target?.closest) return;
    if (target.closest('[data-bkp-close]')) { close('cancelled'); return; }
    if (target.closest('#remoteTestBtn')) {
      if (testResult) { testResult.textContent = 'Testing connection…'; testResult.className = 'bkp-status-line'; }
      setInlineError(root, '#remoteFormError', '');
      const values = readValues();
      if (!values.url || !/^https:\/\//i.test(values.url)) {
        setInlineError(root, '#remoteFormError', 'Enter a complete HTTPS WebDAV address before testing.');
        return;
      }
      setBusy(true, 'test');
      Promise.resolve(options.onTest(values)).then((result) => {
        setBusy(false);
        if (!testResult) return;
        testResult.textContent = result?.ok ? (result.message || 'Connected — the server accepted the address, username and app password.') : (result?.message || 'Could not connect to the WebDAV server.');
        testResult.className = `bkp-status-line ${result?.ok ? 'is-success' : 'is-error'}`;
      }).catch((error) => {
        setBusy(false);
        if (testResult) {
          testResult.textContent = error instanceof Error ? error.message : 'Could not connect to the WebDAV server.';
          testResult.className = 'bkp-status-line is-error';
        }
      });
      return;
    }
    if (target.closest('#remoteSaveBtn')) {
      const values = readValues();
      const error = validate(values);
      if (error) { setInlineError(root, '#remoteFormError', error); return; }
      setInlineError(root, '#remoteFormError', '');
      setBusy(true, 'save');
      Promise.resolve(options.onSave(values)).then((result) => {
        setBusy(false);
        if (!result?.ok) {
          setInlineError(root, '#remoteFormError', result?.message || 'Could not save the remote backup settings.');
          return;
        }
        close('saved');
      }).catch((error) => {
        setBusy(false);
        setInlineError(root, '#remoteFormError', error instanceof Error ? error.message : 'Could not save the remote backup settings.');
      });
    }
  };

  root.classList.add('active');
  openManagedModal(root, { initialFocus: configured ? '#remoteUrl' : '#remoteUrl', onRequestClose: () => close('cancelled') });
  return new Promise((resolve) => { _remoteResolve = /** @type {any} */ (resolve); });
}

/* ------------------------------------------------------------------------- */
/* Remote backup history                                                      */
/* ------------------------------------------------------------------------- */

/** @type {null | { list: () => Promise<any>, remove: (name: string) => Promise<any>, restore: (name: string) => Promise<any>, refreshParent: () => void }} */
let _remoteHistory = null;

/**
 * @param {{
 *   status: any,
 *   list: () => Promise<{ ok: boolean, backups?: any[], message?: string }>,
 *   remove: (name: string) => Promise<{ ok: boolean, message?: string }>,
 *   restore: (name: string) => Promise<any>,
 *   refreshParent?: () => void,
 * }} options
 */
export function openRemoteBackupsHistorySheet(options) {
  if (typeof document === 'undefined') return Promise.resolve();
  _remoteHistory = {
    list: options.list, remove: options.remove, restore: options.restore,
    refreshParent: options.refreshParent || (() => {}),
  };
  const root = ensureRoot('remoteBackupsSheet', 'Remote backups', `
    <p class="bkp-copy">Backups stored in <strong>${esc(options.status?.host || 'your WebDAV server')}${options.status?.folder ? ` · ${esc(options.status.folder)}` : ''}</strong>. Downloads are verified before the restore preview opens; passwords are never stored on the server.</p>
    <div class="bkp-history" id="remoteBackupsList"><p class="bkp-status-line">Checking the server…</p></div>
    <p class="bkp-error" id="remoteHistoryError" role="alert" hidden></p>
  `);
  const foot = /** @type {HTMLElement} */ (root.querySelector('.bkp-sheet__foot'));
  foot.innerHTML = `
    <button type="button" class="imp__btn imp__btn--secondary" id="remoteHistoryRefresh">Refresh</button>
    <button type="button" class="imp__btn imp__btn--primary" id="remoteHistoryClose">Close</button>`;
  root.setAttribute('data-modal-dismissible', 'true');
  setInlineError(root, '#remoteHistoryError', '');
  const listEl = /** @type {HTMLElement} */ (root.querySelector('#remoteBackupsList'));

  const formatSize = (bytes) => {
    const n = Number(bytes);
    if (!Number.isFinite(n) || n <= 0) return '';
    if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
    return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  };
  const formatWhen = (iso) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '' : new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(d);
  };
  const load = async () => {
    listEl.innerHTML = '<p class="bkp-status-line">Checking the server…</p>';
    setInlineError(root, '#remoteHistoryError', '');
    const result = await _remoteHistory?.list?.();
    if (!result?.ok) {
      listEl.innerHTML = '<p class="bkp-status-line is-error">Remote backups could not be listed.</p>';
      setInlineError(root, '#remoteHistoryError', result?.message || 'The server could not be reached. Your local data is untouched.');
      return;
    }
    const backups = Array.isArray(result.backups) ? result.backups : [];
    if (!backups.length) {
      listEl.innerHTML = '<p class="bkp-status-line">No OpenHybrid backups are in this folder yet.</p>';
      return;
    }
    listEl.innerHTML = backups.map((entry) => `
      <div class="bkp-history__row" data-backup-name="${esc(entry.name)}">
        <div class="bkp-history__copy">
          <strong>${esc(formatWhen(entry.at))}</strong>
          <small>${esc(entry.kind === 'auto' ? 'Automatic' : entry.kind === 'protected' ? 'Protected' : 'Manual')} · ${esc(formatSize(entry.size))}${entry.protected ? ' · kept until you delete it' : ''} · ${esc(entry.name)}</small>
        </div>
        <div class="bkp-history__actions">
          <button type="button" class="s-action" data-bkp-restore="${esc(entry.name)}">Restore</button>
          <button type="button" class="s-action s-action--danger" data-bkp-delete="${esc(entry.name)}">Delete</button>
        </div>
      </div>`).join('');
  };

  root.onclick = async (event) => {
    const target = /** @type {HTMLElement} */ (event.target);
    if (!target?.closest) return;
    if (target.closest('[data-bkp-close]') || target.closest('#remoteHistoryClose')) {
      closeRoot(root);
      _remoteHistory?.refreshParent?.();
      return;
    }
    if (target.closest('#remoteHistoryRefresh')) { void load(); return; }
    const restoreBtn = target.closest('[data-bkp-restore]');
    if (restoreBtn) {
      const name = restoreBtn.getAttribute('data-bkp-restore') || '';
      closeRoot(root);
      void _remoteHistory?.restore(name);
      return;
    }
    const deleteBtn = target.closest('[data-bkp-delete]');
    if (deleteBtn) {
      const name = deleteBtn.getAttribute('data-bkp-delete') || '';
      const ok = await confirmModal({
        title: 'Delete this remote backup?',
        message: `This permanently deletes ${name} from your WebDAV server. Other backups and your data on this phone are unchanged.`,
        confirmLabel: 'Delete backup',
        danger: true,
      });
      if (!ok) return;
      const result = await _remoteHistory?.remove(name);
      if (!result?.ok) {
        setInlineError(root, '#remoteHistoryError', result?.message || 'That remote backup could not be deleted.');
        return;
      }
      _remoteHistory?.refreshParent?.();
      await load();
    }
  };
  root.classList.add('active');
  openManagedModal(root, { initialFocus: '#remoteHistoryClose' });
  void load();
  return Promise.resolve();
}

/* ------------------------------------------------------------------------- */
/* Backup contents + storage diagnostics                                      */
/* ------------------------------------------------------------------------- */

/** @param {{ kind?: string, coverage?: any }} [options] */
export function openBackupContentsSheet(options = {}) {
  if (typeof document === 'undefined') return;
  const kind = normalizeBackupKind(options.kind || 'comprehensive');
  const coverage = options.coverage || buildBackupCoverage({ backupKind: kind });
  const rows = describeBackupCoverage(coverage, { backupKind: kind });
  const root = ensureRoot('backupContentsSheet', 'Backup contents', `
    <p class="bkp-copy">Every OpenHybrid backup contains training history, active session drafts, programmes, routines, custom exercises, equipment and setup profiles, preferences, body and recovery records, calculation snapshots, personal records, activity summaries and relationships. Larger physiological datasets are optional for compact backups.</p>
    <div class="bkp-coverage" role="list">
      ${rows.map((row) => `<div class="bkp-coverage__row" role="listitem">
        <div><strong>${esc(row.label)}</strong><small>${esc(row.detail)}</small></div>
        <span class="bkp-coverage__tag${row.included ? ' is-in' : ' is-out'}">${row.included ? 'Included' : 'Not included'}</span>
      </div>`).join('')}
    </div>
    <p class="bkp-hint"><strong>Never included:</strong> Garmin API keys and bearer tokens, WebDAV/Nextcloud app passwords, backup encryption passwords, Android Keystore material, authentication cookies, raw diagnostic data and other device-specific secrets.</p>
    <p class="bkp-hint">Comprehensive backups add detailed GPS map coordinates and parsed sensor streams (heart rate, pace, power, laps). Original FIT files are not stored by OpenHybrid. Progress photo images use the separate photo ZIP in Progress → Measures → Export photos.</p>
  `);
  const foot = /** @type {HTMLElement} */ (root.querySelector('.bkp-sheet__foot'));
  foot.innerHTML = `<button type="button" class="imp__btn imp__btn--primary" id="backupContentsClose">Close</button>`;
  root.onclick = (event) => {
    const target = /** @type {HTMLElement} */ (event.target);
    if (target?.closest?.('[data-bkp-close]') || target?.closest?.('#backupContentsClose')) closeRoot(root);
  };
  root.classList.add('active');
  openManagedModal(root, { initialFocus: '#backupContentsClose' });
}

/** @param {{ diagnostics: any, onRefresh?: () => void }} options */
export function openStorageDiagnosticsSheet(options) {
  if (typeof document === 'undefined') return;
  const d = options.diagnostics || {};
  const root = ensureRoot('storageDiagnosticsSheet', 'Storage and recovery', `
    <p class="bkp-copy">OpenHybrid stores compact live state in localStorage, long-history archived weeks and sensor streams in IndexedDB, and (on Android) an app-private recovery mirror. This page reports what is actually stored on this device.</p>
    <div class="bkp-coverage">
      <div class="bkp-coverage__row"><div><strong>App state text</strong><small>Compact browser state snapshot</small></div><span class="bkp-coverage__tag is-in">${esc(d.stateText || 'Empty')}</span></div>
      <div class="bkp-coverage__row"><div><strong>Split slice storage</strong><small>Archived weeks and recordings kept separately from the live snapshot</small></div><span class="bkp-coverage__tag${d.splitActive ? ' is-in' : ' is-out'}">${d.splitActive ? 'Active' : 'Not active'}</span></div>
      <div class="bkp-coverage__row"><div><strong>Archived weeks</strong><small>Historical program runs kept in history</small></div><span class="bkp-coverage__tag is-in">${esc(String(d.archivedWeeks ?? 0))}</span></div>
      <div class="bkp-coverage__row"><div><strong>Activity recordings</strong><small>Recording summaries linked to sessions</small></div><span class="bkp-coverage__tag is-in">${esc(String(d.recordings ?? 0))}</span></div>
      <div class="bkp-coverage__row"><div><strong>GPS routes</strong><small>Detailed map coordinate records</small></div><span class="bkp-coverage__tag is-in">${d.routes == null ? 'Unavailable' : esc(String(d.routes))}</span></div>
      <div class="bkp-coverage__row"><div><strong>Sensor streams</strong><small>Parsed FIT samples and laps</small></div><span class="bkp-coverage__tag is-in">${d.streams == null ? 'Unavailable' : esc(String(d.streams))}</span></div>
      <div class="bkp-coverage__row"><div><strong>Progress photos</strong><small>Device-local image files</small></div><span class="bkp-coverage__tag is-in">${d.photos == null ? 'Unavailable' : esc(String(d.photos))}</span></div>
      <div class="bkp-coverage__row"><div><strong>Android recovery mirror</strong><small>App-private full-state copy</small></div><span class="bkp-coverage__tag${d.mirror ? ' is-in' : ' is-out'}">${esc(d.mirrorLabel || 'Not available in browser')}</span></div>
      <div class="bkp-coverage__row"><div><strong>IndexedDB</strong><small>Routes, photos, streams and staging</small></div><span class="bkp-coverage__tag${d.indexedDb === false ? ' is-out' : ' is-in'}">${d.indexedDb === false ? 'Unavailable' : 'Available'}</span></div>
    </div>
    <p class="bkp-hint">If storage fails, openHybrid keeps the last committed local data and reports the failure. Use Create backup or Connect encrypted remote backup before clearing browser data or uninstalling the app — uninstalling removes app-private storage and the Android recovery mirror.</p>
    <p class="bkp-hint">${esc(d.recoveryNote || 'Recovery mode: if saved data becomes unreadable, openHybrid stops on its recovery screen and preserves the raw copy for export instead of starting empty.')}</p>
  `);
  const foot = /** @type {HTMLElement} */ (root.querySelector('.bkp-sheet__foot'));
  foot.innerHTML = `<button type="button" class="imp__btn imp__btn--primary" id="storageDiagnosticsClose">Close</button>`;
  root.onclick = (event) => {
    const target = /** @type {HTMLElement} */ (event.target);
    if (target?.closest?.('[data-bkp-close]') || target?.closest?.('#storageDiagnosticsClose')) closeRoot(root);
  };
  root.classList.add('active');
  openManagedModal(root, { initialFocus: '#storageDiagnosticsClose' });
}
