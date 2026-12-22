// =============================================================================
// PROGRESS & ANALYTICS 2.0 — ranges, charting, anatomy, pins, comparisons
// =============================================================================
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import {
  RANGE_PRESETS, DEFAULT_RANGE_ID, validateCustomRange, resolveRange, previousRange, isRangeId,
} from '../js/analytics/ranges.js';
import { daysBetween, addDaysISO } from '../js/dates.js';
import { planOverviewBuckets, buildProgressOverview } from '../js/analytics/progress-overview.js';
import { overviewHTML } from '../js/analytics/views/view-progress-overview.js';
import { buildProgressDashboard } from '../js/analytics/progress-dashboard.js';
import { buildMuscleModel } from '../js/analytics/muscles.js';
import {
  normalizeUi, progressRangeSelection, setProgressRangeSelection,
  normalizeProgressRangeSelection,
} from '../js/ui/customize.js';
import { sanitizeImportedStateDetailed } from '../js/state/import-validate.js';
import { mergeStates } from '../js/state/import-merge.js';
import {
  computeChartGeometry, niceCeil, xLabelIndexes,
} from '../js/analytics/charts/chart-geometry.js';
import { interactiveChartHTML, initInteractiveCharts } from '../js/analytics/charts/interactive-chart.js';
import {
  ANATOMY_MUSCLE_KEYS, anatomyFigureHTML, mirrorPathData,
} from '../js/analytics/anatomy.js';
import { MUSCLE_LABELS } from '../js/analytics/calculations/volume-landmarks.js';
import { setFavourite } from '../js/exercises/favourites.js';
import { buildExerciseDetailModel } from '../js/analytics/exercise-detail.js';
import { renderExerciseDetail, setExerciseRange } from '../js/analytics/views/view-strength-entity.js';
import { recordsHTML } from '../js/analytics/records-sheet.js';
import { buildRecordIndex } from '../js/strength/pr-index.js';
import {
  buildPeriodComparison, listComparePeriods, resolveCompareWindow,
} from '../js/analytics/period-compare.js';
import { compareResultsHTML } from '../js/analytics/compare-sheet.js';
import { drawExerciseProgressCard } from '../js/analytics/share-card.js';
import { buildYearHeatmap } from '../js/analytics/year-heatmap.js';
import { yearHeatmapHTML } from '../js/analytics/views/view-year-heatmap.js';

const TODAY = '2026-11-29'; // Sunday
const DONE = (w, r = 5, extra = {}) => ({ c: true, w: String(w), r: String(r), ...extra });
const week = (date, lifts, extra = {}) => ({ dates: { mon: date }, lifts: { mon: lifts }, ...extra });
const stateWithWeeks = (weeks, settings = {}) => ({
  settings: { weightUnit: 'kg', distanceUnit: 'km', modules: { running: true, fasting: true }, ...settings },
  weeks: Object.fromEntries(weeks.map((entry, index) => [String(index + 1), entry])),
});

test('7D is a rolling seven calendar days across DST and keeps equal comparison boundaries', () => {
  assert.deepEqual(RANGE_PRESETS.map((entry) => entry.id), ['7d', '30d', '3m', '1y', 'all']);
  assert.equal(DEFAULT_RANGE_ID, '30d');
  assert.equal(isRangeId('7d'), true);
  const range = resolveRange('7d', '2026-10-06'); // Sydney DST began 4 October 2026
  assert.equal(range.startISO, '2026-09-30');
  assert.equal(range.endISO, '2026-10-06');
  assert.equal(range.days, 7);
  assert.equal(daysBetween(range.startISO, range.endISO), 6);
  const previous = previousRange(range);
  assert.equal(previous.startISO, '2026-09-23');
  assert.equal(previous.endISO, '2026-09-29');
  assert.equal(previous.days, 7);
  assert.equal(previous.startISO, addDaysISO(range.startISO, -7));
  assert.match(range.spanLabel, /30 Sep.*6 Oct/);
});

