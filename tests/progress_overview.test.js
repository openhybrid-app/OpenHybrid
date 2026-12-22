// =============================================================================
// PROGRESS 2.0 OVERVIEW — pure model, presentation and personalisation.
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import {
  buildProgressOverview, normalizeOverviewMetric, planOverviewBuckets, OVERVIEW_METRICS,
} from '../js/analytics/progress-overview.js';
import { overviewHTML } from '../js/analytics/views/view-progress-overview.js';
import { buildProgressDashboard } from '../js/analytics/progress-dashboard.js';
import { buildProgressLanding } from '../js/analytics/progress-landing.js';
import { renderProgressHub } from '../js/analytics/views/view-progress-hub.js';
import { previousRange, resolveRange } from '../js/analytics/ranges.js';
import {
  normalizeProgressStoryMetric, normalizeUi, progressStoryMetric, setProgressStoryMetric,
} from '../js/ui/customize.js';
import { recordsHTML } from '../js/analytics/records-sheet.js';
import { buildRecordIndex } from '../js/strength/pr-index.js';
import { formatDayMonthShort } from '../js/dates.js';
import { sanitizeImportedStateDetailed } from '../js/state/import-validate.js';
import { mergeStates } from '../js/state/import-merge.js';

const TODAY = '2026-11-30';
const DONE = (w, r = 5, extra = {}) => ({ c: true, w: String(w), r: String(r), ...extra });

function stateWithWeeks(weeks) {
  return {
    settings: { weightUnit: 'kg', distanceUnit: 'km', modules: { running: true, fasting: true } },
    weeks: Object.fromEntries(weeks.map((entry, index) => [String(index + 1), entry])),
  };
}

function week(date, lifts, extra = {}) {
  return {
    dates: { mon: date },
    lifts: { mon: lifts },
    ...extra,
  };
}

test('30d/3m buckets divide the range equally; 1y uses calendar months', () => {
  const range30 = resolveRange('30d', TODAY);
  const buckets30 = planOverviewBuckets(range30, null);
  assert.equal(buckets30.length, 5);
  assert.equal(buckets30[0].startISO, range30.startISO);
  assert.equal(buckets30[4].endISO, TODAY);
  const spans = buckets30.map((bucket) => {
    const a = Date.parse(`${bucket.startISO}T00:00:00Z`);
    const b = Date.parse(`${bucket.endISO}T00:00:00Z`);
    return Math.round((b - a) / 86400000) + 1;
  });
  assert.deepEqual(spans, [6, 6, 6, 6, 6], 'every bucket is equal length');
  assert.equal(buckets30[0].label, formatDayMonthShort(range30.startISO));

  const range90 = resolveRange('3m', TODAY);
  const buckets90 = planOverviewBuckets(range90, null);
  assert.equal(buckets90.length, 6);
  assert.equal(buckets90[0].startISO, range90.startISO);
  assert.equal(buckets90[5].endISO, TODAY);

  const range1y = resolveRange('1y', TODAY);
  const buckets365 = planOverviewBuckets(range1y, null);
  assert.equal(buckets365.length, 12);
  assert.equal(buckets365[0].startISO, range1y.startISO, 'first month clips to the range start');
  assert.equal(buckets365[buckets365.length - 1].endISO, TODAY);
});

test('all-time chooses a bounded bucket plan from the span and never exceeds 48 bars', () => {
  const all = resolveRange('all', TODAY);
  const short = planOverviewBuckets(all, '2026-11-01');
  assert.equal(short.length, 6);
  const medium = planOverviewBuckets(all, '2024-01-01');
  assert.ok(medium.length <= 48 && medium.length >= 12, `medium buckets: ${medium.length}`);
  assert.equal(medium[medium.length - 1].endISO, TODAY);
  const years = planOverviewBuckets(all, '2010-01-01');
  assert.equal(years.length, 17);
  assert.equal(years[0].key, '2010');
  assert.equal(years[years.length - 1].key, '2026');
});

