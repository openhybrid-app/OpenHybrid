// @ts-check
// ==========================================
// TOAST NOTIFICATIONS (toast.js)
// ==========================================
//
// One toast element serves every surface, so a second message must take over
// the timer as well as the text. The first version only replaced the text and
// added its own timer: two toasts inside 2.5 s meant the FIRST timer hid the
// SECOND message, and a duplicate-add toast could vanish before it was read.
//
// The toast is fixed at the bottom, where the rest countdown also lives. A
// message shown while a rest is running covered the clock and the Skip control
// (docs/UI_REVIEW.md #1), so a visible rest surface moves the toast ABOVE it.
// The offset is measured, not a magic number: at 200% text the pill wraps and
// grows, and at 320px the controls still fit, but only the measurement knows.
let _hideTimer = null;
let _suppressSuccess = false;
let _suppressSuccessTimer = null;

/**
 * A failed state write owns the current turn: synchronous post-save success
 * toasts from the caller must not overwrite the storage error.
 */
export function suppressSuccessToastsUntilNextTurn() {
  _suppressSuccess = true;
  if (typeof setTimeout !== 'function') return;
  if (_suppressSuccessTimer) clearTimeout(_suppressSuccessTimer);
  _suppressSuccessTimer = setTimeout(() => {
    _suppressSuccess = false;
    _suppressSuccessTimer = null;
  }, 0);
}

export function successToastsSuppressed() { return _suppressSuccess; }

/** The top edge of a visible rest countdown, or null when none is on screen. */
function visibleRestTop() {
  if (typeof document === 'undefined' || typeof window === 'undefined') return null;
  const candidates = [
    document.getElementById('cockpitTimerBar'),
    document.getElementById('homeRestPill'),
  ];
  let top = Infinity;
  for (const element of candidates) {
    if (!element || element.hidden) continue;
    if (element.id === 'cockpitTimerBar' && !element.classList.contains('active')) continue;
    const rect = element.getBoundingClientRect();
    // A fixed bar inside the inactive workout view has no client rect; a real
    // one is inside the viewport. Both checks are needed: display:none and a
    // zero-height pill are different failure modes.
    if (rect.width <= 0 || rect.height <= 0) continue;
    if (rect.top < 0 || rect.top > window.innerHeight) continue;
    top = Math.min(top, rect.top);
  }
  return Number.isFinite(top) ? top : null;
}

/**
 * Keep a fixed transient surface clear of a rest countdown without a
 * per-surface CSS fork. `property` lets the shared Undo bar use the same
 * measurement under its own CSS variable.
 * @param {HTMLElement|null} element
 * @param {string} [property]
 */
export function clearOfRestSurfaces(element, property = '--toast-bottom') {
  const top = visibleRestTop();
  if (top == null) {
    element?.style?.removeProperty?.(property);
    return;
  }
  const bottom = Math.max(0, Math.round(window.innerHeight - top + 10));
  element?.style?.setProperty?.(property, `${bottom}px`);
}

export function showToast(msg, isError = false) {
  if (!isError && _suppressSuccess) return;
  const toast = document.getElementById('sysToast');
  if (!toast) return;
  if (_hideTimer) {
    clearTimeout(_hideTimer);
    _hideTimer = null;
  }
  toast.textContent = msg;
  toast.style.background = isError ? 'var(--accent-red)' : 'var(--accent-green)';
  clearOfRestSurfaces(toast);
  toast.classList.remove('show');
  void toast.offsetWidth;
  toast.classList.add('show');
  _hideTimer = setTimeout(() => {
    toast.classList.remove('show');
    _hideTimer = null;
  }, 2500);
}