test('custom ranges validate calendar keys and compare against the preceding equal period', () => {
  const valid = validateCustomRange('2026-10-03', '2026-10-10');
  assert.equal(valid.ok, true);
  assert.equal(valid.days, 8);
  assert.equal(validateCustomRange('2026-10-10', '2026-10-03').ok, false);
  assert.equal(validateCustomRange('2026-02-30', '2026-03-01').reason, 'invalid-start');
  assert.equal(validateCustomRange('2026-03-01', 'nope').reason, 'invalid-end');
  const range = resolveRange('custom', TODAY, { startISO: '2026-11-01', endISO: '2026-11-12' });
  assert.equal(range.id, 'custom');
  assert.equal(range.label, 'Custom');
  assert.equal(range.startISO, '2026-11-01');
  assert.equal(range.endISO, '2026-11-12');
  assert.equal(range.days, 12);
  const prev = previousRange(range);
  assert.equal(prev.days, 12);
  assert.equal(prev.endISO, '2026-10-31');
  assert.equal(prev.startISO, '2026-10-20');
  // A malformed custom window falls back to the default preset, never throws.
  assert.equal(resolveRange('custom', TODAY, { startISO: 'bad', endISO: '2026-11-12' }).id, '30d');
  assert.equal(resolveRange('custom', TODAY, { startISO: '2026-11-12', endISO: '2026-11-01' }).id, '30d');
});

test('the selected range persists additively, validates on import and merges without overwriting local choice', () => {
  assert.deepEqual(progressRangeSelection({}), { id: '30d' });
  const settings = { ui: { home: { hidden: [] }, progress: { hidden: [], order: [] } } };
  setProgressRangeSelection(settings, '7d');
  assert.deepEqual(progressRangeSelection(settings), { id: '7d' });
  setProgressRangeSelection(settings, { id: 'custom', startISO: '2026-11-01', endISO: '2026-11-12' });
  assert.deepEqual(progressRangeSelection(settings), { id: 'custom', startISO: '2026-11-01', endISO: '2026-11-12' });
  setProgressRangeSelection(settings, { id: 'custom', startISO: '2026-11-12', endISO: '2026-11-01' });
  assert.equal(progressRangeSelection(settings).id, 'custom', 'invalid selection is ignored');

  assert.equal(normalizeProgressRangeSelection({ id: 'custom', startISO: 'bad', endISO: 'x' }), null);
  assert.deepEqual(normalizeUi({ progress: { range: '7d' } }).progress.range, { id: '7d' });
  assert.equal('range' in normalizeUi({ progress: { range: 'nope' } }).progress, false);
  assert.equal('range' in normalizeUi({ progress: {} }).progress, false, 'legacy data omits range and defaults on read');

  const invalid = sanitizeImportedStateDetailed({ settings: { ui: { progress: { range: 'weekly' } } } });
  assert.equal('range' in invalid.state.settings.ui.progress, false);
  assert.ok(invalid.dropped.some((entry) => entry.id === 'range'));
  const normalized = sanitizeImportedStateDetailed({ settings: { ui: { progress: { range: { id: 'custom', startISO: '2026-11-01', endISO: '2026-11-12' } } } } });
  assert.deepEqual(normalized.state.settings.ui.progress.range, { id: 'custom', startISO: '2026-11-01', endISO: '2026-11-12' });

  const local = { schemaVersion: 20, settings: { ui: { home: { hidden: [] }, progress: { hidden: [], order: [] } } }, weeks: {} };
  const merged = mergeStates(local, {
    schemaVersion: 20,
    settings: { ui: { home: { hidden: [] }, progress: { hidden: [], order: [], range: '7d' } } },
    weeks: {},
  }).state;
  assert.deepEqual(merged.settings.ui.progress.range, { id: '7d' }, 'import fills unset local range');
  const localChoice = mergeStates(
    { schemaVersion: 20, settings: { ui: { home: { hidden: [] }, progress: { hidden: [], order: [], range: '1y' } } }, weeks: {} },
    { schemaVersion: 20, settings: { ui: { home: { hidden: [] }, progress: { hidden: [], order: [], range: '7d' } } }, weeks: {} },
  ).state;
  assert.deepEqual(localChoice.settings.ui.progress.range, { id: '1y' }, 'local explicit choice wins');
});

