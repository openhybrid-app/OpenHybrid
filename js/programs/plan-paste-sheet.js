// @ts-check
// =============================================================================
// PASTE PLAN JSON SHEET (js/programs/plan-paste-sheet.js)
//
// A small managed modal for pasting an `openhybrid-plan` document returned by
// an external coach/AI. It only collects text and hands it to the same preview
// + confirm + transactional save flow used by file import. Nothing is parsed
// into state here, and nothing is activated automatically.
// =============================================================================
import { openManagedModal, closeManagedModal } from '../ui/modal-stack.js';

let _activeOverlay = null;

/**
 * Open the paste sheet. `onImport` receives the pasted text after the sheet
 * closes, so the existing confirmation modal is never stacked on top.
 * @param {{ onImport: (raw: string) => void|Promise<void> }} options
 */
export function openPlanPasteSheet(options) {
  if (_activeOverlay) {
    closeManagedModal(_activeOverlay);
    _activeOverlay.remove();
    _activeOverlay = null;
  }
  const overlay = document.createElement('div');
  overlay.className = 'cmodal-overlay plan-paste-overlay';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-label', 'Paste plan JSON');
  overlay.innerHTML = `
    <div class="cmodal plan-paste-sheet">
      <div class="cmodal__title">Paste plan JSON</div>
      <p class="cmodal__msg">Paste an <code>openhybrid-plan</code> JSON document returned by an external tool or AI. It is validated and previewed with any adjustments before anything is saved to My Plans.</p>
      <label class="plan-paste-field"><span>Plan JSON</span>
        <textarea id="planPasteText" class="plan-paste-input" rows="10" spellcheck="false" autocomplete="off" autocapitalize="off" placeholder='{"format":"openhybrid-plan","version":2,"plan":{...}}' aria-describedby="planPasteHint planPasteError"></textarea>
      </label>
      <p id="planPasteHint" class="plan-paste-hint">Pasted content is treated as data only. Nothing is activated or executed.</p>
      <p id="planPasteError" class="plan-paste-error" role="alert" hidden></p>
      <div class="cmodal__row">
        <button type="button" class="cmodal__btn cmodal__btn--cancel" data-cm="cancel">Cancel</button>
        <button type="button" class="cmodal__btn cmodal__btn--ok" data-cm="ok">Preview import</button>
      </div>
    </div>`;
  document.body.appendChild(overlay);
  _activeOverlay = overlay;

  const close = () => {
    if (_activeOverlay === overlay) _activeOverlay = null;
    closeManagedModal(overlay);
    overlay.remove();
  };

  const input = /** @type {HTMLTextAreaElement|null} */ (overlay.querySelector('#planPasteText'));
  const error = /** @type {HTMLElement|null} */ (overlay.querySelector('#planPasteError'));
  const submit = () => {
    const raw = String(input?.value || '').trim();
    if (!raw) {
      if (error) {
        error.textContent = 'Paste plan JSON first.';
        error.hidden = false;
      }
      input?.focus();
      return;
    }
    if (raw.length > 2 * 1024 * 1024) {
      if (error) {
        error.textContent = 'That pasted plan is too large (maximum 2 MB).';
        error.hidden = false;
      }
      return;
    }
    close();
    void options?.onImport?.(raw);
  };

  overlay.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    if (target.closest('[data-cm="cancel"]')) {
      close();
      return;
    }
    if (target.closest('[data-cm="ok"]')) submit();
  });
  overlay.addEventListener('input', () => {
    if (error) error.hidden = true;
  });
  overlay.addEventListener('keydown', (event) => {
    const keyEvent = /** @type {KeyboardEvent} */ (event);
    if (keyEvent.key === 'Escape') close();
    if (keyEvent.key === 'Enter' && (keyEvent.metaKey || keyEvent.ctrlKey)) {
      keyEvent.preventDefault();
      submit();
    }
  });

  openManagedModal(overlay, {
    initialFocus: '#planPasteText',
    onRequestClose: close,
  });
}
