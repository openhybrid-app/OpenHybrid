// =============================================================================
// FEATURE SHEET KIT (js/ui/feature-sheet.js)
//
// One accessible bottom-sheet shell for Phase 3's contextual workflows. It
// uses the shared managed-modal stack for focus return, Escape/Back handling,
// background inertness and scroll lock. Actions inside a sheet use
// `data-sheet-action` so they stay scoped to the feature and never collide with
// the app-wide `data-action` destination registry.
// =============================================================================
import { icon } from './icons.js';
import { openManagedModal, closeManagedModal } from './modal-stack.js';
import { escapeHtml } from '../util.js';

let _active = null;

function keySelector(key) {
  return `#featureSheet-${String(key || '').replace(/[^a-z0-9_-]/gi, '')}`;
}

export function activeFeatureSheet() {
  return _active;
}

/** Close the open feature sheet (if any). Notifies an optional onClose hook. */
export function closeFeatureSheet(expectedKey = null, { notify = true } = {}) {
  if (!_active) return false;
  if (expectedKey && _active.key !== expectedKey) return false;
  const active = _active;
  _active = null;
  active.root.classList.remove('active');
  active.backdrop.classList.remove('active');
  active.backdrop.setAttribute('aria-hidden', 'true');
  closeManagedModal(active.root);
  active.root.remove();
  active.backdrop.remove();
  if (notify && typeof active.onClose === 'function') {
    try { active.onClose(); } catch (error) { console.warn('Feature sheet close hook failed:', error); }
  }
  return true;
}

/**
 * Open a managed bottom sheet. Returns a small controller for re-rendering.
 * @param {{
 *   key: string, title: string, eyebrow?: string, intro?: string,
 *   bodyHTML?: string, footerHTML?: string, className?: string,
 *   onClose?: () => void,
 *   onAction?: (action: string, control: HTMLElement, api: any) => any,
 *   onChange?: (target: HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement, api: any) => any,
 *   onSubmit?: (form: HTMLFormElement, api: any) => any,
 *   initialFocus?: string,
 * }} options
 */
export function openFeatureSheet(options) {
  if (typeof document === 'undefined') return null;
  closeFeatureSheet(null, { notify: false });
  const key = String(options.key || 'feature');
  const root = document.createElement('section');
  root.id = `featureSheet-${key}`;
  root.className = `feat-sheet ${options.className || ''}`.trim();
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-labelledby', `featureSheetTitle-${key}`);
  root.dataset.featureSheet = key;

  const backdrop = document.createElement('div');
  backdrop.className = 'feat-sheet__backdrop';
  backdrop.setAttribute('aria-hidden', 'true');

  const paint = ({ title = options.title, eyebrow = options.eyebrow || '', intro = options.intro || '',
    bodyHTML = options.bodyHTML || '', footerHTML = options.footerHTML || '' } = {}) => {
    root.innerHTML = `
      <span class="feat-sheet__handle" aria-hidden="true"></span>
      <header class="feat-sheet__head">
        <div class="feat-sheet__heading">
          ${eyebrow ? `<p class="feat-sheet__eyebrow">${escapeHtml(eyebrow)}</p>` : ''}
          <h2 class="feat-sheet__title" id="featureSheetTitle-${escapeHtml(key)}">${escapeHtml(title)}</h2>
          ${intro ? `<p class="feat-sheet__intro">${escapeHtml(intro)}</p>` : ''}
        </div>
        <button type="button" class="feat-sheet__close" data-sheet-action="close" aria-label="Close">${icon('close', { size: 18 })}</button>
      </header>
      <div class="feat-sheet__body">${bodyHTML}</div>
      <footer class="feat-sheet__footer">${footerHTML}</footer>`;
  };
  paint();

  let _onAction = options.onAction || null;
  let _onChange = options.onChange || null;
  let _onSubmit = options.onSubmit || null;

  const api = {
    key, root, backdrop,
    setTitle(title, intro) {
      const heading = root.querySelector('.feat-sheet__title');
      if (heading) heading.textContent = title;
      const introEl = root.querySelector('.feat-sheet__intro');
      if (introEl && intro != null) introEl.textContent = intro;
    },
    setBody(html) {
      const body = root.querySelector('.feat-sheet__body');
      if (body) body.innerHTML = html;
    },
    setFooter(html) {
      const footer = root.querySelector('.feat-sheet__footer');
      if (footer) footer.innerHTML = html;
    },
    repaint(next = {}) { paint(next); },
    setHandlers({ onAction, onChange, onSubmit } = {}) {
      if (onAction !== undefined) _onAction = onAction;
      if (onChange !== undefined) _onChange = onChange;
      if (onSubmit !== undefined) _onSubmit = onSubmit;
    },
    close() { return closeFeatureSheet(key); },
  };

  root.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target.closest('[data-sheet-action]') : null;
    if (!target) return;
    const sheetAction = target.getAttribute('data-sheet-action') || '';
    if (sheetAction === 'close') {
      event.preventDefault();
      closeFeatureSheet(key);
      return;
    }
    if (_onAction) {
      event.preventDefault();
      const result = _onAction(sheetAction, /** @type {HTMLElement} */ (target), api);
      if (result === false) return;
    }
  });
  root.addEventListener('change', (event) => {
    if (!_onChange) return;
    const target = /** @type {any} */ (event.target);
    if (target instanceof HTMLInputElement || target instanceof HTMLSelectElement || target instanceof HTMLTextAreaElement) {
      _onChange(target, api);
    }
  });
  root.addEventListener('submit', (event) => {
    if (!_onSubmit) return;
    event.preventDefault();
    _onSubmit(/** @type {HTMLFormElement} */ (event.target), api);
  });
  backdrop.addEventListener('click', () => closeFeatureSheet(key));

  document.body.append(backdrop, root);
  root.classList.add('active');
  backdrop.classList.add('active');
  backdrop.setAttribute('aria-hidden', 'false');
  _active = { key, root, backdrop, api, onClose: options.onClose };
  openManagedModal(root, {
    initialFocus: options.initialFocus || '[data-sheet-action="close"]',
    onRequestClose: () => closeFeatureSheet(key),
  });
  return api;
}

export { keySelector };
