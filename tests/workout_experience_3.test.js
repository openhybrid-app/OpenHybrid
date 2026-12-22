// @ts-check
// Workout Experience 3.0 — finish review reuses the canonical History detail
// without persisting anything, and clearly marks provisional values.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildFinishPreviewState, buildFinishReviewHTML } from '../js/workout/finish-review.js';

function fixture() {
  return {
    currentWeek: '2',
    activeProgramId: 'hybrid_engine',
    activeActivationId: 'a1',
    settings: { sex: 'male', weightUnit: 'kg', distanceUnit: 'km' },
    weeks: {
      '1': {
        activationId: 'a1', programId: 'hybrid_engine',
        dates: { mon: '2026-12-07' },
        lifts: { mon: { 'Bench Press': [{ c: true, w: '100', r: '5', rir: 2 }] } },
      },
      '2': {
        activationId: 'a1', programId: 'hybrid_engine',
        dates: { mon: '2026-12-14' },
        sessionStatus: { mon: 'in_progress' },
        lifts: {
          mon: {
            'Bench Press': [
              { c: true, w: '105', r: '5', rir: 1, completedAt: 1 },
              { c: true, w: '105', r: '5', rir: 2, completedAt: 2 },
              { w: '105', r: '5', c: false },
            ],
            'Row': [{ c: true, w: '60', r: '8', rir: 3 }],
          },
        },
        gymStats: { mon: { time: '12:00' } },
      },
    },
  };
}

test('preview state overrides notes/duration/RPE on a copy without mutating live state', () => {
  const state = fixture();
  const before = JSON.stringify(state);
  const preview = buildFinishPreviewState(state, '2', 'mon', {
    notes: 'felt strong', duration: '42:00', gymRpe: '7.5',
  });
  assert.equal(JSON.stringify(state), before, 'live draft state must not be mutated');
  assert.equal(preview.weeks['2'].notes.mon, 'felt strong');
  assert.equal(preview.weeks['2'].gymStats.mon.time, '42:00');
  assert.equal(preview.weeks['2'].gymRpe.mon, '7.5');
  assert.equal(state.weeks['2'].sessionStatus.mon, 'in_progress');
  assert.equal(state.weeks['2'].sessionSummary, undefined, 'preview never creates completion summary');
});

test('finish review reuses canonical recap with records, breakdown, RIR, map and notes', () => {
  const state = fixture();
  const built = buildFinishReviewHTML(state, {
    weekKey: '2', day: 'mon', title: 'Upper A', tab: 'summary',
    overrides: { notes: 'provisional note', duration: '42:00' },
  });
  assert.match(built.html, /Workout preview · not saved yet/);
  assert.match(built.html, /Preview only/);
  assert.match(built.html, /Upper A/);
  assert.match(built.html, /Summary/);
  assert.match(built.html, /Breakdown/);
  assert.match(built.html, />Lifts</);
  assert.match(built.html, /Bench Press/);
  assert.match(built.html, /provisional note/);
  assert.match(built.html, /Muscle map/);
  assert.doesNotMatch(built.html, /share-activity|share-workout-card|Share workout/);

  const breakdown = buildFinishReviewHTML(state, {
    weekKey: '2', day: 'mon', title: 'Upper A', tab: 'breakdown',
  });
  assert.match(breakdown.html, /Every set/);
  assert.match(breakdown.html, /RIR 1/);
  assert.match(breakdown.html, /RIR 3/);
  assert.match(breakdown.html, /Muscle focus/);
});

test('empty draft preview explains there is nothing to finish instead of fabricating data', () => {
  const state = fixture();
  state.weeks['2'].lifts.mon = { 'Bench Press': [{ w: '', r: '', c: false }] };
  state.weeks['2'].gymStats = {};
  const built = buildFinishReviewHTML(state, { weekKey: '2', day: 'mon', title: 'Upper A' });
  assert.equal(built.recap.empty, true);
  assert.match(built.html, /Nothing logged yet/);
  assert.doesNotMatch(built.html, /personal record|Muscle map/);
});
