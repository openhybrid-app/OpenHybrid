// @ts-check
// =============================================================================
// IMPORT SHEET (js/settings/import-sheet.js)
//
// The three moments of a restore, in one managed modal:
//
//   1. PREVIEW + CHOICE — what the file holds, before anything is written, and
//      the one decision that matters: Merge or Replace everything.
//   2. BUSY — one polite status line while the file is parsed, migrated, merged
//      and written. The sheet is not dismissible here: a half-dismissed import
//      is exactly the state that loses trust.
//   3. OUTCOME — added / updated / skipped / failed, a downloadable error log,
//      the downloadable snapshot taken before the write, and the one way out:
//      reload into the new data.
//
// The modal contract (focus trap, Escape/Back, background inerting) comes from
// ui/modal-stack.js; this module only owns the content and the promise.
// =============================================================================
import { closeManagedModal, openManagedModal } from '../ui/modal-stack.js';
import { todayKey } from '../dates.js';
import { saveTextExport } from '../portability/export-service.js';
import {
  RESTORE_MERGE_CATEGORIES, normalizeMergeCategories, describeSelectedCategories,
} from '../portability/restore-categories.js';
import {
  buildImportErrorLog, importResultLines,
} from '../state/import-merge.js';

const esc = (value) => String(value == null ? '' : value)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** @type {HTMLElement|null} */
let _root = null;
/** @type {((choice: { mode: 'merge'|'replace', categories: string[]|null }|null) => void)|null} */
let _resolve = null;
/** @type {ReturnType<typeof setTimeout>|null} */
let _reloadTimer = null;

const CONFIRM_WORD = 'REPLACE';

function ensureRoot() {
  if (_root || typeof document === 'undefined') return _root;
  const root = document.createElement('div');
  root.id = 'importSheet';
  root.className = 'imp';
  root.setAttribute('data-modal-root', '');
  root.setAttribute('data-modal-open-class', 'active');
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-labelledby', 'importSheetTitle');
  root.innerHTML = `
    <div class="imp__panel">
      <header class="imp__head">
        <h2 class="imp__title" id="importSheetTitle">Import backup</h2>
        <button type="button" class="imp__close" id="importSheetCancel" data-modal-close aria-label="Cancel import">Cancel</button>
      </header>
      <div class="imp__body" id="importSheetBody"></div>
      <footer class="imp__foot" id="importSheetFoot"></footer>
    </div>`;
  document.body.appendChild(root);
  _root = root;
  root.addEventListener('click', onRootClick);
  root.addEventListener('input', onRootInput);
  root.addEventListener('change', onRootChange);
  return _root;
}

/** @param {Event} event */
function onRootClick(event) {
  const target = /** @type {HTMLElement} */ (event.target);
  if (!target?.closest) return;
  if (target.closest('#importSheetCancel')) { cancelSheet(); return; }
  const mode = target.closest('[data-imp-mode]')?.getAttribute('data-imp-mode');
  if (mode === 'merge' || mode === 'replace') { chooseMode(mode); return; }
  if (target.closest('#importSheetPrimary')) { confirmChoice(); }
}

/** @param {Event} event */
function onRootInput(event) {
  const target = /** @type {HTMLInputElement} */ (event.target);
  if (target?.id !== 'importConfirmInput') return;
  const primary = /** @type {HTMLButtonElement|null} */ (_root?.querySelector('#importSheetPrimary'));
  if (!primary) return;
  const ready = target.value.trim().toUpperCase() === CONFIRM_WORD;
  primary.disabled = !ready;
  primary.setAttribute('aria-disabled', ready ? 'false' : 'true');
}

/** @type {Set<string>} */
let _selectedCategories = new Set(RESTORE_MERGE_CATEGORIES.map((category) => category.id));

/** @param {Event} event */
function onRootChange(event) {
  const target = /** @type {HTMLInputElement} */ (event.target);
  if (!target?.matches?.('input[data-imp-category]')) return;
  const id = target.getAttribute('data-imp-category') || '';
  if (target.checked) _selectedCategories.add(id);
  else _selectedCategories.delete(id);
  updateCategoryUI();
}

