// =============================================================================
// SETTINGS NUMERIC INPUT HELPERS (Settings 4.0)
//
// Direct keyboard entry must accept decimal/comma drafts, convert units once,
// reject incomplete or invalid drafts (never silently writing zero) and keep
// ft/in height input lossless to canonical centimetres.
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cmToInches, formatGroupedInteger, formatHeightFeetInches, formatHeightInput,
  formatNumberInput, formatRestDuration, inchesToCm, parseClockTime, parseGroupedInteger,
  parseHeightInput, parseNumericInput, parseRestInput,
} from '../js/settings/numeric.js';

test('number formatting trims noise and keeps an empty draft empty', () => {
  assert.equal(formatNumberInput(null), '');
  assert.equal(formatNumberInput(''), '');
  assert.equal(formatNumberInput(undefined), '');
  assert.equal(formatNumberInput(2.5, 2), '2.5');
  assert.equal(formatNumberInput(2, 2), '2');
  assert.equal(formatNumberInput(78.4, 1), '78.4');
  assert.equal(formatNumberInput(2.345, 2), '2.35');
  assert.equal(formatNumberInput(-0.0001, 2), '0');
});

test('direct numeric parsing accepts decimal comma, grouped integers and unit suffixes', () => {
  assert.deepEqual(parseNumericInput('175', { min: 50, max: 300, decimals: 2 }), { ok: true, value: 175 });
  assert.deepEqual(parseNumericInput('175,5', { min: 50, max: 300, decimals: 2 }), { ok: true, value: 175.5 });
  assert.deepEqual(parseNumericInput('175.25 kg', { min: 0, max: 500, decimals: 2, unit: 'kg' }), { ok: true, value: 175.25 });
  assert.deepEqual(parseNumericInput('12,500', { integer: true, min: 0, max: 50000 }), { ok: true, value: 12500 });
  assert.deepEqual(parseNumericInput('1,234,567', { min: 0, max: 2000000, decimals: 0 }), { ok: true, value: 1234567 });
  assert.deepEqual(parseNumericInput('  −0.5 ', { min: -2, max: 2, decimals: 2 }), { ok: true, value: -0.5 });
});

test('empty, incomplete and invalid drafts never become zero', () => {
  for (const raw of ['', '   ']) {
    const parsed = parseNumericInput(raw, { min: 0, max: 100 });
    assert.equal(parsed.ok, false);
    assert.equal(parsed.empty, true);
  }
  for (const raw of ['-', '.', ',', '12.', '12,', 'abc', '12 34', '1.2.3', '--4']) {
    const parsed = parseNumericInput(raw, { min: 0, max: 100 });
    assert.equal(parsed.ok, false, `${raw} must be refused`);
    assert.equal(parsed.empty, undefined);
    assert.ok(parsed.error);
  }
});

test('range, integer and decimal limits produce readable inline messages', () => {
  assert.match(parseNumericInput('10', { min: 1000, max: 50000, integer: true, unit: 'steps' }).error, /whole number/);
  assert.match(parseNumericInput('1.5', { integer: true }).error, /whole number/);
  assert.match(parseNumericInput('12.345', { decimals: 2 }).error, /at most 2 decimal places/);
  assert.match(parseNumericInput('1.55', { decimals: 1 }).error, /at most 1 decimal place\./);
  assert.match(parseNumericInput('5', { min: 10, max: 20, unit: 'kg' }).error, /between 10 kg and 20 kg/);
  assert.match(parseNumericInput('5', { min: 10 }).error, /at least 10/);
  assert.match(parseNumericInput('25', { max: 20 }).error, /up to 20/);
});

test('grouped integer fields preserve thousands and reject partial drafts', () => {
  assert.equal(formatGroupedInteger(12500), '12,500');
  assert.equal(formatGroupedInteger('bad'), '');
  assert.deepEqual(parseGroupedInteger('12,500', { min: 1000, max: 50000 }), { ok: true, value: 12500 });
  assert.deepEqual(parseGroupedInteger('12500', { min: 1000, max: 50000 }), { ok: true, value: 12500 });
  assert.match(parseGroupedInteger('10', { min: 1000, max: 50000 }).error, /between 1,000 and 50,000/);
  assert.match(parseGroupedInteger('12.5', { min: 0, max: 50000 }).error, /whole number/);
  assert.match(parseGroupedInteger('', { min: 0, max: 50000 }).error, /whole number/);
  assert.match(parseGroupedInteger('5', { min: 10 }).error, /at least/);
});