test('the story sums canonical history into the overview series and totals', () => {
  const state = stateWithWeeks([
    week('2026-11-03', { 'Back Squat': [DONE(100, 5), DONE(100, 5)], 'Bench Press': [DONE(80, 5)] }),
    week('2026-11-10', { 'Back Squat': [DONE(105, 5), DONE(105, 5)] }),
    week('2026-11-24', { 'Back Squat': [DONE(110, 5)] }),
  ]);
  const range = resolveRange('30d', TODAY);
  const previous = previousRange(range);
  const story = buildProgressOverview(state, { range, previous, todayISO: TODAY });
  assert.equal(story.hasData, true);
  assert.equal(story.hasStrengthSeries, true);
  assert.equal(story.metrics.sets, 6);
  assert.equal(story.metrics.sessions, 3);
  assert.equal(story.series.length, 5);
  assert.equal(story.series.reduce((sum, bucket) => sum + bucket.workingSets, 0), 6, 'every completed set lands in exactly one bucket');
  assert.equal(story.series.reduce((sum, bucket) => sum + bucket.volumeKg, 0), story.summary.volumeKg);
  assert.equal(story.series.reduce((sum, bucket) => sum + bucket.sessions, 0), 3);
  assert.equal(story.comparisons.volume.isComparable, false, 'no training in the previous window');
  assert.equal(story.comparisons.volume.previousValue, 0);
});

test('the previous equal-length window produces an honest delta', () => {
  const state = stateWithWeeks([
    week('2026-10-20', { 'Back Squat': [DONE(100, 5), DONE(100, 5)] }), // previous 30d
    week('2026-11-24', { 'Back Squat': [DONE(100, 5), DONE(100, 5), DONE(100, 5)] }),
  ]);
  const range = resolveRange('30d', TODAY);
  const story = buildProgressOverview(state, { range, previous: previousRange(range), todayISO: TODAY });
  assert.equal(story.comparisons.sets.isComparable, true);
  assert.equal(story.comparisons.sets.direction, 'up');
  assert.equal(story.comparisons.sets.previousValue, 2);
  assert.equal(story.comparisons.sets.currentValue, 3);
  assert.equal(story.comparisons.sets.percentageChange, 50);
});

test('single-session and empty states stay honest (no fabricated trend)', () => {
  const one = stateWithWeeks([week('2026-11-24', { 'Back Squat': [DONE(100, 5)] })]);
  const range = resolveRange('30d', TODAY);
  const story = buildProgressOverview(one, { range, previous: previousRange(range), todayISO: TODAY });
  assert.equal(story.hasStrengthSeries, true);
  assert.equal(story.metrics.sessions, 1);
  assert.equal(story.records.isFallback, true);
  assert.equal(story.records.cards[0]?.kind, 'best', 'a first-ever session is a baseline personal best, never a PR');
  assert.equal(story.records.cards[0]?.prCount, 0);

  const empty = { settings: {}, weeks: {} };
  const emptyStory = buildProgressOverview(empty, { range, previous: previousRange(range), todayISO: TODAY });
  assert.equal(emptyStory.hasData, false);
  assert.equal(emptyStory.hasStrengthSeries, false);
  assert.equal(emptyStory.series.length, 5, 'the window still exists, with zero values');
  assert.equal(overviewHTML(emptyStory, { unit: 'kg' }), '', 'no hero for an empty profile');
});

test('recent records prefer in-range PR events and fall back to all-time bests outside them', () => {
  const recent = buildProgressOverview(stateWithWeeks([
    week('2026-11-03', { 'Back Squat': [DONE(100, 5)] }),
    week('2026-11-24', { 'Back Squat': [DONE(110, 5)] }),
  ]), { range: resolveRange('30d', TODAY), previous: previousRange(resolveRange('30d', TODAY)), todayISO: TODAY });
  assert.equal(recent.records.isFallback, false);
  assert.equal(recent.records.cards[0].kind, 'pr');
  assert.equal(recent.records.cards[0].lift, 'Back Squat');
  assert.equal(recent.records.cards[0].isEstimate, true);

  const old = stateWithWeeks([
    week('2025-01-03', { 'Back Squat': [DONE(100, 5)] }),
    week('2025-02-24', { 'Back Squat': [DONE(110, 5)] }),
  ]);
  const fallback = buildProgressOverview(old, {
    range: resolveRange('30d', TODAY), previous: previousRange(resolveRange('30d', TODAY)), todayISO: TODAY,
  });
  assert.equal(fallback.hasData, false);
  assert.equal(fallback.records.cards[0].kind, 'best');
  assert.equal(fallback.records.cards[0].lift, 'Back Squat');
  assert.ok(fallback.records.cards[0].e1rm > 0);
});

