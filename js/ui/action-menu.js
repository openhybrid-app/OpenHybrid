// @ts-check
// =============================================================================
// ACTION MENU (js/ui/action-menu.js)
//
// A small anchored overflow ("⋯") menu for SECONDARY actions, so a utility like
// "Copy program" doesn't need a large primary button. Self-contained and
// leak-free: only one menu is open at a time, it closes on outside tap, Escape,
// Android/browser Back, a viewport resize, and after an item is chosen; it
// returns focus to the trigger and removes every listener it adds (nothing
// leaks across re-renders). Items are real <button role="menuitem"> controls
// carrying their own data-action/data-program-id, so the app's existing global
// click handler runs them — the menu only owns open/position/close.
// =============================================================================

import { pushNavigation, retireNavigation } from '../navigation/history.js';
import { escapeHtml } from '../util.js';

/** @type {null | { root: HTMLElement, trigger: HTMLElement, onDocClick: (e: Event) => void, onKey: (e: KeyboardEvent) => void, entry: any, clickTimer: number }} */
let _state = null;

function buildItem(item) {
  // Items may carry extra data-* attributes (the builder's row menu needs the
  // day and row index to route an action back to one exercise).
  const extra = item.dataset && typeof item.dataset === 'object'
    ? Object.entries(item.dataset)
      .filter(([key, value]) => /^[a-z0-9-]+$/i.test(key) && value != null)
      .map(([key, value]) => `data-${key}="${escapeHtml(String(value))}"`)
    : [];
  const attrs = [
    'type="button"', 'role="menuitem"', 'class="action-menu__item"',
    item.action ? `data-action="${escapeHtml(item.action)}"` : '',
    item.programId != null ? `data-program-id="${escapeHtml(String(item.programId))}"` : '',
    item.routineId != null ? `data-routine-id="${escapeHtml(String(item.routineId))}"` : '',
    item.folderId != null ? `data-folder-id="${escapeHtml(String(item.folderId))}"` : '',
    item.danger ? 'data-danger="1"' : '',
    ...extra,
  ].filter(Boolean).join(' ');
  const icon = item.icon ? `<span class="action-menu__icon" aria-hidden="true">${item.icon}</span>` : '';
  return `<button ${attrs}>${icon}<span>${escapeHtml(item.label)}</span></button>`;
}

export function isActionMenuOpen() { return !!_state; }

/**
 * Open an anchored action menu next to `trigger`.
 * @param {HTMLElement} trigger the button the menu is anchored to
 * @param {Array<{label:string, action?:string, programId?:string, routineId?:string, folderId?:string, icon?:string, danger?:boolean}>} items
 * @param {{ label?: string }} [opts]
 */
export function openActionMenu(trigger, items, opts = {}) {
  if (typeof document === 'undefined' || !trigger || !Array.isArray(items) || !items.length) return;
  // Tapping the same trigger toggles the menu closed. Callers that own a
  // different trigger still replace an open menu with their own.
  if (_state && _state.trigger === trigger) {
    closeActionMenu();
    return;
  }
  closeActionMenu();

  const root = document.createElement('div');
  root.className = 'action-menu';
  root.setAttribute('role', 'menu');
  if (opts.label) root.setAttribute('aria-label', opts.label);
  root.innerHTML = items.map(buildItem).join('');
  document.body.appendChild(root);
  position(root, trigger);
  try { trigger.setAttribute('aria-expanded', 'true'); } catch { /* ignore */ }

  const firstItem = /** @type {HTMLElement|null} */ (root.querySelector('[role="menuitem"]'));
  if (firstItem) { try { firstItem.focus(); } catch { /* ignore */ } }

  // Retire the menu before the delegated action can push its sheet or route.
  root.addEventListener('click', (e) => {
    if (/** @type {Element} */ (e.target).closest('[role="menuitem"]')) closeActionMenu();
  });

  const onDocClick = (e) => {
    const t = /** @type {Node} */ (e.target);
    if (!root.contains(t) && t !== trigger && !trigger.contains(t)) closeActionMenu();
  };
  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); closeActionMenu(); try { trigger.focus(); } catch { /* ignore */ } }
  };

  // Defer the outside-tap listener so the opening click doesn't close it. The
  // timer belongs to this menu instance: a rapid close/reopen must not attach
  // the old instance's listener to the new menu (which would leak dismissal).
  const clickTimer = setTimeout(() => {
    if (_state?.root === root) document.addEventListener('click', onDocClick, true);
  }, 0);
  document.addEventListener('keydown', onKey, true);
  window.addEventListener('resize', closeActionMenu);

  _state = { root, trigger, onDocClick, onKey, entry: pushNavigation({ back: closeActionMenu }), clickTimer };
}

export function closeActionMenu() {
  const s = _state;
  if (!s) return;
  _state = null;
  clearTimeout(s.clickTimer);
  document.removeEventListener('click', s.onDocClick, true);
  document.removeEventListener('keydown', s.onKey, true);
  window.removeEventListener('resize', closeActionMenu);
  s.root.remove();
  retireNavigation(s.entry);
  if (document.activeElement === document.body) s.trigger.focus({ preventScroll: true });
  try { s.trigger.setAttribute('aria-expanded', 'false'); } catch { /* ignore */ }
}

// Anchor the menu under the trigger, clamped inside the visible viewport on
// every edge. Right-aligning to a left-edge trigger (Home's Workout options,
// Create, …) used to push the menu's left edge off-screen; measure the menu
// and clamp its left/right first, then flip above the trigger when it would
// collide with the bottom nav or viewport.
function position(root, trigger) {
  const margin = 8;
  const place = () => {
    if (!root.isConnected) return;
    const r = trigger.getBoundingClientRect();
    const mr = root.getBoundingClientRect();
    const vw = window.innerWidth || 360;
    const vh = window.innerHeight || 640;
    const width = Math.min(mr.width || Math.min(320, vw - margin * 2), Math.max(0, vw - margin * 2));
    const height = Math.min(mr.height || 0, Math.max(0, vh - margin * 2));
    let left = Math.min(r.right - width, vw - margin - width);
    left = Math.max(margin, left);
    let top = r.bottom + 6;
    if (top + height > vh - margin) top = r.top - height - 6;
    top = Math.max(margin, Math.min(top, vh - margin - height));
    root.style.position = 'fixed';
    root.style.left = `${Math.round(left)}px`;
    root.style.right = 'auto';
    root.style.top = `${Math.round(top)}px`;
  };
  place();
  requestAnimationFrame(place);
}
