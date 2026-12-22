// =============================================================================
// EXERCISE PR LABEL (roadmap §25 / EX1-EX2 support)
//
// `exerciseStats` holds canonical kilograms (ST6). The library and the picker
// share this one label, so a pound athlete cannot see "100lbs PR" for a 100 kg
// maximum on either surface.
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { bestE1rmLabel } from '../js/exercises/pr-label.js';

test('a kilogram athlete reads the stored maximum with one unit', () => {
  const state = { settings: { weightUnit: 'kg' }, exerciseStats: { back_squat: { allTimeMax: 140 } } };
  assert.equal(bestE1rmLabel(state, 'Back Squat'), '140kg PR');
});

test('a pound athlete reads a converted maximum', () => {
  const state = { settings: { weightUnit: 'lbs' }, exerciseStats: { back_squat: { legacyMax: 100 } } };
  assert.equal(bestE1rmLabel(state, 'Back Squat'), '220lbs PR');
});

test('a catalogue alias reads the canonical stat', () => {
  const state = { settings: { weightUnit: 'kg' }, exerciseStats: { barbell_bench_press: { allTimeMax: 100 } } };
  assert.equal(bestE1rmLabel(state, 'Bench Press'), '100kg PR');
});

test('a lift with no record gets no badge', () => {
  const state = { settings: { weightUnit: 'kg' }, exerciseStats: {} };
  assert.equal(bestE1rmLabel(state, 'Back Squat'), '');
});

test('a bodyweight or non-e1RM movement never claims a load PR', () => {
  const state = { settings: { weightUnit: 'kg' }, exerciseStats: { 'pull_ups': { allTimeMax: 100 } } };
  assert.equal(bestE1rmLabel(state, 'Pull-Ups'), '');
});
