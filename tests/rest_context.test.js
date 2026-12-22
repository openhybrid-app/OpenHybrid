import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  finalRestNextSetContext,
  formatRestNextSetContext,
  formatRestNextSetTarget,
} from '../js/workout/rest-context.js';

test('next-set context names the exercise, set and existing load × reps', () => {
  assert.equal(formatRestNextSetContext({
    exercise: 'Barbell Bench Press', setLabel: 'S3', mode: 'reps', loadMode: 'weighted',
    weight: '82.5', reps: '5',
  }), 'Next: Barbell Bench Press · S3 · 82.5 kg × 5');
});

test('next-set context keeps the athlete unit', () => {
  assert.equal(formatRestNextSetContext({
    exercise: 'Barbell Bench Press', setLabel: 'S2', loadMode: 'weighted',
    weight: '185', reps: '5', unit: 'lbs',
  }), 'Next: Barbell Bench Press · S2 · 185 lbs × 5');
});

test('a blank target is omitted instead of guessed', () => {
  assert.equal(formatRestNextSetContext({
    exercise: 'Barbell Row', setLabel: 'S2', loadMode: 'weighted', weight: '', reps: '',
  }), 'Next: Barbell Row · S2');
});

test('a warm-up keeps its W label and existing values', () => {
  assert.equal(formatRestNextSetContext({
    exercise: 'Back Squat', setLabel: 'W2', mode: 'reps', loadMode: 'weighted',
    weight: '40', reps: '10',
  }), 'Next: Back Squat · W2 · 40 kg × 10');
});

test('timed work shows load and time without inventing reps', () => {
  assert.equal(formatRestNextSetContext({
    exercise: 'Sled Push', setLabel: 'S1', mode: 'time', loadMode: 'weighted',
    weight: '40', time: '0:30',
  }), 'Next: Sled Push · S1 · 40 kg · 0:30');
});

test('carry/distance work shows load and distance without inventing reps', () => {
  assert.equal(formatRestNextSetContext({
    exercise: 'Farmer Carry', setLabel: 'S2', mode: 'distance', loadMode: 'weighted',
    weight: '32', distance: '40',
  }), 'Next: Farmer Carry · S2 · 32 kg · 40 m');
});

test('bodyweight reps never present effective body mass as an external load', () => {
  assert.equal(formatRestNextSetTarget({
    mode: 'reps', loadMode: 'bodyweight', weight: '80', reps: '8',
  }), 'bodyweight × 8');
});

test('assisted work omits the effective bodyweight-minus-band number', () => {
  assert.equal(formatRestNextSetTarget({
    mode: 'reps', loadMode: 'assisted', weight: '60', reps: '5',
  }), 'assisted × 5');
  assert.equal(formatRestNextSetTarget({
    mode: 'reps', loadMode: 'assisted', assist: '15', reps: '6', unit: 'kg',
  }), 'Assist 15 kg × 6');
  assert.equal(formatRestNextSetTarget({
    mode: 'reps', loadMode: 'assisted', assist: '33.1', reps: '6', unit: 'lbs',
  }), 'Assist 33.1 lbs × 6');
});

test('banded resistance is named as a band load', () => {
  assert.equal(formatRestNextSetTarget({
    mode: 'reps', loadMode: 'banded', weight: '20', reps: '12',
  }), '20 kg band × 12');
});

test('dumbbell basis distinguishes each, per side and total', () => {
  assert.equal(formatRestNextSetTarget({
    mode: 'reps', loadMode: 'weighted', loadBasis: 'each', weight: '20', reps: '10',
  }), '20 kg each × 10');
  assert.equal(formatRestNextSetTarget({
    mode: 'reps', loadMode: 'weighted', loadBasis: 'per-side', weight: '20', reps: '10',
  }), '20 kg per side × 10');
  assert.equal(formatRestNextSetTarget({
    mode: 'reps', loadMode: 'weighted', loadBasis: 'total', weight: '40', reps: '10',
  }), '40 kg total × 10');
});

test('an ambiguous load mode omits the number rather than guessing', () => {
  assert.equal(formatRestNextSetTarget({
    mode: 'reps', loadMode: '', weight: '60', reps: '8',
  }), '8 reps');
});

test('the final set has a truthful completion cue', () => {
  assert.equal(finalRestNextSetContext(), 'Final set — finish when ready');
  assert.equal(formatRestNextSetContext({}), '');
});
