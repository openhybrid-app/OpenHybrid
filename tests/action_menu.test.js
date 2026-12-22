// =============================================================================
// ACTION MENU — shared overflow menu positioning/toggle/dismissal contract.
//
// The shared menu must stay inside the viewport for left-edge and right-edge
// triggers, clamp tall menus (200% text), toggle closed from the same trigger,
// and close on outside tap, Escape or item selection. Home Workout options now
// uses an inline card disclosure; every other overflow trigger uses this menu.
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { openActionMenu, closeActionMenu, isActionMenuOpen } from '../js/ui/action-menu.js';

const ITEMS = [
  { label: 'Choose another workout', action: 'open-program-workout-picker' },
  { label: 'Move this workout…', action: 'move-day', dataset: { day: 'mon' } },
];

function setup() {
  const dom = new JSDOM('<!doctype html><body><button id="trigger" aria-expanded="false">Workout options</button><button id="outside">Outside</button></body>', {
    url: 'http://localhost/', pretendToBeVisual: true,
  });
  const win = dom.window;
  globalThis.window = /** @type {any} */ (win);
  globalThis.document = /** @type {any} */ (win.document);
  globalThis.requestAnimationFrame = /** @type {any} */ ((callback) => { callback(); return 1; });
  Object.defineProperty(win, 'innerWidth', { value: 412, configurable: true });
  Object.defineProperty(win, 'innerHeight', { value: 800, configurable: true });
  const trigger = win.document.getElementById('trigger');
  const triggerRect = { left: 16, right: 140, top: 700, bottom: 744, width: 124, height: 44 };
  const menuSize = { width: 196, height: 88 };
  win.HTMLElement.prototype.getBoundingClientRect = function getBoundingClientRect() {
    if (this.classList.contains('action-menu')) {
      return { left: 0, top: 0, right: menuSize.width, bottom: menuSize.height, width: menuSize.width, height: menuSize.height, x: 0, y: 0, toJSON() {} };
    }
    if (this === trigger) return { ...triggerRect, x: triggerRect.left, y: triggerRect.top, toJSON() {} };
    return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0, toJSON() {} };
  };
  return { dom, win, doc: win.document, trigger, menuSize };
}

test('the shared action menu clamps to the left/bottom edges and toggles from its trigger', async () => {
  closeActionMenu();
  const { doc, trigger, menuSize } = setup();
  try {
    openActionMenu(trigger, ITEMS, { label: 'Workout options' });
    const menu = doc.querySelector('.action-menu');
    assert.ok(menu, 'menu is appended');
    assert.equal(menu.getAttribute('aria-label'), 'Workout options');
    assert.equal(trigger.getAttribute('aria-expanded'), 'true');
    assert.equal(menu.style.left, '8px', 'left-edge trigger is clamped inside the viewport');
    assert.equal(menu.style.right, 'auto');
    assert.equal(menu.style.top, '606px', 'menu flips above when it would collide with the bottom edge');
    assert.ok(parseFloat(menu.style.left) >= 0 && parseFloat(menu.style.left) + menuSize.width <= 412);

    // Tapping the same trigger toggles the menu closed instead of reopening it.
    openActionMenu(trigger, ITEMS, { label: 'Workout options' });
    assert.equal(doc.querySelector('.action-menu'), null);
    assert.equal(isActionMenuOpen(), false);
    assert.equal(trigger.getAttribute('aria-expanded'), 'false');

    // Tall menus (200% text / many actions) clamp to the top and bottom edges.
    menuSize.height = 900;
    openActionMenu(trigger, ITEMS, { label: 'Workout options' });
    const tall = doc.querySelector('.action-menu');
    assert.ok(tall);
    assert.equal(tall.style.top, '8px');
    menuSize.height = 88;

    // Outside tap dismisses once the deferred listener is installed.
    await new Promise((resolve) => setTimeout(resolve, 5));
    doc.getElementById('outside').dispatchEvent(new (doc.defaultView.Event)('click', { bubbles: true }));
    assert.equal(doc.querySelector('.action-menu'), null);
    assert.equal(trigger.getAttribute('aria-expanded'), 'false');

    // Escape dismisses and returns focus to the trigger.
    openActionMenu(trigger, ITEMS, { label: 'Workout options' });
    await new Promise((resolve) => setTimeout(resolve, 5));
    doc.dispatchEvent(new (doc.defaultView.KeyboardEvent)('keydown', { key: 'Escape', bubbles: true }));
    assert.equal(doc.querySelector('.action-menu'), null);
    assert.equal(trigger.getAttribute('aria-expanded'), 'false');

    // Choosing an item closes before the delegated action runs.
    openActionMenu(trigger, ITEMS, { label: 'Workout options' });
    await new Promise((resolve) => setTimeout(resolve, 5));
    const item = doc.querySelector('.action-menu [data-action="open-program-workout-picker"]');
    assert.ok(item);
    item.dispatchEvent(new (doc.defaultView.MouseEvent)('click', { bubbles: true }));
    assert.equal(doc.querySelector('.action-menu'), null);
    assert.equal(trigger.getAttribute('aria-expanded'), 'false');
  } finally {
    closeActionMenu();
  }
});
