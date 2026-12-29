// @ts-check
// =============================================================================
// Athlete Dashboard 0.42 Phase A.2 — combined model/state tests
// =============================================================================
import test from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import {
  buildA2State, PREVIEW_TODAY, PREVIEW_TIMEZONE, A2_SCENARIOS,
} from '../prototype/athlete-dashboard-0.42-a2/fixtures.js';
import { buildA2Dashboard } from '../prototype/athlete-dashboard-0.42-a2/a2-model.js';

const opts = { todayISO: PREVIEW_TODAY, tz: PREVIEW_TIMEZONE, analyticsRange: '12w', area: 'overview' };
const dashboard = (scenario, extra = {}) => buildA2Dashboard(buildA2State(scenario), { ...opts, ...extra });

test('A2 dashboard model is read-only and covers all synthetic scenarios quickly', () => {
  assert.deepEqual([...A2_SCENARIOS], ['experienced', 'partial', 'empty', 'stale', 'planning', 'unrated', 'active', 'reduced', 'disabled', 'noplan', 'rest', 'missed', 'golden']);
  const state = buildA2State('experienced');
  const before = JSON.stringify(state);
  const model = buildA2Dashboard(state, opts);
  assert.equal(JSON.stringify(state), before, 'combined A2 model never mutates state');
  assert.equal(model.analytics.areaList.length, 9);
  assert.equal(model.analytics.selectedAreaId, 'overview');
  assert.ok(model.today.brief && model.today.readiness && model.today.last7);
});

test('A2 Today Training Brief: scheduled session, why reasons, programme target, next session, local provenance', () => {
  const model = dashboard('experienced');
  const brief = model.today.brief;
  assert.equal(model.today.decision.state, 'ready');
  assert.equal(brief.title, 'Upper A is today’s session');
  assert.equal(brief.state, 'ready');
  assert.ok(brief.summary.length > 20);
  const reasonLabels = brief.reasons.map((reason) => reason.label);
  assert.ok(reasonLabels.some((label) => /Readiness|Load balance|Last 7 completed/i.test(label)), 'why reasons come from dated local evidence');
  assert.ok(brief.reasons.every((reason) => reason.source && reason.provenance), 'each reason names its source/provenance');
  assert.equal(brief.programmeTarget.programName, 'Hybrid Build 8');
  assert.equal(brief.programmeTarget.weekLabel, 'Week 5 of 8');
  assert.equal(brief.programmeTarget.phaseLabel, 'Build');
  assert.equal(brief.programmeTarget.todayTarget, '6 exercises · ~60 min');
  assert.deepEqual(brief.nextSession, { dateISO: '2026-12-31', title: 'Lower A', kind: 'Gym Session', state: 'planned' });
  assert.equal(brief.activeResume.active, false);
  assert.equal(brief.trainingMode.reduced, false);
  assert.match(brief.provenance.source, /local readiness, training load, plan and recorded activity/i);
  assert.match(brief.provenance.technicalSource, /readiness, load, plan and activity owners/i);
  assert.match(brief.provenance.noAi, /No AI service/i);
  assert.equal(model.today.artworkTopic, 'strength');
});

test('A2 active workout: resume is offered first and carries read-only lifecycle context', () => {
  const model = dashboard('active');
  assert.equal(model.today.decision.state, 'in_progress');
  assert.equal(model.today.activeResume.active, true);
  assert.equal(model.today.activeResume.cta, 'Resume workout');
  assert.equal(model.today.activeResume.title, 'Upper A');
  assert.match(model.today.activeResume.detail, /Pick up where you left off|saved sets stay on this device/i);
  assert.equal(model.today.brief.activeResume.active, true);
  assert.equal(model.today.brief.state, 'in_progress');
});

test('A2 reduced-training state: return plan drives an explicit conservative brief/artwork mode', () => {
  const model = dashboard('reduced');
  assert.equal(model.today.trainingMode.reduced, true);
  assert.equal(model.today.trainingMode.label, 'Reduced training');
  assert.match(model.today.trainingMode.note, /returning from illness/i);
  assert.match(model.today.trainingMode.source, /return plan/i);
  assert.equal(model.today.artworkTopic, 'recovery');
  assert.equal(model.today.brief.trainingMode.reduced, true);
});