function updateCategoryUI() {
  if (!_root || _onboarding) return;
  const normalized = normalizeMergeCategories([..._selectedCategories]);
  const count = normalized == null ? RESTORE_MERGE_CATEGORIES.length : normalized.length;
  const summary = _root.querySelector('#importCategorySummary');
  if (summary) {
    summary.textContent = count === RESTORE_MERGE_CATEGORIES.length
      ? 'All categories selected — merge everything compatible.'
      : describeSelectedCategories(normalized);
  }
  const primary = /** @type {HTMLButtonElement|null} */ (_root.querySelector('#importSheetPrimary'));
  if (primary && _mode === 'merge') {
    primary.disabled = count === 0;
    primary.setAttribute('aria-disabled', count === 0 ? 'true' : 'false');
    primary.textContent = count === 0
      ? 'Choose at least one category'
      : count === RESTORE_MERGE_CATEGORIES.length
        ? 'Merge backup'
        : `Merge ${count} selected categor${count === 1 ? 'y' : 'ies'}`;
  } else if (primary && _mode === 'replace') {
    primary.textContent = 'Replace everything';
  }
  const summaryEl = _root.querySelector('#importCategorySummary');
  if (summaryEl) summaryEl.setAttribute('role', 'status');
}

/** @type {'merge'|'replace'} */
let _mode = 'merge';
/** @type {boolean} */
let _onboarding = false;
/** @type {string[]} */
let _previewLines = [];
/** @type {{verified?:boolean,source?:string,count?:number,reason?:string}|null} */
let _routeScope = null;
let _routeCount = 0;

function bodyEl() { return /** @type {HTMLElement|null} */ (_root?.querySelector('#importSheetBody')); }
function footEl() { return /** @type {HTMLElement|null} */ (_root?.querySelector('#importSheetFoot')); }

/** The route consequence of THIS file, shown only for the destructive choice. */
function routeScopeHint() {
  if (!_routeScope) return '';
  if (_routeScope.verified) {
    return _routeCount > 0
      ? `${_routeCount} GPS route${_routeCount === 1 ? '' : 's'} in this file replace the routes on this device.`
      : 'This file confirms no GPS routes; routes on this device will be cleared for the replacement.';
  }
  if (_routeScope.reason === 'route-repairs') {
    return 'GPS routes on this device will be kept because this file\'s route data needs repair.';
  }
  if (_routeScope.reason === 'legacy-state') {
    return 'This copy is training state only; GPS routes on this device will be kept.';
  }
  return 'GPS routes on this device will be kept because this file does not prove a complete GPS scope. Use Merge to keep both.';
}

function chooseMode(mode) {
  _mode = mode;
  renderPreview();
  // Move focus to the thing the athlete must do next instead of leaving it on
  // a chip they have already pressed.
  const next = /** @type {HTMLElement|null} */ (mode === 'replace'
    ? _root?.querySelector('#importConfirmInput')
    : _root?.querySelector('#importSheetPrimary'));
  next?.focus?.();
}