test('7D overview uses daily weekday buckets, rest days, previous-week series and PR markers', () => {
  const state = stateWithWeeks([
    week('2026-11-17', { 'Back Squat': [DONE(100, 5)] }), // previous Tue (17 Nov)
    week('2026-11-19', { 'Back Squat': [DONE(100, 5)] }), // previous Thu (19 Nov)
    week('2026-11-23', { 'Back Squat': [DONE(100, 5)] }), // current Mon (23 Nov)
    week('2026-11-25', { 'Back Squat': [DONE(110, 5), DONE(110, 5)] }), // current Wed (25 Nov)
  ]);
  const range = resolveRange('7d', TODAY);
  const previous = previousRange(range);
  const buckets = planOverviewBuckets(range, null);
  assert.equal(buckets.length, 7);
  assert.deepEqual(buckets.map((bucket) => bucket.label), ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
  assert.equal(buckets[0].dateISO, '2026-11-23');
  assert.equal(buckets[6].dateISO, '2026-11-29');
  assert.equal(buckets.every((bucket) => bucket.startISO === bucket.endISO), true, 'daily granularity');

  const story = buildProgressOverview(state, { range, previous, todayISO: TODAY });
  assert.equal(story.series.length, 7);
  assert.equal(story.series[0].workingSets, 1);
  assert.equal(story.series[2].workingSets, 2);
  assert.equal(story.series[1].isRest, true, 'rest day is a real zero bucket');
  assert.equal(story.series[1].sessions, 0);
  assert.equal(story.series[2].prEvents.length, 1, 'PR marker lands in the day it happened');
  assert.equal(story.series[1].previous.workingSets, 1, 'previous Tuesday aligns to current Tuesday');
  assert.equal(story.series[3].previous.workingSets, 1, 'previous Thursday aligns to current Thursday');
  assert.equal(story.series[0].previous.workingSets, 0, 'rest days stay zero in the comparison series');
  assert.equal(story.comparisons.sets.isComparable, true);
  assert.equal(story.comparisons.sets.previousValue, 2);
  assert.equal(story.comparisons.sets.currentValue, 3);

  const html = overviewHTML(story, { metric: 'volume', unit: 'kg' });
  assert.match(html, /Last 7 days · Momentum/);
  // All seven weekday labels render as x-axis labels or in the data table.
  for (const day of ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']) assert.match(html, new RegExp(day));
});

test('custom windows use daily buckets for short spans and previous aligned values', () => {
  const state = stateWithWeeks([
    week('2026-11-01', { 'Back Squat': [DONE(100, 5)] }),
    week('2026-11-03', { 'Back Squat': [DONE(105, 5)] }),
    week('2026-10-29', { 'Back Squat': [DONE(95, 5)] }),
  ]);
  const range = resolveRange('custom', TODAY, { startISO: '2026-11-01', endISO: '2026-11-04' });
  const buckets = planOverviewBuckets(range, null);
  assert.equal(buckets.length, 4);
  assert.deepEqual(buckets.map((bucket) => bucket.dateISO), ['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04']);
  const story = buildProgressOverview(state, { range, previous: previousRange(range), todayISO: TODAY });
  assert.equal(story.range.id, 'custom');
  assert.equal(story.series[1].isRest, true);
  assert.equal(story.series[1].previous.workingSets, 1, 'previous period 28 Oct sits on the aligned second day');
  assert.equal(story.summary.workingSets, 2);
});

test('The dashboard and exercise drilldown carry 7D and custom windows', () => {
  const state = stateWithWeeks([
    week('2026-11-25', { 'Back Squat': [DONE(110, 5)] }),
    week('2026-11-01', { 'Bench Press': [DONE(80, 5)] }),
  ]);
  const dash7 = buildProgressDashboard(state, { todayISO: TODAY, rangeSpec: '7d' });
  assert.equal(dash7.range.id, '7d');
  assert.equal(dash7.story.series.length, 7);
  const dashCustom = buildProgressDashboard(state, { todayISO: TODAY, rangeSpec: { id: 'custom', startISO: '2026-11-01', endISO: '2026-11-04' } });
  assert.equal(dashCustom.range.id, 'custom');
  assert.equal(dashCustom.summary.range.startISO, '2026-11-01');
  assert.equal(dashCustom.range.spanLabel, '1–4 Nov');

  setExerciseRange('7d');
  const weekModel = buildExerciseDetailModel(state, 'Back Squat', { range: '7d', now: new Date(`${TODAY}T12:00:00`) });
  assert.equal(weekModel.sessions.length, 1);
  assert.equal(weekModel.hasData, true);
  setExerciseRange('all');
  const customModel = buildExerciseDetailModel(state, 'Bench Press', {
    range: 'custom', startISO: '2026-11-01', endISO: '2026-11-04', now: new Date(`${TODAY}T12:00:00`),
  });
  assert.equal(customModel.range, 'custom');
  assert.equal(customModel.sessions.length, 1);
  const sparse = buildExerciseDetailModel(state, 'Bench Press', { range: '7d', now: new Date(`${TODAY}T12:00:00`) });
  assert.equal(sparse.hasData, false);
  assert.ok(sparse.outsideRange?.latest, 'sparse history points to the last session outside the window');
});

test('chart geometry keeps rest days on the baseline and supports comparison overlays', () => {
  assert.equal(niceCeil(1), 1);
  assert.equal(niceCeil(2100), 2500);
  const geometry = computeChartGeometry({
    values: [0, 4, 0, 8],
    previousValues: [2, 2, 2, 2],
    width: 360, height: 200, zeroBaseline: true,
  });
  assert.equal(geometry.hasData, true);
  assert.equal(geometry.points[0].y, geometry.plotBottom);
  assert.equal(geometry.points[2].y, geometry.plotBottom);
  assert.ok(geometry.points[3].y < geometry.points[1].y);
  assert.ok(geometry.previousPath.length > 0);
  assert.equal(computeChartGeometry({ values: [0, 0], zeroBaseline: true }).hasData, false);
  assert.equal(computeChartGeometry({ values: [0, 0], previousValues: [0, 0] }).previousPath, '');
  assert.deepEqual(xLabelIndexes(7, 7), [0, 1, 2, 3, 4, 5, 6]);
  assert.equal(xLabelIndexes(36, 4).at(-1), 35);
});

test('interactive chart supports keyboard selection, data alternatives and expansion', () => {
  const dom = new JSDOM('<!doctype html><body><div id="host"></div></body>');
  const previousDocument = globalThis.document;
  const previousWindow = globalThis.window;
  globalThis.document = dom.window.document;
  globalThis.window = dom.window;
  try {
    const html = interactiveChartHTML({
      values: [2, 5, 3],
      previousValues: [1, 1, 1],
      points: [
        { label: 'Mon', fullLabel: 'Mon 23 Nov', value: 2, valueText: '2 sets', action: { action: 'open-activities-day', date: '2026-11-23', label: 'Open day' } },
        { label: 'Tue', fullLabel: 'Tue 24 Nov', value: 5, valueText: '5 sets', pr: 'PR', action: { action: 'open-activities-day', date: '2026-11-24', label: 'Open day' } },
        { label: 'Wed', fullLabel: 'Wed 25 Nov', value: 3, valueText: '3 sets', action: { action: 'open-activities-day', date: '2026-11-25', label: 'Open day' } },
      ],
      yFormat: (value) => String(value),
      title: 'Sets by day',
      dataColumns: ['Day', 'Sets'],
      dataRows: [['Mon', '2'], ['Tue', '5'], ['Wed', '3']],
    });
    const host = dom.window.document.getElementById('host');
    host.innerHTML = html;
    assert.match(html, /Show chart data/);
    assert.match(html, /data-ichart-expand/);
    assert.match(html, /Open day/);
    // The inspection readout is a sibling below the plot, never an absolute
    // overlay that can cover the chart; pointer and keyboard hints are separate.
    assert.equal(html.includes('style="left:'), false, 'no inline overlay positioning remains');
    assert.match(html, /<span class="ichart__hint-pointer">/);
    assert.match(html, /<span class="ichart__hint-keys">/);
    initInteractiveCharts(host);
    const plot = host.querySelector('.ichart__plot');
    assert.equal(plot.dataset.selectedIndex, '2');
    assert.equal(plot.querySelector('.ichart__tip'), null, 'readout is outside the plot');
    const event = new dom.window.KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true });
    plot.dispatchEvent(event);
    assert.equal(plot.dataset.selectedIndex, '1');
    assert.match(host.querySelector('.ichart__live').textContent, /Tue 24 Nov.*5 sets.*PR/);
    const readout = host.querySelector('.ichart__tip');
    const readoutText = () => readout.textContent.replace(/\s+/g, ' ');
    assert.match(readoutText(), /5 sets/);
    assert.ok(plot.compareDocumentPosition(readout) & dom.window.Node.DOCUMENT_POSITION_FOLLOWING, 'readout follows the plot in reading order');
    assert.match(readoutText(), /Open day/);
    // Pointer scrubbing also updates the readout and keeps the action button
    // outside the draggable plot.
    const svg = plot.querySelector('svg');
    svg.getBoundingClientRect = () => ({ left: 0, top: 0, width: 360, height: 210, right: 360, bottom: 210 });
    plot.getBoundingClientRect = () => ({ left: 0, top: 0, width: 360, height: 210, right: 360, bottom: 210 });
    const pointer = new dom.window.Event('pointerdown', { bubbles: true });
    Object.assign(pointer, { pointerType: 'mouse', button: 0, pointerId: 1, clientX: 5 });
    plot.dispatchEvent(pointer);
    assert.equal(plot.dataset.selectedIndex, '0');
    assert.match(readoutText(), /Mon 23 Nov.*2 sets/);
    const wrapper = host.querySelector('.ichart');
    host.querySelector('[data-ichart-expand]').click();
    assert.equal(wrapper.classList.contains('is-expanded'), true);
    assert.equal(wrapper.getAttribute('role'), 'dialog');
    assert.ok(dom.window.document.querySelector('.ichart-backdrop'));
    dom.window.document.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    assert.equal(wrapper.classList.contains('is-expanded'), false);
    assert.equal(wrapper.getAttribute('role'), null);
  } finally {
    globalThis.document = previousDocument;
    globalThis.window = previousWindow;
  }
});

