import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  canonicalPaceSeconds,
  displayPaceSeconds,
  formatPace,
  formatPaceValue,
  normalizePaceUnit,
  parseThresholdPaceForUnit,
} from '../js/analytics/utils.js';

test('threshold pace displays in the selected distance unit', () => {
  assert.equal(formatPaceValue(300, 'km'), '5:00');
  assert.equal(formatPaceValue(300, 'mi'), '8:03');
  assert.equal(formatPace(300, 'km'), '5:00/km');
  assert.equal(formatPace(300, 'mi'), '8:03/mi');
  assert.equal(normalizePaceUnit('miles'), 'mi');
  assert.equal(normalizePaceUnit('KM'), 'km');
});

test('threshold pace input converts back to canonical seconds/km', () => {
  assert.equal(parseThresholdPaceForUnit('4:30', 'km'), 270);
  assert.equal(parseThresholdPaceForUnit('7:15', 'mi'), 270);
  assert.equal(parseThresholdPaceForUnit('8:03', 'mi'), 300);
  assert.equal(parseThresholdPaceForUnit('5:00', 'km'), 300);
  assert.equal(canonicalPaceSeconds(483, 'mi'), 300);
  assert.equal(displayPaceSeconds(300, 'mi'), 483);
});

test('repeated unit display/parse round trips do not drift', () => {
  let canonical = 300;
  for (let index = 0; index < 12; index += 1) {
    const unit = index % 2 ? 'mi' : 'km';
    const text = formatPaceValue(canonical, unit);
    const next = parseThresholdPaceForUnit(text, unit);
    assert.equal(next, canonical, `${unit} round trip changed ${canonical} to ${next} (${text})`);
    canonical = next;
  }
});

test('invalid or implausible threshold pace is refused', () => {
  for (const input of ['', '4.30', '0:30', '99:99', 'abc', '100:00']) {
    assert.equal(parseThresholdPaceForUnit(input, 'km'), null, `accepted ${input}`);
  }
  assert.equal(parseThresholdPaceForUnit('7.30', 'mi'), null);
  assert.equal(parseThresholdPaceForUnit('100:00', 'mi'), null);
});
