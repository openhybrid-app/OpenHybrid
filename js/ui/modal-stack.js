// @ts-check
// Shared accessibility/navigation contract for every dialog and sheet.
import { captureReturn, pushNavigation, retireNavigation } from '../navigation/history.js';

const FOCUSABLE = [
  'button:not([disabled])', '[href]', 'input:not([disabled])',
  'select:not([disabled])', 'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

/** @type {Array<any>} */
const stack = [];
const options = new WeakMap();
const backgroundState = new Map();
let observer = null;
let listenersDocument = null;
let scrollState = null;

function dialogFor(root) {
  const selector = root?.dataset?.modalDialog;
  const role = root?.getAttribute?.('role');
  return selector ? root.querySelector(selector) :
    (role === 'dialog' || role === 'alertdialog' || root?.matches?.('[role="dialog"],[role="alertdialog"]')
      ? root : root?.querySelector?.('[role="dialog"],[role="alertdialog"]'));
}

function focusables(root) {
  return [...(root?.querySelectorAll?.(FOCUSABLE) || [])].filter((el) =>
    !el.hasAttribute('disabled') && el.getAttribute('aria-hidden') !== 'true'
  );
}

function setClosedSemantics(root) {
  const dialog = dialogFor(root);
  root.setAttribute?.('inert', '');
  root.setAttribute?.('aria-hidden', 'true');
  dialog?.removeAttribute('aria-modal');
}

function setOpenSemantics(root) {
  const dialog = dialogFor(root);
  root.removeAttribute?.('inert');
  root.setAttribute?.('aria-hidden', 'false');
  dialog?.setAttribute('aria-modal', 'true');
}

function declaredOpen(root) {
  const openClass = root.dataset.modalOpenClass || 'active';
  if (root.classList.contains(openClass)) return true;
  if (root.dataset.modalOpenStyle === 'true') {
    return root.style.display !== '' && root.style.display !== 'none';
  }
  return false;
}

function isExclusiveRoot(root) {
  return root?.dataset?.modalExclusive === 'true';
}

function isExclusiveEntry(entry) {
  return isExclusiveRoot(entry?.root);
}

function companionsFor(root) {
  const selector = root?.dataset?.modalCompanion;
  return selector ? [...document.querySelectorAll(selector)] : [];
}

function saveBackgroundElement(el) {
  if (backgroundState.has(el)) return;
  backgroundState.set(el, {
    inert: el.hasAttribute('inert'),
    ariaHidden: el.getAttribute('aria-hidden'),
  });
}

function applyBackground() {
  if (typeof document === 'undefined' || !document.body) return;
  const top = stack.at(-1);
  if (!top) return;
  const companions = new Set(companionsFor(top.root));

  for (const child of [...document.body.children]) {
    saveBackgroundElement(child);
    const containsOpen = child === top.root || child.contains(top.root);
    const isCompanion = companions.has(child);
    if (containsOpen) {
      child.removeAttribute('inert');
      child.setAttribute('aria-hidden', 'false');
    } else if (isCompanion) {
      child.removeAttribute('inert');
      child.setAttribute('aria-hidden', 'true');
    } else if (stack.length) {
      child.setAttribute('inert', '');
      child.setAttribute('aria-hidden', 'true');
    }
  }
}

function restoreBackground() {
  for (const [el, prior] of backgroundState) {
    if (!el?.isConnected) continue;
    if (prior.inert) el.setAttribute('inert', ''); else el.removeAttribute('inert');
    if (prior.ariaHidden == null) el.removeAttribute('aria-hidden');
    else el.setAttribute('aria-hidden', prior.ariaHidden);
  }
  backgroundState.clear();
}

function lockScroll() {
  if (scrollState || typeof document === 'undefined') return;
  const body = document.body;
  const y = typeof window !== 'undefined' ? (window.scrollY || 0) : 0;
  scrollState = { y, position: body.style.position, top: body.style.top, width: body.style.width };
  body.style.position = 'fixed';
  body.style.top = `-${y}px`;
  body.style.width = '100%';
}

function unlockScroll() {
  if (!scrollState || typeof document === 'undefined') return;
  const prior = scrollState;
  scrollState = null;
  const body = document.body;
  body.style.position = prior.position;
  body.style.top = prior.top;
  body.style.width = prior.width;
  try { window.scrollTo(0, prior.y); } catch { /* unavailable in tests */ }
}

function focusEntry(entry) {
  const explicit = entry.opts.initialFocus;
  const target = typeof explicit === 'string' ? entry.root.querySelector(explicit) : explicit;
  const fallback = target || focusables(entry.root)[0] || dialogFor(entry.root);
  if (fallback && !fallback.hasAttribute?.('tabindex') && fallback === dialogFor(entry.root)) {
    fallback.setAttribute('tabindex', '-1');
  }
  try { fallback?.focus?.(); } catch { /* best effort */ }
}

function closeOnNavigation(entry) {
  requestClose(entry);
  return !stack.includes(entry);
}

function pushHistory(entry) {
  if (entry.opts.history === false) return;
  entry.navigation = pushNavigation({ back: () => closeOnNavigation(entry) });
}

function openEntry(root, opts = {}) {
  const existing = stack.find((entry) => entry.root === root);
  if (existing) return existing;
  // An exclusive mandatory gate (the Sex prompt) owns the interaction layer.
  // Never stack another dialog above it: the gate would stay visible at its
  // higher z-index yet become inert and ignore taps. A dialog that becomes
  // declared open meanwhile waits and is opened when the gate closes. Other
  // non-dismissible dialogs (onboarding) still allow their own child sheets.
  if (stack.some((entry) => isExclusiveEntry(entry))) return null;
  // Capture the real closed/background state before modal semantics mutate the
  // root. Otherwise final restoration could accidentally remove its `inert`.
  if (stack.length === 0 && typeof document !== 'undefined' && document.body) {
    for (const child of [...document.body.children]) saveBackgroundElement(child);
  }
  const entry = {
    root,
    opts: { ...options.get(root), ...opts },
    previousFocus: typeof document !== 'undefined' ? document.activeElement : null,
    restoreFocus: typeof document !== 'undefined' ? captureReturn(
      document.querySelector('#settingsOverlay.active, #activitiesScreen[aria-hidden="false"]')
        || document.querySelector('.view-container.active'), document.activeElement) : () => {},
    navigation: null,
  };
  options.set(root, entry.opts);
  stack.push(entry);
  setOpenSemantics(root);
  if (stack.length === 1) lockScroll();
  applyBackground();
  pushHistory(entry);
  focusEntry(entry);
  return entry;
}

function closeEntry(entry) {
  const index = stack.indexOf(entry);
  if (index < 0) return;
  stack.splice(index, 1);
  setClosedSemantics(entry.root);

  retireNavigation(entry.navigation);

  if (stack.length) {
    applyBackground();
    const top = stack[stack.length - 1];
    if (entry.previousFocus && top.root.contains(entry.previousFocus)) {
      try { entry.previousFocus.focus?.(); } catch { focusEntry(top); }
    } else {
      focusEntry(top);
    }
  } else {
    restoreBackground();
    if (typeof document !== 'undefined') {
      document.querySelectorAll('[data-modal-root]').forEach(setClosedSemantics);
      for (const child of [...document.body.children]) {
        const role = child.getAttribute?.('role');
        if (!child.hasAttribute('data-modal-root') && (role === 'dialog' || role === 'alertdialog')) {
          setClosedSemantics(child);
        }
      }
    }
    setClosedSemantics(entry.root);
    unlockScroll();
    if (entry.previousFocus?.focus && (typeof HTMLElement === 'undefined' || entry.previousFocus.getClientRects().length)) {
      entry.previousFocus.focus({ preventScroll: true });
    } else entry.restoreFocus();
  }
}

function requestClose(entry) {
  if (!entry) return false;
  if (entry.opts.dismissible === false || entry.root.dataset.modalDismissible === 'false') {
    // A blocking safety/data-choice dialog must not let browser Back escape it.
    focusEntry(entry);
    return true;
  }
  if (typeof entry.opts.onRequestClose === 'function') {
    entry.opts.onRequestClose();
    refreshModalStack();
    return true;
  }
  const action = entry.root.dataset.modalCloseAction;
  const control = action
    ? entry.root.querySelector(`[data-action="${action}"]`)
    : entry.root.querySelector('[data-modal-close], [data-action^="close-"]');
  if (control) { control.click(); refreshModalStack(); return true; }
  const openClass = entry.root.dataset.modalOpenClass || 'active';
  entry.root.classList.remove(openClass);
  if (entry.root.dataset.modalOpenStyle === 'true') entry.root.style.display = 'none';
  refreshModalStack();
  return true;
}

function onKeydown(event) {
  const entry = stack[stack.length - 1];
  if (!entry) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    requestClose(entry);
    return;
  }
  if (event.key !== 'Tab') return;
  const items = focusables(entry.root);
  if (!items.length) { event.preventDefault(); focusEntry(entry); return; }
  const first = items[0];
  const last = items[items.length - 1];
  if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
}