test('overviewHTML renders the hero, metric toggle, record book and training map with registered actions', () => {
  const state = {
    ...stateWithWeeks([
      week('2026-11-03', { 'Back Squat': [DONE(100, 5), DONE(100, 5)] }),
      week('2026-11-24', { 'Back Squat': [DONE(110, 5), DONE(110, 5)] }),
    ]),
    settings: { weightUnit: 'kg', distanceUnit: 'km', modules: { running: true, fasting: true } },
  };
  const dashboard = buildProgressDashboard(state, { todayISO: TODAY });
  const story = dashboard.story;
  assert.ok(story, 'the dashboard produces the overview story');
  const summaryHtml = '<div class="pg-summary" aria-label="summary"><div class="pg-summary__cell">4 cells</div></div>';
  const html = overviewHTML(story, { metric: 'volume', unit: 'kg', summaryHtml });
  assert.match(html, /class="pg2-hero"/);
  assert.match(html, /data-pg-story-metric="volume" aria-pressed="true"/);
  assert.match(html, /data-pg-story-metric="sets" aria-pressed="false"/);
  assert.match(html, /data-pg-story-metric="sessions" aria-pressed="false"/);
  assert.match(html, /<svg[^>]*class="pg2-chart__svg"/);
  assert.match(html, /Show chart data/);
  assert.match(html, /class="pg-summary"/);
  assert.match(html, /Record book/);
  assert.match(html, /data-action="open-records"/);
  assert.match(html, /Estimated 1RM PR/);
  assert.match(html, /data-action="open-analytics" data-context="exercise"/);
  assert.match(html, /Training map/);
  assert.match(html, /data-context="muscle-load"/);
  assert.match(html, /session-map/);
  assert.match(html, /Not a measure of muscle growth/);

  // The alternative metric renders its own figure and chart description.
  const sets = overviewHTML(story, { metric: 'sets', unit: 'kg', summaryHtml });
  assert.match(sets, /data-pg-story-metric="sets" aria-pressed="true"/);
  assert.match(sets, /working sets<\/span>/);
  assert.match(sets, /Working sets by period/);

  // Hiding the body-diagram sub-card removes the map but keeps the ranking.
  const noMap = overviewHTML(story, { metric: 'volume', unit: 'kg', hidden: ['musclesBody'] });
  assert.doesNotMatch(noMap, /session-map/);
  assert.match(noMap, /pg2-map__card--text/);
  assert.match(noMap, /Quads|Chest|Glutes/);
});

test('long exercise names and markup are escaped in hero and records', () => {
  const hostile = `<img src=x onerror=alert(1)> ${'X'.repeat(80)}`;
  const state = stateWithWeeks([
    week('2026-11-03', { 'Back Squat': [DONE(100, 5)] }),
    week('2026-11-12', { [hostile]: [DONE(20, 5)] }),
    week('2026-11-24', { [hostile]: [DONE(25, 5)], 'Back Squat': [DONE(110, 5)] }),
  ]);
  const range = resolveRange('30d', TODAY);
  const story = buildProgressOverview(state, { range, previous: previousRange(range), todayISO: TODAY });
  const html = overviewHTML(story, { unit: 'kg' });
  assert.doesNotMatch(html, /<img/);
  assert.match(html, /&lt;img/);
});

