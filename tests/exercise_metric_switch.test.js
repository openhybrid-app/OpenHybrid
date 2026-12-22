// =============================================================================
// EXERCISE METRIC SWITCHER (T4.3)
//
// Switching the chart metric selects a different field the drilldown model
// already carries. It never re-derives a number, and an unavailable metric falls
// back to the shape's default.
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { buildExerciseDetailModel } from '../js/analytics/exercise-detail.js';

const done = (w, r) => ({ c: true, w: String(w), r: String(r) });

function state() {
  return {
    settings: { weightUnit: 'kg' },
    weeks: {
      '1': { dates: { mon: '2026-11-10' }, lifts: { mon: { 'Back Squat': [done(100, 5), done(100, 5)] } } },
      '2': { dates: { mon: '2026-11-17' }, lifts: { mon: { 'Back Squat': [done(105, 3), done(100, 8)] } } },
    },
  };
}

const NOW = new Date('2026-11-24T12:00:00');

function model(metric) {
  return buildExerciseDetailModel(state(), 'Back Squat', { range: '12w', metric, now: NOW });
}

test('the default chart is still estimated 1RM, and the available metrics are offered', () => {
  const auto = model();
  assert.equal(auto.chart.kind, 'e1rm');
  assert.deepEqual(auto.chart.available, ['e1rm', 'weight', 'volume', 'reps']);
});

test('volume plots the session tonnage, oldest to newest', () => {
  const volume = model('volume');
  assert.equal(volume.chart.kind, 'volume');
  assert.deepEqual(volume.series.map((point) => point.value), [1000, 1115]);
});

test('reps plots total reps, and top load plots the heaviest set', () => {
  assert.deepEqual(model('reps').series.map((point) => point.value), [10, 11]);
  assert.deepEqual(model('weight').series.map((point) => point.value), [100, 105]);
});

test('an unavailable metric falls back to the shape default', () => {
  // A hold/carry lift has no e1RM or volume series; a rep metric cannot apply.
  const holdState = {
    settings: { weightUnit: 'kg' },
    weeks: { '1': { dates: { mon: '2026-11-10' }, lifts: { mon: { 'Plank': [{ c: true, mode: 'time', sec: 60, w: '0' }] } } } },
  };
  const hold = buildExerciseDetailModel(holdState, 'Plank', { range: '12w', metric: 'volume', now: NOW });
  assert.equal(hold.chart.kind, 'time');
  assert.deepEqual(hold.chart.available, ['time', 'weight']);
});

test('the view renders one control per available metric and marks the active one', async () => {
  const dom = new JSDOM('<!doctype html><body><div id="strengthEntityDetail"></div></body>');
  const previous = globalThis.document;
  globalThis.document = dom.window.document;
  try {
    const { renderExerciseDetail, setExerciseMetric } = await import('../js/analytics/views/view-strength-entity.js');
    setExerciseMetric('volume');
    renderExerciseDetail(state(), { name: 'Back Squat' });
    const root = dom.window.document.getElementById('strengthEntityDetail');
    const buttons = [...root.querySelectorAll('[data-exercise-metric]')];
    assert.deepEqual(buttons.map((button) => button.getAttribute('data-exercise-metric')), ['e1rm', 'weight', 'volume', 'reps']);
    const active = buttons.find((button) => button.getAttribute('aria-pressed') === 'true');
    assert.equal(active.getAttribute('data-exercise-metric'), 'volume');
    assert.match(root.textContent, /Session volume/);
  } finally {
    globalThis.document = previous;
  }
});
