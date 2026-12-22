// =============================================================================
// RANGE SUMMARY — "what did this period add up to?"
//
// Sessions are the same strength / run / walk sessions Pulse counts; sets and
// tonnage come from the slot index; duration uses the canonical parsers. Walks
// count as sessions (the app already counts them) but never as runs.
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRangeSummary } from '../js/analytics/range-summary.js';
import { resolveRange } from '../js/analytics/ranges.js';

const done = (w, r = 5) => ({ c: true, w: String(w), r: String(r) });

function state() {
  return {
    weeks: {
      '1': {
        dates: { mon: '2026-11-23', tue: '2026-11-24' },
        lifts: {
          mon: { 'Bench Press': [done(100), done(100), { c: true, w: '60', r: '10', type: 'W' }] },
          tue: { 'Back Squat': [done(140)] },
        },
        gymStats: { mon: { time: '60:00' } },
        runSessions: {
          tue: [
            { sessionId: 'r1', dist: '6.0', time: '29:00', type: 'run', source: 'gps' },
            { sessionId: 'w1', dist: '2.0', time: '30:00', type: 'walk', source: 'gps' },
          ],
        },
      },
      // Dated but outside a 30-day window; still real history.
      'arch:old:1': { dates: { mon: '2026-10-01' }, lifts: { mon: { Deadlift: [done(180)] } } },
    },
  };
}

test('sessions, sets, tonnage and duration add up for the selected window', () => {
  const summary = buildRangeSummary(state(), { range: resolveRange('30d', '2026-11-24') });
  assert.equal(summary.strengthSessions, 2);
  assert.equal(summary.runSessions, 1);
  assert.equal(summary.walkSessions, 1);
  assert.equal(summary.sessions, 4, 'a strength + run + walk day is three sessions');
  assert.equal(summary.activeDays, 2);
  assert.equal(summary.workingSets, 3, 'the warm-up is not a working set');
  assert.equal(summary.volumeKg, 1700);
  // 60 min strength + 29 min run + 30 min walk.
  assert.equal(summary.durationSec, 3600 + 29 * 60 + 30 * 60);
  assert.equal(summary.sessionsWithDuration, 3, 'the squat day has no recorded time');
  assert.equal(summary.durationMissing, 1);
  assert.equal(summary.runKm, 6);
  assert.equal(summary.walkKm, 2);
});

test('the window is date-strict: archived work outside it is not counted', () => {
  const summary = buildRangeSummary(state(), { range: resolveRange('30d', '2026-11-24') });
  assert.equal(summary.workingSets, 3, 'the October deadlift is outside the 30 days');
});

test('All time includes archived dated work, and an unbounded range has no start', () => {
  const summary = buildRangeSummary(state(), { range: resolveRange('all', '2026-11-24') });
  assert.equal(summary.strengthSessions, 3);
  assert.equal(summary.workingSets, 4);
});

test('a warm-up-only day with a saved duration is not a session', () => {
  const warmOnly = {
    weeks: {
      '1': {
        dates: { mon: '2026-11-23' },
        lifts: { mon: { 'Bench Press': [{ c: true, w: '60', r: '10', type: 'W' }] } },
        gymStats: { mon: { time: '20:00' } },
      },
    },
  };
  const summary = buildRangeSummary(warmOnly, { range: resolveRange('30d', '2026-11-23') });
  assert.equal(summary.sessions, 0);
  assert.equal(summary.hasData, false);
});

test('a duration-only imported gym day is a session with no sets', () => {
  const imported = {
    weeks: {
      '1': { dates: { mon: '2026-11-23' }, lifts: {}, gymStats: { mon: { time: '45:00' } } },
    },
  };
  const summary = buildRangeSummary(imported, { range: resolveRange('30d', '2026-11-23') });
  assert.equal(summary.sessions, 1);
  assert.equal(summary.workingSets, 0);
  assert.equal(summary.durationSec, 45 * 60);
});

test('an empty period has no data, so the hub shows no zero row', () => {
  const summary = buildRangeSummary({ weeks: {} }, { range: resolveRange('30d', '2026-11-24') });
  assert.equal(summary.hasData, false);
  assert.equal(summary.sessions, 0);
});
