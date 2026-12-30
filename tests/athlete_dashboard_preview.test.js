// @ts-check
// =============================================================================
// Athlete Dashboard 0.42 — Phase A preview model contract tests
// -----------------------------------------------------------------------------
// Pure model checks against the deterministic synthetic fixtures and the real
// canonical 0.41.2 owners. This lives with dev tests; the preview code under
// prototype/ is never imported by the shipped app or precached.
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import {
  buildPreviewState, buildLongHistoryState, PREVIEW_TODAY, PREVIEW_TIMEZONE,
} from '../prototype/athlete-dashboard-0.42/fixtures.js';
import {
  buildAthleteDashboard, buildActivityDetail,
} from '../prototype/athlete-dashboard-0.42/dashboard-model.js';
import { setCardVisible, moveCard, orderedCards } from '../js/ui/customize.js';
import { computeRequiredAssets } from '../scripts/gen-precache.mjs';

const options = { todayISO: PREVIEW_TODAY, tz: PREVIEW_TIMEZONE, range: '30d' };

test('mixed week: canonical model reports 1,455 sRPE / 315 min / 6 sessions once', () => {
  const state = buildPreviewState('experienced');
  const before = JSON.stringify(state);
  const model = buildAthleteDashboard(state, options);
  assert.equal(JSON.stringify(state), before, 'dashboard reads never mutate state');

  const last7 = model.today.last7;
  assert.equal(last7.totals.sessionCount, 6);
  assert.equal(last7.totals.ratedSessions, 4);
  assert.equal(last7.totals.unratedSessions, 2);
  assert.equal(last7.totals.totalLoad, 1455);
  assert.equal(last7.totals.totalMinutes, 315);
  assert.equal(last7.metrics.strengthMinutes, 115);
  assert.equal(last7.metrics.conditioningMinutes, 45);
  assert.equal(last7.metrics.runningMinutes, 35);
  assert.equal(last7.metrics.walkingMinutes, 30);
  assert.equal(last7.metrics.motorisedMinutes, 90);
  assert.equal(last7.balance.strengthSharePct + last7.balance.enduranceSharePct, 100);
  assert.equal(model.week.sessions.length, 6);
  assert.equal(model.week.metrics.totalLoad, 1455);
  assert.equal(model.week.label, '21 – 27 December 2026');
  assert.equal(model.week.days.find((day) => day.day === 'sun').status, 'rest');
});

test('Today decision comes from EffectiveDay/Today card; planned Upper A has real facts', () => {
  const model = buildAthleteDashboard(buildPreviewState('experienced'), options);
  assert.equal(model.today.decision.state, 'ready');
  assert.equal(model.today.decision.title, 'Upper A');
  assert.match(model.today.decision.subtitle, /6 exercises/);
  assert.match(model.today.decision.subtitle, /60 min/);
  assert.equal(model.today.decision.primary.action, 'start-today-workout');
  assert.equal(model.today.decision.preview.length, 6);
  const lift = model.today.metrics.find((metric) => metric.kind === 'lift');
  const running = model.today.metrics.find((metric) => metric.kind === 'running');
  assert.equal(lift.valueText, '105');
  assert.equal(lift.unit, 'kg × 5');
  assert.equal(running.valueText, '6.0 km');
  assert.equal(model.today.metrics.some((metric) => metric.id === 'fiveK'), false);
});

test('missing effort is unknown, not zero: WALK and Enduro carry duration but no load', () => {
  const state = buildPreviewState('experienced');
  const model = buildAthleteDashboard(state, options);
  const walk = model.week.sessions.find((session) => session.activityType === 'walking');
  const enduro = model.week.sessions.find((session) => session.category === 'motorised');
  assert.ok(walk && enduro);
  assert.equal(walk.minutes, 30);
  assert.equal(walk.rated, false);
  assert.equal(walk.load, 0);
  assert.equal(enduro.minutes, 90);
  assert.equal(enduro.rated, false);
  assert.equal(enduro.load, 0);
  assert.equal(enduro.motorised, true);
  assert.equal(enduro.distanceKm, null, 'motorised distance is not human-powered distance');
  assert.equal(enduro.recordedDistanceKm, 38);
});

