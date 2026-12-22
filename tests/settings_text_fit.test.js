// =============================================================================
// SETTINGS TEXT FIT — a static ratchet for the rule that shipped broken
//
// Slice 1 of docs/UI_REVIEW.md. The component browser check is the behavioural
// guard (every real Settings page at 320/390, default and 200% text), but a
// layout regression here is usually a one-line CSS edit that no unit test would
// otherwise notice until the slow browser suite runs. This pins the three
// declarations that caused it:
//   • a row label must not be line-clamped;
//   • a row value must not be nowrap+ellipsis;
//   • the narrow layout (480px) and the back-label container query must exist.
// It reads the shipped stylesheet, not a copy.
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CSS = readFileSync(path.join(ROOT, 'css/settings.css'), 'utf8');

/** The first declaration block whose selector list contains `selector`. */
function block(source, selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const start = source.search(new RegExp(`(^|\\n)\\s*${escaped}(\\s*,|\\s*\\{)`));
  assert.notEqual(start, -1, `css/settings.css must define ${selector}`);
  const open = source.indexOf('{', start);
  const close = source.indexOf('}', open);
  assert.ok(open > -1 && close > open, `${selector} must have a declaration block`);
  return source.slice(open + 1, close);
}

test('a settings row label is never line-clamped or overflow-clipped', () => {
  const label = block(CSS, '.s-row__label');
  assert.doesNotMatch(label, /-webkit-line-clamp/, 'the label must grow instead of clipping');
  assert.doesNotMatch(label, /overflow\s*:\s*hidden/, 'the label must not hide its second line');
});

test('a settings row value is never nowrap+ellipsis', () => {
  const value = block(CSS, '.s-row__value');
  assert.doesNotMatch(value, /text-overflow\s*:\s*ellipsis/, 'the value must wrap, not ellipsise');
  assert.doesNotMatch(value, /white-space\s*:\s*nowrap/, 'the value must wrap, not stay on one line');
  assert.match(value, /overflow-wrap\s*:\s*break-word/, 'the value should wrap a long word');
});

test('the narrow control layout and the back-label container query exist', () => {
  assert.match(CSS, /@media\s*\(max-width:\s*480px\)/, 'the two-line control layout is a 480px rule');
  assert.match(CSS, /@container\s*\(max-width:\s*22em\)/, 'the back label hides by container width, not only viewport');
  assert.match(CSS, /\.s-back\s*>\s*span:last-child/, 'the back control must be able to become a chevron');
  assert.match(CSS, /container-type\s*:\s*inline-size/, 'the page must be a container for that query');
});

test('the segmented control may wrap only as a fallback, not as the default layout', () => {
  const segmented = block(CSS, '.s-segmented');
  // Wrap is allowed (200% text needs it); the browser check proves one line at
  // default text on 320/390. The ratchet exists so the narrow layout keeps its
  // own line rather than sharing the label's.
  assert.match(segmented, /flex-wrap\s*:\s*wrap/);
  assert.match(CSS, /@media\s*\(max-width:\s*480px\)[\s\S]*?\.s-row:has\(\.s-row__control\)[\s\S]*?grid-column:\s*1\s*\/\s*-1/,
    'below 480px a control must take the full row beneath its label');
});