function renderPreview() {
  const body = bodyEl();
  const foot = footEl();
  if (!body || !foot) return;
  const lines = Array.isArray(_previewLines) ? _previewLines : [];
  if (_onboarding) {
    // Welcome restore always commits the complete backup. The preview is the
    // decision screen: plain scope, active plan/week/next session/counts,
    // photo archive and reconnection facts, with one explicit restore action.
    body.innerHTML = `
      <div class="imp__scope imp__scope--full" id="importRestoreScope">
        <span class="imp__scope-badge">Full restore</span>
        <p class="imp__scope-copy">Restores the whole backup — active plan, current week, schedule, history and preferences — as this device’s training record. Nothing is merged with defaults.</p>
      </div>
      <ul class="imp__facts">
        ${lines.map((line, index) => `<li class="imp__fact${index === 0 ? ' imp__fact--file' : ''}">${esc(line)}</li>`).join('')}
      </ul>
      <p class="imp__hint">Cancel leaves this profile untouched. Progress photo images use the separate photo ZIP; connected-device credentials never travel in a backup.</p>`;
    foot.innerHTML = `<button type="button" class="imp__btn imp__btn--primary" id="importSheetPrimary">Restore full backup</button>`;
    return;
  }
  const replace = _mode === 'replace';
  body.innerHTML = `
    <ul class="imp__facts">
      ${lines.map((line, index) => `<li class="imp__fact${index === 0 ? ' imp__fact--file' : ''}">${esc(line)}</li>`).join('')}
    </ul>
    <div class="imp__modes" role="group" aria-label="How to apply this file">
      <button type="button" class="imp__mode${replace ? '' : ' is-selected'}" data-imp-mode="merge"
        aria-pressed="${replace ? 'false' : 'true'}">
        <span class="imp__mode-name">Merge</span>
        <span class="imp__mode-note">Add what is missing. Nothing already on this phone is replaced.</span>
      </button>
      <button type="button" class="imp__mode${replace ? ' is-selected' : ''}" data-imp-mode="replace"
        aria-pressed="${replace ? 'true' : 'false'}">
        <span class="imp__mode-name">Replace everything</span>
        <span class="imp__mode-note">Make this file the whole app. Your current data is backed up first.</span>
      </button>
    </div>
    ${!replace ? `
      <details class="imp__categories" id="importCategories">
        <summary>Choose categories to merge</summary>
        <p class="imp__hint">Merge only the categories you want. References stay together: history keeps its routes and streams, and plans/setup stay linked to custom exercises. Replace everything ignores this selection and restores the whole backup.</p>
        <div class="imp__cat-list">
          ${RESTORE_MERGE_CATEGORIES.map((category) => `
            <label class="imp__cat">
              <input type="checkbox" data-imp-category="${esc(category.id)}" ${_selectedCategories.has(category.id) ? 'checked' : ''}>
              <span><strong>${esc(category.label)}</strong><small>${esc(category.detail)}</small></span>
            </label>`).join('')}
        </div>
        <p class="imp__hint" id="importCategorySummary" role="status" aria-live="polite"></p>
      </details>` : ''}
    ${replace ? `
      <p class="imp__hint">Progress photos already on this device stay here. This backup does not contain photo images.</p>
      ${routeScopeHint() ? `<p class="imp__hint">${esc(routeScopeHint())}</p>` : ''}
      <label class="imp__confirm">
        <span class="imp__confirm-label">Type ${CONFIRM_WORD} to confirm</span>
        <input class="imp__confirm-input" id="importConfirmInput" type="text" inputmode="text"
          autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="Type to confirm"
          aria-label="Type ${CONFIRM_WORD} to confirm replacing everything">
      </label>` : ''}`;
  // One Cancel only: the header's, which is also the modal stack's close
  // control. A second button with the same job read as two different choices.
  foot.innerHTML = `
    <button type="button" class="imp__btn imp__btn--primary${replace ? ' imp__btn--danger' : ''}" id="importSheetPrimary"
      ${replace ? 'disabled aria-disabled="true"' : ''}>${replace ? 'Replace everything' : 'Merge backup'}</button>`;
  updateCategoryUI();
  const first = /** @type {HTMLElement|null} */ (_root?.querySelector('.imp__mode.is-selected'));
  first?.focus?.();
}

function confirmChoice() {
  if (_onboarding) {
    settle({ mode: 'replace', categories: null });
    return;
  }
  if (_mode === 'replace') {
    const input = /** @type {HTMLInputElement|null} */ (_root?.querySelector('#importConfirmInput'));
    if (String(input?.value || '').trim().toUpperCase() !== CONFIRM_WORD) {
      input?.focus?.();
      return;
    }
  }
  if (_mode === 'merge') {
    const normalized = normalizeMergeCategories([..._selectedCategories]);
    if (!normalized && _selectedCategories.size === 0) {
      /** @type {HTMLInputElement|null} */ (_root?.querySelector('input[data-imp-category]'))?.focus?.();
      return;
    }
    settle({ mode: 'merge', categories: normalized });
    return;
  }
  settle({ mode: 'replace', categories: null });
}

