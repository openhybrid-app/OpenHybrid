// =============================================================================
// A TOAST MUST NEVER COVER THE REST COUNTDOWN
//
// docs/UI_REVIEW.md #1: a first-ever set fired "Baseline set — <lift> ✓" exactly
// when the rest timer started, and the fixed toast sat on top of the clock and
// Skip row. The behaviour is pinned by the real-browser rest-timer check
// (toast rect vs bar rect at 320/390/412, default and 200% text, normal and
// group rest). This is the cheap static half: the two celebratory strings must
// not come back, and the toast must keep using the measured offset.
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(ROOT, rel), 'utf8');

test('a first-ever set is silent: no baseline toast', () => {
  const workout = read('js/workout.js');
  assert.doesNotMatch(workout, /Baseline set/, 'a non-record must not announce itself over the rest timer');
});

test('completing an exercise is not a toast either', () => {
  const workout = read('js/workout.js');
  assert.doesNotMatch(workout, /Exercise Complete!/, 'the card already shows DONE; the toast duplicated it');
});

test('the toast is offset above a visible rest countdown', () => {
  const toast = read('js/toast.js');
  assert.match(toast, /cockpitTimerBar/, 'the toast must know the cockpit rest bar');
  assert.match(toast, /--toast-bottom/, 'the measured offset must be published as a CSS variable');
  assert.match(toast, /clearOfRestSurfaces\(toast\)/, 'showToast must apply the offset on every toast');
  const css = read('css/styles.css');
  assert.match(css, /bottom:\s*var\(--toast-bottom,/, 'CSS must honour the offset with the existing placement as fallback');
});

test('the shared Undo bar follows rest-dock and viewport changes without polling', () => {
  const undo = read('js/ui/undo-bar.js');
  assert.match(undo, /rest-dock:change/, 'Undo must listen to the timer layout event');
  assert.match(undo, /visualViewport/, 'Undo must follow keyboard/viewport resize');
  assert.match(undo, /refreshUndoClearance/, 'Undo must re-measure while visible');
  const css = read('css/styles.css');
  assert.match(css, /bottom:\s*var\(--undo-bottom,/, 'CSS must honour the measured Undo offset');
});