test('F45 contribution: 360 sRPE once, 45 conditioning min, 0 running min, no fabricated sets', () => {
  const state = buildPreviewState('experienced');
  const detail = buildActivityDetail(state, 'manual:manual_preview_f45_2026-12-22', { tz: PREVIEW_TIMEZONE });
  assert.ok(detail);
  assert.equal(detail.contribution.included, true);
  assert.equal(detail.contribution.metrics.sRpeLoad, 360);
  assert.equal(detail.contribution.metrics.conditioningMinutes, 45);
  assert.equal(detail.contribution.metrics.runningMinutes, 0);
  assert.equal(detail.contribution.metrics.strengthMinutes, 0);
  assert.equal(detail.contribution.confidence, 'moderate');
  assert.ok(detail.contribution.missingEvidence.some((line) => /No sensor recording/.test(line)));
  assert.equal(detail.session.activitySubtypeLabel, 'Hybrid strength + cardio');
});

test('Enduro contribution retains physiology but flags motorised distance limitation', () => {
  const state = buildPreviewState('experienced');
  const model = buildAthleteDashboard(state, options);
  const enduro = model.week.sessions.find((session) => session.category === 'motorised');
  const detail = buildActivityDetail(state, enduro.id, { tz: PREVIEW_TIMEZONE });
  assert.ok(detail);
  assert.equal(detail.contribution.metrics.motorisedMinutes, 90);
  assert.equal(detail.contribution.metrics.runningMinutes, 0);
  assert.equal(detail.contribution.metrics.recordedDistanceM, 38000);
  assert.equal(detail.contribution.metrics.distanceM, null);
  assert.ok(detail.contribution.missingEvidence.some((line) => /Motorised activity/.test(line)));
  assert.equal(detail.session.avgHR, 151);
});

test('readiness uses the one owner; partial/stale/empty never fabricate a score', () => {
  const experienced = buildAthleteDashboard(buildPreviewState('experienced'), options);
  assert.equal(experienced.today.readiness.hasScore, true);
  assert.ok(experienced.today.readiness.score >= 0 && experienced.today.readiness.score <= 100);
  assert.ok(experienced.today.readiness.inputCount >= 3);
  assert.ok(experienced.today.readiness.signals.hrv.valueText);
  assert.equal(experienced.today.readiness.signals.hrv.valueText, '68 ms');

  const partial = buildAthleteDashboard(buildPreviewState('partial'), options);
  assert.equal(partial.today.readiness.hasScore, false);
  assert.equal(partial.today.readiness.baselineBuilding, true);
  assert.equal(partial.today.readiness.score, null);
  assert.equal(partial.today.readiness.signals.hrv.valueText, '');
  assert.match(partial.today.readiness.rows.find((row) => row.id === 'hrv').stateText, /No recent reading/);

  const stale = buildAthleteDashboard(buildPreviewState('stale'), options);
  assert.equal(stale.today.readiness.hasScore, false);
  assert.match(stale.today.readiness.status, /Not up to date/);

  const empty = buildAthleteDashboard(buildPreviewState('empty'), options);
  assert.equal(empty.today.decision.state, 'no_plan');
  assert.equal(empty.today.last7.totals.sessionCount, 0);
  assert.equal(empty.progress.summary.sessionCount, 0);
  assert.equal(empty.progress.bodyweight.latest, null);
  assert.equal(empty.today.bodyweight.latest, null);
  assert.equal(empty.progress.strength.goals.length, 0);
});

test('partial data: missing weigh-ins and one unrated F45 stay honest', () => {
  const model = buildAthleteDashboard(buildPreviewState('partial'), options);
  assert.equal(model.today.bodyweight.latest, null);
  assert.equal(model.progress.bodyweight.latest, null);
  const f45 = model.week.sessions.find((session) => session.activityType === 'functional');
  assert.ok(f45);
  assert.equal(f45.rated, false);
  assert.equal(f45.load, 0);
  assert.equal(model.today.last7.totals.ratedSessions, 3);
  assert.equal(model.today.last7.totals.unratedSessions, 3);
  assert.equal(model.today.last7.totals.totalLoad, 1095);
});