test('height parsing supports metric, plain inches and feet/inches', () => {
  assert.deepEqual(parseHeightInput('175', 'cm'), { ok: true, value: 175 });
  assert.deepEqual(parseHeightInput('175,5 cm', 'cm'), { ok: true, value: 175.5 });
  assert.match(parseHeightInput('12', 'cm').error, /between 50 cm and 300 cm/);
  assert.match(parseHeightInput('175.55', 'cm').error, /decimal place/);
  assert.match(parseHeightInput('', 'cm').error, /Enter a height/);

  // Plain inches (70 in -> 177.8 cm) and explicit feet/inches (5'10" -> 177.8 cm).
  assert.deepEqual(parseHeightInput('70', 'in'), { ok: true, value: 177.8 });
  assert.deepEqual(parseHeightInput('70 in', 'in'), { ok: true, value: 177.8 });
  assert.deepEqual(parseHeightInput('5\'10"', 'in'), { ok: true, value: 177.8 });
  assert.deepEqual(parseHeightInput('5 ft 10 in', 'in'), { ok: true, value: 177.8 });
  assert.deepEqual(parseHeightInput('5ft10', 'in'), { ok: true, value: 177.8 });
  assert.match(parseHeightInput('5\'12"', 'in').error, /inches under 12/);
  assert.match(parseHeightInput('10', 'in').error, /between 20 in and 118 in/);
  assert.match(parseHeightInput('200', 'in').error, /between 20 in and 118 in/);
});

test('height formatting and canonical conversion are stable for display units', () => {
  assert.equal(formatHeightInput(175, 'cm'), '175');
  assert.equal(formatHeightInput(175.5, 'cm'), '175.5');
  assert.equal(formatHeightInput(177.8, 'in'), '70');
  assert.equal(formatHeightInput(175, 'in'), '68.9');
  assert.equal(formatHeightInput(null, 'cm'), '');
  assert.equal(formatHeightInput('bad', 'in'), '');
  assert.equal(formatHeightFeetInches(177.8), '5 ft 10 in');
  assert.equal(inchesToCm(70), 177.8);
  assert.equal(cmToInches(177.8), 70);
  assert.equal(inchesToCm(cmToInches(177.8)), 177.8);
});


test('rest durations validate minutes:seconds without silently clamping typos', () => {
  assert.equal(formatRestDuration(0), '0:00');
  assert.equal(formatRestDuration(45), '0:45');
  assert.equal(formatRestDuration(180), '3:00');
  assert.equal(formatRestDuration(255), '4:15');
  assert.deepEqual(parseRestInput('2:30'), { ok: true, seconds: 150 });
  assert.deepEqual(parseRestInput('0:45'), { ok: true, seconds: 45 });
  assert.deepEqual(parseRestInput('150'), { ok: true, seconds: 150 });
  assert.deepEqual(parseRestInput('0:00', { allowZero: true }), { ok: true, seconds: 0 });
  assert.match(parseRestInput('2:75').error, /Seconds must be 00–59/);
  assert.match(parseRestInput('0:15').error, /Enter 0:30–10:00/);
  assert.match(parseRestInput('11:00').error, /Enter 0:30–10:00/);
  assert.match(parseRestInput('abc').error, /minutes:seconds/);
  assert.match(parseRestInput('-1:00').error, /rest duration/);
  assert.equal(parseRestInput('').empty, true);
  assert.match(parseRestInput('0:00').error, /Enter 0:30–10:00/);
});

test('clock times accept only valid 24-hour HH:MM values', () => {
  assert.deepEqual(parseClockTime('07:30'), { ok: true, value: { hour: 7, minute: 30 } });
  assert.deepEqual(parseClockTime('23:59'), { ok: true, value: { hour: 23, minute: 59 } });
  assert.deepEqual(parseClockTime('00:00'), { ok: true, value: { hour: 0, minute: 0 } });
  assert.equal(parseClockTime('').ok, false);
  assert.equal(parseClockTime('24:00').ok, false);
  assert.equal(parseClockTime('12:60').ok, false);
  assert.equal(parseClockTime('half past').ok, false);
});