/**
 * Ask the athlete what to do with a parsed file. Resolves to 'merge',
 * 'replace', or null when cancelled. Nothing is written by this call.
 *
 * @param {{ previewLines?: string[], fileName?: string, photoCount?: number, routeScope?: any, routeCount?: number, onboarding?: boolean }} [options]
 * @returns {Promise<{ mode: 'merge'|'replace', categories: string[]|null }|null>}
 */
export function askImportMode(options = {}) {
  if (typeof document === 'undefined') return Promise.resolve(null);
  const root = ensureRoot();
  if (!root) return Promise.resolve(null);
  // A second call while one is open: settle the first as cancelled.
  settle(null);
  _onboarding = options.onboarding === true;
  _previewLines = Array.isArray(options.previewLines) ? options.previewLines : [];
  _selectedCategories = new Set(RESTORE_MERGE_CATEGORIES.map((category) => category.id));
  _routeScope = options.routeScope || null;
  _routeCount = Number(options.routeCount) || 0;
  if (Number(options.photoCount) > 0 && !_onboarding) {
    // Photo BYTES never travel in a JSON backup (they live in IndexedDB and are
    // restored from the photo archive). Say so at the moment the count is shown,
    // so "1 photo" is never read as "the picture is in this file".
    _previewLines = [..._previewLines,
      'Photo entries carry dates and notes only — image files travel in the photo archive, not in a backup file.'];
  }
  _mode = _onboarding ? 'replace' : 'merge';
  root.setAttribute('data-modal-dismissible', 'true');
  const cancel = /** @type {HTMLElement|null} */ (root.querySelector('#importSheetCancel'));
  cancel?.removeAttribute('hidden');
  cancel?.setAttribute('data-modal-close', '');
  const title = /** @type {HTMLElement|null} */ (root.querySelector('#importSheetTitle'));
  if (title) title.textContent = _onboarding ? 'Restore backup' : 'Import backup';
  renderPreview();
  root.classList.add('active');
  openManagedModal(root, { initialFocus: _onboarding ? '#importSheetCancel' : '.imp__mode.is-selected' });
  return new Promise((resolve) => { _resolve = resolve; });
}

/** Resolve the pending promise once. */
function settle(result) {
  const resolve = _resolve;
  _resolve = null;
  if (resolve) resolve(result);
}

/** Cancel/close: resolve null (when still choosing) and dissolve the sheet. */
function cancelSheet() {
  settle(null);
  dismissSheet();
}

function dismissSheet() {
  if (_reloadTimer) { clearTimeout(_reloadTimer); _reloadTimer = null; }
  if (!_root) return;
  _root.classList.remove('active');
  closeManagedModal(_root);
}

/** Make the sheet unescapable for the duration of the write and its outcome. */
function lockSheet() {
  if (!_root) return;
  _root.setAttribute('data-modal-dismissible', 'false');
  const cancel = /** @type {HTMLElement|null} */ (_root.querySelector('#importSheetCancel'));
  if (cancel) {
    cancel.setAttribute('hidden', '');
    cancel.removeAttribute('data-modal-close');
  }
}

/**
 * Replace the sheet content with one honest status line while the import runs.
 * Not dismissible: Escape/Back must not leave a half-applied restore.
 * @param {string} label
 */
export function setImportBusy(label = 'Importing…') {
  const root = _root;
  if (!root) return;
  lockSheet();
  const title = /** @type {HTMLElement|null} */ (root.querySelector('#importSheetTitle'));
  if (title) title.textContent = 'Importing';
  const body = bodyEl();
  if (body) {
    body.innerHTML = `<p class="imp__status" id="importSheetStatus" role="status" aria-live="polite">${esc(label)}</p>
      <p class="imp__hint">Keep this screen open. A backup of your current data is written first.</p>`;
  }
  const foot = footEl();
  if (foot) foot.innerHTML = '';
}

/**
 * Show what changed and offer the two files that make the result auditable.
 *
 * @param {{
 *   report: any,
 *   fileName?: string,
 *   snapshotJson?: string|null,
 *   snapshotDownload?: (() => void|Promise<void>)|null,
 *   snapshotName?: string,
 *   autoReload?: boolean,
 *   onboardingRestore?: boolean,
 * }} options
 */
