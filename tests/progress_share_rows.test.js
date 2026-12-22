// =============================================================================
// PROGRESS SHARE ROWS
//
// The share card used to be a hand-written if-chain in analytics.js: a new band
// was silently left out of the image. The row map now lives with the card, and
// every section is either mapped or explicitly excluded.
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NO_SHARE_BANDS, progressShareRows } from '../js/analytics/share-card.js';
import { buildProgressDashboard } from '../js/analytics/progress-dashboard.js';
import { PROGRESS_SECTION_IDS } from '../js/analytics/progress-sections.js';

const TODAY = '2026-11-29';
const done = (w, r = 5) => ({ c: true, w: String(w), r: String(r) });

function state(overrides = {}) {
  return {
    settings: { weightUnit: 'kg', distanceUnit: 'km', modules: { running: true, fasting: true } },
    weeks: {
      '1': {
        dates: { mon: '2026-11-23', tue: '2026-11-24' },
        lifts: {
          mon: { 'Bench Press': [done(100), done(105)] },
          tue: { 'Back Squat': [done(140)] },
        },
        gymRpe: { mon: 7, tue: 8 },
        gymStats: { mon: { time: '60:00' }, tue: { time: '45:00' } },
        runs: { tue: { dist: '6.0', time: '29:00' } },
        runSessions: { tue: [{ sessionId: 'r1', dist: '6.0', time: '29:00', type: 'run', source: 'gps', rpe: 7 }] },
      },
      '2': {
        dates: { mon: '2026-11-20' },
        lifts: { mon: { 'Bench Press': [done(102.5)], Deadlift: [done(180)] } },
        gymRpe: { mon: 8 },
        gymStats: { mon: { time: '50:00' } },
      },
    },
    bodyWeightLog: [{ date: '2026-11-22', weight: 79.2 }],
    wellnessLog: [{ date: TODAY, sleep: 7.5, mood: 4, soreness: 2 }],
    fastingSession: {
      active: false,
      goal: 16,
      history: [{ startTime: '2026-11-21T02:00:00Z', endTime: '2026-11-21T19:00:00Z', durationHours: 17, goalHours: 16 }],
    },
    ...overrides,
  };
}

test('every section is mapped or explicitly excluded', () => {
  const fixture = state();
  const dashboard = buildProgressDashboard(fixture, { todayISO: TODAY });
  const rows = progressShareRows(dashboard, fixture);
  const ids = rows.map((row) => row.bandId);
  for (const id of PROGRESS_SECTION_IDS) {
    assert.ok(
      NO_SHARE_BANDS.has(id) || ids.includes(id),
      `${id} is neither on the share card nor in NO_SHARE_BANDS`,
    );
  }
  // A today-scoped read and a row of destinations never enter a ranged image.
  assert.equal(ids.includes('readiness'), false);
  assert.equal(ids.includes('reviews'), false);
});

test('rows carry real values, never undefined or NaN', () => {
  const fixture = state();
  const dashboard = buildProgressDashboard(fixture, { todayISO: TODAY });
  const rows = progressShareRows(dashboard, fixture);
  assert.ok(rows.length >= 6);
  for (const row of rows) {
    assert.ok(row.value, `${row.bandId} has no value`);
    assert.doesNotMatch(row.value, /undefined|NaN/);
    assert.doesNotMatch(row.note || '', /undefined|NaN/);
  }
});

test('a period with no data contributes no row instead of a fabricated zero', () => {
  const empty = buildProgressDashboard({ settings: {}, weeks: {} }, { todayISO: TODAY });
  assert.deepEqual(progressShareRows(empty, { settings: {} }), []);
});

test('the body row converts canonical kilograms into the athlete unit', () => {
  const fixture = state({ settings: { weightUnit: 'lbs', distanceUnit: 'mi', modules: { running: true, fasting: true } } });
  const dashboard = buildProgressDashboard(fixture, { todayISO: TODAY });
  const rows = progressShareRows(dashboard, fixture);
  const body = rows.find((row) => row.bandId === 'body');
  assert.match(body.value, /lb$/);
  const run = rows.find((row) => row.bandId === 'endurance');
  assert.match(run.value, /mi run$/);
});
