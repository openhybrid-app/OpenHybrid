// =============================================================================
// CONNECTED ATHLETE UX REDESIGN — regression contracts
//
// Presentation was rebuilt around Studio/Home/Train/Progress language. These
// tests guard the information architecture, human-language mapping, concise
// Connected services entry, chart series and the usual-week comparison window.
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  SETTINGS_PAGES, SETTINGS_SUBPAGES, settingsPageForRoute, settingsPageById,
} from '../js/settings/registry.js';
import {
  SETTINGS_CATEGORY_BY_PAGE, settingsCategoryForPage,
} from '../js/settings/categories.js';
import { destinationById, SETTINGS_SUBPAGE_DESTINATIONS } from '../js/navigation/destinations.js';
import {
  renderConnectedServicesBody, renderGarminDetailBody, renderHealthConnectDetailBody,
  renderActivityMatchingBody,
} from '../js/health/connected-services-view.js';
import { humanBaselineState, buildRecoveryBrief, practicalSentence } from '../js/analytics/recovery-overview-model.js';
import { buildReadinessSnapshot } from '../js/analytics/readiness.js';
import { buildHybridTrainingLoad } from '../js/metrics/hybrid-load.js';
import { buildUxFixture } from '../scripts/lib/ux-redesign-fixture.mjs';

test('provider and matching detail pages are declared subpages, not extra category leaves', () => {
  const pageIds = SETTINGS_PAGES.map((page) => page.id);
  const subIds = SETTINGS_SUBPAGES.map((page) => page.id);
  for (const id of ['connections.garmin', 'connections.health-connect', 'connections.matching']) {
    assert.ok(subIds.includes(id), `${id} is a declared subpage`);
    assert.equal(pageIds.includes(id), false, `${id} does not appear as a top-level leaf`);
    assert.equal(settingsPageById(id)?.id, id);
    assert.ok(!Object.hasOwn(SETTINGS_CATEGORY_BY_PAGE, id));
    assert.equal(settingsCategoryForPage(id) ?? null, null);
    const destination = destinationById(SETTINGS_SUBPAGE_DESTINATIONS[id]);
    assert.ok(destination, `${id} has a destination`);
    assert.equal(destination.parent, 'settings/connections.integrations');
    assert.equal(destination.module, 'health');
  }
  assert.equal(settingsPageForRoute('garmin')?.id, 'connections.garmin');
  assert.equal(settingsPageForRoute('health-connect')?.id, 'connections.health-connect');
  assert.equal(settingsPageForRoute('activity-matching')?.id, 'connections.matching');
});

test('human baseline language is plain, names stale/conflicting states and avoids ordinal percentages', () => {
  const day = '2026-12-16';
  assert.equal(humanBaselineState({
    metric: 'hrv', status: 'sustained', favourable: false, sustained: true, sustainedCount: 3,
    current: { value: 45, date: day },
  }, day), 'Below usual for 3 days');
  assert.equal(humanBaselineState({
    metric: 'soreness', status: 'meaningful', favourable: false, sustained: false,
    current: { value: 4, date: day },
  }, day), 'More sore than usual');
  const sore = humanBaselineState({ metric: 'soreness', status: 'meaningful', favourable: false, current: { value: 4, date: day } }, day);
  assert.equal(/%/.test(sore), false, 'subjective ordinal states never show a percentage');
  assert.equal(humanBaselineState({ metric: 'sleepHours', status: 'conflicting', current: { value: 5.9, date: day } }, day), 'Garmin and Health Connect disagree');
  assert.equal(humanBaselineState({ metric: 'hrv', status: 'stale', current: { value: 60, date: '2026-12-11' } }, day), 'Last reading 5 days ago');
  assert.equal(humanBaselineState({ metric: 'hrv', status: 'insufficient', current: { value: 60, date: day } }, day), 'Still learning your usual range');
  assert.ok(practicalSentence(null).length > 0);
});