function onFocusin(event) {
  const entry = stack[stack.length - 1];
  if (entry && !entry.root.contains(event.target)) focusEntry(entry);
}

export function refreshModalStack() {
  if (typeof document === 'undefined') return;
  const roots = /** @type {HTMLElement[]} */ ([...document.querySelectorAll('[data-modal-root]')]);
  for (const entry of [...stack]) {
    if (entry.root.hasAttribute('data-modal-root') && !declaredOpen(entry.root)) closeEntry(entry);
  }
  const openRoots = roots.filter((root) => declaredOpen(root));
  // Two roots can become active in the same boot task (for example the Sex
  // gate and a due week-advance prompt). DOM order is not stacking order:
  // the exclusive Sex gate must open last so it sits on top of the stack with
  // focus and remains interactive, while any earlier dialog waits beneath it.
  openRoots.sort((a, b) => Number(isExclusiveRoot(a)) - Number(isExclusiveRoot(b)));
  for (const root of openRoots) {
    const entry = openEntry(root, { history: root.dataset.modalHistory !== 'external' });
    if (!entry) setClosedSemantics(root);
  }
  for (const root of roots) {
    if (!declaredOpen(root) && !stack.some((entry) => entry.root === root)) setClosedSemantics(root);
  }
}

export function initModalStack(doc = document) {
  if (!doc || listenersDocument === doc) { refreshModalStack(); return; }
  listenersDocument = doc;
  doc.addEventListener('keydown', onKeydown);
  doc.addEventListener('focusin', onFocusin);
  observer?.disconnect();
  const Observer = doc.defaultView?.MutationObserver
    || (typeof MutationObserver !== 'undefined' ? MutationObserver : null);
  if (Observer) {
    observer = new Observer(refreshModalStack);
    observer.observe(doc.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'style', 'hidden', 'data-modal-root'] });
  }
  refreshModalStack();
}

