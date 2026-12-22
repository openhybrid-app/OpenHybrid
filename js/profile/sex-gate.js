// @ts-check
// =============================================================================
// MANDATORY SEX GATE (js/profile/sex-gate.js)
//
// Existing/legacy profiles whose stored sex is unresolved get a blocking,
// non-dismissible Studio prompt on the next launch. There is no Skip, no close
// control and no default selection; selecting Male/Female and Continue writes
// the validated canonical value through the settings store. Browser Back,
// Android Back, Escape and direct navigation are blocked by the shared modal
// stack / inert background / app-level boot gate.
// =============================================================================
import { closeManagedModal, openManagedModal } from '../ui/modal-stack.js';
import { settingsStore } from '../settings/store.js';
import { isCanonicalSex, needsSexSelection, normalizeSex } from './sex.js';

let _getState = null;
/** @type {'male'|'female'|null} */
let _selected = null;
let _listening = false;

export function initSexGate(getStateFn) {
  _getState = getStateFn;
  if (_listening || typeof document === 'undefined') return;
  _listening = true;
  document.addEventListener('settings:changed', (event) => {
    const keys = /** @type {CustomEvent} */ (event)?.detail?.keys || [];
    if (!keys.includes('sex')) return;
    if (document.getElementById('sexGate')?.classList.contains('active') && !needsSexSelection(_getState?.())) {
      hideSexGate();
    }
  });
}

export function shouldShowSexGate(state = _getState?.()) {
  return !!state && state.settings?.onboardingComplete === true && !isCanonicalSex(state.settings?.sex);
}

function sexGateRoot() {
  return typeof document === 'undefined' ? null : document.getElementById('sexGate');
}

function syncChoiceUI() {
  const root = sexGateRoot();
  if (!root) return;
  for (const button of root.querySelectorAll('[data-action="sex-gate-choice"]')) {
    const selected = isCanonicalSex(_selected) && button.getAttribute('data-sex') === _selected;
    button.setAttribute('aria-pressed', selected ? 'true' : 'false');
  }
  const continueButton = root.querySelector('#sexGateContinue');
  if (continueButton instanceof HTMLButtonElement) {
    continueButton.disabled = !isCanonicalSex(_selected);
  }
  const error = root.querySelector('#sexGateError');
  if (error instanceof HTMLElement) {
    error.textContent = '';
    error.hidden = true;
  }
}

function showGateError(message) {
  const error = sexGateRoot()?.querySelector('#sexGateError');
  if (!(error instanceof HTMLElement)) return;
  error.textContent = message || '';
  error.hidden = !message;
}

export function startSexGate() {
  const root = sexGateRoot();
  if (!root) return;
  _selected = null;
  syncChoiceUI();
  root.classList.add('active');
  // Focus the dialog heading first so neither option appears preselected.
  // Tab moves straight to the two Sex choices inside the focus trap.
  openManagedModal(root, { initialFocus: '#sexGateTitle' });
}

export function hideSexGate() {
  const root = sexGateRoot();
  if (!root) return;
  _selected = null;
  root.classList.remove('active');
  closeManagedModal(root);
}

/**
 * Show the gate when a completed-but-unresolved profile is active, or close it
 * once a valid value arrives (for example from another tab). Never overlays the
 * fresh-profile onboarding flow, which owns its own required Sex step.
 */
export function syncSexGate() {
  const root = sexGateRoot();
  if (!root) return;
  const onboardingActive = !!document.getElementById('onboardingOverlay')?.classList.contains('active');
  if (shouldShowSexGate() && !onboardingActive) {
    if (!root.classList.contains('active')) startSexGate();
    return;
  }
  if (root.classList.contains('active')) hideSexGate();
}

/** @param {string} action @param {HTMLElement} target */
export function handleSexGateAction(action, target) {
  const root = sexGateRoot();
  if (!root) return;
  if (action === 'sex-gate-choice') {
    const sex = normalizeSex(target.getAttribute('data-sex'));
    if (!sex) return;
    _selected = sex;
    syncChoiceUI();
    // Keep focus on the selected option for keyboard users.
    target.focus?.();
    return;
  }
  if (action === 'sex-gate-save') {
    if (!isCanonicalSex(_selected)) {
      showGateError('Choose Male or Female to continue.');
      const first = root.querySelector('[data-action="sex-gate-choice"]');
      if (first instanceof HTMLElement) first.focus();
      return;
    }
    const store = settingsStore();
    try {
      if (!store) throw new Error('Settings are not ready yet.');
      store.set('sex', _selected);
    } catch (error) {
      showGateError(error instanceof Error ? error.message : 'That choice could not be saved.');
      return;
    }
    const saved = _selected;
    hideSexGate();
    document.dispatchEvent(new CustomEvent('profile:sex-selected', { detail: { sex: saved } }));
  }
}
