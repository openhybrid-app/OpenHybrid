// =============================================================================
// DISPLAY FORMATTERS — the small functions that kept shipping "1 sets",
// "58", "10000" and a raw float into the UI.
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plural, formatCount, stripLeadingEmoji } from '../js/util.js';
import { formatWeight } from '../js/analytics/utils.js';

test('plural handles 0, 1, many and numeric strings', () => {
  assert.equal(plural(0, 'set'), 'sets');
  assert.equal(plural(1, 'set'), 'set');
  assert.equal(plural(2, 'set'), 'sets');
  assert.equal(plural('1', 'set'), 'set');
  assert.equal(plural('2', 'set'), 'sets');
  assert.equal(plural(1, 'working set'), 'working set');
  assert.equal(plural(3, 'working set'), 'working sets');
  assert.equal(plural(1, 'box', 'boxes'), 'box');
  assert.equal(plural(2, 'box', 'boxes'), 'boxes');
  assert.equal(plural(Number.NaN, 'set'), 'sets', 'an unknown count is plural, never a crash');
  assert.equal(plural(undefined, 'set'), 'sets');
});

test('formatCount groups thousands and rejects non-numbers', () => {
  assert.equal(formatCount(0), '0');
  assert.equal(formatCount(1), '1');
  assert.equal(formatCount(1000), '1,000');
  assert.equal(formatCount(10000), '10,000');
  assert.equal(formatCount(1000000), '1,000,000');
  assert.equal(formatCount(1234.5), '1,234.5');
  assert.equal(formatCount('10000'), '10,000');
  assert.equal(formatCount(''), '0', 'Number("") is 0; the input never shows NaN');
  assert.equal(formatCount('nope'), '');
  assert.equal(formatCount(Infinity), '');
});

test('a weight delta is formatted with one decimal in the display unit', () => {
  assert.equal(formatWeight(5.833333333343, 'kg', { decimals: 1 }), '5.8 kg');
  assert.equal(formatWeight(5.833333333343, 'lbs', { decimals: 1 }), '12.9 lbs');
  assert.equal(formatWeight(0.04, 'kg', { decimals: 1 }), '0.0 kg');
  assert.equal(formatWeight(0, 'kg'), '--', 'formatWeight keeps its empty contract');
});


test('stripLeadingEmoji removes only the decorative leading pictograph', () => {
  assert.equal(stripLeadingEmoji('⚡ Tempo: comfortably hard'), 'Tempo: comfortably hard');
  assert.equal(stripLeadingEmoji('💤 No running. Full recovery.'), 'No running. Full recovery.');
  assert.equal(stripLeadingEmoji('🏃 5 km easy'), '5 km easy');
  assert.equal(stripLeadingEmoji('PM: 5km easy'), 'PM: 5km easy');
  assert.equal(stripLeadingEmoji(''), '');
  assert.equal(stripLeadingEmoji(null), '');
});