test('original anatomy artwork addresses every canonical muscle and renders accessible selection', () => {
  assert.equal(ANATOMY_MUSCLE_KEYS.length, Object.keys(MUSCLE_LABELS).length);
  for (const key of Object.keys(MUSCLE_LABELS)) assert.ok(ANATOMY_MUSCLE_KEYS.includes(key), `${key} has a region`);
  const front = anatomyFigureHTML({
    view: 'front', intensities: { quads: 1, chest: 0.5 }, selected: 'quads', interactive: true,
    labels: { quads: 'Quads', chest: 'Chest' }, valueText: { quads: '12 direct sets', chest: '4 direct sets' },
  });
  assert.match(front, /role="img"/);
  assert.match(front, /Use the muscle selector to choose a region/);
  assert.match(front, /data-pg-anatomy-muscle="quads"/);
  assert.match(front, /an-muscle--action is-selected/);
  assert.match(front, /<title>Quads: 12 direct sets<\/title>/);
  assert.match(front, /12 direct sets/);
  assert.doesNotMatch(front, /role="button"|tabindex="0"/, 'SVG regions rely on the 44px native select instead of tiny focusable targets');
  const decorative = anatomyFigureHTML({ view: 'back', intensities: {}, decorative: true });
  assert.match(decorative, /aria-hidden="true"/);
  assert.doesNotMatch(decorative, /data-pg-anatomy-muscle/);
  assert.equal(mirrorPathData('M 10 20 L 30 40 Z'), 'M 190 20 L 170 40 Z');
});