export function openManagedModal(root, opts = {}) {
  if (!root) return;
  openEntry(root, opts);
}

export function closeManagedModal(root) {
  const entry = stack.find((item) => item.root === root);
  if (entry) closeEntry(entry); else if (root) setClosedSemantics(root);
}

// Swap one open dialog for another while retaining a single browser-history
// marker. Closing and immediately opening two separate managed modals can race
// history.back() against the new pushState(), which may pop past the app entry
// entirely. A hand-off keeps Back/Escape semantics intact without navigating.
export function replaceManagedModal(currentRoot, nextRoot, opts = {}) {
  if (!nextRoot) return null;
  const current = stack.find((entry) => entry.root === currentRoot);
  const navigation = current?.navigation;
  const previousFocus = current?.previousFocus;
  const restoreFocus = current?.restoreFocus;

  if (currentRoot) {
    const openClass = currentRoot.dataset.modalOpenClass || 'active';
    currentRoot.classList.remove(openClass);
    if (currentRoot.dataset.modalOpenStyle === 'true') currentRoot.style.display = 'none';
    if (current) {
      current.navigation = null;
      closeEntry(current);
    } else {
      setClosedSemantics(currentRoot);
    }
  }

  const nextOpenClass = nextRoot.dataset.modalOpenClass || 'active';
  nextRoot.classList.add(nextOpenClass);
  const next = openEntry(nextRoot, { ...opts, history: navigation ? false : opts.history });
  if (current) {
    next.previousFocus = previousFocus;
    next.restoreFocus = restoreFocus;
  }
  if (navigation) {
    next.navigation = navigation;
    navigation.back = () => closeOnNavigation(next);
  }
  return next;
}

/** Leave a live sheet under a pushed route, retaining its browser entry and
 * draft. The route calls resume after it has removed its own inert background.
 * @param {Element|null} trigger
 */
export function suspendManagedModal(trigger) {
  const entry = stack.at(-1);
  if (!entry?.navigation || stack.length !== 1 || !trigger || !entry.root.contains(trigger)
    || !entry.root.hasAttribute('data-modal-root') || entry.opts.dismissible === false
    || entry.root.dataset.modalDismissible === 'false') return null;
  const root = entry.root;
  const openClass = root.dataset.modalOpenClass || 'active';
  const companions = companionsFor(root).filter((node) => node.classList.contains(openClass));
  const navigation = entry.navigation;
  const dialog = dialogFor(root);
  const label = dialog?.getAttribute('aria-label')
    || document.getElementById(dialog?.getAttribute('aria-labelledby') || '')?.textContent?.trim();
  const returnFocus = captureReturn(root, trigger);
  const display = root.style.display;

  entry.navigation = null;
  root.classList.remove(openClass);
  if (root.dataset.modalOpenStyle === 'true') root.style.display = 'none';
  companions.forEach((node) => node.classList.remove(openClass));
  closeEntry(entry);

  return {
    label,
    resume: () => {
      root.classList.add(openClass);
      root.style.display = display;
      companions.forEach((node) => node.classList.add(openClass));
      const resumed = openEntry(root, { ...entry.opts, history: false });
      resumed.previousFocus = entry.previousFocus;
      resumed.restoreFocus = entry.restoreFocus;
      resumed.navigation = navigation;
      navigation.back = () => closeOnNavigation(resumed);
      returnFocus();
    },
  };
}

export function requestCloseTopModal() {
  return requestClose(stack[stack.length - 1]);
}

export function modalStackDepth() { return stack.length; }