export function showImportOutcome(options) {
  const root = _root;
  if (!root) return;
  lockSheet();
  const onboardingRestore = options.onboardingRestore === true;
  const title = /** @type {HTMLElement|null} */ (root.querySelector('#importSheetTitle'));
  if (title) title.textContent = onboardingRestore ? 'Backup restored' : 'Import complete';

  const report = options.report || { totals: {}, dropped: [] };
  const lines = importResultLines(report);
  const dropped = Array.isArray(report.dropped) ? report.dropped : [];
  const failed = Number(report?.totals?.failed) || dropped.length;
  const notes = Array.isArray(report.notes) ? report.notes : [];
  const added = Number(report?.totals?.added) || 0;
  const updated = Number(report?.totals?.updated) || 0;
  const nothing = added === 0 && updated === 0;

  const body = bodyEl();
  if (body) {
    body.innerHTML = `
      <div class="imp__result" id="importResultSummary">
        ${onboardingRestore ? '<p class="imp__hint" id="importRestoreIntro">Full restore complete. Onboarding is done — open your restored Home to continue.</p>' : ''}
        ${onboardingRestore ? '' : `<p class="imp__result-headline">${nothing ? 'Nothing changed' : 'Your training was imported'}</p>`}
        <ul class="imp__facts">${lines.map((line) => `<li class="imp__fact">${esc(line)}</li>`).join('')}</ul>
        ${notes.length && !onboardingRestore ? `
          <p class="imp__note"><strong>${notes.length === 1 ? 'One week was' : `${notes.length} weeks were`} kept as history.</strong>
          They belong to a different program run, so they count in your history and never appear in the workout you are on now.</p>` : ''}
        ${failed ? `<p class="imp__warn">${failed} record${failed === 1 ? '' : 's'} could not be read or needed repair. See the error log for details.</p>` : ''}
      </div>
      ${failed ? '<div class="imp__actions"><button type="button" class="imp__link" id="importErrorLogBtn">Download error log</button></div>' : ''}
      ${(() => {
        const hasSnapshot = Boolean(options.snapshotJson) || typeof options.snapshotDownload === 'function';
        return hasSnapshot ? `<div class="imp__actions">
        <button type="button" class="imp__link" id="importSnapshotBtn">Download the backup taken before importing</button>
      </div>` : '';
      })()}
      <p class="imp__hint" role="status" aria-live="polite" id="importReloadNote">${onboardingRestore
        ? 'Your restored Home opens with your active plan, current week and history.'
        : 'The app reloads to show the imported data.'}</p>`;
  }
  const foot = footEl();
  if (foot) {
    foot.innerHTML = `<button type="button" class="imp__btn imp__btn--primary" id="importReloadBtn">${onboardingRestore ? 'Open restored Home' : 'Reload now'}</button>`;
  }

  const errorLog = buildImportErrorLog(report, { fileName: options.fileName, at: new Date().toISOString() });
  root.querySelector('#importErrorLogBtn')?.addEventListener('click', () => {
    void saveTextExport({
      filename: `openhybrid-import-errors-${todayKey()}.csv`,
      content: errorLog || 'kind,id,reason\n',
      mime: 'text/csv',
    });
  });
  root.querySelector('#importSnapshotBtn')?.addEventListener('click', async () => {
    if (typeof options.snapshotDownload === 'function') {
      await options.snapshotDownload();
      return;
    }
    if (!options.snapshotJson) return;
    void saveTextExport({
      filename: options.snapshotName || `openhybrid-before-import-${todayKey()}.json`,
      content: options.snapshotJson,
      mime: 'application/json',
    });
  });
  root.querySelector('#importReloadBtn')?.addEventListener('click', () => reloadNow());

  if (options.autoReload !== false) {
    _reloadTimer = setTimeout(reloadNow, 8000);
  }
}

function reloadNow() {
  if (_reloadTimer) { clearTimeout(_reloadTimer); _reloadTimer = null; }
  if (typeof location !== 'undefined' && typeof location.reload === 'function') location.reload();
}

/** Close without reloading (used by the caller when it has already failed). */
export function closeImportSheet() {
  dismissSheet();
}

/** Test seam: the sheet root, once created. */
export function importSheetRoot() { return _root; }
