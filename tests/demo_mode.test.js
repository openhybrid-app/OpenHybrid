// =============================================================================
// PUBLIC DEMO DATASET + ISOLATION CONTRACTS
// =============================================================================
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  buildDemoState, buildDemoRouteRecords, stripDemoGeneratorMeta,
  DEMO_PROGRAM_ID, DEMO_ACTIVATION_ID, DEMO_ATHLETE_NAME,
} from '../js/demo/dataset.js';
import { isDemoLocation } from '../js/demo/isolation.js';
import { resolveExercise } from '../js/exercises/catalog.js';
import { validateImport } from '../js/state/import-validate.js';
import { migrateState, CURRENT_SCHEMA_VERSION } from '../js/state/migrations.js';
import { addDaysISO, localDayKey, todayKey } from '../js/dates.js';
import { scanText } from '../scripts/lib/privacy-scan.mjs';

const CLOCK = new Date('2026-12-23T09:00:00+11:00');
const TZ = 'Australia/Sydney';

function fixture(options = {}) {
  return buildDemoState({ now: CLOCK, tz: TZ, ...options });
}

test('demo route detection recognises the clean shareable path only', () => {
  assert.equal(isDemoLocation({ pathname: '/demo' }), true);
  assert.equal(isDemoLocation({ pathname: '/demo/' }), true);
  assert.equal(isDemoLocation({ pathname: '/demo.html' }), true);
  assert.equal(isDemoLocation({ pathname: '/' }), false);
  assert.equal(isDemoLocation({ pathname: '/index.html' }), false);
  assert.equal(isDemoLocation({ pathname: '/demolition' }), false);
});

test('demo dataset is deterministic for a fixed day and fully synthetic', () => {
  const a = fixture();
  const b = fixture();
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  const raw = JSON.stringify(a);
  assert.deepEqual(scanText(raw), [], 'demo state must not expose personal paths or identifiers');
  assert.equal(a.settings.name, DEMO_ATHLETE_NAME);
  assert.equal(a.settings.onboardingComplete, true);
  assert.equal(a.settings.sex, 'female');
  assert.ok(a.schemaVersion === CURRENT_SCHEMA_VERSION);
});

test('demo history is relative to today, populated and coherent', () => {
  const state = fixture();
  const today = todayKey(TZ, CLOCK);
  const monday = '2026-12-21';
  assert.equal(state.currentWeek, '13');
  assert.equal(state.activeProgramId, DEMO_PROGRAM_ID);
  assert.equal(state.activeActivationId, DEMO_ACTIVATION_ID);
  assert.equal(state.weeks['13'].dates.mon, monday);
  assert.equal(state.weeks['13'].dates.wed, today);

  const weekKeys = Object.keys(state.weeks);
  const archived = weekKeys.filter((key) => key.startsWith('arch:'));
  assert.equal(weekKeys.filter((key) => /^\d+$/.test(key)).length, 13);
  assert.equal(archived.length, 3);
  assert.ok(state.activations.some((item) => item.status === 'active' && item.id === DEMO_ACTIVATION_ID));
  assert.ok(state.activations.some((item) => item.status === 'paused' && item.id !== DEMO_ACTIVATION_ID));

  // Earlier days this week are finished; today's session is deliberately open
  // and future days are planned blank rows (no fabricated completion).
  assert.equal(state.weeks['13'].sessionStatus.mon, 'finished');
  assert.equal(state.weeks['13'].sessionStatus.tue, 'finished');
  assert.equal(state.weeks['13'].sessionStatus.wed, undefined);
  const todaySets = Object.values(state.weeks['13'].lifts.wed || {}).flat();
  assert.ok(todaySets.length > 0);
  assert.equal(todaySets.every((set) => set.c === false), true);

  // Completed history has an earned mix of warm-ups, working sets, effort and
  // runs; warm-ups remain excluded from working volume by shape.
  const allSets = [];
  for (const [key, week] of Object.entries(state.weeks)) {
    if (!/^\d+$/.test(key) || Number(key) >= 13) continue;
    for (const day of Object.values(week.lifts || {})) {
      for (const sets of Object.values(day || {})) allSets.push(...sets);
    }
  }
  assert.ok(allSets.some((set) => set.type === 'W'), 'history includes warm-up rows');
  assert.ok(allSets.some((set) => set.c === true && set.rir != null), 'working sets carry effort ratings');
  assert.ok(allSets.some((set) => set.failure === true), 'history includes occasional hard/failed sets');

  const runs = Object.values(state.weeks).flatMap((week) =>
    Object.values(week.runSessions || {}).flat());
  assert.ok(runs.length >= 24, `expected many runs, got ${runs.length}`);
  assert.ok(runs.every((run) => /^\d+\.\d\d$/.test(run.dist) && /^(?:\d+:)?\d+:\d\d$/.test(run.time)));
  assert.ok(runs.some((run) => run.avgHR && run.maxHR && run.splits.length > 0));

  assert.ok(state.bodyWeightLog.length >= 20);
  assert.ok(state.bodyMeasurements.length >= 3);
  assert.ok(state.wellnessLog.length >= 20);
  assert.ok(state.healthConnect.hrv.length >= 30);
  assert.ok(state.healthConnect.hrv.every((row) => /simulated/i.test(row.source)));
  assert.equal(state.garmin.connected, false);
  assert.equal(state.healthConnect.connected, false);
  assert.ok(state.manualActivities.length >= 3);
  assert.ok(state.routines.length >= 3);
  assert.ok(state.customPrograms.length >= 2);
  assert.ok(state.routines.every((routine) => routine.days && routine.prescriptions));

  // No future dated history.
  for (const entry of state.bodyWeightLog) assert.ok(entry.date <= today);
  for (const entry of state.bodyMeasurements) assert.ok(entry.date <= today);
  for (const entry of state.manualActivities) assert.ok(entry.localDate <= today);
});