test('progress range + equal-length previous comparison + metric switches', () => {
  const model = buildAthleteDashboard(buildPreviewState('experienced'), options);
  const p = model.progress;
  assert.equal(p.range.id, '30d');
  assert.equal(p.range.days, 30);
  assert.equal(p.previousRange.days, 30);
  assert.equal(p.previousRange.endISO, '2026-11-28');
  assert.equal(p.range.startISO, '2026-11-29');
  assert.equal(p.chartMetrics.load.hasData, true);
  assert.deepEqual(p.chartMetricOrder, ['load', 'lift:barbell_bench_press', 'running']);
  assert.equal(p.chartMetrics['lift:barbell_bench_press'].hasData, true);
  assert.equal(p.chartMetrics.running.hasData, true);
  assert.equal(p.chartMetrics.running.valueText, '24.0 km');
  assert.equal(p.chartMetrics.bench, undefined);
  assert.equal(p.chartMetrics.fiveK, undefined);
  assert.equal(p.strength.goals.length, 6);
  assert.ok(p.strength.goals.some((goal) => goal.goalType === 'actual' && goal.targetReps === 5));
  assert.ok(p.strength.goals.some((goal) => goal.goalType === 'estimated_1rm' && goal.targetE1rm > 0));
  assert.equal(p.balance.hasData, true);
  assert.equal(p.muscle.topMuscles.length > 0, true);
  assert.ok(p.provenance.sources['Manual log'] >= 1);
  assert.ok(p.provenance.sources['Garmin / FIT'] >= 1);
});

test('compact custom week navigation + canonical session ordering', () => {
  const state = buildPreviewState('experienced');
  const previous = buildAthleteDashboard(state, { ...options, selectedWeekStart: '2026-12-14' });
  assert.equal(previous.week.label, '14 – 20 December 2026');
  assert.equal(previous.week.previousWeekStart, '2026-12-07');
  assert.equal(previous.week.nextWeekStart, '2026-12-21');
  assert.equal(previous.week.sessions.length, 5);
  assert.equal(previous.week.days.find((day) => day.day === 'sun').status, 'rest');
});

test('existing settings.ui.home preferences drive preview card layout without new store', () => {
  const state = buildPreviewState('experienced');
  setCardVisible(state.settings, 'home', 'insight', false);
  moveCard(state.settings, 'recentActivity', -1, 'home');
  const model = buildAthleteDashboard(state, options);
  const layout = model.meta.cardLayout;
  assert.equal(layout.includes('insight'), false);
  assert.equal(layout[0], 'weekStrip');
  assert.ok(layout.indexOf('recentActivity') < layout.indexOf('recentPRs'));
  const hidden = new Set(state.settings.ui.home.hidden);
  const ordered = orderedCards('home', state)
    .filter((card) => !hidden.has(card.id))
    .map((card) => card.id);
  assert.deepEqual(layout, ordered);
});

test('long history stays fast enough and read-only (730-day synthetic state)', () => {
  const state = buildLongHistoryState(730);
  const before = JSON.stringify(state);
  const start = performance.now();
  const model = buildAthleteDashboard(state, { todayISO: PREVIEW_TODAY, tz: PREVIEW_TIMEZONE, range: '1y' });
  const elapsed = performance.now() - start;
  assert.equal(JSON.stringify(state), before, 'long-history read does not mutate state');
  assert.ok(model.accounting.sessions.length > 400, 'expected multi-year session history');
  assert.ok(model.progress.summary.sessionCount > 0);
  assert.ok(elapsed < 3000, `dashboard build should stay bounded for multi-year history (was ${Math.round(elapsed)}ms)`);
});

test('preview stays outside the production precache graph and shipped index', () => {
  const assets = computeRequiredAssets();
  assert.equal(assets.some((asset) => asset.includes('prototype/')), false);
  assert.equal(assets.some((asset) => asset.includes('athlete-dashboard')), false);
  const index = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.equal(index.includes('prototype/athlete-dashboard'), false);
  assert.equal(index.includes('dashboard-0.42'), false);
});