test('muscle model adds direct/assisting credits, contributors, exact workouts and weekly history', () => {
  const state = stateWithWeeks([
    week('2026-10-20', { 'Back Squat': [DONE(100, 5)] }), // previous 30d window
    week('2026-11-24', {
      'Back Squat': [DONE(105, 5), DONE(105, 5)],
      'Bench Press': [DONE(80, 5)],
      'Cable Triceps Pushdown': [DONE(20, 12)],
    }),
  ]);
  const range = resolveRange('30d', TODAY);
  const model = buildMuscleModel(state, { range, previous: previousRange(range) });
  for (const row of model.muscles) {
    assert.equal(row.sets, row.directSets + row.assistingSets, `${row.key}: direct + assisting equals total credits`);
  }
  const triceps = model.muscles.find((row) => row.key === 'triceps');
  assert.ok(triceps.directSets > 0, 'pushdown gives direct triceps credit');
  assert.ok(triceps.assistingSets > 0, 'bench press assists triceps with partial credit');
  assert.ok(triceps.exercises.some((entry) => entry.name === 'Cable Triceps Pushdown' && entry.directSets > 0));
  assert.equal(triceps.exercises.every((entry) => entry.id && entry.name), true);
  assert.ok(triceps.workouts.length >= 1);
  assert.ok(triceps.workouts.every((entry) => entry.id.startsWith('strength:') && entry.date));
  assert.equal(triceps.weekly.length, 8);
  assert.ok(triceps.weekly.some((entry) => entry.sets > 0));
  const quads = model.muscles.find((row) => row.key === 'quads');
  assert.equal(quads.sets, 2);
  assert.equal(quads.previousSets, 1);
  assert.equal(quads.deltaSets, 1);
});