test('story metric defaults to volume, persists only when valid and stays additive', () => {
  assert.deepEqual(OVERVIEW_METRICS, ['volume', 'sets', 'sessions']);
  assert.equal(normalizeOverviewMetric('nonsense'), 'volume');
  assert.equal(normalizeProgressStoryMetric('sets'), 'sets');
  assert.equal(progressStoryMetric({}), 'volume');
  assert.equal(progressStoryMetric({ ui: { progress: {} } }), 'volume');
  assert.equal(progressStoryMetric({ ui: { progress: { storyMetric: 'sessions' } } }), 'sessions');
  const settings = { ui: { home: { hidden: [] }, progress: { hidden: ['fasting'], order: ['pulse'], storyMetric: 'sets' } } };
  const normalized = normalizeUi(settings.ui);
  assert.equal(normalized.progress.storyMetric, 'sets');
  assert.deepEqual(normalized.progress.order.length, 9, 'order is rebuilt normally');
  const invalid = normalizeUi({ progress: { hidden: [], order: [], storyMetric: 'weight' } });
  assert.equal('storyMetric' in invalid.progress, false, 'invalid metric is dropped, never stored');

  const target = { ui: { home: { hidden: [] }, progress: { hidden: [], order: [] } } };
  setProgressStoryMetric(target, 'sessions');
  assert.equal(target.ui.progress.storyMetric, 'sessions');
  assert.equal(progressStoryMetric(target), 'sessions');
  setProgressStoryMetric(target, 'nonsense');
  assert.equal(target.ui.progress.storyMetric, 'sessions', 'invalid choice leaves the valid pref untouched');

  const legacy = { schemaVersion: 20, settings: { ui: { home: { hidden: [] }, progress: { hidden: [], order: [] } } } };
  assert.equal('storyMetric' in normalizeUi(legacy.settings.ui).progress, false);
});

test('the hub renders the overview once with the summary inside it and preserves focus collapse', () => {
  const state = stateWithWeeks([
    week('2026-11-24', { 'Back Squat': [DONE(100, 5)], 'Bench Press': [DONE(80, 5)] }),
  ]);
  const dashboard = buildProgressDashboard(state, { todayISO: TODAY });
  const dom = new JSDOM('<!doctype html><body><div id="hub"></div></body>');
  const container = dom.window.document.getElementById('hub');
  renderProgressHub(container, buildProgressLanding(state), [], {
    bands: dashboard.bands,
    summary: dashboard.summary,
    story: dashboard.story,
    storyMetric: 'volume',
    rangeId: dashboard.range.id,
    focus: 'all',
    focusAvailable: dashboard.focusAvailable,
    visibleCount: dashboard.visibleCount,
    renderableCount: dashboard.renderableCount,
    hasAnyData: dashboard.hasAnyData,
    hidden: [],
    weightUnit: 'kg',
    distanceUnit: 'km',
  });
  assert.equal(container.querySelectorAll('.pg2-hero').length, 1);
  assert.equal(container.querySelectorAll('.pg-summary').length, 1, 'the summary lives inside the hero, not duplicated');
  assert.ok(container.querySelector('.pg2-hero .pg-summary'));
  assert.match(container.querySelector('.pg2-hero').textContent, /working sets|kg lifted/);
});

test('record book converts estimated 1RM into the athlete display unit', () => {
  const state = stateWithWeeks([
    week('2026-11-04', { 'Back Squat': [DONE(100, 5)] }),
    week('2026-11-11', { 'Back Squat': [DONE(105, 5)] }),
  ]);
  const model = buildRecordIndex(state);
  const kg = recordsHTML(model, 'kg');
  const lbs = recordsHTML(model, 'lbs');
  assert.match(kg, /All-time bests · estimated 1RM/);
  assert.match(kg, /Estimated 1RM PR feed/);
  assert.match(kg, /from \d/);
  // Same canonical history: the lb display is larger than the kg display and
  // carries the lb label, never the canonical 122.5 kg number relabelled.
  const lbValue = /records-table__best">([\d.]+) lbs/.exec(lbs)?.[1];
  const kgValue = /records-table__best">([\d.]+) kg/.exec(kg)?.[1];
  assert.ok(Number(lbValue) > Number(kgValue) * 2, `lbs ${lbValue} should be ~2.2× kg ${kgValue}`);
  assert.match(lbs, /records-hero/);
  assert.match(lbs, /Estimated PRs/);
});