test('A2 disabled modules: gates are explicit, no data is deleted, analytics areas gate honestly', () => {
  const state = buildA2State('disabled');
  const before = JSON.stringify(state);
  const model = buildA2Dashboard(state, { ...opts, area: 'running' });
  assert.equal(JSON.stringify(state), before, 'gating never mutates stored data');
  assert.deepEqual(model.today.modules, { running: false, fasting: false, health: false, recovery: false, hybridTraining: false });
  assert.equal(model.analytics.selectedArea.disabled, true);
  assert.equal(model.analytics.selectedArea.headline, 'Module off');
  assert.deepEqual(model.analytics.areaList.filter((area) => area.disabled).map((area) => area.id), ['load', 'running', 'recovery']);
  assert.ok(state.weeks && Object.keys(state.weeks).length > 0, 'underlying history still present in storage fixture');
  assert.ok(state.bodyMeasurements.length > 0, 'underlying entered measurements preserved');
});

test('A2 no-plan/rest/missed/mixed-planning states stay distinct and honest', () => {
  const noPlan = dashboard('noplan');
  assert.equal(noPlan.today.decision.state, 'no_plan');
  assert.equal(noPlan.today.brief.programmeTarget.programName, 'No active plan');
  assert.equal(noPlan.today.brief.nextSession, null);
  assert.equal(noPlan.today.readiness.lastSyncText, 'No provider connected');
  assert.equal(noPlan.today.last7.days.every((day) => day.outcome === 'rest'), true);

  const rest = dashboard('rest');
  assert.equal(rest.today.decision.state, 'rest');
  assert.equal(rest.today.brief.title, 'Rest day');
  assert.equal(rest.today.artworkTopic, 'recovery');

  const missed = dashboard('missed');
  const missedDay = missed.today.last7.days.find((day) => day.dateISO === '2026-12-21');
  assert.ok(missedDay);
  assert.equal(missedDay.outcome, 'missed');
  assert.equal(missedDay.hasRecorded, false);
  assert.equal(missedDay.hasPendingPlanned, true);
  assert.equal(missedDay.outcomeLabel, 'Missed');

  const model = buildA2Dashboard(buildA2State('planning'), {
    ...opts, selectedWeekStart: '2026-12-28',
  });
  assert.equal(model.week.isCurrentWeek, true);
  const today = model.week.days.find((day) => day.dateISO === PREVIEW_TODAY);
  assert.ok(today);
  assert.equal(today.sessions.some((session) => /Morning walk/i.test(session.title)), true, 'recorded activity stays visible');
  assert.equal(today.plannedItems.some((item) => item.title === 'Upper A' && item.status === 'planned' && item.isPending), true, 'outstanding planned session is not hidden by the unrelated recorded walk');
});

test('A2 readiness provenance: last provider sync/source precedence and stale/missing signals never fabricate a score', () => {
  const experienced = dashboard('experienced');
  assert.equal(experienced.today.readiness.hasScore, true);
  assert.match(experienced.today.readiness.lastSyncText, /2026-12-27 19:42 · Garmin Connect/);
  assert.match(experienced.today.readiness.sourceSummary, /Garmin Connect/);
  const stale = dashboard('stale');
  assert.equal(stale.today.readiness.hasScore, false);
  assert.match(stale.today.readiness.status, /Not up to date/i);
  assert.match(stale.today.readiness.lastSyncText, /2026-12-22/);
  const partial = dashboard('partial');
  assert.equal(partial.today.readiness.hasScore, false);
  assert.equal(partial.today.readiness.baselineBuilding, true);
  assert.equal(partial.today.readiness.lastSyncText, 'No provider connected');
  const empty = dashboard('empty');
  assert.equal(empty.today.readiness.hasScore, false);
  assert.equal(empty.analytics.selectedArea.empty, true);
});

test('A2 model performance stays bounded on the 780-day fixture', () => {
  const state = buildA2State('experienced');
  const start = performance.now();
  const model = buildA2Dashboard(state, opts);
  const elapsed = performance.now() - start;
  assert.ok(model.analytics.totals.sessionCount > 0);
  assert.ok(elapsed < 4000, `A2 model build should stay bounded (was ${Math.round(elapsed)}ms)`);
});