test('every demo programme exercise resolves through the real catalogue', () => {
  const state = fixture();
  const program = state.customPrograms.find((entry) => entry.id === DEMO_PROGRAM_ID);
  assert.ok(program);
  for (const day of Object.values(program.days)) {
    for (const name of day.lifts || []) {
      assert.ok(resolveExercise(name), `unresolved exercise: ${name}`);
    }
  }
  for (const week of Object.values(state.weeks)) {
    for (const day of Object.values(week.lifts || {})) {
      for (const name of Object.keys(day || {})) assert.ok(resolveExercise(name), `unresolved set key: ${name}`);
    }
  }
});

test('demo dataset passes import validation and current migration without changes', () => {
  const state = fixture();
  const checked = validateImport(state, { currentSchemaVersion: CURRENT_SCHEMA_VERSION });
  assert.equal(checked.ok, true, checked.reason || 'validation failed');
  const clone = JSON.parse(JSON.stringify(stripDemoGeneratorMeta(state)));
  migrateState(clone);
  assert.equal(clone.schemaVersion, CURRENT_SCHEMA_VERSION);
});

test('demo GPS routes are bounded, unique and linked to real sample sessions', () => {
  const state = fixture();
  const routes = buildDemoRouteRecords(state);
  assert.ok(routes.length >= 24);
  const ids = new Set(routes.map((route) => route.id));
  assert.equal(ids.size, routes.length);
  const sessionIds = new Set(
    Object.values(state.weeks).flatMap((week) =>
      Object.values(week.runSessions || {}).flat().map((run) => run.sessionId)),
  );
  for (const route of routes) {
    assert.equal(route.id, `route:${route.sessionId}`);
    assert.ok(sessionIds.has(route.sessionId));
    assert.ok(route.coordinates.length >= 20);
    for (const [lat, lng] of route.coordinates) {
      assert.ok(Number.isFinite(lat) && lat >= -90 && lat <= 90);
      assert.ok(Number.isFinite(lng) && lng >= -180 && lng <= 180);
    }
    assert.ok(route.startTs > 0 && route.updatedTs >= route.startTs);
  }
});

test('photo metadata is generated only when synthetic blobs were seeded', () => {
  const without = fixture();
  assert.deepEqual(without.progressPhotos, []);
  const date = addDaysISO(localDayKey(CLOCK, TZ), -7);
  const withPhotos = fixture({ photos: [{ date, note: 'demo', width: 360, height: 480, bytes: 1234, updatedAt: 1 }] });
  assert.equal(withPhotos.progressPhotos.length, 1);
  assert.equal(withPhotos.progressPhotos[0].id, `photo:${date}`);
  assert.equal(withPhotos.progressPhotos[0].bytes, 1234);
});

test('demo dates remain relevant on a different day', () => {
  const nextWeek = buildDemoState({ now: new Date('2026-12-30T09:00:00+11:00'), tz: TZ });
  assert.equal(nextWeek.weeks['13'].dates.wed, '2026-12-30');
  assert.equal(nextWeek._demoMeta.generatedForDate, '2026-12-30');
  assert.equal(nextWeek.currentWeek, '13');
});
