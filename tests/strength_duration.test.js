import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  formatStrengthDuration,
  parseStrengthDurationMinutes,
  parseStrengthDurationSeconds,
} from '../js/strength/duration.js';

test('strength duration preserves legacy plain-minute records', () => {
  assert.equal(parseStrengthDurationSeconds('60'), 3600);
  assert.equal(parseStrengthDurationMinutes('45'), 45);
});

test('strength duration accepts modern M:SS and H:MM:SS values', () => {
  assert.equal(parseStrengthDurationSeconds('45:30'), 2730);
  assert.equal(parseStrengthDurationSeconds('1:05:30'), 3930);
});

test('strength duration rejects malformed and negative values', () => {
  assert.equal(parseStrengthDurationSeconds('nope'), 0);
  assert.equal(parseStrengthDurationSeconds('-5'), 0);
  assert.equal(parseStrengthDurationSeconds('1:2:3:4'), 0);
});

test('strength duration formats totals for compact analytics', () => {
  assert.equal(formatStrengthDuration(2700), '45m');
  assert.equal(formatStrengthDuration(7530), '2h 5m');
});

import { formatDurationLong, formatSessionDuration } from '../js/strength/duration.js';

test('a session duration is readable prose, not an unlabelled number', () => {
  assert.equal(formatDurationLong(0), '');
  assert.equal(formatDurationLong(30), '30 s');
  assert.equal(formatDurationLong(60), '1 min');
  assert.equal(formatDurationLong(90), '2 min');
  assert.equal(formatDurationLong(2700), '45 min');
  assert.equal(formatDurationLong(3600), '1 hr');
  assert.equal(formatDurationLong(5400), '1 hr 30 min');
  assert.equal(formatDurationLong(7530), '2 hr 6 min');
});

test('stored strength durations are parsed before they are labelled', () => {
  assert.equal(formatSessionDuration(''), '');
  assert.equal(formatSessionDuration('0'), '');
  assert.equal(formatSessionDuration('58'), '58 min');
  assert.equal(formatSessionDuration('58:30'), '59 min');
  assert.equal(formatSessionDuration('1:05:30'), '1 hr 6 min');
  assert.equal(formatSessionDuration('nope'), '');
});