test('overview map renders filters, selection detail, contributors and exact drilldowns', () => {
  const state = stateWithWeeks([
    week('2026-11-24', { 'Back Squat': [DONE(105, 5), DONE(105, 5)], 'Bench Press': [DONE(80, 5)] }),
  ]);
  const dashboard = buildProgressDashboard(state, { todayISO: TODAY });
  const html = overviewHTML(dashboard.story, { selectedMuscle: 'quads', muscleFilter: 'direct' });
  assert.match(html, /data-pg-muscle-filter="direct"/);
  assert.match(html, /data-pg-map-muscle/);
  assert.match(html, /class="pg2-anatomy__views"/);
  assert.match(html, /data-pg-anatomy-muscle="quads"/);
  assert.match(html, /Selected muscle/);
  assert.match(html, /Quads/);
  assert.match(html, /Last 8 weeks/);
  assert.match(html, /Back Squat/);
  assert.match(html, /data-action="open-activity-detail" data-activity-id="strength:/);
  assert.equal((html.match(/<option value="([a-z_]+)"/g) || []).length >= 19, true, 'native muscle select offers every muscle');
});

test('favourites pin an exercise with its trend on Progress and show pin state in analytics', () => {
  const state = stateWithWeeks([
    week('2026-11-10', { 'Back Squat': [DONE(100, 5)] }),
    week('2026-11-24', { 'Back Squat': [DONE(105, 5)] }),
  ]);
  setFavourite(state, 'Back Squat', true);
  const range = resolveRange('30d', TODAY);
  const story = buildProgressOverview(state, { range, previous: previousRange(range), todayISO: TODAY });
  assert.equal(story.pinned.length, 1);
  assert.equal(story.pinned[0].name, 'Back Squat');
  assert.equal(story.pinned[0].hasData, true);
  assert.ok(story.pinned[0].series.length >= 1);
  assert.match(story.pinned[0].changeText, /e1RM/);
  const html = overviewHTML(story, { unit: 'kg' });
  assert.match(html, /Pinned exercises/);
  assert.match(html, /data-action="open-analytics" data-context="exercise" data-entity="back_squat"/);

  const dom = new JSDOM('<!doctype html><body><div id="strengthEntityDetail"></div></body>');
  const previousDocument = globalThis.document;
  globalThis.document = dom.window.document;
  try {
    setExerciseRange('30d'); // ensure deterministic window before render
    renderExerciseDetail(state, { id: 'back_squat', name: 'Back Squat' });
    const pin = dom.window.document.querySelector('#strengthEntityDetail [data-action="progress-pin-exercise"]');
    assert.ok(pin, 'pin button renders');
    assert.equal(pin.getAttribute('aria-pressed'), 'true');
    assert.match(pin.textContent, /Pinned/);
    assert.match(dom.window.document.querySelector('#strengthEntityDetail').textContent, /Share chart/);
  } finally {
    globalThis.document = previousDocument;
  }
});

test('record book features a latest achievement, improvement and contextual method', () => {
  const state = stateWithWeeks([
    week('2026-11-04', { 'Back Squat': [DONE(100, 5)] }),
    week('2026-11-11', { 'Back Squat': [DONE(105, 5)] }),
  ]);
  const model = buildRecordIndex(state);
  const html = recordsHTML(model, 'kg');
  assert.match(html, /records-featured/);
  assert.match(html, /Latest achievement · estimated 1RM/);
  assert.match(html, /\+5\.8 kg · \+5%/);
  assert.match(html, /<details class="records-method">/);
  assert.match(html, /Direct achievement records/);
  assert.match(recordsHTML(model, 'lbs'), /lbs/);
});

test('period comparison matches equal windows, normalises unequal ones and restricts strength claims', () => {
  const state = stateWithWeeks([
    week('2026-11-02', { 'Bench Press': [DONE(80, 5)] }),
    week('2026-11-09', { 'Bench Press': [DONE(82.5, 5)] }),
    week('2026-11-16', { 'Bench Press': [DONE(85, 5)], 'Back Squat': [DONE(100, 5)] }),
    week('2026-11-23', { 'Bench Press': [DONE(87.5, 5)], 'Back Squat': [DONE(105, 5)] }),
  ]);
  const periods = listComparePeriods(state, { todayISO: TODAY });
  assert.ok(periods.some((entry) => entry.id === 'selected'));
  assert.ok(periods.some((entry) => entry.id === 'previous'));
  assert.ok(periods.some((entry) => entry.kind === 'activation'));
  const a = { id: 'a', kind: 'range', startISO: '2026-11-02', endISO: '2026-11-15' };
  const b = { id: 'b', kind: 'range', startISO: '2026-11-16', endISO: '2026-11-29' };
  const model = buildPeriodComparison(state, { todayISO: TODAY, a, b });
  assert.equal(model.equalLength, true);
  assert.equal(model.normalization.unequal, false);
  assert.equal(model.a.totals.workingSets, 2);
  assert.equal(model.b.totals.workingSets, 4);
  assert.equal(model.a.totals.sessions, 2);
  assert.equal(model.b.totals.sessions, 2);
  assert.equal(model.a.muscleDistribution.reduce((sum, row) => sum + row.sharePct, 0), 100);
  // Only Bench Press has >=2 dated sessions in each window; the single Back Squat session is excluded.
  assert.equal(model.strengthComparisons.length, 1);
  assert.equal(model.strengthComparisons[0].name, 'Barbell Bench Press');
  assert.ok(model.strengthComparisons[0].a.median > 0);
  assert.ok(model.strengthComparisons[0].b.median > model.strengthComparisons[0].a.median);
  assert.ok(model.strengthComparisons[0].deltaPct > 0);
  assert.equal(model.strengthComparisons[0].direction, 'Higher estimate');
  assert.match(compareResultsHTML(model, 'kg'), /Comparable strength/);
  assert.match(compareResultsHTML(model, 'kg'), /Programme adherence/);
  assert.match(compareResultsHTML(model, 'kg'), /Muscle distribution/);

  const unequal = buildPeriodComparison(state, {
    todayISO: TODAY,
    a: { id: 'a', kind: 'range', startISO: '2026-11-02', endISO: '2026-11-08' },
    b: { id: 'b', kind: 'range', startISO: '2026-11-16', endISO: '2026-11-29' },
  });
  assert.equal(unequal.normalization.unequal, true);
  assert.match(unequal.normalization.note, /Per-week rates/);
  assert.throws(() => buildPeriodComparison(state, {
    todayISO: TODAY,
    a: { id: 'custom-a', kind: 'custom', startISO: '2026-11-10', endISO: '2026-11-01' },
    b,
  }), /Start date/);

  const activation = periods.find((entry) => entry.kind === 'activation');
  const resolved = resolveCompareWindow(state, activation, { todayISO: TODAY });
  assert.ok(resolved.startISO <= resolved.endISO);
});

test('programme activation comparisons expose schedule adherence and normalise unequal windows', () => {
  const program = {
    id: 'cmp_plan', name: 'Compare Plan', totalWeeks: 4,
    days: {
      mon: { title: 'Upper', lifts: ['Bench Press'], desc: 'Bench Press 3x5' },
      tue: { title: 'Rest', lifts: [], desc: '' },
      wed: { title: 'Lower', lifts: ['Back Squat'], desc: 'Back Squat 3x5' },
      thu: { title: 'Rest', lifts: [], desc: '' },
      fri: { title: 'Rest', lifts: [], desc: '' },
      sat: { title: 'Rest', lifts: [], desc: '' },
      sun: { title: 'Rest', lifts: [], desc: '' },
    },
  };
  const state = {
    settings: { weightUnit: 'kg' },
    activeProgramId: 'cmp_plan',
    activeActivationId: 'act_cmp',
    activations: [{ id: 'act_cmp', programId: 'cmp_plan', startWeek: 1, startedAt: '2026-11-02' }],
    customPrograms: [program],
    weeks: {
      '1': {
        activationId: 'act_cmp', programId: 'cmp_plan', dates: { mon: '2026-11-02', wed: '2026-11-04' },
        lifts: { mon: { 'Bench Press': [DONE(80, 5)] }, wed: { 'Back Squat': [DONE(100, 5)] } },
      },
      '2': {
        activationId: 'act_cmp', programId: 'cmp_plan', dates: { mon: '2026-11-09' },
        lifts: { mon: { 'Bench Press': [DONE(82.5, 5)] } },
      },
    },
  };
  const periods = listComparePeriods(state, { todayISO: '2026-11-15' });
  const activation = periods.find((entry) => entry.kind === 'activation');
  assert.ok(activation, 'the programme activation is selectable');
  assert.match(activation.label, /Compare Plan/);
  const model = buildPeriodComparison(state, {
    todayISO: '2026-11-15',
    a: activation,
    b: { id: 'b', kind: 'range', startISO: '2026-11-10', endISO: '2026-11-15' },
  });
  assert.equal(model.a.adherence.available, true);
  assert.ok(model.a.adherence.planned >= 3);
  assert.equal(model.a.adherence.logged, 3);
  assert.equal(model.a.adherence.pct, 100);
  assert.equal(model.normalization.unequal, true);
  assert.match(compareResultsHTML(model, 'kg'), /100% · 3 of 3 planned days/);
});

test('exercise share card paints the canonical model without throwing', () => {
  const calls = [];
  const ctx = {
    set fillStyle(value) { calls.push(['fillStyle', value]); },
    set font(value) { calls.push(['font', value]); },
    set strokeStyle(value) { calls.push(['strokeStyle', value]); },
    set lineWidth(value) { calls.push(['lineWidth', value]); },
    fillRect: (...args) => calls.push(['fillRect', ...args]),
    fillText: (text, x, y) => calls.push(['fillText', text, x, y]),
    measureText: (text) => ({ width: String(text).length * 10 }),
    beginPath: () => {}, moveTo: () => {}, lineTo: () => {}, stroke: () => {},
    arc: () => {}, fill: () => {},
  };
  const canvas = { width: 0, height: 0, getContext: () => ctx };
  const previousDocument = globalThis.document;
  globalThis.document = { createElement: () => canvas };
  try {
    const state = stateWithWeeks([
      week('2026-11-10', { 'Back Squat': [DONE(100, 5)] }),
      week('2026-11-24', { 'Back Squat': [DONE(105, 5)] }),
    ]);
    const model = buildExerciseDetailModel(state, 'Back Squat', { range: '30d', now: new Date(`${TODAY}T12:00:00`) });
    const result = drawExerciseProgressCard(model, { name: 'Back Squat', rangeLabel: '1–30 Nov' });
    assert.equal(result.width, 1080);
    assert.equal(result.height, 1350);
    const texts = calls.filter((call) => call[0] === 'fillText').map((call) => String(call[1]));
    assert.ok(texts.includes('Back Squat'));
    assert.ok(texts.some((text) => /105kg × 5/.test(text)));
    assert.ok(texts.includes('PERFORMANCE TREND'));
    assert.ok(texts.includes('1–30 Nov'));
  } finally {
    globalThis.document = previousDocument;
  }
});

test('year heatmap keeps every day button, all 12 months and quarter tabs with an annual strip', () => {
  const state = stateWithWeeks([
    week('2026-11-04', { 'Back Squat': [DONE(100, 5)] }, { gymStats: { mon: { time: '45:00' } } }),
  ]);
  const model = buildYearHeatmap(state, { endISO: '2026-11-15' });
  const html = yearHeatmapHTML(model);
  assert.equal((html.match(/class="pg-year__month"/g) || []).length, 12);
  assert.match(html, /class="pg-year__strip"/);
  assert.match(html, /data-pg-year-group="0"/);
  assert.match(html, /Active weeks/);
  assert.match(html, /Longest streak/);
  assert.equal((html.match(/data-action="open-activities-day"/g) || []).length > 300, true);
  assert.equal((html.match(/class="pg-year__month"[^>]* hidden/g) || []).length, 9, 'three months visible per quarter');
});