test('twelve months and three years of mixed imported history stay bounded and accurate', () => {
  const weeks = [];
  const start = Date.UTC(2024, 0, 1, 12);
  for (let weekIndex = 0; weekIndex < 156; weekIndex += 1) {
    const date = new Date(start + weekIndex * 7 * 86400000).toISOString().slice(0, 10);
    const bench = 80 + Math.floor(weekIndex / 12);
    weeks.push({
      dates: { mon: date, wed: new Date(start + (weekIndex * 7 + 2) * 86400000).toISOString().slice(0, 10) },
      lifts: {
        mon: {
          'Bench Press': [
            DONE(bench - 10, 8, { type: 'W' }), // warm-up never counts
            DONE(bench, 5),
            DONE(bench + 5, 5),
          ],
          'Assisted Pull-Up': [{ c: true, w: '', r: '8', loadMode: 'assisted', assistKg: '20' }],
        },
        wed: {
          'Back Squat': [DONE(100 + Math.floor(weekIndex / 26) * 5, 5), DONE(100 + Math.floor(weekIndex / 26) * 5, 5)],
          Plank: [{ c: true, mode: 'time', sec: '60' }],
        },
      },
      runSessions: { wed: [{ sessionId: `r-${weekIndex}`, dist: '5.0', time: '25:00', type: 'run' }] },
    });
  }
  const state = {
    ...stateWithWeeks(weeks),
    settings: { weightUnit: 'kg', distanceUnit: 'km', modules: { running: true, fasting: true } },
  };
  const yearRange = resolveRange('1y', '2026-12-31');
  const yearStory = buildProgressOverview(state, {
    range: yearRange, previous: previousRange(yearRange), todayISO: '2026-12-31',
  });
  assert.ok(yearStory.hasData && yearStory.hasStrengthSeries);
  assert.equal(yearStory.series.length, 12, 'one year is twelve month buckets');
  assert.equal(
    yearStory.series.reduce((sum, bucket) => sum + bucket.volumeKg, 0),
    yearStory.summary.volumeKg,
    'the chart and the period summary agree on tonnage',
  );
  assert.equal(yearStory.summary.workingSets % 6, 0, 'warm-ups do not count; every valid working set does');
  assert.ok(yearStory.summary.workingSets >= 50 * 6 && yearStory.summary.workingSets <= 53 * 6,
    `a calendar year contains ~52 weeks of valid sets (${yearStory.summary.workingSets})`);
  assert.equal(yearStory.records.cards.length > 0, true);

  const allRange = resolveRange('all', '2026-12-31');
  const allStory = buildProgressOverview(state, { range: allRange, todayISO: '2026-12-31' });
  assert.ok(allStory.series.length <= 48, `all-time history stays bounded (${allStory.series.length})`);
  assert.equal(allStory.series.reduce((sum, bucket) => sum + bucket.sessions, 0), 156 * 2);
  assert.equal(allStory.summary.runSessions, 156, 'mixed running history remains in the period summary');
  const html = overviewHTML(allStory, { metric: 'sets', unit: 'kg' });
  assert.ok(html.length > 1000);
  assert.ok((html.match(/data-pg-story-point|<button/g) || []).length < 60, 'no per-bucket button explosion');
});

test('overview metric preferences validate on import and merge additively', () => {
  const invalid = sanitizeImportedStateDetailed({
    settings: { ui: { progress: { storyMetric: 'pace' } } },
  });
  assert.equal('storyMetric' in invalid.state.settings.ui.progress, false);
  assert.ok(invalid.dropped.some((entry) => entry.id === 'storyMetric'));
  const valid = sanitizeImportedStateDetailed({
    settings: { ui: { progress: { storyMetric: 'sets' } } },
  });
  assert.equal(valid.state.settings.ui.progress.storyMetric, 'sets');
  assert.equal(valid.dropped.length, 0);

  const local = { schemaVersion: 20, settings: { ui: { home: { hidden: [] }, progress: { hidden: [], order: [] } } }, weeks: {} };
  const merged = mergeStates(local, {
    schemaVersion: 20,
    settings: { ui: { home: { hidden: [] }, progress: { hidden: [], order: [], storyMetric: 'sessions' } } },
    weeks: {},
  }).state;
  assert.equal(merged.settings.ui.progress.storyMetric, 'sessions', 'import fills an unset local metric');
  const localChoice = mergeStates(
    { schemaVersion: 20, settings: { ui: { home: { hidden: [] }, progress: { hidden: [], order: [], storyMetric: 'sets' } } }, weeks: {} },
    { schemaVersion: 20, settings: { ui: { home: { hidden: [] }, progress: { hidden: [], order: [], storyMetric: 'sessions' } } }, weeks: {} },
  ).state;
  assert.equal(localChoice.settings.ui.progress.storyMetric, 'sets', 'local explicit choice wins');
});