test('recovery brief summarises normal and reduced states with a trend and practical sentence', () => {
  const normal = buildUxFixture('normal');
  const normalBrief = buildRecoveryBrief(buildReadinessSnapshot(normal, { todayISO: '2026-12-16' }), normal, { todayISO: '2026-12-16' });
  assert.equal(normalBrief.supported, true);
  assert.ok(normalBrief.score >= 70);
  assert.match(normalBrief.sentence, /train as planned/i);
  assert.match(normalBrief.summaryLine, /within your usual range/i);
  assert.ok(normalBrief.rows.some((row) => row.entity === 'recovery.hrv' && row.spark));
  assert.ok(normalBrief.trend.points.length >= 2);
  assert.ok(normalBrief.trend.sparkPath);

  const reduced = buildUxFixture('reduced');
  const reducedBrief = buildRecoveryBrief(buildReadinessSnapshot(reduced, { todayISO: '2026-12-16' }), reduced, { todayISO: '2026-12-16' });
  assert.equal(reducedBrief.supported, true);
  assert.ok(reducedBrief.score < 55);
  assert.match(reducedBrief.sentence, /planned volume|lower end of the rep range/i);
  assert.ok(reducedBrief.changes.some((change) => change.label === 'HRV' && /Below usual for 3 days/.test(change.line)));
  assert.doesNotMatch(JSON.stringify(reducedBrief.rows.map((row) => row.stateText)), /Limiting|High evidence|Practical implications/);

  const noWearable = buildUxFixture('nowearable');
  const emptyBrief = buildRecoveryBrief(buildReadinessSnapshot(noWearable, { todayISO: '2026-12-16' }), noWearable, { todayISO: '2026-12-16' });
  assert.equal(emptyBrief.dataAvailability.hasNonLoadSignal, false);
  assert.equal(emptyBrief.supported, false);

  const stale = buildUxFixture('stale');
  const staleBrief = buildRecoveryBrief(buildReadinessSnapshot(stale, { todayISO: '2026-12-16' }), stale, { todayISO: '2026-12-16' });
  assert.equal(staleBrief.dataAvailability.hasNonLoadSignal, false);
  assert.equal(staleBrief.dataAvailability.stale, true, 'old wearable readings are stale, not empty');
  assert.equal(staleBrief.status, 'Not up to date');
  assert.equal(staleBrief.supported, false);
  assert.ok(staleBrief.rows.length > 0, 'stale rows remain available for drilldown');
});

test('training load exposes chart series and compares the recent week with the previous four weeks', () => {
  const state = buildUxFixture('normal');
  const load = buildHybridTrainingLoad(state, { todayISO: '2026-12-16' });
  assert.equal(load.hasData, true);
  assert.equal(load.series.daily7.length, 7);
  assert.equal(load.series.weeklyTrend.length, 6);
  assert.ok(load.series.daily7.every((day) => day.date <= '2026-12-16'));
  assert.equal(load.series.weeklyTrend[load.series.weeklyTrend.length - 1].weekStart, '2026-12-14');
  assert.ok(load.series.muscleTrend.length === 4);
  // The comparison baseline excludes the recent 7 days: adding a huge session
  // today must not change the previous-four-week weekly average.
  const withToday = structuredClone(state);
  withToday.weeks['5'].lifts.mon['Back Squat'] = Array.from({ length: 3 }, () => ({ c: true, w: '250', r: '5', rir: '1' }));
  withToday.weeks['5'].gymRpe.mon = '10';
  const before = load.dimensions.density.tolerance.resistance.priorWeekly;
  const after = buildHybridTrainingLoad(withToday, { todayISO: '2026-12-16' }).dimensions.density.tolerance.resistance.priorWeekly;
  assert.equal(after, before, 'today belongs to the recent week, never its own previous-four-week baseline');
});

test('Connected services entry stays concise while detail pages own controls and comparison', () => {
  const state = buildUxFixture('conflict');
  const primary = renderConnectedServicesBody(state);
  assert.match(primary, /data-context="connections\.garmin"/);
  assert.match(primary, /data-context="connections\.health-connect"/);
  assert.match(primary, /data-context="connections\.matching"/);
  assert.match(primary, /data-context="connections\.diagnostics"/);
  assert.equal(primary.includes('data-hc-field='), false);
  assert.equal(primary.includes('garminApiKeyInput'), false);
  const prevWindow = globalThis.window;
  globalThis.window = { ...(prevWindow || {}), HybridGarminBridge: { getAvailabilityStatus: () => 'AVAILABLE' }, HybridHealthBridge: { getAvailabilityStatus: () => 'AVAILABLE' } };
  let garmin;
  try { garmin = renderGarminDetailBody(state); } finally {
    if (prevWindow === undefined) delete globalThis.window; else globalThis.window = prevWindow;
  }
  assert.match(garmin, /data-action="garmin-sync-now"/);
  assert.match(garmin, /data-garmin-sync-toggle="health"/);
  assert.match(garmin, /Available measurements/);
  assert.match(garmin, /data-action="garmin-disconnect"/);
  const hc = renderHealthConnectDetailBody(state);
  assert.equal((hc.match(/data-hc-field=/g) || []).length, 4);
  assert.match(hc, /id="hcSyncNowBtn"/);
  assert.match(hc, /data-action="hc-delete-data"/);
  const match = renderActivityMatchingBody(state);
  assert.match(match, /Garmin Connect/);
  assert.match(match, /OpenHybrid/);
  assert.match(match, /Link to workout/);
  assert.match(match, /Keep separate/);
  assert.match(match, /Ignore/);
  assert.match(match, /2 recordings waiting for your decision/);
});
