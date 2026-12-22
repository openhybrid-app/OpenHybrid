// =============================================================================
// WLC-06/WLC-07 — swipe reveal controller (gesture mechanics only).
//
// Deletion/Undo stay in the existing set-plan/remove-set owner; these tests
// prove the reveal clamps, never auto-deletes, exposes only one row, closes on
// elsewhere/tap/right-swipe, and preserves the accessible closed state.
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import {
  initSwipeRows, closeSwipeRows, __resetSwipeRowsForTests, openSwipeShell,
} from '../js/workout/swipe-row.js';

function pointer(win, type, target, props = {}) {
  const event = new win.Event(type, { bubbles: true, cancelable: true });
  Object.defineProperties(event, {
    pointerId: { value: 1 },
    pointerType: { value: 'touch' },
    isPrimary: { value: true },
    button: { value: 0 },
    clientX: { value: 0 },
    clientY: { value: 0 },
    ...Object.fromEntries(Object.entries(props).map(([k, v]) => [k, { value: v }])),
  });
  target.dispatchEvent(event);
  return event;
}

function harness() {
  const dom = new JSDOM(`<!doctype html><body>
    <div class="set-rows-list">
      <div class="set-row-shell" data-set-row-shell id="one">
        <div class="cockpit-set-row"><input class="input-weight-node"><div class="gym-check-container"><button class="set-row-delete-action" data-action="remove-set" aria-hidden="true" tabindex="-1">Delete</button></div></div>
      </div>
      <div class="set-row-shell" data-set-row-shell id="two">
        <div class="cockpit-set-row"><input class="input-weight-node"><div class="gym-check-container"><button class="set-row-delete-action" data-action="remove-set" aria-hidden="true" tabindex="-1">Delete</button></div></div>
      </div>
      <button id="outside">Elsewhere</button>
    </div>
  </body>`);
  const win = dom.window;
  globalThis.document = win.document;
  globalThis.window = win;
  __resetSwipeRowsForTests();
  let reveals = 0;
  initSwipeRows({ onReveal: () => { reveals += 1; } });
  return { dom, win, doc: win.document, reveals: () => reveals };
}

test('a left swipe reveals Delete, clamps and never deletes automatically', () => {
  const { win, doc, reveals } = harness();
  const shell = doc.getElementById('one');
  const action = shell.querySelector('.set-row-delete-action');
  assert.equal(action.getAttribute('aria-hidden'), 'true');
  assert.equal(action.tabIndex, -1);

  pointer(win, 'pointerdown', shell, { clientX: 300, clientY: 100 });
  pointer(win, 'pointermove', shell, { clientX: 220, clientY: 101 });
  pointer(win, 'pointermove', shell, { clientX: 10, clientY: 102 });
  assert.equal(shell.classList.contains('is-dragging'), true);
  assert.equal(openSwipeShell(), null, 'not open until release');
  pointer(win, 'pointerup', shell, { clientX: 10, clientY: 102 });

  assert.equal(shell.classList.contains('is-revealed'), true);
  assert.equal(shell.classList.contains('is-dragging'), false);
  assert.equal(openSwipeShell(), shell);
  assert.equal(action.getAttribute('aria-hidden'), null);
  assert.equal(action.tabIndex, 0);
  assert.equal(reveals(), 1);
  assert.equal(doc.querySelectorAll('[data-action="remove-set"]').length, 2, 'no automatic removal');
  assert.equal(shell.querySelector('.cockpit-set-row').style.getPropertyValue('--swipe-x'), '', 'drag offset cleared');
});

test('vertical movement locks scrolling and never reveals a row', () => {
  const { win, doc } = harness();
  const shell = doc.getElementById('one');
  pointer(win, 'pointerdown', shell, { clientX: 200, clientY: 100 });
  pointer(win, 'pointermove', shell, { clientX: 202, clientY: 130 });
  pointer(win, 'pointermove', shell, { clientX: 190, clientY: 180 });
  pointer(win, 'pointerup', shell, { clientX: 190, clientY: 180 });
  assert.equal(shell.classList.contains('is-revealed'), false);
  assert.equal(shell.classList.contains('is-dragging'), false);
});

test('only one row is open; swiping right, tap elsewhere and action tap behave', () => {
  const { win, doc } = harness();
  const one = doc.getElementById('one');
  const two = doc.getElementById('two');
  const reveal = (shell) => {
    pointer(win, 'pointerdown', shell, { clientX: 300, clientY: 100 });
    pointer(win, 'pointermove', shell, { clientX: 190, clientY: 101 });
    pointer(win, 'pointerup', shell, { clientX: 190, clientY: 101 });
  };
  reveal(one);
  assert.equal(one.classList.contains('is-revealed'), true);
  reveal(two);
  assert.equal(one.classList.contains('is-revealed'), false, 'opening row two closes row one');
  assert.equal(two.classList.contains('is-revealed'), true);
  assert.equal(openSwipeShell(), two);

  // The revealed row follows the rightward drag from its short open offset.
  pointer(win, 'pointerdown', two, { clientX: 190, clientY: 100 });
  pointer(win, 'pointermove', two, { clientX: 210, clientY: 101 });
  assert.equal(two.style.getPropertyValue('--swipe-x'), '-8px');
  pointer(win, 'pointermove', two, { clientX: 290, clientY: 101 });
  pointer(win, 'pointerup', two, { clientX: 290, clientY: 101 });
  assert.equal(two.classList.contains('is-revealed'), false);
  assert.equal(openSwipeShell(), null);

  reveal(one);
  pointer(win, 'pointerdown', doc.getElementById('outside'), { clientX: 50, clientY: 50 });
  assert.equal(one.classList.contains('is-revealed'), false, 'tap elsewhere dismisses');
  assert.equal(openSwipeShell(), null);

  // Pointerdown on the revealed Delete action does not dismiss before its click.
  reveal(one);
  pointer(win, 'pointerdown', one.querySelector('.set-row-delete-action'), { clientX: 340, clientY: 100 });
  assert.equal(one.classList.contains('is-revealed'), true);
});

test('drag suppresses the synthetic click but a tap still works; Escape closes', () => {
  const { win, doc } = harness();
  const shell = doc.getElementById('one');
  const input = shell.querySelector('input');
  pointer(win, 'pointerdown', input, { clientX: 300, clientY: 100 });
  pointer(win, 'pointermove', input, { clientX: 180, clientY: 101 });
  pointer(win, 'pointerup', input, { clientX: 180, clientY: 101 });
  const click = new win.MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 });
  input.dispatchEvent(click);
  assert.equal(click.defaultPrevented, true, 'drag does not focus/type/activate the input');
  assert.equal(shell.classList.contains('is-revealed'), true);

  const key = new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
  doc.dispatchEvent(key);
  assert.equal(shell.classList.contains('is-revealed'), false);
  closeSwipeRows();
});

test('the first deliberate tap can activate Delete when touch emitted no click after the drag', () => {
  const { win, doc } = harness();
  const shell = doc.getElementById('one');
  const action = shell.querySelector('.set-row-delete-action');
  pointer(win, 'pointerdown', shell, { clientX: 300, clientY: 100 });
  pointer(win, 'pointermove', shell, { clientX: 180, clientY: 100 });
  pointer(win, 'pointerup', shell, { clientX: 180, clientY: 100 });

  pointer(win, 'pointerdown', action, { clientX: 300, clientY: 100 });
  const click = new win.MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 });
  action.dispatchEvent(click);
  assert.equal(click.defaultPrevented, false);
  assert.equal(openSwipeShell(), shell);
});
